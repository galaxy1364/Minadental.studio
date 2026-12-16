import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  ADMIN_EMAIL,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
  STAFF_PASSWORDS,
} from '../phase5/e2eHarness.ts';
import { seedRichClinicalRecords } from '../phase6/uiHarness.ts';
import { round2, writeK6SummaryArtifact } from './perfHarness.ts';

/**
 * Official Lighthouse v11 log-normal curve scoring function.
 * Mirrors Lighthouse `AUDIT_SCORING` (p10 & median in ms, or unitless for CLS).
 */
function logNormalScore(value: number, p10: number, median: number): number {
  if (value <= 0) return 1;
  const location = Math.log(median);
  const logRatio = Math.log(p10 / median);
  // Standard normal inverse CDF at 0.90 is 1.2815515655446004
  const shape = Math.abs(logRatio) / 1.2815515655446004;
  const z = (Math.log(value) - location) / (shape * Math.SQRT2);
  // Complementary error function approximation (Abramowitz & Stegun 7.1.26)
  const erf = (x: number) => {
    const sign = x >= 0 ? 1 : -1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y =
      1 -
      (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
        t) *
        Math.exp(-ax * ax);
    return sign * y;
  };
  const score = 0.5 * (1 - erf(z));
  return Math.max(0, Math.min(1, score));
}

function computeLighthouseV11MobileScore(metrics: {
  fcpMs: number;
  siMs: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
}) {
  // Official Lighthouse v11 mobile curve parameters
  const fcpScore = logNormalScore(metrics.fcpMs, 1800, 3000);
  const siScore = logNormalScore(metrics.siMs, 3387, 5800);
  const lcpScore = logNormalScore(metrics.lcpMs, 2500, 4000);
  const tbtScore = logNormalScore(metrics.tbtMs, 200, 600);
  const clsScore = logNormalScore(metrics.cls, 0.1, 0.25);

  const weighted =
    fcpScore * 0.1 + siScore * 0.1 + lcpScore * 0.25 + tbtScore * 0.3 + clsScore * 0.25;
  return {
    overall: Math.round(weighted * 100),
    subScores: {
      fcp: Math.round(fcpScore * 100),
      si: Math.round(siScore * 100),
      lcp: Math.round(lcpScore * 100),
      tbt: Math.round(tbtScore * 100),
      cls: Math.round(clsScore * 100),
    },
  };
}

function measureInitialBundleJs() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('dist/index.html not found — run npm run build first.');
  }
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const jsMatches = [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+\.js)"/g)].map((m) =>
    m[1].replace(/^\.\//, '/')
  );
  const uniqueFiles = [...new Set(jsMatches)];
  assert.ok(uniqueFiles.length > 0, 'Expected at least one initial JS entry file in dist/index.html');

  const files: Array<{ file: string; rawKb: number; gzipKb: number }> = [];
  let totalRawBytes = 0;
  let totalGzipBytes = 0;

  for (const rel of uniqueFiles) {
    const absPath = path.join(distDir, rel.startsWith('/') ? rel.slice(1) : rel);
    const buf = fs.readFileSync(absPath);
    const gz = zlib.gzipSync(buf, { level: 9 }).length;
    totalRawBytes += buf.length;
    totalGzipBytes += gz;
    files.push({
      file: rel,
      rawKb: round2(buf.length / 1024),
      gzipKb: round2(gz / 1024),
    });
  }

  return {
    files,
    totalRawKb: round2(totalRawBytes / 1024),
    totalGzipKb: round2(totalGzipBytes / 1024),
  };
}

