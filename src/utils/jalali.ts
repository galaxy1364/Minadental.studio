import {
  isLeapJalaaliYear,
  isValidJalaaliDate,
  jalaaliMonthLength,
  toGregorian,
  toJalaali,
} from 'jalaali-js';
import { getServerNowDate } from './serverClock.ts';

export interface JalaliDate {
  jy: number;
  jm: number;
  jd: number;
}

export interface HijriDate {
  hy: number;
  hm: number;
  hd: number;
}

export const PERSIAN_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

export const HIJRI_MONTHS = [
  'محرم',
  'صفر',
  'ربیع‌الاول',
  'ربیع‌الثانی',
  'جمادی‌الاول',
  'جمادی‌الثانی',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذی‌القعده',
  'ذی‌الحجه',
] as const;

export const PERSIAN_WEEKDAYS = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
] as const;

export const PERSIAN_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

/** Fixed Iranian Official Solar Public Holidays (MM-DD) */
const IRAN_SOLAR_HOLIDAYS: Record<string, string> = {
  '01-01': 'جشن نوروز',
  '01-02': 'عید نوروز',
  '01-03': 'عید نوروز',
  '01-04': 'عید نوروز',
  '01-12': 'روز جمهوری اسلامی',
  '01-13': 'روز طبیعت (سیزده‌بدر)',
  '03-14': 'رحلت امام خمینی',
  '03-15': 'قیام ۱۵ خرداد',
  '11-22': 'پیروزی انقلاب اسلامی',
  '12-29': 'روز ملی شدن صنعت نفت',
};

/** Official Iranian Hijri Lunar public holidays mapped by Hijri month-day (auto-updates for ANY future year!) */
const IRAN_HIJRI_HOLIDAYS_BY_MD: Record<string, string> = {
  '01-09': 'تاسوعای حسینی',
  '01-10': 'عاشورای حسینی',
  '02-20': 'اربعین حسینی',
  '02-28': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '02-30': 'شهادت امام رضا (ع)',
  '03-08': 'شهادت امام حسن عسکری (ع)',
  '03-17': 'میلاد پیامبر اکرم (ص) و امام صادق (ع)',
  '06-03': 'شهادت حضرت فاطمه زهرا (س)',
  '07-13': 'ولادت حضرت علی (ع)',
  '07-27': 'مبعث پیامبر اکرم (ص)',
  '08-15': 'ولادت حضرت قائم (نیمه شعبان)',
  '09-21': 'شهادت حضرت علی (ع)',
  '10-01': 'عید سعید فطر',
  '10-02': 'تعطیلات عید فطر',
  '10-25': 'شهادت امام جعفر صادق (ع)',
  '12-10': 'عید سعید قربان',
  '12-18': 'عید سعید غدیر خم',
};

