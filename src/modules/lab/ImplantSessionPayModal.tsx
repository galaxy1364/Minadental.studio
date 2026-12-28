import React from 'react';
import { Wallet } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { ImplantCase, ImplantStage, StaffMember } from '../../types/clinic';
import { computeImplantCaseEconomics } from '../../utils/implantShareCalc';
import { isValidSayadiIdFormat, normalizeSayadiId } from '../../utils/iranValidation';
import { isValidJalaliDateOrder, toEnglishDigits, toPersianDigits } from '../../utils/jalali';
import {
  IMPLANT_STEPS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  shortToman,
} from './constants';

export interface ImplantSessionPayModalProps {
  targetCase: ImplantCase | null;
  doctorShareRules: StaffMember[];
  doctors: StaffMember[];
  docKind: 'payment' | 'check' | 'installment' | 'guarantee_check';
  setDocKind: React.Dispatch<
    React.SetStateAction<'payment' | 'check' | 'installment' | 'guarantee_check'>
  >;
  stage: ImplantStage;
  setStage: React.Dispatch<React.SetStateAction<ImplantStage>>;
  setTitle: React.Dispatch<React.SetStateAction<string>>;
  amount: number;
  setAmount: React.Dispatch<React.SetStateAction<number>>;
  date: string;
  setDate: React.Dispatch<React.SetStateAction<string>>;
  dueDate: string;
  setDueDate: React.Dispatch<React.SetStateAction<string>>;
  method: PaymentMethod | '';
  setMethod: React.Dispatch<React.SetStateAction<PaymentMethod | ''>>;
  bankName: string;
  setBankName: React.Dispatch<React.SetStateAction<string>>;
  checkNumber: string;
  setCheckNumber: React.Dispatch<React.SetStateAction<string>>;
  sayadiId?: string;
  setSayadiId?: React.Dispatch<React.SetStateAction<string>>;
  installmentMonths: number;
  setInstallmentMonths: React.Dispatch<React.SetStateAction<number>>;
  reminderDays: number;
  setReminderDays: React.Dispatch<React.SetStateAction<number>>;
  doctor: string;
  setDoctor: React.Dispatch<React.SetStateAction<string>>;
  note: string;
  setNote: React.Dispatch<React.SetStateAction<string>>;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  isSubmitting?: boolean;
}

