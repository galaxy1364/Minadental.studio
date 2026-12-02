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

const IRAN_HOLIDAYS: Record<string, string> = {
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

export function parseJalaliKey(key: string): JalaliDate {
  const [jy, jm, jd] = key.split('-').map(Number);
  return { jy: jy || 1405, jm: jm || 9, jd: jd || 11 };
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

export function getIranHoliday(jm: number, jd: number): string | null {
  const key = `${String(jm).padStart(2, '0')}-${String(jd).padStart(2, '0')}`;
  return IRAN_HOLIDAYS[key] ?? null;
}
