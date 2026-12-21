import React, { useMemo } from 'react';
import { toPersianDigits } from '../utils/jalali';
import { RadioSelectField } from './RadioListPickerModal';

interface PersianTimeSelectProps {
  value: string;
  onChange: (nextTime: string) => void;
  startHour?: number;
  endHour?: number;
  stepMinutes?: number;
  required?: boolean;
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
  ariaLabel?: string;
  stackLevel?: 0 | 1 | 2 | 3;
}

/**
 * 24-hour Persian RTL time slot selector powered by iOS 27 RadioSelectField
 * so mobile browsers never show native English AM/PM or harsh Android popups.
 */
export const PersianTimeSelect: React.FC<PersianTimeSelectProps> = ({
  value,
  onChange,
  startHour = 7,
  endHour = 23,
  stepMinutes = 15,
  disabled = false,
  allowEmpty = false,
  emptyLabel = '— انتخاب ساعت —',
  className = '',
  ariaLabel = 'انتخاب ساعت',
  stackLevel = 2,
}) => {
  const slots = useMemo(() => {
    const step = Math.max(5, Math.min(60, stepMinutes));
    const list: string[] = [];
    for (let h = startHour; h <= endHour; h += 1) {
      for (let m = 0; m < 60; m += step) {
        if (h === endHour && m > 45) break;
        list.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
      }
    }
    const cleanVal = (value || '').trim();
    if (cleanVal && /^\d{1,2}:\d{2}$/.test(cleanVal)) {
      const [hh, mm] = cleanVal.split(':');
      const normalized = `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
      if (!list.includes(normalized)) {
        list.push(normalized);
        list.sort();
      }
    }
    return list;
  }, [startHour, endHour, stepMinutes, value]);

  const normalizedValue = useMemo(() => {
    const cleanVal = (value || '').trim();
    if (!cleanVal) return '';
    if (/^\d{1,2}:\d{2}$/.test(cleanVal)) {
      const [hh, mm] = cleanVal.split(':');
      return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
    }
    return cleanVal;
  }, [value]);

  const options = useMemo(
    () => [
      ...(allowEmpty ? [{ value: '', label: emptyLabel }] : []),
      ...slots.map((slot) => ({ value: slot, label: toPersianDigits(slot) })),
    ],
    [allowEmpty, emptyLabel, slots]
  );

  return (
    <RadioSelectField
      title={ariaLabel}
      value={normalizedValue}
      onChange={onChange}
      options={options}
      placeholder={emptyLabel}
      disabled={disabled}
      searchable={options.length >= 12}
      searchPlaceholder="جستجوی ساعت..."
      stackLevel={stackLevel}
      className={
        className ||
        'w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums'
      }
    />
  );
};

