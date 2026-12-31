import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

export interface IOS27ChipItem {
  id: string;
  label: string;
  count?: number;
  icon: React.ReactNode;
  color: string;
}

interface IOS27ChipBarProps {
  items: IOS27ChipItem[];
  activeId: string;
  onSelect: (id: string) => void;
  size?: 'sm' | 'md';
  stretch?: boolean;
  className?: string;
  layoutNamespace?: string;
}

/**
 * Global Unified iOS 27 Liquid Glass Chip Bar (60fps Hardware-Accelerated on Note 8 & iPhone):
 * - Every chip displays its own unique non-repeating accent color & always-colored icon
 * - Live Persian numeric badge on every countable chip (vivid when > 0, softly tinted when 0)
 * - Soft dynamic edge fade mask + desktop scroll arrows when horizontally scrollable
 */
export const IOS27ChipBar: React.FC<IOS27ChipBarProps> = ({
  items,
  activeId,
  onSelect,
  size = 'md',
  stretch = false,
  className = '',
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  const checkOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setHasOverflow(el.scrollWidth - el.clientWidth > 6);
  }, []);

  useEffect(() => {
    checkOverflow();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(checkOverflow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [checkOverflow, items.length]);

  useEffect(() => {
    const btn = activeBtnRef.current;
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeId]);

  const scrollByStep = useCallback((direction: 'prev' | 'next') => {
    const el = scrollRef.current;
    if (!el) return;
    const i=items.findIndex(chip=>chip.id===activeId);
    const target=items[i+(direction==='next'?1:-1)];
    if (target) { triggerHaptic('selection'); onSelect(target.id); }
  }, [items,activeId,onSelect]);

  if (items.length === 0) return null;

  const isSmall = size === 'sm';

  return (
    <div className={`md-tabs relative rounded-[17px] ios27-chip-track p-1 flex items-center gap-1 ${className}`}>
      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollByStep('prev')}
          disabled={items[0]?.id===activeId} aria-label="تب قبلی"
          className="flex w-7 h-8 rounded-full bg-white/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-200 items-center justify-center shrink-0 hover:bg-white dark:hover:bg-slate-700 shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
      {hasOverflow && <span className="md-active-label" aria-live="polite">{items.find(t=>t.id===activeId)?.label}</span>}
      <div
        ref={scrollRef}
        onScroll={checkOverflow}
        className={`flex-1 min-w-0 overflow-x-auto no-scrollbar ios-momentum-scroll rounded-[13px] ${
          hasOverflow ? 'md-chip-scroll' : ''
        }`}
      >
        <div
          role="tablist"
          aria-orientation="horizontal"
          className={`flex items-center gap-1 w-max ${stretch ? 'min-w-full' : ''}`}
        >
          {items.map((chip) => {
            const isActive = chip.id === activeId;
            const hasCount = (chip.count ?? 0) > 0;
            const isPositive = (chip.count ?? 0) > 0;

            return (
              <button
                key={chip.id}
                ref={isActive ? activeBtnRef : undefined}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  triggerHaptic('selection');
                  onSelect(chip.id);
                }}
                style={
                  isActive
                    ? {
                        boxShadow: `0 2px 10px ${chip.color}24, 0 1px 2px rgba(15,23,42,0.06)`,
                        borderColor: `${chip.color}42`,
                      }
                    : {
                        borderColor: 'transparent',
                      }
                }
                className={`relative border ${stretch ? 'flex-1' : ''} ${
                  isSmall
                    ? 'px-2.5 py-1.5 rounded-[12px] text-[11px] min-h-[32px]'
                    : 'px-3 py-1.5 rounded-[13px] text-[11.5px] min-h-[36px]'
                } font-extrabold whitespace-nowrap shrink-0 transition-transform duration-100 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-inset flex items-center justify-center gap-1.5 ${
                  isActive
                    ? 'ios27-active-pill text-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="relative z-10 flex items-center justify-center shrink-0"
                  style={{ color: chip.color }}
                >
                  {chip.icon}
                </span>

                <span
                  className="relative z-10"
                  style={isActive ? { color: chip.color } : undefined}
                >
                  {chip.label}
                </span>

                {hasCount && (
                  <span
                    className={`relative z-10 ${
                      isSmall
                        ? 'text-[11px] min-w-[19px] h-[19px] px-1'
                        : 'text-[11px] min-w-[21px] h-[21px] px-1.5'
                    } font-black tabular-nums rounded-full flex items-center justify-center`}
                    style={{
                      backgroundColor: isActive
                        ? isPositive
                          ? chip.color
                          : `${chip.color}1E`
                        : isPositive
                        ? `${chip.color}1D`
                        : `${chip.color}12`,
                      color: isActive
                        ? isPositive
                          ? '#FFFFFF'
                          : chip.color
                        : isPositive
                        ? chip.color
                        : `${chip.color}B8`,
                    }}
                  >
                    {toPersianDigits(chip.count!)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollByStep('next')}
          disabled={items[items.length-1]?.id===activeId} data-testid="module-next" aria-label="تب بعدی"
          className="flex w-7 h-8 rounded-full bg-white/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-200 items-center justify-center shrink-0 hover:bg-white dark:hover:bg-slate-700 shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
