import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { getFirebaseIdToken } from '../firebase';
import { formatJalaliDisplay, toPersianDigits } from '../utils/jalali';
import { toJalaali } from 'jalaali-js';

interface GlobalAuditItem {
  id: number;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAtIso: string;
}

const ENTITY_LABELS: Record<string, { label: string; cls: string }> = {
  all: { label: 'همه بخش‌ها', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200' },
  patient: { label: 'بیمار', cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70' },
  appointment: { label: 'نوبت', cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70' },
  treatment: { label: 'درمان', cls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70' },
  financial: { label: 'مالی', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70' },
  lab: { label: 'لابراتوار', cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70' },
  implant: { label: 'ایمپلنت', cls: 'bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-800/70' },
  inventory: { label: 'انبار', cls: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/70' },
  staff: { label: 'پرسنل', cls: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/70' },
  security: { label: 'امنیت و رمز', cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70' },
  backup: { label: 'پشتیبان', cls: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/70' },
  catalogs: { label: 'تعرفه و تنظیمات', cls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800/70' },
};

const ACTION_LABELS: Record<string, string> = {
  upsert: 'ثبت / ویرایش',
  create: 'ایجاد',
  update: 'به‌روزرسانی',
  delete: 'حذف / بایگانی',
  restore: 'بازیابی',
  staff_password_set: 'تعیین رمز ورود پرسنل',
  set_delete_password: 'تغییر رمز مدیر',
  backup: 'ایجاد پشتیبان',
  catalog_update: 'ویرایش تعرفه/تنظیمات',
};

function formatIranAuditTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const iranMs = d.getTime() + 210 * 60 * 1000;
    const ir = new Date(iranMs);
    const j = toJalaali(ir.getUTCFullYear(), ir.getUTCMonth() + 1, ir.getUTCDate());
    const pad = (n: number) => String(n).padStart(2, '0');
    const jKey = `${j.jy}-${pad(j.jm)}-${pad(j.jd)}`;
    return `${formatJalaliDisplay(jKey)} · ${toPersianDigits(`${pad(ir.getUTCHours())}:${pad(ir.getUTCMinutes())}`)}`;
  } catch {
    return iso;
  }
}

export const GlobalAuditTrailTab: React.FC = () => {
  const [logs, setLogs] = useState<GlobalAuditItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [entityType, setEntityType] = useState('all');
  const [search, setSearch] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await getFirebaseIdToken();
      if (!token) {
        setError('برای مشاهده گزارش حسابرسی سراسری، با حساب مدیر وارد شوید.');
        setLogs([]);
        return;
      }
      const params = new URLSearchParams({
        entityType,
        limit: '250',
      });
      if (search.trim()) params.set('search', search.trim());
      const res = await fetch(`/api/sql/audit?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        logs?: GlobalAuditItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'خطا در دریافت لاگ حسابرسی مطب');
        return;
      }
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      setError('خطا در ارتباط با سرور حسابرسی');
    } finally {
      setLoading(false);
    }
  }, [entityType, search]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchLogs();
    }, 180);
    return () => window.clearTimeout(t);
  }, [fetchLogs]);

  const filterKeys = useMemo(
    () => [
      'all',
      'financial',
      'patient',
      'treatment',
      'appointment',
      'lab',
      'implant',
      'inventory',
      'staff',
      'security',
      'backup',
    ],
    []
  );

  return (
    <div className="space-y-3" dir="rtl">
      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-slate-800 to-violet-700 text-white flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                حسابرسی سراسری کل ماژول‌های مطب
              </h3>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                ثبت غیرقابل‌تغییر تمام اقدامات پرسنل در دیتابیس سرور ({toPersianDigits(logs.length)} رویداد)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchLogs()}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition"
            aria-label="به‌روزرسانی"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس نام پرسنل، ایمیل، بخش یا شناسه..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 pr-9 pl-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-400 dark:focus:border-violet-500"
          />
        </div>

        {/* Entity Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {filterKeys.map((key) => {
            const meta = ENTITY_LABELS[key] || { label: key, cls: '' };
            return (
              <button
                key={key}
                type="button"
                onClick={() => setEntityType(key)}
                className={`min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-black whitespace-nowrap border transition ${
                  entityType === key
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 p-3 text-xs font-black text-amber-900 dark:text-amber-200"
        >
          {error}
        </div>
      )}

      {!error && logs.length === 0 && !loading && (
        <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
          رویداد حسابرسی با این فیلتر یافت نشد.
        </div>
      )}

      <div className="space-y-2">
        {logs.map((item) => {
          const entMeta = ENTITY_LABELS[item.entityType] || {
            label: item.entityType,
            cls: 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
          };
          const actLabel = ACTION_LABELS[item.action] || item.action;
          return (
            <div
              key={item.id}
              className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5 flex items-start justify-between gap-2 shadow-[0_1px_6px_rgba(15,23,42,0.03)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black border ${entMeta.cls}`}
                  >
                    {entMeta.label}
                  </span>
                  <span className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center gap-1">
                    {item.entityType === 'security' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    )}
                    {actLabel}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1 text-slate-700 dark:text-slate-200 font-black">
                    <UserCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    {item.actorName}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[180px] dir-ltr">
                    {item.actorEmail}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                    #{item.entityId.slice(0, 14)}
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 whitespace-nowrap tabular-nums shrink-0">
                {formatIranAuditTime(item.createdAtIso)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
