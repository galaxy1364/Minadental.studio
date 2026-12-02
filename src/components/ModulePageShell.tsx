import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Search, X } from 'lucide-react';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

export interface ModuleChip {
  id: string;
  label: string;
  count?: number;
}

interface ModulePageShellProps {
  theme: ModuleTheme;
  chips: ModuleChip[];
  activeChip: string;
  onSelectChip: (chipId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder?: string;
  onBack: () => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * QBank Screenshot 1 inner-page skeleton:
 * - Colored module-specific curved top header with back button, title & expandable search
 * - Rounded-top sheet (`rounded-t-[28px] -mt-4`) housing horizontal scrollable chip bar & content
 */
export const ModulePageShell: React.FC<ModulePageShellProps> = ({
  theme,
  chips,
  activeChip,
  onSelectChip,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'جستجو در این بخش...',
  onBack,
  headerAction,
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const chipGroupId = useId();

  return (
    <div className="relative min-h-[calc(100vh-52px)] pb-28">
      {/* Top Colored Module Header Band (Unique Gemini-like gradient per module) */}
      <div
        className="px-3 sm:px-5 pt-3 pb-7"
        style={{
          background: `radial-gradient(circle at 12% 15%, ${theme.blobAHex}88 0%, transparent 52%), radial-gradient(circle at 88% 85%, ${theme.blobBHex}88 0%, transparent 52%), linear-gradient(135deg, ${theme.primaryHex} 0%, ${theme.textDarkHex} 100%)`,
        }}
      >
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9, y: 2 }}
                onClick={() => {
                  triggerHaptic('light');
                  onBack();
                }}
                className="w-9.5 h-9.5 rounded-full bg-white/18 text-white border border-white/20 flex items-center justify-center shrink-0"
                aria-label="بازگشت"
              >
                <ArrowRight className="w-4.5 h-4.5" />
              </motion.button>
              <h1 className="text-base sm:text-lg font-black text-white truncate">
                {theme.title}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerAction}
              <motion.button
                type="button"
                whileTap={{ scale: 0.9, y: 2 }}
                onClick={() => {
                  triggerHaptic('selection');
                  setSearchOpen((prev) => {
                    if (prev) onSearchChange('');
                    return !prev;
                  });
                }}
                className="w-9.5 h-9.5 rounded-full bg-white/18 text-white border border-white/20 flex items-center justify-center"
                aria-label="جستجو"
              >
                {searchOpen ? <X className="w-4.5 h-4.5" /> : <Search className="w-4.5 h-4.5" />}
              </motion.button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0, y: -4 }}
                animate={{ height: 'auto', opacity: 1, y: 0 }}
                exit={{ height: 0, opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="relative flex items-center mt-3">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-2xl bg-white py-2.5 pr-10 pl-4 text-sm text-slate-800 shadow-sm focus:outline-none"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* QBank Rounded-Top Sheet (Screenshot 1) */}
      <div className="relative z-10 -mt-4 rounded-t-[28px] bg-[#F6F5FB] pt-3.5">
        <div className="max-w-5xl mx-auto">
          {/* Horizontal Scrollable Chip Strip */}
          <div className="px-3 sm:px-4 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 w-max pb-1">
              {chips.map((chip) => {
                const isActive = chip.id === activeChip;
                return (
                  <motion.button
                    key={chip.id}
                    type="button"
                    whileTap={{ scale: 0.95, y: 1 }}
                    onClick={() => {
                      triggerHaptic('selection');
                      onSelectChip(chip.id);
                    }}
                    className={`relative px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors min-h-[36px] flex items-center gap-1.5 ${
                      isActive
                        ? 'text-white shadow-sm'
                        : 'bg-white text-slate-700 border border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={`active-chip-${chipGroupId}`}
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                        className="absolute inset-0 rounded-xl"
                        style={{ backgroundColor: theme.primaryHex }}
                      />
                    )}
                    <span className="relative z-10">{chip.label}</span>
                    {chip.count !== undefined && (
                      <span
                        className={`relative z-10 text-[11px] tabular-nums ${
                          isActive ? 'text-white/90' : 'text-slate-500'
                        }`}
                      >
                        · {toPersianDigits(chip.count)}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Instant Non-Blocking Content */}
          <motion.div
            key={activeChip}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="px-2.5 sm:px-4 pt-3"
          >
            {children}
          </motion.div>
        </div>
      </div>
    </div>
  );
};
