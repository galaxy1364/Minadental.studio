import {linkedVisit,amountIssue} from '../domain/quickReview';
import React, { useEffect, useMemo, useState } from 'react';
import { secureRandomDigits } from '../utils/secureId';
import { nextUniqueFileNumber } from '../utils/formSafeguards';
import { isValidIranianMobile, normalizeIranianMobile } from '../utils/iranValidation';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  MessageSquareText,
  Package,
  Play,
  Send,
  Sparkles,
  Stethoscope,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { PalmerInline, PalmerToothPicker } from '../components/PalmerBadge';
import { RadioSelectField } from '../components/RadioListPickerModal';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { StepConfirmPopup } from '../components/StepConfirmPopup';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { buildSmartPatientOptions } from '../utils/smartWorkflowTracker';
import { useClinic } from '../context/ClinicContext';
import {
  Appointment,
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabOrder,
  ModuleId,
} from '../types/clinic';
import { computeClinicCashflowSummary } from '../utils/financeEngine';
import { triggerHaptic } from '../utils/haptics';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../utils/jalali';
import { chargePosTerminalApi } from '../utils/sqlSyncClient';
import { formatTreatmentInvoiceDetail } from '../utils/treatmentInvoiceDetail';
import { detectAppointmentRadiographyRequirement } from '../domain/radiographyReminders';

export type DashboardHubChip = 'pulse' | 'reception' | 'clinical' | 'finance';
export type DashboardFullScreenCard = 'queue' | 'clinical' | 'finance' | 'urgent' | null;