/** High-precision Tehran moon-sighting official overrides (1403-1407); 1408+ auto-calculated via ICU Islamic calendar */
const IRAN_LUNAR_HOLIDAYS: Record<string, string> = {
  // 1403
  '1403-01-12': 'شهادت حضرت علی (ع)',
  '1403-01-22': 'عید سعید فطر',
  '1403-01-23': 'تعطیلات عید فطر',
  '1403-02-15': 'شهادت امام جعفر صادق (ع)',
  '1403-03-28': 'عید سعید قربان',
  '1403-04-05': 'عید سعید غدیر خم',
  '1403-04-25': 'تاسوعای حسینی',
  '1403-04-26': 'عاشورای حسینی',
  '1403-06-04': 'اربعین حسینی',
  '1403-06-12': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '1403-06-14': 'شهادت امام رضا (ع)',
  '1403-06-22': 'شهادت امام حسن عسکری (ع)',
  '1403-06-31': 'میلاد پیامبر اکرم (ص) و امام صادق (ع)',
  '1403-09-15': 'شهادت حضرت فاطمه زهرا (س)',
  '1403-10-25': 'ولادت حضرت علی (ع)',
  '1403-11-09': 'مبعث پیامبر اکرم (ص)',
  '1403-11-26': 'ولادت حضرت قائم (نیمه شعبان)',
  // 1404
  '1404-01-02': 'شهادت حضرت علی (ع) و عید نوروز',
  '1404-01-11': 'عید سعید فطر',
  '1404-01-12': 'تعطیلات عید فطر و روز جمهوری اسلامی',
  '1404-02-04': 'شهادت امام جعفر صادق (ع)',
  '1404-03-16': 'عید سعید قربان',
  '1404-03-24': 'عید سعید غدیر خم',
  '1404-04-14': 'تاسوعای حسینی',
  '1404-04-15': 'عاشورای حسینی',
  '1404-05-23': 'اربعین حسینی',
  '1404-05-31': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '1404-06-02': 'شهادت امام رضا (ع)',
  '1404-06-10': 'شهادت امام حسن عسکری (ع)',
  '1404-06-19': 'میلاد پیامبر اکرم (ص) و امام صادق (ع)',
  '1404-09-03': 'شهادت حضرت فاطمه زهرا (س)',
  '1404-10-13': 'ولادت حضرت علی (ع)',
  '1404-10-27': 'مبعث پیامبر اکرم (ص)',
  '1404-11-15': 'ولادت حضرت قائم (نیمه شعبان)',
  '1404-12-20': 'شهادت حضرت علی (ع)',
  '1404-12-29': 'عید سعید فطر و روز ملی شدن صنعت نفت',
  // 1405
  '1405-01-01': 'جشن نوروز و تعطیلات عید فطر',
  '1405-01-24': 'شهادت امام جعفر صادق (ع)',
  '1405-03-06': 'عید سعید قربان',
  '1405-03-14': 'عید سعید غدیر خم و رحلت امام خمینی',
  '1405-04-04': 'تاسوعای حسینی',
  '1405-04-05': 'عاشورای حسینی',
  '1405-05-13': 'اربعین حسینی',
  '1405-05-21': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '1405-05-23': 'شهادت امام رضا (ع)',
  '1405-05-31': 'شهادت امام حسن عسکری (ع)',
  '1405-06-09': 'میلاد پیامبر اکرم (ص) و امام صادق (ع)',
  '1405-08-23': 'شهادت حضرت فاطمه زهرا (س)',
  '1405-10-02': 'ولادت حضرت علی (ع)',
  '1405-10-16': 'مبعث پیامبر اکرم (ص)',
  '1405-11-04': 'ولادت حضرت قائم (نیمه شعبان)',
  '1405-12-09': 'شهادت حضرت علی (ع)',
  '1405-12-19': 'عید سعید فطر',
  '1405-12-20': 'تعطیلات عید فطر',
  // 1406
  '1406-01-14': 'شهادت امام جعفر صادق (ع)',
  '1406-02-26': 'عید سعید قربان',
  '1406-03-04': 'عید سعید غدیر خم',
  '1406-03-24': 'تاسوعای حسینی',
  '1406-03-25': 'عاشورای حسینی',
  '1406-05-02': 'اربعین حسینی',
  '1406-05-10': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '1406-05-12': 'شهادت امام رضا (ع)',
  '1406-05-20': 'شهادت امام حسن عسکری (ع)',
  '1406-05-29': 'میلاد پیامبر اکرم (ص) و امام صادق (ع)',
  '1406-08-12': 'شهادت حضرت فاطمه زهرا (س)',
  '1406-09-21': 'ولادت حضرت علی (ع)',
  '1406-10-05': 'مبعث پیامبر اکرم (ص)',
  '1406-10-23': 'ولادت حضرت قائم (نیمه شعبان)',
  '1406-11-28': 'شهادت حضرت علی (ع)',
  '1406-12-08': 'عید سعید فطر',
  '1406-12-09': 'تعطیلات عید فطر',
  // 1407
  '1407-01-03': 'عید نوروز و شهادت امام جعفر صادق (ع)',
  '1407-02-15': 'عید سعید قربان',
  '1407-02-23': 'عید سعید غدیر خم',
  '1407-03-13': 'تاسوعای حسینی',
  '1407-03-14': 'عاشورای حسینی و رحلت امام خمینی',
};

