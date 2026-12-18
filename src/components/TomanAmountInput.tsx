import React from 'react';
import {
  formatTomanInputDisplay,
  formatTomanReadableHint,
  parseTomanInput,
} from '../utils/jalali';

export interface TomanAmountInputProps {
  value: number;
  onChange: (amount: number) => void;
  onBlur?: (amount: number) => void;
  label?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  required?: boolean;
  showReadableHint?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
}

/**
 * Standard Persian Toman currency input:
 * - Automatically groups digits 3-by-3 from right to left with Persian separator (٬) e.g. ۲٬۴۰۰٬۰۰۰
 * - Always labels clearly as «تومان»
 * - Shows optional readable Persian hint (e.g. «۲٫۴ میلیون تومان») so zeros are never miscounted
 */
export const TomanAmountInput: React.FC<TomanAmountInputProps> = ({
  value,
  onChange,
  onBlur,
  label,
  placeholder = '۰',
  className = '',
  inputClassName = '',
  disabled = false,
  required = false,
  showReadableHint = false,
  id,
  name,
  ariaLabel,
}) => {
  const displayValue = formatTomanInputDisplay(value);
  const readableHint = showReadableHint ? formatTomanReadableHint(value) : '';

  return (
    <div className={className}>
      {label && (
        <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
          {label} {required && <span className="text-rose-500 font-black">*</span>}
        </span>
      )}
      <div className="relative flex items-center">
        <input
          id={id}
          name={name}
          type="text"
          inputMode="numeric"
          dir="ltr"
          disabled={disabled}
          required={required}
          aria-label={ariaLabel || label}
          value={displayValue}
          onChange={(e) => {
            const parsed = parseTomanInput(e.target.value);
            onChange(parsed);
          }}
          onBlur={(e) => {
            if (onBlur) {
              onBlur(parseTomanInput(e.target.value));
            }
          }}
          placeholder={placeholder}
          className={`w-full min-h-[44px] rounded-xl border ${
            required && value <= 0 ? 'border-rose-300 dark:border-rose-500/70' : 'border-slate-200 dark:border-slate-700'
          } bg-white dark:bg-slate-900 pl-14 pr-3 py-2.5 text-[13px] font-extrabold tabular-nums text-right text-slate-900 dark:text-slate-50 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500 transition ${inputClassName}`}
        />
        <span className="pointer-events-none select-none absolute left-3 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
          تومان
        </span>
      </div>
      {readableHint && (
        <p className="mt-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 truncate">{readableHint}</p>
      )}
    </div>
  );
};
