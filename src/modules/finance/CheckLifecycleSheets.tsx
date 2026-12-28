import React from 'react';
import { ArrowUpRight, QrCode } from 'lucide-react';
import { ClinicalStepHeader } from '../../components/ClinicalStepHeader';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import type { FinancialItem, LabOrder, SayadiCheckStatus } from '../../types/clinic';
import { isValidSayadiIdFormat, normalizeSayadiId } from '../../utils/iranValidation';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../../utils/jalali';

interface CheckLifecycleSheetsProps {
  sayadiTargetCheck: FinancialItem | null;
  onCloseSayadi: () => void;
  sayadiEditId: string;
  setSayadiEditId: (val: string) => void;
  sayadiEditStatus: SayadiCheckStatus;
  setSayadiEditStatus: (val: SayadiCheckStatus) => void;
  sayadiEditBank: string;
  setSayadiEditBank: (val: string) => void;
  sayadiEditBounceReason: string;
  setSayadiEditBounceReason: (val: string) => void;
  onSaveSayadiLifecycle: (e: React.FormEvent) => void;
  onOpenReplaceCheck: (check: FinancialItem) => void;

  endorsingCheck: FinancialItem | null;
  onCloseEndorse: () => void;
  endorseRecipient: string;
  setEndorseRecipient: (val: string) => void;
  endorseLabOrderId: string;
  setEndorseLabOrderId: (val: string) => void;
  labOrders: LabOrder[];
  onConfirmSpendCheck: (e: React.FormEvent) => void;

  shortToman: (val: number) => string;
}

