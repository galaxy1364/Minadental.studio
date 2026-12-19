import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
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
  const [unlockPass, setUnlockPass] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirmPass, setSetupConfirmPass] = useState('');
  const [passError, setPassError] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [localVerified, setLocalVerified] = useState(false);
  const [confirmDispatched, setConfirmDispatched] = useState(false);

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        pending.onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
      badgeBg: 'bg-emerald-50 border-emerald-200 text-emerald-800',
      badgeLabel: 'پیش‌نمایش ثبت جدید',
      icon: <PlusCircle className="w-4 h-4 text-emerald-600" />,
      step2Btn: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20',
      step2Text: 'مرحله ۲: تأیید نهایی و ثبت قطعی اطلاعات',
    },
    update: {
      badgeBg: 'bg-sky-50 border-sky-200 text-sky-800',
      badgeLabel: 'پیش‌نمایش ویرایش و تغییر',
      icon: <Edit3 className="w-4 h-4 text-sky-600" />,
      step2Btn: 'bg-violet-600 hover:bg-violet-700 text-white shadow-violet-600/20',
      step2Text: 'مرحله ۲: تأیید نهایی و اعمال قطعی تغییر',
    },
    delete: {
      badgeBg: 'bg-rose-50 border-rose-200 text-rose-800',
      badgeLabel: pending?.isPatientDelete ? 'قفل محافظت پرونده بیمار' : 'قفل ایمنی حذف رکورد',
      icon: <Lock className="w-4 h-4 text-rose-600" />,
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
            <div className="rounded-2xl bg-rose-950/95 backdrop-blur-md text-white border border-rose-400/50 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(136,19,55,0.35)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-500/25 border border-rose-400/40 flex items-center justify-center shrink-0 text-rose-200">
                  <ShieldAlert className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-black text-rose-200 truncate">
                    محدودیت امنیتی مطب مینادنتال
                  </p>
                  <p className="text-[10.5px] font-semibold text-white/95 mt-0.5 leading-snug">
                    {securityAlertMessage}
                  </p>
                </div>
              </div>
              {onDismissSecurityAlert && (
                <button
                  type="button"
                  onClick={onDismissSecurityAlert}
                  className="p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/10 shrink-0"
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
            <div className="rounded-2xl bg-slate-900/95 backdrop-blur-md text-white border border-emerald-400/40 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(15,23,42,0.28)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 text-emerald-300">
                  <CheckCircle2 className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-black text-emerald-300 truncate">
                    ثبت شد — {committedNotice.actionTitle}
                  </p>
                  <p className="text-[10.5px] font-semibold text-white/90 truncate mt-0.5">
                    {committedNotice.summaryText}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissNotice}
                className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 shrink-0"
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
            className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-2.5 sm:p-4"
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
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="relative z-10 w-full max-w-md rounded-[28px] bg-white border border-slate-200 shadow-[0_20px_50px_rgba(15,23,42,0.25)] overflow-hidden"
            >
              {/* Modal Top Bar */}
              <div className="px-4 pt-3.5 pb-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-black flex items-center gap-1.5 shrink-0 ${
                      kindStyles[pending.kind].badgeBg
                    }`}
                  >
                    {kindStyles[pending.kind].icon}
                    {kindStyles[pending.kind].badgeLabel}
                  </span>
                  <span className="text-xs font-extrabold text-slate-600 truncate">
                    بخش {pending.moduleLabel}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    pending.onCancel();
                  }}
                  className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 text-slate-500 hover:text-slate-800 flex items-center justify-center shrink-0"
                  aria-label="انصراف و بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Action Title & Summary */}
              <div className="px-4 pt-3 pb-2">
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  {pending.actionTitle}
                </h3>
                <p className="text-xs font-semibold text-slate-500 mt-0.5">
                  {pending.summaryText}
                </p>
              </div>

              {/* Patient Archive / Zero-Deletion Policy Warning */}
              {pending.isPatientDelete && (
                <div className="mx-4 mb-1 rounded-2xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-bold text-rose-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    حذف مستقیم پرونده ممنوع است — فقط با رمز مدیر، پشتیبان خودکار و انتقال امن به بایگانی انجام می‌شود.
                  </span>
                </div>
              )}

              {/* Neat Structured Preview Table */}
              <div className="px-4 py-2 max-h-[38vh] overflow-y-auto space-y-1.5">
                <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 divide-y divide-slate-200/60 overflow-hidden">
                  {pending.fields.map((field, idx) => (
                    <div
                      key={`${field.label}-${idx}`}
                      className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                        field.isChanged ? 'bg-amber-50/70' : ''
                      }`}
                    >
                      <span className="font-bold text-slate-500 shrink-0">
                        {field.label}
                        {field.isChanged && (
                          <span className="mr-1 px-1.5 py-0.2 rounded-md bg-amber-200/80 text-amber-900 text-[10px] font-black">
                            تغییریافته
                          </span>
                        )}
                      </span>

                      <div className="flex items-center gap-1.5 min-w-0 justify-end text-left">
                        {field.isChanged && field.beforeValue !== undefined && (
                          <>
                            <span className="text-[11px] font-semibold text-slate-400 line-through truncate max-w-[110px]">
                              {field.isToothPalmer ? (
                                <PalmerBadge code={field.beforeValue} size="sm" />
                              ) : (
                                field.beforeValue
                              )}
                            </span>
                            <ArrowLeft className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          </>
                        )}

                        {field.isToothPalmer ? (
                          <PalmerBadge code={field.afterValue} size="sm" />
                        ) : (
                          <span
                            className={`font-black truncate max-w-[180px] ${
                              field.isChanged
                                ? 'text-amber-950 bg-amber-100/80 px-1.5 py-0.5 rounded-lg'
                                : 'text-slate-800'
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
              <div className="px-4 pt-2.5 pb-4 bg-slate-50/90 border-t border-slate-100 space-y-2.5">
                {!adminAllowed ? (
                  <div className="space-y-2.5">
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-extrabold text-rose-900 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-rose-600 shrink-0" />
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
                      className="w-full py-2.5 px-3 rounded-2xl bg-slate-900 text-white text-xs font-black"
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
                          stepOneUnlocked ? 'text-emerald-700' : 'text-violet-700'
                        }`}
                      >
                        {stepOneUnlocked ? (
                          <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-violet-600" />
                        )}
                        {stepOneUnlocked
                          ? 'مرحله ۱ تأیید شد — در انتظار تأیید نهایی'
                          : 'قفل ایمنی دو مرحله‌ای (محافظت از لمس تصادفی)'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-600 tabular-nums">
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
                          className="col-span-8 py-2.5 px-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition active:scale-98"
                        >
                          <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>مرحله ۱: پیش‌نمایش صحیح است (ادامه)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            pending.onCancel();
                          }}
                          className="col-span-4 py-2.5 px-3 rounded-2xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-extrabold transition"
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
                          <div className="rounded-2xl bg-white border border-rose-200 p-3 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-black text-rose-900">
                              <KeyRound className="w-4 h-4 text-rose-600 shrink-0" />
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
                                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-right"
                                />
                                <input
                                  type="password"
                                  value={setupConfirmPass}
                                  onChange={(e) => setSetupConfirmPass(e.target.value)}
                                  placeholder="تکرار رمز جدید"
                                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-right"
                                />
                                {passError && (
                                  <p className="text-[11px] font-bold text-rose-600">{passError}</p>
                                )}
                                <button
                                  type="button"
                                  disabled={passBusy}
                                  onClick={() => void handleSetupPassword()}
                                  className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black disabled:opacity-60"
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
                                    className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-right"
                                  />
                                  <button
                                    type="button"
                                    disabled={passBusy}
                                    onClick={() => void handleUnlockPassword()}
                                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shrink-0 disabled:opacity-60"
                                  >
                                    {passBusy ? '...' : 'باز کردن قفل'}
                                  </button>
                                </div>
                                {passError && (
                                  <p className="text-[11px] font-bold text-rose-600">{passError}</p>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {pending.kind === 'delete' && deleteGateSatisfied && (
                          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 text-[11px] font-bold text-rose-800 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            {pending.isPatientDelete
                              ? 'قفل باز شد — پشتیبان خودکار گرفته و پرونده به بایگانی منتقل می‌شود.'
                              : 'قفل حذف باز شد — آیا از حذف قطعی این مورد اطمینان کامل دارید؟'}
                          </div>
                        )}

                        <div className="grid grid-cols-12 gap-2">
                          <button
                            type="button"
                            disabled={!deleteGateSatisfied || confirmDispatched}
                            onClick={() => {
                              if (confirmDispatched) return;
                              setConfirmDispatched(true);
                              triggerHaptic('success');
                              pending.onConfirmFinal();
                            }}
                            className={`col-span-8 py-2.5 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 shadow-md transition active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed ${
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
                            className="col-span-4 py-2.5 px-3 rounded-2xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-extrabold transition"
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
