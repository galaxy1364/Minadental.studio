export function toAsciiDigits(input: string): string {
  return String(input || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/**
 * Validates Iranian 10-digit National ID (کد ملی) using official mod-11 checksum.
 * Rejects repeated digits (e.g. 0000000000, 1111111111) and bad check digits.
 */
export function isValidIranianNationalId(raw: string): boolean {
  const ascii = toAsciiDigits(String(raw ?? '')).trim();
  if (!ascii) return false;
  // Reject any embedded letters, emojis, or invalid symbols; only digits, spaces, and hyphens are allowed
  if (!/^[\d\s-]+$/.test(ascii)) return false;
  const code = ascii.replace(/[\s-]/g, '');
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;

  const check = Number(code[9]);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(code[i]) * (10 - i);
  }
  const rem = sum % 11;
  return rem < 2 ? check === rem : check === 11 - rem;
}

/**
 * Validates Foreign National ID (کد فراگیر اتباع ۱۲ رقمی / شماره گذرنامه ۶ تا ۱۵ کاراکتر).
 */
export function isValidForeignId(raw: string): boolean {
  const clean = toAsciiDigits(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length >= 6 && clean.length <= 16;
}

/**
 * Normalizes an Iranian mobile number (converts Persian/Arabic digits, +98/0098/98 prefix -> 09xxxxxxxxx).
 */
export function normalizeIranianMobile(raw: string): string {
  let digits = toAsciiDigits(String(raw ?? '')).replace(/\D/g, '');
  if (digits.startsWith('0098')) {
    digits = '0' + digits.slice(4);
  } else if (digits.startsWith('98') && digits.length === 12) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('9') && digits.length === 10) {
    digits = '0' + digits;
  }
  return digits;
}

/**
 * Validates Iranian 11-digit mobile number starting with 09.
 */
export function isValidIranMobile(raw: string): boolean {
  return /^09\d{9}$/.test(normalizeIranianMobile(raw));
}

export const isValidIranianMobile = isValidIranMobile;

/**
 * Validates Iranian landline (8–11 digits starting with 0) or mobile (09xxxxxxxxx) phone number.
 * Normalizes Persian/Arabic digits and +98/0098 prefixes, and rejects repeated dummy digits.
 */
export function isValidLandlineOrMobile(raw: string): boolean {
  let clean = toAsciiDigits(String(raw ?? '')).replace(/[\s\-()]/g, '');
  if (!clean) return false;
  if (clean.startsWith('+98')) clean = `0${clean.slice(3)}`;
  else if (clean.startsWith('0098')) clean = `0${clean.slice(4)}`;
  else if (clean.startsWith('98') && clean.length === 12) clean = `0${clean.slice(2)}`;
  if (!/^\d+$/.test(clean)) return false;
  if (/^(\d)\1+$/.test(clean)) return false;
  if (/^09\d{9}$/.test(clean)) return true;
  if (/^0[1-8]\d{6,9}$/.test(clean)) return true;
  return false;
}

/**
 * Builds a clean ASCII `tel:` URI safe for iOS Safari & Android dialers even when input has Persian digits or spaces.
 */
export function buildTelHref(phone: string): string {
  let clean = toAsciiDigits(String(phone ?? '')).replace(/[^\d+]/g, '');
  if (!clean) return '#';
  if (clean.startsWith('00') && clean.length > 4) {
    clean = `+${clean.slice(2)}`;
  }
  return `tel:${clean}`;
}

/**
 * Normalizes an Iranian Sheba (IBAN) to uppercase "IR" + 24 ASCII digits (strips spaces/hyphens).
 */
export function normalizeIranianSheba(raw: string): string {
  const clean = toAsciiDigits(String(raw ?? '')).toUpperCase().replace(/[\s-]/g, '');
  if (!clean) return '';
  if (/^\d{24}$/.test(clean)) return `IR${clean}`;
  return clean;
}

/**
 * Validates Iranian Sheba (IBAN) using official ISO 7064 mod-97-10 checksum.
 * Accepts with or without "IR" prefix and Persian/Arabic digits or spaces.
 */
export function isValidIranianSheba(raw: string): boolean {
  const iban = normalizeIranianSheba(raw);
  if (!/^IR\d{24}$/.test(iban)) return false;
  const rearranged = `${iban.slice(4)}1827${iban.slice(2, 4)}`; // I=18, R=27
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i += 1) {
    const digit = rearranged.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) return false;
    remainder = (remainder * 10 + digit) % 97;
  }
  return remainder === 1;
}

/**
 * Normalizes a 16-digit Sayadi check ID to ASCII digits only.
 */
