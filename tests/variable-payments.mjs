import test from 'node:test';
import assert from 'node:assert/strict';
import { planBalance } from '../src/domain/planBalance.ts';
import { projectPlan } from '../src/domain/planEvents.ts';
import { applyCollection } from '../src/domain/collection.ts';
import { getInstallmentPaidAmount, getPlanRowRemaining } from '../src/domain/variableCollection.ts';

const scope = { clinic: 'minadental_main', patient: 'p-var-1', plan: 'plan-60m' };
const dates = ['1405-01-15', '1405-02-15', '1405-03-15', '1405-04-15', '1405-05-15', '1405-06-15'];

function makeSchedule() {
  return dates.map((dueDateKey, i) => ({
    id: `inst-${i + 1}`,
    patientId: scope.patient,
    patientName: 'بیمار آزمون اقساط',
    toothPalmer: 'UR 6',
    kind: 'installment',
    title: `قسط ${i + 1}`,
    amount: 8_000_000,
    dueDateKey,
    status: 'pending',
    installmentPlanId: scope.plan,
    installmentTotalCount: 6,
    installmentPaidCount: 0,
  }));
}

test('variable payments [5M,11M,8M,4M,12M,8M] settle 48M debt (60M - 12M deposit) accurately', () => {
  const schedule = makeSchedule();
  const payments = [5_000_000, 11_000_000, 8_000_000, 4_000_000, 12_000_000, 8_000_000];
  const expectedBalances = [43_000_000, 32_000_000, 24_000_000, 20_000_000, 8_000_000, 0];
  const expectedPerInst = [
    [3_000_000, 8_000_000, 8_000_000, 8_000_000, 8_000_000, 8_000_000], // after 5M
    [0, 0, 8_000_000, 8_000_000, 8_000_000, 8_000_000],                 // after 11M (3M + 8M)
    [0, 0, 0, 8_000_000, 8_000_000, 8_000_000],                         // after 8M
    [0, 0, 0, 4_000_000, 8_000_000, 8_000_000],                         // after 4M
    [0, 0, 0, 0, 0, 8_000_000],                                         // after 12M (4M + 8M)
    [0, 0, 0, 0, 0, 0],                                                 // after 8M
  ];

  const events = [];
  for (let i = 0; i < payments.length; i++) {
    events.push({
      ...scope,
      seq: i + 1,
      id: `rcpt-${i + 1}`,
      kind: 'payment',
      amount: payments[i],
      unit: 'TOMAN',
    });
    const proj = projectPlan(scope, schedule, events, events.length);
    assert.equal(proj.unit, 'TOMAN');
    assert.equal(proj.outstanding, expectedBalances[i]);
    assert.equal(proj.credit, 0);
    assert.deepEqual(
      proj.remaining.map((r) => r.left),
      expectedPerInst[i]
    );
  }

  const finalReceipts = payments.map((amount, i) => ({
    id: `pay-${i + 1}`,
    patientId: scope.patient,
    kind: 'payment',
    status: 'paid',
    amount,
    installmentPlanId: scope.plan,
  }));
  const finalBalance = planBalance([...schedule, ...finalReceipts], scope.patient, scope.plan);
  assert.equal(finalBalance.outstanding, 0);
  assert.equal(finalBalance.credit, 0);
  assert.equal(finalBalance.unit, 'TOMAN');
  assert.equal(payments.reduce((s, x) => s + x, 0) + 12_000_000, 60_000_000);
});