export const ImplantSessionPayModal: React.FC<ImplantSessionPayModalProps> = ({
  targetCase,
  doctorShareRules,
  doctors,
  docKind,
  setDocKind,
  stage,
  setStage,
  setTitle,
  amount,
  setAmount,
  date,
  setDate,
  dueDate,
  setDueDate,
  method,
  setMethod,
  bankName,
  setBankName,
  checkNumber,
  setCheckNumber,
  sayadiId = '',
  setSayadiId,
  installmentMonths,
  setInstallmentMonths,
  reminderDays,
  setReminderDays,
  doctor,
  setDoctor,
  note,
  setNote,
  onSubmit,
  onClose,
  isSubmitting = false,
}) => {
  const isCheckDoc = docKind === 'check' || docKind === 'guarantee_check';
  const missingCheckFields = isCheckDoc && (!bankName.trim() || !checkNumber.trim());
  const cleanSayadi = normalizeSayadiId(sayadiId);
  const sayadiInvalid =
    isCheckDoc &&
    cleanSayadi.length > 0 &&
    !isValidSayadiIdFormat(cleanSayadi);
  const dateOrderInvalid =
    docKind !== 'payment' && Boolean(date && dueDate && !isValidJalaliDateOrder(date, dueDate));
  const canSubmit =
    !isSubmitting &&
    amount > 0 &&
    Boolean(doctor) &&
    (docKind !== 'payment' || Boolean(method)) &&
    !missingCheckFields &&
    !sayadiInvalid &&
    !dateOrderInvalid;
  const submitLabel = isSubmitting
    ? 'در حال ثبت...'
    : docKind === 'check'
    ? 'ثبت چک صیادی'
    : docKind === 'guarantee_check'
    ? 'ثبت چک ضمانت'
    : docKind === 'installment'
    ? `ثبت ${toPersianDigits(installmentMonths)} قسط ماهانه`
    : 'ثبت دریافتی';

  return (
    <GlassBottomSheet
      open={Boolean(targetCase)}
      onClose={onClose}
      confirmOnClose={Boolean(amount > 0 || note.trim() || checkNumber.trim() || sayadiId.trim())}
      title="ثبت دریافتی"
      accentHex="#10B981"
      icon={<Wallet className="w-5 h-5" aria-hidden="true" />}
    >
      {targetCase && (
        <form onSubmit={onSubmit} className="space-y-3">
          {(() => {
            const econ = computeImplantCaseEconomics(targetCase, doctorShareRules);
            return (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">هزینه کل</span>
                  <span className="font-black text-cyan-600 dark:text-cyan-400">
                    {shortToman(econ.totalPatientFee)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">دریافتی</span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400">
                    {shortToman(econ.totalPaidByPatient)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">مانده</span>
                  <span className="font-black text-rose-600 dark:text-rose-400">
                    {shortToman(econ.remainingPatientBalance)}
                  </span>
                </div>
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              نوع سند <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <RadioSelectField
              title="نوع سند دریافتی"
              value={docKind}
              accentHex="#10B981"
              stackLevel={1}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              options={[
                { value: 'payment', label: 'نقدی / کارت‌خوان' },
                { value: 'check', label: 'چک صیادی' },
                { value: 'installment', label: 'اقساط ماهانه' },
                { value: 'guarantee_check', label: 'چک ضمانت' },
              ]}
              onChange={(val) => {
                const id = val as
                  | 'payment'
                  | 'check'
                  | 'installment'
                  | 'guarantee_check';
                setDocKind(id);
                const stLabel =
                  IMPLANT_STEPS.find((s) => s.id === stage)?.shortLabel || 'جراحی';
                setTitle(
                  id === 'check'
                    ? `چک ${stLabel} ایمپلنت`
                    : id === 'installment'
                    ? `قسط ${stLabel} ایمپلنت`
                    : id === 'guarantee_check'
                    ? `چک ضمانت ایمپلنت`
                    : `دریافتی ${stLabel} ایمپلنت`
                );
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                مرحله
              </label>
              <RadioSelectField
                title="مرحله ایمپلنت"
                value={stage}
                accentHex="#10B981"
                stackLevel={1}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_STEPS.map((st) => ({
                  value: st.id,
                  label: st.label,
                }))}
                onChange={(val) => {
                  const st = val as ImplantStage;
                  setStage(st);
                  setDoctor(targetCase.stageDoctors?.[st] || targetCase.doctorName);
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                پزشک <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <RadioSelectField
                title="پزشک دریافتی"
                value={doctor}
                placeholder="— انتخاب پزشک —"
                accentHex="#10B981"
                stackLevel={1}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={doctors.map((d) => ({
                  value: d.name,
                  label: d.name,
                }))}
                onChange={(val) => setDoctor(val)}
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                مبلغ (تومان) <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <TomanAmountInput
                value={amount}
                onChange={setAmount}
                inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50 dark:bg-slate-800/70"
              />
            </div>

            {docKind === 'payment' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  روش پرداخت <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <RadioSelectField
                  title="روش پرداخت"
                  value={method}
                  placeholder="— انتخاب روش پرداخت —"
                  accentHex="#10B981"
                  stackLevel={1}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => ({
                    value: m,
                    label: PAYMENT_METHOD_LABELS[m],
                  }))}
                  onChange={(val) => setMethod(val as PaymentMethod | '')}
                />
              </div>
            ) : docKind === 'installment' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  تعداد قسط
                </label>
                <RadioSelectField
                  title="تعداد قسط ماهانه"
                  value={String(installmentMonths)}
                  accentHex="#10B981"
                  stackLevel={1}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[1, 2, 3, 4, 6, 8, 10, 12].map((m) => ({
                    value: String(m),
                    label: `${toPersianDigits(m)} قسط`,
                  }))}
                  onChange={(val) => setInstallmentMonths(Number(val))}
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  بانک <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="ملت، ملی..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              </div>
            )}

            {isCheckDoc && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    شماره چک <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={checkNumber ? toPersianDigits(checkNumber) : ''}
                    onChange={(e) => setCheckNumber(toEnglishDigits(e.target.value))}
                    dir={checkNumber ? 'ltr' : 'rtl'}
                    placeholder="شماره..."
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold text-right tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  />
                </div>
                {setSayadiId && (
                  <div className="col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        شناسه صیادی (۱۶ رقم · اختیاری)
                      </label>
                      <span
                        className={`text-[11px] font-black tabular-nums ${
                          cleanSayadi && isValidSayadiIdFormat(cleanSayadi)
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : cleanSayadi
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {toPersianDigits(cleanSayadi.length)}/۱۶
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={16}
                      aria-invalid={sayadiInvalid}
                      value={cleanSayadi ? toPersianDigits(cleanSayadi) : ''}
                      onChange={(e) => setSayadiId(normalizeSayadiId(e.target.value))}
                      dir={cleanSayadi ? 'ltr' : 'rtl'}
                      placeholder="شناسه ۱۶ رقمی صیادی چک..."
                      className={`w-full rounded-2xl border bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold text-right tabular-nums focus-visible:outline-none focus-visible:ring-2 ${
                        sayadiInvalid
                          ? 'border-rose-400 focus-visible:ring-rose-500'
                          : cleanSayadi && isValidSayadiIdFormat(cleanSayadi)
                          ? 'border-emerald-400 focus-visible:ring-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 focus-visible:ring-emerald-500'
                      }`}
                    />
                    {sayadiInvalid && (
                      <p
                        role="alert"
                        className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400"
                      >
                        شناسه صیادی باید دقیقاً ۱۶ رقم معتبر باشد.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تاریخ <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <JalaliDatePicker value={date} onChange={setDate} />
            </div>

            {docKind !== 'payment' && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    سررسید <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <JalaliDatePicker value={dueDate} onChange={setDueDate} />
                  {dateOrderInvalid && (
                    <p
                      role="alert"
                      className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400"
                    >
                      سررسید نمی‌تواند قبل از تاریخ ثبت باشد.
                    </p>
                  )}
                </div>
                {docKind === 'installment' && amount > 0 && installmentMonths > 1 && (
                  <div className="col-span-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 flex items-center justify-between text-xs tabular-nums">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">
                      مبلغ حدودی هر قسط ({toPersianDigits(installmentMonths)} قسط)
                    </span>
                    <span className="font-black text-emerald-700 dark:text-emerald-300">
                      {shortToman(Math.round(amount / installmentMonths))}
                    </span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    یادآور (روز قبل)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={toPersianDigits(reminderDays)}
                    onChange={(e) => {
                      const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                      setReminderDays(d ? Math.max(0, Math.min(30, Number(d))) : 0);
                    }}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  />
                </div>
              </>
            )}

            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                یادداشت
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="یادداشت..."
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>
          </div>

          {!canSubmit && !isSubmitting && (
            <p
              role={sayadiInvalid || dateOrderInvalid ? 'alert' : 'status'}
              className={`rounded-xl border px-3 py-2 text-[11px] font-bold text-center ${
                sayadiInvalid || dateOrderInvalid
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
              }`}
            >
              {sayadiInvalid
                ? 'شناسه صیادی باید دقیقاً ۱۶ رقم معتبر و غیرتکراری باشد.'
                : dateOrderInvalid
                ? 'تاریخ سررسید نمی‌تواند قبل از تاریخ ثبت سند باشد.'
                : missingCheckFields
                ? 'برای ثبت چک، وارد کردن نام بانک و شماره چک الزامی است.'
                : 'برای ثبت، فیلدهای ستاره‌دار را تکمیل کنید.'}
            </p>
          )}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {submitLabel}
          </button>
        </form>
      )}
    </GlassBottomSheet>
  );
};