export function normalizeSayadiId(raw: string): string {
  return toAsciiDigits(String(raw ?? '')).replace(/\D/g, '').slice(0, 16);
}

/**
 * Validates Sayadi check ID format (16 ASCII digits, rejects repeated digits like 0000...0000).
 */
export function isValidSayadiIdFormat(raw: string): boolean {
  const clean = toAsciiDigits(String(raw ?? '')).replace(/[\s-]/g, '');
  if (!/^\d{16}$/.test(clean)) return false;
  if (/^(\d)\1{15}$/.test(clean)) return false;
  return true;
}

/**
 * Returns the current Iranian Jalali year dynamically using Asia/Tehran timezone.
 */
export function getCurrentIranianJalaliYear(): number {
  try {
    const raw = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      timeZone: 'Asia/Tehran',
    }).format(new Date());
    const parsed = Number.parseInt(toAsciiDigits(raw).replace(/\D/g, ''), 10);
    if (Number.isFinite(parsed) && parsed >= 1400 && parsed <= 1600) {
      return parsed;
    }
  } catch {
    // Fallback if runtime ICU lacks Persian calendar support
  }
  return new Date().getUTCFullYear() - 621;
}

/**
 * Returns the current Iran Tehran time (HH:MM, 24h ASCII) independent of device/VPN timezone.
 */
export function getCurrentIranTehranTimeHHMM(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Tehran',
    }).formatToParts(now);
    const hh = parts.find((p) => p.type === 'hour')?.value;
    const mm = parts.find((p) => p.type === 'minute')?.value;
    if (hh && mm) {
      return `${hh === '24' ? '00' : hh}:${mm}`;
    }
  } catch {
    // Fallback if runtime ICU lacks Asia/Tehran
  }
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Computes patient's approximate Jalali age given 4-digit Jalali birth year (e.g. 1364 -> 41).
 */
export function calculateJalaliAge(
  birthYearRaw?: string,
  currentJalaliYear = getCurrentIranianJalaliYear()
): number | null {
  const clean = toAsciiDigits(String(birthYearRaw || '')).replace(/\D/g, '');
  if (clean.length !== 4) return null;
  const yr = Number(clean);
  if (!Number.isFinite(yr) || yr < 1280 || yr > currentJalaliYear) return null;
  return Math.max(0, currentJalaliYear - yr);
}

export function isPediatricPatient(
  birthYearRaw?: string,
  currentJalaliYear = getCurrentIranianJalaliYear()
): boolean {
  const age = calculateJalaliAge(birthYearRaw, currentJalaliYear);
  return age !== null && age <= 12;
}

export const IRAN_BASE_INSURANCES = [
  'آزاد (بدون بیمه پایه)',
  'تأمین اجتماعی',
  'بیمه سلامت ایرانیان',
  'نیروهای مسلح (ساتا)',
  'خدمات درمانی کارکنان دولت',
] as const;

export const IRAN_SUPPLEMENTARY_INSURANCES = [
  'ندارد',
  'بیمه تکمیلی ایران',
  'بیمه تکمیلی دانا',
  'بیمه تکمیلی آسیا',
  'بیمه تکمیلی البرز',
  'بیمه تکمیلی ملت',
  'بیمه تکمیلی دی',
  'آتیه‌سازان حافظ',
  'کمک‌رسان ایران (SOS)',
  'بیمه تکمیلی پاسارگاد',
  'بیمه تکمیلی سامان',
  'بیمه تکمیلی پارسیان',
  'بیمه تکمیلی معلم',
  'بیمه تکمیلی سینا',
  'بیمه بانک‌ها (صادرات/ملی/سپه/تجارت)',
] as const;

export const PATIENT_REFERRAL_SOURCES = [
  'بیمار قبلی (معرفی دوستان/خانواده)',
  'اینستاگرام / شبکه‌های اجتماعی',
  'جستجوی گوگل / نقشه',
  'ارجاع پزشک همکار',
  'تابلو و موقعیت مطب',
  'سایر',
] as const;

export interface DentalPrescriptionPreset {
  id: string;
  category: 'آنتی‌بیوتیک' | 'مسکن و ضدالتهاب' | 'دهان‌شویه و موضعی' | 'اطفال';
  drugName: string;
  dosage: string;
  quantity: string;
  instructions: string;
}

