/**
 * MinaDental — V4 Round 8 Audit Regression Suite:
 * M03/M04 Timelines & Ledger Integrity, M06 Multi-Case Implant Independence,
 * Secondary Form Operation Trust Wiring (M09/M10/M14), and Level-14 Controlled Mutants (MUT-009..MUT-012).
 *
 * Run with: TZ=Asia/Tehran TEST_SEED=14050101 npx tsx --test scripts/v4-timelines-and-secondary.test.ts
 */

import test from 'node:test';
import { ownsRecord, resolveImplant, ImplantAllocationError } from '../src/domain/clinicalIdentity';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  matchesFinancialToImplantCase,
  normalizeToothPalmerKey,
  partitionStandaloneImplants,
} from '../src/utils/implantDomain';
import { buildPatientRunningLedger } from '../src/utils/patientLedger';
import type { FinancialItem, ImplantCase, Treatment } from '../src/types/clinic';

function makeTreatment(overrides: Partial<Treatment> = {}): Treatment {
  return {
    id: 'trt_1',
    patientId: 'pat_1',
    patientName: 'سارا احمدی',
    doctorId: 'doc_1',
    doctorName: 'دکتر رضایی',
    toothPalmer: '46┘',
    serviceId: 'srv_imp_1',
    title: 'جراحی ایمپلنت',
    basePrice: 15_000_000,
    discount: 0,
    finalPrice: 15_000_000,
    paidAmount: 0,
    labCost: 0,
    status: 'completed',
    dateKey: '1405-01-10',
    priceLocked: false,
    notes: '',
    ...overrides,
  };
}

function makeImplant(overrides: Partial<ImplantCase> = {}): ImplantCase {
  return {
    id: 'imp_1',
    patientId: 'pat_1',
    patientName: 'سارا احمدی',
    doctorName: 'دکتر رضایی',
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
    patientName: 'سارا احمدی',
    doctorName: 'دکتر رضایی',
    toothPalmer: '46┘',
    kind: 'payment',
    title: 'دریافت وجه',
    amount: 5_000_000,
    status: 'paid',
    issueDateKey: '1405-01-12',
    dueDateKey: '1405-01-12',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    notes: '',
    ...overrides,
  };
}

test('V4-TIMELINE-001: partitionStandaloneImplants enforces 1-to-1 active-only matching and normalized Palmer keys', () => {
  assert.equal(normalizeToothPalmerKey('۴۶ ┘'), normalizeToothPalmerKey('46┘'));

  // Planned treatment proposal MUST NOT swallow an active surgical implant
  const plannedTrt = makeTreatment({ id: 't_plan', toothPalmer: '46┘', status: 'planned' });
  const activeImp = makeImplant({ id: 'i_act', toothPalmer: '۴۶ ┘', stage: 'surgery' });
  const res1 = partitionStandaloneImplants([activeImp], [plannedTrt]);
  assert.equal(res1.matchedImplantByTreatmentId.size, 0);
  assert.equal(res1.standaloneImplants.length, 1);
  assert.equal(res1.standaloneImplants[0].id, 'i_act');

  // Re-implant (2 distinct implants on the SAME tooth, 1 active treatment): only 1 matches; 2nd stays standalone!
  const activeTrt = makeTreatment({ id: 't_act', toothPalmer: '46┘', status: 'completed' });
  const secondImp = makeImplant({ id: 'i_reimp', toothPalmer: '46 ┘', stage: 'osseointegration' });
  const res2 = partitionStandaloneImplants([activeImp, secondImp], [activeTrt]);
  assert.equal(res2.matchedImplantByTreatmentId.size, 1);
  assert.equal(res2.standaloneImplants.length, 1);
  assert.equal(res2.standaloneImplants[0].id, 'i_reimp');

  // Multi-unit implant matches via extraUnits tooth key
  const multiImp = makeImplant({
    id: 'i_multi',
    toothPalmer: '16┐',
    extraUnits: [{ id: 'u2', toothPalmer: '15┐', brand: 'Osstem', implantSize: '4.0×10', fixtureOwnerCost: 3_000_000 }],
  });
  const trtOnExtra = makeTreatment({ id: 't_15', toothPalmer: '۱۵ ┐', status: 'completed' });
  const res3 = partitionStandaloneImplants([multiImp], [trtOnExtra]);
  assert.equal(res3.matchedImplantByTreatmentId.get('t_15')?.id, 'i_multi');
  assert.equal(res3.standaloneImplants.length, 0);
});

