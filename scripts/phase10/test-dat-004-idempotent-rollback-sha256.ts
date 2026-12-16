import assert from 'node:assert/strict';
import type { MigrationSourceDataset } from '../../src/domain/dataMigration.ts';
import type { FullClinicReconciliationDto } from '../../src/db/clinicRepo.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function main() {
  const h = await bootPhase10Harness('004_idempotent_rollback');

  try {
    const preRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/migration/state-hash',
      token: h.tokens.admin,
      label: 'PRE_MIG_STATE',
    });
    assert.equal(preRes.status, 200);
    const pre = preRes.json as { sha256: string; counts: Record<string, number> };

    const batch: MigrationSourceDataset = {
      batchId: `idem_batch_${h.seed}`,
      patients: [
        {
          id: `rb_pat_1_${h.seed}`,
          fileNumber: '8801',
          fullName: 'حسین طاهری',
          phone: '09127770011',
          nationalId: generateValidNationalId(h.seed + 401),
          birthYear: '1362',
          medicalAlerts: 'ندارد',
          notes: '',
          createdByUid: 'legacy',
        },
      ],
      appointments: [
        {
          id: `rb_apt_1_${h.seed}`,
          patientId: `rb_pat_1_${h.seed}`,
          patientName: 'حسین طاهری',
          patientPhone: '09127770011',
          doctorName: 'دکتر سارا کریمی',
          unitName: 'یونیت آبی',
          dateKey: '1405-09-20',
          time: '11:30',
          durationMin: 45,
          reason: 'روکش',
          status: 'scheduled',
          reminderDaysBefore: 1,
          notes: '',
        },
      ],
      treatments: [
        {
          id: `rb_trt_1_${h.seed}`,
          patientId: `rb_pat_1_${h.seed}`,
          patientName: 'حسین طاهری',
          doctorId: 'st_doctor',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: 'UL5',
          serviceId: 'srv-1',
          title: 'روکش تمام سرامیک',
          basePrice: 22000000,
          discount: 0,
          finalPrice: 22000000,
          paidAmount: 10000000,
          labCost: 4000000,
          dateKey: '1405-09-20',
          status: 'completed',
          priceLocked: true,
          notes: '',
        },
      ],
      financials: [
        {
          id: `rb_fin_1_${h.seed}`,
          patientId: `rb_pat_1_${h.seed}`,
          patientName: 'حسین طاهری',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: '',
          kind: 'payment',
          title: 'پیش‌پرداخت روکش',
          amount: 10000000,
          dueDateKey: '1405-09-20',
          status: 'paid',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 1,
          notes: '',
        },
      ],
    };

    const idemKey = `mig-idem-${h.seed}`;
    const apply1 = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/apply',
      token: h.tokens.admin,
      headers: { 'Idempotency-Key': idemKey },
      label: 'APPLY_1',
      body: batch,
    });
    assert.equal(apply1.status, 200);
    const j1 = apply1.json as {
      backupId: string;
      preMigrationSha256: string;
      postMigrationSha256: string;
    };
    assert.equal(j1.preMigrationSha256, pre.sha256);
    assert.notEqual(j1.postMigrationSha256, pre.sha256);

    // 1. Replay identical Idempotency-Key -> zero duplicate inserts, identical hash
    const applyReplay = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/apply',
      token: h.tokens.admin,
      headers: { 'Idempotency-Key': idemKey },
      label: 'APPLY_IDEM_REPLAY',
      body: batch,
    });
    assert.equal(applyReplay.status, 200);
    const postReplay = await h.httpCall({
      method: 'GET',
      path: '/api/sql/migration/state-hash',
      token: h.tokens.admin,
      label: 'POST_REPLAY_HASH',
    });
    assert.equal((postReplay.json as { sha256: string }).sha256, j1.postMigrationSha256);

    // 2. Red proof: Rollback with corrupted backup SHA-256 MUST fail 409
    const badRollback = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/rollback',
      token: h.tokens.admin,
      label: 'RED_BAD_SHA256_ROLLBACK',
      body: {
        backupId: j1.backupId,
        expectedBackupSha256: '0'.repeat(64),
      },
    });
    assert.equal(badRollback.status, 409, 'Tampered backup SHA-256 must be rejected');

    // 3. Verified Rollback with authentic SHA-256 restores exact pre-migration state hash
    const goodRollback = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/rollback',
      token: h.tokens.admin,
      label: 'GOOD_ROLLBACK',
      body: {
        backupId: j1.backupId,
        expectedBackupSha256: pre.sha256,
      },
    });
    assert.equal(goodRollback.status, 200, `Rollback failed: ${goodRollback.bodyText}`);
    const rbJson = goodRollback.json as {
      rolledBack: boolean;
      verifiedBackupSha256: string;
      postRollbackSha256: string;
      sha256Matched: boolean;
    };
    assert.equal(rbJson.sha256Matched, true);
    assert.equal(rbJson.postRollbackSha256, pre.sha256);

    // Verify ledger balance stays 0 IRR after rollback
    const reconRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/reconciliation/full',
      token: h.tokens.admin,
      label: 'POST_ROLLBACK_RECONCILE',
    });
    const recon = (reconRes.json as { reconciliation: FullClinicReconciliationDto }).reconciliation;
    assert.equal(recon.exactZeroDiff, true);

    writeReconciliationArtifact('T-DAT-004', [
      `PRE_MIGRATION_SHA256=${pre.sha256}`,
      `POST_MIGRATION_SHA256=${j1.postMigrationSha256}`,
      `IDEMPOTENT_REPLAY_SHA256=${(postReplay.json as { sha256: string }).sha256} (UNCHANGED)`,
      `RED_PROOF_TAMPERED_SHA256_STATUS=${badRollback.status} (REJECTED)`,
      `BACKUP_ID=${j1.backupId}`,
      `POST_ROLLBACK_SHA256=${rbJson.postRollbackSha256}`,
      `SHA256_EXACT_MATCH=${rbJson.sha256Matched}`,
      `POST_ROLLBACK_LEDGER_DIFF=0 IRR`,
      `RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DAT-004 | PRE_SHA=${pre.sha256.slice(0, 12)} | ROLLBACK_SHA=${rbJson.postRollbackSha256.slice(0, 12)} | MATCH=${rbJson.sha256Matched}`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-004 FAILED:', err);
  process.exit(1);
});
