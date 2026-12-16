import assert from 'node:assert/strict';
import { bootPhase7SecHarness } from './secHarness.ts';

type RoleKey = 'anonymous' | 'inactive' | 'secretary' | 'doctor' | 'admin';

interface MatrixCase {
  id: string;
  method: string;
  path: string;
  body?: unknown;
  expected: Record<RoleKey, number[]>;
}

async function main() {
  const h = await bootPhase7SecHarness('003_rbac_matrix');

  try {
    // Seed a patient as admin so delete/dossier endpoints have a concrete target
    const seedPat = await h.pocHttpCall({
      title: 'Setup: Create patient target for RBAC matrix',
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      body: {
        entityType: 'patient',
        record: {
          id: 'pat_rbac_target',
          fileNumber: '9001',
          fullName: 'بیمار تست ماتریس',
          phone: '09123334455',
        },
      },
      expectedStatus: 200,
    });
    assert.equal(seedPat.status, 200);

    // Seed a financial item so doctor redaction in /api/sql/bootstrap can be verified
    const seedFin = await h.pocHttpCall({
      title: 'Setup: Create financial record for RBAC field redaction test',
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      body: {
        entityType: 'financial',
        record: {
          id: 'fin_rbac_secret',
          patientId: 'pat_rbac_target',
          patientName: 'بیمار تست ماتریس',
          kind: 'payment',
          title: 'پرداخت نقدی تست',
          amount: 1500000,
          dueDateKey: '1405-09-25',
          status: 'paid',
        },
      },
      expectedStatus: 200,
    });
    assert.equal(seedFin.status, 200);

    const roleTokens: Record<RoleKey, string | undefined> = {
      anonymous: undefined,
      inactive: h.tokens.inactive,
      secretary: h.tokens.secretary,
      doctor: h.tokens.doctor,
      admin: h.tokens.admin,
    };

    const cases: MatrixCase[] = [
      {
        id: 'GET /api/sql/bootstrap',
        method: 'GET',
        path: '/api/sql/bootstrap',
        expected: { anonymous: [401], inactive: [403], secretary: [200], doctor: [200], admin: [200] },
      },
      {
        id: 'GET /api/sql/audit (Admin-only)',
        method: 'GET',
        path: '/api/sql/audit',
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [200] },
      },
      {
        id: 'GET /api/sql/observability (Admin-only)',
        method: 'GET',
        path: '/api/sql/observability',
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [200] },
      },
      {
        id: 'GET /api/sql/audit/verify-chain (Admin-only)',
        method: 'GET',
        path: '/api/sql/audit/verify-chain',
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [200] },
      },
      {
        id: 'POST /api/auth/staff-password (Admin-only)',
        method: 'POST',
        path: '/api/auth/staff-password',
        body: { staffId: 'st_secretary', newPassword: 'RbacTestPassword2026' },
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [200] },
      },
      {
        id: 'POST /api/security/remote-wipe (Admin-only)',
        method: 'POST',
        path: '/api/security/remote-wipe',
        body: { scope: 'staff', targetStaffId: 'st_wipe_dummy', reason: 'rbac_check' },
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [200] },
      },
      {
        id: 'POST /api/contracts/sandbox/sms (Admin-only)',
        method: 'POST',
        path: '/api/contracts/sandbox/sms',
        body: { endpointUrl: 'http://169.254.169.254/latest', payload: { phone: '09120000000' } },
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [400] },
      },
      {
        id: 'POST /api/sql/entity [staff escalate] (Admin-only)',
        method: 'POST',
        path: '/api/sql/entity',
        body: {
          entityType: 'staff',
          record: {
            id: 'st_escalate_attempt',
            name: 'کاربر غیرمجاز',
            email: 'escalate@minadental.local',
            role: 'admin',
            shareModel: 'percentage',
            sharePercent: 50,
            active: true,
          },
        },
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [200] },
      },
      {
        id: 'DELETE /api/sql/entity/patient/:id (Admin + Delete Lock)',
        method: 'DELETE',
        path: '/api/sql/entity/patient/pat_rbac_target',
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [423] },
      },
      {
        id: 'POST /api/sql/entity [cross-tenant clinicId IDOR]',
        method: 'POST',
        path: '/api/sql/entity',
        body: {
          entityType: 'patient',
          record: {
            id: 'pat_cross_tenant',
            clinicId: 'tenant_foreign_999',
            fullName: 'Cross Tenant',
            phone: '09129998877',
          },
        },
        expected: { anonymous: [401], inactive: [403], secretary: [403], doctor: [403], admin: [403] },
      },
    ];

    const roles: RoleKey[] = ['anonymous', 'inactive', 'secretary', 'doctor', 'admin'];
    const matrixTable: string[] = [
      '=== RBAC ACCESS MATRIX (Role x Endpoint x Action) ===',
      `Endpoint | ${roles.join(' | ')}`,
      '-'.repeat(96),
    ];

    let totalCells = 0;
    for (const c of cases) {
      const rowStatuses: string[] = [];
      for (const role of roles) {
        totalCells += 1;
        const r = await h.pocHttpCall({
          title: `RBAC [${role}] -> ${c.id}`,
          method: c.method,
          path: c.path,
          token: roleTokens[role],
          body: c.body,
          expectedStatus: c.expected[role],
        });
        assert.ok(
          c.expected[role].includes(r.status),
          `RBAC violation on ${c.id} for role=${role}: expected ${c.expected[role].join('/')}, got ${r.status}`
        );

        // Verify server-side financial redaction for doctor without finance_view
        if (c.id === 'GET /api/sql/bootstrap' && role === 'doctor') {
          const boot = r.json as { financials?: unknown[] };
          assert.equal(
            Array.isArray(boot?.financials) ? boot.financials.length : -1,
            0,
            'Doctor without finance_view must receive redacted empty financials[]'
          );
        }
        if (c.id === 'GET /api/sql/bootstrap' && role === 'admin') {
          const boot = r.json as { financials?: unknown[] };
          assert.ok(
            Array.isArray(boot?.financials) && boot.financials.length >= 1,
            'Admin must receive full financials[]'
          );
        }

        rowStatuses.push(`${r.status}(OK)`);
      }
      matrixTable.push(`${c.id} | ${rowStatuses.join(' | ')}`);
    }

    h.flushPocArtifact('T-SEC-003', 'Role x Endpoint x Action RBAC Access Matrix', [
      matrixTable.join('\n'),
    ]);
    console.log(`T-SEC-003 PASS_CANDIDATE: Verified all ${totalCells} RBAC matrix cells (5 roles x ${cases.length} endpoints/actions) + doctor financial redaction.`);
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-003 FAILED:', err);
  process.exit(1);
});
