import React from 'react';

export type StatCardTone = 'neutral' | 'success' | 'danger' | 'warning' | 'info';

export interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: StatCardTone;
  className?: string;
}

const TONE_CLASSES: Record<StatCardTone, { surface: string; value: string; icon: string }> = {
  neutral: {
    surface: 'bg-[var(--surface-elevated)] border-[var(--border-subtle)]',
    value: 'text-[var(--text-primary)]',
    icon: 'text-slate-500 dark:text-slate-400',
  },
  success: {
    surface: 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200/70 dark:border-emerald-800/60',
    value: 'text-emerald-700 dark:text-emerald-300',
    icon: 'text-emerald-600 dark:text-emerald-400',
  },
  danger: {
    surface: 'bg-rose-50/70 dark:bg-rose-950/35 border-rose-200/70 dark:border-rose-800/60',
    value: 'text-rose-700 dark:text-rose-300',
    icon: 'text-rose-600 dark:text-rose-400',
  },
  warning: {
    surface: 'bg-amber-50/70 dark:bg-amber-950/35 border-amber-200/70 dark:border-amber-800/60',
    value: 'text-amber-700 dark:text-amber-300',
    icon: 'text-amber-600 dark:text-amber-400',
  },
  info: {
    surface: 'bg-sky-50/70 dark:bg-sky-950/35 border-sky-200/70 dark:border-sky-800/60',
    value: 'text-sky-700 dark:text-sky-300',
    icon: 'text-sky-600 dark:text-sky-400',
  },
};

/**
 * Calm, high-legibility KPI StatCard primitive aligned with semantic CSS tokens.
 * Enforces tabular-nums and minimum 11px-12px label sizes for clinic viewing distance.
 */
export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  className = '',
}) => {
  const styles = TONE_CLASSES[tone];
  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 space-y-1.5 tabular-nums transition-colors ${styles.surface} ${className}`}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
        {icon && (
          <span aria-hidden="true" className={`shrink-0 ${styles.icon}`}>
            {icon}
          </span>
        )}
        <span className="truncate">{label}</span>
      </div>
      <strong className={`block text-base sm:text-lg font-black tracking-tight truncate ${styles.value}`}>
        {value}
      </strong>
      {hint && (
        <p className="text-[11px] font-medium text-[var(--text-secondary)] truncate">{hint}</p>
      )}
    </div>
  );
};
