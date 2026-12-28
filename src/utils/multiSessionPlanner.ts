import { Appointment, DoctorIntradayBlock, DoctorShiftSchedule } from '../types/clinic';
import { normalizeClinicPhoneSuffix, normalizePersianTextPure } from '../domain/clinicRules';
import {
  addJalaliDays,
  getIranHoliday,
  getPersianWeekdayIndex,
  isValidJalaliKey,
  parseJalaliKey,
} from './jalali';

function normalizePhoneDigits(val: string): string {
  return normalizeClinicPhoneSuffix(val);
}

function isJalaliDayClosed(dateKey: string): boolean {
  const { jy, jm, jd } = parseJalaliKey(dateKey);
  const wIdx = getPersianWeekdayIndex(jy, jm, jd);
  return wIdx === 6 || Boolean(getIranHoliday(jm, jd, jy));
}

export type MultiSessionProtocolId =
  | 'custom_interval'
  | 'endo_crown'
  | 'implant_full'
  | 'prosthesis_crown'
  | 'ortho_monthly';

export interface MultiSessionStepTemplate {
  offsetDays: number;
  title: string;
  durationMin: number;
}

export interface MultiSessionProtocol {
  id: MultiSessionProtocolId;
  label: string;
  shortLabel: string;
  description: string;
  steps: MultiSessionStepTemplate[];
}

/**
 * World-class & Iranian dental clinic multi-session clinical protocols.
 * Day offsets reflect standard endodontic, implant osseointegration, prosthetic lab, and orthodontic intervals.
 */
export const CLINICAL_MULTI_SESSION_PROTOCOLS: MultiSessionProtocol[] = [
  {
    id: 'endo_crown',
    label: 'پروتکل عصب‌کشی تا روکش (۴ جلسه)',
    shortLabel: 'عصب‌کشی تا روکش',
    description: 'پالپکتومی ← پرکردن کانال و بیلدآپ (+۷) ← قالب‌گیری روکش (+۱۴) ← تحویل روکش (+۲۸)',
    steps: [
      { offsetDays: 0, title: 'عصب‌کشی (پالپکتومی و کانال‌سازی)', durationMin: 60 },
      { offsetDays: 7, title: 'پرکردن کانال و بیلدآپ', durationMin: 45 },
      { offsetDays: 14, title: 'تراش و قالب‌گیری روکش', durationMin: 45 },
      { offsetDays: 28, title: 'سمان و تحویل نهایی روکش', durationMin: 30 },
    ],
  },
  {
    id: 'implant_full',
    label: 'پروتکل ایمپلنت صفر تا صد (۵ جلسه)',
    shortLabel: 'ایمپلنت صفر تا صد',
    description: 'کاشت فیکسچر ← کشیدن بخیه (+۱۰) ← هیلینگ (+۹۰) ← قالب‌گیری (+۱۰۵) ← تحویل روکش (+۱۲۰)',
    steps: [
      { offsetDays: 0, title: 'جراحی کاشت ایمپلنت (فیکسچر)', durationMin: 60 },
      { offsetDays: 10, title: 'کشیدن بخیه و بررسی زخم', durationMin: 20 },
      { offsetDays: 90, title: 'بازکردن لثه و بستن هیلینگ', durationMin: 30 },
      { offsetDays: 105, title: 'قالب‌گیری ایمپلنت', durationMin: 45 },
      { offsetDays: 120, title: 'تحویل روکش ایمپلنت', durationMin: 30 },
    ],
  },
  {
    id: 'prosthesis_crown',
    label: 'پروتکل روکش / لمینت / بریج (۳ جلسه)',
    shortLabel: 'روکش / لمینت',
    description: 'تراش و قالب‌گیری ← فریم و پروو (+۷) ← سمان و تحویل نهایی (+۱۴)',
    steps: [
      { offsetDays: 0, title: 'تراش و قالب‌گیری', durationMin: 60 },
      { offsetDays: 7, title: 'فریم و پروو (Try-in)', durationMin: 30 },
      { offsetDays: 14, title: 'سمان و تحویل نهایی', durationMin: 30 },
    ],
  },
  {
    id: 'ortho_monthly',
    label: 'پروتکل ارتودنسی ماهانه (۶ جلسه)',
    shortLabel: 'ارتودنسی ماهانه',
    description: 'شروع درمان و ۵ جلسه تنظیم ماهانه (هر ۳۰ روز)',
    steps: [
      { offsetDays: 0, title: 'شروع / تنظیم ارتودنسی', durationMin: 45 },
      { offsetDays: 30, title: 'تنظیم ماهانه ارتودنسی (ماه ۲)', durationMin: 30 },
      { offsetDays: 60, title: 'تنظیم ماهانه ارتودنسی (ماه ۳)', durationMin: 30 },
      { offsetDays: 90, title: 'تنظیم ماهانه ارتودنسی (ماه ۴)', durationMin: 30 },
      { offsetDays: 120, title: 'تنظیم ماهانه ارتودنسی (ماه ۵)', durationMin: 30 },
      { offsetDays: 150, title: 'تنظیم ماهانه ارتودنسی (ماه ۶)', durationMin: 30 },
    ],
  },
  {
    id: 'custom_interval',
    label: 'تکرار منظم دلخواه',
    shortLabel: 'تکرار دلخواه',
    description: 'انتخاب تعداد جلسات (۲ تا ۸) و فاصله دلخواه بین جلسات',
    steps: [],
  },
];

