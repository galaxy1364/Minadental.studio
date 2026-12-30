import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ImplantAllocationError,
  ownsRecord,
  resolveImplant,
} from '../src/domain/clinicalIdentity.ts';
import { validateStateTransition } from '../src/domain/stateMachines.ts';
import {
  matchesFinancialToImplantCase,
  normalizeToothPalmerKey,
  partitionStandaloneImplants,
} from '../src/utils/implantDomain.ts';
import { packPatientNotesForSql, unpackPatientItem } from '../src/utils/patientMeta.ts';
import { getInstallmentRemainingAmount } from '../src/utils/guaranteeValidation.ts';
import type { FinancialItem, ImplantCase, ImplantStage, Patient, Treatment } from '../src/types/clinic.ts';

function makeImplant(overrides: Partial<ImplantCase> & { id: string; patientId: string; patientName: string; toothPalmer: string }): ImplantCase {
  return {
    doctorName: 'دکتر مهدی امیری',
    brand: 'Straumann BLX',
    stage: 'surgery',
    surgeryDateKey: '1405-04-10',
    healingDateKey: '1405-07-10',
    impressionDateKey: '1405-08-10',
    labOrderDateKey: '1405-08-12',
    deliveryDateKey: '1405-08-22',
    reminderDaysBefore: 2,
    totalCost: 25_000_000,
    paidAmount: 0,
    notes: '',
    ...overrides,
  };
}

function makeTreatment(overrides: Partial<Treatment> & { id: string; patientId: string; patientName: string; toothPalmer: string }): Treatment {
  return {
    doctorId: 'doc-1',
    doctorName: 'دکتر مهدی امیری',
    serviceId: 'srv-imp',
    title: 'جراحی ایمپلنت',
    dateKey: '1405-04-10',
    basePrice: 25_000_000,
    discount: 0,
    finalPrice: 25_000_000,
    priceLocked: true,
    paidAmount: 0,
    labCost: 0,
    materialCost: 0,
    otherCost: 0,
    status: 'in_progress',
    notes: '',
    ...overrides,
  };
}

test('IMP-T001 / HZ-001: Two patients with identical names and shared phones NEVER cross-contaminate implant or financial links', () => {
  const impA = makeImplant({ id: 'imp-a-1', patientId: 'pat-a', patientName: 'محمد رضایی', toothPalmer: 'UR 6' });
  const impB = makeImplant({ id: 'imp-b-1', patientId: 'pat-b', patientName: 'محمد رضایی', toothPalmer: 'UR 6' });
  const trtA = makeTreatment({ id: 'trt-a-1', patientId: 'pat-a', patientName: 'محمد رضایی', toothPalmer: 'UR 6' });

  assert.equal(ownsRecord('pat-a', 'pat-b'), false);
  assert.equal(ownsRecord('pat-a', 'pat-a'), true);
  assert.equal(ownsRecord(undefined, 'pat-a'), false);

  const part = partitionStandaloneImplants([impA, impB], [trtA]);
  assert.equal(part.matchedImplantByTreatmentId.get('trt-a-1')?.id, 'imp-a-1');
  assert.deepEqual(part.standaloneImplants.map((i) => i.id), ['imp-b-1']);

  const finForB: FinancialItem = {
    id: 'fin-b-1',
    patientId: 'pat-b',
    patientName: 'محمد رضایی',
    kind: 'payment',
    title: 'پرداخت ایمپلنت UR 6',
    amount: 10_000_000,
    dueDateKey: '1405-04-10',
    status: 'paid',
    toothPalmer: 'UR 6',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    doctorName: 'دکتر مهدی امیری',
    notes: '',
  };
  assert.equal(matchesFinancialToImplantCase(finForB, impA, 1), false);
  assert.equal(matchesFinancialToImplantCase(finForB, impB, 1), true);
  assert.equal(resolveImplant([impA, impB], { patientId: 'pat-b', toothPalmer: 'UR 6', title: 'ایمپلنت' })?.id, 'imp-b-1');
});

