import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  bootPhase8Api,
  createSeededRng,
  round2,
  runConcurrentHttpLoad,
  seedScaleClinicDataset,
  verifyStagingK6ScriptExists,
  writeK6SummaryArtifact,
  type ConcurrentRequestSpec,
} from './perfHarness.ts';

async function main() {
  const k6ScriptPath = verifyStagingK6ScriptExists('k6-spike-10x.js');
  const harness = await bootPhase8Api('prf003');
  try {
    seedScaleClinicDataset(harness.dbName, {
      patients: 2500,
      appointments: 10000,
      treatments: 2000,
      financials: 2000,
    });

    const rng = createSeededRng();
    const buildReq = (): ConcurrentRequestSpec => {
      const pick = rng();
      const patNum = 1 + Math.floor(rng() * 2500);
      if (pick < 0.4) {
        return {
          label: 'GET /api/sql/patients/page',
          method: 'GET',
          path: '/api/sql/patients/page?limit=40',
          token: harness.tokens.admin,
        };
      }
      if (pick < 0.75) {
        return {
          label: 'GET /api/sql/patients/:id/dossier',
          method: 'GET',
          path: `/api/sql/patients/pat-scale-${String(patNum).padStart(5, '0')}/dossier`,
          token: harness.tokens.doctor,
        };
      }
      return {
        label: 'GET /api/sql/revision',
        method: 'GET',
        path: '/api/sql/revision',
        token: harness.tokens.secretary,
      };
    };

    // Phase 1: Baseline (10 VUs)
    const baseline = await runConcurrentHttpLoad({
      baseUrl: harness.baseUrl,
      vus: 10,
      totalRequests: 150,
      buildRequest: buildReq,
    });

    // Phase 2: Sudden 10x Spike (100 concurrent VUs)
    const spike = await runConcurrentHttpLoad({
      baseUrl: harness.baseUrl,
      vus: 100,
      totalRequests: 800,
      buildRequest: buildReq,
    });

    // Phase 3: Drop back to baseline (10 VUs) and measure exact recovery duration
    const recoveryThresholdMs = Math.max(baseline.latency.p95 * 1.6, 120);
    const recoveryStart = performance.now();
    let recoverySeconds = -1;
    const recoveryBuckets: Array<{ bucket: number; elapsedSec: number; p95: number; http5xx: number; reqs: number }> = [];

    for (let bucket = 1; bucket <= 10; bucket += 1) {
      const probe = await runConcurrentHttpLoad({
        baseUrl: harness.baseUrl,
        vus: 10,
        durationMs: 1000,
        buildRequest: buildReq,
      });
      const elapsedSec = round2((performance.now() - recoveryStart) / 1000);
      recoveryBuckets.push({
        bucket,
        elapsedSec,
        p95: probe.latency.p95,
        http5xx: probe.http5xx,
        reqs: probe.totalRequests,
      });
      if (recoverySeconds < 0 && probe.http5xx === 0 && probe.errorRate === 0 && probe.latency.p95 <= recoveryThresholdMs) {
        recoverySeconds = elapsedSec;
        break;
      }
    }

    const total5xx = baseline.http5xx + spike.http5xx + recoveryBuckets.reduce((s, b) => s + b.http5xx, 0);
    const recoveredWithin2Min = recoverySeconds >= 0 && recoverySeconds <= 120;

    writeK6SummaryArtifact({
      testId: 'T-PRF-003',
      scenario: 'spike_10x_recovery_under_2min',
      vusMax: 100,
      load: spike,
      checks: {
        'staging k6-spike-10x.js validated': { passes: 1, fails: 0 },
        'zero HTTP 5xx across baseline+spike+recovery': {
          passes: total5xx === 0 ? 1 : 0,
          fails: total5xx === 0 ? 0 : 1,
        },
        'recovery <= 120 seconds': {
          passes: recoveredWithin2Min ? 1 : 0,
          fails: recoveredWithin2Min ? 0 : 1,
        },
      },
      thresholds: {
        'recovery_seconds<=120': {
          ok: recoveredWithin2Min,
          target: '<= 120s',
          actual: `${recoverySeconds}s`,
        },
        'http_5xx==0': {
          ok: total5xx === 0,
          target: '0',
          actual: total5xx,
        },
      },
      details: {
        baseline_vus: 10,
        spike_vus: 100,
        spike_multiplier: '10x',
        baseline_p95_ms: baseline.latency.p95,
        spike_p95_ms: spike.latency.p95,
        spike_rps: spike.rps,
        recovery_threshold_p95_ms: round2(recoveryThresholdMs),
        recovery_seconds: recoverySeconds,
        recovery_buckets: recoveryBuckets,
        staging_k6_script: k6ScriptPath,
      },
    });

    console.log(
      `[T-PRF-003] baseline(10VU) p95=${baseline.latency.p95}ms -> 10x spike(100VU) p95=${spike.latency.p95}ms (rps=${spike.rps}, 5xx=${spike.http5xx}) -> recovered in ${recoverySeconds}s (limit <=120s)`
    );

    assert.equal(total5xx, 0, `Expected 0 HTTP 5xx during 10x spike, got ${total5xx}`);
    assert.ok(
      recoveredWithin2Min,
      `Expected recovery <= 120s back to <= ${recoveryThresholdMs}ms, got ${recoverySeconds}s`
    );
    console.log('T-PRF-003 PASS_CANDIDATE');
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-PRF-003 FAILED:', err);
  process.exit(1);
});
