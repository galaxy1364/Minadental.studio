/**
 * MinaDental — Pure Isomorphic Domain Rules Engine (Single Source of Truth)
 * Shared between PostgreSQL backend (src/db/clinicRepo.ts, server.ts) and React client (ClinicContext.tsx).
 * Zero React / DOM / Node dependencies so all invariants can be enforced identically on client & server
 * and verified with deterministic unit tests.
 */

export interface DomainAppointmentCandidate {
  id: string;
  patientId?: string;
  patientName?: string;
  patientPhone?: string;
  doctorName?: string;
  unitName?: string;
  dateKey: string;
  time: string;
  durationMin?: number;
  status?: string;
}

export type AppointmentRuleResult =
  | { ok: true; normalizedDateKey: string; normalizedTime: string; durationMin: number }
  | {
      ok: false;
      code:
        | 'INVALID_APPOINTMENT_DATETIME'
        | 'CONFLICT_PATIENT_SAME_DAY'
        | 'CONFLICT_DOCTOR_OVERLAP'
        | 'CONFLICT_UNIT_OVERLAP';
      message: string;
      conflictWith?: {
        id: string;
        patientName: string;
        doctorName: string;
        unitName: string;
        time: string;
      };
    };

export interface DomainTreatmentCandidate {
  id?: string;
  patientId?: string;
  patientName?: string;
  doctorName?: string;
  title?: string;
  dateKey?: string;
  basePrice?: number;
  discount?: number;
  finalPrice?: number;
  paidAmount?: number;
  labCost?: number;
  materialCost?: number;
  otherCost?: number;
}

export type TreatmentRuleResult =
  | { ok: true; computedGross: number; computedFinalPrice: number }
  | {
      ok: false;
      code: 'INVALID_TREATMENT_DATA' | 'FORBIDDEN_DISCOUNT_LIMIT';
      message: string;
    };

export interface DomainFinancialCandidate {
  id?: string;
  kind?: string;
  subType?: string;
  status?: string;
  title?: string;
  amount?: number;
  dueDateKey?: string;
  sayadiId?: string;
  sayadiStatus?: string;
}

export type FinancialRuleResult =
  | { ok: true }
  | {
      ok: false;
      code: 'INVALID_FINANCIAL_DATA';
      message: string;
    };

const PERSIAN_TO_ASCII_DIGITS: Record<string, string> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function toAsciiDigitsPure(raw: string): string {
  return String(raw || '').replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_TO_ASCII_DIGITS[ch] ?? ch);
}

/**
 * Canonical Persian text normalizer for identity, doctor, and chair comparisons.
 * Maps Arabic ي/ك/ة/أ/إ/آ variants, converts digits to ASCII, strips ZWNJ/tatweel/diacritics,
 * and collapses whitespace so spelling differences cannot bypass conflict guards.
 */
