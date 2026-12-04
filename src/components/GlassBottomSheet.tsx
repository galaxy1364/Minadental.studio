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
  maxWidthClass?: string;
  fullHeightMobile?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Standardized frosted bottom-sheet modal:
 * - Portaled to document.body at z-[55] so top/bottom docks never overlap or shrink it
 * - Tracks visualViewport dynamically on mobile so iOS/Android soft keyboards never cover inputs
 * - Slims header and unpins footer while keyboard is open to maximize form visibility
 */
export const GlassBottomSheet: React.FC<GlassBottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  accentHex = '#10B981',
  icon,
  maxWidthClass = 'max-w-lg',
  fullHeightMobile = false,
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

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed z-[55] flex items-end sm:items-center justify-center sm:p-4 sm:inset-0"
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
            initial={{ opacity: 0, y: 40, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32, mass: 0.85 }}
            className={`relative z-10 w-full ${maxWidthClass} ${
              fullHeightMobile
                ? 'h-full rounded-none sm:h-auto sm:max-h-[92dvh] sm:rounded-[28px]'
                : compactTyping
                ? 'h-full rounded-none sm:h-auto sm:max-h-[92dvh] sm:rounded-[28px]'
                : 'max-h-[95%] rounded-t-[26px] sm:max-h-[92dvh] sm:rounded-[28px]'
            } bg-[#E8EDF2] shadow-[0_24px_60px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden`}
            style={{ borderTop: `4px solid ${accentHex}` }}
          >
            {/* Adaptive Header: ultra-slim while typing on mobile, opaque crisp white so scrolled content never bleeds through */}
            <div
              className={`relative z-20 shrink-0 bg-white px-3 sm:px-4 border-b border-slate-200/90 ${
                compactTyping
                  ? 'py-1.5 pt-[max(6px,env(safe-area-inset-top))]'
                  : fullHeightMobile && isMobile
                  ? 'pt-[max(8px,env(safe-area-inset-top))] pb-2'
                  : 'pt-2 pb-2'
              }`}
            >
              {!compactTyping && !fullHeightMobile && (
                <div className="mx-auto w-10 h-1 rounded-full bg-slate-300/90 mb-1.5 sm:mb-2" />
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {icon && !compactTyping && (
                    <div
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-[13px] text-white flex items-center justify-center shrink-0 shadow-md"
                      style={{
                        backgroundColor: accentHex,
                        boxShadow: `0 6px 16px ${accentHex}44`,
                      }}
                    >
                      {icon}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-[14.5px] sm:text-base font-black text-slate-900 truncate">
                      {title}
                    </h2>
                    {subtitle && !compactTyping && (
                      <p className="text-[11px] font-bold text-slate-500 truncate">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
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
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onClose();
                    }}
                    aria-label="بستن"
                    className="w-8.5 h-8.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Spacious Scrollable Body (includes footer inside scroll when keyboard is open on mobile) */}
            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 sm:px-4 pt-2.5 pb-6 space-y-2.5">
              {children}
              {footer && compactTyping && (
                <div className="pt-2 pb-4">{footer}</div>
              )}
            </div>

            {/* Pinned Bottom Footer (opaque crisp white with clean z-index) */}
            {footer && !compactTyping && (
              <div className="relative z-20 shrink-0 bg-white px-3 sm:px-4 py-2.5 border-t border-slate-200/90 pb-[max(12px,env(safe-area-inset-bottom))]">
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
