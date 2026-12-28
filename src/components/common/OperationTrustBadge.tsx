import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  FileEdit,
  GitCompareArrows,
  HardDrive,
  HelpCircle,
  Loader2,
  RotateCcw,
  Save,
  XCircle,
  Ban,
  Circle,
} from 'lucide-react';
import {
  getOperationTrustMeta,
  OperationTrustIconKey,
  OperationTrustState,
  OperationTrustTone,
} from '../../domain/operationTrust';

const TONE_CLASSES: Record<OperationTrustTone, string> = {
  neutral:
    'bg-slate-100/90 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200',
  info:
    'bg-sky-50/95 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70 text-sky-900 dark:text-sky-200',
  pending:
    'bg-blue-50/95 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/70 text-blue-900 dark:text-blue-200',
  success:
    'bg-emerald-50/95 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200',
  warning:
    'bg-amber-50/95 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200',
  conflict:
    'bg-orange-50/95 dark:bg-orange-950/40 border-orange-300 dark:border-orange-700/80 text-orange-950 dark:text-orange-200',
  danger:
    'bg-rose-50/95 dark:bg-rose-950/45 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200',
};

function renderTrustIcon(icon: OperationTrustIconKey) {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (icon) {
    case 'spinner':
      return <Loader2 className={`${cls} animate-spin`} aria-hidden="true" />;
    case 'check':
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case 'cloud_wait':
      return <CloudOff className={cls} aria-hidden="true" />;
    case 'local':
      return <HardDrive className={cls} aria-hidden="true" />;
    case 'draft':
      return <Save className={cls} aria-hidden="true" />;
    case 'edit':
      return <FileEdit className={cls} aria-hidden="true" />;
    case 'alert':
      return <AlertTriangle className={cls} aria-hidden="true" />;
    case 'unknown':
      return <HelpCircle className={cls} aria-hidden="true" />;
    case 'conflict':
      return <GitCompareArrows className={cls} aria-hidden="true" />;
    case 'error':
      return <XCircle className={cls} aria-hidden="true" />;
    case 'recovered':
      return <RotateCcw className={cls} aria-hidden="true" />;
    case 'cancelled':
      return <Ban className={cls} aria-hidden="true" />;
    case 'idle':
    default:
      return <Circle className={cls} aria-hidden="true" />;
  }
}

export interface OperationTrustBadgeProps {
  state: OperationTrustState;
  detail?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Accessible Operation Trust indicator (Color + Icon + Persian Text).
 * Strictly distinguishes local/queued writes from final server confirmation.
 */
export const OperationTrustBadge: React.FC<OperationTrustBadgeProps> = ({
  state,
  detail,
  compact = false,
  className = '',
}) => {
  const meta = getOperationTrustMeta(state);
  const liveMode = meta.tone === 'danger' || meta.tone === 'conflict' ? 'assertive' : 'polite';

  if (compact) {
    return (
      <span
        role="status"
        aria-live={liveMode}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-black leading-none ${TONE_CLASSES[meta.tone]} ${className}`}
        title={detail || meta.description}
      >
        {renderTrustIcon(meta.icon)}
        <span>{meta.label}</span>
      </span>
    );
  }

  return (
    <div
      role="status"
      aria-live={liveMode}
      className={`rounded-2xl border px-3 py-2 flex items-start gap-2 ${TONE_CLASSES[meta.tone]} ${className}`}
    >
      <div className="mt-0.5">{renderTrustIcon(meta.icon)}</div>
      <div className="min-w-0 space-y-0.5">
        <p className="text-[11px] font-black leading-snug">{meta.label}</p>
        <p className="text-[11px] font-bold opacity-90 leading-snug">
          {detail || meta.description}
        </p>
      </div>
    </div>
  );
};
