/**
 * T-UNI-004: Property-Based Financial Verification (fast-check)
 * - Sum of debits - sum of credits === final balance (running ledger invariant)
 * - Sum of installments === exact total (zero float drift)
 * - Payment order permutation invariance
 * - Integer-only / BigInt precision (zero float drift)
 * Runs 10,000 trials in CI (configurable up to 100,000 nightly via FC_NUM_RUNS=100000).
 */
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  addMoneyBigInt,
  MAX_POSTGRES_BIGINT,
  splitInstallmentsExact,
} from '../../src/domain/clinicRules.ts';
import { buildPatientRunningLedger } from '../../src/utils/patientLedger.ts';
import {
  maxWorkCeilingForGuarantee,
  requiredGuaranteeForAmount,
} from '../../src/utils/guaranteeValidation.ts';
import type { FinancialItem, Treatment } from '../../src/types/clinic.ts';
import { Phase2TestRunner } from './junitHelper.ts';

function makeTreatment(id: string, finalPrice: number, insuranceShare: number, paidAmount: number, day: number): Treatment {
  const dayStr = String(day).padStart(2, '0');
  return {
    id,
    patientId: 'pat-pbt',
    patientName: 'بیمار تست ویژگی‌محور',
    doctorId: 'doc-1',
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: 'UR6',
    serviceId: 'srv-1',
    title: 'درمان',
    basePrice: finalPrice,
    discount: 0,
    finalPrice,
    insuranceShare,
    paidAmount,
    labCost: 0,
    dateKey: `1405-02-${dayStr}`,
    status: 'completed',
    priceLocked: true,
    notes: '',
  };
}

function makePayment(id: string, amount: number, day: number, kind: FinancialItem['kind'] = 'payment', subType?: FinancialItem['subType']): FinancialItem {
  const dayStr = String(day).padStart(2, '0');
  return {
    id,
    patientId: 'pat-pbt',
    patientName: 'بیمار تست ویژگی‌محور',
    doctorName: 'دکتر مهدی امیری',
    toothPalmer: 'UR6',
    kind,
    subType,
    title: `سند ${id}`,
    amount,
    dueDateKey: `1405-02-${dayStr}`,
    status: 'paid',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    notes: '',
  };
}

