import { useClinic } from '../context/ClinicContext';
import { paymentKey, paymentScope } from '../utils/paymentRecovery';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import type { FinancialItem } from '../types/clinic';
import {
  computeVariablePlanAllocation,
  getInstallmentPaidAmount,
  normalizeJalaliDateKey,
  parseVariableAmountToman,
  sortPlanInstallments,
  type VariablePaymentMethod,
} from '../domain/variableCollection';
import {
  collectVariableInstallmentPlanApi,
  fetchVariablePlanStateApi,
  type VariableCollectionClientResult,
} from '../utils/sqlSyncClient';
import { formatJalaliDisplay, getTodayJalaliKey, isValidJalaliKey, toPersianDigits } from '../utils/jalali';
import { securePrefixedId } from '../utils/secureId';

interface VariableInstallmentModalProps {
  planId: string;
  patientId: string;
  patientName: string;
  focusedInstallment: FinancialItem;
  planInstallments: readonly FinancialItem[];
  onClose: () => void;
  onCommitted: (result: VariableCollectionClientResult) => void | Promise<void>;
}

const METHOD_OPTIONS: Array<{ value: VariablePaymentMethod; label: string }> = [
  { value: 'cash', label: 'نقدی' },
  { value: 'pos', label: 'کارت‌خوان (POS)' },
  { value: 'card_to_card', label: 'کارت به کارت' },
  { value: 'transfer', label: 'انتقال بانکی' },
];

function fmtToman(value: number): string {
  return toPersianDigits(Math.round(value).toLocaleString('en-US'));
}

export const VariableInstallmentModal: React.FC<VariableInstallmentModalProps> = props => {
  const { activeStaff } = useClinic();
  return <PaymentForm {...props} actor={activeStaff.id}
    key={JSON.stringify([activeStaff.id,props.patientId,props.planId])} />;
};

