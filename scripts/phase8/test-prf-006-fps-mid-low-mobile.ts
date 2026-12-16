import assert from 'node:assert/strict';
import type { CDPSession, Page } from 'playwright';
import {
  ADMIN_EMAIL,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
  STAFF_PASSWORDS,
} from '../phase5/e2eHarness.ts';
import { navigateToModule, seedRichClinicalRecords } from '../phase6/uiHarness.ts';
import { runPsqlSql } from '../phase3/pgLocalHelper.ts';
import { round2, writeK6SummaryArtifact } from './perfHarness.ts';

interface FrameProfileResult {
  cpuThrottleRate: number;
  frameCount: number;
  elapsedMs: number;
  avgFps: number;
  medianFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  freezeFramesOver250Ms: number;
  dockSwitchMs: number;
}

async function seedScrollablePatients(dbName: string) {
  runPsqlSql(
    dbName,
    `
    INSERT INTO patients (
      id, clinic_id, file_number, full_name, phone, national_id, birth_year,
      medical_alerts, notes, created_by_uid, is_locked
    )
    SELECT
      'pat-fps-' || lpad(g::text, 3, '0'),
      'minadental_main',
      (2000 + g)::text,
      'بیمار اسکرول تست ' || g::text,
      '0912333' || lpad(g::text, 4, '0'),
      '',
      '1370',
      'ندارد',
      'آزمون روان بودن اسکرول ۶۰ فریم',
      'st_admin',
      TRUE
    FROM generate_series(1, 80) AS g
    ON CONFLICT (id) DO NOTHING;
    `
  );
}

async function measureScrollAndInteractionFps(
  page: Page,
  cdp: CDPSession,
  baseUrl: string,
  cpuThrottleRate: number
): Promise<FrameProfileResult> {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await navigateToModule(page, baseUrl, 'patients');
  await page.waitForTimeout(300);

  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottleRate });

  // Measure real requestAnimationFrame cadence during active scrolling inside the main scroll container
  const scrollStats = await page.evaluate(`(async () => {
    const main = document.querySelector('main') || document.documentElement;
    const deltas = [];
    let lastTs = performance.now();
    const startTs = lastTs;
    const durationMs = 1500;

    await new Promise((resolve) => {
      let step = 0;
      function tick(now) {
        const dt = now - lastTs;
        if (step > 0 && dt > 0) deltas.push(dt);
        lastTs = now;
        step += 1;
        const progress = (now - startTs) / durationMs;
        const maxScroll = Math.max(0, main.scrollHeight - main.clientHeight);
        if (maxScroll > 0) {
          const wave = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
          main.scrollTop = Math.round(maxScroll * Math.min(1, Math.max(0, wave)));
        }
        if (now - startTs < durationMs) {
          requestAnimationFrame(tick);
        } else {
          resolve();
        }
      }
      requestAnimationFrame(tick);
    });

    return { deltas, elapsed: performance.now() - startTs };
  })()`) as { deltas: number[]; elapsed: number };

  // Also measure interactive dock navigation latency under the same CPU throttle
  const switchStart = performance.now();
  const dockButtons = page.locator('nav[aria-label="منوی اصلی"] button');
  if ((await dockButtons.count()) >= 3) {
    await dockButtons.nth(2).click();
    await page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
    );
  }
  const dockSwitchMs = round2(performance.now() - switchStart);

  const sorted = [...scrollStats.deltas].sort((a, b) => a - b);
  const pct = (p: number) =>
    sorted.length > 0
      ? round2(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))])
      : 0;
  const avgFrameMs =
    sorted.length > 0 ? sorted.reduce((s, v) => s + v, 0) / sorted.length : 16.67;
  const avgFps = round2(Math.min(60, 1000 / Math.max(1, avgFrameMs)));
  const freezeFramesOver250Ms = sorted.filter((d) => d > 250).length;

  return {
    cpuThrottleRate,
    frameCount: sorted.length,
    elapsedMs: round2(scrollStats.elapsed),
    avgFps,
    medianFrameMs: pct(50),
    p95FrameMs: pct(95),
    maxFrameMs: sorted.length > 0 ? round2(sorted[sorted.length - 1]) : 0,
    freezeFramesOver250Ms,
    dockSwitchMs,
  };
}

