import React, { useCallback, useState } from 'react';
import { CalendarDays, ChevronDown, LayoutGrid } from 'lucide-react';
import { PERSIAN_MONTHS, formatToman, parseJalaliKey, toPersianDigits } from '../utils/jalali';

export type SectionViewMode = 'monthly' | 'cards';

export type FixedTone = 'emerald' | 'amber' | 'rose' | 'indigo' | 'violet' | 'cyan' | 'slate';

export const FIXED_TONE_DOT: Record<FixedTone, string> = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  indigo: 'bg-indigo-500',
  violet: 'bg-violet-500',
  cyan: 'bg-cyan-500',
  slate: 'bg-slate-400',
};

export const FIXED_TONE_BAR: Record<FixedTone, string> = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  indigo: 'bg-indigo-500',
  violet: 'bg-violet-500',
  cyan: 'bg-cyan-500',
  slate: 'bg-slate-300',
};

export const FIXED_TONE_BADGE: Record<FixedTone, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
  rose: 'bg-rose-50 text-rose-700 border-rose-200/80',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  violet: 'bg-violet-50 text-violet-700 border-violet-200/80',
  cyan: 'bg-cyan-50 text-cyan-700 border-cyan-200/80',
  slate: 'bg-slate-100 text-slate-600 border-slate-200/80',
};

export const FIXED_TONE_AMOUNT: Record<FixedTone, string> = {
  emerald: 'text-emerald-700',
  amber: 'text-amber-700',
  rose: 'text-rose-600',
  indigo: 'text-indigo-700',
  violet: 'text-violet-700',
  cyan: 'text-cyan-700',
  slate: 'text-slate-700',
};

export interface JalaliMonthGroup<T> {
  ymKey: string;
  label: string;
  items: T[];
  totalAmount: number;
}

export function getJalaliMonthMeta(dateKey?: string): { ymKey: string; label: string } {
  const raw = String(dateKey || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = parseJalaliKey(raw);
    const monthName = PERSIAN_MONTHS[parsed.jm - 1] || '';
    if (monthName) {
      return {
        ymKey: `${parsed.jy}-${String(parsed.jm).padStart(2, '0')}`,
        label: `${monthName} ${toPersianDigits(parsed.jy)}`,
      };
    }
  }
  if (/^\d{4}-\d{2}/.test(raw)) {
    const y = Number(raw.slice(0, 4));
    const m = Number(raw.slice(5, 7));
    if (y >= 1300 && y <= 1500 && m >= 1 && m <= 12) {
      return {
        ymKey: `${y}-${String(m).padStart(2, '0')}`,
        label: `${PERSIAN_MONTHS[m - 1]} ${toPersianDigits(y)}`,
      };
    }
  }
  return { ymKey: '0000-00', label: 'سایر موارد' };
}

export function groupItemsByJalaliMonth<T>(
  items: T[],
  getDateKey: (item: T) => string | undefined,
  getAmount?: (item: T) => number,
  sortDir: 'desc' | 'asc' = 'desc'
): JalaliMonthGroup<T>[] {
  const map = new Map<string, JalaliMonthGroup<T>>();
  for (const item of items) {
    const { ymKey, label } = getJalaliMonthMeta(getDateKey(item));
    const existing = map.get(ymKey);
    const amt = getAmount ? Number(getAmount(item)) || 0 : 0;
    if (existing) {
      existing.items.push(item);
      existing.totalAmount += amt;
    } else {
      map.set(ymKey, { ymKey, label, items: [item], totalAmount: amt });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.ymKey === '0000-00') return 1;
    if (b.ymKey === '0000-00') return -1;
    return sortDir === 'desc'
      ? b.ymKey.localeCompare(a.ymKey)
      : a.ymKey.localeCompare(b.ymKey);
  });
}

export function useSectionViewMode(
  sectionKey: string,
  defaultMode: SectionViewMode = 'monthly'
): [SectionViewMode, (next: SectionViewMode) => void] {
  const storageKey = `minadental_view_mode_${sectionKey}_v1`;
  const [mode, setModeState] = useState<SectionViewMode>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === 'monthly' || saved === 'cards') return saved;
    } catch {
      // ignore storage errors
    }
    return defaultMode;
  });

  const setMode = useCallback(
    (next: SectionViewMode) => {
      setModeState(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // ignore storage errors
      }
    },
    [storageKey]
  );

  return [mode, setMode];
}

export const ViewModeToggle: React.FC<{
  mode: SectionViewMode;
  onChange: (next: SectionViewMode) => void;
  compact?: boolean;
}> = ({ mode, onChange, compact = true }) => (
  <div
    className={`inline-flex items-center rounded-xl bg-slate-100/95 p-0.5 border border-slate-200/80 shrink-0 ${
      compact ? 'h-7' : 'h-8'
    }`}
    role="tablist"
    aria-label="حالت نمایش"
  >
    <button
      type="button"
      role="tab"
      aria-selected={mode === 'monthly'}
      onClick={() => onChange('monthly')}
      className={`h-full px-2 rounded-[9px] text-[10.5px] font-black inline-flex items-center gap-1 whitespace-nowrap transition ${
        mode === 'monthly'
          ? 'bg-white text-slate-900 shadow-xs'
          : 'text-slate-500 hover:text-slate-700'
      }`}
    >
      <CalendarDays className="w-3 h-3 shrink-0" />
      <span>ماهانه</span>
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={mode === 'cards'}
      onClick={() => onChange('cards')}
      className={`h-full px-2 rounded-[9px] text-[10.5px] font-black inline-flex items-center gap-1 whitespace-nowrap transition ${
        mode === 'cards'
          ? 'bg-white text-slate-900 shadow-xs'
          : 'text-slate-500 hover:text-slate-700'
      }`}
    >
      <LayoutGrid className="w-3 h-3 shrink-0" />
      <span>کارتی</span>
    </button>
  </div>
);

