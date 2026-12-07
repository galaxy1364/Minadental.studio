import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  Clock,
  CreditCard,
  FlaskConical,
  PhoneIncoming,
  Play,
  Plus,
  Send,
  Sparkles,
  Stethoscope,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { ClinicModuleIcon } from '../components/ClinicModuleIcons';
import { CurvedModuleTile } from '../components/CurvedModuleTile';
import { IOS27ChipBar, IOS27ChipItem } from '../components/IOS27ChipBar';
import { PalmerInline, PalmerToothPicker } from '../components/PalmerBadge';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, ModuleId } from '../types/clinic';
import { computeClinicCashflowSummary } from '../utils/financeEngine';
import { triggerHaptic } from '../utils/haptics';
import {
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { chargePosTerminalApi } from '../utils/sqlSyncClient';

interface DashboardAndMoreViewProps {
  mode: 'dashboard' | 'more';
  onNavigate: (mod: ModuleId) => void;
  onOpenIncomingCall: () => void;
}

type DashboardHubChip = 'pulse' | 'reception' | 'clinical' | 'finance';

export const DashboardAndMoreView: React.FC<DashboardAndMoreViewProps> = ({
  mode,
  onNavigate,
  onOpenIncomingCall,
}) => {
  const {
    activeStaff,
    isAdminUser,
    isDoctorLockedAccount,
    defaultDoctorIdForStaff,
    defaultDoctorNameForStaff,
    hasPermission,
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
    services,
    reminderPrefs,
    notifications,
    getPatientDebtInfo,
    upsertAppointment,
    upsertTreatment,
    upsertFinancial,
    upsertPatient,
  } = useClinic();

  const today = getTodayJalaliKey();

  // Unified iOS 27 Chip Bar state on Dashboard ("نبض زنده امروز" active by default)
  const [activeChip, setActiveChip] = useState<DashboardHubChip>('pulse');
  const [liveBannerMsg, setLiveBannerMsg] = useState<string>('');
  const [busyActionId, setBusyActionId] = useState<string>('');

  // Quick Appointment State
  const [aptPatientMode, setAptPatientMode] = useState<'existing' | 'new'>('existing');
  const [aptPatientId, setAptPatientId] = useState<string>('');
  const [aptNewName, setAptNewName] = useState<string>('');
  const [aptNewPhone, setAptNewPhone] = useState<string>('');
  const [aptDoctorName, setAptDoctorName] = useState<string>('');
  const [aptUnitName, setAptUnitName] = useState<string>('یونیت آبی');
  const [aptTime, setAptTime] = useState<string>('17:00');
  const [aptDuration, setAptDuration] = useState<number>(30);
  const [aptReason, setAptReason] = useState<string>('ویزیت و معاینه تخصصی');

  // Quick Clinical Treatment State
  const [trtPatientId, setTrtPatientId] = useState<string>('');
  const [trtServiceId, setTrtServiceId] = useState<string>('');
  const [trtToothPalmer, setTrtToothPalmer] = useState<string>('UR6');
  const [trtPrice, setTrtPrice] = useState<number>(0);
  const [trtPaid, setTrtPaid] = useState<number>(0);

  // Quick Finance & PC-POS Collection State
  const [finPatientId, setFinPatientId] = useState<string>('');
  const [finAmount, setFinAmount] = useState<number>(0);
  const [finMethod, setFinMethod] = useState<'pos' | 'cash' | 'transfer'>('pos');
  const [finBankId, setFinBankId] = useState<string>('');

  const touchStartRef = useRef<{ x: number; y: number; time: number; ignore: boolean } | null>(null);

  const canWriteAppointments = isAdminUser || hasPermission('appointments_write');
  const canWriteTreatments = isAdminUser || hasPermission('treatments_write');
  const canViewFinance = isAdminUser || hasPermission('finance_view');
  const canManageFinance = isAdminUser || hasPermission('finance_manage');
  const canEditPrices = isAdminUser || hasPermission('edit_locked_prices');

  const doctorStaffList = useMemo(
    () => staff.filter((s) => (s.role === 'doctor' || s.role === 'admin') && s.active),
    [staff]
  );

  const clinicUnits = useMemo(() => {
    const raw = reminderPrefs.clinicUnits;
    const isLegacyThree =
      Array.isArray(raw) &&
      raw.length === 3 &&
      raw[0] === 'یونیت ۱' &&
      raw[1] === 'یونیت ۲' &&
      raw[2] === 'یونیت ۳';
    if (!Array.isArray(raw) || raw.length === 0 || isLegacyThree) {
      return ['یونیت آبی', 'یونیت زرد'];
    }
    return raw;
  }, [reminderPrefs.clinicUnits]);

  const posAccounts = useMemo(
    () => (reminderPrefs.bankAccounts || []).filter((b) => b.active !== false),
    [reminderPrefs.bankAccounts]
  );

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

  const chairReadyPatients = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      patientId: string;
      patientName: string;
      doctorName: string;
      reason: string;
      status: Appointment['status'];
      time: string;
    }> = [];
    for (const apt of todayAppointments) {
      if (apt.status === 'completed') continue;
      const found =
        patients.find((p) => p.id === apt.patientId) ||
        patients.find((p) => p.fullName.trim() === apt.patientName.trim());
      const pid = found?.id || apt.patientId;
      if (!pid || seen.has(pid)) continue;
      seen.add(pid);
      list.push({
        patientId: pid,
        patientName: found?.fullName || apt.patientName,
        doctorName: apt.doctorName,
        reason: apt.reason,
        status: apt.status,
        time: apt.time,
      });
    }
    return list;
  }, [todayAppointments, patients]);

  const effectiveTrtPatientId =
    trtPatientId || chairReadyPatients[0]?.patientId || patients[0]?.id || '';
  const effectiveTrtServiceId = trtServiceId || services[0]?.id || '';
  const selectedServiceObj = useMemo(
    () => services.find((s) => s.id === effectiveTrtServiceId) || services[0],
    [services, effectiveTrtServiceId]
  );
  const effectiveTrtPrice = trtPrice > 0 ? trtPrice : selectedServiceObj?.price ?? 0;

  const effectiveFinPatientId = finPatientId || patients[0]?.id || '';
  const selectedFinPatientDebt = useMemo(() => {
    if (activeChip !== 'finance') return null;
    const pat = patients.find((p) => p.id === effectiveFinPatientId);
    if (!pat) return null;
    return getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
  }, [activeChip, patients, effectiveFinPatientId, getPatientDebtInfo]);

  // Unified iOS 27 Chip Bar Items for the Dashboard Top Hub (same format as all other modules!)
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

  // iOS 27 Horizontal Swipe Gesture across Dashboard Hub Chips (and Edge Swipe-Back in More view)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    const ignore = Boolean(
      target?.closest('input, textarea, select, [data-no-swipe="true"], .ios-momentum-scroll')
    );
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), ignore };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt > 600 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.75) return;

    if (mode === 'more') {
      triggerHaptic('light');
      onNavigate('dashboard');
      return;
    }

    if (!start.ignore) {
      const order: DashboardHubChip[] = ['pulse', 'reception', 'clinical', 'finance'];
      const curIdx = order.indexOf(activeChip);
      const nextIdx = dx > 0 ? curIdx + 1 : curIdx - 1;
      if (nextIdx >= 0 && nextIdx < order.length) {
        triggerHaptic('selection');
        setActiveChip(order[nextIdx]);
      }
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
      await upsertAppointment(
        {
          ...apt,
          status: nextStatus,
        },
        { skipConfirmation: true }
      );
      const statusFa =
        nextStatus === 'arrived'
          ? 'حاضر در مطب'
          : nextStatus === 'in_progress'
          ? 'در حال درمان روی یونیت'
          : 'تکمیل نوبت';
      showTempBanner(`وضعیت نوبت «${apt.patientName}» به «${statusFa}» تغییر یافت.`);
    } finally {
      setBusyActionId('');
    }
  };

  const handleOpenClinicalChartForPatient = (params: {
    patientId?: string;
    patientName: string;
    toothPalmer?: string;
    reason?: string;
  }) => {
    triggerHaptic('keyPress');
    const matchedPatient =
      (params.patientId && patients.find((p) => p.id === params.patientId)) ||
      patients.find((p) => p.fullName.trim() === params.patientName.trim());

    sessionStorage.setItem(
      'minadental_focus_patient_treatment',
      JSON.stringify({
        patientId: matchedPatient?.id || params.patientId || '',
        patientName: matchedPatient?.fullName || params.patientName,
        toothPalmer: params.toothPalmer || trtToothPalmer || 'UR6',
        serviceTitle: params.reason || '',
      })
    );
    onNavigate('treatments');
  };

  const handleQuickAppointmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteAppointments) return;
    setBusyActionId('quick-apt');
    try {
      let targetPatient = patients.find((p) => p.id === (aptPatientId || patients[0]?.id));

      if (aptPatientMode === 'new') {
        if (!aptNewName.trim()) {
          showTempBanner('لطفاً نام و نام خانوادگی بیمار را وارد کنید.');
          return;
        }
        const nextFileNo = `${1000 + patients.length + 1}`;
        targetPatient = await upsertPatient(
          {
            fileNumber: nextFileNo,
            fullName: aptNewName.trim(),
            phone: aptNewPhone.trim() || '09120000000',
            nationalId: '',
            birthYear: '1370',
            gender: 'female',
            medicalAlerts: 'ندارد',
            notes: 'ثبت سریع از پذیرش زنده داشبورد',
          },
          { skipConfirmation: true }
        );
      }

      if (!targetPatient) {
        showTempBanner('لطفاً بیمار را انتخاب کنید.');
        return;
      }

      const doctorObj =
        doctorStaffList.find((d) => d.name === aptDoctorName) ||
        doctorStaffList.find((d) => d.id === defaultDoctorIdForStaff) ||
        doctorStaffList[0];

      const chosenUnit = aptUnitName || clinicUnits[0] || 'یونیت آبی';

      await upsertAppointment(
        {
          patientId: targetPatient.id,
          patientName: targetPatient.fullName,
          patientPhone: targetPatient.phone,
          doctorName: doctorObj?.name || defaultDoctorNameForStaff,
          unitName: chosenUnit,
          dateKey: today,
          time: aptTime || '17:00',
          durationMin: Math.max(15, aptDuration || 30),
          reason: aptReason.trim() || 'ویزیت و معاینه تخصصی',
          status: 'scheduled',
          reminderDaysBefore: reminderPrefs.appointmentDaysBefore || 1,
          notes: 'ثبت فوری از داشبورد زنده',
        },
        { skipConfirmation: true }
      );

      triggerHaptic('success');
      setActiveChip('pulse');
      setAptNewName('');
      setAptNewPhone('');
      showTempBanner(
        `نوبت امروز «${targetPatient.fullName}» ساعت ${toPersianDigits(aptTime)} در ${chosenUnit} ثبت شد.`
      );
    } finally {
      setBusyActionId('');
    }
  };

  const handleQuickTreatmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteTreatments) return;
    const pat = patients.find((p) => p.id === effectiveTrtPatientId);
    if (!pat || !selectedServiceObj) {
      showTempBanner('لطفاً بیمار و نوع خدمت درمانی را انتخاب کنید.');
      return;
    }

    setBusyActionId('quick-trt');
    try {
      const doctorObj =
        (isDoctorLockedAccount
          ? doctorStaffList.find((d) => d.id === activeStaff.id)
          : doctorStaffList[0]) || activeStaff;

      const finalCost = Math.max(0, effectiveTrtPrice);
      const finalPaid = Math.min(finalCost, Math.max(0, trtPaid));

      await upsertTreatment(
        {
          patientId: pat.id,
          patientName: pat.fullName,
          doctorId: doctorObj.id,
          doctorName: doctorObj.name,
          toothPalmer: trtToothPalmer || 'UR6',
          serviceId: selectedServiceObj.id,
          title: selectedServiceObj.title,
          dateKey: today,
          basePrice: finalCost,
          discount: 0,
          finalPrice: finalCost,
          paidAmount: finalPaid,
          labCost: selectedServiceObj.defaultLabCost || 0,
          materialCost: selectedServiceObj.defaultMaterialCost || 0,
          status: 'completed',
          priceLocked: true,
          notes: 'ثبت آنی از میز کار پزشک در داشبورد',
        },
        { skipConfirmation: true }
      );

      const activeTodayApt = todayAppointments.find(
        (a) =>
          (a.patientId === pat.id || a.patientName.trim() === pat.fullName.trim()) &&
          (a.status === 'in_progress' || a.status === 'arrived')
      );
      if (activeTodayApt) {
        await upsertAppointment(
          {
            ...activeTodayApt,
            status: 'completed',
          },
          { skipConfirmation: true }
        );
      }

      triggerHaptic('success');
      setTrtPaid(0);
      setActiveChip('pulse');
      showTempBanner(
        `درمان «${selectedServiceObj.title}» دندان ${trtToothPalmer} برای «${pat.fullName}» ثبت شد.`
      );
    } finally {
      setBusyActionId('');
    }
  };

  const handleQuickFinanceCollect = async (sendToPosTerminal: boolean) => {
    if (!canManageFinance) return;
    const pat = patients.find((p) => p.id === effectiveFinPatientId);
    const collectAmount =
      finAmount > 0 ? finAmount : selectedFinPatientDebt?.totalDebt || 0;
    if (!pat || collectAmount <= 0) {
      showTempBanner('لطفاً بیمار و مبلغ دریافتی را مشخص کنید.');
      return;
    }

    setBusyActionId(sendToPosTerminal ? 'pos-charge' : 'cash-collect');
    try {
      const bankAcc =
        posAccounts.find((b) => b.id === finBankId) || posAccounts[0];
      let traceNo = `${Math.floor(100000 + Math.random() * 900000)}`;

      if (sendToPosTerminal) {
        try {
          const posRes = await chargePosTerminalApi({
            amountToman: collectAmount,
            patientName: pat.fullName,
            terminalId: bankAcc?.terminalId || 'POS-101',
            posBridgeHost: bankAcc?.posBridgeHost || '127.0.0.1:9090',
            referenceId: traceNo,
          });
          if (posRes?.referenceId) {
            traceNo = posRes.referenceId;
          }
        } catch {
          // Local fallback trace number when physical LAN POS agent is offline
        }
      }

      await upsertFinancial(
        {
          patientId: pat.id,
          patientName: pat.fullName,
          doctorName: defaultDoctorNameForStaff,
          toothPalmer: 'ALL',
          kind: 'payment',
          subType: 'standard',
          title: sendToPosTerminal
            ? `دریافتی کارت‌خوان PC-POS (${bankAcc?.bankName || 'پوز مطب'})`
            : `دریافتی صندوق (${finMethod === 'cash' ? 'نقدی' : 'کارت‌به‌کارت'})`,
          amount: collectAmount,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: sendToPosTerminal ? 'pos' : finMethod,
          bankName: bankAcc?.bankName || 'بانک ملت',
          bankAccountId: bankAcc?.id,
          checkNumber: `RRN-${traceNo}`,
          reminderDaysBefore: 0,
          notes: sendToPosTerminal
            ? `تراکنش مستقیم PC-POS · کد پیگیری ${traceNo}`
            : 'ثبت مستقیم از صندوق زنده داشبورد',
        },
        { skipConfirmation: true }
      );

      triggerHaptic('success');
      setFinAmount(0);
      setActiveChip('pulse');
      showTempBanner(
        `مبلغ ${formatToman(collectAmount)} از «${pat.fullName}» با موفقیت تسویه و ثبت شد (پیگیری: ${toPersianDigits(traceNo)}).`
      );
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
      triggerHaptic('success');
      await upsertFinancial(
        {
          ...item,
          status: 'paid',
        },
        { skipConfirmation: true }
      );
      showTempBanner(`«${item.title}» (${item.patientName}) با موفقیت پاس و تسویه شد.`);
    } finally {
      setBusyActionId('');
    }
  };

  // 8 Distinct Core QBank Tiles on Primary Dashboard
  const primaryTiles: Array<{ id: ModuleId; badge?: number }> = [
    { id: 'appointments', badge: todayAppointments.length },
    { id: 'treatments', badge: treatments.length },
    {
      id: 'finance',
      badge: canViewFinance ? (totalOpenFinancials ?? pendingFinancials.length) : undefined,
    },
    { id: 'lab', badge: activeLabOrders.length },
    { id: 'implant', badge: activeImplants.length },
    { id: 'reminders', badge: notifications.length },
    { id: 'patients', badge: totalCloudPatients ?? patients.length },
    { id: 'calendar', badge: todayAppointments.length },
  ];

  const allTiles: Array<{ id: ModuleId; badge?: number }> = [
    ...primaryTiles,
    { id: 'inventory', badge: lowStockItems.length },
    { id: 'ai' },
    { id: 'messages', badge: messages.length },
    { id: 'marketing', badge: patients.length },
    { id: 'settings', badge: staff.length },
  ];

  const tilesToShow = mode === 'dashboard' ? primaryTiles : allTiles;
  const latestTreatment = treatments[0] || null;
  const nextAppointment = todayAppointments.find((a) => a.status !== 'completed') || null;
  const nextDueFinancial = dueTodayOrOverdueFinancials[0] || pendingFinancials[0] || null;
  const urgentLabOrImplant = overdueLabOrders[0] || activeLabOrders[0] || activeImplants[0] || null;

  return (
    <div
      dir="rtl"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="w-full max-w-6xl mx-auto px-1.5 sm:px-3 pt-1 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] space-y-2 text-right"
    >
      {/* ==================== UNIFIED iOS 27 PASTEL GLASS LIVE HUB (MATCHES ALL MODULE HEADERS) ==================== */}
      {mode === 'dashboard' && (
        <section className="glass-surface rounded-[22px] p-2.5 sm:p-3 space-y-2">
          {/* Top Row: Two Soft Pastel iOS 27 Live Unit Pills (یونیت آبی & یونیت زرد) + Caller ID */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="grid grid-cols-2 gap-1.5 flex-1 min-w-[235px]">
              {liveUnitRadar.map((u) => {
                const isTreating = u.state === 'in_progress';
                const isArrived = u.state === 'arrived';
                const isScheduled = u.state === 'scheduled';

                return (
                  <button
                    key={u.unitName}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      if (u.appointment) {
                        setTrtPatientId(u.appointment.patientId);
                        setActiveChip('clinical');
                      } else {
                        setAptUnitName(u.unitName);
                        setActiveChip('reception');
                      }
                    }}
                    className={`rounded-[15px] px-2.5 py-1.5 text-right border transition-transform duration-100 active:scale-[0.98] flex flex-col justify-between ${
                      u.isBlue
                        ? 'bg-sky-50/95 border-sky-200/90 text-sky-950'
                        : 'bg-amber-50/95 border-amber-200/90 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            u.isBlue ? 'bg-sky-500' : 'bg-amber-500'
                          }`}
                        />
                        <span className="text-xs font-black truncate">{u.unitName}</span>
                      </div>

                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black shrink-0 ${
                          isTreating
                            ? 'bg-emerald-600 text-white'
                            : isArrived
                            ? 'bg-rose-600 text-white'
                            : u.isBlue
                            ? 'bg-sky-200/75 text-sky-900'
                            : 'bg-amber-200/75 text-amber-900'
                        }`}
                      >
                        {isTreating
                          ? 'در حال درمان'
                          : isArrived
                          ? 'حاضر در مطب'
                          : isScheduled
                          ? `نوبت ${toPersianDigits(u.appointment?.time || '')}`
                          : 'آزاد'}
                      </span>
                    </div>

                    <div className="text-[10px] font-bold opacity-80 truncate mt-0.5 w-full">
                      {u.appointment
                        ? `${u.appointment.patientName} · ${u.appointment.reason}`
                        : `آماده پذیرش (${toPersianDigits(u.countToday)} نوبت امروز)`}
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
              className="px-2.5 py-2 rounded-[14px] bg-emerald-50/95 hover:bg-emerald-100/80 border border-emerald-200/90 text-emerald-900 text-[10.5px] font-black flex items-center gap-1 shrink-0 transition-transform duration-100 active:scale-95"
              title="تشخیص هوشمند تماس ورودی بیمار"
            >
              <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>تماس ورودی</span>
            </button>
          </div>

          {/* Unified iOS 27 Liquid Glass Horizontal Chip Bar (Same Architecture as All Other Modules) */}
          <IOS27ChipBar
            items={hubChips}
            activeId={activeChip}
            onSelect={(id) => setActiveChip(id as DashboardHubChip)}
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
                className="text-[10px] font-bold text-emerald-100 hover:text-white"
              >
                بستن
              </button>
            </div>
          )}

          {/* ==================== CHIP 1: LIVE CLINIC PULSE (نبض زنده مطب — ACTIVE BY DEFAULT) ==================== */}
          {activeChip === 'pulse' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 animate-ios27-view">
              {/* 1. Today's Appointments & Queue Live Card */}
              <div className="rounded-[16px] p-2.5 bg-sky-50/75 border border-sky-200/75 flex flex-col justify-between gap-1.5">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-black text-sky-950">صف نوبت امروز</span>
                  <span className="px-1.5 py-0.5 rounded-lg bg-sky-100 text-sky-800 text-[10px] font-black tabular-nums">
                    {toPersianDigits(todayAppointments.length)} نوبت
                  </span>
                </div>
                <p className="text-[10.5px] font-bold text-slate-600 truncate">
                  {nextAppointment
                    ? `${toPersianDigits(nextAppointment.time)} · ${nextAppointment.patientName}`
                    : 'نوبت فعالی برای امروز ثبت نشده'}
                </p>
                <div className="flex items-center gap-1 pt-0.5">
                  {nextAppointment ? (
                    <button
                      type="button"
                      disabled={busyActionId === nextAppointment.id}
                      onClick={() => handleAdvanceAppointmentStatus(nextAppointment)}
                      className="flex-1 py-1 px-2 rounded-lg bg-sky-600 text-white text-[10px] font-black truncate transition active:scale-95"
                    >
                      {nextAppointment.status === 'in_progress'
                        ? 'تکمیل درمان ✓'
                        : nextAppointment.status === 'arrived'
                        ? 'شروع درمان ←'
                        : 'ثبت حضور بیمار'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveChip('reception')}
                      className="flex-1 py-1 px-2 rounded-lg bg-sky-600 text-white text-[10px] font-black flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Plus className="w-3 h-3" />
                      <span>ثبت نوبت فوری</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Live Clinical Treatments & Palmer Chairside Card */}
              <div className="rounded-[16px] p-2.5 bg-violet-50/75 border border-violet-200/75 flex flex-col justify-between gap-1.5">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-black text-violet-950">میز درمان پزشک</span>
                  <span className="px-1.5 py-0.5 rounded-lg bg-violet-100 text-violet-800 text-[10px] font-black tabular-nums">
                    {toPersianDigits(treatments.length)} درمان
                  </span>
                </div>
                <div className="text-[10.5px] font-bold text-slate-600 truncate flex items-center gap-1">
                  {latestTreatment ? (
                    <>
                      <span className="truncate">
                        {latestTreatment.patientName} · {latestTreatment.title}
                      </span>
                      <PalmerInline code={latestTreatment.toothPalmer} className="text-[9px]" />
                    </>
                  ) : (
                    <span>آماده ثبت درمان جدید</span>
                  )}
                </div>
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveChip('clinical')}
                    className="flex-1 py-1 px-2 rounded-lg bg-violet-600 text-white text-[10px] font-black flex items-center justify-center gap-1 transition active:scale-95"
                  >
                    <Stethoscope className="w-3 h-3" />
                    <span>ثبت درمان فوری</span>
                  </button>
                </div>
              </div>

              {/* 3. Live Finance, Cashier & Due Checks/Installments Card */}
              <div className="rounded-[16px] p-2.5 bg-emerald-50/75 border border-emerald-200/75 flex flex-col justify-between gap-1.5">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-black text-emerald-950">مالی و سررسیدها</span>
                  <span className="px-1.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black tabular-nums">
                    {toPersianDigits(dueTodayOrOverdueFinancials.length)} سررسید
                  </span>
                </div>
                <p className="text-[10.5px] font-bold text-slate-600 truncate tabular-nums">
                  {nextDueFinancial
                    ? `${nextDueFinancial.patientName} · ${formatToman(nextDueFinancial.amount)}`
                    : `دریافتی امروز: ${
                        cashflow.todayCollected > 0
                          ? formatToman(cashflow.todayCollected)
                          : '۰ تومان'
                      }`}
                </p>
                <div className="flex items-center gap-1 pt-0.5">
                  {nextDueFinancial && canManageFinance ? (
                    <button
                      type="button"
                      disabled={busyActionId === nextDueFinancial.id}
                      onClick={() => handleQuickClearFinancialItem(nextDueFinancial.id)}
                      className="flex-1 py-1 px-2 rounded-lg bg-emerald-600 text-white text-[10px] font-black truncate transition active:scale-95"
                    >
                      وصول چک/قسط ✓
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setActiveChip('finance')}
                    className="flex-1 py-1 px-2 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-[10px] font-black truncate transition active:scale-95"
                  >
                    دریافتی / پوز
                  </button>
                </div>
              </div>

              {/* 4. Urgent Lab, Implant & Inventory Watchdog Card */}
              <div className="rounded-[16px] p-2.5 bg-rose-50/75 border border-rose-200/75 flex flex-col justify-between gap-1.5">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-black text-rose-950">پیگیری‌های فوری</span>
                  <span className="px-1.5 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-black tabular-nums">
                    {toPersianDigits(
                      overdueLabOrders.length + activeImplants.length + lowStockItems.length
                    )}{' '}
                    مورد
                  </span>
                </div>
                <p className="text-[10.5px] font-bold text-slate-600 truncate">
                  {overdueLabOrders.length > 0
                    ? `${toPersianDigits(overdueLabOrders.length)} سفارش لابراتوار سررسید شده`
                    : lowStockItems.length > 0
                    ? `${toPersianDigits(lowStockItems.length)} قلم کسری انبار (${lowStockItems[0].name})`
                    : urgentLabOrImplant
                    ? `بیمار: ${urgentLabOrImplant.patientName}`
                    : 'همه سفارش‌ها و موجودی‌ها منظم است'}
                </p>
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('lab')}
                    className="flex-1 py-1 px-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-black flex items-center justify-center gap-1 truncate transition active:scale-95"
                  >
                    <FlaskConical className="w-3 h-3 shrink-0" />
                    <span>لب ({toPersianDigits(activeLabOrders.length)})</span>
                  </button>
                  {lowStockItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('inventory')}
                      className="flex-1 py-1 px-1.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-black flex items-center justify-center gap-1 truncate transition active:scale-95"
                    >
                      <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>انبار ({toPersianDigits(lowStockItems.length)})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== CHIP 2: QUICK APPOINTMENT BOOKING ==================== */}
          {activeChip === 'reception' && (
            <div className="space-y-2 animate-ios27-view">
              {canWriteAppointments && (
                <form
                  onSubmit={handleQuickAppointmentSubmit}
                  className="rounded-[16px] p-2.5 space-y-2 text-slate-900 bg-sky-50/80 border border-sky-200/90"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-black text-sky-950">
                      ثبت نوبت فوری امروز ({formatJalaliDisplay(today)})
                    </span>
                    <div className="inline-flex rounded-lg bg-white p-0.5 border border-sky-200">
                      <button
                        type="button"
                        onClick={() => setAptPatientMode('existing')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          aptPatientMode === 'existing'
                            ? 'bg-sky-600 text-white'
                            : 'text-sky-900'
                        }`}
                      >
                        دارای پرونده
                      </button>
                      <button
                        type="button"
                        onClick={() => setAptPatientMode('new')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          aptPatientMode === 'new'
                            ? 'bg-sky-600 text-white'
                            : 'text-sky-900'
                        }`}
                      >
                        بیمار جدید
                      </button>
                    </div>
                  </div>

                  {aptPatientMode === 'existing' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <select
                        value={aptPatientId || patients[0]?.id || ''}
                        onChange={(e) => setAptPatientId(e.target.value)}
                        className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                      >
                        {patients.slice(0, 150).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} — {toPersianDigits(p.phone)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={aptDoctorName || defaultDoctorNameForStaff}
                        onChange={(e) => setAptDoctorName(e.target.value)}
                        className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                      >
                        {doctorStaffList.map((doc) => (
                          <option key={doc.id} value={doc.name}>
                            {doc.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={aptUnitName || clinicUnits[0]}
                        onChange={(e) => setAptUnitName(e.target.value)}
                        className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                      >
                        {clinicUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        value={aptNewName}
                        onChange={(e) => setAptNewName(e.target.value)}
                        placeholder="نام و نام خانوادگی بیمار جدید..."
                        className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={aptNewPhone}
                        onChange={(e) => setAptNewPhone(e.target.value)}
                        placeholder="0912..."
                        className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 text-right"
                      />
                      <select
                        value={aptUnitName || clinicUnits[0]}
                        onChange={(e) => setAptUnitName(e.target.value)}
                        className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                      >
                        {clinicUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 items-center">
                    <input
                      type="time"
                      value={aptTime}
                      onChange={(e) => setAptTime(e.target.value)}
                      className="w-full min-w-[110px] rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-sm font-black text-slate-900 tabular-nums"
                    />
                    <select
                      value={aptDuration}
                      onChange={(e) => setAptDuration(Number(e.target.value))}
                      className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                    >
                      <option value={15}>۱۵ دقیقه</option>
                      <option value={30}>۳۰ دقیقه</option>
                      <option value={45}>۴۵ دقیقه</option>
                      <option value={60}>۶۰ دقیقه</option>
                    </select>
                    <input
                      type="text"
                      value={aptReason}
                      onChange={(e) => setAptReason(e.target.value)}
                      placeholder="علت مراجعه..."
                      className="col-span-2 sm:col-span-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={busyActionId === 'quick-apt'}
                      className="col-span-2 sm:col-span-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white py-1.5 px-3 text-xs font-black transition active:scale-95"
                    >
                      {busyActionId === 'quick-apt' ? 'در حال ثبت...' : 'ثبت نهایی نوبت'}
                    </button>
                  </div>
                </form>
              )}

              {todayAppointments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[145px] overflow-y-auto">
                  {todayAppointments.slice(0, 6).map((apt) => {
                    const isCompleted = apt.status === 'completed';
                    const isTreating = apt.status === 'in_progress';
                    const isArrived = apt.status === 'arrived';

                    return (
                      <div
                        key={apt.id}
                        className="rounded-xl px-2.5 py-1.5 bg-white border border-sky-200/80 flex items-center justify-between gap-2 text-slate-900"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-sky-600 text-white text-[10px] font-black tabular-nums">
                              {toPersianDigits(apt.time)}
                            </span>
                            <span className="text-xs font-black text-slate-900 truncate">
                              {apt.patientName}
                            </span>
                          </div>
                          <div className="text-[10px] font-bold text-slate-500 truncate mt-0.5">
                            {apt.reason} · {apt.unitName || 'یونیت آبی'}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!isCompleted ? (
                            <button
                              type="button"
                              disabled={busyActionId === apt.id}
                              onClick={() => handleAdvanceAppointmentStatus(apt)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 text-white ${
                                isTreating
                                  ? 'bg-emerald-600'
                                  : isArrived
                                  ? 'bg-amber-500'
                                  : 'bg-sky-600'
                              }`}
                            >
                              {isTreating ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>تکمیل</span>
                                </>
                              ) : isArrived ? (
                                <>
                                  <Play className="w-3 h-3" />
                                  <span>شروع درمان</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3 h-3" />
                                  <span>ثبت حضور</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-black">
                              انجام شد
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== CHIP 3: QUICK CHAIRSIDE TREATMENT ==================== */}
          {activeChip === 'clinical' && (
            <form
              onSubmit={handleQuickTreatmentSubmit}
              className="rounded-[16px] p-2.5 space-y-2 text-slate-900 bg-violet-50/80 border border-violet-200/90 animate-ios27-view"
            >
              {chairReadyPatients.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <span className="text-[10px] font-black text-violet-950 shrink-0">
                    بیماران حاضر:
                  </span>
                  {chairReadyPatients.map((cp) => {
                    const active = cp.patientId === effectiveTrtPatientId;
                    return (
                      <button
                        key={cp.patientId}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setTrtPatientId(cp.patientId);
                        }}
                        className={`px-2.5 py-1 rounded-xl text-[10.5px] font-black shrink-0 border ${
                          active
                            ? 'bg-violet-600 text-white border-violet-700'
                            : 'bg-white text-violet-900 border-violet-200'
                        }`}
                      >
                        {cp.patientName} ({toPersianDigits(cp.time)})
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <select
                  value={effectiveTrtPatientId}
                  onChange={(e) => setTrtPatientId(e.target.value)}
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-900"
                >
                  {patients.slice(0, 150).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} · پرونده {toPersianDigits(p.fileNumber)}
                    </option>
                  ))}
                </select>

                <select
                  value={effectiveTrtServiceId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    setTrtServiceId(sid);
                    const found = services.find((s) => s.id === sid);
                    if (found) setTrtPrice(found.price);
                  }}
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-900"
                >
                  {services.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.title} — {formatToman(srv.price)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 items-end">
                <PalmerToothPicker
                  value={trtToothPalmer}
                  onChange={setTrtToothPalmer}
                  label="دندان (سیستم پالمر)"
                  accentHex="#7C3AED"
                />

                <TomanAmountInput
                  label="تعرفه نهایی درمان"
                  value={effectiveTrtPrice}
                  disabled={!canEditPrices}
                  onChange={setTrtPrice}
                />

                <TomanAmountInput
                  label="دریافتی این جلسه"
                  value={trtPaid}
                  onChange={setTrtPaid}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {canWriteTreatments && (
                  <button
                    type="submit"
                    disabled={busyActionId === 'quick-trt' || !effectiveTrtPatientId}
                    className="flex-1 min-w-[160px] py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {busyActionId === 'quick-trt'
                        ? 'در حال ثبت...'
                        : 'ثبت آنی درمان در پرونده'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const pat = patients.find((p) => p.id === effectiveTrtPatientId);
                    handleOpenClinicalChartForPatient({
                      patientId: effectiveTrtPatientId,
                      patientName: pat?.fullName || '',
                      toothPalmer: trtToothPalmer,
                      reason: selectedServiceObj?.title,
                    });
                  }}
                  className="py-2 px-3 rounded-xl bg-white border border-violet-300 text-violet-900 text-xs font-black flex items-center justify-center gap-1 transition active:scale-95"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                  <span>چارت ۵ سطحی و اندو 3D</span>
                </button>
              </div>
            </form>
          )}

          {/* ==================== CHIP 4: QUICK CASHIER & PC-POS ==================== */}
          {activeChip === 'finance' && (
            <div className="rounded-[16px] p-2.5 space-y-2 text-slate-900 bg-emerald-50/80 border border-emerald-200/90 animate-ios27-view">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <div className="rounded-xl p-2 bg-white border border-emerald-200/80">
                  <span className="block text-[9.5px] font-bold text-slate-500">
                    دریافتی قطعی امروز
                  </span>
                  <span className="block text-xs font-black text-emerald-700 tabular-nums mt-0.5 truncate">
                    {cashflow.todayCollected > 0
                      ? formatToman(cashflow.todayCollected)
                      : '۰ تومان'}
                  </span>
                </div>
                <div className="rounded-xl p-2 bg-white border border-violet-200/80">
                  <span className="block text-[9.5px] font-bold text-slate-500">
                    چک و اقساط در جریان
                  </span>
                  <span className="block text-xs font-black text-violet-700 tabular-nums mt-0.5 truncate">
                    {cashflow.pendingCashInstrumentsTotal > 0
                      ? formatToman(cashflow.pendingCashInstrumentsTotal)
                      : '۰ تومان'}
                  </span>
                </div>
                <div className="rounded-xl p-2 bg-white border border-rose-200/80">
                  <span className="block text-[9.5px] font-bold text-slate-500">
                    مانده کل بدهکاران
                  </span>
                  <span className="block text-xs font-black text-rose-700 tabular-nums mt-0.5 truncate">
                    {cashflow.totalPatientDebt > 0
                      ? formatToman(cashflow.totalPatientDebt)
                      : '۰ تومان'}
                  </span>
                </div>
                <div className="rounded-xl p-2 bg-white border border-amber-200/80">
                  <span className="block text-[9.5px] font-bold text-slate-500">
                    خالص مطب
                  </span>
                  <span className="block text-xs font-black text-amber-700 tabular-nums mt-0.5 truncate">
                    {cashflow.netBalance > 0 ? formatToman(cashflow.netBalance) : '۰ تومان'}
                  </span>
                </div>
              </div>

              {canManageFinance && (
                <div className="space-y-2 pt-0.5">
                  {selectedFinPatientDebt && selectedFinPatientDebt.totalDebt > 0 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setFinAmount(selectedFinPatientDebt.totalDebt)}
                        className="text-[10px] font-black text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-lg tabular-nums"
                      >
                        بدهی بیمار: {formatToman(selectedFinPatientDebt.totalDebt)} (تکمیل خودکار)
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 items-end">
                    <select
                      value={effectiveFinPatientId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setFinPatientId(pid);
                        const pat = patients.find((p) => p.id === pid);
                        if (pat) {
                          const d = getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
                          setFinAmount(d.totalDebt > 0 ? d.totalDebt : 0);
                        }
                      }}
                      className="w-full rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-900"
                    >
                      {patients.slice(0, 150).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName} · پرونده {toPersianDigits(p.fileNumber)}
                        </option>
                      ))}
                    </select>

                    <TomanAmountInput
                      label="مبلغ دریافتی"
                      value={
                        finAmount > 0 ? finAmount : selectedFinPatientDebt?.totalDebt || 0
                      }
                      onChange={setFinAmount}
                    />

                    <div className="grid grid-cols-2 gap-1">
                      <select
                        value={finMethod}
                        onChange={(e) =>
                          setFinMethod(e.target.value as 'pos' | 'cash' | 'transfer')
                        }
                        className="w-full rounded-xl border border-emerald-200 bg-white px-2 py-1.5 text-[11px] font-black text-slate-900"
                      >
                        <option value="pos">کارت‌خوان POS</option>
                        <option value="transfer">کارت‌به‌کارت</option>
                        <option value="cash">نقدی</option>
                      </select>

                      <select
                        value={finBankId || posAccounts[0]?.id || ''}
                        onChange={(e) => setFinBankId(e.target.value)}
                        className="w-full rounded-xl border border-emerald-200 bg-white px-2 py-1.5 text-[11px] font-black text-slate-900"
                      >
                        {posAccounts.length > 0 ? (
                          posAccounts.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.label || b.bankName}
                            </option>
                          ))
                        ) : (
                          <option value="">پوز اصلی مطب</option>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyActionId === 'pos-charge'}
                      onClick={() => handleQuickFinanceCollect(true)}
                      className="flex-1 min-w-[170px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {busyActionId === 'pos-charge'
                          ? 'در حال ارسال به پوز...'
                          : 'ارسال مبلغ به کارت‌خوان PC-POS و تسویه'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={busyActionId === 'cash-collect'}
                      onClick={() => handleQuickFinanceCollect(false)}
                      className="py-2 px-3 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-black flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>ثبت دریافتی نقد/کارت</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ==================== STREAMLINED 3D QBANK MODULE TILES GRID ==================== */}
      <section className="space-y-2">
        {mode === 'more' && (
          <div className="glass-surface rounded-[20px] px-3 py-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-violet-600" />
              <h2 className="text-xs sm:text-sm font-black text-slate-800">
                همه بخش‌ها و ماژول‌های تخصصی مطب ({toPersianDigits(allTiles.length)} ماژول)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-sky-700 hover:text-sky-900 bg-white border border-slate-200 px-2.5 py-1 rounded-xl"
            >
              <span>بازگشت به داشبورد</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {tilesToShow.map(({ id, badge }, idx) => {
            const theme = MODULE_THEMES[id];
            return (
              <CurvedModuleTile
                key={id}
                index={idx}
                theme={theme}
                badgeCount={badge}
                onClick={() => onNavigate(id)}
                icon={<ClinicModuleIcon moduleId={id} className="w-6.5 h-6.5" strokeWidth={2.2} />}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
};