export function normalizePersianTextPure(raw?: string): string {
  return toAsciiDigitsPure(String(raw || ''))
    .replace(/ي/g, 'ی')
    .replace(/ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[أإ]/g, 'ا')
    .replace(/[\u200c\u200b\u200d\u200e\u200f\u0640\u064b-\u065f\u0670]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Canonical 10-digit suffix matcher for Iranian mobile/landline numbers.
 * Handles 0912..., +98912..., 0098912..., and Persian/Arabic digits identically.
 */
export function normalizeClinicPhoneSuffix(raw?: string): string {
  const digits = toAsciiDigitsPure(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function normalizeJalaliDateKey(raw: string): string {
  return toAsciiDigitsPure(String(raw || '').trim()).replace(/\//g, '-');
}

export function isLeapJalaliYearPure(jy: number): boolean {
  const breaks = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394,
    2456, 3178,
  ];
  let jp = breaks[0];
  let jump = 0;
  for (let i = 1; i < breaks.length; i += 1) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    jp = jm;
  }
  let n = jy - jp;
  if (jump - n < 6) {
    n = n - jump + Math.trunc((jump + 4) / 33) * 33;
  }
  let leap = (((n + 1) % 33) - 1) % 4;
  if (leap === -1) leap = 4;
  return leap === 0;
}

export function isValidJalaliDateKeyPure(raw: string): boolean {
  const key = normalizeJalaliDateKey(raw);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1300 || y > 1500) return false;
  if (mo < 1 || mo > 12) return false;
  const maxDay = mo <= 6 ? 31 : mo <= 11 ? 30 : isLeapJalaliYearPure(y) ? 30 : 29;
  return d >= 1 && d <= maxDay;
}

export function parseTimeToMinutesPure(raw: string): number {
  const clean = toAsciiDigitsPure(String(raw || '').trim());
  const m = /^(\d{2}):(\d{2})$/.exec(clean);
  if (!m) return -1;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
  return hh * 60 + mm;
}

export function isAppointmentActiveStatus(status?: string): boolean {
  const s = String(status || 'scheduled').trim().toLowerCase();
  return s !== 'cancelled' && s !== 'no_show' && s !== 'waitlist';
}

export function isSamePatientIdentity(
  a: { patientId?: string; patientPhone?: string; patientName?: string },
  b: { patientId?: string; patientPhone?: string; patientName?: string }
): boolean {
  const idA = String(a.patientId || '').trim();
  const idB = String(b.patientId || '').trim();
  // Provisional booking identifiers cannot establish a distinct patient yet.
  if (idA && idB && !/(^|[-_])temp($|[-_])/i.test(idA) && !/(^|[-_])temp($|[-_])/i.test(idB)) {
    return idA === idB;
  }
  if (idA && idA === idB) return true;

  const phoneA = normalizeClinicPhoneSuffix(a.patientPhone);
  const phoneB = normalizeClinicPhoneSuffix(b.patientPhone);
  if (phoneA.length >= 9 && phoneB.length >= 9 && phoneA === phoneB) return true;

  const nameA = normalizePersianTextPure(a.patientName);
  const nameB = normalizePersianTextPure(b.patientName);
  if (nameA.length >= 2 && nameB.length >= 2 && nameA === nameB) return true;

  return false;
}

/**
 * Enforces all atomic clinic scheduling invariants:
 * 1) Valid Jalali date & HH:MM time
 * 2) Single active appointment per patient per Jalali day (hard invariant)
 * 3) No overlapping active appointments for the same doctor
 * 4) No overlapping active appointments on the same dental unit
 */
export function checkAppointmentDomainRules(
  candidate: DomainAppointmentCandidate,
  sameDayExisting: DomainAppointmentCandidate[]
): AppointmentRuleResult {
  const normalizedDateKey = normalizeJalaliDateKey(candidate.dateKey);
  const normalizedTime = toAsciiDigitsPure(String(candidate.time || '').trim());
  const newStart = parseTimeToMinutesPure(normalizedTime);
  if (!isValidJalaliDateKeyPure(normalizedDateKey) || newStart < 0) {
    return {
      ok: false,
      code: 'INVALID_APPOINTMENT_DATETIME',
      message: 'فرمت تاریخ شمسی یا ساعت نوبت نامعتبر است.',
    };
  }

  const rawDuration = Number(candidate.durationMin);
  const durationMin = Math.max(
    15,
    Math.min(240, Math.round(Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 45))
  );
  const newEnd = newStart + durationMin;

  // Inactive statuses (cancelled / no_show / waitlist) do not reserve chair capacity or daily patient slot
  if (!isAppointmentActiveStatus(candidate.status)) {
    return { ok: true, normalizedDateKey, normalizedTime, durationMin };
  }

  const doctorVal = normalizePersianTextPure(candidate.doctorName);
  const unitVal = normalizePersianTextPure(candidate.unitName);

  // Pass 1: Strict single active appointment per patient per Jalali day
  for (const existing of sameDayExisting) {
    if (String(existing.id) === String(candidate.id)) continue;
    if (normalizeJalaliDateKey(existing.dateKey) !== normalizedDateKey) continue;
    if (!isAppointmentActiveStatus(existing.status)) continue;

    if (isSamePatientIdentity(candidate, existing)) {
      return {
        ok: false,
        code: 'CONFLICT_PATIENT_SAME_DAY',
        message: `بیمار «${candidate.patientName || existing.patientName || ''}» در این تاریخ قبلاً ساعت ${existing.time} نزد ${existing.doctorName || 'پزشک'} نوبت فعال دارد و ثبت نوبت دوم در همان روز مجاز نیست.`,
        conflictWith: {
          id: existing.id,
          patientName: existing.patientName || '',
          doctorName: existing.doctorName || '',
          unitName: existing.unitName || '',
          time: existing.time,
        },
      };
    }
  }

  // Pass 2: Doctor and dental unit overlap detection
  for (const existing of sameDayExisting) {
    if (String(existing.id) === String(candidate.id)) continue;
    if (normalizeJalaliDateKey(existing.dateKey) !== normalizedDateKey) continue;
    if (!isAppointmentActiveStatus(existing.status)) continue;

    const exStart = parseTimeToMinutesPure(existing.time);
    if (exStart < 0) continue;
    const rawExDuration = Number(existing.durationMin);
    const exDuration = Math.max(
      15,
      Math.min(240, Math.round(Number.isFinite(rawExDuration) && rawExDuration > 0 ? rawExDuration : 45))
    );
    const exEnd = exStart + exDuration;
    const overlaps = newStart < exEnd && newEnd > exStart;
    if (!overlaps) continue;

    if (doctorVal && normalizePersianTextPure(existing.doctorName) === doctorVal) {
      return {
        ok: false,
        code: 'CONFLICT_DOCTOR_OVERLAP',
        message: `تداخل هم‌زمان: ${existing.doctorName} در ساعت ${existing.time} برای «${existing.patientName}» نوبت فعال دارد.`,
        conflictWith: {
          id: existing.id,
          patientName: existing.patientName || '',
          doctorName: existing.doctorName || '',
          unitName: existing.unitName || '',
          time: existing.time,
        },
      };
    }

    if (unitVal && normalizePersianTextPure(existing.unitName) === unitVal) {
      return {
        ok: false,
        code: 'CONFLICT_UNIT_OVERLAP',
        message: `تداخل یونیت: ${existing.unitName} در ساعت ${existing.time} در اختیار ${existing.doctorName} است.`,
        conflictWith: {
          id: existing.id,
          patientName: existing.patientName || '',
          doctorName: existing.doctorName || '',
          unitName: existing.unitName || '',
          time: existing.time,
        },
      };
    }
  }

  return { ok: true, normalizedDateKey, normalizedTime, durationMin };
}

export const MAX_CLINICAL_TEXT_LENGTH = 500;
export const MAX_POSTGRES_BIGINT = 9223372036854775807n;

/**
 * Validates signed 64-bit PostgreSQL BIGINT non-negative monetary amount (in Rial/Toman minor units).
 */
export function validateBigIntMoneyAmount(
  value: bigint
): { ok: true; amount: bigint } | { ok: false; code: 'INVALID_BIGINT_MONEY'; message: string } {
  if (typeof value !== 'bigint') {
    return {
      ok: false,
      code: 'INVALID_BIGINT_MONEY',
      message: 'مبلغ پولی باید از نوع عدد صحیح دقیق (BigInt) باشد.',
    };
  }
  if (value < 0n || value > MAX_POSTGRES_BIGINT) {
    return {
      ok: false,
      code: 'INVALID_BIGINT_MONEY',
      message: 'مبلغ پولی خارج از بازه مجاز BIGINT غیرمنفی است.',
    };
  }
  return { ok: true, amount: value };
}

/**
 * Exact BigInt addition with explicit PostgreSQL BIGINT overflow protection.
 */
export function addMoneyBigInt(amounts: readonly bigint[]): bigint {
  let sum = 0n;
  for (const amt of amounts) {
    const check = validateBigIntMoneyAmount(amt);
    if (!check.ok) {
      throw new RangeError(check.message);
    }
    if (MAX_POSTGRES_BIGINT - sum < amt) {
      throw new RangeError('سرریز سقف BIGINT در جمع مبالغ مالی رخ داد.');
    }
    sum += amt;
  }
  return sum;
}

/**
 * Exact integer-only installment splitter (zero floating-point arithmetic).
 * Distributes remainder (+1) across the earliest installments so sum(parts) === totalAmount ALWAYS holds.
 */
export function splitInstallmentsExact(totalAmount: number, count: number): number[] {
  if (!Number.isSafeInteger(totalAmount) || totalAmount < 0) {
    throw new RangeError('مبلغ کل تقسیط باید عدد صحیح غیرمنفی و ایمن باشد.');
  }
  if (!Number.isSafeInteger(count) || count < 1 || count > 120) {
    throw new RangeError('تعداد اقساط باید عدد صحیح بین ۱ تا ۱۲۰ باشد.');
  }
  const base = Math.floor(totalAmount / count);
  const remainder = totalAmount - base * count;
  const parts: number[] = [];
  for (let i = 0; i < count; i += 1) {
    parts.push(i < remainder ? base + 1 : base);
  }
  return parts;
}

/**
 * Validates clinical treatment pricing, non-negative bounds, >100% discount rejection, and secretary discount caps.
 */
export function validateTreatmentDomainRules(
  input: DomainTreatmentCandidate,
  opts: { isAdmin: boolean; maxSecretaryDiscountPercent?: number }
): TreatmentRuleResult {
  const title = String(input.title || '').trim();
  const patientName = String(input.patientName || '').trim();
  const doctorName = String(input.doctorName || '').trim();
  if (!title || !patientName || !doctorName) {
    return {
      ok: false,
      code: 'INVALID_TREATMENT_DATA',
      message: 'عنوان درمان، نام بیمار و نام پزشک معالج الزامی است.',
    };
  }
  if (
    title.length > MAX_CLINICAL_TEXT_LENGTH ||
    patientName.length > MAX_CLINICAL_TEXT_LENGTH ||
    doctorName.length > MAX_CLINICAL_TEXT_LENGTH
  ) {
    return {
      ok: false,
      code: 'INVALID_TREATMENT_DATA',
      message: 'طول متن عنوان درمان یا نام بیمار/پزشک از حد مجاز بیشتر است.',
    };
  }
  if (input.dateKey && !isValidJalaliDateKeyPure(input.dateKey)) {
    return {
      ok: false,
      code: 'INVALID_TREATMENT_DATA',
      message: 'تاریخ شمسی درمان نامعتبر است.',
    };
  }

  const basePrice = Number(input.basePrice ?? 0);
  const labCost = Number(input.labCost ?? 0);
  const materialCost = Number(input.materialCost ?? 0);
  const otherCost = Number(input.otherCost ?? 0);
  const discount = Number(input.discount ?? 0);
  const paidAmount = Number(input.paidAmount ?? 0);

  const numericValues = [basePrice, labCost, materialCost, otherCost, discount, paidAmount];
  if (
    numericValues.some(
      (v) => !Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER
    )
  ) {
    return {
      ok: false,
      code: 'INVALID_TREATMENT_DATA',
      message: 'مبالغ درمان، تخفیف و پرداختی نمی‌توانند منفی، نامعتبر یا خارج از محدوده ایمن باشند.',
    };
  }

  const rawGross = basePrice + labCost + materialCost + otherCost;
  if (!Number.isFinite(rawGross) || rawGross > Number.MAX_SAFE_INTEGER) {
    return {
      ok: false,
      code: 'INVALID_TREATMENT_DATA',
      message: 'جمع مبلغ کل درمان از سقف عدد ایمن فراتر رفته است.',
    };
  }

  const computedGross = Math.round(rawGross);
  if (discount > computedGross) {
    return {
      ok: false,
      code: 'INVALID_TREATMENT_DATA',
      message: 'مبلغ تخفیف نمی‌تواند از مبلغ کل درمان (۱۰۰٪) بیشتر باشد.',
    };
  }

  const computedFinalPrice = Math.max(0, Math.round(computedGross - discount));

  const maxPct = Math.max(0, Math.min(100, Number(opts.maxSecretaryDiscountPercent ?? 10)));
  if (!opts.isAdmin && discount > 0 && computedGross > 0) {
    const pct = Math.round((discount / computedGross) * 100);
    if (pct > maxPct) {
      return {
        ok: false,
        code: 'FORBIDDEN_DISCOUNT_LIMIT',
        message: `سقف تخفیف مجاز بدون تأیید مدیر ${maxPct}٪ است.`,
      };
    }
  }

  return { ok: true, computedGross, computedFinalPrice };
}

const VALID_FINANCIAL_KINDS = new Set([
  'payment',
  'installment',
  'check',
  'guarantee_check',
  'promissory_note',
  'expense',
  'refund',
]);

const VALID_FINANCIAL_STATUSES = new Set([
  'paid',
  'pending',
  'overdue',
  'bounced',
  'returned',
  'cancelled',
  'held_guarantee',
]);

/**
 * Validates financial item invariants (positive safe amount, valid kind/status, 16-digit Sayadi ID if provided).
 */
export function validateFinancialDomainRules(input: DomainFinancialCandidate): FinancialRuleResult {
  const title = String(input.title || '');
  if (title.length > MAX_CLINICAL_TEXT_LENGTH) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'طول عنوان سند مالی از حد مجاز بیشتر است.',
    };
  }
  const amount = Number(input.amount ?? 0);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'مبلغ سند مالی باید عدد صحیح (تومان)، غیرمنفی و در محدوده ایمن باشد.',
    };
  }
  const kind = String(input.kind || 'installment').trim();
  if (!VALID_FINANCIAL_KINDS.has(kind)) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'نوع سند مالی نامعتبر است.',
    };
  }
  const status = String(input.status || 'pending').trim();
  if (!VALID_FINANCIAL_STATUSES.has(status)) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'وضعیت سند مالی نامعتبر است.',
    };
  }
  const sayadiStatus = String(input.sayadiStatus || '').trim().toLowerCase();
  if (status === 'paid' && (sayadiStatus === 'bounced' || sayadiStatus === 'replaced')) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'چک برگشتی یا جایگزین‌شده نمی‌تواند هم‌زمان وضعیت وصول‌شده (پاس‌شده) داشته باشد.',
    };
  }
  if (kind === 'guarantee_check' && status === 'paid' && amount > 0) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'چک ضمانت صرفاً وثیقه است و نمی‌تواند به‌عنوان دریافتی نقدی (وصول‌شده) ثبت شود.',
    };
  }
  if (input.dueDateKey && !isValidJalaliDateKeyPure(input.dueDateKey)) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'تاریخ سررسید شمسی نامعتبر است.',
    };
  }
  if (kind === 'payment' && input.subType !== 'shift_close' && amount === 0) {
    return { ok: false, code: 'INVALID_FINANCIAL_DATA', message: 'مبلغ دریافت باید مثبت باشد.' };
  }
  const sayadi = toAsciiDigitsPure(String(input.sayadiId || '').trim()).replace(/[\s-]/g, '');
  if (sayadi.length > 0 && (sayadi.length !== 16 || /^(\d)\1{15}$/.test(sayadi))) {
    return {
      ok: false,
      code: 'INVALID_FINANCIAL_DATA',
      message: 'شناسه صیادی در صورت ثبت باید دقیقاً ۱۶ رقم معتبر باشد.',
    };
  }
  return { ok: true };
}