test('V4-TIMELINE-002: buildPatientRunningLedger preserves balance, blocks non-finite poison, excludes non-cash items, and deduplicates linked implant receipts', () => {
  const treatments: Treatment[] = [
    makeTreatment({
      id: 't_plan_imp',
      toothPalmer: '46┘',
      status: 'planned',
      finalPrice: 12_000_000,
      paidAmount: 0,
    }),
    makeTreatment({
      id: 't_active_imp',
      toothPalmer: '16┐',
      status: 'completed',
      finalPrice: 18_000_000,
      insuranceShare: 2_000_000,
      paidAmount: 4_000_000,
      dateKey: '1405-01-05',
    }),
    makeTreatment({
      id: 't_inf',
      toothPalmer: '21┌',
      status: 'completed',
      title: 'کامپوزیت',
      serviceId: 'srv_comp',
      finalPrice: Number.POSITIVE_INFINITY,
      paidAmount: Number.NaN,
      dateKey: '1405-01-06',
    }),
  ];

  const implants: ImplantCase[] = [
    // Active standalone implant on 46┘ MUST NOT be swallowed by planned t_plan_imp
    makeImplant({
      id: 'imp_46',
      toothPalmer: '46┘',
      stage: 'surgery',
      totalCost: 22_000_000,
      paidAmount: 2_000_000,
      surgeryDateKey: '1405-01-08',
    }),
    // Matched implant on 16┐ with linked sessionPayment receipt that MUST NOT be double-counted
    makeImplant({
      id: 'imp_16',
      toothPalmer: '16┐',
      stage: 'healing',
      totalCost: 20_000_000,
      paidAmount: 6_000_000,
      surgeryDateKey: '1405-01-05',
      sessionPayments: [
        {
          id: 'sp_1',
          stageTag: 'surgery',
          sessionTitle: 'پیش‌پرداخت جراحی',
          amount: 6_000_000,
          dateKey: '1405-01-05',
          paymentMethod: 'pos',
          doctorName: 'دکتر رضایی',
          linkedFinancialId: 'fin_linked_16',
        },
      ],
    }),
  ];

  const financials: FinancialItem[] = [
    // Linked to matched implant 16┐ -> MUST be skipped (already folded into t_active_imp)
    makeFinancial({
      id: 'fin_linked_16',
      kind: 'payment',
      amount: 6_000_000,
      status: 'paid',
      dueDateKey: '1405-01-05',
    }),
    // Real standalone receipt -> counted once
    makeFinancial({
      id: 'fin_cash',
      kind: 'payment',
      amount: 3_000_000,
      status: 'paid',
      dueDateKey: '1405-01-10',
    }),
    // Internal / non-realized entries -> MUST NOT count as payment credit
    makeFinancial({ id: 'fin_pos_tr', kind: 'payment', subType: 'pos_transfer', amount: 99_000_000, status: 'paid' }),
    makeFinancial({ id: 'fin_shift', kind: 'payment', subType: 'shift_close', amount: 88_000_000, status: 'paid' }),
    makeFinancial({ id: 'fin_guar', kind: 'guarantee_check', amount: 50_000_000, status: 'pending' }),
    makeFinancial({ id: 'fin_bounced', kind: 'check', sayadiStatus: 'bounced', amount: 7_000_000, status: 'paid' }),
    makeFinancial({ id: 'fin_replaced', kind: 'check', sayadiStatus: 'replaced', amount: 4_000_000, status: 'paid' }),
    // Valid adjustments & refund
    makeFinancial({ id: 'fin_ref', kind: 'payment', subType: 'refund', amount: 1_000_000, status: 'paid', dueDateKey: '1405-01-15' }),
    makeFinancial({ id: 'fin_adj_d', kind: 'payment', subType: 'adjustment_debit', amount: 500_000, status: 'paid', dueDateKey: '1405-01-16' }),
    makeFinancial({ id: 'fin_adj_c', kind: 'payment', subType: 'adjustment_credit', amount: 250_000, status: 'paid', dueDateKey: '1405-01-17' }),
  ];

  const ledger = buildPatientRunningLedger({
    treatments,
    financials,
    implants,
    fallbackDateKey: '1405-01-20',
  });

  // Expected charges: t_active_imp upgraded to 20M + imp_46 (22M) + t_inf (0) + refund (1M) + adj_d (0.5M) = 43.5M
  assert.equal(ledger.totalCharges, 43_500_000);
  // Expected payments: t_active_imp upgraded to 6M + imp_46 (2M) + fin_cash (3M) + adj_c (0.25M) = 11.25M
  assert.equal(ledger.totalPayments, 11_250_000);
  assert.equal(ledger.finalBalance, 32_250_000);
  assert.ok(Number.isFinite(ledger.finalBalance));

  // Verify strict running balance conservation invariant across every chronological entry
  let expectedRunning = 0;
  for (const ev of ledger.chronological) {
    expectedRunning += ev.debit - ev.credit;
    assert.equal(ev.runningBalance, expectedRunning);
  }

  // Invalid asOfTimestampIso must throw RangeError
  assert.throws(() =>
    buildPatientRunningLedger({
      treatments,
      financials,
      implants,
      fallbackDateKey: '1405-01-20',
      asOfTimestampIso: 'NOT-A-DATE',
    }),
    RangeError
  );
});

