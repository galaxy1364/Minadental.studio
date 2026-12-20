import {
  addDaysToJalaliKey,
  getJalaliMonthDays,
  getPersianWeekdayIndex,
  getTodayJalaliKey,
  jalaliToKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  PERSIAN_WEEKDAYS,
  toEnglishDigits,
  toPersianDigits,
} from './jalali';

export interface ParsedPersianDateResult {
  dateKey: string;
  matched: boolean;
  ambiguousWarning?: string;
  explanation: string;
}

const ORDINAL_DAY_WORDS: Array<[string, number]> = [
  ['سی و یکم', 31],
  ['سی‌ویکم', 31],
  ['سی ام', 30],
  ['سی‌ام', 30],
  ['بیست و نهم', 29],
  ['بیست‌ونهم', 29],
  ['بیست و هشتم', 28],
  ['بیست‌وهشتم', 28],
  ['بیست و هفتم', 27],
  ['بیست‌وهفتم', 27],
  ['بیست و ششم', 26],
  ['بیست‌وششم', 26],
  ['بیست و پنجم', 25],
  ['بیست‌وپنجم', 25],
  ['بیست و چهارم', 24],
  ['بیست‌وچهارم', 24],
  ['بیست و سوم', 23],
  ['بیست‌وسوم', 23],
  ['بیست و دوم', 22],
  ['بیست‌ودوم', 22],
  ['بیست و یکم', 21],
  ['بیست‌ویکم', 21],
  ['بیستم', 20],
  ['نوزدهم', 19],
  ['هجدهم', 18],
  ['هفدهم', 17],
  ['شانزدهم', 16],
  ['شازدهم', 16],
  ['پانزدهم', 15],
  ['پونزدهم', 15],
  ['چهاردهم', 14],
  ['سیزدهم', 13],
  ['دوازدهم', 12],
  ['یازدهم', 11],
  ['دهم', 10],
  ['نهم', 9],
  ['هشتم', 8],
  ['هفتم', 7],
  ['ششم', 6],
  ['پنجم', 5],
  ['چهارم', 4],
  ['سوم', 3],
  ['دوم', 2],
  ['یکم', 1],
  ['اول', 1],
];

const CARDINAL_WORDS: Record<string, number> = {
  یک: 1,
  یه: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  شیش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  یازده: 11,
  دوازده: 12,
  سیزده: 13,
  چهارده: 14,
  پانزده: 15,
  پونزده: 15,
  شانزده: 16,
  شازده: 16,
  هفده: 17,
  هجده: 18,
  نوزده: 19,
  بیست: 20,
  سی: 30,
  چهل: 40,
  چهل‌وپنج: 45,
  پنجاه: 50,
  شصت: 60,
  هفتاد: 70,
  هشتاد: 80,
  نود: 90,
  صد: 100,
};

/**
 * Canonical Persian normalizer:
 * - Arabic Yeh/Alef-Maksura (ي, ى) -> Persian ی
 * - Arabic/Swash Kaf (ك, ڪ) -> Persian ک
 * - Persian (۰-۹) & Arabic-Indic (٠-٩) digits -> ASCII 0-9
 * - Strips Arabic tatweel (\u0640) and harakat diacritics (\u064B-\u065F, \u0670)
 * - Handles ZWNJ (\u200c): preserves single canonical ZWNJ inside words when preserveZwnj=true,
 *   or converts to space for search/phrase matching when preserveZwnj=false.
 */
