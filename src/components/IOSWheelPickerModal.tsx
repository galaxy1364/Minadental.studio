import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Search, X } from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { triggerHaptic } from '../utils/haptics';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';

export interface IOSWheelOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  category?: string;
}

interface IOSWheelPickerModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  options: IOSWheelOption[];
  value: string;
  onChange: (value: string) => void;
  accentHex?: string;
  searchable?: boolean;
  categories?: string[];
  confirmLabel?: string;
}

const ITEM_HEIGHT = 48;
const WHEEL_HEIGHT = 240; // 5 visible rows (center row at index 2)
const PADDING_Y = (WHEEL_HEIGHT - ITEM_HEIGHT) / 2; // 96px top & bottom padding

/**
 * iPhone-grade 3D Cylindrical Wheel Drum Picker ("غربیلک آیفونی"):
 * - Finger-glide vertical momentum scrolling with CSS scroll-snap + 3D perspective curve
 * - Pointer drag support for desktop mouse as well as native iOS/Android touch inertia
 * - Optional category chips & quick filter search + 1-tap select on any row
 */
export const IOSWheelPickerModal: React.FC<IOSWheelPickerModalProps> = ({
  open,
  onClose,
  title,
  options,
  value,
  onChange,
  accentHex = '#7C3AED',
  searchable = false,
  categories,
  confirmLabel = 'انتخاب و تأیید',
}) => {
  const [selectedVal, setSelectedVal] = useState(value);
  const [activeCategory, setActiveCategory] = useState<string>('همه');
  const [query, setQuery] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastHapticIdxRef = useRef<number>(-1);
  const dragRef = useRef<{ active: boolean; startY: number; startScrollTop: number; moved: boolean }>({
    active: false,
    startY: 0,
    startScrollTop: 0,
    moved: false,
  });
  const { isMobile, viewportHeight, viewportTop } = useMobileKeyboard();

  const resolvedCategories = useMemo(() => {
    if (categories && categories.length > 0) return ['همه', ...categories];
    const cats = Array.from(new Set(options.map((o) => o.category).filter(Boolean))) as string[];
    return cats.length > 1 ? ['همه', ...cats] : [];
  }, [categories, options]);

  const filteredOptions = useMemo(() => {
    const q = normalizePersianSearch(query);
    return options.filter((o) => {
      if (activeCategory !== 'همه' && o.category !== activeCategory) return false;
      if (!q) return true;
      return (
        matchesPersianSearch(o.label, q) ||
        matchesPersianSearch(o.subtitle, q) ||
        matchesPersianSearch(o.category, q)
      );
    });
  }, [options, activeCategory, query]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setSelectedVal(value);
    setActiveCategory('همه');
    setQuery('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, value]);

  const activeIndex = useMemo(() => {
    const idx = filteredOptions.findIndex((o) => o.value === selectedVal);
    return idx >= 0 ? idx : 0;
  }, [filteredOptions, selectedVal]);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (!el) return;
    const targetTop = Math.max(0, activeIndex) * ITEM_HEIGHT;
    lastHapticIdxRef.current = activeIndex;
    requestAnimationFrame(() => {
      el.scrollTo({ top: targetTop, behavior: 'auto' });
    });
  }, [open, activeCategory, query]);

  const handleWheelScroll = () => {
    const el = scrollRef.current;
    if (!el || filteredOptions.length === 0) return;
    const idx = Math.max(
      0,
      Math.min(filteredOptions.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT))
    );
    if (idx !== lastHapticIdxRef.current) {
      lastHapticIdxRef.current = idx;
      triggerHaptic('selection');
      const opt = filteredOptions[idx];
      if (opt && opt.value !== selectedVal) {
        setSelectedVal(opt.value);
      }
    }
  };

  const scrollToRow = (idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(filteredOptions.length - 1, idx));
    const opt = filteredOptions[clamped];
    if (opt) setSelectedVal(opt.value);
    lastHapticIdxRef.current = clamped;
    triggerHaptic('selection');
    el.scrollTo({ top: clamped * ITEM_HEIGHT, behavior: 'smooth' });
  };

  const modalNode = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed z-[85] flex items-end sm:items-center justify-center p-2 sm:p-4 sm:inset-0"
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
            className="absolute inset-0 bg-slate-950/55"
          />

          <motion.div
            initial={{ opacity: 0, y: 42, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="relative z-10 w-full max-w-md rounded-[28px] bg-white dark:bg-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.34)] border border-slate-200/80 dark:border-slate-700/80 overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 pt-3 pb-2.5 border-b border-slate-100 dark:border-slate-800 space-y-2">
              <div className="mx-auto w-10 h-1 rounded-full bg-slate-300/80 dark:bg-slate-700 sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">{title}</h3>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {searchable && (
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="جستجو..."
                    className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 py-2 pr-8.5 pl-3 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-300 dark:focus:ring-slate-600"
                  />
                </div>
              )}

              {resolvedCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ios-momentum-scroll pb-0.5">
                  {resolvedCategories.map((cat) => {
                    const active = activeCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setActiveCategory(cat);
                        }}
                        style={active ? { backgroundColor: accentHex } : undefined}
                        className={`px-3 py-1 rounded-full text-[11px] font-black whitespace-nowrap shrink-0 transition ${
                          active ? 'text-white shadow-xs' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3D Cylindrical Wheel Drum */}
            <div className="relative bg-gradient-to-b from-slate-100/75 via-white to-slate-100/75 dark:from-slate-950/80 dark:via-slate-900 dark:to-slate-950/80 select-none">
              {/* Top & Bottom Fade Masks */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white via-white/80 dark:from-slate-900 dark:via-slate-900/80 to-transparent z-10" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white via-white/80 dark:from-slate-900 dark:via-slate-900/80 to-transparent z-10" />

              {/* iPhone Center Selection Highlight Lens */}
              <div
                className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 h-[48px] rounded-2xl border z-10 shadow-xs"
                style={{
                  backgroundColor: `${accentHex}14`,
                  borderColor: `${accentHex}38`,
                }}
              />

              {filteredOptions.length === 0 ? (
                <div className="h-[240px] flex items-center justify-center text-xs font-bold text-slate-500 dark:text-slate-400">
                  موردی یافت نشد
                </div>
              ) : (
                <div
                  ref={scrollRef}
                  onScroll={handleWheelScroll}
                  onPointerDown={(e) => {
                    if (e.pointerType === 'touch') return; // let native iOS/Android inertial scroll shine
                    const el = scrollRef.current;
                    if (!el) return;
                    dragRef.current = {
                      active: true,
                      startY: e.clientY,
                      startScrollTop: el.scrollTop,
                      moved: false,
                    };
                  }}
                  onPointerMove={(e) => {
                    if (!dragRef.current.active || !scrollRef.current) return;
                    const dy = e.clientY - dragRef.current.startY;
                    if (Math.abs(dy) > 4) dragRef.current.moved = true;
                    scrollRef.current.scrollTop = dragRef.current.startScrollTop - dy;
                  }}
                  onPointerUp={() => {
                    dragRef.current.active = false;
                  }}
                  onPointerLeave={() => {
                    dragRef.current.active = false;
                  }}
                  style={{
                    height: `${WHEEL_HEIGHT}px`,
                    paddingTop: `${PADDING_Y}px`,
                    paddingBottom: `${PADDING_Y}px`,
                    scrollSnapType: 'y mandatory',
                    perspective: '700px',
                  }}
                  className="overflow-y-auto no-scrollbar ios-momentum-scroll relative z-20 cursor-grab active:cursor-grabbing"
                >
                  {filteredOptions.map((opt, idx) => {
                    const dist = idx - activeIndex;
                    const absDist = Math.abs(dist);
                    const isCenter = dist === 0;
                    const rotateX = Math.max(-48, Math.min(48, dist * -18));
                    const scale = isCenter ? 1.03 : absDist === 1 ? 0.94 : 0.86;
                    const opacity = isCenter ? 1 : absDist === 1 ? 0.65 : 0.35;

                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          if (dragRef.current.moved) return;
                          if (isCenter) {
                            triggerHaptic('medium');
                            onChange(opt.value);
                            onClose();
                          } else {
                            scrollToRow(idx);
                          }
                        }}
                        style={{
                          height: `${ITEM_HEIGHT}px`,
                          scrollSnapAlign: 'center',
                          transform: `rotateX(${rotateX}deg) scale(${scale})`,
                          opacity,
                        }}
                        className="w-full px-5 flex items-center justify-between gap-2 text-right transition-transform duration-150"
                      >
                        <div className="min-w-0 flex-1">
                          <span
                            className={`block truncate ${
                              isCenter
                                ? 'text-sm font-black text-slate-950 dark:text-slate-100'
                                : 'text-xs font-bold text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {opt.label}
                          </span>
                          {opt.subtitle && isCenter && (
                            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                              {opt.subtitle}
                            </span>
                          )}
                        </div>
                        {opt.badge && (
                          <span
                            className="text-xs font-black tabular-nums shrink-0"
                            style={{ color: isCenter ? accentHex : '#64748B' }}
                          >
                            {opt.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="p-3 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={filteredOptions.length === 0}
                onClick={() => {
                  const chosen = filteredOptions[activeIndex]?.value ?? selectedVal;
                  if (chosen) {
                    triggerHaptic('medium');
                    onChange(chosen);
                  }
                  onClose();
                }}
                style={{ backgroundColor: accentHex }}
                className="flex-1 py-2.5 rounded-2xl text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{confirmLabel}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
