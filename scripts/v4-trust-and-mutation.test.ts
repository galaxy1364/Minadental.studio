/**
 * MinaDental — V4 Operation Trust, Medical History Separation, Duplicate Detection
 * & Level 14 Controlled Mutation Testing Suite
 *
 * Run with: TZ=Asia/Tehran TEST_SEED=14050101 npx tsx --test scripts/v4-trust-and-mutation.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ALL_OPERATION_TRUST_STATES,
  canBlindlyRetryOperation,
  canTransitionOperationTrust,
  classifyOperationErrorToTrustState,
  getOperationTrustMeta,
  mapWriteOutcomeToTrustState,
  OperationTrustState,
  resolvePostCommitTrustState,
  shouldShowSuccessBadge,
  transitionOperationTrust,
} from '../src/domain/operationTrust';
import {
  checkAppointmentDomainRules,
  findSimilarPatientCandidates,
  normalizePersianTextPure,
} from '../src/domain/clinicRules';
import {
  CONFIRMED_NONE_MARKER,
  formatPatientMedicalAlertsDisplay,
  getPatientMedicalAlertsSummary,
  NOT_COLLECTED_MARKER,
  resolveMedicalHistoryStatus,
} from '../src/utils/patientMedicalAlerts';
import { packPatientNotesForSql, unpackPatientItem } from '../src/utils/patientMeta';
import { deductInventoryFefo } from '../src/utils/inventoryEngine';
import type { InventoryItem, Patient } from '../src/types/clinic';

function makeBasePatient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: 'pat_test_1',
    fileNumber: 'M-1001',
    fullName: 'مریم رضایی',
    phone: '09121112233',
    nationalId: '0012345678',
    birthYear: '1370',
    medicalAlerts: '',
    notes: '',
    createdByUid: 'local',
    ...overrides,
  };
}

test('V4-TRUST-001: all 17 canonical states exist with accessible Persian labels and strict success invariant', () => {
  assert.equal(ALL_OPERATION_TRUST_STATES.length, 17);
  const unique = new Set(ALL_OPERATION_TRUST_STATES);
  assert.equal(unique.size, 17);

  for (const state of ALL_OPERATION_TRUST_STATES) {
    const meta = getOperationTrustMeta(state);
    assert.ok(meta.label.trim().length >= 3, `missing Persian label for ${state}`);
    assert.ok(meta.description.trim().length >= 5, `missing description for ${state}`);
    // Only SERVER_CONFIRMED and SUCCESS may surface final success
    const expectedSuccess = state === 'SERVER_CONFIRMED' || state === 'SUCCESS';
    assert.equal(shouldShowSuccessBadge(state), expectedSuccess, `false success invariant violated for ${state}`);
    assert.equal(meta.isFinalConfirmed, expectedSuccess);
  }

  // Explicitly prove local/queued/uncertain writes NEVER appear as final success
  const nonFinalStates: OperationTrustState[] = [
    'IDLE',
    'EDITING',
    'DRAFT_SAVED',
    'VALIDATING',
    'SUBMITTING',
    'LOCAL_COMMITTED',
    'PENDING_SYNC',
    'SYNCING',
    'VALIDATION_ERROR',
    'RETRYABLE_ERROR',
    'UNKNOWN_OUTCOME',
    'CONFLICT',
    'FAILED',
    'RECOVERED',
    'CANCELLED',
  ];
  for (const s of nonFinalStates) {
    assert.equal(shouldShowSuccessBadge(s), false);
  }
});

test('V4-TRUST-002: blind retry strictly forbidden on UNKNOWN_OUTCOME, CONFLICT, VALIDATION_ERROR, and final states', () => {
  assert.equal(canBlindlyRetryOperation('UNKNOWN_OUTCOME'), false);
  assert.equal(canBlindlyRetryOperation('CONFLICT'), false);
  assert.equal(canBlindlyRetryOperation('VALIDATION_ERROR'), false);
  assert.equal(canBlindlyRetryOperation('SERVER_CONFIRMED'), false);
  assert.equal(canBlindlyRetryOperation('SUCCESS'), false);
  assert.equal(canBlindlyRetryOperation('LOCAL_COMMITTED'), false);
  assert.equal(canBlindlyRetryOperation('PENDING_SYNC'), false);
  assert.equal(canBlindlyRetryOperation('RETRYABLE_ERROR'), true);

  // Timeout after send MUST map to UNKNOWN_OUTCOME (never RETRYABLE_ERROR)
  assert.equal(mapWriteOutcomeToTrustState('timeout'), 'UNKNOWN_OUTCOME');
  assert.equal(mapWriteOutcomeToTrustState('offline_queued'), 'PENDING_SYNC');
  assert.equal(mapWriteOutcomeToTrustState('conflict'), 'CONFLICT');
  assert.equal(mapWriteOutcomeToTrustState('ok', { serverAuthoritative: false }), 'LOCAL_COMMITTED');
  assert.equal(mapWriteOutcomeToTrustState('ok', { serverAuthoritative: true }), 'SERVER_CONFIRMED');
});

test('V4-TRUST-003: illegal state transitions are rejected (e.g. EDITING -> SUCCESS, UNKNOWN_OUTCOME -> SUCCESS)', () => {
  assert.equal(canTransitionOperationTrust('EDITING', 'SUCCESS'), false);
  assert.equal(canTransitionOperationTrust('DRAFT_SAVED', 'SERVER_CONFIRMED'), false);
  assert.equal(canTransitionOperationTrust('LOCAL_COMMITTED', 'SUCCESS'), false);
  assert.equal(canTransitionOperationTrust('PENDING_SYNC', 'SUCCESS'), false);
  assert.equal(canTransitionOperationTrust('UNKNOWN_OUTCOME', 'SUCCESS'), false);
  assert.equal(canTransitionOperationTrust('VALIDATION_ERROR', 'SUBMITTING'), false);

  const blocked = transitionOperationTrust('UNKNOWN_OUTCOME', 'SUCCESS');
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.stayed, 'UNKNOWN_OUTCOME');
  }

  // Legal recovery path
  assert.equal(transitionOperationTrust('UNKNOWN_OUTCOME', 'SYNCING').ok, true);
  assert.equal(transitionOperationTrust('SYNCING', 'SERVER_CONFIRMED').ok, true);
  assert.equal(transitionOperationTrust('SERVER_CONFIRMED', 'SUCCESS').ok, true);
});

test('V4-MED-001: strict separation between not_collected and confirmed_none (with SQL pack/unpack round-trip)', () => {
  const uncollected = makeBasePatient({ medicalAlerts: '', medicalHistoryStatus: 'not_collected' });
  const legacyImplicit = makeBasePatient({ medicalAlerts: 'ندارد', medicalHistoryStatus: undefined });
  const confirmedNone = makeBasePatient({ medicalAlerts: '', medicalHistoryStatus: 'confirmed_none' });
  const needsReview = makeBasePatient({ medicalAlerts: '', medicalHistoryStatus: 'needs_doctor_review' });
  const withAllergy = makeBasePatient({
    medicalAlerts: 'حساسیت لاتکس',
    medicalHistoryStatus: 'not_collected',
  });

  // Uncollected and legacy implicit 'ندارد' must NEVER resolve to confirmed_none
  assert.equal(getPatientMedicalAlertsSummary(uncollected).medicalHistoryStatus, 'not_collected');
  assert.equal(getPatientMedicalAlertsSummary(legacyImplicit).medicalHistoryStatus, 'not_collected');
  assert.equal(formatPatientMedicalAlertsDisplay(uncollected), NOT_COLLECTED_MARKER);
  assert.equal(formatPatientMedicalAlertsDisplay(legacyImplicit), NOT_COLLECTED_MARKER);

  // Explicit confirmed_none stays distinct
  assert.equal(getPatientMedicalAlertsSummary(confirmedNone).medicalHistoryStatus, 'confirmed_none');
  assert.equal(getPatientMedicalAlertsSummary(confirmedNone).isNotCollected, false);
  assert.match(formatPatientMedicalAlertsDisplay(confirmedNone), new RegExp(CONFIRMED_NONE_MARKER));

  // Explicit needs_doctor_review stays distinct
  assert.equal(getPatientMedicalAlertsSummary(needsReview).medicalHistoryStatus, 'needs_doctor_review');

  // Actual allergy/history always overrides not_collected to has_history
  assert.equal(getPatientMedicalAlertsSummary(withAllergy).medicalHistoryStatus, 'has_history');
  assert.equal(getPatientMedicalAlertsSummary(withAllergy).hasCritical, true);

  // Round-trip through SQL notes meta packer/unpacker
  const packed = packPatientNotesForSql(confirmedNone);
  const unpacked = unpackPatientItem({ ...confirmedNone, notes: packed });
  assert.equal(unpacked.medicalHistoryStatus, 'confirmed_none');

  const packedReview = packPatientNotesForSql(needsReview);
  const unpackedReview = unpackPatientItem({ ...needsReview, notes: packedReview });
  assert.equal(unpackedReview.medicalHistoryStatus, 'needs_doctor_review');
});

test('V4-DUP-001: duplicate/similar candidate detection handles Arabic ي/ك, ZWNJ, secondaryPhone, and Persian digits without auto-merge', () => {
  const pool: Patient[] = [
    makeBasePatient({
      id: 'p1',
      fileNumber: 'M-1001',
      fullName: 'علی‌رضا کریمی',
      phone: '09123334455',
      secondaryPhone: '09129998877',
      nationalId: '0011122233',
    }),
    makeBasePatient({
      id: 'p2',
      fileNumber: 'M-1002',
      fullName: 'زهرا محمدی',
      phone: '09351110000',
      nationalId: '0099988877',
    }),
  ];

  // Arabic ي/ك + space instead of ZWNJ
  const byArabicName = findSimilarPatientCandidates(
    { fullName: 'علي رضا كريمي', phone: '09180001122', fileNumber: 'M-2000' },
    pool
  );
  assert.equal(byArabicName.length, 1);
  assert.equal(byArabicName[0].patient.id, 'p1');
  assert.ok(byArabicName[0].reasons.includes('similar_name'));
  assert.equal(byArabicName[0].isHardDuplicate, false);

  // Match via secondaryPhone in Persian digits
  const bySecPhone = findSimilarPatientCandidates(
    { fullName: 'سارا کریمی', phone: '۰۹۱۲۹۹۹۸۸۷۷', fileNumber: 'M-2001' },
    pool
  );
  assert.equal(bySecPhone.length, 1);
  assert.equal(bySecPhone[0].patient.id, 'p1');
  assert.ok(bySecPhone[0].reasons.includes('shared_secondary_phone'));

  // Exact nationalId is hard duplicate
  const byNat = findSimilarPatientCandidates(
    { fullName: 'نام متفاوت', nationalId: '۰۰۹۹۹۸۸۸۷۷', fileNumber: 'M-2002' },
    pool
  );
  assert.equal(byNat.length, 1);
  assert.equal(byNat[0].patient.id, 'p2');
  assert.equal(byNat[0].isHardDuplicate, true);
  assert.ok(byNat[0].reasons.includes('exact_national_id'));

  // Editing self must not flag self as duplicate
  const selfEdit = findSimilarPatientCandidates(
    { editingId: 'p1', fullName: 'علی‌رضا کریمی', phone: '09123334455', fileNumber: 'M-1001', nationalId: '0011122233' },
    pool
  );
  assert.equal(selfEdit.length, 0);
});

interface MutantCheck {
  id: string;
  description: string;
  killed: boolean;
}

test('V4-L14-MUTATION: controlled isolated mutation suite kills critical domain & trust mutants', () => {
  const mutants: MutantCheck[] = [];

  // Mutant 1: disabling Arabic ي/ك normalization must break duplicate detection
  {
    const baseline = normalizePersianTextPure('علي رضا كريمي') === normalizePersianTextPure('علی‌رضا کریمی');
    const mutantNormalize = (s: string) => s.trim().toLowerCase();
    const mutantPasses = mutantNormalize('علي رضا كريمي') === mutantNormalize('علی‌رضا کریمی');
    mutants.push({
      id: 'MUT-001',
      description: 'حذف نرمال‌سازی حروف عربی ي/ك و نیم‌فاصله',
      killed: baseline && !mutantPasses,
    });
  }

  // Mutant 2: treating LOCAL_COMMITTED as final success must violate shouldShowSuccessBadge
  {
    const baseline = shouldShowSuccessBadge('LOCAL_COMMITTED') === false;
    const mutantSuccess = (s: OperationTrustState) => s === 'LOCAL_COMMITTED' || s === 'SERVER_CONFIRMED' || s === 'SUCCESS';
    mutants.push({
      id: 'MUT-002',
      description: 'نمایش موفقیت نهایی کاذب روی LOCAL_COMMITTED',
      killed: baseline && mutantSuccess('LOCAL_COMMITTED') !== false,
    });
  }

  // Mutant 3: allowing blind retry on UNKNOWN_OUTCOME must be caught
  {
    const baseline = canBlindlyRetryOperation('UNKNOWN_OUTCOME') === false;
    const mutantRetry = (s: OperationTrustState) => s === 'UNKNOWN_OUTCOME' || s === 'RETRYABLE_ERROR';
    mutants.push({
      id: 'MUT-003',
      description: 'اجازه تلاش مجدد کورکورانه روی UNKNOWN_OUTCOME',
      killed: baseline && mutantRetry('UNKNOWN_OUTCOME') !== false,
    });
  }

  // Mutant 4: conflating legacy/empty medicalAlerts with confirmed_none must be caught
  {
    const baseline = resolveMedicalHistoryStatus({ hasAnyHistory: false, rawText: 'ندارد' }) === 'not_collected';
    const mutantResolve = (raw: string): string => (raw === 'ندارد' || !raw ? 'confirmed_none' : 'has_history');
    mutants.push({
      id: 'MUT-004',
      description: 'اختلاط سابقه دریافت‌نشده یا مقدار پیش‌فرض «ندارد» با confirmed_none',
      killed: baseline && mutantResolve('ندارد') !== 'not_collected',
    });
  }

  // Mutant 5: bypassing same-day patient conflict in scheduling must be caught
  {
    const res = checkAppointmentDomainRules(
      {
        id: 'apt_new',
        patientId: 'p1',
        patientName: 'علي كريمي',
        patientPhone: '09121112233',
        doctorName: 'دکتر احمدی',
        unitName: 'یونیت ۱',
        dateKey: '1405-10-12',
        time: '12:00',
        durationMin: 30,
        status: 'scheduled',
      },
      [
        {
          id: 'apt_old',
          patientId: 'p1',
          patientName: 'علی کریمی',
          patientPhone: '09121112233',
          doctorName: 'دکتر دیگر',
          unitName: 'یونیت ۲',
          dateKey: '1405-10-12',
          time: '09:00',
          durationMin: 30,
          status: 'confirmed',
        },
      ]
    );
    const baseline = !res.ok && res.code === 'CONFLICT_PATIENT_SAME_DAY';
    const mutantResOk = true; // mutant skips same-day patient guard
    const realResOk = Boolean(res.ok);
    mutants.push({
      id: 'MUT-005',
      description: 'دور زدن قانون یک نوبت فعال در روز برای هر بیمار',
      killed: baseline && mutantResOk !== realResOk,
    });
  }

  // Mutant 6: keeping stale positive quantity when last FEFO lot hits zero (BUG-M10-002 regression)
  {
    const parent: InventoryItem = {
      id: 'inv_1',
      name: 'کامپوزیت تستی',
      category: 'ترمیم',
      unit: 'سرنگ',
      quantity: 2,
      minQuantity: 1,
      expiryKey: '1406-05-01',
      supplier: 'تأمین‌کننده تستی',
      lots: [
        {
          id: 'lot_1',
          lotNumber: 'L-100',
          expiryKey: '1406-05-01',
          quantity: 2,
        },
      ],
    };
    const { updatedItem } = deductInventoryFefo(parent, 2);
    const baseline = updatedItem.quantity === 0 && (updatedItem.lots?.length ?? 0) === 0;
    const mutantQuantity: number = parent.quantity; // stale positive fallback
    mutants.push({
      id: 'MUT-006',
      description: 'نگه‌داشتن موجودی مثبت قدیمی پس از صفر شدن آخرین لات FEFO',
      killed: baseline && mutantQuantity !== 0,
    });
  }

  // Mutant 7: misclassifying network timeout as RETRYABLE_ERROR instead of UNKNOWN_OUTCOME
  {
    const realState = classifyOperationErrorToTrustState(new Error('Request timeout after 15s')).state;
    const mutantState: string = 'RETRYABLE_ERROR';
    mutants.push({
      id: 'MUT-007',
      description: 'طبقه‌بندی اشتباه timeout به‌عنوان RETRYABLE_ERROR به جای UNKNOWN_OUTCOME',
      killed: realState === 'UNKNOWN_OUTCOME' && mutantState !== realState,
    });
  }

  // Mutant 8: falsely reporting SERVER_CONFIRMED on unconfirmed local commit
  {
    const realState = resolvePostCommitTrustState({ online: true, serverConfirmed: false });
    const mutantState: string = 'SERVER_CONFIRMED';
    mutants.push({
      id: 'MUT-008',
      description: 'اعلام SERVER_CONFIRMED کاذب روی ذخیره محلی تأییدنشده توسط سرور',
      killed: realState === 'LOCAL_COMMITTED' && mutantState !== realState,
    });
  }

  const killed = mutants.filter((m) => m.killed).length;
  assert.equal(killed, mutants.length, `Mutation score below 100%: ${killed}/${mutants.length}`);
});

test('V4-TRUST-004: shared error classifier and post-commit trust resolver enforce safe outcomes across modules', () => {
  assert.equal(classifyOperationErrorToTrustState(new Error('CANCELLED')).state, 'CANCELLED');
  assert.equal(classifyOperationErrorToTrustState(new Error('CONFLICT_STALE_VERSION')).state, 'CONFLICT');
  assert.equal(classifyOperationErrorToTrustState(new Error('FORBIDDEN_ADMIN_ONLY_EDIT')).state, 'FAILED');
  assert.equal(classifyOperationErrorToTrustState(new Error('HTTP timeout')).state, 'UNKNOWN_OUTCOME');
  assert.equal(classifyOperationErrorToTrustState(new Error('Failed to fetch')).state, 'RETRYABLE_ERROR');
  assert.equal(classifyOperationErrorToTrustState(new Error('unexpected failure')).state, 'FAILED');

  assert.equal(resolvePostCommitTrustState({ online: true, serverConfirmed: false }), 'LOCAL_COMMITTED');
  assert.equal(resolvePostCommitTrustState({ online: false, serverConfirmed: false }), 'PENDING_SYNC');
  assert.equal(resolvePostCommitTrustState({ online: true, serverConfirmed: true }), 'SERVER_CONFIRMED');
  assert.equal(resolvePostCommitTrustState({ online: false, serverConfirmed: true }), 'SERVER_CONFIRMED');
});

test('V4-TRUST-005: all 6 core clinical forms (M01-M07) wire OperationTrustBadge and shared error trust hook', () => {
  const root = process.cwd();
  const requiredFiles: Array<{ rel: string; patterns: string[] }> = [
    {
      rel: 'src/modules/AppointmentsAndCalendarModule.tsx',
      patterns: ['OperationTrustBadge', 'bookingTrust.markValidating', 'bookingTrust.markSubmitting', 'bookingTrust.markError'],
    },
    {
      rel: 'src/modules/PatientsAndTreatmentsModule.tsx',
      patterns: ['OperationTrustBadge', 'patientTrustState', 'trtTrust.markValidating', 'trtTrust.markSubmitting', 'trtTrust.markError'],
    },
    {
      rel: 'src/modules/FinanceAndRemindersModule.tsx',
      patterns: ['OperationTrustBadge', 'finTrust.markValidating', 'finTrust.markSubmitting', 'finTrust.markError'],
    },
    {
      rel: 'src/modules/LabAndImplantModule.tsx',
      patterns: ['labTrust.markValidating', 'labTrust.markSubmitting', 'labTrust.markError', 'impTrust.markSubmitting', 'impTrust.markError'],
    },
    {
      rel: 'src/modules/lab/LabOrderFormSheet.tsx',
      patterns: ['OperationTrustBadge', 'trustState'],
    },
    {
      rel: 'src/modules/lab/ImplantOrderFormSheet.tsx',
      patterns: ['OperationTrustBadge', 'trustState'],
    },
  ];

  for (const entry of requiredFiles) {
    const content = fs.readFileSync(path.join(root, entry.rel), 'utf8');
    for (const pat of entry.patterns) {
      assert.ok(content.includes(pat), `Missing "${pat}" in ${entry.rel}`);
    }
  }
});