export interface MultiSessionManualOverride {
  dateKey?: string;
  time?: string;
  title?: string;
  durationMin?: number;
  removed?: boolean;
}

export interface PlannedSessionItem {
  sessionKey: string;
  sessionIndex: number;
  dateKey: string;
  time: string;
  title: string;
  durationMin: number;
  shiftedTime: boolean;
  shiftedHoliday: boolean;
  outOfShift: boolean;
  hasPatientSameDayConflict: boolean;
  patientConflictTime?: string;
  hasResourceConflict: boolean;
  hasBlockConflict: boolean;
}

export interface MultiSessionPlanInput {
  protocolId: MultiSessionProtocolId;
  baseDateKey: string;
  baseTime: string;
  baseDurationMin: number;
  baseReason: string;
  recurringCount: number;
  recurringIntervalDays: number;
  extraAddedSessions: number;
  allowHolidayOverride: boolean;
  doctorName: string;
  unitName: string;
  patientId?: string;
  patientName?: string;
  patientPhone?: string;
  appointments: Appointment[];
  intradayBlocks: DoctorIntradayBlock[];
  doctorShifts: DoctorShiftSchedule[];
  clinicUnitOptions: string[];
  standardSlots: string[];
  overrides: Record<string, MultiSessionManualOverride>;
}

function parseTimeToMinutes(timeStr: string): number {
  const [h = 9, m = 0] = String(timeStr || '09:00')
    .split(':')
    .map((x) => Number(x) || 0);
  return h * 60 + m;
}

function resolveUnit(apt: Appointment, clinicUnitOptions: string[]): string {
  if (apt.unitName && apt.unitName.trim()) return apt.unitName.trim();
  return clinicUnitOptions[0] || 'یونیت ۱';
}

function isDoctorWorkingDate(
  dateKey: string,
  doctorName: string,
  shifts: DoctorShiftSchedule[]
): boolean {
  if (!doctorName || !isValidJalaliKey(dateKey) || shifts.length === 0) return true;
  const shift = shifts.find((s) => s.doctorName === doctorName);
  if (!shift) return true;
  if (shift.blockedDates?.includes(dateKey)) return false;
  const parsed = parseJalaliKey(dateKey);
  const weekday = getPersianWeekdayIndex(parsed.jy, parsed.jm, parsed.jd);
  return shift.weekdays.includes(weekday);
}

function nextWorkingDateKey(
  dateKey: string,
  doctorName = '',
  shifts: DoctorShiftSchedule[] = []
): string {
  let cursor = dateKey;
  for (let i = 1; i <= 21; i += 1) {
    cursor = addJalaliDays(dateKey, i);
    if (!isJalaliDayClosed(cursor) && isDoctorWorkingDate(cursor, doctorName, shifts)) {
      return cursor;
    }
  }
  for (let i = 1; i <= 14; i += 1) {
    cursor = addJalaliDays(dateKey, i);
    if (!isJalaliDayClosed(cursor)) return cursor;
  }
  return addJalaliDays(dateKey, 1);
}

function checkDoctorInShift(
  doctorName: string,
  dateKey: string,
  time: string,
  durationMin: number,
  shifts: DoctorShiftSchedule[]
): boolean {
  if (!doctorName || !isValidJalaliKey(dateKey) || shifts.length === 0) return true;
  const shift = shifts.find((s) => s.doctorName === doctorName);
  if (!shift) return true;
  if (shift.blockedDates?.includes(dateKey)) return false;
  const parsed = parseJalaliKey(dateKey);
  const weekday = getPersianWeekdayIndex(parsed.jy, parsed.jm, parsed.jd);
  if (!shift.weekdays.includes(weekday)) return false;
  const start = parseTimeToMinutes(time);
  const end = start + Math.max(15, durationMin || 45);
  const shStart = parseTimeToMinutes(shift.startTime);
  const shEnd = parseTimeToMinutes(shift.endTime);
  return start >= shStart && end <= shEnd;
}

/**
 * Infers the best clinical multi-session protocol for a given procedure/reason label.
 */
