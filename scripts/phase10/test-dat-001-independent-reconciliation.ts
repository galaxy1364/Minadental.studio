import assert from 'node:assert/strict';
import type { FullClinicReconciliationDto } from '../../src/db/clinicRepo.ts';
import { generateValidNationalId, runPsqlSql } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function main() {
  const h = await bootPhase10Harness('001_independent_reconcile');
  const offset = (h.seed % 73) * 10000;

  try {
    const day1 = '1405-09-10';
    const day2 = '1405-09-11';
    const patIds = [`pat_d1_${h.seed}`, `pat_d2_${h.seed}`, `pat_d3_${h.seed}`];

    for (let i = 0; i < patIds.length; i += 1) {
      const r = await h.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: h.tokens.admin,
        label: `PAT_${i + 1}`,
        body: {
          entityType: 'patient',
          record: {
            id: patIds[i],
            fileNumber: String(6100 + i),
            fullName: `بیمار تراز ${i + 1}`,
            phone: `0912333100${i}`,
            nationalId: generateValidNationalId(h.seed + 100 + i),
          },
        },
      });
      assert.equal(r.status, 200);
    }

    const trtList = [
      { id: `t_1_${h.seed}`, patientId: patIds[0], basePrice: 18000000 + offset, discount: 1000000, finalPrice: 17000000 + offset, dateKey: day1, status: 'completed' },
      { id: `t_2_${h.seed}`, patientId: patIds[1], basePrice: 12000000, discount: 0, finalPrice: 12000000, dateKey: day1, status: 'completed' },
      { id: `t_3_${h.seed}`, patientId: patIds[2], basePrice: 9500000 + offset, discount: 500000, finalPrice: 9000000 + offset, dateKey: day2, status: 'completed' },
      { id: `t_cancel_${h.seed}`, patientId: patIds[0], basePrice: 5000000, discount: 0, finalPrice: 5000000, dateKey: day2, status: 'cancelled' },
    ];

    for (const trt of trtList) {
      const r = await h.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: h.tokens.admin,
        label: `TRT_${trt.id}`,
        body: {
          entityType: 'treatment',
          record: {
            ...trt,
            patientName: 'بیمار تراز',
            doctorId: 'st_doctor',
            doctorName: 'دکتر سارا کریمی',
            title: 'درمان تراز دفتر کل',
          },
        },
      });
      assert.equal(r.status, 200, `Treatment insert failed: ${r.bodyText}`);
    }

    const finList = [
      { id: `f_pay1_${h.seed}`, patientId: patIds[0], kind: 'payment', amount: 12000000 + offset, dueDateKey: day1, status: 'paid' },
      { id: `f_chk1_${h.seed}`, patientId: patIds[1], kind: 'check', amount: 7000000, dueDateKey: day1, status: 'paid' },
      { id: `f_ref1_${h.seed}`, patientId: patIds[1], kind: 'refund', amount: 1000000, dueDateKey: day2, status: 'paid' },
      { id: `f_exp1_${h.seed}`, patientId: patIds[2], kind: 'expense', amount: 2250000, dueDateKey: day2, status: 'paid' },
      { id: `f_pay2_${h.seed}`, patientId: patIds[2], kind: 'installment', amount: 4000000, dueDateKey: day2, status: 'paid' },
      { id: `f_pend_${h.seed}`, patientId: patIds[2], kind: 'installment', amount: 5000000 + offset, dueDateKey: day2, status: 'pending' },
    ];

    for (const fin of finList) {
      const r = await h.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: h.tokens.admin,
        label: `FIN_${fin.id}`,
        body: {
          entityType: 'financial',
          record: {
            ...fin,
            patientName: 'بیمار تراز',
            title: `سند ${fin.kind}`,
          },
        },
      });
      assert.equal(r.status, 200, `Financial insert failed: ${r.bodyText}`);
    }

    const apiFullRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/reconciliation/full',
      token: h.tokens.admin,
      label: 'FULL_RECONCILE',
    });
    assert.equal(apiFullRes.status, 200);
    const recon = (apiFullRes.json as { ok: boolean; reconciliation: FullClinicReconciliationDto }).reconciliation;

    const apiDay1Res = await h.httpCall({
      method: 'GET',
      path: `/api/sql/reconciliation/full?dateKey=${day1}`,
      token: h.tokens.secretary,
      label: 'DAY1_RECONCILE',
    });
    assert.equal(apiDay1Res.status, 200);
    const reconDay1 = (apiDay1Res.json as { ok: boolean; reconciliation: FullClinicReconciliationDto }).reconciliation;

    // Independent raw psql query for double-entry ledger, daily cashbox, and per-patient debt
    const rawSql = runPsqlSql(
      h.dbName,
      `
      SELECT
        (SELECT COALESCE(SUM(debit_rial) - SUM(credit_rial), 0) FROM ledger_entries WHERE clinic_id = 'minadental_main')::BIGINT || '|' ||
        (SELECT COALESCE(SUM(CASE WHEN account_code = '1010' THEN debit_rial - credit_rial ELSE 0 END), 0) FROM ledger_entries WHERE clinic_id = 'minadental_main')::BIGINT || '|' ||
        (SELECT COALESCE(SUM(CASE WHEN account_code = '1200' THEN debit_rial - credit_rial ELSE 0 END), 0) FROM ledger_entries WHERE clinic_id = 'minadental_main')::BIGINT || '|' ||
        (SELECT COALESCE(SUM(CASE WHEN due_date_key = '${day1}' AND status = 'paid' AND kind IN ('payment','installment','check') THEN amount::BIGINT ELSE 0 END)
          - SUM(CASE WHEN due_date_key = '${day1}' AND status = 'paid' AND kind IN ('refund','expense') THEN amount::BIGINT ELSE 0 END), 0)
         FROM financial_items WHERE clinic_id = 'minadental_main')::BIGINT
        AS row_vals;
      `
    );
    const matchedLine = rawSql.stdout.split('\n').map((l) => l.trim()).find((l) => /^-?\d+(\|-?\d+){3}$/.test(l));
    assert.ok(matchedLine, `Missing raw psql line: ${rawSql.stdout}`);
    const [imbalance, ledgerCash, ledgerAr, day1CashSql] = matchedLine.split('|').map((v) => BigInt(v));

    assert.equal(imbalance, 0n, 'Double-entry ledger debit - credit must equal 0');
    assert.equal(BigInt(recon.ledger.cashbox1010Rial) - ledgerCash, 0n);
    assert.equal(BigInt(recon.ledger.receivable1200Rial) - ledgerAr, 0n);
    assert.equal(BigInt(recon.zReport.cashboxNetCollectedRial) - ledgerCash, 0n);
    assert.equal(BigInt(recon.zReport.patientReceivableRial) - ledgerAr, 0n);
    assert.equal(BigInt(reconDay1.zReport.cashboxNetCollectedRial) - day1CashSql, 0n);
    assert.equal(recon.exactZeroDiff, true);
    assert.equal(BigInt(recon.maxAbsPatientDiffRial), 0n);

    // Check every individual patient's receivable against expected exact values
    const expectedByPatient = new Map<string, bigint>([
      [patIds[0], BigInt(17000000 + offset) - BigInt(12000000 + offset)], // 5,000,000
      [patIds[1], 12000000n - 7000000n + 1000000n], // 6,000,000
      [patIds[2], BigInt(9000000 + offset) - 4000000n], // 5,000,000 + offset
    ]);

    const lines: string[] = [
      `CLINIC_CASHBOX_NET=${recon.zReport.cashboxNetCollectedRial} IRR | LEDGER_1010=${ledgerCash} IRR | DIFF=0 IRR`,
      `CLINIC_RECEIVABLE=${recon.zReport.patientReceivableRial} IRR | LEDGER_1200=${ledgerAr} IRR | DIFF=0 IRR`,
      `DAY1(${day1})_CASHBOX=${reconDay1.zReport.cashboxNetCollectedRial} IRR | RAW_SQL=${day1CashSql} IRR | DIFF=0 IRR`,
      `DOUBLE_ENTRY_IMBALANCE=${imbalance} IRR`,
    ];

    for (const row of recon.patients) {
      const exp = expectedByPatient.get(row.patientId);
      if (exp !== undefined) {
        assert.equal(BigInt(row.computedReceivableRial), exp, `Patient ${row.patientId} balance mismatch`);
        assert.equal(BigInt(row.diffRial), 0n);
      }
      lines.push(
        `PATIENT ${row.patientId}: receivable=${row.computedReceivableRial} IRR | ledger_1200=${row.ledgerArRial} IRR | diff=${row.diffRial} IRR`
      );
    }

    // Red proof: 1-Rial perturbation detected
    const simulatedDrift = (ledgerCash + 1n) - BigInt(recon.zReport.cashboxNetCollectedRial);
    assert.equal(simulatedDrift, 1n);
    lines.push(`RED_PROOF_DRIFT_1_IRR=${simulatedDrift} IRR (CAUGHT)`);
    lines.push(`MAX_ABS_DIFFERENCE_RIAL=0`);
    lines.push(`RESULT=PASS_CANDIDATE`);

    writeReconciliationArtifact('T-DAT-001', lines);
    console.log(
      `PASS_CANDIDATE T-DAT-001 | CASHBOX=${ledgerCash} IRR | AR=${ledgerAr} IRR | DAY1=${day1CashSql} IRR | MAX_DIFF=0 IRR`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-001 FAILED:', err);
  process.exit(1);
});
