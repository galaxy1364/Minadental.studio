import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, Moon, RefreshCw, Search, Sun } from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import type { ModuleId } from '../types/clinic';
import { getDisplayPrefs, saveDisplayPrefs } from '../utils/displayScale';
import { triggerHaptic } from '../utils/haptics';
import { formatJalaliDisplay, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { ClinicModuleIcon } from './ClinicModuleIcons';

interface DesktopSidebarProps {
  activeModule: ModuleId;
  onNavigate: (mod: ModuleId) => void;
  onPrefetch?: (mod: ModuleId) => void;
  onOpenCommandPalette: () => void;
}

const NAV_GROUPS: ReadonlyArray<{
  label: string;
  items: ReadonlyArray<{ id: ModuleId; label: string; badge?: 'reminders' }>;
}> = [
  {
    label: 'مدیریت کلینیک',
    items: [
      { id: 'dashboard', label: 'داشبورد' },
      { id: 'appointments', label: 'نوبت‌ها' },
      { id: 'calendar', label: 'تقویم' },
      { id: 'patients', label: 'بیماران' },
      { id: 'treatments', label: 'درمان‌ها' },
    ],
  },
  {
    label: 'مالی و پیگیری',
    items: [
      { id: 'finance', label: 'مالی و حسابداری' },
      { id: 'reminders', label: 'یادآورها', badge: 'reminders' },
    ],
  },
  {
    label: 'تخصصی و ابزارها',
    items: [
      { id: 'lab', label: 'لابراتوار' },
      { id: 'implant', label: 'ایمپلنت' },
      { id: 'inventory', label: 'انبار' },
      { id: 'messages', label: 'پیام‌ها' },
      { id: 'marketing', label: 'بازاریابی' },
      { id: 'ai', label: 'دستیار هوشمند' },
      { id: 'settings', label: 'تنظیمات' },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'مدیر و پزشک',
  doctor: 'پزشک معالج',
  secretary: 'منشی پذیرش',
  assistant: 'دستیار',
};

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeModule,
  onNavigate,
  onPrefetch,
  onOpenCommandPalette,
}) => {
  const {
    activeStaff,
    canAccessModule,
    notifications,
    cloudSynced,
    pendingSyncCount,
    syncNow,
  } = useClinic();
  const [syncing, setSyncing] = useState(false);
  const [isDark, setIsDark] = useState(() => getDisplayPrefs().colorScheme === 'dark');

  useEffect(() => {
    const syncThemeState = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    window.addEventListener('minadental:display-changed', syncThemeState);
    return () => window.removeEventListener('minadental:display-changed', syncThemeState);
  }, []);

  const toggleTheme = () => {
    const cur = getDisplayPrefs();
    const nextScheme = isDark ? 'light' : 'dark';
    saveDisplayPrefs({ ...cur, colorScheme: nextScheme });
    setIsDark(nextScheme === 'dark');
  };

  return (
    <aside
      dir="rtl"
      aria-label="ناوبری دسکتاپ"
      className="hidden lg:flex fixed top-0 bottom-0 right-0 z-[50] w-[244px] flex-col bg-white/95 dark:bg-slate-950/95 border-l border-slate-200/80 dark:border-slate-800/90 select-none"
    >
      {/* Brand Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onNavigate('dashboard');
          }}
          className="w-full text-right rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 py-1"
        >
          <span className="block text-[17px] font-black tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
            مینادنتال
          </span>
          <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {formatJalaliDisplay(getTodayJalaliKey())}
          </span>
        </button>

        {/* Quick Command Palette Trigger (Ctrl+K) */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="mt-3 w-full h-9 px-3 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs font-bold flex items-center justify-between gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          aria-label="جستجوی سریع و فرمان‌ها (Ctrl+K)"
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">جستجوی سریع...</span>
          </span>
          <kbd
            dir="ltr"
            className="text-[10.5px] font-bold px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 shrink-0"
          >
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Scrollable Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => item.id === 'dashboard' || canAccessModule(item.id)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label} className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[11px] font-bold text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              {visibleItems.map((item) => {
                const isActive =
                  activeModule === item.id ||
                  (item.id === 'dashboard' && activeModule === 'more');
                const theme = MODULE_THEMES[item.id] ?? MODULE_THEMES.dashboard;
                const badgeCount =
                  item.badge === 'reminders' ? notifications.length : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      onNavigate(item.id);
                    }}
                    onMouseEnter={() => onPrefetch?.(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isActive
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-black shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 font-bold'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-white/15 dark:bg-slate-900/10' : 'bg-slate-100 dark:bg-slate-800/80'
                        }`}
                        style={!isActive ? { color: theme.primaryHex } : undefined}
                      >
                        <ClinicModuleIcon moduleId={item.id} className="w-3.5 h-3.5" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-black tabular-nums flex items-center justify-center shrink-0 ${
                          isActive
                            ? 'bg-rose-500 text-white'
                            : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {toPersianDigits(badgeCount)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Footer: Active Staff + Sync + Theme Toggle */}
      <div className="px-3 py-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
        <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
              {activeStaff?.name || 'کاربر'}
            </p>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              {ROLE_LABELS[activeStaff?.role || ''] || 'پرسنل کلینیک'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={async () => {
                setSyncing(true);
                try {
                  await syncNow();
                } finally {
                  setSyncing(false);
                }
              }}
              aria-label="همگام‌سازی ابری"
              title={
                pendingSyncCount > 0
                  ? `${toPersianDigits(pendingSyncCount)} تغییر در صف`
                  : cloudSynced
                  ? 'همگام با ابر'
                  : 'آفلاین'
              }
              className="w-8 h-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {syncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : cloudSynced ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              )}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
              title={isDark ? 'حالت روشن' : 'حالت تاریک'}
              className="w-8 h-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
