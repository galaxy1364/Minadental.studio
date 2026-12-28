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
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/60 p-3 sm:p-4"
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
        className="w-full max-w-[390px] max-h-[85dvh] overflow-y-auto rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-2xl text-slate-900 dark:text-slate-100 outline-none overflow-hidden"
      >
        {/* Fixed Iranian Banking Accent Top Bar */}
        <div
          className={`h-1 w-full ${
            isDestructive
              ? 'bg-rose-600'
              : tone === 'primary'
              ? 'bg-emerald-600'
              : 'bg-slate-400 dark:bg-slate-600'
          }`}
        />

        <div className="p-4 space-y-3">
          {/* Unified Receipt Header */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  isDestructive
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-800/60'
                    : tone === 'primary'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-700'
                }`}
              >
                {isDestructive ? (
                  <AlertTriangle className="w-4.5 h-4.5" />
                ) : (
                  <CheckCircle2 className="w-4.5 h-4.5" />
                )}
              </span>
              <div className="min-w-0">
                <h2
                  id="step-popup-title"
                  className="text-[13.5px] font-black text-slate-900 dark:text-slate-100 leading-snug truncate"
                >
                  {title}
                </h2>
                <span
                  className={`inline-block mt-0.5 px-1.5 py-0.5 rounded-md border text-[11px] font-black ${
                    isDestructive
                      ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
                      : tone === 'primary'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isDestructive ? 'تأیید حساس' : 'پیش‌نمایش عملیات'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پنجره"
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Concise Verification Text */}
          {description && (
            <p className="text-[12.5px] font-bold text-slate-700 dark:text-slate-300 leading-relaxed">{description}</p>
          )}

          {/* Fixed 2-Column Iranian Banking Receipt Summary Table */}
          {details.length > 0 && (
            <div className="rounded-xl bg-slate-50/85 dark:bg-slate-800/60 border border-slate-200/75 dark:border-slate-700 divide-y divide-slate-200/60 dark:divide-slate-700/70 overflow-hidden">
              {details.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="px-3 py-2 flex items-start justify-between gap-3 text-[11.5px]"
                >
                  <span className="text-slate-500 dark:text-slate-400 font-bold shrink-0">{item.label}</span>
                  <span className="font-black text-slate-900 dark:text-slate-100 text-left tabular-nums break-words max-w-[64%]">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Uniform Touch-Target Action Buttons */}
          <div className="space-y-2 pt-1">
            {actions.map((act, idx) => {
              const btnTone = act.tone || (idx === 0 ? 'primary' : 'neutral');
              const btnClasses =
                btnTone === 'destructive'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                  : btnTone === 'primary'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700';
              return (
                <button
                  key={`${act.label}-${idx}`}
                  type="button"
                  onClick={async () => {
                    onClose();
                    await act.onClick();
                  }}
                  className={`w-full min-h-[46px] px-4 py-2 rounded-xl border text-[12.5px] font-black flex items-center justify-center gap-2 transition active:scale-[0.98] ${btnClasses}`}
                >
                  {act.icon}
                  <span>{act.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[12.5px] font-extrabold transition"
            >
              {dismissLabel ?? (actions.length > 0 ? 'انصراف' : 'بستن')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return popupNode;
  return createPortal(popupNode, document.body);
};
