import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Calendar,
  CalendarDays,
  CalendarPlus,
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
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ModuleId, Patient } from '../../types/clinic';
import { toEnglishDigits, toPersianDigits } from '../../utils/jalali';
import { normalizePersianSearch } from '../../utils/persianNlp';

interface CommandItem {
  id: ModuleId;
  label: string;
  section: string;
  keywords: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}

interface QuickActionItem {
  id: string;
  targetModule: ModuleId;
  label: string;
  subtitle: string;
  keywords: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}

type FlatResult =
  | { kind: 'patient'; key: string; patient: Patient }
  | { kind: 'action'; key: string; action: QuickActionItem }
  | { kind: 'module'; key: string; item: CommandItem };

const QUICK_ACTIONS: QuickActionItem[] = [
  {
    id: 'qa-new-appointment',
    targetModule: 'appointments',
    label: 'ثبت نوبت جدید',
    subtitle: 'باز کردن بخش نوبت‌دهی',
    keywords: 'new appointment book نوبت جدید رزرو وقت',
    icon: CalendarPlus,
  },
  {
    id: 'qa-new-patient',
    targetModule: 'patients',
    label: 'پرونده و ثبت بیمار جدید',
    subtitle: 'ورود سریع به لیست بیماران',
    keywords: 'new patient register بیمار جدید پرونده',
    icon: UserPlus,
  },
  {
    id: 'qa-new-treatment',
    targetModule: 'treatments',
    label: 'ثبت درمان / چارت پالمر',
    subtitle: 'برنامه درمانی و دندان‌نگاری',
    keywords: 'treatment palmer درمان پالمر عصب کشی ترمیم',
    icon: Stethoscope,
  },
  {
    id: 'qa-new-implant',
    targetModule: 'implant',
    label: 'پرونده ایمپلنت و جراحی',
    subtitle: 'فیکسچر، سینوس‌لیفت، GBR و تیم چندپزشکی',
    keywords: 'implant surgery sinus gbr ایمپلنت جراحی سینوس لیفت گرفت',
    icon: Activity,
  },
  {
    id: 'qa-new-payment',
    targetModule: 'finance',
    label: 'ثبت دریافت / پرداخت و چک',
    subtitle: 'مالی، اقساط، صیاد و تسویه پزشک',
    keywords: 'payment finance check دریافت پرداخت مالی چک قسط تسویه',
    icon: CreditCard,
  },
];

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
  patients?: Patient[];
  onOpenPatientDossier?: (patientId: string, patientName: string) => void;
}

const MAX_PATIENT_RESULTS = 6;

