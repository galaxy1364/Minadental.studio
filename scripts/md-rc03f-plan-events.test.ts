/**
 * MD-RC03-F Event-Sourced Installment, Cheque & Refund Projection Test Suite
 *
 * Covers MD-F03-001..003, MD-F05-001, MD-F06-001..004, MD-F07-001,
 * and 10,000 deterministic seeded cases (TEST_SEED=14050101).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FinancialItem } from '../src/types/clinic';
import { splitInstallmentsExact } from '../src/domain/clinicRules.ts';
import { projectPlan, type PlanEvent } from '../src/domain/planEvents.ts';

const scope = { clinic: 'C', patient: 'A', plan: 'P' };
const M = 1_000_000;

const schedule = (): FinancialItem[] =>
  Array.from(
    { length: 6 },
    (_, i) =>
      ({
        kind: 'installment',
        id: `i${i}`,
        patientId: 'A',
        installmentPlanId: 'P',
        amount: 10 * M,
        status: 'pending',
        dueDateKey: `1405-0${i + 1}-12`,
        installmentTotalCount: 6,
        patientName: '',
        doctorName: '',
        toothPalmer: '',
        title: '',
      }) as FinancialItem
  );

const ev = (
  seq: number,
  kind: PlanEvent['kind'],
  amount: number,
  source?: string
): PlanEvent => ({
  ...scope,
  seq,
  id: `e${seq}`,
  kind,
  amount: amount * M,
  unit: 'TOMAN',
  ...(source ? { source } : {}),
});

const run = (...events: PlanEvent[]) =>
  projectPlan(scope, [...schedule()].reverse(), events, events.length);

test('MD-RC03F-ALLOC: 60M / 6x10M partial, overlap, refund (43M), excess (2M credit), reverse', () => {
  const p7 = ev(1, 'payment', 7);
  const p13 = ev(2, 'payment', 13);
  const r3 = ev(3, 'refund', 3, 'e2');

  assert.equal(run(p7).remaining[0].left, 3 * M);
  assert.equal(run(p7).outstanding, 53 * M);

  assert.equal(run(p13, p7).outstanding, 40 * M);

  const afterRefund = run(p7, p13, r3);
  assert.equal(afterRefund.net, 17 * M);
  assert.equal(afterRefund.outstanding, 43 * M);
  assert.deepEqual(
    afterRefund.remaining.map((x) => x.left / M),
    [0, 3, 10, 10, 10, 10]
  );

  const excess = run(ev(1, 'payment', 62));
  assert.equal(excess.outstanding, 0);
  assert.equal(excess.credit, 2 * M);

  assert.equal(run(ev(1, 'payment', 62), ev(2, 'refund', 3, 'e1')).outstanding, 1 * M);
  assert.equal(run(p7, ev(2, 'reverse', 7, 'e1')).net, 0);
});

test('MD-RC03F-CHEQUE: issue -> bounce -> replace -> clear once -> refund from cleared', () => {
  const issue = ev(1, 'issue', 10);
  const bounce = ev(2, 'bounce', 10, 'e1');
  const replace = ev(3, 'replace', 10, 'e1');
  const clear = ev(4, 'clear', 10, 'e3');

  assert.equal(run(issue).net, 0);
  assert.equal(run(issue, bounce).net, 0);
  assert.equal(run(issue, bounce, replace).net, 0);
  assert.equal(run(issue, bounce, replace, clear).net, 10 * M);
  assert.equal(run(issue, bounce, replace, clear, ev(5, 'refund', 1, 'e4')).net, 9 * M);

  // Reject clearing replaced cheque, duplicate clear, bouncing cleared, mismatched amount
  assert.throws(() => run(issue, bounce, replace, { ...clear, source: 'e1' }), /REVIEW/);
  assert.throws(() => run(issue, bounce, replace, clear, ev(5, 'clear', 10, 'e3')), /REVIEW/);
  assert.throws(() => run(issue, bounce, replace, clear, ev(5, 'bounce', 10, 'e3')), /REVIEW/);
  assert.throws(() => run(issue, { ...bounce, amount: 9 * M }), /MISMATCH/);
});

test('MD-RC03F-SPLIT: indivisible 100,000,000 / 3 sums exactly to 100,000,000', () => {
  const parts = splitInstallmentsExact(100 * M, 3);
  assert.equal(parts.length, 3);
  assert.equal(
    parts.reduce((a, b) => a + b, 0),
    100 * M
  );
});

test('MD-RC03F-GUARDS: scope, unit, duplicate, gap, negative, fraction, overflow, incomplete', () => {
  const p7 = ev(1, 'payment', 7);
  const p13 = ev(2, 'payment', 13);
  assert.throws(() => run({ ...p7, clinic: 'X' }), /SCOPE/);
  assert.throws(() => run({ ...p7, patient: 'B' }), /SCOPE/);
  assert.throws(() => run({ ...p7, plan: 'Q' }), /SCOPE/);
  assert.throws(() => run({ ...p7, unit: 'IRR' as unknown as 'TOMAN' }), /INVALID/);
  assert.throws(() => run(p7, { ...p13, id: p7.id }), /DUPLICATE/);
  assert.throws(() => run(p13), /GAP/);
  assert.throws(() => run(ev(1, 'payment', -1)), /INVALID/);
  assert.throws(() => run({ ...p7, amount: 0.2 }), /INVALID/);
  assert.throws(() => run(p7, ev(2, 'refund', 7.000001, 'e1')), /LIMIT/);
  assert.throws(() => run(p7, ev(2, 'reverse', 6, 'e1')), /REVIEW/);
  assert.throws(() => run({ ...p7, amount: Number.MAX_SAFE_INTEGER }, p13), /OVERFLOW/);
  assert.throws(() => projectPlan(scope, schedule().slice(1), [], 0), /INCOMPLETE/);
  assert.throws(() => projectPlan(scope, schedule(), [p7], 2), /INCOMPLETE/);
});

test('MD-RC03F-PROP-10K: 10,000 deterministic seeded cases (seed=14050101)', () => {
  let seed = 14050101;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  for (let n = 0; n < 10_000; n += 1) {
    const u = 1 + (rand() % 70_000_000);
    const v = 1 + (rand() % 40_000_000);
    const w = 1 + (rand() % v);
    const q = run(
      { ...ev(2, 'payment', 0), amount: v },
      { ...ev(3, 'refund', 0, 'e2'), amount: w },
      { ...ev(1, 'payment', 0), amount: u }
    );
    assert.equal(q.net, u + v - w);
    assert.equal(q.outstanding, Math.max(0, 60 * M - u - v + w));
    assert.equal(q.credit, Math.max(0, u + v - w - 60 * M));
    q.remaining.forEach((row, h) => {
      assert.equal(row.left, Math.min(10 * M, Math.max(0, (h + 1) * 10 * M - q.net)));
    });
  }
});