const PaymentForm: React.FC<VariableInstallmentModalProps & {actor:string}> = ({
  actor,
  planId,
  patientId,
  patientName,
  focusedInstallment,
  planInstallments,
  onClose,
  onCommitted,
}) => {
  const [serverRows, setServerRows] = useState<FinancialItem[] | null>(null);
  const [planRevision, setPlanRevision] = useState<string | null>(null);
  const [loadingRevision, setLoadingRevision] = useState<boolean>(true);
  const [revisionError, setRevisionError] = useState<string>('');

  const effectiveInstallments = serverRows ?? planInstallments;
  const ordered = useMemo(() => sortPlanInstallments(effectiveInstallments), [effectiveInstallments]);
  const effectiveFocused = useMemo(
    () => ordered.find((x) => x.id === focusedInstallment.id) ?? focusedInstallment,
    [ordered, focusedInstallment]
  );
  const focusedPaid = getInstallmentPaidAmount(effectiveFocused);
  const focusedRemaining = Math.max(0, effectiveFocused.amount - focusedPaid);
  const totalOutstanding = useMemo(
    () =>
      ordered.reduce((sum, row) => sum + Math.max(0, row.amount - getInstallmentPaidAmount(row)), 0),
    [ordered]
  );

  const [amountInput, setAmountInput] = useState<string>(focusedRemaining > 0 ? String(focusedRemaining) : '');
  const [paymentMethod, setPaymentMethod] = useState<VariablePaymentMethod>('cash');
  const [paidDateKey, setPaidDateKey] = useState<string>(getTodayJalaliKey());
  const [notes, setNotes] = useState<string>('');
  const [excessConfirmed, setExcessConfirmed] = useState<boolean>(false);
  const [balanceChangedMsg, setBalanceChangedMsg] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [committed, setCommitted] = useState<VariableCollectionClientResult | null>(null);

  const userEditedAmountRef = useRef<boolean>(false);
  const submitLockRef = useRef<boolean>(false);
  const recovery = useRef<{scope:string,key:string|null} | null>(null);
  const generation = useRef(0);
  const closePayment = async () => {
    const saved = recovery.current;
    if (committed && saved?.key) {
      try {
        await paymentKey(saved.scope,{expected:saved.key,next:null});
      } catch {
        // Keep a pending receipt recoverable if storage is unavailable or another tab won.
      }
    }
    onClose();
  };

  const loadAuthoritativeState = useCallback(async () => {
    const request = ++generation.current;
    recovery.current = null;
    setLoadingRevision(true);
    setPlanRevision(null);
    setExcessConfirmed(false);
    setRevisionError('');
    try {
      const scope = await paymentScope(actor,patientId,planId);
      const key = await paymentKey(scope);
      const state = await fetchVariablePlanStateApi(planId,key);
      if (request !== generation.current) return;
      if (state.patientId !== patientId || state.planId !== planId) {
        throw new Error('برنامه اقساط با پرونده بیمار تطابق ندارد.');
      }
      recovery.current = {scope,key};
      if (state.recoveredReceipt) {
        setCommitted(state.recoveredReceipt);
        return;
      }
      const mapped: FinancialItem[] = state.installments.map((inst) => ({
        id: inst.id,
        patientId: state.patientId,
        patientName,
        doctorName: focusedInstallment.doctorName,
        toothPalmer: focusedInstallment.toothPalmer,
        kind: 'installment',
        title: inst.title,
        amount: inst.scheduledAmount,
        dueDateKey: inst.dueDateKey,
        status: inst.status,
        installmentPlanId: state.planId,
        installmentAllocatedAmount: inst.allocatedAmount,
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: focusedInstallment.reminderDaysBefore,
        notes: '',
      }));
      setServerRows(mapped);
      setPlanRevision(state.planRevision);
      const serverFocused = mapped.find((x) => x.id === focusedInstallment.id);
      const serverRem = serverFocused
        ? Math.max(0, serverFocused.amount - getInstallmentPaidAmount(serverFocused))
        : 0;
      const localRem = Math.max(
        0,
        focusedInstallment.amount - getInstallmentPaidAmount(focusedInstallment)
      );
      if (serverRem !== localRem) {
        setBalanceChangedMsg(
          `ماندهٔ این قسط روی سرور تغییر کرده است: ${fmtToman(serverRem)} تومان (قبلاً ${fmtToman(localRem)} تومان).`
        );
      }
      if (!userEditedAmountRef.current) {
        setAmountInput(serverRem > 0 ? String(serverRem) : '');
        setExcessConfirmed(false);
      }
    } catch (err) {
      if (request !== generation.current) return;
      setRevisionError(
        navigator.onLine
          ? err instanceof Error
            ? err.message
            : 'دریافت آخرین وضعیت برنامه اقساط ناموفق بود.'
          : 'برای ثبت دریافت متغیر اقساط، اتصال اینترنت و تأیید سرور الزامی است.'
      );
    } finally {
      if (request === generation.current) setLoadingRevision(false);
    }
  }, [actor, planId, patientId, patientName, focusedInstallment]);

  useEffect(() => {
    void loadAuthoritativeState();
    return () => { generation.current++; recovery.current = null; };
  }, [loadAuthoritativeState]);

  const parsedAmount = useMemo(() => {
    if (!amountInput.trim()) return { ok: false as const, amount: 0, error: '' };
    try {
      const value = parseVariableAmountToman(amountInput);
      return { ok: true as const, amount: value, error: '' };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'مبلغ نامعتبر است.';
      return {
        ok: false as const,
        amount: 0,
        error: raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw,
      };
    }
  }, [amountInput]);

  const normalizedDate = useMemo(() => normalizeJalaliDateKey(paidDateKey), [paidDateKey]);
  const isDateValid = useMemo(() => isValidJalaliKey(normalizedDate), [normalizedDate]);

  const preview = useMemo(() => {
    if (!parsedAmount.ok || parsedAmount.amount <= 0) return null;
    try {
      return computeVariablePlanAllocation(ordered, parsedAmount.amount);
    } catch {
      return null;
    }
  }, [ordered, parsedAmount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || committed) return;
    if (!navigator.onLine) {
      setErrorMsg('برای ثبت دریافت متغیر اقساط، اتصال اینترنت و تأیید سرور الزامی است.');
      return;
    }
    if (loadingRevision || revisionError || !planRevision) {
      setErrorMsg('نسخهٔ معتبر برنامه اقساط از سرور دریافت نشده است. لطفاً مجدداً تلاش کنید.');
      return;
    }
    if (!parsedAmount.ok) {
      setErrorMsg(parsedAmount.error || 'لطفاً مبلغ دریافتی معتبر وارد کنید.');
      return;
    }
    if (!preview || (preview.excessCredit > 0 && !excessConfirmed)) {
      setErrorMsg('ابتدا تخصیص مبلغ و اعتبار مازاد را بررسی و تأیید کنید.');
      return;
    }
    if (!isDateValid) {
      setErrorMsg('تاریخ دریافت شمسی نامعتبر است.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    submitLockRef.current = true;
    try {
      const saved = recovery.current;
      if (!saved || saved.scope !== await paymentScope(actor,patientId,planId)) {
        throw Error('فرم پرداخت را دوباره باز کنید.');
      }
      const key = saved.key ?? securePrefixedId('vp');
      await paymentKey(saved.scope,{expected:saved.key,next:key});
      saved.key = key;
      if (recovery.current !== saved) throw Error('فرم پرداخت تغییر کرده است.');
      const res = await collectVariableInstallmentPlanApi({
        patientId,
        planId,
        amount: parsedAmount.amount,
        currencyUnit: 'TOMAN',
        paymentMethod,
        paidDateKey: normalizedDate,
        notes: notes.trim(),
        expectedPlanRevision: planRevision,
        idempotencyKey: key,
      });
      setCommitted(res);
      setPlanRevision(res.planRevision);
      await onCommitted(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ثبت دریافت انجام نشد.';
      if (msg.includes('CONFLICT_STALE_PLAN_REVISION')) {
        setErrorMsg('برنامه اقساط توسط کاربر دیگری تغییر کرده است. مانده و تخصیص جدید بارگذاری شد؛ لطفاً پیش از تأیید مجدد بازبینی کنید.');
        await loadAuthoritativeState();
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="دریافت مبلغ دلخواه اقساط"
      dir="rtl"
      data-testid="variable-installment-modal"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-[var(--surface-1,#ffffff)] text-[var(--text-1,#0f172a)] border border-[var(--border-subtle,#e2e8f0)] shadow-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle,#e2e8f0)] pb-3">
          <div>
            <h2 className="text-base font-black">دریافت مبلغ دلخواه اقساط</h2>
            <p className="text-xs opacity-75 mt-0.5">{patientName} — کد برنامه: {planId}</p>
          </div>
          <button
            type="button"
            onClick={closePayment}
            aria-label="انصراف"
            className="p-1.5 rounded-lg hover:bg-black/5 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
          <div className="rounded-xl border border-[var(--border-subtle,#e2e8f0)] p-2">
            <div className="opacity-70 font-bold">مبلغ قسط</div>
            <div className="font-black text-xs mt-0.5">{fmtToman(focusedInstallment.amount)} تومان</div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle,#e2e8f0)] p-2">
            <div className="opacity-70 font-bold">مانده این قسط</div>
            <div className="font-black text-xs mt-0.5">{fmtToman(focusedRemaining)} تومان</div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle,#e2e8f0)] p-2">
            <div className="opacity-70 font-bold">مانده کل قرارداد</div>
            <div className="font-black text-xs mt-0.5">{fmtToman(totalOutstanding)} تومان</div>
          </div>
        </div>

        {committed ? (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-black text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{committed.replayed ? 'رسید پرداخت قبلی بازیابی شد' : 'دریافت با موفقیت ثبت شد'}</span>
            </div>
            <div>شناسه رسید: <span className="font-mono">{committed.receiptId}</span></div>
            <div>مبلغ ثبت‌شده: <strong>{fmtToman(committed.amount)} تومان</strong></div>
            <div>مانده پس از دریافت: <strong>{fmtToman(committed.outstandingAfter)} تومان</strong></div>
            {committed.excessCredit > 0 && (
              <div className="text-amber-700 dark:text-amber-300 font-bold">
                اعتبار مازاد ثبت‌شده: {fmtToman(committed.excessCredit)} تومان
              </div>
            )}
            <button
              type="button"
              onClick={closePayment}
              className="w-full mt-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black"
            >
              بستن
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="var-pay-amount" className="block text-xs font-bold">
                مبلغ دریافتی (تومان) *
              </label>
              <input
                id="var-pay-amount"
                name="received-amount"
                type="text"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => {
                  userEditedAmountRef.current = true;
                  setAmountInput(e.target.value);
                  setExcessConfirmed(false);
                  setErrorMsg('');
                }}
                placeholder="مثال: ۵,۰۰۰,۰۰۰"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle,#cbd5e1)] bg-transparent text-sm font-black outline-none focus:ring-2 focus:ring-emerald-500/40"
                disabled={submitting}
                required
              />
              {balanceChangedMsg && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 font-bold">
                  {balanceChangedMsg}
                </p>
              )}
              {parsedAmount.ok && (
                <p className="text-[11px] opacity-75">
                  معادل دقیق: {fmtToman(parsedAmount.amount)} تومان ({fmtToman(parsedAmount.amount * 10)} ریال)
                </p>
              )}
              {!parsedAmount.ok && parsedAmount.error && (
                <p className="text-[11px] text-rose-600 font-bold">{parsedAmount.error}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="var-pay-method" className="block text-xs font-bold">
                  روش پرداخت
                </label>
                <select
                  id="var-pay-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as VariablePaymentMethod)}
                  disabled={submitting}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle,#cbd5e1)] bg-transparent text-xs font-bold"
                >
                  {METHOD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="var-pay-date" className="block text-xs font-bold">
                  تاریخ دریافت (شمسی)
                </label>
                <input
                  id="var-pay-date"
                  type="text"
                  value={paidDateKey}
                  onChange={(e) => setPaidDateKey(e.target.value)}
                  placeholder="1405-10-08"
                  dir="ltr"
                  disabled={submitting}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle,#cbd5e1)] bg-transparent text-xs font-bold text-center"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="var-pay-notes" className="block text-xs font-bold">
                توضیحات
              </label>
              <input
                id="var-pay-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="شماره پیگیری یا یادداشت..."
                disabled={submitting}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--border-subtle,#cbd5e1)] bg-transparent text-xs"
              />
            </div>

            {preview && (
              <div className="rounded-xl border border-[var(--border-subtle,#e2e8f0)] p-3 space-y-2 bg-black/[0.02]">
                <div className="text-xs font-black">پیش‌نمایش تخصیص پرداخت</div>
                <div className="space-y-1 max-h-36 overflow-y-auto text-[11px]">
                  {preview.allocations
                    .filter((a) => a.appliedAmount > 0)
                    .map((a) => (
                      <div key={a.installmentId} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {a.title} ({formatJalaliDisplay(a.dueDateKey)})
                        </span>
                        <span className="font-bold whitespace-nowrap">
                          {fmtToman(a.appliedAmount)} تومان → مانده: {fmtToman(a.remainingAfter)}
                        </span>
                      </div>
                    ))}
                </div>
                <div className="border-t border-[var(--border-subtle,#e2e8f0)] pt-2 flex items-center justify-between text-xs font-black">
                  <span>مانده پس از دریافت</span>
                  <span>{fmtToman(preview.outstandingAfter)} تومان</span>
                </div>
                {preview.excessCredit > 0 && (
                  <div className="rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2.5 py-2 text-[11px] font-bold space-y-1.5">
                    <div>
                      اعتبار مازاد بیمار: {fmtToman(preview.excessCredit)} تومان (به حساب بستانکاری منظور می‌شود)
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={loadingRevision || submitting}
                        checked={excessConfirmed}
                        onChange={(e) => setExcessConfirmed(e.target.checked)}
                        className="rounded border-amber-600"
                      />
                      <span>ثبت مبلغ مازاد به‌عنوان اعتبار/بستانکاری بیمار را تأیید می‌کنم.</span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {(errorMsg || revisionError) && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg || revisionError}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={
                  submitting ||
                  loadingRevision ||
                  !planRevision ||
                  !preview ||
                  Boolean(revisionError) ||
                  !parsedAmount.ok ||
                  !isDateValid ||
                  Boolean(preview && preview.excessCredit > 0 && !excessConfirmed)
                }
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                {(submitting || loadingRevision) && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>ثبت دریافت</span>
              </button>
              <button
                type="button"
                onClick={closePayment}
                disabled={submitting}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--border-subtle,#cbd5e1)] text-xs font-bold hover:bg-black/5"
              >
                انصراف
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
