import React from 'react';

export type BadgeTone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700/80',
  brand:
    'bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200 border-violet-200/80 dark:border-violet-800/70',
  info:
    'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border-sky-200/80 dark:border-sky-800/70',
  success:
    'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200/80 dark:border-emerald-800/70',
  warning:
    'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200/80 dark:border-amber-800/70',
  danger:
    'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200/80 dark:border-rose-800/70',
};

/**
 * Calm, high-legibility semantic status Badge primitive (min 11px, tabular-nums).
 */
export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  icon,
  className = '',
  children,
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-black tabular-nums whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon && (
        <span aria-hidden="true" className="shrink-0 inline-flex items-center">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
};
