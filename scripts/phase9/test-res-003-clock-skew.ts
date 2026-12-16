import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase9Stack,
  captureDbSnapshot,
  FaultRecorder,
  findChromiumExecutablePath,
  loginUiAsStaff,
} from './resHarness.ts';
import { getJalaliKeyInTehran, getTodayJalaliKey } from '../../src/utils/jalali.ts';
import { calibrateServerClock, getServerClockSkewMs, getServerNowDate, resetServerClockCalibration } from '../../src/utils/serverClock.ts';
import { getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function runSkewedBrowserCheck(opts: {
  baseUrl: string;
  skewMs: number;
  label: string;
  expectedServerDateKey: string;
  faultLog: FaultRecorder;
}) {
  const exe = findChromiumExecutablePath();
  const browser = await chromium.launch({
    headless: true,
    ...(exe ? { executablePath: exe } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--js-flags=--max-old-space-size=256'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 840 },
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
  });
  const page = await context.newPage();

  try {
    // Shift client Date / Date.now() by +-1 day inside browser context using pure Proxy string (avoids esbuild __name)
    await page.addInitScript(`(() => {
      const offset = ${JSON.stringify(opts.skewMs)};
      const OrigDate = window.Date;
      const origNow = OrigDate.now.bind(OrigDate);
      const PatchedDate = new Proxy(OrigDate, {
        construct(target, args, newTarget) {
          if (!args || args.length === 0) {
            return Reflect.construct(target, [origNow() + offset], newTarget);
          }
          return Reflect.construct(target, args, newTarget);
        },
        apply(target, thisArg, args) {
          if (!args || args.length === 0) {
            return new OrigDate(origNow() + offset).toString();
          }
          return Reflect.apply(target, thisArg, args);
        },
      });
      PatchedDate.now = () => origNow() + offset;
      window.Date = PatchedDate;
    })();`);

    opts.faultLog.record('INJECT', `Browser device clock skewed by ${opts.label} (${opts.skewMs}ms)`);
    await loginUiAsStaff(page, opts.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=dashboard');

    // Poll /api/health via client fetch to confirm calibration offset neutralizes the +-1 day skew
    const evalRes = await page.evaluate(async () => {
      const rawSkewedIso = new Date().toISOString();
      const healthRes = await fetch('/api/health', { cache: 'no-store' });
      const health = (await healthRes.json()) as { serverTime: string };
      const revRes = await fetch('/api/sql/revision', { cache: 'no-store', credentials: 'same-origin' });
      const rev = (await revRes.json()) as { serverTime: string };
      const storedOffsetRaw = localStorage.getItem('minadental_server_clock_offset_ms');
      return {
        rawSkewedIso,
        serverHealthIso: health.serverTime,
        serverRevIso: rev.serverTime,
        storedOffsetMs: storedOffsetRaw ? Number(storedOffsetRaw) : null,
      };
    });

    // Verify browser Date actually shifted by ~skewMs before checking calibration offset
    const observedSkewMs = Date.parse(evalRes.rawSkewedIso) - Date.parse(evalRes.serverHealthIso);
    assert.ok(
      Math.abs(observedSkewMs - opts.skewMs) < 30_000,
      `Browser clock patch did not take effect: observedSkew=${observedSkewMs}ms vs expected=${opts.skewMs}ms`
    );

    assert.ok(evalRes.storedOffsetMs !== null && Number.isFinite(evalRes.storedOffsetMs), 'Server clock offset was not stored in localStorage');
    // Offset should closely cancel out +skewMs (approx -skewMs within 15s)
    const residualMs = Math.abs(evalRes.storedOffsetMs + opts.skewMs);
    assert.ok(residualMs < 15_000, `Expected offset ~${-opts.skewMs}ms, got ${evalRes.storedOffsetMs}ms (residual=${residualMs}ms)`);

    // Verify reconstructed server-calibrated date matches authoritative Tehran server key
    const calibratedDate = new Date(Date.parse(evalRes.rawSkewedIso) + evalRes.storedOffsetMs);
    const calibratedJalaliKey = getJalaliKeyInTehran(calibratedDate);
    assert.equal(calibratedJalaliKey, opts.expectedServerDateKey, `Calibrated Jalali date mismatch: ${calibratedJalaliKey} !== ${opts.expectedServerDateKey}`);

    opts.faultLog.record(
      'OBSERVE',
      `[${opts.label}] deviceRaw=${evalRes.rawSkewedIso} | calibratedOffset=${evalRes.storedOffsetMs}ms | calibratedJalali=${calibratedJalaliKey} == server(${opts.expectedServerDateKey})`
    );
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

async function main() {
  const seed = getSeed();
  const faultLog = new FaultRecorder('T-RES-003', 'Client Clock Skew (+1 day and -1 day) Calibrated to Authoritative Server Time');
  const stack = await bootPhase9Stack('res003_clock_skew');
  const beforeSnap = captureDbSnapshot(stack.dbName, 'BEFORE');
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  try {
    const serverTodayKey = getTodayJalaliKey();

    // 1. Unit-level skew calibration verification under +-24h
    resetServerClockCalibration();
    const realNow = Date.now();
    // Simulate client clock +1 day by passing serverTime = realNow - 1 day
    calibrateServerClock(new Date(realNow - ONE_DAY_MS).toISOString(), 10);
    assert.ok(Math.abs(getServerClockSkewMs() + ONE_DAY_MS) < 5000);
    const shiftedBackKey = getJalaliKeyInTehran(getServerNowDate());
    assert.notEqual(shiftedBackKey, serverTodayKey, 'Calibrated clock must adjust Jalali date across 1-day boundary');
    resetServerClockCalibration();

    // 2. Real browser +1 day & -1 day skew against live Express + PostgreSQL
    await runSkewedBrowserCheck({
      baseUrl: stack.baseUrl,
      skewMs: +ONE_DAY_MS,
      label: '+1 day',
      expectedServerDateKey: serverTodayKey,
      faultLog,
    });

    await runSkewedBrowserCheck({
      baseUrl: stack.baseUrl,
      skewMs: -ONE_DAY_MS,
      label: '-1 day',
      expectedServerDateKey: serverTodayKey,
      faultLog,
    });

    // 3. Submit mutation with skewed client metadata & verify PostgreSQL stores authoritative server NOW()
    const skewedFutureIso = new Date(Date.now() + ONE_DAY_MS).toISOString();
    const res = await fetch(`${stack.baseUrl}/api/sql/entity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${stack.tokens.admin}`,
        'X-Idempotency-Key': `res003-fin-${seed}`,
      },
      body: JSON.stringify({
        entityType: 'financial',
        record: {
          id: `fin-skew-${seed}`,
          patientId: 'pat-1',
          patientName: 'زهرا حسینی',
          doctorName: 'دکتر مهدی امیری',
          kind: 'payment',
          title: 'پرداخت با ساعت دستگاه منحرف',
          amount: 1250000,
          dueDateKey: serverTodayKey,
          status: 'paid',
          notes: `clientRaw=${skewedFutureIso}`,
          updatedAt: skewedFutureIso,
        },
      }),
    });
    assert.equal(res.status, 200);

    const tsCheck = runPsqlSql(
      stack.dbName,
      `SELECT ABS(EXTRACT(EPOCH FROM (NOW() - updated_at)))::numeric(10,2) AS drift_sec FROM financial_items WHERE id = 'fin-skew-${seed}';`
    );
    const match = tsCheck.stdout.match(/(\d+\.\d+)/);
    const driftSec = match ? Number(match[1]) : 999999;
    assert.ok(driftSec < 30, `Server DB timestamp must track real NOW(), got drift ${driftSec}s`);
    faultLog.record('VERIFY', `PostgreSQL persisted financial_items.updated_at within ${driftSec}s of server NOW() despite +24h client payload`);

    const afterSnap = captureDbSnapshot(
      stack.dbName,
      'AFTER',
      `SELECT id, amount, updated_at FROM financial_items WHERE id = 'fin-skew-${seed}';`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(`T-RES-003 PASS_CANDIDATE: +1d/-1d clock skew calibrated in client (${serverTodayKey}) & DB updated_at drift=${driftSec}s.`);
  } finally {
    resetServerClockCalibration();
    await stack.teardown();
  }
}

main().catch((err) => {
  console.error('T-RES-003 FAILED:', err);
  process.exit(1);
});
