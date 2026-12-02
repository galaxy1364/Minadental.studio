import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlarmClock,
  AlertTriangle,
  BadgeDollarSign,
  Bot,
  CalendarDays,
  FileText,
  FlaskConical,
  Megaphone,
  MessageSquare,
  Package,
  PhoneIncoming,
  Settings,
  Sparkles,
  Stethoscope,
  Users,
} from 'lucide-react';
import { CurvedModuleTile } from '../components/CurvedModuleTile';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import {
  formatJalaliDisplay,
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
    activeStaff,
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
      <div className="max-w-5xl mx-auto px-2.5 sm:px-4 pt-3 pb-28 space-y-3">
        <div className="rounded-3xl bg-white border border-slate-200/80 px-4 py-3 shadow-[0_4px_16px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <h1 className="text-sm sm:text-base font-black text-slate-800">
              همه بخش‌های مینادنتال
            </h1>
            <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
              دسترسی سریع به تمام ماژول‌های کلینیک
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-violet-50 border border-violet-100 text-[11px] font-extrabold text-violet-800">
            {formatJalaliDisplay(today, true)}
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
      label: 'نوبت‌های امروز',
      value: `${toPersianDigits(todayAppointments.length)} نوبت`,
      boxClass: 'bg-sky-50/70 border-sky-100 hover:bg-sky-50',
      labelClass: 'text-sky-700',
      valueClass: 'text-sky-950 text-xs sm:text-sm font-black',
    },
    {
      id: 'lab',
      label: 'لابراتوار جاری',
      value: `${toPersianDigits(activeLabs.length)} مورد`,
      boxClass: 'bg-amber-50/70 border-amber-100 hover:bg-amber-50',
      labelClass: 'text-amber-700',
      valueClass: 'text-amber-950 text-xs sm:text-sm font-black',
    },
    {
      id: 'implant',
      label: 'ایمپلنت فعال',
      value: `${toPersianDigits(activeImplants.length)} کیس`,
      boxClass: 'bg-teal-50/70 border-teal-100 hover:bg-teal-50',
      labelClass: 'text-teal-700',
      valueClass: 'text-teal-950 text-xs sm:text-sm font-black',
    },
    {
      id: 'finance',
      label: 'دریافتی امروز',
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
      label: 'بدهکاری بیماران',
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
    <div className="max-w-5xl mx-auto px-2.5 sm:px-4 pt-2.5 pb-28 space-y-3.5">
      {/* Clean White Framed Clinic Summary Card (matching the calm, structured Appointments card aesthetic) */}
      <motion.section
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="rounded-[26px] bg-white border border-slate-200/80 p-3.5 sm:p-4 shadow-[0_6px_20px_rgba(15,23,42,0.035)] space-y-3"
      >
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2.5 py-1 rounded-xl bg-violet-50 border border-violet-100 text-violet-800 text-[11px] font-extrabold truncate">
              {formatJalaliDisplay(today, true)}
            </span>
            <span className="text-xs font-extrabold text-slate-700 truncate">
              {activeStaff.name}
            </span>
          </div>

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
                کسری انبار ({toPersianDigits(lowInventory.length)})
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

        {/* 6 Framed Mellow Pastel KPI Cells */}
        <div className="grid grid-cols-3 gap-2">
          {kpiCards.map((card, i) => (
            <button
              key={`${card.label}-${i}`}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onNavigate(card.id);
              }}
              className={`rounded-2xl border px-2 py-2.5 text-center transition active:scale-97 ${card.boxClass}`}
            >
              <span className={`block text-[10px] sm:text-[11px] font-bold ${card.labelClass}`}>
                {card.label}
              </span>
              <span className={`block tabular-nums whitespace-nowrap mt-1 ${card.valueClass}`}>
                {card.value}
              </span>
            </button>
          ))}
        </div>
      </motion.section>

      {/* Clean Mellow Pastel QBank Notched Module Tiles Grid */}
      <div className="space-y-2.5">
        <div className="px-1 flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-black text-slate-800">بخش‌های اصلی مطب</h2>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('more');
            }}
            className="px-2.5 py-1 rounded-xl bg-white border border-slate-200/80 text-[11px] font-extrabold text-violet-700 hover:bg-violet-50 transition"
          >
            همه بخش‌ها ({toPersianDigits(13)})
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
