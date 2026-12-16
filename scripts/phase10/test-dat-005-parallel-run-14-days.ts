import assert from 'node:assert/strict';
import type { LegacyDailyCashboxRecord, ParallelRunSummary } from '../../src/domain/dataMigration.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function main() {
  const h = await bootPhase10Harness('005_parallel_14_days');
  const offset = (h.seed % 41) * 10000;

  try {
    const patId = `par_pat_${h.seed}`;
    const pRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_PAT_PARALLEL',
      body: {
        entityType: 'patient',
        record: {
          id: patId,
          fileNumber: '7400',
          fullName: 'سعید فرهادی',
          phone: '09124001122',
          nationalId: generateValidNationalId(h.seed + 501),
        },
      },
    });
    assert.equal(pRes.status, 200);

    const legacyDays: LegacyDailyCashboxRecord[] = [];
    for (let d = 1; d <= 14; d += 1) {
      const dateKey = `1405-09-${String(d).padStart(2, '0')}`;
      const payAmt = (5000000 + d * 250000 + offset);
      const expAmt = d % 3 === 0 ? 450000 : 0;
      const refAmt = d === 10 ? 600000 : 0;

      const rPay = await h.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: h.tokens.admin,
        label: `DAY_${d}_PAY`,
        body: {
          entityType: 'financial',
          record: {
            id: `par_pay_${d}_${h.seed}`,
            patientId: patId,
            patientName: 'سعید فرهادی',
            kind: 'payment',
            title: `دریافتی روز ${d}`,
            amount: payAmt,
            dueDateKey: dateKey,
            status: 'paid',
          },
        },
      });
      assert.equal(rPay.status, 200);

      if (expAmt > 0) {
        const rExp = await h.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: h.tokens.admin,
          label: `DAY_${d}_EXP`,
          body: {
            entityType: 'financial',
            record: {
              id: `par_exp_${d}_${h.seed}`,
              patientId: patId,
              patientName: 'سعید فرهادی',
              kind: 'expense',
              title: `هزینه روز ${d}`,
              amount: expAmt,
              dueDateKey: dateKey,
              status: 'paid',
            },
          },
        });
        assert.equal(rExp.status, 200);
      }

      if (refAmt > 0) {
        const rRef = await h.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: h.tokens.admin,
          label: `DAY_${d}_REF`,
          body: {
            entityType: 'financial',
            record: {
              id: `par_ref_${d}_${h.seed}`,
              patientId: patId,
              patientName: 'سعید فرهادی',
              kind: 'refund',
              title: `عودت روز ${d}`,
              amount: refAmt,
              dueDateKey: dateKey,
              status: 'paid',
            },
          },
        });
        assert.equal(rRef.status, 200);
      }

      legacyDays.push({
        dateKey,
        paidRial: payAmt,
        refundRial: refAmt,
        expenseRial: expAmt,
        cashboxNetCollectedRial: payAmt - refAmt - expAmt,
      });
    }

    // 1. Run 14-day parallel comparison -> must match 14/14 days with 0 IRR diff
    const cmpRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/reconciliation/parallel-run',
      token: h.tokens.admin,
      label: 'PARALLEL_14_DAYS',
      body: { days: legacyDays },
    });
    assert.equal(cmpRes.status, 200);
    const summary = (cmpRes.json as { ok: boolean; summary: ParallelRunSummary }).summary;
    assert.equal(summary.totalDays, 14);
    assert.equal(summary.matchedDays, 14);
    assert.equal(summary.mismatchedDays, 0);
    assert.equal(summary.allZeroDiff, true);
    assert.equal(summary.maxAbsDiffRial, '0');

    // 2. Red proof: Perturb Day 9 legacy figure by +500 IRR -> mismatch MUST be caught
    const driftedDays = legacyDays.map((d, idx) =>
      idx === 8
        ? { ...d, cashboxNetCollectedRial: Number(d.cashboxNetCollectedRial) + 500 }
        : d
    );
    const redRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/reconciliation/parallel-run',
      token: h.tokens.admin,
      label: 'RED_PARALLEL_DRIFT',
      body: { days: driftedDays },
    });
    assert.equal(redRes.status, 200);
    const redSummary = (redRes.json as { summary: ParallelRunSummary }).summary;
    assert.equal(redSummary.mismatchedDays, 1);
    assert.equal(redSummary.maxAbsDiffRial, '500');

    writeReconciliationArtifact('T-DAT-005', [
      `PARALLEL_WINDOW_DAYS=${summary.totalDays} (2 FULL WEEKS)`,
      `MATCHED_DAYS=${summary.matchedDays}/14`,
      `MAX_ABS_DIFF_RIAL=${summary.maxAbsDiffRial} IRR`,
      ...summary.days.map(
        (d) =>
          `  ${d.dateKey}: legacy_net=${d.legacyNetRial} IRR | minadental_net=${d.minaNetRial} IRR | diff=${d.netDiffRial} IRR | matched=${d.matched}`
      ),
      `RED_PROOF_DAY9_DRIFT=+500 IRR -> mismatchedDays=${redSummary.mismatchedDays}, maxAbsDiffRial=${redSummary.maxAbsDiffRial} (CAUGHT)`,
      `RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DAT-005 | DAYS=${summary.matchedDays}/14 | MAX_DIFF=${summary.maxAbsDiffRial} IRR`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-005 FAILED:', err);
  process.exit(1);
});
