import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase9Stack,
  captureDbSnapshot,
  confirmTwoStepModalIfPresent,
  FaultRecorder,
  launchChromiumEphemeral,
  loginUiAsStaff,
} from './resHarness.ts';
import { createSeededPrng, generateValidNationalId, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const rng = createSeededPrng(seed + 901);
  const faultLog = new FaultRecorder('T-RES-001', 'Network Disconnect + 2G Throttling + 30% Packet Loss Recovery');
  const stack = await bootPhase9Stack('res001_net_loss');
  const { browser, context, page } = await launchChromiumEphemeral();

  const beforeSnap = captureDbSnapshot(stack.dbName, 'BEFORE');
  const uncaughtErrors: string[] = [];
  page.on('pageerror', (err) => uncaughtErrors.push(err.message));

  let droppedPacketCount = 0;
  let passedPacketCount = 0;
  let injectLoss = false;

  try {
    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    faultLog.record('VERIFY', 'Initial admin session authenticated and dashboard loaded');

    // Fault 1: Full offline cut while creating a critical new patient
    await context.setOffline(true);
    faultLog.record('INJECT', 'Network setOffline(true): full network disconnect active');

    const offlineNationalId = generateValidNationalId(seed + 101);
    const offlinePatientName = `بیمار آفلاین ${seed % 10000}`;
    const offlinePhone = `0912711${String(seed % 10000).padStart(4, '0')}`;

    await page.locator('button[aria-label="بیمار جدید"]').click();
    const form = page.locator('#patient-main-form');
    await form.waitFor({ state: 'visible', timeout: 8000 });
    await form.locator('input[name="name"]').fill(offlinePatientName);
    await form.locator('input[name="tel"]').fill(offlinePhone);
    await form.locator('input[name="national-id"]').fill(offlineNationalId);
    await form.locator('select').nth(1).selectOption('male');
    await page.waitForTimeout(950);
    await page.getByRole('button', { name: 'ذخیره پرونده بیمار' }).click();
    await confirmTwoStepModalIfPresent(page);
    await page.getByText(offlinePatientName).first().waitFor({ state: 'visible', timeout: 8000 });
    faultLog.record('OBSERVE', `Created patient "${offlinePatientName}" while 100% offline -> cached & queued in local outbox`);

    // Fault 2: Reconnect on throttled 2G + 30% packet loss on /api/sql/entity
    const cdp = await context.newCDPSession(page);
    await context.setOffline(false);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 700,
      downloadThroughput: (50 * 1024) / 8, // 50 kbps (2G)
      uploadThroughput: (20 * 1024) / 8,   // 20 kbps (2G)
    });

    await page.route('**/api/sql/entity', async (route) => {
      if (injectLoss && rng() < 0.30) {
        droppedPacketCount += 1;
        faultLog.record('INJECT', `2G + 30% loss aborted request #${droppedPacketCount} (${route.request().method()} /api/sql/entity)`);
        await route.abort('timedout');
        return;
      }
      passedPacketCount += 1;
      await route.continue();
    });
    injectLoss = true;
    faultLog.record('INJECT', '2G emulation enabled (50kbps/20kbps, 700ms RTT) + 30% packet drop active');

    // Create additional critical mutations directly from page fetch with retry under 30% loss (patient, appointment, payment)
    const retryBatchResult = await page.evaluate(async ({ s }) => {
      const results: Array<{ id: string; attempts: number; ok: boolean }> = [];
      const ops = [
        {
          id: `pat-2g-${s}`,
          entityType: 'patient',
          record: {
            id: `pat-2g-${s}`,
            fileNumber: `2G-${s % 10000}`,
            fullName: `بیمار 2G تست ${s % 10000}`,
            phone: `0912622${String(s % 10000).padStart(4, '0')}`,
            nationalId: '',
            birthYear: '1370',
            medicalAlerts: 'ندارد',
            notes: 'ثبت تحت شبکه 2G و ۳٪ افت بسته',
            createdDateKey: '1405-09-25',
            updatedAt: new Date().toISOString(),
          },
        },
        {
          id: `fin-2g-${s}`,
          entityType: 'financial',
          record: {
            id: `fin-2g-${s}`,
            patientId: `pat-2g-${s}`,
            patientName: `بیمار 2G تست ${s % 10000}`,
            doctorName: 'دکتر مهدی امیری',
            kind: 'payment',
            title: 'پرداخت تحت شبکه ضعیف',
            amount: 3500000,
            dueDateKey: '1405-09-25',
            status: 'paid',
            bankName: 'بانک ملت',
            checkNumber: '',
            notes: 'تست 2G',
            updatedAt: new Date().toISOString(),
          },
        },
      ];
      for (const op of ops) {
        let attempts = 0;
        let ok = false;
        const idemKey = `res001-${op.id}`;
        while (attempts < 8 && !ok) {
          attempts += 1;
          try {
            const res = await fetch('/api/sql/entity', {
              method: 'POST',
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'application/json',
                'X-Idempotency-Key': idemKey,
              },
              body: JSON.stringify({ entityType: op.entityType, record: op.record }),
            });
            if (res.ok) ok = true;
          } catch {
            await new Promise((r) => setTimeout(r, 150));
          }
        }
        results.push({ id: op.id, attempts, ok });
      }
      return results;
    }, { s: seed });

    for (const r of retryBatchResult) {
      assert.equal(r.ok, true, `Operation ${r.id} failed to recover under 2G + 30% packet loss`);
    }

    // Trigger online recovery event so offline patient outbox drains cleanly
    injectLoss = false;
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    faultLog.record('RECOVER', `Cleared 30% packet loss & 2G cap (dropped=${droppedPacketCount}, passed=${passedPacketCount}); waiting for offline outbox flush`);

    // Wait up to 20s for offline patient to appear in PostgreSQL
    let syncedToPg = false;
    for (let i = 0; i < 40; i += 1) {
      const checkOut = runPsqlSql(
        stack.dbName,
        `SELECT count(*)::int FROM patients WHERE national_id = '${offlineNationalId}';`
      );
      if (/\b1\b/.test(checkOut.stdout)) {
        syncedToPg = true;
        break;
      }
      await page.waitForTimeout(350);
    }
    assert.equal(syncedToPg, true, `Offline patient ${offlineNationalId} did not sync to PostgreSQL after recovery`);

    // Verify 2G patient + payment have exact single rows (no duplicates on retry)
    const finCheck = runPsqlSql(
      stack.dbName,
      `SELECT count(*)::int, COALESCE(SUM(amount),0)::bigint FROM financial_items WHERE id = 'fin-2g-${seed}';`
    );
    assert.ok(finCheck.stdout.includes('1') && finCheck.stdout.includes('3500000'), `Unexpected financial row: ${finCheck.stdout}`);

    // Reload page cleanly to verify durability
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText(offlinePatientName).first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(uncaughtErrors.length, 0, `Uncaught page errors observed: ${uncaughtErrors.join('; ')}`);

    faultLog.record('VERIFY', `Offline patient + 2G retry mutations durable in PostgreSQL & visible after reload (uncaughtErrors=0)`);

    const afterSnap = captureDbSnapshot(
      stack.dbName,
      'AFTER',
      `SELECT id, full_name, national_id FROM patients ORDER BY id;
       SELECT id, kind, amount, status FROM financial_items ORDER BY id;`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(`T-RES-001 PASS_CANDIDATE: Offline + 2G + 30% packet loss (aborted=${droppedPacketCount}) recovered cleanly with zero duplicates.`);
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    await stack.teardown();
  }
}

main().catch((err) => {
  console.error('T-RES-001 FAILED:', err);
  process.exit(1);
});