/**
 * Keyboard-first Command Palette (Ctrl+K / Cmd+K) for instant patient search,
 * quick clinic actions, and module navigation on desktop & tablet.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  canAccessModule,
  patients = [],
  onOpenPatientDossier,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { matchedPatients, matchedActions, matchedModules, flatResults } = useMemo(() => {
    const rawTrimmed = query.trim();
    const normQuery = normalizePersianSearch(rawTrimmed);
    const digitQuery = toEnglishDigits(rawTrimmed).replace(/\D/g, '');
    const lowerRaw = rawTrimmed.toLowerCase();

    const canViewPatients = canAccessModule('patients') && Boolean(onOpenPatientDossier);
    const shouldSearchPatients =
      canViewPatients && (normQuery.length >= 2 || digitQuery.length >= 2);

    const pMatches: Patient[] = [];
    if (shouldSearchPatients && Array.isArray(patients)) {
      for (const p of patients) {
        if (pMatches.length >= MAX_PATIENT_RESULTS) break;
        const nameNorm = normalizePersianSearch(p.fullName || '');
        const phoneDigits = toEnglishDigits(p.phone || '').replace(/\D/g, '');
        const nidDigits = toEnglishDigits(p.nationalId || '').replace(/\D/g, '');
        const fileNorm = normalizePersianSearch(p.fileNumber || '');

        const hit =
          (normQuery.length >= 2 && (nameNorm.includes(normQuery) || fileNorm.includes(normQuery))) ||
          (digitQuery.length >= 2 && (phoneDigits.includes(digitQuery) || nidDigits.includes(digitQuery)));
        if (hit) pMatches.push(p);
      }
    }

    const aMatches = QUICK_ACTIONS.filter((a) => {
      if (!canAccessModule(a.targetModule)) return false;
      if (!rawTrimmed) return true;
      return (
        normalizePersianSearch(a.label).includes(normQuery) ||
        normalizePersianSearch(a.subtitle).includes(normQuery) ||
        a.keywords.toLowerCase().includes(lowerRaw)
      );
    });

    const mMatches = COMMAND_ITEMS.filter((item) => {
      if (!canAccessModule(item.id)) return false;
      if (!rawTrimmed) return true;
      return (
        normalizePersianSearch(item.label).includes(normQuery) ||
        normalizePersianSearch(item.section).includes(normQuery) ||
        item.keywords.toLowerCase().includes(lowerRaw)
      );
    });

    const flat: FlatResult[] = [
      ...pMatches.map((patient) => ({ kind: 'patient' as const, key: `p:${patient.id}`, patient })),
      ...aMatches.map((action) => ({ kind: 'action' as const, key: `a:${action.id}`, action })),
      ...mMatches.map((item) => ({ kind: 'module' as const, key: `m:${item.id}`, item })),
    ];

    return {
      matchedPatients: pMatches,
      matchedActions: aMatches,
      matchedModules: mMatches,
      flatResults: flat,
    };
  }, [query, canAccessModule, onOpenPatientDossier, patients]);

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

  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const executeResult = (entry: FlatResult) => {
    if (entry.kind === 'patient') {
      onOpenPatientDossier?.(entry.patient.id, entry.patient.fullName);
      onClose();
      return;
    }
    if (entry.kind === 'action') {
      onNavigate(entry.action.targetModule);
      onClose();
      return;
    }
    onNavigate(entry.item.id);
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
      setActiveIndex((prev) => (flatResults.length > 0 ? (prev + 1) % flatResults.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatResults.length > 0 ? (prev - 1 + flatResults.length) % flatResults.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && flatResults[activeIndex]) {
      e.preventDefault();
      executeResult(flatResults[activeIndex]);
    }
  };

  let runningIndex = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="command-palette-title"
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[10vh] px-3 bg-slate-950/60"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="command-palette-title" className="sr-only">
          جستجوی سریع بیمار، اقدام‌ها و جابه‌جایی بین بخش‌ها
        </h2>
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)]">
          <Search
            className="w-4 h-4 text-slate-400 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="نام بیمار، موبایل، کدملی یا نام بخش..."
            aria-label="جستجوی بیمار، اقدام یا بخش"
            className="flex-1 bg-transparent text-sm font-medium text-[var(--text-primary)] placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن جستجوی سریع"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-600 shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div
          role="listbox"
          aria-label="نتایج جستجوی سریع"
          className="max-h-[420px] overflow-y-auto p-2 space-y-2"
        >
          {flatResults.length === 0 ? (
            <p className="py-8 text-center text-xs font-medium text-[var(--text-secondary)]">
              بیمار، اقدام یا بخشی با این عبارت یافت نشد.
            </p>
          ) : (
            <>
              {matchedPatients.length > 0 && (
                <div className="space-y-0.5">
                  <p className="px-3 pt-1 pb-0.5 text-[11px] font-black text-slate-400 dark:text-slate-500">
                    بیماران
                  </p>
                  {matchedPatients.map((p) => {
                    const idx = runningIndex++;
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={`p:${p.id}`}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeResult({ kind: 'patient', key: `p:${p.id}`, patient: p })}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-sky-600 ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                            : 'text-[var(--text-primary)] hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Users className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{p.fullName}</span>
                        </span>
                        <span
                          dir="ltr"
                          className="text-xs font-medium text-[var(--text-secondary)] shrink-0 tabular-nums"
                        >
                          {p.phone ? toPersianDigits(p.phone) : p.fileNumber ? `پرونده ${toPersianDigits(p.fileNumber)}` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {matchedActions.length > 0 && (
                <div className="space-y-0.5">
                  <p className="px-3 pt-1 pb-0.5 text-[11px] font-black text-slate-400 dark:text-slate-500">
                    اقدام‌های سریع
                  </p>
                  {matchedActions.map((action) => {
                    const idx = runningIndex++;
                    const isSelected = idx === activeIndex;
                    const Icon = action.icon;
                    return (
                      <button
                        key={`a:${action.id}`}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeResult({ kind: 'action', key: `a:${action.id}`, action })}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-sky-600 ${
                          isSelected
                            ? 'bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200'
                            : 'text-[var(--text-primary)] hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0 text-violet-600 dark:text-violet-400" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{action.label}</span>
                        </span>
                        <span className="text-xs font-medium text-[var(--text-secondary)] shrink-0 truncate max-w-[160px]">
                          {action.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {matchedModules.length > 0 && (
                <div className="space-y-0.5">
                  <p className="px-3 pt-1 pb-0.5 text-[11px] font-black text-slate-400 dark:text-slate-500">
                    بخش‌های برنامه
                  </p>
                  {matchedModules.map((item) => {
                    const idx = runningIndex++;
                    const isSelected = idx === activeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={`m:${item.id}`}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeResult({ kind: 'module', key: `m:${item.id}`, item })}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-sky-600 ${
                          isSelected
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
                            : 'text-[var(--text-primary)] hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0 opacity-85" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="text-xs font-medium text-[var(--text-secondary)] shrink-0">
                          {item.section}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>جابه‌جایی با کلیدهای ↑ ↓ و تأیید با Enter</span>
          <kbd
            dir="ltr"
            className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-[var(--border-subtle)] font-mono text-[11px]"
          >
            Esc
          </kbd>
        </div>
      </div>
    </div>
  );
};
