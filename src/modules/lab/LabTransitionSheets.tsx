import React from 'react';
import { CheckCircle2, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import type { LabPipelineStep } from '../../data/labCatalog';
import type { LabOrder } from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { isValidLandlineOrMobile } from '../../utils/iranValidation';
import { getTodayJalaliKey, isValidJalaliDateOrder, toPersianDigits } from '../../utils/jalali';
import { REMAKE_REASONS } from './constants';

export interface StageMoveModalState {
  order: LabOrder;
  targetSubIdx: number;
  targetStep: LabPipelineStep;
  handoverPin: string;
  checkedItems: boolean[];
  step1Confirmed: boolean;
  note: string;
  courierName: string;
  courierPhone: string;
  sendCourierSms: boolean;
}

interface LabStageTransitionSheetProps {
  stageMoveModal: StageMoveModalState | null;
  setStageMoveModal: React.Dispatch<React.SetStateAction<StageMoveModalState | null>>;
  onConfirmStageMove: () => Promise<void>;
  isSubmitting?: boolean;
}

export const LabStageTransitionSheet: React.FC<LabStageTransitionSheetProps> = ({
  stageMoveModal,
  setStageMoveModal,
  onConfirmStageMove,
  isSubmitting = false,
}) => {
  const allChecked = Boolean(stageMoveModal && stageMoveModal.checkedItems.every(Boolean));
  const needsCourierSection = Boolean(
    stageMoveModal &&
      (stageMoveModal.targetStep.triggersCourierSms || stageMoveModal.targetStep.stage === 'sent')
  );
  const courierPhoneTrimmed = stageMoveModal?.courierPhone.trim() || '';
  const courierPhoneInvalid = Boolean(
    needsCourierSection &&
      stageMoveModal?.sendCourierSms &&
      courierPhoneTrimmed &&
      !isValidLandlineOrMobile(courierPhoneTrimmed)
  );
  const courierPhoneMissing = Boolean(
    needsCourierSection && stageMoveModal?.sendCourierSms && !courierPhoneTrimmed
  );

  return (
    <GlassBottomSheet
      open={Boolean(stageMoveModal)}
      onClose={() => setStageMoveModal(null)}
      confirmOnClose={Boolean(stageMoveModal?.checkedItems.some(Boolean))}
      title={
        stageMoveModal
          ? `تأیید دو مرحله‌ای: ${stageMoveModal.targetStep.label}`
          : 'تأیید دو مرحله‌ای مرحله'
      }
      subtitle={
        stageMoveModal
          ? `${stageMoveModal.order.patientName} · ${stageMoveModal.order.workType} (${stageMoveModal.order.labName})`
          : undefined
      }
      accentHex="#EC4899"
      icon={<ShieldCheck className="w-5 h-5" aria-hidden="true" />}
    >
      {stageMoveModal && (
        <div className="space-y-3">
          {/* Step Transition Summary */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2 text-xs">
            <div>
              <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">مرحله مقصد خط روند</span>
              <span className="font-black text-pink-700 dark:text-pink-300">
                {toPersianDigits(stageMoveModal.targetSubIdx + 1)}. {stageMoveModal.targetStep.label}
              </span>
            </div>
            <div className="text-left">
              <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">کد تأیید تحویل</span>
              <span className="font-black text-slate-900 dark:text-slate-100 tabular-nums tracking-wider">
                {toPersianDigits(stageMoveModal.handoverPin)}
              </span>
            </div>
          </div>

          {/* Stage-Specific Safety Checklist */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-800/70 p-3 space-y-2">
            <p className="text-[11px] font-black text-pink-800 dark:text-pink-300">
              مرحله ۱ از ۲: چک‌لیست کنترل کیفیت این مرحله را تأیید کنید
            </p>
            {stageMoveModal.targetStep.checklist.map((item, idx) => (
              <label
                key={item}
                className="flex items-start gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={stageMoveModal.checkedItems[idx] ?? false}
                  onChange={(e) => {
                    const next = [...stageMoveModal.checkedItems];
                    next[idx] = e.target.checked;
                    setStageMoveModal((prev) =>
                      prev
                        ? {
                            ...prev,
                            checkedItems: next,
                            step1Confirmed: next.every(Boolean) ? prev.step1Confirmed : false,
                          }
                        : null
                    );
                  }}
                  className="mt-0.5 rounded accent-pink-600 w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          {/* Courier SMS Section (Automatically shown when moving to Sent / Courier step) */}
          {needsCourierSection && (
            <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 text-xs font-black text-amber-900 dark:text-amber-200 cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>ارسال پیامک فراخوان به پیک لابراتوار</span>
                </span>
                <input
                  type="checkbox"
                  checked={stageMoveModal.sendCourierSms}
                  onChange={(e) =>
                    setStageMoveModal((prev) =>
                      prev ? { ...prev, sendCourierSms: e.target.checked } : null
                    )
                  }
                  className="rounded accent-amber-600 w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                />
              </label>
              {stageMoveModal.sendCourierSms && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-200 mb-1">
                        نام پیک
                      </label>
                      <input
                        type="text"
                        value={stageMoveModal.courierName}
                        onChange={(e) =>
                          setStageMoveModal((prev) =>
                            prev ? { ...prev, courierName: e.target.value } : null
                          )
                        }
                        placeholder="نام پیک"
                        className="w-full min-h-[40px] rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-200 mb-1">
                        شماره تماس پیک
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        dir={stageMoveModal.courierPhone ? 'ltr' : 'rtl'}
                        aria-invalid={courierPhoneInvalid}
                        value={stageMoveModal.courierPhone}
                        onChange={(e) =>
                          setStageMoveModal((prev) =>
                            prev ? { ...prev, courierPhone: e.target.value } : null
                          )
                        }
                        placeholder="۰۹۱۲۱۲۳۴۵۶۷"
                        className={`w-full min-h-[40px] rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs font-bold text-right tabular-nums focus-visible:outline-none focus-visible:ring-2 ${
                          courierPhoneInvalid
                            ? 'border-rose-400 dark:border-rose-600 focus-visible:ring-rose-500'
                            : 'border-amber-200 dark:border-amber-800/70 focus-visible:ring-amber-500'
                        }`}
                      />
                    </div>
                  </div>
                  {courierPhoneInvalid && (
                    <p
                      role="alert"
                      className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-200"
                    >
                      شماره تماس پیک معتبر نیست (موبایل یا تلفن ثابت معتبر وارد کنید).
                    </p>
                  )}
                  {!courierPhoneInvalid && courierPhoneMissing && (
                    <p className="rounded-xl bg-amber-100/70 dark:bg-amber-900/40 border border-amber-300/70 dark:border-amber-700/70 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                      شماره پیک خالی است؛ فقط متن فراخوان برای کپی و ثبت داخلی آماده می‌شود.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">یادداشت ثبت در تاریخچه (اختیاری)</label>
            <input
              type="text"
              value={stageMoveModal.note}
              onChange={(e) =>
                setStageMoveModal((prev) => (prev ? { ...prev, note: e.target.value } : null))
              }
              placeholder="مثلاً: مارجین چک شد، رنگ عالی..."
              className="w-full min-h-[40px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
            />
          </div>

          {/* Strict Two-Step Lock Buttons */}
          {!stageMoveModal.step1Confirmed ? (
            <div className="space-y-1.5">
              {(!allChecked || courierPhoneInvalid) && (
                <p className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-200 text-center">
                  {courierPhoneInvalid
                    ? 'شماره تماس پیک نامعتبر است؛ لطفاً اصلاح کنید یا گزینه ارسال پیامک را بردارید.'
                    : 'برای فعال‌شدن دکمه، تمام موارد چک‌لیست کنترل کیفیت را تیک بزنید.'}
                </p>
              )}
              <button
                type="button"
                disabled={!allChecked || courierPhoneInvalid}
                onClick={() => {
                  triggerHaptic('selection');
                  setStageMoveModal((prev) => (prev ? { ...prev, step1Confirmed: true } : null));
                }}
                className="w-full min-h-[44px] py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                تأیید مرحله اول (آماده ثبت نهایی)
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 text-[11px] font-black text-emerald-800 dark:text-emerald-200 text-center">
                مرحله اول تأیید شد ✓ — برای جلوگیری از خطا، روی دکمه زیر کلیک نهایی کنید
              </div>
              <button
                type="button"
                disabled={courierPhoneInvalid || isSubmitting}
                onClick={() => void onConfirmStageMove()}
                className="w-full min-h-[44px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isSubmitting
                    ? 'در حال ثبت...'
                    : stageMoveModal.sendCourierSms && needsCourierSection
                    ? 'تأیید نهایی مرحله دوم و ارسال پیامک پیک'
                    : 'تأیید نهایی مرحله دوم و ثبت در خط روند'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </GlassBottomSheet>
  );
};

interface LabRemakeSheetProps {
  remakeOrder: LabOrder | null;
  remakeReasonInput: string;
  remakeNewDueDate: string;
  remakeCustomNote: string;
  remakeSendCourierSms: boolean;
  remakeStep1Done: boolean;
  setRemakeReasonInput: (v: string) => void;
  setRemakeNewDueDate: (v: string) => void;
  setRemakeCustomNote: (v: string) => void;
  setRemakeSendCourierSms: (v: boolean) => void;
  setRemakeStep1Done: (v: boolean) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting?: boolean;
}

export const LabRemakeSheet: React.FC<LabRemakeSheetProps> = ({
  remakeOrder,
  remakeReasonInput,
  remakeNewDueDate,
  remakeCustomNote,
  remakeSendCourierSms,
  remakeStep1Done,
  setRemakeReasonInput,
  setRemakeNewDueDate,
  setRemakeCustomNote,
  setRemakeSendCourierSms,
  setRemakeStep1Done,
  onClose,
  onSubmit,
  isSubmitting = false,
}) => {
  const remakeDueInvalid = Boolean(
    remakeNewDueDate && !isValidJalaliDateOrder(getTodayJalaliKey(), remakeNewDueDate)
  );
  const missingReason = !remakeReasonInput.trim();

  return (
    <GlassBottomSheet
      open={Boolean(remakeOrder)}
      onClose={onClose}
      confirmOnClose={Boolean(remakeOrder)}
      title={remakeOrder ? `برگشت جهت اصلاح — ${remakeOrder.patientName}` : 'برگشت جهت اصلاح'}
      subtitle={remakeOrder ? `${remakeOrder.workType} · ${remakeOrder.labName}` : undefined}
      accentHex="#F59E0B"
      icon={<RotateCcw className="w-5 h-5" aria-hidden="true" />}
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
            علت برگشت <span className="text-rose-600">*</span>
          </label>
          <RadioSelectField
            title="علت برگشت جهت اصلاح"
            value={remakeReasonInput}
            placeholder="— انتخاب علت برگشت —"
            accentHex="#F59E0B"
            stackLevel={1}
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            options={REMAKE_REASONS.map((r) => ({ value: r, label: r }))}
            onChange={(val) => {
              setRemakeReasonInput(val);
              setRemakeStep1Done(false);
            }}
          />
          {missingReason && (
            <p className="mt-1 text-[11px] font-bold text-amber-800 dark:text-amber-300">
              انتخاب علت برگشت جهت اصلاح الزامی است.
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
            موعد تحویل مجدد <span className="text-rose-600">*</span>
          </label>
          <JalaliDatePicker value={remakeNewDueDate} onChange={setRemakeNewDueDate} />
          {remakeDueInvalid && (
            <p
              role="alert"
              className="mt-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200"
            >
              موعد تحویل مجدد نمی‌تواند قبل از تاریخ امروز باشد.
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">توضیحات تکمیلی برای تکنسین</label>
          <textarea
            rows={2}
            value={remakeCustomNote}
            onChange={(e) => setRemakeCustomNote(e.target.value)}
            placeholder="مثلاً: یک درجه روشن‌تر شود یا کانتکت مزیال بسته شود..."
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          />
        </div>

        <label className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 px-3 py-2.5 text-xs font-black text-amber-900 dark:text-amber-200 cursor-pointer min-h-[44px]">
          <span className="flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>ارسال پیامک فراخوان پیک جهت تحویل بسته اصلاحی</span>
          </span>
          <input
            type="checkbox"
            checked={remakeSendCourierSms}
            onChange={(e) => setRemakeSendCourierSms(e.target.checked)}
            className="rounded accent-amber-600 w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          />
        </label>

        {remakeStep1Done && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200 text-center">
            تأیید مرحله اول انجام شد — برای ثبت نهایی برگشت اصلاح و ارسال مجدد کلیک کنید
          </div>
        )}

        <button
          type="submit"
          disabled={remakeDueInvalid || missingReason || isSubmitting}
          className={`w-full min-h-[44px] py-3 rounded-2xl text-white text-sm font-black shadow-md transition disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
            remakeStep1Done
              ? 'bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500'
              : 'bg-amber-500 hover:bg-amber-600 focus-visible:ring-amber-500'
          }`}
        >
          {isSubmitting
            ? 'در حال ثبت...'
            : remakeStep1Done
            ? 'تأیید نهایی مرحله دوم (ثبت برگشت اصلاح و پیامک پیک)'
            : 'تأیید مرحله اول برگشت جهت اصلاح'}
        </button>
      </form>
    </GlassBottomSheet>
  );
};
