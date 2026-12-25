import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Plus, Search, X } from 'lucide-react';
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

const PICKER_Z_CLASS: Record<0 | 1 | 2 | 3, string> = {
  0: 'z-[80]',
  1: 'z-[100]',
  2: 'z-[120]',
  3: 'z-[140]',
};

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
  /** Safe stacking above GlassBottomSheet (0=z-55, 1=z-75, 2=z-95). Defaults to 2 (z-120). */
  stackLevel?: 0 | 1 | 2 | 3;
}

const BADGE_CLASSES: Record<NonNullable<RadioPickerOption['badgeTone']>, string> = {
  blue: 'bg-blue-50 text-[#0066FF] border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/30',
  emerald:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30',
  rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/30',
  amber:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/30',
  slate:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-200 dark:border-white/15',
};

/**
 * Clean tap-to-select iOS 27 Radio List Modal:
 * - Renders cleanly above any stacked GlassBottomSheet (default z-[120])
 * - Solid GPU-safe scrim (no backdrop-blur jitter on Android Chrome)
 * - Full light/dark mode contrast, optional search, segmented tabs, and quick action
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
  stackLevel = 2,
}) => {
  const [query, setQuery] = useState('');
  const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useMobileKeyboard();

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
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

  const useViewportBox = isMobile && isKeyboardOpen && viewportHeight > 0;
  const zClass = PICKER_Z_CLASS[stackLevel] ?? PICKER_Z_CLASS[2];

  const modalNode = (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed ${zClass} flex items-end sm:items-center justify-center p-2.5 sm:p-4 inset-0`}
          style={
            useViewportBox
              ? {
                  top: `${viewportTop}px`,
                  height: `${viewportHeight}px`,
                  bottom: 'auto',
                  left: 0,
                  right: 0,
                }
              : undefined
          }
          data-no-swipe="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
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
            className="absolute inset-0 bg-slate-950/60"
          />

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.85 }}
            className="relative z-10 w-full max-w-md max-h-[82%] bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/10 rounded-[26px] shadow-[0_24px_60px_rgba(0,0,0,0.42)] flex flex-col overflow-hidden"
          >
            {/* Optional Search + Tabs + Quick Action Header */}
            <div className="shrink-0 px-4 pt-3.5 pb-2.5 border-b border-slate-200/80 dark:border-white/10 space-y-2.5 bg-white dark:bg-[#1C1C1E]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-black text-slate-900 dark:text-slate-100 truncate">
                  {title}
                </h3>
                <div className="flex items-center gap-1.5 shrink-0">
                  {actionLabel && onActionClick && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onActionClick();
                      }}
                      className="h-8 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-[#0066FF] dark:text-blue-300 text-xs font-black flex items-center gap-1 transition"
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
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {tabs && tabs.length > 0 && onTabChange && (
                <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-white/10 p-1 rounded-xl">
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
                            ? 'bg-white dark:bg-[#2C2C2E] text-slate-900 dark:text-slate-100 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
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
                    className="w-full rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 pr-9 pl-8 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-white/10 focus:border-[#0066FF]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="پاک کردن جستجو"
                      className="w-6 h-6 rounded-full bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300 flex items-center justify-center absolute left-2"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Clean Divided Radio Rows */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-200/80 dark:divide-white/10">
              {filtered.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2.5">
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {emptyText}
                  </p>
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
                      className={`w-full text-right px-5 py-3.5 flex items-center justify-between gap-3 transition active:bg-slate-100 dark:active:bg-white/10 ${
                        selected
                          ? 'bg-blue-50/55 dark:bg-blue-500/12'
                          : 'bg-white dark:bg-[#1C1C1E] hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[14px] truncate ${
                              selected
                                ? 'font-black text-slate-950 dark:text-white'
                                : 'font-bold text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span
                              className={`text-[11px] font-black px-2 py-0.5 rounded-lg border shrink-0 tabular-nums ${
                                BADGE_CLASSES[opt.badgeTone || 'slate']
                              }`}
                            >
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                            {opt.subtitle}
                          </p>
                        )}
                      </div>

                      {/* Crisp iOS Radio Circle */}
                      <span
                        className={`w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                          selected ? '' : 'border-slate-400 dark:border-slate-500'
                        }`}
                        style={selected ? { borderColor: accentHex } : undefined}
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

export interface RadioSelectFieldProps {
  title: string;
  value: string;
  options: RadioPickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  accentHex?: string;
  className?: string;
  emptyText?: string;
  stackLevel?: 0 | 1 | 2 | 3;
}

/**
 * Drop-in iOS 27 replacement for native `<select>` controls on mobile & desktop.
 * Eliminates harsh Android Chrome native radio-popup sheets while preserving clean layout height.
 */
export const RadioSelectField: React.FC<RadioSelectFieldProps> = ({
  title,
  value,
  options,
  onChange,
  placeholder = '— انتخاب کنید —',
  searchable,
  searchPlaceholder = 'جستجو...',
  disabled = false,
  accentHex = '#0066FF',
  className = 'w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100',
  emptyText,
  stackLevel = 2,
}) => {
  const [open, setOpen] = useState(false);
  const selectedOpt = options.find((o) => o.value === value);
  const displayText = selectedOpt ? selectedOpt.label : value ? value : placeholder;
  const isPlaceholder = !selectedOpt && !value;
  const autoSearch = searchable ?? options.length >= 8;

  return (
    <>
      <button
        type="button"
        data-no-auto-advance="true"
        disabled={disabled}
        onClick={() => {
          triggerHaptic('selection');
          setOpen(true);
        }}
        className={`${className} flex items-center justify-between gap-2 text-right transition hover:border-slate-300 dark:hover:border-white/20 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            isPlaceholder ? 'text-slate-400 dark:text-slate-500 font-semibold' : ''
          }`}
        >
          {displayText}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
      </button>

      <RadioListPickerModal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        value={value}
        options={options}
        onSelect={onChange}
        searchable={autoSearch}
        searchPlaceholder={searchPlaceholder}
        emptyText={emptyText}
        accentHex={accentHex}
        stackLevel={stackLevel}
      />
    </>
  );
};