test('variable payment edge cases: duplicate id, reversal, cheque bounce/replace/clear, partial refund, overpay credit', () => {
  const schedule = makeSchedule();

  // Duplicate receipt ID rejected
  assert.throws(
    () =>
      projectPlan(
        scope,
        schedule,
        [
          { ...scope, seq: 1, id: 'dup-1', kind: 'payment', amount: 5_000_000, unit: 'TOMAN' },
          { ...scope, seq: 2, id: 'dup-1', kind: 'payment', amount: 5_000_000, unit: 'TOMAN' },
        ],
        2
      ),
    /DUPLICATE_OR_GAP/
  );

  // Payment reversal restores full balance
  const reversed = projectPlan(
    scope,
    schedule,
    [
      { ...scope, seq: 1, id: 'r1', kind: 'payment', amount: 5_000_000, unit: 'TOMAN' },
      { ...scope, seq: 2, id: 'rev1', kind: 'reverse', amount: 5_000_000, unit: 'TOMAN', source: 'r1' },
    ],
    2
  );
  assert.equal(reversed.outstanding, 48_000_000);
  assert.equal(reversed.net, 0);

  // Partial refund reduces paid amount cleanly and blocks over-refund
  const refunded = projectPlan(
    scope,
    schedule,
    [
      { ...scope, seq: 1, id: 'r1', kind: 'payment', amount: 11_000_000, unit: 'TOMAN' },
      { ...scope, seq: 2, id: 'ref1', kind: 'refund', amount: 3_000_000, unit: 'TOMAN', source: 'r1' },
    ],
    2
  );
  assert.equal(refunded.net, 8_000_000);
  assert.equal(refunded.outstanding, 40_000_000);
  assert.throws(
    () =>
      projectPlan(
        scope,
        schedule,
        [
          { ...scope, seq: 1, id: 'r1', kind: 'payment', amount: 11_000_000, unit: 'TOMAN' },
          { ...scope, seq: 2, id: 'ref1', kind: 'refund', amount: 12_000_000, unit: 'TOMAN', source: 'r1' },
        ],
        2
      ),
    /REFUND_LIMIT/
  );

  // Cheque issue -> bounce -> replace -> clear
  const chequeFlow = projectPlan(
    scope,
    schedule,
    [
      { ...scope, seq: 1, id: 'chk-1', kind: 'issue', amount: 8_000_000, unit: 'TOMAN' },
      { ...scope, seq: 2, id: 'chk-1-b', kind: 'bounce', amount: 8_000_000, unit: 'TOMAN', source: 'chk-1' },
      { ...scope, seq: 3, id: 'chk-2', kind: 'replace', amount: 8_000_000, unit: 'TOMAN', source: 'chk-1' },
      { ...scope, seq: 4, id: 'chk-2-c', kind: 'clear', amount: 8_000_000, unit: 'TOMAN', source: 'chk-2' },
    ],
    4
  );
  assert.equal(chequeFlow.net, 8_000_000);
  assert.equal(chequeFlow.outstanding, 40_000_000);
  assert.deepEqual(
    chequeFlow.checks.map((c) => [c.id, c.state]),
    [
      ['chk-1', 'replaced'],
      ['chk-2', 'cleared'],
    ]
  );

  // Overpayment keeps unallocated credit separate from outstanding
  const overpaid = projectPlan(
    scope,
    schedule,
    [{ ...scope, seq: 1, id: 'r-big', kind: 'payment', amount: 50_000_000, unit: 'TOMAN' }],
    1
  );
  assert.equal(overpaid.outstanding, 0);
  assert.equal(overpaid.credit, 2_000_000);

  // Single-row applyCollection intentionally remains exact-match only (rejects 5M & 11M on 8M row)
  const inst = makeSchedule()[0];
  for (const amt of [5_000_000, 11_000_000]) {
    assert.throws(
      () =>
        applyCollection(
          inst,
          { ...inst, id: `r-${amt}`, kind: 'payment', status: 'paid', amount: amt },
          { id: inst.id, paidCount: 0, dueDateKey: inst.dueDateKey, amount: inst.amount }
        ),
      /INVALID_FINANCIAL_DATA/
    );
  }
});

test('P0-01/P0-02 partial installment display totals preserve scheduled = allocated + remaining invariant', () => {
  const schedule = makeSchedule();
  schedule[0] = { ...schedule[0], installmentAllocatedAmount: 5_000_000, status: 'pending' };

  const totalAmount = schedule.reduce((s, x) => s + x.amount, 0);
  const paidAmount = schedule.reduce((s, x) => s + getInstallmentPaidAmount(x), 0);
  const remainingAmount = schedule.reduce((s, x) => s + getPlanRowRemaining(x), 0);
  const paidSteps = schedule.filter((x) => getPlanRowRemaining(x) === 0).length;
  const partialSteps = schedule.filter((x) => {
    const p = getInstallmentPaidAmount(x);
    return p > 0 && getPlanRowRemaining(x) > 0;
  }).length;
  const nextDue = schedule.find((x) => getPlanRowRemaining(x) > 0);

  assert.equal(totalAmount, 48_000_000);
  assert.equal(paidAmount, 5_000_000);
  assert.equal(remainingAmount, 43_000_000);
  assert.equal(totalAmount, paidAmount + remainingAmount);
  assert.equal(paidSteps, 0);
  assert.equal(partialSteps, 1);
  assert.equal(nextDue?.id, 'inst-1');
  assert.equal(getPlanRowRemaining(nextDue), 3_000_000);
});