export function normalizePersianText(
  input: string,
  opts?: { preserveZwnj?: boolean }
): string {
  const preserveZwnj = opts?.preserveZwnj ?? false;
  let out = toEnglishDigits(String(input ?? ''))
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/[\u0643\u06AA]/g, 'ک')
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '');

  if (preserveZwnj) {
    out = out
      .replace(/\u200c+/g, '\u200c')
      .replace(/\s*\u200c\s*/g, (m) => (/\s/.test(m) ? ' ' : '\u200c'))
      .replace(/^\u200c+|\u200c+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  } else {
    out = out
      .replace(/\u200c+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return out;
}

export function normalizePersianPhrase(input: string): string {
  return normalizePersianText(input, { preserveZwnj: false });
}

/**
 * Search-oriented Persian/Arabic/Latin normalizer:
 * - Unifies Arabic Yeh/Kaf/Teh-Marbuta/Alef variants (ي ى ئ -> ی, ك ڪ -> ک, ة -> ه, آ أ إ -> ا)
 * - Converts Persian & Arabic-Indic digits to ASCII 0-9
 * - Collapses ZWNJ (\u200c) and whitespace so "عصب‌کشی" matches "عصب کشی" and "عصب كشي"
 * - Lowercases Latin text for Palmer codes, barcodes, and implant brands
 */
export function normalizePersianSearch(input: string | null | undefined): string {
  return normalizePersianText(String(input ?? ''), { preserveZwnj: false })
    .replace(/ئ/g, 'ی')
    .replace(/ة/g, 'ه')
    .replace(/[آأإ]/g, 'ا')
    .toLowerCase();
}

export function matchesPersianSearch(
  haystack: string | null | undefined,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  if (!haystack) return false;
  return normalizePersianSearch(haystack).includes(normalizedQuery);
}

export function parsePersianNumberWords(input: string): number | null {
  const norm = normalizePersianPhrase(input);
  const directNum = norm.match(/\b(\d+)\b/);
  if (directNum) {
    return Number(directNum[1]);
  }
  for (const [word, val] of ORDINAL_DAY_WORDS) {
    if (norm.includes(normalizePersianPhrase(word))) return val;
  }
  for (const [word, val] of Object.entries(CARDINAL_WORDS)) {
    const re = new RegExp(`(?:^|\\s)${normalizePersianPhrase(word)}(?:\\s|$)`);
    if (re.test(norm)) return val;
  }
  return null;
}

export function parseTomanFromPersian(input: string): number | null {
  const norm = normalizePersianPhrase(input).replace(/[,٬]/g, '');
  const milMatch = norm.match(/(\d+(?:\.\d+)?)\s*میلیون/);
  if (milMatch) {
    return Math.round(Number(milMatch[1]) * 1_000_000);
  }
  const hezarMatch = norm.match(/(\d+(?:\.\d+)?)\s*هزار/);
  if (hezarMatch) {
    return Math.round(Number(hezarMatch[1]) * 1_000);
  }
  const numMatch = norm.match(/(\d{4,11})/);
  if (numMatch) {
    const val = Number(numMatch[1]);
    return Number.isFinite(val) ? val : null;
  }
  return null;
}

/**
 * Resolves colloquial Persian date phrases like:
 * - "فردا", "پس فردا", "امروز"
 * - "فردا شانزدهم" / "شانزدهم" / "۱۶ اردیبهشت" / "سه شنبه آینده"
 * Flags conflicts if relative offset (e.g. فردا = 15th) differs from explicit day ("شانزدهم" = 16th).
 */
export function parsePersianColloquialDate(
  rawText: string,
  referenceTodayKey?: string
): ParsedPersianDateResult {
  const todayKey = referenceTodayKey || getTodayJalaliKey();
  const today = parseJalaliKey(todayKey);
  const norm = normalizePersianPhrase(rawText);

  let relativeOffset: number | null = null;
  if (norm.includes('پس فردا') || norm.includes('پسفردا')) {
    relativeOffset = 2;
  } else if (norm.includes('فردا')) {
    relativeOffset = 1;
  } else if (norm.includes('امروز')) {
    relativeOffset = 0;
  } else if (norm.includes('دیروز')) {
    relativeOffset = -1;
  }

  // Check ISO/Jalali explicit date like 1405-03-16 or 1405/3/16 or 16/3
  const fullSlash = norm.match(/\b(1[34]\d{2})[/-](\d{1,2})[/-](\d{1,2})\b/);
  if (fullSlash) {
    const jy = Number(fullSlash[1]);
    const jm = Math.min(12, Math.max(1, Number(fullSlash[2])));
    const maxD = getJalaliMonthDays(jy, jm);
    const jd = Math.min(maxD, Math.max(1, Number(fullSlash[3])));
    const explicitKey = jalaliToKey(jy, jm, jd);
    return {
      dateKey: explicitKey,
      matched: true,
      explanation: `تاریخ صریح ${toPersianDigits(explicitKey)}`,
    };
  }

  // Check explicit month name + day (e.g. 16 خرداد / شانزدهم اردیبهشت)
  let explicitMonth: number | null = null;
  for (let i = 0; i < PERSIAN_MONTHS.length; i++) {
    if (norm.includes(normalizePersianPhrase(PERSIAN_MONTHS[i]))) {
      explicitMonth = i + 1;
      break;
    }
  }

  let explicitDay: number | null = null;
  for (const [word, val] of ORDINAL_DAY_WORDS) {
    if (norm.includes(normalizePersianPhrase(word))) {
      explicitDay = val;
      break;
    }
  }
  if (explicitDay === null) {
    const dayWithSuffix = norm.match(
      /(?:^|\s)(\d{1,2})\s*(?:ام|م|فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند|ماه)/
    );
    if (dayWithSuffix) {
      const n = Number(dayWithSuffix[1]);
      if (n >= 1 && n <= 31) explicitDay = n;
    }
  }

  // Weekday resolution if mentioned without explicit day
  let weekdayOffset: number | null = null;
  if (explicitDay === null && relativeOffset === null) {
    const todayWd = getPersianWeekdayIndex(today.jy, today.jm, today.jd);
    for (let i = 0; i < PERSIAN_WEEKDAYS.length; i++) {
      if (norm.includes(normalizePersianPhrase(PERSIAN_WEEKDAYS[i]))) {
        let diff = (i - todayWd + 7) % 7;
        if (diff === 0 || norm.includes('آینده') || norm.includes('بعدی')) {
          if (diff === 0) diff = 7;
        }
        weekdayOffset = diff;
        break;
      }
    }
  }

  const relativeDateKey =
    relativeOffset !== null ? addDaysToJalaliKey(todayKey, relativeOffset) : null;

  if (explicitDay !== null) {
    let targetYear = today.jy;
    let targetMonth = explicitMonth ?? today.jm;
    if (!explicitMonth && explicitDay < today.jd) {
      // Assume next Jalali month if day already passed this month
      targetMonth += 1;
      if (targetMonth > 12) {
        targetMonth = 1;
        targetYear += 1;
      }
    } else if (explicitMonth && explicitMonth < today.jm && today.jm - explicitMonth > 6) {
      targetYear += 1;
    }
    const maxD = getJalaliMonthDays(targetYear, targetMonth);
    const clampedDay = Math.min(maxD, Math.max(1, explicitDay));
    const explicitKey = jalaliToKey(targetYear, targetMonth, clampedDay);

    if (relativeDateKey && relativeDateKey !== explicitKey) {
      return {
        dateKey: explicitKey,
        matched: true,
        ambiguousWarning: `تفاوت بین «${relativeOffset === 1 ? 'فردا' : 'تاریخ نسبی'}» (${toPersianDigits(relativeDateKey)}) و «${toPersianDigits(explicitDay)} ${PERSIAN_MONTHS[targetMonth - 1]}» (${toPersianDigits(explicitKey)}) — لطفاً قبل از ثبت تاریخ را بررسی کنید.`,
        explanation: `تاریخ تطبیق‌یافته: ${toPersianDigits(explicitKey)}`,
      };
    }

    return {
      dateKey: explicitKey,
      matched: true,
      explanation: `تاریخ تطبیق‌یافته: ${toPersianDigits(explicitKey)}`,
    };
  }

  if (relativeDateKey) {
    return {
      dateKey: relativeDateKey,
      matched: true,
      explanation: `بر اساس تاریخ امروز (${toPersianDigits(todayKey)})`,
    };
  }

  if (weekdayOffset !== null) {
    const key = addDaysToJalaliKey(todayKey, weekdayOffset);
    return {
      dateKey: key,
      matched: true,
      explanation: `روز هفته منطبق با ${toPersianDigits(key)}`,
    };
  }

  return {
    dateKey: todayKey,
    matched: false,
    explanation: `پیش‌فرض امروز (${toPersianDigits(todayKey)})`,
  };
}

/**
 * Parses colloquial Persian time phrases like:
 * "ساعت شش عصر" -> "18:00"
 * "ساعت ۶ و نیم عصر" -> "18:30"
 * "ساعت 10:45 صبح" -> "10:45"
 * "ساعت 8 شب" -> "20:00"
 */
export function parsePersianColloquialTime(rawText: string): string | null {
  const norm = normalizePersianPhrase(rawText);
  const hasPmHint =
    norm.includes('عصر') ||
    norm.includes('بعدازظهر') ||
    norm.includes('بعد از ظهر') ||
    norm.includes('غروب') ||
    norm.includes('شب');
  const hasAmHint = norm.includes('صبح') || norm.includes('بامداد');
  const hasNoon = norm.includes('ظهر');

  // HH:MM explicit
  const colonMatch = norm.match(/\b(\d{1,2}):(\d{2})\b/);
  if (colonMatch) {
    let hh = Number(colonMatch[1]);
    const mm = Math.min(59, Math.max(0, Number(colonMatch[2])));
    if (hasPmHint && hh >= 1 && hh <= 11) hh += 12;
    if (hasAmHint && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  // "ساعت شش عصر" / "ساعت 6 و نیم" / "ساعت ۱۰ و ربع"
  const saatMatch = norm.match(
    /(?:ساعت|راسا?|تایم)\s+([آ-ی0-9]+)(?:\s*و\s*(نیم|ربع|بیست|چهل و پنج|15|20|30|45))?/
  );
  if (saatMatch) {
    const hourWord = saatMatch[1];
    let hh: number | null = /^\d{1,2}$/.test(hourWord)
      ? Number(hourWord)
      : CARDINAL_WORDS[hourWord] ?? null;

    if (hh !== null && hh >= 0 && hh <= 23) {
      let mm = 0;
      const minWord = saatMatch[2];
      if (minWord === 'نیم' || minWord === '30') mm = 30;
      else if (minWord === 'ربع' || minWord === '15') mm = 15;
      else if (minWord === 'بیست' || minWord === '20') mm = 20;
      else if (minWord === 'چهل و پنج' || minWord === '45') mm = 45;

      if (hasPmHint && hh >= 1 && hh <= 11) hh += 12;
      else if (hasNoon && hh >= 1 && hh <= 4) hh += 12;
      else if (hasAmHint && hh === 12) hh = 0;

      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  return null;
}

/**
 * Normalizes Persian or alphanumeric Palmer notation (e.g., "UR 6", "بالا راست 6", "پایین چپ شش").
 */
export function normalizePalmerFromText(rawText: string): string | null {
  const norm = normalizePersianPhrase(rawText).toUpperCase();
  const direct = norm.match(/\b(UR|UL|LR|LL)\s*([1-8]|[A-E])\b/);
  if (direct) return `${direct[1]} ${direct[2]}`;

  const faNorm = normalizePersianPhrase(rawText);
  let quad: 'UR' | 'UL' | 'LR' | 'LL' | null = null;
  if (faNorm.includes('بالا') && faNorm.includes('راست')) quad = 'UR';
  else if (faNorm.includes('بالا') && faNorm.includes('چپ')) quad = 'UL';
  else if (faNorm.includes('پایین') && faNorm.includes('راست')) quad = 'LR';
  else if (faNorm.includes('پایین') && faNorm.includes('چپ')) quad = 'LL';

  if (!quad) return null;
  const numMatch = faNorm.match(/\b([1-8])\b/);
  if (numMatch) return `${quad} ${numMatch[1]}`;

  for (const [w, v] of Object.entries(CARDINAL_WORDS)) {
    if (v >= 1 && v <= 8 && faNorm.includes(w)) {
      return `${quad} ${v}`;
    }
  }
  return null;
}
