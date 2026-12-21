import { Patient, PatientMedicalChecklist } from '../types/clinic';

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

export function getPatientMedicalAlertsSummary(patient?: Patient | null): {
  flags: string[];
  hasCritical: boolean;
  freeText: string;
  medications: string;
  hasAny: boolean;
} {
  if (!patient) {
    return { flags: [], hasCritical: false, freeText: '', medications: '', hasAny: false };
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
  const freeText = rawText && rawText !== 'ندارد' ? rawText : '';
  const medications = (patient.medications || '').trim();

  // Avoid duplicating freeText if it was auto-generated from the exact same flags
  const normalizedFlagsStr = flags.join('، ');
  const distinctFreeText =
    freeText && freeText !== normalizedFlagsStr ? freeText : '';

  const hasAny = flags.length > 0 || Boolean(distinctFreeText) || Boolean(medications);
  return {
    flags,
    hasCritical: hasCritical || Boolean(distinctFreeText),
    freeText: distinctFreeText,
    medications,
    hasAny,
  };
}
