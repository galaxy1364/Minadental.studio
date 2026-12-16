/**
 * T-UNI-001: Persian Normalization (ي/ی, ك/ک, Persian/Arabic/Latin digits 0-9, ZWNJ نیم‌فاصله)
 */
import assert from 'node:assert/strict';
import {
  normalizePersianPhrase,
  normalizePersianText,
  parsePersianNumberWords,
} from '../../src/utils/persianNlp.ts';
import { toAsciiDigits } from '../../src/utils/iranValidation.ts';
import { toEnglishDigits, toPersianDigits } from '../../src/utils/jalali.ts';
import { Phase2TestRunner } from './junitHelper.ts';

async function main() {
  const runner = new Phase2TestRunner('T-UNI-001', 'Persian Normalization Unit Suite');

  await runner.runCase('Converts Arabic Yeh (ي) and Alef-Maksura (ى) to Persian ی', () => {
    assert.equal(normalizePersianText('علي رضايي', { preserveZwnj: true }), 'علی رضایی');
    assert.equal(normalizePersianText('موسى كاظمي', { preserveZwnj: true }), 'موسی کاظمی');
    assert.equal(normalizePersianPhrase('سارا كريمي'), 'سارا کریمی');
  });

  await runner.runCase('Converts Arabic Kaf (ك) and Swash Kaf (ڪ) to Persian ک', () => {
    assert.equal(normalizePersianText('دكتر كريمي', { preserveZwnj: true }), 'دکتر کریمی');
    assert.equal(normalizePersianText('ڪامپوزيت دنداني', { preserveZwnj: true }), 'کامپوزیت دندانی');
    assert.equal(normalizePersianPhrase('چك صيادي بانك ملي'), 'چک صیادی بانک ملی');
  });

  await runner.runCase('Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII 0-9 identically', () => {
    assert.equal(toEnglishDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
    assert.equal(toEnglishDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
    assert.equal(toAsciiDigits('۰۹۱۲-٣٤٥-6789'), '0912-345-6789');
    assert.equal(normalizePersianText('کد ۰۹۱۲٣٤٥6789'), 'کد 09123456789');
    assert.equal(toPersianDigits('0123456789'), '۰۱۲۳۴۵۶۷۸۹');
  });

  await runner.runCase('Normalizes ZWNJ (نیم‌فاصله) in preserve mode and search/phrase mode', () => {
    // Preserve canonical single ZWNJ inside compound words
    assert.equal(normalizePersianText('می\u200cخواهم', { preserveZwnj: true }), 'می\u200cخواهم');
    assert.equal(normalizePersianText('می\u200c\u200c\u200cخواهم', { preserveZwnj: true }), 'می\u200cخواهم');
    assert.equal(normalizePersianText('\u200cایمپلنت\u200c', { preserveZwnj: true }), 'ایمپلنت');
    assert.equal(normalizePersianText('دندان \u200cپزشکی', { preserveZwnj: true }), 'دندان پزشکی');
    // Search/phrase mode converts ZWNJ to single space for unified matching
    assert.equal(normalizePersianPhrase('بیست\u200cودوم'), 'بیست ودوم');
    assert.equal(normalizePersianPhrase('درمان\u200cریشه   کانال\u200cها'), 'درمان ریشه کانال ها');
  });

  await runner.runCase('Strips Arabic tatweel (ـ) and diacritics (harakat) without corrupting Persian letters', () => {
    assert.equal(normalizePersianText('مُحَمَّدِی', { preserveZwnj: true }), 'محمدی');
    assert.equal(normalizePersianText('دکتــــر کریــــمی', { preserveZwnj: true }), 'دکتر کریمی');
    assert.equal(normalizePersianText('آذر آبان', { preserveZwnj: true }), 'آذر آبان');
  });

  await runner.runCase('Normalization is strictly idempotent: f(f(x)) === f(x)', () => {
    const samples = [
      '  دكتر مهدي اميري — ۰۹۱۲٣٤٥6789  ',
      'مي\u200cخواهم نوبت\u200cدهي   ۱۴۰۵/۰۲/۱۵',
      'چك\u200cهاي صيادي بانك ملي ٠١٢٣٤٥٦٧٨٩',
      '',
      '   ',
    ];
    for (const s of samples) {
      const p1 = normalizePersianText(s, { preserveZwnj: true });
      const p2 = normalizePersianText(p1, { preserveZwnj: true });
      assert.equal(p2, p1, `preserveZwnj not idempotent for "${s}"`);

      const s1 = normalizePersianPhrase(s);
      const s2 = normalizePersianPhrase(s1);
      assert.equal(s2, s1, `phrase mode not idempotent for "${s}"`);
    }
  });

  await runner.runCase('Parses mixed Arabic/Persian number words after normalization', () => {
    assert.equal(parsePersianNumberWords('شانزدهم'), 16);
    assert.equal(parsePersianNumberWords('شماره ۴۵'), 45);
    assert.equal(parsePersianNumberWords('روز ٠٩'), 9);
    assert.equal(parsePersianNumberWords('بيست و دوم'), 22);
  });

  await runner.verifyRedProof('Broken identity normalizer fails Arabic Yeh/Kaf & digit check', () => {
    const brokenNormalize = (s: string) => s.trim();
    assert.equal(brokenNormalize('علي كاظمي ۰۹۱۲'), 'علی کاظمی 0912');
  });

  runner.finish();
}

main();
