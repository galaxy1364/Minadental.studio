import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Cloud,
  CloudOff,
  Grid2x2,
  Home,
  LogOut,
  MessageSquareText,
  Phone,
  Plus,
  ShieldAlert,
  Stethoscope,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import {
  getNotificationPermissionState,
  sendTestGlobalNotification,
} from '../utils/globalReminders';
import { formatJalaliDisplay, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { PWAInstallButton } from './PWAInstall';
import { SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';

interface TopAndBottomDockProps {
  activeModule: ModuleId;
  onNavigate: (mod: ModuleId) => void;
}

export const TopAndBottomDock: React.FC<TopAndBottomDockProps> = ({
  activeModule,
  onNavigate,
}) => {
  const {
    activeStaff,
    staff,
    setLocalStaffId,
    firebaseUser,
    authDeniedMessage,
    clearAuthDenied,
    cloudSynced,
    hasPendingCloudWrites,
    signInGoogle,
    signOut,
    notifications,
  } = useClinic();

  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'finance' | 'clinical'>('all');
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermissionState());
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);

  const filteredNotifs = notifications.filter((n) => {
    if (notifFilter === 'finance') return n.category === 'check' || n.category === 'installment';
    if (notifFilter === 'clinical') return n.category !== 'check' && n.category !== 'installment';
    return true;
  });

  const roleLabels: Record<string, string> = {
    admin: 'مدیر کل و پزشک',
    doctor: 'پزشک معالج',
    secretary: 'منشی پذیرش',
    assistant: 'دستیار دندانپزشک',
  };

  const dockItems: { id: ModuleId; label: string; icon: React.ReactNode; color: string }[] = [
    { id: 'dashboard', label: 'خانه', icon: <Home className="w-5 h-5" />, color: '#7C3AED' },
    { id: 'appointments', label: 'نوبت‌دهی', icon: <Stethoscope className="w-5 h-5" />, color: '#0284C7' },
    { id: 'patients', label: 'بیماران', icon: <Users className="w-5 h-5" />, color: '#E11D48' },
    { id: 'calendar', label: 'تقویم', icon: <CalendarDays className="w-5 h-5" />, color: '#C026D3' },
    { id: 'more', label: 'بیشتر', icon: <Grid2x2 className="w-5 h-5" />, color: '#9333EA' },
  ];

  const primaryDockItems = dockItems.slice(0, 4);
  const moreDockItem = dockItems[4];
  const isMoreActive = !['dashboard', 'appointments', 'patients', 'calendar'].includes(activeModule);

  return (
    <>
      {/* Clean, Clutter-Free Top Bar with Centered User Name & Small Jalali Date Underneath */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-violet-100/80 px-3 sm:px-5 h-13 flex items-center justify-between gap-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            triggerHaptic('light');
            onNavigate('dashboard');
          }}
          className="flex items-center gap-2 shrink-0 focus-visible:outline-none"
        >
          <div className="w-8 h-8 rounded-xl overflow-hidden bg-violet-100 border border-white shadow-xs shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}src/assets/images/minadental_logo_1796206019340.jpg`}
              alt="لوگوی مینادنتال"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = `${import.meta.env.BASE_URL}icon.svg`;
              }}
            />
          </div>
          <span className="text-sm sm:text-base font-black tracking-tight text-violet-950 whitespace-nowrap">
            مینادنتال
          </span>
        </motion.button>

        {/* Center of Top Dock: Logged-in Person Name (Small) + Today's Jalali Date Underneath (Tiny) */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setAccountOpen(true);
          }}
          className="flex flex-col items-center justify-center min-w-0 flex-1 px-1 text-center focus-visible:outline-none"
        >
          <span className="text-[11px] sm:text-xs font-extrabold text-slate-800 leading-tight truncate max-w-[145px] sm:max-w-[240px]">
            {activeStaff.name}
          </span>
          <span className="text-[9.5px] sm:text-[10.5px] font-semibold text-slate-500 leading-tight truncate mt-0.5">
            {formatJalaliDisplay(getTodayJalaliKey(), true)}
          </span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton compact />

          <motion.button
            type="button"
            whileTap={{ scale: 0.9, y: 2 }}
            onClick={() => {
              triggerHaptic('medium');
              setNotifOpen(true);
            }}
            className="relative w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-2xl bg-gradient-to-br from-amber-100 via-rose-100 to-violet-100 text-rose-600 border border-rose-200/70 flex items-center justify-center"
            aria-label="اعلان‌ها و یادآوری‌ها"
          >
            <Bell className={`w-4.5 h-4.5 ${notifications.length > 0 ? 'animate-bell-swing' : ''}`} />
            {notifications.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                {toPersianDigits(notifications.length)}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.9, y: 2 }}
            onClick={() => {
              triggerHaptic('light');
              setAccountOpen(true);
            }}
            className="w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-2xl bg-violet-100/90 text-violet-800 border border-violet-200/80 flex items-center justify-center"
            aria-label="حساب کاربری"
            title={activeStaff.name}
          >
            <UserIcon className="w-4.5 h-4.5" />
          </motion.button>
        </div>
      </header>

      {/* Unauthorized Gmail Notice Banner */}
      <AnimatePresence>
        {authDeniedMessage && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="mx-3 mt-2 rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-red-700 flex items-center justify-between gap-2 shadow-xs"
          >
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
              {authDeniedMessage}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                clearAuthDenied();
              }}
              className="p-1 rounded-lg hover:bg-red-100 text-red-700 shrink-0"
              aria-label="بستن پیام"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Authentic QBank Floating Capsule Dock + Detached Circular More Button */}
      <nav
        aria-label="منوی اصلی"
        className="fixed bottom-3 left-2.5 right-2.5 z-30 pb-[env(safe-area-inset-bottom)] flex items-center justify-center gap-2 max-w-md mx-auto pointer-events-none"
      >
        {/* Main Floating Capsule (4 Core Tabs) */}
        <div className="pointer-events-auto flex-1 h-14 rounded-full bg-slate-900/92 backdrop-blur-xl px-2 flex items-center justify-around shadow-[0_12px_32px_rgba(15,23,42,0.28)] border border-white/15">
          {primaryDockItems.map((item) => {
            const isActive = activeModule === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ y: 4, scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                onClick={() => {
                  triggerHaptic('selection');
                  onNavigate(item.id);
                }}
                className={`relative flex items-center justify-center gap-1.5 h-10 rounded-full transition-all duration-150 focus-visible:outline-none ${
                  isActive ? 'px-3.5 bg-white/14 shadow-inner' : 'w-11 text-white/70 hover:text-white'
                }`}
                style={isActive ? { border: `1px solid ${item.color}66` } : undefined}
              >
                <span
                  className="shrink-0"
                  style={isActive ? { color: '#FFFFFF' } : undefined}
                >
                  {item.icon}
                </span>
                {isActive && (
                  <span
                    className="text-xs font-extrabold whitespace-nowrap"
                    style={{ color: item.color === '#7C3AED' ? '#DDD6FE' : '#FFFFFF' }}
                  >
                    {item.label}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Detached Circular More Button (Exact QBank 4-Square Button) */}
        <motion.button
          type="button"
          whileTap={{ y: 4, scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 460, damping: 24 }}
          onClick={() => {
            triggerHaptic('selection');
            onNavigate(moreDockItem.id);
          }}
          aria-label="همه بخش‌ها"
          className={`pointer-events-auto w-14 h-14 rounded-full backdrop-blur-xl flex items-center justify-center shadow-[0_12px_32px_rgba(15,23,42,0.28)] border transition-colors shrink-0 focus-visible:outline-none ${
            isMoreActive
              ? 'bg-violet-700 text-white border-violet-300/60'
              : 'bg-slate-900/92 text-white border-white/15'
          }`}
        >
          {moreDockItem.icon}
        </motion.button>
      </nav>

      {/* Slide-Over Side Notification Drawer */}
      <AnimatePresence>
        {notifOpen && (
          <div className="fixed inset-0 z-50">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm"
              onClick={() => setNotifOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              drag="x"
              dragConstraints={{ left: -380, right: 0 }}
              dragElastic={0.14}
              onDragEnd={(_e, info) => {
                if (info.offset.x < -90 || info.velocity.x < -380) {
                  triggerHaptic('light');
                  setNotifOpen(false);
                }
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.85 }}
              className="absolute top-0 bottom-0 left-0 w-full max-w-sm bg-white/95 backdrop-blur-2xl shadow-2xl flex flex-col"
            >
              <div className="p-4 bg-gradient-to-l from-rose-500 via-orange-500 to-amber-500 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center">
                    <Bell className="w-5 h-5 animate-bell-swing" />
                  </div>
                  <div>
                    <h2 className="text-base font-black">مرکز اعلان‌ها و هشدارها</h2>
                    <p className="text-xs text-white/90">
                      {toPersianDigits(notifications.length)} مورد نیازمند پیگیری هوشمند
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setNotifOpen(false);
                  }}
                  className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center hover:bg-white/30"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 border-b border-slate-100 space-y-2 bg-slate-50">
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'all', label: 'همه' },
                    { id: 'finance', label: 'مالی، چک و قسط' },
                    { id: 'clinical', label: 'نوبت، لب، ایمپلنت' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setNotifFilter(t.id as 'all' | 'finance' | 'clinical');
                      }}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold transition ${
                        notifFilter === t.id
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await sendTestGlobalNotification();
                      setNotifPerm(
                        ok ? 'granted' : getNotificationPermissionState()
                      );
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-violet-100 text-violet-900 text-xs font-extrabold hover:bg-violet-200 transition"
                  >
                    فعال‌سازی یادآوری سراسری روی صفحه گوشی
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {filteredNotifs.length === 0 ? (
                  <div className="text-center py-12 space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">همه امور امروز مرتب است</p>
                    <p className="text-xs text-slate-500">هشدار سررسید جدیدی وجود ندارد.</p>
                  </div>
                ) : (
                  filteredNotifs.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        triggerHaptic('light');
                        setNotifOpen(false);
                        onNavigate(n.targetModule);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setNotifOpen(false);
                          onNavigate(n.targetModule);
                        }
                      }}
                      className="w-full text-right rounded-2xl p-3.5 bg-slate-50/90 hover:bg-violet-50/50 ring-1 ring-slate-200/75 transition cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{n.title}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {n.patientPhone && (
                            <a
                              href={`tel:${n.patientPhone}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('light');
                              }}
                              title={`تماس با ${n.patientName || ''}`}
                              className="w-7.5 h-7.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 flex items-center justify-center"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {n.patientName && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('medium');
                                setSmsTarget({
                                  patientId: n.patientId,
                                  patientName: n.patientName || n.title,
                                  patientPhone: n.patientPhone,
                                  preferredContext:
                                    n.category === 'appointment'
                                      ? 'appointment'
                                      : n.category === 'check' || n.category === 'installment'
                                      ? 'debt'
                                      : n.category === 'implant'
                                      ? 'implant'
                                      : n.category === 'lab'
                                      ? 'lab'
                                      : undefined,
                                  customSubtitle: n.subtitle,
                                });
                              }}
                              title="ارسال پیامک هوشمند متناسب با شرایط بیمار"
                              className="w-7.5 h-7.5 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 flex items-center justify-center"
                            >
                              <MessageSquareText className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <span
                            className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-lg shrink-0 ${
                              n.urgency === 'urgent'
                                ? 'bg-rose-100 text-rose-700'
                                : n.urgency === 'soon'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {n.daysLeft < 0
                              ? `${toPersianDigits(Math.abs(n.daysLeft))} روز گذشته`
                              : n.daysLeft === 0
                              ? 'امروز'
                              : `${toPersianDigits(n.daysLeft)} روز مانده`}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs font-semibold text-slate-600 mt-1">{n.subtitle}</p>
                      <p className="text-[11px] font-bold text-slate-400 mt-1.5">
                        سررسید: {formatJalaliDisplay(n.dueDateKey)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Clean User Account & Cloud Sync Sheet */}
      <AnimatePresence>
        {accountOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
              onClick={() => setAccountOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 48, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.96 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 260 }}
              dragElastic={0.18}
              onDragEnd={(_e, info) => {
                if (info.offset.y > 95 || info.velocity.y > 420) {
                  triggerHaptic('light');
                  setAccountOpen(false);
                }
              }}
              transition={{ type: 'spring', stiffness: 380, damping: 29, mass: 0.85 }}
              className="relative z-10 w-full max-w-md rounded-3xl bg-white/95 backdrop-blur-2xl p-5 shadow-2xl border border-white space-y-4 max-h-[88vh] overflow-y-auto"
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-slate-300/80 sm:hidden" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src="/src/assets/images/doctor_avatar_1796206018199.jpg"
                    alt="پروفایل کاربر"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl object-cover border border-violet-200"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                  <div>
                    <h3 className="text-base font-black text-slate-900">{activeStaff.name}</h3>
                    <p className="text-xs font-semibold text-violet-700">
                      {roleLabels[activeStaff.role] ?? activeStaff.role}
                    </p>
                    <p className="text-[11px] text-slate-500 dir-ltr text-right">
                      {firebaseUser?.email || activeStaff.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountOpen(false)}
                  className="w-9 h-9 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 ${
                  firebaseUser
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-violet-50/70 border-violet-200 text-violet-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {firebaseUser ? (
                    <Cloud className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <CloudOff className="w-5 h-5 text-violet-600 shrink-0" />
                  )}
                  <div>
                    <p className="text-xs font-extrabold">
                      {firebaseUser
                        ? hasPendingCloudWrites
                          ? 'ذخیره لوکال انجام شد (در صف همگام‌سازی ابری)'
                          : cloudSynced
                          ? 'همگام‌سازی ابری و لوکال لحظه‌ای فعال است'
                          : 'متصل به حساب گوگل کلینیک'
                        : 'حالت ذخیره لوکال (برای سینک ابری وارد شوید)'}
                    </p>
                    <p className="text-[11px] opacity-80">
                      {firebaseUser
                        ? 'بدون اینترنت در حافظه دستگاه ثبت شده و به محض اتصال آنی سینک می‌شود.'
                        : 'با ورود جیمیل مجاز، داده‌های مطب ابری و آنی سینک می‌شوند.'}
                    </p>
                  </div>
                </div>

                {firebaseUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('warning');
                      void signOut();
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1 shrink-0 hover:bg-rose-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    خروج
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      void signInGoogle();
                    }}
                    className="gsi-material-button shrink-0"
                  >
                    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    <span>ورود با گوگل</span>
                  </button>
                )}
              </div>

              {!firebaseUser && (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-slate-700">تغییر کاربر در دستگاه مطب:</p>
                  <div className="space-y-1.5">
                    {staff.filter((s) => s.active).map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setLocalStaffId(member.id);
                          setAccountOpen(false);
                        }}
                        className={`w-full flex items-center justify-between p-3 rounded-2xl border text-right transition ${
                          member.id === activeStaff.id
                            ? 'bg-violet-50 border-violet-300 text-violet-950'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold">{member.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {roleLabels[member.role]} · {member.email}
                          </p>
                        </div>
                        {member.id === activeStaff.id && (
                          <span className="text-xs font-bold text-violet-700">فعال</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setAccountOpen(false);
                    onNavigate('settings');
                  }}
                  className="flex-1 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                  افزودن کاربر / سطح دسترسی
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Smart Condition-Based Pre-Filled SMS Modal from Top Notification Drawer */}
      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </>
  );
};
