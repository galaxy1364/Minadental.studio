/**
 * T-UNI-002: Iranian National ID (کد ملی) Mod-11 Checksum Validation
 * Verifies 100 valid reference codes AND 100 invalid reference codes against independent oracle.
 */
import assert from 'node:assert/strict';
import { isValidIranianNationalId } from '../../src/utils/iranValidation.ts';
import { toPersianDigits } from '../../src/utils/jalali.ts';
import { Phase2TestRunner } from './junitHelper.ts';

function computeOfficialMod11CheckDigit(firstNine: string): number {
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(firstNine[i]) * (10 - i);
  }
  const rem = sum % 11;
  return rem < 2 ? rem : 11 - rem;
}

function build100ValidReferenceIds(): string[] {
  const valid: string[] = [];
  // Diverse official Iranian city prefixes (Tehran 001..008, Mashhad 092, Isfahan 127, Shiraz 228, Tabriz 136, etc.)
  const prefixes = ['001', '002', '004', '006', '007', '008', '045', '092', '127', '136', '228', '259', '325', '387', '432', '498', '556', '614', '702', '819'];
  let seq = 102345;
  while (valid.length < 100) {
    const prefix = prefixes[valid.length % prefixes.length];
    const body = String(seq).padStart(6, '0').slice(0, 6);
    const firstNine = `${prefix}${body}`;
    seq += 7919; // prime stride for broad mod-11 remainder coverage
    const check = computeOfficialMod11CheckDigit(firstNine);
    const full = `${firstNine}${check}`;
    if (/^(\d)\1{9}$/.test(full)) continue;
    valid.push(full);
  }
  return valid;
}

function build100InvalidReferenceIds(validIds: string[]): string[] {
  const invalid: string[] = [];
  // 1) All 10 repeated-digit patterns (0000000000 .. 9999999999) — legally invalid even when mod-11 holds
  for (let d = 0; d <= 9; d += 1) {
    invalid.push(String(d).repeat(10));
  }
  // 2) 60 codes with corrupted check digit (+1 mod 10)
  for (let i = 0; i < 60; i += 1) {
    const base = validIds[i];
    const badCheck = (Number(base[9]) + 1) % 10;
    invalid.push(`${base.slice(0, 9)}${badCheck}`);
  }
  // 3) 10 too-short codes (9 digits or fewer)
  for (let i = 0; i < 10; i += 1) {
    invalid.push(validIds[i].slice(0, 9 - (i % 3)));
  }
  // 4) 10 too-long codes (11 digits)
  for (let i = 0; i < 10; i += 1) {
    invalid.push(`${validIds[i]}${i % 10}`);
  }
  // 5) 10 non-numeric / embedded letters / empty / emoji inputs
  invalid.push(
    '',
    '   ',
    'abcdefghij',
    `abc${validIds[0]}`,
    `${validIds[1]}xyz`,
    `${validIds[2].slice(0, 5)}🦷${validIds[2].slice(5)}`,
    '001234567!',
    '001234567.',
    'NaN',
    'null'
  );
  return invalid;
}

async function main() {
  const runner = new Phase2TestRunner('T-UNI-002', 'Iranian National ID Validation Suite');
  const valid100 = build100ValidReferenceIds();
  const invalid100 = build100InvalidReferenceIds(valid100);

  await runner.runCase('Reference corpus covers all mod-11 remainder classes (0..10) with exactly 100 valid and 100 invalid codes', () => {
    assert.equal(valid100.length, 100);
    assert.equal(invalid100.length, 100);
    assert.equal(new Set(valid100).size, 100, 'Expected 100 unique valid IDs');
    const remainders = new Set<number>();
    for (const id of valid100) {
      let sum = 0;
      for (let i = 0; i < 9; i += 1) sum += Number(id[i]) * (10 - i);
      remainders.add(sum % 11);
    }
    assert.equal(remainders.size, 11, `Expected all 11 mod-11 remainder classes, got ${remainders.size}`);
  });

  await runner.runCase('Accepts all 100 valid reference Iranian National IDs (ASCII)', () => {
    for (const id of valid100) {
      assert.equal(isValidIranianNationalId(id), true, `Valid ID rejected: ${id}`);
    }
  });

  await runner.runCase('Accepts valid IDs written with Persian digits, Arabic-Indic digits, spaces, and hyphens', () => {
    const sample = valid100[0];
    const persian = toPersianDigits(sample);
    const arabic = sample.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    const hyphenated = `${sample.slice(0, 3)}-${sample.slice(3, 9)}-${sample.slice(9)}`;
    const spaced = `  ${persian.slice(0, 3)} ${persian.slice(3, 9)} ${persian.slice(9)}  `;
    assert.equal(isValidIranianNationalId(persian), true);
    assert.equal(isValidIranianNationalId(arabic), true);
    assert.equal(isValidIranianNationalId(hyphenated), true);
    assert.equal(isValidIranianNationalId(spaced), true);
  });

  await runner.runCase('Rejects all 100 invalid reference National IDs (repeated, bad check digit, bad length, embedded letters)', () => {
    for (const bad of invalid100) {
      assert.equal(isValidIranianNationalId(bad), false, `Invalid ID accepted: "${bad}"`);
    }
  });

  await runner.verifyRedProof('Validator ignoring repeated-digit ban fails on 1111111111', () => {
    const brokenValidate = (code: string) => {
      let sum = 0;
      for (let i = 0; i < 9; i += 1) sum += Number(code[i]) * (10 - i);
      const rem = sum % 11;
      const check = Number(code[9]);
      return rem < 2 ? check === rem : check === 11 - rem;
    };
    assert.equal(brokenValidate('1111111111'), false);
  });

  runner.finish();
}

main();
