import React, { useRef } from 'react';
import { BellPlus, CheckCircle2, Clock, Send, X } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { PersianTimeSelect } from '../../components/PersianTimeSelect';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { OperationTrustBadge } from '../../components/common/OperationTrustBadge';
import type { OperationTrustState } from '../../domain/operationTrust';
import type {
  Appointment,
  ClinicNotification,
  CustomReminder,
  Patient,
  ReminderRecurrence,
  StaffMember,
} from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { buildSmsHref, buildWhatsAppHref } from '../../utils/iosCapabilities';
import { formatJalaliDisplay, toPersianDigits } from '../../utils/jalali';
import { buildSmartPatientOptions, getRecentSmartWorks } from '../../utils/smartWorkflowTracker';

interface ReminderActionSheetsProps {
  remModalOpen: boolean;
  onCloseRemModal: () => void;
  remTitle: string;
  setRemTitle: (val: string) => void;
  remDesc: string;
  setRemDesc: (val: string) => void;
  remPatientId: string;
  setRemPatientId: (val: string) => void;
  remDateKey: string;
  setRemDateKey: (val: string) => void;
  remTime: string;
  setRemTime: (val: string) => void;
  remCategory: CustomReminder['category'] | '';
  setRemCategory: (val: CustomReminder['category'] | '') => void;
  remPriority: CustomReminder['priority'] | '';
  setRemPriority: (val: CustomReminder['priority'] | '') => void;
  remRecurrence: ReminderRecurrence;
  setRemRecurrence: (val: ReminderRecurrence) => void;
  remAssignedStaffId: string;
  setRemAssignedStaffId: (val: string) => void;
  remCategoryLabels: Record<CustomReminder['category'], string>;
  onSaveCustomReminder: (e: React.FormEvent) => void;
  remTrustState?: OperationTrustState;
  remTrustDetail?: string;

  snoozeTarget: ClinicNotification | null;
  onCloseSnooze: () => void;
  snoozeCustomDate: string;
  setSnoozeCustomDate: (val: string) => void;
  onSnoozeReminder: (id: string, target: number | string) => Promise<unknown> | void;

  batchTomorrowOpen: boolean;
  onCloseBatchTomorrow: () => void;
  tomorrowKey: string;
  tomorrowAppointments: Appointment[];
  batchSentIds: Record<string, boolean>;
  setBatchSentIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;

  patients: Patient[];
  staff: StaffMember[];
  onFeedback: (msg: string) => void;
  onErrorFeedback?: (msg: string) => void;

  photoPreviewModal: { title: string; url: string } | null;
  onClosePhotoPreview: () => void;
}

