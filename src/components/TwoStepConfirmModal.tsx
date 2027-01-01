import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  KeyRound,
  Lock,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { PalmerBadge } from './PalmerBadge';
import { triggerHaptic } from '../utils/haptics';

export interface PreviewFieldItem {
  label: string;
  beforeValue?: string;
  afterValue: string;
  isChanged?: boolean;
  isToothPalmer?: boolean;
}

export interface PendingMutationPreview {
  id: string;
  kind: 'create' | 'update' | 'delete';
  moduleLabel: string;
  actionTitle: string;
  summaryText: string;
  fields: PreviewFieldItem[];
  isAdminUser?: boolean;
  requiresDeletePassword?: boolean;
  isPatientDelete?: boolean;
  hasDeletePassword?: boolean;
  isDeleteUnlocked?: boolean;
  onVerifyDeletePassword?: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onSetupDeletePassword?: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onConfirmFinal: () => void;
  onCancel: () => void;
}

export interface CommittedMutationNotice {
  id: string;
  actionTitle: string;
  summaryText: string;
  kind: 'create' | 'update' | 'delete';
}

interface TwoStepConfirmModalProps {
  pending: PendingMutationPreview | null;
  committedNotice: CommittedMutationNotice | null;
  onDismissNotice: () => void;
  securityAlertMessage?: string | null;
  onDismissSecurityAlert?: () => void;
}

