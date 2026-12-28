import {
  Appointment,
  ImplantCase,
  ImplantRadiographyCheckRecord,
  ImplantRadiographyKind,
} from '../types/clinic';
import { addDaysToJalaliKey, diffJalaliDays, toPersianDigits } from '../utils/jalali';
import { isValidJalaliDateKeyPure } from './clinicRules';

export interface RadiographyRequirementInfo {
  kind: ImplantRadiographyKind;
  shortTag: string;
  labelFa: string;
  stageHint: string;
  questionFa: string;
}

export interface RadiographyReminderItem {
  notificationId: string;
  appointment: Appointment;
  requirement: RadiographyRequirementInfo;
  daysLeft: number;
  urgency: 'urgent' | 'soon';
  twoDaysBeforeKey: string;
  oneDayBeforeKey: string;
  record?: ImplantRadiographyCheckRecord;
  isConfirmed: boolean;
  isPostponedWaiting: boolean;
}

const ACTIVE_APPOINTMENT_STATUSES = new Set<Appointment['status']>([
  'scheduled',
  'confirmed',
  'arrived',
  'in_progress',
]);

function normalizePersianClinicalText(raw: string): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function buildRadiographyRequirementInfo(
  kind: ImplantRadiographyKind
): RadiographyRequirementInfo {
  if (kind === 'opg') {
    return {
      kind: 'opg',
      shortTag: 'عکس OPG جدید (هیلینگ)',
      labelFa: 'تهیه عکس OPG جدید قبل از بستن هیلینگ',
      stageHint: 'مرحله هیلینگ ایمپلنت',
      questionFa: 'آیا گرفتن عکس OPG جدید برای مرحله هیلینگ پیگیری شد؟',
    };
  }
  return {
    kind: 'cbct',
    shortTag: 'CBCT و OPG (ایمپلنت)',
    labelFa: 'تهیه اسکن CBCT و عکس OPG قبل از کاشت ایمپلنت',
    stageHint: 'نوبت کاشت ایمپلنت',
    questionFa: 'آیا گرفتن اسکن CBCT و عکس OPG برای کاشت ایمپلنت پیگیری شد؟',
  };
}

/**
 * Classifies whether an appointment requires automatic OPG (healing) or CBCT (implant) follow-up.
 * Precedence rule:
 * 1) Explicit CBCT/OPG mentions override default heuristic
 * 2) Post-healing prosthetic/suture steps (قالب‌گیری / تحویل روکش / کشیدن بخیه) are excluded unless explicitly OPG/CBCT
 * 3) Healing (هیلینگ / آنکاور / healingDateKey match) ALWAYS maps to OPG before general implant -> CBCT
 * 4) Implant (ایمپلنت / فیکسچر / جراحی کاشت / سینوس لیفت / surgeryDateKey match) maps to CBCT
 */
export function detectAppointmentRadiographyRequirement(
  apt: Pick<Appointment, 'patientId' | 'patientName' | 'dateKey' | 'reason' | 'sessionStep' | 'notes'>,
  implants: ReadonlyArray<
    Pick<ImplantCase, 'patientId' | 'patientName' | 'surgeryDateKey' | 'healingDateKey'>
  > = []
): RadiographyRequirementInfo | null {
  const combined = normalizePersianClinicalText(
    `${apt.reason || ''} ${apt.sessionStep || ''} ${apt.notes || ''}`
  );

  const aptNameNorm = normalizePersianClinicalText(apt.patientName || '');
  // Linked implant case milestones for same patient & date
  const linkedHealingMatch = implants.some((im) => {
    if (im.healingDateKey !== apt.dateKey) return false;
    if (apt.patientId && im.patientId === apt.patientId) return true;
    const imNameNorm = normalizePersianClinicalText(im.patientName || '');
    return aptNameNorm.length >= 2 && imNameNorm === aptNameNorm;
  });
  const linkedSurgeryMatch = implants.some((im) => {
    if (im.surgeryDateKey !== apt.dateKey) return false;
    if (apt.patientId && im.patientId === apt.patientId) return true;
    const imNameNorm = normalizePersianClinicalText(im.patientName || '');
    return aptNameNorm.length >= 2 && imNameNorm === aptNameNorm;
  });

  const hasExplicitOpg =
    /\bopg\b/.test(combined) ||
    combined.includes('او پی جی') ||
    combined.includes('اوپی جی');
  const hasExplicitCbct =
    /\bcbct\b/.test(combined) ||
    combined.includes('سی بی سی تی');

  // Exclude purely prosthetic / suture removal visits unless explicitly asking for OPG/CBCT
  const isPostHealingProstheticOrSuture =
    combined.includes('قالب گیری') ||
    combined.includes('قالبگیری') ||
    combined.includes('تحویل روکش') ||
    combined.includes('سمان روکش') ||
    combined.includes('کشیدن بخیه') ||
    combined.includes('خارج کردن بخیه') ||
    combined.includes('اوردنچر');

  if (isPostHealingProstheticOrSuture && !hasExplicitOpg && !hasExplicitCbct) {
    return null;
  }

  // Healing MUST be checked before general implant ("بستن هیلینگ ایمپلنت" -> OPG جدید)
  const isHealing =
    linkedHealingMatch ||
    combined.includes('هیلینگ') ||
    combined.includes('healing') ||
    combined.includes('آنکاور') ||
    combined.includes('انکاور') ||
    combined.includes('uncover');

  if (isHealing) {
    return buildRadiographyRequirementInfo('opg');
  }

  // Implant placement requires BOTH CBCT and OPG
  const isImplantSurgery =
    hasExplicitCbct ||
    linkedSurgeryMatch ||
    combined.includes('ایمپلنت') ||
    combined.includes('implant') ||
    combined.includes('فیکسچر') ||
    combined.includes('fixture') ||
    combined.includes('سینوس لیفت') ||
    combined.includes('پیوند استخوان');

  if (isImplantSurgery) {
    return buildRadiographyRequirementInfo('cbct');
  }

  if (hasExplicitOpg) {
    return buildRadiographyRequirementInfo('opg');
  }

  return null;
}

