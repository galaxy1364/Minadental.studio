import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Moon,
  RefreshCw,
  Search,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import type { ModuleId } from '../types/clinic';
import { getDisplayPrefs, saveDisplayPrefs } from '../utils/displayScale';
import { triggerHaptic } from '../utils/haptics';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import { ClinicModuleIcon } from './ClinicModuleIcons';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (mod: ModuleId) => void;
}

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

const MODULE_LIST: ReadonlyArray<{ id: ModuleId; label: string }> = [
  { id: 'dashboard', label: 'داشبورد اصلی' },
  { id: 'appointments', label: 'نوبت‌ها' },
  { id: 'calendar', label: 'تقویم شمسی' },
  { id: 'patients', label: 'بیماران و پرونده‌ها' },
  { id: 'treatments', label: 'درمان‌ها' },
  { id: 'finance', label: 'مالی و حسابداری' },
  { id: 'reminders', label: 'یادآورها' },
  { id: 'lab', label: 'لابراتوار' },
  { id: 'implant', label: 'ایمپلنت' },
  { id: 'inventory', label: 'انبار' },
  { id: 'messages', label: 'پیام‌ها' },
  { id: 'marketing', label: 'بازاریابی' },
  { id: 'ai', label: 'دستیار هوشمند' },
  { id: 'settings', label: 'تنظیمات' },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
}) => {
  const { patients, canAccessModule, syncNow } = useClinic();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return [];
    const q = normalizePersianSearch(query);
    const list: PaletteItem[] = [];
    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark');

    // Quick actions
    const actions: PaletteItem[] = [
      {
        id: 'act-theme',
        group: 'اقدام‌های سریع',
        title: isDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک',
        subtitle: 'ظاهر برنامه',
        icon: isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        onSelect: () => {
          const cur = getDisplayPrefs();
          saveDisplayPrefs({ ...cur, colorScheme: isDark ? 'light' : 'dark' });
          onClose();
        },
      },
      {
        id: 'act-sync',
        group: 'اقدام‌های سریع',
        title: 'همگام‌سازی فوری با سرور',
        subtitle: 'به‌روزرسانی اطلاعات',
        icon: <RefreshCw className="w-4 h-4" />,
        onSelect: () => {
          void syncNow();
          onClose();
        },
      },
    ];
    for (const a of actions) {
      if (!q || matchesPersianSearch(a.title, q) || matchesPersianSearch(a.subtitle, q)) {
        list.push(a);
      }
    }

    // Accessible modules
    for (const m of MODULE_LIST) {
      if (m.id !== 'dashboard' && !canAccessModule(m.id)) continue;
      if (!q || matchesPersianSearch(m.label, q) || matchesPersianSearch(m.id, q)) {
        const theme = MODULE_THEMES[m.id] ?? MODULE_THEMES.dashboard;
        list.push({
          id: `mod-${m.id}`,
          group: 'بخش‌های برنامه',
          title: m.label,
          subtitle: theme.subtitle,
          icon: <ClinicModuleIcon moduleId={m.id} className="w-4 h-4" />,
          onSelect: () => {
            onNavigate(m.id);
            onClose();
          },
        });
      }
    }

    // Patient quick search (limit to 8 for instant scanability)
    if (canAccessModule('patients')) {
      let added = 0;
      for (const p of patients) {
        if (added >= 8) break;
        const matched =
          !q ||
          matchesPersianSearch(p.fullName, q) ||
          matchesPersianSearch(p.phone, q) ||
          matchesPersianSearch(p.fileNumber, q);
        if (!matched) continue;
        if (!q && added >= 4) break;
        added += 1;
        list.push({
          id: `pat-${p.id}`,
          group: 'بیماران',
          title: p.fullName,
          subtitle: [p.phone, p.fileNumber ? `پرونده ${p.fileNumber}` : '']
            .filter(Boolean)
            .join(' · '),
          icon: <UserRound className="w-4 h-4" />,
          onSelect: () => {
            sessionStorage.setItem(
              'minadental_focus_patient_module',
              JSON.stringify({
                patientId: p.id,
                patientName: p.fullName,
                targetModule: 'patients',
                openDossier: true,
                initialTab: 'info',
              })
            );
            onNavigate('patients');
            onClose();
          },
        });
      }
    }

    return list;
  }, [open, query, patients, canAccessModule, onNavigate, onClose, syncNow]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        triggerHaptic('selection');
        items[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="جستجوی سریع و فرمان‌ها"
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[10vh] px-4"
    >
      <div
        className="absolute inset-0 bg-slate-950/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[72vh]">
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4.5 h-4.5 text-slate-400 shrink-0" />
          <label htmlFor="command-palette-input" className="sr-only">
            جستجوی بیمار، بخش یا فرمان
          </label>
          <input
            id="command-palette-input"
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="نام بیمار، شماره تماس، بخش یا فرمان..."
            className="flex-1 bg-transparent text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <p className="py-10 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              نتیجه‌ای برای «{query}» یافت نشد.
            </p>
          ) : (
            items.map((item, idx) => {
              const prevGroup = idx > 0 ? items[idx - 1].group : null;
              const isSelected = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {item.group !== prevGroup && (
                    <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-slate-400 dark:text-slate-500">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      triggerHaptic('selection');
                      item.onSelect();
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-white/15 dark:bg-slate-900/10'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-black truncate">{item.title}</span>
                        {item.subtitle && (
                          <span
                            className={`block text-[11px] font-semibold truncate ${
                              isSelected
                                ? 'text-slate-300 dark:text-slate-600'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                    </span>
                    <ArrowLeft
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'opacity-90' : 'opacity-30'
                      }`}
                    />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-400 dark:text-slate-500">
          <span>جابه‌جایی با کلیدهای ↑↓ و انتخاب با Enter</span>
          <span dir="ltr">Esc</span>
        </div>
      </div>
    </div>
  );
};
