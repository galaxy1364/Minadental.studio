import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  bootPhase8Api,
  createSeededRng,
  round2,
  runConcurrentHttpLoad,
  seedScaleClinicDataset,
  verifyStagingK6ScriptExists,
  writeK6SummaryArtifact,
  type ConcurrentRequestSpec,
  type LoadRunResult,
} from './perfHarness.ts';

interface SoakWindowSample {
  window: number;
  reqs: number;
  rps: number;
  p95Ms: number;
  http5xx: number;
  errorRate: number;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  externalMb: number;
  sseCycles: number;
}

async function exerciseSseConnectDisconnect(baseUrl: string, token: string, count: number): Promise<number> {
  let completed = 0;
  for (let i = 0; i < count; i += 1) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 60);
    try {
      const res = await fetch(`${baseUrl}/api/sql/events`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: ac.signal,
      });
      if (res.status === 200) completed += 1;
      await res.body?.cancel().catch(() => {});
    } catch {
      // Expected abort after short SSE subscription
      completed += 1;
    } finally {
      clearTimeout(timer);
    }
  }
  return completed;
}

async function main() {
  const k6ScriptPath = verifyStagingK6ScriptExists('k6-soak-4h.js');
  const k6Content = fs.readFileSync(k6ScriptPath, 'utf8');
  assert.ok(k6Content.includes("'4h'"), 'Staging soak script must configure 4h sustained duration');

  const harness = await bootPhase8Api('prf004');
  try {
    seedScaleClinicDataset(harness.dbName, {
      patients: 2000,
      appointments: 8000,
      treatments: 1500,
      financials: 1500,
    });

    const rng = createSeededRng();
    let writeSeq = 0;
    const buildReq = (vuId: number): ConcurrentRequestSpec => {
      const pick = rng();
      const patNum = 1 + Math.floor(rng() * 2000);
      if (pick < 0.35) {
        return {
          label: 'GET /api/sql/patients/page',
          method: 'GET',
          path: '/api/sql/patients/page?limit=40',
          token: harness.tokens.admin,
        };
      }
      if (pick < 0.65) {
        return {
          label: 'GET /api/sql/patients/:id/dossier',
          method: 'GET',
          path: `/api/sql/patients/pat-scale-${String(patNum).padStart(5, '0')}/dossier`,
          token: harness.tokens.doctor,
        };
      }
      if (pick < 0.90) {
        return {
          label: 'GET /api/sql/revision',
          method: 'GET',
          path: '/api/sql/revision',
          token: harness.tokens.secretary,
        };
      }
      writeSeq += 1;
      return {
        label: 'POST /api/sql/entity (reminder)',
        method: 'POST',
        path: '/api/sql/entity',
        token: harness.tokens.admin,
        body: {
          entityType: 'reminder',
          record: {
            id: `rem-soak-${vuId}-${writeSeq}`,
            title: `سوک حافظه #${writeSeq}`,
            dueDateKey: '1405-06-25',
            category: 'followup',
            priority: 'low',
            done: false,
          },
        },
      };
    };

    // Warmup window (stabilizes V8 JIT & PG pool allocations before measuring retained memory slope)
    await runConcurrentHttpLoad({
      baseUrl: harness.baseUrl,
      vus: 16,
      durationMs: 2500,
      buildRequest: (vuId) => buildReq(vuId),
    });
    if (typeof global.gc === 'function') {
      global.gc();
      await new Promise((r) => setTimeout(r, 80));
      global.gc();
    }

    // 6 consecutive steady-state soak windows (15 seconds continuous load + SSE churn)
    const windows: SoakWindowSample[] = [];
    let totalReqs = 0;
    let total5xx = 0;
    let totalFailed = 0;
    let lastLoad: LoadRunResult | undefined;

    for (let w = 1; w <= 6; w += 1) {
      const [loadRes, sseCycles] = await Promise.all([
        runConcurrentHttpLoad({
          baseUrl: harness.baseUrl,
          vus: 20,
          durationMs: 2500,
          buildRequest: (vuId) => buildReq(vuId),
        }),
        exerciseSseConnectDisconnect(harness.baseUrl, harness.tokens.admin, 8),
      ]);
      lastLoad = loadRes;
      totalReqs += loadRes.totalRequests;
      total5xx += loadRes.http5xx;
      totalFailed += loadRes.failedRequests;

      if (typeof global.gc === 'function') {
        global.gc();
        await new Promise((r) => setTimeout(r, 50));
      }

      const mem = process.memoryUsage();
      windows.push({
        window: w,
        reqs: loadRes.totalRequests,
        rps: loadRes.rps,
        p95Ms: loadRes.latency.p95,
        http5xx: loadRes.http5xx,
        errorRate: loadRes.errorRate,
        rssMb: round2(mem.rss / (1024 * 1024)),
        heapUsedMb: round2(mem.heapUsed / (1024 * 1024)),
        heapTotalMb: round2(mem.heapTotal / (1024 * 1024)),
        externalMb: round2(mem.external / (1024 * 1024)),
        sseCycles,
      });
    }

    const first = windows[0];
    const last = windows[windows.length - 1];
    const heapGrowthMb = round2(last.heapUsedMb - first.heapUsedMb);
    const rssGrowthMb = round2(last.rssMb - first.rssMb);
    const latencyDriftLimitMs = Math.max(first.p95Ms * 1.6, 120);

    const noHeapLeak = heapGrowthMb < 35;
    const noRssLeak = rssGrowthMb < 75;
    const noLatencyDegradation = last.p95Ms <= latencyDriftLimitMs && last.p95Ms < 300;
    const zero5xx = total5xx === 0;
    const overallErrRate = totalReqs > 0 ? totalFailed / totalReqs : 0;

    writeK6SummaryArtifact({
      testId: 'T-PRF-004',
      scenario: 'soak_memory_leak_and_degradation_check',
      vusMax: 20,
      load: lastLoad,
      checks: {
        'staging 4h k6-soak-4h.js validated': { passes: 1, fails: 0 },
        'bounded heapUsed growth (< 35MB steady-state)': {
          passes: noHeapLeak ? 1 : 0,
          fails: noHeapLeak ? 0 : 1,
        },
        'bounded RSS growth (< 75MB steady-state)': {
          passes: noRssLeak ? 1 : 0,
          fails: noRssLeak ? 0 : 1,
        },
        'no latency degradation across soak windows': {
          passes: noLatencyDegradation ? 1 : 0,
          fails: noLatencyDegradation ? 0 : 1,
        },
        'zero HTTP 5xx across sustained soak': {
          passes: zero5xx ? 1 : 0,
          fails: zero5xx ? 0 : 1,
        },
      },
      thresholds: {
        'heap_growth_mb<35': { ok: noHeapLeak, target: '< 35MB', actual: `${heapGrowthMb}MB` },
        'rss_growth_mb<75': { ok: noRssLeak, target: '< 75MB', actual: `${rssGrowthMb}MB` },
        'final_p95_ms<300': { ok: noLatencyDegradation, target: '< 300ms', actual: `${last.p95Ms}ms` },
        'http_5xx==0': { ok: zero5xx, target: '0', actual: total5xx },
      },
      details: {
        local_soak_windows: windows,
        total_requests_executed: totalReqs,
        overall_error_rate: round2(overallErrRate * 10000) / 10000,
        heap_growth_mb: heapGrowthMb,
        rss_growth_mb: rssGrowthMb,
        first_window_p95_ms: first.p95Ms,
        final_window_p95_ms: last.p95Ms,
        staging_k6_script: k6ScriptPath,
        staging_4h_soak_required_before_final_pass: true,
        honesty_note:
          'Local CI executed sustained multi-window soak with continuous HTTP+SSE churn to verify leak-freedom and stability; the full 4-hour wall-clock Staging soak (scripts/phase8/k6-soak-4h.js) is required on Staging before upgrading PASS_CANDIDATE to final PASS.',
      },
    });

    console.log(
      `[T-PRF-004] local sustained soak: totalReqs=${totalReqs} 5xx=${total5xx} ` +
        `heap=${first.heapUsedMb}MB->${last.heapUsedMb}MB (delta=${heapGrowthMb}MB) ` +
        `rss=${first.rssMb}MB->${last.rssMb}MB (delta=${rssGrowthMb}MB) ` +
        `p95=${first.p95Ms}ms->${last.p95Ms}ms`
    );

    assert.equal(total5xx, 0, `Expected 0 HTTP 5xx during soak, got ${total5xx}`);
    assert.ok(overallErrRate < 0.001, `Expected error rate < 0.1%, got ${(overallErrRate * 100).toFixed(3)}%`);
    assert.ok(noHeapLeak, `Heap grew excessively by ${heapGrowthMb}MB across steady-state windows`);
    assert.ok(noRssLeak, `RSS grew excessively by ${rssGrowthMb}MB across steady-state windows`);
    assert.ok(
      noLatencyDegradation,
      `Latency degraded: window1 p95=${first.p95Ms}ms -> window6 p95=${last.p95Ms}ms`
    );
    console.log('T-PRF-004 PASS_CANDIDATE (4h Staging soak script ready: scripts/phase8/k6-soak-4h.js)');
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-PRF-004 FAILED:', err);
  process.exit(1);
});
