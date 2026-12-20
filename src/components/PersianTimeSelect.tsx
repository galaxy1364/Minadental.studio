import React, { useMemo } from 'react';
import { toPersianDigits } from '../utils/jalali';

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
}

/**
 * 24-hour Persian RTL time slot selector that replaces native <input type="time">
 * so mobile browsers never show English AM/PM wheels in Iranian clinic workflows.
 */
export const PersianTimeSelect: React.FC<PersianTimeSelectProps> = ({
  value,
  onChange,
  startHour = 7,
  endHour = 23,
  stepMinutes = 15,
  required = false,
  disabled = false,
  allowEmpty = false,
  emptyLabel = '— انتخاب ساعت —',
  className = '',
  ariaLabel,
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

  return (
    <select
      value={normalizedValue}
      onChange={(e) => onChange(e.target.value)}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      className={className}
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {slots.map((slot) => (
        <option key={slot} value={slot}>
          {toPersianDigits(slot)}
        </option>
      ))}
    </select>
  );
};
