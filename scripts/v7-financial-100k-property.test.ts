import assert from 'node:assert/strict';
import test from 'node:test';
import { getInstallmentRemainingAmount } from '../src/utils/guaranteeValidation.ts';
import { computeSingleImplantItemShare } from '../src/utils/implantShareCalc.ts';
import type { FinancialItem, ImplantSurgeryItem, StaffMember } from '../src/types/clinic.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic oldest-due-first installment allocator (integer Toman only).
 * Matches V7-INS-013 reference contract:
 *   60M / 6x10M -> pay 7M => 53M rem -> pay 15M => 38M rem -> pay 8M => 30M rem (first 3 completed).
 */
function allocateOldestDueFirst(
  installmentAmounts: number[],
  payments: number[]
): {
  remainingPerInstallment: number[];
  totalRemaining: number;
  overpaymentCredit: number;
  completedCount: number;
} {
  for (const a of installmentAmounts) {
    if (!Number.isInteger(a) || a < 0) throw new Error('Invalid installment amount');
  }
  for (const p of payments) {
    if (!Number.isInteger(p) || p < 0) throw new Error('Invalid payment amount');
  }
  const rem = installmentAmounts.slice();
  let credit = 0;
  for (const rawPay of payments) {
    let available = rawPay;
    for (let i = 0; i < rem.length && available > 0; i++) {
      const applied = Math.min(rem[i], available);
      rem[i] -= applied;
      available -= applied;
    }
    if (available > 0) credit += available;
  }
  const totalRemaining = rem.reduce((s, v) => s + v, 0);
  const completedCount = rem.filter((v) => v === 0).length;
  return { remainingPerInstallment: rem, totalRemaining, overpaymentCredit: credit, completedCount };
}

const TEST_SEED = Number(process.env.TEST_SEED || '424242');

const STAFF: StaffMember[] = [
  {
    id: 'st-v7-owner',
    name: 'دکتر مالک',
    email: 'owner@example.invalid',
    phone: '09000000001',
    role: 'admin',
    shareModel: 'owner_full',
    sharePercent: 100,
    fixedSurgeryFee: 0,
    active: true,
    permissions: [],
  },
  {
    id: 'st-v7-partner',
    name: 'دکتر شریک درصدی',
    email: 'partner@example.invalid',
    phone: '09000000002',
    role: 'admin',
    shareModel: 'percent',
    sharePercent: 45,
    fixedSurgeryFee: 0,
    active: true,
    permissions: [],
  },
  {
    id: 'st-v7-assoc',
    name: 'دکتر همکار',
    email: 'assoc@example.invalid',
    phone: '09000000003',
    role: 'doctor',
    shareModel: 'net_half',
    sharePercent: 50,
    fixedSurgeryFee: 0,
    active: true,
    permissions: [],
  },
];

test('V7-INS-013-REF: Mandatory 60M / 6x10M reference scenario (7M -> 53M, +15M -> 38M, +8M -> 30M, first 3 completed)', () => {
  const schedule = [10_000_000, 10_000_000, 10_000_000, 10_000_000, 10_000_000, 10_000_000];

  const after1 = allocateOldestDueFirst(schedule, [7_000_000]);
  assert.equal(after1.totalRemaining, 53_000_000);
  assert.equal(after1.remainingPerInstallment[0], 3_000_000);
  assert.equal(after1.overpaymentCredit, 0);
  assert.equal(after1.completedCount, 0);

  const after2 = allocateOldestDueFirst(schedule, [7_000_000, 15_000_000]);
  assert.equal(after2.totalRemaining, 38_000_000);
  assert.equal(after2.remainingPerInstallment[0], 0);
  assert.equal(after2.remainingPerInstallment[1], 0);
  assert.equal(after2.remainingPerInstallment[2], 8_000_000);
  assert.equal(after2.overpaymentCredit, 0);
  assert.equal(after2.completedCount, 2);

  const after3 = allocateOldestDueFirst(schedule, [7_000_000, 15_000_000, 8_000_000]);
  assert.equal(after3.totalRemaining, 30_000_000);
  assert.deepEqual(after3.remainingPerInstallment, [0, 0, 0, 10_000_000, 10_000_000, 10_000_000]);
  assert.equal(after3.overpaymentCredit, 0);
  assert.equal(after3.completedCount, 3);
});

