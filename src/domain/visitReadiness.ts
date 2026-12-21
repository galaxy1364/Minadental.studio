import {
  Appointment,
  ImplantCase,
  ImplantRadiographyCheckRecord,
  LabCatalogItem,
  LabOrder,
  LabStage,
  Patient,
  PatientMedicalChecklist,
  Treatment,
} from '../types/clinic';
import { diffJalaliDays, formatToman, toPersianDigits } from '../utils/jalali';
import {
  detectAppointmentRadiographyRequirement,
  isRadiographyConfirmedForAppointment,
} from './radiographyReminders';

export type VisitReadinessBlockerKind =
  | 'radiography_cbct'
  | 'radiography_opg'
  | 'lab_not_received'
  | 'medical_alert'
  | 'missing_id_or_intake'
  | 'unconfirmed_attendance'
  | 'outstanding_balance';

export type VisitReadinessLevel = 'blocked' | 'attention' | 'ready';

export interface VisitReadinessBlocker {
  kind: VisitReadinessBlockerKind;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  labOrder?: LabOrder;
  labPhone?: string;
}

export interface VisitReadinessItem {
  appointment: Appointment;
  patient?: Patient;
  daysLeft: number;
  readinessLevel: VisitReadinessLevel;
  blockers: VisitReadinessBlocker[];
  labReadyNote?: string;
  radiographyKind?: 'cbct' | 'opg';
  radiographyConfirmed?: boolean;
  debtAmount: number;
  isInvasiveVisit: boolean;
}

export interface VisitReadinessSummary {
  items: VisitReadinessItem[];
  totalCount: number;
  blockedCount: number;
  attentionCount: number;
  readyCount: number;
  actionNeededCount: number;
  radiographyPendingCount: number;
  labPendingCount: number;
  unconfirmedCount: number;
}

const ACTIVE_VISIT_STATUSES = new Set<Appointment['status']>([
  'scheduled',
  'confirmed',
  'arrived',
  'in_progress',
]);

const LAB_STAGE_FA: Record<LabStage, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال به لابراتوار',
  try_in: 'امتحان فریم / ترای‌این',
  received: 'تحویل گرفته در مطب',
  delivered: 'تحویل به بیمار',
};

const MEDICAL_CHECKLIST_LABELS: Record<keyof PatientMedicalChecklist, string> = {
  pregnantOrNursing: 'بارداری / شیردهی',
  hypertension: 'فشار خون بالا',
  diabetes: 'دیابت',
  heartOrValve: 'بیماری قلبی / دریچه',
  bloodThinners: 'مصرف رقیق‌کننده خون',
  bisphosphonates: 'مصرف بیس‌فسفونات',
  infectiousRisk: 'هشدار عفونی',
  anestheticAllergy: 'حساسیت به بی‌حسی',
  penicillinAllergy: 'حساسیت به پنی‌سیلین',
  asthmaOrEpilepsy: 'آسم / صرع',
};

function normalizeFa(raw: string | undefined): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function samePatient(
  aId?: string,
  aName?: string,
  bId?: string,
  bName?: string
): boolean {
  if (aId && bId && aId === bId) return true;
  const na = normalizeFa(aName);
  const nb = normalizeFa(bName);
  return Boolean(na && nb && na === nb);
}

export function isProstheticLabDeliveryVisit(
  apt: Pick<Appointment, 'reason' | 'sessionStep' | 'notes'>
): boolean {
  const combined = normalizeFa(`${apt.reason} ${apt.sessionStep || ''} ${apt.notes || ''}`);
  if (!combined) return false;

  const isImpressionOnly =
    (combined.includes('قالب گیری') || combined.includes('قالبگیری') || combined.includes('سفارش لابراتوار')) &&
    !combined.includes('تحویل') &&
    !combined.includes('امتحان') &&
    !combined.includes('سمان') &&
    !combined.includes('ترای این') &&
    !combined.includes('try in');

  if (isImpressionOnly) return false;

  return (
    combined.includes('روکش') ||
    combined.includes('بریج') ||
    combined.includes('فلیپر') ||
    combined.includes('پروتز') ||
    combined.includes('دست دندان') ||
    combined.includes('اوردنچر') ||
    combined.includes('لمینت') ||
    combined.includes('پست و کور') ||
    combined.includes('پست ریختگی') ||
    combined.includes('امتحان فریم') ||
    combined.includes('ترای این') ||
    combined.includes('try in') ||
    combined.includes('نایت گارد') ||
    combined.includes('تحویل کار') ||
    combined.includes('سمان')
  );
}

export function isInvasiveSurgicalVisit(
  apt: Pick<Appointment, 'reason' | 'sessionStep' | 'notes'>
): boolean {
  const combined = normalizeFa(`${apt.reason} ${apt.sessionStep || ''} ${apt.notes || ''}`);
  if (!combined) return false;

  return (
    combined.includes('ایمپلنت') ||
    combined.includes('implant') ||
    combined.includes('فیکسچر') ||
    combined.includes('جراحی') ||
    combined.includes('کشیدن') ||
    combined.includes('خارج کردن') ||
    combined.includes('نهفته') ||
    combined.includes('عصب') ||
    combined.includes('اندو') ||
    combined.includes('سینوس') ||
    combined.includes('پیوند') ||
    combined.includes('هیلینگ')
  );
}

