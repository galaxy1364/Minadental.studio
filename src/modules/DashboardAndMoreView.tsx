import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlarmClock,
  AlertTriangle,
  BadgeDollarSign,
  Bot,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  CreditCard,
  FileText,
  FlaskConical,
  Megaphone,
  MessageSquare,
  Package,
  PhoneIncoming,
  Settings,
  Sparkles,
  Stethoscope,
  UserPlus,
  Users,
} from 'lucide-react';
import { CurvedModuleTile } from '../components/CurvedModuleTile';
import { ExpressiveClinicWidgets } from '../components/ExpressiveClinicWidgets';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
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
    notifications,
  } = useClinic();

  const today = getTodayJalaliKey();
  const todayAppointments = appointments.filter(
    (a) => a.dateKey === today && a.status !== 'cancelled'
  );
  const pendingChecksAndInstallments = financials.filter(
    (f) => f.status === 'pending' && f.kind !== 'payment'
  );
  const activeLabs = labOrders.filter((l) => l.stage !== 'delivered');
  const activeImplants = implants.filter((i) => i.stage !== 'delivered');
  const lowInventory = inventory.filter((i) => i.quantity <= i.minQuantity);

  const pendingFinancialTotal = pendingChecksAndInstallments.reduce((sum, f) => sum + f.amount, 0);
  const todayCollected =
    treatments
      .filter((t) => t.dateKey === today)
      .reduce((sum, t) => sum + t.paidAmount, 0) +
    financials
      .filter((f) => f.kind === 'payment' && f.status === 'paid' && f.dueDateKey === today)
      .reduce((sum, f) => sum + f.amount, 0);
  const totalPatientDebt = treatments.reduce(
    (sum, t) => sum + Math.max(0, t.finalPrice - t.paidAmount),
    0
  );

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

  const moduleIcons: Record<ModuleId, React.ReactNode> = {
    dashboard: <Activity className="w-4.5 h-4.5" />,
    appointments: <Stethoscope className="w-4.5 h-4.5" />,
    patients: <Users className="w-4.5 h-4.5" />,
    treatments: <FileText className="w-4.5 h-4.5" />,
    lab: <FlaskConical className="w-4.5 h-4.5" />,
    implant: <Sparkles className="w-4.5 h-4.5" />,
    finance: <BadgeDollarSign className="w-4.5 h-4.5" />,
    calendar: <CalendarDays className="w-4.5 h-4.5" />,
    reminders: <AlarmClock className="w-4.5 h-4.5" />,
    inventory: <Package className="w-4.5 h-4.5" />,
    messages: <MessageSquare className="w-4.5 h-4.5" />,
    marketing: <Megaphone className="w-4.5 h-4.5" />,
    ai: <Bot className="w-4.5 h-4.5" />,
    settings: <Settings className="w-4.5 h-4.5" />,
    more: <Activity className="w-4.5 h-4.5" />,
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
      { id: 'marketing' },
      { id: 'ai' },
      { id: 'settings' },
    ];

    return (
      <div className="max-w-6xl mx-auto px-1.5 sm:px-3 pt-2 pb-28 space-y-2.5">
        <div className="rounded-[22px] glass-surface px-3.5 py-2.5 flex items-center justify-between">
          <h1 className="text-sm sm:text-base font-black text-slate-800">همه بخش‌ها</h1>
          <span className="text-[11px] font-bold text-slate-600 tabular-nums">
            {toPersianDigits(allModules.length)} بخش
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {allModules.map((item, idx) => (
            <CurvedModuleTile
              key={item.id}
              index={idx}
              theme={MODULE_THEMES[item.id]}
              icon={moduleIcons[item.id]}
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
    <div className="max-w-6xl mx-auto px-1.5 sm:px-3 pt-2 pb-28 space-y-3">
      {/* 2x2 & Companion Expressive Interactive Clinic Widgets */}
      <ExpressiveClinicWidgets onNavigate={onNavigate} />

      {/* Clean At-a-Glance Clinic Summary Card */}
      <motion.section
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="rounded-[26px] glass-surface p-3 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black text-slate-800">وضعیت امروز</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {lowInventory.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onNavigate('inventory');
                }}
                className="px-2 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-extrabold flex items-center gap-1 hover:bg-amber-100 transition"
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
              className="px-2.5 py-1 rounded-xl bg-teal-50 border border-teal-200/80 text-teal-800 text-[10.5px] font-extrabold flex items-center gap-1 hover:bg-teal-100 transition"
            >
              <PhoneIncoming className="w-3 h-3 text-teal-600" />
              تماس ورودی
            </button>
          </div>
        </div>

        {/* 3 Standard Quick Actions (نوبت جدید · بیمار جدید · ثبت پرداخت) */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('appointments');
            }}
            className="rounded-2xl bg-sky-50/90 border border-sky-200/80 px-2 py-2 flex items-center justify-center gap-1.5 text-[11px] font-black text-sky-900 hover:bg-sky-100 transition active:scale-97"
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
            className="rounded-2xl bg-emerald-50/90 border border-emerald-200/80 px-2 py-2 flex items-center justify-center gap-1.5 text-[11px] font-black text-emerald-900 hover:bg-emerald-100 transition active:scale-97"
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
            className="rounded-2xl bg-amber-50/90 border border-amber-200/80 px-2 py-2 flex items-center justify-center gap-1.5 text-[11px] font-black text-amber-900 hover:bg-amber-100 transition active:scale-97"
          >
            <CreditCard className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>ثبت پرداخت</span>
          </button>
        </div>

        {/* 6 Crisp At-a-Glance KPI Cells */}
        <div className="grid grid-cols-3 gap-2">
          {kpiCards.map((card, i) => (
            <button
              key={`${card.label}-${i}`}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onNavigate(card.id);
              }}
              className={`rounded-2xl border px-2 py-2 text-center transition active:scale-97 ${card.boxClass}`}
            >
              <span className={`block text-[10px] sm:text-[11px] font-bold ${card.labelClass}`}>
                {card.label}
              </span>
              <span className={`block tabular-nums whitespace-nowrap mt-0.5 ${card.valueClass}`}>
                {card.value}
              </span>
            </button>
          ))}
        </div>
      </motion.section>

      {/* Clean Upcoming Appointments Strip ('نوبت‌های بعدی') */}
      {upcomingAppointments.length > 0 && (
        <section className="rounded-[24px] glass-surface p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs sm:text-sm font-black text-slate-900">نوبت‌های بعدی</h2>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onNavigate('appointments');
              }}
              className="text-[11px] font-extrabold text-sky-700 hover:text-sky-800 flex items-center gap-0.5"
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
                  className="w-full py-2 first:pt-1 last:pb-0 flex items-center justify-between gap-2 text-right hover:bg-slate-50/70 rounded-xl px-1.5 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-sky-50 border border-sky-100 text-sky-700 font-black text-xs flex items-center justify-center shrink-0">
                      {apt.patientName.trim().slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 truncate">{apt.patientName}</p>
                      <p className="text-[10.5px] font-bold text-slate-500 truncate">
                        {apt.reason}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-left">
                      <p className="text-xs font-black text-slate-900 tabular-nums">
                        {toPersianDigits(apt.time)}
                      </p>
                      <span
                        className={`inline-block mt-0.5 px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                    </div>
                    <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Clean Mellow Pastel QBank Notched Module Tiles Grid */}
      <div className="space-y-2.5">
        <div className="px-1 flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-black text-slate-900">بخش‌ها</h2>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('more');
            }}
            className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-[11px] font-extrabold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
          >
            همه ({toPersianDigits(13)})
          </button>
        </div>

        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {primaryTiles.map((item, idx) => (
            <CurvedModuleTile
              key={item.id}
              index={idx}
              theme={MODULE_THEMES[item.id]}
              icon={moduleIcons[item.id]}
              badgeCount={item.count}
              onClick={() => onNavigate(item.id)}
            />
          ))}
        </section>
      </div>
    </div>
  );
};
