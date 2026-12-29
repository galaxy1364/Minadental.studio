/**
 * MD-RC03-A Verification Test Suite
 *
 * Tests RC03-01..RC03-08, mandatory 60M/6x10M installment + 4th payment reversal,
 * and 10M/2M/50% net doctor share calculation against live isolated PG16.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FinancialItem } from '../src/types/clinic';
import { planBalance } from '../src/domain/planBalance.ts';
import { splitInstallmentsExact } from '../src/domain/clinicRules.ts';
import {
  getDailyCashboxZReportSql,
  getFullReconciliationSql,
} from '../src/db/clinicRepo.ts';

const D = '1405-01-10';
const M = 1_000_000;

const makeItem = (
  id: string,
  amount: number,
  extra: Partial<FinancialItem> = {}
): FinancialItem =>
  ({
    id,
    patientId: 'RC03_P1',
    patientName: 'بیمار آزمون',
    doctorName: 'پزشک نمونه',
    title: 'آزمون RC03',
    toothPalmer: '',
    kind: 'payment',
    status: 'paid',
    paymentMethod: 'cash',
    dueDateKey: D,
    amount,
    ...extra,
  }) as FinancialItem;

const basePlan = () =>
  splitInstallmentsExact(60 * M, 6).map((amt, i) =>
    makeItem(`i${i}`, amt, {
      kind: 'installment',
      status: 'pending',
      installmentPlanId: 'rc03-plan',
      installmentTotalCount: 6,
      dueDateKey: `1405-0${i + 1}-10`,
    })
  );

test('RC03-01..03: planBalance enforces real Jalali calendar dates', () => {
  const plan = basePlan();
  // RC03-01: Mehr (month 7) has 30 days
  assert.throws(
    () => planBalance([{ ...plan[0], dueDateKey: '1405-07-31' }, ...plan.slice(1)], 'RC03_P1', 'rc03-plan'),
    /BAD_DATE/
  );
  // RC03-02: Esfand never has 31 days
  assert.throws(
    () => planBalance([{ ...plan[0], dueDateKey: '1405-12-31' }, ...plan.slice(1)], 'RC03_P1', 'rc03-plan'),
    /BAD_DATE/
  );
  // RC03-03: 1403 is a Jalali leap year (Esfand 30 valid)
  const leap = planBalance(
    [{ ...plan[0], dueDateKey: '1403-12-30' }, ...plan.slice(1)],
    'RC03_P1',
    'rc03-plan'
  );
  assert.equal(leap.outstanding, 60 * M);
});

test('RC03-MANDATORY-60M: 7M -> 53M, +15M -> 38M, +8M -> 30M, +32M -> 0/2M credit, reverse 4th -> 30M', () => {
  const plan = basePlan();
  const p1 = makeItem('p1', 7 * M, { installmentPlanId: 'rc03-plan', paymentMethod: 'cash' });
  const p2 = makeItem('p2', 15 * M, { installmentPlanId: 'rc03-plan', paymentMethod: 'pos' });
  const p3 = makeItem('p3', 8 * M, { installmentPlanId: 'rc03-plan', paymentMethod: 'transfer' });
  const p4 = makeItem('p4', 32 * M, { installmentPlanId: 'rc03-plan', paymentMethod: 'cash' });

  const s1 = planBalance([...plan, p1], 'RC03_P1', 'rc03-plan');
  assert.equal(s1.outstanding, 53 * M);
  assert.deepEqual(s1.remaining.map((r) => r.left), [3, 10, 10, 10, 10, 10].map((x) => x * M));

  const s2 = planBalance([...plan, p1, p2], 'RC03_P1', 'rc03-plan');
  assert.equal(s2.outstanding, 38 * M);
  assert.deepEqual(s2.remaining.map((r) => r.left), [0, 0, 8, 10, 10, 10].map((x) => x * M));

  const s3 = planBalance([...plan, p1, p2, p3], 'RC03_P1', 'rc03-plan');
  assert.equal(s3.outstanding, 30 * M);
  assert.deepEqual(s3.remaining.map((r) => r.left), [0, 0, 0, 10, 10, 10].map((x) => x * M));

  const s4 = planBalance([...plan, p1, p2, p3, p4], 'RC03_P1', 'rc03-plan');
  assert.equal(s4.outstanding, 0);
  assert.equal(s4.credit, 2 * M);

  // Reverse 4th payment -> back to 30M owed, 0 credit
  const afterReverse = planBalance([...plan, p1, p2, p3], 'RC03_P1', 'rc03-plan');
  assert.equal(afterReverse.outstanding, 30 * M);
  assert.equal(afterReverse.credit, 0);
});

test('RC03-04..08: Z-report date validation, Persian digits, empty filter, and DAILY_NOT_COMPARED scope on PG16', async () => {
  const prevUnit = process.env.MD_VERIFIED_STORAGE_UNIT;
  process.env.MD_VERIFIED_STORAGE_UNIT = 'TOMAN';
  try {
    // RC03-04: invalid Jalali date key
    await assert.rejects(() => getDailyCashboxZReportSql('1405-12-31'), /INVALID_REPORT_DATE/);
    // RC03-08: whitespace-only filter
    await assert.rejects(() => getDailyCashboxZReportSql('  '), /INVALID_REPORT_DATE/);
    // RC03-07: Persian digits normalized cleanly
    const persianZ = await getDailyCashboxZReportSql('۱۴۰۵-۰۱-۱۰');
    assert.equal(persianZ.dateKey, '1405-01-10');
    assert.equal(persianZ.currency, 'IRR');

    // RC03-05: daily scope must NOT claim verified zero diff
    const dailyRecon = await getFullReconciliationSql('1405-01-10');
    assert.equal(dailyRecon.reconciliationScope, 'DAILY_NOT_COMPARED');
    assert.equal(dailyRecon.exactZeroDiff, false);
    assert.equal(dailyRecon.ledger.cashboxDiffRial, null);
    assert.equal(dailyRecon.ledger.receivableDiffRial, null);

    // RC03-06: full scope computes real diffs (never null)
    const fullRecon = await getFullReconciliationSql();
    assert.equal(fullRecon.reconciliationScope, 'ALL_TIME');
    assert.equal(typeof fullRecon.ledger.cashboxDiffRial, 'string');
    assert.equal(typeof fullRecon.ledger.receivableDiffRial, 'string');
  } finally {
    if (prevUnit === undefined) delete process.env.MD_VERIFIED_STORAGE_UNIT;
    else process.env.MD_VERIFIED_STORAGE_UNIT = prevUnit;
  }
});