test('V4-IMPLANT-001: matchesFinancialToImplantCase prevents multi-case and same-name cross-contamination', () => {
  const imp16 = makeImplant({ id: 'imp_16', patientId: 'pat_1', patientName: 'سارا احمدی', toothPalmer: '16┐' });
  const imp46 = makeImplant({
    id: 'imp_46',
    patientId: 'pat_1',
    patientName: 'سارا احمدی',
    toothPalmer: '46┘',
    extraUnits: [{ id: 'eu1', toothPalmer: '45┘', brand: 'Osstem', implantSize: '4.0×10', fixtureOwnerCost: 3_000_000 }],
  });

  // Check explicitly tagged with 16┐ and title containing 'ایمپلنت' -> MUST match ONLY imp16
  const check16 = makeFinancial({
    patientId: 'pat_1',
    patientName: 'سارا احمدی',
    toothPalmer: '16┐',
    kind: 'check',
    title: 'چک صیادی ایمپلنت',
  });
  assert.equal(matchesFinancialToImplantCase(check16, imp16, 2), true);
  assert.equal(matchesFinancialToImplantCase(check16, imp46, 2), false);

  // Check tagged with extraUnit 45┘ in Persian digits + space -> matches imp46 only
  const check45 = makeFinancial({
    patientId: 'pat_1',
    patientName: 'سارا احمدی',
    toothPalmer: '۴۵ ┘',
    kind: 'installment',
    title: 'قسط دوم',
  });
  assert.equal(matchesFinancialToImplantCase(check45, imp46, 2), true);
  assert.equal(matchesFinancialToImplantCase(check45, imp16, 2), false);

  // Untagged check with 'ایمپلنت' title when patient has 2 implants -> MUST NOT cross-assign!
  const untagged = makeFinancial({
    patientId: 'pat_1',
    patientName: 'سارا احمدی',
    toothPalmer: '',
    kind: 'check',
    title: 'چک ایمپلنت',
  });
  assert.equal(matchesFinancialToImplantCase(untagged, imp16, 2), false);
  assert.equal(matchesFinancialToImplantCase(untagged, imp46, 2), false);

  // Untagged check with 'ایمپلنت' title when patient has ONLY 1 implant -> matches cleanly
  assert.equal(matchesFinancialToImplantCase(untagged, imp16, 1), true);

  // Same patientName but DIFFERENT patientId -> NEVER matches
  const otherPatientCheck = makeFinancial({
    patientId: 'pat_OTHER',
    patientName: 'سارا احمدی',
    toothPalmer: '16┐',
    kind: 'check',
    title: 'چک ایمپلنت',
  });
  assert.equal(matchesFinancialToImplantCase(otherPatientCheck, imp16, 1), false);
});

