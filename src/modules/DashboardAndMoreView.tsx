import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Bell,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  FlaskConical,
  Maximize2,
  Package,
  PhoneIncoming,
  Play,
  Plus,
  Send,
  Sparkles,
  Stethoscope,
  UserCheck,
  Wallet,
  X,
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
import { formatTreatmentInvoiceDetail } from '../utils/treatmentInvoiceDetail';

interface DashboardAndMoreViewProps {
  mode: 'dashboard' | 'more';
  onNavigate: (mod: ModuleId) => void;
  onOpenIncomingCall: () => void;
}

type DashboardHubChip = 'pulse' | 'reception' | 'clinical' | 'finance';
type DashboardFullScreenCard = 'queue' | 'clinical' | 'finance' | 'urgent' | null;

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
    requestTwoStepConfirmation,
    canAccessModule,
  } = useClinic();

  const today = getTodayJalaliKey();

  // Unified iOS 27 Chip Bar state on Dashboard ("نبض زنده امروز" active by default)
  const [activeChip, setActiveChip] = useState<DashboardHubChip>('pulse');
  const [fullScreenCard, setFullScreenCard] = useState<DashboardFullScreenCard>(null);
  const [tilePage, setTilePage] = useState<0 | 1>(0);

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
  const tileCarouselRef = useRef<HTMLDivElement | null>(null);
  const [liveBannerMsg, setLiveBannerMsg] = useState<string>('');
  const [busyActionId, setBusyActionId] = useState<string>('');

  // Quick Appointment State (starts unselected to prevent accidental submissions)
  const [aptPatientMode, setAptPatientMode] = useState<'existing' | 'new'>('existing');
  const [aptPatientId, setAptPatientId] = useState<string>('');
  const [aptNewName, setAptNewName] = useState<string>('');
  const [aptNewPhone, setAptNewPhone] = useState<string>('');
  const [aptDoctorName, setAptDoctorName] = useState<string>(
    activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : ''
  );
  const [aptUnitName, setAptUnitName] = useState<string>('');
  const [aptTime, setAptTime] = useState<string>('');
  const [aptDuration, setAptDuration] = useState<number>(30);
  const [aptReason, setAptReason] = useState<string>('');

  // Quick Clinical Treatment State (starts unselected)
  const [trtPatientId, setTrtPatientId] = useState<string>('');
  const [trtDoctorId, setTrtDoctorId] = useState<string>(
    activeStaff.role === 'doctor' ? defaultDoctorIdForStaff : ''
  );
  const [trtServiceId, setTrtServiceId] = useState<string>('');
  const [trtToothPalmer, setTrtToothPalmer] = useState<string>('');
  const [trtPrice, setTrtPrice] = useState<number>(0);
  const [trtPaid, setTrtPaid] = useState<number>(0);

  // Quick Finance & PC-POS Collection State (starts unselected)
  const [finPatientId, setFinPatientId] = useState<string>('');
  const [finAmount, setFinAmount] = useState<number>(0);
  const [finMethod, setFinMethod] = useState<'pos' | 'cash' | 'transfer' | ''>('');
  const [finBankId, setFinBankId] = useState<string>('');

  const touchStartRef = useRef<{ x: number; y: number; time: number; ignore: boolean } | null>(null);

  const jumpFromDashboardApt = (
    apt: Appointment,
    targetMod: 'treatments' | 'finance' | 'lab' | 'implant'
  ) => {
    triggerHaptic('selection');
    const patTrts = treatments
      .filter(
        (t) =>
          (apt.patientId && t.patientId === apt.patientId) ||
          t.patientName.trim() === apt.patientName.trim()
      )
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    const latestTrt = patTrts[0];
    const resolvedTooth = apt.toothPalmer || latestTrt?.toothPalmer || '';
    const resolvedTitle = latestTrt
      ? formatTreatmentInvoiceDetail(latestTrt).fullTitle
      : apt.reason || '';
    const debt = getPatientDebtInfo(apt.patientId, apt.patientName, apt.patientPhone);

    if (targetMod === 'treatments') {
      sessionStorage.setItem(
        'minadental_focus_patient_treatment',
        JSON.stringify({
          appointmentId: apt.id,
          patientId: apt.patientId,
          patientName: apt.patientName,
          patientPhone: apt.patientPhone,
          toothPalmer: resolvedTooth,
          reason: apt.reason,
          doctorName: apt.doctorName,
          estimatedCost: apt.estimatedCost || 0,
          autoOpenNew: true,
        })
      );
      setFullScreenCard(null);
      onNavigate('treatments');
      return;
    }

    sessionStorage.setItem(
      'minadental_focus_patient_module',
      JSON.stringify({
        targetModule: targetMod,
        autoOpenNew: true,
        appointmentId: apt.id,
        patientId: apt.patientId,
        patientName: apt.patientName,
        patientPhone: apt.patientPhone,
        toothPalmer: resolvedTooth,
        doctorName: apt.doctorName || latestTrt?.doctorName || '',
        treatmentTitle: resolvedTitle,
        remainingAmount: debt.totalDebt,
        labCost: latestTrt?.labCost || 0,
      })
    );
    setFullScreenCard(null);
    onNavigate(targetMod);
  };

  const scrollToTilePage = (page: 0 | 1) => {
    triggerHaptic('selection');
    setTilePage(page);
    const el = tileCarouselRef.current;
    if (!el) return;
    // RTL scrollLeft can be negative in modern browsers; compute directional target safely
    const w = el.clientWidth;
    if (page === 0) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      const target = getComputedStyle(el).direction === 'rtl' ? -w : w;
      el.scrollTo({ left: target, behavior: 'smooth' });
    }
  };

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

  const effectiveTrtPatientId = trtPatientId;
  const effectiveTrtServiceId = trtServiceId;
  const selectedServiceObj = useMemo(
    () => services.find((s) => s.id === effectiveTrtServiceId),
    [services, effectiveTrtServiceId]
  );
  const effectiveTrtPrice = trtPrice > 0 ? trtPrice : selectedServiceObj?.price ?? 0;

  const effectiveFinPatientId = finPatientId;
  const selectedFinPatientDebt = useMemo(() => {
    if ((activeChip !== 'finance' && fullScreenCard !== 'finance') || !effectiveFinPatientId) return null;
    const pat = patients.find((p) => p.id === effectiveFinPatientId);
    if (!pat) return null;
    return getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
  }, [activeChip, fullScreenCard, patients, effectiveFinPatientId, getPatientDebtInfo]);

  // Strict same-day duplicate patient appointment check for Quick Reception
  const quickAptSameDayDuplicate = useMemo(() => {
    const cleanPhone = (val?: string) => (val || '').replace(/\D/g, '');
    const targetPat =
      aptPatientMode === 'existing' ? patients.find((p) => p.id === aptPatientId) : undefined;
    const targetName = (
      aptPatientMode === 'new' ? aptNewName : targetPat?.fullName || ''
    ).trim();
    const targetPhone = cleanPhone(
      aptPatientMode === 'new' ? aptNewPhone : targetPat?.phone || ''
    );
    if (!targetPat && !targetName && targetPhone.length < 10) return null;
    return (
      todayAppointments.find((a) => {
        if (a.status === 'no_show' || a.status === 'waitlist') return false;
        const sameId = Boolean(targetPat && a.patientId === targetPat.id);
        const sameName = Boolean(targetName && a.patientName.trim() === targetName);
        const samePhone = Boolean(
          targetPhone.length >= 10 && cleanPhone(a.patientPhone) === targetPhone
        );
        return sameId || sameName || samePhone;
      }) || null
    );
  }, [aptPatientMode, aptPatientId, aptNewName, aptNewPhone, patients, todayAppointments]);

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
        toothPalmer: params.toothPalmer || trtToothPalmer || '',
        serviceTitle: params.reason || '',
      })
    );
    onNavigate('treatments');
  };

  const handleQuickAppointmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteAppointments) return;

    const chosenDoctorName = isDoctorLockedAccount
      ? defaultDoctorNameForStaff
      : aptDoctorName.trim();
    if (!chosenDoctorName) {
      showTempBanner('لطفاً پزشک معالج را انتخاب کنید.');
      return;
    }
    if (!aptUnitName) {
      showTempBanner('لطفاً یونیت درمانی را انتخاب کنید.');
      return;
    }
    if (!aptTime) {
      showTempBanner('لطفاً ساعت نوبت را مشخص کنید.');
      return;
    }
    if (!aptReason.trim()) {
      showTempBanner('لطفاً علت مراجعه را وارد کنید.');
      return;
    }
    if (quickAptSameDayDuplicate) {
      showTempBanner(
        `ثبت نوبت دوم در همان روز مجاز نیست — ${quickAptSameDayDuplicate.patientName} امروز ساعت ${toPersianDigits(
          quickAptSameDayDuplicate.time
        )} نوبت فعال دارد.`
      );
      return;
    }

    setBusyActionId('quick-apt');
    try {
      let targetPatient =
        aptPatientMode === 'existing'
          ? patients.find((p) => p.id === aptPatientId)
          : undefined;

      if (aptPatientMode === 'new') {
        if (!aptNewName.trim()) {
          showTempBanner('لطفاً نام و نام خانوادگی بیمار جدید را وارد کنید.');
          return;
        }
        const nextFileNo = `${1000 + patients.length + 1}`;
        await requestTwoStepConfirmation({
          kind: 'create',
          moduleLabel: 'نوبت‌دهی و پرونده بیمار',
          actionTitle: 'ثبت بیمار جدید و نوبت فوری امروز',
          summaryText: `پرونده شماره ${toPersianDigits(nextFileNo)} و نوبت امروز هم‌زمان ثبت می‌شوند.`,
          fields: [
            { label: 'بیمار جدید', afterValue: aptNewName.trim() },
            { label: 'تلفن تماس', afterValue: aptNewPhone.trim() || 'ثبت‌نشده' },
            { label: 'پزشک معالج', afterValue: chosenDoctorName },
            { label: 'یونیت و ساعت', afterValue: `${aptUnitName} · ${toPersianDigits(aptTime)}` },
            { label: 'علت مراجعه', afterValue: aptReason.trim() },
          ],
        });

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

        await upsertAppointment(
          {
            patientId: targetPatient.id,
            patientName: targetPatient.fullName,
            patientPhone: targetPatient.phone,
            doctorName: chosenDoctorName,
            unitName: aptUnitName,
            dateKey: today,
            time: aptTime,
            durationMin: Math.max(15, aptDuration || 30),
            reason: aptReason.trim(),
            status: 'scheduled',
            reminderDaysBefore: reminderPrefs.appointmentDaysBefore || 1,
            notes: 'ثبت فوری از داشبورد زنده',
          },
          { skipConfirmation: true }
        );
      } else {
        if (!targetPatient) {
          showTempBanner('لطفاً بیمار را انتخاب کنید.');
          return;
        }

        await upsertAppointment({
          patientId: targetPatient.id,
          patientName: targetPatient.fullName,
          patientPhone: targetPatient.phone,
          doctorName: chosenDoctorName,
          unitName: aptUnitName,
          dateKey: today,
          time: aptTime,
          durationMin: Math.max(15, aptDuration || 30),
          reason: aptReason.trim(),
          status: 'scheduled',
          reminderDaysBefore: reminderPrefs.appointmentDaysBefore || 1,
          notes: 'ثبت فوری از داشبورد زنده',
        });
      }

      triggerHaptic('success');
      setActiveChip('pulse');
      setAptPatientId('');
      setAptNewName('');
      setAptNewPhone('');
      setAptUnitName('');
      setAptTime('');
      setAptReason('');
      if (!isDoctorLockedAccount) setAptDoctorName('');
      showTempBanner(
        `نوبت امروز «${targetPatient.fullName}» ساعت ${toPersianDigits(aptTime)} در ${aptUnitName} ثبت شد.`
      );
    } catch {
      // Cancelled by user in 2-step confirmation
    } finally {
      setBusyActionId('');
    }
  };

  const handleQuickTreatmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteTreatments) return;
    const pat = patients.find((p) => p.id === effectiveTrtPatientId);
    if (!pat) {
      showTempBanner('لطفاً بیمار را انتخاب کنید.');
      return;
    }
    const doctorObj = isDoctorLockedAccount
      ? doctorStaffList.find((d) => d.id === activeStaff.id) || activeStaff
      : doctorStaffList.find((d) => d.id === trtDoctorId);
    if (!doctorObj) {
      showTempBanner('لطفاً پزشک انجام‌دهنده درمان را انتخاب کنید.');
      return;
    }
    if (!selectedServiceObj) {
      showTempBanner('لطفاً نوع خدمت درمانی را انتخاب کنید.');
      return;
    }
    if (!trtToothPalmer) {
      showTempBanner('لطفاً دندان مورد نظر را روی چارت پالمر انتخاب کنید.');
      return;
    }

    setBusyActionId('quick-trt');
    try {
      const finalCost = Math.max(0, effectiveTrtPrice);
      const finalPaid = Math.min(finalCost, Math.max(0, trtPaid));

      await upsertTreatment({
        patientId: pat.id,
        patientName: pat.fullName,
        doctorId: doctorObj.id,
        doctorName: doctorObj.name,
        toothPalmer: trtToothPalmer,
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
      });

      // Only runs strictly AFTER primary treatment 2-step confirmation succeeded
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
      setTrtPatientId('');
      setTrtServiceId('');
      setTrtToothPalmer('');
      setTrtPrice(0);
      setTrtPaid(0);
      if (!isDoctorLockedAccount) setTrtDoctorId('');
      setActiveChip('pulse');
      showTempBanner(
        `درمان «${selectedServiceObj.title}» دندان ${trtToothPalmer} برای «${pat.fullName}» ثبت شد.`
      );
    } catch {
      // Cancelled by user in 2-step confirmation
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
    if (!sendToPosTerminal && !finMethod) {
      showTempBanner('لطفاً روش پرداخت (نقدی، کارت‌خوان یا کارت‌به‌کارت) را انتخاب کنید.');
      return;
    }
    const chosenMethod = sendToPosTerminal ? 'pos' : (finMethod as 'pos' | 'cash' | 'transfer');
    const needsBank = sendToPosTerminal || chosenMethod !== 'cash';
    const bankAcc = posAccounts.find((b) => b.id === finBankId);
    if (needsBank && posAccounts.length > 0 && !bankAcc) {
      showTempBanner('لطفاً حساب بانکی / دستگاه کارت‌خوان مقصد را انتخاب کنید.');
      return;
    }

    setBusyActionId(sendToPosTerminal ? 'pos-charge' : 'cash-collect');
    try {
      await requestTwoStepConfirmation({
        kind: 'create',
        moduleLabel: 'صندوق و امور مالی',
        actionTitle: sendToPosTerminal
          ? 'ارسال مبلغ به کارت‌خوان PC-POS و ثبت دریافتی'
          : 'ثبت دریافتی مستقیم صندوق',
        summaryText: `${pat.fullName} · ${formatToman(collectAmount)}`,
        fields: [
          { label: 'بیمار', afterValue: pat.fullName },
          { label: 'مبلغ دریافتی', afterValue: formatToman(collectAmount), isChanged: true },
          {
            label: 'روش پرداخت',
            afterValue:
              chosenMethod === 'pos'
                ? 'کارت‌خوان POS'
                : chosenMethod === 'cash'
                ? 'نقدی'
                : 'کارت‌به‌کارت',
          },
          {
            label: 'حساب / دستگاه',
            afterValue: bankAcc
              ? bankAcc.label || bankAcc.bankName
              : chosenMethod === 'cash'
              ? 'صندوق نقدی'
              : 'پوز اصلی مطب',
          },
        ],
      });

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

      const latestPatTrt = treatments
        .filter((t) => t.patientId === pat.id || t.patientName.trim() === pat.fullName.trim())
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];

      await upsertFinancial(
        {
          patientId: pat.id,
          patientName: pat.fullName,
          doctorName: latestPatTrt?.doctorName || defaultDoctorNameForStaff,
          toothPalmer: latestPatTrt?.toothPalmer || 'ALL',
          kind: 'payment',
          subType: 'standard',
          title: sendToPosTerminal
            ? `دریافتی کارت‌خوان PC-POS (${bankAcc?.bankName || 'پوز مطب'})`
            : `دریافتی صندوق (${chosenMethod === 'cash' ? 'نقدی' : chosenMethod === 'pos' ? 'کارت‌خوان' : 'کارت‌به‌کارت'})`,
          amount: collectAmount,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: chosenMethod,
          bankName: bankAcc?.bankName || '',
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
      setFinPatientId('');
      setFinAmount(0);
      setFinMethod('');
      setFinBankId('');
      setActiveChip('pulse');
      showTempBanner(
        `مبلغ ${formatToman(collectAmount)} از «${pat.fullName}» با موفقیت تسویه و ثبت شد (پیگیری: ${toPersianDigits(traceNo)}).`
      );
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
      { id: 'marketing' as ModuleId, badge: patients.length },
      { id: 'settings' as ModuleId, badge: staff.length },
    ] as Array<{ id: ModuleId; badge?: number }>
  ).filter((t) => canAccessModule(t.id));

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
                        setFullScreenCard('clinical');
                      } else {
                        setAptUnitName(u.unitName);
                        setFullScreenCard('queue');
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
                className="text-[10px] font-bold text-emerald-100 hover:text-white"
              >
                بستن
              </button>
            </div>
          )}

          {/* ==================== CHIP 1: ENLARGED 4 COMMAND CARDS (TAP TO OPEN FULL-SCREEN) ==================== */}
          {activeChip === 'pulse' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 animate-ios27-view">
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
                className="cursor-pointer rounded-[22px] p-4 sm:p-4.5 min-h-[144px] sm:min-h-[154px] bg-gradient-to-br from-sky-50 to-white border border-sky-200/90 shadow-xs hover:shadow-md flex flex-col justify-between gap-2.5 transition active:scale-[0.985]"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <span className="block text-[12.5px] sm:text-[13px] font-black text-sky-950 leading-tight">
                      صف نوبت امروز
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold text-sky-600 mt-0.5">
                      <Maximize2 className="w-2.5 h-2.5" />
                      <span>بازشدن تمام‌صفحه</span>
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 text-[10.5px] font-black tabular-nums shrink-0">
                    {toPersianDigits(todayAppointments.length)} نوبت
                  </span>
                </div>
                <p className="text-[11px] font-bold text-slate-700 leading-snug line-clamp-2">
                  {nextAppointment
                    ? `${toPersianDigits(nextAppointment.time)} · ${nextAppointment.patientName} (${nextAppointment.reason})`
                    : 'نوبت فعالی برای امروز ثبت نشده است'}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  {nextAppointment ? (
                    <button
                      type="button"
                      disabled={busyActionId === nextAppointment.id}
                      onClick={() => handleAdvanceAppointmentStatus(nextAppointment)}
                      className="flex-1 py-1.5 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[10.5px] font-black truncate transition active:scale-95"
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
                      onClick={() => setFullScreenCard('queue')}
                      className="flex-1 py-1.5 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[10.5px] font-black flex items-center justify-center gap-1 transition active:scale-95"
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
                className="cursor-pointer rounded-[22px] p-4 sm:p-4.5 min-h-[144px] sm:min-h-[154px] bg-gradient-to-br from-violet-50 to-white border border-violet-200/90 shadow-xs hover:shadow-md flex flex-col justify-between gap-2.5 transition active:scale-[0.985]"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <span className="block text-[12.5px] sm:text-[13px] font-black text-violet-950 leading-tight">
                      میز درمان پزشک
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold text-violet-600 mt-0.5">
                      <Maximize2 className="w-2.5 h-2.5" />
                      <span>بازشدن تمام‌صفحه</span>
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-violet-100 text-violet-800 text-[10.5px] font-black tabular-nums shrink-0">
                    {toPersianDigits(treatments.length)} درمان
                  </span>
                </div>
                <div className="text-[11px] font-bold text-slate-700 leading-snug flex items-center gap-1 min-w-0">
                  {latestTreatment ? (
                    <>
                      <span className="line-clamp-2 flex-1">
                        {latestTreatment.patientName} · {formatTreatmentInvoiceDetail(latestTreatment).fullTitle}
                      </span>
                      <PalmerInline code={latestTreatment.toothPalmer} className="text-[9.5px] shrink-0" />
                    </>
                  ) : (
                    <span>آماده ثبت درمان جدید</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setFullScreenCard('clinical')}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-black flex items-center justify-center gap-1 transition active:scale-95"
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
                className="cursor-pointer rounded-[22px] p-4 sm:p-4.5 min-h-[144px] sm:min-h-[154px] bg-gradient-to-br from-emerald-50 to-white border border-emerald-200/90 shadow-xs hover:shadow-md flex flex-col justify-between gap-2.5 transition active:scale-[0.985]"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <span className="block text-[12.5px] sm:text-[13px] font-black text-emerald-950 leading-tight">
                      مالی و سررسیدها
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold text-emerald-600 mt-0.5">
                      <Maximize2 className="w-2.5 h-2.5" />
                      <span>بازشدن تمام‌صفحه</span>
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10.5px] font-black tabular-nums shrink-0">
                    {toPersianDigits(dueTodayOrOverdueFinancials.length)} سررسید
                  </span>
                </div>
                <p className="text-[11px] font-bold text-slate-700 leading-snug line-clamp-2 tabular-nums">
                  {nextDueFinancial
                    ? `${nextDueFinancial.patientName} · ${formatToman(nextDueFinancial.amount)}`
                    : `دریافتی امروز: ${
                        cashflow.todayCollected > 0
                          ? formatToman(cashflow.todayCollected)
                          : '۰ تومان'
                      }`}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  {nextDueFinancial && canManageFinance ? (
                    <button
                      type="button"
                      disabled={busyActionId === nextDueFinancial.id}
                      onClick={() => handleQuickClearFinancialItem(nextDueFinancial.id)}
                      className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-black truncate transition active:scale-95"
                    >
                      وصول چک/قسط ✓
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setFullScreenCard('finance')}
                    className="flex-1 py-1.5 px-2 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-[10.5px] font-black truncate transition active:scale-95"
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
                className="cursor-pointer rounded-[22px] p-4 sm:p-4.5 min-h-[144px] sm:min-h-[154px] bg-gradient-to-br from-rose-50 to-white border border-rose-200/90 shadow-xs hover:shadow-md flex flex-col justify-between gap-2.5 transition active:scale-[0.985]"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <span className="block text-[12.5px] sm:text-[13px] font-black text-rose-950 leading-tight">
                      پیگیری‌های فوری
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold text-rose-600 mt-0.5">
                      <Maximize2 className="w-2.5 h-2.5" />
                      <span>بازشدن تمام‌صفحه</span>
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[10.5px] font-black tabular-nums shrink-0">
                    {toPersianDigits(
                      overdueLabOrders.length + activeImplants.length + lowStockItems.length
                    )}{' '}
                    مورد
                  </span>
                </div>
                <p className="text-[11px] font-bold text-slate-700 leading-snug line-clamp-2">
                  {overdueLabOrders.length > 0
                    ? `${toPersianDigits(overdueLabOrders.length)} سفارش لابراتوار سررسید شده`
                    : lowStockItems.length > 0
                    ? `${toPersianDigits(lowStockItems.length)} قلم کسری انبار (${lowStockItems[0].name})`
                    : urgentLabOrImplant
                    ? `بیمار: ${urgentLabOrImplant.patientName}`
                    : 'همه سفارش‌ها و موجودی‌ها منظم است'}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setFullScreenCard('urgent')}
                    className="flex-1 py-1.5 px-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-black flex items-center justify-center gap-1 truncate transition active:scale-95"
                  >
                    <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                    <span>مشاهده همه ({toPersianDigits(activeLabOrders.length + activeImplants.length)})</span>
                  </button>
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
                        value={aptPatientId}
                        onChange={(e) => setAptPatientId(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 ${
                          !aptPatientId ? 'border-rose-300' : 'border-sky-200'
                        }`}
                      >
                        <option value="">— انتخاب بیمار —</option>
                        {patients.slice(0, 150).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} — {toPersianDigits(p.phone)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                        disabled={isDoctorLockedAccount}
                        onChange={(e) => setAptDoctorName(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 disabled:bg-slate-100 ${
                          !isDoctorLockedAccount && !aptDoctorName ? 'border-rose-300' : 'border-sky-200'
                        }`}
                      >
                        <option value="">— انتخاب پزشک —</option>
                        {doctorStaffList.map((doc) => (
                          <option key={doc.id} value={doc.name}>
                            {doc.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={aptUnitName}
                        onChange={(e) => setAptUnitName(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 ${
                          !aptUnitName ? 'border-rose-300' : 'border-sky-200'
                        }`}
                      >
                        <option value="">— انتخاب یونیت —</option>
                        {clinicUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-1.5">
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
                        value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                        disabled={isDoctorLockedAccount}
                        onChange={(e) => setAptDoctorName(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 disabled:bg-slate-100 ${
                          !isDoctorLockedAccount && !aptDoctorName ? 'border-rose-300' : 'border-sky-200'
                        }`}
                      >
                        <option value="">— انتخاب پزشک —</option>
                        {doctorStaffList.map((doc) => (
                          <option key={doc.id} value={doc.name}>
                            {doc.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={aptUnitName}
                        onChange={(e) => setAptUnitName(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 ${
                          !aptUnitName ? 'border-rose-300' : 'border-sky-200'
                        }`}
                      >
                        <option value="">— انتخاب یونیت —</option>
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
                      className={`w-full min-w-[110px] rounded-xl border bg-white px-3 py-1.5 text-sm font-black text-slate-900 tabular-nums ${
                        !aptTime ? 'border-rose-300' : 'border-sky-200'
                      }`}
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
                      className={`col-span-2 sm:col-span-1 rounded-xl border bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 ${
                        !aptReason.trim() ? 'border-rose-300' : 'border-sky-200'
                      }`}
                    />
                    {quickAptSameDayDuplicate && (
                      <div className="col-span-2 sm:col-span-4 rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-black text-rose-800">
                        نوبت تکراری در یک روز مجاز نیست — {quickAptSameDayDuplicate.patientName} امروز ساعت{' '}
                        {toPersianDigits(quickAptSameDayDuplicate.time)} نوبت فعال دارد.
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={
                        busyActionId === 'quick-apt' ||
                        Boolean(quickAptSameDayDuplicate) ||
                        (aptPatientMode === 'existing' ? !aptPatientId : !aptNewName.trim()) ||
                        (!isDoctorLockedAccount && !aptDoctorName) ||
                        !aptUnitName ||
                        !aptTime ||
                        !aptReason.trim()
                      }
                      className="col-span-2 sm:col-span-1 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white py-1.5 px-3 text-xs font-black transition active:scale-95"
                    >
                      {busyActionId === 'quick-apt' ? 'در حال ثبت...' : 'پیش‌نمایش و ثبت نوبت'}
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <select
                  value={effectiveTrtPatientId}
                  onChange={(e) => setTrtPatientId(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-black text-slate-900 ${
                    !effectiveTrtPatientId ? 'border-rose-300' : 'border-violet-200'
                  }`}
                >
                  <option value="">— انتخاب بیمار —</option>
                  {patients.slice(0, 150).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} · پرونده {toPersianDigits(p.fileNumber)}
                    </option>
                  ))}
                </select>

                <select
                  value={isDoctorLockedAccount ? defaultDoctorIdForStaff : trtDoctorId}
                  disabled={isDoctorLockedAccount}
                  onChange={(e) => setTrtDoctorId(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-black text-slate-900 disabled:bg-slate-100 ${
                    !isDoctorLockedAccount && !trtDoctorId ? 'border-rose-300' : 'border-violet-200'
                  }`}
                >
                  <option value="">— انتخاب پزشک —</option>
                  {doctorStaffList.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </select>

                <select
                  value={effectiveTrtServiceId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    setTrtServiceId(sid);
                    const found = services.find((s) => s.id === sid);
                    setTrtPrice(found ? found.price : 0);
                  }}
                  className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-black text-slate-900 ${
                    !effectiveTrtServiceId ? 'border-rose-300' : 'border-violet-200'
                  }`}
                >
                  <option value="">— انتخاب خدمت درمانی —</option>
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
                    disabled={
                      busyActionId === 'quick-trt' ||
                      !effectiveTrtPatientId ||
                      (!isDoctorLockedAccount && !trtDoctorId) ||
                      !effectiveTrtServiceId ||
                      !trtToothPalmer
                    }
                    className="flex-1 min-w-[160px] py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {busyActionId === 'quick-trt'
                        ? 'در حال ثبت...'
                        : 'پیش‌نمایش و ثبت درمان در پرونده'}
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
                        } else {
                          setFinAmount(0);
                        }
                      }}
                      className={`w-full rounded-xl border bg-white px-2.5 py-1.5 text-xs font-black text-slate-900 ${
                        !effectiveFinPatientId ? 'border-rose-300' : 'border-emerald-200'
                      }`}
                    >
                      <option value="">— انتخاب بیمار —</option>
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
                          setFinMethod(e.target.value as 'pos' | 'cash' | 'transfer' | '')
                        }
                        className={`w-full rounded-xl border bg-white px-2 py-1.5 text-[11px] font-black text-slate-900 ${
                          !finMethod ? 'border-rose-300' : 'border-emerald-200'
                        }`}
                      >
                        <option value="">— روش پرداخت —</option>
                        <option value="pos">کارت‌خوان POS</option>
                        <option value="transfer">کارت‌به‌کارت</option>
                        <option value="cash">نقدی</option>
                      </select>

                      <select
                        value={finBankId}
                        onChange={(e) => setFinBankId(e.target.value)}
                        className={`w-full rounded-xl border bg-white px-2 py-1.5 text-[11px] font-black text-slate-900 ${
                          posAccounts.length > 0 && !finBankId && finMethod !== 'cash'
                            ? 'border-rose-300'
                            : 'border-emerald-200'
                        }`}
                      >
                        <option value="">
                          {posAccounts.length > 0 ? '— انتخاب حساب / پوز —' : 'پوز اصلی مطب'}
                        </option>
                        {posAccounts.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label || b.bankName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={
                        busyActionId === 'pos-charge' ||
                        !effectiveFinPatientId ||
                        (finAmount <= 0 && !(selectedFinPatientDebt && selectedFinPatientDebt.totalDebt > 0)) ||
                        (posAccounts.length > 0 && !finBankId)
                      }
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
                      disabled={
                        busyActionId === 'cash-collect' ||
                        !effectiveFinPatientId ||
                        !finMethod ||
                        (finAmount <= 0 && !(selectedFinPatientDebt && selectedFinPatientDebt.totalDebt > 0)) ||
                        (finMethod !== 'cash' && posAccounts.length > 0 && !finBankId)
                      }
                      onClick={() => handleQuickFinanceCollect(false)}
                      className="py-2 px-3 rounded-xl bg-white hover:bg-emerald-50 disabled:opacity-50 border border-emerald-300 text-emerald-950 text-xs font-black flex items-center justify-center gap-1 transition active:scale-95"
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

      {/* ==================== STREAMLINED 3D QBANK MODULE TILES (4+4 SWIPE CAROUSEL ON DASHBOARD) ==================== */}
      <section className="space-y-2.5">
        {mode === 'more' ? (
          <>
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

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              {allTiles.map(({ id, badge }, idx) => {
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
          </>
        ) : (
          <div className="space-y-2" data-no-swipe="true">
            {/* Carousel Controls + Page Indicator */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-black text-slate-700">
                  {tilePage === 0 ? 'بخش‌های اصلی (۱ تا ۴)' : 'بخش‌های تکمیلی (۵ تا ۸)'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="۴ کاشی اول"
                    onClick={() => scrollToTilePage(0)}
                    className={`h-2 rounded-full transition-all ${
                      tilePage === 0 ? 'w-5 bg-slate-900' : 'w-2 bg-slate-300'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label="۴ کاشی دوم"
                    onClick={() => scrollToTilePage(1)}
                    className={`h-2 rounded-full transition-all ${
                      tilePage === 1 ? 'w-5 bg-slate-900' : 'w-2 bg-slate-300'
                    }`}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToTilePage(tilePage === 0 ? 1 : 0)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/90 border border-slate-200/80 text-[10.5px] font-black text-slate-700 hover:bg-slate-50 shadow-2xs active:scale-95 transition"
              >
                {tilePage === 0 ? (
                  <>
                    <span>۴ بخش بعدی (اسکرول به چپ)</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span>۴ بخش اول</span>
                  </>
                )}
              </button>
            </div>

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
                      icon={<ClinicModuleIcon moduleId={id} className="w-6.5 h-6.5" strokeWidth={2.2} />}
                    />
                  );
                })}
              </div>

              {/* Slide 2: Tiles 5..8 */}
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
                      icon={<ClinicModuleIcon moduleId={id} className="w-6.5 h-6.5" strokeWidth={2.2} />}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 pb-4 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-white/80 border border-slate-200/90 text-[11px] font-bold text-slate-600 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>مینادنتال — مدیریت یکپارچه کلینیک</span>
            {canAccessModule('settings') && (
              <>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="font-black text-indigo-600 hover:text-indigo-800 underline underline-offset-2 transition"
                >
                  تنظیمات و نسخه
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ==================== FULL-SCREEN COMMAND CARD OVERLAYS (PORTALED TO VIEWPORT) ==================== */}
      {fullScreenCard &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label={
              fullScreenCard === 'queue'
                ? 'صف نوبت امروز و پذیرش فوری'
                : fullScreenCard === 'clinical'
                ? 'میز درمان پزشک و ثبت آنی'
                : fullScreenCard === 'finance'
                ? 'مالی، سررسیدها و صندوق کلینیک'
                : 'پیگیری‌های فوری کلینیک'
            }
            className="fixed inset-0 z-[52] bg-slate-50/98 backdrop-blur-2xl flex flex-col"
          >
            {/* Sticky Top Header with Prominent Close Button */}
            <header className="sticky top-0 z-10 px-3 sm:px-5 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-3 bg-white/95 backdrop-blur-xl border-b border-slate-200/80 shadow-2xs">
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-10 h-10 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-sm ${
                    fullScreenCard === 'queue'
                      ? 'bg-sky-600'
                      : fullScreenCard === 'clinical'
                      ? 'bg-violet-600'
                      : fullScreenCard === 'finance'
                      ? 'bg-emerald-600'
                      : 'bg-rose-600'
                  }`}
                >
                  {fullScreenCard === 'queue' ? (
                    <CalendarPlus className="w-5 h-5" />
                  ) : fullScreenCard === 'clinical' ? (
                    <Stethoscope className="w-5 h-5" />
                  ) : fullScreenCard === 'finance' ? (
                    <Wallet className="w-5 h-5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 truncate">
                    {fullScreenCard === 'queue'
                      ? 'صف نوبت امروز و پذیرش فوری'
                      : fullScreenCard === 'clinical'
                      ? 'میز درمان پزشک و ثبت آنی'
                      : fullScreenCard === 'finance'
                      ? 'مالی، سررسیدها و صندوق PC-POS'
                      : 'پیگیری‌های فوری (لابراتوار، ایمپلنت، انبار و یادآوری)'}
                  </h2>
                  <p className="text-[11px] font-bold text-slate-500 truncate">
                    {formatJalaliDisplay(today, true)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setFullScreenCard(null);
                  setActiveChip('pulse');
                }}
                className="px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition shrink-0"
              >
                <X className="w-4 h-4" />
                <span>بستن</span>
              </button>
            </div>
          </header>

          {/* Scrollable Full-Screen Content */}
          <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 pb-10">
            <div className="max-w-5xl mx-auto space-y-4">
              {liveBannerMsg && (
                <div className="rounded-2xl px-3.5 py-2.5 bg-emerald-600 text-white flex items-center justify-between gap-2 text-xs font-black">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{liveBannerMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLiveBannerMsg('')}
                    className="text-[11px] underline shrink-0"
                  >
                    بستن
                  </button>
                </div>
              )}

              {/* === FULL SCREEN 1: TODAY'S QUEUE & QUICK RECEPTION === */}
              {fullScreenCard === 'queue' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-800">
                      نوبت‌های فعال امروز ({toPersianDigits(todayAppointments.length)} نوبت)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFullScreenCard(null);
                        onNavigate('appointments');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-sky-100 text-sky-900 text-xs font-black hover:bg-sky-200 transition"
                    >
                      ورود به ماژول کامل نوبت‌دهی ←
                    </button>
                  </div>

                  {todayAppointments.length === 0 ? (
                    <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center text-xs font-bold text-slate-500">
                      هنوز نوبتی برای امروز ثبت نشده است. از فرم زیر نوبت فوری ثبت کنید.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {todayAppointments.map((apt) => {
                        const isCompleted = apt.status === 'completed';
                        const isTreating = apt.status === 'in_progress';
                        const isArrived = apt.status === 'arrived';
                        return (
                          <div
                            key={apt.id}
                            className="rounded-2xl p-3 bg-white border border-sky-200/80 shadow-2xs space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-lg bg-sky-600 text-white text-[11px] font-black tabular-nums">
                                    {toPersianDigits(apt.time)}
                                  </span>
                                  <span className="text-sm font-black text-slate-900 truncate">
                                    {apt.patientName}
                                  </span>
                                  {apt.toothPalmer && (
                                    <PalmerInline code={apt.toothPalmer} className="text-[10px]" />
                                  )}
                                </div>
                                <p className="text-[11px] font-bold text-slate-500 truncate mt-1">
                                  {apt.reason} · {apt.doctorName} · {apt.unitName || 'یونیت آبی'}
                                </p>
                              </div>
                              {!isCompleted ? (
                                <button
                                  type="button"
                                  disabled={busyActionId === apt.id}
                                  onClick={() => handleAdvanceAppointmentStatus(apt)}
                                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black text-white shrink-0 ${
                                    isTreating
                                      ? 'bg-emerald-600'
                                      : isArrived
                                      ? 'bg-amber-500'
                                      : 'bg-sky-600'
                                  }`}
                                >
                                  {isTreating ? 'تکمیل ✓' : isArrived ? 'شروع درمان' : 'ثبت حضور'}
                                </button>
                              ) : (
                                <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-500 text-[10.5px] font-black">
                                  تکمیل شد
                                </span>
                              )}
                            </div>

                            {/* Direct 1-tap module handoff */}
                            <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => jumpFromDashboardApt(apt, 'treatments')}
                                className="py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 text-[11px] font-black transition"
                              >
                                درمان
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpFromDashboardApt(apt, 'finance')}
                                className="py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-black transition"
                              >
                                مالی
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpFromDashboardApt(apt, 'lab')}
                                className="py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 text-pink-800 text-[11px] font-black transition"
                              >
                                لابراتوار
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpFromDashboardApt(apt, 'implant')}
                                className="py-1.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[11px] font-black transition"
                              >
                                ایمپلنت
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {canWriteAppointments && (
                    <form
                      onSubmit={handleQuickAppointmentSubmit}
                      className="rounded-2xl p-4 space-y-3 bg-white border border-sky-200 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-black text-sky-950">
                          ثبت نوبت فوری امروز ({formatJalaliDisplay(today)})
                        </span>
                        <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
                          <button
                            type="button"
                            onClick={() => setAptPatientMode('existing')}
                            className={`px-3 py-1 rounded-lg text-[11px] font-black ${
                              aptPatientMode === 'existing'
                                ? 'bg-sky-600 text-white'
                                : 'text-slate-700'
                            }`}
                          >
                            دارای پرونده
                          </button>
                          <button
                            type="button"
                            onClick={() => setAptPatientMode('new')}
                            className={`px-3 py-1 rounded-lg text-[11px] font-black ${
                              aptPatientMode === 'new' ? 'bg-sky-600 text-white' : 'text-slate-700'
                            }`}
                          >
                            بیمار جدید
                          </button>
                        </div>
                      </div>

                      {aptPatientMode === 'existing' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={aptPatientId}
                            onChange={(e) => setAptPatientId(e.target.value)}
                            className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-extrabold ${
                              !aptPatientId ? 'border-rose-300' : 'border-slate-200'
                            }`}
                          >
                            <option value="">— انتخاب بیمار * —</option>
                            {patients.slice(0, 150).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.fullName} — {toPersianDigits(p.phone)}
                              </option>
                            ))}
                          </select>
                          <select
                            value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                            disabled={isDoctorLockedAccount}
                            onChange={(e) => setAptDoctorName(e.target.value)}
                            className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-extrabold disabled:bg-slate-100 ${
                              !isDoctorLockedAccount && !aptDoctorName
                                ? 'border-rose-300'
                                : 'border-slate-200'
                            }`}
                          >
                            <option value="">— انتخاب پزشک * —</option>
                            {doctorStaffList.map((doc) => (
                              <option key={doc.id} value={doc.name}>
                                {doc.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={aptUnitName}
                            onChange={(e) => setAptUnitName(e.target.value)}
                            className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-extrabold ${
                              !aptUnitName ? 'border-rose-300' : 'border-slate-200'
                            }`}
                          >
                            <option value="">— انتخاب یونیت * —</option>
                            {clinicUnits.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            value={aptNewName}
                            onChange={(e) => setAptNewName(e.target.value)}
                            placeholder="نام و نام خانوادگی *"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold"
                          />
                          <input
                            type="tel"
                            dir="ltr"
                            value={aptNewPhone}
                            onChange={(e) => setAptNewPhone(e.target.value)}
                            placeholder="0912..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-right"
                          />
                          <select
                            value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                            disabled={isDoctorLockedAccount}
                            onChange={(e) => setAptDoctorName(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold"
                          >
                            <option value="">— انتخاب پزشک * —</option>
                            {doctorStaffList.map((doc) => (
                              <option key={doc.id} value={doc.name}>
                                {doc.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={aptUnitName}
                            onChange={(e) => setAptUnitName(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold"
                          >
                            <option value="">— انتخاب یونیت * —</option>
                            {clinicUnits.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {quickAptSameDayDuplicate && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800">
                          نوبت تکراری در یک روز مجاز نیست — {quickAptSameDayDuplicate.patientName} امروز ساعت{' '}
                          {toPersianDigits(quickAptSameDayDuplicate.time)} نوبت فعال دارد.
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                        <input
                          type="time"
                          value={aptTime}
                          onChange={(e) => setAptTime(e.target.value)}
                          className={`w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm font-black tabular-nums ${
                            !aptTime ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        />
                        <select
                          value={aptDuration}
                          onChange={(e) => setAptDuration(Number(e.target.value))}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold"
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
                          placeholder="علت مراجعه *"
                          className={`col-span-2 sm:col-span-1 rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-extrabold ${
                            !aptReason.trim() ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        />
                        <button
                          type="submit"
                          disabled={
                            busyActionId === 'quick-apt' ||
                            Boolean(quickAptSameDayDuplicate) ||
                            (aptPatientMode === 'existing' ? !aptPatientId : !aptNewName.trim()) ||
                            (!isDoctorLockedAccount && !aptDoctorName) ||
                            !aptUnitName ||
                            !aptTime ||
                            !aptReason.trim()
                          }
                          className="col-span-2 sm:col-span-1 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white py-2.5 px-3 text-xs font-black transition active:scale-95"
                        >
                          {busyActionId === 'quick-apt' ? 'در حال ثبت...' : 'پیش‌نمایش و ثبت نوبت'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* === FULL SCREEN 2: CHAIRSIDE CLINICAL DESK === */}
              {fullScreenCard === 'clinical' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-800">
                      ثبت سریع درمان و پرونده بالینی
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFullScreenCard(null);
                        onNavigate('treatments');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-violet-100 text-violet-900 text-xs font-black hover:bg-violet-200 transition"
                    >
                      ورود به ماژول کامل درمان ←
                    </button>
                  </div>

                  <form
                    onSubmit={handleQuickTreatmentSubmit}
                    className="rounded-2xl p-4 space-y-3 bg-white border border-violet-200 shadow-2xs"
                  >
                    {chairReadyPatients.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        <span className="text-[11px] font-black text-violet-950 shrink-0">
                          بیماران حاضر:
                        </span>
                        {chairReadyPatients.map((cp) => (
                          <button
                            key={cp.patientId}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setTrtPatientId(cp.patientId);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-black shrink-0 border ${
                              cp.patientId === effectiveTrtPatientId
                                ? 'bg-violet-600 text-white border-violet-700'
                                : 'bg-violet-50 text-violet-900 border-violet-200'
                            }`}
                          >
                            {cp.patientName} ({toPersianDigits(cp.time)})
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={effectiveTrtPatientId}
                        onChange={(e) => setTrtPatientId(e.target.value)}
                        className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-black ${
                          !effectiveTrtPatientId ? 'border-rose-300' : 'border-slate-200'
                        }`}
                      >
                        <option value="">— انتخاب بیمار * —</option>
                        {patients.slice(0, 150).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} · پرونده {toPersianDigits(p.fileNumber)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={isDoctorLockedAccount ? defaultDoctorIdForStaff : trtDoctorId}
                        disabled={isDoctorLockedAccount}
                        onChange={(e) => setTrtDoctorId(e.target.value)}
                        className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-black disabled:bg-slate-100 ${
                          !isDoctorLockedAccount && !trtDoctorId
                            ? 'border-rose-300'
                            : 'border-slate-200'
                        }`}
                      >
                        <option value="">— انتخاب پزشک * —</option>
                        {doctorStaffList.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={effectiveTrtServiceId}
                        onChange={(e) => {
                          const sid = e.target.value;
                          setTrtServiceId(sid);
                          const found = services.find((s) => s.id === sid);
                          setTrtPrice(found ? found.price : 0);
                        }}
                        className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-black ${
                          !effectiveTrtServiceId ? 'border-rose-300' : 'border-slate-200'
                        }`}
                      >
                        <option value="">— انتخاب خدمت درمانی * —</option>
                        {services.map((srv) => (
                          <option key={srv.id} value={srv.id}>
                            {srv.title} — {formatToman(srv.price)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                      <PalmerToothPicker
                        value={trtToothPalmer}
                        onChange={setTrtToothPalmer}
                        label="دندان (سیستم پالمر) *"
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

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canWriteTreatments && (
                        <button
                          type="submit"
                          disabled={
                            busyActionId === 'quick-trt' ||
                            !effectiveTrtPatientId ||
                            (!isDoctorLockedAccount && !trtDoctorId) ||
                            !effectiveTrtServiceId ||
                            !trtToothPalmer
                          }
                          className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {busyActionId === 'quick-trt'
                              ? 'در حال ثبت...'
                              : 'پیش‌نمایش و ثبت درمان در پرونده'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const pat = patients.find((p) => p.id === effectiveTrtPatientId);
                          setFullScreenCard(null);
                          handleOpenClinicalChartForPatient({
                            patientId: effectiveTrtPatientId,
                            patientName: pat?.fullName || '',
                            toothPalmer: trtToothPalmer,
                            reason: selectedServiceObj?.title,
                          });
                        }}
                        className="py-2.5 px-4 rounded-xl bg-violet-50 border border-violet-300 text-violet-900 text-xs font-black flex items-center justify-center gap-1.5"
                      >
                        <Sparkles className="w-4 h-4 text-violet-600" />
                        <span>چارت ۵ سطحی و اندو 3D</span>
                      </button>
                    </div>
                  </form>

                  {/* Recent Treatments */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-black text-slate-700">آخرین درمان‌های ثبت‌شده</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {treatments.slice(0, 8).map((t) => {
                        const det = formatTreatmentInvoiceDetail(t);
                        return (
                          <div
                            key={t.id}
                            className="rounded-2xl bg-white border border-slate-200 p-3 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-black text-slate-900 truncate">
                                  {t.patientName}
                                </span>
                                {t.toothPalmer && (
                                  <PalmerInline code={t.toothPalmer} className="text-[9.5px]" />
                                )}
                              </div>
                              <p className="text-[11px] font-bold text-violet-800 truncate mt-0.5">
                                {det.fullTitle}
                              </p>
                              <p className="text-[10px] font-bold text-slate-400">
                                {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                              </p>
                            </div>
                            <span className="text-xs font-black text-slate-900 tabular-nums shrink-0">
                              {formatToman(t.finalPrice)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* === FULL SCREEN 3: FINANCE, DUE ITEMS & PC-POS === */}
              {fullScreenCard === 'finance' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-800">
                      خلاصه مالی، سررسیدها و دریافت سریع
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          sessionStorage.setItem(
                            'minadental_focus_patient_module',
                            JSON.stringify({ targetModule: 'finance', chip: 'patient_ledger' })
                          );
                          setFullScreenCard(null);
                          onNavigate('finance');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-black"
                      >
                        تاریخچه مالی بیماران
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFullScreenCard(null);
                          onNavigate('finance');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-900 text-xs font-black"
                      >
                        ماژول کامل مالی ←
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-2xl p-3 bg-white border border-emerald-200/80">
                      <span className="block text-[10.5px] font-bold text-slate-500">
                        دریافتی قطعی امروز
                      </span>
                      <span className="block text-sm font-black text-emerald-700 tabular-nums mt-1">
                        {cashflow.todayCollected > 0 ? formatToman(cashflow.todayCollected) : '۰ تومان'}
                      </span>
                    </div>
                    <div className="rounded-2xl p-3 bg-white border border-violet-200/80">
                      <span className="block text-[10.5px] font-bold text-slate-500">
                        چک و اقساط در جریان
                      </span>
                      <span className="block text-sm font-black text-violet-700 tabular-nums mt-1">
                        {cashflow.pendingCashInstrumentsTotal > 0
                          ? formatToman(cashflow.pendingCashInstrumentsTotal)
                          : '۰ تومان'}
                      </span>
                    </div>
                    <div className="rounded-2xl p-3 bg-white border border-rose-200/80">
                      <span className="block text-[10.5px] font-bold text-slate-500">
                        مانده کل بدهکاران
                      </span>
                      <span className="block text-sm font-black text-rose-700 tabular-nums mt-1">
                        {cashflow.totalPatientDebt > 0
                          ? formatToman(cashflow.totalPatientDebt)
                          : '۰ تومان'}
                      </span>
                    </div>
                    <div className="rounded-2xl p-3 bg-white border border-amber-200/80">
                      <span className="block text-[10.5px] font-bold text-slate-500">خالص مطب</span>
                      <span className="block text-sm font-black text-amber-700 tabular-nums mt-1">
                        {cashflow.netBalance > 0 ? formatToman(cashflow.netBalance) : '۰ تومان'}
                      </span>
                    </div>
                  </div>

                  {canManageFinance && (
                    <div className="rounded-2xl p-4 bg-white border border-emerald-200 shadow-2xs space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-emerald-950">
                          ثبت دریافتی مستقیم / ارسال به PC-POS
                        </span>
                        {selectedFinPatientDebt && selectedFinPatientDebt.totalDebt > 0 && (
                          <button
                            type="button"
                            onClick={() => setFinAmount(selectedFinPatientDebt.totalDebt)}
                            className="text-[11px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-xl tabular-nums"
                          >
                            بدهی بیمار: {formatToman(selectedFinPatientDebt.totalDebt)}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                        <select
                          value={effectiveFinPatientId}
                          onChange={(e) => {
                            const pid = e.target.value;
                            setFinPatientId(pid);
                            const pat = patients.find((p) => p.id === pid);
                            if (pat) {
                              const d = getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
                              setFinAmount(d.totalDebt > 0 ? d.totalDebt : 0);
                            } else {
                              setFinAmount(0);
                            }
                          }}
                          className={`w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-xs font-black ${
                            !effectiveFinPatientId ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        >
                          <option value="">— انتخاب بیمار * —</option>
                          {patients.slice(0, 150).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.fullName} · پرونده {toPersianDigits(p.fileNumber)}
                            </option>
                          ))}
                        </select>

                        <TomanAmountInput
                          label="مبلغ دریافتی *"
                          value={finAmount > 0 ? finAmount : selectedFinPatientDebt?.totalDebt || 0}
                          onChange={setFinAmount}
                        />

                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={finMethod}
                            onChange={(e) =>
                              setFinMethod(e.target.value as 'pos' | 'cash' | 'transfer' | '')
                            }
                            className={`w-full rounded-xl border bg-slate-50 px-2.5 py-2.5 text-xs font-black ${
                              !finMethod ? 'border-rose-300' : 'border-slate-200'
                            }`}
                          >
                            <option value="">— روش * —</option>
                            <option value="pos">کارت‌خوان POS</option>
                            <option value="transfer">کارت‌به‌کارت</option>
                            <option value="cash">نقدی</option>
                          </select>
                          <select
                            value={finBankId}
                            onChange={(e) => setFinBankId(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-xs font-black"
                          >
                            <option value="">
                              {posAccounts.length > 0 ? '— حساب / پوز —' : 'پوز اصلی مطب'}
                            </option>
                            {posAccounts.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.label || b.bankName}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={
                            busyActionId === 'pos-charge' ||
                            !effectiveFinPatientId ||
                            (finAmount <= 0 &&
                              !(selectedFinPatientDebt && selectedFinPatientDebt.totalDebt > 0)) ||
                            (posAccounts.length > 0 && !finBankId)
                          }
                          onClick={() => handleQuickFinanceCollect(true)}
                          className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5"
                        >
                          <Send className="w-4 h-4 shrink-0" />
                          <span>ارسال مبلغ به کارت‌خوان PC-POS و تسویه</span>
                        </button>
                        <button
                          type="button"
                          disabled={
                            busyActionId === 'cash-collect' ||
                            !effectiveFinPatientId ||
                            !finMethod ||
                            (finAmount <= 0 &&
                              !(selectedFinPatientDebt && selectedFinPatientDebt.totalDebt > 0)) ||
                            (finMethod !== 'cash' && posAccounts.length > 0 && !finBankId)
                          }
                          onClick={() => handleQuickFinanceCollect(false)}
                          className="py-2.5 px-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-black flex items-center justify-center gap-1.5"
                        >
                          <CreditCard className="w-4 h-4 text-emerald-700" />
                          <span>ثبت دریافتی نقد/کارت</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Due & Overdue Checks/Installments List */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-black text-slate-700">
                      چک‌ها و اقساط سررسید شده / پیش‌رو ({toPersianDigits(pendingFinancials.length)})
                    </h3>
                    {pendingFinancials.length === 0 ? (
                      <div className="rounded-2xl bg-white border border-slate-200 p-4 text-center text-xs font-bold text-slate-500">
                        چک یا قسط معوقی وجود ندارد.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {pendingFinancials.slice(0, 12).map((item) => (
                          <div
                            key={item.id}
                            className="rounded-2xl bg-white border border-slate-200 p-3 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-black text-slate-900 truncate">
                                {item.patientName} · {item.title}
                              </p>
                              <p className="text-[11px] font-bold text-slate-500 tabular-nums mt-0.5">
                                سررسید: {formatJalaliDisplay(item.dueDateKey)} ·{' '}
                                {formatToman(item.amount)}
                              </p>
                            </div>
                            {canManageFinance && (
                              <button
                                type="button"
                                disabled={busyActionId === item.id}
                                onClick={() => handleQuickClearFinancialItem(item.id)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-black shrink-0"
                              >
                                وصول ✓
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* === FULL SCREEN 4: URGENT LAB / IMPLANT / INVENTORY / REMINDERS === */}
              {fullScreenCard === 'urgent' && (
                <div className="space-y-4">
                  {/* Lab Orders */}
                  <div className="rounded-2xl bg-white border border-pink-200/80 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-pink-900 font-black text-xs">
                        <FlaskConical className="w-4 h-4 text-pink-600" />
                        <span>
                          سفارش‌های لابراتوار فعال ({toPersianDigits(activeLabOrders.length)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFullScreenCard(null);
                          onNavigate('lab');
                        }}
                        className="px-2.5 py-1 rounded-xl bg-pink-50 text-pink-800 text-[11px] font-black"
                      >
                        بازکردن لابراتوار ←
                      </button>
                    </div>
                    {activeLabOrders.length === 0 ? (
                      <p className="text-xs font-bold text-slate-400">سفارش فعال لابراتوار وجود ندارد.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {activeLabOrders.slice(0, 8).map((o) => (
                          <div
                            key={o.id}
                            className="rounded-xl bg-pink-50/50 border border-pink-100 p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-black text-slate-900 truncate">
                                {o.patientName} · {o.workType}
                              </p>
                              <p className="text-[10.5px] font-bold text-slate-500">
                                {o.labName} · تحویل {formatJalaliDisplay(o.dueDateKey)}
                              </p>
                            </div>
                            <PalmerInline code={o.toothPalmer} className="text-[9.5px] shrink-0" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Active Implants */}
                  <div className="rounded-2xl bg-white border border-cyan-200/80 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-cyan-900 font-black text-xs">
                        <Anchor className="w-4 h-4 text-cyan-600" />
                        <span>پرونده‌های ایمپلنت فعال ({toPersianDigits(activeImplants.length)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFullScreenCard(null);
                          onNavigate('implant');
                        }}
                        className="px-2.5 py-1 rounded-xl bg-cyan-50 text-cyan-800 text-[11px] font-black"
                      >
                        بازکردن ایمپلنت ←
                      </button>
                    </div>
                    {activeImplants.length === 0 ? (
                      <p className="text-xs font-bold text-slate-400">پرونده فعال ایمپلنت وجود ندارد.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {activeImplants.slice(0, 8).map((im) => (
                          <div
                            key={im.id}
                            className="rounded-xl bg-cyan-50/50 border border-cyan-100 p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-black text-slate-900 truncate">
                                {im.patientName} · {im.brand}
                              </p>
                              <p className="text-[10.5px] font-bold text-slate-500">
                                {im.doctorName} · جراحی {formatJalaliDisplay(im.surgeryDateKey)}
                              </p>
                            </div>
                            <PalmerInline code={im.toothPalmer} className="text-[9.5px] shrink-0" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Low Stock Inventory & Notifications */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-white border border-amber-200/80 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-amber-900 font-black text-xs">
                          <Package className="w-4 h-4 text-amber-600" />
                          <span>کسری انبار ({toPersianDigits(lowStockItems.length)})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFullScreenCard(null);
                            onNavigate('inventory');
                          }}
                          className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800 text-[11px] font-black"
                        >
                          انبار ←
                        </button>
                      </div>
                      {lowStockItems.length === 0 ? (
                        <p className="text-xs font-bold text-slate-400">همه اقلام انبار کافی است.</p>
                      ) : (
                        lowStockItems.slice(0, 6).map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl bg-amber-50/60 px-2.5 py-2 flex items-center justify-between text-xs"
                          >
                            <span className="font-black text-slate-900">{item.name}</span>
                            <span className="font-black text-rose-700 tabular-nums">
                              موجودی: {toPersianDigits(item.quantity)} {item.unit}
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="rounded-2xl bg-white border border-indigo-200/80 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-indigo-900 font-black text-xs">
                          <Bell className="w-4 h-4 text-indigo-600" />
                          <span>یادآوری‌های فعال ({toPersianDigits(notifications.length)})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFullScreenCard(null);
                            onNavigate('reminders');
                          }}
                          className="px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-800 text-[11px] font-black"
                        >
                          یادآوری‌ها ←
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="text-xs font-bold text-slate-400">یادآوری فوری ثبت نشده است.</p>
                      ) : (
                        notifications.slice(0, 6).map((n) => (
                          <div
                            key={n.id}
                            className="rounded-xl bg-indigo-50/60 px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-black text-slate-900 truncate">{n.title}</span>
                            <span className="text-[10.5px] font-bold text-indigo-700 shrink-0">
                              {formatJalaliDisplay(n.dueDateKey)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