async function main() {
  const seed = Number(process.env.TEST_SEED || 20261214);
  const numRuns = Number(process.env.FC_NUM_RUNS || 10_000);
  const runner = new Phase2TestRunner(
    'T-UNI-004',
    `Property-Based Finance Suite (fast-check, numRuns=${numRuns}, seed=${seed})`
  );

  await runner.runCase(`Double-entry ledger conservation & integer-only running balance (${numRuns} fast-check runs)`, () => {
    const trtArb = fc.array(
      fc.record({
        finalPrice: fc.integer({ min: 0, max: 50_000_000 }),
        insuranceShare: fc.integer({ min: 0, max: 20_000_000 }),
        paidAmount: fc.integer({ min: 0, max: 50_000_000 }),
        day: fc.integer({ min: 1, max: 28 }),
      }),
      { minLength: 1, maxLength: 6 }
    );
    const finArb = fc.array(
      fc.record({
        amount: fc.integer({ min: 0, max: 30_000_000 }),
        day: fc.integer({ min: 1, max: 28 }),
        isRefund: fc.boolean(),
        isCheck: fc.boolean(),
      }),
      { minLength: 0, maxLength: 6 }
    );

    fc.assert(
      fc.property(trtArb, finArb, (trtsSpec, finsSpec) => {
        const treatments = trtsSpec.map((t, i) =>
          makeTreatment(`t-${i}`, t.finalPrice, t.insuranceShare, t.paidAmount, t.day)
        );
        const financials = finsSpec.map((f, i) =>
          makePayment(
            `f-${i}`,
            f.amount,
            f.day,
            f.isRefund ? 'expense' : f.isCheck ? 'check' : 'payment',
            f.isRefund ? 'refund' : 'standard'
          )
        );

        const ledger = buildPatientRunningLedger({
          treatments,
          financials,
          fallbackDateKey: '1405-02-29',
        });

        // 1) Sum of debits == totalCharges, sum of credits == totalPayments, and diff == finalBalance
        let sumDebit = 0;
        let sumCredit = 0;
        let running = 0;
        for (const row of ledger.chronological) {
          assert.equal(Number.isSafeInteger(row.debit), true);
          assert.equal(Number.isSafeInteger(row.credit), true);
          assert.equal(Number.isSafeInteger(row.runningBalance), true);
          sumDebit += row.debit;
          sumCredit += row.credit;
          running += row.debit - row.credit;
          assert.equal(row.runningBalance, running);
        }
        assert.equal(sumDebit, ledger.totalCharges);
        assert.equal(sumCredit, ledger.totalPayments);
        assert.equal(ledger.totalCharges - ledger.totalPayments, ledger.finalBalance);
        assert.equal(Number.isSafeInteger(ledger.finalBalance), true);
      }),
      { numRuns, seed }
    );
  });

  await runner.runCase(`Installment split exact integer conservation without float loss (${numRuns} fast-check runs)`, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000_000 }),
        fc.integer({ min: 1, max: 60 }),
        (total, count) => {
          const parts = splitInstallmentsExact(total, count);
          assert.equal(parts.length, count);
          let sum = 0;
          let minPart = Number.MAX_SAFE_INTEGER;
          let maxPart = 0;
          for (const p of parts) {
            assert.equal(Number.isSafeInteger(p), true, `Non-integer installment part: ${p}`);
            assert.equal(p >= 0, true);
            sum += p;
            if (p < minPart) minPart = p;
            if (p > maxPart) maxPart = p;
          }
          assert.equal(sum, total, `Installment sum ${sum} != total ${total}`);
          assert.equal(maxPart - minPart <= 1, true, `Uneven split spread: max=${maxPart}, min=${minPart}`);
        }
      ),
      { numRuns, seed: seed + 1 }
    );
  });

  await runner.runCase(`Payment order permutation invariance (${numRuns} fast-check runs)`, () => {
    const paymentsArb = fc.array(
      fc.record({
        amount: fc.integer({ min: 1, max: 25_000_000 }),
        day: fc.integer({ min: 1, max: 28 }),
      }),
      { minLength: 2, maxLength: 8 }
    );

    fc.assert(
      fc.property(fc.integer({ min: 100_000, max: 100_000_000 }), paymentsArb, (fee, paySpecs) => {
        const baseTrts = [makeTreatment('t-base', fee, 0, 0, 1)];
        const originalFins = paySpecs.map((p, i) => makePayment(`p-${i}`, p.amount, p.day));
        const reversedFins = [...originalFins].reverse();
        const rotatedFins = [...originalFins.slice(1), originalFins[0]];

        const l1 = buildPatientRunningLedger({ treatments: baseTrts, financials: originalFins, fallbackDateKey: '1405-02-29' });
        const l2 = buildPatientRunningLedger({ treatments: baseTrts, financials: reversedFins, fallbackDateKey: '1405-02-29' });
        const l3 = buildPatientRunningLedger({ treatments: baseTrts, financials: rotatedFins, fallbackDateKey: '1405-02-29' });

        assert.equal(l1.finalBalance, l2.finalBalance);
        assert.equal(l1.finalBalance, l3.finalBalance);
        assert.equal(l1.totalPayments, l2.totalPayments);
        assert.equal(l1.totalCharges, l3.totalCharges);
      }),
      { numRuns, seed: seed + 2 }
    );
  });

  await runner.runCase(`BigInt exact monetary addition commutativity & no float rounding (${numRuns} fast-check runs)`, () => {
    const bigMoneyArb = fc.bigInt({ min: 0n, max: MAX_POSTGRES_BIGINT / 4n });
    fc.assert(
      fc.property(bigMoneyArb, bigMoneyArb, bigMoneyArb, (a, b, c) => {
        const s1 = addMoneyBigInt([a, b, c]);
        const s2 = addMoneyBigInt([c, a, b]);
        assert.equal(s1, s2);
        assert.equal(s1, a + b + c);
      }),
      { numRuns, seed: seed + 3 }
    );
  });

  await runner.runCase(`Guarantee 120% collateral ceiling never under-covers principal (${numRuns} fast-check runs)`, () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 500_000_000 }), (workAmount) => {
        const reqGuarantee = requiredGuaranteeForAmount(workAmount);
        assert.equal(Number.isSafeInteger(reqGuarantee), true);
        const ceiling = maxWorkCeilingForGuarantee(reqGuarantee);
        assert.equal(Number.isSafeInteger(ceiling), true);
        assert.equal(reqGuarantee >= workAmount, true);
        // Due to 1.2x integer rounding, ceiling is within 1 unit of workAmount
        assert.equal(Math.abs(ceiling - workAmount) <= 1, true);
      }),
      { numRuns, seed: seed + 4 }
    );
  });

  await runner.verifyRedProof('Naive floating-point floor installment splitter loses remainder and fails fast-check', () => {
    const naiveSplit = (total: number, count: number) =>
      Array.from({ length: count }, () => Math.floor(total / count));
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 2, max: 12 }),
        (total, count) => {
          const sum = naiveSplit(total, count).reduce((a, b) => a + b, 0);
          assert.equal(sum, total);
        }
      ),
      { numRuns: 500, seed }
    );
  });

  runner.finish();
}

main();
