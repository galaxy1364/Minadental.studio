import React, { useEffect, useState } from 'react';
import { ChevronDown, Lock, UserCheck } from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import type { StaffMember } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';

interface DoctorLockFieldProps {
  /** 'id' stores StaffMember.id (e.g. Treatments/Implants); 'name' stores StaffMember.name (e.g. Appointments/Finance/Lab) */
  mode?: 'name' | 'id';
  value: string;
  onChange: (nextVal: string) => void;
  doctors: StaffMember[];
  label?: string;
  required?: boolean;
  /** Allow the signed-in doctor to tick a checkbox to reassign doctor (mid-treatment handoff / prior deposit / completed case) */
  allowOverrideCheckbox?: boolean;
  overrideLabel?: string;
  /** Optional custom picker button handler (used when non-locked user opens a RadioListPickerModal) */
  onOpenCustomPicker?: () => void;
  placeholder?: string;
  compact?: boolean;
  className?: string;
}

export const DoctorLockField: React.FC<DoctorLockFieldProps> = ({
  mode = 'name',
  value,
  onChange,
  doctors,
  label = 'پزشک معالج',
  required = false,
  allowOverrideCheckbox = true,
  overrideLabel = 'تغییر پزشک (حین درمان / بیعانه قبل / تکمیل‌شده)',
  onOpenCustomPicker,
  placeholder = 'انتخاب پزشک...',
  compact = false,
  className = '',
}) => {
  const { activeStaff, isDoctorLockedAccount } = useClinic();
  const selfVal = mode === 'id' ? activeStaff.id : activeStaff.name;

  // If editing a pre-existing record that already belongs to another doctor, initialize checkbox as checked
  const [overrideEnabled, setOverrideEnabled] = useState<boolean>(
    () => Boolean(isDoctorLockedAccount && value && value !== selfVal)
  );

  // Keep locked doctor synced automatically whenever a doctor is logged in and override is unchecked
  useEffect(() => {
    if (!isDoctorLockedAccount) return;
    if (!overrideEnabled && value !== selfVal) {
      onChange(selfVal);
    }
  }, [isDoctorLockedAccount, overrideEnabled, selfVal, value, onChange]);

  const resolvedDoctorName =
    mode === 'id'
      ? doctors.find((d) => d.id === value)?.name || (value === activeStaff.id ? activeStaff.name : '')
      : value;

  const isLockedNow = isDoctorLockedAccount && !overrideEnabled;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-[11px] font-bold text-slate-600">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      {isLockedNow ? (
        <div
          className={`w-full rounded-2xl border border-emerald-200/90 bg-emerald-50/75 ${
            compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
          } flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-xs font-black text-emerald-950 truncate">{activeStaff.name}</span>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 border border-emerald-200 text-[10px] font-extrabold text-emerald-700 shrink-0">
            <Lock className="w-2.5 h-2.5" />
            حساب شما
          </span>
        </div>
      ) : onOpenCustomPicker ? (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onOpenCustomPicker();
          }}
          className={`w-full rounded-2xl border ${
            required && !value ? 'border-rose-300' : 'border-slate-200'
          } bg-white hover:bg-slate-50 ${
            compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
          } text-right flex items-center justify-between gap-2 transition`}
        >
          <span
            className={`text-xs font-extrabold truncate ${
              resolvedDoctorName ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            {resolvedDoctorName || placeholder}
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      ) : (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full rounded-2xl border border-slate-200 bg-white ${
            compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-xs sm:text-sm'
          } font-bold text-slate-900`}
        >
          {doctors.map((d) => (
            <option key={d.id} value={mode === 'id' ? d.id : d.name}>
              {d.name}
            </option>
          ))}
        </select>
      )}

      {isDoctorLockedAccount && allowOverrideCheckbox && (
        <label className="flex items-center gap-2 cursor-pointer select-none px-1 pt-0.5">
          <input
            type="checkbox"
            checked={overrideEnabled}
            onChange={(e) => {
              triggerHaptic('selection');
              const checked = e.target.checked;
              setOverrideEnabled(checked);
              if (!checked) {
                onChange(selfVal);
              }
            }}
            className="w-3.5 h-3.5 rounded accent-indigo-600 shrink-0"
          />
          <span className="text-[10.5px] font-extrabold text-slate-600 leading-snug">
            {overrideLabel}
          </span>
        </label>
      )}
    </div>
  );
};
