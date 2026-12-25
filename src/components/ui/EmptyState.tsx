import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
  compact?: boolean;
}

/**
 * Base design-system EmptyState primitive.
 * Keeps copy calm, legible (no sub-11px micro-text), and actionable with full dark-mode & a11y support.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
  compact = false,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl bg-[var(--surface-elevated)] border border-dashed border-[var(--border-subtle)] text-center flex flex-col items-center justify-center ${
        compact ? 'px-4 py-6 gap-2' : 'px-6 py-10 gap-3'
      } ${className}`}
    >
      {icon && (
        <div
          aria-hidden="true"
          className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center"
        >
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-sm">
        <p className="text-sm font-bold text-[var(--text-primary)]">{title}</p>
        {description && (
          <p className="text-xs font-medium text-[var(--text-secondary)] leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold hover:bg-slate-800 dark:hover:bg-white transition-colors min-h-[40px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