const QUICK_TIME_SLOTS: string[] = Array.from({ length: 56 }, (_, idx) => {
  const totalMin = 8 * 60 + idx * 15;
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

interface DashboardCommandPanelsProps {
  today: string;
  activeChip: DashboardHubChip;
  setActiveChip: (chip: DashboardHubChip) => void;
  fullScreenCard: DashboardFullScreenCard;
  setFullScreenCard: (card: DashboardFullScreenCard) => void;
  liveBannerMsg: string;
  setLiveBannerMsg: (msg: string) => void;
  showTempBanner: (msg: string) => void;
  busyActionId: string;
  setBusyActionId: (id: string) => void;
  initialUnitName?: string;
  initialTrtPatientId?: string;
  todayAppointments: Appointment[];
  activeLabOrders: LabOrder[];
  activeImplants: ImplantCase[];
  lowStockItems: InventoryItem[];
  pendingFinancials: FinancialItem[];
  cashflow: ReturnType<typeof computeClinicCashflowSummary>;
  onAdvanceAppointmentStatus: (apt: Appointment) => Promise<void>;
  onQuickClearFinancialItem: (itemId: string) => Promise<void>;
  onNavigate: (mod: ModuleId) => void;
}

export const DashboardCommandPanels: React.FC<DashboardCommandPanelsProps> = ({
  today,
  activeChip,
  setActiveChip,
  fullScreenCard,
  setFullScreenCard,
  liveBannerMsg,
  setLiveBannerMsg,
  showTempBanner,
  busyActionId,
  setBusyActionId,
  initialUnitName = '',
  initialTrtPatientId = '',
  todayAppointments,
  activeLabOrders,
  activeImplants,
  lowStockItems,
  pendingFinancials,
  cashflow,
  onAdvanceAppointmentStatus,
  onQuickClearFinancialItem,
  onNavigate,
}) => {
  const {
    activeStaff,
    isAdminUser,
    isDoctorLockedAccount,
    defaultDoctorIdForStaff,
    defaultDoctorNameForStaff,
    hasPermission,
    patients,
    archivedPatients,
    treatments,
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
  } = useClinic();

  // Quick Appointment State (starts unselected to prevent accidental submissions)
  const [aptPatientMode, setAptPatientMode] = useState<'existing' | 'new'>('existing');
  const [aptPatientId, setAptPatientId] = useState<string>('');
  const [aptNewName, setAptNewName] = useState<string>('');
  const [aptNewPhone, setAptNewPhone] = useState<string>('');
  const [aptDoctorName, setAptDoctorName] = useState<string>(
    activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : ''
  );
  const [aptUnitName, setAptUnitName] = useState<string>(initialUnitName);
  const [aptTime, setAptTime] = useState<string>('');
  const [aptDuration, setAptDuration] = useState<number>(30);
  const [aptReason, setAptReason] = useState<string>('');

  // Quick Clinical Treatment State (starts unselected)
  const [trtPatientId, setTrtPatientId] = useState<string>(initialTrtPatientId);
  const [trtDoctorId, setTrtDoctorId] = useState<string>(
    activeStaff.role === 'doctor' ? defaultDoctorIdForStaff : ''
  );
  const [trtServiceId, setTrtServiceId] = useState<string>('');
  const [trtToothPalmer, setTrtToothPalmer] = useState<string>('');
  const [trtPrice,setTrtPrice]=useState<number|null>(null);
  const trtLock=React.useRef(false);
  const [trtPaid, setTrtPaid] = useState<number>(0);

  // Quick Finance & PC-POS Collection State (starts unselected)
  const [finPatientId, setFinPatientId] = useState<string>('');
  const [finAmount, setFinAmount] = useState<number>(0);
  const [finMethod, setFinMethod] = useState<'pos' | 'cash' | 'transfer' | ''>('');
  const [finBankId, setFinBankId] = useState<string>('');
  const [debtAlarmPopup, setDebtAlarmPopup] = useState<{
    patientId: string;
    patientName: string;
    patientPhone: string;
    debtAmount: number;
    time: string;
    unitName: string;
    reason: string;
  } | null>(null);
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);

  useEffect(() => {
    if (initialUnitName) setAptUnitName(initialUnitName);
  }, [initialUnitName]);

  useEffect(() => {
    if (initialTrtPatientId && initialTrtPatientId!==trtPatientId) changePatient(initialTrtPatientId);
  }, [initialTrtPatientId]);

  const canWriteAppointments = isAdminUser || hasPermission('appointments_write');
  const canWriteTreatments = isAdminUser || hasPermission('treatments_write');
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
      if (!apt.patientId || !['arrived','in_progress'].includes(apt.status)) continue;
      const found=patients.find(p=>p.id===apt.patientId);
      if (!found) continue;
      const pid=found.id;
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
  const effectiveTrtPrice=canEditPrices?(trtPrice??selectedServiceObj?.price??0):(selectedServiceObj?.price??0);
  function changePatient(id:string){
    if(id===trtPatientId)return;
    setTrtPatientId(id); setTrtServiceId(''); setTrtPrice(null); setTrtPaid(0); setTrtToothPalmer('');
  }
  const clinician=isDoctorLockedAccount?activeStaff:doctorStaffList.find(d=>d.id===trtDoctorId);
  const visit=linkedVisit(todayAppointments,trtPatientId,clinician?.name||'',today);
  const issue=amountIssue(effectiveTrtPrice,trtPaid);
  const missing=[!patients.some(p=>p.id===trtPatientId)&&'بیمار',!clinician&&'پزشک',!selectedServiceObj&&'خدمت',!trtToothPalmer&&'دندان'].filter(Boolean);
  const review=<div className="md-review" aria-live="polite">
    {issue?<strong role="alert">{issue}</strong>:missing.length?<span>برای بازبینی انتخاب کنید — {missing.join('، ')}</span>:<>
      <b>مانده این درمان</b><bdi>{formatToman(effectiveTrtPrice-trtPaid)}</bdi>
      <small>{visit?'نوبت ساعت '+toPersianDigits(visit.time)+' پس از ثبت تکمیل می‌شود.':'وضعیت نوبت تغییر نمی‌کند.'}</small>
    </>}
  </div>;

  const effectiveFinPatientId = finPatientId;
  const selectedFinPatientDebt = useMemo(() => {
    if ((activeChip !== 'finance' && fullScreenCard !== 'finance') || !effectiveFinPatientId) return null;
    const pat = patients.find((p) => p.id === effectiveFinPatientId);
    if (!pat) return null;
    return getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
  }, [activeChip, fullScreenCard, patients, effectiveFinPatientId, getPatientDebtInfo]);

  const quickAptSameDayDuplicate = useMemo(() => {
    const cleanPhone = (val?: string) => (val || '').replace(/\D/g, '');
    const targetPat =
      aptPatientMode === 'existing' ? patients.find((p) => p.id === aptPatientId) : undefined;
    const targetName = (aptPatientMode === 'new' ? aptNewName : targetPat?.fullName || '').trim();
    const targetPhone = cleanPhone(aptPatientMode === 'new' ? aptNewPhone : targetPat?.phone || '');
    if (!targetPat && !targetName && targetPhone.length < 10) return null;
    return (
      todayAppointments.find((a) => {
        if (a.status === 'no_show' || a.status === 'waitlist') return false;
        const sameId = Boolean(targetPat && a.patientId === targetPat.id);
        const sameName = Boolean(targetName && a.patientName.trim() === targetName);
        const samePhone = Boolean(targetPhone.length >= 10 && cleanPhone(a.patientPhone) === targetPhone);
        return sameId || sameName || samePhone;
      }) || null
    );
  }, [aptPatientMode, aptPatientId, aptNewName, aptNewPhone, patients, todayAppointments]);

  const quickAptRadReq = useMemo(() => {
    const targetPat =
      aptPatientMode === 'existing' ? patients.find((p) => p.id === aptPatientId) : undefined;
    const targetName = aptPatientMode === 'new' ? aptNewName.trim() : targetPat?.fullName || '';
    return detectAppointmentRadiographyRequirement(
      {
        patientId: targetPat?.id || '',
        patientName: targetName,
        dateKey: today,
        reason: aptReason,
        sessionStep: '',
        notes: '',
      },
      activeImplants
    );
  }, [aptPatientMode, aptPatientId, aptNewName, patients, today, aptReason, activeImplants]);

  const jumpFromDashboardApt = (
    apt: Appointment,
    targetMod: 'treatments' | 'finance' | 'lab' | 'implant'
  ) => {
    triggerHaptic('selection');
    const patTrts = treatments
      .filter((t) =>
        apt.patientId
          ? t.patientId === apt.patientId
          : !t.patientId && t.patientName.trim() === apt.patientName.trim()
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

  const handleOpenClinicalChartForPatient = (params: {
    patientId?: string;
    patientName: string;
    toothPalmer?: string;
    reason?: string;
  }) => {
    triggerHaptic('keyPress');
    const matchedPatient = params.patientId
      ? patients.find((p) => p.id === params.patientId)
      : patients.find((p) => p.fullName.trim() === params.patientName.trim());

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
        const cleanQuickPhone = aptNewPhone.trim() ? normalizeIranianMobile(aptNewPhone) : '';
        if (cleanQuickPhone && !isValidIranianMobile(cleanQuickPhone)) {
          showTempBanner('شماره موبایل واردشده نامعتبر است (۱۱ رقم با شروع ۰۹).');
          return;
        }
        const nextFileNo = nextUniqueFileNumber([...patients, ...archivedPatients]);
        await requestTwoStepConfirmation({
          kind: 'create',
          moduleLabel: 'نوبت‌دهی و پرونده بیمار',
          actionTitle: 'ثبت بیمار جدید و نوبت فوری امروز',
          summaryText: `پرونده شماره ${toPersianDigits(nextFileNo)} و نوبت امروز هم‌زمان ثبت می‌شوند.`,
          fields: [
            { label: 'بیمار جدید', afterValue: aptNewName.trim() },
            { label: 'تلفن تماس', afterValue: cleanQuickPhone || 'ثبت‌نشده' },
            { label: 'پزشک معالج', afterValue: chosenDoctorName },
            { label: 'یونیت و ساعت', afterValue: `${aptUnitName} · ${toPersianDigits(aptTime)}` },
            { label: 'علت مراجعه', afterValue: aptReason.trim() },
          ],
        });
        targetPatient = await upsertPatient(
          {
            fileNumber: nextFileNo,
            fullName: aptNewName.trim(),
            phone: cleanQuickPhone,
            nationalId: '',
            birthYear: '',
            medicalAlerts: '',
            medicalHistoryStatus: 'not_collected',
            notes: 'ثبت سریع از پذیرش زنده داشبورد (نیاز به تکمیل کد ملی، جنسیت و سابقه پزشکی)',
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
            reminderDaysBefore: quickAptRadReq
              ? Math.max(2, reminderPrefs.appointmentDaysBefore || 1)
              : reminderPrefs.appointmentDaysBefore || 1,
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
          reminderDaysBefore: quickAptRadReq
            ? Math.max(2, reminderPrefs.appointmentDaysBefore || 1)
            : reminderPrefs.appointmentDaysBefore || 1,
          notes: 'ثبت فوری از داشبورد زنده',
        });
      }

      const bookedTime = aptTime;
      const bookedUnit = aptUnitName;
      const bookedReason = aptReason.trim();
      const patDebtInfo = getPatientDebtInfo(
        targetPatient.id,
        targetPatient.fullName,
        targetPatient.phone
      );

      setActiveChip('pulse');
      setAptPatientId('');
      setAptNewName('');
      setAptNewPhone('');
      setAptUnitName('');
      setAptTime('');
      setAptReason('');
      if (!isDoctorLockedAccount) setAptDoctorName('');

      if (patDebtInfo.totalDebt > 0) {
        triggerHaptic('warning');
        showTempBanner(
          `نوبت ثبت شد — هشدار بدهی: «${targetPatient.fullName}» مبلغ ${formatToman(
            patDebtInfo.totalDebt
          )} بدهی پرداخت‌نشده دارد!`
        );
        setDebtAlarmPopup({
          patientId: targetPatient.id,
          patientName: targetPatient.fullName,
          patientPhone: targetPatient.phone || '',
          debtAmount: patDebtInfo.totalDebt,
          time: bookedTime,
          unitName: bookedUnit,
          reason: bookedReason,
        });
      } else {
        triggerHaptic('success');
        showTempBanner(
          `نوبت امروز «${targetPatient.fullName}» ساعت ${toPersianDigits(bookedTime)} در ${bookedUnit} ثبت شد.`
        );
      }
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

    if (trtLock.current || issue || missing.length) return;
    trtLock.current=true;
    setBusyActionId('quick-trt');
    let saved=false;
    try {
      const finalCost=effectiveTrtPrice;
      const finalPaid=trtPaid;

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
      },{visitTime:visit?.time});
      saved=true;
      const activeTodayApt=visit;
      if(activeTodayApt){
        await upsertAppointment(
          {
            ...activeTodayApt,
            status: 'completed',
          },
          { skipConfirmation: true }
        );
      }

      triggerHaptic('success');
      setActiveChip('pulse');
      showTempBanner(
        `درمان «${selectedServiceObj.title}» دندان ${trtToothPalmer} برای «${pat.fullName}» ثبت شد.`
      );
    } catch (error) {
      if(saved) showTempBanner('درمان ثبت شد. وضعیت نوبت را جداگانه بررسی کنید و درمان را دوباره ثبت نکنید.');
      else if(!(error instanceof Error && error.message==='CANCELLED')) showTempBanner('ثبت درمان تأیید نشد. پیش از تلاش مجدد پرونده را بررسی کنید.');
    } finally {
      if(saved){
        setTrtPatientId(''); setTrtServiceId(''); setTrtToothPalmer(''); setTrtPrice(null); setTrtPaid(0);
        if(!isDoctorLockedAccount)setTrtDoctorId('');
      }
      trtLock.current=false;
      setBusyActionId('');
    }
  };

  const handleQuickFinanceCollect = async (sendToPosTerminal: boolean) => {
    if (!canManageFinance) return;
    const pat = patients.find((p) => p.id === effectiveFinPatientId);
    const collectAmount = finAmount > 0 ? finAmount : selectedFinPatientDebt?.totalDebt || 0;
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
          ? 'ارسال مبلغ به کارت‌خوان و ثبت دریافتی'
          : 'ثبت دریافتی مستقیم صندوق',
        summaryText: `${pat.fullName} · ${formatToman(collectAmount)}`,
        fields: [
          { label: 'بیمار', afterValue: pat.fullName },
          { label: 'مبلغ دریافتی', afterValue: formatToman(collectAmount), isChanged: true },
          {
            label: 'روش پرداخت',
            afterValue:
              chosenMethod === 'pos'
                ? 'کارت‌خوان'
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
              : 'کارت‌خوان اصلی مطب',
          },
        ],
      });

      let traceNo = secureRandomDigits(6);

      if (sendToPosTerminal) {
        let posRes: Awaited<ReturnType<typeof chargePosTerminalApi>>;
        try {
          posRes = await chargePosTerminalApi({
            amountToman: collectAmount,
            patientName: pat.fullName,
            terminalId: bankAcc?.terminalId || 'POS-101',
            referenceId: traceNo,
          });
        } catch (posErr) {
          triggerHaptic('warning');
          showTempBanner(
            posErr instanceof Error && posErr.message
              ? `خطا در ارتباط با کارت‌خوان: ${posErr.message} — پرداخت ثبت نشد.`
              : 'ارتباط با دستگاه کارت‌خوان برقرار نشد؛ پرداخت ثبت نشد.'
          );
          return;
        }
        if (!posRes?.ok || posRes.connected === false || posRes.requiresManualConfirmation) {
          triggerHaptic('warning');
          showTempBanner(
            posRes?.message ||
              'دستگاه کارت‌خوان متصل نیست؛ پرداخت به‌صورت خودکار ثبت نشد. لطفاً دستی با شماره پیگیری رسید ثبت کنید.'
          );
          return;
        }
        if (posRes.referenceId) {
          traceNo = posRes.referenceId;
        }
      }

      const latestPatTrt = treatments
        .filter(
          (t) =>
            t.patientId === pat.id ||
            (!t.patientId && t.patientName.trim() === pat.fullName.trim())
        )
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
            ? `دریافتی کارت‌خوان (${bankAcc?.bankName || 'کارت‌خوان مطب'})`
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
            ? `تراکنش مستقیم کارت‌خوان · کد پیگیری ${traceNo}`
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

  return (
    <>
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
                    className={`px-2 py-0.5 rounded-md text-[11px] font-black ${
                      aptPatientMode === 'existing' ? 'bg-sky-600 text-white' : 'text-sky-900'
                    }`}
                  >
                    دارای پرونده
                  </button>
                  <button
                    type="button"
                    onClick={() => setAptPatientMode('new')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-black ${
                      aptPatientMode === 'new' ? 'bg-sky-600 text-white' : 'text-sky-900'
                    }`}
                  >
                    بیمار جدید
                  </button>
                </div>
              </div>

              {aptPatientMode === 'existing' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <RadioSelectField
                    title="انتخاب بیمار"
                    stackLevel={2}
                    searchable
                    searchPlaceholder="نام یا شماره موبایل..."
                    placeholder="— انتخاب بیمار —"
                    value={aptPatientId}
                    onChange={setAptPatientId}
                    options={buildSmartPatientOptions(patients.slice(0, 150), {
                      emptyLabel: '— انتخاب بیمار —',
                    })}
                    className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                  />

                  <RadioSelectField
                    title="انتخاب پزشک"
                    stackLevel={2}
                    placeholder="— انتخاب پزشک —"
                    value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                    disabled={isDoctorLockedAccount}
                    onChange={setAptDoctorName}
                    options={[
                      { value: '', label: '— انتخاب پزشک —' },
                      ...doctorStaffList.map((doc) => ({ value: doc.name, label: doc.name })),
                    ]}
                    className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100 disabled:bg-slate-100"
                  />

                  <RadioSelectField
                    title="انتخاب یونیت"
                    stackLevel={2}
                    placeholder="— انتخاب یونیت —"
                    value={aptUnitName}
                    onChange={setAptUnitName}
                    options={[
                      { value: '', label: '— انتخاب یونیت —' },
                      ...clinicUnits.map((u) => ({ value: u, label: u })),
                    ]}
                    className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                  />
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
                    placeholder="۰۹۱۲..."
                    className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900 text-right"
                  />
                  <RadioSelectField
                    title="انتخاب پزشک"
                    stackLevel={2}
                    placeholder="— انتخاب پزشک —"
                    value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                    disabled={isDoctorLockedAccount}
                    onChange={setAptDoctorName}
                    options={[
                      { value: '', label: '— انتخاب پزشک —' },
                      ...doctorStaffList.map((doc) => ({ value: doc.name, label: doc.name })),
                    ]}
                    className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100 disabled:bg-slate-100"
                  />
                  <RadioSelectField
                    title="انتخاب یونیت"
                    stackLevel={2}
                    placeholder="— انتخاب یونیت —"
                    value={aptUnitName}
                    onChange={setAptUnitName}
                    options={[
                      { value: '', label: '— انتخاب یونیت —' },
                      ...clinicUnits.map((u) => ({ value: u, label: u })),
                    ]}
                    className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 items-center">
                <RadioSelectField
                  title="ساعت نوبت"
                  stackLevel={2}
                  searchable
                  placeholder="— ساعت نوبت —"
                  value={aptTime}
                  onChange={setAptTime}
                  options={[
                    { value: '', label: '— ساعت نوبت —' },
                    ...QUICK_TIME_SLOTS.map((slot) => ({
                      value: slot,
                      label: toPersianDigits(slot),
                    })),
                  ]}
                  className="w-full min-w-[110px] rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
                />
                <RadioSelectField
                  title="مدت زمان نوبت"
                  stackLevel={2}
                  value={String(aptDuration)}
                  onChange={(val) => setAptDuration(Number(val))}
                  options={[15, 30, 45, 60].map((m) => ({
                    value: String(m),
                    label: `${toPersianDigits(m)} دقیقه`,
                  }))}
                  className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={aptReason}
                  onChange={(e) => setAptReason(e.target.value)}
                  placeholder="علت مراجعه..."
                  className="col-span-2 sm:col-span-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                />
                {quickAptRadReq && (
                  <div className="col-span-2 sm:col-span-4 rounded-xl bg-teal-50 border border-teal-200 px-2.5 py-1.5 text-[11px] font-black text-teal-900">
                    یادآور خودکار{' '}
                    {quickAptRadReq.kind === 'opg'
                      ? 'عکس OPG جدید (مرحله هیلینگ)'
                      : 'اسکن CBCT و عکس OPG (کاشت ایمپلنت)'}{' '}
                    ۲ و ۱ روز قبل با پاپ‌آپ تأیید فعال می‌شود.
                  </div>
                )}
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
                  {busyActionId === 'quick-apt' ? 'در حال ثبت...' : 'بازبینی نوبت'}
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
                        <span className="px-1.5 py-0.5 rounded-md bg-sky-600 text-white text-[11px] font-black tabular-nums">
                          {toPersianDigits(apt.time)}
                        </span>
                        <span className="text-xs font-black text-slate-900 truncate">
                          {apt.patientName}
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                        {apt.reason} · {apt.unitName || 'یونیت آبی'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isCompleted ? (
                        <button
                          type="button"
                          disabled={busyActionId === apt.id}
                          onClick={() => void onAdvanceAppointmentStatus(apt)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 text-white ${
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
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[11px] font-black">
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
              data-md-treatment="" onSubmit={handleQuickTreatmentSubmit}
          className="rounded-[16px] p-2.5 space-y-2 text-slate-900 bg-violet-50/80 border border-violet-200/90 animate-ios27-view"
        >
              <h3 className="md-step">۱　بیمار و پزشک</h3>
          {chairReadyPatients.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <span className="text-[11px] font-black text-violet-950 shrink-0">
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
                      changePatient(cp.patientId);
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-black shrink-0 border ${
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
                <div className="md-input-group"><b>بیمار <em>*</em></b>
            <RadioSelectField
              title="انتخاب بیمار"
              stackLevel={2}
              searchable
              searchPlaceholder="نام یا شماره پرونده..."
              placeholder="— انتخاب بیمار —"
              value={effectiveTrtPatientId}
              onChange={changePatient}
              options={buildSmartPatientOptions(patients.slice(0, 150), {
                emptyLabel: '— انتخاب بیمار —',
              })}
              className="w-full rounded-xl border border-violet-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100"
            />
                </div><div className="md-input-group"><b>پزشک معالج <em>*</em></b>

            <RadioSelectField
              title="انتخاب پزشک"
              stackLevel={2}
              placeholder="— انتخاب پزشک —"
              value={isDoctorLockedAccount ? defaultDoctorIdForStaff : trtDoctorId}
              disabled={isDoctorLockedAccount}
              onChange={setTrtDoctorId}
              options={[
                { value: '', label: '— انتخاب پزشک —' },
                ...doctorStaffList.map((doc) => ({ value: doc.id, label: doc.name })),
              ]}
              className="w-full rounded-xl border border-violet-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100 disabled:bg-slate-100"
            />
                </div></div><h3 className="md-step">۲　خدمت و دندان</h3>
                <div className="md-input-group"><b>خدمت درمانی <em>*</em></b>

            <RadioSelectField
              title="انتخاب خدمت درمانی"
              stackLevel={2}
              searchable
              searchPlaceholder="جستجوی خدمت..."
              placeholder="— انتخاب خدمت درمانی —"
              value={effectiveTrtServiceId}
              onChange={(sid) => {
                if(sid!==trtServiceId)setTrtPaid(0); setTrtServiceId(sid);
                const found = services.find((s) => s.id === sid);
                setTrtPrice(found ? found.price : 0);
              }}
              options={[
                { value: '', label: '— انتخاب خدمت درمانی —' },
                ...services.map((srv) => ({
                  value: srv.id,
                  label: srv.title,
                  subtitle: formatToman(srv.price),
                })),
              ]}
              className="w-full rounded-xl border border-violet-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100"
            />
          </div>

              <div className="md-input-group">
            <PalmerToothPicker
              value={trtToothPalmer}
              onChange={setTrtToothPalmer}
              label="دندان (سیستم پالمر) *"
              accentHex="#7C3AED" />
              </div><h3 className="md-step">۳　هزینه و دریافتی</h3>
              <div className="md-costs">

            <TomanAmountInput
              label="تعرفه نهایی درمان" showReadableHint
              value={effectiveTrtPrice}
              disabled={!canEditPrices}
              onChange={setTrtPrice}
            />

            <TomanAmountInput
              label="دریافتی این جلسه" showReadableHint
              value={trtPaid}
              onChange={setTrtPaid}
            />
          </div>
              {review}

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {canWriteTreatments && (
              <button
                type="submit"
                disabled={
                  busyActionId === 'quick-trt' || !!issue || missing.length>0
                }
                className="flex-1 min-w-[160px] py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {busyActionId === 'quick-trt' ? 'در حال ثبت...' : 'بازبینی درمان'}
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
              <span>چارت ۵ سطحی و اندو سه‌بعدی</span>
            </button>
          </div>
        </form>
      )}

      {/* ==================== CHIP 4: QUICK CASHIER & PC-POS ==================== */}
      {activeChip === 'finance' && (
        <div className="rounded-[16px] p-2.5 space-y-2 text-slate-900 bg-emerald-50/80 border border-emerald-200/90 animate-ios27-view">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <div className="rounded-xl p-2 bg-white border border-emerald-200/80">
              <span className="block text-[11px] font-bold text-slate-500">
                دریافتی قطعی امروز
              </span>
              <span className="block text-xs font-black text-emerald-700 tabular-nums mt-0.5 truncate">
                {cashflow.todayCollected > 0 ? formatToman(cashflow.todayCollected) : '۰ تومان'}
              </span>
            </div>
            <div className="rounded-xl p-2 bg-white border border-violet-200/80">
              <span className="block text-[11px] font-bold text-slate-500">
                چک و اقساط در جریان
              </span>
              <span className="block text-xs font-black text-violet-700 tabular-nums mt-0.5 truncate">
                {cashflow.pendingCashInstrumentsTotal > 0
                  ? formatToman(cashflow.pendingCashInstrumentsTotal)
                  : '۰ تومان'}
              </span>
            </div>
            <div className="rounded-xl p-2 bg-white border border-rose-200/80">
              <span className="block text-[11px] font-bold text-slate-500">مانده کل بدهکاران</span>
              <span className="block text-xs font-black text-rose-700 tabular-nums mt-0.5 truncate">
                {cashflow.totalPatientDebt > 0 ? formatToman(cashflow.totalPatientDebt) : '۰ تومان'}
              </span>
            </div>
            <div className="rounded-xl p-2 bg-white border border-amber-200/80">
              <span className="block text-[11px] font-bold text-slate-500">خالص مطب</span>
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
                    className="text-[11px] font-black text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-lg tabular-nums"
                  >
                    بدهی بیمار: {formatToman(selectedFinPatientDebt.totalDebt)} (تکمیل خودکار)
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 items-end">
                <RadioSelectField
                  title="انتخاب بیمار"
                  stackLevel={2}
                  searchable
                  searchPlaceholder="نام یا شماره پرونده..."
                  placeholder="— انتخاب بیمار —"
                  value={effectiveFinPatientId}
                  onChange={(pid) => {
                    setFinPatientId(pid);
                    const pat = patients.find((p) => p.id === pid);
                    if (pat) {
                      const d = getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
                      setFinAmount(d.totalDebt > 0 ? d.totalDebt : 0);
                    } else {
                      setFinAmount(0);
                    }
                  }}
                  options={buildSmartPatientOptions(patients.slice(0, 150), {
                    emptyLabel: '— انتخاب بیمار —',
                  })}
                  className="w-full rounded-xl border border-emerald-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />

                <TomanAmountInput
                  label="مبلغ دریافتی"
                  value={finAmount > 0 ? finAmount : selectedFinPatientDebt?.totalDebt || 0}
                  onChange={setFinAmount}
                />

                <div className="grid grid-cols-2 gap-1">
                  <RadioSelectField
                    title="روش پرداخت"
                    stackLevel={2}
                    placeholder="— روش پرداخت —"
                    value={finMethod}
                    onChange={(val) =>
                      setFinMethod(val as 'pos' | 'cash' | 'transfer' | '')
                    }
                    options={[
                      { value: '', label: '— روش پرداخت —' },
                      { value: 'pos', label: 'کارت‌خوان' },
                      { value: 'transfer', label: 'کارت‌به‌کارت' },
                      { value: 'cash', label: 'نقدی' },
                    ]}
                    className="w-full rounded-xl border border-emerald-200 dark:border-white/10 bg-white dark:bg-white/5 px-2 py-1.5 text-[11px] font-black text-slate-900 dark:text-slate-100"
                  />

                  <RadioSelectField
                    title="انتخاب حساب / پوز"
                    stackLevel={2}
                    placeholder={posAccounts.length > 0 ? '— انتخاب حساب / پوز —' : 'پوز اصلی مطب'}
                    value={finBankId}
                    onChange={setFinBankId}
                    options={[
                      {
                        value: '',
                        label: posAccounts.length > 0 ? '— انتخاب حساب / پوز —' : 'پوز اصلی مطب',
                      },
                      ...posAccounts.map((b) => ({
                        value: b.id,
                        label: b.label || b.bankName,
                      })),
                    ]}
                    className="w-full rounded-xl border border-emerald-200 dark:border-white/10 bg-white dark:bg-white/5 px-2 py-1.5 text-[11px] font-black text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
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
                  className="flex-1 min-w-[170px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {busyActionId === 'pos-charge'
                      ? 'در حال ارسال به پوز...'
                      : 'ارسال مبلغ به کارت‌خوان و تسویه'}
                  </span>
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
            className="fixed inset-0 z-[52] bg-slate-50 dark:bg-slate-950 flex flex-col"
          >
            <header className="sticky top-0 z-10 px-3 sm:px-5 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-3 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
              <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    aria-hidden="true"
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
                    <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 truncate">
                      {fullScreenCard === 'queue'
                        ? 'صف نوبت امروز و پذیرش فوری'
                        : fullScreenCard === 'clinical'
                        ? 'میز درمان پزشک و ثبت آنی'
                        : fullScreenCard === 'finance'
                        ? 'مالی، سررسیدها و صندوق کارتخوان'
                        : 'پیگیری‌های فوری'}
                    </h2>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                      {fullScreenCard === 'urgent'
                        ? `لابراتوار، ایمپلنت، انبار و یادآوری · ${formatJalaliDisplay(today, true)}`
                        : formatJalaliDisplay(today, true)}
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
                  className="px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>بستن</span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 pb-10">
              <div className="max-w-5xl mx-auto space-y-4">
                {liveBannerMsg && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-2xl px-3.5 py-2.5 bg-emerald-600 text-white flex items-center justify-between gap-2 text-xs font-black"
                  >
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{liveBannerMsg}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLiveBannerMsg('')}
                      className="text-[11px] underline shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-1"
                    >
                      بستن
                    </button>
                  </div>
                )}

                {/* === FULL SCREEN 1: TODAY'S QUEUE & QUICK RECEPTION === */}
                {fullScreenCard === 'queue' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                        نوبت‌های فعال امروز ({toPersianDigits(todayAppointments.length)} نوبت)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFullScreenCard(null);
                          onNavigate('appointments');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-900 dark:text-sky-200 text-xs font-black hover:bg-sky-200 dark:hover:bg-sky-900/70 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        ورود به ماژول کامل نوبت‌دهی ←
                      </button>
                    </div>

                    {todayAppointments.length === 0 ? (
                      <div
                        role="status"
                        aria-live="polite"
                        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400"
                      >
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
                              className="rounded-2xl p-3 bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800/60 shadow-2xs space-y-2.5"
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
                                      <PalmerInline code={apt.toothPalmer} className="text-[11px]" />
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
                                    onClick={() => void onAdvanceAppointmentStatus(apt)}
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
                                  <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-500 text-[11px] font-black">
                                    تکمیل شد
                                  </span>
                                )}
                              </div>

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
                            <RadioSelectField
                              title="انتخاب بیمار"
                              stackLevel={2}
                              searchable
                              searchPlaceholder="نام یا شماره موبایل..."
                              placeholder="— انتخاب بیمار * —"
                              value={aptPatientId}
                              onChange={setAptPatientId}
                              options={buildSmartPatientOptions(patients.slice(0, 150), {
                                emptyLabel: '— انتخاب بیمار * —',
                              })}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                            />
                            <RadioSelectField
                              title="انتخاب پزشک"
                              stackLevel={2}
                              placeholder="— انتخاب پزشک * —"
                              value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                              disabled={isDoctorLockedAccount}
                              onChange={setAptDoctorName}
                              options={[
                                { value: '', label: '— انتخاب پزشک * —' },
                                ...doctorStaffList.map((doc) => ({ value: doc.name, label: doc.name })),
                              ]}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100 disabled:bg-slate-100"
                            />
                            <RadioSelectField
                              title="انتخاب یونیت"
                              stackLevel={2}
                              placeholder="— انتخاب یونیت * —"
                              value={aptUnitName}
                              onChange={setAptUnitName}
                              options={[
                                { value: '', label: '— انتخاب یونیت * —' },
                                ...clinicUnits.map((u) => ({ value: u, label: u })),
                              ]}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                            />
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
                              placeholder="۰۹۱۲..."
                              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-right"
                            />
                            <RadioSelectField
                              title="انتخاب پزشک"
                              stackLevel={2}
                              placeholder="— انتخاب پزشک * —"
                              value={isDoctorLockedAccount ? defaultDoctorNameForStaff : aptDoctorName}
                              disabled={isDoctorLockedAccount}
                              onChange={setAptDoctorName}
                              options={[
                                { value: '', label: '— انتخاب پزشک * —' },
                                ...doctorStaffList.map((doc) => ({ value: doc.name, label: doc.name })),
                              ]}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                            />
                            <RadioSelectField
                              title="انتخاب یونیت"
                              stackLevel={2}
                              placeholder="— انتخاب یونیت * —"
                              value={aptUnitName}
                              onChange={setAptUnitName}
                              options={[
                                { value: '', label: '— انتخاب یونیت * —' },
                                ...clinicUnits.map((u) => ({ value: u, label: u })),
                              ]}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        )}

                        {quickAptSameDayDuplicate && (
                          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800">
                            نوبت تکراری در یک روز مجاز نیست — {quickAptSameDayDuplicate.patientName} امروز ساعت{' '}
                            {toPersianDigits(quickAptSameDayDuplicate.time)} نوبت فعال دارد.
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                          <RadioSelectField
                            title="ساعت نوبت"
                            stackLevel={2}
                            searchable
                            placeholder="— ساعت نوبت * —"
                            value={aptTime}
                            onChange={setAptTime}
                            options={[
                              { value: '', label: '— ساعت نوبت * —' },
                              ...QUICK_TIME_SLOTS.map((slot) => ({
                                value: slot,
                                label: toPersianDigits(slot),
                              })),
                            ]}
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
                          />
                          <RadioSelectField
                            title="مدت زمان نوبت"
                            stackLevel={2}
                            value={String(aptDuration)}
                            onChange={(val) => setAptDuration(Number(val))}
                            options={[15, 30, 45, 60].map((m) => ({
                              value: String(m),
                              label: `${toPersianDigits(m)} دقیقه`,
                            }))}
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={aptReason}
                            onChange={(e) => setAptReason(e.target.value)}
                            placeholder="علت مراجعه *"
                            className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold"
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
                            {busyActionId === 'quick-apt' ? 'در حال ثبت...' : 'بازبینی نوبت'}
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
              data-md-treatment="" onSubmit={handleQuickTreatmentSubmit}
                      className="rounded-2xl p-4 space-y-3 bg-white border border-violet-200 shadow-2xs"
                    >
              <h3 className="md-step">۱　بیمار و پزشک</h3>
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
                                changePatient(cp.patientId);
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
                <div className="md-input-group"><b>بیمار <em>*</em></b>
                        <RadioSelectField
                          title="انتخاب بیمار"
                          stackLevel={2}
                          searchable
                          searchPlaceholder="نام یا شماره پرونده..."
                          placeholder="— انتخاب بیمار * —"
                          value={effectiveTrtPatientId}
                          onChange={changePatient}
                          options={buildSmartPatientOptions(patients.slice(0, 150), {
                            emptyLabel: '— انتخاب بیمار * —',
                          })}
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                        />
                </div><div className="md-input-group"><b>پزشک معالج <em>*</em></b>

                        <RadioSelectField
                          title="انتخاب پزشک"
                          stackLevel={2}
                          placeholder="— انتخاب پزشک * —"
                          value={isDoctorLockedAccount ? defaultDoctorIdForStaff : trtDoctorId}
                          disabled={isDoctorLockedAccount}
                          onChange={setTrtDoctorId}
                          options={[
                            { value: '', label: '— انتخاب پزشک * —' },
                            ...doctorStaffList.map((doc) => ({ value: doc.id, label: doc.name })),
                          ]}
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100 disabled:bg-slate-100"
                        />
                </div></div><h3 className="md-step">۲　خدمت و دندان</h3>
                <div className="md-input-group"><b>خدمت درمانی <em>*</em></b>

                        <RadioSelectField
                          title="انتخاب خدمت درمانی"
                          stackLevel={2}
                          searchable
                          searchPlaceholder="جستجوی خدمت..."
                          placeholder="— انتخاب خدمت درمانی * —"
                          value={effectiveTrtServiceId}
                          onChange={(sid) => {
                            if(sid!==trtServiceId)setTrtPaid(0); setTrtServiceId(sid);
                            const found = services.find((s) => s.id === sid);
                            setTrtPrice(found ? found.price : 0);
                          }}
                          options={[
                            { value: '', label: '— انتخاب خدمت درمانی * —' },
                            ...services.map((srv) => ({
                              value: srv.id,
                              label: srv.title,
                              subtitle: formatToman(srv.price),
                            })),
                          ]}
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                        />
                      </div>

              <div className="md-input-group">
                        <PalmerToothPicker
                          value={trtToothPalmer}
                          onChange={setTrtToothPalmer}
                          label="دندان (سیستم پالمر) *"
                          accentHex="#7C3AED" />
              </div><h3 className="md-step">۳　هزینه و دریافتی</h3>
              <div className="md-costs">
                        <TomanAmountInput
                          label="تعرفه نهایی درمان" showReadableHint
                          value={effectiveTrtPrice}
                          disabled={!canEditPrices}
                          onChange={setTrtPrice}
                        />
                        <TomanAmountInput
                          label="دریافتی این جلسه" showReadableHint
                          value={trtPaid}
                          onChange={setTrtPaid}
                        />
                      </div>
              {review}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {canWriteTreatments && (
                          <button
                            type="submit"
                            disabled={
                              busyActionId === 'quick-trt' || !!issue || missing.length>0
                            }
                            className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 transition"
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              {busyActionId === 'quick-trt'
                                ? 'در حال ثبت...'
                                : 'بازبینی درمان'}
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
                          <span>چارت ۵ سطحی و اندو سه‌بعدی</span>
                        </button>
                      </div>
                    </form>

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
                                    <PalmerInline code={t.toothPalmer} className="text-[11px]" />
                                  )}
                                </div>
                                <p className="text-[11px] font-bold text-violet-800 truncate mt-0.5">
                                  {det.fullTitle}
                                </p>
                                <p className="text-[11px] font-bold text-slate-400">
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
                        <span className="block text-[11px] font-bold text-slate-500">
                          دریافتی قطعی امروز
                        </span>
                        <span className="block text-sm font-black text-emerald-700 tabular-nums mt-1">
                          {cashflow.todayCollected > 0 ? formatToman(cashflow.todayCollected) : '۰ تومان'}
                        </span>
                      </div>
                      <div className="rounded-2xl p-3 bg-white border border-violet-200/80">
                        <span className="block text-[11px] font-bold text-slate-500">
                          چک و اقساط در جریان
                        </span>
                        <span className="block text-sm font-black text-violet-700 tabular-nums mt-1">
                          {cashflow.pendingCashInstrumentsTotal > 0
                            ? formatToman(cashflow.pendingCashInstrumentsTotal)
                            : '۰ تومان'}
                        </span>
                      </div>
                      <div className="rounded-2xl p-3 bg-white border border-rose-200/80">
                        <span className="block text-[11px] font-bold text-slate-500">
                          مانده کل بدهکاران
                        </span>
                        <span className="block text-sm font-black text-rose-700 tabular-nums mt-1">
                          {cashflow.totalPatientDebt > 0
                            ? formatToman(cashflow.totalPatientDebt)
                            : '۰ تومان'}
                        </span>
                      </div>
                      <div className="rounded-2xl p-3 bg-white border border-amber-200/80">
                        <span className="block text-[11px] font-bold text-slate-500">خالص مطب</span>
                        <span className="block text-sm font-black text-amber-700 tabular-nums mt-1">
                          {cashflow.netBalance > 0 ? formatToman(cashflow.netBalance) : '۰ تومان'}
                        </span>
                      </div>
                    </div>

                    {canManageFinance && (
                      <div className="rounded-2xl p-4 bg-white border border-emerald-200 shadow-2xs space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-emerald-950">
                            ثبت دریافتی مستقیم / ارسال به کارت‌خوان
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
                          <RadioSelectField
                            title="انتخاب بیمار"
                            stackLevel={2}
                            searchable
                            searchPlaceholder="نام یا شماره پرونده..."
                            placeholder="— انتخاب بیمار * —"
                            value={effectiveFinPatientId}
                            onChange={(pid) => {
                              setFinPatientId(pid);
                              const pat = patients.find((p) => p.id === pid);
                              if (pat) {
                                const d = getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
                                setFinAmount(d.totalDebt > 0 ? d.totalDebt : 0);
                              } else {
                                setFinAmount(0);
                              }
                            }}
                            options={buildSmartPatientOptions(patients.slice(0, 150), {
                              emptyLabel: '— انتخاب بیمار * —',
                            })}
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                          />

                          <TomanAmountInput
                            label="مبلغ دریافتی *"
                            value={finAmount > 0 ? finAmount : selectedFinPatientDebt?.totalDebt || 0}
                            onChange={setFinAmount}
                          />

                          <div className="grid grid-cols-2 gap-1.5">
                            <RadioSelectField
                              title="روش پرداخت"
                              stackLevel={2}
                              placeholder="— روش * —"
                              value={finMethod}
                              onChange={(val) =>
                                setFinMethod(val as 'pos' | 'cash' | 'transfer' | '')
                              }
                              options={[
                                { value: '', label: '— روش * —' },
                                { value: 'pos', label: 'کارت‌خوان' },
                                { value: 'transfer', label: 'کارت‌به‌کارت' },
                                { value: 'cash', label: 'نقدی' },
                              ]}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                            />
                            <RadioSelectField
                              title="انتخاب حساب / پوز"
                              stackLevel={2}
                              placeholder={posAccounts.length > 0 ? '— حساب / پوز —' : 'پوز اصلی مطب'}
                              value={finBankId}
                              onChange={setFinBankId}
                              options={[
                                {
                                  value: '',
                                  label: posAccounts.length > 0 ? '— حساب / پوز —' : 'پوز اصلی مطب',
                                },
                                ...posAccounts.map((b) => ({
                                  value: b.id,
                                  label: b.label || b.bankName,
                                })),
                              ]}
                              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                            />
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
                            <span>ارسال مبلغ به کارت‌خوان و تسویه</span>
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
                                  onClick={() => void onQuickClearFinancialItem(item.id)}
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
                                <p className="text-[11px] font-bold text-slate-500">
                                  {o.labName} · تحویل {formatJalaliDisplay(o.dueDateKey)}
                                </p>
                              </div>
                              <PalmerInline code={o.toothPalmer} className="text-[11px] shrink-0" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl bg-white border border-cyan-200/80 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-cyan-900 font-black text-xs">
                          <Stethoscope className="w-4 h-4 text-cyan-600" />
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
                                <p className="text-[11px] font-bold text-slate-500">
                                  {im.doctorName} · جراحی {formatJalaliDisplay(im.surgeryDateKey)}
                                </p>
                              </div>
                              <PalmerInline code={im.toothPalmer} className="text-[11px] shrink-0" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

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
                              <span className="text-[11px] font-bold text-indigo-700 shrink-0">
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

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <StepConfirmPopup
        open={Boolean(debtAlarmPopup)}
        title="هشدار: بیمار دارای بدهی پرداخت‌نشده است"
        description={
          debtAlarmPopup
            ? `نوبت برای «${debtAlarmPopup.patientName}» ثبت شد، اما این بیمار مبلغ ${formatToman(
                debtAlarmPopup.debtAmount
              )} بدهی تسویه‌نشده دارد.`
            : undefined
        }
        tone="destructive"
        details={
          debtAlarmPopup
            ? [
                { label: 'بیمار', value: debtAlarmPopup.patientName },
                {
                  label: 'نوبت امروز',
                  value: `ساعت ${toPersianDigits(debtAlarmPopup.time)} · ${debtAlarmPopup.unitName}`,
                },
                { label: 'مبلغ بدهی پرداخت‌نشده', value: formatToman(debtAlarmPopup.debtAmount) },
              ]
            : []
        }
        actions={
          debtAlarmPopup
            ? [
                {
                  label: 'دریافت بدهی در صندوق',
                  tone: 'primary',
                  icon: <Wallet className="w-4 h-4" />,
                  onClick: () => {
                    sessionStorage.setItem(
                      'minadental_focus_patient_module',
                      JSON.stringify({
                        targetModule: 'finance',
                        autoOpenNew: true,
                        patientId: debtAlarmPopup.patientId,
                        patientName: debtAlarmPopup.patientName,
                        patientPhone: debtAlarmPopup.patientPhone,
                        remainingAmount: debtAlarmPopup.debtAmount,
                        treatmentTitle: debtAlarmPopup.reason,
                      })
                    );
                    setDebtAlarmPopup(null);
                    onNavigate('finance');
                  },
                },
                ...(debtAlarmPopup.patientPhone
                  ? [
                      {
                        label: 'ارسال پیامک یادآوری بدهی',
                        tone: 'neutral' as const,
                        icon: <MessageSquareText className="w-4 h-4" />,
                        onClick: () => {
                          setSmsTarget({
                            patientId: debtAlarmPopup.patientId,
                            patientName: debtAlarmPopup.patientName,
                            patientPhone: debtAlarmPopup.patientPhone,
                            preferredContext: 'debt',
                          });
                          setDebtAlarmPopup(null);
                        },
                      },
                    ]
                  : []),
              ]
            : []
        }
        dismissLabel="ثبت شد، متوجه شدم"
        onClose={() => setDebtAlarmPopup(null)}
      />
    </>
  );
};
