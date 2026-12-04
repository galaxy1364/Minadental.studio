import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Search, X } from 'lucide-react';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';
import { ClinicModuleIcon } from './ClinicModuleIcons';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';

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
  onBack?: () => void;
  showBack?: boolean;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Frosted-glass module header card:
 * - Unified module icon + crisp title/subtitle on right
 * - Action button + expandable search on left
 * - Clean segmented tab switcher pill track inside the header card
 */
export const ModulePageShell: React.FC<ModulePageShellProps> = ({
  theme,
  chips,
  activeChip,
  onSelectChip,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'جستجو...',
  onBack,
  showBack = false,
  headerAction,
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const chipGroupId = useId();
  const { isKeyboardOpen } = useMobileKeyboard();

  return (
    <div
      className={`relative px-1.5 sm:px-3 pt-1 ${
        isKeyboardOpen ? 'min-h-0 pb-4' : 'min-h-[calc(100dvh-56px)] pb-20'
      }`}
    >
      <div className="max-w-6xl mx-auto space-y-2">
        {/* Clean Edge-to-Edge Frosted Module Header Card */}
        <section
          className={`glass-surface rounded-[20px] ${
            isKeyboardOpen ? 'p-2 space-y-1.5' : 'p-2.5 sm:p-3 space-y-2'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`${
                  isKeyboardOpen ? 'w-8.5 h-8.5 rounded-[11px]' : 'w-9.5 h-9.5 rounded-[13px]'
                } text-white flex items-center justify-center shrink-0 transition-all`}
                style={{
                  backgroundColor: theme.primaryHex,
                  boxShadow: `0 5px 14px ${theme.primaryHex}40`,
                }}
              >
                <ClinicModuleIcon moduleId={theme.id} className={isKeyboardOpen ? 'w-4 h-4' : 'w-4.5 h-4.5'} />
              </div>
              <div className="min-w-0">
                <h1 className="text-[15px] sm:text-base font-black text-slate-900 truncate leading-tight">
                  {theme.title}
                </h1>
                {!isKeyboardOpen && (
                  <p className="text-[10.5px] font-bold text-slate-500 truncate">
                    {theme.subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {headerAction}
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  triggerHaptic('selection');
                  setSearchOpen((prev) => {
                    if (prev) onSearchChange('');
                    return !prev;
                  });
                }}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
                  searchOpen
                    ? 'bg-slate-900 text-white'
                    : 'bg-white/90 text-slate-700 border border-slate-200/80 hover:bg-white'
                }`}
                aria-label="جستجو"
              >
                {searchOpen ? <X className="w-4.5 h-4.5" /> : <Search className="w-4.5 h-4.5" />}
              </motion.button>
              {showBack && onBack && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => {
                    triggerHaptic('light');
                    onBack();
                  }}
                  className="w-10 h-10 rounded-full bg-white/90 text-slate-700 border border-slate-200/80 hover:bg-white flex items-center justify-center"
                  aria-label="بازگشت"
                >
                  <ArrowRight className="w-4.5 h-4.5" />
                </motion.button>
              )}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-2xl bg-white py-2 pr-9.5 pl-4 text-xs sm:text-sm font-semibold text-slate-800 border border-slate-200/80 focus:outline-none focus:border-slate-400"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Segmented Horizontal Tab Track */}
          {chips.length > 0 && (
            <div className="overflow-x-auto no-scrollbar rounded-[15px] bg-slate-200/75 p-0.5">
              <div className="flex items-center gap-0.5 w-max min-w-full">
                {chips.map((chip) => {
                  const isActive = chip.id === activeChip;
                  return (
                    <motion.button
                      key={chip.id}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        triggerHaptic('selection');
                        onSelectChip(chip.id);
                      }}
                      className={`relative flex-1 px-3 py-1.5 rounded-[12px] text-[11.5px] font-extrabold whitespace-nowrap shrink-0 transition-colors min-h-[33px] flex items-center justify-center gap-1.5 ${
                        isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={`active-chip-${chipGroupId}`}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-[12px] bg-white shadow-sm"
                        />
                      )}
                      <span
                        className="relative z-10"
                        style={isActive ? { color: theme.primaryHex } : undefined}
                      >
                        {chip.label}
                      </span>
                      {chip.count !== undefined && (
                        <span
                          className={`relative z-10 text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-full ${
                            isActive
                              ? 'text-white'
                              : 'bg-slate-300/60 text-slate-600'
                          }`}
                          style={isActive ? { backgroundColor: theme.primaryHex } : undefined}
                        >
                          {toPersianDigits(chip.count)}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Main Module Content */}
        <motion.div
          key={activeChip}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </motion.div>
      </div>
    </div>
  );
};
