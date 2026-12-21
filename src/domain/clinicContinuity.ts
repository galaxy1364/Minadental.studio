import {
  Appointment,
  CustomReminder,
  ImplantCase,
  ImplantRadiographyKind,
  Patient,
  Treatment,
} from '../types/clinic';
import { diffJalaliDays } from '../utils/jalali';

export interface IncompleteTreatmentFollowup {
  patientId: string;
  patientName: string;
  patientPhone: string;
  doctorName: string;
  teethSummary: string;
  treatmentsCount: number;
  hasInProgressWork: boolean;
  latestTreatmentTitle: string;
  latestTreatmentDateKey: string;
  totalEstimatedPrice: number;
  totalPaidAmount: number;
  daysSinceLastVisit: number;
}

export interface RecallDueFollowup {
  patient: Patient;
  recallDateKey: string;
  daysDelta: number; // <= 0 overdue/today, >0 due within lookahead
}

export interface ImplantNextStagePlan {
  targetStage: ImplantCase['stage'];
  dateKey: string;
  label: string;
  radiographyKind?: ImplantRadiographyKind;
}

export interface PostVisitNextSessionSuggestion {
  title: string;
  daysAhead: number;
  isLabRelated: boolean;
  note: string;
}

export type PostOpFollowupKind = 'implant' | 'extraction' | 'endo' | 'prostho';

export interface PostOpFollowupItem {
  treatmentId: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  doctorName: string;
  toothPalmer: string;
  treatmentTitle: string;
  treatmentDateKey: string;
  kind: PostOpFollowupKind;
  kindLabel: string;
  daysSince: number; // 0 = today, 1 = yesterday (24h), 2 = 48h
  needs24hCall: boolean; // true for implant & extraction/surgery
  isCallDueNow: boolean; // true when needs24hCall && daysSince >= 1
  marker: string;
  smsBody: string;
}

function normalizeFa(raw: string | undefined): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function samePatient(aId?: string, aName?: string, bId?: string, bName?: string): boolean {
  if (aId && bId && aId === bId) return true;
  const na = normalizeFa(aName);
  const nb = normalizeFa(bName);
  return Boolean(na && nb && na === nb);
}

export function hasActiveFutureAppointment(
  appointments: ReadonlyArray<Appointment>,
  todayKey: string,
  patientId?: string,
  patientName?: string
): boolean {
  return appointments.some(
    (a) =>
      a.status !== 'cancelled' &&
      a.status !== 'completed' &&
      a.status !== 'no_show' &&
      a.status !== 'waitlist' &&
      diffJalaliDays(todayKey, a.dateKey) >= 0 &&
      samePatient(a.patientId, a.patientName, patientId, patientName)
  );
}

/**
 * Consolidates patients who have `planned` or `in_progress` treatments
 * without any upcoming active appointment so nothing falls through the cracks.
 */