export interface DomainInventoryCandidate {
  name?: string;
  quantity?: number;
  minQuantity?: number;
  expiryKey?: string;
}

export type InventoryRuleResult =
  | { ok: true }
  | { ok: false; code: 'INVALID_INVENTORY_DATA'; message: string };

export function validateInventoryDomainRules(input: DomainInventoryCandidate): InventoryRuleResult {
  const name = String(input.name || '').trim();
  if (!name) {
    return { ok: false, code: 'INVALID_INVENTORY_DATA', message: 'نام قلم مصرفی انبار الزامی است.' };
  }
  const qty = Number(input.quantity ?? 0);
  const minQty = Number(input.minQuantity ?? 0);
  if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(minQty) || minQty < 0) {
    return {
      ok: false,
      code: 'INVALID_INVENTORY_DATA',
      message: 'موجودی و حداقل هشدار انبار نمی‌توانند منفی یا نامعتبر باشند.',
    };
  }
  if (input.expiryKey && String(input.expiryKey).trim() && !isValidJalaliDateKeyPure(input.expiryKey)) {
    return {
      ok: false,
      code: 'INVALID_INVENTORY_DATA',
      message: 'تاریخ انقضای شمسی قلم انبار نامعتبر است.',
    };
  }
  return { ok: true };
}

