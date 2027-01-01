import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Search, X,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FlaskConical,
  Maximize2,
  PhoneIncoming,
  Plus,
  Stethoscope,
  Wallet,
} from 'lucide-react';
import { ClinicModuleIcon } from '../components/ClinicModuleIcons';
import { CurvedModuleTile } from '../components/CurvedModuleTile';
import { IOS27ChipBar, IOS27ChipItem } from '../components/IOS27ChipBar';
import { PalmerInline } from '../components/PalmerBadge';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, ModuleId } from '../types/clinic';
import { computeClinicCashflowSummary } from '../utils/financeEngine';
import { triggerHaptic } from '../utils/haptics';
import { formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { formatTreatmentInvoiceDetail } from '../utils/treatmentInvoiceDetail';
import { evaluateClinicVisitReadiness } from '../domain/visitReadiness';
import { evaluatePostOpFollowups } from '../domain/clinicContinuity';
import type { DashboardFullScreenCard, DashboardHubChip } from './DashboardCommandPanels';

const loadDashboardCommandPanels = () =>
  import('./DashboardCommandPanels').then((m) => ({
    default: m.DashboardCommandPanels,
  }));

const DashboardCommandPanels = lazy(loadDashboardCommandPanels);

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
    isAdminUser,
    hasPermission,
    appointments,
    patients,
    totalCloudPatients,
    totalOpenFinancials,
    treatments,
    labOrders,
    labs,
    implants,
    financials,
    inventory,
    messages,
    staff,
    notifications,
    customReminders,
    clinicName,
    reminderPrefs,
    getPatientDebtInfo,
    upsertAppointment,
    upsertFinancial,
    canAccessModule,
  } = useClinic();

  const today = getTodayJalaliKey();

  // Unified iOS 27 Chip Bar state on Dashboard ("نبض زنده امروز" active by default)
  const [activeChip, setActiveChip] = useState<DashboardHubChip>('pulse');
  const [fullScreenCard, setFullScreenCard] = useState<DashboardFullScreenCard>(null);
  const [term,setTerm] = useState("");
  const [tilePage, setTilePage] = useState<0 | 1>(0);
  const [panelUnitPrefill, setPanelUnitPrefill] = useState<string>('');
  const [panelTrtPatientPrefill, setPanelTrtPatientPrefill] = useState<string>('');

  useEffect(() => {
    if (!fullScreenCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setFullScreenCard(null);
        setActiveChip('pulse');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullScreenCard]);

  // Pre-warm lazy DashboardCommandPanels during browser idle time after initial paint
  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadDashboardCommandPanels().catch(() => {});
    }, 1500);
    return () => window.clearTimeout(t);
  }, []);

  const tileCarouselRef = useRef<HTMLDivElement | null>(null);
  const [liveBannerMsg, setLiveBannerMsg] = useState<string>('');
  const [busyActionId, setBusyActionId] = useState<string>('');
  const touchStartRef = useRef<{ x: number; y: number; time: number; ignore: boolean } | null>(null);

  const scrollToTilePage = (page: 0 | 1) => {
    triggerHaptic('selection');
    setTilePage(page);
    const el = tileCarouselRef.current;
    if (!el) return;
    const w = el.scrollWidth-el.clientWidth;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant' as const:'smooth' as const;
    if (page === 0) {
      el.scrollTo({ left: 0, behavior });
    } else {
      const target = getComputedStyle(el).direction === 'rtl' ? -w : w;
      el.scrollTo({ left: target, behavior });
    }
  };

  const canWriteAppointments = isAdminUser || hasPermission('appointments_write');
  const canWriteTreatments = isAdminUser || hasPermission('treatments_write');
  const canViewFinance = isAdminUser || hasPermission('finance_view');
  const canManageFinance = isAdminUser || hasPermission('finance_manage');

  // Today's appointments sorted chronologically
  const todayAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.dateKey === today && a.status !== 'cancelled')
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, today]
  );

  const activeLabOrders = useMemo(
    () => labOrders.filter((o) => o.stage !== 'delivered'),
    [labOrders]
  );
  const overdueLabOrders = useMemo(
    () => activeLabOrders.filter((o) => o.dueDateKey <= today),
    [activeLabOrders, today]
  );

  const activeImplants = useMemo(
    () => implants.filter((i) => i.stage !== 'delivered'),
    [implants]
  );

  const lowStockItems = useMemo(
    () => inventory.filter((i) => i.quantity <= i.minQuantity),
    [inventory]
  );

  const pendingFinancials = useMemo(
    () =>
      financials.filter(
        (f) =>
          (f.status === 'pending' || f.status === 'bounced') &&
          f.kind !== 'guarantee_check' &&
          f.kind !== 'expense' &&
          f.kind !== 'payment' &&
          f.subType !== 'refund' &&
          f.subType !== 'credit_usage'
      ),
    [financials]
  );

  const dueTodayOrOverdueFinancials = useMemo(
    () =>
      pendingFinancials
        .filter((f) => f.dueDateKey <= today || f.status === 'bounced')
        .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey)),
    [pendingFinancials, today]
  );

  const cashflow = useMemo(
    () =>
      computeClinicCashflowSummary({
        treatments,
        implants,
        labOrders,
        financials,
        staff,
        todayKey: today,
      }),
    [treatments, implants, labOrders, financials, staff, today]
  );

  const readinessSummary = useMemo(
    () =>
      evaluateClinicVisitReadiness({
        appointments,
        patients,
        implants,
        labOrders,
        labs,
        radiographyChecks: reminderPrefs.radiographyChecks,
        todayKey: today,
        horizonDays: 1,
        getPatientDebtInfo,
      }),
    [appointments, patients, implants, labOrders, labs, reminderPrefs.radiographyChecks, today, getPatientDebtInfo]
  );

  const postOpFollowups = useMemo(
    () =>
      evaluatePostOpFollowups({
        treatments,
        patients,
        customReminders,
        todayKey: today,
        clinicName: clinicName || 'کلینیک مینادنتال',
        clinicPhone: reminderPrefs.letterhead?.phone || '',
      }),
    [treatments, patients, customReminders, today, clinicName, reminderPrefs.letterhead?.phone]
  );

  // Live 2-Unit Status Monitors in Soft Pastel iOS 27 Harmony
  const liveUnitRadar = useMemo(() => {
    const targetUnits = ['یونیت آبی', 'یونیت زرد'];
    return targetUnits.map((unitName, idx) => {
      const isBlue = idx === 0;
      const unitApts = todayAppointments.filter((a) => {
        if (a.unitName === unitName) return true;
        if (isBlue && a.unitName === 'یونیت ۱') return true;
        if (!isBlue && (a.unitName === 'یونیت ۲' || a.unitName === 'یونیت ۳')) return true;
        if (!a.unitName) return todayAppointments.indexOf(a) % 2 === idx;
        return false;
      });
      const inProgressApt = unitApts.find((a) => a.status === 'in_progress');
      const arrivedApt = unitApts.find((a) => a.status === 'arrived');
      const scheduledApt = unitApts.find(
        (a) => a.status === 'scheduled' || a.status === 'confirmed'
      );
      const activeApt = inProgressApt || arrivedApt || scheduledApt || null;

      return {
        unitName,
        isBlue,
        countToday: unitApts.length,
        state: inProgressApt
          ? ('in_progress' as const)
          : arrivedApt
          ? ('arrived' as const)
          : scheduledApt
          ? ('scheduled' as const)
          : ('free' as const),
        appointment: activeApt,
      };
    });
  }, [todayAppointments]);

  const hubChips: IOS27ChipItem[] = useMemo(
    () => [
      {
        id: 'pulse',
        label: 'نبض زنده مطب',
        count: todayAppointments.length + dueTodayOrOverdueFinancials.length + overdueLabOrders.length,
        icon: <Activity className="w-3.5 h-3.5" />,
        color: '#0284C7',
      },
      {
        id: 'reception',
        label: 'نوبت فوری',
        count: todayAppointments.length,
        icon: <CalendarPlus className="w-3.5 h-3.5" />,
        color: '#0D9488',
      },
      {
        id: 'clinical',
        label: 'ثبت درمان',
        count: treatments.length,
        icon: <Stethoscope className="w-3.5 h-3.5" />,
        color: '#7C3AED',
      },
      {
        id: 'finance',
        label: 'صندوق و پوز',
        count: dueTodayOrOverdueFinancials.length,
        icon: <Wallet className="w-3.5 h-3.5" />,
        color: '#059669',
      },
    ],
    [
      todayAppointments.length,
      dueTodayOrOverdueFinancials.length,
      overdueLabOrders.length,
      treatments.length,
    ]
  );

  const hasOpenModalOverlay = (): boolean => {
    if (typeof document === 'undefined') return false;
    return Boolean(
      document.querySelector(
        '[role="dialog"][aria-modal="true"], [data-glass-sheet-id], [data-modal-open="true"]'
      )
    );
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1 || hasOpenModalOverlay()) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const ignore = Boolean(
      target?.closest(
        'input, textarea, select, canvas, [role="dialog"], [aria-modal="true"], [data-glass-sheet-id], [data-no-swipe="true"], .ios-momentum-scroll'
      )
    );
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), ignore };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignore || hasOpenModalOverlay() || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt > 600 || Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.9) return;

    if (mode === 'more') {
      return;
    }

    const order: DashboardHubChip[] = ['pulse', 'reception', 'clinical', 'finance'];
    const curIdx = order.indexOf(activeChip);
    const nextIdx = dx > 0 ? curIdx + 1 : curIdx - 1;
    if (nextIdx >= 0 && nextIdx < order.length) {
      triggerHaptic('selection');
      setActiveChip(order[nextIdx]);
    }
  };

  const showTempBanner = (msg: string) => {
    setLiveBannerMsg(msg);
    window.setTimeout(() => {
      setLiveBannerMsg((prev) => (prev === msg ? '' : prev));
    }, 4000);
  };

  const handleAdvanceAppointmentStatus = async (apt: Appointment) => {
    if (!canWriteAppointments && !canWriteTreatments) return;
    const nextMap: Record<string, Appointment['status']> = {
      scheduled: 'arrived',
      confirmed: 'arrived',
      arrived: 'in_progress',
      in_progress: 'completed',
    };
    const nextStatus = nextMap[apt.status];
    if (!nextStatus) return;
    setBusyActionId(apt.id);
    try {
      triggerHaptic('success');
      await upsertAppointment({
        ...apt,
        status: nextStatus,
      });
      const statusFa =
        nextStatus === 'arrived'
          ? 'حاضر در مطب'
          : nextStatus === 'in_progress'
          ? 'در حال درمان روی یونیت'
          : 'تکمیل نوبت';
      showTempBanner(`وضعیت نوبت «${apt.patientName}» به «${statusFa}» تغییر یافت.`);
    } catch {
      // Cancelled by user in 2-step confirmation
    } finally {
      setBusyActionId('');
    }
  };

  const handleQuickClearFinancialItem = async (itemId: string) => {
    if (!canManageFinance) return;
    const item = financials.find((f) => f.id === itemId);
    if (!item) return;
    setBusyActionId(item.id);
    try {
      await upsertFinancial({
        ...item,
        status: 'paid',
        ...(item.kind === 'check' ? { sayadiStatus: 'cleared' as const } : {}),
      });
      triggerHaptic('success');
      showTempBanner(`«${item.title}» (${item.patientName}) با موفقیت پاس و تسویه شد.`);
    } catch {
      // Cancelled by user in 2-step confirmation
    } finally {
      setBusyActionId('');
    }
  };

  // Core QBank Tiles on Primary Dashboard filtered by active staff role permissions
  const primaryTiles: Array<{ id: ModuleId; badge?: number }> = (
    [
      { id: 'appointments' as ModuleId, badge: todayAppointments.length },
      { id: 'treatments' as ModuleId, badge: treatments.length },
      {
        id: 'finance' as ModuleId,
        badge: canViewFinance ? (totalOpenFinancials ?? pendingFinancials.length) : undefined,
      },
      { id: 'lab' as ModuleId, badge: activeLabOrders.length },
      { id: 'implant' as ModuleId, badge: activeImplants.length },
      { id: 'reminders' as ModuleId, badge: notifications.length },
      { id: 'patients' as ModuleId, badge: totalCloudPatients ?? patients.length },
      { id: 'calendar' as ModuleId, badge: todayAppointments.length },
    ] as Array<{ id: ModuleId; badge?: number }>
  ).filter((t) => canAccessModule(t.id));

  const allTiles: Array<{ id: ModuleId; badge?: number }> = (
    [
      ...primaryTiles,
      { id: 'inventory' as ModuleId, badge: lowStockItems.length },
      { id: 'ai' as ModuleId },
      { id: 'messages' as ModuleId, badge: messages.length },
      { id: 'marketing' as ModuleId },
      { id: 'settings' as ModuleId },
    ] as Array<{ id: ModuleId; badge?: number }>
  ).filter((t) => canAccessModule(t.id));

  const keywords:Partial<Record<ModuleId,string>>={
    appointments:'رزرو وقت پذیرش', treatments:'خدمات دندان معاینه عصب کشی ترمیم',
    patients:'پرونده بیمار ثبت نام', lab:'پروتز قالب روکش آزمایشگاه',
    finance:'قسط چک هزینه درآمد صندوق پرداخت بدهی تراکنش تسویه',
    implant:'فیکسچر کاشت بارکد', inventory:'کالا مواد بارکد موجودی',
    settings:'بکاپ پشتیبان گیری کاربر پرسنل تعرفه فونت', ai:'هوش مصنوعی دستیار',
    marketing:'کمپین', reminders:'هشدار یادآور', messages:'پیامک'
  };
  const clean=(v:string)=>v.trim().toLowerCase().replace(/ي|ى/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c\u0640\u064b-\u065f]/g,'');
  const words=term.trim().split(/\s+/).map(clean).filter(Boolean);
  const matches=allTiles.filter(({id})=>{
    const t=MODULE_THEMES[id];
    const label=clean(t.title+' '+t.subtitle+' '+(keywords[id]||''));
    return words.every(w=>label.includes(w));
  });
  const focusItem=allTiles.find(t=>t.id==='appointments' && readinessSummary.blockedCount>0)
    ?? allTiles.find(t=>t.id==='inventory' && lowStockItems.length>0)
    ?? allTiles.find(t=>t.id==='appointments' && todayAppointments.length>0);
  const latestTreatment = treatments[0] || null;
  const nextAppointment = todayAppointments.find((a) => a.status !== 'completed') || null;
  const nextDueFinancial = dueTodayOrOverdueFinancials[0] || pendingFinancials[0] || null;
  const urgentLabOrImplant = overdueLabOrders[0] || activeLabOrders[0] || activeImplants[0] || null;
  const needCommandPanels = activeChip !== 'pulse' || fullScreenCard !== null;

  return (
    <div
      dir="rtl"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="w-full max-w-6xl mx-auto px-1.5 sm:px-3 pt-1 pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] space-y-2.5 text-right"
    >
      {/* ==================== UNIFIED iOS 27 PASTEL GLASS LIVE HUB (MATCHES ALL MODULE HEADERS) ==================== */}
      {mode === 'dashboard' && (
          <section className="md-hub-live glass-surface rounded-[22px] p-2.5 sm:p-3 space-y-2">
            <h2 className="md-section-name">وضعیت یونیت‌ها</h2>
          {/* Top Row: Two Soft Pastel iOS 27 Live Unit Pills (یونیت آبی & یونیت زرد) + Caller ID */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="grid grid-cols-2 gap-1.5 flex-1 min-w-0">
              {liveUnitRadar.map((u) => {
                const isTreating = u.state === 'in_progress';
                const isArrived = u.state === 'arrived';
                const isScheduled = u.state === 'scheduled';
                const shortUnitLabel = u.unitName.replace(/^یونیت\s+/, '');

                return (
                  <button
                    key={u.unitName}
                    type="button"
                    aria-label={u.unitName}
                    onClick={() => {
                      triggerHaptic('selection');
                      if (u.appointment) {
                        setPanelTrtPatientPrefill(u.appointment.patientId);
                        setFullScreenCard('clinical');
                      } else {
                        setPanelUnitPrefill(u.unitName);
                        setFullScreenCard('queue');
                      }
                    }}
                    className={`rounded-[15px] px-2.5 py-1.5 text-right border transition-all duration-150 active:scale-[0.98] flex flex-col justify-between min-w-0 bg-white dark:bg-slate-900/90 ${
                      isTreating
                        ? 'border-emerald-300/90 dark:border-emerald-700/70'
                        : isArrived
                        ? 'border-amber-300/90 dark:border-amber-700/70'
                        : 'border-slate-200/90 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full min-w-0">
                      <span className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 truncate whitespace-nowrap">
                        یونیت {shortUnitLabel}
                      </span>

                      <span
                        className={`text-[11px] font-bold shrink-0 whitespace-nowrap tabular-nums ${
                          isTreating
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isArrived
                            ? 'text-amber-700 dark:text-amber-400'
                            : isScheduled
                            ? 'text-sky-700 dark:text-sky-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isTreating
                          ? 'در حال درمان'
                          : isArrived
                          ? 'حاضر'
                          : isScheduled
                          ? toPersianDigits(u.appointment?.time || '')
                          : 'آزاد'}
                      </span>
                    </div>

                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5 w-full tabular-nums">
                      {u.appointment
                        ? u.appointment.patientName
                        : u.countToday > 0
                        ? `${toPersianDigits(u.countToday)} نوبت امروز`
                        : 'آماده پذیرش'}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('keyPress');
                onOpenIncomingCall();
              }}
              className="w-10 h-10 sm:w-auto sm:h-auto sm:px-3 sm:py-2 rounded-full sm:rounded-[14px] bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-100 text-[11px] font-bold flex items-center justify-center gap-1.5 shrink-0 transition-transform duration-100 active:scale-95"
              title="تماس ورودی"
              aria-label="تماس ورودی"
            >
              <PhoneIncoming className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="hidden sm:inline">تماس ورودی</span>
            </button>
          </div>

          {/* Unified iOS 27 Liquid Glass Horizontal Chip Bar */}
            <h2 className="md-section-name">کارهای امروز</h2>
          <IOS27ChipBar
            items={hubChips}
            activeId={activeChip}
            onSelect={(id) => {
              const next = id as DashboardHubChip;
              setActiveChip(next);
              if (next === 'reception') setFullScreenCard('queue');
              else if (next === 'clinical') setFullScreenCard('clinical');
              else if (next === 'finance') setFullScreenCard('finance');
              else setFullScreenCard(null);
            }}
            stretch
            layoutNamespace="dashboard-hub"
          />

          {/* Live Action Confirmation Toast */}
          {liveBannerMsg && (
            <div className="rounded-xl px-3 py-1.5 bg-emerald-600 text-white flex items-center justify-between gap-2 text-xs font-black">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{liveBannerMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setLiveBannerMsg('')}
                className="text-[11px] font-bold text-emerald-100 hover:text-white"
              >
                بستن
              </button>
            </div>
          )}

          {/* ==================== CHIP 1: ENLARGED 4 COMMAND CARDS (TAP TO OPEN FULL-SCREEN) ==================== */}
          {activeChip === 'pulse' && (
              <div className="md-actions grid grid-cols-2 lg:grid-cols-4 gap-2.5 animate-ios27-view">
              {/* 1. Today's Appointments & Queue Live Card */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  triggerHaptic('selection');
                  setFullScreenCard('queue');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFullScreenCard('queue');
                  }
                }}
                className="cursor-pointer rounded-[20px] p-3.5 sm:p-4 min-h-[132px] sm:min-h-[144px] bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between gap-2 transition active:scale-[0.985]"
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[12.5px] sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap truncate">
                    صف نوبت امروز
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] font-bold text-sky-700 dark:text-sky-400 tabular-nums whitespace-nowrap">
                      {toPersianDigits(todayAppointments.length)}
                    </span>
                    <Maximize2 className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  </div>
                </div>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-snug line-clamp-2">
                  {nextAppointment
                    ? `${toPersianDigits(nextAppointment.time)} · ${nextAppointment.patientName} (${nextAppointment.reason})`
                    : 'نوبت فعالی برای امروز ثبت نشده است'}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  {nextAppointment ? (
                    <button
                      type="button"
                      disabled={busyActionId === nextAppointment.id}
                      onClick={() => void handleAdvanceAppointmentStatus(nextAppointment)}
                      className="flex-1 py-1.5 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold truncate transition active:scale-95"
                    >
                      {nextAppointment.status === 'in_progress'
                        ? 'تکمیل درمان'
                        : nextAppointment.status === 'arrived'
                        ? 'شروع درمان'
                        : 'ثبت حضور بیمار'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setFullScreenCard('queue')}
                      className="flex-1 py-1.5 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>ثبت نوبت فوری</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Live Clinical Treatments & Palmer Chairside Card */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  triggerHaptic('selection');
                  setFullScreenCard('clinical');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFullScreenCard('clinical');
                  }
                }}
                className="cursor-pointer rounded-[20px] p-3.5 sm:p-4 min-h-[132px] sm:min-h-[144px] bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between gap-2 transition active:scale-[0.985]"
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[12.5px] sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap truncate">
                    میز درمان پزشک
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] font-bold text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {toPersianDigits(treatments.length)}
                    </span>
                    <Maximize2 className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  </div>
                </div>
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-snug flex flex-col gap-0.5 min-w-0">
                  {latestTreatment ? (
                    <>
                      <span className="truncate font-bold text-slate-800 dark:text-slate-200">
                        {latestTreatment.patientName}
                      </span>
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span className="truncate text-[11px] text-slate-500 dark:text-slate-400 flex-1">
                          {formatTreatmentInvoiceDetail(latestTreatment).fullTitle}
                        </span>
                        <PalmerInline code={latestTreatment.toothPalmer} className="text-[11px] shrink-0" />
                      </div>
                    </>
                  ) : (
                    <span>آماده ثبت درمان جدید</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setFullScreenCard('clinical')}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>ثبت درمان فوری</span>
                  </button>
                </div>
              </div>

              {/* 3. Live Finance, Cashier & Due Checks/Installments Card */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  triggerHaptic('selection');
                  setFullScreenCard('finance');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFullScreenCard('finance');
                  }
                }}
                className="cursor-pointer rounded-[20px] p-3.5 sm:p-4 min-h-[132px] sm:min-h-[144px] bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between gap-2 transition active:scale-[0.985]"
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[12.5px] sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap truncate">
                    مالی و سررسید
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {toPersianDigits(dueTodayOrOverdueFinancials.length)}
                    </span>
                    <Maximize2 className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  </div>
                </div>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-snug line-clamp-2 tabular-nums">
                  {nextDueFinancial
                    ? `${nextDueFinancial.patientName} · ${formatToman(nextDueFinancial.amount)}`
                    : `دریافتی امروز: ${
                        cashflow.todayCollected > 0
                          ? formatToman(cashflow.todayCollected)
                          : '۰ تومان'
                      }`}
                </p>
                <div className="flex flex-col sm:flex-row items-stretch gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  {nextDueFinancial && canManageFinance ? (
                    <button
                      type="button"
                      disabled={busyActionId === nextDueFinancial.id}
                      onClick={() => void handleQuickClearFinancialItem(nextDueFinancial.id)}
                      className="flex-1 py-1.5 px-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-[11px] font-bold whitespace-nowrap transition active:scale-95"
                    >
                      وصول چک/قسط
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setFullScreenCard('finance')}
                    className="flex-1 py-1.5 px-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-bold whitespace-nowrap transition active:scale-95"
                  >
                    صندوق / پوز
                  </button>
                </div>
              </div>

              {/* 4. Urgent Lab, Implant & Inventory Watchdog Card */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  triggerHaptic('selection');
                  setFullScreenCard('urgent');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFullScreenCard('urgent');
                  }
                }}
                className="cursor-pointer rounded-[20px] p-3.5 sm:p-4 min-h-[132px] sm:min-h-[144px] bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between gap-2 transition active:scale-[0.985]"
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[12.5px] sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap truncate">
                    پیگیری‌های فوری
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] font-bold text-rose-700 dark:text-rose-400 tabular-nums whitespace-nowrap">
                      {toPersianDigits(
                        overdueLabOrders.length +
                          activeImplants.length +
                          lowStockItems.length +
                          readinessSummary.blockedCount +
                          postOpFollowups.length
                      )}
                    </span>
                    <Maximize2 className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  </div>
                </div>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-snug line-clamp-2">
                  {(() => {
                    const parts: string[] = [];
                    if (readinessSummary.blockedCount > 0) {
                      parts.push(`${toPersianDigits(readinessSummary.blockedCount)} مانع آماده‌باش`);
                    }
                    if (postOpFollowups.length > 0) {
                      parts.push(`${toPersianDigits(postOpFollowups.length)} پیگیری بعد درمان`);
                    }
                    if (overdueLabOrders.length > 0) {
                      parts.push(`${toPersianDigits(overdueLabOrders.length)} لابراتوار معوقه`);
                    }
                    if (activeImplants.length > 0) {
                      parts.push(`${toPersianDigits(activeImplants.length)} ایمپلنت فعال`);
                    }
                    if (lowStockItems.length > 0) {
                      parts.push(`${toPersianDigits(lowStockItems.length)} کسری انبار`);
                    }
                    if (parts.length > 0) return parts.join(' · ');
                    return urgentLabOrImplant
                      ? `بیمار: ${urgentLabOrImplant.patientName}`
                      : 'همه سفارش‌ها و موجودی‌ها منظم است';
                  })()}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setFullScreenCard('urgent')}
                    className="flex-1 py-1.5 px-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-bold flex items-center justify-center gap-1 truncate transition active:scale-95"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>مشاهده همه ({toPersianDigits(activeLabOrders.length + activeImplants.length)})</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeChip === 'pulse' &&
            (readinessSummary.blockedCount > 0 ||
              readinessSummary.attentionCount > 0 ||
              postOpFollowups.length > 0) && (
              <div className="rounded-[18px] bg-white/90 dark:bg-slate-900/75 border border-slate-200/85 dark:border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-700 dark:text-slate-200 font-bold tabular-nums min-w-0">
                  {readinessSummary.blockedCount > 0 && (
                    <span className="text-rose-700 dark:text-rose-300 font-black">
                      {toPersianDigits(readinessSummary.blockedCount)} نوبت نیازمند CBCT/OPG یا کار لابراتوار
                    </span>
                  )}
                  {readinessSummary.blockedCount > 0 && postOpFollowups.length > 0 && (
                    <span aria-hidden="true" className="text-slate-300">·</span>
                  )}
                  {postOpFollowups.length > 0 && (
                    <span className="text-amber-800 dark:text-amber-300 font-black">
                      {toPersianDigits(postOpFollowups.length)} بیمار در صف مراقبت پس از درمان
                    </span>
                  )}
                  {readinessSummary.blockedCount === 0 &&
                    postOpFollowups.length === 0 &&
                    readinessSummary.attentionCount > 0 && (
                      <span className="text-slate-700 dark:text-slate-200 font-bold">
                        {toPersianDigits(readinessSummary.attentionCount)} نوبت امروز/فردا نیازمند یادآوری یا هماهنگی
                      </span>
                    )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(readinessSummary.blockedCount > 0 || readinessSummary.attentionCount > 0) &&
                    canAccessModule('appointments') && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          sessionStorage.setItem(
                            'minadental_focus_patient_module',
                            JSON.stringify({
                              targetModule: 'appointments',
                              chip: 'readiness',
                            })
                          );
                          onNavigate('appointments');
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-black whitespace-nowrap shrink-0 transition active:scale-95"
                      >
                        تابلوی آماده‌باش
                      </button>
                    )}
                  {postOpFollowups.length > 0 && canAccessModule('reminders') && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        sessionStorage.setItem(
                          'minadental_focus_patient_module',
                          JSON.stringify({
                            targetModule: 'reminders',
                            chip: 'autopilot',
                          })
                        );
                        onNavigate('reminders');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black whitespace-nowrap shrink-0 transition active:scale-95"
                    >
                      صف مراقبت پس از درمان
                    </button>
                  )}
                </div>
              </div>
            )}

          {needCommandPanels && (
            <Suspense fallback={null}>
              <DashboardCommandPanels
                today={today}
                activeChip={activeChip}
                setActiveChip={setActiveChip}
                fullScreenCard={fullScreenCard}
                setFullScreenCard={setFullScreenCard}
                liveBannerMsg={liveBannerMsg}
                setLiveBannerMsg={setLiveBannerMsg}
                showTempBanner={showTempBanner}
                busyActionId={busyActionId}
                setBusyActionId={setBusyActionId}
                initialUnitName={panelUnitPrefill}
                initialTrtPatientId={panelTrtPatientPrefill}
                todayAppointments={todayAppointments}
                activeLabOrders={activeLabOrders}
                activeImplants={activeImplants}
                lowStockItems={lowStockItems}
                pendingFinancials={pendingFinancials}
                cashflow={cashflow}
                onAdvanceAppointmentStatus={handleAdvanceAppointmentStatus}
                onQuickClearFinancialItem={handleQuickClearFinancialItem}
                onNavigate={onNavigate}
              />
            </Suspense>
          )}
        </section>
      )}

      {/* ==================== STREAMLINED 3D QBANK MODULE TILES (4+4 SWIPE CAROUSEL ON DASHBOARD) ==================== */}
      <section className="space-y-2.5">
        {mode === 'more' ? (
          <div className="md-directory grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <header className="md-hub-head">
              <div><h2>بخش‌های مطب</h2><span aria-live="polite">{toPersianDigits(matches.length)} بخش</span></div>
              <div className="md-finder">
                <Search size={19} aria-hidden="true"/>
                <input className="bg-transparent" type="search" autoComplete="off" maxLength={70} aria-label="جست‌وجوی بخش‌ها" placeholder="جست‌وجوی بخش یا خدمت" value={term} onChange={e=>setTerm(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setTerm('')}}/>
                {term && <button type="button" aria-label="پاک کردن جست‌وجو" onClick={()=>setTerm('')}><X size={18}/></button>}
              </div>
              {focusItem && !words.length && <button type="button" className="md-next-task" onClick={()=>{triggerHaptic('selection');onNavigate(focusItem.id)}}>
                {focusItem.id==='inventory' ? toPersianDigits(lowStockItems.length)+' کالا با موجودی کم' :
                  readinessSummary.blockedCount>0 ? toPersianDigits(readinessSummary.blockedCount)+' نوبت نیازمند بررسی' :
                  toPersianDigits(todayAppointments.length)+' نوبت امروز'}
                <ChevronLeft size={17} aria-hidden="true"/>
              </button>}
            </header>
            {!matches.length && <div role="status" className="md-no-match">بخشی پیدا نشد. نام کوتاه‌تری بنویسید.</div>}
            {[
              ['پذیرش و برنامه‌ریزی',['appointments','patients','calendar']],
              ['درمان و لابراتوار',['treatments','implant','lab']],
              ['امور مطب',['finance','inventory','reminders']],
              ['ارتباط و دستیار',['messages','marketing','ai']],
              ['مدیریت',['settings']]
            ].map(([title,items])=>{
              const group=(items as string[]).flatMap(key=>matches.filter(t=>t.id===key));
              if(!group.length)return null;
              return <React.Fragment key={String(title)}><h3 className="md-section-name">{String(title)}</h3>
              {group.map(({id,badge},idx)=>{
                const theme = MODULE_THEMES[id];
                return (
                  <CurvedModuleTile
                    key={id}
                    index={idx}
                    theme={theme}
                    badgeCount={badge}
                    onClick={() => onNavigate(id)}
                    icon={<ClinicModuleIcon moduleId={id} className="w-6.5 h-6.5" strokeWidth={1.75} />}
                  />
                );
              })}</React.Fragment>})}
            </div>
        ) : (
          <div className="space-y-2" data-no-swipe="true">
            {primaryTiles.length>4 && (
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-black text-slate-700 dark:text-slate-200">
                    {tilePage === 0 ? 'دسترسی سریع' : 'سایر بخش‌ها'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="صفحه اول"
                    aria-current={tilePage === 0 ? 'true' : undefined}
                    onClick={() => scrollToTilePage(0)}
                    className={`h-2 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 ${
                      tilePage === 0 ? 'w-5 bg-slate-900 dark:bg-slate-100' : 'w-2 bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label="صفحه دوم"
                    aria-current={tilePage === 1 ? 'true' : undefined}
                    onClick={() => scrollToTilePage(1)}
                    className={`h-2 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 ${
                      tilePage === 1 ? 'w-5 bg-slate-900 dark:bg-slate-100' : 'w-2 bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToTilePage(tilePage === 0 ? 1 : 0)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 text-[11px] font-black text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70"
              >
                {tilePage === 0 ? (
                  <>
                    <span>بخش‌های بعدی</span>
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>بخش‌های قبلی</span>
                  </>
                )}
              </button>
            </div>

            )}
            {/* 2-Page RTL Horizontal Snap Carousel (4 tiles per page = 2×2) */}
            <div
              ref={tileCarouselRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const nextPage: 0 | 1 =
                  Math.abs(el.scrollLeft) > el.clientWidth * 0.4 ? 1 : 0;
                if (nextPage !== tilePage) setTilePage(nextPage);
              }}
              className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth gap-3 pb-1"
            >
              {/* Slide 1: Tiles 1..4 */}
              <div className="w-full min-w-full max-w-full shrink-0 snap-center grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {primaryTiles.slice(0, 4).map(({ id, badge }, idx) => {
                  const theme = MODULE_THEMES[id];
                  return (
                    <CurvedModuleTile
                      key={id}
                      index={idx}
                      theme={theme}
                      badgeCount={badge}
                      onClick={() => onNavigate(id)}
                      icon={<ClinicModuleIcon moduleId={id} className="w-6.5 h-6.5" strokeWidth={1.75} />}
                    />
                  );
                })}
              </div>

              {primaryTiles.length>4 && (
              <div className="w-full min-w-full max-w-full shrink-0 snap-center grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {primaryTiles.slice(4, 8).map(({ id, badge }, idx) => {
                  const theme = MODULE_THEMES[id];
                  return (
                    <CurvedModuleTile
                      key={id}
                      index={idx + 4}
                      theme={theme}
                      badgeCount={badge}
                      onClick={() => onNavigate(id)}
                      icon={<ClinicModuleIcon moduleId={id} className="w-6.5 h-6.5" strokeWidth={1.75} />}
                    />
                  );
                })}
              </div>)}
            </div>
          </div>
        )}

        {mode !== "more" && <div className="pt-3 pb-4 text-center">
          <div className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>مینادنتال — مدیریت یکپارچه کلینیک</span>
            {canAccessModule('settings') && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="font-semibold text-sky-700 dark:text-sky-400 hover:underline underline-offset-2 transition"
                >
                  تنظیمات و نسخه
                </button>
              </>
            )}
          </div>
        </div>}
      </section>
    </div>
  );
};
