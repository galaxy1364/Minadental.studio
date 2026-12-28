import React from 'react';
import { AlertTriangle, HeartPulse, Shield } from 'lucide-react';
import { Patient } from '../types/clinic';
import { toPersianDigits } from '../utils/jalali';
import { getPatientMedicalAlertsSummary } from '../utils/patientMedicalAlerts';

interface ClinicalStepHeaderProps {
  step: number;
  title: string;
  hint?: string;
  tone?: 'emerald' | 'blue' | 'violet' | 'cyan' | 'pink' | 'green';
}

const TONE_CLASSES: Record<NonNullable<ClinicalStepHeaderProps['tone']>, { badge: string; text: string }> = {
  emerald: { badge: 'bg-emerald-600 text-white', text: 'text-emerald-900 dark:text-emerald-200' },
  blue: { badge: 'bg-[#0066FF] text-white', text: 'text-slate-900 dark:text-slate-100' },
  violet: { badge: 'bg-violet-600 text-white', text: 'text-violet-950 dark:text-violet-200' },
  cyan: { badge: 'bg-cyan-600 text-white', text: 'text-cyan-950 dark:text-cyan-200' },
  pink: { badge: 'bg-pink-600 text-white', text: 'text-pink-950 dark:text-pink-200' },
  green: { badge: 'bg-green-600 text-white', text: 'text-green-950 dark:text-green-200' },
};

export const ClinicalStepHeader: React.FC<ClinicalStepHeaderProps> = ({
  step,
  title,
  hint,
  tone = 'blue',
}) => {
  const cls = TONE_CLASSES[tone];
  return (
    <div className="flex items-center justify-between gap-2 pb-1">
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${cls.badge}`}
        >
          {toPersianDigits(step)}
        </span>
        <span className={`text-xs font-black truncate ${cls.text}`}>{title}</span>
      </div>
      {hint && (
        <span className="text-[11px] font-bold text-slate-400 dark:text-slate-400 shrink-0">
          {hint}
        </span>
      )}
    </div>
  );
};

interface PatientMedicalAlertBannerProps {
  patient?: Patient | null;
  showInsuranceBadge?: boolean;
  surgicalEmphasis?: boolean;
}

export const PatientMedicalAlertBanner: React.FC<PatientMedicalAlertBannerProps> = ({
  patient,
  showInsuranceBadge = false,
  surgicalEmphasis = false,
}) => {
  if (!patient) return null;
  const summary = getPatientMedicalAlertsSummary(patient);
  const insuranceText = [
    patient.insuranceDetail?.baseInsurer && !patient.insuranceDetail.baseInsurer.startsWith('آزاد')
      ? patient.insuranceDetail.baseInsurer
      : '',
    patient.insuranceDetail?.supplementaryInsurer &&
    patient.insuranceDetail.supplementaryInsurer !== 'ندارد'
      ? patient.insuranceDetail.supplementaryInsurer
      : '',
  ]
    .filter(Boolean)
    .join(' + ') || (patient.insurance && !patient.insurance.startsWith('آزاد') ? patient.insurance : '');

  const needsIntakeNotice =
    !summary.hasAny &&
    (summary.medicalHistoryStatus === 'not_collected' ||
      summary.medicalHistoryStatus === 'needs_doctor_review');

  if (!summary.hasAny && !needsIntakeNotice && !(showInsuranceBadge && insuranceText)) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {needsIntakeNotice && (
        <div
          role="status"
          className="rounded-2xl border px-3 py-2 bg-amber-50/90 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 flex items-center gap-2 text-[11px] font-black"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            {summary.medicalHistoryStatus === 'needs_doctor_review'
              ? 'سابقه پزشکی بیمار نیاز به بررسی پزشک پیش از درمان دارد.'
              : 'سابقه پزشکی هنوز دریافت نشده است — با «فاقد سابقه پزشکی» اشتباه گرفته نشود.'}
          </span>
        </div>
      )}
      {summary.hasAny && (
        <div
          className={`rounded-2xl border px-3 py-2 space-y-1 ${
            summary.hasCritical || surgicalEmphasis
              ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-400/40 text-rose-900 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/40 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-black">
            {summary.hasCritical || surgicalEmphasis ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            ) : (
              <HeartPulse className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            )}
            <span>
              {surgicalEmphasis
                ? 'هشدار پزشکی پیش از جراحی و ایمپلنت:'
                : 'هشدار پزشکی پرونده بیمار:'}
            </span>
          </div>
          {summary.flags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {summary.flags.map((flag) => (
                <span
                  key={flag}
                  className="px-2 py-0.5 rounded-lg bg-white/90 dark:bg-black/25 border border-rose-200/80 text-[11px] font-black"
                >
                  {flag}
                </span>
              ))}
            </div>
          )}
          {summary.freeText && (
            <p className="text-[11px] font-bold leading-snug">{summary.freeText}</p>
          )}
          {summary.medications && (
            <p className="text-[11px] font-bold opacity-90">
              داروهای مصرفی: {summary.medications}
            </p>
          )}
        </div>
      )}
      {showInsuranceBadge && insuranceText && (
        <div className="rounded-xl bg-teal-50/90 dark:bg-teal-500/15 border border-teal-200/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-black text-teal-900 dark:text-teal-200 flex items-center gap-1.5 truncate">
            <Shield className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span className="truncate">بیمه بیمار: {insuranceText}</span>
          </span>
          {typeof patient.insuranceDetail?.franchisePercent === 'number' &&
            patient.insuranceDetail.franchisePercent > 0 && (
              <span className="font-black text-teal-700 dark:text-teal-300 shrink-0 tabular-nums">
                فرانشیز {toPersianDigits(patient.insuranceDetail.franchisePercent)}٪
              </span>
            )}
        </div>
      )}
    </div>
  );
};