export interface DomainLabOrderCandidate {
  patientName?: string;
  workType?: string;
  cost?: number;
  sendDateKey?: string;
  dueDateKey?: string;
  receivedDateKey?: string;
}

export type LabOrderRuleResult =
  | { ok: true }
  | { ok: false; code: 'INVALID_LAB_ORDER_DATA'; message: string };

export function validateLabOrderDomainRules(input: DomainLabOrderCandidate): LabOrderRuleResult {
  const patientName = String(input.patientName || '').trim();
  const workType = String(input.workType || '').trim();
  if (!patientName || !workType) {
    return {
      ok: false,
      code: 'INVALID_LAB_ORDER_DATA',
      message: 'نام بیمار و نوع کار لابراتوار الزامی است.',
    };
  }
  if (patientName.length > MAX_CLINICAL_TEXT_LENGTH || workType.length > MAX_CLINICAL_TEXT_LENGTH) {
    return {
      ok: false,
      code: 'INVALID_LAB_ORDER_DATA',
      message: 'طول نام بیمار یا نوع کار لابراتوار از حد مجاز بیشتر است.',
    };
  }
  const cost = Number(input.cost ?? 0);
  if (!Number.isFinite(cost) || !Number.isSafeInteger(cost) || cost < 0) {
    return {
      ok: false,
      code: 'INVALID_LAB_ORDER_DATA',
      message: 'هزینه لابراتوار باید عدد صحیح غیرمنفی (تومان) باشد.',
    };
  }
  for (const dt of [input.sendDateKey, input.dueDateKey, input.receivedDateKey]) {
    if (dt && String(dt).trim() && !isValidJalaliDateKeyPure(dt)) {
      return {
        ok: false,
        code: 'INVALID_LAB_ORDER_DATA',
        message: 'فرمت تاریخ شمسی در سفارش لابراتوار نامعتبر است.',
      };
    }
  }
  const sendNorm = input.sendDateKey ? normalizeJalaliDateKey(input.sendDateKey) : '';
  const dueNorm = input.dueDateKey ? normalizeJalaliDateKey(input.dueDateKey) : '';
  const recNorm = input.receivedDateKey ? normalizeJalaliDateKey(input.receivedDateKey) : '';
  if (sendNorm && dueNorm && dueNorm < sendNorm) {
    return {
      ok: false,
      code: 'INVALID_LAB_ORDER_DATA',
      message: 'تاریخ تحویل مورد انتظار لابراتوار نمی‌تواند قبل از تاریخ ارسال باشد.',
    };
  }
  if (sendNorm && recNorm && recNorm < sendNorm) {
    return {
      ok: false,
      code: 'INVALID_LAB_ORDER_DATA',
      message: 'تاریخ دریافت از لابراتوار نمی‌تواند قبل از تاریخ ارسال باشد.',
    };
  }
  return { ok: true };
}

