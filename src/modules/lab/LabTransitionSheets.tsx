import React from 'react';
import { CheckCircle2, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import type { LabPipelineStep } from '../../data/labCatalog';
import type { LabOrder } from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { toPersianDigits } from '../../utils/jalali';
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
}

export const LabStageTransitionSheet: React.FC<LabStageTransitionSheetProps> = ({
  stageMoveModal,
  setStageMoveModal,
  onConfirmStageMove,
}) => {
  const allChecked = Boolean(stageMoveModal && stageMoveModal.checkedItems.every(Boolean));

  return (
    <GlassBottomSheet
      open={Boolean(stageMoveModal)}
      onClose={() => setStageMoveModal(null)}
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
      icon={<ShieldCheck className="w-5 h-5" />}
    >
      {stageMoveModal && (
        <div className="space-y-3">
          {/* Step Transition Summary */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-2 text-xs">
            <div>
              <span className="block text-[11px] font-bold text-slate-400">مرحله مقصد خط روند</span>
              <span className="font-black text-pink-700">
                {toPersianDigits(stageMoveModal.targetSubIdx + 1)}. {stageMoveModal.targetStep.label}
              </span>
            </div>
            <div className="text-left">
              <span className="block text-[11px] font-bold text-slate-400">کد تأیید تحویل</span>
              <span className="font-black text-slate-900 tabular-nums tracking-wider">
                {toPersianDigits(stageMoveModal.handoverPin)}
              </span>
            </div>
          </div>

          {/* Stage-Specific Safety Checklist */}
          <div className="rounded-2xl bg-white border border-pink-200 p-3 space-y-2">
            <p className="text-[11px] font-black text-pink-800">
              مرحله ۱ از ۲: چک‌لیست کنترل کیفیت این مرحله را تأیید کنید
            </p>
            {stageMoveModal.targetStep.checklist.map((item, idx) => (
              <label
                key={item}
                className="flex items-start gap-2 text-xs font-bold text-slate-700 cursor-pointer"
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
                  className="mt-0.5 rounded accent-pink-600 w-4 h-4"
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          {/* Courier SMS Section (Automatically shown when moving to Sent / Courier step) */}
          {(stageMoveModal.targetStep.triggersCourierSms ||
            stageMoveModal.targetStep.stage === 'sent') && (
            <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 text-xs font-black text-amber-900 cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-amber-600" />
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
                  className="rounded accent-amber-600 w-4 h-4"
                />
              </label>
              {stageMoveModal.sendCourierSms && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={stageMoveModal.courierName}
                    onChange={(e) =>
                      setStageMoveModal((prev) =>
                        prev ? { ...prev, courierName: e.target.value } : null
                      )
                    }
                    placeholder="نام پیک"
                    className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                  />
                  <input
                    type="tel"
                    value={stageMoveModal.courierPhone}
                    onChange={(e) =>
                      setStageMoveModal((prev) =>
                        prev ? { ...prev, courierPhone: e.target.value } : null
                      )
                    }
                    placeholder="موبایل پیک (۰۹...)"
                    className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت ثبت در تاریخچه (اختیاری)</label>
            <input
              type="text"
              value={stageMoveModal.note}
              onChange={(e) =>
                setStageMoveModal((prev) => (prev ? { ...prev, note: e.target.value } : null))
              }
              placeholder="مثلاً: مارجین چک شد، رنگ عالی..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
            />
          </div>

          {/* Strict Two-Step Lock Buttons */}
          {!stageMoveModal.step1Confirmed ? (
            <div className="space-y-1.5">
              {!allChecked && (
                <p className="text-[11px] font-bold text-amber-700 text-center">
                  برای فعال‌شدن دکمه، تمام موارد چک‌لیست کنترل کیفیت را تیک بزنید.
                </p>
              )}
              <button
                type="button"
                disabled={!allChecked}
                onClick={() => {
                  triggerHaptic('selection');
                  setStageMoveModal((prev) => (prev ? { ...prev, step1Confirmed: true } : null));
                }}
                className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
              >
                تأیید مرحله اول (آماده ثبت نهایی)
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-black text-emerald-800 text-center">
                مرحله اول تأیید شد ✓ — برای جلوگیری از خطا، روی دکمه زیر کلیک نهایی کنید
              </div>
              <button
                type="button"
                onClick={() => void onConfirmStageMove()}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {stageMoveModal.sendCourierSms &&
                  (stageMoveModal.targetStep.triggersCourierSms ||
                    stageMoveModal.targetStep.stage === 'sent')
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
}) => {
  return (
    <GlassBottomSheet
      open={Boolean(remakeOrder)}
      onClose={onClose}
      title={remakeOrder ? `برگشت جهت اصلاح — ${remakeOrder.patientName}` : 'برگشت جهت اصلاح'}
      subtitle={remakeOrder ? `${remakeOrder.workType} · ${remakeOrder.labName}` : undefined}
      accentHex="#F59E0B"
      icon={<RotateCcw className="w-5 h-5" />}
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">علت برگشت</label>
          <RadioSelectField
            title="علت برگشت جهت اصلاح"
            value={remakeReasonInput}
            accentHex="#F59E0B"
            stackLevel={1}
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            options={REMAKE_REASONS.map((r) => ({ value: r, label: r }))}
            onChange={(val) => {
              setRemakeReasonInput(val);
              setRemakeStep1Done(false);
            }}
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">موعد تحویل مجدد</label>
          <JalaliDatePicker value={remakeNewDueDate} onChange={setRemakeNewDueDate} />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">توضیحات تکمیلی برای تکنسین</label>
          <textarea
            rows={2}
            value={remakeCustomNote}
            onChange={(e) => setRemakeCustomNote(e.target.value)}
            placeholder="مثلاً: یک درجه روشن‌تر شود یا کانتکت مزیال بسته شود..."
            className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          />
        </div>

        <label className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs font-black text-amber-900 cursor-pointer">
          <span className="flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-amber-600" />
            <span>ارسال پیامک فراخوان پیک جهت تحویل بسته اصلاحی</span>
          </span>
          <input
            type="checkbox"
            checked={remakeSendCourierSms}
            onChange={(e) => setRemakeSendCourierSms(e.target.checked)}
            className="rounded accent-amber-600 w-4 h-4"
          />
        </label>

        {remakeStep1Done && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800 text-center">
            تأیید مرحله اول انجام شد — برای ثبت نهایی برگشت اصلاح و ارسال مجدد کلیک کنید
          </div>
        )}

        <button
          type="submit"
          className={`w-full py-3 rounded-2xl text-white text-sm font-black shadow-md transition ${
            remakeStep1Done
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-amber-500 hover:bg-amber-600'
          }`}
        >
          {remakeStep1Done
            ? 'تأیید نهایی مرحله دوم (ثبت برگشت اصلاح و پیامک پیک)'
            : 'تأیید مرحله اول برگشت جهت اصلاح'}
        </button>
      </form>
    </GlassBottomSheet>
  );
};
