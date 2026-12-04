import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, X } from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { triggerHaptic } from '../utils/haptics';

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
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Standardized full-screen frosted modal sheet across all modules:
 * - Always opens full-screen (100% viewport height on mobile, 96dvh wide sheet on desktop)
 *   so maximum patient & clinical data is visible at once with minimal scrolling
 * - Portaled to document.body at z-[55] so top/bottom docks never overlap or shrink it
 * - Tracks visualViewport dynamically on mobile so iOS/Android soft keyboards never cover inputs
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
  footer,
  children,
}) => {
  const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useMobileKeyboard();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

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

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed z-[55] flex items-stretch sm:items-center justify-center sm:p-2 sm:inset-0"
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
            className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 22, scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 450, damping: 36, mass: 0.8 }}
            className={`relative z-10 w-full ${resolvedMaxWidth} ${
              fullHeightMobile || compactTyping
                ? 'h-full rounded-none sm:h-[96dvh] sm:max-h-[96dvh] sm:rounded-[28px]'
                : 'h-full rounded-none sm:h-[96dvh] sm:max-h-[96dvh] sm:rounded-[28px]'
            } bg-[#EAF0F6] shadow-[0_28px_70px_rgba(15,23,42,0.42)] flex flex-col overflow-hidden`}
            style={{ borderTop: `3.5px solid ${accentHex}` }}
          >
            {/* iOS 27 Liquid Glass Compact Header */}
            <div
              className={`relative z-20 shrink-0 bg-white/92 backdrop-blur-2xl px-3 sm:px-4 border-b border-slate-200/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] ${
                compactTyping
                  ? 'py-1.5 pt-[max(6px,env(safe-area-inset-top))]'
                  : isMobile
                  ? 'pt-[max(6px,env(safe-area-inset-top))] pb-2'
                  : 'py-2.5'
              }`}
            >
              {!compactTyping && (
                <div className="w-9 h-1 rounded-full bg-slate-300/80 mx-auto mb-1.5 sm:hidden" />
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {icon && !compactTyping && (
                    <div
                      className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-[13px] text-white flex items-center justify-center shrink-0 mt-0.5"
                      style={{
                        background: `linear-gradient(145deg, ${accentHex}, ${accentHex}dd)`,
                        boxShadow: `0 5px 14px ${accentHex}45, inset 0 1px 0 rgba(255,255,255,0.4)`,
                      }}
                    >
                      {icon}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[14.5px] sm:text-[15.5px] font-black text-slate-900 leading-snug break-words">
                      {title}
                    </h2>
                    {subtitle && !compactTyping && (
                      <p className="text-[11px] font-bold text-slate-500 leading-snug break-words mt-0.5 tabular-nums">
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
                      className="h-8 px-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-black flex items-center gap-1 transition"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>کیبورد</span>
                    </button>
                  )}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={() => {
                      triggerHaptic('light');
                      onClose();
                    }}
                    aria-label="بستن"
                    className="w-8.5 h-8.5 rounded-full bg-slate-100/90 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 transition"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>
            </div>

            {/* Full-Height Spacious Scrollable Body */}
            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 sm:px-4 pt-2 pb-5 space-y-2">
              {children}
              {footer && compactTyping && (
                <div className="pt-2 pb-4">{footer}</div>
              )}
            </div>

            {/* Pinned iOS 27 Frosted Bottom Footer */}
            {footer && !compactTyping && (
              <div className="relative z-20 shrink-0 bg-white/92 backdrop-blur-2xl px-3 sm:px-4 py-2 border-t border-slate-200/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] pb-[max(10px,env(safe-area-inset-bottom))]">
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