export interface DomainPatientCandidate {
  fullName?: string;
  phone?: string;
  fileNumber?: string;
  nationalId?: string;
  idType?: 'iranian' | 'foreign' | 'infant';
}

export type PatientRuleResult =
  | { ok: true }
  | { ok: false; code: 'INVALID_PATIENT_DATA'; message: string };

/**
 * Enforces mandatory Iranian patient registration rules identically on client & server.
 */
export function validatePatientDomainRules(input: DomainPatientCandidate): PatientRuleResult {
  const fullName = String(input.fullName || '').trim();
  const lettersCount = (fullName.match(/\p{L}/gu) || []).length;
  if (fullName.length < 2 || lettersCount < 2) {
    return {
      ok: false,
      code: 'INVALID_PATIENT_DATA',
      message: 'نام و نام خانوادگی بیمار الزامی است (حداقل ۲ حرف).',
    };
  }
  let phoneDigits = toAsciiDigitsPure(String(input.phone || '')).replace(/[^\d]/g, '');
  if (phoneDigits.startsWith('0098') && phoneDigits.length === 14) {
    phoneDigits = `0${phoneDigits.slice(4)}`;
  } else if (phoneDigits.startsWith('98') && phoneDigits.length === 12) {
    phoneDigits = `0${phoneDigits.slice(2)}`;
  } else if (phoneDigits.startsWith('9') && phoneDigits.length === 10) {
    phoneDigits = `0${phoneDigits}`;
  }
  if (!/^09\d{9}$/.test(phoneDigits)) {
    return {
      ok: false,
      code: 'INVALID_PATIENT_DATA',
      message: 'شماره موبایل معتبر ۱۱ رقمی ایرانی (شروع با ۰۹) الزامی است.',
    };
  }
  return validatePatientDocument(input.idType, input.nationalId);
}