const FA_INTL_NUMBER = new Intl.NumberFormat('fa-IR');

let hijriFormatter: Intl.DateTimeFormat | null = null;
try {
  hijriFormatter = new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  });
} catch {
  hijriFormatter = null;
}

export function toPersianDigits(val: string | number): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(val).replace(/\d/g, (d) => map[Number(d)]);
}

/** Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII 0-9 */
export function toEnglishDigits(val: string | number): string {
  return String(val)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Formats an integer with genuine Persian 3-digit grouping from right to left (e.g. ۲٬۴۰۰٬۰۰۰) */
export function formatPersianNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(safe);
  const grouped = FA_INTL_NUMBER.format(abs);
  return safe < 0 ? `−${grouped}` : grouped;
}

/** Formats Toman currency with Persian digits and 3-by-3 Persian thousand separator (٬) */
export function formatToman(amount: number): string {
  return `${formatPersianNumber(amount)} تومان`;
}

/** Formats numeric value for live Toman inputs (3-by-3 Persian separator while typing) */
export function formatTomanInputDisplay(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return FA_INTL_NUMBER.format(Math.round(amount));
}

/** Parses any user input (Persian/Arabic/English digits + commas) into a clean non-negative integer */
export function parseTomanInput(raw: string): number {
  const digitsOnly = toEnglishDigits(raw).replace(/\D/g, '');
  if (!digitsOnly) return 0;
  const parsed = Number.parseInt(digitsOnly, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Human-readable Persian Toman counting helper (e.g. ۲٬۴۰۰٬۰۰۰ → «۲٫۴ میلیون تومان») */
export function formatTomanReadableHint(amount: number): string {
  const safe = Math.abs(Math.round(Number.isFinite(amount) ? amount : 0));
  if (safe <= 0) return '';
  if (safe >= 1_000_000_000) {
    const val = Number((safe / 1_000_000_000).toFixed(2));
    return `${FA_INTL_NUMBER.format(val)} میلیارد تومان`;
  }
  if (safe >= 1_000_000) {
    const val = Number((safe / 1_000_000).toFixed(2));
    return `${FA_INTL_NUMBER.format(val)} میلیون تومان`;
  }
  if (safe >= 1_000) {
    const val = Number((safe / 1_000).toFixed(1));
    return `${FA_INTL_NUMBER.format(val)} هزار تومان`;
  }
  return `${FA_INTL_NUMBER.format(safe)} تومان`;
}

export function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** Astronomical Gregorian -> Jalali conversion powered by jalaali-js */
export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDate {
  return toJalaali(gy, gm, gd);
}

/** Astronomical Jalali -> Gregorian conversion powered by jalaali-js */
export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number
): { gy: number; gm: number; gd: number } {
  return toGregorian(jy, jm, jd);
}

/** Astronomical Jalali leap-year check powered by jalaali-js */
export function isJalaliLeapYear(jy: number): boolean {
  return isLeapJalaaliYear(jy);
}

export function getJalaliMonthDays(jy: number, jm: number): number {
  return jalaaliMonthLength(jy, jm);
}

export function getPersianWeekdayIndex(jy: number, jm: number, jd: number): number {
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
  const d = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
  // JS getUTCDay: 0=Sun..6=Sat -> Persian: 0=Sat..6=Fri
  return (d.getUTCDay() + 1) % 7;
}

export function jalaliToKey(jy: number, jm: number, jd: number): string {
  return `${jy}-${String(jm).padStart(2, '0')}-${String(jd).padStart(2, '0')}`;
}

export function isValidJalaliKey(key?: string | null): boolean {
  if (!key || typeof key !== 'string') return false;
  const match = key.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (jy < 1300 || jy > 1500) return false;
  return isValidJalaaliDate(jy, jm, jd);
}

export function sanitizeJalaliKey(key?: string | null, fallback?: string): string {
  if (isValidJalaliKey(key)) return key!.trim();
  if (fallback && isValidJalaliKey(fallback)) return fallback.trim();
  return getTodayJalaliKey();
}

export function parseJalaliKey(key: string): JalaliDate {
  if (isValidJalaliKey(key)) {
    const [jy, jm, jd] = key.trim().split('-').map(Number);
    return { jy, jm, jd };
  }
  return getTodayJalali();
}

/** Converts any Date / UTC timestamp to exact Iran/Tehran wall-clock Jalali date */
export function getJalaliInTehran(date: Date | number | string = new Date()): JalaliDate {
  const instant = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError('Invalid date passed to getJalaliInTehran');
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(instant);
    const gy = Number(parts.find((p) => p.type === 'year')?.value);
    const gm = Number(parts.find((p) => p.type === 'month')?.value);
    const gd = Number(parts.find((p) => p.type === 'day')?.value);
    if (gy && gm && gd) {
      return gregorianToJalali(gy, gm, gd);
    }
  } catch {
    // Fallback to local clock if Asia/Tehran tz is unavailable
  }
  return gregorianToJalali(instant.getFullYear(), instant.getMonth() + 1, instant.getDate());
}