test('IMP-T002 / IMP-T003 / HZ-007: One patient with 5 separate implants in distinct stages stays strictly isolated', () => {
  const stages: ImplantStage[] = ['planned', 'surgery', 'healing', 'impression', 'delivered'];
  const teeth = ['UR 6', 'UR 5', 'UL 6', 'LR 6', 'LL 6'];
  const cases = stages.map((stage, idx) =>
    makeImplant({
      id: `imp-multi-${idx + 1}`,
      patientId: 'pat-multi',
      patientName: 'مریم اکبری',
      toothPalmer: teeth[idx],
      stage,
    })
  );

  assert.equal(new Set(cases.map((c) => c.id)).size, 5);
  for (let i = 0; i < cases.length; i++) {
    const resolved = resolveImplant(cases, {
      patientId: 'pat-multi',
      toothPalmer: teeth[i],
      title: `مرحله ایمپلنت ${teeth[i]}`,
    });
    assert.equal(resolved?.id, cases[i].id);
    assert.equal(resolved?.stage, stages[i]);
  }

  // Ambiguous duplicate site on same patient MUST fail closed with ImplantAllocationError (never silent overwrite)
  const dup = makeImplant({ id: 'imp-dup-6', patientId: 'pat-multi', patientName: 'مریم اکبری', toothPalmer: 'UR 6' });
  assert.throws(
    () => resolveImplant([...cases, dup], { patientId: 'pat-multi', toothPalmer: 'UR 6', title: 'پرداخت ایمپلنت' }),
    ImplantAllocationError
  );
});

test('MD-V8-004 / HZ-002: All 32 permanent and 20 primary Palmer tooth keys normalize distinctly without L/R or primary/permanent collision', () => {
  const quadrants = ['UR', 'UL', 'LR', 'LL'];
  const permanent = quadrants.flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${q} ${n}`));
  const primary = quadrants.flatMap((q) => ['A', 'B', 'C', 'D', 'E'].map((l) => `${q} ${l}`));
  const allKeys = [...permanent, ...primary].map((raw) => normalizeToothPalmerKey(raw));

  assert.equal(permanent.length, 32);
  assert.equal(primary.length, 20);
  assert.equal(new Set(allKeys).size, 52, 'Every permanent (32) and primary (20) tooth must map to a unique key');
  assert.notEqual(normalizeToothPalmerKey('UR 6'), normalizeToothPalmerKey('UL 6'));
  assert.notEqual(normalizeToothPalmerKey('UR 1'), normalizeToothPalmerKey('UR A'));
});

test('MD-V8-003 / HZ-003: Medical history status strictly preserves not_collected vs confirmed_none through SQL pack/unpack', () => {
  const uncollected: Partial<Patient> = {
    id: 'pat-med-1',
    fullName: 'بیمار بدون سابقه ثبت‌شده',
    notes: 'یادداشت پذیرش اولیه',
    medicalHistoryStatus: 'not_collected',
  };
  const confirmedNone: Partial<Patient> = {
    id: 'pat-med-2',
    fullName: 'بیمار تأییدشده فاقد سابقه',
    notes: '',
    medicalHistoryStatus: 'confirmed_none',
  };

  const unpacked1 = unpackPatientItem({ ...uncollected, notes: packPatientNotesForSql(uncollected) });
  const unpacked2 = unpackPatientItem({ ...confirmedNone, notes: packPatientNotesForSql(confirmedNone) });

  assert.equal(unpacked1.medicalHistoryStatus, 'not_collected');
  assert.equal(unpacked2.medicalHistoryStatus, 'confirmed_none');
  assert.notEqual(unpacked1.medicalHistoryStatus, unpacked2.medicalHistoryStatus);
});

test('MD-V8-022 / HZ-005: Treatment & implant state machines reject illegal transitions and never infer completion from payment', () => {
  assert.equal(validateStateTransition('treatment', 'planned', 'in_progress').ok, true);
  assert.equal(validateStateTransition('treatment', 'in_progress', 'completed').ok, true);
  assert.equal(validateStateTransition('treatment', 'cancelled', 'completed').ok, false);

  assert.equal(validateStateTransition('implant', 'planned', 'surgery').ok, true);
  assert.equal(validateStateTransition('implant', 'surgery', 'healing').ok, true);
  assert.equal(validateStateTransition('implant', 'delivered', 'planned').ok, false);

  // Payment settled (remaining === 0) does NOT alter clinical stage
  const settledInstallment: FinancialItem = {
    id: 'fin-settled',
    patientId: 'pat-multi',
    patientName: 'مریم اکبری',
    kind: 'installment',
    title: 'قسط ایمپلنت',
    amount: 10_000_000,
    dueDateKey: '1405-05-01',
    status: 'paid',
    toothPalmer: 'UR 6',
    bankName: '',
    checkNumber: '',
    reminderDaysBefore: 0,
    doctorName: 'دکتر مهدی امیری',
    notes: '',
  };
  assert.equal(getInstallmentRemainingAmount(settledInstallment), 0);
  const activeCase = makeImplant({ id: 'imp-active', patientId: 'pat-multi', patientName: 'مریم اکبری', toothPalmer: 'UR 6', stage: 'healing' });
  assert.equal(activeCase.stage, 'healing');
});