/** Never invent a different ID by stripping invalid characters from user input.
 * Quick registration can omit a national ID. Full reception requires it for Iranian adults.
 */
export function validatePatientDocument(
  idType: DomainPatientCandidate['idType'],
  raw: string | undefined,
  fullRegistration = false
): {ok: true; value: string} | Extract<PatientRuleResult, {ok:false}> {
  const natAscii = toAsciiDigitsPure(String(raw ?? '')).trim();
  if (idType === 'foreign') {
    return /^[A-Za-z0-9]{6,16}$/.test(natAscii)
      ? {ok:true, value:natAscii.toUpperCase()}
      : {ok:false, code:'INVALID_PATIENT_DATA', message:'شناسه اتباع یا گذرنامه باید ۶ تا ۱۶ رقم یا حرف انگلیسی باشد.'};
  }
  if (!natAscii && (!fullRegistration || idType === 'infant')) return {ok:true, value:''};
  if (natAscii.length > 0 && !/^[\d\s-]+$/.test(natAscii)) {
    return {
      ok: false,
      code: 'INVALID_PATIENT_DATA',
      message: 'کد ملی فقط باید شامل رقم باشد.',
    };
  }
  const natRaw = natAscii.replace(/[\s-]/g, '');
  if (!/^\d{10}$/.test(natRaw)) {
    return {
      ok: false,
      code: 'INVALID_PATIENT_DATA',
      message: 'کد ملی باید دقیقاً ۱۰ رقم باشد.',
    };
  }
  if (natRaw.length === 10 && /^(\d)\1{9}$/.test(natRaw)) {
    return {
      ok: false,
      code: 'INVALID_PATIENT_DATA',
      message: 'کد ملی تکراری نامعتبر است.',
    };
  }
  if (natRaw.length === 10) {
    const check = Number(natRaw[9]);
    let sum = 0;
    for (let i = 0; i < 9; i += 1) {
      sum += Number(natRaw[i]) * (10 - i);
    }
    const rem = sum % 11;
    const valid = rem < 2 ? check === rem : check === 11 - rem;
    if (!valid) {
      return {
        ok: false,
        code: 'INVALID_PATIENT_DATA',
        message: 'رقم کنترل کد ملی ایرانی نامعتبر است.',
      };
    }
  }
  return { ok: true, value: natRaw };
}