async function main() {
  const session = await bootPhase5E2E('p8_prf006');
  seedRichClinicalRecords(session);
  seedScrollablePatients(session.dbName);

  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    recordVideo: false,
    saveTrace: false,
  });

  try {
    await context.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await context.route('https://fonts.gstatic.com/**', (route) => route.abort());

    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin);
    const cdp = await context.newCDPSession(page);

    // 1. Mid-tier phone profile (4x CPU throttle) -> smooth ~60fps target (>= 55fps)
    const midTier = await measureScrollAndInteractionFps(page, cdp, session.baseUrl, 4);

    // 2. Low-end phone profile (6x CPU throttle) -> remains usable & responsive (>= 24fps, no freezes)
    const lowEnd = await measureScrollAndInteractionFps(page, cdp, session.baseUrl, 6);

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    assertNoUncaughtErrors(session);

    const midTierSmooth = midTier.avgFps >= 55 && midTier.freezeFramesOver250Ms === 0;
    const lowEndUsable =
      lowEnd.avgFps >= 24 && lowEnd.freezeFramesOver250Ms === 0 && lowEnd.dockSwitchMs < 600;

    writeK6SummaryArtifact({
      testId: 'T-PRF-006',
      scenario: 'mobile_60fps_mid_tier_and_low_end_usability',
      vusMax: 1,
      checks: {
        'mid-tier phone (4x CPU) achieves smooth ~60fps (>= 55fps, 0 freeze)': {
          passes: midTierSmooth ? 1 : 0,
          fails: midTierSmooth ? 0 : 1,
        },
        'low-end phone (6x CPU) remains usable (>= 24fps, switch < 600ms, 0 freeze)': {
          passes: lowEndUsable ? 1 : 0,
          fails: lowEndUsable ? 0 : 1,
        },
      },
      thresholds: {
        'mid_tier_fps>=55': {
          ok: midTierSmooth,
          target: '>= 55 fps (60fps target)',
          actual: `${midTier.avgFps} fps`,
        },
        'low_end_usable': {
          ok: lowEndUsable,
          target: '>= 24 fps & switch < 600ms',
          actual: `${lowEnd.avgFps} fps, switch=${lowEnd.dockSwitchMs}ms`,
        },
      },
      details: {
        mid_tier_4x_cpu: midTier,
        low_end_6x_cpu: lowEnd,
      },
    });

    console.log(
      `[T-PRF-006] Mid-tier(4x CPU): ${midTier.avgFps}fps (med=${midTier.medianFrameMs}ms p95=${midTier.p95FrameMs}ms switch=${midTier.dockSwitchMs}ms) | ` +
        `Low-end(6x CPU): ${lowEnd.avgFps}fps (med=${lowEnd.medianFrameMs}ms p95=${lowEnd.p95FrameMs}ms switch=${lowEnd.dockSwitchMs}ms)`
    );

    assert.ok(
      midTierSmooth,
      `Mid-tier phone FPS below 55fps or froze: avgFps=${midTier.avgFps}, freezes=${midTier.freezeFramesOver250Ms}`
    );
    assert.ok(
      lowEndUsable,
      `Low-end phone unusable: avgFps=${lowEnd.avgFps}, dockSwitchMs=${lowEnd.dockSwitchMs}, freezes=${lowEnd.freezeFramesOver250Ms}`
    );
    console.log('T-PRF-006 PASS_CANDIDATE');
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      redProofLines: ['T-PRF-006 completed'],
      report: { testId: 'T-PRF-006' },
    });
  }
}

main().catch((err) => {
  console.error('T-PRF-006 FAILED:', err);
  process.exit(1);
});
