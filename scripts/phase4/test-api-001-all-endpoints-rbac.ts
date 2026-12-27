import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed } from '../phase3/pgLocalHelper.ts';

interface DiscoveredRoute {
  method: string;
  path: string;
}

const PUBLIC_API_PATTERNS: RegExp[] = [
  /^\/api\/health$/,
  /^\/api\/ready$/,
  /^\/api\/auth\/staff-login$/,
  /^\/api\/auth\/otp\/request$/,
  /^\/api\/auth\/otp\/verify$/,
  /^\/api\/consent\/public\//,
  /^\/api\/consent\/verify\//,
  /^\/api\/intake\/public\//,
  /^\/api\/booking\/public\//,
  /^\/api\/lab\/public\//,
  /^\/api\/platform\//,
  /^\/api\/ios\/webclip\.mobileconfig$/,
  /^\/api\/sms\/status$/,
  /^\/api\/sms\/webhook\/incoming$/,
];

const ADMIN_ONLY_PATHS = new Set<string>([
  'GET /api/sql/audit',
  'GET /api/sql/observability',
  'GET /api/sql/audit/verify-chain',
  'POST /api/auth/staff-password',
  'POST /api/sql/security/set-password',
  'POST /api/sql/security/unlock',
  'GET /api/sql/patients/archived',
  'POST /api/sql/patients/:id/restore',
  'DELETE /api/sql/attachments/:id',
  'DELETE /api/sql/consents/:id',
  'DELETE /api/sql/entity/:type/:id',
  'PUT /api/sql/catalogs',
  'POST /api/sql/diagnostics/benchmark',
  'POST /api/sql/backups',
  'POST /api/sql/restore',
  'POST /api/sql/backups/server-auto-now',
  'GET /api/sql/backups/export-full',
  'POST /api/contracts/sandbox/:provider',
  'POST /api/github/sync-push',
]);

const FINANCE_PROTECTED_PATHS = new Set<string>([
  'GET /api/sql/financials/page',
  'GET /api/sql/financials/search',
  'GET /api/sql/financials/z-report',
  'GET /api/sql/tax-invoices',
  'POST /api/sql/tax-invoices',
  'POST /api/sql/tax-invoices/:id/correct',
  'POST /api/sql/tax-invoices/:id/cancel',
  'POST /api/sql/tax-invoices/queue/dispatch',
]);

function isPublicApi(routePath: string): boolean {
  return PUBLIC_API_PATTERNS.some((re) => re.test(routePath));
}

function materializePath(routePath: string, samplePatientId: string): string {
  return routePath
    .replace(':id', samplePatientId)
    .replace(':type', 'patient')
    .replace(':token', 'nonexistent_token_phase4')
    .replace(':trackingCode', 'TRK-NONEXISTENT-404')
    .replace(':provider', 'sms');
}

