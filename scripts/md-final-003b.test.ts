/**
 * MD-FINAL-003B Regression Suite (B01–B11)
 * Verifies derived planBalance() and fail-closed reportRial() unit contract.
 */

import assert from 'node:assert/strict';
import type { FinancialItem } from '../src/types/clinic';
import { planBalance } from '../src/domain/planBalance.ts';
import { reportRial } from '../src/db/clinicRepo.ts';

let passed = 0;
function test(id: string, name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${id}: ${name}`);
}

const makeInst = (i: number, amount = 10_000_000, overrides: Partial<FinancialItem> = {}): FinancialItem =>
  ({
    id: `i${i}`,
    patientId: 'A',
    patientName: 'بیمار الف',
    kind: 'installment',
    title: `قسط ${i}`,
    amount,
    dueDateKey: `1405-0${i}-01`,
    status: 'pending',
    installmentPlanId: 'P',
    installmentTotalCount: 6,
    installmentPaidCount: 0,
    ...overrides,
  }) as FinancialItem;

const makePay = (id: string, amount: number, overrides: Partial<FinancialItem> = {}): FinancialItem =>
  ({
    id,
    patientId: 'A',
    patientName: 'بیمار الف',
    kind: 'payment',
    subType: 'standard',
    title: 'دریافتی',
    amount,
    dueDateKey: '1405-01-02',
    status: 'paid',
    installmentPlanId: 'P',
    ...overrides,
  }) as FinancialItem;

const baseSchedule = [1, 2, 3, 4, 5, 6].map((i) => makeInst(i));

test('B01', 'Unlinked receipt is NOT silently deducted from installment plan', () => {
  const unlinked = makePay('r-unlinked', 7_000_000, { installmentPlanId: undefined });
  const r = planBalance([...baseSchedule, unlinked], 'A', 'P');
  assert.equal(r.outstanding, 60_000_000);
  assert.equal(r.credit, 0);
  assert.equal(r.unit, 'TOMAN');
});

test('B02-B04', 'Linked FIFO receipts: 7M -> 53M, +15M -> 38M, +8M -> 30M', () => {
  const p1 = makePay('p1', 7_000_000);
  const p2 = makePay('p2', 15_000_000);
  const p3 = makePay('p3', 8_000_000);

  const r1 = planBalance([...baseSchedule, p1], 'A', 'P');
  assert.equal(r1.outstanding, 53_000_000);
  assert.deepEqual(r1.remaining.map((x) => x.left), [3_000_000, 10_000_000, 10_000_000, 10_000_000, 10_000_000, 10_000_000]);

  const r2 = planBalance([...baseSchedule, p1, p2], 'A', 'P');
  assert.equal(r2.outstanding, 38_000_000);
  assert.deepEqual(r2.remaining.map((x) => x.left), [0, 0, 8_000_000, 10_000_000, 10_000_000, 10_000_000]);

  const r3 = planBalance([...baseSchedule, p1, p2, p3], 'A', 'P');
  assert.equal(r3.outstanding, 30_000_000);
  assert.deepEqual(r3.remaining.map((x) => x.left), [0, 0, 0, 10_000_000, 10_000_000, 10_000_000]);
});

test('B05', 'Conflicting patient owner on same plan throws PLAN_CONFLICT', () => {
  assert.throws(
    () => planBalance([...baseSchedule, makePay('p-bad', 1_000_000, { patientId: 'B' })], 'A', 'P'),
    /PLAN_CONFLICT/
  );
});

test('B06', 'Partial page missing installment rows throws INCOMPLETE_OR_AMBIGUOUS', () => {
  assert.throws(() => planBalance(baseSchedule.slice(0, 5), 'A', 'P'), /INCOMPLETE_OR_AMBIGUOUS/);
});

test('B07', 'Repeated receipt ID throws PLAN_CONFLICT', () => {
  const p = makePay('dup', 5_000_000);
  assert.throws(() => planBalance([...baseSchedule, p, p], 'A', 'P'), /PLAN_CONFLICT/);
});

test('B08', 'Excess payment produces exact 2M credit and 0 outstanding', () => {
  const r = planBalance([...baseSchedule, makePay('p-big', 62_000_000)], 'A', 'P');
  assert.equal(r.outstanding, 0);
  assert.equal(r.credit, 2_000_000);
});

test('B09', 'Refund or non-standard row on plan throws REVIEW_REQUIRED', () => {
  assert.throws(
    () => planBalance([...baseSchedule, makePay('ref', 1_000_000, { subType: 'refund' })], 'A', 'P'),
    /REVIEW_REQUIRED/
  );
});

test('B10-B11', 'reportRial fails closed when unset, multiplies TOMAN by 10, leaves IRR unchanged', () => {
  assert.throws(() => reportRial(30_000_000n, ''), /UNVERIFIED_STORAGE_UNIT/);
  assert.throws(() => reportRial(30_000_000n, 'MIXED'), /UNVERIFIED_STORAGE_UNIT/);
  assert.equal(reportRial(30_000_000n, 'TOMAN'), 300_000_000n);
  assert.equal(reportRial(30_000_000n, 'IRR'), 30_000_000n);
});

console.log(`\nMD-FINAL-003B SUMMARY: ${passed} passed, 0 failed`);