export const CheckLifecycleSheets: React.FC<CheckLifecycleSheetsProps> = ({
  sayadiTargetCheck,
  onCloseSayadi,
  sayadiEditId,
  setSayadiEditId,
  sayadiEditStatus,
  setSayadiEditStatus,
  sayadiEditBank,
  setSayadiEditBank,
  sayadiEditBounceReason,
  setSayadiEditBounceReason,
  onSaveSayadiLifecycle,
  onOpenReplaceCheck,
  endorsingCheck,
  onCloseEndorse,
  endorseRecipient,
  setEndorseRecipient,
  endorseLabOrderId,
  setEndorseLabOrderId,
  labOrders,
  onConfirmSpendCheck,
  shortToman,
}) => {
  const hasUnpaidLab = labOrders.some((l) => l.paymentStatus !== 'paid');
  const cleanSayadi = normalizeSayadiId(sayadiEditId);
  const isSayadiInvalid = cleanSayadi.length > 0 && !isValidSayadiIdFormat(cleanSayadi);

  return (
    <>
      {/* ==================== SAYADI CHECK LIFECYCLE SHEET ==================== */}
      <GlassBottomSheet
        open={Boolean(sayadiTargetCheck)}
        onClose={onCloseSayadi}
        confirmOnClose={Boolean(sayadiTargetCheck)}
        title="چرخه چک صیادی"
        subtitle={
          sayadiTargetCheck
            ? `${sayadiTargetCheck.patientName} · ${shortToman(sayadiTargetCheck.amount)}`
            : ''
        }
        accentHex="#0284C7"
        icon={<QrCode className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {isSayadiInvalid && (
              <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 text-center">
                الزامی: شناسه صیادی در صورت ورود باید دقیقاً ۱۶ رقم معتبر باشد ({toPersianDigits(cleanSayadi.length)}/۱۶).
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                form="fin-sayadi-form"
                disabled={isSayadiInvalid}
                className="flex-1 min-h-[44px] py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition"
              >
                ذخیره وضعیت صیاد
              </button>
              {sayadiTargetCheck &&
                (sayadiTargetCheck.status === 'pending' ||
                  sayadiTargetCheck.status === 'bounced') && (
                  <button
                    type="button"
                    onClick={() => onOpenReplaceCheck(sayadiTargetCheck)}
                    className="min-h-[44px] px-4 py-3 rounded-2xl bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 text-xs font-black whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                  >
                    جایگزینی چک
                  </button>
                )}
            </div>
          </div>
        }
      >
        <form id="fin-sayadi-form" onSubmit={onSaveSayadiLifecycle} className="space-y-3">
          {sayadiTargetCheck && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 p-3 space-y-1 text-xs font-bold tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">مبلغ چک</span>
                <strong className="font-black text-amber-600 dark:text-amber-400">
                  {shortToman(sayadiTargetCheck.amount)}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">سررسید</span>
                <strong className="font-black text-cyan-700 dark:text-cyan-400">
                  {formatJalaliDisplay(sayadiTargetCheck.dueDateKey)}
                </strong>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                شناسه صیادی (۱۶ رقم)
              </label>
              <span
                className={`text-[11px] font-black tabular-nums ${
                  sayadiEditId && isValidSayadiIdFormat(sayadiEditId)
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : sayadiEditId
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-sky-700 dark:text-sky-400'
                }`}
              >
                {toPersianDigits(cleanSayadi.length)}/۱۶
              </span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={16}
              value={sayadiEditId ? toPersianDigits(cleanSayadi) : ''}
              onChange={(e) => setSayadiEditId(normalizeSayadiId(e.target.value))}
              dir={sayadiEditId ? 'ltr' : 'rtl'}
              placeholder="شناسه ۱۶ رقمی صیاد"
              className={`w-full rounded-2xl border bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm font-black tracking-wider text-right tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                sayadiEditId && !isValidSayadiIdFormat(sayadiEditId)
                  ? 'border-rose-400 dark:border-rose-500'
                  : sayadiEditId && isValidSayadiIdFormat(sayadiEditId)
                  ? 'border-emerald-400 dark:border-emerald-500'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              مرحله صیاد <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <RadioSelectField
              title="مرحله صیاد"
              stackLevel={2}
              value={sayadiEditStatus}
              onChange={(val) => setSayadiEditStatus(val as SayadiCheckStatus)}
              options={[
                { value: 'unregistered', label: 'ثبت‌نشده' },
                { value: 'registered', label: 'ثبت در صیاد' },
                { value: 'confirmed', label: 'تأیید صیادی' },
                { value: 'deposited', label: 'واگذار به بانک' },
                { value: 'cleared', label: 'پاس‌شده' },
                { value: 'bounced', label: 'برگشتی / واخواست' },
              ]}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          {sayadiEditStatus === 'deposited' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                بانک واگذاری
              </label>
              <input
                type="text"
                value={sayadiEditBank}
                onChange={(e) => setSayadiEditBank(e.target.value)}
                placeholder="نام بانک یا شعبه"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              />
            </div>
          )}

          {sayadiEditStatus === 'bounced' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                علت برگشت
              </label>
              <RadioSelectField
                title="علت برگشت چک"
                stackLevel={2}
                placeholder="انتخاب علت"
                value={sayadiEditBounceReason}
                onChange={setSayadiEditBounceReason}
                options={[
                  { value: '', label: 'انتخاب علت' },
                  { value: 'کسری موجودی', label: 'کسری موجودی' },
                  { value: 'عدم مطابقت امضا', label: 'عدم مطابقت امضا' },
                  { value: 'عدم ثبت در سامانه صیاد', label: 'عدم ثبت در سامانه صیاد' },
                  { value: 'مسدودی حساب', label: 'مسدودی حساب' },
                  { value: 'سایر', label: 'سایر' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          )}
        </form>
      </GlassBottomSheet>

      {/* ==================== ENDORSE / SPEND CHECK SHEET ==================== */}
      <GlassBottomSheet
        open={Boolean(endorsingCheck)}
        onClose={() => {
          onCloseEndorse();
          setEndorseLabOrderId('');
        }}
        confirmOnClose={Boolean(endorseRecipient.trim() || endorseLabOrderId)}
        title="خرج کردن چک پاس‌شدنی"
        subtitle={
          endorsingCheck
            ? `${endorsingCheck.patientName} · ${formatToman(endorsingCheck.amount)}`
            : ''
        }
        accentHex="#0D9488"
        icon={<ArrowUpRight className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!endorseRecipient.trim() && (
              <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 text-center">
                الزامی: نام گیرنده نهایی چک را وارد کنید.
              </p>
            )}
            <button
              type="submit"
              form="fin-endorse-form"
              disabled={!endorseRecipient.trim()}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 transition"
            >
              تأیید و ثبت خرج چک
            </button>
          </div>
        }
      >
        <form id="fin-endorse-form" onSubmit={onConfirmSpendCheck} className="space-y-3">
          <ClinicalStepHeader
            step={1}
            title="بابت چه موردی خرج می‌شود؟"
            hint="انتخاب سریع گیرنده"
            tone="emerald"
          />
          <div>
            <RadioSelectField
              title="بابت خرج چک"
              stackLevel={2}
              placeholder="انتخاب..."
              value={
                ['لابراتوار', 'تجهیزات', 'پزشک همکار', 'هزینه مطب'].includes(endorseRecipient)
                  ? endorseRecipient
                  : ''
              }
              onChange={(v) => {
                if (!v) return;
                setEndorseRecipient(v);
                if (v !== 'لابراتوار') setEndorseLabOrderId('');
              }}
              options={[
                { value: '', label: 'انتخاب...' },
                { value: 'لابراتوار', label: 'لابراتوار' },
                { value: 'تجهیزات', label: 'تجهیزات' },
                { value: 'پزشک همکار', label: 'پزشک همکار' },
                { value: 'هزینه مطب', label: 'هزینه مطب' },
              ]}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
          {hasUnpaidLab && (
            <div className="space-y-1.5">
              <ClinicalStepHeader
                step={2}
                title="اتصال به فاکتور لابراتوار (اختیاری)"
                hint="تسویه خودکار فاکتور"
                tone="pink"
              />
              <RadioSelectField
                title="اتصال به فاکتور لابراتوار"
                stackLevel={2}
                searchable
                placeholder="بدون اتصال"
                value={endorseLabOrderId}
                onChange={(lid) => {
                  setEndorseLabOrderId(lid);
                  const found = labOrders.find((l) => l.id === lid);
                  if (found) setEndorseRecipient(`لابراتوار ${found.labName}`);
                }}
                options={[
                  { value: '', label: 'بدون اتصال' },
                  ...labOrders
                    .filter((l) => l.paymentStatus !== 'paid')
                    .map((l) => ({
                      value: l.id,
                      label: `${l.labName} · ${l.patientName}`,
                      subtitle: `${l.workType} — ${shortToman(l.cost)}`,
                    })),
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <ClinicalStepHeader
              step={hasUnpaidLab ? 3 : 2}
              title="نام گیرنده نهایی و تأیید خرج چک"
              tone="emerald"
            />
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              نام گیرنده نهایی <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={endorseRecipient}
              onChange={(e) => setEndorseRecipient(e.target.value)}
              placeholder="نام شخص، لابراتوار یا فروشنده..."
              className={`w-full rounded-2xl border bg-white dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                !endorseRecipient.trim()
                  ? 'border-amber-300 dark:border-amber-700'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            />
          </div>
        </form>
      </GlassBottomSheet>
    </>
  );
};
