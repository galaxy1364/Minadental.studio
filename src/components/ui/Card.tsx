import React from 'react';

export type CardVariant = 'default' | 'muted' | 'outlined';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default:
    'bg-[var(--surface-elevated)] border border-[var(--border-subtle)] shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]',
  muted:
    'bg-[var(--surface-muted)] border border-[var(--border-subtle)]',
  outlined:
    'bg-transparent border border-[var(--border-strong)]',
};

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5 sm:p-6',
};

/**
 * Base design-system Card surface primitive backed by semantic CSS tokens.
 */
export const Card: React.FC<CardProps> = ({
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={`rounded-[22px] text-[var(--text-primary)] transition-colors ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