export function evaluateIncompleteTreatmentFollowups(params: {
  treatments: ReadonlyArray<Treatment>;
  appointments: ReadonlyArray<Appointment>;
  patients: ReadonlyArray<Patient>;
  todayKey: string;
}): IncompleteTreatmentFollowup[] {
  const { treatments, appointments, patients, todayKey } = params;

  const grouped = new Map<string, Treatment[]>();
  for (const t of treatments) {
    if (t.status !== 'planned' && t.status !== 'in_progress') continue;
    const key = t.patientId || normalizeFa(t.patientName);
    if (!key) continue;
    const arr = grouped.get(key) || [];
    arr.push(t);
    grouped.set(key, arr);
  }

  const results: IncompleteTreatmentFollowup[] = [];

  for (const [, trts] of grouped.entries()) {
    const sorted = [...trts].sort((a, b) => (b.dateKey || '').localeCompare(a.dateKey || ''));
    const latest = sorted[0];
    if (!latest) continue;

    if (hasActiveFutureAppointment(appointments, todayKey, latest.patientId, latest.patientName)) {
      continue;
    }

    const pat = patients.find((p) =>
      samePatient(p.id, p.fullName, latest.patientId, latest.patientName)
    );
    if (pat?.archivedAt) continue;

    const teethSet = Array.from(
      new Set(sorted.map((t) => (t.toothPalmer || '').trim()).filter(Boolean))
    );
    const hasInProgressWork = sorted.some((t) => t.status === 'in_progress');
    const totalEstimatedPrice = sorted.reduce((sum, t) => sum + Math.max(0, t.finalPrice || 0), 0);
    const totalPaidAmount = sorted.reduce((sum, t) => sum + Math.max(0, t.paidAmount || 0), 0);
    const daysSinceLastVisit = latest.dateKey
      ? Math.max(0, diffJalaliDays(latest.dateKey, todayKey))
      : 0;

    results.push({
      patientId: pat?.id || latest.patientId,
      patientName: pat?.fullName || latest.patientName,
      patientPhone: pat?.phone || '',
      doctorName: latest.doctorName || '',
      teethSummary: teethSet.length > 0 ? teethSet.join('، ') : 'طرح درمان کلی',
      treatmentsCount: sorted.length,
      hasInProgressWork,
      latestTreatmentTitle: latest.title || 'ادامه درمان',
      latestTreatmentDateKey: latest.dateKey || todayKey,
      totalEstimatedPrice,
      totalPaidAmount,
      daysSinceLastVisit,
    });
  }

  // Prioritize in-progress (mid-treatment) patients first, then longest wait
  results.sort((a, b) => {
    if (a.hasInProgressWork !== b.hasInProgressWork) {
      return a.hasInProgressWork ? -1 : 1;
    }
    return b.daysSinceLastVisit - a.daysSinceLastVisit;
  });

  return results;
}

/**
 * Finds patients whose 6-month / periodic recall date is overdue or due within `lookaheadDays`
 * and who do not currently have a scheduled follow-up appointment.
 */
export function evaluateRecallDueFollowups(params: {
  patients: ReadonlyArray<Patient>;
  appointments: ReadonlyArray<Appointment>;
  todayKey: string;
  lookaheadDays?: number;
}): RecallDueFollowup[] {
  const { patients, appointments, todayKey, lookaheadDays = 7 } = params;
  const results: RecallDueFollowup[] = [];

  for (const p of patients) {
    if (p.archivedAt || !p.recallDateKey) continue;
    const daysDelta = diffJalaliDays(todayKey, p.recallDateKey);
    if (daysDelta > lookaheadDays) continue;
    if (hasActiveFutureAppointment(appointments, todayKey, p.id, p.fullName)) continue;

    results.push({
      patient: p,
      recallDateKey: p.recallDateKey,
      daysDelta,
    });
  }

  results.sort((a, b) => a.daysDelta - b.daysDelta);
  return results;
}

/**
 * Resolves the exact next milestone & radiography requirement for an implant case.
 * - planned -> surgery (CBCT و OPG)
 * - surgery / osseointegration -> healing (OPG جدید)
 * - healing -> impression
 * - impression / lab -> delivered
 */
export function resolveImplantNextStagePlan(imp: ImplantCase): ImplantNextStagePlan | null {
  if (imp.stage === 'delivered') return null;

  if (imp.stage === 'planned') {
    return {
      targetStage: 'surgery',
      dateKey: imp.surgeryDateKey,
      label: 'جراحی کاشت ایمپلنت',
      radiographyKind: 'cbct',
    };
  }
  if (imp.stage === 'surgery' || imp.stage === 'osseointegration') {
    return {
      targetStage: 'healing',
      dateKey: imp.healingDateKey,
      label: 'بستن هیلینگ ایمپلنت',
      radiographyKind: 'opg',
    };
  }
  if (imp.stage === 'healing') {
    return {
      targetStage: 'impression',
      dateKey: imp.impressionDateKey,
      label: 'قالب‌گیری ایمپلنت',
    };
  }
  return {
    targetStage: 'delivered',
    dateKey: imp.deliveryDateKey,
    label: 'تحویل روکش ایمپلنت',
  };
}

/**
 * Clinical post-visit continuation suggestion when a visit finishes on the chair.
 */
