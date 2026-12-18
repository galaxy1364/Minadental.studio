import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { advanceToNextEmptyControl } from '../utils/formAutoAdvance';
import {
  formatJalaliDisplay,
  getIranHoliday,
  getJalaliMonthDays,
  getPersianWeekdayIndex,
  getTodayJalali,
  getTodayJalaliKey,
  isValidJalaliKey,
  jalaliToKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/jalali';

interface JalaliDatePickerProps {
  value: string;
  onChange: (dateKey: string) => void;
  label?: string;
  required?: boolean;
  onAfterSelect?: () => void;
  compact?: boolean;
  modal?: boolean;
  disablePast?: boolean;
  className?: string;
}

export const JalaliDatePicker: React.FC<JalaliDatePickerProps> = ({
  value,
  onChange,
  label,
  required = false,
  onAfterSelect,
  compact = false,
  modal = false,
  disablePast = false,
  className = '',
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const today = useMemo(() => getTodayJalali(), []);
  const todayKey = useMemo(() => getTodayJalaliKey(), []);
  const valid = isValidJalaliKey(value);
  const parsed = useMemo(() => parseJalaliKey(valid ? value : todayKey), [value, valid, todayKey]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsed.jy);
  const [viewMonth, setViewMonth] = useState(parsed.jm);

  const monthDays = getJalaliMonthDays(viewYear, viewMonth);
  const firstWeekday = getPersianWeekdayIndex(viewYear, viewMonth, 1);

  const stepMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m > 12) {
      m = 1;
      y += 1;
    } else if (m < 1) {
      m = 12;
      y -= 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const openPicker = () => {
    setViewYear(parsed.jy);
    setViewMonth(parsed.jm);
    setOpen((v) => !v);
  };

  const selectedHoliday = valid
    ? getIranHoliday(parsed.jm, parsed.jd, parsed.jy)
    : '';

  const calendarBox = (
    <div
      className={
        modal
          ? 'w-full rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 sm:p-5 space-y-3.5'
          : 'absolute z-40 mt-1.5 right-0 w-[304px] sm:w-[328px] max-w-[calc(100vw-24px)] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 space-y-3'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => stepMonth(-1)}
          className="w-10 h-10 rounded-2xl bg-slate-100 hover:bg-sky-50 text-slate-700 flex items-center justify-center shrink-0 transition"
          title="ماه قبل"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <div className="text-center flex-1 min-w-0">
          <p className="text-base sm:text-lg font-black text-slate-900 leading-tight">
            {PERSIAN_MONTHS[viewMonth - 1]} {toPersianDigits(viewYear)}
          </p>
          <button
            type="button"
            onClick={() => {
              setViewYear(today.jy);
              setViewMonth(today.jm);
              onChange(todayKey);
              setOpen(false);
              if (onAfterSelect) {
                window.setTimeout(onAfterSelect, 140);
              } else {
                advanceToNextEmptyControl(triggerRef.current, 140);
              }
            }}
            className="mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-50 text-[11px] font-extrabold text-sky-700 hover:bg-sky-100 transition"
          >
            برو به امروز
          </button>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => stepMonth(1)}
            className="w-10 h-10 rounded-2xl bg-slate-100 hover:bg-sky-50 text-slate-700 flex items-center justify-center transition"
            title="ماه بعد"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-10 h-10 rounded-2xl bg-slate-100 hover:bg-rose-50 text-slate-600 flex items-center justify-center transition"
            title="بستن"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center border-b border-slate-100 pb-1.5">
        {['شنبه', '۱ش', '۲ش', '۳ش', '۴ش', '۵ش', 'جمعه'].map((wd, idx) => (
          <span
            key={wd}
            className={`text-[11px] font-black py-0.5 ${
              idx === 6 ? 'text-rose-600' : 'text-slate-500'
            }`}
          >
            {wd}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: firstWeekday }).map((_, i) => (
          <div key={`pad-${i}`} className={modal ? 'h-11 sm:h-12' : 'h-9'} />
        ))}
        {Array.from({ length: monthDays }).map((_, idx) => {
          const day = idx + 1;
          const dKey = jalaliToKey(viewYear, viewMonth, day);
          const weekday = (firstWeekday + idx) % 7;
          const holiday = getIranHoliday(viewMonth, day, viewYear);
          const isSelected = dKey === value;
          const isToday = dKey === todayKey;
          const isPast = disablePast && dKey < todayKey;

          return (
            <button
              key={dKey}
              type="button"
              disabled={isPast}
              onClick={() => {
                if (isPast) return;
                onChange(dKey);
                setOpen(false);
                if (onAfterSelect) {
                  window.setTimeout(onAfterSelect, 140);
                } else {
                  advanceToNextEmptyControl(triggerRef.current, 140);
                }
              }}
              title={isPast ? 'تاریخ گذشته (نوبت‌دهی غیرمجاز)' : holiday || undefined}
              className={`${
                modal ? 'h-11 sm:h-12 rounded-2xl text-sm sm:text-base' : 'h-9 rounded-xl text-xs'
              } font-black tabular-nums transition flex flex-col items-center justify-center relative ${
                isPast
                  ? 'bg-slate-200/80 text-slate-400 opacity-55 cursor-not-allowed'
                  : isSelected
                  ? 'bg-[#0066FF] text-white shadow-md shadow-blue-500/25'
                  : isToday
                  ? 'bg-sky-50 text-sky-900 border-2 border-sky-400'
                  : holiday || weekday === 6
                  ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'bg-slate-50 text-slate-800 hover:bg-sky-50 hover:text-sky-900'
              }`}
            >
              <span>{toPersianDigits(day)}</span>
              {holiday && !isPast && (
                <span
                  className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                    isSelected ? 'bg-white' : 'bg-rose-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {modal && valid && (
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-slate-600 truncate">
            انتخاب فعلی: <span className="text-slate-900 font-black">{formatJalaliDisplay(value, true)}</span>
          </span>
          {selectedHoliday && (
            <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 font-extrabold text-[10.5px] shrink-0">
              {selectedHoliday}
            </span>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      {label && (
        <label className="block text-[11px] font-bold text-slate-600 mb-1">
          {label} {required && <span className="text-rose-500 font-black">*</span>}
        </label>
      )}
      <button
        ref={triggerRef}
        type="button"
        data-required-field={required ? 'true' : undefined}
        data-required-filled={valid ? 'true' : 'false'}
        onClick={openPicker}
        className={`w-full min-h-[44px] rounded-2xl border bg-white dark:bg-slate-900 text-right flex items-center justify-between gap-2 transition ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-[13px]'
        } ${
          valid
            ? 'border-slate-200 dark:border-slate-700 hover:border-sky-400 text-slate-900 dark:text-slate-100'
            : 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
        }`}
      >
        <span className="font-extrabold truncate tabular-nums">
          {valid ? formatJalaliDisplay(value, false) : 'انتخاب تاریخ'}
        </span>
        <CalendarDays className="w-4 h-4 text-slate-500 shrink-0" />
      </button>

      {open &&
        (modal && typeof document !== 'undefined'
          ? createPortal(
              <div
                className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4 bg-slate-950/55 backdrop-blur-[2px]"
                onClick={() => setOpen(false)}
              >
                <div
                  className="w-full max-w-[390px] sm:max-w-[420px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {calendarBox}
                </div>
              </div>,
              document.body
            )
          : calendarBox)}
    </div>
  );
};
