import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isValidJalaliDateKeyPure,
  normalizePersianTextPure,
  validatePatientDomainRules,
  validateTreatmentDomainRules,
} from '../src/domain/clinicRules.ts';
import {
  calculateJalaliAge,
  isPediatricPatient,
  isValidForeignId,
  isValidIranianNationalId,
  normalizeIranianMobile,
} from '../src/utils/iranValidation.ts';
import { normalizePalmerFromText } from '../src/utils/persianNlp.ts';

const SEED = Number(process.env.TEST_SEED || '14050101') >>> 0;

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toPersianDigitsLocal(str: string): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/\d/g, (d) => map[Number(d)] ?? d);
}

function buildValidNationalId(nineDigits: string): string {
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(nineDigits[i]) * (10 - i);
  const rem = sum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${nineDigits}${check}`;
}

test('M02-REG-001: validatePatientDomainRules accepts +98/0098/98/Persian digits and rejects punctuation names & dirty nationalIds', () => {
  const validNat = buildValidNationalId('001234567');
  assert.equal(isValidIranianNationalId(validNat), true);

  assert.equal(
    validatePatientDomainRules({ fullName: 'سارا محمدی‌زاده', phone: '+989990001122', nationalId: validNat }).ok,
    true
  );
  assert.equal(
    validatePatientDomainRules({ fullName: 'امیرعلی کاظمی', phone: '۰۰۹۸۹۹۹۰۰۰۱۱۴۴', nationalId: validNat }).ok,
    true
  );
  assert.equal(
    validatePatientDomainRules({ fullName: 'نگار کریمی', phone: '989990001155', nationalId: validNat }).ok,
    true
  );
  // BUG-M02-002: digit/punctuation-only name rejected
  assert.equal(validatePatientDomainRules({ fullName: '12345', phone: '09990001122' }).ok, false);
  assert.equal(validatePatientDomainRules({ fullName: '---', phone: '09990001122' }).ok, false);
  // BUG-M02-003: letters inside nationalId rejected
  assert.equal(
    validatePatientDomainRules({ fullName: 'رضا یوسفی', phone: '09990001122', nationalId: `${validNat.slice(0, 3)}A${validNat.slice(3)}` }).ok,
    false
  );
  // Leading zero preserved and repeated digits rejected
  assert.equal(isValidIranianNationalId('0000000000'), false);
  assert.equal(isValidIranianNationalId('1111111111'), false);
  // Foreign ID & Pediatric checks
  assert.equal(isValidForeignId('AB1234567'), true);
  assert.equal(isValidForeignId('12'), false);
  assert.equal(calculateJalaliAge('1398', 1405), 7);
  assert.equal(isPediatricPatient('1398', 1405), true);
  assert.equal(isPediatricPatient('1364', 1405), false);
});

test('M02-20K: deterministic 20,000 unique patient validation combinations', () => {
  const rand = createPrng(SEED ^ 0x20202);
  const seen = new Set<string>();
  const names = [
    'سارا محمدی‌زاده', 'اميرعلي كاظمي', 'نگار کریمی', 'رضا یوسفی',
    'مینا جلالی', 'آ', '12345', '---', 'علی', 'زهرا رضایی‌نژاد',
  ];
  const phoneShapes = [
    (s: string) => `09${s}`,
    (s: string) => `+989${s}`,
    (s: string) => `00989${s}`,
    (s: string) => `989${s}`,
    (s: string) => toPersianDigitsLocal(`09${s}`),
    (s: string) => `021${s.slice(0, 8)}`, // landline must fail mobile validation
    (s: string) => `09${s.slice(0, 7)}`, // too short
  ];

  let count = 0;
  let seq = 100_000_000;
  while (count < 20_000) {
    seq += 1 + Math.floor(rand() * 7);
    const name = names[Math.floor(rand() * names.length)];
    const suffix = String(seq).slice(-9).padStart(9, '0');
    const shapeIdx = Math.floor(rand() * phoneShapes.length);
    const phone = phoneShapes[shapeIdx](suffix);
    const natMode = count % 5;
    let nationalId = '';
    if (natMode === 1) {
      const nine = `00${String((seq * 3) % 10_000_000).padStart(7, '0')}`;
      nationalId = buildValidNationalId(nine);
    } else if (natMode === 2) {
      const nine = String((seq * 5) % 1_000_000_000).padStart(9, '0');
      const valid = buildValidNationalId(nine);
      const badLast = String((Number(valid[9]) + 1) % 10);
      nationalId = `${nine}${badLast}`;
    } else if (natMode === 3) {
      nationalId = '1'.repeat(10);
    } else if (natMode === 4) {
      const nine = String((seq * 7) % 1_000_000_000).padStart(9, '0');
      nationalId = `${buildValidNationalId(nine)}X`;
    }

    const sig = `${name}|${phone}|${nationalId}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const res = validatePatientDomainRules({ fullName: name, phone, nationalId });
    const letters = (name.trim().match(/\p{L}/gu) || []).length;
    const normPhone = normalizeIranianMobile(phone);
    const expectedOk =
      name.trim().length >= 2 &&
      letters >= 2 &&
      /^09\d{9}$/.test(normPhone) &&
      (nationalId === '' || isValidIranianNationalId(nationalId));

    assert.equal(res.ok, expectedOk, `Patient oracle mismatch for ${sig}`);
    assert.equal(
      normalizePersianTextPure(name).includes('ي') || normalizePersianTextPure(name).includes('ك'),
      false
    );
    count += 1;
  }

  console.log(
    JSON.stringify({
      suite: 'M02-patients-20k',
      seed: SEED,
      tz: process.env.TZ || 'unset',
      totalUniqueCombinations: count,
      uniqueSignatures: seen.size,
    })
  );
});