export function suggestPostVisitNextSession(
  apt: Pick<Appointment, 'reason' | 'sessionStep' | 'notes'>
): PostVisitNextSessionSuggestion {
  const combined = normalizeFa(`${apt.reason || ''} ${apt.sessionStep || ''} ${apt.notes || ''}`);

  if (
    combined.includes('هیلینگ') ||
    combined.includes('healing') ||
    combined.includes('آنکاور') ||
    combined.includes('انکاور')
  ) {
    return {
      title: 'قالب‌گیری ایمپلنت',
      daysAhead: 14,
      isLabRelated: true,
      note: 'معمولاً ۲ هفته پس از بستن هیلینگ نوبت قالب‌گیری و سفارش لابراتوار ثبت می‌شود.',
    };
  }

  if (
    combined.includes('ایمپلنت') ||
    combined.includes('implant') ||
    combined.includes('فیکسچر') ||
    combined.includes('سینوس لیفت')
  ) {
    return {
      title: 'بستن هیلینگ ایمپلنت',
      daysAhead: 90,
      isLabRelated: false,
      note: 'برای جلسه هیلینگ، یادآور عکس OPG جدید به‌صورت خودکار ۲ و ۱ روز قبل فعال می‌شود.',
    };
  }

  if (combined.includes('قالب گیری') || combined.includes('قالبگیری')) {
    return {
      title: 'امتحان فریم / تحویل کار لابراتوار',
      daysAhead: 7,
      isLabRelated: true,
      note: 'سفارش لابراتوار را ثبت کنید تا رسیدن کار به مطب در تابلوی آماده‌باش ردیابی شود.',
    };
  }

  if (
    combined.includes('عصب') ||
    combined.includes('اندو') ||
    combined.includes('کانال')
  ) {
    return {
      title: 'تکمیل عصب‌کشی یا ترمیم/روکش',
      daysAhead: 7,
      isLabRelated: false,
      note: 'در صورت تکمیل درمان ریشه، نوبت ترمیم تاج یا قالب‌گیری روکش را رزرو کنید.',
    };
  }

  if (
    combined.includes('روکش') ||
    combined.includes('بریج') ||
    combined.includes('پروتز') ||
    combined.includes('لمینت')
  ) {
    return {
      title: 'کنترل و فالوآپ پروتز',
      daysAhead: 14,
      isLabRelated: true,
      note: 'در صورت نیاز به اصلاح فریم یا تحویل کار، وضعیت سفارش لابراتوار را بررسی کنید.',
    };
  }

  return {
    title: 'جلسه پیگیری درمان',
    daysAhead: 7,
    isLabRelated: false,
    note: 'در صورت نیاز به ویزیت مجدد، نوبت جلسه بعد را همین الان ثبت کنید.',
  };
}

function classifyPostOpFollowupKind(
  title: string
): { kind: PostOpFollowupKind; label: string; needs24hCall: boolean; careHint: string } | null {
  const n = normalizeFa(title);
  if (!n) return null;

  if (
    n.includes('ایمپلنت') ||
    n.includes('implant') ||
    n.includes('فیکسچر') ||
    n.includes('پیوند استخوان') ||
    n.includes('سینوس لیفت') ||
    n.includes('gbr')
  ) {
    return {
      kind: 'implant',
      label: 'جراحی ایمپلنت و پیوند',
      needs24hCall: true,
      careHint:
        'کمپرس سرد در ۲۴ ساعت اول، پرهیز از شستشوی شدید و دخانیات تا ۷ روز، مصرف دقیق آنتی‌بیوتیک و مسکن تجویزشده.',
    };
  }

  if (
    n.includes('عقل') ||
    n.includes('جراحی') ||
    n.includes('کشیدن') ||
    n.includes('نهفته') ||
    n.includes('ریشه باقی') ||
    n.includes('extract')
  ) {
    return {
      kind: 'extraction',
      label: 'جراحی / کشیدن دندان',
      needs24hCall: true,
      careHint:
        'فشار ملایم گاز استریل تا ۴۵ دقیقه، پرهیز از تف کردن و نی در ۲۴ ساعت اول، شستشوی ملایم با آب‌نمک از فردا.',
    };
  }

  if (n.includes('عصب') || n.includes('ریشه') || n.includes('اندو') || n.includes('endo')) {
    return {
      kind: 'endo',
      label: 'درمان ریشه (عصب‌کشی)',
      needs24hCall: false,
      careHint:
        'تا رفع کامل بی‌حسی غذا میل نفرمایید؛ از جویدن غذای سفت روی دندان تا زمان ترمیم/روکش نهایی خودداری کنید.',
    };
  }

  if (n.includes('روکش') || n.includes('بریج') || n.includes('لمینت') || n.includes('پروتز')) {
    return {
      kind: 'prostho',
      label: 'تحویل روکش / پروتز',
      needs24hCall: false,
      careHint:
        'تا ۲ ساعت غذا میل نفرمایید؛ در ۲۴ ساعت اول از جویدن خوراکی‌های سفت خودداری کرده و بهداشت نخ دندان را رعایت کنید.',
    };
  }

  return null;
}