test('V7-INS-013-100K: 100,000 deterministic financial, installment, and multi-doctor property scenarios', () => {
  const rng = mulberry32(TEST_SEED ^ 0x70707);
  const TRIALS = 100_000;

  for (let i = 0; i < TRIALS; i++) {
    const bucket = i % 3;
    if (bucket === 0) {
      // Oldest-due-first equal & unequal installment allocation conservation
      const count = Math.floor(rng() * 8) + 1;
      const schedule: number[] = [];
      let totalDebt = 0;
      for (let k = 0; k < count; k++) {
        const amt = (Math.floor(rng() * 20) + 1) * 500_000;
        schedule.push(amt);
        totalDebt += amt;
      }
      const payCount = Math.floor(rng() * 6) + 1;
      const payments: number[] = [];
      let totalPaid = 0;
      for (let p = 0; p < payCount; p++) {
        const amt = Math.floor(rng() * 15) * 1_000_000;
        payments.push(amt);
        totalPaid += amt;
      }
      const res = allocateOldestDueFirst(schedule, payments);
      assert.equal(res.totalRemaining - res.overpaymentCredit, totalDebt - totalPaid);
      assert.ok(res.totalRemaining >= 0);
      assert.ok(res.overpaymentCredit >= 0);
      assert.equal(Number.isInteger(res.totalRemaining), true);
      assert.equal(Number.isInteger(res.overpaymentCredit), true);
      if (totalPaid >= totalDebt) {
        assert.equal(res.totalRemaining, 0);
        assert.equal(res.overpaymentCredit, totalPaid - totalDebt);
        assert.equal(res.completedCount, count);
      } else {
        assert.equal(res.overpaymentCredit, 0);
        assert.equal(res.totalRemaining, totalDebt - totalPaid);
      }
    } else if (bucket === 1) {
      // Production getInstallmentRemainingAmount invariant
      const totalSteps = Math.floor(rng() * 12) + 1;
      const each = (Math.floor(rng() * 15) + 1) * 500_000;
      const paidSteps = Math.floor(rng() * (totalSteps + 1));
      const isPlanRow = rng() < 0.5;
      const statusRoll = rng();
      const status: FinancialItem['status'] =
        statusRoll < 0.25 ? 'paid' : statusRoll < 0.35 ? 'returned' : statusRoll < 0.5 ? 'bounced' : 'pending';
      const sayadiStatus = statusRoll >= 0.5 && statusRoll < 0.55 ? 'replaced' : undefined;
      const amount = isPlanRow ? each : each * totalSteps;
      const item: FinancialItem = {
        id: `v7-fin-${i}`,
        patientId: `v7-pat-${i}`,
        patientName: `بیمار ${i}`,
        kind: 'installment',
        title: `قسط ${i}`,
        amount,
        dueDateKey: '1405-06-15',
        status,
        sayadiStatus,
        installmentPlanId: isPlanRow ? `v7-plan-${i}` : undefined,
        installmentTotalCount: totalSteps,
        installmentPaidCount: paidSteps,
        installmentAmountEach: each,
        toothPalmer: '',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 1,
        doctorName: 'دکتر مالک',
        notes: '',
      };
      const rem = getInstallmentRemainingAmount(item);
      assert.equal(Number.isInteger(rem), true);
      assert.ok(rem >= 0 && rem <= amount);
      if (status === 'paid' || status === 'returned' || sayadiStatus === 'replaced') {
        assert.equal(rem, 0);
      }
    } else {
      // Production computeSingleImplantItemShare integer Toman conservation
      const patientFee = (Math.floor(rng() * 50) + 5) * 1_000_000;
      const labCost = rng() < 0.4 ? Math.floor(rng() * 8) * 500_000 : 0;
      const isFixture = rng() < 0.5;
      const fixtureCost = isFixture ? Math.floor(rng() * 10) * 500_000 : 0;
      const done = rng() < 0.85;
      const netAfterLab = Math.max(0, patientFee - labCost);
      const effFixture = isFixture ? fixtureCost : 0;
      const stage: ImplantSurgeryItem = {
        id: `v7-imp-${i}`,
        category: isFixture ? 'fixture_surgery' : 'gbr_block',
        title: isFixture ? 'کاشت فیکسچر' : 'پیوند استخوان',
        patientFee,
        materialOwnerCost: fixtureCost,
        labCost,
        doctorName: STAFF[0].name,
        dateKey: '1405-05-10',
        stageTag: 'surgery',
        done,
        doctorAllocations: [
          { id: 'a1', doctorName: STAFF[0].name, role: 'lead_surgeon', mode: 'formula' },
          {
            id: 'a2',
            doctorName: STAFF[1].name,
            role: 'co_surgeon',
            mode: rng() < 0.5 ? 'percent' : 'fixed',
            percent: Math.floor(rng() * 40) + 5,
            fixedAmount: Math.floor(rng() * 5) * 500_000,
          },
          {
            id: 'a3',
            doctorName: STAFF[2].name,
            role: 'assistant',
            mode: 'fixed',
            fixedAmount: Math.floor(rng() * 3) * 500_000,
          },
        ],
      };
      const row = computeSingleImplantItemShare(stage, STAFF);
      assert.equal(Number.isInteger(row.doctorShare), true);
      if (!done) {
        assert.equal(row.doctorShare, 0);
      } else {
        assert.ok(row.doctorShare <= netAfterLab);
        const totalAlloc = row.doctorShares.reduce((s, d) => s + d.doctorShare, 0);
        assert.equal(totalAlloc, row.doctorShare);
        const nonOwner = row.doctorShares
          .filter((d) => d.doctorName !== STAFF[0].name)
          .reduce((s, d) => s + d.doctorShare, 0);
        if (nonOwner + effFixture <= netAfterLab) {
          assert.equal(totalAlloc + row.clinicUnallocatedRemainderAfterFixture, netAfterLab - effFixture);
        }
      }
    }
  }
});
