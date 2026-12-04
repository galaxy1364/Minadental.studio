import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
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
  PERSIAN_WEEKDAYS_SHORT,
  toPersianDigits,
} from '../utils/jalali';

interface JalaliDatePickerProps {
  value: string;
  onChange: (dateKey: string) => void;
  label?: string;
  compact?: boolean;
  modal?: boolean;
  className?: string;
}

export const JalaliDatePicker: React.FC<JalaliDatePickerProps> = ({
  value,
  onChange,
  label,
  compact = false,
  modal = false,
  className = '',
}) => {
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

  const calendarBox = (
    <div
      className={
        modal
          ? 'w-full max-w-xs rounded-[24px] bg-white border border-slate-200 shadow-2xl p-4 space-y-3'
          : 'absolute z-40 mt-1.5 right-0 w-72 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 space-y-2.5'
      }
    >
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => stepMonth(-1)}
          className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-sky-50 text-slate-700 flex items-center justify-center"
          title="ماه قبل"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="text-center">
          <p className="text-xs font-black text-slate-900">
            {PERSIAN_MONTHS[viewMonth - 1]} {toPersianDigits(viewYear)}
          </p>
          <button
            type="button"
            onClick={() => {
              setViewYear(today.jy);
              setViewMonth(today.jm);
              onChange(todayKey);
              setOpen(false);
            }}
            className="text-[10.5px] font-extrabold text-sky-600 hover:underline"
          >
            برو به امروز
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => stepMonth(1)}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-sky-50 text-slate-700 flex items-center justify-center"
            title="ماه بعد"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 flex items-center justify-center"
            title="بستن"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {PERSIAN_WEEKDAYS_SHORT.map((wd, idx) => (
          <span
            key={wd}
            className={`text-[10px] font-black py-0.5 ${
              idx === 6 ? 'text-rose-600' : 'text-slate-500'
            }`}
          >
            {wd}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstWeekday }).map((_, i) => (
          <div key={`pad-${i}`} className="h-8" />
        ))}
        {Array.from({ length: monthDays }).map((_, idx) => {
          const day = idx + 1;
          const dKey = jalaliToKey(viewYear, viewMonth, day);
          const weekday = (firstWeekday + idx) % 7;
          const holiday = getIranHoliday(viewMonth, day, viewYear);
          const isSelected = dKey === value;
          const isToday = dKey === todayKey;

          return (
            <button
              key={dKey}
              type="button"
              onClick={() => {
                onChange(dKey);
                setOpen(false);
              }}
              title={holiday || undefined}
              className={`h-8 rounded-xl text-[11px] font-black tabular-nums transition flex items-center justify-center ${
                isSelected
                  ? 'bg-[#0066FF] text-white shadow-xs'
                  : isToday
                  ? 'bg-sky-50 text-sky-900 border border-sky-300'
                  : holiday || weekday === 6
                  ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              {toPersianDigits(day)}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      {label && (
        <label className="block text-[11px] font-bold text-slate-600 mb-1">{label}</label>
      )}
      <button
        type="button"
        onClick={openPicker}
        className={`w-full rounded-2xl border bg-white text-right flex items-center justify-between gap-2 transition ${
          compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-xs sm:text-sm'
        } ${
          valid
            ? 'border-slate-200 hover:border-sky-400 text-slate-900'
            : 'border-rose-400 bg-rose-50 text-rose-800'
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
                className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
                onClick={() => setOpen(false)}
              >
                <div onClick={(e) => e.stopPropagation()}>{calendarBox}</div>
              </div>,
              document.body
            )
          : calendarBox)}
    </div>
  );
};
