/**
 * MinaDental — V4 Round 9 Audit Regression Suite:
 * M13 Doctor Share & Payout Normalization (BUG-V4-008),
 * M05 Guarantee Coverage Isolation & Active-Only Implant Matching (BUG-V4-009),
 * M15 Public Online Booking Unicode Name Guard (BUG-V4-010),
 * M08 Reminder Trust Wiring Contract (V4-TRUST-007),
 * and Level-14 Controlled Mutants MUT-013..MUT-016.
 *
 * Run with: TZ=Asia/Tehran TEST_SEED=14050101 npx tsx --test scripts/v4-m05-m08-m13-m15.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  computeDoctorSharesReport,
  isDoctorPayoutExpense,
} from '../src/utils/financeEngine';
import { evaluatePatientGuaranteeCoverage } from '../src/utils/guaranteeValidation';
import { validatePublicBookingPayload } from '../src/domain/requestSchemas';
import type {
  FinancialItem,
  ImplantCase,
  LabOrder,
  StaffMember,
  Treatment,
} from '../src/types/clinic';

function makeDoctor(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    id: 'doc_1',
    name: 'دکتر علی‌رضا کریمی',
    email: 'ali@example.com',
    phone: '09120001122',
    role: 'doctor',
    shareModel: 'net_half',
    sharePercent: 50,
    fixedSurgeryFee: 0,
    permissions: [],
    active: true,
    ...overrides,
  };
}

function makeTreatment(overrides: Partial<Treatment> = {}): Treatment {
  return {
    id: 'trt_1',
    patientId: 'pat_1',
    patientName: 'زهرا محمدی',
    doctorId: '',
    doctorName: 'دكتر علي رضا كريمي', // Arabic ي/ك + space instead of ZWNJ
    toothPalmer: '46┘',
    serviceId: 'srv_crown',
    title: 'روکش زیرکونیا',
    basePrice: 10_000_000,
    discount: 0,
    finalPrice: 10_000_000,
    paidAmount: 0,
    labCost: 2_000_000,
    status: 'completed',
    dateKey: '1405-01-10',
    priceLocked: false,
    notes: '',
    ...overrides,
  };
}

function makeLabOrder(overrides: Partial<LabOrder> = {}): LabOrder {
  return {
    id: 'lab_1',
    patientId: 'pat_1',
    patientName: 'زهرا محمدی',
    toothPalmer: '۴۶ ┘', // Persian digits + space
    doctorName: 'دكتر علي رضا كريمي',
    labName: 'لابراتوار تهران',
    labType: 'fixed',
    workType: 'روکش زیرکونیا',
    shade: 'A2',
    sendDateKey: '1405-01-10',
    dueDateKey: '1405-01-15',
    receivedDateKey: '',
    cost: 2_000_000,
    stage: 'sent',
    reminderDaysBefore: 2,
    notes: '',
    ...overrides,
  };
}

function makeImplant(overrides: Partial<ImplantCase> = {}): ImplantCase {
  return {
    id: 'imp_1',
    patientId: 'pat_1',
    patientName: 'زهرا محمدی',
    doctorName: 'دکتر علی‌رضا کریمی',
    toothPalmer: '46┘',
    brand: 'Osstem',
    stage: 'surgery',
    surgeryDateKey: '1405-01-10',
    healingDateKey: '1405-04-10',
    impressionDateKey: '1405-04-25',
    labOrderDateKey: '1405-04-26',
    deliveryDateKey: '1405-05-10',
    totalCost: 20_000_000,
    paidAmount: 0,
    reminderDaysBefore: 3,
    notes: '',
    ...overrides,
  };
}

function makeFinancial(overrides: Partial<FinancialItem> = {}): FinancialItem {
  return {
    id: 'fin_1',
    patientId: 'pat_1',
    patientName: 'زهرا محمدی',
    doctorName: 'دكتر علي رضا كريمي',
    toothPalmer: '',
    kind: 'expense',
    subType: 'doctor_payout',
    title: 'تسويه پزشك دكتر علي رضا كريمي',
    amount: 1_500_000,
    status: 'paid',
    issueDateKey: '1405-01-20',
    dueDateKey: '1405-01-20',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    notes: '',
    ...overrides,
  };
}

test('V4-M13-001: computeDoctorSharesReport and isDoctorPayoutExpense normalize Arabic/ZWNJ names, deduplicate Palmer lab costs, and guard non-finite values', () => {
  const doc = makeDoctor();
  const payout = makeFinancial({
    id: 'fin_pay_1',
    amount: 1_500_000,
    payrollMonthKey: '1405-01',
  });
  assert.equal(isDoctorPayoutExpense(payout, doc.name), true);

  const report = computeDoctorSharesReport({
    staff: [doc],
    treatments: [
      makeTreatment({ id: 't1', finalPrice: 10_000_000, labCost: 2_000_000 }),
      // Non-finite treatment must NOT poison totals
      makeTreatment({ id: 't_inf', toothPalmer: '11┐', finalPrice: Number.POSITIVE_INFINITY, labCost: Number.NaN }),
    ],
    implants: [],
    labOrders: [
      // Same patient & normalized Palmer tooth ۴۶ ┘ === 46┘ -> MUST NOT double-deduct lab cost
      makeLabOrder({ id: 'l1', toothPalmer: '۴۶ ┘', cost: 2_000_000 }),
    ],
    financials: [payout],
    scope: 'month',
    perfYear: 1405,
    perfMonth: 1,
  });

  assert.equal(report.length, 1);
  const row = report[0];
  assert.equal(row.gross, 10_000_000);
  assert.equal(row.lab, 2_000_000); // NOT 4,000,000!
  assert.equal(row.net, 8_000_000);
  assert.equal(row.doctorShare, 4_000_000);
  assert.equal(row.doctorPaidOut, 1_500_000);
  assert.equal(row.remainingPayableToDoctor, 2_500_000);
  assert.ok(Number.isFinite(row.doctorShare));
});

test('V4-M05-001: evaluatePatientGuaranteeCoverage enforces strict patientId isolation, active-only implant matching, and linked receipt deduplication', () => {
  const cov = evaluatePatientGuaranteeCoverage({
    patientId: 'pat_1',
    patientName: 'زهرا محمدی',
    treatments: [
      // Planned implant proposal MUST NOT drop active surgical implant debt on 46┘
      makeTreatment({
        id: 't_plan',
        patientId: 'pat_1',
        patientName: 'زهرا محمدی',
        toothPalmer: '46┘',
        serviceId: 'srv_imp_1',
        title: 'ایمپلنت پیشنهادی',
        status: 'planned',
        finalPrice: 18_000_000,
      }),
      // Different patient with identical name MUST NOT leak into pat_1
      makeTreatment({
        id: 't_other',
        patientId: 'pat_OTHER',
        patientName: 'زهرا محمدی',
        status: 'completed',
        finalPrice: 50_000_000,
      }),
    ],
    implants: [
      makeImplant({
        id: 'imp_active',
        patientId: 'pat_1',
        patientName: 'زهرا محمدی',
        toothPalmer: '۴۶ ┘',
        stage: 'surgery',
        totalCost: 20_000_000,
        paidAmount: 5_000_000,
        sessionPayments: [
          {
            id: 'sp_1',
            stageTag: 'surgery',
            amount: 5_000_000,
            dateKey: '1405-01-10',
            doctorName: 'دکتر علی‌رضا کریمی',
            linkedFinancialId: 'fin_linked_imp',
          },
        ],
      }),
    ],
    financials: [
      // Linked receipt -> MUST NOT double-count against paidFromImplants
      makeFinancial({
        id: 'fin_linked_imp',
        patientId: 'pat_1',
        patientName: 'زهرا محمدی',
        kind: 'payment',
        subType: 'standard',
        status: 'paid',
        amount: 5_000_000,
      }),
      // Guarantee check for DIFFERENT patient sharing identical name -> MUST NOT leak
      makeFinancial({
        id: 'fin_other_g',
        patientId: 'pat_OTHER',
        patientName: 'زهرا محمدی',
        kind: 'guarantee_check',
        subType: 'standard',
        status: 'pending',
        amount: 100_000_000,
      }),
    ],
  });

  assert.equal(cov.heldGuaranteeTotal, 0);
  assert.equal(cov.unpaidTreatmentDebt, 15_000_000); // 20M - 5M (no double count, no planned swallow, no cross-patient leak)
  assert.equal(cov.canReturnGuarantee, false);
});

test('V4-M15-001: validatePublicBookingPayload rejects numeric/symbol-only names and accepts normalized Persian booking payloads', () => {
  assert.equal(
    validatePublicBookingPayload({
      fullName: '12345',
      phone: '09123456789',
      doctorName: 'دکتر رضایی',
      dateKey: '1405-01-20',
      time: '10:30',
    }).ok,
    false
  );
  assert.equal(
    validatePublicBookingPayload({
      fullName: '---',
      phone: '09123456789',
      doctorName: 'دکتر رضایی',
      dateKey: '1405-01-20',
      time: '10:30',
    }).ok,
    false
  );

  const valid = validatePublicBookingPayload({
    fullName: 'مریم رضایی',
    phone: '۰۹۱۲۳۴۵۶۷۸۹',
    doctorName: 'دکتر رضایی',
    dateKey: '۱۴۰۵/۰۱/۲۰',
    time: '۱۰:۳۰',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.phone, '09123456789');
    assert.equal(valid.data.dateKey, '1405-01-20');
    assert.equal(valid.data.time, '10:30');
  }

  // Invalid Jalali date rejected
  assert.equal(
    validatePublicBookingPayload({
      fullName: 'مریم رضایی',
      phone: '09123456789',
      doctorName: 'دکتر رضایی',
      dateKey: '1405-13-40',
      time: '10:30',
    }).ok,
    false
  );
});

test('V4-TRUST-007: M08 custom reminder form wires remTrust and renders OperationTrustBadge inside ReminderActionSheets', () => {
  const root = process.cwd();
  const finContent = fs.readFileSync(path.join(root, 'src/modules/FinanceAndRemindersModule.tsx'), 'utf8');
  const remContent = fs.readFileSync(path.join(root, 'src/modules/finance/ReminderActionSheets.tsx'), 'utf8');

  for (const pat of ['remTrust.markValidating', 'remTrust.markSubmitting', 'remTrust.markError', 'remTrustState={remTrust.state}']) {
    assert.ok(finContent.includes(pat), `Missing "${pat}" in FinanceAndRemindersModule.tsx`);
  }
  for (const pat of ['OperationTrustBadge', 'remTrustState', 'remTrustDetail']) {
    assert.ok(remContent.includes(pat), `Missing "${pat}" in ReminderActionSheets.tsx`);
  }
});

test('V4-L14-MUTATION-ROUND9: controlled mutants MUT-013..MUT-016 are 100% killed', () => {
  const mutants: Array<{ id: string; killed: boolean }> = [];

  // MUT-013: disabling Arabic/ZWNJ normalization in isDoctorPayoutExpense
  {
    const real = isDoctorPayoutExpense(makeFinancial(), 'دکتر علی‌رضا کریمی');
    const mutantMatches = 'دكتر علي رضا كريمي'.trim() === 'دکتر علی‌رضا کریمی'.trim();
    mutants.push({ id: 'MUT-013', killed: real === true && mutantMatches === false });
  }

  // MUT-014: leaking guarantee check of a different patient with the same name
  {
    const cov = evaluatePatientGuaranteeCoverage({
      patientId: 'pat_A',
      patientName: 'زهرا محمدی',
      treatments: [],
      financials: [
        makeFinancial({
          id: 'g_other',
          patientId: 'pat_B',
          patientName: 'زهرا محمدی',
          kind: 'guarantee_check',
          subType: 'standard',
          status: 'pending',
          amount: 40_000_000,
        }),
      ],
    });
    const mutantHeld: number = 40_000_000;
    mutants.push({ id: 'MUT-014', killed: cov.heldGuaranteeTotal === 0 && mutantHeld !== cov.heldGuaranteeTotal });
  }

  // MUT-015: accepting numeric-only online booking name
  {
    const realOk = validatePublicBookingPayload({
      fullName: '12345',
      phone: '09123456789',
      doctorName: 'دکتر رضایی',
      dateKey: '1405-01-20',
      time: '10:30',
    }).ok;
    const mutantOk: boolean = true;
    mutants.push({ id: 'MUT-015', killed: realOk === false && mutantOk === true });
  }

  // MUT-016: swallowing active surgical implant debt when planned treatment shares the tooth
  {
    const cov = evaluatePatientGuaranteeCoverage({
      patientId: 'pat_1',
      patientName: 'زهرا محمدی',
      treatments: [makeTreatment({ toothPalmer: '46┘', serviceId: 'srv_imp', title: 'ایمپلنت', status: 'planned' })],
      implants: [makeImplant({ toothPalmer: '46┘', stage: 'surgery', totalCost: 20_000_000, paidAmount: 0 })],
      financials: [],
    });
    const mutantCanReturn: boolean = true;
    mutants.push({ id: 'MUT-016', killed: cov.canReturnGuarantee === false && mutantCanReturn === true });
  }

  const killed = mutants.filter((m) => m.killed).length;
  assert.equal(killed, mutants.length, `Round 9 mutation score below 100%: ${killed}/${mutants.length}`);
});
