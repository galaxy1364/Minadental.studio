import React, { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { PhoneNotifAndSmsTestPanel } from '../../components/RemindersComplianceAndTestPanel';
import type { CustomReminder, ReminderPrefs } from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { formatJalaliDisplay, toEnglishDigits, toPersianDigits } from '../../utils/jalali';

interface RemindersArchivePanelProps {
  hiddenRemindersCount: number;
  completedCustomReminders: CustomReminder[];
  onRestoreDismissed: () => Promise<void>;
  onToggleCustomReminderDone: (id: string) => Promise<void>;
  onFeedback: (msg: string) => void;
  onErrorFeedback?: (msg: string) => void;
}

export const RemindersArchivePanel: React.FC<RemindersArchivePanelProps> = ({
  hiddenRemindersCount,
  completedCustomReminders,
  onRestoreDismissed,
  onToggleCustomReminderDone,
  onFeedback,
  onErrorFeedback,
}) => {
  const archiveActionLockRef = useRef(false);
  const reportError = onErrorFeedback ?? onFeedback;

  const handleRestore = async () => {
    if (archiveActionLockRef.current) return;
    archiveActionLockRef.current = true;
    try {
      await onRestoreDismissed();
      triggerHaptic('success');
      onFeedback('یادآوری‌های بایگانی‌شده بازگردانی شدند.');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      reportError('بازگردانی یادآوری‌ها انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.');
    } finally {
      archiveActionLockRef.current = false;
    }
  };

  const handleToggleDone = async (id: string) => {
    if (archiveActionLockRef.current) return;
    archiveActionLockRef.current = true;
    try {
      await onToggleCustomReminderDone(id);
      triggerHaptic('success');
      onFeedback('یادآوری به لیست فعال بازگردانده شد.');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      reportError('برگشت وضعیت یادآوری انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.');
    } finally {
      archiveActionLockRef.current = false;
    }
  };

  return (
    <div className="space-y-2.5">
      {hiddenRemindersCount > 0 && (
        <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
            یادآورهای سیستمی بایگانی/تعویق‌شده: {toPersianDigits(hiddenRemindersCount)}
          </span>
          <button
            type="button"
            onClick={() => void handleRestore()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            بازگردانی
          </button>
        </div>
      )}

      {completedCustomReminders.length === 0 ? (
        <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center text-xs font-bold text-slate-400 dark:text-slate-500">
          مورد انجام‌شده‌ای ثبت نشده است.
        </div>
      ) : (
        <div className="space-y-2">
          {completedCustomReminders.map((cr) => (
            <div
              key={cr.id}
              className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-black text-slate-700 dark:text-slate-200 line-through truncate">
                  {cr.title}
                </h4>
                <p className="text-[10.5px] font-bold text-slate-400 dark:text-slate-500 tabular-nums mt-0.5 truncate">
                  {cr.completedAtKey
                    ? `انجام: ${formatJalaliDisplay(cr.completedAtKey)}`
                    : formatJalaliDisplay(cr.dueDateKey)}
                  {cr.assignedToName ? ` · ${cr.assignedToName}` : ''}
                  {cr.patientName ? ` · ${cr.patientName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleDone(cr.id)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70 text-[11px] font-black shrink-0 transition"
              >
                برگشت
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface ReminderSettingsPanelProps {
  reminderPrefs: ReminderPrefs;
  hiddenRemindersCount: number;
  onUpdatePrefs: (next: ReminderPrefs) => Promise<void>;
  onRestoreDismissed: () => Promise<void>;
  onFeedback: (msg: string) => void;
  onErrorFeedback?: (msg: string) => void;
}

const LEAD_TIME_FIELDS: ReadonlyArray<{
  key: keyof ReminderPrefs;
  label: string;
  fallback: number;
}> = [
  { key: 'checkDaysBefore', label: 'چک‌ها', fallback: 3 },
  { key: 'installmentDaysBefore', label: 'اقساط', fallback: 3 },
  { key: 'appointmentDaysBefore', label: 'نوبت‌ها', fallback: 1 },
  { key: 'labDaysBefore', label: 'لابراتوار', fallback: 2 },
  { key: 'implantDaysBefore', label: 'ایمپلنت', fallback: 7 },
  { key: 'inventoryExpiryDaysBefore', label: 'انقضای انبار', fallback: 30 },
  { key: 'insuranceOverdueDays', label: 'پیگیری بیمه (روز)', fallback: 30 },
  { key: 'plannedFollowupDays', label: 'طرح درمان (روز)', fallback: 14 },
  { key: 'expenseDaysBefore', label: 'هزینه‌های ثابت (روز)', fallback: 3 },
  { key: 'recallDaysBefore', label: 'ریکال ۶ ماهه (روز)', fallback: 7 },
];

export const ReminderSettingsPanel: React.FC<ReminderSettingsPanelProps> = ({
  reminderPrefs,
  hiddenRemindersCount,
  onUpdatePrefs,
  onRestoreDismissed,
  onFeedback,
  onErrorFeedback,
}) => {
  const settingsActionLockRef = useRef(false);
  const reportError = onErrorFeedback ?? onFeedback;

  const handleRestoreAll = async () => {
    if (settingsActionLockRef.current) return;
    settingsActionLockRef.current = true;
    try {
      await onRestoreDismissed();
      triggerHaptic('success');
      onFeedback('یادآورهای بایگانی‌شده بازگردانی شدند.');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      reportError('بازگردانی یادآورهای بایگانی‌شده انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.');
    } finally {
      settingsActionLockRef.current = false;
    }
  };

  return (
    <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3.5">
      <h3 className="text-sm font-black text-slate-900 dark:text-slate-50">
        تنظیمات یادآور (روز قبل)
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {LEAD_TIME_FIELDS.map((item) => {
          const curVal =
            (reminderPrefs[item.key] as number | undefined) ?? item.fallback;
          return (
            <div
              key={String(item.key)}
              className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 border border-slate-200/80 dark:border-slate-700/70"
            >
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {item.label}
              </label>
              <input
                key={`${String(item.key)}-${curVal}`}
                type="text"
                inputMode="numeric"
                defaultValue={toPersianDigits(curVal)}
                onBlur={(e) => {
                  const digits = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  const v = digits ? Math.max(0, Math.min(120, Number(digits))) : 0;
                  e.target.value = toPersianDigits(v);
                  if (!Number.isNaN(v) && v !== curVal) {
                    void onUpdatePrefs({
                      ...reminderPrefs,
                      [item.key]: v,
                    });
                  }
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm font-bold tabular-nums bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
          );
        })}
      </div>

      {/* Quiet Hours Settings */}
      <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black text-slate-800 dark:text-slate-100">
            ساعت سکوت اعلان
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(reminderPrefs.quietHoursEnabled)}
            onClick={() => {
              void onUpdatePrefs({
                ...reminderPrefs,
                quietHoursEnabled: !reminderPrefs.quietHoursEnabled,
                quietStartHour: reminderPrefs.quietStartHour ?? 22,
                quietEndHour: reminderPrefs.quietEndHour ?? 8,
              });
            }}
            className={`relative w-11 h-6 rounded-full transition-colors ${
              reminderPrefs.quietHoursEnabled
                ? 'bg-indigo-600'
                : 'bg-slate-300 dark:bg-slate-600'
            }`}
          >
            <span
              className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                reminderPrefs.quietHoursEnabled ? 'left-0.5' : 'left-[22px]'
              }`}
            />
          </button>
        </div>
        {reminderPrefs.quietHoursEnabled && (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                از ساعت
              </label>
              <RadioSelectField
                title="شروع ساعات سکوت"
                stackLevel={1}
                searchable
                value={String(reminderPrefs.quietStartHour ?? 22)}
                onChange={(val) =>
                  void onUpdatePrefs({
                    ...reminderPrefs,
                    quietStartHour: Number(val),
                  })
                }
                options={Array.from({ length: 24 }).map((_, h) => ({
                  value: String(h),
                  label: `${toPersianDigits(String(h).padStart(2, '0'))}:۰۰`,
                }))}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                تا ساعت
              </label>
              <RadioSelectField
                title="پایان ساعات سکوت"
                stackLevel={1}
                searchable
                value={String(reminderPrefs.quietEndHour ?? 8)}
                onChange={(val) =>
                  void onUpdatePrefs({
                    ...reminderPrefs,
                    quietEndHour: Number(val),
                  })
                }
                options={Array.from({ length: 24 }).map((_, h) => ({
                  value: String(h),
                  label: `${toPersianDigits(String(h).padStart(2, '0'))}:۰۰`,
                }))}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>
        )}
      </div>

      <PhoneNotifAndSmsTestPanel onFeedback={onFeedback} />

      {hiddenRemindersCount > 0 && (
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3 border border-slate-200/80 dark:border-slate-700/70 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
            یادآورهای بایگانی‌شده: {toPersianDigits(hiddenRemindersCount)}
          </span>
          <button
            type="button"
            onClick={() => void handleRestoreAll()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
          >
            بازگردانی همه
          </button>
        </div>
      )}
    </div>
  );
};
