export interface JalaliDate {
  jy: number;
  jm: number;
  jd: number;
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

/** Official Iranian Hijri Lunar public holidays mapped to Jalali YYYY-MM-DD (1403-1407) */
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

export function toPersianDigits(val: string | number): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(val).replace(/\d/g, (d) => map[Number(d)]);
}

export function formatToman(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-US');
  return `${amount < 0 ? '-' : ''}${toPersianDigits(formatted)} تومان`;
}

export function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDate {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    div(gy2 + 3, 4) -
    div(gy2 + 99, 100) +
    div(gy2 + 399, 400) +
    gd +
    gdm[gm - 1];
  let jy = -1595 + 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let jm = 0;
  let jd = 0;
  if (days < 186) {
    jm = 1 + div(days, 31);
    jd = 1 + (days % 31);
  } else {
    jm = 7 + div(days - 186, 30);
    jd = 1 + ((days - 186) % 30);
  }
  return { jy, jm, jd };
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): { gy: number; gm: number; gd: number } {
  const jy1 = jy + 1595;
  let days =
    -355668 +
    365 * jy1 +
    div(jy1, 33) * 8 +
    div((jy1 % 33) + 3, 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const salA = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 1; gm <= 12 && gd > salA[gm]; gm++) {
    gd -= salA[gm];
  }
  return { gy, gm, gd };
}

export function isJalaliLeapYear(jy: number): boolean {
  const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  let jp = breaks[0];
  let jump = 0;
  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    jp = jm;
  }
  let n = jy - jp;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = (((n + 1) % 33) - 1) % 4;
  if (leap === -1) leap = 4;
  return leap === 0;
}

export function getJalaliMonthDays(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function getPersianWeekdayIndex(jy: number, jm: number, jd: number): number {
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
  const d = new Date(gy, gm - 1, gd);
  // JS getDay: 0=Sun..6=Sat -> Persian: 0=Sat..6=Fri
  return (d.getDay() + 1) % 7;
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
  if (jm < 1 || jm > 12) return false;
  const maxDays = getJalaliMonthDays(jy, jm);
  return jd >= 1 && jd <= maxDays;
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
  const today = getTodayJalali();
  return today;
}

export function getTodayJalali(): JalaliDate {
  const now = new Date();
  return gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getTodayJalaliKey(): string {
  const t = getTodayJalali();
  return jalaliToKey(t.jy, t.jm, t.jd);
}

export function addDaysToJalaliKey(key: string, offsetDays: number): string {
  const { jy, jm, jd } = parseJalaliKey(key);
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
  const date = new Date(gy, gm - 1, gd + offsetDays);
  const next = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  return jalaliToKey(next.jy, next.jm, next.jd);
}

export const addJalaliDays = addDaysToJalaliKey;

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

export function getIranHoliday(jm: number, jd: number, jy?: number): string | null {
  if (jy) {
    const fullKey = jalaliToKey(jy, jm, jd);
    if (IRAN_LUNAR_HOLIDAYS[fullKey]) {
      return IRAN_LUNAR_HOLIDAYS[fullKey];
    }
  }
  const solarKey = `${String(jm).padStart(2, '0')}-${String(jd).padStart(2, '0')}`;
  return IRAN_SOLAR_HOLIDAYS[solarKey] ?? null;
}