export const IRAN_DENTAL_RX_PRESETS: DentalPrescriptionPreset[] = [
  {
    id: 'rx-amox500',
    category: 'آنتی‌بیوتیک',
    drugName: 'کپسول آموکسی‌سیلین ۵۰۰ میلی‌گرم',
    dosage: '۵۰۰ mg',
    quantity: '۲۱ عدد',
    instructions: 'هر ۸ ساعت یک عدد تا پایان دوره مصرف شود',
  },
  {
    id: 'rx-coamox625',
    category: 'آنتی‌بیوتیک',
    drugName: 'قرص کوآموکسی‌کلاو ۶۲۵ میلی‌گرم',
    dosage: '۶۲۵ mg',
    quantity: '۱۴ عدد',
    instructions: 'هر ۸ یا ۱۲ ساعت یک عدد همراه غذا مصرف شود',
  },
  {
    id: 'rx-metro250',
    category: 'آنتی‌بیوتیک',
    drugName: 'قرص مترونیدازول ۲۵۰ میلی‌گرم',
    dosage: '۲۵۰ mg',
    quantity: '۲۱ عدد',
    instructions: 'هر ۸ ساعت یک عدد (پرهیز از الکل تا ۴۸ ساعت پس از اتمام)',
  },
  {
    id: 'rx-clinda300',
    category: 'آنتی‌بیوتیک',
    drugName: 'کپسول کلیندامایسین ۳۰۰ میلی‌گرم (جایگزین حساسیت پنی‌سیلین)',
    dosage: '۳۰۰ mg',
    quantity: '۲۰ عدد',
    instructions: 'هر ۶ یا ۸ ساعت یک عدد با یک لیوان آب فراوان',
  },
  {
    id: 'rx-azith250',
    category: 'آنتی‌بیوتیک',
    drugName: 'کپسول آزیترومایسین ۲۵۰ میلی‌گرم',
    dosage: '۲۵۰ mg',
    quantity: '۶ عدد',
    instructions: 'روز اول ۲ عدد هم‌زمان، سپس روزی ۱ عدد تا اتمام',
  },
  {
    id: 'rx-gelofen400',
    category: 'مسکن و ضدالتهاب',
    drugName: 'کپسول ژلوفن / ایبوپروفن ۴۰۰ میلی‌گرم',
    dosage: '۴۰۰ mg',
    quantity: '۱۰ عدد',
    instructions: 'هر ۶ تا ۸ ساعت در صورت درد بعد از غذا میل شود',
  },
  {
    id: 'rx-novafen',
    category: 'مسکن و ضدالتهاب',
    drugName: 'کپسول نوافن',
    dosage: 'ترکیبی',
    quantity: '۱۰ عدد',
    instructions: 'هر ۶ تا ۸ ساعت هنگام درد با معده پر مصرف شود',
  },
  {
    id: 'rx-dexa',
    category: 'مسکن و ضدالتهاب',
    drugName: 'قرص دگزامتازون ۰/۵ میلی‌گرم (ضد تورم جراحی)',
    dosage: '۰.۵ mg',
    quantity: '۱۰ عدد',
    instructions: 'روز اول هر ۸ ساعت ۱ عدد، روز دوم هر ۱۲ ساعت ۱ عدد',
  },
  {
    id: 'rx-chx',
    category: 'دهان‌شویه و موضعی',
    drugName: 'دهان‌شویه کلرهگزیدین ۰/۱۲ درصد',
    dosage: '۰.۱۲٪',
    quantity: '۱ عدد بطری',
    instructions: 'روزی ۲ بار به مدت ۳۰ ثانیه (از ۲۴ ساعت پس از جراحی، قورت داده نشود)',
  },
  {
    id: 'rx-ped-amox',
    category: 'اطفال',
    drugName: 'سوسپانسیون آموکسی‌سیلین ۲۵۰ اطفال',
    dosage: '۲۵۰ mg/5ml',
    quantity: '۱ شیشه',
    instructions: 'هر ۸ ساعت طبق وزن کودک (مقدار دقیق طبق دستور پزشک) مصرف شود',
  },
  {
    id: 'rx-ped-apap',
    category: 'اطفال',
    drugName: 'شربت استامینوفن اطفال',
    dosage: '۱۲۰ mg/5ml',
    quantity: '۱ شیشه',
    instructions: 'هر ۶ ساعت در صورت درد یا تب مطابق وزن کودک',
  },
];

export const RADIOGRAPHY_REFERRAL_TYPES = [
  'گرافی پانوراما (OPG) دیجیتال',
  'سی‌تی‌اسکن سه‌بعدی (CBCT) فک بالا و پایین',
  'CBCT ناحیه محدود ایمپلنت / عقل نهفته',
  'رادیوگرافی پری‌اپیکال (PA / RVG) تک‌دندان',
  'بایت‌وینگ (Bitewing) بررسی پوسیدگی بین‌دندانی',
  'لترال سفالومتری (ارتودنسی)',
] as const;