export function getRadiographyNotificationId(
  appointmentId: string,
  kind: ImplantRadiographyKind
): string {
  return `not-rad-${kind}-${appointmentId}`;
}

export function isRadiographyConfirmedForAppointment(
  apt: Pick<Appointment, 'id' | 'dateKey'>,
  checks?: Record<string, ImplantRadiographyCheckRecord>
): boolean {
  const rec = checks?.[apt.id];
  if (!rec) return false;
  return rec.status === 'confirmed' && rec.appointmentDateKey === apt.dateKey;
}

export function isRadiographyPostponedUntilFuture(
  apt: Pick<Appointment, 'id' | 'dateKey'>,
  checks: Record<string, ImplantRadiographyCheckRecord> | undefined,
  todayKey: string,
  nowTimeHHMM: string
): boolean {
  const rec = checks?.[apt.id];
  if (!rec || rec.status !== 'postponed' || rec.appointmentDateKey !== apt.dateKey) {
    return false;
  }
  const nextDate = rec.nextFollowupDateKey || '';
  if (!nextDate) return false;
  if (todayKey < nextDate) return true;
  if (todayKey === nextDate) {
    const targetTime = rec.nextFollowupTime || '';
    if (targetTime && nowTimeHHMM && nowTimeHHMM < targetTime) {
      return true;
    }
  }
  return false;
}

export function computeRadiographyReminderSchedule(aptDateKey: string): {
  twoDaysBeforeKey: string;
  oneDayBeforeKey: string;
} {
  return {
    twoDaysBeforeKey: addDaysToJalaliKey(aptDateKey, -2),
    oneDayBeforeKey: addDaysToJalaliKey(aptDateKey, -1),
  };
}

export function formatRadiographyDaysLeftLabel(daysLeft: number): string {
  if (daysLeft < 0) {
    return `${toPersianDigits(Math.abs(daysLeft))} روز گذشته`;
  }
  if (daysLeft === 0) return 'امروز (روز نوبت)';
  if (daysLeft === 1) return 'فردا (۱ روز مانده)';
  if (daysLeft === 2) return 'پس‌فردا (۲ روز مانده)';
  return `${toPersianDigits(daysLeft)} روز مانده`;
}

/**
 * Evaluates all due implant (CBCT) & healing (OPG) appointments within the 2-day and 1-day
 * automatic reminder window (daysLeft <= 2 && daysLeft >= -1).
 */
export function evaluateRadiographyReminderQueue(params: {
  appointments: ReadonlyArray<Appointment>;
  implants: ReadonlyArray<ImplantCase>;
  radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
  todayKey: string;
  nowTimeHHMM: string;
}): {
  allDueItems: RadiographyReminderItem[];
  pendingPopupItems: RadiographyReminderItem[];
} {
  const { appointments, implants, radiographyChecks, todayKey, nowTimeHHMM } = params;
  const allDueItems: RadiographyReminderItem[] = [];

  for (const apt of appointments) {
    if (!ACTIVE_APPOINTMENT_STATUSES.has(apt.status)) continue;
    if (!isValidJalaliDateKeyPure(apt.dateKey)) continue;
    const requirement = detectAppointmentRadiographyRequirement(apt, implants);
    if (!requirement) continue;

    const daysLeft = diffJalaliDays(todayKey, apt.dateKey);
    if (!Number.isFinite(daysLeft) || daysLeft > 2 || daysLeft < -1) continue;

    const { twoDaysBeforeKey, oneDayBeforeKey } = computeRadiographyReminderSchedule(apt.dateKey);
    const isConfirmed = isRadiographyConfirmedForAppointment(apt, radiographyChecks);
    const isPostponedWaiting = isRadiographyPostponedUntilFuture(
      apt,
      radiographyChecks,
      todayKey,
      nowTimeHHMM
    );

    allDueItems.push({
      notificationId: getRadiographyNotificationId(apt.id, requirement.kind),
      appointment: apt,
      requirement,
      daysLeft,
      urgency: daysLeft <= 1 ? 'urgent' : 'soon',
      twoDaysBeforeKey,
      oneDayBeforeKey,
      record: radiographyChecks?.[apt.id],
      isConfirmed,
      isPostponedWaiting,
    });
  }

  allDueItems.sort((a, b) => {
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    return (a.appointment.time || '').localeCompare(b.appointment.time || '');
  });

  const pendingPopupItems = allDueItems.filter(
    (item) => !item.isConfirmed && !item.isPostponedWaiting
  );

  return { allDueItems, pendingPopupItems };
}
