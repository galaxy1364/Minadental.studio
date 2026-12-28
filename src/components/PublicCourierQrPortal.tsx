import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Loader2,
  PackageCheck,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { LabStage } from '../types/clinic';
import { formatJalaliDisplay, toPersianDigits } from '../utils/jalali';
import {
  fetchPublicLabCourierView,
  PublicLabCourierView,
  submitPublicLabHandover,
} from '../utils/sqlSyncClient';
import { PalmerInline } from './PalmerBadge';

interface PublicCourierQrPortalProps {
  trackingCode: string;
}

const STAGE_LABEL: Record<LabStage, string> = {
  impression: 'قالب‌گیری شده (آماده ارسال)',
  sent: 'ارسال به لابراتوار',
  try_in: 'پرو / ساخت در لابراتوار',
  received: 'تحویل به مطب',
  delivered: 'تحویل نهایی به بیمار',
};

export const PublicCourierQrPortal: React.FC<PublicCourierQrPortalProps> = ({ trackingCode }) => {
  const [order, setOrder] = useState<PublicLabCourierView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [pin, setPin] = useState('');
  const [courierName, setCourierName] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');
  const submitLockRef = useRef(false);

  const loadOrder = () => {
    setLoading(true);
    setError('');
    fetchPublicLabCourierView(trackingCode)
      .then((res) => {
        setOrder(res);
        if (res.courierName) setCourierName(res.courierName);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'سفارش یافت نشد.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackingCode]);

  const handleAction = async (action: 'dispatch_to_lab' | 'receive_at_clinic') => {
    if (!order || submitLockRef.current) return;
    setSubmitError('');
    setDoneMessage('');
    if (order.requiresPin && !pin.trim()) {
      setSubmitError('لطفاً پین تحویل ۴ رقمی را وارد کنید.');
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitPublicLabHandover(trackingCode, {
        pin: pin.trim() || undefined,
        action,
        courierName: courierName.trim() || undefined,
        note: note.trim() || undefined,
      });
      setDoneMessage(
        action === 'dispatch_to_lab'
          ? 'تحویل بسته به پیک و ارسال به لابراتوار ثبت شد.'
          : 'دریافت کار لابراتوار در مطب با موفقیت ثبت شد.'
      );
      setOrder((prev) => (prev ? { ...prev, stage: res.stage } : prev));
      loadOrder();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'خطا در ثبت وضعیت پیک');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading && !order) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4"
      >
        <div className="bg-white dark:bg-slate-900 rounded-[24px] p-7 border border-slate-200 dark:border-slate-800 shadow-sm max-w-md w-full text-center space-y-3">
          <Loader2 className="w-9 h-9 text-amber-500 mx-auto animate-spin" />
          <p className="text-xs font-black text-slate-800 dark:text-slate-100">در حال بارگذاری اطلاعات بارکد لابراتوار...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4"
      >
        <div className="bg-white dark:bg-slate-900 rounded-[24px] p-6 border border-rose-200 dark:border-rose-800/70 shadow-sm max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">کد رهگیری نامعتبر</h1>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{error || 'اطلاعات سفارش یافت نشد.'}</p>
          <button
            type="button"
            onClick={loadOrder}
            className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black transition-colors"
          >
            تلاش مجدد
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 px-3 py-6 sm:py-10"
    >
      <div className="max-w-md mx-auto space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/80 dark:border-amber-800/70 shadow-sm p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1 rounded-xl border border-amber-200 dark:border-amber-800/70 mb-2">
                <FlaskConical className="w-3.5 h-3.5" />
                <span>تأیید تحویل پیک لابراتوار (QR)</span>
              </div>
              <h1 className="text-base font-black text-slate-900 dark:text-slate-100">{order.workType}</h1>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">{order.labName}</p>
            </div>
            <span className="font-mono text-xs font-black px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
              {order.trackingCode}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 p-3 text-xs font-bold">
            <div>
              <span className="text-[11px] text-slate-400 dark:text-slate-400 block">بیمار</span>
              <span className="font-black text-slate-900 dark:text-slate-100">{order.patientDisplayHint}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 dark:text-slate-400 block">شماره دندان (پالمر)</span>
              <PalmerInline code={order.toothPalmer} />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 dark:text-slate-400 block">وضعیت فعلی</span>
              <span className="font-black text-sky-700 dark:text-sky-400">{STAGE_LABEL[order.stage]}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 dark:text-slate-400 block">موعد تحویل</span>
              <span className="font-black text-slate-800 dark:text-slate-200 tabular-nums">
                {order.dueDateKey ? formatJalaliDisplay(order.dueDateKey) : 'نامشخص'}
              </span>
            </div>
          </div>

          {doneMessage && (
            <div role="status" className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-xs font-black text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{doneMessage}</span>
            </div>
          )}

          {submitError && (
            <div role="alert" aria-live="assertive" className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs font-bold text-rose-700 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            {order.requiresPin && (
              <div>
                <label className="flex items-center gap-1 text-[11px] font-black text-slate-700 dark:text-slate-300 mb-1">
                  <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>پین امنیتی تحویل (۴ رقمی) <span className="text-rose-500">*</span></span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  aria-invalid={Boolean(submitError && !pin.trim()) || undefined}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (submitError) setSubmitError('');
                  }}
                  placeholder="پین درج شده روی قبض را وارد کنید"
                  className={`w-full min-h-[44px] px-3 py-2.5 rounded-2xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-black text-center tracking-widest focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                    submitError && !pin.trim()
                      ? 'border-rose-400 dark:border-rose-500'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">نام پیک / تحویل‌گیرنده</label>
              <input
                type="text"
                value={courierName}
                onChange={(e) => setCourierName(e.target.value)}
                placeholder="نام پیک یا مسئول لابراتوار"
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">توضیح تحویل (اختیاری)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثلاً: همراه با قالب و آنتاگونیست"
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting || (order.requiresPin && !pin.trim())}
                onClick={() => handleAction('dispatch_to_lab')}
                className="min-h-[44px] py-3 px-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Truck className="w-4 h-4" />}
                <span>ارسال به لابراتوار</span>
              </button>
              <button
                type="button"
                disabled={submitting || (order.requiresPin && !pin.trim())}
                onClick={() => handleAction('receive_at_clinic')}
                className="min-h-[44px] py-3 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackageCheck className="w-4 h-4" />}
                <span>دریافت در مطب</span>
              </button>
            </div>
          </div>

          {order.stageHistory.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-black text-slate-700 dark:text-slate-300">تاریخچه جابجایی بسته</div>
              {order.stageHistory.slice(-4).reverse().map((h, i) => (
                <div
                  key={`${h.stage}-${i}`}
                  className="text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span>{STAGE_LABEL[h.stage] || h.stage}</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {formatJalaliDisplay(h.dateKey)} {h.time ? `- ${toPersianDigits(h.time)}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-500 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>اطلاعات مالی و شماره تماس بیمار در صفحه پیک نمایش داده نمی‌شود.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