function summarizeMedicalFlags(patient?: Patient): string[] {
  if (!patient) return [];
  const flags: string[] = [];
  const alertText = normalizeFa(patient.medicalAlerts);
  if (
    alertText &&
    alertText !== 'ندارد' &&
    alertText !== 'خیر' &&
    alertText !== 'سالم' &&
    alertText !== '-'
  ) {
    flags.push(patient.medicalAlerts.trim());
  }
  if (patient.medicalChecklist) {
    (Object.keys(MEDICAL_CHECKLIST_LABELS) as (keyof PatientMedicalChecklist)[]).forEach((key) => {
      if (patient.medicalChecklist?.[key]) {
        const label = MEDICAL_CHECKLIST_LABELS[key];
        if (!flags.some((f) => normalizeFa(f).includes(normalizeFa(label)))) {
          flags.push(label);
        }
      }
    });
  }
  return flags;
}

export function evaluateClinicVisitReadiness(params: {
  appointments: ReadonlyArray<Appointment>;
  patients: ReadonlyArray<Patient>;
  implants: ReadonlyArray<ImplantCase>;
  labOrders: ReadonlyArray<LabOrder>;
  labs: ReadonlyArray<LabCatalogItem>;
  treatments?: ReadonlyArray<Treatment>;
  radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
  todayKey: string;
  horizonDays?: number;
  getPatientDebtInfo?: (patientId?: string, patientName?: string, phone?: string) => {
    totalDebt: number;
  };
}): VisitReadinessSummary {
  const {
    appointments,
    patients,
    implants,
    labOrders,
    labs,
    radiographyChecks,
    todayKey,
    horizonDays = 1,
    getPatientDebtInfo,
  } = params;

  const items: VisitReadinessItem[] = [];

  for (const apt of appointments) {
    if (!ACTIVE_VISIT_STATUSES.has(apt.status)) continue;
    const daysLeft = diffJalaliDays(todayKey, apt.dateKey);
    if (daysLeft < 0 || daysLeft > horizonDays) continue;

    const patient = patients.find((p) =>
      samePatient(p.id, p.fullName, apt.patientId, apt.patientName)
    );
    const blockers: VisitReadinessBlocker[] = [];
    const invasive = isInvasiveSurgicalVisit(apt);

    // 1. Automatic CBCT (implant) & OPG (healing) readiness check
    const radReq = detectAppointmentRadiographyRequirement(apt, implants);
    let radiographyConfirmed: boolean | undefined;
    if (radReq) {
      radiographyConfirmed = isRadiographyConfirmedForAppointment(apt, radiographyChecks);
      if (!radiographyConfirmed) {
        blockers.push({
          kind: radReq.kind === 'opg' ? 'radiography_opg' : 'radiography_cbct',
          severity: 'critical',
          title:
            radReq.kind === 'opg'
              ? 'عکس OPG جدید هیلینگ تأیید نشده'
              : 'اسکن CBCT و عکس OPG ایمپلنت تأیید نشده',
          detail: `${radReq.labelFa} — هنوز در پرونده پیگیری و تأیید نشده است.`,
        });
      }
    }

    // 2. Prosthetic Lab Work Readiness Check
    let labReadyNote: string | undefined;
    if (isProstheticLabDeliveryVisit(apt)) {
      const patientLabOrders = labOrders.filter(
        (o) =>
          o.stage !== 'delivered' &&
          samePatient(o.patientId, o.patientName, apt.patientId, apt.patientName)
      );
      const receivedOrder = patientLabOrders.find((o) => o.stage === 'received');
      const pendingOrder = patientLabOrders.find((o) => o.stage !== 'received');

      if (receivedOrder) {
        labReadyNote = `کار لابراتوار (${receivedOrder.workType || 'پروتز'} · ${receivedOrder.labName}) در مطب آماده تحویل است`;
      } else if (pendingOrder) {
        const matchedLab = labs.find(
          (l) => normalizeFa(l.name) === normalizeFa(pendingOrder.labName)
        );
        const labPhone =
          pendingOrder.courierPhone || matchedLab?.phone || matchedLab?.defaultCourierPhone || '';
        blockers.push({
          kind: 'lab_not_received',
          severity: 'critical',
          title: 'کار لابراتوار هنوز به مطب نرسیده است',
          detail: `${pendingOrder.workType || 'پروتز'} در «${pendingOrder.labName}» · مرحله: ${
            LAB_STAGE_FA[pendingOrder.stage] || pendingOrder.stage
          }${pendingOrder.dueDateKey ? ` · موعد: ${pendingOrder.dueDateKey}` : ''}`,
          labOrder: pendingOrder,
          labPhone,
        });
      }
    }

    // 3. Medical Alerts & Pre-Chair Safety Check
    const medFlags = summarizeMedicalFlags(patient);
    if (medFlags.length > 0) {
      blockers.push({
        kind: 'medical_alert',
        severity: invasive ? 'critical' : 'warning',
        title: invasive ? 'هشدار پزشکی پیش از جراحی/درمان' : 'نکته پزشکی پرونده بیمار',
        detail: medFlags.join(' · '),
      });
    }

    // 4. National ID / Pre-Surgery Dossier Readiness
    if (invasive && (!patient || !patient.nationalId?.trim())) {
      blockers.push({
        kind: 'missing_id_or_intake',
        severity: 'warning',
        title: 'کد ملی / پذیرش پیش‌جراحی ناقص است',
        detail: 'پیش از ورود به اتاق عمل، کد ملی و فرم رضایت‌نامه را تکمیل کنید.',
      });
    }

    // 5. Attendance Confirmation
    if (apt.status === 'scheduled') {
      blockers.push({
        kind: 'unconfirmed_attendance',
        severity: 'warning',
        title: 'نوبت هنوز تأیید حضور نشده است',
        detail:
          daysLeft === 0
            ? 'تماس یا پیامک یادآوری حضور امروز با بیمار بررسی شود.'
            : 'برای جلوگیری از کنسلی ناگهانی، پیامک یا تماس تأیید فردا انجام شود.',
      });
    }

    // 6. Patient Financial Balance Notice
    const debtAmount = getPatientDebtInfo
      ? Math.max(0, getPatientDebtInfo(apt.patientId, apt.patientName, apt.patientPhone).totalDebt || 0)
      : 0;
    if (debtAmount > 0) {
      blockers.push({
        kind: 'outstanding_balance',
        severity: 'info',
        title: `بدهی باز پرونده: ${formatToman(debtAmount)}`,
        detail: 'هنگام پذیرش بیمار با هماهنگی مالی یادآوری یا تسویه شود.',
      });
    }

    const hasCritical = blockers.some((b) => b.severity === 'critical');
    const hasWarning = blockers.some((b) => b.severity === 'warning');
    const readinessLevel: VisitReadinessLevel = hasCritical
      ? 'blocked'
      : hasWarning
      ? 'attention'
      : 'ready';

    items.push({
      appointment: apt,
      patient,
      daysLeft,
      readinessLevel,
      blockers,
      labReadyNote,
      radiographyKind: radReq?.kind,
      radiographyConfirmed,
      debtAmount,
      isInvasiveVisit: invasive,
    });
  }

  const levelRank: Record<VisitReadinessLevel, number> = {
    blocked: 0,
    attention: 1,
    ready: 2,
  };

  items.sort((a, b) => {
    if (levelRank[a.readinessLevel] !== levelRank[b.readinessLevel]) {
      return levelRank[a.readinessLevel] - levelRank[b.readinessLevel];
    }
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    return (a.appointment.time || '').localeCompare(b.appointment.time || '');
  });

  const blockedCount = items.filter((i) => i.readinessLevel === 'blocked').length;
  const attentionCount = items.filter((i) => i.readinessLevel === 'attention').length;
  const readyCount = items.filter((i) => i.readinessLevel === 'ready').length;
  const radiographyPendingCount = items.filter((i) =>
    i.blockers.some((b) => b.kind === 'radiography_cbct' || b.kind === 'radiography_opg')
  ).length;
  const labPendingCount = items.filter((i) =>
    i.blockers.some((b) => b.kind === 'lab_not_received')
  ).length;
  const unconfirmedCount = items.filter((i) =>
    i.blockers.some((b) => b.kind === 'unconfirmed_attendance')
  ).length;

  return {
    items,
    totalCount: items.length,
    blockedCount,
    attentionCount,
    readyCount,
    actionNeededCount: blockedCount + attentionCount,
    radiographyPendingCount,
    labPendingCount,
    unconfirmedCount,
  };
}

export function appendRadiographyNoticeToSmsBody(
  baseBody: string,
  radiographyKind?: 'cbct' | 'opg',
  isConfirmed?: boolean
): string {
  if (!radiographyKind || isConfirmed) return baseBody;
  const normalized = normalizeFa(baseBody);
  if (radiographyKind === 'cbct') {
    const hasCbct = normalized.includes('cbct') || normalized.includes('سی بی سی تی');
    const hasOpg = normalized.includes('opg') || normalized.includes('او پی جی');
    if (hasCbct && hasOpg) return baseBody;
    return `${baseBody.trim()} یادآوری مهم: لطفاً اسکن CBCT و عکس OPG خود را پیش از مراجعه تهیه و حتماً همراه داشته باشید.`;
  }
  if (
    (normalized.includes('opg') || normalized.includes('او پی جی')) &&
    normalized.includes('جدید')
  ) {
    return baseBody;
  }
  return `${baseBody.trim()} یادآوری مهم: لطفاً عکس OPG جدید مرحله هیلینگ را پیش از مراجعه تهیه و حتماً همراه داشته باشید.`;
}

export function getVisitBlockerCountBadgeText(count: number): string {
  return toPersianDigits(count);
}
