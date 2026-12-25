import React from 'react';
import {
  Activity,
  Bell,
  Calendar,
  CalendarDays,
  CreditCard,
  FlaskConical,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Package,
  Search,
  Settings,
  Sparkles,
  Stethoscope,
  Users,
} from 'lucide-react';
import { ModuleId } from '../types/clinic';

interface NavEntry {
  id: ModuleId;
  label: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavEntry[] }> = [
  {
    title: 'اصلی',
    items: [
      { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
      { id: 'appointments', label: 'نوبت‌دهی', icon: Calendar },
      { id: 'calendar', label: 'تقویم مطب', icon: CalendarDays },
    ],
  },
  {
    title: 'درمانی',
    items: [
      { id: 'patients', label: 'بیماران', icon: Users },
      { id: 'treatments', label: 'درمان و پالمر', icon: Stethoscope },
      { id: 'lab', label: 'لابراتوار', icon: FlaskConical },
      { id: 'implant', label: 'ایمپلنت', icon: Activity },
    ],
  },
  {
    title: 'مالی و اداری',
    items: [
      { id: 'finance', label: 'مالی و اقساط', icon: CreditCard },
      { id: 'reminders', label: 'یادآورها', icon: Bell },
      { id: 'inventory', label: 'انبار و تجهیزات', icon: Package },
    ],
  },
  {
    title: 'ارتباطات و سیستم',
    items: [
      { id: 'messages', label: 'پیام‌ها', icon: MessageSquare },
      { id: 'marketing', label: 'بازاریابی', icon: Megaphone },
      { id: 'ai', label: 'دستیار هوشمند', icon: Sparkles },
      { id: 'settings', label: 'تنظیمات و پرسنل', icon: Settings },
    ],
  },
];

interface DesktopSidebarRailProps {
  activeModule: ModuleId;
  onNavigate: (mod: ModuleId) => void;
  onPrefetch?: (mod: ModuleId) => void;
  onOpenCommandPalette: () => void;
  canAccessModule: (mod: ModuleId) => boolean;
}

/**
 * Calm, neutral RTL Desktop Navigation Rail (lg+).
 * Eliminates stretched mobile-dock ergonomics on desktop without adding visual color overload.
 */
export const DesktopSidebarRail: React.FC<DesktopSidebarRailProps> = ({
  activeModule,
  onNavigate,
  onPrefetch,
  onOpenCommandPalette,
  canAccessModule,
}) => {
  return (
    <aside
      aria-label="ناوبری دسکتاپ"
      className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-[var(--surface-elevated)] border-l border-[var(--border-subtle)] min-h-0 overflow-y-auto px-3 py-4 gap-4"
    >
      <button
        type="button"
        onClick={onOpenCommandPalette}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      >
        <span className="flex items-center gap-2">
          <Search className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>جستجوی سریع</span>
        </span>
        <kbd
          dir="ltr"
          className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-[var(--border-subtle)] font-mono text-[11px] text-slate-500 dark:text-slate-400"
        >
          Ctrl+K
        </kbd>
      </button>

      <nav className="flex-1 space-y-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canAccessModule(item.id));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-xs font-bold text-[var(--text-secondary)]/80">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => onPrefetch?.(item.id)}
                      onFocus={() => onPrefetch?.(item.id)}
                      onClick={() => onNavigate(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                        isActive
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 font-bold border-r-2 border-sky-600 dark:border-sky-400'
                          : 'text-[var(--text-primary)]/85 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-700 dark:text-sky-300' : 'text-slate-500 dark:text-slate-400'}`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
};
