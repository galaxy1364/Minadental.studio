/**
 * MinaDental — Automated Zero-Defect Engineering Audit Suite (Real Logic + Live Server Security Contracts)
 * Covers:
 * 1. Appointment Domain Invariants (same-day patient uniqueness by ID/phone/name, cancelled rebook, doctor & unit overlap)
 * 2. Treatment Clinical & Pricing Domain Rules (non-negative bounds, secretary discount cap vs admin override)
 * 3. Financial Domain Rules & Running Ledger Math (Sayadi 16-digit validation, chronological balance integrity, doctor share independence)
 * 4. Clinical Invoice Detail Formatting (1-5 surfaces MOD, endo canals + obturation method, discount/insurance details)
 * 5. Security & Idempotency Contracts (idempotency header sanitization, zero hardcoded secrets scan, live server auth gate)
 */

import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { idempotencyKeys, rateLimits } from '../src/db/schema.ts';
import { signStaffSessionToken } from '../src/lib/staffSession.ts';
import {
  appendPatientRxHistorySql,
  buildSafePersianSqlSearchPatterns,
  consumeRateLimitSql,
  listPatientRxHistorySql,
  pruneExpiredOperationalTablesSql,
  readIdempotencyKeySql,
  recordSentReminderIdsSql,
  resetRateLimitSql,
  setRecordColorTagSql,
  storeIdempotencyKeySql,
  verifyAuditHashChainSql,
} from '../src/db/clinicRepo.ts';
import { clinics } from '../src/db/schema.ts';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  computeAuditEntryHash,
  hashAuditPayload,
  verifyAuditChainLinks,
  type AuditChainStoredLink,
} from '../src/domain/auditHashChain.ts';
import { isLeapJalaaliYear } from 'jalaali-js';
import {
  checkAppointmentDomainRules,
  isLeapJalaliYearPure,
  isValidJalaliDateKeyPure,
  normalizeClinicPhoneSuffix,
  normalizeIdempotencyKey,
  validateFinancialDomainRules,
  validateInventoryDomainRules,
  validateLabOrderDomainRules,
  validateTreatmentDomainRules,
} from '../src/domain/clinicRules.ts';
import {
  validateEntityUpsertPayload,
  validatePublicBookingPayload,
} from '../src/domain/requestSchemas.ts';
import { validateStateTransition } from '../src/domain/stateMachines.ts';
import { buildPatientRunningLedger } from '../src/utils/patientLedger.ts';
import {
  buildMultiSessionPlan,
  CLINICAL_MULTI_SESSION_PROTOCOLS,
  inferRecommendedProtocolForReason,
} from '../src/utils/multiSessionPlanner.ts';
import {
  formatTreatmentInvoiceDetail,
  summarizeTreatmentSurfaces,
} from '../src/utils/treatmentInvoiceDetail.ts';
import {
  computeClinicCashflowSummary,
  computeClinicPnLReport,
  computeDailyCashRegister,
  computeDoctorSharesReport,
  computePosLedgerSummary,
  computeQuarterlyTaxReport,
  computeRealMonthlyWeeklyStats,
} from '../src/utils/financeEngine.ts';
import { parseRealMedicalBarcode } from '../src/utils/medicalBarcodeParser.ts';
import {
  evaluatePatientGuaranteeCoverage,
  formatGuaranteeReturnBlockers,
  getInstallmentRemainingAmount,
} from '../src/utils/guaranteeValidation.ts';
import {
  buildUnifiedDentalUnits,
  resolveAppointmentUnit,
} from '../src/utils/dentalUnits.ts';
import { validateAndBuildMoadianPayload } from '../src/domain/taxInvoice.ts';
import {
  buildTelHref,
  calculateJalaliAge,
  getCurrentIranTehranTimeHHMM,
  isValidIranianNationalId,
  isValidSayadiIdFormat,
} from '../src/utils/iranValidation.ts';
import {
  buildSmsHref,
  buildWhatsAppHref,
} from '../src/utils/iosCapabilities.ts';
import {
  matchesPersianSearch,
  normalizePersianSearch,
} from '../src/utils/persianNlp.ts';
import {
  computeImplantCaseEconomics,
  computeImplantPricingBreakdown,
  distributeCombinedFeeAcrossItems,
} from '../src/utils/implantShareCalc.ts';
import {
  computeRadiographyReminderSchedule,
  detectAppointmentRadiographyRequirement,
  evaluateRadiographyReminderQueue,
} from '../src/domain/radiographyReminders.ts';
import {
  appendRadiographyNoticeToSmsBody,
  evaluateClinicVisitReadiness,
} from '../src/domain/visitReadiness.ts';
import {
  evaluateIncompleteTreatmentFollowups,
  evaluatePostOpFollowups,
  evaluateRecallDueFollowups,
  resolveImplantNextStagePlan,
  suggestPostVisitNextSession,
} from '../src/domain/clinicContinuity.ts';
import {
  detectTreatmentLabRequirement,
  getActiveClinicalContextForPatient,
  getLatestActiveClinicalContext,
  saveActiveClinicalContext,
  suggestNextClinicalProcedure,
} from '../src/utils/clinicalContextMemory.ts';
import {
  appendPrescriptionHistory,
  executeBatchWithRollback,
  getNextFocusIndex,
  parseAppointmentStatusReason,
  readPrescriptionHistory,
  summarizeCancelReasons,
} from '../src/utils/formSafeguards.ts';
import { securePrefixedId } from '../src/utils/secureId.ts';
import { copyTextSafely } from '../src/utils/clipboard.ts';
import {
  clearIntakePortalDraft,
  mergeImplantAdjunctOverrides,
  mergePrescriptionHistories,
  mergeRecordColorTags,
  mergeSentReminderIds,
  readIntakePortalDraft,
  rollbackInventoryWriteWithAlert,
  saveIntakePortalDraft,
} from '../src/utils/clinicSyncHelpers.ts';
import type {
  Appointment,
  ClinicBankAccount,
  CustomReminder,
  FinancialItem,
  ImplantCase,
  ImplantRadiographyCheckRecord,
  LabCatalogItem,
  LabOrder,
  Patient,
  StaffMember,
  Treatment,
} from '../src/types/clinic.ts';

// Deterministic Mulberry32 PRNG for reproducible property-based fuzzing
function createSeededRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let passed = 0;
const failures: string[] = [];

