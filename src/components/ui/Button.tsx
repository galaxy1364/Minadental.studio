import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white shadow-xs',
  secondary:
    'bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-2xs',
  ghost:
    'bg-transparent hover:bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
  danger:
    'bg-rose-600 hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400 text-white shadow-xs',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 rounded-xl text-xs gap-1.5',
  md: 'min-h-[42px] px-4 py-2 rounded-2xl text-xs sm:text-sm gap-2',
  lg: 'min-h-[48px] px-5 py-2.5 rounded-2xl text-sm gap-2',
};

/**
 * Base design-system Button primitive driven by semantic CSS tokens.
 * Always defaults to type="button" to prevent accidental form submissions.
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      leadingIcon,
      trailingIcon,
      disabled,
      type = 'button',
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={`inline-flex items-center justify-center font-extrabold transition-colors active:scale-[0.98] disabled:opacity-55 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
          fullWidth ? 'w-full' : ''
        } ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
        {...rest}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          leadingIcon && (
            <span aria-hidden="true" className="shrink-0 inline-flex items-center">
              {leadingIcon}
            </span>
          )
        )}
        <span>{children}</span>
        {!loading && trailingIcon && (
          <span aria-hidden="true" className="shrink-0 inline-flex items-center">
            {trailingIcon}
          </span>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
