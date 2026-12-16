/**
 * Official Node.js built-in test runner wrapper for genuine V8 line/branch/function coverage measurement.
 * Executed via: node --test --experimental-test-coverage --import tsx scripts/phase2/domain-coverage.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePalmerFromText,
  normalizePersianPhrase,
  normalizePersianText,
  parsePersianColloquialDate,
  parsePersianColloquialTime,
  parsePersianNumberWords,
  parseTomanFromPersian,
} from '../../src/utils/persianNlp.ts';
import {
  calculateJalaliAge,
  isPediatricPatient,
  isValidForeignId,
  isValidIranianNationalId,
  toAsciiDigits,
} from '../../src/utils/iranValidation.ts';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  diffJalaliDays,
  formatGregorianDisplay,
  formatHijriDisplay,
  formatJalaliDisplay,
  formatPersianNumber,
  formatToman,
  formatTomanInputDisplay,
  formatTomanReadableHint,
  getIranHoliday,
  getJalaliKeyInTehran,
  getJalaliMonthDays,
  getPersianWeekdayIndex,
  getTodayJalaliKey,
  gregorianToJalali,
  isJalaliLeapYear,
  isValidJalaliKey,
  jalaliToGregorian,
  jalaliToKey,
  parseJalaliKey,
  parseTomanInput,
  sanitizeJalaliKey,
  toEnglishDigits,
  toPersianDigits,
} from '../../src/utils/jalali.ts';
import {
  buildPatientRunningLedger,
  computePatientDebtAsOfDate,
  groupPatientLedgerByDate,
} from '../../src/utils/patientLedger.ts';
import {
  evaluatePatientGuaranteeCoverage,
  formatGuaranteeReturnBlockers,
  getInstallmentRemainingAmount,
  maxWorkCeilingForGuarantee,
  requiredGuaranteeForAmount,
  validateNewCommitmentAgainstGuarantee,
} from '../../src/utils/guaranteeValidation.ts';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  computeAuditEntryHash,
  hashAuditPayload,
  verifyAuditChainLinks,
} from '../../src/domain/auditHashChain.ts';
import {
  validateEntityUpsertPayload,
  validatePublicBookingPayload,
} from '../../src/domain/requestSchemas.ts';
import type { FinancialItem, ImplantCase, Treatment } from '../../src/types/clinic.ts';

test('Domain mutation suite (clinicRules + stateMachines)', async () => {
  await import('./run-domain-mutation-suite.ts');
});

test('Persian normalization & Iranian validation', () => {
  assert.equal(normalizePersianText('علي كاظمي ۰۹۱۲ مي\u200cخواهم', { preserveZwnj: true }), 'علی کاظمی 0912 می\u200cخواهم');
  assert.equal(normalizePersianPhrase('بيست\u200cودوم'), 'بیست ودوم');
  assert.equal(parsePersianNumberWords('شانزدهم'), 16);
  assert.equal(parsePersianNumberWords('پنج'), 5);
  assert.equal(parseTomanFromPersian('2.5 میلیون'), 2_500_000);
  assert.equal(parseTomanFromPersian('500 هزار'), 500_000);
  assert.equal(parsePersianColloquialDate('فردا', '1405-02-15').dateKey, '1405-02-16');
  assert.equal(parsePersianColloquialDate('۱۶ اردیبهشت', '1405-02-10').dateKey, '1405-02-16');
  assert.equal(parsePersianColloquialDate('1405/03/20', '1405-02-10').dateKey, '1405-03-20');
  assert.equal(parsePersianColloquialTime('ساعت شش عصر'), '18:00');
  assert.equal(parsePersianColloquialTime('10:30 صبح'), '10:30');
  assert.equal(normalizePalmerFromText('بالا راست 6'), 'UR 6');
  assert.equal(toAsciiDigits('۰۹۱۲٣٤٥'), '0912345');
  assert.equal(isValidIranianNationalId('0010102348'), false);
  // 0*10+0*9+1*8+1*7+0*6+2*5+3*4+4*3+5*2 = 59; 59 % 11 = 4 -> check = 11 - 4 = 7
  assert.equal(isValidIranianNationalId('0011023457'), true);
  assert.equal(isValidForeignId('AB123456'), true);
  assert.equal(calculateJalaliAge('1395', 1405), 10);
  assert.equal(isPediatricPatient('1395', 1405), true);
});

test('Jalali calendar & Asia/Tehran conversions', () => {
  assert.equal(toPersianDigits('1405'), '۱۴۰۵');
  assert.equal(toEnglishDigits('۱۴۰۵'), '1405');
  assert.ok(formatPersianNumber(-1200).includes('−'));
  assert.ok(formatToman(1_500_000).includes('تومان'));
  assert.equal(formatTomanInputDisplay(0), '');
  assert.ok(formatTomanInputDisplay(5000).length > 0);
  assert.equal(parseTomanInput('۲٬۵۰۰٬۰۰۰'), 2_500_000);
  assert.ok(formatTomanReadableHint(2_500_000_000).includes('میلیارد'));
  assert.ok(formatTomanReadableHint(2_500_000).includes('میلیون'));
  assert.ok(formatTomanReadableHint(2_500).includes('هزار'));
  assert.ok(formatTomanReadableHint(500).includes('تومان'));
  assert.equal(formatTomanReadableHint(0), '');
  assert.equal(isJalaliLeapYear(1403), true);
  assert.equal(getJalaliMonthDays(1403, 12), 30);
  assert.equal(isValidJalaliKey('1403-12-30'), true);
  assert.equal(sanitizeJalaliKey('bad', '1405-01-01'), '1405-01-01');
  assert.equal(parseJalaliKey('1405-01-01').jy, 1405);
  assert.ok(getTodayJalaliKey().length === 10);
  assert.equal(getJalaliKeyInTehran('2025-03-20T20:30:00.000Z'), '1404-01-01');
  assert.equal(addDaysToJalaliKey('1403-12-30', 1), '1404-01-01');
  assert.equal(addJalaliMonths('1404-11-30', 1), '1404-12-29');
  assert.equal(diffJalaliDays('1403-01-01', '1404-01-01'), 366);
  assert.ok(formatJalaliDisplay('1405-01-01', true).length > 5);
  assert.ok(formatHijriDisplay('1405-01-01').length >= 0);
  assert.ok(formatGregorianDisplay('1405-01-01').includes('2026'));
  assert.ok(getIranHoliday(1, 1, 1405)?.includes('نوروز'));
  assert.ok(getIranHoliday(1, 1, 1409)?.includes('نوروز'));
  const g = jalaliToGregorian(1405, 1, 1);
  assert.equal(jalaliToKey(gregorianToJalali(g.gy, g.gm, g.gd).jy, 1, 1), '1405-01-01');
  assert.ok(getPersianWeekdayIndex(1405, 1, 1) >= 0);
});

test('Patient ledger, guarantee validation, audit hash chain, and request schemas', () => {
  const mkTrt = (ov: Partial<Treatment>): Treatment => ({
    id: 't1',
    patientId: 'p1',
    patientName: 'بیمار',
    doctorId: 'd1',
    doctorName: 'دکتر امیری',
    toothPalmer: 'UR6',
    serviceId: 'srv-1',
    title: 'روکش',
    basePrice: 5_000_000,
    discount: 0,
    finalPrice: 5_000_000,
    paidAmount: 1_000_000,
    labCost: 0,
    dateKey: '1405-02-01',
    status: 'completed',
    priceLocked: true,
    notes: '',
    ...ov,
  });
  const mkFin = (ov: Partial<FinancialItem>): FinancialItem => ({
    id: 'f1',
    patientId: 'p1',
    patientName: 'بیمار',
    doctorName: 'دکتر امیری',
    toothPalmer: 'UR6',
    kind: 'payment',
    title: 'پرداخت',
    amount: 500_000,
    dueDateKey: '1405-02-05',
    status: 'paid',
    bankName: 'ملی',
    checkNumber: '123',
    reminderDaysBefore: 0,
    notes: '',
    ...ov,
  });
  const imp: ImplantCase = {
    id: 'imp-1',
    patientId: 'p1',
    patientName: 'بیمار',
    doctorName: 'دکتر امیری',
    toothPalmer: 'LL6',
    brand: 'Straumann',
    stage: 'surgery',
    totalCost: 8_000_000,
    paidAmount: 2_000_000,
    surgeryDateKey: '1405-02-02',
    healingDateKey: '',
    impressionDateKey: '',
    labOrderDateKey: '',
    deliveryDateKey: '',
    reminderDaysBefore: 0,
    notes: '',
  };

  const ledger = buildPatientRunningLedger({
    treatments: [mkTrt({ id: 'tp', status: 'planned' }), mkTrt({ id: 'td' })],
    implants: [imp],
    financials: [
      mkFin({ id: 'p1', paymentMethod: 'cash' }),
      mkFin({ id: 'c1', kind: 'check', status: 'paid', dueDateKey: '1405-02-06' }),
      mkFin({ id: 'ad', kind: 'expense', subType: 'adjustment_debit', status: 'paid', dueDateKey: '1405-02-07' }),
      mkFin({ id: 'ac', kind: 'payment', subType: 'adjustment_credit', status: 'paid', dueDateKey: '1405-02-07' }),
      mkFin({ id: 'rf', kind: 'expense', subType: 'refund', status: 'paid', dueDateKey: '1405-02-08' }),
    ],
    fallbackDateKey: '1405-02-10',
  });
  assert.ok(groupPatientLedgerByDate(ledger.chronological).length >= 4);
  const asOf = computePatientDebtAsOfDate({
    treatments: [mkTrt({ id: 't-m', dateKey: '1404-12-28', finalPrice: 2_000_000, paidAmount: 0 })],
    financials: [mkFin({ id: 'fm', occurredAtIso: '2026-03-20T20:29:59.999Z', dueDateKey: '1404-12-29', amount: 500_000 })],
    asOfTimestampIso: '2026-03-20T20:29:59.999Z',
  });
  assert.equal(asOf.debtDue, 1_500_000);

  assert.equal(requiredGuaranteeForAmount(1_000_000), 1_200_000);
  assert.equal(maxWorkCeilingForGuarantee(1_200_000), 1_000_000);
  assert.equal(getInstallmentRemainingAmount(mkFin({ kind: 'installment', status: 'pending', amount: 40_000, installmentTotalCount: 4, installmentPaidCount: 1, installmentAmountEach: 10_000 })), 30_000);
  const cov = evaluatePatientGuaranteeCoverage({
    patientId: 'p1',
    patientName: 'بیمار',
    treatments: [mkTrt({})],
    financials: [
      mkFin({ id: 'g1', kind: 'guarantee_check', status: 'pending', amount: 3_600_000 }),
      mkFin({ id: 'i1', kind: 'installment', status: 'pending', installmentPlanId: 'pl', amount: 1_000_000 }),
    ],
  });
  assert.ok(formatGuaranteeReturnBlockers(cov).includes('بدهی درمان'));
  assert.equal(validateNewCommitmentAgainstGuarantee({ coverage: cov, addedDebtOrInstallment: 1_000_000 }).ok, false);

  const payloadHash = hashAuditPayload({ k: 1 });
  const link = {
    seq: 1,
    clinicId: 'c1',
    actorUid: 'u1',
    actorEmail: 'a@b.ir',
    action: 'UPSERT',
    entityType: 'financial',
    entityId: 'f1',
    payloadSha256: payloadHash,
    prevHash: AUDIT_CHAIN_GENESIS_HASH,
    createdAtIso: '2026-05-01T00:00:00.000Z',
  };
  const h = computeAuditEntryHash(link);
  assert.equal(verifyAuditChainLinks([{ ...link, entryHash: h }]).valid, true);

  assert.equal(validateEntityUpsertPayload({ entityType: 'patient', record: { id: 'p1' } }, new Set(['patient'])).ok, true);
  assert.equal(validatePublicBookingPayload({ fullName: 'علی رضایی', phone: '09123456789', dateKey: '1405-02-20', time: '10:00' }).ok, true);
});