async function test(id: string, name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${id}: ${name}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${id} (${name}): ${msg}`);
    console.error(`  [FAIL] ${id}: ${name} -> ${msg}`);
  }
}

async function main() {
  console.log('=== MinaDental World-Class Engineering Audit Suite ===');

  const baseSameDay = [
    {
      id: 'apt-1',
      patientId: 'pat-101',
      patientName: 'سارا احمدی',
      patientPhone: '09123456789',
      doctorName: 'دکتر مهدی امیری',
      unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
      dateKey: '1405-02-15',
      time: '10:00',
      durationMin: 45,
      status: 'scheduled',
    },
    {
      id: 'apt-cancelled',
      patientId: 'pat-202',
      patientName: 'علی رضایی',
      patientPhone: '09191112233',
      doctorName: 'دکتر مهدی امیری',
      unitName: 'یونیت ۲ (درمان ریشه)',
      dateKey: '1405-02-15',
      time: '12:00',
      durationMin: 45,
      status: 'cancelled',
    },
  ];

  // 1. Appointment Domain Invariants
  await test('MD-TC-DOM-01', 'Blocks same-day duplicate appointment by patientId (different hour/doctor)', () => {
    const res = checkAppointmentDomainRules(
      {
        id: 'apt-new',
        patientId: 'pat-101',
        patientName: 'سارا احمدی',
        patientPhone: '09123456789',
        doctorName: 'دکتر ناهید کریمی',
        unitName: 'یونیت ۳ (ترمیمی)',
        dateKey: '1405-02-15',
        time: '16:00',
        durationMin: 30,
        status: 'scheduled',
      },
      baseSameDay
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'CONFLICT_PATIENT_SAME_DAY');
  });

  await test('MD-TC-DOM-02', 'Blocks same-day duplicate appointment by normalized Persian/international phone', () => {
    assert.equal(normalizeClinicPhoneSuffix('+۹۸ ۹۱۲-۳۴۵-۶۷۸۹'), '9123456789');
    const res = checkAppointmentDomainRules(
      {
        id: 'apt-new-phone',
        patientId: '',
        patientName: 'خانم احمدی',
        patientPhone: '+۹۸ ۹۱۲۳۴۵۶۷۸۹',
        doctorName: 'دکتر ناهید کریمی',
        unitName: 'یونیت ۳ (ترمیمی)',
        dateKey: '1405-02-15',
        time: '17:00',
        durationMin: 30,
        status: 'scheduled',
      },
      baseSameDay
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'CONFLICT_PATIENT_SAME_DAY');
  });

  await test('MD-TC-DOM-03', 'Allows rebooking same day when previous appointment was cancelled', () => {
    const res = checkAppointmentDomainRules(
      {
        id: 'apt-rebook',
        patientId: 'pat-202',
        patientName: 'علی رضایی',
        patientPhone: '09191112233',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۲ (درمان ریشه)',
        dateKey: '1405-02-15',
        time: '12:00',
        durationMin: 45,
        status: 'scheduled',
      },
      baseSameDay
    );
    assert.equal(res.ok, true);
  });

  await test('MD-TC-DOM-04', 'Allows updating the exact same appointment ID without false self-conflict', () => {
    const res = checkAppointmentDomainRules(
      {
        ...baseSameDay[0],
        time: '10:30',
        status: 'arrived',
      },
      baseSameDay
    );
    assert.equal(res.ok, true);
  });

  await test('MD-TC-DOM-05', 'Blocks overlapping doctor appointment across different patients', () => {
    const res = checkAppointmentDomainRules(
      {
        id: 'apt-doc-clash',
        patientId: 'pat-303',
        patientName: 'مریم کاظمی',
        patientPhone: '09351112233',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۳ (ترمیمی)',
        dateKey: '1405-02-15',
        time: '10:30',
        durationMin: 30,
        status: 'scheduled',
      },
      baseSameDay
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'CONFLICT_DOCTOR_OVERLAP');
  });

  await test('MD-TC-DOM-06', 'Blocks overlapping dental unit appointment across different doctors', () => {
    const res = checkAppointmentDomainRules(
      {
        id: 'apt-unit-clash',
        patientId: 'pat-303',
        patientName: 'مریم کاظمی',
        patientPhone: '09351112233',
        doctorName: 'دکتر ناهید کریمی',
        unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
        dateKey: '1405-02-15',
        time: '10:15',
        durationMin: 30,
        status: 'scheduled',
      },
      baseSameDay
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'CONFLICT_UNIT_OVERLAP');
  });

  await test('MD-TC-DOM-07', 'Rejects invalid Jalali date or out-of-range time', () => {
    const res = checkAppointmentDomainRules(
      {
        id: 'apt-bad',
        patientId: 'pat-404',
        patientName: 'حسین مرادی',
        dateKey: '1405-13-40',
        time: '25:99',
        status: 'scheduled',
      },
      baseSameDay
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'INVALID_APPOINTMENT_DATETIME');
  });

  // 2. Treatment Domain Rules
  await test('MD-TC-TRT-01', 'Enforces secretary discount ceiling while allowing admin override', () => {
    const secCheck = validateTreatmentDomainRules(
      {
        patientName: 'سارا احمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'ترمیم کامپوزیت',
        dateKey: '1405-02-15',
        basePrice: 2000000,
        discount: 500000,
      },
      { isAdmin: false, maxSecretaryDiscountPercent: 10 }
    );
    assert.equal(secCheck.ok, false);
    if (!secCheck.ok) assert.equal(secCheck.code, 'FORBIDDEN_DISCOUNT_LIMIT');

    const adminCheck = validateTreatmentDomainRules(
      {
        patientName: 'سارا احمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'ترمیم کامپوزیت',
        dateKey: '1405-02-15',
        basePrice: 2000000,
        discount: 500000,
      },
      { isAdmin: true, maxSecretaryDiscountPercent: 10 }
    );
    assert.equal(adminCheck.ok, true);
    if (adminCheck.ok) assert.equal(adminCheck.computedFinalPrice, 1500000);
  });

  await test('MD-TC-TRT-02', 'Rejects negative treatment price or missing required clinical fields', () => {
    const negCheck = validateTreatmentDomainRules(
      {
        patientName: 'سارا احمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'ترمیم',
        basePrice: -1000,
      },
      { isAdmin: true }
    );
    assert.equal(negCheck.ok, false);
  });

  // 3. Financial Rules, Ledger & Doctor Share Independence
  await test('MD-TC-FIN-01', 'Validates 16-digit Sayadi ID and rejects negative financial amounts', () => {
    const badSayadi = validateFinancialDomainRules({
      kind: 'check',
      status: 'pending',
      amount: 3000000,
      dueDateKey: '1405-03-01',
      sayadiId: '12345',
    });
    assert.equal(badSayadi.ok, false);

    const goodSayadi = validateFinancialDomainRules({
      kind: 'check',
      status: 'pending',
      amount: 3000000,
      dueDateKey: '1405-03-01',
      sayadiId: '۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶',
    });
    assert.equal(goodSayadi.ok, true);

    const negAmt = validateFinancialDomainRules({
      kind: 'payment',
      status: 'paid',
      amount: -50000,
    });
    assert.equal(negAmt.ok, false);
  });

  await test('MD-TC-FIN-02', 'Running ledger computes exact chronological balance & preserves 3-surface MOD detail', () => {
    const trt: Treatment = {
      id: 'trt-mod-1',
      patientId: 'pat-101',
      patientName: 'سارا احمدی',
      doctorId: 'doc-1',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: 'UR6',
      serviceId: 'srv-1',
      title: 'ترمیم کامپوزیت',
      diagnosis: 'پوسیدگی عمیق',
      basePrice: 3000000,
      discount: 200000,
      finalPrice: 2800000,
      paidAmount: 1000000,
      labCost: 0,
      dateKey: '1405-02-10',
      status: 'completed',
      priceLocked: true,
      notes: 'کامپوزیت نانوهیبرید A2',
      surfaceConditions: { M: 'composite', O: 'composite', D: 'composite' },
    };
    const fin: FinancialItem = {
      id: 'fin-1',
      patientId: 'pat-101',
      patientName: 'سارا احمدی',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: 'UR6',
      kind: 'payment',
      title: 'پرداخت کارتخوان',
      amount: 800000,
      dueDateKey: '1405-02-12',
      status: 'paid',
      bankName: '',
      checkNumber: '',
      reminderDaysBefore: 0,
      notes: '',
    };
    const detail = formatTreatmentInvoiceDetail(trt);
    assert.ok(detail.fullTitle.includes('سه سطحی (MOD)'), `Expected 3-surface MOD in "${detail.fullTitle}"`);
    assert.ok(detail.detailSubtitle.includes('تشخیص: پوسیدگی عمیق'));
    assert.equal(summarizeTreatmentSurfaces({ M: 'composite', O: 'composite' }), 'دو سطحی (MO) · کامپوزیت');

    const ledger = buildPatientRunningLedger({
      treatments: [trt],
      financials: [fin],
      fallbackDateKey: '1405-02-15',
    });
    assert.equal(ledger.totalCharges, 2800000);
    assert.equal(ledger.totalPayments, 1800000);
    assert.equal(ledger.chronological[0].runningBalance, 1800000);
    assert.equal(ledger.chronological[1].runningBalance, 1000000);
    assert.equal(ledger.finalBalance, 1000000);
    assert.ok(ledger.chronological[0].title.includes('سه سطحی (MOD)'));
  });

  await test('MD-TC-FIN-03', 'Doctor share is calculated from clinical work minus lab cost, independent of patient debt', () => {
    const doc: StaffMember = {
      id: 'doc-2',
      name: 'دکتر ناهید کریمی',
      email: 'dr.karimi@minadental.ir',
      phone: '09120000002',
      role: 'doctor',
      shareModel: 'net_half',
      sharePercent: 50,
      fixedSurgeryFee: 0,
      permissions: [],
      active: true,
    };
    const unpaidTrt: Treatment = {
      id: 'trt-unpaid',
      patientId: 'pat-500',
      patientName: 'رضا محمدی',
      doctorId: 'doc-2',
      doctorName: 'دکتر ناهید کریمی',
      toothPalmer: 'UL4',
      serviceId: 'srv-crown',
      title: 'روکش زیرکونیا',
      basePrice: 6000000,
      discount: 0,
      finalPrice: 6000000,
      paidAmount: 0, // Patient has NOT paid yet!
      labCost: 2000000,
      dateKey: '1405-02-15',
      status: 'completed',
      priceLocked: true,
      notes: '',
    };
    const rows = computeDoctorSharesReport({
      staff: [doc],
      treatments: [unpaidTrt],
      implants: [],
      labOrders: [],
      financials: [],
      scope: 'all',
      perfYear: 1405,
      perfMonth: 2,
    });
    const share = rows[0];
    assert.ok(share, 'Expected doctor share row');
    assert.equal(share.gross, 6000000);
    assert.equal(share.lab, 2000000);
    // (6,000,000 - 2,000,000) / 2 = 2,000,000 regardless of 0 paidAmount
    assert.equal(share.doctorShare, 2000000);
    assert.equal(share.patientDebtToClinicOnDocWorks, 6000000);
  });

  // 4. Idempotency & Security Hygiene
  await test('MD-TC-SEC-01', 'Idempotency key sanitizer accepts valid tokens and rejects malformed/injection inputs', () => {
    assert.equal(normalizeIdempotencyKey('appointment:apt-123:abc12345'), 'appointment:apt-123:abc12345');
    assert.equal(normalizeIdempotencyKey('short'), null);
    assert.equal(normalizeIdempotencyKey('bad key with spaces; DROP TABLE'), null);
  });

  await test('MD-TC-SEC-02', 'Comprehensive tracked-file secret scan (MD-009) with synthetic canary self-tests and redacted findings', async () => {
    const { runScannerSelfTest, scanTrackedFiles } = await import('./phase0/check-secrets.ts');
    const selfTest = runScannerSelfTest();
    assert.equal(selfTest.failed, 0, `Secret scanner self-test failed: ${selfTest.details.join('; ')}`);
    const { scannedCount, findings } = scanTrackedFiles(process.cwd());
    assert.ok(scannedCount >= 50, `Expected comprehensive tracked-file scan (>=50 files), got ${scannedCount}`);
    const redacted = findings.map((f) => `${f.file}:${f.line}:${f.ruleId}`).join(', ');
    assert.equal(findings.length, 0, `Potential secret pattern(s) detected (values redacted): ${redacted}`);
  });

  // 5. Formal Finite State Machines (FSM)
  await test('MD-TC-FSM-01', 'Enforces legal transitions across appointment, financial, labOrder, and implant FSMs', () => {
    assert.equal(validateStateTransition('appointment', 'scheduled', 'arrived').ok, true);
    assert.equal(validateStateTransition('appointment', 'completed', 'waitlist').ok, false);
    assert.equal(validateStateTransition('appointment', 'completed', 'waitlist', { allowAdminOverride: true }).ok, true);
    assert.equal(validateStateTransition('appointment', 'scheduled', 'invented_status').ok, false);

    assert.equal(validateStateTransition('financial', 'pending', 'paid').ok, true);
    assert.equal(validateStateTransition('financial', 'cancelled', 'paid').ok, false);
    assert.equal(validateStateTransition('financial', 'paid', 'pending').ok, false);

    assert.equal(validateStateTransition('labOrder', 'sent', 'received').ok, true);
    assert.equal(validateStateTransition('labOrder', 'delivered', 'cancelled').ok, false);

    assert.equal(validateStateTransition('implant', 'surgery', 'healing').ok, true);
    assert.equal(validateStateTransition('implant', 'delivered', 'planned').ok, false);
  });

  await test('MD-TC-FSM-02', 'Enforces legal transitions for treatment lifecycle FSM', () => {
    assert.equal(validateStateTransition('treatment', 'planned', 'in_progress').ok, true);
    assert.equal(validateStateTransition('treatment', 'in_progress', 'completed').ok, true);
    assert.equal(validateStateTransition('treatment', 'completed', 'cancelled').ok, false);
    assert.equal(validateStateTransition('treatment', 'cancelled', 'completed').ok, false);
    assert.equal(validateStateTransition('treatment', 'completed', 'cancelled', { allowAdminOverride: true }).ok, true);
  });

  await test('MD-TC-DOM-08', 'Inventory domain rules block negative stock or invalid Jalali expiry dates', () => {
    assert.equal(
      validateInventoryDomainRules({ name: 'کامپوزیت A2', quantity: 10, minQuantity: 2, expiryKey: '1406-05-15' }).ok,
      true
    );
    assert.equal(
      validateInventoryDomainRules({ name: 'کامپوزیت A2', quantity: -1, minQuantity: 2 }).ok,
      false
    );
    assert.equal(
      validateInventoryDomainRules({ name: 'کامپوزیت A2', quantity: 5, minQuantity: 2, expiryKey: '1405-13-99' }).ok,
      false
    );
  });

  await test('MD-TC-DOM-09', 'LabOrder domain rules block negative cost, missing patient/work, and invalid Jalali dates', () => {
    assert.equal(
      validateLabOrderDomainRules({
        patientName: 'سارا احمدی',
        workType: 'روکش زیرکونیا',
        cost: 2400000,
        sendDateKey: '1405-02-15',
        dueDateKey: '1405-02-22',
      }).ok,
      true
    );
    assert.equal(
      validateLabOrderDomainRules({ patientName: 'سارا احمدی', workType: 'روکش', cost: -50000 }).ok,
      false
    );
    assert.equal(
      validateLabOrderDomainRules({ patientName: '', workType: 'روکش', cost: 100000 }).ok,
      false
    );
  });

  await test('MD-TC-DOM-10', 'Enforces exact Jalali Esfand 29/30 leap-year boundaries (1200..1600) and rejects NaN/Infinity values', () => {
    for (let jy = 1200; jy <= 1600; jy += 1) {
      assert.equal(
        isLeapJalaliYearPure(jy),
        isLeapJalaaliYear(jy),
        `Leap-year parity mismatch at Jalali year ${jy}`
      );
    }
    // 1403 & 1408 are leap years (Esfand 30 valid); 1404, 1405, 1406 are non-leap (Esfand 30 invalid)
    assert.equal(isValidJalaliDateKeyPure('1403-12-30'), true);
    assert.equal(isValidJalaliDateKeyPure('1408-12-30'), true);
    assert.equal(isValidJalaliDateKeyPure('1404-12-30'), false);
    assert.equal(isValidJalaliDateKeyPure('1405-12-30'), false);
    assert.equal(isValidJalaliDateKeyPure('1406-12-30'), false);
    assert.equal(isValidJalaliDateKeyPure('1405-12-29'), true);

    const esfand30Booking = checkAppointmentDomainRules(
      {
        id: 'apt-esf30',
        patientId: 'p-1',
        patientName: 'آزمایش کبیسه',
        dateKey: '1405-12-30',
        time: '10:00',
        status: 'scheduled',
      },
      []
    );
    assert.equal(esfand30Booking.ok, false);

    // NaN durationMin falls back safely to 45 instead of corrupting end-time calculation
    const nanDur = checkAppointmentDomainRules(
      {
        id: 'apt-nandur',
        patientId: 'p-nan',
        patientName: 'آزمایش مدت',
        dateKey: '1405-12-29',
        time: '10:00',
        durationMin: Number.NaN,
        status: 'scheduled',
      },
      []
    );
    assert.equal(nanDur.ok, true);
    if (nanDur.ok) assert.equal(nanDur.durationMin, 45);

    // NaN / Infinity blocked across treatment, financial, inventory, and lab rules
    assert.equal(
      validateTreatmentDomainRules(
        {
          patientName: 'بیمار',
          doctorName: 'پزشک',
          title: 'ترمیم',
          basePrice: Number.NaN,
        },
        { isAdmin: true }
      ).ok,
      false
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: Number.POSITIVE_INFINITY }).ok,
      false
    );
    assert.equal(
      validateInventoryDomainRules({ name: 'دستکش', quantity: Number.NaN, minQuantity: 5 }).ok,
      false
    );
    assert.equal(
      validateLabOrderDomainRules({ patientName: 'بیمار', workType: 'روکش', cost: Number.NaN }).ok,
      false
    );
  });

  // 6. Cryptographic Tamper-Evident Audit Hash Chain
  await test('MD-TC-HASH-01', 'SHA-256 audit hash chain verifies intact chain and catches 1-bit tamper or deletion', () => {
    const chain: AuditChainStoredLink[] = [];
    let prevHash = AUDIT_CHAIN_GENESIS_HASH;
    for (let seq = 1; seq <= 25; seq += 1) {
      const payloadSha256 = hashAuditPayload({ seq, amount: seq * 100000, patientId: `pat-${seq}` });
      const createdAtIso = new Date(Date.UTC(2026, 4, 1, 10, seq, 0)).toISOString();
      const linkInput = {
        clinicId: 'minadental_main',
        actorUid: 'uid-admin',
        actorEmail: 'mehdi.amiri19851364@gmail.com',
        action: 'UPSERT',
        entityType: 'financial',
        entityId: `fin-${seq}`,
        payloadSha256,
        prevHash,
        createdAtIso,
      };
      const entryHash = computeAuditEntryHash(linkInput);
      chain.push({ seq, ...linkInput, entryHash });
      prevHash = entryHash;
    }

    const intact = verifyAuditChainLinks(chain);
    assert.equal(intact.valid, true);
    assert.equal(intact.checkedCount, 25);

    // 1-character payload tampering in link #12
    const mutated = chain.map((link) =>
      link.seq === 12
        ? { ...link, payloadSha256: `${link.payloadSha256.slice(0, -1)}${link.payloadSha256.endsWith('a') ? 'b' : 'a'}` }
        : link
    );
    const tamperRes = verifyAuditChainLinks(mutated);
    assert.equal(tamperRes.valid, false);
    assert.equal(tamperRes.brokenAtSeq, 12);

    // Middle-row deletion (link #7 removed)
    const deleted = chain.filter((link) => link.seq !== 7);
    const delRes = verifyAuditChainLinks(deleted);
    assert.equal(delRes.valid, false);
    assert.equal(delRes.brokenAtSeq, 8);
  });

  // 7. Strict API Boundary Schema & Prototype Pollution Guards
  await test('MD-TC-SCHEMA-01', 'Blocks prototype pollution, unknown entity types, and malformed payloads at HTTP boundary', () => {
    const validTypes = new Set(['patient', 'appointment', 'treatment', 'financial']);

    const polluted = JSON.parse('{"entityType":"patient","record":{"id":"p1","nested":{"__proto__":{"isAdmin":true}}}}');
    assert.equal(validateEntityUpsertPayload(polluted, validTypes).ok, false);

    assert.equal(validateEntityUpsertPayload({ entityType: 'unknown', record: { id: 'x' } }, validTypes).ok, false);
    assert.equal(validateEntityUpsertPayload({ entityType: 'patient', record: { id: '' } }, validTypes).ok, false);
    assert.equal(validateEntityUpsertPayload({ entityType: 'patient', record: { id: 'a'.repeat(200) } }, validTypes).ok, false);

    const goodEntity = validateEntityUpsertPayload(
      { entityType: 'patient', record: { id: 'pat-99' }, expectedUpdatedAt: '2026-05-01T10:00:00.000Z' },
      validTypes
    );
    assert.equal(goodEntity.ok, true);

    const badBooking = validatePublicBookingPayload({ fullName: 'ا', phone: '', dateKey: '', time: '' });
    assert.equal(badBooking.ok, false);
    const goodBooking = validatePublicBookingPayload({
      fullName: 'مریم رضایی',
      phone: '09121234567',
      doctorName: 'دکتر مهدی امیری',
      dateKey: '1405-02-20',
      time: '10:30',
    });
    assert.equal(goodBooking.ok, true);
  });

  // 8. Property-Based Randomized Fuzz Tests (500 deterministic trials)
  await test('MD-TC-FUZZ-01', '200 randomized scheduling trials guarantee zero same-day patient, doctor, or unit conflicts', () => {
    const rng = createSeededRng(20260501);
    const doctors = ['دکتر مهدی امیری', 'دکتر ناهید کریمی', 'دکتر آرش راد'];
    const units = ['یونیت ۱', 'یونیت ۲', 'یونیت ۳'];
    const times = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '16:00'];

    for (let trial = 0; trial < 200; trial += 1) {
      const accepted: Array<{
        id: string;
        patientId: string;
        patientName: string;
        patientPhone: string;
        doctorName: string;
        unitName: string;
        dateKey: string;
        time: string;
        durationMin: number;
        status: string;
      }> = [];
      const day = String(1 + Math.floor(rng() * 28)).padStart(2, '0');
      const dateKey = `1405-03-${day}`;

      for (let i = 0; i < 12; i += 1) {
        const pIdx = 1 + Math.floor(rng() * 7);
        const candidate = {
          id: `fuzz-apt-${trial}-${i}`,
          patientId: `pat-${pIdx}`,
          patientName: `بیمار ${pIdx}`,
          patientPhone: `0912000000${pIdx}`,
          doctorName: doctors[Math.floor(rng() * doctors.length)],
          unitName: units[Math.floor(rng() * units.length)],
          dateKey,
          time: times[Math.floor(rng() * times.length)],
          durationMin: rng() > 0.5 ? 45 : 30,
          status: 'scheduled',
        };
        const res = checkAppointmentDomainRules(candidate, accepted);
        if (res.ok) {
          accepted.push(candidate);
        }
      }

      // Verify universal invariant across all accepted appointments in this day
      const seenPatients = new Set<string>();
      for (const a of accepted) {
        assert.equal(seenPatients.has(a.patientId), false, `Duplicate same-day patient in trial ${trial}`);
        seenPatients.add(a.patientId);
      }
      for (let i = 0; i < accepted.length; i += 1) {
        for (let j = i + 1; j < accepted.length; j += 1) {
          const a = accepted[i];
          const b = accepted[j];
          const [ah, am] = a.time.split(':').map(Number);
          const [bh, bm] = b.time.split(':').map(Number);
          const aStart = ah * 60 + am;
          const aEnd = aStart + a.durationMin;
          const bStart = bh * 60 + bm;
          const bEnd = bStart + b.durationMin;
          const overlaps = aStart < bEnd && bStart < aEnd;
          if (overlaps) {
            assert.notEqual(a.doctorName, b.doctorName, `Doctor overlap leaked in trial ${trial}`);
            assert.notEqual(a.unitName, b.unitName, `Unit overlap leaked in trial ${trial}`);
          }
        }
      }
    }
  });

  await test('MD-TC-FUZZ-02', '200 randomized patient ledger trials preserve exact running balance accounting invariant', () => {
    const rng = createSeededRng(20260502);
    for (let trial = 0; trial < 200; trial += 1) {
      const trtCount = 2 + Math.floor(rng() * 5);
      const finCount = 1 + Math.floor(rng() * 5);
      const trts: Treatment[] = [];
      const fins: FinancialItem[] = [];

      for (let i = 0; i < trtCount; i += 1) {
        const finalPrice = (1 + Math.floor(rng() * 20)) * 500000;
        const paidAmount = Math.floor(rng() * (finalPrice / 500000 + 1)) * 500000;
        const day = String(1 + Math.floor(rng() * 28)).padStart(2, '0');
        trts.push({
          id: `f-trt-${trial}-${i}`,
          patientId: 'pat-fuzz',
          patientName: 'بیمار تست مالی',
          doctorId: 'doc-1',
          doctorName: 'دکتر مهدی امیری',
          toothPalmer: 'UR6',
          serviceId: 'srv-1',
          title: `درمان ${i + 1}`,
          basePrice: finalPrice,
          discount: 0,
          finalPrice,
          paidAmount,
          labCost: 0,
          dateKey: `1405-02-${day}`,
          status: 'completed',
          priceLocked: true,
          notes: '',
        });
      }

      for (let j = 0; j < finCount; j += 1) {
        const amount = (1 + Math.floor(rng() * 8)) * 250000;
        const day = String(1 + Math.floor(rng() * 28)).padStart(2, '0');
        fins.push({
          id: `f-fin-${trial}-${j}`,
          patientId: 'pat-fuzz',
          patientName: 'بیمار تست مالی',
          doctorName: 'دکتر مهدی امیری',
          toothPalmer: 'UR6',
          kind: rng() > 0.35 ? 'payment' : 'check',
          title: `پرداخت ${j + 1}`,
          amount,
          dueDateKey: `1405-02-${day}`,
          status: 'paid',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: '',
        });
      }

      const ledger = buildPatientRunningLedger({
        treatments: trts,
        financials: fins,
        fallbackDateKey: '1405-02-29',
      });

      assert.equal(
        ledger.finalBalance,
        ledger.totalCharges - ledger.totalPayments,
        `Final balance mismatch on trial ${trial}`
      );

      let running = 0;
      for (const row of ledger.chronological) {
        running += row.debit - row.credit;
        assert.equal(row.runningBalance, running, `Running balance step mismatch on trial ${trial}`);
      }
      assert.equal(running, ledger.finalBalance);
    }
  });

  await test('MD-TC-FUZZ-03', '100 randomized doctor share trials prove complete independence from patient payment/debt', () => {
    const rng = createSeededRng(20260503);
    const doc: StaffMember = {
      id: 'doc-fuzz',
      name: 'دکتر ناهید کریمی',
      email: 'dr.karimi@minadental.ir',
      phone: '09120000002',
      role: 'doctor',
      shareModel: 'net_half',
      sharePercent: 50,
      fixedSurgeryFee: 0,
      permissions: [],
      active: true,
    };

    for (let trial = 0; trial < 100; trial += 1) {
      const count = 1 + Math.floor(rng() * 6);
      const unpaidTrts: Treatment[] = [];
      const paidTrts: Treatment[] = [];
      let expectedGross = 0;
      let expectedLab = 0;

      for (let i = 0; i < count; i += 1) {
        const finalPrice = (2 + Math.floor(rng() * 15)) * 400000;
        const labCost = Math.floor(rng() * Math.floor(finalPrice / 400000)) * 200000;
        expectedGross += finalPrice;
        expectedLab += labCost;
        const base: Treatment = {
          id: `ds-trt-${trial}-${i}`,
          patientId: `pat-${i}`,
          patientName: `بیمار ${i}`,
          doctorId: doc.id,
          doctorName: doc.name,
          toothPalmer: 'UL5',
          serviceId: 'srv-1',
          title: 'درمان',
          basePrice: finalPrice,
          discount: 0,
          finalPrice,
          paidAmount: 0,
          labCost,
          dateKey: '1405-02-15',
          status: 'completed',
          priceLocked: true,
          notes: '',
        };
        unpaidTrts.push(base);
        paidTrts.push({ ...base, paidAmount: finalPrice });
      }

      const unpaidReport = computeDoctorSharesReport({
        staff: [doc],
        treatments: unpaidTrts,
        implants: [],
        labOrders: [],
        financials: [],
        scope: 'all',
        perfYear: 1405,
        perfMonth: 2,
      })[0];

      const paidReport = computeDoctorSharesReport({
        staff: [doc],
        treatments: paidTrts,
        implants: [],
        labOrders: [],
        financials: [],
        scope: 'all',
        perfYear: 1405,
        perfMonth: 2,
      })[0];

      const expectedShare = Math.round(Math.max(0, expectedGross - expectedLab) / 2);
      assert.equal(unpaidReport.doctorShare, expectedShare, `Unpaid share mismatch on trial ${trial}`);
      assert.equal(paidReport.doctorShare, expectedShare, `Paid share mismatch on trial ${trial}`);
      assert.equal(unpaidReport.doctorShare, paidReport.doctorShare);
    }
  });

  await test('MD-TC-FIN-05', 'Unified installment remaining math prevents double subtraction & guarantee blockers enumerate exact reasons', () => {
    const planStepOpen: FinancialItem = {
      id: 'fin-plan-1',
      patientId: 'p-1',
      patientName: 'آرش',
      doctorName: 'دکتر امیری',
      toothPalmer: 'UR 6',
      kind: 'installment',
      installmentPlanId: 'plan-1',
      title: 'قسط ۲ از ۴',
      amount: 2_500_000,
      issueDateKey: '1405-02-01',
      dueDateKey: '1405-03-01',
      status: 'pending',
      paymentMethod: 'card',
      bankName: '',
      checkNumber: '',
      reminderDaysBefore: 3,
      notes: '',
    };
    const planStepPaid: FinancialItem = { ...planStepOpen, id: 'fin-plan-2', status: 'paid' };
    const legacyUnMutated: FinancialItem = {
      id: 'fin-leg-1',
      patientId: 'p-1',
      patientName: 'آرش',
      doctorName: 'دکتر امیری',
      toothPalmer: 'UR 6',
      kind: 'installment',
      title: 'تقسیط ایمپلنت',
      amount: 10_000_000,
      installmentTotalCount: 4,
      installmentPaidCount: 1,
      installmentAmountEach: 2_500_000,
      issueDateKey: '1405-02-01',
      dueDateKey: '1405-03-01',
      status: 'pending',
      paymentMethod: 'card',
      bankName: '',
      checkNumber: '',
      reminderDaysBefore: 3,
      notes: '',
    };
    const legacyAlreadyDecremented: FinancialItem = {
      ...legacyUnMutated,
      id: 'fin-leg-2',
      amount: 7_500_000,
    };

    assert.equal(getInstallmentRemainingAmount(planStepOpen), 2_500_000);
    assert.equal(getInstallmentRemainingAmount(planStepPaid), 0);
    assert.equal(getInstallmentRemainingAmount(legacyUnMutated), 7_500_000);
    assert.equal(getInstallmentRemainingAmount(legacyAlreadyDecremented), 7_500_000);

    const covBlocked = evaluatePatientGuaranteeCoverage({
      patientId: 'p-1',
      patientName: 'آرش',
      treatments: [
        {
          id: 't-1',
          patientId: 'p-1',
          patientName: 'آرش',
          toothPalmer: 'UR 6',
          serviceId: 'svc-crown',
          title: 'روکش زیرکونیا',
          doctorId: 'd-1',
          doctorName: 'دکتر امیری',
          basePrice: 8_000_000,
          discount: 0,
          finalPrice: 8_000_000,
          labCost: 2_000_000,
          paidAmount: 4_000_000,
          status: 'completed',
          dateKey: '1405-02-01',
          priceLocked: true,
          notes: '',
        },
      ],
      financials: [
        planStepOpen,
        {
          id: 'fin-g-1',
          patientId: 'p-1',
          patientName: 'آرش',
          doctorName: 'دکتر امیری',
          toothPalmer: 'UR 6',
          kind: 'guarantee_check',
          title: 'چک ضمانت',
          amount: 12_000_000,
          issueDateKey: '1405-02-01',
          dueDateKey: '1405-06-01',
          status: 'pending',
          paymentMethod: 'card',
          bankName: 'ملی',
          checkNumber: '998877',
          reminderDaysBefore: 7,
          notes: '',
        },
      ],
    });
    assert.equal(covBlocked.canReturnGuarantee, false);
    const msg = formatGuaranteeReturnBlockers(covBlocked);
    assert.ok(msg.includes('بدهی درمان'), 'Expected unpaid treatment debt blocker label');
    assert.ok(msg.includes('اقساط باز'), 'Expected open installment blocker label');
  });

  await test('MD-TC-APT-05', 'Unified dental unit list merges configured units with legacy appointment units without orphans', () => {
    const units = buildUnifiedDentalUnits(
      ['یونیت آبی', 'یونیت زرد'],
      [
        { unitName: 'یونیت آبی' },
        { unitName: 'یونیت ۱ (جراحی و ایمپلنت)' },
        { unitName: '' },
      ]
    );
    assert.deepEqual(units, ['یونیت آبی', 'یونیت زرد', 'یونیت ۱ (جراحی و ایمپلنت)']);
    assert.equal(
      resolveAppointmentUnit({ unitName: '', reason: 'ترمیم تاج' }, ['یونیت آبی', 'یونیت زرد']),
      'یونیت زرد'
    );
    assert.equal(
      resolveAppointmentUnit({ unitName: 'یونیت ۱ (جراحی و ایمپلنت)', reason: 'عصب‌کشی' }, ['یونیت آبی', 'یونیت زرد']),
      'یونیت ۱ (جراحی و ایمپلنت)'
    );
  });

  await test('MD-TC-IR-01', 'Moadian tax invoice normalizes Persian digits into ASCII wire payload & rejects invalid buyer national IDs', () => {
    const validRes = validateAndBuildMoadianPayload({
      clinicMemoryId: 'A۱B۲C۳',
      serialNumber: 42n,
      issuedAtMs: 1780315200000n,
      invoiceType: 1,
      subject: 1,
      buyerNationalId: '۰۰۱-۳۵۴۲۴۱-۹',
      buyerName: 'سارا محمدی',
      serviceCode: '۲۳۳۰۰۰۱۰۰۱۰۰۱',
      serviceTitle: 'عصب‌کشی دندان مولر',
      grossRial: 45_000_000n,
      discountRial: 5_000_000n,
      vatRatePct: 0,
    });
    assert.equal(validRes.ok, true);
    if (validRes.ok) {
      assert.equal(validRes.payload.header.tinb, '0013542419');
      assert.equal(validRes.payload.body[0].sstid, '2330001001001');
      assert.match(validRes.payload.header.taxid, /^A1B2C3[A-Z0-9]{16}$/);
      assert.equal(validRes.netRial, 40_000_000n);
      assert.equal(validRes.totalBillRial, 40_000_000n);
    }

    const badChecksum = validateAndBuildMoadianPayload({
      clinicMemoryId: 'A1B2C3',
      serialNumber: 43n,
      issuedAtMs: 1780315200000n,
      invoiceType: 1,
      subject: 1,
      buyerNationalId: '0013542418',
      buyerName: 'سارا محمدی',
      serviceCode: '2330001001001',
      serviceTitle: 'ترمیم کامپوزیت',
      grossRial: 20_000_000n,
      discountRial: 0n,
    });
    assert.equal(badChecksum.ok, false);
    if (!badChecksum.ok) assert.equal(badChecksum.code, 'INVALID_BUYER_NATIONAL_ID');

    const badEmbeddedLetters = validateAndBuildMoadianPayload({
      clinicMemoryId: 'A1B2C3',
      serialNumber: 44n,
      issuedAtMs: 1780315200000n,
      invoiceType: 1,
      subject: 1,
      buyerNationalId: '0013542419abc',
      buyerName: 'سارا محمدی',
      serviceCode: '2330001001001',
      serviceTitle: 'ترمیم کامپوزیت',
      grossRial: 20_000_000n,
      discountRial: 0n,
    });
    assert.equal(badEmbeddedLetters.ok, false);
    if (!badEmbeddedLetters.ok) assert.equal(badEmbeddedLetters.code, 'INVALID_BUYER_NATIONAL_ID');
  });

  await test('MD-TC-IR-02', 'Iranian National ID & 16-digit Sayadi cheque validation accept Persian digits and reject malformed/repeated IDs', () => {
    assert.equal(isValidIranianNationalId('۰۰۱۳۵۴۲۴۱۹'), true);
    assert.equal(isValidIranianNationalId('۰۰۱-۳۵۴-۲۴۱۹'), true);
    assert.equal(isValidIranianNationalId('0013542419abc'), false);
    assert.equal(isValidIranianNationalId('1111111111'), false);
    assert.equal(isValidIranianNationalId('۰۰۰۰۰۰۰۰۰۰'), false);

    assert.equal(isValidSayadiIdFormat('۱۲۳۴-۵۶۷۸-۹۰۱۲-۳۴۵۶'), true);
    assert.equal(isValidSayadiIdFormat('۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰'), false);
    assert.equal(isValidSayadiIdFormat('1111111111111111'), false);
    assert.equal(isValidSayadiIdFormat('123456789012345'), false);
  });

  await test('MD-TC-IR-03', 'Tehran wall-clock helper, Jalali age validation, and Persian-digit tel/sms/WhatsApp URIs work deterministically', () => {
    assert.equal(getCurrentIranTehranTimeHHMM(new Date('2026-06-01T12:00:00.000Z')), '15:30');
    assert.equal(getCurrentIranTehranTimeHHMM(new Date('2026-01-15T21:15:00.000Z')), '00:45');

    assert.equal(buildTelHref('۰۹۱۲-۳۴۵ ۶۷۸۹'), 'tel:09123456789');
    assert.equal(buildTelHref('۰۰۹۸۹۱۲۳۴۵۶۷۸۹'), 'tel:+989123456789');
    assert.equal(buildTelHref(''), '#');

    assert.equal(buildSmsHref('۰۹۱۲ ۳۴۵۶۷۸۹', 'سلام'), 'sms:09123456789?body=%D8%B3%D9%84%D8%A7%D9%85');
    assert.equal(
      buildWhatsAppHref('۰۰۹۸۹۱۲۳۴۵۶۷۸۹', 'نوبت شما'),
      'https://wa.me/989123456789?text=%D9%86%D9%88%D8%A8%D8%AA%20%D8%B4%D9%85%D8%A7'
    );

    const validAge = calculateJalaliAge('۱۳۷۵');
    assert.ok(validAge !== null && validAge >= 25 && validAge <= 40, `Expected realistic Jalali age for 1375, got ${validAge}`);
    assert.equal(calculateJalaliAge('1995'), null);
    assert.equal(calculateJalaliAge('1499'), null);
    assert.equal(calculateJalaliAge('۷۵'), null);
  });

  await test('MD-TC-IR-04', 'Public booking schema normalizes Persian digits and rejects invalid mobile, Jalali dates, or times', () => {
    const persianValid = validatePublicBookingPayload({
      fullName: 'زهرا کریمی',
      phone: '۰۰۹۸-۹۱۲-۳۴۵-۶۷۸۹',
      doctorName: 'دکتر امیری',
      dateKey: '۱۴۰۵/۰۲/۲۰',
      time: '۹:۳۰',
    });
    assert.equal(persianValid.ok, true);
    if (persianValid.ok) {
      assert.equal(persianValid.data.phone, '09123456789');
      assert.equal(persianValid.data.dateKey, '1405-02-20');
      assert.equal(persianValid.data.time, '09:30');
    }

    assert.equal(
      validatePublicBookingPayload({
        fullName: 'زهرا کریمی',
        phone: '12345',
        doctorName: 'دکتر امیری',
        dateKey: '1405-02-20',
        time: '10:00',
      }).ok,
      false
    );
    assert.equal(
      validatePublicBookingPayload({
        fullName: 'زهرا کریمی',
        phone: '09123456789',
        doctorName: 'دکتر امیری',
        dateKey: '1405-12-30',
        time: '10:00',
      }).ok,
      false
    );
    assert.equal(
      validatePublicBookingPayload({
        fullName: 'زهرا کریمی',
        phone: '09123456789',
        doctorName: 'دکتر امیری',
        dateKey: '1405-02-20',
        time: '25:99',
      }).ok,
      false
    );
  });

  await test('MD-TC-IR-05', 'Persian/Arabic search normalizer unifies ي/ك/ة/آ, ZWNJ half-spaces, Persian digits, and Latin case', () => {
    const qKafYeh = normalizePersianSearch('كريمي');
    assert.equal(matchesPersianSearch('مریم کریمی', qKafYeh), true);

    const qZwnj = normalizePersianSearch('عصب کشی');
    assert.equal(matchesPersianSearch('عصب‌کشی مولر اول', qZwnj), true);
    assert.equal(matchesPersianSearch('عصب كشي مولر اول', qZwnj), true);

    const qAlef = normalizePersianSearch('ارمان');
    assert.equal(matchesPersianSearch('آرمان رضایی', qAlef), true);

    const qPersianDigits = normalizePersianSearch('۰۹۱۲۳۴۵');
    assert.equal(matchesPersianSearch('09123456789', qPersianDigits), true);

    const qLatin = normalizePersianSearch('straumann');
    assert.equal(matchesPersianSearch('Straumann BLX 4.5', qLatin), true);
  });

  await test('MD-TC-IR-06', 'PostgreSQL search pattern builder escapes LIKE wildcards and generates Persian/Arabic dual-script patterns', () => {
    const arabicQuery = buildSafePersianSqlSearchPatterns('كريمي');
    assert.equal(arabicQuery.primary, '%کریمی%');
    assert.equal(arabicQuery.arabicAlt, '%كريمي%');

    const wildcardQuery = buildSafePersianSqlSearchPatterns('100%_test\\x');
    assert.equal(wildcardQuery.primary, '%100\\%\\_test\\\\x%');
    assert.equal(wildcardQuery.arabicAlt, null);

    const persianDigitsQuery = buildSafePersianSqlSearchPatterns('۰۹۱۲۳۴۵');
    assert.equal(persianDigitsQuery.primary, '%0912345%');
    assert.equal(persianDigitsQuery.arabicAlt, null);

    const emptyQuery = buildSafePersianSqlSearchPatterns('   ');
    assert.equal(emptyQuery.primary, '');
    assert.equal(emptyQuery.arabicAlt, null);
  });

  // 6. Live PostgreSQL Persistence, Rate-Limit, Idempotency & Cryptographic Hash-Chain Integration
  if (process.env.SQL_HOST && process.env.SQL_DB_NAME) {
    await test('MD-TC-PG-01', 'Live PostgreSQL atomic fixed-window rate limiter blocks excess hits & resets cleanly', async () => {
      const testScope = `__audit_rl_test__:${Date.now()}`;
      try {
        await resetRateLimitSql(testScope);
        const hit1 = await consumeRateLimitSql({ scopeKey: testScope, maxHits: 2, windowMs: 30_000 });
        assert.equal(hit1.allowed, true);
        assert.equal(hit1.hits, 1);
        assert.equal(hit1.remaining, 1);

        const hit2 = await consumeRateLimitSql({ scopeKey: testScope, maxHits: 2, windowMs: 30_000 });
        assert.equal(hit2.allowed, true);
        assert.equal(hit2.hits, 2);
        assert.equal(hit2.remaining, 0);

        const hit3 = await consumeRateLimitSql({ scopeKey: testScope, maxHits: 2, windowMs: 30_000 });
        assert.equal(hit3.allowed, false);
        assert.equal(hit3.hits, 3);
        assert.equal(hit3.remaining, 0);
      } finally {
        await resetRateLimitSql(testScope);
      }
    });

    await test('MD-TC-PG-02', 'Live PostgreSQL idempotency ledger persists & replays exact cached JSON response', async () => {
      const testScope = `__audit_idem_test__:${Date.now()}`;
      const payload = { ok: true, revision: 'rev-audit-test', receiptCode: 'RC-9988' };
      try {
        await storeIdempotencyKeySql({
          scopeKey: testScope,
          actorUid: 'audit-runner',
          entityType: 'financial',
          statusCode: 200,
          body: payload,
          ttlMs: 60_000,
        });
        const cached = await readIdempotencyKeySql(testScope);
        assert.ok(cached, 'Expected non-null idempotency record from Cloud SQL');
        assert.equal(cached.status, 200);
        assert.deepEqual(cached.body, payload);
      } finally {
        await db.delete(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, testScope));
      }
    });

    await test('MD-TC-PG-03', 'Live PostgreSQL audit_hash_chain verifies unbroken SHA-256 links end-to-end', async () => {
      const report = await verifyAuditHashChainSql(2000);
      assert.equal(report.valid, true, `Live audit hash chain broken at seq ${report.brokenAtSeq}: ${report.reason}`);
      assert.ok(report.checkedCount >= 0);
      assert.ok(typeof report.latestHash === 'string' && report.latestHash.length > 0);
    });

    const IGNORED_ORPHAN_LEGACY_FILES = new Set([
      'src/components/ClinicAccessBoundary.tsx',
      'src/components/FinancialCancellationPanel.tsx',
      'src/components/FinancialOperationReviewPanel.tsx',
      'src/components/LegacyRecoveryPanel.tsx',
      'src/utils/legacyRecovery.ts',
    ]);

    await test('MD-TC-SEC-03', 'Static audit enforces zero innerHTML/eval/window.alert/any/AI-branding leaks', () => {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          const rel = path.relative(process.cwd(), full).replace(/\\/g, '/');
          if (IGNORED_ORPHAN_LEGACY_FILES.has(rel)) continue;
          if (entry.isDirectory()) walk(full);
          else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
        }
      };
      walk(path.resolve('src'));
      files.push(path.resolve('server.ts'));

      const forbiddenDomOrAny =
        /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|\beval\(|new Function\(|window\.(alert|confirm|open)\(|:\s*any\b|\bas\s+any\b/;
      for (const f of files) {
        const content = fs.readFileSync(f, 'utf8');
        assert.equal(
          forbiddenDomOrAny.test(content),
          false,
          `Disallowed unsafe DOM/global/any pattern found in ${path.relative(process.cwd(), f)}`
        );
        // Ensure no user-facing AI model branding strings remain in source or error text
        if (!f.endsWith('aiAgent.ts')) {
          assert.equal(
            /Gemini\s*4\s*Hydro|GPT-[345]/i.test(content),
            false,
            `Model branding string leaked in ${path.relative(process.cwd(), f)}`
          );
        }
      }
    });

    await test('MD-TC-SEC-04', 'Static audit guarantees zero <button> tags inside <form> missing explicit type=', () => {
      const tsxFiles: string[] = [];
      const walkTsx = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          const rel = path.relative(process.cwd(), full).replace(/\\/g, '/');
          if (IGNORED_ORPHAN_LEGACY_FILES.has(rel)) continue;
          if (entry.isDirectory()) walkTsx(full);
          else if (entry.name.endsWith('.tsx')) tsxFiles.push(full);
        }
      };
      walkTsx(path.resolve('src'));

      for (const f of tsxFiles) {
        const txt = fs.readFileSync(f, 'utf8');
        const formRegex = /<form[\s\S]*?<\/form>/g;
        let fm: RegExpExecArray | null;
        while ((fm = formRegex.exec(txt))) {
          const btnRegex = /<button\b([^>]*)>/g;
          let bm: RegExpExecArray | null;
          while ((bm = btnRegex.exec(fm[0]))) {
            assert.ok(
              /\btype\s*=/.test(bm[1]),
              `Missing explicit type= on <button> inside <form> in ${path.relative(process.cwd(), f)}`
            );
          }
        }
      }
    });

    // 7. Live Express HTTP API Integration, Auth, RBAC, Concurrency & Backup Snapshot Verification
    process.env.MINADENTAL_NO_AUTO_START = '1';
    const { createClinicApiApp } = await import('../server.ts');
    const apiApp = await createClinicApiApp();
    const server = await new Promise<http.Server>((resolve) => {
      const srv = http.createServer(apiApp);
      srv.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const adminToken = signStaffSessionToken({
      staffId: 'st-admin',
      email: 'mehdi.amiri19851364@gmail.com',
      name: 'دکتر مهدی امیری',
      role: 'admin',
    }).token;
    const doctorToken = signStaffSessionToken({
      staffId: 'st-doc-1',
      email: 'dr.karimi.dental@gmail.com',
      name: 'دکتر کریمی',
      role: 'doctor',
    }).token;
    const secToken = signStaffSessionToken({
      staffId: 'st-sec-1',
      email: 'reception.minadental@gmail.com',
      name: 'منشی پذیرش',
      role: 'secretary',
    }).token;

    try {
      await test('MD-TC-HTTP-01', 'Live HTTP rejects unauthenticated requests with 401 and no-store cache headers', async () => {
        const protectedChecks: Array<[string, string]> = [
          ['GET', '/api/sql/bootstrap'],
          ['POST', '/api/sql/entity'],
          ['GET', '/api/sql/audit'],
          ['GET', '/api/sql/financials/page'],
          ['POST', '/api/sql/restore'],
        ];
        for (const [method, endpoint] of protectedChecks) {
          const res = await fetch(`${baseUrl}${endpoint}`, {
            method,
            headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
            body: method === 'POST' ? '{}' : undefined,
          });
          assert.equal(res.status, 401, `Expected 401 on ${method} ${endpoint}, got ${res.status}`);
          const cacheCtrl = res.headers.get('cache-control') || '';
          assert.ok(cacheCtrl.includes('no-store'), `Expected no-store Cache-Control on ${endpoint}`);
        }
        const health = await fetch(`${baseUrl}/api/health`);
        assert.equal(health.status, 200);
        const healthJson = (await health.json()) as { ok?: boolean };
        assert.equal(healthJson.ok, true);
      });

      await test('MD-TC-HTTP-02', 'Live HTTP blocks prototype pollution and malformed JSON with clean 400 JSON errors', async () => {
        const pollRes = await fetch(`${baseUrl}/api/sql/entity`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: '{"entityType":"patient","record":{"id":"p-x","__proto__":{"isAdmin":true}}}',
        });
        assert.equal(pollRes.status, 400);

        const badJsonRes = await fetch(`${baseUrl}/api/sql/entity`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: '{"broken-json": ',
        });
        assert.equal(badJsonRes.status, 400);
        const badJsonBody = (await badJsonRes.json()) as { error?: string };
        assert.ok(typeof badJsonBody.error === 'string' && !badJsonBody.error.includes('SyntaxError:'));
      });

      await test('MD-TC-HTTP-03', 'Live HTTP enforces server RBAC on sensitive endpoints and redacts doctor bootstrap scope', async () => {
        const forbiddenForSec: Array<[string, string]> = [
          ['GET', '/api/sql/audit'],
          ['GET', '/api/sql/audit/verify-chain'],
          ['GET', '/api/sql/observability'],
          ['POST', '/api/sql/restore'],
          ['DELETE', '/api/sql/entity/patient/pat-nonexistent'],
        ];
        for (const [method, endpoint] of forbiddenForSec) {
          const res = await fetch(`${baseUrl}${endpoint}`, {
            method,
            headers: {
              Authorization: `Bearer ${secToken}`,
              ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
            },
            body: method === 'POST' ? '{}' : undefined,
          });
          assert.equal(res.status, 403, `Expected 403 for secretary on ${method} ${endpoint}, got ${res.status}`);
        }

        const docAuditRes = await fetch(`${baseUrl}/api/sql/audit`, {
          headers: { Authorization: `Bearer ${doctorToken}` },
        });
        assert.equal(docAuditRes.status, 403, 'Non-admin doctor must be blocked (403) from global audit');

        const secBootRes = await fetch(`${baseUrl}/api/sql/bootstrap`, {
          headers: { Authorization: `Bearer ${secToken}` },
        });
        assert.equal(secBootRes.status, 200);
        const secBoot = (await secBootRes.json()) as {
          staff?: Array<{ sharePercent?: number; fixedSurgeryFee?: number }>;
          backups?: Array<{ payloadJson?: string }>;
        };
        for (const st of secBoot.staff || []) {
          assert.equal(st.sharePercent || 0, 0, 'Secretary without doctor_shares_view must see redacted sharePercent');
          assert.equal(st.fixedSurgeryFee || 0, 0, 'Secretary without doctor_shares_view must see redacted fixedSurgeryFee');
        }
        for (const b of secBoot.backups || []) {
          assert.equal(b.payloadJson, '', 'Secretary without backup_manage must get redacted backup payloadJson');
        }
      });

      await test('MD-TC-HTTP-04', 'Live HTTP enforces idempotency replay header and 409 CONFLICT_STALE_VERSION guard', async () => {
        const testIdemKey = `audit-http-idem-${Date.now()}`;
        const scopeKey = `entity:staff:st-admin:patient:${testIdemKey}`;
        const expectedBody = { ok: true, revision: 'rev-http-replay', serverTime: new Date().toISOString() };
        try {
          await storeIdempotencyKeySql({
            scopeKey,
            actorUid: 'staff:st-admin',
            entityType: 'patient',
            statusCode: 200,
            body: expectedBody,
            ttlMs: 60_000,
          });
          const replayRes = await fetch(`${baseUrl}/api/sql/entity`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
              'X-Idempotency-Key': testIdemKey,
            },
            body: JSON.stringify({
              entityType: 'patient',
              record: { id: 'pat-1', fullName: 'بیمار تستی' },
            }),
          });
          assert.equal(replayRes.status, 200);
          assert.equal(replayRes.headers.get('x-idempotent-replayed'), 'true');
          assert.deepEqual(await replayRes.json(), expectedBody);
        } finally {
          await db.delete(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, scopeKey));
        }

        const bootRes = await fetch(`${baseUrl}/api/sql/bootstrap`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(bootRes.status, 200);
        const boot = (await bootRes.json()) as {
          patients?: Array<Record<string, unknown>>;
        };
        const firstPatient = boot.patients?.[0];
        assert.ok(firstPatient && typeof firstPatient.id === 'string');
        const staleRes = await fetch(`${baseUrl}/api/sql/entity`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            entityType: 'patient',
            record: firstPatient,
            expectedUpdatedAt: '1999-01-01T00:00:00.000Z',
          }),
        });
        assert.equal(staleRes.status, 409);
        const staleJson = (await staleRes.json()) as { code?: string };
        assert.equal(staleJson.code, 'CONFLICT_STALE_VERSION');
      });

      await test('MD-TC-HTTP-05', 'Live PostgreSQL advisory transaction lock serializes concurrent booking races cleanly', async () => {
        const c1 = await pool.connect();
        const c2 = await pool.connect();
        const lockKey = 987654321;
        const events: string[] = [];
        try {
          await c1.query('BEGIN');
          await c1.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);
          events.push('tx1-locked');

          const tx2Promise = (async () => {
            await c2.query('BEGIN');
            await c2.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);
            events.push('tx2-acquired-after-tx1');
            await c2.query('ROLLBACK');
          })();

          await new Promise((r) => setTimeout(r, 40));
          assert.deepEqual(events, ['tx1-locked'], 'TX2 must block while TX1 holds pg_advisory_xact_lock');
          events.push('tx1-releasing');
          await c1.query('ROLLBACK');
          await tx2Promise;
          assert.deepEqual(events, ['tx1-locked', 'tx1-releasing', 'tx2-acquired-after-tx1']);
        } finally {
          c1.release();
          c2.release();
        }
      });

      await test('MD-TC-HTTP-06', 'Live HTTP verifies admin audit hash-chain endpoint, snapshot completeness, and restore schema guard', async () => {
        const verifyRes = await fetch(`${baseUrl}/api/sql/audit/verify-chain?limit=500`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(verifyRes.status, 200);
        const verifyJson = (await verifyRes.json()) as { ok?: boolean; valid?: boolean };
        assert.equal(verifyJson.ok, true);
        assert.equal(verifyJson.valid, true);

        const bootRes = await fetch(`${baseUrl}/api/sql/bootstrap`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(bootRes.status, 200);
        const snap = (await bootRes.json()) as Record<string, unknown>;
        for (const requiredArrayKey of [
          'services',
          'labs',
          'staff',
          'patients',
          'appointments',
          'treatments',
          'labOrders',
          'implants',
          'financials',
          'inventory',
        ]) {
          assert.ok(Array.isArray(snap[requiredArrayKey]), `Bootstrap snapshot missing array ${requiredArrayKey}`);
        }

        const badRestore = await fetch(`${baseUrl}/api/sql/restore`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ payload: { invalid: true } }),
        });
        assert.equal(badRestore.status, 400);
      });

      await test('MD-TC-HTTP-07', 'Live HTTP safely clamps NaN, negative, and oversized pagination/search limits without 500 crashes', async () => {
        const boundaryPaths = [
          '/api/sql/patients/page?limit=abc',
          '/api/sql/patients/page?limit=-99',
          '/api/sql/patients/page?limit=999999',
          '/api/sql/treatments/page?limit=NaN',
          '/api/sql/financials/page?limit=-10',
          '/api/sql/reminders/page?limit=999999',
          '/api/sql/audit?limit=notanumber',
        ];
        for (const ep of boundaryPaths) {
          const res = await fetch(`${baseUrl}${ep}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
          assert.equal(res.status, 200, `Expected 200 OK on boundary endpoint ${ep}, got ${res.status}`);
        }
      });

      await test('MD-TC-HTTP-08', 'Live HTTP enforces zero-accidental-delete lock (403 non-admin, 423 locked/forged token, 429 unlock rate limit)', async () => {
        const allDeletePaths = [
          '/api/sql/entity/patient/pat-nonexistent',
          '/api/sql/entity/appointment/apt-nonexistent',
          '/api/sql/entity/treatment/trt-nonexistent',
          '/api/sql/entity/implant/imp-nonexistent',
          '/api/sql/entity/labOrder/lab-nonexistent',
          '/api/sql/entity/financial/fin-nonexistent',
          '/api/sql/reminders/rem-nonexistent',
          '/api/sql/attachments/att-nonexistent',
          '/api/sql/consents/con-nonexistent',
        ];
        // 1. Secretary & Doctor MUST receive 403 on EVERY delete route
        for (const ep of allDeletePaths) {
          const secRes = await fetch(`${baseUrl}${ep}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${secToken}` },
          });
          assert.equal(secRes.status, 403, `Secretary must get 403 on DELETE ${ep}, got ${secRes.status}`);

          const docRes = await fetch(`${baseUrl}${ep}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${doctorToken}` },
          });
          assert.equal(docRes.status, 403, `Doctor must get 403 on DELETE ${ep}, got ${docRes.status}`);
        }

        // 2. Non-admin cannot even call unlock
        const docUnlock = await fetch(`${baseUrl}/api/sql/security/unlock`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${doctorToken}`,
          },
          body: JSON.stringify({ password: 'wrong-password' }),
        });
        assert.equal(docUnlock.status, 403, 'Doctor must get 403 on /api/sql/security/unlock');

        // 3. Admin WITHOUT unlock token or WITH forged token MUST receive 423 on ALL delete routes
        for (const ep of allDeletePaths) {
          const noTokRes = await fetch(`${baseUrl}${ep}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${adminToken}` },
          });
          assert.equal(noTokRes.status, 423, `Admin without unlock token must get 423 on DELETE ${ep}, got ${noTokRes.status}`);

          const forgedRes = await fetch(`${baseUrl}${ep}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${adminToken}`,
              'x-minadental-delete-unlock': 'forged.invalid.token',
            },
          });
          assert.equal(forgedRes.status, 423, `Admin with forged token must get 423 on DELETE ${ep}, got ${forgedRes.status}`);
        }

        // 4. Brute-force delete-unlock attempts must hit 429 rate limit with Retry-After
        const rateScopeKey = 'delete-unlock:staff:st-admin';
        await db.delete(rateLimits).where(eq(rateLimits.scopeKey, rateScopeKey));
        try {
          let saw429 = false;
          for (let attempt = 0; attempt < 6; attempt += 1) {
            const res = await fetch(`${baseUrl}/api/sql/security/unlock`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ password: `wrong-guess-${attempt}` }),
            });
            if (res.status === 429) {
              saw429 = true;
              assert.ok(res.headers.get('retry-after'), '429 response must include Retry-After header');
              break;
            }
          }
          assert.equal(saw429, true, 'Delete-unlock brute-force must trigger 429 rate limit');
        } finally {
          await db.delete(rateLimits).where(eq(rateLimits.scopeKey, rateScopeKey));
        }
      });

      await test('MD-TC-IND-01', 'Live /api/ready DB probe, HSTS behind reverse proxy, and strict industrial headers', async () => {
        const readyRes = await fetch(`${baseUrl}/api/ready`, {
          headers: { 'X-Forwarded-Proto': 'https' },
        });
        assert.equal(readyRes.status, 200);
        const readyJson = (await readyRes.json()) as {
          ok?: boolean;
          status?: string;
          dbOk?: boolean;
          latencyMs?: number;
        };
        assert.equal(readyJson.ok, true);
        assert.equal(readyJson.status, 'ready');
        assert.equal(readyJson.dbOk, true);
        assert.ok(typeof readyJson.latencyMs === 'number' && readyJson.latencyMs >= 0);

        assert.equal(readyRes.headers.get('x-powered-by'), null);
        assert.equal(readyRes.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(readyRes.headers.get('cross-origin-resource-policy'), 'same-origin');
        assert.equal(readyRes.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
        assert.ok((readyRes.headers.get('permissions-policy') || '').includes('camera=(self)'));
        assert.ok((readyRes.headers.get('strict-transport-security') || '').includes('max-age=31536000'));
      });

      await test('MD-TC-IND-02', 'Live HTTP compresses large JSON payloads with gzip and valid Vary header', async () => {
        const rawResp = await new Promise<{
          status: number;
          headers: http.IncomingHttpHeaders;
          rawBytes: Buffer;
        }>((resolve, reject) => {
          const req = http.request(
            `${baseUrl}/api/sql/bootstrap`,
            {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${adminToken}`,
                'Accept-Encoding': 'gzip',
              },
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () =>
                resolve({
                  status: res.statusCode ?? 0,
                  headers: res.headers,
                  rawBytes: Buffer.concat(chunks),
                })
              );
            }
          );
          req.on('error', reject);
          req.end();
        });

        assert.equal(rawResp.status, 200);
        assert.equal(rawResp.headers['content-encoding'], 'gzip');
        assert.ok(String(rawResp.headers['vary'] || '').includes('Accept-Encoding'));
        const decoded = zlib.gunzipSync(rawResp.rawBytes);
        assert.ok(decoded.byteLength > rawResp.rawBytes.byteLength, 'Gzip wire bytes should be smaller than uncompressed JSON');
        const parsed = JSON.parse(decoded.toString('utf8')) as { exists?: boolean; revision?: string };
        assert.equal(parsed.exists, true);
        assert.ok(typeof parsed.revision === 'string' && parsed.revision.length > 0);
      });

      await test('MD-TC-IND-03', 'PostgreSQL operational pruning purges expired idempotency/rate-limit rows while preserving active ones', async () => {
        const suffix = Date.now().toString(36);
        const expIdem = `audit:prune-exp:${suffix}`;
        const actIdem = `audit:prune-act:${suffix}`;
        const expRate = `audit:rate-exp:${suffix}`;
        const actRate = `audit:rate-act:${suffix}`;

        try {
          await db.insert(idempotencyKeys).values([
            {
              scopeKey: expIdem,
              clinicId: 'minadental_main',
              actorUid: 'test-actor',
              entityType: 'patient',
              statusCode: 200,
              responseJson: '{"ok":true}',
              expiresAt: new Date(Date.now() - 60_000),
            },
            {
              scopeKey: actIdem,
              clinicId: 'minadental_main',
              actorUid: 'test-actor',
              entityType: 'patient',
              statusCode: 200,
              responseJson: '{"ok":true}',
              expiresAt: new Date(Date.now() + 60_000),
            },
          ]);
          await db.insert(rateLimits).values([
            {
              scopeKey: expRate,
              hits: 3,
              resetAt: new Date(Date.now() - 60_000),
            },
            {
              scopeKey: actRate,
              hits: 1,
              resetAt: new Date(Date.now() + 60_000),
            },
          ]);

          const pruned = await pruneExpiredOperationalTablesSql();
          assert.ok(pruned.idempotencyDeleted >= 1);
          assert.ok(pruned.rateLimitsDeleted >= 1);

          const remExpIdem = await db.select().from(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, expIdem));
          const remActIdem = await db.select().from(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, actIdem));
          const remExpRate = await db.select().from(rateLimits).where(eq(rateLimits.scopeKey, expRate));
          const remActRate = await db.select().from(rateLimits).where(eq(rateLimits.scopeKey, actRate));

          assert.equal(remExpIdem.length, 0);
          assert.equal(remActIdem.length, 1);
          assert.equal(remExpRate.length, 0);
          assert.equal(remActRate.length, 1);
        } finally {
          await db.delete(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, expIdem));
          await db.delete(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, actIdem));
          await db.delete(rateLimits).where(eq(rateLimits.scopeKey, expRate));
          await db.delete(rateLimits).where(eq(rateLimits.scopeKey, actRate));
        }
      });

      await test('MD-TC-IND-04', 'X-Request-Id echoes safe correlation tokens and rejects unsafe header injection values', async () => {
        const validId = `clinic-trace-${Date.now().toString(36)}`;
        const okRes = await fetch(`${baseUrl}/api/health`, {
          headers: { 'X-Request-Id': validId },
        });
        assert.equal(okRes.headers.get('x-request-id'), validId);

        const unsafeId = '<script>alert(1)</script>';
        const sanitizedRes = await fetch(`${baseUrl}/api/health`, {
          headers: { 'X-Request-Id': unsafeId },
        });
        const returnedId = sanitizedRes.headers.get('x-request-id') || '';
        assert.notEqual(returnedId, unsafeId);
        assert.ok(returnedId.startsWith('req-'), `Expected regenerated req- id, got ${returnedId}`);
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } else {
    console.log('  [SKIP] MD-TC-PG-01..03: Live PostgreSQL integration skipped (no SQL_HOST configured in this CI runner)');
  }

  await test('MD-TC-FIN-06', 'Realized cash engines strictly exclude credit_usage, adjustment_credit, guarantee_check, and bounced/replaced checks while deducting refunds', async () => {
    const todayKey = '1404-09-15';
    const mkFin = (overrides: Partial<FinancialItem> & Pick<FinancialItem, 'id' | 'kind' | 'status' | 'title' | 'amount'>): FinancialItem => ({
      patientId: 'p1',
      patientName: 'بیمار الف',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: '',
      bankName: '',
      checkNumber: '',
      issueDateKey: todayKey,
      dueDateKey: todayKey,
      reminderDaysBefore: 3,
      notes: '',
      ...overrides,
    });

    const baseFin: FinancialItem[] = [
      // Real cash payment: +5,000,000
      mkFin({
        id: 'fin-real-pay',
        kind: 'payment',
        status: 'paid',
        title: 'دریافتی کارتخوان',
        amount: 5_000_000,
        paymentMethod: 'pos',
      }),
      // Real cleared check: +3,000,000
      mkFin({
        id: 'fin-real-chk',
        kind: 'check',
        status: 'paid',
        sayadiStatus: 'cleared',
        title: 'چک پاس‌شده',
        amount: 3_000_000,
        issueDateKey: '1404-09-01',
      }),
      // MUST BE EXCLUDED: credit_usage (already counted at deposit)
      mkFin({
        id: 'fin-credit-use',
        kind: 'payment',
        subType: 'credit_usage',
        status: 'paid',
        title: 'استفاده از بستانکاری',
        amount: 2_000_000,
      }),
      // MUST BE EXCLUDED FROM CASH: accounting adjustment_credit
      mkFin({
        id: 'fin-adj-credit',
        kind: 'payment',
        subType: 'adjustment_credit',
        status: 'paid',
        title: 'تعدیل بستانکار حسابداری',
        amount: 1_500_000,
      }),
      // MUST BE EXCLUDED: check with contradictory bounced sayadiStatus
      mkFin({
        id: 'fin-bounced-chk',
        kind: 'check',
        status: 'paid',
        sayadiStatus: 'bounced',
        title: 'چک برگشتی متناقض',
        amount: 4_000_000,
        issueDateKey: '1404-09-01',
      }),
      // MUST BE EXCLUDED: check with replaced sayadiStatus
      mkFin({
        id: 'fin-replaced-chk',
        kind: 'check',
        status: 'paid',
        sayadiStatus: 'replaced',
        title: 'چک جایگزین‌شده',
        amount: 4_000_000,
        issueDateKey: '1404-09-01',
      }),
      // MUST BE EXCLUDED: guarantee_check collateral
      mkFin({
        id: 'fin-guarantee',
        kind: 'guarantee_check',
        status: 'pending',
        title: 'چک ضمانت',
        amount: 20_000_000,
        issueDateKey: '1404-09-01',
      }),
      // MUST DEDUCT: paid refund -1,000,000
      mkFin({
        id: 'fin-refund',
        kind: 'expense',
        subType: 'refund',
        status: 'paid',
        title: 'استرداد وجه بیمار',
        amount: 1_000_000,
        paymentMethod: 'cash',
      }),
    ];

    const summary = computeClinicCashflowSummary({
      treatments: [],
      implants: [],
      labOrders: [],
      financials: baseFin,
      staff: [],
      todayKey,
    });
    assert.equal(summary.receiptCollected, 5_000_000, 'Only real paid cash receipt counts');
    assert.equal(summary.clearedChecksCollected, 3_000_000, 'Only real cleared check counts');
    assert.equal(summary.totalCollected, 8_000_000, 'Total gross realized cash = 5M + 3M');
    assert.equal(summary.todayCollected, 7_000_000, 'Today net realized cash subtracts 1M refund');
    assert.equal(summary.totalRefunds, 1_000_000);

    const monthly = computeRealMonthlyWeeklyStats({
      treatments: [],
      implants: [],
      financials: baseFin,
      jy: 1404,
      jm: 9,
    });
    assert.equal(monthly.monthTotal, 7_000_000, 'Monthly chart must exclude credit_usage/adjustment_credit/bounced/replaced and subtract refund');

    const register = computeDailyCashRegister({
      dateKey: todayKey,
      treatments: [],
      implants: [],
      financials: baseFin,
    });
    assert.equal(register.totalDayInflow, 8_000_000);
    assert.equal(register.refundsTotal, 1_000_000);
    assert.equal(register.netDayCashflow, 7_000_000);

    const pnl = computeClinicPnLReport({
      periodMode: 'month',
      jy: 1404,
      jm: 9,
      jq: 3,
      periodLabel: 'آذر ۱۴۰۴',
      treatments: [],
      implants: [],
      labOrders: [],
      financials: baseFin,
      staff: [],
    });
    assert.equal(pnl.receiptsAndChecksCash, 8_000_000);
  });

  await test('MD-TC-FIN-07', 'validateFinancialDomainRules blocks fractional Toman floats, Sayadi paid/bounced contradictions, and paid guarantee checks', async () => {
    assert.equal(
      validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: 1500.5 }).ok,
      false,
      'Fractional Toman amount must be rejected'
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'check', status: 'paid', sayadiStatus: 'bounced', amount: 5_000_000 }).ok,
      false,
      'Paid check with bounced sayadiStatus must be rejected'
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'check', status: 'paid', sayadiStatus: 'replaced', amount: 5_000_000 }).ok,
      false,
      'Paid check with replaced sayadiStatus must be rejected'
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'guarantee_check', status: 'paid', amount: 10_000_000 }).ok,
      false,
      'Guarantee check marked paid with positive amount must be rejected'
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'check', status: 'paid', sayadiStatus: 'cleared', amount: 5_000_000 }).ok,
      true,
      'Valid cleared check must pass'
    );
  });

  await test('MD-TC-DOC-01', 'Doctor share is 100% performed-work-only and completely invariant to patient debt, bounced checks, or zero payment', async () => {
    const staff: StaffMember[] = [
      {
        id: 'doc-assoc',
        name: 'دکتر سارا راد',
        role: 'doctor',
        email: 'sara@minadental.ir',
        phone: '09120000002',
        shareModel: 'percent',
        sharePercent: 45,
        fixedSurgeryFee: 0,
        permissions: [],
        active: true,
      },
      {
        id: 'doc-owner',
        name: 'دکتر مهدی امیری',
        role: 'admin',
        email: 'mehdi@minadental.ir',
        phone: '09120000001',
        shareModel: 'owner_full',
        sharePercent: 100,
        fixedSurgeryFee: 0,
        permissions: [],
        active: true,
      },
    ];

    const makeTreatments = (paidAmount: number): Treatment[] => [
      {
        id: 'trt-done',
        patientId: 'p1',
        patientName: 'بیمار بدهکار',
        toothPalmer: '┘6',
        serviceId: 'srv-endo',
        title: 'عصب‌کشی تخصصی مولر',
        doctorId: 'doc-assoc',
        doctorName: 'دکتر سارا راد',
        dateKey: '1404-09-10',
        status: 'completed',
        basePrice: 8_000_000,
        labCost: 2_000_000,
        materialCost: 0,
        otherCost: 0,
        discount: 0,
        finalPrice: 10_000_000,
        paidAmount,
        priceLocked: true,
        notes: '',
      },
      // Planned / in_progress work MUST NOT count in doctorShare
      {
        id: 'trt-inprog',
        patientId: 'p1',
        patientName: 'بیمار بدهکار',
        toothPalmer: '└4',
        serviceId: 'srv-comp',
        title: 'ترمیم در حال انجام',
        doctorId: 'doc-assoc',
        doctorName: 'دکتر سارا راد',
        dateKey: '1404-09-11',
        status: 'in_progress',
        basePrice: 5_000_000,
        labCost: 0,
        materialCost: 0,
        otherCost: 0,
        discount: 0,
        finalPrice: 5_000_000,
        paidAmount: 5_000_000,
        priceLocked: false,
        notes: '',
      },
    ];

    const reportZeroPaid = computeDoctorSharesReport({
      staff,
      treatments: makeTreatments(0),
      implants: [],
      labOrders: [],
      financials: [],
      scope: 'month',
      perfYear: 1404,
      perfMonth: 9,
    });
    const reportFullPaid = computeDoctorSharesReport({
      staff,
      treatments: makeTreatments(10_000_000),
      implants: [],
      labOrders: [],
      financials: [],
      scope: 'month',
      perfYear: 1404,
      perfMonth: 9,
    });

    const assocZero = reportZeroPaid.find((r) => r.doc.id === 'doc-assoc')!;
    const assocFull = reportFullPaid.find((r) => r.doc.id === 'doc-assoc')!;

    // Net performed = 10,000,000 - 2,000,000 lab = 8,000,000; 45% = 3,600,000 exact!
    assert.equal(assocZero.doctorShare, 3_600_000);
    assert.equal(assocFull.doctorShare, 3_600_000);
    assert.equal(assocZero.remainingPayableToDoctor, assocFull.remainingPayableToDoctor);
    assert.equal(assocZero.patientDebtToClinicOnDocWorks, 10_000_000, 'Patient debt tracked strictly as clinic receivable');
    assert.equal(assocFull.patientDebtToClinicOnDocWorks, 0);
  });

  await test('MD-TC-IMP-04', 'Multi-tooth implant with simultaneous extraction, ridge split, sinus lift, bone powder, membrane & manual price edits keeps exact owner fixture isolation and performed-only doctor share', () => {
    const staff: StaffMember[] = [
      {
        id: 'owner-1',
        name: 'دکتر مهدی امیری',
        email: 'owner@minadental.ir',
        phone: '09121111111',
        role: 'admin',
        shareModel: 'owner_full',
        sharePercent: 100,
        fixedSurgeryFee: 0,
        permissions: [],
        active: true,
      },
      {
        id: 'doc-surgeon',
        name: 'دکتر سارا راد',
        email: 'sara@minadental.ir',
        phone: '09122222222',
        role: 'doctor',
        shareModel: 'net_half',
        sharePercent: 50,
        fixedSurgeryFee: 0,
        permissions: [],
        active: true,
      },
    ];

    // Multi-tooth case (UR 6 + UR 5) with simultaneous extraction, ridge split, sinus lift, bone powder, membrane, and future crown
    const implantCase: ImplantCase = {
      id: 'imp-multi-1',
      patientId: 'pat-m1',
      patientName: 'رضا محمدی',
      toothPalmer: 'UR 6، UR 5',
      doctorName: 'دکتر سارا راد',
      brand: 'Biotem',
      implantSize: '4.0 × 10 mm',
      stage: 'surgery',
      surgeryDateKey: '1405-02-10',
      healingDateKey: '1405-05-10',
      impressionDateKey: '1405-06-10',
      labOrderDateKey: '1405-06-15',
      deliveryDateKey: '1405-08-10',
      reminderDaysBefore: 3,
      fixtureCost: 9_000_000, // 2 fixtures × 4.5M owner cost
      labCost: 6_000_000,
      totalCost: 61_500_000,
      paidAmount: 10_000_000, // Patient still owes 51.5M to clinic — must NOT reduce doctor's performed share
      notes: 'جراحی چنددندانه همزمان با ریج اسپلیت و سینوس لیفت',
      surgeryItems: [
        {
          id: 'item-fix-1',
          category: 'fixture_surgery',
          title: 'کاشت فیکسچر ایمپلنت (UR 6 + UR 5)',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-02-10',
          stageTag: 'surgery',
          done: true,
          patientFee: 26_000_000, // Manually edited price for 2 fixtures
          materialOwnerCost: 9_000_000,
          labCost: 0,
          quantity: 2,
        },
        {
          id: 'item-ext',
          category: 'immediate_extraction',
          title: 'کشیدن همزمان',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-02-10',
          stageTag: 'surgery',
          done: true,
          patientFee: 3_000_000, // Manually edited from 2.8M
          materialOwnerCost: 500_000, // Engine MUST zero out non-fixture owner cost
          labCost: 0,
        },
        {
          id: 'item-ridge',
          category: 'ridge_split',
          title: 'ریج اسپلیت (Ridge Split)',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-02-10',
          stageTag: 'surgery',
          done: true,
          patientFee: 7_500_000,
          materialOwnerCost: 0,
          labCost: 0,
        },
        {
          id: 'item-sinus',
          category: 'sinus_lift',
          title: 'سینوس‌لیفت باز',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-02-10',
          stageTag: 'surgery',
          done: true,
          patientFee: 9_000_000,
          materialOwnerCost: 0,
          labCost: 0,
        },
        {
          id: 'item-bone',
          category: 'bone_graft',
          title: 'پودر استخوان ۱ گرم',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-02-10',
          stageTag: 'surgery',
          done: true,
          patientFee: 5_000_000,
          materialOwnerCost: 0,
          labCost: 0,
        },
        {
          id: 'item-memb',
          category: 'membrane',
          title: 'ممبران',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-02-10',
          stageTag: 'surgery',
          done: true,
          patientFee: 4_000_000,
          materialOwnerCost: 0,
          labCost: 0,
        },
        {
          id: 'item-crown',
          category: 'prosthetic_crown',
          title: 'روکش ایمپلنت (مرحله آتی)',
          doctorName: 'دکتر سارا راد',
          dateKey: '1405-08-10',
          stageTag: 'delivered',
          done: false, // Pending future stage — MUST NOT enter performed doctor share yet
          patientFee: 14_000_000,
          materialOwnerCost: 0,
          labCost: 6_000_000,
        },
      ],
    };

    const econ = computeImplantCaseEconomics(implantCase, staff);
    // Performed sum: 26M + 3M + 7.5M + 9M + 5M + 4M = 54,500,000; Pending: 14,000,000; Total: 68,500,000
    assert.equal(econ.performedPatientFee, 54_500_000);
    assert.equal(econ.pendingPlannedPatientFee, 14_000_000);
    assert.equal(econ.totalPatientFee, 68_500_000);
    assert.equal(econ.totalOwnerFixtureCost, 9_000_000, 'Owner fixture cost must only apply to fixture rows');
    assert.equal(econ.totalDoctorsShare, 27_250_000, 'Associate surgeon gets exact 50% of 54.5M performed work regardless of patient debt');
    assert.equal(econ.totalOwnerNetShare, 18_250_000, 'Owner net = 54.5M - 27.25M doctor share - 9M fixture cost');
    assert.equal(econ.remainingPatientBalance, 58_500_000, 'Clinic patient receivable = 68.5M - 10M paid');
  });

  await test('MD-TC-IMP-05', 'Consolidated 3-tooth implant session, 0-to-100 package (fixture+healing+abutment), separate crown pricing & extraction fee/discount/free invariants', () => {
    const staff: StaffMember[] = [
      {
        id: 'owner-1',
        name: 'دکتر مهدی امیری',
        email: 'owner@minadental.ir',
        phone: '09121111111',
        role: 'admin',
        shareModel: 'owner_full',
        sharePercent: 100,
        fixedSurgeryFee: 0,
        permissions: [],
        active: true,
      },
      {
        id: 'doc-prostho',
        name: 'دکتر علی رضایی',
        email: 'ali@minadental.ir',
        phone: '09123333333',
        role: 'doctor',
        shareModel: 'net_half',
        sharePercent: 50,
        fixedSurgeryFee: 0,
        permissions: [],
        active: true,
      },
    ];

    // 3 simultaneous implants in ONE single consolidated session (no separate financial rows)
    const initialItems = [
      {
        id: 'f1',
        category: 'fixture_surgery' as const,
        title: 'پکیج کامل دندان UR 6 (فیکسچر + هیلینگ + اباتمنت)',
        doctorName: 'دکتر علی رضایی',
        dateKey: '1405-03-01',
        stageTag: 'surgery' as const,
        done: true,
        patientFee: 11_500_000,
        originalFee: 11_500_000,
        discountAmount: 0,
        materialOwnerCost: 4_800_000,
        labCost: 0,
        quantity: 1,
      },
      {
        id: 'f2',
        category: 'fixture_surgery' as const,
        title: 'پکیج کامل دندان UR 5 (فیکسچر + هیلینگ + اباتمنت)',
        doctorName: 'دکتر علی رضایی',
        dateKey: '1405-03-01',
        stageTag: 'surgery' as const,
        done: true,
        patientFee: 11_500_000,
        originalFee: 11_500_000,
        discountAmount: 0,
        materialOwnerCost: 4_800_000,
        labCost: 0,
        quantity: 1,
      },
      {
        id: 'f3',
        category: 'fixture_surgery' as const,
        title: 'پکیج کامل دندان UR 4 (فیکسچر + هیلینگ + اباتمنت)',
        doctorName: 'دکتر علی رضایی',
        dateKey: '1405-03-01',
        stageTag: 'surgery' as const,
        done: true,
        patientFee: 11_500_000,
        originalFee: 11_500_000,
        discountAmount: 0,
        materialOwnerCost: 4_800_000,
        labCost: 0,
        quantity: 1,
      },
      {
        id: 'heal-inc',
        category: 'healing_stage' as const,
        title: 'مرحله دوم و بستن هیلینگ (شامل پکیج پایه)',
        doctorName: 'دکتر علی رضایی',
        dateKey: '1405-06-01',
        stageTag: 'healing' as const,
        done: false,
        patientFee: 0,
        includedInPackage: true,
        materialOwnerCost: 0,
        labCost: 0,
      },
      {
        id: 'ext-1',
        category: 'immediate_extraction' as const,
        title: 'کشیدن همزمان دندان',
        doctorName: 'دکتر علی رضایی',
        dateKey: '1405-03-01',
        stageTag: 'surgery' as const,
        done: true,
        originalFee: 2_800_000,
        discountAmount: 1_400_000, // 50% discount applied
        patientFee: 1_400_000,
        materialOwnerCost: 999_000, // MUST be zeroed out strictly
        labCost: 0,
      },
      {
        id: 'crown-sep',
        category: 'prosthetic_stage' as const,
        title: 'روکش ایمپلنت (قیمت جداگانه)',
        doctorName: 'دکتر علی رضایی',
        dateKey: '1405-07-01',
        stageTag: 'impression' as const,
        done: false, // Pending until crown stage
        patientFee: 18_000_000, // 3 crowns combined
        originalFee: 18_000_000,
        discountAmount: 0,
        materialOwnerCost: 0,
        labCost: 6_000_000,
        quantity: 3,
      },
    ];

    // Apply consolidated manual session override of 32,000,001 Toman (tests exact remainder preservation!)
    const distributed = distributeCombinedFeeAcrossItems(
      initialItems,
      (it) => it.category === 'fixture_surgery',
      32_000_001
    );
    const fixtureSum = distributed
      .filter((it) => it.category === 'fixture_surgery')
      .reduce((s, it) => s + it.patientFee, 0);
    assert.equal(fixtureSum, 32_000_001, 'Combined package override must distribute with 0 Toman rounding drift');

    // Verify breakdown separates 0-to-100 package, discounted extraction, and separate crown cleanly
    const bd = computeImplantPricingBreakdown(distributed);
    assert.equal(bd.packageBaseFee, 32_000_001);
    assert.equal(bd.hasExtraction, true);
    assert.equal(bd.extractionOriginalFee, 2_800_000);
    assert.equal(bd.extractionDiscountAmount, 1_400_000);
    assert.equal(bd.extractionNetFee, 1_400_000);
    assert.equal(bd.crownFee, 18_000_000);
    assert.equal(bd.crownLabCost, 6_000_000);
    assert.equal(bd.totalWithoutCrown, 33_400_001);
    assert.equal(bd.totalWithCrown, 51_400_001);
    assert.equal(bd.totalFixtureOwnerCost, 14_400_000);

    // Before crown stage: performed doctor share excludes separate crown!
    const preCrownCase: ImplantCase = {
      id: 'imp-cons-1',
      patientId: 'pat-c1',
      patientName: 'زهرا کریمی',
      toothPalmer: 'UR 6',
      extraUnits: [
        { id: 'u2', toothPalmer: 'UR 5', implantSize: '4.0×10', fixtureOwnerCost: 4_800_000 },
        { id: 'u3', toothPalmer: 'UR 4', implantSize: '4.0×10', fixtureOwnerCost: 4_800_000 },
      ],
      doctorName: 'دکتر علی رضایی',
      brand: 'Biotem',
      stage: 'surgery',
      surgeryDateKey: '1405-03-01',
      healingDateKey: '1405-06-01',
      impressionDateKey: '1405-07-01',
      labOrderDateKey: '1405-07-05',
      deliveryDateKey: '1405-07-20',
      reminderDaysBefore: 3,
      consolidatedSessionBilling: true,
      crownPricedSeparately: true,
      notes: '',
      surgeryItems: distributed,
    };
    const econPreCrown = computeImplantCaseEconomics(preCrownCase, staff);
    assert.equal(econPreCrown.totalOwnerFixtureCost, 14_400_000, 'Tampered extraction owner cost must be zeroed');
    assert.equal(econPreCrown.performedPatientFee, 33_400_001);
    assert.equal(econPreCrown.pendingPlannedPatientFee, 18_000_000);
    const expectedPreCrownDocShare = distributed
      .filter((it) => it.done)
      .reduce((s, it) => s + Math.round(it.patientFee / 2), 0);
    assert.equal(econPreCrown.totalDoctorsShare, expectedPreCrownDocShare);

    // When extraction is made FREE (100% discount) & crown stage completes:
    const completedItems = distributed.map((it) => {
      if (it.category === 'immediate_extraction') {
        return { ...it, discountAmount: 2_800_000, patientFee: 0 };
      }
      if (it.category === 'prosthetic_stage') {
        return { ...it, done: true };
      }
      return it;
    });
    const bdFree = computeImplantPricingBreakdown(completedItems);
    assert.equal(bdFree.extractionNetFee, 0);
    assert.equal(bdFree.totalWithCrown, 50_000_001);
    assert.equal(bdFree.crownDone, true);

    const econPostCrown = computeImplantCaseEconomics(
      { ...preCrownCase, stage: 'delivered', surgeryItems: completedItems },
      staff
    );
    // Performed: 32,000,001 (package) + 0 (free ext) + 18,000,000 (crown) = 50,000,001; Lab deduction: 6,000,000 -> net 44,000,001
    const expectedDocShare =
      distributed
        .filter((it) => it.category === 'fixture_surgery')
        .reduce((s, it) => s + Math.round(it.patientFee / 2), 0) +
      Math.round((18_000_000 - 6_000_000) / 2);
    assert.equal(econPostCrown.totalDoctorsShare, expectedDocShare);
  });

  await test('MD-TC-VISIT-01', 'Full-mouth pre-treatment visit plan keeps planned teeth at 0 debt & 0 doctor share until executed step by step', () => {
    const doc: StaffMember = {
      id: 'doc-visit',
      name: 'دکتر ناهید کریمی',
      email: 'karimi@minadental.ir',
      phone: '09123333333',
      role: 'doctor',
      shareModel: 'net_half',
      sharePercent: 50,
      fixedSurgeryFee: 0,
      permissions: [],
      active: true,
    };

    const visitPlanTreatments: Treatment[] = [
      {
        id: 'visit-t1',
        patientId: 'pat-v1',
        patientName: 'مریم اکبری',
        doctorId: doc.id,
        doctorName: doc.name,
        toothPalmer: 'UR 6',
        serviceId: 'srv-endo',
        title: 'عصب‌کشی تخصصی',
        basePrice: 6_000_000,
        discount: 0,
        finalPrice: 6_000_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-02-12',
        status: 'planned',
        priceLocked: false,
        notes: 'ثبت‌شده در ویزیت و طرح درمان کلی',
      },
      {
        id: 'visit-t2',
        patientId: 'pat-v1',
        patientName: 'مریم اکبری',
        doctorId: doc.id,
        doctorName: doc.name,
        toothPalmer: 'UL 4',
        serviceId: 'srv-comp',
        title: 'ترمیم کامپوزیت',
        basePrice: 2_800_000,
        discount: 0,
        finalPrice: 2_800_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-02-12',
        status: 'planned',
        priceLocked: false,
        notes: 'ثبت‌شده در ویزیت و طرح درمان کلی',
      },
      {
        id: 'visit-t3',
        patientId: 'pat-v1',
        patientName: 'مریم اکبری',
        doctorId: doc.id,
        doctorName: doc.name,
        toothPalmer: 'سرویس کلی دهان',
        serviceId: 'srv-scaling',
        title: 'جرم‌گیری و بروساژ دو فک',
        basePrice: 2_200_000,
        discount: 0,
        finalPrice: 2_200_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-02-12',
        status: 'planned',
        priceLocked: false,
        notes: 'سرویس کلی قبل درمان',
      },
    ];

    // Step 1: Immediately after Full-Mouth Visit Exam (all items planned) -> 0 active debt, 0 doctor share, 11M planned estimate
    const ledgerBefore = buildPatientRunningLedger({
      treatments: visitPlanTreatments,
      financials: [],
      fallbackDateKey: '1405-02-12',
    });
    assert.equal(ledgerBefore.totalCharges, 0);
    assert.equal(ledgerBefore.finalBalance, 0);
    assert.equal(ledgerBefore.plannedCount, 3);
    assert.equal(ledgerBefore.plannedEstimateTotal, 11_000_000);

    const shareBefore = computeDoctorSharesReport({
      staff: [doc],
      treatments: visitPlanTreatments,
      implants: [],
      labOrders: [],
      financials: [],
      scope: 'all',
      perfYear: 1405,
      perfMonth: 2,
    })[0];
    assert.equal(shareBefore.doctorShare, 0, 'Planned visit items must NEVER generate doctor share before completion');

    // Step 2: Doctor completes scaling (2.2M) and starts UR 6 endo (in_progress) while UL 4 stays planned
    const progressedTreatments: Treatment[] = [
      { ...visitPlanTreatments[0], status: 'in_progress' },
      visitPlanTreatments[1],
      { ...visitPlanTreatments[2], status: 'completed', priceLocked: true },
    ];
    const ledgerAfter = buildPatientRunningLedger({
      treatments: progressedTreatments,
      financials: [],
      fallbackDateKey: '1405-02-12',
    });
    assert.equal(ledgerAfter.totalCharges, 8_200_000, 'Active charges include in_progress (6M) + completed (2.2M), excluding still-planned UL 4');
    assert.equal(ledgerAfter.plannedCount, 1);
    assert.equal(ledgerAfter.plannedEstimateTotal, 2_800_000);

    const shareAfter = computeDoctorSharesReport({
      staff: [doc],
      treatments: progressedTreatments,
      implants: [],
      labOrders: [],
      financials: [],
      scope: 'all',
      perfYear: 1405,
      perfMonth: 2,
    })[0];
    assert.equal(shareAfter.doctorShare, 1_100_000, 'Doctor share equals exact 50% of completed scaling (2.2M) only');
  });

  await test('MD-TC-BARCODE-01', 'Real medical/implant barcode parser decodes GS1 DataMatrix (FNC1), GS1-128, HIBC, and EAN-13 with Jalali expiry and brand/size extraction', async () => {
    // 1. Raw GS1 DataMatrix with AIM symbology prefix ]d2 and ASCII GS (\x1d) FNC1 separator
    const dmRaw = ']d201076118192141101729123110LOTST99\x1d21SER42';
    const dm = parseRealMedicalBarcode(dmRaw, 'data_matrix');
    assert.equal(dm.standard, 'GS1-DataMatrix');
    assert.equal(dm.gtin, '07611819214110');
    assert.equal(dm.lotNumber, 'LOTST99');
    assert.equal(dm.serialNumber, 'SER42');
    assert.equal(dm.brand, 'Straumann');
    assert.equal(dm.manufacturerCountry, 'سوئیس');
    assert.ok(dm.expiryJalaliKey && /^\d{4}-\d{2}-\d{2}$/.test(dm.expiryJalaliKey), 'Must convert GS1 AI(17) Gregorian expiry to valid Jalali key');

    // 2. Parenthesized GS1-128 implant package label
    const gs128 = parseRealMedicalBarcode('(01)08809412014010(17)280930(10)BT2609(240)BT-AR4010', 'code_128');
    assert.equal(gs128.standard, 'GS1-128');
    assert.equal(gs128.gtin, '08809412014010');
    assert.equal(gs128.lotNumber, 'BT2609');
    assert.equal(gs128.refCode, 'BT-AR4010');
    assert.equal(gs128.brand, 'Biotem');
    assert.ok((gs128.manufacturerCountry || '').includes('کره'), 'South Korea GS1/catalog country');
    assert.equal(gs128.size, '4.0 × 10 mm');
    assert.ok(gs128.expiryJalaliKey && gs128.expiryJalaliKey.startsWith('1407-'), '2028-09-30 converts to 1407 Jalali');

    // 3. HIBC medical device UDI barcode (+LIC+Product/$$3YYMMDD+LOT+CheckChar)
    const hibc = parseRealMedicalBarcode('+H123TLXP42101/$$3281015LOTBH7X', 'code_128');
    assert.equal(hibc.standard, 'HIBC');
    assert.ok((hibc.refCode || '').includes('TLXP4210'), 'HIBC product/REF code must be extracted');
    assert.equal(hibc.lotNumber, 'LOTBH7', 'Trailing HIBC check character X is stripped cleanly');
    assert.equal(hibc.size, '4.2 × 10 mm');
    assert.ok(hibc.expiryJalaliKey && hibc.expiryJalaliKey.startsWith('1407-'), 'HIBC YYMMDD expiry converts to 1407 Jalali');

    // 4. Plain retail/medical EAN-13 barcode
    const ean = parseRealMedicalBarcode('8809158234010', 'ean_13');
    assert.equal(ean.standard, 'EAN-13');
    assert.equal(ean.gtin, '8809158234010');
    assert.ok((ean.manufacturerCountry || '').includes('کره'), 'Korea GS1 prefix 880');
    assert.equal(ean.brand, 'Osstem TS III');
  });

  await test('MD-TC-FIN-08', 'Quarterly Tax Report strictly enforces realized cash/check guards and cashflow patient debt respects adjustment_debit vs adjustment_credit', async () => {
    const finBase = {
      patientId: 'p-tax',
      patientName: 'بیمار مالیاتی',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: '',
      bankName: 'ملی',
      checkNumber: '',
      checkHolderName: '',
      reminderDaysBefore: 2,
      notes: '',
    };
    const finItems: FinancialItem[] = [
      {
        ...finBase,
        id: 'q-real-pos',
        kind: 'payment',
        status: 'paid',
        paymentMethod: 'pos',
        title: 'دریافتی واقعی کارتخوان',
        amount: 4_000_000,
        dueDateKey: '1405-02-10',
        issueDateKey: '1405-02-10',
      },
      {
        ...finBase,
        id: 'q-adj-credit',
        kind: 'payment',
        subType: 'adjustment_credit',
        status: 'paid',
        title: 'تعدیل بستانکار غیرنقدی',
        amount: 1_500_000,
        dueDateKey: '1405-02-11',
        issueDateKey: '1405-02-11',
      },
      {
        ...finBase,
        id: 'q-adj-debit',
        kind: 'payment',
        subType: 'adjustment_debit',
        status: 'paid',
        title: 'تعدیل بدهکار دفتر کل',
        amount: 7_000_000,
        dueDateKey: '1405-02-09',
        issueDateKey: '1405-02-09',
      },
      {
        ...finBase,
        id: 'q-bounced-chk',
        kind: 'check',
        status: 'paid',
        sayadiStatus: 'bounced',
        title: 'چک برگشتی متناقض',
        amount: 3_000_000,
        dueDateKey: '1405-02-12',
        issueDateKey: '1405-02-01',
      },
    ];

    const tax = computeQuarterlyTaxReport({
      treatments: [],
      implants: [],
      labOrders: [],
      financials: finItems,
      staff: [],
      jy: 1405,
      quarter: 1,
    });
    assert.equal(tax.posCollected, 4_000_000, 'Quarterly tax POS must exclude adjustment_credit and adjustment_debit');
    assert.equal(tax.checkCollected, 0, 'Quarterly tax checkCollected must exclude bounced Sayadi check');

    const cf = computeClinicCashflowSummary({
      treatments: [],
      implants: [],
      labOrders: [],
      financials: finItems,
      staff: [],
      todayKey: '1405-02-12',
    });
    assert.equal(cf.totalCollected, 4_000_000, 'Realized cash strictly equals 4M');
    // Patient debt = 7M (adjustment_debit) - 4M (cash paid) - 1.5M (adjustment_credit) = 1.5M
    assert.equal(cf.totalPatientDebt, 1_500_000, 'Patient debt adds adjustment_debit and subtracts realized cash + adjustment_credit');
  });

  await test('MD-TC-FIN-09', 'Dedicated POS & owner-transfer ledger computes exact remaining POS balance and isolates pos_transfer from P&L, cashflow, cash-register, and tax', async () => {
    const posAcc: ClinicBankAccount = {
      id: 'pos-main',
      label: 'کارتخوان پذیرش (سامان)',
      bankName: 'سامان',
      kind: 'pos',
      terminalId: '991234',
      active: true,
    };
    const otherAcc: ClinicBankAccount = {
      id: 'bank-other',
      label: 'حساب بانک ملت',
      bankName: 'ملت',
      kind: 'bank_account',
      active: true,
    };
    const finBase = {
      patientId: 'p-pos',
      patientName: 'سارا محمدی',
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: '',
      bankName: 'سامان',
      checkNumber: '',
      checkHolderName: '',
      reminderDaysBefore: 0,
      notes: '',
    };
    const financials: FinancialItem[] = [
      {
        ...finBase,
        id: 'pos-in-1',
        kind: 'payment',
        status: 'paid',
        paymentMethod: 'pos',
        bankAccountId: posAcc.id,
        bankAccountName: posAcc.label,
        title: 'دریافت کارتخوان درمان',
        amount: 10_000_000,
        issueDateKey: '1405-03-01',
        dueDateKey: '1405-03-01',
        occurredTime: '10:30',
      },
      {
        ...finBase,
        id: 'pos-tr-1',
        kind: 'expense',
        subType: 'pos_transfer',
        status: 'paid',
        paymentMethod: 'transfer',
        bankAccountId: posAcc.id,
        bankAccountName: posAcc.label,
        transferToAccount: 'کارت شخصی ملت خودم',
        transferRef: 'TR-1001',
        patientName: 'کارت شخصی ملت خودم',
        title: 'انتقال از پوز به حساب شخصی',
        amount: 4_000_000,
        issueDateKey: '1405-03-02',
        dueDateKey: '1405-03-02',
        occurredTime: '14:00',
      },
      {
        ...finBase,
        id: 'pos-lab-exp',
        kind: 'expense',
        subType: 'lab_payment',
        expenseCategory: 'lab',
        vendorName: 'لابراتوار پارس',
        status: 'paid',
        paymentMethod: 'pos',
        bankAccountId: posAcc.id,
        bankAccountName: posAcc.label,
        patientName: 'لابراتوار پارس',
        title: 'پرداخت لابراتوار از پوز',
        amount: 1_500_000,
        issueDateKey: '1405-03-03',
        dueDateKey: '1405-03-03',
        occurredTime: '16:15',
      },
      {
        ...finBase,
        id: 'bank-transfer-in',
        kind: 'payment',
        status: 'paid',
        paymentMethod: 'transfer',
        bankAccountId: otherAcc.id,
        bankAccountName: otherAcc.label,
        title: 'کارت‌به‌کارت مستقیم به حساب ملت',
        amount: 3_000_000,
        issueDateKey: '1405-03-03',
        dueDateKey: '1405-03-03',
      },
    ];

    const posSummary = computePosLedgerSummary({
      accounts: [posAcc, otherAcc],
      treatments: [],
      implants: [],
      financials,
      accountFilterId: 'all',
      periodMode: 'all',
      dateKey: '1405-03-03',
      jy: 1405,
      jm: 3,
    });

    assert.equal(posSummary.totalPosInflowAllTime, 10_000_000, 'POS inflow must exclude bank-to-bank transfer into non-POS account');
    assert.equal(posSummary.totalTransferredOutAllTime, 4_000_000, 'Transferred out to owner account must equal 4M');
    assert.equal(posSummary.totalDirectExpensesAllTime, 1_500_000, 'Direct lab expense paid via POS must equal 1.5M');
    assert.equal(posSummary.remainingPosBalanceAllTime, 4_500_000, 'Remaining POS balance = 10M - 4M - 1.5M = 4.5M');
    assert.equal(posSummary.destinations.length, 1);
    assert.equal(posSummary.destinations[0].destinationAccount, 'کارت شخصی ملت خودم');
    assert.equal(posSummary.destinations[0].totalTransferred, 4_000_000);
    // entries are newest-first, so index 0 has runningBalance = 4.5M and index 2 (oldest) has 10M
    assert.equal(posSummary.entries.length, 3);
    assert.equal(posSummary.entries[0].runningBalance, 4_500_000);
    assert.equal(posSummary.entries[1].runningBalance, 6_000_000);
    assert.equal(posSummary.entries[2].runningBalance, 10_000_000);

    // Ensure pos_transfer does NOT inflate clinic expenses in Cashflow, Daily Register, P&L, or Tax
    const cf = computeClinicCashflowSummary({
      treatments: [],
      implants: [],
      labOrders: [],
      financials,
      staff: [],
      todayKey: '1405-03-02',
    });
    assert.equal(cf.totalExpenses, 1_500_000, 'Cashflow expenses must exclude pos_transfer (only 1.5M lab payment)');

    const regDay2 = computeDailyCashRegister({
      dateKey: '1405-03-02',
      treatments: [],
      implants: [],
      financials,
    });
    assert.equal(regDay2.allExpensesTotal, 0, 'Daily register on 1405-03-02 must ignore pos_transfer');

    const pnl = computeClinicPnLReport({
      periodMode: 'month',
      jy: 1405,
      jm: 3,
      jq: 1,
      periodLabel: 'خرداد ۱۴۰۵',
      treatments: [],
      implants: [],
      labOrders: [],
      financials,
      staff: [],
    });
    assert.equal(pnl.labCosts, 1_500_000);
    assert.equal(pnl.totalCosts, 1_500_000, 'P&L costs must strictly exclude internal pos_transfer');

    const tax = computeQuarterlyTaxReport({
      treatments: [],
      implants: [],
      labOrders: [],
      financials,
      staff: [],
      jy: 1405,
      quarter: 1,
    });
    assert.equal(tax.totalDeductibleCosts, 1_500_000, 'Quarterly tax deductible costs must exclude pos_transfer');
  });

  await test('MD-TC-FIN-10', 'Monthly doctor settlement matches subType doctor_payout and deducts dated payouts from remaining monthly share', async () => {
    const doc: StaffMember = {
      id: 'st-doc-settle',
      name: 'دکتر نیلوفر کریمی',
      role: 'doctor',
      phone: '09120001111',
      email: 'dr.niloofar@example.com',
      active: true,
      shareModel: 'percent',
      sharePercent: 50,
      fixedSurgeryFee: 0,
      permissions: [],
    };
    const treatments: Treatment[] = [
      {
        id: 't-doc-m1',
        patientId: 'p1',
        patientName: 'بیمار اول',
        doctorId: doc.id,
        doctorName: doc.name,
        toothPalmer: 'UR 6',
        serviceId: 's1',
        title: 'درمان ریشه',
        basePrice: 10_000_000,
        discount: 0,
        finalPrice: 10_000_000,
        paidAmount: 10_000_000,
        labCost: 2_000_000,
        dateKey: '1405-03-15',
        status: 'completed',
        priceLocked: true,
        notes: '',
      },
    ];
    const payouts: FinancialItem[] = [
      {
        id: 'dp-1',
        patientId: '',
        patientName: doc.name,
        doctorName: doc.name,
        staffMemberId: doc.id,
        payrollMonthKey: '1405/03',
        toothPalmer: '',
        kind: 'expense',
        subType: 'doctor_payout',
        expenseCategory: 'payroll',
        title: `تسویه ماهانه ${doc.name}`,
        amount: 2_500_000,
        issueDateKey: '1405-03-31',
        dueDateKey: '1405-03-31',
        status: 'paid',
        paymentMethod: 'transfer',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 0,
        notes: '',
      },
    ];

    const rows = computeDoctorSharesReport({
      staff: [doc],
      treatments,
      implants: [],
      labOrders: [],
      financials: payouts,
      scope: 'month',
      perfYear: 1405,
      perfMonth: 3,
    });
    assert.equal(rows.length, 1);
    // Gross 10M - Lab 2M = 8M net base -> 50% share = 4M; paid 2.5M -> remaining 1.5M
    assert.equal(rows[0].doctorShare, 4_000_000);
    assert.equal(rows[0].doctorPaidOut, 2_500_000);
    assert.equal(rows[0].remainingPayableToDoctor, 1_500_000);
  });

  await test('MD-TC-RAD-01', 'Classification & 2-day/1-day schedule: Implant -> CBCT+OPG, Healing -> New OPG (healing overrides implant)', () => {
    const implantApt = {
      patientId: 'p1',
      patientName: 'بیمار ایمپلنت',
      dateKey: '1405-04-12',
      reason: 'جراحی ایمپلنت',
      sessionStep: 'مرحله ۱ (جراحی کاشت فیکسچر)',
      notes: 'CBCT و OPG همراه بیاورد',
    };
    const healingWithImplantTextApt = {
      patientId: 'p2',
      patientName: 'بیمار هیلینگ',
      dateKey: '1405-04-11',
      reason: 'بستن هیلینگ ایمپلنت',
      sessionStep: 'مرحله ۲ ایمپلنت (بستن هیلینگ)',
      notes: '',
    };
    const postHealingImpressionApt = {
      patientId: 'p3',
      patientName: 'بیمار قالب‌گیری',
      dateKey: '1405-04-11',
      reason: 'قالب‌گیری',
      sessionStep: 'مرحله ۳ ایمپلنت (باز کردن هیلینگ و قالب‌گیری)',
      notes: '',
    };

    const impRes = detectAppointmentRadiographyRequirement(implantApt);
    const healRes = detectAppointmentRadiographyRequirement(healingWithImplantTextApt);
    assert.equal(impRes?.kind, 'cbct');
    assert.ok(impRes?.labelFa.includes('CBCT') && impRes?.labelFa.includes('OPG'));
    assert.equal(healRes?.kind, 'opg');
    assert.ok(healRes?.labelFa.includes('OPG جدید'));
    assert.equal(detectAppointmentRadiographyRequirement(postHealingImpressionApt), null);

    const schedule = computeRadiographyReminderSchedule('1405-04-12');
    assert.equal(schedule.twoDaysBeforeKey, '1405-04-10');
    assert.equal(schedule.oneDayBeforeKey, '1405-04-11');
  });

  await test('MD-TC-RAD-02', 'Radiography popup queue: 2-day/1-day trigger, confirmation, timed postponement & date-change reset', () => {
    const baseApts: Appointment[] = [
      {
        id: 'apt-cbct-2d',
        patientId: 'p1',
        patientName: 'بیمار دو روز مانده',
        patientPhone: '09121112233',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱',
        dateKey: '1405-04-12',
        time: '10:00',
        durationMin: 90,
        reason: 'جراحی ایمپلنت',
        status: 'scheduled',
        reminderDaysBefore: 2,
        notes: '',
      },
      {
        id: 'apt-opg-1d',
        patientId: 'p2',
        patientName: 'بیمار هیلینگ فردا',
        patientPhone: '09122223344',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱',
        dateKey: '1405-04-11',
        time: '11:30',
        durationMin: 30,
        reason: 'هیلینگ',
        status: 'confirmed',
        reminderDaysBefore: 2,
        notes: '',
      },
      {
        id: 'apt-cbct-3d',
        patientId: 'p3',
        patientName: 'بیمار سه روز مانده',
        patientPhone: '09123334455',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱',
        dateKey: '1405-04-13',
        time: '12:00',
        durationMin: 60,
        reason: 'جراحی ایمپلنت',
        status: 'scheduled',
        reminderDaysBefore: 2,
        notes: '',
      },
    ];

    // Today = 1405-04-10 -> apt-cbct-2d (daysLeft=2) & apt-opg-1d (daysLeft=1) must both appear; 3-day excluded
    const q1 = evaluateRadiographyReminderQueue({
      appointments: baseApts,
      implants: [],
      radiographyChecks: {},
      todayKey: '1405-04-10',
      nowTimeHHMM: '09:00',
    });
    assert.equal(q1.pendingPopupItems.length, 2);
    assert.equal(q1.pendingPopupItems[0].appointment.id, 'apt-opg-1d');
    assert.equal(q1.pendingPopupItems[0].requirement.kind, 'opg');
    assert.equal(q1.pendingPopupItems[1].appointment.id, 'apt-cbct-2d');
    assert.equal(q1.pendingPopupItems[1].requirement.kind, 'cbct');

    // Confirm apt-opg-1d and postpone apt-cbct-2d to 1405-04-10 15:00
    const checks: Record<string, ImplantRadiographyCheckRecord> = {
      'apt-opg-1d': {
        appointmentId: 'apt-opg-1d',
        appointmentDateKey: '1405-04-11',
        kind: 'opg',
        status: 'confirmed',
        confirmedAtKey: '1405-04-10',
      },
      'apt-cbct-2d': {
        appointmentId: 'apt-cbct-2d',
        appointmentDateKey: '1405-04-12',
        kind: 'cbct',
        status: 'postponed',
        nextFollowupDateKey: '1405-04-10',
        nextFollowupTime: '15:00',
      },
    };
    const q2Before15 = evaluateRadiographyReminderQueue({
      appointments: baseApts,
      implants: [],
      radiographyChecks: checks,
      todayKey: '1405-04-10',
      nowTimeHHMM: '14:30',
    });
    assert.equal(q2Before15.pendingPopupItems.length, 0);

    // Once clock reaches 15:00 on 1405-04-10, postponed reminder automatically pops back up
    const q3At15 = evaluateRadiographyReminderQueue({
      appointments: baseApts,
      implants: [],
      radiographyChecks: checks,
      todayKey: '1405-04-10',
      nowTimeHHMM: '15:00',
    });
    assert.equal(q3At15.pendingPopupItems.length, 1);
    assert.equal(q3At15.pendingPopupItems[0].appointment.id, 'apt-cbct-2d');

    // If confirmed appointment apt-opg-1d is rescheduled to 1405-04-12, confirmation resets cleanly
    const rescheduled = baseApts.map((a) =>
      a.id === 'apt-opg-1d' ? { ...a, dateKey: '1405-04-12' } : a
    );
    const q4AfterReschedule = evaluateRadiographyReminderQueue({
      appointments: rescheduled,
      implants: [],
      radiographyChecks: checks,
      todayKey: '1405-04-10',
      nowTimeHHMM: '14:30',
    });
    assert.equal(q4AfterReschedule.pendingPopupItems.length, 1);
    assert.equal(q4AfterReschedule.pendingPopupItems[0].appointment.id, 'apt-opg-1d');
  });

  await test('MD-TC-READINESS-01', 'Prosthetic readiness detects unreceived lab work, clears when received, and excludes impression visits', () => {
    const labs: LabCatalogItem[] = [
      {
        id: 'lab-1',
        name: 'لابراتوار پارس',
        type: 'fixed',
        phone: '02188776655',
        address: 'تهران',
        defaultTurnaroundDays: 5,
      },
    ];
    const patients: Patient[] = [
      {
        id: 'p-lab-1',
        fileNumber: '1101',
        fullName: 'مریم کاظمی',
        phone: '09121110001',
        nationalId: '0012345671',
        birthYear: '1368',
        medicalAlerts: 'ندارد',
        notes: '',
        createdByUid: 'u1',
      },
    ];
    const deliveryApt: Appointment = {
      id: 'apt-deliv',
      patientId: 'p-lab-1',
      patientName: 'مریم کاظمی',
      patientPhone: '09121110001',
      doctorName: 'دکتر مهدی امیری',
      unitName: 'یونیت زرد',
      dateKey: '1405-04-11',
      time: '11:00',
      durationMin: 45,
      reason: 'تحویل روکش زیرکونیا',
      status: 'confirmed',
      reminderDaysBefore: 1,
      notes: '',
    };
    const impressionApt: Appointment = {
      ...deliveryApt,
      id: 'apt-imp',
      dateKey: '1405-04-10',
      time: '09:30',
      reason: 'قالب‌گیری روکش',
    };

    const sentOrder: LabOrder = {
      id: 'lo-1',
      patientId: 'p-lab-1',
      patientName: 'مریم کاظمی',
      toothPalmer: 'UR6',
      doctorName: 'دکتر مهدی امیری',
      labName: 'لابراتوار پارس',
      labType: 'fixed',
      workType: 'روکش زیرکونیا',
      shade: 'A2',
      sendDateKey: '1405-04-05',
      dueDateKey: '1405-04-10',
      receivedDateKey: '',
      cost: 2_500_000,
      stage: 'sent',
      reminderDaysBefore: 1,
      notes: '',
    };

    const resPending = evaluateClinicVisitReadiness({
      appointments: [deliveryApt, impressionApt],
      patients,
      implants: [],
      labOrders: [sentOrder],
      labs,
      radiographyChecks: {},
      todayKey: '1405-04-10',
      horizonDays: 1,
    });

    const delivItem = resPending.items.find((i) => i.appointment.id === 'apt-deliv');
    const impItem = resPending.items.find((i) => i.appointment.id === 'apt-imp');
    assert.ok(delivItem, 'Expected delivery appointment in readiness items');
    assert.equal(delivItem.readinessLevel, 'blocked');
    const labBlocker = delivItem.blockers.find((b) => b.kind === 'lab_not_received');
    assert.ok(labBlocker, 'Expected lab_not_received blocker when stage is sent');
    assert.equal(labBlocker.labPhone, '02188776655');

    assert.ok(impItem, 'Expected impression appointment in readiness items');
    assert.equal(impItem.readinessLevel, 'ready', 'Impression visit must not block on lab delivery');
    assert.equal(impItem.blockers.some((b) => b.kind === 'lab_not_received'), false);

    const resReceived = evaluateClinicVisitReadiness({
      appointments: [deliveryApt],
      patients,
      implants: [],
      labOrders: [{ ...sentOrder, stage: 'received', receivedDateKey: '1405-04-10' }],
      labs,
      radiographyChecks: {},
      todayKey: '1405-04-10',
      horizonDays: 1,
    });
    assert.equal(resReceived.items[0].readinessLevel, 'ready');
    assert.ok(resReceived.items[0].labReadyNote?.includes('در مطب آماده تحویل است'));
  });

  await test('MD-TC-READINESS-02', 'Visit readiness prioritizes blocked > attention > ready and auto-appends CBCT/OPG SMS instructions only when unconfirmed', () => {
    const patients: Patient[] = [
      {
        id: 'p-r1',
        fileNumber: '1201',
        fullName: 'علیرضا رضایی',
        phone: '09120001111',
        nationalId: '0012345672',
        birthYear: '1360',
        medicalAlerts: 'مصرف وارفارین',
        medicalChecklist: { bloodThinners: true },
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-r2',
        fileNumber: '1202',
        fullName: 'زهرا محمدی',
        phone: '09120002222',
        nationalId: '0012345673',
        birthYear: '1372',
        medicalAlerts: 'ندارد',
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-r3',
        fileNumber: '1203',
        fullName: 'سهراب نوری',
        phone: '09120003333',
        nationalId: '0012345674',
        birthYear: '1365',
        medicalAlerts: 'ندارد',
        notes: '',
        createdByUid: 'u1',
      },
    ];
    const aptReady: Appointment = {
      id: 'a-ready',
      patientId: 'p-r3',
      patientName: 'سهراب نوری',
      patientPhone: '09120003333',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت آبی',
      dateKey: '1405-04-10',
      time: '09:00',
      durationMin: 30,
      reason: 'بستن هیلینگ',
      status: 'confirmed',
      reminderDaysBefore: 2,
      notes: '',
    };
    const aptAttention: Appointment = {
      id: 'a-attn',
      patientId: 'p-r2',
      patientName: 'زهرا محمدی',
      patientPhone: '09120002222',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت زرد',
      dateKey: '1405-04-11',
      time: '10:00',
      durationMin: 30,
      reason: 'ترمیم کامپوزیت',
      status: 'scheduled',
      reminderDaysBefore: 1,
      notes: '',
    };
    const aptBlocked: Appointment = {
      id: 'a-blk',
      patientId: 'p-r1',
      patientName: 'علیرضا رضایی',
      patientPhone: '09120001111',
      doctorName: 'دکتر امیری',
      unitName: 'یونیت آبی',
      dateKey: '1405-04-11',
      time: '11:30',
      durationMin: 60,
      reason: 'جراحی ایمپلنت',
      status: 'confirmed',
      reminderDaysBefore: 2,
      notes: '',
    };
    const checks: Record<string, ImplantRadiographyCheckRecord> = {
      'a-ready': {
        appointmentId: 'a-ready',
        appointmentDateKey: '1405-04-10',
        kind: 'opg',
        status: 'confirmed',
      },
    };

    const summary = evaluateClinicVisitReadiness({
      appointments: [aptReady, aptAttention, aptBlocked],
      patients,
      implants: [],
      labOrders: [],
      labs: [],
      radiographyChecks: checks,
      todayKey: '1405-04-10',
      horizonDays: 1,
      getPatientDebtInfo: (pid) => ({ totalDebt: pid === 'p-r2' ? 1_500_000 : 0 }),
    });

    assert.equal(summary.blockedCount, 1);
    assert.equal(summary.attentionCount, 1);
    assert.equal(summary.readyCount, 1);
    assert.deepEqual(
      summary.items.map((i) => i.appointment.id),
      ['a-blk', 'a-attn', 'a-ready']
    );
    assert.ok(summary.items[0].blockers.some((b) => b.kind === 'radiography_cbct'));
    assert.ok(summary.items[0].blockers.some((b) => b.kind === 'medical_alert'));
    assert.equal(summary.items[1].debtAmount, 1_500_000);

    const smsBase = 'سلام علیرضا عزیز، نوبت فردا ساعت ۱۱:۳۰ در کلینیک.';
    const cbctSms = appendRadiographyNoticeToSmsBody(smsBase, 'cbct', false);
    assert.ok(cbctSms.includes('CBCT') && cbctSms.includes('OPG'));
    assert.equal(appendRadiographyNoticeToSmsBody(cbctSms, 'cbct', false), cbctSms);
    const opgSms = appendRadiographyNoticeToSmsBody(smsBase, 'opg', false);
    assert.ok(opgSms.includes('OPG جدید'));
    assert.equal(appendRadiographyNoticeToSmsBody(opgSms, 'opg', false), opgSms);
    assert.equal(appendRadiographyNoticeToSmsBody(smsBase, 'opg', true), smsBase);
  });

  await test('MD-TC-CONTINUITY-01', 'Incomplete treatment and 6-month recall follow-ups consolidate per patient, rank in-progress first, and exclude booked/archived patients', () => {
    const patients: Patient[] = [
      {
        id: 'p-c1',
        fileNumber: '1301',
        fullName: 'حسین رضایی',
        phone: '09121110001',
        nationalId: '0011223344',
        birthYear: '1366',
        medicalAlerts: 'ندارد',
        recallDateKey: '1405-04-08',
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-c2',
        fileNumber: '1302',
        fullName: 'مریم کاظمی',
        phone: '09121110002',
        nationalId: '0011223345',
        birthYear: '1374',
        medicalAlerts: 'ندارد',
        recallDateKey: '1405-04-15',
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-c3',
        fileNumber: '1303',
        fullName: 'سارا احمدی',
        phone: '09121110003',
        nationalId: '0011223346',
        birthYear: '1370',
        medicalAlerts: 'ندارد',
        recallDateKey: '1405-04-11',
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-c4',
        fileNumber: '1304',
        fullName: 'آرش بایگانی',
        phone: '09121110004',
        nationalId: '0011223347',
        birthYear: '1362',
        medicalAlerts: 'ندارد',
        recallDateKey: '1405-04-01',
        archivedAt: '1405-03-20',
        notes: '',
        createdByUid: 'u1',
      },
    ];

    const treatments: Treatment[] = [
      {
        id: 't-c1-a',
        patientId: 'p-c1',
        patientName: 'حسین رضایی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'UR6',
        serviceId: 'srv-1',
        title: 'عصب‌کشی مولر اول',
        basePrice: 5_000_000,
        discount: 0,
        finalPrice: 5_000_000,
        paidAmount: 2_000_000,
        labCost: 0,
        dateKey: '1405-04-05',
        status: 'in_progress',
        priceLocked: true,
        notes: '',
      },
      {
        id: 't-c1-b',
        patientId: 'p-c1',
        patientName: 'حسین رضایی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'UR5',
        serviceId: 'srv-2',
        title: 'ترمیم کامپوزیت',
        basePrice: 2_500_000,
        discount: 0,
        finalPrice: 2_500_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-04-01',
        status: 'planned',
        priceLocked: false,
        notes: '',
      },
      {
        id: 't-c2',
        patientId: 'p-c2',
        patientName: 'مریم کاظمی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'LL6',
        serviceId: 'srv-3',
        title: 'روکش زیرکونیا',
        basePrice: 6_000_000,
        discount: 0,
        finalPrice: 6_000_000,
        paidAmount: 1_000_000,
        labCost: 0,
        dateKey: '1405-03-10',
        status: 'planned',
        priceLocked: false,
        notes: '',
      },
      {
        id: 't-c3-booked',
        patientId: 'p-c3',
        patientName: 'سارا احمدی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'UL4',
        serviceId: 'srv-4',
        title: 'ادامه اندو',
        basePrice: 4_000_000,
        discount: 0,
        finalPrice: 4_000_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-04-01',
        status: 'in_progress',
        priceLocked: false,
        notes: '',
      },
      {
        id: 't-c4-archived',
        patientId: 'p-c4',
        patientName: 'آرش بایگانی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'LR6',
        serviceId: 'srv-5',
        title: 'طرح بایگانی',
        basePrice: 3_000_000,
        discount: 0,
        finalPrice: 3_000_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-03-01',
        status: 'planned',
        priceLocked: false,
        notes: '',
      },
    ];

    const appointments: Appointment[] = [
      {
        id: 'a-c3-upcoming',
        patientId: 'p-c3',
        patientName: 'سارا احمدی',
        patientPhone: '09121110003',
        doctorName: 'دکتر امیری',
        unitName: 'یونیت آبی',
        dateKey: '1405-04-12',
        time: '10:00',
        durationMin: 30,
        reason: 'ادامه عصب‌کشی',
        status: 'confirmed',
        reminderDaysBefore: 1,
        notes: '',
      },
    ];

    const followups = evaluateIncompleteTreatmentFollowups({
      treatments,
      appointments,
      patients,
      todayKey: '1405-04-10',
    });

    assert.equal(followups.length, 2);
    assert.equal(followups[0].patientId, 'p-c1');
    assert.equal(followups[0].hasInProgressWork, true);
    assert.equal(followups[0].treatmentsCount, 2);
    assert.ok(followups[0].teethSummary.includes('UR6') && followups[0].teethSummary.includes('UR5'));
    assert.equal(followups[0].totalEstimatedPrice, 7_500_000);
    assert.equal(followups[0].totalPaidAmount, 2_000_000);
    assert.equal(followups[1].patientId, 'p-c2');
    assert.equal(followups[1].hasInProgressWork, false);

    const recalls = evaluateRecallDueFollowups({
      patients,
      appointments,
      todayKey: '1405-04-10',
      lookaheadDays: 7,
    });

    // p-c3 has upcoming appointment, p-c4 is archived -> p-c1 (overdue -2d) then p-c2 (+5d)
    assert.equal(recalls.length, 2);
    assert.equal(recalls[0].patient.id, 'p-c1');
    assert.equal(recalls[0].daysDelta, -2);
    assert.equal(recalls[1].patient.id, 'p-c2');
    assert.equal(recalls[1].daysDelta, 5);
  });

  await test('MD-TC-CONTINUITY-02', 'Implant next-stage mapping and post-visit continuation suggestions enforce Persian clinical sequence', () => {
    const baseImplant: ImplantCase = {
      id: 'imp-cont-1',
      patientId: 'p-1',
      patientName: 'رضا کریمی',
      toothPalmer: 'UR6',
      doctorName: 'دکتر امیری',
      brand: 'Straumann',
      surgeryDateKey: '1405-04-12',
      healingDateKey: '1405-07-10',
      impressionDateKey: '1405-07-24',
      labOrderDateKey: '1405-07-25',
      deliveryDateKey: '1405-08-01',
      stage: 'planned',
      reminderDaysBefore: 2,
      notes: '',
    };

    const plannedPlan = resolveImplantNextStagePlan({ ...baseImplant, stage: 'planned' });
    assert.ok(plannedPlan);
    assert.equal(plannedPlan.targetStage, 'surgery');
    assert.equal(plannedPlan.dateKey, '1405-04-12');
    assert.equal(plannedPlan.radiographyKind, 'cbct');

    const osseoPlan = resolveImplantNextStagePlan({ ...baseImplant, stage: 'osseointegration' });
    assert.ok(osseoPlan);
    assert.equal(osseoPlan.targetStage, 'healing');
    assert.equal(osseoPlan.dateKey, '1405-07-10');
    assert.equal(osseoPlan.radiographyKind, 'opg');

    const healingPlan = resolveImplantNextStagePlan({ ...baseImplant, stage: 'healing' });
    assert.ok(healingPlan);
    assert.equal(healingPlan.targetStage, 'impression');
    assert.equal(healingPlan.dateKey, '1405-07-24');
    assert.equal(healingPlan.radiographyKind, undefined);

    const labPlan = resolveImplantNextStagePlan({ ...baseImplant, stage: 'lab' });
    assert.ok(labPlan);
    assert.equal(labPlan.targetStage, 'delivered');
    assert.equal(labPlan.dateKey, '1405-08-01');

    assert.equal(resolveImplantNextStagePlan({ ...baseImplant, stage: 'delivered' }), null);

    const sImplant = suggestPostVisitNextSession({ reason: 'کاشت ایمپلنت فک پایین', notes: '' });
    assert.equal(sImplant.daysAhead, 90);
    assert.equal(sImplant.isLabRelated, false);
    assert.ok(sImplant.title.includes('هیلینگ'));

    const sHealing = suggestPostVisitNextSession({ reason: 'بستن هیلینگ ایمپلنت', notes: '' });
    assert.equal(sHealing.daysAhead, 14);
    assert.equal(sHealing.isLabRelated, true);
    assert.ok(sHealing.title.includes('قالب'));

    const sImpression = suggestPostVisitNextSession({ reason: 'قالب‌گیری روکش زیرکونیا', notes: '' });
    assert.equal(sImpression.daysAhead, 7);
    assert.equal(sImpression.isLabRelated, true);

    const sEndo = suggestPostVisitNextSession({ reason: 'عصب‌کشی مولر', notes: '' });
    assert.equal(sEndo.daysAhead, 7);
    assert.equal(sEndo.isLabRelated, false);
  });

  await test('MD-TC-CONTINUITY-03', 'Post-Op 24h surgical call & same-day care queue prioritizes 24h calls, excludes logged markers, and builds Iranian care SMS', () => {
    const patients: Patient[] = [
      {
        id: 'p-po1',
        fileNumber: '1401',
        fullName: 'امیرحسین مرادی',
        phone: '09123334401',
        nationalId: '0011223351',
        birthYear: '1368',
        medicalAlerts: 'ندارد',
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-po2',
        fileNumber: '1402',
        fullName: 'فاطمه جلالی',
        phone: '09123334402',
        nationalId: '0011223352',
        birthYear: '1371',
        medicalAlerts: 'ندارد',
        notes: '',
        createdByUid: 'u1',
      },
      {
        id: 'p-po3',
        fileNumber: '1403',
        fullName: 'کامران سعیدی',
        phone: '09123334403',
        nationalId: '0011223353',
        birthYear: '1364',
        medicalAlerts: 'ندارد',
        notes: '',
        createdByUid: 'u1',
      },
    ];

    const treatments: Treatment[] = [
      {
        id: 't-po-imp-yesterday',
        patientId: 'p-po1',
        patientName: 'امیرحسین مرادی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'LR6',
        serviceId: 'srv-imp',
        title: 'جراحی کاشت ایمپلنت و پیوند استخوان',
        basePrice: 12_000_000,
        discount: 0,
        finalPrice: 12_000_000,
        paidAmount: 12_000_000,
        labCost: 0,
        dateKey: '1405-04-09',
        status: 'completed',
        priceLocked: true,
        notes: '',
      },
      {
        id: 't-po-endo-today',
        patientId: 'p-po2',
        patientName: 'فاطمه جلالی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'UR5',
        serviceId: 'srv-endo',
        title: 'عصب‌کشی دو کاناله',
        basePrice: 4_500_000,
        discount: 0,
        finalPrice: 4_500_000,
        paidAmount: 4_500_000,
        labCost: 0,
        dateKey: '1405-04-10',
        status: 'completed',
        priceLocked: true,
        notes: '',
      },
      {
        id: 't-po-endo-yesterday',
        patientId: 'p-po3',
        patientName: 'کامران سعیدی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'UL4',
        serviceId: 'srv-endo',
        title: 'عصب‌کشی تک کاناله',
        basePrice: 3_500_000,
        discount: 0,
        finalPrice: 3_500_000,
        paidAmount: 3_500_000,
        labCost: 0,
        dateKey: '1405-04-09',
        status: 'completed',
        priceLocked: true,
        notes: '',
      },
      {
        id: 't-po-ext-done',
        patientId: 'p-po3',
        patientName: 'کامران سعیدی',
        doctorId: 'd1',
        doctorName: 'دکتر امیری',
        toothPalmer: 'LL8',
        serviceId: 'srv-ext',
        title: 'جراحی دندان عقل نهفته',
        basePrice: 3_000_000,
        discount: 0,
        finalPrice: 3_000_000,
        paidAmount: 3_000_000,
        labCost: 0,
        dateKey: '1405-04-09',
        status: 'completed',
        priceLocked: true,
        notes: '',
      },
    ];

    const customReminders: CustomReminder[] = [
      {
        id: 'cr-po-logged',
        title: 'پیگیری ۲۴ ساعته: کامران سعیدی',
        dueDateKey: '1405-04-10',
        category: 'appointment',
        priority: 'high',
        done: true,
        notes: '[AP-POSTOP-t-po-ext-done] تماس گرفته شد',
      },
    ];

    const queue = evaluatePostOpFollowups({
      treatments,
      patients,
      customReminders,
      todayKey: '1405-04-10',
      clinicName: 'کلینیک مینادنتال',
      clinicPhone: '02188001122',
    });

    // t-po-endo-yesterday excluded (non-surgical > 0 days), t-po-ext-done excluded (marker logged)
    assert.equal(queue.length, 2);
    assert.equal(queue[0].treatmentId, 't-po-imp-yesterday');
    assert.equal(queue[0].isCallDueNow, true);
    assert.equal(queue[0].needs24hCall, true);
    assert.ok(queue[0].smsBody.includes('کمپرس سرد'));
    assert.ok(queue[0].smsBody.includes('02188001122'));

    assert.equal(queue[1].treatmentId, 't-po-endo-today');
    assert.equal(queue[1].isCallDueNow, false);
    assert.equal(queue[1].kind, 'endo');
  });

  await test('MD-TC-CONTEXT-01', 'ClinicalContextMemory: smart lab auto-detection, next-step inference, and cross-module continuity', async () => {
    const postReq = detectTreatmentLabRequirement('پست و کور ریختگی', 0);
    assert.equal(postReq.requiresLab, true);
    assert.equal(postReq.labType, 'fixed');
    assert.equal(postReq.workType, 'پست و کور ریختگی');

    const crownReq = detectTreatmentLabRequirement('روکش زیرکونیا کامل', 0);
    assert.equal(crownReq.requiresLab, true);
    assert.equal(crownReq.labType, 'fixed');
    assert.equal(crownReq.workType, 'روکش تکی');

    const flipperReq = detectTreatmentLabRequirement('پروتز فلیپر قدامی', 0);
    assert.equal(flipperReq.requiresLab, true);
    assert.equal(flipperReq.labType, 'mobile');

    const endoReq = detectTreatmentLabRequirement('عصب‌کشی دو کاناله', 0);
    assert.equal(endoReq.requiresLab, false);

    const fillingReq = detectTreatmentLabRequirement('ترمیم کامپوزیت دندان خلفی', 0);
    assert.equal(fillingReq.requiresLab, false);

    const nextAfterEndo = suggestNextClinicalProcedure('عصب‌کشی تک کاناله');
    assert.ok(nextAfterEndo);
    assert.equal(nextAfterEndo.presetShortLabel, 'پست و کور');

    const nextAfterPost = suggestNextClinicalProcedure('پست و کور ریختگی');
    assert.ok(nextAfterPost);
    assert.equal(nextAfterPost.presetShortLabel, 'روکش Z');

    // Mock browser window.localStorage for pure node test verification
    const storeMap = new Map<string, string>();
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storeMap.set(k, v);
        },
      },
    };
    try {
      saveActiveClinicalContext({
        patientId: 'pat-ctx-1',
        patientName: 'مریم رضایی',
        toothPalmer: 'UR1',
        doctorName: 'دکتر امیری',
        treatmentId: 'trt-ctx-1',
        treatmentTitle: 'عصب‌کشی تک کاناله',
        treatmentFee: 4_500_000,
        paidAmount: 1_500_000,
        remainingAmount: 3_000_000,
        dateKey: '1405-04-10',
      });
      const ctxById = getActiveClinicalContextForPatient('pat-ctx-1');
      assert.ok(ctxById);
      assert.equal(ctxById.toothPalmer, 'UR1');
      assert.equal(ctxById.doctorName, 'دکتر امیری');
      assert.equal(ctxById.remainingAmount, 3_000_000);

      // Merge partial lab context without losing toothPalmer / doctorName / patientName
      saveActiveClinicalContext({
        patientId: 'pat-ctx-1',
        patientName: 'مریم رضایی',
        requiresLab: true,
        labWorkType: 'پست و کور ریختگی',
        labOrderId: 'lab-ctx-1',
      });
      const latest = getLatestActiveClinicalContext();
      assert.ok(latest);
      assert.equal(latest.toothPalmer, 'UR1');
      assert.equal(latest.doctorName, 'دکتر امیری');
      assert.equal(latest.labOrderId, 'lab-ctx-1');
      assert.equal(latest.labWorkType, 'پست و کور ریختگی');
    } finally {
      if (prevWin === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWin;
      }
    }
  });

  await test('MD-TC-UX-01', 'Transactional batch save rolls back created records in reverse order and reports partial rollback failures', async () => {
    // 1. Happy path preserves creation order
    const okSaved = await executeBatchWithRollback(
      ['step-1', 'step-2', 'step-3'],
      async (item, i) => `${item}:${i}`,
      async () => {
        throw new Error('rollback must not run on full success');
      }
    );
    assert.deepEqual(okSaved, ['step-1:0', 'step-2:1', 'step-3:2']);

    // 2. Mid-batch failure rolls back in strict LIFO reverse order
    const rolledBack: string[] = [];
    await assert.rejects(
      () =>
        executeBatchWithRollback(
          ['a', 'b', 'c', 'd'],
          async (item) => {
            if (item === 'c') throw new Error('network boom on c');
            return `created-${item}`;
          },
          async (created) => {
            rolledBack.push(created);
          }
        ),
      /network boom on c/
    );
    assert.deepEqual(rolledBack, ['created-b', 'created-a']);

    // 3. Rollback failure is surfaced via rollbackFailedCount & createdCount metadata
    let caughtErr: (Error & { rollbackFailedCount?: number; createdCount?: number }) | null = null;
    try {
      await executeBatchWithRollback(
        ['x', 'y', 'z'],
        async (item) => {
          if (item === 'z') throw new Error('save boom on z');
          return `id-${item}`;
        },
        async (created) => {
          if (created === 'id-y') throw new Error('rollback boom on y');
        }
      );
    } catch (err) {
      caughtErr = err as Error & { rollbackFailedCount?: number; createdCount?: number };
    }
    assert.ok(caughtErr);
    assert.equal(caughtErr.message, 'save boom on z');
    assert.equal(caughtErr.createdCount, 2);
    assert.equal(caughtErr.rollbackFailedCount, 1);
  });

  await test('MD-TC-UX-02', 'Appointment cancel/no-show reason parser and frequency summary handle standard, custom-note, and legacy records', async () => {
    assert.equal(parseAppointmentStatusReason('confirmed', 'لغو شده: تست'), null);
    assert.deepEqual(
      parseAppointmentStatusReason('cancelled', 'یادداشت قبلی · لغو شده: بیمار انصراف داد - بعداً تماس'),
      { kind: 'cancelled', reason: 'بیمار انصراف داد' }
    );
    assert.deepEqual(
      parseAppointmentStatusReason('no_show', 'عدم مراجعه: عدم پاسخ تماس · دو بار زنگ زده شد'),
      { kind: 'no_show', reason: 'عدم پاسخ تماس' }
    );
    assert.deepEqual(
      parseAppointmentStatusReason('cancelled', 'بدون پیشوند استاندارد'),
      { kind: 'cancelled', reason: 'ثبت‌نشده' }
    );
    assert.deepEqual(parseAppointmentStatusReason('no_show', null), {
      kind: 'no_show',
      reason: 'ثبت‌نشده',
    });

    const summary = summarizeCancelReasons([
      { status: 'confirmed', notes: 'عادی' },
      { status: 'cancelled', notes: 'لغو شده: سفر' },
      { status: 'cancelled', notes: 'لغو شده: سفر - برگشت هفته بعد' },
      { status: 'no_show', notes: 'عدم مراجعه: عدم پاسخ تماس' },
      { status: 'no_show', notes: 'عدم مراجعه: سفر' },
      { status: 'cancelled', notes: '' },
    ]);
    assert.equal(summary.total, 5);
    assert.equal(summary.cancelledCount, 3);
    assert.equal(summary.noShowCount, 2);
    assert.equal(summary.byReason[0].reason, 'سفر');
    assert.equal(summary.byReason[0].count, 3);
    assert.equal(summary.byReason.find((r) => r.reason === 'عدم پاسخ تماس')?.count, 1);
    assert.equal(summary.byReason.find((r) => r.reason === 'ثبت‌نشده')?.count, 1);
  });

  await test('MD-TC-UX-03', 'Prescription history enforces per-patient isolation, newest-first order, 50-item cap, malformed JSON resilience, and focus trap wrap math', async () => {
    const storeMap = new Map<string, string>();
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storeMap.set(k, v);
        },
      },
    };
    try {
      // Malformed JSON resilience
      storeMap.set('mina_rx_history_v1_pat-corrupt', '{not-json');
      assert.deepEqual(readPrescriptionHistory('pat-corrupt'), []);

      // Append 55 records for patient A, 1 for patient B
      for (let i = 1; i <= 55; i += 1) {
        appendPrescriptionHistory('pat-a', {
          id: `rx-${i}`,
          slipNumber: `RX-${i}`,
          kind: 'prescription',
          dateKey: '1405-04-10',
          doctorName: 'دکتر امیری',
          drugs: [{ drugName: `دارو ${i}`, quantity: '۱۰', instructions: 'هر ۸ ساعت' }],
          radiographyOrders: [],
          createdAtIso: `2026-07-01T10:${String(i % 60).padStart(2, '0')}:00.000Z`,
        });
      }
      appendPrescriptionHistory('pat-b', {
        id: 'rx-b-1',
        slipNumber: 'RX-B1',
        kind: 'certificate',
        dateKey: '1405-04-10',
        doctorName: 'دکتر کریمی',
        drugs: [],
        radiographyOrders: [],
        createdAtIso: '2026-07-01T12:00:00.000Z',
      });

      const listA = readPrescriptionHistory('pat-a');
      const listB = readPrescriptionHistory('pat-b');
      assert.equal(listA.length, 50, 'Prescription history must cap at 50 items');
      assert.equal(listA[0].id, 'rx-55', 'Newest record must appear first');
      assert.equal(listA[49].id, 'rx-6', 'Oldest 5 records must be evicted');
      assert.equal(listB.length, 1, 'Patient histories must be strictly isolated');
      assert.equal(listB[0].id, 'rx-b-1');
    } finally {
      if (prevWin === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWin;
      }
    }

    // Focus trap index math (Tab / Shift+Tab wrap & empty list)
    assert.equal(getNextFocusIndex(0, 0, false), -1);
    assert.equal(getNextFocusIndex(-1, 3, false), 0);
    assert.equal(getNextFocusIndex(0, 3, false), 1);
    assert.equal(getNextFocusIndex(2, 3, false), 0);
    assert.equal(getNextFocusIndex(0, 3, true), 2);
    assert.equal(getNextFocusIndex(2, 3, true), 1);
    assert.equal(getNextFocusIndex(-1, 3, true), 2);
  });

  await test('MD-TC-UX-04', 'securePrefixedId produces collision-free CSPRNG-backed prefixed IDs across 500 consecutive calls', async () => {
    const seen = new Set<string>();
    const pattern = /^vp-[0-9a-z]+-[0-9a-z]{10}$/;
    for (let i = 0; i < 500; i += 1) {
      const id = securePrefixedId('vp', 10);
      assert.match(id, pattern);
      assert.equal(seen.has(id), false, `Duplicate ID generated: ${id}`);
      seen.add(id);
    }
    assert.equal(seen.size, 500);
  });

  await test('MD-TC-SYNC-01', 'Cross-device sync merge helpers preserve newest Rx entries, union today SMS logs across devices, reset on new day, and merge color tags & implant overrides', async () => {
    const mergedRx = mergePrescriptionHistories(
      {
        'p-1': [
          {
            id: 'rx-shared',
            slipNumber: 'RX-1',
            kind: 'prescription',
            dateKey: '1405-04-10',
            doctorName: 'دکتر الف',
            drugs: [{ drugName: 'آموکسی‌سیلین', quantity: '۲۰', instructions: 'هر ۸ ساعت' }],
            radiographyOrders: [],
            createdAtIso: '2026-07-01T10:00:00.000Z',
          },
          {
            id: 'rx-local-new',
            slipNumber: 'RX-2',
            kind: 'certificate',
            dateKey: '1405-04-11',
            doctorName: 'دکتر الف',
            drugs: [],
            radiographyOrders: [],
            createdAtIso: '2026-07-02T09:00:00.000Z',
          },
        ],
      },
      {
        'p-1': [
          {
            id: 'rx-shared',
            slipNumber: 'RX-1',
            kind: 'prescription',
            dateKey: '1405-04-10',
            doctorName: 'دکتر الف',
            drugs: [{ drugName: 'آموکسی‌سیلین', quantity: '۲۰', instructions: 'هر ۸ ساعت' }],
            radiographyOrders: [],
            createdAtIso: '2026-07-01T10:00:00.000Z',
          },
          {
            id: 'rx-cloud-mid',
            slipNumber: 'RX-3',
            kind: 'radiography',
            dateKey: '1405-04-10',
            doctorName: 'دکتر ب',
            drugs: [],
            radiographyOrders: ['OPG'],
            createdAtIso: '2026-07-01T14:00:00.000Z',
          },
        ],
      }
    );
    assert.deepEqual(
      mergedRx['p-1'].map((x) => x.id),
      ['rx-local-new', 'rx-cloud-mid', 'rx-shared']
    );

    const tags = mergeRecordColorTags(
      { 'rec-1': 'blue', 'rec-2': 'green' },
      { 'rec-1': 'rose', 'rec-2': 'none', 'rec-3': 'amber' }
    );
    assert.deepEqual(tags, { 'rec-1': 'rose', 'rec-3': 'amber' });

    const smsUnion = mergeSentReminderIds(
      '1405-04-10',
      { dateKey: '1405-04-10', ids: ['rem-a', 'rem-b'] },
      { dateKey: '1405-04-10', ids: ['rem-b', 'rem-c'] }
    );
    assert.deepEqual(smsUnion.ids.sort(), ['rem-a', 'rem-b', 'rem-c']);

    const smsNextDay = mergeSentReminderIds(
      '1405-04-11',
      { dateKey: '1405-04-10', ids: ['rem-old'] },
      { dateKey: '1405-04-11', ids: ['rem-new'] }
    );
    assert.deepEqual(smsNextDay, { dateKey: '1405-04-11', ids: ['rem-new'] });

    const overrides = mergeImplantAdjunctOverrides(
      { 'adj-bone': { defaultPatientFee: 5_000_000 }, 'adj-mem': { defaultPatientFee: 3_000_000 } },
      { 'adj-bone': { defaultPatientFee: 6_200_000, defaultLabCost: 0 } }
    );
    assert.equal(overrides['adj-bone'].defaultPatientFee, 6_200_000);
    assert.equal(overrides['adj-mem'].defaultPatientFee, 3_000_000);
  });

  await test('MD-TC-PORTAL-01', 'Patient intake draft survives simulated reload, tolerates corrupt JSON, clears on submit, and copyTextSafely handles blocked clipboard gracefully', async () => {
    const storeMap = new Map<string, string>();
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storeMap.set(k, v);
        },
        removeItem: (k: string) => {
          storeMap.delete(k);
        },
      },
    };
    try {
      storeMap.set('mina_intake_draft_v1_tok-bad', '{corrupt');
      assert.equal(readIntakePortalDraft('tok-bad'), null);

      saveIntakePortalDraft('tok-human-1', {
        fullName: 'سارا محمدی',
        phone: '09121234567',
        idType: 'iranian',
        nationalId: '0012345679',
        gender: 'female',
        birthYear: '1372',
        secondaryPhone: '',
        address: 'تهران',
        baseInsurer: 'تامین اجتماعی',
        supplementaryInsurer: 'آسیا',
        policyNumber: '9988',
        checklist: { hypertension: true },
        allergiesText: 'پنی‌سیلین',
        medications: 'لوزارتان',
        chiefComplaint: 'درد آسیاب بالا',
        savedAtIso: '2026-07-01T10:00:00.000Z',
      });
      const restored = readIntakePortalDraft('tok-human-1');
      assert.ok(restored);
      assert.equal(restored.fullName, 'سارا محمدی');
      assert.equal(restored.allergiesText, 'پنی‌سیلین');
      assert.equal(restored.checklist.hypertension, true);

      clearIntakePortalDraft('tok-human-1');
      assert.equal(readIntakePortalDraft('tok-human-1'), null);
    } finally {
      if (prevWin === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWin;
      }
    }

    assert.equal(await copyTextSafely(''), false);
    assert.equal(await copyTextSafely('https://minadental.local/book'), false);
  });

  await test('MD-TC-INV-01', 'Inventory rollback reports explicit manual reconciliation warning on double failure, and source scan finds zero silent rollbacks or Math.random backup IDs', async () => {
    const cleanOutcome = await rollbackInventoryWriteWithAlert(async () => {});
    assert.equal(cleanOutcome.rollbackFailed, false);
    assert.ok(cleanOutcome.userMessage.includes('برگردانده شد'));

    const doubleFailOutcome = await rollbackInventoryWriteWithAlert(async () => {
      throw new Error('rollback DB down');
    });
    assert.equal(doubleFailOutcome.rollbackFailed, true);
    assert.ok(doubleFailOutcome.userMessage.includes('تطبیق دهید'));

    const invSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/InventoryMessagesMarketingAI.tsx'),
      'utf8'
    );
    assert.equal(
      invSrc.includes('.catch(() => undefined)'),
      false,
      'Inventory rollback must never silently swallow rollback failure'
    );

    const ctxSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/context/ClinicContext.tsx'),
      'utf8'
    );
    assert.equal(
      ctxSrc.includes('Math.random()'),
      false,
      'ClinicContext must use securePrefixedId instead of Math.random()'
    );
  });

  await test('MD-TC-HTTP-09', 'Live PostgreSQL Rx history persistence survives reload, deduplicates repeated IDs, and preserves securityLock/other prefs untouched', async () => {
    const beforeRows = await db
      .select({ reminderPrefsJson: clinics.reminderPrefsJson })
      .from(clinics)
      .limit(1);
    const originalJson = beforeRows[0]?.reminderPrefsJson ?? '{}';
    const testPatId = '__audit_rx_pat__';
    try {
      const saved1 = await appendPatientRxHistorySql({
        patientId: testPatId,
        entry: {
          id: 'rxh-audit-1',
          slipNumber: 'RX-AUD1',
          kind: 'prescription',
          dateKey: '1405-04-10',
          doctorName: 'دکتر تستی',
          drugs: [{ drugName: 'ایبوپروفن', quantity: '۱۰', instructions: 'هر ۶ ساعت' }],
          radiographyOrders: [],
          createdAtIso: '2026-07-01T10:00:00.000Z',
        },
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.equal(saved1.length, 1);

      // Re-appending same ID must deduplicate idempotently
      const savedDup = await appendPatientRxHistorySql({
        patientId: testPatId,
        entry: {
          id: 'rxh-audit-1',
          slipNumber: 'RX-AUD1',
          kind: 'prescription',
          dateKey: '1405-04-10',
          doctorName: 'دکتر تستی',
          drugs: [{ drugName: 'ایبوپروفن', quantity: '۱۰', instructions: 'هر ۶ ساعت' }],
          radiographyOrders: [],
          createdAtIso: '2026-07-01T10:00:00.000Z',
        },
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.equal(savedDup.length, 1);

      const loaded = await listPatientRxHistorySql(testPatId);
      assert.equal(loaded.length, 1);
      assert.equal(String(loaded[0].slipNumber), 'RX-AUD1');

      // Verify securityLock was preserved untouched
      const afterRows = await db
        .select({ reminderPrefsJson: clinics.reminderPrefsJson })
        .from(clinics)
        .limit(1);
      const beforeObj = JSON.parse(originalJson || '{}') as Record<string, unknown>;
      const afterObj = JSON.parse(afterRows[0]?.reminderPrefsJson || '{}') as Record<string, unknown>;
      assert.deepEqual(afterObj.securityLock, beforeObj.securityLock);
    } finally {
      if (beforeRows[0]) {
        await db.update(clinics).set({ reminderPrefsJson: originalJson });
      }
    }
  });

  await test('MD-TC-SYNC-02', 'Live PostgreSQL sync for recordColorTags (set/override/clear/allowlist) and sentReminderLog (union/day-reset) preserves securityLock & rxHistory', async () => {
    const beforeRows = await db
      .select({ reminderPrefsJson: clinics.reminderPrefsJson })
      .from(clinics)
      .limit(1);
    const originalJson = beforeRows[0]?.reminderPrefsJson ?? '{}';
    const beforeObj = JSON.parse(originalJson || '{}') as Record<string, unknown>;
    const testRecordId = '__audit_color_rec__';
    try {
      const tags1 = await setRecordColorTagSql({
        recordId: testRecordId,
        tagId: 'rose',
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.equal(tags1[testRecordId], 'rose');

      const tags2 = await setRecordColorTagSql({
        recordId: testRecordId,
        tagId: 'blue',
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.equal(tags2[testRecordId], 'blue');

      const tags3 = await setRecordColorTagSql({
        recordId: testRecordId,
        tagId: 'none',
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.equal(tags3[testRecordId], undefined);

      // Invalid tagId and prototype keys must be rejected
      await assert.rejects(
        () =>
          setRecordColorTagSql({
            recordId: testRecordId,
            tagId: 'invalid_neon',
            actorUid: 'staff:st-admin',
            actorEmail: 'audit@minadental.local',
          }),
        /INVALID_COLOR_TAG_ID/
      );
      await assert.rejects(
        () =>
          setRecordColorTagSql({
            recordId: '__proto__',
            tagId: 'rose',
            actorUid: 'staff:st-admin',
            actorEmail: 'audit@minadental.local',
          }),
        /INVALID_COLOR_TAG_RECORD_ID/
      );

      // Same-day union across two devices
      const day1 = await recordSentReminderIdsSql({
        dateKey: '1405-05-01',
        ids: ['rem-a', 'rem-b'],
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.ok(day1.ids.includes('rem-a') && day1.ids.includes('rem-b'));

      const day1Union = await recordSentReminderIdsSql({
        dateKey: '1405-05-01',
        ids: ['rem-b', 'rem-c'],
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.equal(day1Union.ids.filter((x) => x === 'rem-b').length, 1);
      assert.ok(day1Union.ids.includes('rem-a') && day1Union.ids.includes('rem-c'));

      // Next day resets automatically
      const day2 = await recordSentReminderIdsSql({
        dateKey: '1405-05-02',
        ids: ['rem-d'],
        actorUid: 'staff:st-admin',
        actorEmail: 'audit@minadental.local',
      });
      assert.deepEqual(day2.ids, ['rem-d']);

      await assert.rejects(
        () =>
          recordSentReminderIdsSql({
            dateKey: 'not-a-date',
            ids: ['rem-x'],
            actorUid: 'staff:st-admin',
            actorEmail: 'audit@minadental.local',
          }),
        /INVALID_SENT_REMINDER_DATE_KEY/
      );

      const afterRows = await db
        .select({ reminderPrefsJson: clinics.reminderPrefsJson })
        .from(clinics)
        .limit(1);
      const afterObj = JSON.parse(afterRows[0]?.reminderPrefsJson || '{}') as Record<string, unknown>;
      assert.deepEqual(afterObj.securityLock, beforeObj.securityLock);
      assert.deepEqual(afterObj.rxHistoryByPatient, beforeObj.rxHistoryByPatient);
    } finally {
      if (beforeRows[0]) {
        await db.update(clinics).set({ reminderPrefsJson: originalJson });
      }
    }
  });

  await test('MD-TC-UX-05', 'Round-4 contracts: zero raw navigator.clipboard outside clipboard.ts, portal/AI/lab/finance submit locks, Rx reprint/renew & aria-expanded', () => {
    const srcRoot = path.join(process.cwd(), 'src');
    const rawClipboardHits: string[] = [];
    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(ent.name) && !full.endsWith(path.join('utils', 'clipboard.ts'))) {
          const content = fs.readFileSync(full, 'utf8');
          if (content.includes('navigator.clipboard')) {
            rawClipboardHits.push(path.relative(process.cwd(), full));
          }
        }
      }
    };
    walk(srcRoot);
    assert.deepEqual(rawClipboardHits, [], `Raw navigator.clipboard found in: ${rawClipboardHits.join(', ')}`);

    const consentSrc = fs.readFileSync(path.join(srcRoot, 'components/PatientConsentPortal.tsx'), 'utf8');
    assert.ok(consentSrc.includes('submitLockRef'));
    assert.ok(consentSrc.includes('role="alert" aria-live="assertive"'));

    const courierSrc = fs.readFileSync(path.join(srcRoot, 'components/PublicCourierQrPortal.tsx'), 'utf8');
    assert.ok(courierSrc.includes('submitLockRef'));
    assert.ok(courierSrc.includes('role="alert" aria-live="assertive"'));

    const aiSrc = fs.readFileSync(path.join(srcRoot, 'components/AIAgentWorkspace.tsx'), 'utf8');
    assert.ok(aiSrc.includes('actionLockRef'));
    assert.ok(aiSrc.includes("role={turn.error ? 'alert' : undefined}"));

    const finSrc = fs.readFileSync(path.join(srcRoot, 'modules/FinanceAndRemindersModule.tsx'), 'utf8');
    assert.ok(finSrc.includes('sayadiSaveLockRef'));

    const labSrc = fs.readFileSync(path.join(srcRoot, 'modules/LabAndImplantModule.tsx'), 'utf8');
    for (const refName of [
      'sessionPayLockRef',
      'stageMoveLockRef',
      'remakeLockRef',
      'labSettleLockRef',
      'implantSaveLockRef',
      'confirmOnClose={Boolean(labSettleTarget)}',
    ]) {
      assert.ok(labSrc.includes(refName), `Missing ${refName} in LabAndImplantModule.tsx`);
    }

    const rxSrc = fs.readFileSync(path.join(srcRoot, 'components/PatientPrescriptionTab.tsx'), 'utf8');
    assert.ok(rxSrc.includes('aria-expanded={historyOpen}'));
    assert.ok(rxSrc.includes('showAllHistory'));
    assert.ok(rxSrc.includes('چاپ مجدد'));
    assert.ok(rxSrc.includes('تمدید / کپی در نسخه'));

    const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
    assert.ok(serverSrc.includes("app.post('/api/sql/sync/color-tag', requireAuth"));
    assert.ok(serverSrc.includes("app.post('/api/sql/sync/sent-reminder', requireAuth"));
  });

  await test('MD-TC-APT-REAL-01', 'Appointments real Iranian workflow: reschedule/conflict/phone-dedup/block/shift/waitlist-cancel/delete-guard', () => {
    const existing = [
      {
        id: 'apt-r1',
        patientId: 'pat-1',
        patientName: 'زهرا محمدی',
        patientPhone: '09121112233',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱',
        dateKey: '1405-05-10',
        time: '10:00',
        durationMin: 45,
        status: 'scheduled',
      },
      {
        id: 'apt-r2',
        patientId: 'pat-2',
        patientName: 'علی کریمی',
        patientPhone: '09124445566',
        doctorName: 'دکتر سارا رضایی',
        unitName: 'یونیت ۲',
        dateKey: '1405-05-10',
        time: '11:00',
        durationMin: 60,
        status: 'confirmed',
      },
    ];

    // Moving apt-r1 to free slot 12:00 must succeed
    const moveOk = checkAppointmentDomainRules(
      { ...existing[0], time: '12:00' },
      existing
    );
    assert.equal(moveOk.ok, true);

    // Moving apt-r1 onto Dr. Sara's chair (unit 2) at 11:15 must fail unit overlap
    const unitConflict = checkAppointmentDomainRules(
      { ...existing[0], unitName: 'یونیت ۲', time: '11:15' },
      existing
    );
    assert.equal(unitConflict.ok, false);
    assert.equal(unitConflict.code, 'CONFLICT_UNIT_OVERLAP');

    // Moving apt-r1 into Dr. Sara's time on unit 1 must fail doctor overlap
    const docConflict = checkAppointmentDomainRules(
      { ...existing[0], doctorName: 'دکتر سارا رضایی', time: '11:30' },
      existing
    );
    assert.equal(docConflict.ok, false);
    assert.equal(docConflict.code, 'CONFLICT_DOCTOR_OVERLAP');

    // New booking on same day with matching phone must fail duplicate patient rule
    const dupByPhone = checkAppointmentDomainRules(
      {
        id: 'apt-r3',
        patientId: 'pat-new-temp',
        patientName: 'زهرا م.',
        patientPhone: '989121112233',
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱',
        dateKey: '1405-05-10',
        time: '16:00',
        durationMin: 30,
        status: 'scheduled',
      },
      existing
    );
    assert.equal(dupByPhone.ok, false);
    assert.equal(dupByPhone.code, 'CONFLICT_PATIENT_SAME_DAY');

    // Cancelling a waitlist item must always be permitted even if overlapping
    const cancelWaitlist = checkAppointmentDomainRules(
      { ...existing[0], id: 'apt-wl-1', status: 'cancelled' },
      existing
    );
    assert.equal(cancelWaitlist.ok, true);

    // UI contract safeguards in AppointmentsAndCalendarModule
    const aptSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/AppointmentsAndCalendarModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'rescheduleSaveLockRef',
      'editSaveLockRef',
      'rescheduleBlockConflict',
      'rescheduleShiftStatus',
      'editBlockConflict',
      'editShiftStatus',
      'rescheduleFirstFreeSlot',
      'rescheduleIsPastTime',
      'normalizeIranPhoneDigits(editingApt.patientPhone)',
      'normalizeIranPhoneDigits(reschedulingApt.patientPhone)',
      'حذف از لیست انتظار (لغو)',
      'ارسال پیامک اطلاع‌رسانی زمان جدید',
      "badge: blocked ? 'بلاک'",
      'void deleteAppointment(a.id).catch',
    ]) {
      assert.ok(aptSrc.includes(marker), `Missing appointment safeguard: ${marker}`);
    }
  });

  await test('MD-TC-PAT-REAL-01', 'Patients & Treatments Phase-2 real workflow: treatment validation, discount cap, status locks, delete error guards, and error feedback tone', () => {
    // Reject negative treatment amount
    const negRes = validateTreatmentDomainRules(
      {
        id: 'trt-neg',
        patientName: 'زهرا محمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'ترمیم کامپوزیت',
        dateKey: '1405-05-10',
        basePrice: -1000,
        discount: 0,
        labCost: 0,
        materialCost: 0,
        otherCost: 0,
        paidAmount: 0,
      },
      { isAdmin: true }
    );
    assert.equal(negRes.ok, false);

    // Reject discount exceeding gross total
    const overDisc = validateTreatmentDomainRules(
      {
        id: 'trt-disc',
        patientName: 'زهرا محمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'ترمیم کامپوزیت',
        dateKey: '1405-05-10',
        basePrice: 1000000,
        discount: 1500000,
        labCost: 0,
        materialCost: 0,
        otherCost: 0,
        paidAmount: 0,
      },
      { isAdmin: true }
    );
    assert.equal(overDisc.ok, false);

    // Reject secretary discount exceeding cap (10%)
    const capFail = validateTreatmentDomainRules(
      {
        id: 'trt-cap',
        patientName: 'زهرا محمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'جرم‌گیری',
        dateKey: '1405-05-10',
        basePrice: 2000000,
        discount: 500000,
        labCost: 0,
        materialCost: 0,
        otherCost: 0,
        paidAmount: 0,
      },
      { isAdmin: false, maxSecretaryDiscountPercent: 10 }
    );
    assert.equal(capFail.ok, false);

    // Valid completed treatment with lab cost & partial payment passes
    const okTrt = validateTreatmentDomainRules(
      {
        id: 'trt-ok',
        patientName: 'زهرا محمدی',
        doctorName: 'دکتر مهدی امیری',
        title: 'روکش زیرکونیا',
        dateKey: '1405-05-10',
        basePrice: 3000000,
        discount: 200000,
        labCost: 500000,
        materialCost: 0,
        otherCost: 0,
        paidAmount: 1000000,
      },
      { isAdmin: true }
    );
    assert.equal(okTrt.ok, true);

    const patModSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/PatientsAndTreatmentsModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'trtStatusActionLockRef',
      'feedbackTone',
      "role={feedbackTone === 'error' ? 'alert' : 'status'}",
      'setSuccessFeedback',
      'setErrorFeedback',
      'void deleteTreatment(t.id).catch',
    ]) {
      assert.ok(patModSrc.includes(marker), `Missing Phase-2 safeguard in PatientsAndTreatmentsModule: ${marker}`);
    }

    const detailSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PatientDetailSheet.tsx'),
      'utf8'
    );
    assert.ok(detailSrc.includes('await deletePatient(patient.id)'));
    assert.ok(detailSrc.includes("err instanceof Error && err.message === 'CANCELLED'"));
  });

  await test('MD-TC-FIN-REAL-01', 'Finance Phase-3 real workflow: Sayadi checks, guarantee isolation, inline action locks, delete error guards & alert tone', () => {
    // Reject short/invalid Sayadi ID
    const badSayadi = validateFinancialDomainRules({
      id: 'fin-s1',
      kind: 'check',
      status: 'pending',
      title: 'چک درمان ریشه',
      amount: 5000000,
      dueDateKey: '1405-06-01',
      sayadiId: '12345',
      sayadiStatus: 'registered',
    });
    assert.equal(badSayadi.ok, false);

    // Reject paid + bounced contradiction
    const badCombo = validateFinancialDomainRules({
      id: 'fin-s2',
      kind: 'check',
      status: 'paid',
      title: 'چک ایمپلنت',
      amount: 10000000,
      dueDateKey: '1405-06-01',
      sayadiId: '1234567890123456',
      sayadiStatus: 'bounced',
    });
    assert.equal(badCombo.ok, false);

    // Reject guarantee check marked paid
    const badGuarantee = validateFinancialDomainRules({
      id: 'fin-g1',
      kind: 'guarantee_check',
      status: 'paid',
      title: 'چک ضمانت',
      amount: 20000000,
      dueDateKey: '1405-06-01',
    });
    assert.equal(badGuarantee.ok, false);

    // Accept valid 16-digit Sayadi check
    const okCheck = validateFinancialDomainRules({
      id: 'fin-ok',
      kind: 'check',
      status: 'pending',
      title: 'چک روکش',
      amount: 8000000,
      dueDateKey: '1405-06-15',
      sayadiId: '1234567890123456',
      sayadiStatus: 'registered',
    });
    assert.equal(okCheck.ok, true);

    const finSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/FinanceAndRemindersModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'feedbackTone',
      'setErrorFeedback',
      'finRowActionLockRef',
      'guaranteeReturnLockRef',
      'labMonthSettleLockRef',
      'batchDocSettleLockRef',
      "role={feedbackTone === 'error' ? 'alert' : 'status'}",
      'void deleteFinancial((nextInst ?? f).id).catch',
      'void deleteFinancial(f.id).catch',
    ]) {
      assert.ok(finSrc.includes(marker), `Missing Phase-3 safeguard in FinanceAndRemindersModule: ${marker}`);
    }
  });

  await test('MD-TC-LAB-REAL-01', 'Phase-4 lab & implant module enforces domain rules, alert tone feedback, sync/barcode/stage/delete locks and catch guards', () => {
    // Reject missing patientName or workType
    assert.equal(validateLabOrderDomainRules({ patientName: '', workType: 'روکش زیرکونیا', cost: 1500000 }).ok, false);
    assert.equal(validateLabOrderDomainRules({ patientName: 'سارا رضایی', workType: '', cost: 1500000 }).ok, false);
    // Reject negative or NaN cost
    assert.equal(validateLabOrderDomainRules({ patientName: 'سارا رضایی', workType: 'روکش زیرکونیا', cost: -1000 }).ok, false);
    assert.equal(validateLabOrderDomainRules({ patientName: 'سارا رضایی', workType: 'روکش زیرکونیا', cost: Number.NaN }).ok, false);
    // Reject invalid Jalali date key
    assert.equal(
      validateLabOrderDomainRules({
        patientName: 'سارا رضایی',
        workType: 'روکش زیرکونیا',
        cost: 2200000,
        sendDateKey: '1405-13-01',
      }).ok,
      false
    );
    // Accept valid lab order
    assert.equal(
      validateLabOrderDomainRules({
        patientName: 'سارا رضایی',
        workType: 'روکش زیرکونیا ایمپلنت',
        cost: 2200000,
        sendDateKey: '1405-06-01',
        dueDateKey: '1405-06-07',
      }).ok,
      true
    );

    const labSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/LabAndImplantModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'feedbackTone',
      'setErrorFeedback',
      'deleteActionLockRef',
      'implantQuickActionLockRef',
      'syncLabLockRef',
      'barcodeCheckoutLockRef',
      "role={feedbackTone === 'error' ? 'alert' : 'status'}",
      'ابتدا حداقل یک لابراتوار فعال در بخش لابراتوار ثبت یا انتخاب کنید.',
      'تغییر مرحله سفارش لابراتوار تکمیل نشد',
      'ثبت برگشت اصلاح سفارش تکمیل نشد',
      'حذف سفارش لابراتوار تکمیل نشد',
      'حذف پرونده ایمپلنت تکمیل نشد',
      'برگشت فیکسچر به انبار تکمیل نشد',
    ]) {
      assert.ok(labSrc.includes(marker), `Missing Phase-4 safeguard in LabAndImplantModule: ${marker}`);
    }
    assert.ok(!labSrc.includes('onClick={() => void deleteLabOrder('), 'Unguarded deleteLabOrder button still present');
    assert.ok(!labSrc.includes('onClick={() => void deleteImplant('), 'Unguarded deleteImplant button still present');
  });

  await test('MD-TC-INV-REAL-01', 'Phase-5 inventory & messaging module enforces domain rules, zero-stock guard, alert tone, locks, and delete/stocktake/campaign catch guards', () => {
    // Reject missing item name
    assert.equal(validateInventoryDomainRules({ name: '', quantity: 5, minQuantity: 2 }).ok, false);
    // Reject negative quantity / minQuantity
    assert.equal(validateInventoryDomainRules({ name: 'کامپوزیت A2', quantity: -1, minQuantity: 2 }).ok, false);
    assert.equal(validateInventoryDomainRules({ name: 'کامپوزیت A2', quantity: 5, minQuantity: -2 }).ok, false);
    // Reject invalid Jalali expiry date
    assert.equal(validateInventoryDomainRules({ name: 'لیدوکائین ۲٪', quantity: 10, minQuantity: 3, expiryKey: '1406-13-01' }).ok, false);
    // Accept valid inventory item
    assert.equal(validateInventoryDomainRules({ name: 'کامپوزیت نانو A2', quantity: 12, minQuantity: 3, expiryKey: '1407-06-30' }).ok, true);

    const invSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/InventoryMessagesMarketingAI.tsx'),
      'utf8'
    );
    for (const marker of [
      'feedbackTone',
      'setErrorFeedback',
      'msgSendLockRef',
      'invRowActionLockRef',
      'crmDispatchLockRef',
      'stocktakeLockRef',
      'unitConfigLockRef',
      "role={feedbackTone === 'error' ? 'alert' : 'status'}",
      'امکان کسر بیشتر وجود ندارد',
      'حذف کالای انبار تکمیل نشد',
      'ثبت انبارگردانی تکمیل نشد',
      'حذف پیام تکمیل نشد',
      'حذف کمپین تکمیل نشد',
      'حذف سیکل استریل تکمیل نشد',
    ]) {
      assert.ok(invSrc.includes(marker), `Missing Phase-5 safeguard in InventoryMessagesMarketingAI: ${marker}`);
    }
    assert.ok(!invSrc.includes('onClick={() => void deleteInventory('), 'Unguarded deleteInventory button still present');
    assert.ok(!invSrc.includes('onClick={() => void deleteMessage('), 'Unguarded deleteMessage button still present');
  });

  await test('MD-TC-SET-REAL-01', 'Phase-6 settings/backup/staff module and all 6 core modules enforce alert feedback, action locks, catch guards, and zero unguarded inline deletes', () => {
    const setSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/SettingsBackupStaffModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'feedbackTone',
      'setErrorFeedback',
      'staffRowActionLockRef',
      'confirmActionLockRef',
      'passSaveLockRef',
      'archiveRestoreLockRef',
      "role={feedbackTone === 'error' ? 'alert' : 'status'}",
      'حذف پرسنل تکمیل نشد',
      'ذخیره حقوق ماهانه پرسنل تکمیل نشد',
      'بازگردانی پرونده از بایگانی تکمیل نشد',
      'اجرای عملیات تأییدشده تکمیل نشد',
      'ثبت رمز ورود پرسنل تکمیل نشد',
      'ارتباط با سرور برای ثبت پشتیبان برقرار نشد',
    ]) {
      assert.ok(setSrc.includes(marker), `Missing Phase-6 safeguard in SettingsBackupStaffModule: ${marker}`);
    }

    // Cross-module sweep: zero unguarded `onClick={() => void delete...(` across all core modules
    const moduleFiles = [
      'src/modules/AppointmentsAndCalendarModule.tsx',
      'src/modules/PatientsAndTreatmentsModule.tsx',
      'src/modules/FinanceAndRemindersModule.tsx',
      'src/modules/LabAndImplantModule.tsx',
      'src/modules/InventoryMessagesMarketingAI.tsx',
      'src/modules/SettingsBackupStaffModule.tsx',
    ];
    for (const rel of moduleFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      assert.ok(
        !/onClick=\{\(\)\s*=>\s*void\s+delete\w+\([^)]*\)\s*\}/.test(content),
        `Found unguarded inline delete handler in ${rel}`
      );
    }
  });

  await test('MD-TC-APT-REAL-02', 'Cycle-2 smart Appointments: alert tone feedback, waitlist replacement conflict/past/lock guards, quick calendar past-time/shift/Sayadi-dup checks, and intraday block conflict warning', () => {
    const aptSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/AppointmentsAndCalendarModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'feedbackTone',
      'setErrorFeedback',
      'waitlistReplaceLockRef',
      'blockSaveLockRef',
      "role={feedbackTone === 'error' ? 'alert' : 'status'}",
      'این بازه زمانی گذشته است',
      'جایگزینی بیمار لیست انتظار تکمیل نشد',
      'برای امروز گذشته است',
      'quickShiftCheck',
      'این شناسه صیادی قبلاً در سیستم ثبت شده است.',
      'affectedApts',
      'نوبت فعال در این ساعت وجود دارد',
    ]) {
      assert.ok(aptSrc.includes(marker), `Missing Cycle-2 safeguard in AppointmentsAndCalendarModule: ${marker}`);
    }
  });

  await test('MD-TC-PAT-REAL-02', 'Cycle-2 smart Patients & Dossier: unified alert feedback, action lock, guarded handlePayInstallmentStep, guarded quick tooth/lab/implant/reminder mutations, and zero unguarded inline delete buttons across modules and PatientDetailSheet', () => {
    const sheetSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PatientDetailSheet.tsx'),
      'utf8'
    );
    for (const marker of [
      'sheetActionFeedback',
      'sheetActionTone',
      'setSheetError',
      'dossierActionLockRef',
      'runDossierAction',
      "role={sheetActionTone === 'error' ? 'alert' : 'status'}",
      'وصول کامل تأیید نشد. پیش از تکرار، قسط و سند دریافت را بررسی کنید.',
      'حذف رسید پرداخت انجام نشد',
      'حذف پرونده ایمپلنت انجام نشد',
      'حذف یادآور انجام نشد',
    ]) {
      assert.ok(sheetSrc.includes(marker), `Missing Cycle-2 safeguard in PatientDetailSheet: ${marker}`);
    }

    const patSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/PatientsAndTreatmentsModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'quickDossierActionLockRef',
      'ذخیره وضعیت دندان در نمودار انجام نشد.',
      'تغییر مرحله سفارش لابراتوار انجام نشد.',
      'تغییر مرحله ایمپلنت انجام نشد.',
    ]) {
      assert.ok(patSrc.includes(marker), `Missing Cycle-2 safeguard in PatientsAndTreatmentsModule: ${marker}`);
    }

    const unguardedDeleteRe = /onClick=\{\(\)\s*=>\s*void\s+delete\w+\([^)]*\)\s*\}/;
    const filesToSweep = [
      'src/components/PatientDetailSheet.tsx',
      'src/modules/AppointmentsAndCalendarModule.tsx',
      'src/modules/PatientsAndTreatmentsModule.tsx',
      'src/modules/FinanceAndRemindersModule.tsx',
      'src/modules/LabAndImplantModule.tsx',
      'src/modules/InventoryMessagesMarketingAI.tsx',
      'src/modules/SettingsBackupStaffModule.tsx',
    ];
    for (const relPath of filesToSweep) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
      assert.ok(
        !unguardedDeleteRe.test(content),
        `Found unguarded inline delete handler in ${relPath}`
      );
    }

    const unguardedVoidRe = /void\s+(delete|upsert|toggle)\w*\(/;
    const sheetLines = sheetSrc.split('\n');
    for (let i = 0; i < sheetLines.length; i++) {
      if (unguardedVoidRe.test(sheetLines[i])) {
        const ctx = sheetLines.slice(Math.max(0, i - 2), i + 6).join(' ');
        assert.ok(
          ctx.includes('runDossierAction') || ctx.includes('.catch'),
          `Found unguarded inline mutation in PatientDetailSheet line ${i + 1}: ${sheetLines[i].trim()}`
        );
      }
    }
  });

  await test('MD-TC-FIN-REAL-02', 'Cycle-2 smart Finance: duplicate 16-digit Sayadi ID across create/split/lifecycle, duplicate checkNumber+bank guard, endorse state guard, already-paid installment guard, integer doctor payout check, and zero green error feedback on handlers', () => {
    const finSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/FinanceAndRemindersModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'این شناسه صیادی قبلاً برای چک فعال دیگری ثبت شده است.',
      'این شناسه صیادی قبلاً در سیستم ثبت شده است.',
      'چک دیگری با همین شماره چک و نام بانک قبلاً در سیستم ثبت شده است.',
      'این قسط قبلاً تسویه شده است.',
      'قابل خرج‌کرد نیست.',
      '!Number.isInteger(settleAmount)',
      'مبلغ تسویه باید عدد صحیح و بزرگ‌تر از صفر باشد.',
      'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.',
      "setErrorFeedback('لطفاً نام گیرنده یا لابراتوار مقصد چک را وارد کنید.');",
      "setErrorFeedback('چک خرج شد ولی همگام‌سازی وضعیت پرداخت لابراتوار انجام نشد.');",
      'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.',
      "setErrorFeedback('سفارش لابراتواری برای صدور صورت‌حساب ثبت نشده است.');",
      "setErrorFeedback('ثبت تسویه پزشک تکمیل نشد. لطفاً دوباره تلاش کنید.');",
      "setErrorFeedback('لطفاً عنوان، بخش و اولویت یادآوری را انتخاب کنید.');",
      "setErrorFeedback('این یادآوری همین لحظه ثبت شده است.');",
      "setErrorFeedback('ثبت یادآوری تکمیل نشد. لطفاً دوباره تلاش کنید.');",
    ]) {
      assert.ok(finSrc.includes(marker), `Missing Cycle-2 safeguard in FinanceAndRemindersModule: ${marker}`);
    }
  });

  await test('MD-TC-LAB-REAL-02', 'Cycle-2 smart Lab & Implant: expired fixture safety block, scanned expiry persistence, duplicate Sayadi/checkNumber & integer checks on implant payments, lock+catch on handleClearImplantFinancialItem, remake due-date check, and lab double-settlement guard', () => {
    const labSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/LabAndImplantModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'const effectiveExpiry = scanRes.expiryDateKey || matchedInv?.expiryKey;',
      'فیکسچر اسکن‌شده منقضی شده است',
      'expiryKey: scanRes.expiryDateKey || addDaysToJalaliKey(today, 730),',
      '!Number.isInteger(sessionPayAmount)',
      'این شناسه صیادی قبلاً برای چک فعال دیگری ثبت شده است.',
      'چک دیگری با همین شماره چک و نام بانک قبلاً در سیستم ثبت شده است.',
      'این مورد مالی قبلاً تسویه شده است.',
      'ثبت وصول و همگام‌سازی مالی ایمپلنت تکمیل نشد. لطفاً دوباره تلاش کنید.',
      'تاریخ تحویل جدید برگشت اصلاح نمی‌تواند قبل از امروز باشد.',
      'این سفارش لابراتوار قبلاً تسویه شده است.',
    ]) {
      assert.ok(labSrc.includes(marker), `Missing Cycle-2 safeguard in LabAndImplantModule: ${marker}`);
    }
  });

  await test('MD-TC-INV-REAL-02', 'Cycle-2 smart Inventory & Messaging: autoclave duplicate-cycle & failed-sterilization alert, unit transfer integer & source stock cap, duplicate barcode check, barcode checkout/restock expiry & zero-stock blocks with lock, PO receive lock+catch, SMS phone check, and CRM empty-body guard', () => {
    const invSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/InventoryMessagesMarketingAI.tsx'),
      'utf8'
    );
    for (const marker of [
      'در همین تاریخ برای «${resolvedDevice}» قبلاً ثبت شده است.',
      'هشدار کنترل عفونت: سیکل',
      '!Number.isInteger(txQty)',
      'بیش از موجودی فعلی در',
      'این بارکد قبلاً برای کالای دیگری در انبار ثبت شده است.',
      'const effectiveExpiry = res.expiryDateKey || existing?.expiryKey;',
      'کالای اسکن‌شده منقضی شده است',
      'امکان ثبت خروجی بارکد وجود ندارد.',
      'expiryKey: res.expiryDateKey || addDaysToJalaliKey(today, 730),',
      'شماره تماس گیرنده معتبر نیست',
      'دریافت سفارش خرید و ورود به انبار تکمیل نشد. لطفاً دوباره تلاش کنید.',
      'متن پیامک کمپین نمی‌تواند خالی باشد.',
    ]) {
      assert.ok(invSrc.includes(marker), `Missing Cycle-2 safeguard in InventoryMessagesMarketingAI: ${marker}`);
    }
  });

  await test('MD-TC-SET-REAL-02', 'Cycle-2 smart Settings & Backup: guarded tariff delete, guarded catalog/auto-backup/public-booking updates, and online booking workStartTime < workEndTime validation', () => {
    const setSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/SettingsBackupStaffModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'settingsActionLockRef',
      'runSettingsAction',
      'حذف تعرفه انجام نشد؛ قفل رمز مدیر یا دسترسی را بررسی کنید.',
      'تغییر تنظیم پشتیبان‌گیری خودکار ذخیره نشد.',
      'ساعت شروع کار رزرو آنلاین باید قبل از ساعت پایان کار باشد.',
      'ساعت پایان کار رزرو آنلاین باید بعد از ساعت شروع کار باشد.',
      'ذخیره افق رزرو آنلاین انجام نشد.',
    ]) {
      assert.ok(setSrc.includes(marker), `Missing Cycle-2 safeguard in SettingsBackupStaffModule: ${marker}`);
    }
  });

  await test('MD-TC-APT-CARD-01', 'Appointment card & MinaCard geometry: zero duplicate Call/SMS icons or Lab/Implant buttons in expanded drawer, stacked Slot-1 name+fileNumber for full mobile name width, and responsive 2x2 mobile quick-module strip', () => {
    const cardSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/UnifiedRecordCard.tsx'),
      'utf8'
    );
    assert.ok(
      cardSrc.includes('grid-cols-2 sm:grid-cols-4 gap-1.5'),
      'UnifiedRecordCard quick-module strip must use responsive 2x2 mobile grid to prevent Persian label truncation'
    );
    assert.ok(
      cardSrc.includes('flex-col justify-center items-start'),
      'UnifiedRecordCard Slot 1 must stack patient name and file number vertically inside fixed 44px row for full mobile name width'
    );

    const aptSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/AppointmentsAndCalendarModule.tsx'),
      'utf8'
    );
    const cardStart = aptSrc.indexOf('moduleId="appointments"');
    const cardEnd = aptSrc.indexOf('</MinaCard>', cardStart);
    assert.ok(cardStart > 0 && cardEnd > cardStart, 'Appointment MinaCard block must exist');
    const cardBlock = aptSrc.slice(cardStart, cardEnd);
    assert.ok(
      !cardBlock.includes('<Phone ') && !cardBlock.includes('<MessageSquareText '),
      'Expanded appointment card must NOT render duplicate Phone or MessageSquareText icons (already fixed in MinaCard Slot 2)'
    );
    assert.ok(
      cardBlock.includes('grid-cols-[minmax(0,1fr)_44px]') &&
        cardBlock.includes('grid-cols-2 sm:grid-cols-4 gap-1.5'),
      'Expanded appointment card must use fixed 2-slot primary row and fixed 2x2/4-col non-duplicated action grid'
    );
  });

  await test('MD-TC-FINAL-SWEEP-01', 'Repo-wide final polish: zero unguarded inline delete buttons across src/**/*.tsx, zero duplicate patient Call/SMS buttons inside MinaCard drawers, and guarded async handlers in finance/reminder/implant sub-panels', () => {
    const walkTsx = (dir: string, acc: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkTsx(full, acc);
        else if (full.endsWith('.tsx')) acc.push(full);
      }
      return acc;
    };

    const tsxFiles = walkTsx(path.join(process.cwd(), 'src'));
    assert.ok(tsxFiles.length > 20, 'Expected full src TSX file tree');
    for (const filePath of tsxFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      const unguarded = content.match(/onClick=\{\(\)\s*=>\s*void\s+delete[A-Z]\w*\([^)]*\)\s*\}/g);
      assert.equal(
        unguarded,
        null,
        `Found unguarded inline delete handler in ${path.relative(process.cwd(), filePath)}: ${JSON.stringify(unguarded)}`
      );
    }

    // Zero duplicate patient Call/SMS icons inside MinaCard drawers across finance, reminders, patients, lab & implant
    for (const relPath of [
      'src/modules/finance/FinanceDebtorsPanel.tsx',
      'src/modules/finance/RemindersListPanel.tsx',
      'src/modules/PatientsAndTreatmentsModule.tsx',
    ]) {
      const src = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
      const start = src.indexOf('<MinaCard');
      const end = src.indexOf('</MinaCard>', start);
      assert.ok(start >= 0 && end > start, `MinaCard block must exist in ${relPath}`);
      const block = src.slice(start, end);
      assert.ok(
        !block.includes('<Phone ') && !block.includes('<MessageSquareText '),
        `Duplicate Phone or MessageSquareText icon inside MinaCard in ${relPath}`
      );
    }

    const labSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/LabAndImplantModule.tsx'),
      'utf8'
    );
    assert.ok(
      !labSrc.includes('<MessageSquareText ') && !labSrc.includes('buildTelHref(pat.phone)'),
      'LabAndImplantModule MinaCard drawers must not duplicate patient Call or Smart SMS buttons'
    );

    // Verify guarded lock + error handling in all secondary sub-panels
    const subPanelChecks: Array<[string, string[]]> = [
      ['src/components/FinanceExtendedTabs.tsx', ['handleDeleteFinancialRecord', 'deleteLockRef', 'onErrorFeedback']],
      ['src/components/PosTransfersTab.tsx', ['handleDeletePosFinancial', 'deleteLockRef', 'onErrorFeedback']],
      ['src/components/FullMouthVisitPlannerSheet.tsx', ['handleDeleteRoadmapItem', 'deleteLockRef']],
      ['src/modules/finance/RemindersListPanel.tsx', ['reminderActionLockRef', 'onErrorFeedback']],
      ['src/modules/finance/ReminderActionSheets.tsx', ['snoozeLockRef', 'handleSnooze', 'onErrorFeedback']],
      ['src/modules/finance/RemindersArchiveAndSettingsPanel.tsx', ['archiveActionLockRef', 'settingsActionLockRef', 'onErrorFeedback']],
      ['src/modules/lab/ImplantSubTabs.tsx', ['spActionLockRef', 'spActionError', 'role="alert"']],
    ];
    for (const [relPath, markers] of subPanelChecks) {
      const src = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
      for (const marker of markers) {
        assert.ok(src.includes(marker), `Missing final-polish safeguard "${marker}" in ${relPath}`);
      }
    }
  });

  await test('MD-TC-IRAN-FLOW-01', 'Real Iranian clinic end-to-end workflow upgrades: compound Persian first names, appointment revert/conflict-checked restore/rebook-next-session, finance & dossier check revert-to-pending, lab previous-stage revert, and guarded dossier/suture mutations', () => {
    const aptSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/AppointmentsAndCalendarModule.tsx'),
      'utf8'
    );
    assert.ok(
      !aptSrc.includes("endsWith(' ')"),
      'Compound Persian first names (e.g. سید علی / امیر حسین) must not hijack Space key'
    );
    for (const marker of [
      'handleRevertOrRestoreAppointmentStatus',
      'برگشت مرحله به «',
      'بازگردانی نوبت به «رزرو شده»',
      'رزرو جلسه بعدی برای همین بیمار',
      'nextStatusAfterReschedule',
    ]) {
      assert.ok(aptSrc.includes(marker), `Missing real Iranian workflow control "${marker}" in AppointmentsAndCalendarModule`);
    }

    const dossierSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PatientDetailSheet.tsx'),
      'utf8'
    );
    for (const marker of [
      'برگشت وضعیت چک به «در جریان»',
      'برگشت وضعیت سفته به «در جریان»',
      'ثبت پرداخت انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.',
      'ثبت چک انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.',
      'ثبت سفته انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.',
      'ثبت سفارش لابراتوار انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.',
      'ثبت یادآور انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.',
    ]) {
      assert.ok(dossierSrc.includes(marker), `Missing dossier safeguard "${marker}" in PatientDetailSheet`);
    }

    const finSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/FinanceAndRemindersModule.tsx'),
      'utf8'
    );
    assert.ok(
      (finSrc.match(/برگشت به در جریان/g) || []).length >= 2,
      'Finance checks/promissory notes must offer 1-tap revert-to-pending in both monthly and card views'
    );

    const labSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/LabAndImplantModule.tsx'),
      'utf8'
    );
    assert.ok(
      labSrc.includes('openStageMoveVerification(l, curSubIdx - 1)') &&
        labSrc.includes('تغییر وضعیت کشیدن بخیه تکمیل نشد.'),
      'Lab orders must provide 1-tap previous-stage revert and Implant suture toggle must be guarded'
    );

    const pwaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PWAInstall.tsx'),
      'utf8'
    );
    assert.ok(
      pwaSrc.includes('fixed bottom-24 inset-x-3 z-[40]') && !pwaSrc.includes('fixed bottom-24 inset-x-3 z-[65]'),
      'Non-blocking PWA install banner must stay at z-[40] below active module overlays (z-[45]) and GlassSheet modals (z-[55])'
    );

    const sheetSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/GlassBottomSheet.tsx'),
      'utf8'
    );
    assert.ok(
      !sheetSrc.includes('{footer && compactTyping') && !sheetSrc.includes('{footer && !compactTyping'),
      'GlassBottomSheet must keep {footer} in one stable pinned container so tapping Save while typing never unmounts the button mid-click'
    );

    const kbSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/useMobileKeyboard.ts'),
      'utf8'
    );
    assert.ok(
      kbSrc.includes('if (!targetEditable)'),
      'useMobileKeyboard must defer keyboard-close layout recompute when focusin shifts from an input to a button'
    );
  });

  await test(
    'MD-TC-MULTI-SESSION-01',
    'Multi-session clinical protocols (Endo/Implant/Crown/Ortho/Custom), block/shift/conflict intelligence, per-session overrides & mandatory (*) form UX',
    async () => {
    assert.equal(CLINICAL_MULTI_SESSION_PROTOCOLS.length, 5, 'Must define all 5 clinical multi-session protocols');
    assert.equal(inferRecommendedProtocolForReason('عصب‌کشی دندان ۶'), 'endo_crown');
    assert.equal(inferRecommendedProtocolForReason('کاشت ایمپلنت'), 'implant_full');
    assert.equal(inferRecommendedProtocolForReason('روکش زیرکونیا'), 'prosthesis_crown');
    assert.equal(inferRecommendedProtocolForReason('ارتودنسی ثابت'), 'ortho_monthly');
    assert.equal(inferRecommendedProtocolForReason('جرم‌گیری'), 'custom_interval');

    const standardSlots = ['09:00', '10:00', '11:00', '13:00', '14:00', '16:00', '17:00'];
    const baseInput = {
      baseDateKey: '1405-02-05',
      baseTime: '13:00',
      baseDurationMin: 45,
      baseReason: 'عصب‌کشی',
      recurringCount: 4,
      recurringIntervalDays: 7,
      extraAddedSessions: 0,
      allowHolidayOverride: false,
      doctorName: 'دکتر مریم احمدی',
      unitName: 'یونیت ۱',
      patientId: 'pat-multi-1',
      patientName: 'سارا محمدی',
      patientPhone: '09120001122',
      appointments: [] as any[],
      intradayBlocks: [
        {
          id: 'blk-lunch',
          dateKey: '1405-02-12',
          doctorName: '',
          startTime: '13:00',
          endTime: '14:00',
          reason: 'نهار',
        },
      ],
      doctorShifts: [],
      clinicUnitOptions: ['یونیت ۱', 'یونیت ۲'],
      standardSlots,
      overrides: {},
    };

    // 1. Endo-to-Crown 4-session protocol with intraday lunch block avoidance on session 2 (1405-02-12)
    const endoPlan = buildMultiSessionPlan({ ...baseInput, protocolId: 'endo_crown' });
    assert.equal(endoPlan.length, 4, 'Endo-to-Crown protocol must generate 4 clinical sessions');
    assert.equal(new Set(endoPlan.map((s) => s.dateKey)).size, 4, 'All 4 sessions must have strictly distinct dates');
    assert.equal(endoPlan[1].shiftedTime, true, 'Session 2 must auto-shift away from intraday lunch block 13:00-14:00');
    assert.notEqual(endoPlan[1].time, '13:00', 'Shifted session 2 must not stay at blocked 13:00');
    assert.equal(endoPlan[1].hasBlockConflict, false, 'Shifted session 2 must have zero block conflict');

    // 2. Implant 5-session full protocol
    const implantPlan = buildMultiSessionPlan({ ...baseInput, protocolId: 'implant_full', baseReason: 'کاشت ایمپلنت' });
    assert.equal(implantPlan.length, 5, 'Implant full protocol must generate 5 clinical stages');
    assert.ok(implantPlan.some((s) => s.title.includes('بخیه')), 'Implant protocol must include suture removal stage');
    assert.ok(implantPlan.some((s) => s.title.includes('هیلینگ')), 'Implant protocol must include healing stage');

    // 3. Same-day patient duplicate detection on future session
    const dupDate = endoPlan[2].dateKey;
    const dupPlan = buildMultiSessionPlan({
      ...baseInput,
      protocolId: 'endo_crown',
      appointments: [
        {
          id: 'apt-existing',
          patientId: 'pat-multi-1',
          patientName: 'سارا محمدی',
          patientPhone: '09120001122',
          doctorName: 'دکتر دیگر',
          unitName: 'یونیت ۲',
          dateKey: dupDate,
          time: '16:00',
          durationMin: 30,
          reason: 'معاینه',
          status: 'scheduled',
          estimatedCost: 0,
          reminderDaysBefore: 1,
          notes: '',
        },
      ],
    });
    assert.equal(dupPlan[2].hasPatientSameDayConflict, true, 'Must flag same-day patient conflict on future session');
    assert.equal(dupPlan[2].patientConflictTime, '16:00');

    // 4. Manual overrides: custom title, custom time, remove session, add extra session
    const ovPlan = buildMultiSessionPlan({
      ...baseInput,
      protocolId: 'prosthesis_crown',
      extraAddedSessions: 1,
      overrides: {
        'prosthesis_crown-1': { title: 'پروو لمینت ویژه', time: '16:00' },
        'prosthesis_crown-2': { removed: true },
      },
    });
    assert.equal(ovPlan.length, 3, '3-session crown + 1 extra - 1 removed = 3 sessions');
    assert.equal(ovPlan[1].title, 'پروو لمینت ویژه');
    assert.equal(ovPlan[1].time, '16:00');

    // 5. UI & mandatory (*) contracts in AppointmentsAndCalendarModule
    const aptSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/modules/AppointmentsAndCalendarModule.tsx'),
      'utf8'
    );
    for (const marker of [
      'برنامه چندجلسه‌ای درمان (اختیاری)',
      'پیشنهاد سریع ساعت آزاد',
      'فیلدهای الزامی (*):',
      'شماره موبایل <span className="text-rose-500 font-black">*</span>',
      'عنوان دلخواه نوبت <span className="text-rose-500 font-black">*</span>',
      'ساعت <span className="text-rose-500 font-black">*</span>',
      'تاریخ مسدودی',
    ]) {
      assert.ok(aptSrc.includes(marker), `Missing Phase-1 smart booking UX marker: ${marker}`);
    }
  });

  console.log(`\nAUDIT SUMMARY: ${passed} passed, ${failures.length} failed (including 500 property-based fuzz trials).`);
  await pool.end().catch(() => {});
  if (failures.length > 0) {
    console.error('FAILURES:\n' + failures.map((x) => ` - ${x}`).join('\n'));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
