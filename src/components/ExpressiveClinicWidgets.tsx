import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  BadgeDollarSign,
  CalendarClock,
  ChevronLeft,
  FlaskConical,
  Sparkles,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { ModuleId } from '../types/clinic';
import {
  computeClinicMood,
  getSavedMoodPreference,
  saveMoodPreference,
  ToothMoodPreference,
} from '../utils/clinicMood';
import { triggerHaptic } from '../utils/haptics';
import { formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';

interface ExpressiveClinicWidgetsProps {
  onNavigate: (mod: ModuleId) => void;
}

export const ExpressiveClinicWidgets: React.FC<ExpressiveClinicWidgetsProps> = ({
  onNavigate,
}) => {
  const {
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    notifications,
    reminderPrefs,
  } = useClinic();

  const [moodPref, setMoodPref] = useState<ToothMoodPreference>(() =>
    getSavedMoodPreference()
  );

  const moodSummary = computeClinicMood({
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    notifications,
    reminderPrefs,
    preference: moodPref,
  });

  const handleMoodSelect = (nextPref: ToothMoodPreference) => {
    triggerHaptic(nextPref === 'crying' ? 'warning' : nextPref === 'happy' ? 'success' : 'selection');
    saveMoodPreference(nextPref);
    setMoodPref(nextPref);
    window.dispatchEvent(new CustomEvent('minadental:mood-change', { detail: nextPref }));
  };

  const today = getTodayJalaliKey();
  const todayApts = appointments
    .filter((a) => a.dateKey === today && a.status !== 'cancelled' && a.status !== 'waitlist')
    .sort((a, b) => a.time.localeCompare(b.time));
  const completedTodayCount = todayApts.filter((a) => a.status === 'completed').length;
  const activeOrNextApt =
    todayApts.find((a) => a.status === 'in_progress' || a.status === 'arrived') ??
    todayApts.find((a) => a.status === 'confirmed' || a.status === 'scheduled');
  const aptProgress =
    todayApts.length > 0 ? Math.round((completedTodayCount / todayApts.length) * 100) : 100;

  const openFinancials = financials.filter(
    (f) => f.kind !== 'payment' && f.kind !== 'expense' && (f.status === 'pending' || f.status === 'bounced')
  );
  const openFinTotal = openFinancials.reduce((sum, f) => sum + f.amount, 0);
  const bouncedCount = openFinancials.filter((f) => f.status === 'bounced').length;

  const activeLabsCount = labOrders.filter((l) => l.stage !== 'delivered').length;
  const readyLabsCount = labOrders.filter((l) => l.stage === 'received').length;
  const activeImplantsCount = implants.filter((im) => im.stage !== 'delivered').length;

  const moodAuraClass =
    moodSummary.mood === 'crying'
      ? 'from-rose-50/95 via-white/92 to-indigo-50/90 border-rose-200/80'
      : moodSummary.mood === 'surprised'
      ? 'from-violet-50/95 via-white/92 to-sky-50/90 border-violet-200/80'
      : 'from-emerald-50/95 via-white/92 to-teal-50/90 border-emerald-200/80';

  const moodPillClass =
    moodSummary.mood === 'crying'
      ? 'bg-rose-100/90 text-rose-700'
      : moodSummary.mood === 'surprised'
      ? 'bg-violet-100/90 text-violet-700'
      : 'bg-emerald-100/90 text-emerald-700';

  const prefOptions: { id: ToothMoodPreference; label: string }[] = [
    { id: 'auto', label: 'خودکار' },
    { id: 'happy', label: 'خوشحال' },
    { id: 'surprised', label: 'متعجب' },
    { id: 'crying', label: 'گریان' },
  ];

  return (
    <section aria-label="ویجت‌های حسی مینادنتال" className="space-y-2.5">
      {/* Row 1: Two 2x2 Expressive Widgets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {/* Primary 2x2 Expressive Mood Tooth Widget */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className={`ios27-liquid-widget rounded-[26px] bg-gradient-to-br border p-3 sm:p-3.5 flex flex-col justify-between min-h-[208px] sm:min-h-[222px] ${moodAuraClass}`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${moodPillClass}`}>
              ویجت ۲×۲
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onNavigate('reminders');
              }}
              className="text-[10.5px] font-extrabold text-slate-500 hover:text-slate-800 flex items-center gap-0.5"
            >
              <span>یادآوری‌ها</span>
              <ChevronLeft className="w-3 h-3" />
            </button>
          </div>

          <div
            onClick={() => {
              triggerHaptic('light');
              onNavigate('reminders');
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate('reminders');
              }
            }}
            className="flex flex-col items-center text-center my-auto py-1 cursor-pointer"
          >
            <ExpressiveToothMascot mood={moodSummary.mood} size={76} interactive />
            <p className="text-xs sm:text-[13px] font-black text-slate-900 mt-0.5 leading-snug">
              {moodSummary.headline}
            </p>
            <p className="text-[10px] font-bold text-slate-500 mt-0.5 tabular-nums">
              {toPersianDigits(moodSummary.overdueCount)} معوقه ·{' '}
              {toPersianDigits(moodSummary.inProgressCount)} فعال ·{' '}
              {toPersianDigits(moodSummary.completedCount)} انجام‌شده
            </p>
          </div>

          {/* Compact Mood Mode Switcher */}
          <div className="grid grid-cols-4 gap-1 bg-white/75 rounded-xl p-1 border border-slate-200/70">
            {prefOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleMoodSelect(opt.id)}
                className={`py-1 rounded-lg text-[9.5px] sm:text-[10px] font-black transition ${
                  moodPref === opt.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Companion 2x2 Live Chair & Today's Schedule Widget */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28, delay: 0.04 }}
          onClick={() => {
            triggerHaptic('selection');
            onNavigate('appointments');
          }}
          className="ios27-liquid-widget rounded-[26px] bg-gradient-to-br from-sky-50/95 via-white/92 to-cyan-50/90 border border-sky-200/80 p-3 sm:p-3.5 flex flex-col justify-between text-right min-h-[208px] sm:min-h-[222px]"
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-8 h-8 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-sky-100/90 text-sky-800 text-[10px] font-black tabular-nums">
              {toPersianDigits(todayApts.length)} نوبت امروز
            </span>
          </div>

          <div className="my-auto space-y-1.5 w-full">
            {activeOrNextApt ? (
              <>
                <span className="inline-block text-[10px] font-extrabold text-sky-700">
                  {activeOrNextApt.status === 'in_progress'
                    ? 'در حال درمان روی یونیت'
                    : activeOrNextApt.status === 'arrived'
                    ? 'حاضر در پذیرش'
                    : 'نوبت بعدی'}
                </span>
                <p className="text-sm font-black text-slate-900 truncate">
                  {activeOrNextApt.patientName}
                </p>
                <p className="text-[10.5px] font-bold text-slate-600 truncate">
                  {activeOrNextApt.reason}
                </p>
                <div className="flex items-center justify-between text-[10.5px] font-black text-sky-900 pt-1 tabular-nums">
                  <span>ساعت {toPersianDigits(activeOrNextApt.time)}</span>
                  <span className="truncate max-w-[110px] text-slate-500 font-bold">
                    {activeOrNextApt.doctorName}
                  </span>
                </div>
              </>
            ) : (
              <div className="py-2 text-center space-y-1">
                <p className="text-xs font-black text-slate-800">یونیت‌ها آماده پذیرش</p>
                <p className="text-[10.5px] font-bold text-slate-500">
                  برای ثبت نوبت جدید لمس کنید
                </p>
              </div>
            )}
          </div>

          <div className="w-full space-y-1">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 tabular-nums">
              <span>پیشرفت امروز</span>
              <span>{toPersianDigits(aptProgress)}٪</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-sky-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-sky-500 to-cyan-400 transition-all duration-500"
                style={{ width: `${aptProgress}%` }}
              />
            </div>
          </div>
        </motion.button>

        {/* 2x1 Companion Finance Widget (Stacks neatly on mobile, sits in 4-col desktop row) */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            triggerHaptic('selection');
            onNavigate('finance');
          }}
          className="ios27-liquid-widget rounded-[24px] bg-gradient-to-br from-amber-50/95 via-white/92 to-orange-50/85 border border-amber-200/80 p-3 sm:p-3.5 flex flex-col justify-between text-right min-h-[116px] lg:min-h-[222px]"
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-8 h-8 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <BadgeDollarSign className="w-4 h-4" />
            </span>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black tabular-nums ${
                bouncedCount > 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-amber-100/90 text-amber-800'
              }`}
            >
              {bouncedCount > 0
                ? `${toPersianDigits(bouncedCount)} چک برگشتی`
                : `${toPersianDigits(openFinancials.length)} سررسید باز`}
            </span>
          </div>
          <div className="mt-2">
            <p className="text-[11px] font-bold text-slate-500">چک و اقساط در انتظار</p>
            <p className="text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
              {openFinTotal > 0 ? formatToman(openFinTotal) : '۰ تومان'}
            </p>
          </div>
          <span className="text-[10.5px] font-extrabold text-amber-800 flex items-center gap-0.5 mt-1">
            <span>مدیریت مالی</span>
            <ChevronLeft className="w-3 h-3" />
          </span>
        </motion.button>

        {/* 2x1 Companion Lab & Implant Progress Widget */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            triggerHaptic('selection');
            onNavigate(activeLabsCount >= activeImplantsCount ? 'lab' : 'implant');
          }}
          className="ios27-liquid-widget rounded-[24px] bg-gradient-to-br from-fuchsia-50/95 via-white/92 to-teal-50/85 border border-fuchsia-200/80 p-3 sm:p-3.5 flex flex-col justify-between text-right min-h-[116px] lg:min-h-[222px]"
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-8 h-8 rounded-2xl bg-fuchsia-100 text-fuchsia-700 flex items-center justify-center">
              <FlaskConical className="w-4 h-4" />
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-teal-100/90 text-teal-800 text-[10px] font-black flex items-center gap-1 tabular-nums">
              <Sparkles className="w-3 h-3" />
              {toPersianDigits(activeImplantsCount)} ایمپلنت
            </span>
          </div>
          <div className="mt-2">
            <p className="text-[11px] font-bold text-slate-500">کارهای لابراتوار فعال</p>
            <p className="text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
              {toPersianDigits(activeLabsCount)} سفارش
              {readyLabsCount > 0 ? ` (${toPersianDigits(readyLabsCount)} آماده تحویل)` : ''}
            </p>
          </div>
          <span className="text-[10.5px] font-extrabold text-fuchsia-800 flex items-center gap-0.5 mt-1">
            <span>پیگیری مراحل</span>
            <ChevronLeft className="w-3 h-3" />
          </span>
        </motion.button>
      </div>
    </section>
  );
};
