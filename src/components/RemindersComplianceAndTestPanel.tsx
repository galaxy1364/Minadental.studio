import React, { useEffect, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import {
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MessageSquareText,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GlassBottomSheet } from './GlassBottomSheet';
import { JalaliDatePicker } from './JalaliDatePicker';
import { RadioSelectField } from './RadioListPickerModal';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { useClinic } from '../context/ClinicContext';
import { getFirebaseIdToken } from '../firebase';
import {
  ClinicComplianceCategory,
  ClinicComplianceItem,
  ClinicNotification,
  ReminderCallOutcome,
  ReminderFollowupLog,
} from '../types/clinic';
import { getSavedToothMood } from '../utils/clinicMood';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import {
  activateAllPhoneCapabilities,
  getServerWebPushStatus,
  inspectPhoneCapabilitiesStatus,
  isAlwaysOnKeepaliveEnabled,
  PhoneCapabilitiesStatus,
  scheduleDelayedPhoneNotificationTest,
  sendServerWebPushTest,
  sendTestPhoneNotificationDetailed,
  ServerWebPushStatus,
  setAlwaysOnKeepaliveEnabled,
  subscribePhoneWebPush,
} from '../utils/globalReminders';
import { triggerHaptic } from '../utils/haptics';
import { getCurrentIranTehranTimeHHMM } from '../utils/iranValidation';
import {
  addJalaliMonths,
  diffJalaliDays,
  formatJalaliDisplay,
  getTodayJalaliKey,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';

export const CALL_OUTCOME_LABELS: Record<ReminderCallOutcome, string> = {
  no_answer: 'پاسخ نداد',
  promised_pay: 'قول پرداخت داد',
  booked: 'نوبت جدید گرفت',
  callback: 'تماس مجدد',
  resolved: 'حل شد / انجام شد',
  other: 'سایر',
};

export const CALL_OUTCOME_TONE: Record<ReminderCallOutcome, string> = {
  no_answer: 'bg-amber-50 text-amber-800 border-amber-200',
  promised_pay: 'bg-sky-50 text-sky-800 border-sky-200',
  booked: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  callback: 'bg-violet-50 text-violet-800 border-violet-200',
  resolved: 'bg-teal-50 text-teal-800 border-teal-200',
  other: 'bg-slate-100 text-slate-700 border-slate-200',
};

const COMPLIANCE_CATEGORY_LABELS: Record<ClinicComplianceCategory, string> = {
  license: 'پروانه مطب / نظام پزشکی',
  malpractice_insurance: 'بیمه مسئولیت حرفه‌ای',
  equipment_service: 'سرویس یونیت / کمپرسور / اتوکلاو',
  calibration: 'کالیبراسیون رادیوگرافی / دستگاه',
  tax_filing: 'اظهارنامه / پرونده مالیاتی',
};

const SMS_PROVIDER_LABELS: Record<string, string> = {
  kavenegar: 'کاوه‌نگار',
  farazsms: 'فرازاس‌ام‌اس / IPPanel',
  melipayamak: 'ملی‌پیامک',
  webhook: 'وب‌هوک اختصاصی',
  device: 'پیامک گوشی (پیش‌فرض)',
};

/* ==================== 1. ALWAYS-ON 24/7 PHONE PUSH + LIVE DIAGNOSTICS & SERVER SMS ==================== */
export const PhoneNotifAndSmsTestPanel: React.FC<{
  onFeedback: (msg: string) => void;
}> = ({ onFeedback }) => {
  const [status, setStatus] = useState<PhoneCapabilitiesStatus | null>(null);
  const [pushServer, setPushServer] = useState<ServerWebPushStatus | null>(null);
  const [alwaysOn, setAlwaysOn] = useState<boolean>(() => isAlwaysOnKeepaliveEnabled());
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingNow, setTestingNow] = useState(false);

  const [smsStatus, setSmsStatus] = useState<{
    configured: boolean;
    provider: string;
    hasSender: boolean;
  } | null>(null);
  const [smsTestPhone, setSmsTestPhone] = useState('');
  const [smsTestBusy, setSmsTestBusy] = useState(false);
  const [smsTestResult, setSmsTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const refreshDiagnostics = async () => {
    const [st, srv] = await Promise.all([
      inspectPhoneCapabilitiesStatus(),
      getServerWebPushStatus(),
    ]);
    setStatus(st);
    setPushServer(srv);
  };

  useEffect(() => {
    void refreshDiagnostics();
    void fetch('/api/sms/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setSmsStatus(data);
      })
      .catch(() => {});
  }, []);

  const handleToggleAlwaysOn = () => {
    const next = !alwaysOn;
    setAlwaysOn(next);
    setAlwaysOnKeepaliveEnabled(next);
    triggerHaptic('selection');
    onFeedback(next ? 'حالت همیشه فعال گوشی روشن شد.' : 'حالت همیشه فعال گوشی خاموش شد.');
  };

  const handleActivateAllAlwaysOn = async () => {
    setTestingNow(true);
    const res = await activateAllPhoneCapabilities();
    if (res.notificationsGranted && !res.pushSubscribed) {
      await subscribePhoneWebPush();
    }
    await refreshDiagnostics();
    setTestResult({ ok: res.notificationsGranted, msg: res.message });
    setTestingNow(false);
    triggerHaptic(res.notificationsGranted ? 'success' : 'light');
    onFeedback(res.message);
  };

  const handleImmediateTest = async () => {
    setTestingNow(true);
    const res = await sendTestPhoneNotificationDetailed(getSavedToothMood());
    await refreshDiagnostics();
    setTestResult({ ok: res.ok, msg: res.message });
    setTestingNow(false);
    triggerHaptic(res.ok ? 'success' : 'light');
    onFeedback(res.message);
  };

  const handleDelayedServerPushTest = async () => {
    setTestingNow(true);
    const srvRes = await sendServerWebPushTest(5);
    if (srvRes.ok) {
      await refreshDiagnostics();
      setTestResult({ ok: true, msg: srvRes.message });
      setTestingNow(false);
      triggerHaptic('success');
      onFeedback(srvRes.message);
      return;
    }
    // Fallback to Service Worker delayed notification if browser does not support Web Push
    const swRes = await scheduleDelayedPhoneNotificationTest(5, getSavedToothMood());
    await refreshDiagnostics();
    setTestResult({ ok: swRes.ok, msg: swRes.message });
    setTestingNow(false);
    triggerHaptic(swRes.ok ? 'success' : 'light');
    onFeedback(swRes.message);
  };

  const handleTestServerSms = async () => {
    const cleanPhone = smsTestPhone.replace(/[^\d+]/g, '');
    if (cleanPhone.length < 10) {
      setSmsTestResult({ ok: false, msg: 'شماره موبایل معتبر وارد کنید.' });
      return;
    }
    setSmsTestBusy(true);
    setSmsTestResult(null);
    try {
      const token = await getFirebaseIdToken();
      const resp = await fetch('/api/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          receptor: cleanPhone,
          message: 'تست اتصال پنل پیامک کلینیک دندانپزشکی مینادنتال ✓',
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        provider?: string;
        error?: string;
        fallbackToDevice?: boolean;
      };
      if (resp.ok && data.ok) {
        setSmsTestResult({
          ok: true,
          msg: `ارسال واقعی از پنل ${SMS_PROVIDER_LABELS[data.provider || ''] || data.provider} موفق بود ✓`,
        });
        triggerHaptic('success');
      } else {
        setSmsTestResult({
          ok: false,
          msg: data.fallbackToDevice
            ? 'پنل پیامک سرور تنظیم نشده؛ ارسال از پیامک گوشی انجام می‌شود.'
            : data.error || 'خطا در ارسال پیامک سرور',
        });
      }
    } catch {
      setSmsTestResult({ ok: false, msg: 'خطا در ارتباط با سرور پیامک.' });
    } finally {
      setSmsTestBusy(false);
    }
  };

  const isPushConnected = Boolean(
    status?.pushSubscribed || (pushServer && pushServer.subscribedDevicesCount > 0)
  );

  return (
    <div className="space-y-3">
      {/* 24/7 Always-On Phone Push & Wake Lock Card */}
      <div className="rounded-2xl bg-gradient-to-br from-rose-50/90 via-violet-50/70 to-amber-50/70 p-3.5 border border-rose-200/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-600 to-violet-600 text-white flex items-center justify-center">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-black text-slate-900 block">
                حالت همیشه فعال گوشی (۲۴ ساعته حتی قفل صفحه)
              </span>
              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                زمان‌بند سرور هر {toPersianDigits(pushServer?.schedulerIntervalMin ?? 1)} دقیقه ·{' '}
                {toPersianDigits(pushServer?.subscribedDevicesCount ?? (isPushConnected ? 1 : 0))} دستگاه متصل
                {pushServer?.durableStoreActive ? ' · ذخیره دائمی ✓' : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshDiagnostics()}
            className="p-1.5 rounded-lg bg-white/80 text-slate-600 border border-slate-200"
            aria-label="به‌روزرسانی وضعیت"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Always-Awake Keepalive Toggle */}
        <div className="rounded-xl bg-white/85 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-violet-600 shrink-0" />
            <span className="text-[11px] font-black text-slate-800 truncate">
              بیدارماندن مطب (Wake Lock + همگام‌سازی پس‌زمینه)
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleAlwaysOn}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0"
            aria-label="تغییر حالت همیشه فعال"
          >
            <span
              className={`w-10 h-6 rounded-full transition-colors relative block ${
                alwaysOn ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                  alwaysOn ? 'left-0.5' : 'left-4.5'
                }`}
              />
            </span>
          </button>
        </div>

        {status && (
          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-black">
            <div
              className={`rounded-xl px-2.5 py-1.5 text-center border ${
                status.permission === 'granted'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-100 text-rose-700 border-rose-200'
              }`}
            >
              نوتیفیکیشن گوشی:{' '}
              {status.permission === 'granted'
                ? 'فعال ✓'
                : status.permission === 'denied'
                ? 'مسدود'
                : 'نیاز به تأیید'}
            </div>
            <div
              className={`rounded-xl px-2.5 py-1.5 text-center border ${
                isPushConnected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-violet-50 text-violet-800 border-violet-200'
              }`}
            >
              پوش ۲۴ ساعته سرور: {isPushConnected ? 'متصل ✓' : 'آماده اتصال'}
            </div>
            <div
              className={`rounded-xl px-2.5 py-1.5 text-center border ${
                status.swActive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              سرویس‌ورکر: {status.swActive ? 'فعال ✓' : 'در انتظار'}
            </div>
            <div
              className={`rounded-xl px-2.5 py-1.5 text-center border ${
                status.persistentStorage
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              حافظه دائمی: {status.persistentStorage ? 'قفل‌شده ✓' : status.isStandalonePwa ? 'نصب PWA ✓' : 'مرورگر'}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {status?.permission !== 'granted' || !isPushConnected ? (
            <button
              type="button"
              disabled={testingNow}
              onClick={() => void handleActivateAllAlwaysOn()}
              className="col-span-2 py-2.5 rounded-xl bg-gradient-to-l from-rose-600 to-violet-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Sparkles className="w-4 h-4" />
              اتصال کامل همیشه فعال (پوش ۲۴ ساعته + گوشی)
            </button>
          ) : null}

          {status?.permission === 'granted' && (
            <>
              <button
                type="button"
                disabled={testingNow}
                onClick={() => void handleImmediateTest()}
                className="py-2.5 px-3 rounded-xl bg-rose-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm"
              >
                <BellRing className="w-3.5 h-3.5" />
                تست فوری گوشی
              </button>
              <button
                type="button"
                disabled={testingNow}
                onClick={() => void handleDelayedServerPushTest()}
                className="py-2.5 px-3 rounded-xl bg-indigo-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Clock className="w-3.5 h-3.5" />
                تست پوش ۵ ثانیه‌ای قفل
              </button>
            </>
          )}
        </div>

        {/* Ultra-compact OS Battery / iOS Home Screen Keepalive Checklist */}
        <div className="rounded-xl bg-white/75 border border-slate-200/70 px-3 py-2 text-[11px] font-bold text-slate-600 space-y-0.5">
          <div>• اندروید: تنظیمات برنامه ← باتری ← «بدون محدودیت / Unrestricted»</div>
          <div>• آیفون: حتماً از آیکون نصب‌شده روی هوم‌اسکرین باز کنید (اعلان قفل صفحه)</div>
        </div>

        {testResult && (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] font-black border ${
              testResult.ok
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {testResult.msg}
          </div>
        )}
      </div>

      {/* Server Iranian SMS Panel Gateway Status & Test */}
      <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-sky-600" />
            <span className="text-xs font-black text-slate-900">پنل پیامک سرور (خودکار)</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
              smsStatus?.configured
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {SMS_PROVIDER_LABELS[smsStatus?.provider || 'device'] || smsStatus?.provider || 'پیامک گوشی'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="tel"
            dir={smsTestPhone ? 'ltr' : 'rtl'}
            value={smsTestPhone}
            onChange={(e) => setSmsTestPhone(e.target.value)}
            placeholder="۰۹۱۲..."
            className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold tabular-nums text-right"
          />
          <button
            type="button"
            disabled={smsTestBusy}
            onClick={() => void handleTestServerSms()}
            className="px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-black flex items-center gap-1 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            تست پیامک
          </button>
        </div>

        {smsTestResult && (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] font-black border ${
              smsTestResult.ok
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {smsTestResult.msg}
          </div>
        )}
      </div>
    </div>
  );
};

/* ==================== 2. CLINIC COMPLIANCE (LICENSES, INSURANCE, EQUIPMENT SERVICE) ==================== */
export const ClinicComplianceTab: React.FC<{
  searchQuery: string;
  isAdminUser: boolean;
  onFeedback: (msg: string) => void;
}> = ({ searchQuery, isAdminUser, onFeedback }) => {
  const { reminderPrefs, updateClinicCatalogs } = useClinic();
  const today = getTodayJalaliKey();
  const items = reminderPrefs.complianceItems ?? [];

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ClinicComplianceCategory>('license');
  const [dueDateKey, setDueDateKey] = useState(() => addJalaliMonths(today, 6));
  const [repeatMonths, setRepeatMonths] = useState<number>(12);
  const [reminderDaysBefore, setReminderDaysBefore] = useState<number>(30);
  const [provider, setProvider] = useState('');

  const filtered = items
    .filter((it) => {
      const q = normalizePersianSearch(searchQuery);
      if (!q) return true;
      return (
        matchesPersianSearch(it.title, q) ||
        matchesPersianSearch(it.provider, q) ||
        matchesPersianSearch(COMPLIANCE_CATEGORY_LABELS[it.category], q)
      );
    })
    .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey));

  const saveLockRef = useRef(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLockRef.current) return;
    if (!title.trim()) return;
    const entry: ClinicComplianceItem = {
      id: securePrefixedId('comp', 10),
      title: title.trim(),
      category,
      dueDateKey,
      repeatMonths: repeatMonths > 0 ? repeatMonths : undefined,
      reminderDaysBefore: Math.max(1, reminderDaysBefore || 30),
      provider: provider.trim() || undefined,
    };
    saveLockRef.current = true;
    try {
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          complianceItems: [...items, entry],
        },
      });
      setTitle('');
      setProvider('');
      setModalOpen(false);
      triggerHaptic('success');
      onFeedback(`یادآور «${entry.title}» ثبت شد.`);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت یادآور انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      saveLockRef.current = false;
    }
  };

  const handleRenew = async (item: ClinicComplianceItem) => {
    const months = item.repeatMonths || 12;
    const nextDue = addJalaliMonths(item.dueDateKey >= today ? item.dueDateKey : today, months);
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        complianceItems: items.map((x) =>
          x.id === item.id ? { ...x, dueDateKey: nextDue } : x
        ),
      },
    });
    triggerHaptic('success');
    onFeedback(`موعد «${item.title}» تا ${formatJalaliDisplay(nextDue)} تمدید شد.`);
  };

  const handleDelete = async (id: string) => {
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        complianceItems: items.filter((x) => x.id !== id),
      },
    });
    triggerHaptic('light');
    onFeedback('مورد حذف شد.');
  };

  return (
    <div className="space-y-2.5">
      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900">مجوزها، بیمه و سرویس تجهیزات</h3>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              {toPersianDigits(items.length)} مورد فعال
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          افزودن
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-6 text-center text-xs font-bold text-slate-400">
          موردی برای مجوز یا سرویس تجهیزات ثبت نشده است
        </div>
      ) : (
        filtered.map((item) => {
          const daysLeft = diffJalaliDays(today, item.dueDateKey);
          const isOverdue = daysLeft < 0;
          const isSoon = daysLeft >= 0 && daysLeft <= item.reminderDaysBefore;
          return (
            <div
              key={item.id}
              className={`rounded-[22px] bg-white/95 border p-3.5 space-y-2.5 ${
                isOverdue
                  ? 'border-rose-300'
                  : isSoon
                  ? 'border-amber-300'
                  : 'border-slate-200/80'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-black">
                    {COMPLIANCE_CATEGORY_LABELS[item.category]}
                  </span>
                  <h4 className="text-sm font-black text-slate-900 mt-1 truncate">{item.title}</h4>
                  <p className="text-[11px] font-bold text-slate-500 tabular-nums mt-0.5">
                    سررسید: {formatJalaliDisplay(item.dueDateKey)}
                    {item.provider ? ` · ${item.provider}` : ''}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                    isOverdue
                      ? 'bg-rose-100 text-rose-700'
                      : isSoon
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {isOverdue
                    ? `${toPersianDigits(Math.abs(daysLeft))} روز گذشته`
                    : daysLeft === 0
                    ? 'امروز'
                    : `${toPersianDigits(daysLeft)} روز مانده`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRenew(item)}
                  className="flex-1 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black flex items-center justify-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  تمدید ({toPersianDigits(item.repeatMonths || 12)} ماه)
                </button>
                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"
                    aria-label="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}

      <GlassBottomSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        confirmOnClose={Boolean(title.trim() || provider.trim())}
        confirmCloseMessage="اطلاعات یادآور هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
        title="ثبت مجوز / بیمه / سرویس دستگاه"
        accentHex="#4F46E5"
        icon={<ShieldCheck className="w-5 h-5" />}
        footer={
          <button
            type="submit"
            form="add-compliance-form"
            className="w-full py-3 rounded-2xl bg-indigo-600 text-white text-sm font-black shadow-md"
          >
            ذخیره یادآور
          </button>
        }
      >
        <form id="add-compliance-form" onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">دسته‌بندی</label>
            <RadioSelectField
              title="دسته‌بندی"
              stackLevel={2}
              value={category}
              onChange={(v) => setCategory(v as ClinicComplianceCategory)}
              options={(Object.keys(COMPLIANCE_CATEGORY_LABELS) as ClinicComplianceCategory[]).map((k) => ({
                value: k,
                label: COMPLIANCE_CATEGORY_LABELS[k],
              }))}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">عنوان</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: تمدید بیمه مسئولیت دکتر / سرویس اتوکلاو"
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ سررسید</label>
              <JalaliDatePicker value={dueDateKey} onChange={setDueDateKey} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">دوره تمدید (ماه)</label>
              <RadioSelectField
                title="دوره تمدید"
                stackLevel={2}
                value={String(repeatMonths)}
                onChange={(v) => setRepeatMonths(Number(v))}
                options={[
                  { value: '3', label: 'هر ۳ ماه' },
                  { value: '6', label: 'هر ۶ ماه' },
                  { value: '12', label: 'سالانه (۱۲ ماه)' },
                  { value: '24', label: 'هر ۲ سال' },
                ]}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">هشدار (روز قبل)</label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(reminderDaysBefore)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setReminderDaysBefore(d ? Math.max(1, Math.min(90, Number(d))) : 1);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">شرکت / مرجع</label>
              <input
                type="text"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="اختیاری"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
              />
            </div>
          </div>
        </form>
      </GlassBottomSheet>
    </div>
  );
};

/* ==================== 3. CALL OUTCOME LOG SHEET FOR EVERY REMINDER CARD ==================== */
export const ReminderFollowupLogModal: React.FC<{
  target: ClinicNotification | null;
  onClose: () => void;
  onFeedback: (msg: string) => void;
}> = ({ target, onClose, onFeedback }) => {
  const { reminderPrefs, activeStaff, updateClinicCatalogs, snoozeReminder, dismissReminder } =
    useClinic();
  const [outcome, setOutcome] = useState<ReminderCallOutcome>('no_answer');
  const [note, setNote] = useState('');
  const [snoozeDays, setSnoozeDays] = useState<number>(0);

  const history: ReminderFollowupLog[] = target
    ? reminderPrefs.reminderFollowups?.[target.id] ?? []
    : [];

  const logLockRef = useRef(false);

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || logLockRef.current) return;
    const entry: ReminderFollowupLog = {
      id: securePrefixedId('flog', 10),
      dateKey: getTodayJalaliKey(),
      time: getCurrentIranTehranTimeHHMM(),
      outcome,
      note: note.trim() || undefined,
      staffName: activeStaff?.name || 'کاربر',
    };
    const nextMap = {
      ...(reminderPrefs.reminderFollowups ?? {}),
      [target.id]: [entry, ...history].slice(0, 15),
    };
    logLockRef.current = true;
    try {
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          reminderFollowups: nextMap,
        },
      });
      if (outcome === 'resolved' && !target.isCustom) {
        await dismissReminder(target.id);
      } else if (snoozeDays > 0 && !target.isCustom) {
        await snoozeReminder(target.id, snoozeDays);
      }
      setNote('');
      setSnoozeDays(0);
      triggerHaptic('success');
      onFeedback(`نتیجه تماس (${CALL_OUTCOME_LABELS[outcome]}) ثبت شد.`);
      onClose();
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت نتیجه پیگیری انجام نشد.');
      }
    } finally {
      logLockRef.current = false;
    }
  };

  return (
    <GlassBottomSheet
      open={Boolean(target)}
      onClose={onClose}
      confirmOnClose={Boolean(note.trim())}
      confirmCloseMessage="یادداشت تماس هنوز ذخیره نشده است. می‌خواهید ببندید؟"
      title="ثبت نتیجه پیگیری / تماس"
      subtitle={target?.title}
      accentHex="#0EA5E9"
      icon={<ClipboardCheck className="w-5 h-5" />}
      footer={
        <button
          type="submit"
          form="reminder-followup-log-form"
          className="w-full py-3 rounded-2xl bg-sky-600 text-white text-sm font-black shadow-md"
        >
          ذخیره نتیجه پیگیری
        </button>
      }
    >
      <form id="reminder-followup-log-form" onSubmit={handleSaveLog} className="space-y-3">
        <ClinicalStepHeader
          step={1}
          title="نتیجه تماس با بیمار و یادداشت کوتاه"
          hint="پاسخ / قول پرداخت / نوبت"
          tone="blue"
        />

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">نتیجه تماس</label>
          <RadioSelectField
            title="نتیجه تماس"
            stackLevel={2}
            value={outcome}
            onChange={(v) => setOutcome(v as ReminderCallOutcome)}
            options={(Object.keys(CALL_OUTCOME_LABELS) as ReminderCallOutcome[]).map((k) => ({
              value: k,
              label: CALL_OUTCOME_LABELS[k],
            }))}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-black text-slate-900"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت کوتاه</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثال: قرار شد شنبه تسویه کند / ساعت ۵ تماس بگیریم"
            className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold"
          />
        </div>

        {!target?.isCustom && outcome !== 'resolved' && (
          <div className="space-y-2 pt-1">
            <ClinicalStepHeader
              step={2}
              title="زمان پیگیری بعدی (تعویق خودکار)"
              hint="بستن یا تعویق"
              tone="emerald"
            />
            <label className="block text-xs font-bold text-slate-600 mb-1">تعویق خودکار پس از ثبت</label>
            <RadioSelectField
              title="تعویق خودکار"
              stackLevel={2}
              value={String(snoozeDays)}
              onChange={(v) => setSnoozeDays(Number(v))}
              options={[
                { value: '0', label: 'بدون تعویق (فعال بماند)' },
                { value: '1', label: 'تعویق تا فردا' },
                { value: '3', label: 'تعویق ۳ روزه' },
                { value: '7', label: 'تعویق ۱ هفته‌ای' },
              ]}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-900"
            />
          </div>
        )}

        {history.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
            <span className="text-[11px] font-black text-slate-500">سوابق پیگیری قبلی</span>
            {history.map((h) => (
              <div
                key={h.id}
                className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2 text-[11px] space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-800">{CALL_OUTCOME_LABELS[h.outcome]}</span>
                  <span className="font-bold text-slate-400 tabular-nums">
                    {formatJalaliDisplay(h.dateKey)} · {toPersianDigits(h.time)}
                  </span>
                </div>
                {h.note && <p className="font-bold text-slate-600">{h.note}</p>}
                <p className="text-[11px] font-bold text-slate-400">ثبت: {h.staffName}</p>
              </div>
            ))}
          </div>
        )}
      </form>
    </GlassBottomSheet>
  );
};
