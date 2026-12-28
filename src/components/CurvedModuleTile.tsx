import React from 'react';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

interface CurvedModuleTileProps {
  theme: ModuleTheme;
  icon: React.ReactNode;
  badgeCount?: number;
  onClick: () => void;
  index?: number;
}

/**
 * Professional iOS 27 Enterprise Medical SaaS Module Tile:
 * - Clean neutral elevated surface with subtle hairline border and focus states
 * - 60-30-10 color discipline: Dominant clean canvas, structural white card, focused accent
 * - Tabular numerals and crisp typography for clinical precision
 */
export const CurvedModuleTile: React.FC<CurvedModuleTileProps> = ({
  theme,
  icon,
  badgeCount,
  onClick,
}) => {
  const hasPositiveCount = typeof badgeCount === 'number' && badgeCount > 0;

  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('keyPress');
        onClick();
      }}
      className="group relative w-full min-h-[80px] text-right select-none bg-white/95 dark:bg-slate-900/90 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-200 active:scale-[0.985] p-3.5 flex flex-col justify-between"
    >
      <div className="flex items-start justify-between gap-2.5 w-full">
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
            {theme.title}
          </h3>
          <p className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {theme.subtitle}
          </p>
        </div>

        <div className="shrink-0">
          {badgeCount !== undefined ? (
            <span
              className={`inline-flex items-center justify-center min-w-[26px] h-[22px] px-2 rounded-lg text-[11px] font-bold tabular-nums ${
                hasPositiveCount
                  ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {toPersianDigits(badgeCount)}
            </span>
          ) : (
            <span className="inline-flex items-center justify-center px-2 h-[22px] rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              فعال
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800/80 mt-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200 transition-colors">
          <span>ورود به بخش</span>
          <svg className="w-3.5 h-3.5 rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </div>
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center transition-transform group-hover:scale-110"
          style={{ backgroundColor: `${theme.primaryHex}15`, color: theme.primaryHex }}
        >
          {icon}
        </div>
      </div>
    </button>
  );
};
