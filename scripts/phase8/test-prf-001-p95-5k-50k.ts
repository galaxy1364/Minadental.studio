import assert from 'node:assert/strict';
import {
  bootPhase8Api,
  createSeededRng,
  runConcurrentHttpLoad,
  seedScaleClinicDataset,
  writeK6SummaryArtifact,
  type ConcurrentRequestSpec,
} from './perfHarness.ts';

async function main() {
  const harness = await bootPhase8Api('prf001');
  try {
    const seeded = seedScaleClinicDataset(harness.dbName, {
      patients: 5000,
      appointments: 50000,
      treatments: 5000,
      financials: 5000,
    });
    assert.equal(seeded.patients, 5000, 'Expected exact 5,000 patients in PG15');
    assert.equal(seeded.appointments, 50000, 'Expected exact 50,000 appointments in PG15');

    const rng = createSeededRng();
    const searchTerms = ['مرادی', 'حسینی', 'کریمی', '0912100', '10042', 'رضایی', 'احمدی'];

    // Warmup 15 requests so connection pool and statement caches are hot
    await runConcurrentHttpLoad({
      baseUrl: harness.baseUrl,
      vus: 5,
      totalRequests: 15,
      buildRequest: () => ({
        label: 'warmup',
        method: 'GET',
        path: '/api/sql/patients/page?limit=25',
        token: harness.tokens.admin,
      }),
    });

    // Main realistic clinical workload against 5,000 patients & 50,000 appointments
    const result = await runConcurrentHttpLoad({
      baseUrl: harness.baseUrl,
      vus: 15,
      totalRequests: 320,
      buildRequest: (vuId, iter): ConcurrentRequestSpec => {
        const pick = rng();
        const patNum = 1 + Math.floor(rng() * 5000);
        const patId = `pat-scale-${String(patNum).padStart(5, '0')}`;

        if (pick < 0.25) {
          return {
            label: 'GET /api/sql/patients/page',
            method: 'GET',
            path: '/api/sql/patients/page?limit=50',
            token: harness.tokens.admin,
          };
        }
        if (pick < 0.50) {
          const term = searchTerms[Math.floor(rng() * searchTerms.length)];
          return {
            label: 'GET /api/sql/patients/search',
            method: 'GET',
            path: `/api/sql/patients/search?q=${encodeURIComponent(term)}`,
            token: harness.tokens.secretary,
          };
        }
        if (pick < 0.72) {
          return {
            label: 'GET /api/sql/patients/:id/dossier',
            method: 'GET',
            path: `/api/sql/patients/${patId}/dossier`,
            token: harness.tokens.doctor,
          };
        }
        if (pick < 0.86) {
          return {
            label: 'GET /api/sql/revision',
            method: 'GET',
            path: '/api/sql/revision',
            token: harness.tokens.admin,
          };
        }
        if (pick < 0.94) {
          return {
            label: 'GET /api/sql/financials/page',
            method: 'GET',
            path: '/api/sql/financials/page?limit=50',
            token: harness.tokens.admin,
          };
        }
        return {
          label: 'POST /api/sql/entity (appointment)',
          method: 'POST',
          path: '/api/sql/entity',
          token: harness.tokens.secretary,
          body: {
            entityType: 'appointment',
            record: {
              id: `apt-p8-001-${vuId}-${iter}`,
              patientId: patId,
              patientName: `بیمار ${patNum}`,
              patientPhone: '09120001122',
              doctorName: 'دکتر مهدی امیری',
              unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
              dateKey: `1406-${String(1 + ((vuId - 1) % 12)).padStart(2, '0')}-${String(1 + ((iter - 1) % 28)).padStart(2, '0')}`,
              time: `${String(9 + Math.floor((vuId - 1) / 3)).padStart(2, '0')}:${String(((vuId - 1) % 3) * 15).padStart(2, '0')}`,
              durationMin: 30,
              reason: 'ویزیت عملکردی',
              status: 'scheduled',
            },
          },
        };
      },
    });

    const p95Ok = result.latency.p95 < 300;
    const zero5xx = result.http5xx === 0;
    const zeroErr = result.failedRequests === 0;

    writeK6SummaryArtifact({
      testId: 'T-PRF-001',
      scenario: 'api_p95_5k_patients_50k_appointments',
      vusMax: 15,
      load: result,
      checks: {
        'dataset has 5,000 patients and 50,000 appointments': { passes: 1, fails: 0 },
        'p95 API latency < 300ms': { passes: p95Ok ? 1 : 0, fails: p95Ok ? 0 : 1 },
        'zero HTTP 5xx': { passes: zero5xx ? 1 : 0, fails: zero5xx ? 0 : 1 },
        'zero failed requests': { passes: zeroErr ? 1 : 0, fails: zeroErr ? 0 : 1 },
      },
      thresholds: {
        'http_req_duration_p95<300': {
          ok: p95Ok,
          target: '< 300ms',
          actual: `${result.latency.p95}ms`,
        },
        'http_5xx==0': {
          ok: zero5xx,
          target: '0',
          actual: result.http5xx,
        },
      },
      details: {
        dataset: seeded,
        statusCounts: result.statusCounts,
        endpointLatencies: result.endpointLatencies,
      },
    });

    console.log(
      `[T-PRF-001] dataset=5000 patients / 50000 appointments (seed=${seeded.seedMs}ms) ` +
        `reqs=${result.totalRequests} rps=${result.rps} med=${result.latency.med}ms p95=${result.latency.p95}ms p99=${result.latency.p99}ms 5xx=${result.http5xx}`
    );
    for (const [ep, st] of Object.entries(result.endpointLatencies)) {
      console.log(`  - ${ep}: count=${st.count} med=${st.med}ms p95=${st.p95}ms max=${st.max}ms`);
    }

    assert.equal(result.http5xx, 0, `Expected 0 HTTP 5xx, got ${result.http5xx}`);
    assert.equal(result.failedRequests, 0, `Expected 0 failed requests, got ${result.failedRequests}`);
    assert.ok(result.latency.p95 < 300, `Expected API p95 < 300ms, got ${result.latency.p95}ms`);
    console.log('T-PRF-001 PASS_CANDIDATE');
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-PRF-001 FAILED:', err);
  process.exit(1);
});
