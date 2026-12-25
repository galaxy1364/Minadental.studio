import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  X,
} from 'lucide-react';
import { ModuleId } from '../../types/clinic';

interface CommandItem {
  id: ModuleId;
  label: string;
  section: string;
  keywords: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}

const COMMAND_ITEMS: CommandItem[] = [
  { id: 'dashboard', label: 'داشبورد', section: 'اصلی', keywords: 'home dashboard خانه داشبورد', icon: LayoutDashboard },
  { id: 'appointments', label: 'نوبت‌دهی', section: 'اصلی', keywords: 'appointments booking نوبت', icon: Calendar },
  { id: 'calendar', label: 'تقویم مطب', section: 'اصلی', keywords: 'calendar تقویم شمسی', icon: CalendarDays },
  { id: 'patients', label: 'بیماران', section: 'درمانی', keywords: 'patients پرونده بیمار', icon: Users },
  { id: 'treatments', label: 'درمان و پرونده پالمر', section: 'درمانی', keywords: 'treatments palmer درمان پالمر', icon: Stethoscope },
  { id: 'lab', label: 'لابراتوار', section: 'درمانی', keywords: 'lab لابراتوار دندانسازی', icon: FlaskConical },
  { id: 'implant', label: 'ایمپلنت', section: 'درمانی', keywords: 'implant ایمپلنت', icon: Activity },
  { id: 'finance', label: 'مالی و اقساط', section: 'مالی و اداری', keywords: 'finance payment check مالی چک اقساط', icon: CreditCard },
  { id: 'reminders', label: 'یادآورها', section: 'مالی و اداری', keywords: 'reminders پیگیری یادآور', icon: Bell },
  { id: 'inventory', label: 'انبار و تجهیزات', section: 'مالی و اداری', keywords: 'inventory stock انبار', icon: Package },
  { id: 'messages', label: 'پیام‌ها', section: 'ارتباطات', keywords: 'messages sms پیام', icon: MessageSquare },
  { id: 'marketing', label: 'بازاریابی و جذب بیمار', section: 'ارتباطات', keywords: 'marketing تبلیغات بازاریابی', icon: Megaphone },
  { id: 'ai', label: 'دستیار هوشمند', section: 'سیستم', keywords: 'ai assistant هوش مصنوعی', icon: Sparkles },
  { id: 'settings', label: 'تنظیمات و کارکنان', section: 'سیستم', keywords: 'settings staff تنظیمات پرسنل', icon: Settings },
];

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (mod: ModuleId) => void;
  canAccessModule: (mod: ModuleId) => boolean;
}

/**
 * Keyboard-first Command Palette (Ctrl+K / Cmd+K) for instant module navigation on desktop & tablet.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  canAccessModule,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COMMAND_ITEMS.filter((item) => {
      if (!canAccessModule(item.id)) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      );
    });
  }, [query, canAccessModule]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleSelect = (mod: ModuleId) => {
    onNavigate(mod);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex].id);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="command-palette-title"
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[12vh] px-3 bg-slate-950/60"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="command-palette-title" className="sr-only">
          جستجوی سریع و جابه‌جایی بین بخش‌ها
        </h2>
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="نام بخش را بنویسید (مثلاً: مالی، بیماران، نوبت)..."
            aria-label="جستجوی بخش"
            className="flex-1 bg-transparent text-sm font-medium text-[var(--text-primary)] placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن جستجوی سریع"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div role="listbox" aria-label="نتایج بخش‌ها" className="max-h-[380px] overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs font-medium text-[var(--text-secondary)]">
              بخشی با این عبارت یافت نشد.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-sky-600 ${
                    isSelected
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
                      : 'text-[var(--text-primary)] hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0 opacity-85" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-xs font-medium text-[var(--text-secondary)] shrink-0">
                    {item.section}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>جابه‌جایی با کلیدهای ↑ ↓ و تأیید با Enter</span>
          <kbd dir="ltr" className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-[var(--border-subtle)] font-mono text-[11px]">
            Esc
          </kbd>
        </div>
      </div>
    </div>
  );
};
