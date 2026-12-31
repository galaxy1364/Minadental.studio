import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { triggerHaptic } from '../utils/haptics';
import { advanceToNextEmptyControl } from '../utils/formAutoAdvance';
import { FOCUSABLE_ELEMENT_SELECTOR, getNextFocusIndex } from '../utils/formSafeguards';

// Reference-counted modal stack so nested sheets never unlock body scroll early
// and Escape / auto-advance only act on the topmost active sheet.
const activeSheetStack: string[] = [];
const stackListeners = new Set<() => void>();
let savedBodyOverflow: string | null = null;

function notifyStackListeners() {
  stackListeners.forEach((cb) => cb());
}

function registerSheetInStack(id: string) {
  if (!activeSheetStack.includes(id)) {
    if (activeSheetStack.length === 0 && typeof document !== 'undefined') {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeSheetStack.push(id);
    notifyStackListeners();
  }
}

function unregisterSheetFromStack(id: string) {
  const idx = activeSheetStack.indexOf(id);
  if (idx !== -1) {
    activeSheetStack.splice(idx, 1);
    if (activeSheetStack.length === 0 && typeof document !== 'undefined') {
      document.body.style.overflow = savedBodyOverflow ?? '';
      savedBodyOverflow = null;
    }
    notifyStackListeners();
  }
}

function isTopmostSheet(id: string): boolean {
  return activeSheetStack.length > 0 && activeSheetStack[activeSheetStack.length - 1] === id;
}

interface GlassBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  accentHex?: string;
  icon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  maxWidthClass?: string;
  fullHeightMobile?: boolean;
  /** Wrap content snugly instead of stretching to 94% height (ideal for concise stacked popups) */
  compactHeight?: boolean;
  /** 0 = primary sheet (z-55), 1 = stacked sub-sheet on top (z-75), 2 = deep nested editor (z-95) */
  stackLevel?: 0 | 1 | 2;
  /** Ask inline confirmation before closing via backdrop, X/Back, or Escape (prevents accidental draft loss) */
  confirmOnClose?: boolean;
  confirmCloseMessage?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Standardized iOS 27 Liquid Glass Sheet with rock-solid stacked drill-down support:
 * - Portaled to document.body so top/bottom docks and ancestor transforms never clip or tear
 * - Reference-counted body scroll lock and topmost-only Escape & auto-advance handling
 * - Zero nested backdrop-blur-2xl or scale transforms on Android Chrome (prevents blank body & GPU tile tearing)
 * - Stable CSS inset-0 h-[100dvh] at rest; only adapts to visualViewport when soft keyboard is open
 */
export const GlassBottomSheet: React.FC<GlassBottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  accentHex = '#10B981',
  icon,
  headerExtra,
  maxWidthClass = 'max-w-3xl',
  fullHeightMobile = true,
  compactHeight = false,
  stackLevel = 0,
  confirmOnClose = false,
  confirmCloseMessage = 'تغییرات ذخیره نشده‌اند. می‌خواهید فرم بسته شود؟',
  footer,
  children,
}) => {
  const sheetId = useId();
  const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useMobileKeyboard();
  const isStacked = stackLevel > 0;
  const [topmost, setTopmost] = useState(false);
  const [pendingCloseConfirm, setPendingCloseConfirm] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const confirmOnCloseRef = useRef(confirmOnClose);
  confirmOnCloseRef.current = confirmOnClose;
  const dialogContainerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) setPendingCloseConfirm(false);
  }, [open]);

  const requestSafeClose = () => {
    if (confirmOnCloseRef.current) {
      triggerHaptic('warning');
      setPendingCloseConfirm(true);
      return;
    }
    onCloseRef.current();
  };
  const requestSafeCloseRef = useRef(requestSafeClose);
  requestSafeCloseRef.current = requestSafeClose;

  useEffect(() => {
    const syncTopmost = () => setTopmost(isTopmostSheet(sheetId));
    stackListeners.add(syncTopmost);
    if (open) {
      // Blur any lingering focus in background sheets so Android keyboard doesn't jump
      if (isStacked && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      registerSheetInStack(sheetId);
      syncTopmost();
    } else {
      unregisterSheetFromStack(sheetId);
      syncTopmost();
    }
    return () => {
      stackListeners.delete(syncTopmost);
      unregisterSheetFromStack(sheetId);
    };
  }, [open, sheetId, isStacked]);

  useEffect(() => {
    if (!open) return;
    previousFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopmostSheet(sheetId)) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestSafeCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogContainerRef.current) {
        const focusables = Array.from(
          dialogContainerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_ELEMENT_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) return;
        const active = document.activeElement as HTMLElement | null;
        const currentIndex = active ? focusables.indexOf(active) : -1;
        const isOutside = currentIndex === -1;
        if (
          isOutside ||
          (!e.shiftKey && currentIndex === focusables.length - 1) ||
          (e.shiftKey && currentIndex === 0)
        ) {
          e.preventDefault();
          const nextIdx = getNextFocusIndex(currentIndex, focusables.length, e.shiftKey);
          focusables[nextIdx]?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const prev = previousFocusedRef.current;
      previousFocusedRef.current = null;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        window.setTimeout(() => {
          try {
            prev.focus({ preventScroll: true });
          } catch {
            // Focus restoration is best-effort only
          }
        }, 0);
      }
    };
  }, [open, sheetId]);

  const compactTyping = isMobile && isKeyboardOpen && topmost;

  const dismissKeyboard = () => {
    triggerHaptic('light');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const resolvedMaxWidth =
    maxWidthClass === 'max-w-lg' || maxWidthClass === 'max-w-xl'
      ? 'max-w-3xl'
      : maxWidthClass;

  const zIndexClass =
    stackLevel === 2 ? 'z-[95]' : stackLevel === 1 ? 'z-[75]' : 'z-[55]';

  // Use stable CSS inset-0 / 100dvh when keyboard is closed so Android Chrome address bar
  // and native pickers NEVER cause sheet jumping. Only bind JS visualViewport while typing.
  const mobileViewportStyle: React.CSSProperties | undefined =
    isMobile && isKeyboardOpen && topmost && viewportHeight > 200
      ? {
          top: `${viewportTop}px`,
          height: `${viewportHeight}px`,
          left: 0,
          right: 0,
        }
      : undefined;

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <div
          data-glass-sheet-id={sheetId}
          data-glass-sheet-level={stackLevel}
          data-glass-sheet-topmost={topmost ? 'true' : 'false'}
          data-no-swipe="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className={`fixed ${zIndexClass} inset-0 h-[100dvh] flex items-end sm:items-center justify-center sm:p-2 overscroll-x-contain`}
          style={mobileViewportStyle}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Single clean scrim — avoid stacking backdrop-blur on nested sheets (Android Chrome GPU tearing) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={requestSafeClose}
            className={`absolute inset-0 ${
              isStacked ? 'bg-slate-950/50' : 'bg-slate-950/60'
            }`}
          />

          {/* Pure translate-y + opacity entry (NO scale transform, NO nested backdrop-blur-2xl) */}
          <motion.div
            ref={dialogContainerRef}
            initial={{ opacity: 0, y: isStacked ? 24 : 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: isStacked ? 20 : 14 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={`relative z-10 w-full ${resolvedMaxWidth} ${
              isStacked
                ? compactHeight && !compactTyping
                  ? 'h-auto max-h-[88dvh] rounded-t-[26px] sm:max-h-[86dvh] sm:rounded-[26px]'
                  : stackLevel === 2
                  ? 'h-[90%] rounded-t-[26px] sm:h-[88dvh] sm:max-h-[88dvh] sm:rounded-[26px]'
                  : 'h-[94%] rounded-t-[26px] sm:h-[92dvh] sm:max-h-[92dvh] sm:rounded-[26px]'
                : fullHeightMobile || compactTyping
                ? 'h-full rounded-none sm:h-[96dvh] sm:max-h-[96dvh] sm:rounded-[26px]'
                : 'h-full rounded-none sm:h-[96dvh] sm:max-h-[96dvh] sm:rounded-[26px]'
            } bg-[#EAF0F6] dark:bg-slate-950 shadow-[0_24px_60px_rgba(15,23,42,0.42)] flex flex-col overflow-hidden`}
            style={{ borderTop: `3.5px solid ${accentHex}` }}
          >
            {/* iOS 27 Porcelain Header (solid opaque surface avoids Android Chrome GPU tile drop) */}
            <div
              className={`relative z-20 shrink-0 bg-white dark:bg-slate-900 px-3 sm:px-4 border-b border-slate-200/85 dark:border-slate-800 ${
                compactTyping
                  ? 'py-1.5 pt-[max(6px,env(safe-area-inset-top))]'
                  : isStacked
                  ? 'pt-2 pb-2'
                  : isMobile
                  ? 'pt-[max(6px,env(safe-area-inset-top))] pb-2'
                  : 'py-2.5'
              }`}
            >
              {!compactTyping && (
                <div className="w-9 h-1 rounded-full bg-slate-300/80 mx-auto mb-1.5 sm:hidden" />
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {isStacked ? (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        requestSafeClose();
                      }}
                      className="h-10 px-3 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-slate-700 dark:text-slate-100 text-xs font-black flex items-center gap-0.5 shrink-0 transition"
                    >
                      <ChevronRight className="w-4 h-4" />
                      <span>بازگشت</span>
                    </button>
                  ) : (
                    icon &&
                    !compactTyping && (
                      <div
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-[13px] text-white flex items-center justify-center shrink-0"
                        style={{
                          background: `linear-gradient(145deg, ${accentHex}, ${accentHex}dd)`,
                          boxShadow: `0 5px 14px ${accentHex}45, inset 0 1px 0 rgba(255,255,255,0.4)`,
                        }}
                      >
                        {icon}
                      </div>
                    )
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] sm:text-[16px] font-black text-slate-900 dark:text-slate-50 leading-snug break-words">
                      {title}
                    </h2>
                    {subtitle && !compactTyping && (
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-snug break-words mt-0.5 tabular-nums">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {headerExtra}
                  {compactTyping && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={dismissKeyboard}
                      className="h-9 px-3 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 text-[11px] font-black flex items-center gap-1 transition"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>کیبورد</span>
                    </button>
                  )}
                  {!isStacked && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        requestSafeClose();
                      }}
                      aria-label="بستن"
                      className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0 transition"
                    >
                      <X className="w-4.5 h-4.5" />
                    </button>
                  )}
                </div>
              </div>
              {pendingCloseConfirm && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="mt-2 rounded-2xl border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-950/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    {confirmCloseMessage}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPendingCloseConfirm(false)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 min-h-[36px]"
                    >
                      ادامه ویرایش
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingCloseConfirm(false);
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white min-h-[36px]"
                    >
                      بستن بدون ذخیره
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Full-Height Spacious Scrollable Body — explicit bg + overscroll-contain */}
            <div
              data-auto-advance-scope="true"
              onChangeCapture={(e) => {
                const target = e.target;
                if (
                  target instanceof HTMLSelectElement &&
                  target.value !== '' &&
                  target.dataset.noAutoAdvance !== 'true' &&
                  isTopmostSheet(sheetId)
                ) {
                  // Delay check verifies no nested sheet opened as a result of this select change
                  window.setTimeout(() => {
                    if (isTopmostSheet(sheetId) && target.isConnected) {
                      advanceToNextEmptyControl(target, 0);
                    }
                  }, 110);
                }
              }}
              className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#EAF0F6] dark:bg-slate-950 px-2.5 sm:px-4 pt-2.5 pb-8 space-y-2.5"
            >
              {children}
            </div>

            {/* Pinned iOS 27 Solid Bottom Footer — always stays mounted in ONE stable container so
                tapping Save/Confirm while an input/textarea is focused never unmounts the button mid-click */}
            {footer && (
              <div
                className={`relative z-20 shrink-0 bg-white dark:bg-slate-900 px-3 sm:px-4 border-t border-slate-200/85 dark:border-slate-800 ${
                  compactTyping
                    ? 'py-1.5'
                    : 'py-2.5 pb-[max(18px,env(safe-area-inset-bottom))]'
                }`}
              >
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return sheetNode;
  return createPortal(sheetNode, document.body);
};

interface SheetDrillRowProps {
  label: string;
  value?: string;
  valueTone?: 'slate' | 'cyan' | 'emerald' | 'rose' | 'amber' | 'violet' | 'pink';
  icon?: React.ReactNode;
  iconBgClass?: string;
  onClick: () => void;
}

const VALUE_TONE_CLASSES: Record<NonNullable<SheetDrillRowProps['valueTone']>, string> = {
  slate: 'text-slate-500 bg-slate-100',
  cyan: 'text-cyan-700 bg-cyan-50',
  emerald: 'text-emerald-700 bg-emerald-50',
  rose: 'text-rose-700 bg-rose-50',
  amber: 'text-amber-700 bg-amber-50',
  violet: 'text-violet-700 bg-violet-50',
  pink: 'text-pink-700 bg-pink-50',
};

/**
 * Clean iOS 27 / QBank Drill-Down Row:
 * Tap to push a stacked sub-sheet directly on top of the current form, complete details, and return smoothly.
 */
export const SheetDrillRow: React.FC<SheetDrillRowProps> = ({
  label,
  value,
  valueTone = 'slate',
  icon,
  iconBgClass = 'bg-slate-100 text-slate-600',
  onClick,
}) => (
  <button
    type="button"
    onClick={() => {
      triggerHaptic('selection');
      onClick();
    }}
    className="w-full min-h-[50px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 active:scale-[0.99] px-3 py-2.5 flex items-center justify-between gap-2.5 transition shadow-[0_2px_8px_rgba(15,23,42,0.03)]"
  >
    <div className="flex items-center gap-2.5 min-w-0">
      {icon && (
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBgClass}`}>
          {icon}
        </div>
      )}
      <span className="text-[12.5px] font-black text-slate-800 dark:text-slate-100 whitespace-normal text-right leading-5">{label}</span>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      {value && (
        <span
          className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums max-w-[min(128px,34vw)] break-words whitespace-normal leading-5 ${VALUE_TONE_CLASSES[valueTone]}`}
        >
          {value}
        </span>
      )}
      <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
    </div>
  </button>
);