function discoverExpressApiRoutes(app: unknown): DiscoveredRoute[] {
  const router = (app as { _router?: { stack?: Array<{ route?: { path: string | string[]; methods: Record<string, boolean> } }> } })._router;
  const stack = router?.stack || [];
  const routes: DiscoveredRoute[] = [];
  const seen = new Set<string>();

  for (const layer of stack) {
    if (!layer.route) continue;
    const rawPaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
    const methods = Object.keys(layer.route.methods)
      .filter((m) => layer.route?.methods[m])
      .map((m) => m.toUpperCase());

    for (const p of rawPaths) {
      if (typeof p !== 'string' || !p.startsWith('/api/')) continue;
      for (const method of methods) {
        const key = `${method} ${p}`;
        if (!seen.has(key)) {
          seen.add(key);
          routes.push({ method, path: p });
        }
      }
    }
  }
  return routes.sort((a, b) => `${a.path}:${a.method}`.localeCompare(`${b.path}:${b.method}`));
}

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_001_rbac');
  const redProofLines: string[] = [];

  try {
    // 1. Seed a real patient through API (Happy Path)
    const samplePatientId = `pat_rbac_${seed}`;
    const validNid = generateValidNationalId(seed + 101);
    const createPat = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'HAPPY_CREATE_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: samplePatientId,
          fileNumber: '4001',
          fullName: 'بیمار تست دسترسی',
          phone: '09123334455',
          nationalId: validNid,
          birthYear: '1370',
          medicalAlerts: 'ندارد',
        },
      },
    });
    assert.equal(createPat.status, 200, `Expected 200 creating seed patient, got ${createPat.status}: ${createPat.bodyText}`);

    // 2. Discover 100% of registered Express /api/* endpoints dynamically
    const allApiRoutes = discoverExpressApiRoutes(harness.app);
    assert.ok(allApiRoutes.length >= 60, `Expected >=60 registered /api/* endpoints, discovered ${allApiRoutes.length}`);

    const testedRoutes = new Set<string>();
    let protectedCount = 0;
    let publicCount = 0;
    let adminOnlyChecked = 0;
    let financeChecked = 0;

    for (const route of allApiRoutes) {
      const key = `${route.method} ${route.path}`;
      const concretePath = materializePath(route.path, samplePatientId);

      // Special handling for SSE endpoint (never hang on open stream!)
      if (route.path === '/api/sql/events') {
        const unauth = await harness.httpCall({
          method: 'GET',
          path: '/api/sql/events',
          label: 'SSE_UNAUTH',
        });
        assert.equal(unauth.status, 401, 'SSE /api/sql/events must reject unauthenticated requests with 401');

        const ctrl = new AbortController();
        const sseRes = await fetch(`${harness.baseUrl}/api/sql/events`, {
          headers: { Authorization: `Bearer ${harness.tokens.admin}` },
          signal: ctrl.signal,
        });
        assert.equal(sseRes.status, 200, 'SSE /api/sql/events must allow authenticated admin');
        assert.ok(
          (sseRes.headers.get('content-type') || '').includes('text/event-stream'),
          'SSE must return text/event-stream'
        );
        ctrl.abort();
        testedRoutes.add(key);
        protectedCount += 1;
        continue;
      }

      if (isPublicApi(route.path)) {
        publicCount += 1;
        const pubRes = await harness.httpCall({
          method: route.method,
          path: concretePath,
          body: route.method === 'POST' ? {} : undefined,
          label: `PUBLIC_${route.method}`,
        });
        // Public routes must respond cleanly (no 5xx unhandled crashes)
        assert.ok(
          pubRes.status < 500,
          `Public endpoint ${key} crashed with HTTP ${pubRes.status}: ${pubRes.bodyText}`
        );
        testedRoutes.add(key);
        continue;
      }

      // Protected endpoint: MUST reject unauthenticated, forged token, and inactive staff!
      protectedCount += 1;
      const unauth = await harness.httpCall({
        method: route.method,
        path: concretePath,
        body: route.method === 'POST' || route.method === 'PUT' ? {} : undefined,
        label: `UNAUTH_${route.method}`,
      });
      assert.equal(
        unauth.status,
        401,
        `Protected endpoint ${key} MUST return 401 without token (got ${unauth.status})`
      );

      const invalidTok = await harness.httpCall({
        method: route.method,
        path: concretePath,
        token: harness.tokens.invalid,
        body: route.method === 'POST' || route.method === 'PUT' ? {} : undefined,
        label: `INVALID_TOK_${route.method}`,
      });
      assert.equal(
        invalidTok.status,
        401,
        `Protected endpoint ${key} MUST return 401 with forged token (got ${invalidTok.status})`
      );

      const inactiveRes = await harness.httpCall({
        method: route.method,
        path: concretePath,
        token: harness.tokens.inactive,
        body: route.method === 'POST' || route.method === 'PUT' ? {} : undefined,
        label: `INACTIVE_${route.method}`,
      });
      assert.equal(
        inactiveRes.status,
        403,
        `Protected endpoint ${key} MUST return 403 for inactive staff (got ${inactiveRes.status})`
      );

      // Admin-only routes MUST reject Doctor & Secretary with 403
      if (ADMIN_ONLY_PATHS.has(key)) {
        adminOnlyChecked += 1;
        const docRes = await harness.httpCall({
          method: route.method,
          path: concretePath,
          token: harness.tokens.doctor,
          body: route.method === 'POST' || route.method === 'PUT' ? {} : undefined,
          label: `RBAC_DOC_DENY_${route.method}`,
        });
        assert.equal(
          docRes.status,
          403,
          `Admin-only endpoint ${key} MUST deny Doctor with 403 (got ${docRes.status})`
        );

        const secRes = await harness.httpCall({
          method: route.method,
          path: concretePath,
          token: harness.tokens.secretary,
          body: route.method === 'POST' || route.method === 'PUT' ? {} : undefined,
          label: `RBAC_SEC_DENY_${route.method}`,
        });
        assert.equal(
          secRes.status,
          403,
          `Admin-only endpoint ${key} MUST deny Secretary with 403 (got ${secRes.status})`
        );
      }

      // Finance routes MUST deny Doctor (who has no finance_view/finance_manage) with 403
      if (FINANCE_PROTECTED_PATHS.has(key)) {
        financeChecked += 1;
        const docFin = await harness.httpCall({
          method: route.method,
          path: concretePath,
          token: harness.tokens.doctor,
          body: route.method === 'POST' ? {} : undefined,
          label: `RBAC_DOC_FIN_DENY_${route.method}`,
        });
        assert.equal(
          docFin.status,
          403,
          `Finance endpoint ${key} MUST deny Doctor with 403 (got ${docFin.status})`
        );
      }

      testedRoutes.add(key);
    }

    // 3. Invalid & Boundary Input Matrix
    const malformedJsonRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      body: '{"entityType": "patient", broken_json',
      label: 'INVALID_MALFORMED_JSON',
    });
    assert.equal(malformedJsonRes.status, 400, 'Malformed JSON must return 400');

    const protoPollRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      body: '{"entityType":"patient","record":{"id":"p_evil","__proto__":{"isAdmin":true}}}',
      label: 'INVALID_PROTO_POLLUTION',
    });
    assert.equal(protoPollRes.status, 400, 'Prototype pollution payload must return 400');

    const overlongIdRes = await harness.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${'x'.repeat(101)}/dossier`,
      token: harness.tokens.admin,
      label: 'BOUNDARY_OVERLONG_ID',
    });
    assert.equal(overlongIdRes.status, 400, '101-char patientId boundary must return 400');

    const clampPageRes = await harness.httpCall({
      method: 'GET',
      path: '/api/sql/patients/page?limit=999999',
      token: harness.tokens.admin,
      label: 'BOUNDARY_CLAMP_LIMIT',
    });
    assert.equal(clampPageRes.status, 200, 'Boundary limit=999999 must clamp cleanly to 200');

    const badZDateRes = await harness.httpCall({
      method: 'GET',
      path: '/api/sql/financials/z-report?dateKey=not-a-date',
      token: harness.tokens.admin,
      label: 'INVALID_ZREPORT_DATE',
    });
    assert.equal(badZDateRes.status, 400, 'Invalid Z-report Jalali date must return 400');

    // Happy path role verification: Secretary CAN read Z-report & finance page, Doctor CANNOT
    const secZReport = await harness.httpCall({
      method: 'GET',
      path: '/api/sql/financials/z-report',
      token: harness.tokens.secretary,
      label: 'HAPPY_SEC_ZREPORT',
    });
    assert.equal(secZReport.status, 200, 'Secretary with finance_view must access Z-report');

    // Doctor dossier view MUST strip financials array!
    const docDossier = await harness.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${samplePatientId}/dossier`,
      token: harness.tokens.doctor,
      label: 'RBAC_DOC_DOSSIER_NO_FINANCE',
    });
    assert.equal(docDossier.status, 200);
    const docDossierObj = docDossier.json as { financials?: unknown[] };
    assert.deepEqual(docDossierObj.financials, [], 'Doctor without finance_view must receive empty financials in dossier');

    // Secretary discount cap (>10%) MUST be blocked with 403
    const secHighDiscount = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.secretary,
      label: 'RED_SEC_DISCOUNT_OVER_10PCT',
      body: {
        entityType: 'treatment',
        record: {
          id: `trt_disc_${seed}`,
          patientId: samplePatientId,
          patientName: 'بیمار تست دسترسی',
          doctorName: 'دکتر سارا کریمی',
          title: 'عصب‌کشی',
          basePrice: 5000000,
          discount: 1500000,
          finalPrice: 3500000,
          dateKey: '1405-09-23',
          status: 'completed',
        },
      },
    });
    assert.equal(secHighDiscount.status, 403, 'Secretary >10% discount must be rejected with 403');

    // Assert ZERO uncovered endpoints
    const uncovered = allApiRoutes.filter((r) => !testedRoutes.has(`${r.method} ${r.path}`));
    assert.equal(uncovered.length, 0, `Uncovered API endpoints found: ${JSON.stringify(uncovered)}`);

    redProofLines.push(
      `[RED-PROOF T-API-001] Unauthenticated rejected on all ${protectedCount} protected endpoints (HTTP 401)`,
      `[RED-PROOF T-API-001] Forged Bearer token rejected on all ${protectedCount} protected endpoints (HTTP 401)`,
      `[RED-PROOF T-API-001] Inactive staff rejected on all ${protectedCount} protected endpoints (HTTP 403)`,
      `[RED-PROOF T-API-001] Admin-only endpoints denied Doctor & Secretary: ${adminOnlyChecked}/${adminOnlyChecked} (HTTP 403)`,
      `[RED-PROOF T-API-001] Finance endpoints denied Doctor: ${financeChecked}/${financeChecked} (HTTP 403)`,
      `[RED-PROOF T-API-001] Malformed JSON -> 400, Prototype Pollution -> 400, Overlong ID -> 400, Secretary >10% discount -> 403`
    );
    harness.writeRedProof(redProofLines);
    harness.flushTranscript(
      `T-API-001 Endpoint & RBAC Coverage Matrix: discovered=${allApiRoutes.length}, tested=${testedRoutes.size}, uncovered=${uncovered.length}, protected=${protectedCount}, public=${publicCount}`
    );
    harness.dumpDbAfter(
      `SELECT id, full_name, file_number FROM patients WHERE id = '${samplePatientId}';`
    );

    console.log(
      `PASS_CANDIDATE T-API-001 | TOTAL_ENDPOINTS=${allApiRoutes.length} | TESTED=${testedRoutes.size} | UNCOVERED_ENDPOINTS=0 | PROTECTED=${protectedCount} | PUBLIC=${publicCount} | ADMIN_ONLY_DENIALS=${adminOnlyChecked} | FINANCE_DENIALS=${financeChecked}`
    );
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-001 FAILED:', err);
  process.exit(1);
});
