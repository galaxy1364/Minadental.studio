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

const TEST_SEED = Number(process.env.TEST_SEED || '424242');

const STAFF: StaffMember[] = [
  {
    id: 'st-own',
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
    id: 'st-pct',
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
    id: 'st-assoc',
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

test('V6-FIN-10K: 10,000 deterministic property-based financial & multi-doctor conservation trials', () => {
  const rng = mulberry32(TEST_SEED);
  const TRIALS = 10_000;

  for (let i = 0; i < TRIALS; i++) {
    if (i % 2 === 0) {
      // Half: Installment remaining math across per-month plan rows and legacy multi-step rows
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
        id: `fin-${i}`,
        patientId: `pat-${i}`,
        patientName: `بیمار ${i}`,
        kind: 'installment',
        title: `قسط آزمایشی ${i}`,
        amount,
        dueDateKey: '1405-06-15',
        status,
        sayadiStatus,
        installmentPlanId: isPlanRow ? `plan-${i}` : undefined,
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

      const remaining = getInstallmentRemainingAmount(item);
      assert.equal(Number.isInteger(remaining), true, `Non-integer remaining on trial ${i}`);
      assert.ok(remaining >= 0, `Negative remaining on trial ${i}`);
      assert.ok(remaining <= amount, `Remaining > amount on trial ${i}`);
      if (status === 'paid' || status === 'returned' || sayadiStatus === 'replaced') {
        assert.equal(remaining, 0, `Closed/replaced installment left balance on trial ${i}`);
      } else if (isPlanRow) {
        assert.equal(remaining, amount, `Open plan-row remaining mismatch on trial ${i}`);
      } else if (paidSteps === 0 || totalSteps === 1) {
        assert.equal(remaining, amount, `Unpaid legacy installment mismatch on trial ${i}`);
      }
    } else {
      // Half: Multi-doctor implant exact integer Toman conservation
      const patientFee = (Math.floor(rng() * 50) + 5) * 1_000_000;
      const labCost = rng() < 0.4 ? Math.floor(rng() * 8) * 500_000 : 0;
      const isFixture = rng() < 0.5;
      const fixtureCost = isFixture ? Math.floor(rng() * 10) * 500_000 : 0;
      const done = rng() < 0.85;
      const netAfterLab = Math.max(0, patientFee - labCost);
      const effFixture = isFixture ? fixtureCost : 0;

      const stage: ImplantSurgeryItem = {
        id: `imp-${i}`,
        category: isFixture ? 'fixture_surgery' : 'sinus_lift',
        title: isFixture ? 'کاشت فیکسچر' : 'سینوس لیفت',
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
      assert.equal(Number.isInteger(row.doctorShare), true, `Non-integer doctorShare on trial ${i}`);
      assert.equal(
        Number.isInteger(row.clinicUnallocatedRemainderAfterFixture),
        true,
        `Non-integer remainder on trial ${i}`
      );
      if (!done) {
        assert.equal(row.doctorShare, 0, `Undone stage paid doctor on trial ${i}`);
        assert.equal(row.clinicUnallocatedRemainderAfterFixture, 0, `Undone stage retained remainder on trial ${i}`);
      } else {
        assert.ok(row.doctorShare <= netAfterLab, `doctorShare > netAfterLab on trial ${i}`);
        const totalAlloc = row.doctorShares.reduce((s, d) => s + d.doctorShare, 0);
        assert.equal(totalAlloc, row.doctorShare, `Allocated sum != doctorShare on trial ${i}`);
        const nonOwner = row.doctorShares
          .filter((d) => d.doctorName !== STAFF[0].name)
          .reduce((s, d) => s + d.doctorShare, 0);
        if (nonOwner + effFixture <= netAfterLab) {
          assert.equal(
            totalAlloc + row.clinicUnallocatedRemainderAfterFixture,
            netAfterLab - effFixture,
            `Exact Toman conservation violated on trial ${i}`
          );
        }
      }
    }
  }
});