export const MonthlyGroupHeader: React.FC<{
  label: string;
  count: number;
  countUnit?: string;
  totalAmount?: number;
  showTotal?: boolean;
  totalTone?: FixedTone;
  collapsed: boolean;
  onToggle: () => void;
}> = ({
  label,
  count,
  countUnit = 'مورد',
  totalAmount = 0,
  showTotal = false,
  totalTone = 'slate',
  collapsed,
  onToggle,
}) => (
  <button
    type="button"
    onClick={onToggle}
    className="w-full h-9 px-3 rounded-xl bg-slate-100/90 hover:bg-slate-200/70 border border-slate-200/70 flex items-center justify-between gap-2 transition"
  >
    <div className="flex items-center gap-2 min-w-0">
      <ChevronDown
        className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
          collapsed ? 'rotate-90' : ''
        }`}
      />
      <span className="text-[11.5px] font-black text-slate-800 truncate">{label}</span>
      <span className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200/80 text-[10px] font-black text-slate-600 tabular-nums shrink-0">
        {toPersianDigits(count)} {countUnit}
      </span>
    </div>
    {showTotal && (
      <span
        className={`text-[11px] font-black tabular-nums whitespace-nowrap shrink-0 ${FIXED_TONE_AMOUNT[totalTone]}`}
      >
        {formatToman(totalAmount)}
      </span>
    )}
  </button>
);

export const MonthlyCompactRow: React.FC<{
  tone: FixedTone;
  customDotHex?: string;
  title: string;
  subtitle: string;
  fileNumber?: string;
  isDebtor?: boolean;
  metric?: string;
  metricTone?: FixedTone;
  badgeText?: string;
  badgeTone?: FixedTone;
  onClick?: () => void;
  expanded?: boolean;
  children?: React.ReactNode;
}> = ({
  tone,
  customDotHex,
  title,
  subtitle,
  fileNumber,
  isDebtor = false,
  metric,
  metricTone,
  badgeText,
  badgeTone,
  onClick,
  expanded = false,
  children,
}) => (
  <div className="rounded-2xl bg-white/98 border border-slate-200/80 overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
    <button
      type="button"
      onClick={onClick}
      className="w-full h-[58px] px-3 flex items-center gap-2 text-right hover:bg-slate-50/80 active:bg-slate-100/70 transition"
    >
      <span
        className={`w-1.5 h-8 rounded-full shrink-0 ${customDotHex ? '' : FIXED_TONE_BAR[tone]}`}
        style={customDotHex ? { backgroundColor: customDotHex } : undefined}
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {customDotHex && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: customDotHex }}
            />
          )}
          <span className="text-[12px] font-black text-slate-900 truncate">{title}</span>
        </div>
        <p className="text-[10.5px] font-bold text-slate-500 truncate mt-0.5 tabular-nums">
          {subtitle}
        </p>
      </div>
      {fileNumber !== undefined && (
        <div
          data-mina-slot="monthly-file-number"
          className="w-[74px] shrink-0 flex items-center justify-center"
          title="شماره پرونده"
        >
          <span
            className={`w-full px-1.5 py-0.5 rounded-lg border text-[10.5px] font-black tabular-nums whitespace-nowrap inline-flex items-center justify-center ${
              isDebtor
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-slate-100/90 border-slate-200/80 text-slate-700'
            }`}
          >
            <bdi dir="ltr" className="truncate">
              {fileNumber ? toPersianDigits(fileNumber) : '—'}
            </bdi>
          </span>
        </div>
      )}
      <div className="flex flex-col items-end justify-center gap-1 shrink-0 min-w-[88px]">
        {metric ? (
          <span
            className={`text-[11.5px] font-black tabular-nums whitespace-nowrap ${
              FIXED_TONE_AMOUNT[metricTone || tone]
            }`}
          >
            {metric}
          </span>
        ) : (
          <span className="h-[14px]" aria-hidden="true" />
        )}
        {badgeText ? (
          <span
            className={`px-1.5 py-[1px] rounded-md border text-[10px] font-black whitespace-nowrap leading-tight ${
              FIXED_TONE_BADGE[badgeTone || tone]
            }`}
          >
            {badgeText}
          </span>
        ) : (
          <span className="h-[15px]" aria-hidden="true" />
        )}
      </div>
    </button>
    {expanded && children && (
      <div className="px-3 py-2 bg-slate-50/85 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
        {children}
      </div>
    )}
  </div>
);
