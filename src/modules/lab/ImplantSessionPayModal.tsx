import React from 'react';
import { Wallet } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { ImplantCase, ImplantStage, StaffMember } from '../../types/clinic';
import { computeImplantCaseEconomics } from '../../utils/implantShareCalc';
import { isValidSayadiIdFormat, normalizeSayadiId } from '../../utils/iranValidation';
import { toEnglishDigits, toPersianDigits } from '../../utils/jalali';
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
}) => {
  const cleanSayadi = normalizeSayadiId(sayadiId);
  const sayadiInvalid =
    (docKind === 'check' || docKind === 'guarantee_check') &&
    cleanSayadi.length > 0 &&
    !isValidSayadiIdFormat(cleanSayadi);
  const canSubmit =
    amount > 0 &&
    Boolean(doctor) &&
    (docKind !== 'payment' || Boolean(method)) &&
    !sayadiInvalid;

  return (
    <GlassBottomSheet
      open={Boolean(targetCase)}
      onClose={onClose}
      title="ثبت دریافتی"
      accentHex="#10B981"
      icon={<Wallet className="w-5 h-5" />}
    >
      {targetCase && (
        <form onSubmit={onSubmit} className="space-y-3">
          {(() => {
            const econ = computeImplantCaseEconomics(targetCase, doctorShareRules);
            return (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">هزینه کل</span>
                  <span className="font-black text-cyan-600">
                    {shortToman(econ.totalPatientFee)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">دریافتی</span>
                  <span className="font-black text-emerald-600">
                    {shortToman(econ.totalPaidByPatient)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">مانده</span>
                  <span className="font-black text-rose-600">
                    {shortToman(econ.remainingPatientBalance)}
                  </span>
                </div>
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">نوع سند</label>
            <select
              value={docKind}
              onChange={(e) => {
                const id = e.target.value as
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
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
            >
              <option value="payment">نقدی / کارت‌خوان</option>
              <option value="check">چک صیادی</option>
              <option value="installment">اقساط ماهانه</option>
              <option value="guarantee_check">چک ضمانت</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">مرحله</label>
              <select
                value={stage}
                onChange={(e) => {
                  const st = e.target.value as ImplantStage;
                  setStage(st);
                  setDoctor(targetCase.stageDoctors?.[st] || targetCase.doctorName);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              >
                {IMPLANT_STEPS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پزشک</label>
              <select
                value={doctor}
                onChange={(e) => setDoctor(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              >
                <option value="">— انتخاب پزشک —</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">مبلغ (تومان)</label>
              <TomanAmountInput
                value={amount}
                onChange={setAmount}
                inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
              />
            </div>

            {docKind === 'payment' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  روش پرداخت <span className="text-rose-600">*</span>
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod | '')}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                >
                  <option value="">— انتخاب روش پرداخت —</option>
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            ) : docKind === 'installment' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">تعداد قسط</label>
                <select
                  value={installmentMonths}
                  onChange={(e) => setInstallmentMonths(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                >
                  {[1, 2, 3, 4, 6, 8, 10, 12].map((m) => (
                    <option key={m} value={m}>
                      {toPersianDigits(m)} قسط
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">بانک</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="ملت، ملی..."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                />
              </div>
            )}

            {(docKind === 'check' || docKind === 'guarantee_check') && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">شماره چک</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={checkNumber ? toPersianDigits(checkNumber) : ''}
                    onChange={(e) => setCheckNumber(toEnglishDigits(e.target.value))}
                    dir={checkNumber ? 'ltr' : 'rtl'}
                    placeholder="شماره..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-right tabular-nums"
                  />
                </div>
                {setSayadiId && (
                  <div className="col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-600">
                        شناسه صیادی (۱۶ رقم · اختیاری)
                      </label>
                      <span
                        className={`text-[10.5px] font-black tabular-nums ${
                          cleanSayadi && isValidSayadiIdFormat(cleanSayadi)
                            ? 'text-emerald-700'
                            : cleanSayadi
                            ? 'text-rose-600'
                            : 'text-slate-500'
                        }`}
                      >
                        {toPersianDigits(cleanSayadi.length)}/۱۶
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={16}
                      value={cleanSayadi ? toPersianDigits(cleanSayadi) : ''}
                      onChange={(e) => setSayadiId(normalizeSayadiId(e.target.value))}
                      dir={cleanSayadi ? 'ltr' : 'rtl'}
                      placeholder="شناسه ۱۶ رقمی صیادی چک..."
                      className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold text-right tabular-nums ${
                        sayadiInvalid
                          ? 'border-rose-400'
                          : cleanSayadi && isValidSayadiIdFormat(cleanSayadi)
                          ? 'border-emerald-400'
                          : 'border-slate-200'
                      }`}
                    />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ</label>
              <JalaliDatePicker value={date} onChange={setDate} />
            </div>

            {docKind !== 'payment' && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">سررسید</label>
                  <JalaliDatePicker value={dueDate} onChange={setDueDate} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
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
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black tabular-nums"
                  />
                </div>
              </>
            )}

            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="یادداشت..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              />
            </div>
          </div>

          {!canSubmit && (
            <p className={`text-[11px] font-bold text-center ${sayadiInvalid ? 'text-rose-600' : 'text-slate-500'}`}>
              {sayadiInvalid
                ? 'شناسه صیادی باید دقیقاً ۱۶ رقم معتبر و غیرتکراری باشد.'
                : 'برای ثبت، مبلغ، پزشک و روش پرداخت (در پرداخت نقدی) را مشخص کنید.'}
            </p>
          )}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-sm font-black shadow-md transition"
          >
            ثبت
          </button>
        </form>
      )}
    </GlassBottomSheet>
  );
};
