import assert from 'node:assert/strict';
import type { MigrationSourceDataset } from '../../src/domain/dataMigration.ts';
import type { FullClinicReconciliationDto } from '../../src/db/clinicRepo.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function main() {
  const h = await bootPhase10Harness('002_migration_dry_run');

  try {
    const beforeStateRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/migration/state-hash',
      token: h.tokens.admin,
      label: 'BEFORE_HASH',
    });
    assert.equal(beforeStateRes.status, 200);
    const before = beforeStateRes.json as {
      sha256: string;
      counts: { patients: number; appointments: number; treatments: number; financials: number };
    };

    const batch: MigrationSourceDataset = {
      batchId: `legacy_export_${h.seed}`,
      patients: Array.from({ length: 5 }, (_, i) => ({
        id: `mig_pat_${h.seed}_${i}`,
        fileNumber: String(8000 + i),
        fullName: `بیمار مهاجرت ${i + 1}`,
        phone: `0912555010${i}`,
        nationalId: generateValidNationalId(h.seed + 200 + i),
        birthYear: String(1365 + i),
        medicalAlerts: 'ندارد',
        notes: 'رکورد منتقل‌شده هم‌شکل',
        createdByUid: 'legacy-import',
        isLocked: true,
      })),
      appointments: Array.from({ length: 4 }, (_, i) => ({
        id: `mig_apt_${h.seed}_${i}`,
        patientId: `mig_pat_${h.seed}_${i}`,
        patientName: `بیمار مهاجرت ${i + 1}`,
        patientPhone: `0912555010${i}`,
        doctorName: 'دکتر سارا کریمی',
        unitName: 'یونیت آبی',
        dateKey: `1405-09-1${i + 1}`,
        time: `${10 + i}:00`,
        durationMin: 45,
        reason: 'انتقال نوبت',
        status: 'scheduled',
        reminderDaysBefore: 1,
        notes: '',
      })),
      treatments: Array.from({ length: 3 }, (_, i) => ({
        id: `mig_trt_${h.seed}_${i}`,
        patientId: `mig_pat_${h.seed}_${i}`,
        patientName: `بیمار مهاجرت ${i + 1}`,
        doctorId: 'st_doctor',
        doctorName: 'دکتر سارا کریمی',
        toothPalmer: 'UR6',
        serviceId: 'srv-1',
        title: `ترمیم کامپوزیت ${i + 1}`,
        basePrice: (i + 1) * 5000000,
        discount: 0,
        finalPrice: (i + 1) * 5000000,
        paidAmount: (i + 1) * 5000000,
        labCost: 0,
        dateKey: `1405-09-1${i + 1}`,
        status: 'completed',
        priceLocked: true,
        notes: '',
      })),
      financials: Array.from({ length: 3 }, (_, i) => ({
        id: `mig_fin_${h.seed}_${i}`,
        patientId: `mig_pat_${h.seed}_${i}`,
        patientName: `بیمار مهاجرت ${i + 1}`,
        doctorName: 'دکتر سارا کریمی',
        toothPalmer: '',
        kind: 'payment',
        title: `پرداخت انتقال ${i + 1}`,
        amount: (i + 1) * 5000000,
        dueDateKey: `1405-09-1${i + 1}`,
        status: 'paid',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 1,
        notes: '',
      })),
    };

    // 1. Run dry-run and assert source == expected target delta AND DB hash unchanged
    const dryRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/dry-run',
      token: h.tokens.admin,
      label: 'DRY_RUN',
      body: batch,
    });
    assert.equal(dryRes.status, 200);
    const dryJson = dryRes.json as {
      applied: boolean;
      preMigrationSha256: string;
      postMigrationSha256: string;
      analysis: {
        sourceEqualsTargetWhenClean: boolean;
        sourceCounts: { patients: number; appointments: number; treatments: number; financials: number; total: number };
        expectedTargetDeltaCounts: { patients: number; appointments: number; treatments: number; financials: number; total: number };
      };
    };
    assert.equal(dryJson.applied, false);
    assert.equal(dryJson.preMigrationSha256, dryJson.postMigrationSha256);
    assert.equal(dryJson.analysis.sourceEqualsTargetWhenClean, true);
    assert.deepEqual(dryJson.analysis.sourceCounts, dryJson.analysis.expectedTargetDeltaCounts);

    const afterDryHashRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/migration/state-hash',
      token: h.tokens.admin,
      label: 'AFTER_DRY_HASH',
    });
    assert.equal((afterDryHashRes.json as { sha256: string }).sha256, before.sha256, 'Dry-run must NOT mutate Postgres');

    // 2. Apply migration and confirm live Postgres target delta == source counts & 0 IRR diff
    const applyRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/apply',
      token: h.tokens.admin,
      headers: { 'Idempotency-Key': `dat002-apply-${h.seed}` },
      label: 'APPLY_MIGRATION',
      body: batch,
    });
    assert.equal(applyRes.status, 200);

    const afterApplyRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/migration/state-hash',
      token: h.tokens.admin,
      label: 'AFTER_APPLY_HASH',
    });
    const after = afterApplyRes.json as {
      counts: { patients: number; appointments: number; treatments: number; financials: number };
    };
    assert.equal(after.counts.patients - before.counts.patients, batch.patients.length);
    assert.equal(after.counts.appointments - before.counts.appointments, batch.appointments.length);
    assert.equal(after.counts.treatments - before.counts.treatments, batch.treatments.length);
    assert.equal(after.counts.financials - before.counts.financials, batch.financials.length);

    const reconRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/reconciliation/full',
      token: h.tokens.admin,
      label: 'RECONCILE_POST_MIGRATION',
    });
    const recon = (reconRes.json as { reconciliation: FullClinicReconciliationDto }).reconciliation;
    assert.equal(recon.exactZeroDiff, true);

    writeReconciliationArtifact('T-DAT-002', [
      `DRY_RUN_SOURCE_COUNTS=${JSON.stringify(dryJson.analysis.sourceCounts)}`,
      `DRY_RUN_TARGET_DELTA=${JSON.stringify(dryJson.analysis.expectedTargetDeltaCounts)}`,
      `DRY_RUN_DB_HASH_UNCHANGED=true (${before.sha256})`,
      `LIVE_TARGET_DELTA=patients:${after.counts.patients - before.counts.patients},appointments:${after.counts.appointments - before.counts.appointments},treatments:${after.counts.treatments - before.counts.treatments},financials:${after.counts.financials - before.counts.financials}`,
      `POST_MIGRATION_RECONCILIATION_DIFF=0 IRR`,
      `RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DAT-002 | SOURCE=${dryJson.analysis.sourceCounts.total} | TARGET_DELTA=${dryJson.analysis.expectedTargetDeltaCounts.total} | DIFF=0 IRR`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-002 FAILED:', err);
  process.exit(1);
});
