import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownCircle,
  CheckCircle2,
  Cpu,
  Layers,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';
import { toPersianDigits } from '../utils/jalali';
import { triggerHaptic } from '../utils/haptics';
import { formatBuildTimeJalali, useLiveBuildSync } from '../utils/pwaUpdater';

interface BuildSyncModalProps {
  open: boolean;
  onClose: () => void;
}

export const BuildSyncModal: React.FC<BuildSyncModalProps> = ({ open, onClose }) => {
  const {
    localBuild,
    remoteBuild,
    isChecking,
    isUpdateAvailable,
    isSynced,
    lastChecked,
    checkNow,
    forceSyncNow,
  } = useLiveBuildSync();

  const [purging, setPurging] = useState(false);

  const handleForceSync = async () => {
    triggerHaptic('medium');
    setPurging(true);
    await forceSyncNow();
  };

  const handleCheckNow = async () => {
    triggerHaptic('selection');
    await checkNow();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="شناسه بیلد و همگام‌سازی نسخه مطب"
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-2 sm:p-4"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onClose}
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }}
            className="relative z-10 w-full max-w-lg rounded-3xl bg-white/98 backdrop-blur-2xl p-4 sm:p-6 shadow-2xl border border-slate-200/90 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            {/* Top Sheet Drag Handle on mobile */}
            <div className="mx-auto w-12 h-1 rounded-full bg-slate-300 sm:hidden" />

            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <ExpressiveToothMascot
                  mood={isUpdateAvailable ? 'surprised' : 'happy'}
                  size={44}
                  showSparkles={false}
                  label="دندان مینادنتال"
                />
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    شناسه بیلد و همگام‌سازی گوشی
                  </h3>
                  <p className="text-xs font-bold text-slate-500">
                    بررسی و دریافت آخرین تغییرات و پچ‌های مطب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن پنجره بیلد"
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Main Build Card */}
            <div className="rounded-2xl p-4 bg-gradient-to-br from-violet-50 via-indigo-50/50 to-sky-50 border border-violet-200/80 space-y-3">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-xs font-black text-violet-900">شماره بیلد فعال روی این گوشی:</p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl sm:text-3xl font-black text-violet-950 tabular-nums">
                      بیلد {toPersianDigits(localBuild.versionCode)}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-violet-200/70 text-violet-800 text-xs font-black">
                      نسخه {toPersianDigits(localBuild.version)}
                    </span>
                  </div>
                </div>

                <div
                  className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-black ${
                    isUpdateAvailable
                      ? 'bg-amber-100 border-amber-300 text-amber-900 animate-pulse'
                      : isSynced
                      ? 'bg-emerald-100/90 border-emerald-300 text-emerald-950'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isUpdateAvailable
                        ? 'bg-amber-600 animate-ping'
                        : isSynced
                        ? 'bg-emerald-600'
                        : 'bg-slate-500'
                    }`}
                  />
                  <span>
                    {isUpdateAvailable
                      ? 'نسخه جدید موجود است'
                      : isSynced
                      ? 'همگام با آخرین کدهای سرور'
                      : 'در حال بررسی سرور...'}
                  </span>
                </div>
              </div>

              {/* Build Timestamp */}
              <div className="pt-2 border-t border-violet-200/60 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-1 text-slate-600">
                <span className="font-bold">تاریخ و ساعت انتشار این نسخه:</span>
                <span className="font-black text-violet-950 dir-rtl">
                  {formatBuildTimeJalali(localBuild.buildTime)}
                </span>
              </div>
            </div>

            {/* Server Status & Update Available Notice */}
            {isUpdateAvailable && remoteBuild && (
              <div className="rounded-2xl p-4 bg-amber-50 border-2 border-amber-300 text-amber-950 space-y-2.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  <p className="text-xs sm:text-sm font-black">
                    نسخه جدیدتری روی سرور کلینیک آماده نصب است!
                  </p>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed font-semibold">
                  شماره بیلد موجود روی سرور{' '}
                  <strong className="font-black text-amber-950">
                    {toPersianDigits(remoteBuild.versionCode)}
                  </strong>{' '}
                  است. گوشی شما در حال حاضر نسخه{' '}
                  <strong className="font-black text-amber-950">
                    {toPersianDigits(localBuild.versionCode)}
                  </strong>{' '}
                  را اجرا می‌کند.
                </p>
                <button
                  type="button"
                  onClick={handleForceSync}
                  disabled={purging}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-98 disabled:opacity-60"
                >
                  <ArrowDownCircle className={`w-4 h-4 ${purging ? 'animate-bounce' : ''}`} />
                  <span>
                    {purging ? 'در حال پاکسازی کش و نصب آخرین کدها...' : 'نصب و همگام‌سازی فوری آخرین نسخه'}
                  </span>
                </button>
              </div>
            )}

            {isSynced && (
              <div className="rounded-2xl p-3 bg-emerald-50/80 border border-emerald-200/90 text-emerald-900 flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <p className="text-xs font-bold leading-relaxed">
                  گوشی شما آخرین تغییرات، فایل‌های جاوااسکریپت و دیتابیس را به صورت کامل و بدون نقص
                  دریافت کرده است.
                </p>
              </div>
            )}

            {/* Action Buttons for Mobile Phone Cache Clearing */}
            <div className="space-y-2 pt-1">
              <p className="text-xs font-black text-slate-800">عملیات همگام‌سازی و رفع گیر کش:</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCheckNow}
                  disabled={isChecking}
                  className="py-2.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-black flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
                  <span>{isChecking ? 'در حال استعلام سرور...' : 'بررسی زنده سرور مطب'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleForceSync}
                  disabled={purging}
                  className="py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 text-xs font-black flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-60"
                  title="پاکسازی تمام حافظه پنهان و بارگذاری مجدد فایل‌های جدید"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{purging ? 'در حال اعمال...' : 'همگام‌سازی اجباری و پاکسازی کش'}</span>
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5 border border-slate-200 text-[11px] text-slate-600 leading-relaxed font-semibold">
                💡 <strong>راهنما:</strong> در صورتی که تغییراتی در مطب اعمال شده اما روی صفحه گوشی شما
                هنوز منعکس نشده، دکمه <strong>همگام‌سازی اجباری و پاکسازی کش</strong> را بزنید تا
                سرویس‌ورکر و کش مرورگر ریست شده و آخرین کدهای بیلد دریافت گردند.
              </div>
            </div>

            {/* Technical Platform Sync Specifications */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-slate-500" />
                مشخصات بسته‌های همگام مطب:
              </p>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-100/70 p-2 border border-slate-200">
                  <p className="text-[10.5px] font-bold text-slate-500">اندروید (TWA / APK)</p>
                  <p className="font-black text-slate-800 tabular-nums">
                    کد {toPersianDigits(localBuild.versionCode)}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono truncate">
                    {localBuild.apkPackageId}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-100/70 p-2 border border-slate-200">
                  <p className="text-[10.5px] font-bold text-slate-500">آیفون (iOS IPA)</p>
                  <p className="font-black text-slate-800 tabular-nums">
                    بیلد {toPersianDigits(localBuild.ipaBuildNumber)}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono truncate">
                    {localBuild.ipaBundleId}
                  </p>
                </div>
              </div>

              {lastChecked && (
                <p className="text-[10px] text-slate-400 text-center font-bold tabular-nums">
                  آخرین استعلام زنده از سرور (تهران):{' '}
                  {toPersianDigits(
                    (() => {
                      try {
                        return new Intl.DateTimeFormat('en-GB', {
                          timeZone: 'Asia/Tehran',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                        }).format(lastChecked);
                      } catch {
                        return `${String(lastChecked.getHours()).padStart(2, '0')}:${String(
                          lastChecked.getMinutes()
                        ).padStart(2, '0')}:${String(lastChecked.getSeconds()).padStart(2, '0')}`;
                      }
                    })()
                  )}
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