/** Converts any Date / UTC timestamp to canonical YYYY-MM-DD Jalali key in Asia/Tehran */
export function getJalaliKeyInTehran(date: Date | number | string = new Date()): string {
  const j = getJalaliInTehran(date);
  return jalaliToKey(j.jy, j.jm, j.jd);
}

/** Always returns current Iran/Tehran wall-clock Jalali date (calibrated to server time) */
export function getTodayJalali(): JalaliDate {
  return getJalaliInTehran(getServerNowDate());
}

export function getTodayJalaliKey(): string {
  const t = getTodayJalali();
  return jalaliToKey(t.jy, t.jm, t.jd);
}

export function addDaysToJalaliKey(key: string, offsetDays: number): string {
  const { jy, jm, jd } = parseJalaliKey(key);
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
  const date = new Date(Date.UTC(gy, gm - 1, gd + offsetDays, 12, 0, 0));
  const next = gregorianToJalali(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate()
  );
  return jalaliToKey(next.jy, next.jm, next.jd);
}

export const addJalaliDays = addDaysToJalaliKey;

/** Adds exact Jalali calendar months, clamping day to month length (e.g. 31 Shahrivar -> 30 Mehr / 29 Esfand) */
export function addJalaliMonths(key: string, offsetMonths: number): string {
  const { jy, jm, jd } = parseJalaliKey(key);
  const totalMonths = jy * 12 + (jm - 1) + offsetMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const maxDays = getJalaliMonthDays(nextYear, nextMonth);
  const clampedDay = Math.min(jd, maxDays);
  return jalaliToKey(nextYear, nextMonth, clampedDay);
}

export function diffJalaliDays(fromKey: string, toKey: string): number {
  const a = parseJalaliKey(fromKey);
  const b = parseJalaliKey(toKey);
  const ga = jalaliToGregorian(a.jy, a.jm, a.jd);
  const gb = jalaliToGregorian(b.jy, b.jm, b.jd);
  const da = Date.UTC(ga.gy, ga.gm - 1, ga.gd);
  const db = Date.UTC(gb.gy, gb.gm - 1, gb.gd);
  return Math.round((db - da) / 86400000);
}