export const ReminderActionSheets: React.FC<ReminderActionSheetsProps> = ({
  remModalOpen,
  onCloseRemModal,
  remTitle,
  setRemTitle,
  remDesc,
  setRemDesc,
  remPatientId,
  setRemPatientId,
  remDateKey,
  setRemDateKey,
  remTime,
  setRemTime,
  remCategory,
  setRemCategory,
  remPriority,
  setRemPriority,
  remRecurrence,
  setRemRecurrence,
  remAssignedStaffId,
  setRemAssignedStaffId,
  remCategoryLabels,
  onSaveCustomReminder,
  remTrustState,
  remTrustDetail,
  snoozeTarget,
  onCloseSnooze,
  snoozeCustomDate,
  setSnoozeCustomDate,
  onSnoozeReminder,
  batchTomorrowOpen,
  onCloseBatchTomorrow,
  tomorrowKey,
  tomorrowAppointments,
  batchSentIds,
  setBatchSentIds,
  patients,
  staff,
  onFeedback,
  onErrorFeedback,
  photoPreviewModal,
  onClosePhotoPreview,
}) => {
  const snoozeLockRef = useRef(false);
  const reportError = onErrorFeedback ?? onFeedback;

  const handleSnooze = async (targetVal: number | string, successMsg: string) => {
    if (!snoozeTarget || snoozeLockRef.current) return;
    snoozeLockRef.current = true;
    try {
      await onSnoozeReminder(snoozeTarget.id, targetVal);
      triggerHaptic('success');
      onFeedback(successMsg);
      onCloseSnooze();
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      reportError('ثبت تعویق یادآور انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.');
    } finally {
      snoozeLockRef.current = false;
    }
  };
  return (
    <>
      {/* ==================== NEW CUSTOM REMINDER SHEET ==================== */}
      <GlassBottomSheet
        open={remModalOpen}
        onClose={onCloseRemModal}
        confirmOnClose={remModalOpen}
        title="یادآوری جدید"
        accentHex="#EF4444"
        icon={<BellPlus className="w-5 h-5" />}
        footer={
          <button
            type="submit"
            form="rem-entry-form"
            className="w-full py-3 rounded-2xl bg-red-500 text-white text-sm font-black hover:bg-red-600 shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            ذخیره
          </button>
        }
      >
        <form id="rem-entry-form" onSubmit={onSaveCustomReminder} className="space-y-3">
          {remTrustState && remTrustState !== 'IDLE' && (
            <OperationTrustBadge state={remTrustState} detail={remTrustDetail || undefined} />
          )}
          {!remPatientId &&
            (() => {
              const latest = getRecentSmartWorks(3).find((w) => w.patientId && w.patientName);
              if (!latest?.patientId) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setRemPatientId(latest.patientId!);
                    if (!remTitle.trim()) {
                      setRemTitle(`پیگیری ${latest.title} — ${latest.patientName}`);
                    }
                  }}
                  className="w-full rounded-2xl bg-sky-50/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 px-3 py-2 flex items-center justify-between gap-2 text-right transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  <span className="text-[11px] font-black text-sky-900 dark:text-sky-200 truncate">
                    پیشنهاد هوشمند: {latest.patientName} · {latest.title}
                  </span>
                  <span className="text-[11px] font-black text-sky-700 dark:text-sky-400 shrink-0">
                    انتخاب سریع
                  </span>
                </button>
              );
            })()}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              عنوان <span className="text-rose-500 font-black">*</span>
            </label>
            <input
              type="text"
              required
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="عنوان یادآوری"
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              شرح
            </label>
            <textarea
              rows={2}
              value={remDesc}
              onChange={(e) => setRemDesc(e.target.value)}
              placeholder="شرح..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              بیمار (اختیاری)
            </label>
            <RadioSelectField
              title="انتخاب بیمار (اختیاری)"
              stackLevel={2}
              searchable
              placeholder="بدون بیمار"
              value={remPatientId}
              onChange={setRemPatientId}
              options={buildSmartPatientOptions(patients, {
                emptyLabel: 'بدون بیمار',
              })}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تاریخ <span className="text-rose-500 font-black">*</span>
              </label>
              <JalaliDatePicker value={remDateKey} onChange={setRemDateKey} required />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                ساعت (۲۴ ساعته)
              </label>
              <PersianTimeSelect
                value={remTime}
                onChange={setRemTime}
                startHour={7}
                endHour={23}
                stepMinutes={15}
                allowEmpty
                emptyLabel="بدون ساعت مشخص"
                ariaLabel="ساعت یادآوری"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                بخش <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="بخش یادآوری"
                stackLevel={2}
                placeholder="— انتخاب بخش —"
                value={remCategory}
                onChange={(val) => setRemCategory(val as CustomReminder['category'] | '')}
                options={[
                  { value: '', label: '— انتخاب بخش —' },
                  ...(Object.keys(remCategoryLabels) as CustomReminder['category'][]).map((k) => ({
                    value: k,
                    label: remCategoryLabels[k],
                  })),
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                اولویت <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="اولویت یادآوری"
                stackLevel={2}
                placeholder="— انتخاب اولویت —"
                value={remPriority}
                onChange={(val) => setRemPriority(val as CustomReminder['priority'] | '')}
                options={[
                  { value: '', label: '— انتخاب اولویت —' },
                  { value: 'low', label: 'عادی' },
                  { value: 'medium', label: 'متوسط' },
                  { value: 'high', label: 'فوری' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تکرار خودکار
              </label>
              <RadioSelectField
                title="تکرار خودکار"
                stackLevel={2}
                value={remRecurrence}
                onChange={(val) => setRemRecurrence(val as ReminderRecurrence)}
                options={[
                  { value: 'none', label: 'بدون تکرار' },
                  { value: 'daily', label: 'روزانه' },
                  { value: 'weekly', label: 'هفتگی' },
                  { value: 'monthly', label: 'ماهانه' },
                  { value: 'yearly', label: 'سالانه' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                ارجاع به پرسنل
              </label>
              <RadioSelectField
                title="ارجاع به پرسنل"
                stackLevel={2}
                placeholder="همه پرسنل"
                value={remAssignedStaffId}
                onChange={setRemAssignedStaffId}
                options={[
                  { value: '', label: 'همه پرسنل' },
                  ...staff
                    .filter((s) => s.active)
                    .map((s) => ({ value: s.id, label: s.name })),
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </form>
      </GlassBottomSheet>

      {/* ==================== SMART SNOOZE SHEET ==================== */}
      <GlassBottomSheet
        open={Boolean(snoozeTarget)}
        onClose={onCloseSnooze}
        confirmOnClose={Boolean(snoozeTarget)}
        title="تعویق هوشمند"
        subtitle={snoozeTarget?.title || ''}
        accentHex="#4F46E5"
        icon={<Clock className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() =>
              void handleSnooze(
                snoozeCustomDate,
                `تا ${formatJalaliDisplay(snoozeCustomDate)} تعویق افتاد.`
              )
            }
            className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            ثبت تعویق به تاریخ انتخابی
          </button>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {[
              { days: 1, label: 'فردا' },
              { days: 3, label: '۳ روز بعد' },
              { days: 7, label: '۱ هفته بعد' },
            ].map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => void handleSnooze(opt.days, `${opt.label} یادآوری می‌شود.`)}
                className="py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              یا تاریخ دلخواه
            </label>
            <JalaliDatePicker value={snoozeCustomDate} onChange={setSnoozeCustomDate} />
          </div>
        </div>
      </GlassBottomSheet>

      {/* ==================== BATCH TOMORROW APPOINTMENTS SMS SHEET ==================== */}
      <GlassBottomSheet
        open={batchTomorrowOpen}
        onClose={onCloseBatchTomorrow}
        title="یادآور گروهی نوبت‌های فردا"
        subtitle={`${formatJalaliDisplay(tomorrowKey)} · ${toPersianDigits(tomorrowAppointments.length)} نوبت`}
        accentHex="#0284C7"
        icon={<Send className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={onCloseBatchTomorrow}
            className="w-full py-3 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            بستن
          </button>
        }
      >
        <div className="space-y-2">
          {tomorrowAppointments.map((apt) => {
            const pat = patients.find((p) => p.id === apt.patientId);
            const phone = apt.patientPhone || pat?.phone || '';
            const msg = `سلام ${apt.patientName} عزیز، یادآوری نوبت فردا (${formatJalaliDisplay(apt.dateKey)}) ساعت ${toPersianDigits(apt.time)} نزد ${apt.doctorName} در کلینیک مینادنتال.`;
            const isSent = Boolean(batchSentIds[apt.id]);
            return (
              <div
                key={apt.id}
                className={`rounded-2xl border p-3 flex items-center justify-between gap-2 ${
                  isSent
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                    : 'bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                    {apt.patientName}
                  </p>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    ساعت {toPersianDigits(apt.time)} · {apt.doctorName}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {phone && (
                    <>
                      <a
                        href={buildSmsHref(phone, msg)}
                        onClick={() => setBatchSentIds((p) => ({ ...p, [apt.id]: true }))}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        پیامک
                      </a>
                      <a
                        href={buildWhatsAppHref(phone, msg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setBatchSentIds((p) => ({ ...p, [apt.id]: true }))}
                        className="px-2.5 py-1.5 rounded-xl bg-green-50 dark:bg-green-950/60 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800 text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
                      >
                        واتساپ
                      </a>
                    </>
                  )}
                  {isSent && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                </div>
              </div>
            );
          })}
        </div>
      </GlassBottomSheet>

      {/* Receipt / Check Photo Lightbox */}
      {photoPreviewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={photoPreviewModal.title}
          className="fixed inset-0 z-[70] bg-slate-950/85 flex items-center justify-center p-4"
          onClick={onClosePhotoPreview}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                {photoPreviewModal.title}
              </span>
              <button
                type="button"
                aria-label="بستن پیش‌نمایش تصویر"
                onClick={onClosePhotoPreview}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-950">
              <img
                src={photoPreviewModal.url}
                alt={photoPreviewModal.title}
                className="w-full max-h-[70vh] object-contain rounded-2xl"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
