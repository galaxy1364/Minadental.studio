/**
 * T-UNI-007: Boundary Values Verification
 * Covers: 0, 1 Rial/Toman, PostgreSQL BIGINT max (9223372036854775807n), MAX_SAFE_INTEGER,
 * discount > 100%, empty / ultra-long strings, emojis, RTL, NaN/Infinity.
 */
import assert from 'node:assert/strict';
import {
  addMoneyBigInt,
  checkAppointmentDomainRules,
  MAX_CLINICAL_TEXT_LENGTH,
  MAX_POSTGRES_BIGINT,
  normalizeIdempotencyKey,
  splitInstallmentsExact,
  validateBigIntMoneyAmount,
  validateFinancialDomainRules,
  validateInventoryDomainRules,
  validateLabOrderDomainRules,
  validateTreatmentDomainRules,
} from '../../src/domain/clinicRules.ts';
import { normalizePersianText } from '../../src/utils/persianNlp.ts';
import { isValidIranianNationalId } from '../../src/utils/iranValidation.ts';
import { buildPatientRunningLedger } from '../../src/utils/patientLedger.ts';
import { Phase2TestRunner } from './junitHelper.ts';

async function main() {
  const runner = new Phase2TestRunner('T-UNI-007', 'Boundary Values & Extreme Inputs Suite');

  await runner.runCase('Handles 0 and 1 Rial/Toman exact minor-unit boundaries cleanly', () => {
    const zeroTrt = validateTreatmentDomainRules(
      { patientName: 'علی', doctorName: 'دکتر امیری', title: 'ویزیت رایگان', basePrice: 0, discount: 0 },
      { isAdmin: false }
    );
    assert.equal(zeroTrt.ok, true);
    if (zeroTrt.ok) assert.equal(zeroTrt.computedFinalPrice, 0);

    const oneRialTrt = validateTreatmentDomainRules(
      { patientName: 'علی', doctorName: 'دکتر امیری', title: 'آزمایش ۱ ریالی', basePrice: 1, discount: 0 },
      { isAdmin: false }
    );
    assert.equal(oneRialTrt.ok, true);
    if (oneRialTrt.ok) assert.equal(oneRialTrt.computedFinalPrice, 1);

    assert.equal(validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: 0 }).ok, true);
    assert.equal(validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: 1 }).ok, true);
    assert.deepEqual(splitInstallmentsExact(0, 3), [0, 0, 0]);
    assert.deepEqual(splitInstallmentsExact(1, 3), [1, 0, 0]);
    assert.equal(validateBigIntMoneyAmount(0n).ok, true);
    assert.equal(validateBigIntMoneyAmount(1n).ok, true);
  });

  await runner.runCase('Enforces PostgreSQL BIGINT max (9223372036854775807n) and JS MAX_SAFE_INTEGER limits', () => {
    assert.equal(MAX_POSTGRES_BIGINT, 9223372036854775807n);
    assert.equal(validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT).ok, true);
    assert.equal(validateBigIntMoneyAmount(MAX_POSTGRES_BIGINT + 1n).ok, false);
    assert.equal(validateBigIntMoneyAmount(-1n).ok, false);
    assert.equal(addMoneyBigInt([MAX_POSTGRES_BIGINT, 0n]), MAX_POSTGRES_BIGINT);
    assert.throws(() => addMoneyBigInt([MAX_POSTGRES_BIGINT, 1n]), RangeError);

    // JS Number.MAX_SAFE_INTEGER accepted, overflow rejected
    assert.equal(
      validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: Number.MAX_SAFE_INTEGER }).ok,
      true
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: Number.MAX_SAFE_INTEGER + 2 }).ok,
      false
    );
    assert.equal(
      validateTreatmentDomainRules(
        {
          patientName: 'بیمار',
          doctorName: 'دکتر',
          title: 'جراحی',
          basePrice: Number.MAX_SAFE_INTEGER,
          labCost: 1000,
        },
        { isAdmin: true }
      ).ok,
      false
    );
  });

  await runner.runCase('Rejects discount > 100% for BOTH secretary and admin while allowing exact 100% only for admin', () => {
    // 150% discount must be rejected even for admin
    const over100Admin = validateTreatmentDomainRules(
      { patientName: 'سارا', doctorName: 'دکتر', title: 'ترمیم', basePrice: 1_000_000, discount: 1_500_000 },
      { isAdmin: true }
    );
    assert.equal(over100Admin.ok, false);
    if (!over100Admin.ok) assert.equal(over100Admin.code, 'INVALID_TREATMENT_DATA');

    // 100% + 1 Rial discount rejected
    const overByOne = validateTreatmentDomainRules(
      { patientName: 'سارا', doctorName: 'دکتر', title: 'ترمیم', basePrice: 1_000_000, discount: 1_000_001 },
      { isAdmin: true }
    );
    assert.equal(overByOne.ok, false);

    // Non-zero discount on 0 gross rejected
    const zeroGrossDiscount = validateTreatmentDomainRules(
      { patientName: 'سارا', doctorName: 'دکتر', title: 'ویزیت', basePrice: 0, discount: 1 },
      { isAdmin: false }
    );
    assert.equal(zeroGrossDiscount.ok, false);

    // Exact 100% discount allowed for admin (finalPrice=0), forbidden for secretary
    const exact100Admin = validateTreatmentDomainRules(
      { patientName: 'سارا', doctorName: 'دکتر', title: 'ترمیم', basePrice: 1_000_000, discount: 1_000_000 },
      { isAdmin: true }
    );
    assert.equal(exact100Admin.ok, true);
    if (exact100Admin.ok) assert.equal(exact100Admin.computedFinalPrice, 0);

    const exact100Sec = validateTreatmentDomainRules(
      { patientName: 'سارا', doctorName: 'دکتر', title: 'ترمیم', basePrice: 1_000_000, discount: 1_000_000 },
      { isAdmin: false, maxSecretaryDiscountPercent: 10 }
    );
    assert.equal(exact100Sec.ok, false);
    if (!exact100Sec.ok) assert.equal(exact100Sec.code, 'FORBIDDEN_DISCOUNT_LIMIT');
  });

  await runner.runCase('Rejects empty, whitespace-only, and ultra-long (100,000-char) strings cleanly without ReDoS', () => {
    const huge = 'الف'.repeat(100_000);
    const overLimit = 'ب'.repeat(MAX_CLINICAL_TEXT_LENGTH + 1);

    assert.equal(
      validateTreatmentDomainRules({ patientName: '', doctorName: 'دکتر', title: 'ترمیم', basePrice: 100 }, { isAdmin: true }).ok,
      false
    );
    assert.equal(
      validateTreatmentDomainRules({ patientName: '   ', doctorName: 'دکتر', title: 'ترمیم', basePrice: 100 }, { isAdmin: true }).ok,
      false
    );
    assert.equal(
      validateTreatmentDomainRules({ patientName: overLimit, doctorName: 'دکتر', title: 'ترمیم', basePrice: 100 }, { isAdmin: true }).ok,
      false
    );
    assert.equal(
      validateFinancialDomainRules({ kind: 'payment', status: 'paid', title: huge, amount: 1000 }).ok,
      false
    );
    assert.equal(isValidIranianNationalId(''), false);
    assert.equal(isValidIranianNationalId(huge), false);
    assert.equal(normalizeIdempotencyKey(''), null);
    assert.equal(normalizeIdempotencyKey('a'.repeat(100_000)), null);
  });

  await runner.runCase('Handles emojis, RTL markers, SQL-meta strings, NaN, Infinity, and negative values safely', () => {
    const emojiNote = '🦷 ترمیم دندان علی\u200cرضا 😊✨';
    assert.equal(normalizePersianText(emojiNote, { preserveZwnj: true }), emojiNote);
    assert.equal(
      validateTreatmentDomainRules(
        { patientName: 'علی😊', doctorName: 'دکتر امیری', title: '🦷 جرمگیری', basePrice: 500_000 },
        { isAdmin: true }
      ).ok,
      true
    );

    // SQL-meta and emojis rejected in idempotency key and national ID
    assert.equal(normalizeIdempotencyKey("'; DROP TABLE patients; --"), null);
    assert.equal(normalizeIdempotencyKey('key-🦷-12345678'), null);
    assert.equal(isValidIranianNationalId('🦷1234567890'), false);

    // Negative, NaN, Infinity rejected across domain validators
    for (const bad of [-1, -0.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(validateFinancialDomainRules({ kind: 'payment', status: 'paid', amount: bad }).ok, false);
      assert.equal(validateInventoryDomainRules({ name: 'دستکش', quantity: bad, minQuantity: 0 }).ok, false);
      assert.equal(validateLabOrderDomainRules({ patientName: 'بیمار', workType: 'روکش', cost: bad }).ok, false);
    }

    // Extreme appointment durations safely clamped to [15..240]
    const lowDur = checkAppointmentDomainRules(
      { id: 'a1', patientId: 'p1', dateKey: '1405-02-15', time: '09:00', durationMin: 1, status: 'scheduled' },
      []
    );
    assert.equal(lowDur.ok, true);
    if (lowDur.ok) assert.equal(lowDur.durationMin, 15);

    const highDur = checkAppointmentDomainRules(
      { id: 'a2', patientId: 'p2', dateKey: '1405-02-15', time: '09:00', durationMin: 99999, status: 'scheduled' },
      []
    );
    assert.equal(highDur.ok, true);
    if (highDur.ok) assert.equal(highDur.durationMin, 240);

    // Empty ledger produces exact zero state
    const emptyLedger = buildPatientRunningLedger({ treatments: [], financials: [], fallbackDateKey: '1405-02-15' });
    assert.equal(emptyLedger.finalBalance, 0);
    assert.equal(emptyLedger.chronological.length, 0);
  });

  await runner.verifyRedProof('Broken discount validator allowing 150% discount fails boundary check', () => {
    const brokenValidate = (base: number, disc: number) => ({ ok: true, finalPrice: Math.max(0, base - disc) });
    assert.equal(brokenValidate(1_000_000, 1_500_000).ok, false);
  });

  runner.finish();
}

main();