/**
 * Evaluates patients who completed surgical/endo/prostho treatments in the last 0..2 days
 * and still need their 24h Post-Op check-in call or same-day care instructions SMS.
 */
export function evaluatePostOpFollowups(params: {
  treatments: ReadonlyArray<Treatment>;
  patients: ReadonlyArray<Patient>;
  customReminders: ReadonlyArray<CustomReminder>;
  todayKey: string;
  clinicName?: string;
  clinicPhone?: string;
}): PostOpFollowupItem[] {
  const {
    treatments,
    patients,
    customReminders,
    todayKey,
    clinicName = 'کلینیک مینادنتال',
    clinicPhone = '',
  } = params;

  const loggedMarkers = new Set<string>();
  for (const cr of customReminders) {
    if (!cr.notes) continue;
    const matches = cr.notes.match(/\[AP-POSTOP-[^\]]+\]/g);
    if (matches) {
      for (const m of matches) loggedMarkers.add(m);
    }
  }

  const results: PostOpFollowupItem[] = [];
  const seenPatientMarkers = new Set<string>();

  for (const t of treatments) {
    if (t.status !== 'completed' || !t.dateKey) continue;
    const daysSince = diffJalaliDays(t.dateKey, todayKey);
    if (daysSince < 0 || daysSince > 2) continue;

    const info = classifyPostOpFollowupKind(t.title || '');
    if (!info) continue;

    // Non-surgical (endo/prostho) only queued on same day (daysSince === 0) for care SMS;
    // Surgical (implant/extraction) stay in queue across days 0..2 until checked in.
    if (!info.needs24hCall && daysSince > 0) continue;

    const marker = `[AP-POSTOP-${t.id}]`;
    if (loggedMarkers.has(marker)) continue;

    const pat = patients.find((p) =>
      samePatient(p.id, p.fullName, t.patientId, t.patientName)
    );
    if (pat?.archivedAt) continue;

    const patientKey = pat?.id || normalizeFa(t.patientName);
    const dedupeKey = `${patientKey}::${t.dateKey}::${info.kind}`;
    if (seenPatientMarkers.has(dedupeKey)) continue;
    seenPatientMarkers.add(dedupeKey);

    const toothPart = t.toothPalmer ? ` (دندان ${t.toothPalmer})` : '';
    const smsBody = [
      `سلام ${pat?.fullName || t.patientName} عزیز؛`,
      `مراقبت‌های پس از ${info.label}${toothPart}:`,
      info.careHint,
      `در صورت درد شدید یا خونریزی غیرعادی با ${clinicName}${clinicPhone ? ` (${clinicPhone})` : ''} تماس بگیرید.`,
    ].join('\n');

    results.push({
      treatmentId: t.id,
      patientId: pat?.id || t.patientId,
      patientName: pat?.fullName || t.patientName,
      patientPhone: pat?.phone || '',
      doctorName: t.doctorName || '',
      toothPalmer: t.toothPalmer || '',
      treatmentTitle: t.title,
      treatmentDateKey: t.dateKey,
      kind: info.kind,
      kindLabel: info.label,
      daysSince,
      needs24hCall: info.needs24hCall,
      isCallDueNow: info.needs24hCall && daysSince >= 1,
      marker,
      smsBody,
    });
  }

  // Prioritize 24h surgical follow-up calls first, then same-day surgical, then same-day care SMS
  results.sort((a, b) => {
    if (a.isCallDueNow !== b.isCallDueNow) return a.isCallDueNow ? -1 : 1;
    if (a.needs24hCall !== b.needs24hCall) return a.needs24hCall ? -1 : 1;
    return b.daysSince - a.daysSince;
  });

  return results;
}
