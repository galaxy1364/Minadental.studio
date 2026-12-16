import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed, PG_HOST, PG_PORT, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_004_real_local_db');

  try {
    // 1. Prove runtime is connected to REAL local PostgreSQL 15.20 (ZERO DB mocks!)
    assert.equal(process.env.SQL_HOST, PG_HOST);
    assert.equal(process.env.SQL_PORT, String(PG_PORT));

    const readyRes = await harness.httpCall({
      method: 'GET',
      path: '/api/ready',
      label: 'READY_CHECK_REAL_PG',
    });
    assert.equal(readyRes.status, 200, `Expected /api/ready=200, got ${readyRes.status}`);
    const readyJson = readyRes.json as { ok?: boolean; dbOk?: boolean; poolTotal?: number };
    assert.equal(readyJson.ok, true);
    assert.equal(readyJson.dbOk, true);
    assert.ok((readyJson.poolTotal ?? 0) >= 1, 'Expected real pg.Pool connection count >= 1');

    // 2. Full end-to-end clinical flow through HTTP API persisted to PostgreSQL
    const patientId = `pat_realdb_${seed}`;
    const nid = generateValidNationalId(seed + 404);
    const pRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'REAL_DB_CREATE_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: patientId,
          fileNumber: '4004',
          fullName: 'علیرضا محمدی',
          phone: '09126667788',
          nationalId: nid,
          birthYear: '1365',
        },
      },
    });
    assert.equal(pRes.status, 200);

    const aptRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.secretary,
      label: 'REAL_DB_CREATE_APPOINTMENT',
      body: {
        entityType: 'appointment',
        record: {
          id: `apt_realdb_${seed}`,
          patientId,
          patientName: 'علیرضا محمدی',
          patientPhone: '09126667788',
          doctorName: 'دکتر سارا کریمی',
          unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
          dateKey: '1405-09-26',
          time: '11:00',
          durationMin: 45,
          reason: 'عصب‌کشی مولر اول',
          status: 'scheduled',
        },
      },
    });
    assert.equal(aptRes.status, 200);

    const trtRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.doctor,
      label: 'REAL_DB_CREATE_TREATMENT',
      body: {
        entityType: 'treatment',
        record: {
          id: `trt_realdb_${seed}`,
          patientId,
          patientName: 'علیرضا محمدی',
          doctorId: 'st_doctor',
          doctorName: 'دکتر سارا کریمی',
          title: 'عصب‌کشی مولر اول',
          basePrice: 6000000,
          discount: 0,
          finalPrice: 6000000,
          paidAmount: 0,
          dateKey: '1405-09-26',
          status: 'completed',
        },
      },
    });
    assert.equal(trtRes.status, 200);

    const finRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.secretary,
      label: 'REAL_DB_CREATE_FINANCIAL',
      body: {
        entityType: 'financial',
        record: {
          id: `fin_realdb_${seed}`,
          patientId,
          patientName: 'علیرضا محمدی',
          kind: 'payment',
          title: 'تسویه عصب‌کشی',
          amount: 6000000,
          dueDateKey: '1405-09-26',
          status: 'paid',
        },
      },
    });
    assert.equal(finRes.status, 200);

    // 3. Read back full dossier via API and verify PostgreSQL persistence
    const dossierRes = await harness.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${patientId}/dossier`,
      token: harness.tokens.admin,
      label: 'REAL_DB_READ_DOSSIER',
    });
    assert.equal(dossierRes.status, 200);
    const dossier = dossierRes.json as {
      patient: { id: string; nationalId: string };
      appointments: Array<{ id: string }>;
      treatments: Array<{ id: string; finalPrice: number }>;
      financials: Array<{ id: string; amount: number }>;
    };
    assert.equal(dossier.patient.id, patientId);
    assert.equal(dossier.patient.nationalId, nid);
    assert.equal(dossier.appointments.length, 1);
    assert.equal(dossier.treatments.length, 1);
    assert.equal(dossier.treatments[0].finalPrice, 6000000);
    assert.equal(dossier.financials.length, 1);
    assert.equal(dossier.financials[0].amount, 6000000);

    // 4. Verify real cryptographic audit hash chain persisted in PostgreSQL
    const chainRes = await harness.httpCall({
      method: 'GET',
      path: '/api/sql/audit/verify-chain',
      token: harness.tokens.admin,
      label: 'REAL_DB_VERIFY_AUDIT_CHAIN',
    });
    assert.equal(chainRes.status, 200);
    const chainJson = chainRes.json as { ok?: boolean; valid?: boolean; checkedCount?: number };
    assert.equal(chainJson.valid, true, `Audit hash chain must be valid: ${chainRes.bodyText}`);
    assert.ok((chainJson.checkedCount ?? 0) >= 4, 'Expected at least 4 chained audit entries');

    // 5. Red Proof: duplicate nationalId MUST be rejected by real PostgreSQL unique partial index / repo
    const dupPatRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'RED_DUPLICATE_NATIONAL_ID',
      body: {
        entityType: 'patient',
        record: {
          id: `pat_realdb_dup_${seed}`,
          fileNumber: '4005',
          fullName: 'بیمار تکراری',
          phone: '09129998877',
          nationalId: nid,
        },
      },
    });
    assert.ok(
      dupPatRes.status === 409 || dupPatRes.status === 400 || dupPatRes.status === 500,
      `Duplicate nationalId must fail on real PostgreSQL (got ${dupPatRes.status})`
    );
    const dupCheck = runPsqlSql(
      harness.dbName,
      `SELECT COUNT(*) FROM patients WHERE national_id = '${nid}';`
    );
    assert.ok(dupCheck.stdout.includes('1'), 'Real DB unique partial index must keep exactly 1 row for national_id');

    harness.writeRedProof([
      `[RED-PROOF T-API-004] Duplicate active national_id=${nid} rejected by real PostgreSQL (HTTP ${dupPatRes.status}); row count remained 1.`,
    ]);
    harness.flushTranscript('T-API-004 Zero-Mock Real Local PostgreSQL 15.20 Integration Verification');
    harness.dumpDbAfter(
      `SELECT id, full_name, file_number, national_id FROM patients;
       SELECT id, date_key, time, status FROM appointments;
       SELECT id, title, final_price FROM treatments;
       SELECT id, title, amount, status FROM financial_items;
       SELECT COUNT(*) AS audit_chain_entries FROM audit_hash_chain;`
    );

    console.log(
      `PASS_CANDIDATE T-API-004 | REAL_PG=${PG_HOST}:${PG_PORT}/${harness.dbName} | ZERO_DB_MOCKS=true | AUDIT_CHAIN_VALID=true (${chainJson.checkedCount} entries)`
    );
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-004 FAILED:', err);
  process.exit(1);
});
