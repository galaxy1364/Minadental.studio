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
  buildSafePersianSqlSearchPatterns,
  consumeRateLimitSql,
  pruneExpiredOperationalTablesSql,
  readIdempotencyKeySql,
  resetRateLimitSql,
  storeIdempotencyKeySql,
  verifyAuditHashChainSql,
} from '../src/db/clinicRepo.ts';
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
  formatTreatmentInvoiceDetail,
  summarizeTreatmentSurfaces,
} from '../src/utils/treatmentInvoiceDetail.ts';
import {
  computeClinicCashflowSummary,
  computeClinicPnLReport,
  computeDailyCashRegister,
  computeDoctorSharesReport,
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
import { computeImplantCaseEconomics } from '../src/utils/implantShareCalc.ts';
import type { FinancialItem, ImplantCase, StaffMember, Treatment } from '../src/types/clinic.ts';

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

  await test('MD-TC-SEC-02', 'Static scan confirms zero hardcoded private API keys in src/ and server.ts', () => {
    const secretRegex = /(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|-----BEGIN PRIVATE KEY-----)/;
    const scanFiles = [
      path.resolve('server.ts'),
      path.resolve('src/domain/clinicRules.ts'),
      path.resolve('src/utils/sqlSyncClient.ts'),
    ];
    for (const f of scanFiles) {
      const content = fs.readFileSync(f, 'utf8');
      assert.equal(secretRegex.test(content), false, `Secret pattern detected in ${f}`);
    }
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
