import assert from 'node:assert/strict';
import {
  bootPhase8Api,
  createSeededRng,
  runConcurrentHttpLoad,
  seedScaleClinicDataset,
  verifyStagingK6ScriptExists,
  writeK6SummaryArtifact,
  type ConcurrentRequestSpec,
} from './perfHarness.ts';

async function main() {
  const k6ScriptPath = verifyStagingK6ScriptExists('k6-load-5x.js');
  const harness = await bootPhase8Api('prf002');
  try {
    const seeded = seedScaleClinicDataset(harness.dbName, {
      patients: 5000,
      appointments: 15000,
      treatments: 3000,
      financials: 3000,
    });

    const rng = createSeededRng();
    const searchTerms = ['مرادی', 'حسینی', '0912100', '10015', 'کریمی'];

    // 5x real peak clinic concurrency (baseline 10 concurrent clinic users -> 50 concurrent VUs)
    const vus5x = 50;
    const result = await runConcurrentHttpLoad({
      baseUrl: harness.baseUrl,
      vus: vus5x,
      totalRequests: 1200,
      buildRequest: (vuId, iter): ConcurrentRequestSpec => {
        const pick = rng();
        const patNum = 1 + Math.floor(rng() * 5000);
        const patId = `pat-scale-${String(patNum).padStart(5, '0')}`;

        if (pick < 0.30) {
          return {
            label: 'GET /api/sql/patients/page',
            method: 'GET',
            path: '/api/sql/patients/page?limit=50',
            token: harness.tokens.admin,
          };
        }
        if (pick < 0.55) {
          const term = searchTerms[Math.floor(rng() * searchTerms.length)];
          return {
            label: 'GET /api/sql/patients/search',
            method: 'GET',
            path: `/api/sql/patients/search?q=${encodeURIComponent(term)}`,
            token: harness.tokens.secretary,
          };
        }
        if (pick < 0.78) {
          return {
            label: 'GET /api/sql/patients/:id/dossier',
            method: 'GET',
            path: `/api/sql/patients/${patId}/dossier`,
            token: harness.tokens.doctor,
          };
        }
        if (pick < 0.94) {
          return {
            label: 'GET /api/sql/revision',
            method: 'GET',
            path: '/api/sql/revision',
            token: harness.tokens.admin,
          };
        }
        return {
          label: 'POST /api/sql/entity (reminder)',
          method: 'POST',
          path: '/api/sql/entity',
          token: harness.tokens.admin,
          body: {
            entityType: 'reminder',
            record: {
              id: `rem-p8-002-${vuId}-${iter}`,
              title: `پیگیری بار ۵x #${vuId}-${iter}`,
              dueDateKey: '1405-06-20',
              category: 'followup',
              priority: 'medium',
              done: false,
            },
          },
        };
      },
    });

    const zero5xx = result.http5xx === 0;
    const errRateOk = result.errorRate < 0.001; // < 0.1%

    writeK6SummaryArtifact({
      testId: 'T-PRF-002',
      scenario: 'load_5x_peak_clinic_users',
      vusMax: vus5x,
      load: result,
      checks: {
        'staging k6-load-5x.js validated': { passes: 1, fails: 0 },
        'zero HTTP 5xx under 5x load': { passes: zero5xx ? 1 : 0, fails: zero5xx ? 0 : 1 },
        'error rate < 0.1%': { passes: errRateOk ? 1 : 0, fails: errRateOk ? 0 : 1 },
      },
      thresholds: {
        'http_5xx==0': { ok: zero5xx, target: '0', actual: result.http5xx },
        'http_req_failed<0.001': {
          ok: errRateOk,
          target: '< 0.1%',
          actual: `${(result.errorRate * 100).toFixed(3)}%`,
        },
      },
      details: {
        baseline_clinic_vus: 10,
        load_multiplier: '5x',
        active_vus: vus5x,
        dataset: seeded,
        staging_k6_script: k6ScriptPath,
        statusCounts: result.statusCounts,
        endpointLatencies: result.endpointLatencies,
      },
    });

    console.log(
      `[T-PRF-002] 5x load (${vus5x} VUs) reqs=${result.totalRequests} rps=${result.rps} ` +
        `med=${result.latency.med}ms p95=${result.latency.p95}ms 5xx=${result.http5xx} errRate=${(result.errorRate * 100).toFixed(3)}%`
    );

    assert.equal(result.http5xx, 0, `Expected 0 HTTP 5xx under 5x load, got ${result.http5xx}`);
    assert.ok(
      result.errorRate < 0.001,
      `Expected error rate < 0.1%, got ${(result.errorRate * 100).toFixed(3)}%`
    );
    console.log('T-PRF-002 PASS_CANDIDATE');
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-PRF-002 FAILED:', err);
  process.exit(1);
});
