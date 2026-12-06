import React from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  CreditCard,
  PhoneIncoming,
  UserPlus,
} from 'lucide-react';
import { ClinicModuleIcon } from '../components/ClinicModuleIcons';
import { CurvedModuleTile } from '../components/CurvedModuleTile';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { computeClinicCashflowSummary } from '../utils/financeEngine';
import {
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';

interface DashboardAndMoreViewProps {
  mode: 'dashboard' | 'more';
  onNavigate: (mod: ModuleId) => void;
  onOpenIncomingCall: () => void;
}

export const DashboardAndMoreView: React.FC<DashboardAndMoreViewProps> = ({
  mode,
  onNavigate,
  onOpenIncomingCall,
}) => {
  const {
    appointments,
    patients,
    totalCloudPatients,
    totalOpenFinancials,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    messages,
    staff,
    notifications,
  } = useClinic();

  const today = getTodayJalaliKey();
  const todayAppointments = appointments.filter(
    (a) => a.dateKey === today && a.status !== 'cancelled'
  );
  const pendingChecksAndInstallments = financials.filter(
    (f) =>
      (f.status === 'pending' || f.status === 'bounced') &&
      f.kind !== 'payment' &&
      f.kind !== 'expense' &&
      f.kind !== 'guarantee_check' &&
      f.sayadiStatus !== 'replaced'
  );
  const activeLabs = labOrders.filter((l) => l.stage !== 'delivered');
  const activeImplants = implants.filter((i) => i.stage !== 'delivered');
  const lowInventory = inventory.filter((i) => i.quantity <= i.minQuantity);

  const cashflow = computeClinicCashflowSummary({
    treatments,
    implants,
    labOrders,
    financials,
    staff,
    todayKey: today,
  });
  const pendingFinancialTotal = cashflow.pendingCashInstrumentsTotal;
  const todayCollected = cashflow.todayCollected;
  const totalPatientDebt = cashflow.totalPatientDebt;

  const upcomingAppointments = appointments
    .filter(
      (a) =>
        a.dateKey >= today &&
        a.status !== 'cancelled' &&
        a.status !== 'completed' &&
        a.status !== 'no_show' &&
        a.status !== 'waitlist'
    )
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.time.localeCompare(b.time))
    .slice(0, 3);

  const aptStatusMeta: Record<string, { label: string; cls: string }> = {
    scheduled: { label: 'در انتظار', cls: 'bg-emerald-50 text-emerald-700' },
    confirmed: { label: 'تایید شده', cls: 'bg-sky-50 text-sky-700' },
    arrived: { label: 'حاضر در مطب', cls: 'bg-amber-50 text-amber-800' },
    in_progress: { label: 'در حال درمان', cls: 'bg-violet-50 text-violet-700' },
  };

  if (mode === 'more') {
    const allModules: { id: ModuleId; count?: number }[] = [
      { id: 'appointments', count: todayAppointments.length },
      { id: 'patients', count: totalCloudPatients ?? patients.length },
      { id: 'treatments', count: treatments.length },
      { id: 'lab', count: activeLabs.length },
      { id: 'implant', count: activeImplants.length },
      { id: 'finance', count: totalOpenFinancials ?? pendingChecksAndInstallments.length },
      { id: 'calendar', count: appointments.length },
      { id: 'reminders', count: notifications.length },
      { id: 'inventory', count: lowInventory.length },
      { id: 'messages', count: messages.length },
      { id: 'marketing', count: messages.filter((m) => m.category === 'campaign').length },
      { id: 'ai' },
      { id: 'settings', count: staff.filter((s) => s.active).length },
    ];

    return (
      <div className="max-w-6xl mx-auto px-1.5 sm:px-3 pt-1.5 pb-24 space-y-2">
        <div className="rounded-[18px] glass-surface px-3 py-2 flex items-center justify-between">
          <h1 className="text-sm font-black text-slate-800">همه بخش‌ها</h1>
          <span className="text-[10.5px] font-bold text-slate-600 tabular-nums">
            {toPersianDigits(allModules.length)} بخش
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-2.5">
          {allModules.map((item, idx) => (
            <CurvedModuleTile
              key={item.id}
              index={idx}
              theme={MODULE_THEMES[item.id]}
              icon={<ClinicModuleIcon moduleId={item.id} className="w-4 h-4" />}
              badgeCount={item.count}
              onClick={() => onNavigate(item.id)}
            />
          ))}
        </div>
      </div>
    );
  }

  const primaryTiles: { id: ModuleId; count?: number }[] = [
    { id: 'appointments', count: todayAppointments.length },
    { id: 'patients', count: totalCloudPatients ?? patients.length },
    { id: 'treatments', count: treatments.length },
    { id: 'lab', count: activeLabs.length },
    { id: 'implant', count: activeImplants.length },
    { id: 'finance', count: totalOpenFinancials ?? pendingChecksAndInstallments.length },
    { id: 'calendar', count: appointments.length },
    { id: 'reminders', count: notifications.length },
    { id: 'inventory', count: lowInventory.length },
    { id: 'ai' },
  ];

  const kpiCards: {
    id: ModuleId;
    label: string;
    value: string;
    boxClass: string;
    labelClass: string;
    valueClass: string;
  }[] = [
    {
      id: 'appointments',
      label: 'نوبت امروز',
      value: `${toPersianDigits(todayAppointments.length)}`,
      boxClass: 'bg-sky-50/70 border-sky-100 hover:bg-sky-50',
      labelClass: 'text-sky-700',
      valueClass: 'text-sky-950 text-sm font-black',
    },
    {
      id: 'lab',
      label: 'لابراتوار',
      value: `${toPersianDigits(activeLabs.length)}`,
      boxClass: 'bg-amber-50/70 border-amber-100 hover:bg-amber-50',
      labelClass: 'text-amber-700',
      valueClass: 'text-amber-950 text-sm font-black',
    },
    {
      id: 'implant',
      label: 'ایمپلنت',
      value: `${toPersianDigits(activeImplants.length)}`,
      boxClass: 'bg-teal-50/70 border-teal-100 hover:bg-teal-50',
      labelClass: 'text-teal-700',
      valueClass: 'text-teal-950 text-sm font-black',
    },
    {
      id: 'finance',
      label: 'درآمد امروز',
      value: todayCollected > 0 ? formatToman(todayCollected) : '۰ تومان',
      boxClass: 'bg-emerald-50/70 border-emerald-100 hover:bg-emerald-50',
      labelClass: 'text-emerald-700',
      valueClass: 'text-emerald-950 text-[11px] sm:text-xs font-black',
    },
    {
      id: 'finance',
      label: 'چک و اقساط',
      value: pendingFinancialTotal > 0 ? formatToman(pendingFinancialTotal) : '۰ تومان',
      boxClass: 'bg-violet-50/70 border-violet-100 hover:bg-violet-50',
      labelClass: 'text-violet-700',
      valueClass: 'text-violet-950 text-[11px] sm:text-xs font-black',
    },
    {
      id: 'finance',
      label: 'بدهکاران',
      value: totalPatientDebt > 0 ? formatToman(totalPatientDebt) : '۰ تومان',
      boxClass:
        totalPatientDebt > 0
          ? 'bg-rose-50/80 border-rose-200/80 hover:bg-rose-50'
          : 'bg-slate-50 border-slate-100',
      labelClass: totalPatientDebt > 0 ? 'text-rose-700' : 'text-slate-600',
      valueClass:
        totalPatientDebt > 0
          ? 'text-rose-800 text-[11px] sm:text-xs font-black'
          : 'text-slate-800 text-[11px] sm:text-xs font-black',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-1.5 sm:px-3 pt-1.5 pb-24 space-y-2">
      {/* Clean At-a-Glance Clinic Summary Card */}
      <motion.section
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="rounded-[20px] glass-surface p-2.5 sm:p-3 space-y-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-black text-slate-800">وضعیت امروز</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {lowInventory.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onNavigate('inventory');
                }}
                className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-extrabold flex items-center gap-1 hover:bg-amber-100 transition"
              >
                <AlertTriangle className="w-3 h-3 text-amber-600" />
                کمبود انبار ({toPersianDigits(lowInventory.length)})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onOpenIncomingCall();
              }}
              className="px-2 py-0.5 rounded-lg bg-teal-50 border border-teal-200/80 text-teal-800 text-[10px] font-extrabold flex items-center gap-1 hover:bg-teal-100 transition"
            >
              <PhoneIncoming className="w-3 h-3 text-teal-600" />
              تماس ورودی
            </button>
          </div>
        </div>

        {/* 3 Standard Quick Actions (نوبت جدید · بیمار جدید · ثبت پرداخت) */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('appointments');
            }}
            className="rounded-xl bg-sky-50/90 border border-sky-200/80 px-2 py-1.5 flex items-center justify-center gap-1 text-[10.5px] font-black text-sky-900 hover:bg-sky-100 transition active:scale-97"
          >
            <CalendarPlus className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>نوبت جدید</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('patients');
            }}
            className="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-2 py-1.5 flex items-center justify-center gap-1 text-[10.5px] font-black text-emerald-900 hover:bg-emerald-100 transition active:scale-97"
          >
            <UserPlus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>بیمار جدید</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('finance');
            }}
            className="rounded-xl bg-amber-50/90 border border-amber-200/80 px-2 py-1.5 flex items-center justify-center gap-1 text-[10.5px] font-black text-amber-900 hover:bg-amber-100 transition active:scale-97"
          >
            <CreditCard className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>ثبت پرداخت</span>
          </button>
        </div>

        {/* 6 Crisp At-a-Glance KPI Cells */}
        <div className="grid grid-cols-3 gap-1.5">
          {kpiCards.map((card, i) => (
            <button
              key={`${card.label}-${i}`}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onNavigate(card.id);
              }}
              className={`rounded-xl border px-1.5 py-1.5 text-center transition active:scale-97 ${card.boxClass}`}
            >
              <span className={`block text-[9.5px] sm:text-[10.5px] font-bold leading-tight ${card.labelClass}`}>
                {card.label}
              </span>
              <span className={`block tabular-nums whitespace-nowrap mt-0.5 leading-tight ${card.valueClass}`}>
                {card.value}
              </span>
            </button>
          ))}
        </div>
      </motion.section>

      {/* Clean Upcoming Appointments Strip ('نوبت‌های بعدی') */}
      {upcomingAppointments.length > 0 && (
        <section className="rounded-[18px] glass-surface px-2.5 py-2 space-y-1">
          <div className="flex items-center justify-between">
            <h2 className="text-[11.5px] sm:text-xs font-black text-slate-900">نوبت‌های بعدی</h2>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onNavigate('appointments');
              }}
              className="text-[10.5px] font-extrabold text-sky-700 hover:text-sky-800 flex items-center gap-0.5"
            >
              <span>همه نوبت‌ها</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {upcomingAppointments.map((apt) => {
              const st = aptStatusMeta[apt.status] ?? {
                label: 'ثبت‌شده',
                cls: 'bg-slate-100 text-slate-700',
              };
              return (
                <button
                  key={apt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onNavigate('appointments');
                  }}
                  className="w-full py-1.5 first:pt-0.5 last:pb-0 flex items-center justify-between gap-2 text-right hover:bg-slate-50/70 rounded-lg px-1 transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7.5 h-7.5 rounded-full bg-sky-50 border border-sky-100 text-sky-700 font-black text-[11px] flex items-center justify-center shrink-0">
                      {apt.patientName.trim().slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-black text-slate-900 truncate leading-tight">
                        {apt.patientName}
                      </p>
                      <p className="text-[10px] font-bold text-slate-500 truncate leading-tight">
                        {apt.reason}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-left flex items-center gap-1.5">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                      <p className="text-[11.5px] font-black text-slate-900 tabular-nums">
                        {toPersianDigits(apt.time)}
                      </p>
                    </div>
                    <ChevronLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Clean Mellow Pastel QBank Notched Module Tiles Grid */}
      <div className="space-y-1.5">
        <div className="px-1 flex items-center justify-between">
          <h2 className="text-[11.5px] sm:text-xs font-black text-slate-900">بخش‌ها</h2>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('more');
            }}
            className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[10.5px] font-extrabold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
          >
            همه ({toPersianDigits(13)})
          </button>
        </div>

        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-2.5">
          {primaryTiles.map((item, idx) => (
            <CurvedModuleTile
              key={item.id}
              index={idx}
              theme={MODULE_THEMES[item.id]}
              icon={<ClinicModuleIcon moduleId={item.id} className="w-4 h-4" />}
              badgeCount={item.count}
              onClick={() => onNavigate(item.id)}
            />
          ))}
        </section>
      </div>
    </div>
  );
};
