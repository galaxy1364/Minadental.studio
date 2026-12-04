import { Appointment, Patient, PatientTagId, Treatment } from '../types/clinic';
import { diffJalaliDays, getTodayJalaliKey } from './jalali';

export interface PatientTagMeta {
  id: PatientTagId;
  label: string;
  shortLabel: string;
  chipCls: string;
  activeCls: string;
}

export const PATIENT_TAG_META: PatientTagMeta[] = [
  {
    id: 'vip',
    label: 'بیمار VIP',
    shortLabel: 'VIP',
    chipCls: 'bg-amber-50 text-amber-800 border-amber-200',
    activeCls: 'bg-amber-500 text-white border-amber-500',
  },
  {
    id: 'prepay_required',
    label: 'نیازمند پیش‌پرداخت',
    shortLabel: 'پیش‌پرداخت',
    chipCls: 'bg-rose-50 text-rose-700 border-rose-200',
    activeCls: 'bg-rose-600 text-white border-rose-600',
  },
  {
    id: 'dental_phobia',
    label: 'فوبیای دندانپزشکی',
    shortLabel: 'فوبیا',
    chipCls: 'bg-violet-50 text-violet-700 border-violet-200',
    activeCls: 'bg-violet-600 text-white border-violet-600',
  },
  {
    id: 'high_risk',
    label: 'باردار / پرریسک',
    shortLabel: 'پرریسک',
    chipCls: 'bg-pink-50 text-pink-700 border-pink-200',
    activeCls: 'bg-pink-600 text-white border-pink-600',
  },
  {
    id: 'frequent_cancel',
    label: 'لغوکننده مکرر',
    shortLabel: 'لغو مکرر',
    chipCls: 'bg-orange-50 text-orange-700 border-orange-200',
    activeCls: 'bg-orange-600 text-white border-orange-600',
  },
  {
    id: 'ortho_longterm',
    label: 'درمان بلندمدت',
    shortLabel: 'بلندمدت',
    chipCls: 'bg-sky-50 text-sky-700 border-sky-200',
    activeCls: 'bg-sky-600 text-white border-sky-600',
  },
];

export function getPatientTagMeta(id: PatientTagId): PatientTagMeta | undefined {
  return PATIENT_TAG_META.find((t) => t.id === id);
}

/**
 * Returns the most recent Jalali visit dateKey across treatments & appointments for a patient,
 * plus days elapsed since that visit (null if no dated clinical history exists).
 */
export function getPatientLastVisitInfo(params: {
  patient: Patient;
  treatments: Treatment[];
  appointments: Appointment[];
  todayKey?: string;
}): { lastDateKey: string | null; daysSinceLastVisit: number | null; isInactive6Months: boolean } {
  const { patient, treatments, appointments } = params;
  const todayKey = params.todayKey || getTodayJalaliKey();
  const cleanName = patient.fullName.trim();

  const dateKeys: string[] = [];
  for (const t of treatments) {
    if (
      (t.patientId === patient.id || t.patientName.trim() === cleanName) &&
      t.dateKey &&
      t.dateKey <= todayKey
    ) {
      dateKeys.push(t.dateKey);
    }
  }
  for (const a of appointments) {
    if (
      (a.patientId === patient.id || a.patientName.trim() === cleanName) &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show' &&
      a.dateKey &&
      a.dateKey <= todayKey
    ) {
      dateKeys.push(a.dateKey);
    }
  }

  if (dateKeys.length === 0) {
    return { lastDateKey: null, daysSinceLastVisit: null, isInactive6Months: false };
  }

  dateKeys.sort();
  const lastDateKey = dateKeys[dateKeys.length - 1];
  const hasFutureApt = appointments.some(
    (a) =>
      (a.patientId === patient.id || a.patientName.trim() === cleanName) &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show' &&
      a.dateKey > todayKey
  );
  const days = diffJalaliDays(lastDateKey, todayKey);
  return {
    lastDateKey,
    daysSinceLastVisit: days,
    isInactive6Months: !hasFutureApt && days >= 180,
  };
}
