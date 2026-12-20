import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Search, X } from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { triggerHaptic } from '../utils/haptics';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';

export interface RadioPickerOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'blue' | 'emerald' | 'rose' | 'amber' | 'slate';
}

export interface RadioPickerTab {
  id: string;
  label: string;
}

interface RadioListPickerModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  value: string;
  options: RadioPickerOption[];
  onSelect: (value: string) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  tabs?: RadioPickerTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  actionLabel?: string;
  onActionClick?: () => void;
  emptyText?: string;
  accentHex?: string;
}

const BADGE_CLASSES: Record<NonNullable<RadioPickerOption['badgeTone']>, string> = {
  blue: 'bg-blue-50 text-[#0066FF] border-blue-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

/**
 * Clean tap-to-select Radio List Modal (Android/iOS native-feel selector):
 * - Full clarity radio rows with clean dividers
 * - Optional quick search + segmented tabs + top primary action (e.g. + بیمار جدید)
 * - Portaled to document.body and bounded by visualViewport on mobile
 */
export const RadioListPickerModal: React.FC<RadioListPickerModalProps> = ({
  open,
  onClose,
  title,
  value,
  options,
  onSelect,
  searchable = false,
  searchPlaceholder = 'جستجو...',
  tabs,
  activeTab,
  onTabChange,
  actionLabel,
  onActionClick,
  emptyText = 'موردی یافت نشد',
  accentHex = '#0066FF',
}) => {
  const [query, setQuery] = useState('');
  const { isMobile, viewportHeight, viewportTop } = useMobileKeyboard();

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const filtered = useMemo(() => {
    const q = normalizePersianSearch(query);
    if (!q) return options;
    return options.filter(
      (opt) =>
        matchesPersianSearch(opt.label, q) ||
        matchesPersianSearch(opt.subtitle, q) ||
        matchesPersianSearch(opt.badge, q)
    );
  }, [options, query]);

  const modalNode = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed z-[75] flex items-center justify-center p-3 sm:p-4 sm:inset-0"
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
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 430, damping: 32 }}
            className="relative z-10 w-full max-w-md max-h-[88%] bg-white rounded-[24px] shadow-[0_24px_60px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden"
          >
            {/* Optional Search + Tabs + Quick Action Header */}
            <div className="shrink-0 px-4 pt-3.5 pb-2.5 border-b border-slate-200/80 space-y-2.5 bg-white">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-black text-slate-900 truncate">{title}</h3>
                <div className="flex items-center gap-1.5 shrink-0">
                  {actionLabel && onActionClick && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onActionClick();
                      }}
                      className="h-8 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0066FF] text-xs font-black flex items-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{actionLabel}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onClose();
                    }}
                    aria-label="بستن"
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {tabs && tabs.length > 0 && onTabChange && (
                <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                  {tabs.map((tab) => {
                    const active = tab.id === activeTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          onTabChange(tab.id);
                        }}
                        className={`py-1.5 rounded-lg text-xs font-black transition ${
                          active
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {searchable && (
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 pr-9 pl-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-[#0066FF]"
                  />
                </div>
              )}
            </div>

            {/* Clean Divided Radio Rows */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-200/80">
              {filtered.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2.5">
                  <p className="text-xs font-bold text-slate-500">{emptyText}</p>
                  {actionLabel && onActionClick && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onActionClick();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#0066FF] text-white text-xs font-black inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{actionLabel}</span>
                    </button>
                  )}
                </div>
              ) : (
                filtered.map((opt) => {
                  const selected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onSelect(opt.value);
                        onClose();
                      }}
                      className={`w-full text-right px-5 py-3.5 flex items-center justify-between gap-3 transition active:bg-slate-100 ${
                        selected ? 'bg-blue-50/45' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[15px] truncate ${
                              selected ? 'font-black text-slate-950' : 'font-bold text-slate-800'
                            }`}
                          >
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-lg border shrink-0 tabular-nums ${
                                BADGE_CLASSES[opt.badgeTone || 'slate']
                              }`}
                            >
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="text-[11px] font-semibold text-slate-500 truncate mt-0.5 tabular-nums">
                            {opt.subtitle}
                          </p>
                        )}
                      </div>

                      {/* Crisp Native Radio Circle */}
                      <span
                        className="w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center shrink-0 transition"
                        style={{
                          borderColor: selected ? accentHex : '#64748B',
                        }}
                      >
                        {selected && (
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: accentHex }}
                          />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