export interface DomainImplantCandidate {
  patientId?: string;
  patientName?: string;
  brand?: string;
  toothPalmer?: string;
  placementDateKey?: string;
  totalCost?: number;
}

export type ImplantRuleResult =
  | { ok: true }
  | { ok: false; code: 'INVALID_IMPLANT_DATA'; message: string };

/**
 * Enforces mandatory Iranian implant case rules identically on client & server.
 */
export function validateImplantDomainRules(input: DomainImplantCandidate): ImplantRuleResult {
  const patientId = String(input.patientId || '').trim();
  const patientName = String(input.patientName || '').trim();
  const brand = String(input.brand || '').trim();
  if (!patientId || !patientName) {
    return {
      ok: false,
      code: 'INVALID_IMPLANT_DATA',
      message: 'انتخاب بیمار معتبر (شناسه و نام) برای پرونده ایمپلنت الزامی است.',
    };
  }
  if (!brand) {
    return {
      ok: false,
      code: 'INVALID_IMPLANT_DATA',
      message: 'ثبت برند ایمپلنت الزامی است.',
    };
  }
  if (input.placementDateKey && String(input.placementDateKey).trim()) {
    if (!isValidJalaliDateKeyPure(input.placementDateKey)) {
      return {
        ok: false,
        code: 'INVALID_IMPLANT_DATA',
        message: 'تاریخ شمسی کاشت ایمپلنت نامعتبر است.',
      };
    }
  }
  if (input.totalCost !== undefined && input.totalCost !== null) {
    const numCost = Number(input.totalCost);
    if (!Number.isFinite(numCost) || !Number.isInteger(numCost) || numCost < 0) {
      return {
        ok: false,
        code: 'INVALID_IMPLANT_DATA',
        message: 'هزینه ایمپلنت باید عدد صحیح غیرمنفی (تومان) باشد.',
      };
    }
    const costCheck = validateBigIntMoneyAmount(BigInt(numCost));
    if (!costCheck.ok) {
      return {
        ok: false,
        code: 'INVALID_IMPLANT_DATA',
        message: costCheck.message,
      };
    }
  }
  return { ok: true };
}

export interface DomainAppointmentMandatoryCandidate {
  patientName?: string;
  patientPhone?: string;
  doctorName?: string;
  unitName?: string;
  dateKey?: string;
  time?: string;
  status?: string;
}

export type AppointmentMandatoryRuleResult =
  | { ok: true; normalizedDateKey: string; normalizedTime: string }
  | { ok: false; code: 'INVALID_APPOINTMENT_MANDATORY'; message: string };

/**
 * Enforces Iranian clinic reception mandatory fields for active appointments:
 * patientName, doctorName, unitName, valid Jalali dateKey, and valid HH:MM time.
 * Inactive statuses (cancelled / no_show / waitlist) skip chair/doctor requirements.
 */
export function validateAppointmentMandatoryFields(
  candidate: DomainAppointmentMandatoryCandidate
): AppointmentMandatoryRuleResult {
  const normalizedDateKey = normalizeJalaliDateKey(String(candidate.dateKey || ''));
  const normalizedTime = toAsciiDigitsPure(String(candidate.time || '').trim());
  if (!isValidJalaliDateKeyPure(normalizedDateKey) || parseTimeToMinutesPure(normalizedTime) < 0) {
    return {
      ok: false,
      code: 'INVALID_APPOINTMENT_MANDATORY',
      message: 'تاریخ شمسی و ساعت نوبت باید به فرمت معتبر وارد شوند.',
    };
  }
  if (!isAppointmentActiveStatus(candidate.status)) {
    return { ok: true, normalizedDateKey, normalizedTime };
  }
  if (String(candidate.patientName || '').trim().length < 2) {
    return {
      ok: false,
      code: 'INVALID_APPOINTMENT_MANDATORY',
      message: 'نام و نام خانوادگی بیمار برای ثبت نوبت فعال الزامی است.',
    };
  }
  if (String(candidate.doctorName || '').trim().length < 2) {
    return {
      ok: false,
      code: 'INVALID_APPOINTMENT_MANDATORY',
      message: 'انتخاب پزشک معالج برای ثبت نوبت فعال الزامی است.',
    };
  }
  if (String(candidate.unitName || '').trim().length < 2) {
    return {
      ok: false,
      code: 'INVALID_APPOINTMENT_MANDATORY',
      message: 'انتخاب یونیت درمانی برای ثبت نوبت فعال الزامی است.',
    };
  }
  return { ok: true, normalizedDateKey, normalizedTime };
}

