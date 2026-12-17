import assert from 'node:assert/strict';
import type { FullClinicReconciliationDto } from '../../src/db/clinicRepo.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase11Harness, writeSignoffArtifact } from './cmpHarness.ts';

async function main() {
  const h = await bootPhase11Harness('003_dsar_sla');

  try {
    const patId = `pat_dsar_${h.seed}`;
    const nid = generateValidNationalId(h.seed + 501);
    const pRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_DSAR_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: patId,
          fileNumber: '6101',
          fullName: 'نگین حسینی',
          phone: '09128887766',
          nationalId: nid,
          birthYear: '1371',
          notes: 'بیمار تست حق دسترسی و حذف',
        },
      },
    });
    assert.equal(pRes.status, 200);

    const tRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_DSAR_TREATMENT',
      body: {
        entityType: 'treatment',
        record: {
          id: `trt_dsar_${h.seed}`,
          patientId: patId,
          patientName: 'نگین حسینی',
          doctorId: 'st_doctor',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: 'UR1',
          serviceId: 'srv-1',
          title: 'کامپوزیت زیبایی',
          basePrice: 12000000,
          discount: 0,
          finalPrice: 12000000,
          paidAmount: 5000000,
          labCost: 0,
          dateKey: '1405-09-22',
          status: 'completed',
          priceLocked: true,
        },
      },
    });
    assert.equal(tRes.status, 200);

    const fRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_DSAR_PAYMENT',
      body: {
        entityType: 'financial',
        record: {
          id: `fin_dsar_${h.seed}`,
          patientId: patId,
          patientName: 'نگین حسینی',
          doctorName: 'دکتر سارا کریمی',
          kind: 'payment',
          title: 'پرداخت علی‌الحساب',
          amount: 5000000,
          dueDateKey: '1405-09-22',
          status: 'paid',
        },
      },
    });
    assert.equal(fRes.status, 200);

    const baseMs = Date.UTC(2026, 11, 16, 10, 0, 0);

    // 1. Create & fulfill Right of Access DSAR within 72h SLA
    const accessReq = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/dsar',
      token: h.tokens.secretary,
      label: 'CREATE_DSAR_ACCESS',
      body: {
        patientId: patId,
        requestType: 'access',
        slaHours: 72,
        notes: 'درخواست رونوشت پرونده از بیمار',
        requestedAtMs: baseMs,
      },
    });
    assert.equal(accessReq.status, 201);
    const accessId = (accessReq.json as { dsar: { id: string } }).dsar.id;

    // Red proof: Fulfillment after SLA (> 72h) MUST fail 409 DSAR_SLA_EXCEEDED
    const overdueTry = await h.httpCall({
      method: 'POST',
      path: `/api/sql/compliance/dsar/${accessId}/fulfill`,
      token: h.tokens.admin,
      label: 'RED_PROOF_SLA_EXCEEDED',
      body: { nowMs: baseMs + 80 * 3600_000 },
    });
    assert.equal(overdueTry.status, 409);
    assert.equal((overdueTry.json as { code: string }).code, 'DSAR_SLA_EXCEEDED');

    // Fulfill on time (4h later)
    const accessFulfill = await h.httpCall({
      method: 'POST',
      path: `/api/sql/compliance/dsar/${accessId}/fulfill`,
      token: h.tokens.admin,
      label: 'FULFILL_DSAR_ACCESS',
      body: { nowMs: baseMs + 4 * 3600_000 },
    });
    assert.equal(accessFulfill.status, 200);
    const afJson = accessFulfill.json as {
      withinSla: boolean;
      exportSha256: string;
      exportBundle: { patient: { fullName: string }; treatments: unknown[] };
    };
    assert.equal(afJson.withinSla, true);
    assert.equal(afJson.exportSha256.length, 64);
    assert.equal(afJson.exportBundle.patient.fullName, 'نگین حسینی');
    assert.equal(afJson.exportBundle.treatments.length, 1);

    // 2. Create & fulfill Right of Erasure DSAR -> PII anonymized while ledger stays 0 IRR balanced
    const erasureReq = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/dsar',
      token: h.tokens.admin,
      label: 'CREATE_DSAR_ERASURE',
      body: {
        patientId: patId,
        requestType: 'erasure',
        slaHours: 72,
        notes: 'درخواست حذف داده‌های هویتی بیمار',
        requestedAtMs: baseMs,
      },
    });
    assert.equal(erasureReq.status, 201);
    const erasureId = (erasureReq.json as { dsar: { id: string } }).dsar.id;

    const erasureFulfill = await h.httpCall({
      method: 'POST',
      path: `/api/sql/compliance/dsar/${erasureId}/fulfill`,
      token: h.tokens.admin,
      label: 'FULFILL_DSAR_ERASURE',
      body: { nowMs: baseMs + 5 * 3600_000 },
    });
    assert.equal(erasureFulfill.status, 200);

    // Confirm PII removed from dossier while financial ledger reconciliation remains 0 IRR diff
    const postDossier = await h.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${patId}/dossier`,
      token: h.tokens.admin,
      label: 'VERIFY_ERASED_DOSSIER',
    });
    assert.equal(postDossier.status, 200);
    const pdJson = postDossier.json as { patient: { fullName: string; phone: string; nationalId: string } };
    assert.ok(pdJson.patient.fullName.includes('حذف‌شده'));
    assert.equal(pdJson.patient.phone, '');
    assert.equal(pdJson.patient.nationalId, '');

    const reconRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/reconciliation/full',
      token: h.tokens.admin,
      label: 'VERIFY_LEDGER_0_DIFF_AFTER_ERASURE',
    });
    const recon = (reconRes.json as { reconciliation: FullClinicReconciliationDto }).reconciliation;
    assert.equal(recon.exactZeroDiff, true);

    writeSignoffArtifact('T-CMP-003', [
      `- DSAR_ACCESS_ID=${accessId} | WITHIN_SLA=true | EXPORT_SHA256=${afJson.exportSha256}`,
      `- RED_PROOF_SLA_BREACH_80H=${overdueTry.status} (code=DSAR_SLA_EXCEEDED)`,
      `- DSAR_ERASURE_ID=${erasureId} | PII_ANONYMIZED=true (phone="", nationalId="", fullName="${pdJson.patient.fullName}")`,
      `- STATUTORY_TAX_LEDGER_RECONCILIATION_AFTER_ERASURE_DIFF=0 IRR (exactZeroDiff=${recon.exactZeroDiff})`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-CMP-003 | ACCESS_SHA=${afJson.exportSha256.slice(0, 12)} | ERASURE_PII_CLEARED=true | LEDGER_DIFF=0`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-CMP-003 FAILED:', err);
  process.exit(1);
});