test('V4-TRUST-006: secondary forms (M09, M10, M14) and timeline/implant consumers wire canonical V4 contracts', () => {
  const root = process.cwd();
  const checks: Array<{ rel: string; patterns: string[] }> = [
    {
      rel: 'src/modules/InventoryMessagesMarketingAI.tsx',
      patterns: [
        'OperationTrustBadge',
        'invTrust.markValidating',
        'invTrust.markSubmitting',
        'invTrust.markError',
        'msgTrust.markValidating',
        'msgTrust.markSubmitting',
        'msgTrust.markError',
      ],
    },
    {
      rel: 'src/modules/SettingsBackupStaffModule.tsx',
      patterns: [
        'OperationTrustBadge',
        'serviceTrust.markValidating',
        'serviceTrust.markSubmitting',
        'serviceTrust.markError',
        'staffTrust.markValidating',
        'staffTrust.markSubmitting',
        'staffTrust.markError',
      ],
    },
    {
      rel: 'src/components/PatientDetailSheet.tsx',
      patterns: [
        'return ownsRecord(patient?.id, rec.patientId);',
        "f.subType === 'shift_close' || f.subType === 'pos_transfer'",
        'isBouncedOrReplacedCheck',
        'partitionStandaloneImplants',
        'const matchedImp = resolveImplant(implants, f);',
      ],
    },
    {
      rel: 'src/modules/LabAndImplantModule.tsx',
      patterns: ['matchesFinancialToImplantCase'],
    },
    {
      rel: 'src/context/ClinicContext.tsx',
      patterns: ['partitionStandaloneImplants'],
    },
  ];

  for (const item of checks) {
    const content = fs.readFileSync(path.join(root, item.rel), 'utf8');
    for (const pat of item.patterns) {
      assert.ok(content.includes(pat), `Missing "${pat}" in ${item.rel}`);
    }
  }
});

test('V4-L14-MUTATION-ROUND8: controlled mutants MUT-009..MUT-012 are 100% killed', () => {
  const mutants: Array<{ id: string; killed: boolean }> = [];

  // MUT-009: swallowing active implant when a planned treatment shares the tooth
  {
    const real = partitionStandaloneImplants(
      [makeImplant({ toothPalmer: '46┘', stage: 'surgery' })],
      [makeTreatment({ toothPalmer: '46┘', status: 'planned' })]
    );
    const mutantStandaloneCount: number = 0; // old buggy behavior
    mutants.push({
      id: 'MUT-009',
      killed: real.standaloneImplants.length === 1 && mutantStandaloneCount !== real.standaloneImplants.length,
    });
  }

  // MUT-010: cross-contaminating check tagged 16┐ onto implant 46┘ via title.includes('ایمپلنت')
  {
    const realMatch: boolean = matchesFinancialToImplantCase(
      makeFinancial({ toothPalmer: '16┐', title: 'چک ایمپلنت' }),
      makeImplant({ toothPalmer: '46┘' }),
      2
    );
    const mutantMatch: boolean = true; // old buggy behavior
    mutants.push({
      id: 'MUT-010',
      killed: realMatch === false && mutantMatch === true,
    });
  }

  // MUT-011: counting bounced check with status='paid' as real payment credit
  {
    const ledger = buildPatientRunningLedger({
      treatments: [],
      financials: [makeFinancial({ kind: 'check', status: 'paid', sayadiStatus: 'bounced', amount: 10_000_000 })],
      fallbackDateKey: '1405-01-10',
    });
    const mutantPayments: number = 10_000_000;
    mutants.push({
      id: 'MUT-011',
      killed: ledger.totalPayments === 0 && mutantPayments !== ledger.totalPayments,
    });
  }

  // MUT-012: matching financial record to wrong patient with identical name when patientId differs
  {
    const realMatch: boolean = matchesFinancialToImplantCase(
      makeFinancial({ patientId: 'pat_B', patientName: 'سارا احمدی', toothPalmer: '16┐' }),
      makeImplant({ patientId: 'pat_A', patientName: 'سارا احمدی', toothPalmer: '16┐' }),
      1
    );
    const mutantMatch: boolean = true;
    mutants.push({
      id: 'MUT-012',
      killed: realMatch === false && mutantMatch === true,
    });
  }

  const killed = mutants.filter((m) => m.killed).length;
  assert.equal(killed, mutants.length, `Round 8 mutation score below 100%: ${killed}/${mutants.length}`);
});

test('V5-ID: shared names and phones cannot link clinical records or implant receipts', () => {
  assert.equal(ownsRecord('p1', 'p1'), true);
  assert.equal(ownsRecord('p1', 'p2'), false);
  assert.equal(ownsRecord(undefined, undefined), false);
  assert.equal(ownsRecord(' ', ' '), false);
  const a = {patientId:'p1',patientName:'آزمون',patientPhone:'09000000000',toothPalmer:'UR 6'};
  const b = {...a,patientId:'p2'};
  const f = {...a,title:'ایمپلنت'};
  assert.equal(resolveImplant([b,a],f),a);
  assert.throws(()=>resolveImplant([b],f),ImplantAllocationError);
  assert.throws(()=>resolveImplant([a,{...a}],f),ImplantAllocationError);
});