export function formatJalaliDisplay(key: string, includeWeekday = false): string {
  const { jy, jm, jd } = parseJalaliKey(key);
  const monthName = PERSIAN_MONTHS[jm - 1] ?? '';
  const base = `${toPersianDigits(jd)} ${monthName} ${toPersianDigits(jy)}`;
  if (!includeWeekday) return base;
  const wd = PERSIAN_WEEKDAYS[getPersianWeekdayIndex(jy, jm, jd)];
  return `${wd}، ${base}`;
}

/** Dynamically computes the Islamic Hijri Lunar date for ANY Jalali date using ICU islamic-umalqura */
export function jalaliToHijri(jy: number, jm: number, jd: number): HijriDate | null {
  if (!hijriFormatter) return null;
  try {
    const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
    const utcDate = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
    const parts = hijriFormatter.formatToParts(utcDate);
    const hy = Number(parts.find((p) => p.type === 'year')?.value);
    const hm = Number(parts.find((p) => p.type === 'month')?.value);
    const hd = Number(parts.find((p) => p.type === 'day')?.value);
    if (hy && hm && hd) return { hy, hm, hd };
  } catch {
    return null;
  }
  return null;
}

export function formatHijriDisplay(key: string): string {
  const { jy, jm, jd } = parseJalaliKey(key);
  const h = jalaliToHijri(jy, jm, jd);
  if (!h) return '';
  const mName = HIJRI_MONTHS[h.hm - 1] ?? '';
  return `${toPersianDigits(h.hd)} ${mName} ${toPersianDigits(h.hy)}`;
}

export function formatGregorianDisplay(key: string): string {
  const { jy, jm, jd } = parseJalaliKey(key);
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
  const d = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

/**
 * Official Iranian Holiday Resolver (Solar + Tehran Lunar 1403-1407 + Auto-Updating ICU Lunar 1408+)
 */
export function getIranHoliday(jm: number, jd: number, jy?: number): string | null {
  const solarKey = `${String(jm).padStart(2, '0')}-${String(jd).padStart(2, '0')}`;
  const solarHoliday = IRAN_SOLAR_HOLIDAYS[solarKey] ?? null;

  let lunarHoliday: string | null = null;
  if (jy) {
    const fullKey = jalaliToKey(jy, jm, jd);
    if (IRAN_LUNAR_HOLIDAYS[fullKey]) {
      lunarHoliday = IRAN_LUNAR_HOLIDAYS[fullKey];
    } else if (
      jy > 1407 ||
      jy < 1403 ||
      (jy === 1407 && (jm > 3 || (jm === 3 && jd > 14)))
    ) {
      // Auto-updating Hijri Lunar public holiday engine for 1407 (post-1407-03-14) and all years outside 1403..1407
      const hijri = jalaliToHijri(jy, jm, jd);
      if (hijri) {
        const hKey = `${String(hijri.hm).padStart(2, '0')}-${String(hijri.hd).padStart(2, '0')}`;
        lunarHoliday = IRAN_HIJRI_HOLIDAYS_BY_MD[hKey] ?? null;
      }
    }
  }

  if (lunarHoliday && solarHoliday) {
    return lunarHoliday.includes(solarHoliday) ? lunarHoliday : `${solarHoliday} و ${lunarHoliday}`;
  }
  return lunarHoliday ?? solarHoliday;
}

const FA_TIME_HHMM_FORMATTER = new Intl.DateTimeFormat('fa-IR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Tehran',
});

/** Formats a Date/timestamp as 24-hour Persian HH:MM strictly in Asia/Tehran time */
export function formatPersianTimeHHMM(input: Date | string | number = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '۰۰:۰۰';
  return FA_TIME_HHMM_FORMATTER.format(date);
}

/**
 * Validates that fromKey is on or before toKey in Jalali calendar.
 */
export function isValidJalaliDateOrder(fromKey: string, toKey: string): boolean {
  if (!isValidJalaliKey(fromKey) || !isValidJalaliKey(toKey)) return true;
  return diffJalaliDays(fromKey, toKey) >= 0;
}