export function inferRecommendedProtocolForReason(reason: string): MultiSessionProtocolId {
  const normalized = (reason || '').trim();
  if (!normalized) return 'custom_interval';
  if (/ایمپلنت|فیکسچر|هیلینگ|سینوس|پودر استخوان/i.test(normalized)) return 'implant_full';
  if (/عصب|ریشه|پالپ|اندو|درمان مجدد/i.test(normalized)) return 'endo_crown';
  if (/روکش|لمینت|ونیر|بریج|پروتز|قالب/i.test(normalized)) return 'prosthesis_crown';
  if (/ارتودنسی|براکت|تنظیم ماهانه/i.test(normalized)) return 'ortho_monthly';
  return 'custom_interval';
}

/**
 * Builds a verified, conflict-aware multi-session dental plan with holiday skipping,
 * intraday block avoidance, doctor shift preference, same-day patient duplicate detection,
 * and per-session manual overrides.
 */
export function buildMultiSessionPlan(input: MultiSessionPlanInput): PlannedSessionItem[] {
  const {
    protocolId,
    baseDateKey,
    baseTime,
    baseDurationMin,
    baseReason,
    recurringCount,
    recurringIntervalDays,
    extraAddedSessions,
    allowHolidayOverride,
    doctorName,
    unitName,
    patientId,
    patientName,
    patientPhone,
    appointments,
    intradayBlocks,
    doctorShifts,
    clinicUnitOptions,
    standardSlots,
    overrides,
  } = input;

  if (!isValidJalaliKey(baseDateKey)) return [];

  const safeBaseTime = baseTime || standardSlots[0] || '09:00';
  const safeBaseDur =
    Number.isFinite(baseDurationMin) && baseDurationMin > 0
      ? Math.max(15, Math.min(240, Math.round(baseDurationMin)))
      : 45;
  const normalizedPhone = normalizePhoneDigits(patientPhone || '');
  const normalizedName = normalizePersianTextPure(patientName);
  const normalizedDoctor = normalizePersianTextPure(doctorName);
  const normalizedUnit = normalizePersianTextPure(unitName);

  // 1. Determine raw template steps
  const protocol = CLINICAL_MULTI_SESSION_PROTOCOLS.find((p) => p.id === protocolId);
  const rawSteps: { key: string; offsetDays: number; title: string; durationMin: number }[] = [];

  if (protocol && protocol.id !== 'custom_interval' && protocol.steps.length > 0) {
    protocol.steps.forEach((st, idx) => {
      rawSteps.push({
        key: `${protocol.id}-${idx}`,
        offsetDays: st.offsetDays,
        title: idx === 0 && baseReason ? baseReason : st.title,
        durationMin: idx === 0 ? safeBaseDur : st.durationMin,
      });
    });
  } else {
    const count = Math.max(2, Math.min(8, recurringCount || 3));
    const interval = Math.max(1, Math.min(180, recurringIntervalDays || 7));
    for (let i = 0; i < count; i += 1) {
      rawSteps.push({
        key: `custom-${i}`,
        offsetDays: i * interval,
        title: baseReason || `جلسه ${i + 1}`,
        durationMin: safeBaseDur,
      });
    }
  }

  // Append any manually added extra sessions (up to max 8 total)
  const lastOffset = rawSteps.length > 0 ? rawSteps[rawSteps.length - 1].offsetDays : 0;
  const addStepGap = Math.max(7, recurringIntervalDays || 7);
  for (let e = 0; e < Math.max(0, extraAddedSessions); e += 1) {
    if (rawSteps.length >= 8) break;
    rawSteps.push({
      key: `extra-${e}`,
      offsetDays: lastOffset + (e + 1) * addStepGap,
      title: baseReason ? `${baseReason} (پیگیری)` : 'جلسه پیگیری',
      durationMin: safeBaseDur,
    });
  }

  const usedDates = new Set<string>();
  const result: PlannedSessionItem[] = [];

  for (let idx = 0; idx < rawSteps.length; idx += 1) {
    const step = rawSteps[idx];
    const ov = overrides[step.key];
    if (idx > 0 && ov?.removed) continue;

    const isFirst = result.length === 0;
    const title = (ov?.title !== undefined ? ov.title : step.title).trim() || step.title;
    const dur = ov?.durationMin && ov.durationMin > 0 ? ov.durationMin : step.durationMin;

    let candidateDate = isFirst
      ? baseDateKey
      : ov?.dateKey && isValidJalaliKey(ov.dateKey)
      ? ov.dateKey
      : addJalaliDays(baseDateKey, step.offsetDays);

    let shiftedHoliday = false;
    if (
      !isFirst &&
      !ov?.dateKey &&
      !allowHolidayOverride &&
      (isJalaliDayClosed(candidateDate) ||
        !isDoctorWorkingDate(candidateDate, doctorName, doctorShifts))
    ) {
      candidateDate = nextWorkingDateKey(candidateDate, doctorName, doctorShifts);
      shiftedHoliday = true;
    }

    // Prevent two sessions in the same series from colliding onto the exact same date
    const sameSeriesCollision = usedDates.has(candidateDate);
    if (!isFirst && !ov?.dateKey) {
      let guard = 0;
      while (usedDates.has(candidateDate) && guard < 14) {
        candidateDate = allowHolidayOverride
          ? addJalaliDays(candidateDate, 1)
          : nextWorkingDateKey(candidateDate, doctorName, doctorShifts);
        guard += 1;
      }
    }
    usedDates.add(candidateDate);

    // Check active appointments & intraday blocks on candidateDate
    const dayApts = appointments.filter(
      (a) =>
        a.dateKey === candidateDate &&
        a.status !== 'cancelled' &&
        a.status !== 'waitlist' &&
        a.status !== 'no_show'
    );

    const dayBlocks = intradayBlocks.filter(
      (b) =>
        b.dateKey === candidateDate &&
        (!b.doctorName || !normalizedDoctor || normalizePersianTextPure(b.doctorName) === normalizedDoctor)
    );

    const sameDayPatientApt = dayApts.find(
      (a) =>
        patientId && a.patientId ? a.patientId === patientId :
        (normalizedName.length >= 2 && normalizePersianTextPure(a.patientName) === normalizedName) ||
        (normalizedPhone.length >= 9 && normalizePhoneDigits(a.patientPhone) === normalizedPhone)
    );

    const hasResourceConflictAt = (slot: string) => {
      const sStart = parseTimeToMinutes(slot);
      const sEnd = sStart + dur;
      return dayApts.some((a) => {
        const sameResource =
          (normalizedDoctor && normalizePersianTextPure(a.doctorName) === normalizedDoctor) ||
          (normalizedUnit && normalizePersianTextPure(resolveUnit(a, clinicUnitOptions)) === normalizedUnit);
        if (!sameResource) return false;
        const aStart = parseTimeToMinutes(a.time);
        const rawADur = Number(a.durationMin);
        const aDur = Math.max(
          15,
          Math.min(240, Math.round(Number.isFinite(rawADur) && rawADur > 0 ? rawADur : 45))
        );
        const aEnd = aStart + aDur;
        return sStart < aEnd && sEnd > aStart;
      });
    };

    const hasBlockConflictAt = (slot: string) => {
      const sStart = parseTimeToMinutes(slot);
      const sEnd = sStart + dur;
      return dayBlocks.some((blk) => {
        const bStart = parseTimeToMinutes(blk.startTime);
        const bEnd = parseTimeToMinutes(blk.endTime);
        return sStart < bEnd && sEnd > bStart;
      });
    };

    let chosenTime = isFirst ? safeBaseTime : ov?.time || safeBaseTime;
    let shiftedTime = false;

    if (!isFirst && !ov?.time) {
      const baseOk =
        !hasResourceConflictAt(safeBaseTime) &&
        !hasBlockConflictAt(safeBaseTime) &&
        checkDoctorInShift(doctorName, candidateDate, safeBaseTime, dur, doctorShifts);

      if (!baseOk) {
        // First try free slots inside doctor shift & outside blocks
        const idealSlot = standardSlots.find(
          (slot) =>
            !hasResourceConflictAt(slot) &&
            !hasBlockConflictAt(slot) &&
            checkDoctorInShift(doctorName, candidateDate, slot, dur, doctorShifts)
        );
        // Fallback — first available free slot outside blocks
        const fallbackSlot =
          idealSlot ||
          standardSlots.find((slot) => !hasResourceConflictAt(slot) && !hasBlockConflictAt(slot));
        if (fallbackSlot) {
          chosenTime = fallbackSlot;
          shiftedTime = fallbackSlot !== safeBaseTime;
        }
      }
    }

    const resConflict = hasResourceConflictAt(chosenTime);
    const blkConflict = hasBlockConflictAt(chosenTime);
    const outOfShift = !checkDoctorInShift(doctorName, candidateDate, chosenTime, dur, doctorShifts);

    const hasSeriesDupConflict = !isFirst && Boolean(ov?.dateKey) && sameSeriesCollision;
    const priorSeriesSession = hasSeriesDupConflict
      ? result.find((s) => s.dateKey === candidateDate)
      : undefined;

    result.push({
      sessionKey: step.key,
      sessionIndex: result.length + 1,
      dateKey: candidateDate,
      time: chosenTime,
      title,
      durationMin: dur,
      shiftedTime,
      shiftedHoliday,
      outOfShift,
      hasPatientSameDayConflict: Boolean(sameDayPatientApt) || hasSeriesDupConflict,
      patientConflictTime: sameDayPatientApt?.time || priorSeriesSession?.time,
      hasResourceConflict: resConflict,
      hasBlockConflict: blkConflict,
    });
  }

  return result;
}
