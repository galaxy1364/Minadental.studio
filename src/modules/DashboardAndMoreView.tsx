import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlarmClock,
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
  UserPlus,
  Users,
} from 'lucide-react';
import { CurvedModuleTile } from '../components/CurvedModuleTile';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';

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
  const pendingChecksAndInstallments = financials.filter((f) => f.status === 'pending');
  const activeLabs = labOrders.filter((l) => l.stage !== 'delivered');
  const activeImplants = implants.filter((i) => i.stage !== 'delivered');
  const lowInventory = inventory.filter((i) => i.quantity <= i.minQuantity);
  const pendingFinancialTotal = pendingChecksAndInstallments.reduce((sum, f) => sum + f.amount, 0);

  const moduleIcons: Record<ModuleId, React.ReactNode> = {
    dashboard: <Activity className="w-5 h-5" />,
    appointments: <Stethoscope className="w-5 h-5" />,
    patients: <Users className="w-5 h-5" />,
    treatments: <FileText className="w-5 h-5" />,
    lab: <FlaskConical className="w-5 h-5" />,
    implant: <Sparkles className="w-5 h-5" />,
    finance: <BadgeDollarSign className="w-5 h-5" />,
    calendar: <CalendarDays className="w-5 h-5" />,
    reminders: <AlarmClock className="w-5 h-5" />,
    inventory: <Package className="w-5 h-5" />,
    messages: <MessageSquare className="w-5 h-5" />,
    marketing: <Megaphone className="w-5 h-5" />,
    ai: <Bot className="w-5 h-5" />,
    settings: <Settings className="w-5 h-5" />,
    more: <Activity className="w-5 h-5" />,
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
      <div className="max-w-5xl mx-auto pb-28">
        <div
          className="px-4 pt-3 pb-7 text-white"
          style={{
            background:
              'radial-gradient(circle at 85% 15%, rgba(216,180,254,0.45) 0%, transparent 50%), linear-gradient(135deg, #581C87 0%, #7C3AED 100%)',
          }}
        >
          <div className="flex items-center justify-between">
            <h1 className="text-base sm:text-lg font-black">همه بخش‌های مینادنتال</h1>
            <span className="text-xs font-bold text-white/85">
              {formatJalaliDisplay(today, true)}
            </span>
          </div>
        </div>

        <div className="relative z-10 -mt-4 rounded-t-[28px] bg-[#F6F5FB] px-2 sm:px-4 pt-4">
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

  const quickActions = [
    {
      label: 'نوبت جدید',
      icon: <Stethoscope className="w-5 h-5" />,
      color: '#0284C7',
      onClick: () => onNavigate('appointments'),
    },
    {
      label: 'پرونده بیمار',
      icon: <UserPlus className="w-5 h-5" />,
      color: '#E11D48',
      onClick: () => onNavigate('patients'),
    },
    {
      label: 'ثبت درمان',
      icon: <FileText className="w-5 h-5" />,
      color: '#059669',
      onClick: () => onNavigate('treatments'),
    },
    {
      label: 'چک و قسط',
      icon: <BadgeDollarSign className="w-5 h-5" />,
      color: '#4338CA',
      onClick: () => onNavigate('finance'),
    },
    {
      label: 'تماس سریع',
      icon: <PhoneIncoming className="w-5 h-5" />,
      color: '#0D9488',
      onClick: onOpenIncomingCall,
    },
  ];

  return (
    <div className="max-w-5xl mx-auto pb-28">
      {/* QBank-Skeleton Multi-Color Top Hero (Replaces QBank dark card slot with MinaDental multi-color vital header) */}
      <motion.section
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="mx-0 sm:mx-3 rounded-b-[32px] px-4 pt-3 pb-9 text-white shadow-[0_14px_32px_rgba(109,40,217,0.18)]"
        style={{
          background:
            'radial-gradient(circle at 88% 15%, rgba(244,114,182,0.55) 0%, transparent 48%), radial-gradient(circle at 12% 85%, rgba(56,189,248,0.55) 0%, transparent 50%), linear-gradient(135deg, #4C1D95 0%, #6D28D9 48%, #0284C7 100%)',
        }}
      >
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/15">
          <span className="text-xs font-bold text-white/90 truncate">
            {formatJalaliDisplay(today, true)}
          </span>
          <span className="text-xs font-extrabold text-white/95 truncate">
            {activeStaff.name}
          </span>
        </div>

        <div className="grid grid-cols-4 divide-x divide-x-reverse divide-white/15 pt-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('appointments');
            }}
            className="px-1 text-center hover:opacity-85 transition"
          >
            <span className="block text-[10.5px] font-semibold text-white/80">نوبت امروز</span>
            <span className="block text-base sm:text-lg font-black tabular-nums mt-0.5">
              {toPersianDigits(todayAppointments.length)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('finance');
            }}
            className="px-1 text-center hover:opacity-85 transition"
          >
            <span className="block text-[10.5px] font-semibold text-white/80">چک و قسط</span>
            <span className="block text-sm sm:text-base font-black tabular-nums mt-0.5 truncate">
              {pendingFinancialTotal > 0 ? formatToman(pendingFinancialTotal).replace(' تومان', '') : '۰'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('lab');
            }}
            className="px-1 text-center hover:opacity-85 transition"
          >
            <span className="block text-[10.5px] font-semibold text-white/80">لابراتوار</span>
            <span className="block text-base sm:text-lg font-black tabular-nums mt-0.5">
              {toPersianDigits(activeLabs.length)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('implant');
            }}
            className="px-1 text-center hover:opacity-85 transition"
          >
            <span className="block text-[10.5px] font-semibold text-white/80">ایمپلنت</span>
            <span className="block text-base sm:text-lg font-black tabular-nums mt-0.5">
              {toPersianDigits(activeImplants.length)}
            </span>
          </button>
        </div>
      </motion.section>

      {/* Docked White Quick-Actions Bar Overlapping Hero Bottom (Exact Screenshot 7 Skeleton) */}
      <div className="relative z-10 -mt-5 mx-2 sm:mx-4 rounded-[24px] bg-white border border-violet-100/80 shadow-[0_8px_24px_rgba(15,23,42,0.06)] px-2 py-3">
        <div className="grid grid-cols-5 gap-1">
          {quickActions.map((act) => (
            <motion.button
              key={act.label}
              type="button"
              whileTap={{ y: 3, scale: 0.94 }}
              onClick={() => {
                triggerHaptic('selection');
                act.onClick();
              }}
              className="flex flex-col items-center justify-center gap-1.5 py-1 focus-visible:outline-none"
            >
              <span
                className="w-10 h-10 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: `${act.color}14`, color: act.color }}
              >
                {act.icon}
              </span>
              <span className="text-[10.5px] font-bold text-slate-700 whitespace-nowrap">
                {act.label}
              </span>
            </motion.button>
          ))}
        </div>
      </div>

      {/* Edge-to-Edge QBank Upright Notched Tiles Grid */}
      <div className="px-2 sm:px-4 pt-4 space-y-3">
        <div className="px-1 flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-900">بخش‌های مطب</h2>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onNavigate('more');
            }}
            className="text-xs font-extrabold text-violet-700 hover:text-violet-900"
          >
            همه بخش‌ها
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
