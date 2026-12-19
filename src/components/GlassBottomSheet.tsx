import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { triggerHaptic } from '../utils/haptics';
import { advanceToNextEmptyControl } from '../utils/formAutoAdvance';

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
  /** 0 = primary sheet (z-55), 1 = stacked sub-sheet on top (z-75), 2 = deep nested editor (z-95) */
  stackLevel?: 0 | 1 | 2;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Standardized iOS 27 Liquid Glass Sheet with native stacked drill-down support:
 * - stackLevel 0: Full-screen frosted modal sheet (z-[55])
 * - stackLevel 1/2: Pushes smoothly ON TOP of the parent sheet with depth offset and a Back button
 * - Portaled to document.body so top/bottom docks never overlap
 * - Tracks visualViewport dynamically on mobile so soft keyboards never cover inputs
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
  stackLevel = 0,
  footer,
  children,
}) => {
  const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useMobileKeyboard();
  const isStacked = stackLevel > 0;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const compactTyping = isMobile && isKeyboardOpen;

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

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed ${zIndexClass} flex items-end sm:items-center justify-center sm:p-2 sm:inset-0`}
          style={
            isMobile
              ? {
                  top: `${viewportTop}px`,
                  height: `${viewportHeight}px`,
                  left: 0,
                  right: 0,
                }
              : undefined
          }
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className={`absolute inset-0 ${
              isStacked ? 'bg-slate-950/45 backdrop-blur-[2px]' : 'bg-slate-950/65 backdrop-blur-sm'
            }`}
          />

          <motion.div
            initial={
              isStacked
                ? { opacity: 0, y: 44, scale: 0.97 }
                : { opacity: 0, y: 28, scale: 0.985 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              isStacked
                ? { opacity: 0, y: 36, scale: 0.97 }
                : { opacity: 0, y: 22, scale: 0.985 }
            }
            transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.78 }}
            className={`relative z-10 w-full ${resolvedMaxWidth} ${
              isStacked
                ? stackLevel === 2
                  ? 'h-[88%] rounded-t-[28px] sm:h-[86dvh] sm:max-h-[86dvh] sm:rounded-[28px]'
                  : 'h-[93%] rounded-t-[28px] sm:h-[91dvh] sm:max-h-[91dvh] sm:rounded-[28px]'
                : fullHeightMobile || compactTyping
                ? 'h-full rounded-none sm:h-[96dvh] sm:max-h-[96dvh] sm:rounded-[28px]'
                : 'h-full rounded-none sm:h-[96dvh] sm:max-h-[96dvh] sm:rounded-[28px]'
            } bg-[#EAF0F6] dark:bg-slate-950 shadow-[0_28px_70px_rgba(15,23,42,0.46)] flex flex-col overflow-hidden`}
            style={{ borderTop: `3.5px solid ${accentHex}` }}
          >
            {/* iOS 27 Liquid Glass Compact Header */}
            <div
              className={`relative z-20 shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl px-3 sm:px-4 border-b border-slate-200/80 dark:border-slate-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-none ${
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
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      onClick={() => {
                        triggerHaptic('light');
                        onClose();
                      }}
                      className="h-10 px-3 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 text-xs font-black flex items-center gap-0.5 shrink-0 transition"
                    >
                      <ChevronRight className="w-4 h-4" />
                      <span>بازگشت</span>
                    </motion.button>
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
                    <h2 className="text-[15px] sm:text-[16px] font-black text-slate-900 dark:text-slate-50 leading-snug truncate">
                      {title}
                    </h2>
                    {subtitle && !compactTyping && (
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-snug truncate mt-0.5 tabular-nums">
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
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      onClick={() => {
                        triggerHaptic('light');
                        onClose();
                      }}
                      aria-label="بستن"
                      className="w-10 h-10 rounded-full bg-slate-100/95 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0 transition"
                    >
                      <X className="w-4.5 h-4.5" />
                    </motion.button>
                  )}
                </div>
              </div>
            </div>

            {/* Full-Height Spacious Scrollable Body */}
            <div
              data-auto-advance-scope="true"
              onChangeCapture={(e) => {
                const target = e.target;
                if (target instanceof HTMLSelectElement && target.value !== '') {
                  advanceToNextEmptyControl(target, 90);
                }
              }}
              className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 sm:px-4 pt-2.5 pb-8 space-y-2.5"
            >
              {children}
              {footer && compactTyping && <div className="pt-2 pb-4">{footer}</div>}
            </div>

            {/* Pinned iOS 27 Frosted Bottom Footer */}
            {footer && !compactTyping && (
              <div className="relative z-20 shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl px-3 sm:px-4 py-2.5 border-t border-slate-200/80 dark:border-slate-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-none pb-[max(10px,env(safe-area-inset-bottom))]">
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
      <span className="text-[12.5px] font-black text-slate-800 dark:text-slate-100 truncate">{label}</span>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      {value && (
        <span
          className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums max-w-[140px] truncate ${VALUE_TONE_CLASSES[valueTone]}`}
        >
          {value}
        </span>
      )}
      <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
    </div>
  </button>
);