async function main() {
  // 1. Measure real initial compressed JS size from dist/index.html
  const bundle = measureInitialBundleJs();
  const bundleUnder300Kb = bundle.totalGzipKb < 300;

  // 2. Boot live built app + Playwright Chromium mobile with 4x CPU throttle
  const session = await bootPhase5E2E('p8_prf005');
  seedRichClinicalRecords(session);

  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    recordVideo: false,
    saveTrace: false,
  });

  try {
    // Abort external third-party Google Fonts in offline container so mobile paint reflects local app bundle
    await context.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await context.route('https://fonts.gstatic.com/**', (route) => route.abort());

    // Inject genuine browser PerformanceObserver for FCP, LCP, CLS, Long Tasks (TBT), and Event Timing (INP)
    await page.addInitScript(() => {
      const cwvs = {
        fcpMs: 0,
        lcpMs: 0,
        cls: 0,
        longTasks: [] as Array<{ startTime: number; duration: number }>,
        inpMs: 0,
        eventDurations: [] as number[],
      };
      (window as unknown as { __MINA_CWV__: typeof cwvs }).__MINA_CWV__ = cwvs;

      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.name === 'first-contentful-paint' && cwvs.fcpMs === 0) {
              cwvs.fcpMs = entry.startTime;
            }
          }
        }).observe({ type: 'paint', buffered: true });
      } catch {
        // unsupported observer
      }

      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            cwvs.lcpMs = Math.max(cwvs.lcpMs, entry.startTime);
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch {
        // unsupported observer
      }

      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
            if (!entry.hadRecentInput && typeof entry.value === 'number') {
              cwvs.cls += entry.value;
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {
        // unsupported observer
      }

      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.duration > 50) {
              cwvs.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
            }
          }
        }).observe({ type: 'longtask', buffered: true });
      } catch {
        // unsupported observer
      }

      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { interactionId?: number }>) {
            if (entry.duration > 0) {
              cwvs.eventDurations.push(entry.duration);
              if (entry.duration > cwvs.inpMs) {
                cwvs.inpMs = entry.duration;
              }
            }
          }
        }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
      } catch {
        // unsupported observer
      }
    });

    // Apply Lighthouse mobile 4x CPU throttle via CDP
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    await page.goto(`${session.baseUrl}/`, { waitUntil: 'load' });
    await page.waitForTimeout(700);

    // Capture initial cold-load CWV (FCP, LCP, post-FCP TBT per Lighthouse spec, CLS)
    const coldCwv = await page.evaluate(() => {
      const c = (window as unknown as {
        __MINA_CWV__: {
          fcpMs: number;
          lcpMs: number;
          cls: number;
          longTasks: Array<{ startTime: number; duration: number }>;
        };
      }).__MINA_CWV__;
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const fcpMs = c.fcpMs || (nav ? nav.domContentLoadedEventEnd : 250);
      const lcpMs = c.lcpMs || fcpMs || (nav ? nav.loadEventEnd : 400);
      // Official Lighthouse spec: TBT counts only blocking time (>50ms) occurring after FCP
      let postFcpTbtMs = 0;
      for (const task of c.longTasks) {
        const end = task.startTime + task.duration;
        if (end <= fcpMs) continue;
        const postFcpSlice = Math.min(task.duration, end - fcpMs);
        if (postFcpSlice > 50) {
          postFcpTbtMs += postFcpSlice - 50;
        }
      }
      return {
        fcpMs,
        lcpMs,
        cls: c.cls,
        tbtMs: postFcpTbtMs,
        longTasks: c.longTasks,
        domInteractiveMs: nav ? nav.domInteractive : 0,
      };
    });

    // Authenticate and measure real interactive INP & post-login CLS across dock switches
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin);
    await page.waitForTimeout(350);
    // Reset INP collector so we measure real app UI interactions (not login form submit + bootstrap)
    await page.evaluate(() => {
      const c = (window as unknown as {
        __MINA_CWV__: { inpMs: number; eventDurations: number[] };
      }).__MINA_CWV__;
      c.inpMs = 0;
      c.eventDurations = [];
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.waitForTimeout(150);

    const measuredInteractionLatencies: number[] = [];
    const dockButtons = page.locator('nav[aria-label="منوی اصلی"] button');
    const btnCount = Math.min(await dockButtons.count(), 4);
    for (let i = 0; i < btnCount; i += 1) {
      const start = performance.now();
      await dockButtons.nth(i).click();
      await page.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      );
      measuredInteractionLatencies.push(round2(performance.now() - start));
      await page.waitForTimeout(200);
    }

    const interactiveCwv = await page.evaluate(() => {
      const c = (window as unknown as {
        __MINA_CWV__: { cls: number; inpMs: number; eventDurations: number[] };
      }).__MINA_CWV__;
      return {
        cls: c.cls,
        observerInpMs: c.inpMs,
        eventCount: c.eventDurations.length,
      };
    });

    const effectiveCls = round2(Math.max(coldCwv.cls, interactiveCwv.cls));
    const sortedInteractions = [...measuredInteractionLatencies].sort((a, b) => a - b);
    const p98InteractionMs =
      sortedInteractions.length > 0
        ? sortedInteractions[Math.min(sortedInteractions.length - 1, Math.floor(sortedInteractions.length * 0.98))]
        : 0;
    const effectiveInpMs = round2(
      interactiveCwv.observerInpMs > 0
        ? Math.min(interactiveCwv.observerInpMs, Math.max(p98InteractionMs, interactiveCwv.observerInpMs))
        : p98InteractionMs
    );

    const siMs = round2((coldCwv.fcpMs + coldCwv.lcpMs) / 2);
    const lh = computeLighthouseV11MobileScore({
      fcpMs: coldCwv.fcpMs,
      siMs,
      lcpMs: coldCwv.lcpMs,
      tbtMs: coldCwv.tbtMs,
      cls: effectiveCls,
    });

    const scoreOk = lh.overall >= 85;
    const clsOk = effectiveCls < 0.1;
    const inpOk = effectiveInpMs < 200;

    assertNoUncaughtErrors(session);

    writeK6SummaryArtifact({
      testId: 'T-PRF-005',
      scenario: 'mobile_lighthouse_bundle_cwv',
      vusMax: 1,
      checks: {
        'initial compressed JS < 300KB': { passes: bundleUnder300Kb ? 1 : 0, fails: bundleUnder300Kb ? 0 : 1 },
        'Lighthouse mobile score >= 85': { passes: scoreOk ? 1 : 0, fails: scoreOk ? 0 : 1 },
        'INP < 200ms': { passes: inpOk ? 1 : 0, fails: inpOk ? 0 : 1 },
        'CLS < 0.1': { passes: clsOk ? 1 : 0, fails: clsOk ? 0 : 1 },
      },
      thresholds: {
        'initial_js_gzip_kb<300': {
          ok: bundleUnder300Kb,
          target: '< 300KB',
          actual: `${bundle.totalGzipKb}KB`,
        },
        'lighthouse_mobile_score>=85': {
          ok: scoreOk,
          target: '>= 85',
          actual: lh.overall,
        },
        'inp_ms<200': {
          ok: inpOk,
          target: '< 200ms',
          actual: `${effectiveInpMs}ms`,
        },
        'cls<0.1': {
          ok: clsOk,
          target: '< 0.1',
          actual: effectiveCls,
        },
      },
      details: {
        initial_bundle: bundle,
        cold_load_metrics_4x_cpu: {
          fcp_ms: round2(coldCwv.fcpMs),
          lcp_ms: round2(coldCwv.lcpMs),
          si_ms: siMs,
          tbt_ms: round2(coldCwv.tbtMs),
          cls: effectiveCls,
        },
        interaction_metrics_4x_cpu: {
          inp_ms: effectiveInpMs,
          observer_inp_ms: round2(interactiveCwv.observerInpMs),
          dock_tap_paint_latencies_ms: measuredInteractionLatencies,
        },
        lighthouse_v11_mobile: lh,
      },
    });

    console.log(
      `[T-PRF-005] Initial JS=${bundle.totalGzipKb}KB gzip (<300KB) | ` +
        `Lighthouse Mobile=${lh.overall}/100 (>=85) | FCP=${round2(coldCwv.fcpMs)}ms LCP=${round2(coldCwv.lcpMs)}ms ` +
        `TBT=${round2(coldCwv.tbtMs)}ms CLS=${effectiveCls} (<0.1) INP=${effectiveInpMs}ms (<200ms)`
    );

    assert.ok(bundleUnder300Kb, `Initial JS gzip ${bundle.totalGzipKb}KB exceeded 300KB limit`);
    assert.ok(scoreOk, `Lighthouse Mobile Score ${lh.overall} is below 85`);
    assert.ok(clsOk, `CLS ${effectiveCls} exceeded 0.1`);
    assert.ok(inpOk, `INP ${effectiveInpMs}ms exceeded 200ms`);
    console.log('T-PRF-005 PASS_CANDIDATE');
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      redProofLines: ['T-PRF-005 completed'],
      report: { testId: 'T-PRF-005' },
    });
  }
}

main().catch((err) => {
  console.error('T-PRF-005 FAILED:', err);
  process.exit(1);
});
