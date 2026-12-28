import { MedicalHistoryStatus, Patient, PatientMedicalChecklist } from '../types/clinic';

export interface MedicalFlagItem {
  key: keyof PatientMedicalChecklist;
  label: string;
  shortLabel: string;
  critical?: boolean;
}

export const IRAN_MEDICAL_CHECKLIST_ITEMS: MedicalFlagItem[] = [
  { key: 'bloodThinners', label: 'مصرف رقیق‌کننده خون (آسپرین/وارفارین/پلاویکس)', shortLabel: 'رقیق‌کننده خون', critical: true },
  { key: 'bisphosphonates', label: 'مصرف بیس‌فسفونات (ریسک جراحی/ایمپلنت)', shortLabel: 'بیس‌فسفونات', critical: true },
  { key: 'anestheticAllergy', label: 'حساسیت به داروی بی‌حسی (لیدوکائین)', shortLabel: 'حساسیت بی‌حسی', critical: true },
  { key: 'penicillinAllergy', label: 'حساسیت به پنی‌سیلین / آنتی‌بیوتیک', shortLabel: 'حساسیت پنی‌سیلین', critical: true },
  { key: 'heartOrValve', label: 'بیماری قلبی / دریچه‌ای / استنت', shortLabel: 'بیماری قلبی', critical: true },
  { key: 'hypertension', label: 'فشار خون بالا', shortLabel: 'فشار خون' },
  { key: 'diabetes', label: 'دیابت (قند خون)', shortLabel: 'دیابت' },
  { key: 'pregnantOrNursing', label: 'بارداری / شیردهی', shortLabel: 'بارداری/شیردهی', critical: true },
  { key: 'infectiousRisk', label: 'احتیاط کنترل عفونت ویژه', shortLabel: 'احتیاط عفونی', critical: true },
  { key: 'asthmaOrEpilepsy', label: 'آسم / صرع', shortLabel: 'آسم/صرع' },
];

export const MEDICAL_HISTORY_STATUS_LABELS: Record<MedicalHistoryStatus, string> = {
  not_collected: 'اطلاعات دریافت نشده',
  confirmed_none: 'فاقد سابقه پزشکی (تأییدشده)',
  has_history: 'دارای سابقه / داروی مصرفی',
  needs_doctor_review: 'نیاز به بررسی پزشک',
};

export const NOT_COLLECTED_MARKER = 'اطلاعات دریافت نشده';
export const CONFIRMED_NONE_MARKER = 'فاقد سابقه پزشکی';

export function resolveMedicalHistoryStatus(params: {
  explicitStatus?: MedicalHistoryStatus;
  hasAnyHistory: boolean;
  rawText?: string;
}): MedicalHistoryStatus {
  const { explicitStatus, hasAnyHistory, rawText } = params;
  if (hasAnyHistory) {
    return explicitStatus === 'needs_doctor_review' ? 'needs_doctor_review' : 'has_history';
  }
  if (explicitStatus === 'confirmed_none' || explicitStatus === 'needs_doctor_review') {
    return explicitStatus;
  }
  if (explicitStatus === 'not_collected') {
    return 'not_collected';
  }
  const clean = (rawText || '').trim();
  if (clean === CONFIRMED_NONE_MARKER) {
    return 'confirmed_none';
  }
  // Empty string or legacy implicit 'ندارد' WITHOUT explicit confirmation is safely treated as not_collected
  return 'not_collected';
}

export function getPatientMedicalAlertsSummary(patient?: Patient | null): {
  flags: string[];
  hasCritical: boolean;
  freeText: string;
  medications: string;
  hasAny: boolean;
  medicalHistoryStatus: MedicalHistoryStatus;
  isNotCollected: boolean;
  statusLabel: string;
} {
  if (!patient) {
    return {
      flags: [],
      hasCritical: false,
      freeText: '',
      medications: '',
      hasAny: false,
      medicalHistoryStatus: 'not_collected',
      isNotCollected: true,
      statusLabel: MEDICAL_HISTORY_STATUS_LABELS.not_collected,
    };
  }
  const mc = patient.medicalChecklist || {};
  const flags: string[] = [];
  let hasCritical = false;

  for (const item of IRAN_MEDICAL_CHECKLIST_ITEMS) {
    if (mc[item.key]) {
      flags.push(item.shortLabel);
      if (item.critical) hasCritical = true;
    }
  }

  const rawText = (patient.medicalAlerts || '').trim();
  const isPlaceholder =
    !rawText ||
    rawText === 'ندارد' ||
    rawText === NOT_COLLECTED_MARKER ||
    rawText === CONFIRMED_NONE_MARKER;
  const freeText = isPlaceholder ? '' : rawText;
  const medications = (patient.medications || '').trim();

  // Avoid duplicating freeText if it was auto-generated from the exact same flags
  const normalizedFlagsStr = flags.join('، ');
  const distinctFreeText =
    freeText && freeText !== normalizedFlagsStr ? freeText : '';

  const hasAny = flags.length > 0 || Boolean(distinctFreeText) || Boolean(medications);
  const medicalHistoryStatus = resolveMedicalHistoryStatus({
    explicitStatus: patient.medicalHistoryStatus,
    hasAnyHistory: hasAny,
    rawText,
  });

  return {
    flags,
    hasCritical: hasCritical || Boolean(distinctFreeText),
    freeText: distinctFreeText,
    medications,
    hasAny,
    medicalHistoryStatus,
    isNotCollected: medicalHistoryStatus === 'not_collected',
    statusLabel: MEDICAL_HISTORY_STATUS_LABELS[medicalHistoryStatus],
  };
}

export function formatPatientMedicalAlertsDisplay(patient?: Patient | null): string {
  const summary = getPatientMedicalAlertsSummary(patient);
  if (summary.hasAny) {
    const parts = [
      summary.flags.length > 0 ? summary.flags.join('، ') : '',
      summary.freeText,
    ].filter(Boolean);
    return parts.join(' — ') || summary.statusLabel;
  }
  return summary.statusLabel;
}

