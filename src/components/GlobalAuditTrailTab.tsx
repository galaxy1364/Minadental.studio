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
  all: { label: 'همه بخش‌ها', cls: 'bg-slate-100 text-slate-700' },
  patient: { label: 'بیمار', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  appointment: { label: 'نوبت', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  treatment: { label: 'درمان', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  financial: { label: 'مالی', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  lab: { label: 'لابراتوار', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  implant: { label: 'ایمپلنت', cls: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200' },
  inventory: { label: 'انبار', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  staff: { label: 'پرسنل', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  security: { label: 'امنیت و رمز', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  backup: { label: 'پشتیبان', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  catalogs: { label: 'تعرفه و تنظیمات', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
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
      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-slate-800 to-violet-700 text-white flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                حسابرسی سراسری کل ماژول‌های مطب
              </h3>
              <p className="text-[11px] font-bold text-slate-500">
                ثبت غیرقابل‌تغییر تمام اقدامات پرسنل در دیتابیس سرور ({toPersianDigits(logs.length)} رویداد)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchLogs()}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            aria-label="به‌روزرسانی"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس نام پرسنل، ایمیل، بخش یا شناسه..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-violet-400"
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
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black whitespace-nowrap border transition ${
                  entityType === key
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs font-black text-amber-900">
          {error}
        </div>
      )}

      {!error && logs.length === 0 && !loading && (
        <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-6 text-center text-xs font-bold text-slate-500">
          رویداد حسابرسی با این فیلتر یافت نشد.
        </div>
      )}

      <div className="space-y-2">
        {logs.map((item) => {
          const entMeta = ENTITY_LABELS[item.entityType] || {
            label: item.entityType,
            cls: 'bg-slate-50 text-slate-700 border-slate-200',
          };
          const actLabel = ACTION_LABELS[item.action] || item.action;
          return (
            <div
              key={item.id}
              className="rounded-2xl bg-white/95 border border-slate-200/80 px-3.5 py-2.5 flex items-start justify-between gap-2 shadow-[0_1px_6px_rgba(15,23,42,0.03)]"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black border ${entMeta.cls}`}
                  >
                    {entMeta.label}
                  </span>
                  <span className="text-xs font-black text-slate-900 flex items-center gap-1">
                    {item.entityType === 'security' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-rose-600" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-violet-600" />
                    )}
                    {actLabel}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-bold text-slate-500">
                  <span className="flex items-center gap-1 text-slate-700 font-black">
                    <UserCheck className="w-3 h-3 text-emerald-600" />
                    {item.actorName}
                  </span>
                  <span className="text-[11px] text-slate-400 truncate max-w-[180px] dir-ltr">
                    {item.actorEmail}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    #{item.entityId.slice(0, 14)}
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap tabular-nums shrink-0">
                {formatIranAuditTime(item.createdAtIso)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
