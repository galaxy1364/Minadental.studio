import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface GlassBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  accentHex?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Standardized frosted bottom-sheet modal matching the reference visual architecture:
 * - Curved top module-color accent stripe (`border-t-4`)
 * - Solid non-overlapping sticky header (drag handle, colored icon square + title on right, circular X on left)
 * - Clean scrollable body and optional pinned action footer
 */
export const GlassBottomSheet: React.FC<GlassBottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  accentHex = '#10B981',
  icon,
  maxWidthClass = 'max-w-lg',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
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
            initial={{ opacity: 0, y: 48, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32, mass: 0.85 }}
            className={`relative z-10 w-full ${maxWidthClass} max-h-[92vh] rounded-t-[28px] sm:rounded-[28px] bg-[#E8EDF2] shadow-[0_24px_60px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden`}
            style={{ borderTop: `4px solid ${accentHex}` }}
          >
            {/* Solid Non-Overlapping Header */}
            <div className="shrink-0 bg-white/98 backdrop-blur-xl px-4 pt-2.5 pb-3 border-b border-slate-200/80">
              <div className="mx-auto w-11 h-1 rounded-full bg-slate-300/90 mb-2.5" />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {icon && (
                    <div
                      className="w-11 h-11 rounded-[15px] text-white flex items-center justify-center shrink-0 shadow-md"
                      style={{
                        backgroundColor: accentHex,
                        boxShadow: `0 6px 16px ${accentHex}44`,
                      }}
                    >
                      {icon}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-base font-black text-slate-900 truncate">{title}</h2>
                    {subtitle && (
                      <p className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onClose();
                  }}
                  aria-label="بستن"
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 transition"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-2.5 sm:px-4 py-3 space-y-2.5">
              {children}
            </div>

            {/* Optional Pinned Footer */}
            {footer && (
              <div className="shrink-0 bg-white/95 backdrop-blur-xl px-2.5 sm:px-4 py-2.5 border-t border-slate-200/80 pb-[max(12px,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
