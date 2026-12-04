import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Archive,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  DatabaseBackup,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  History,
  ListChecks,
  Megaphone,
  MessageSquareText,
  Package,
  Percent,
  ScrollText,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Type,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';
import { ClinicModuleIcon } from './ClinicModuleIcons';

export interface ModuleChip {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  color?: string;
}

interface ChipVisualPreset {
  icon: React.ReactNode;
  color: string;
}

function getDefaultChipVisual(chipId: string, fallbackHex: string): ChipVisualPreset {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (chipId) {
    case 'list':
      return { icon: <Users className={cls} />, color: '#10B981' };
    case 'palmer':
      return { icon: <Activity className={cls} />, color: '#E11D48' };
    case 'timeline':
      return { icon: <History className={cls} />, color: '#0284C7' };
    case 'archive':
      return { icon: <Archive className={cls} />, color: '#64748B' };
    case 'records':
      return { icon: <Stethoscope className={cls} />, color: '#8B5CF6' };
    case 'catalog':
    case 'services':
      return { icon: <ListChecks className={cls} />, color: '#0D9488' };
    case 'overview':
      return { icon: <Wallet className={cls} />, color: '#16A34A' };
    case 'installments':
      return { icon: <CreditCard className={cls} />, color: '#2563EB' };
    case 'checks':
      return { icon: <ScrollText className={cls} />, color: '#D97706' };
    case 'guarantee':
      return { icon: <ShieldCheck className={cls} />, color: '#7C3AED' };
    case 'debtors':
      return { icon: <AlertTriangle className={cls} />, color: '#E11D48' };
    case 'shares':
      return { icon: <Percent className={cls} />, color: '#0891B2' };
    case 'today':
    case 'day':
    case 'month':
    case 'calendar':
      return { icon: <Calendar className={cls} />, color: '#0284C7' };
    case 'upcoming':
    case 'waitlist':
      return { icon: <Clock className={cls} />, color: '#F59E0B' };
    case 'all':
      return { icon: <FlaskConical className={cls} />, color: fallbackHex };
    case 'sent':
      return { icon: <Send className={cls} />, color: '#0284C7' };
    case 'try_in':
      return { icon: <Clock className={cls} />, color: '#D97706' };
    case 'received':
      return { icon: <CheckCircle2 className={cls} />, color: '#10B981' };
    case 'delivered':
      return { icon: <FileCheck2 className={cls} />, color: '#7C3AED' };
    case 'labs':
      return { icon: <Building2 className={cls} />, color: '#EC4899' };
    case 'active':
    case 'surgery':
    case 'healing':
      return { icon: <Anchor className={cls} />, color: '#06B6D4' };
    case 'stock':
      return { icon: <Package className={cls} />, color: '#0D9488' };
    case 'low':
      return { icon: <AlertTriangle className={cls} />, color: '#E11D48' };
    case 'expiring':
      return { icon: <Clock className={cls} />, color: '#D97706' };
    case 'history':
      return { icon: <MessageSquareText className={cls} />, color: '#F97316' };
    case 'templates':
      return { icon: <FileSpreadsheet className={cls} />, color: '#6366F1' };
    case 'campaigns':
      return { icon: <Megaphone className={cls} />, color: '#EC4899' };
    case 'staff':
      return { icon: <Users className={cls} />, color: '#2563EB' };
    case 'security':
      return { icon: <ShieldCheck className={cls} />, color: '#E11D48' };
    case 'display':
      return { icon: <Type className={cls} />, color: '#7C3AED' };
    case 'backup':
      return { icon: <DatabaseBackup className={cls} />, color: '#0D9488' };
    case 'pwa':
      return { icon: <Smartphone className={cls} />, color: '#0284C7' };
    case 'clinic':
      return { icon: <Building2 className={cls} />, color: '#10B981' };
    case 'reminders':
    case 'alerts':
      return { icon: <Bell className={cls} />, color: '#EF4444' };
    case 'settings':
      return { icon: <Settings className={cls} />, color: '#64748B' };
    default:
      return { icon: <Sparkles className={cls} />, color: fallbackHex };
  }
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
 * Full iOS 27 Liquid Glass Module Header Shell:
 * - Specular glass container with distinct vibrant colored icon + count badge per chip
 * - Smooth spring-physics sliding active pill (`layoutId`) & tactile keyboard-key tap feedback
 * - Expandable animated search bar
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
        {/* iOS 27 Liquid Glass Module Header Card */}
        <section
          className={`glass-surface rounded-[22px] ${
            isKeyboardOpen ? 'p-2 space-y-1.5' : 'p-2.5 sm:p-3 space-y-2'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <motion.div
                whileTap={{ scale: 0.92 }}
                className={`${
                  isKeyboardOpen ? 'w-8.5 h-8.5 rounded-[12px]' : 'w-10 h-10 rounded-[14px]'
                } text-white flex items-center justify-center shrink-0 transition-all`}
                style={{
                  background: `linear-gradient(145deg, ${theme.primaryHex}, ${theme.primaryHex}dd)`,
                  boxShadow: `0 6px 16px ${theme.primaryHex}42, inset 0 1px 0 rgba(255,255,255,0.4)`,
                }}
              >
                <ClinicModuleIcon
                  moduleId={theme.id}
                  className={isKeyboardOpen ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                />
              </motion.div>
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
                whileTap={{ scale: 0.9, y: 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                onClick={() => {
                  triggerHaptic('selection');
                  setSearchOpen((prev) => {
                    if (prev) onSearchChange('');
                    return !prev;
                  });
                }}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
                  searchOpen
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white/95 text-slate-700 border border-slate-200/80 hover:bg-white shadow-xs'
                }`}
                aria-label="جستجو"
              >
                {searchOpen ? <X className="w-4.5 h-4.5" /> : <Search className="w-4.5 h-4.5" />}
              </motion.button>
              {showBack && onBack && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9, y: 1 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                  onClick={() => {
                    triggerHaptic('light');
                    onBack();
                  }}
                  className="w-10 h-10 rounded-full bg-white/95 text-slate-700 border border-slate-200/80 hover:bg-white shadow-xs flex items-center justify-center"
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
                initial={{ height: 0, opacity: 0, scale: 0.98 }}
                animate={{ height: 'auto', opacity: 1, scale: 1 }}
                exit={{ height: 0, opacity: 0, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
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
                    className="w-full rounded-2xl bg-white py-2.5 pr-9.5 pl-4 text-xs sm:text-sm font-semibold text-slate-800 border border-slate-200/80 focus:outline-none focus:border-slate-400 shadow-inner"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* iOS 27 Liquid Glass Horizontal Chip Track with Unique Colored Icons & Live Counts */}
          {chips.length > 0 && (
            <div className="overflow-x-auto no-scrollbar ios-momentum-scroll rounded-[16px] ios27-chip-track p-1">
              <div className="flex items-center gap-1 w-max min-w-full">
                {chips.map((chip) => {
                  const isActive = chip.id === activeChip;
                  const preset = getDefaultChipVisual(chip.id, theme.primaryHex);
                  const chipColor = chip.color || preset.color;
                  const chipIcon = chip.icon ?? preset.icon;
                  return (
                    <motion.button
                      key={chip.id}
                      type="button"
                      whileTap={{ scale: 0.95, y: 1 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                      onClick={() => {
                        triggerHaptic('selection');
                        onSelectChip(chip.id);
                      }}
                      className={`relative flex-1 px-3 py-1.5 rounded-[13px] text-[11.5px] font-extrabold whitespace-nowrap shrink-0 transition-colors min-h-[36px] flex items-center justify-center gap-1.5 ${
                        isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={`active-chip-${chipGroupId}`}
                          transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                          className="absolute inset-0 rounded-[13px] ios27-active-pill"
                        />
                      )}
                      <span
                        className="relative z-10 flex items-center justify-center"
                        style={{ color: chipColor }}
                      >
                        {chipIcon}
                      </span>
                      <span
                        className="relative z-10"
                        style={isActive ? { color: chipColor } : undefined}
                      >
                        {chip.label}
                      </span>
                      {chip.count !== undefined && chip.count > 0 && (
                        <span
                          className="relative z-10 text-[10px] font-black tabular-nums min-w-[20px] h-[20px] px-1.5 rounded-full flex items-center justify-center"
                          style={{
                            backgroundColor: isActive ? chipColor : `${chipColor}1F`,
                            color: isActive ? '#FFFFFF' : chipColor,
                          }}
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

        {/* Smooth iOS 27 Spring Tab Content Transition */}
        <motion.div
          key={activeChip}
          initial={{ opacity: 0, y: 7, scale: 0.994 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 430, damping: 34, mass: 0.8 }}
        >
          {children}
        </motion.div>
      </div>
    </div>
  );
};
