import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

export interface StepPopupAction {
  label: string;
  onClick: () => void | Promise<void>;
  tone?: 'primary' | 'destructive' | 'neutral';
  icon?: React.ReactNode;
}

export interface StepPopupDetail {
  label: string;
  value: string;
}

export interface StepConfirmPopupProps {
  open: boolean;
  title: string;
  description?: string;
  tone?: 'primary' | 'destructive' | 'neutral';
  details?: StepPopupDetail[];
  actions: StepPopupAction[];
  dismissLabel?: string;
  onClose: () => void;
}

/**
 * Standardized Critical-Stage Confirmation & Action Popup (learned from MinaDental reference dialog):
 * - 48px accessible touch targets for iOS & Android
 * - Clear clinical summary + unambiguous confirmation buttons for critical stage transitions
 * - Destructive red emphasis for cancellation / no-show / delete actions
 * - Accessible returnFocus restoration on close
 */
const EMPTY_DETAILS: { label: string; value: string }[] = [];

export const StepConfirmPopup: React.FC<StepConfirmPopupProps> = ({
  open,
  title,
  description,
  tone = 'primary',
  details = EMPTY_DETAILS,
  actions,
  dismissLabel,
  onClose,
}) => {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 10);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      if (returnFocusRef.current && typeof returnFocusRef.current.focus === 'function') {
        returnFocusRef.current.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const isDestructive = tone === 'destructive';

  const popupNode = (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-popup-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-[390px] max-h-[85dvh] overflow-y-auto rounded-[22px] bg-white border border-slate-200 shadow-2xl p-4 sm:p-5 space-y-3.5 text-slate-900 outline-none"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDestructive
                  ? 'bg-rose-50 text-rose-700'
                  : tone === 'primary'
                  ? 'bg-teal-50 text-teal-700'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {isDestructive ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </span>
            <h2
              id="step-popup-title"
              className="text-base font-black text-slate-900 leading-snug"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره"
            className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clinical Verification Question */}
        {description && (
          <p className="text-[13.5px] font-bold text-slate-700 leading-relaxed">{description}</p>
        )}

        {/* Structured Key-Value Summary */}
        {details.length > 0 && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 divide-y divide-slate-200/70">
            {details.map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
              >
                <span className="text-slate-500 font-bold shrink-0">{item.label}</span>
                <span className="font-black text-slate-900 text-left tabular-nums">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons (48px accessible touch targets) */}
        <div className="space-y-2 pt-1">
          {actions.map((act, idx) => {
            const btnTone = act.tone || (idx === 0 ? 'primary' : 'neutral');
            const btnClasses =
              btnTone === 'destructive'
                ? 'bg-rose-700 hover:bg-rose-800 text-white border-rose-700'
                : btnTone === 'primary'
                ? 'bg-teal-700 hover:bg-teal-800 text-white border-teal-700'
                : 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200';
            return (
              <button
                key={`${act.label}-${idx}`}
                type="button"
                onClick={async () => {
                  onClose();
                  await act.onClick();
                }}
                className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-[13px] font-black flex items-center justify-center gap-2 transition active:scale-[0.98] ${btnClasses}`}
              >
                {act.icon}
                <span>{act.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[13px] font-extrabold transition"
          >
            {dismissLabel ?? (actions.length > 0 ? 'انصراف' : 'بستن')}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return popupNode;
  return createPortal(popupNode, document.body);
};