export const TwoStepConfirmModal: React.FC<TwoStepConfirmModalProps> = ({
  pending,
  committedNotice,
  onDismissNotice,
  securityAlertMessage,
  onDismissSecurityAlert,
}) => {
  const [stepOneUnlocked, setStepOneUnlocked] = useState(false);
  const [readyForFinal,setReadyForFinal]=useState(false);
  useEffect(()=>{
    if(!stepOneUnlocked)return;
    const timer=window.setTimeout(()=>setReadyForFinal(true),450);
    return ()=>window.clearTimeout(timer);
  },[stepOneUnlocked]);
  const [unlockPass, setUnlockPass] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirmPass, setSetupConfirmPass] = useState('');
  const [passError, setPassError] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [localVerified, setLocalVerified] = useState(false);
  const [confirmDispatched, setConfirmDispatched] = useState(false);
  const dialog=React.useRef<HTMLDivElement>(null);
  const sent=React.useRef(false);
  useEffect(() => {
    setStepOneUnlocked(false);
    setUnlockPass('');
    setSetupPass('');
    setSetupConfirmPass('');
    setPassError('');
    setPassBusy(false);
    setLocalVerified(false);
    setConfirmDispatched(false);
  }, [pending?.id]);

  useEffect(() => {
    if (!pending) return;
    const previous=document.activeElement as HTMLElement|null;
    const node=dialog.current;
    node?.focus({preventScroll:true});
    const onKeyDown=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        e.preventDefault();e.stopImmediatePropagation();
        if(!sent.current)pending.onCancel();
      }
      if(e.key!=='Tab'||!node)return;
      const els=Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')).filter(t=>t.getClientRects().length);
      const first=els[0],last=els.at(-1);
      if(!first||!last)return;
      if(!els.includes(document.activeElement as HTMLElement)||document.activeElement===(e.shiftKey?first:last)){
        e.preventDefault();(e.shiftKey?last:first).focus();
      }
    };
    window.addEventListener('keydown',onKeyDown,true);
    return ()=>{window.removeEventListener('keydown',onKeyDown,true);if(previous?.isConnected)previous.focus({preventScroll:true})};
  }, [pending]);

  const isDeletePending = pending?.kind === 'delete';
  const adminAllowed = !isDeletePending || pending?.isAdminUser !== false;
  const needsFreshPassword = Boolean(pending?.isPatientDelete);
  const deleteGateSatisfied =
    !isDeletePending ||
    !pending?.requiresDeletePassword ||
    (adminAllowed &&
      (localVerified || (!needsFreshPassword && Boolean(pending?.isDeleteUnlocked))));

  const kindStyles = {
    create: {
      badgeBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200',
      badgeLabel: 'پیش‌نمایش ثبت جدید',
      icon: <PlusCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      step2Btn: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20',
      step2Text: 'تأیید و ثبت',
    },
    update: {
      badgeBg: 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800/70 text-sky-800 dark:text-sky-200',
      badgeLabel: 'پیش‌نمایش ویرایش و تغییر',
      icon: <Edit3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
      step2Btn: 'bg-violet-600 hover:bg-violet-700 text-white shadow-violet-600/20',
      step2Text: 'تأیید و ذخیره تغییرات',
    },
    delete: {
      badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200',
      badgeLabel: pending?.isPatientDelete ? 'قفل محافظت پرونده بیمار' : 'قفل ایمنی حذف رکورد',
      icon: <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
      step2Btn: 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-600/20',
      step2Text: pending?.isPatientDelete
        ? 'مرحله ۲: تأیید نهایی و انتقال به بایگانی'
        : 'مرحله ۲: تأیید نهایی و حذف قطعی',
    },
  };

  const handleUnlockPassword = async () => {
    if (!pending?.onVerifyDeletePassword) return;
    if (!unlockPass.trim()) {
      setPassError('رمز قفل حذف مدیر را وارد کنید.');
      return;
    }
    setPassBusy(true);
    setPassError('');
    try {
      const res = await pending.onVerifyDeletePassword(unlockPass);
      if (res.ok) {
        triggerHaptic('success');
        setLocalVerified(true);
        setUnlockPass('');
      } else {
        triggerHaptic('error');
        setPassError(res.error || 'رمز قفل حذف اشتباه است.');
      }
    } finally {
      setPassBusy(false);
    }
  };

  const handleSetupPassword = async () => {
    if (!pending?.onSetupDeletePassword) return;
    if (setupPass.trim().length < 4) {
      setPassError('رمز قفل حذف باید حداقل ۴ کاراکتر باشد.');
      return;
    }
    if (setupPass.trim() !== setupConfirmPass.trim()) {
      setPassError('تکرار رمز با رمز جدید یکسان نیست.');
      return;
    }
    setPassBusy(true);
    setPassError('');
    try {
      const res = await pending.onSetupDeletePassword(setupPass.trim());
      if (res.ok) {
        triggerHaptic('success');
        if (pending.onVerifyDeletePassword) {
          const v = await pending.onVerifyDeletePassword(setupPass.trim());
          if (v.ok) setLocalVerified(true);
        } else {
          setLocalVerified(true);
        }
        setSetupPass('');
        setSetupConfirmPass('');
      } else {
        triggerHaptic('error');
        setPassError(res.error || 'خطا در ثبت رمز قفل حذف.');
      }
    } finally {
      setPassBusy(false);
    }
  };

  return (
    <>
      {/* Security Lock Alert Banner */}
      <AnimatePresence>
        {securityAlertMessage && (
          <motion.div
            key="sec-alert"
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed top-14 left-2.5 right-2.5 z-[75] max-w-md mx-auto pointer-events-auto"
          >
            <div className="rounded-2xl bg-rose-950 text-white border border-rose-400/50 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(136,19,55,0.35)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-500/25 border border-rose-400/40 flex items-center justify-center shrink-0 text-rose-200">
                  <ShieldAlert className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-black text-rose-200 truncate">
                    محدودیت امنیتی مطب مینادنتال
                  </p>
                  <p className="text-[11px] font-semibold text-white/95 mt-0.5 leading-snug">
                    {securityAlertMessage}
                  </p>
                </div>
              </div>
              {onDismissSecurityAlert && (
                <button
                  type="button"
                  onClick={onDismissSecurityAlert}
                  className="min-w-[36px] min-h-[36px] p-2 rounded-lg text-white/75 hover:text-white hover:bg-white/10 shrink-0 flex items-center justify-center"
                  aria-label="بستن هشدار امنیتی"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Verified Post-Commit Confirmation Banner */}
      <AnimatePresence>
        {committedNotice && (
          <motion.div
            key={committedNotice.id}
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed top-14 left-2.5 right-2.5 z-[70] max-w-md mx-auto pointer-events-auto"
          >
            <div className="rounded-2xl bg-slate-900 text-white border border-emerald-400/40 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(15,23,42,0.28)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 text-emerald-300">
                  <CheckCircle2 className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-black text-emerald-300 truncate">
                    ثبت شد — {committedNotice.actionTitle}
                  </p>
                  <p className="text-[11px] font-semibold text-white/90 truncate mt-0.5">
                    {committedNotice.summaryText}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissNotice}
                className="min-w-[36px] min-h-[36px] p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 shrink-0 flex items-center justify-center"
                aria-label="بستن اعلان"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Two-Step Preview & Admin Delete-Lock Modal */}
      <AnimatePresence>
        {pending && (
          <div
            ref={dialog} tabIndex={-1} className="md-confirm fixed inset-0 flex items-end sm:items-center justify-center"
            role="dialog"
            aria-modal="true"
            aria-label={pending.actionTitle}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                triggerHaptic('light');
                pending.onCancel();
              }}
              className="absolute inset-0 bg-slate-950/55"
            />

            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="md-confirm-panel relative z-10 w-full max-w-md rounded-t-[26px] sm:rounded-[26px] bg-white dark:bg-slate-900 shadow-xl"
            >
              {/* Modal Top Bar */}
              <div className="px-4 pt-3.5 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/60">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-black flex items-center gap-1.5 shrink-0 ${
                      kindStyles[pending.kind].badgeBg
                    }`}
                  >
                    {kindStyles[pending.kind].icon}
                    {kindStyles[pending.kind].badgeLabel}
                  </span>
                  <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300 truncate">
                    بخش {pending.moduleLabel}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    pending.onCancel();
                  }}
                  className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white flex items-center justify-center shrink-0"
                  aria-label="انصراف و بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Action Title & Summary */}
              <div className="px-4 pt-3 pb-2">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100">
                  {pending.actionTitle}
                </h3>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  {pending.summaryText}
                </p>
              </div>

              {/* Patient Archive / Zero-Deletion Policy Warning */}
              {pending.isPatientDelete && (
                <div className="mx-4 mb-1 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-bold text-rose-900 dark:text-rose-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    حذف مستقیم پرونده ممنوع است — فقط با رمز مدیر، پشتیبان خودکار و انتقال امن به بایگانی انجام می‌شود.
                  </span>
                </div>
              )}

              {/* Neat Structured Preview Table */}
                <div className="px-4 py-2">
                <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 divide-y divide-slate-200/60 dark:divide-slate-700/70 overflow-hidden">
                  {pending.fields.map((field, idx) => (
                    <div
                      key={`${field.label}-${idx}`}
                      className={`md-compare px-3 py-2 text-xs ${
                        field.isChanged ? 'bg-amber-50/70 dark:bg-amber-950/35' : ''
                      }`}
                    >
                      <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0">
                        {field.label}
                        {field.isChanged && (
                          <span className="mr-1 px-1.5 py-0.2 rounded-md bg-amber-200/80 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200 text-[11px] font-black">
                            تغییریافته
                          </span>
                        )}
                      </span>

                      <div className="md-diff">
                        {field.isChanged && field.beforeValue !== undefined && (
                          <>
                          <span className="md-before">مقدار قبلی　
                              {field.isToothPalmer ? (
                                <PalmerBadge code={field.beforeValue} size="sm" />
                              ) : (
                                field.beforeValue
                              )}
                            </span>
                          <b>مقدار جدید</b>
                          </>
                        )}

                        {field.isToothPalmer ? (
                          <PalmerBadge code={field.afterValue} size="sm" />
                        ) : (
                          <span
                            className={`font-black ${
                              field.isChanged
                                ? 'text-amber-950 dark:text-amber-100 bg-amber-100/80 dark:bg-amber-900/60 px-1.5 py-0.5 rounded-lg'
                                : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {field.afterValue || '—'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2-Step Safety Verification Controls + Admin Password Gate */}
              <div className="px-4 pt-2.5 pb-4 bg-slate-50/90 dark:bg-slate-800/70 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                {!adminAllowed ? (
                  <div className="space-y-2.5">
                    <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3 text-xs font-extrabold text-rose-900 dark:text-rose-200 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>
                        حذف قفل است — فقط مدیر کلینیک (دکتر مهدی امیری) مجاز به حذف یا باز کردن قفل حذف است.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        pending.onCancel();
                      }}
                      className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-black"
                    >
                      بستن
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Step Progress Indicator */}
                    <div className="flex items-center justify-between text-[11px] font-extrabold">
                      <span
                        className={`flex items-center gap-1 ${
                          stepOneUnlocked ? 'text-emerald-700 dark:text-emerald-300' : 'text-violet-700 dark:text-violet-300'
                        }`}
                      >
                        {stepOneUnlocked ? (
                          <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                        )}
                        {stepOneUnlocked
                          ? 'هنوز ذخیره نشده است'
                          : 'اطلاعات را بررسی کنید'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 tabular-nums">
                        {stepOneUnlocked ? 'مرحله ۲ از ۲' : 'مرحله ۱ از ۲'}
                      </span>
                    </div>

                    {!stepOneUnlocked ? (
                      <div className="grid grid-cols-12 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            setStepOneUnlocked(true);
                          }}
                          className="col-span-8 min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition active:scale-98"
                        >
                          <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>بررسی کردم، ادامه</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            pending.onCancel();
                          }}
                          className="col-span-4 min-h-[44px] py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-extrabold transition"
                        >
                          انصراف
                        </button>
                      </div>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-2.5"
                      >
                        {pending.kind === 'delete' && pending.requiresDeletePassword && !deleteGateSatisfied && (
                          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 p-3 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-black text-rose-900 dark:text-rose-200">
                              <KeyRound className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                              <span>
                                {!pending.hasDeletePassword
                                  ? 'ابتدا رمز قفل حذف مدیر را تعریف کنید'
                                  : pending.isPatientDelete
                                  ? 'برای بایگانی پرونده بیمار، رمز قفل حذف مدیر را وارد کنید'
                                  : 'حذف قفل است — رمز قفل حذف مدیر را وارد کنید'}
                              </span>
                            </div>

                            {!pending.hasDeletePassword ? (
                              <div className="space-y-2">
                                <input
                                  type="password"
                                  value={setupPass}
                                  onChange={(e) => setSetupPass(e.target.value)}
                                  placeholder="رمز جدید قفل حذف مدیر (حداقل ۴ کاراکتر)"
                                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 text-right"
                                />
                                <input
                                  type="password"
                                  value={setupConfirmPass}
                                  onChange={(e) => setSetupConfirmPass(e.target.value)}
                                  placeholder="تکرار رمز جدید"
                                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 text-right"
                                />
                                {passError && (
                                  <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{passError}</p>
                                )}
                                <button
                                  type="button"
                                  disabled={passBusy}
                                  onClick={() => void handleSetupPassword()}
                                  className="w-full min-h-[42px] py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black disabled:opacity-60"
                                >
                                  {passBusy ? 'در حال ثبت...' : 'ثبت رمز و باز کردن قفل حذف'}
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="password"
                                    value={unlockPass}
                                    onChange={(e) => setUnlockPass(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleUnlockPassword();
                                      }
                                    }}
                                    placeholder="رمز قفل حذف مدیر..."
                                    className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 text-right"
                                  />
                                  <button
                                    type="button"
                                    disabled={passBusy}
                                    onClick={() => void handleUnlockPassword()}
                                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs font-black shrink-0 disabled:opacity-60"
                                  >
                                    {passBusy ? '...' : 'باز کردن قفل'}
                                  </button>
                                </div>
                                {passError && (
                                  <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{passError}</p>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {pending.kind === 'delete' && deleteGateSatisfied && (
                          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-1.5 text-[11px] font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                            {pending.isPatientDelete
                              ? 'قفل باز شد — پشتیبان خودکار گرفته و پرونده به بایگانی منتقل می‌شود.'
                              : 'قفل حذف باز شد — آیا از حذف قطعی این مورد اطمینان کامل دارید؟'}
                          </div>
                        )}

                        <div className="grid grid-cols-12 gap-2">
                          <button
                            type="button"
                            disabled={!readyForFinal || !deleteGateSatisfied || confirmDispatched}
                            onClick={() => {
                          if (!readyForFinal || confirmDispatched || sent.current) return;
                          sent.current=true;
                              setConfirmDispatched(true);
                          triggerHaptic('medium');
                              pending.onConfirmFinal();
                            }}
                            className={`col-span-8 min-h-[44px] py-2.5 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 shadow-md transition active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed ${
                              kindStyles[pending.kind].step2Btn
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{kindStyles[pending.kind].step2Text}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              pending.onCancel();
                            }}
                            className="col-span-4 min-h-[44px] py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-extrabold transition"
                          >
                            لغو تغییر
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
