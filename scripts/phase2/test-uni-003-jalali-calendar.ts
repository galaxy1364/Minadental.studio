/**
 * T-UNI-003: Jalali <-> Gregorian Conversion, Leap Years, 29/30 Esfand -> 1 Farvardin, Asia/Tehran
 */
import assert from 'node:assert/strict';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  diffJalaliDays,
  getJalaliKeyInTehran,
  getJalaliMonthDays,
  gregorianToJalali,
  isJalaliLeapYear,
  isValidJalaliKey,
  jalaliToGregorian,
  jalaliToKey,
} from '../../src/utils/jalali.ts';
import {
  isLeapJalaliYearPure,
  isValidJalaliDateKeyPure,
} from '../../src/domain/clinicRules.ts';
import { Phase2TestRunner } from './junitHelper.ts';

async function main() {
  const runner = new Phase2TestRunner('T-UNI-003', 'Jalali Calendar & Asia/Tehran Suite');

  await runner.runCase('Verifies authoritative astronomical anchor dates (Nowruz & Gregorian equivalents)', () => {
    const anchors: Array<{ j: [number, number, number]; g: [number, number, number] }> = [
      { j: [1378, 12, 29], g: [2000, 3, 19] },
      { j: [1379, 1, 1], g: [2000, 3, 20] },
      { j: [1399, 12, 30], g: [2021, 3, 20] }, // 1399 leap
      { j: [1400, 1, 1], g: [2021, 3, 21] },
      { j: [1402, 12, 29], g: [2024, 3, 19] }, // 1402 non-leap
      { j: [1403, 1, 1], g: [2024, 3, 20] },
      { j: [1403, 12, 30], g: [2025, 3, 20] }, // 1403 leap (30 Esfand!)
      { j: [1404, 1, 1], g: [2025, 3, 21] },
      { j: [1404, 12, 29], g: [2026, 3, 20] }, // 1404 non-leap
      { j: [1405, 1, 1], g: [2026, 3, 21] },
      { j: [1408, 12, 30], g: [2030, 3, 20] }, // 1408 leap
      { j: [1409, 1, 1], g: [2030, 3, 21] },
    ];
    for (const a of anchors) {
      const g = jalaliToGregorian(a.j[0], a.j[1], a.j[2]);
      assert.deepEqual([g.gy, g.gm, g.gd], a.g, `J->G mismatch for ${a.j.join('-')}`);
      const j = gregorianToJalali(a.g[0], a.g[1], a.g[2]);
      assert.deepEqual([j.jy, j.jm, j.jd], a.j, `G->J mismatch for ${a.g.join('-')}`);
    }
  });

  await runner.runCase('Round-trips every single day across 100 full years (1950-01-01 to 2050-01-01, 36,525 days)', () => {
    const startUtc = Date.UTC(1950, 0, 1);
    const endUtc = Date.UTC(2050, 0, 1);
    let count = 0;
    for (let ms = startUtc; ms <= endUtc; ms += 86_400_000) {
      const d = new Date(ms);
      const gy = d.getUTCFullYear();
      const gm = d.getUTCMonth() + 1;
      const gd = d.getUTCDate();
      const j = gregorianToJalali(gy, gm, gd);
      const back = jalaliToGregorian(j.jy, j.jm, j.jd);
      assert.equal(back.gy, gy);
      assert.equal(back.gm, gm);
      assert.equal(back.gd, gd);
      count += 1;
    }
    assert.equal(count, 36526);
  });

  await runner.runCase('Enforces exact leap years and 29/30 Esfand validity with 100% parity between jalali.ts & clinicRules.ts', () => {
    for (let jy = 1300; jy <= 1500; jy += 1) {
      const leapLib = isJalaliLeapYear(jy);
      const leapPure = isLeapJalaliYearPure(jy);
      assert.equal(leapPure, leapLib, `Leap parity mismatch at ${jy}`);
      assert.equal(getJalaliMonthDays(jy, 12), leapLib ? 30 : 29);
      assert.equal(isValidJalaliKey(`${jy}-12-29`), true);
      assert.equal(isValidJalaliKey(`${jy}-12-30`), leapLib);
      assert.equal(isValidJalaliDateKeyPure(`${jy}-12-30`), leapLib);
    }
  });

  await runner.runCase('Transitions 29/30 Esfand -> 1 Farvardin and month clamping accurately', () => {
    // Leap year 1403: 1403-12-29 + 1 = 1403-12-30; + 1 = 1404-01-01
    assert.equal(addDaysToJalaliKey('1403-12-29', 1), '1403-12-30');
    assert.equal(addDaysToJalaliKey('1403-12-30', 1), '1404-01-01');
    assert.equal(addDaysToJalaliKey('1404-01-01', -1), '1403-12-30');
    assert.equal(diffJalaliDays('1403-01-01', '1404-01-01'), 366);

    // Non-leap year 1404: 1404-12-29 + 1 = 1405-01-01 (no 30 Esfand!)
    assert.equal(addDaysToJalaliKey('1404-12-29', 1), '1405-01-01');
    assert.equal(addDaysToJalaliKey('1405-01-01', -1), '1404-12-29');
    assert.equal(diffJalaliDays('1404-01-01', '1405-01-01'), 365);

    // Month addition clamping: 31 Shahrivar + 1 month -> 30 Mehr; 30 Bahman + 1 month in non-leap -> 29 Esfand
    assert.equal(addJalaliMonths('1405-06-31', 1), '1405-07-30');
    assert.equal(addJalaliMonths('1404-11-30', 1), '1404-12-29');
    assert.equal(addJalaliMonths('1403-11-30', 1), '1403-12-30');
  });

  await runner.runCase('Resolves exact Asia/Tehran (+03:30) midnight boundaries across Nowruz & Esfand', () => {
    // 2025-03-20T20:29:59Z = 2025-03-20 23:59:59+03:30 -> 1403-12-30 (leap year final second!)
    assert.equal(getJalaliKeyInTehran('2025-03-20T20:29:59.999Z'), '1403-12-30');
    // 2025-03-20T20:30:00Z = 2025-03-21 00:00:00+03:30 -> 1404-01-01 (Nowruz 1404!)
    assert.equal(getJalaliKeyInTehran('2025-03-20T20:30:00.000Z'), '1404-01-01');

    // Non-leap year 1404 -> 1405 midnight transition
    assert.equal(getJalaliKeyInTehran('2026-03-20T20:29:59.999Z'), '1404-12-29');
    assert.equal(getJalaliKeyInTehran('2026-03-20T20:30:00.000Z'), '1405-01-01');

    // Verify jalaliToKey zero-padding
    assert.equal(jalaliToKey(1405, 1, 5), '1405-01-05');
  });

  await runner.verifyRedProof('Treating non-leap 1404 as 30-day Esfand triggers assertion failure', () => {
    const brokenIsValid = (key: string) => /^1404-12-30$/.test(key);
    assert.equal(brokenIsValid('1404-12-30'), false);
  });

  runner.finish();
}

main();
