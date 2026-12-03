import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlarmClock,
  ArrowRight,
  BadgeDollarSign,
  Bot,
  CalendarDays,
  FileText,
  FlaskConical,
  Megaphone,
  MessageSquare,
  Package,
  Search,
  Settings,
  Sparkles,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { ModuleTheme } from '../theme/moduleThemes';
import { ModuleId } from '../types/clinic';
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

const MODULE_ICONS: Record<ModuleId, React.ReactNode> = {
  dashboard: <Activity className="w-5 h-5" />,
  appointments: <CalendarDays className="w-5 h-5" />,
  patients: <Users className="w-5 h-5" />,
  treatments: <Stethoscope className="w-5 h-5" />,
  lab: <FlaskConical className="w-5 h-5" />,
  implant: <Sparkles className="w-5 h-5" />,
  finance: <BadgeDollarSign className="w-5 h-5" />,
  calendar: <CalendarDays className="w-5 h-5" />,
  reminders: <AlarmClock className="w-5 h-5" />,
  inventory: <Package className="w-5 h-5" />,
  messages: <MessageSquare className="w-5 h-5" />,
  marketing: <Megaphone className="w-5 h-5" />,
  ai: <Bot className="w-5 h-5" />,
  settings: <Settings className="w-5 h-5" />,
  more: <FileText className="w-5 h-5" />,
};

/**
 * Frosted-glass module header card over the deep ocean-navy canvas:
 * - Colored square module icon + crisp title/subtitle on right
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
  headerAction,
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const chipGroupId = useId();

  return (
    <div className="relative min-h-[calc(100vh-64px)] pb-28 px-1.5 sm:px-3 pt-2">
      <div className="max-w-6xl mx-auto space-y-2.5">
        {/* Clean Edge-to-Edge Frosted Module Header Card */}
        <section className="glass-surface rounded-[22px] p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-[16px] text-white flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: theme.primaryHex,
                  boxShadow: `0 6px 18px ${theme.primaryHex}44`,
                }}
              >
                {MODULE_ICONS[theme.id]}
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-black text-slate-900 truncate leading-tight">
                  {theme.title}
                </h1>
                <p className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                  {theme.subtitle}
                </p>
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
                    className="w-full rounded-2xl bg-white py-2.5 pr-10 pl-4 text-sm font-semibold text-slate-800 border border-slate-200/80 focus:outline-none focus:border-slate-400"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Segmented Horizontal Tab Track */}
          {chips.length > 0 && (
            <div className="overflow-x-auto no-scrollbar rounded-[18px] bg-slate-200/75 p-1">
              <div className="flex items-center gap-1 w-max min-w-full">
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
                      className={`relative flex-1 px-3.5 py-2 rounded-[14px] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors min-h-[38px] flex items-center justify-center gap-1.5 ${
                        isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={`active-chip-${chipGroupId}`}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-[14px] bg-white shadow-sm"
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
                          className={`relative z-10 text-[10.5px] font-black tabular-nums px-1.5 py-0.5 rounded-full ${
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
