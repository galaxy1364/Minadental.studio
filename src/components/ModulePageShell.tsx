import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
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
  PhoneCall,
  ScrollText,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  TrendingUp,
  Type,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { ClinicModuleIcon } from './ClinicModuleIcons';
import { IOS27ChipBar, IOS27ChipItem } from './IOS27ChipBar';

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
    // Patients & Treatments
    case 'list':
      return { icon: <Users className={cls} />, color: '#059669' };
    case 'palmer':
      return { icon: <Activity className={cls} />, color: '#E11D48' };
    case 'timeline':
      return { icon: <History className={cls} />, color: '#4F46E5' };
    case 'archive':
      return { icon: <Archive className={cls} />, color: '#64748B' };
    case 'records':
      return { icon: <Stethoscope className={cls} />, color: '#7C3AED' };
    case 'catalog':
    case 'services':
      return { icon: <ListChecks className={cls} />, color: '#0D9488' };

    // Finance
    case 'overview':
      return { icon: <Wallet className={cls} />, color: '#16A34A' };
    case 'installments':
      return { icon: <CreditCard className={cls} />, color: '#2563EB' };
    case 'checks':
      return { icon: <ScrollText className={cls} />, color: '#D97706' };
    case 'guarantee':
      return { icon: <ShieldCheck className={cls} />, color: '#7C3AED' };
    case 'promissory':
      return { icon: <FileCheck2 className={cls} />, color: '#DB2777' };
    case 'debtors':
      return { icon: <AlertTriangle className={cls} />, color: '#E11D48' };
    case 'shares':
      return { icon: <Percent className={cls} />, color: '#0891B2' };

    // Reminders
    case 'all_rem':
      return { icon: <Bell className={cls} />, color: '#4F46E5' };
    case 'today_rem':
      return { icon: <Calendar className={cls} />, color: '#0284C7' };
    case 'overdue_rem':
      return { icon: <AlertTriangle className={cls} />, color: '#E11D48' };
    case 'pending_rem':
      return { icon: <Clock className={cls} />, color: '#D97706' };
    case 'fin_rem':
      return { icon: <Wallet className={cls} />, color: '#059669' };
    case 'clin_rem':
      return { icon: <Stethoscope className={cls} />, color: '#7C3AED' };
    case 'rem_settings':
      return { icon: <Settings className={cls} />, color: '#64748B' };

    // Calendar & Appointments
    case 'month':
      return { icon: <CalendarDays className={cls} />, color: '#2563EB' };
    case 'day':
      return { icon: <Calendar className={cls} />, color: '#0D9488' };
    case 'quick_add':
      return { icon: <CalendarPlus className={cls} />, color: '#059669' };
    case 'finance_cal':
      return { icon: <ScrollText className={cls} />, color: '#D97706' };
    case 'today':
      return { icon: <Calendar className={cls} />, color: '#0284C7' };
    case 'upcoming':
    case 'waitlist':
      return { icon: <Clock className={cls} />, color: '#F59E0B' };

    // Lab & Implant
    case 'all':
      return { icon: <FlaskConical className={cls} />, color: '#DB2777' };
    case 'sent':
      return { icon: <Send className={cls} />, color: '#0284C7' };
    case 'try_in':
      return { icon: <Clock className={cls} />, color: '#D97706' };
    case 'received':
      return { icon: <CheckCircle2 className={cls} />, color: '#059669' };
    case 'delivered':
      return { icon: <FileCheck2 className={cls} />, color: '#7C3AED' };
    case 'labs_dir':
    case 'labs':
      return { icon: <Building2 className={cls} />, color: '#EA580C' };
    case 'cases':
    case 'active':
    case 'surgery':
    case 'healing':
      return { icon: <Stethoscope className={cls} />, color: '#0891B2' };
    case 'schedule':
      return { icon: <CalendarClock className={cls} />, color: '#7C3AED' };

    // Inventory, Messages, Marketing, AI
    case 'stock':
      return { icon: <Package className={cls} />, color: '#0D9488' };
    case 'low':
      return { icon: <AlertTriangle className={cls} />, color: '#E11D48' };
    case 'expiring':
      return { icon: <Clock className={cls} />, color: '#D97706' };
    case 'history':
      return { icon: <MessageSquareText className={cls} />, color: '#EA580C' };
    case 'templates':
      return { icon: <FileSpreadsheet className={cls} />, color: '#4F46E5' };
    case 'campaigns':
      return { icon: <Megaphone className={cls} />, color: '#DB2777' };
    case 'inactive_patients':
      return { icon: <Users className={cls} />, color: '#D97706' };
    case 'clinical':
      return { icon: <Sparkles className={cls} />, color: '#7C3AED' };
    case 'palmer_ai':
      return { icon: <Activity className={cls} />, color: '#0891B2' };
    case 'sms_ai':
      return { icon: <MessageSquareText className={cls} />, color: '#EA580C' };
    case 'finance_ai':
      return { icon: <TrendingUp className={cls} />, color: '#059669' };

    // Settings
    case 'staff':
      return { icon: <Users className={cls} />, color: '#2563EB' };
    case 'security':
      return { icon: <ShieldCheck className={cls} />, color: '#E11D48' };
    case 'caller_id':
      return { icon: <PhoneCall className={cls} />, color: '#10B981' };
    case 'display':
      return { icon: <Type className={cls} />, color: '#7C3AED' };
    case 'backup':
      return { icon: <DatabaseBackup className={cls} />, color: '#059669' };
    case 'pwa':
      return { icon: <Smartphone className={cls} />, color: '#0284C7' };
    case 'clinic':
      return { icon: <Building2 className={cls} />, color: '#D97706' };
    case 'reminders':
    case 'alerts':
      return { icon: <Bell className={cls} />, color: '#EF4444' };
    case 'settings':
      return { icon: <Settings className={cls} />, color: '#64748B' };
    default:
      return { icon: <ListChecks className={cls} />, color: fallbackHex };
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
 * - Specular glass container with unified IOS27ChipBar (distinct vibrant colored icon + live count per chip)
 * - Smooth spring-physics sliding active pill & tactile keyboard-key tap feedback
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
  showBack = true,
  headerAction,
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const { isKeyboardOpen } = useMobileKeyboard();
  const touchStartRef = React.useRef<{
    x: number;
    y: number;
    time: number;
    isEdge: boolean;
    ignore: boolean;
  } | null>(null);

  const resolvedChips: IOS27ChipItem[] = useMemo(
    () =>
      chips.map((chip) => {
        const preset = getDefaultChipVisual(chip.id, theme.primaryHex);
        return {
          id: chip.id,
          label: chip.label,
          count: chip.count,
          icon: chip.icon ?? preset.icon,
          color: chip.color || preset.color,
        };
      }),
    [chips, theme.primaryHex]
  );

  // iOS 27 iPhone Gestures: Edge Swipe-Back & Horizontal Chip-Swipe
  const hasOpenModalOverlay = (): boolean => {
    if (typeof document === 'undefined') return false;
    return Boolean(
      document.querySelector(
        '[role="dialog"][aria-modal="true"], [data-glass-sheet-id], [data-modal-open="true"]'
      )
    );
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1 || hasOpenModalOverlay()) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const ignore = Boolean(
      target?.closest(
        'input, textarea, select, canvas, button, [role="dialog"], [aria-modal="true"], [data-glass-sheet-id], [data-no-swipe="true"], .ios-momentum-scroll'
      )
    );
    const touch = e.touches[0];
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const isEdge = touch.clientX <= 22 || touch.clientX >= vw - 22;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      isEdge,
      ignore,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignore || hasOpenModalOverlay() || e.changedTouches.length !== 1) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt > 650 || Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.9) {
      return;
    }

    // 1. Deliberate edge swipe-back only when no modal/sheet/input is active
    if (start.isEdge && onBack) {
      triggerHaptic('light');
      onBack();
      return;
    }

    // 2. Horizontal swipe strictly switches between Module Chips (never exits the module)
    if (resolvedChips.length > 1) {
      const curIdx = resolvedChips.findIndex((c) => c.id === activeChip);
      if (curIdx === -1) return;
      const nextIdx = dx > 0 ? curIdx + 1 : curIdx - 1;
      if (nextIdx >= 0 && nextIdx < resolvedChips.length) {
        triggerHaptic('selection');
        onSelectChip(resolvedChips[nextIdx].id);
      }
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`relative px-1.5 sm:px-3 pt-[max(0.25rem,env(safe-area-inset-top))] ${
        isKeyboardOpen ? 'min-h-0 pb-4' : 'min-h-[100dvh] pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))]'
      }`}
    >
      <div className="max-w-6xl mx-auto space-y-2.5">
        {/* Sticky Full-Screen iOS 27 Liquid Glass Module Header Card */}
        <section
          className="sticky top-0 z-20 pt-1 pb-2 -mx-1.5 sm:-mx-3 px-1.5 sm:px-3 bg-[#dce8f7] dark:bg-[#0b1220]"
        >
          <div className={`glass-surface !bg-white/95 dark:!bg-slate-900/95 rounded-[22px] ${isKeyboardOpen ? 'p-2 space-y-1.5' : 'p-2.5 sm:p-3 space-y-2'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`${
                  isKeyboardOpen ? 'w-8.5 h-8.5 rounded-[12px]' : 'w-10 h-10 rounded-[14px]'
                } text-white flex items-center justify-center shrink-0`}
                style={{
                  background: `linear-gradient(145deg, ${theme.primaryHex}, ${theme.primaryHex}dd)`,
                  boxShadow: `0 4px 10px ${theme.primaryHex}35, inset 0 1px 0 rgba(255,255,255,0.4)`,
                }}
              >
                <ClinicModuleIcon
                  moduleId={theme.id}
                  className={isKeyboardOpen ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-[15px] sm:text-base font-black text-slate-900 dark:text-slate-100 truncate leading-tight">
                  {theme.title}
                </h1>
                {!isKeyboardOpen && (
                  <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                    {theme.subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {headerAction}
              <button
                type="button"
                aria-expanded={searchOpen}
                onClick={() => {
                  triggerHaptic('selection');
                  setSearchOpen((prev) => {
                    if (prev) onSearchChange('');
                    return !prev;
                  });
                }}
                className={`w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-transform duration-100 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                  searchOpen
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs'
                }`}
                aria-label="جستجو"
              >
                {searchOpen ? <X className="w-4.5 h-4.5" aria-hidden="true" /> : <Search className="w-4.5 h-4.5" aria-hidden="true" />}
              </button>
              {showBack && onBack && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onBack();
                  }}
                  className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs flex items-center justify-center transition-transform duration-100 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                  aria-label="بازگشت"
                >
                  <ArrowRight className="w-4.5 h-4.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {searchOpen && (
            <div className="relative flex items-center animate-ios27-view">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full rounded-2xl bg-white dark:bg-slate-800 py-2.5 pr-9.5 pl-4 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200/80 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus:border-slate-400 dark:focus:border-sky-400 shadow-inner"
              />
            </div>
          )}

          {/* Unified Global iOS 27 Liquid Glass Horizontal Chip Track */}
          {resolvedChips.length > 0 && (
            <IOS27ChipBar
              items={resolvedChips}
              activeId={activeChip}
              onSelect={onSelectChip}
              stretch
              layoutNamespace={`module-${theme.id}`}
            />
          )}
          </div>
        </section>

        {/* 60fps iOS 27 Tab Content Container */}
        <div key={activeChip} className="animate-ios27-view">
          {children}
        </div>
      </div>
    </div>
  );
};