test('M03-20K: deterministic 20,000 unique treatment pricing, discount cap & Palmer notation combinations', () => {
  const rand = createPrng(SEED ^ 0x30303);
  const seen = new Set<string>();
  const titles = [
    'عصب‌کشی مولر اول', 'روکش زیرکونیا', 'ترمیم کامپوزیت', 'جراحی عقل نهفته', '', 'x'.repeat(505),
  ];
  const doctors = ['دکتر آرش کریمی', 'دکتر لیلا یوسفی', ''];
  const patients = ['بیمار آزمایشی الف', 'سارا محمدی‌زاده', ''];
  const dates = ['1403-12-30', '1404-12-30', '1405-01-15', '1405-06-31', '1405-07-31', undefined];
  const quads: Array<[string, string]> = [
    ['UR', 'بالا راست'],
    ['UL', 'بالا چپ'],
    ['LR', 'پایین راست'],
    ['LL', 'پایین چپ'],
  ];

  // Quick exhaustive Palmer check for all 52 permanent + deciduous teeth
  for (const [code, fa] of quads) {
    for (const num of ['1', '2', '3', '4', '5', '6', '7', '8']) {
      assert.equal(normalizePalmerFromText(`${code} ${num}`), `${code} ${num}`);
      assert.equal(normalizePalmerFromText(`${fa} ${num}`), `${code} ${num}`);
    }
    for (const dec of ['A', 'B', 'C', 'D', 'E']) {
      assert.equal(normalizePalmerFromText(`${code} ${dec}`), `${code} ${dec}`);
    }
  }

  let count = 0;
  while (count < 20_000) {
    const title = titles[rand() < 0.9 ? Math.floor(rand() * 4) : 4 + Math.floor(rand() * 2)];
    const doctorName = doctors[rand() < 0.92 ? Math.floor(rand() * 2) : 2];
    const patientName = patients[rand() < 0.92 ? Math.floor(rand() * 2) : 2];
    const dateKey = dates[Math.floor(rand() * dates.length)];
    const basePrice = rand() < 0.04 ? -500_000 : Math.floor(rand() * 40_000_000);
    const labCost = rand() < 0.02 ? -1 : Math.floor(rand() * 8_000_000);
    const materialCost = Math.floor(rand() * 4_000_000);
    const otherCost = Math.floor(rand() * 1_500_000);
    const gross = basePrice + labCost + materialCost + otherCost;
    const discountPct = rand() < 0.06 ? 105 : Math.floor(rand() * 40);
    const discount = gross > 0 ? Math.round((gross * discountPct) / 100) : 0;
    const paidAmount = Math.floor(rand() * Math.max(1, gross));
    const isAdmin = rand() < 0.45;
    const maxSecPct = [5, 10, 15, 20][Math.floor(rand() * 4)];

    const sig = `${title.length}|${doctorName}|${patientName}|${dateKey}|${basePrice}|${labCost}|${materialCost}|${otherCost}|${discount}|${paidAmount}|${isAdmin}|${maxSecPct}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const res = validateTreatmentDomainRules(
      { title, doctorName, patientName, dateKey, basePrice, labCost, materialCost, otherCost, discount, paidAmount },
      { isAdmin, maxSecretaryDiscountPercent: maxSecPct }
    );

    const textOk =
      title.trim().length > 0 && title.trim().length <= 500 &&
      patientName.trim().length > 0 && patientName.trim().length <= 500 &&
      doctorName.trim().length > 0 && doctorName.trim().length <= 500;
    const dateOk = !dateKey || isValidJalaliDateKeyPure(dateKey);
    const numsOk = [basePrice, labCost, materialCost, otherCost, discount, paidAmount].every(
      (v) => Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER
    );

    if (!textOk || !dateOk || !numsOk) {
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.code, 'INVALID_TREATMENT_DATA');
    } else if (discount > Math.round(gross)) {
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.code, 'INVALID_TREATMENT_DATA');
    } else if (!isAdmin && discount > 0 && Math.round(gross) > 0 && Math.round((discount / Math.round(gross)) * 100) > maxSecPct) {
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.code, 'FORBIDDEN_DISCOUNT_LIMIT');
    } else {
      assert.equal(res.ok, true);
      if (res.ok) {
        assert.equal(res.computedGross, Math.round(gross));
        assert.equal(res.computedFinalPrice, Math.max(0, Math.round(gross) - discount));
      }
    }
    count += 1;
  }

  console.log(
    JSON.stringify({
      suite: 'M03-treatments-20k',
      seed: SEED,
      tz: process.env.TZ || 'unset',
      totalUniqueCombinations: count,
      uniqueSignatures: seen.size,
      palmerExhaustiveChecks: 52,
    })
  );
});