/**
 * Validates client X-Idempotency-Key header format (safe ASCII token, 8..128 chars).
 */
export function normalizeIdempotencyKey(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!/^[a-zA-Z0-9._:-]{8,128}$/.test(trimmed)) return null;
  return trimmed;
}

export interface SimilarPatientSearchInput {
  editingId?: string;
  fullName?: string;
  phone?: string;
  secondaryPhone?: string;
  nationalId?: string;
  fileNumber?: string;
}

export interface SimilarPatientRecordLike {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  secondaryPhone?: string;
  nationalId?: string;
  archivedAt?: string;
}

export type DuplicateMatchReason =
  | 'exact_national_id'
  | 'exact_file_number'
  | 'exact_phone'
  | 'shared_secondary_phone'
  | 'similar_name';

export interface SimilarPatientCandidate<T extends SimilarPatientRecordLike = SimilarPatientRecordLike> {
  patient: T;
  reasons: DuplicateMatchReason[];
  score: number;
  isHardDuplicate: boolean;
}

function normalizeIdTokenPure(raw?: string): string {
  return toAsciiDigitsPure(String(raw || ''))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Pure duplicate / similarity detector for Iranian clinic patient intake (V4 Section 3).
 * Never auto-merges: returns ranked candidates with explicit match reasons so reception
 * can choose "Open existing", "Register as family member", or "Confirm distinct patient".
 */
export function findSimilarPatientCandidates<T extends SimilarPatientRecordLike>(
  input: SimilarPatientSearchInput,
  pool: readonly T[]
): SimilarPatientCandidate<T>[] {
  const nameNorm = normalizePersianTextPure(input.fullName);
  const nameTokens = nameNorm.split(' ').filter((tok) => tok.length >= 2);
  const phoneSuffix = normalizeClinicPhoneSuffix(input.phone);
  const secPhoneSuffix = normalizeClinicPhoneSuffix(input.secondaryPhone);
  const natNorm = normalizeIdTokenPure(input.nationalId);
  const fileNorm = toAsciiDigitsPure(String(input.fileNumber || '')).trim().toUpperCase();

  const inputPhones = [phoneSuffix, secPhoneSuffix].filter((p) => p.length >= 9);
  const matches: SimilarPatientCandidate<T>[] = [];

  for (const p of pool) {
    if (input.editingId && p.id === input.editingId) continue;
    const reasons: DuplicateMatchReason[] = [];
    let score = 0;
    let isHardDuplicate = false;

    const pNat = normalizeIdTokenPure(p.nationalId);
    if (natNorm.length >= 6 && pNat && pNat === natNorm) {
      reasons.push('exact_national_id');
      score += 100;
      isHardDuplicate = true;
    }

    const pFile = toAsciiDigitsPure(String(p.fileNumber || '')).trim().toUpperCase();
    if (fileNorm && pFile && pFile === fileNorm) {
      reasons.push('exact_file_number');
      score += 95;
      isHardDuplicate = true;
    }

    const pMainPhone = normalizeClinicPhoneSuffix(p.phone);
    const pSecPhone = normalizeClinicPhoneSuffix(p.secondaryPhone);
    if (phoneSuffix.length >= 9 && pMainPhone.length >= 9 && pMainPhone === phoneSuffix) {
      reasons.push('exact_phone');
      score += 80;
    } else if (
      inputPhones.length > 0 &&
      ((pSecPhone.length >= 9 && inputPhones.includes(pSecPhone)) ||
        (secPhoneSuffix.length >= 9 && pMainPhone.length >= 9 && pMainPhone === secPhoneSuffix))
    ) {
      reasons.push('shared_secondary_phone');
      score += 65;
    }

    const pNameNorm = normalizePersianTextPure(p.fullName);
    if (nameNorm.length >= 3 && pNameNorm.length >= 3) {
      if (pNameNorm === nameNorm) {
        reasons.push('similar_name');
        score += 70;
      } else if (nameTokens.length >= 2) {
        const pTokens = pNameNorm.split(' ').filter((tok) => tok.length >= 2);
        const overlap = nameTokens.filter((t) => pTokens.includes(t)).length;
        const minLen = Math.min(nameTokens.length, pTokens.length);
        if (minLen >= 2 && overlap >= 2 && overlap / minLen >= 0.66) {
          reasons.push('similar_name');
          score += 45;
        }
      }
    }

    if (reasons.length > 0) {
      matches.push({ patient: p, reasons, score, isHardDuplicate });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}

