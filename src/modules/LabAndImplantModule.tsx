import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Clock,
  Copy,
  Edit3,
  FlaskConical,
  Lock,
  MessageSquareText,
  Phone,
  Plus,
  Power,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { ImplantStage3DIcon } from '../components/Clinical3DIcons';
import { DentalShadePicker } from '../components/DentalShadePicker';
import { DoctorLockField } from '../components/DoctorLockField';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { CallerBookPrefill } from '../components/IncomingCallModal';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { useClinic } from '../context/ClinicContext';
import {
  computeImplantTimelineDates,
  IMPLANT_ABUTMENT_OPTIONS,
  IMPLANT_ADJUNCT_PRESETS,
  IMPLANT_BRAND_PRESETS,
  IMPLANT_CROWN_MATERIALS,
  ImplantAdjunctPreset,
  OSSEOINTEGRATION_PROTOCOLS,
} from '../data/implantCatalog';
import {
  CUSTOM_OTHER_VALUE,
  FIXED_MATERIAL_OPTIONS,
  FIXED_WORK_OPTIONS,
  generateHandoverPin,
  generateLabTrackingCode,
  getShadeHex,
  inferPipelineId,
  LAB_PIPELINES,
  LabPipelineId,
  LabPipelineStep,
  MOBILE_MATERIAL_OPTIONS,
  MOBILE_WORK_OPTIONS,
  resolvePipelineForOrder,
  resolveSubStepIndex,
} from '../data/labCatalog';
import { MODULE_THEMES } from '../theme/moduleThemes';
import {
  ImplantCase,
  ImplantSessionPayment,
  ImplantStage,
  ImplantSurgeryItem,
  LabCatalogItem,
  LabOrder,
  LabStage,
  ModuleId,
  Patient,
} from '../types/clinic';
import {
  buildCourierSmsText,
  buildNativeSmsHref,
  getCurrentJalaliTimeStr,
} from '../utils/courierSms';
import { triggerHaptic } from '../utils/haptics';
import {
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
  ensureImplantSurgeryItems,
} from '../utils/implantShareCalc';
import {
  addDaysToJalaliKey,
  diffJalaliDays,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';

interface LabAndImplantModuleProps {
  mode: 'lab' | 'implant';
  onBack: () => void;
  onNavigate?: (mod: ModuleId) => void;
  onQuickBookAppointment?: (prefill: CallerBookPrefill) => void;
}

const LAB_STEPS: { id: LabStage; label: string; shortLabel: string; badgeCls: string }[] = [
  { id: 'impression', label: 'قالب‌گیری', shortLabel: 'قالب', badgeCls: 'bg-slate-100 text-slate-700' },
  { id: 'sent', label: 'ارسال‌شده', shortLabel: 'ارسال', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'try_in', label: 'پرو / ساخت', shortLabel: 'پرو', badgeCls: 'bg-sky-100 text-sky-700' },
  { id: 'received', label: 'دریافت‌شده', shortLabel: 'دریافت', badgeCls: 'bg-emerald-100 text-emerald-700' },
  { id: 'delivered', label: 'تحویل بیمار', shortLabel: 'تحویل', badgeCls: 'bg-violet-100 text-violet-700' },
];

const REMAKE_REASONS = [
  'عدم تطابق رنگ (Shade)',
  'لقی یا نشت مارجین',
  'بلندی اکلوژن / تماس',
  'عدم نشست فریم (Try-in)',
  'شکستگی یا لب‌پریدگی',
  'ایراد فرم / زیبایی دندان‌ها',
  'سایر (توضیح در یادداشت)',
];

const IMPLANT_STEPS: { id: ImplantStage; label: string; shortLabel: string; badgeCls: string }[] = [
  { id: 'planned', label: 'برنامه‌ریزی', shortLabel: 'طرح', badgeCls: 'bg-sky-100 text-sky-700' },
  { id: 'surgery', label: 'جراحی کاشت', shortLabel: 'جراحی', badgeCls: 'bg-cyan-100 text-cyan-800' },
  { id: 'osseointegration', label: 'استئواینتگریشن', shortLabel: 'جوش‌خوردن', badgeCls: 'bg-violet-100 text-violet-700' },
  { id: 'healing', label: 'بستن هیلینگ', shortLabel: 'هیلینگ', badgeCls: 'bg-indigo-100 text-indigo-700' },
  { id: 'impression', label: 'قالب‌گیری', shortLabel: 'قالب', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'lab', label: 'سفارش لابراتوار', shortLabel: 'لب', badgeCls: 'bg-pink-100 text-pink-700' },
  { id: 'delivered', label: 'تحویل روکش', shortLabel: 'روکش', badgeCls: 'bg-emerald-100 text-emerald-700' },
];

function shortToman(val: number): string {
  return `${toPersianDigits(Math.round(val).toLocaleString('en-US'))} ت`;
}

export const LabAndImplantModule: React.FC<LabAndImplantModuleProps> = ({
  mode,
  onBack,
  onNavigate,
  onQuickBookAppointment,
}) => {
  const {
    clinicName,
    activeStaff,
    patients,
    treatments,
    staff,
    labs,
    labOrders,
    implants,
    reminderPrefs,
    upsertLabOrder,
    deleteLabOrder,
    upsertTreatment,
    upsertFinancial,
    upsertMessage,
    upsertImplant,
    deleteImplant,
    updateClinicCatalogs,
    searchPatientsCloud,
    hasPermission,
    isAdminUser,
    defaultDoctorNameForStaff,
    strictAdminOnlyEdit,
  } = useClinic();

  const canManageLab = hasPermission('lab_manage');
  const canManageImplant = hasPermission('implant_manage');
  const canManageFinance = hasPermission('finance_manage');
  const canManageCurrent = mode === 'lab' ? canManageLab : canManageImplant;
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const activeLabs = useMemo(() => labs.filter((lb) => lb.active !== false), [labs]);

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'lab' ? 'all' : 'cases'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [expandedLabLedger, setExpandedLabLedger] = useState<Record<string, boolean>>({});
  const [expandedDoctorLab, setExpandedDoctorLab] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [labSheetOpen, setLabSheetOpen] = useState(false);
  const [editingLabOrderId, setEditingLabOrderId] = useState<string | undefined>(undefined);
  const [implantSheetOpen, setImplantSheetOpen] = useState(false);
  const [editingImplantId, setEditingImplantId] = useState<string | undefined>(undefined);

  // Per-Session Patient Payment Modal for Implant Cases
  const [sessionPayModalCase, setSessionPayModalCase] = useState<ImplantCase | null>(null);
  const [sessionPayStage, setSessionPayStage] = useState<ImplantStage>('surgery');
  const [sessionPayTitle, setSessionPayTitle] = useState('دریافتی جلسه جراحی ایمپلنت');
  const [sessionPayAmount, setSessionPayAmount] = useState(0);
  const [sessionPayDate, setSessionPayDate] = useState(today);
  const [sessionPayMethod, setSessionPayMethod] = useState<'pos' | 'card' | 'cash' | 'transfer'>('pos');
  const [sessionPayDoctor, setSessionPayDoctor] = useState(defaultDoctorNameForStaff);
  const [sessionPayNote, setSessionPayNote] = useState('');

  // Courier SMS Live Dispatch Banner (appears right after sending/dispatching to courier)
  const [courierSmsBanner, setCourierSmsBanner] = useState<{
    phone: string;
    courierName: string;
    labName: string;
    patientName: string;
    text: string;
    copied?: boolean;
  } | null>(null);

  // Two-Step Stage Transition Verification Sheet state
  const [stageMoveModal, setStageMoveModal] = useState<{
    order: LabOrder;
    targetSubIdx: number;
    targetStep: LabPipelineStep;
    handoverPin: string;
    checkedItems: boolean[];
    step1Confirmed: boolean;
    note: string;
    courierName: string;
    courierPhone: string;
    sendCourierSms: boolean;
  } | null>(null);

  // Remake (Return to Lab for Adjustment) 2-step modal state
  const [remakeOrder, setRemakeOrder] = useState<LabOrder | null>(null);
  const [remakeReasonInput, setRemakeReasonInput] = useState(REMAKE_REASONS[0]);
  const [remakeCustomNote, setRemakeCustomNote] = useState('');
  const [remakeNewDueDate, setRemakeNewDueDate] = useState(addDaysToJalaliKey(today, 3));
  const [remakeSendCourierSms, setRemakeSendCourierSms] = useState(true);
  const [remakeStep1Done, setRemakeStep1Done] = useState(false);

  // 5M-scale Live Patient Search inside Lab Sheet & Implant Sheet
  const [labPatientSearch, setLabPatientSearch] = useState('');
  const [labRemotePatients, setLabRemotePatients] = useState<Patient[]>([]);
  const [labPatientLookupBusy, setLabPatientLookupBusy] = useState(false);

  const [impPatientSearch, setImpPatientSearch] = useState('');
  const [impRemotePatients, setImpRemotePatients] = useState<Patient[]>([]);
  const [impPatientLookupBusy, setImpPatientLookupBusy] = useState(false);
  const [impPatientSnapshot, setImpPatientSnapshot] = useState<Patient | null>(patients[0] ?? null);

  // New / Edit Lab Order state (2-step verified form)
  const [labFormStep, setLabFormStep] = useState<1 | 2>(1);
  const [orderVerifyCheck1, setOrderVerifyCheck1] = useState(false);
  const [orderVerifyCheck2, setOrderVerifyCheck2] = useState(false);
  const [sendCourierSmsOnSave, setSendCourierSmsOnSave] = useState(true);
  const [pendingTrackingCode, setPendingTrackingCode] = useState('');
  const [pendingHandoverPin, setPendingHandoverPin] = useState('');

  const [labPatientId, setLabPatientId] = useState(patients[0]?.id ?? '');
  const [labPatientSnapshot, setLabPatientSnapshot] = useState<Patient | null>(patients[0] ?? null);
  const [labTooth, setLabTooth] = useState('LR 6');
  const [labDoctor, setLabDoctor] = useState(defaultDoctorNameForStaff);
  const [selectedLabName, setSelectedLabName] = useState(labs[0]?.name ?? '');
  const [labType, setLabType] = useState<'fixed' | 'mobile'>(labs[0]?.type ?? 'fixed');
  const [workTypeChoice, setWorkTypeChoice] = useState(FIXED_WORK_OPTIONS[0].label);
  const [customWorkType, setCustomWorkType] = useState('');
  const [materialChoice, setMaterialChoice] = useState(FIXED_WORK_OPTIONS[0].defaultMaterial);
  const [customMaterial, setCustomMaterial] = useState('');
  const [labPipelineId, setLabPipelineId] = useState<LabPipelineId>('fixed_standard');
  const [shade, setShade] = useState('A2');
  const [shadeSystem, setShadeSystem] = useState('VITA Classical');
  const [translucency, setTranslucency] = useState('طبیعی (Normal)');
  const [gumShade, setGumShade] = useState('');
  const [labUnitCount, setLabUnitCount] = useState(1);
  const [labInitialStage, setLabInitialStage] = useState<LabStage>('sent');
  const [sendDate, setSendDate] = useState(today);
  const [dueDate, setDueDate] = useState(addDaysToJalaliKey(today, 5));
  /** هزینه ساخت لابراتوار (تسویه مطب با لب و کسر در فرمول پزشک) */
  const [labCost, setLabCost] = useState(FIXED_WORK_OPTIONS[0].defaultUnitCost);
  /** تعرفه پروتز برای بیمار (دریافتی از بیمار — کاملاً مجزا از هزینه تسویه با لب) */
  const [labPatientCharge, setLabPatientCharge] = useState(
    FIXED_WORK_OPTIONS[0].defaultPatientUnitCharge
  );
  const [labRemDays, setLabRemDays] = useState(reminderPrefs.labDaysBefore);
  const [labCourierName, setLabCourierName] = useState('');
  const [labCourierPhone, setLabCourierPhone] = useState('');
  const [labLinkedTreatmentId, setLabLinkedTreatmentId] = useState('');
  const [syncLabCostToTreatment, setSyncLabCostToTreatment] = useState(true);
  const [labNotes, setLabNotes] = useState('');

  // New / Edit Lab Directory Item state (includes default courier + active/inactive + rename cascade)
  const [editingLabCatId, setEditingLabCatId] = useState<string | undefined>(undefined);
  const [newLabName, setNewLabName] = useState('');
  const [newLabType, setNewLabType] = useState<'fixed' | 'mobile'>('fixed');
  const [newLabPhone, setNewLabPhone] = useState('');
  const [newLabAddress, setNewLabAddress] = useState('');
  const [newLabTurnaround, setNewLabTurnaround] = useState(5);
  const [newLabCourierName, setNewLabCourierName] = useState('');
  const [newLabCourierPhone, setNewLabCourierPhone] = useState('');

  const resolvedWorkType =
    workTypeChoice === CUSTOM_OTHER_VALUE ? customWorkType.trim() : workTypeChoice.trim();
  const resolvedMaterial =
    materialChoice === CUSTOM_OTHER_VALUE ? customMaterial.trim() : materialChoice.trim();
  const currentWorkOptions = labType === 'fixed' ? FIXED_WORK_OPTIONS : MOBILE_WORK_OPTIONS;
  const currentMaterialOptions =
    labType === 'fixed' ? FIXED_MATERIAL_OPTIONS : MOBILE_MATERIAL_OPTIONS;
  const activeWorkMeta = currentWorkOptions.find((w) => w.label === workTypeChoice);
  const showGumShadePicker = labType === 'mobile' || Boolean(activeWorkMeta?.needsGumShade);
  const formPipeline = LAB_PIPELINES[labPipelineId] ?? LAB_PIPELINES.fixed_standard;

  // New / Edit Implant state (Full Multi-Doctor + Owner Fixture Cost + Adjunct Surgeries + 3/4-Month Timeline)
  const [impPatientId, setImpPatientId] = useState(patients[0]?.id ?? '');
  const [impTooth, setImpTooth] = useState('UR 4');
  const [impDoctor, setImpDoctor] = useState(defaultDoctorNameForStaff);
  const [impAllowMultiDoctorStages, setImpAllowMultiDoctorStages] = useState(false);
  const [impBrandChoice, setImpBrandChoice] = useState(IMPLANT_BRAND_PRESETS[5].brand);
  const [impCustomBrand, setImpCustomBrand] = useState('');
  const [impSize, setImpSize] = useState('4.0 × 10 mm');
  const [impAbutmentType, setImpAbutmentType] = useState(IMPLANT_ABUTMENT_OPTIONS[0]);
  const [impCrownMaterial, setImpCrownMaterial] = useState(IMPLANT_CROWN_MATERIALS[0]);
  const [impCrownShade, setImpCrownShade] = useState('A2');
  const [impLabName, setImpLabName] = useState(labs[0]?.name ?? 'لابراتوار تخصصی ایمپلنت نوین');
  const [impProtocolId, setImpProtocolId] = useState('osseo-3m-mandible');
  const [impOsseoMonths, setImpOsseoMonths] = useState(3);
  const [impStage, setImpStage] = useState<ImplantStage>('surgery');
  const [impFixtureOwnerCost, setImpFixtureOwnerCost] = useState(3500000);
  const [impLabCost, setImpLabCost] = useState(3200000);
  const [impTotalCost, setImpTotalCost] = useState(23000000);
  const [impPaidAmount, setImpPaidAmount] = useState(0);
  const [surgeryDate, setSurgeryDate] = useState(today);
  const [healingDate, setHealingDate] = useState(addDaysToJalaliKey(today, 90));
  const [impressionDate, setImpressionDate] = useState(addDaysToJalaliKey(today, 104));
  const [labOrderDate, setLabOrderDate] = useState(addDaysToJalaliKey(today, 106));
  const [deliveryDate, setDeliveryDate] = useState(addDaysToJalaliKey(today, 114));
  const [impRemDays, setImpRemDays] = useState(reminderPrefs.implantDaysBefore);
  const [impStageDoctors, setImpStageDoctors] = useState<Partial<Record<ImplantStage, string>>>({});
  const [impSurgeryItems, setImpSurgeryItems] = useState<ImplantSurgeryItem[]>([]);
  const [impSessionPayments, setImpSessionPayments] = useState<ImplantSessionPayment[]>([]);
  const [impNotes, setImpNotes] = useState('');

  const resolvedImpBrand =
    impBrandChoice === CUSTOM_OTHER_VALUE ? impCustomBrand.trim() : impBrandChoice.trim();

  React.useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_module');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        patientName?: string;
        targetModule?: string;
      };
      if (!payload.targetModule || payload.targetModule === mode) {
        sessionStorage.removeItem('minadental_focus_patient_module');
        if (payload.patientName) setSearchQuery(payload.patientName);
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode]);

  // Debounced server-backed patient search inside Lab order sheet (5M-patient ready)
  React.useEffect(() => {
    const q = labPatientSearch.trim();
    if (!labSheetOpen || q.length < 2) {
      setLabRemotePatients([]);
      setLabPatientLookupBusy(false);
      return;
    }
    let cancelled = false;
    setLabPatientLookupBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchPatientsCloud(q);
        if (!cancelled) setLabRemotePatients(res);
      } catch {
        if (!cancelled) setLabRemotePatients([]);
      } finally {
        if (!cancelled) setLabPatientLookupBusy(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [labPatientSearch, labSheetOpen, searchPatientsCloud]);

  // Debounced server-backed patient search inside Implant sheet (5M-patient ready)
  React.useEffect(() => {
    const q = impPatientSearch.trim();
    if (!implantSheetOpen || q.length < 2) {
      setImpRemotePatients([]);
      setImpPatientLookupBusy(false);
      return;
    }
    let cancelled = false;
    setImpPatientLookupBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchPatientsCloud(q);
        if (!cancelled) setImpRemotePatients(res);
      } catch {
        if (!cancelled) setImpRemotePatients([]);
      } finally {
        if (!cancelled) setImpPatientLookupBusy(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [impPatientSearch, implantSheetOpen, searchPatientsCloud]);

  const isLabOrderOverdue = (l: LabOrder) =>
    l.stage !== 'delivered' && l.stage !== 'received' && Boolean(l.dueDateKey) && diffJalaliDays(today, l.dueDateKey) < 0;

  const overdueLabsCount = useMemo(
    () => labOrders.filter((l) => isLabOrderOverdue(l)).length,
    [labOrders, today]
  );

  const unpaidLabsCount = useMemo(
    () => labOrders.filter((l) => l.cost > 0 && l.paymentStatus !== 'paid').length,
    [labOrders]
  );

  const perDoctorLabLedger = useMemo(
    () => computePerDoctorLabLedger(labOrders, implants, treatments, staff),
    [labOrders, implants, treatments, staff]
  );

  const labAccountingSummary = useMemo(() => {
    const byLab = new Map<
      string,
      {
        labName: string;
        labInfo?: LabCatalogItem;
        orders: LabOrder[];
        activeCount: number;
        overdueCount: number;
        remakeCount: number;
        totalCost: number;
        totalPatientCharge: number;
        paidCost: number;
        unpaidCost: number;
        unpaidOrders: LabOrder[];
      }
    >();

    // Ensure every registered lab appears in ledger
    labs.forEach((lb) => {
      byLab.set(lb.name, {
        labName: lb.name,
        labInfo: lb,
        orders: [],
        activeCount: 0,
        overdueCount: 0,
        remakeCount: 0,
        totalCost: 0,
        totalPatientCharge: 0,
        paidCost: 0,
        unpaidCost: 0,
        unpaidOrders: [],
      });
    });

    labOrders.forEach((o) => {
      const key = o.labName || 'لابراتوار نامشخص';
      if (!byLab.has(key)) {
        byLab.set(key, {
          labName: key,
          labInfo: labs.find((x) => x.name === key),
          orders: [],
          activeCount: 0,
          overdueCount: 0,
          remakeCount: 0,
          totalCost: 0,
          totalPatientCharge: 0,
          paidCost: 0,
          unpaidCost: 0,
          unpaidOrders: [],
        });
      }
      const entry = byLab.get(key)!;
      entry.orders.push(o);
      if (o.stage !== 'delivered') entry.activeCount += 1;
      if (isLabOrderOverdue(o)) entry.overdueCount += 1;
      if (o.remakeCount && o.remakeCount > 0) entry.remakeCount += o.remakeCount;
      entry.totalCost += o.cost;
      entry.totalPatientCharge += o.patientCharge ?? 0;
      if (o.paymentStatus === 'paid') {
        entry.paidCost += o.cost;
      } else if (o.cost > 0) {
        entry.unpaidCost += o.cost;
        entry.unpaidOrders.push(o);
      }
    });

    const partners = Array.from(byLab.values()).sort(
      (a, b) => b.unpaidCost - a.unpaidCost || b.activeCount - a.activeCount
    );
    const totalAll = partners.reduce((s, p) => s + p.totalCost, 0);
    const totalPatientChargeAll = partners.reduce((s, p) => s + p.totalPatientCharge, 0);
    const totalPaid = partners.reduce((s, p) => s + p.paidCost, 0);
    const totalUnpaid = partners.reduce((s, p) => s + p.unpaidCost, 0);
    return { partners, totalAll, totalPatientChargeAll, totalPaid, totalUnpaid };
  }, [labOrders, labs, today]);

  const totalImplantSessionPaymentsCount = useMemo(
    () => implants.reduce((s, im) => s + (im.sessionPayments?.length || 0), 0),
    [implants]
  );

  const chips: ModuleChip[] =
    mode === 'lab'
      ? [
          { id: 'all', label: 'همه', count: labOrders.length },
          { id: 'overdue', label: 'تاخیردار', count: overdueLabsCount },
          {
            id: 'sent',
            label: 'ارسال‌شده',
            count: labOrders.filter((l) => l.stage === 'sent' || l.stage === 'impression').length,
          },
          {
            id: 'try_in',
            label: 'پرو / ساخت',
            count: labOrders.filter((l) => l.stage === 'try_in').length,
          },
          {
            id: 'received',
            label: 'دریافت‌شده',
            count: labOrders.filter((l) => l.stage === 'received').length,
          },
          {
            id: 'delivered',
            label: 'تحویل بیمار',
            count: labOrders.filter((l) => l.stage === 'delivered').length,
          },
          { id: 'doctor_lab', label: 'لب به تفکیک پزشک', count: perDoctorLabLedger.length },
          { id: 'accounting', label: 'حساب لابراتوار', count: unpaidLabsCount },
          { id: 'labs_dir', label: 'لابراتوارها', count: labs.length },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [
          { id: 'cases', label: 'پرونده‌ها', count: implants.length },
          {
            id: 'schedule',
            label: 'زمان‌بندی ۳ و ۴ ماهه',
            count: implants.filter((i) => i.stage !== 'delivered').length,
          },
          {
            id: 'payments',
            label: 'دریافتی جلسات',
            count: totalImplantSessionPaymentsCount,
          },
          {
            id: 'shares',
            label: 'کارکرد و سهم ایمپلنت',
            count: implants.length,
          },
          { id: 'settings', label: 'تنظیمات' },
        ];

  const filteredLabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return labOrders.filter((l) => {
      if (activeChip === 'overdue' && !isLabOrderOverdue(l)) return false;
      if (activeChip === 'sent' && l.stage !== 'sent' && l.stage !== 'impression') return false;
      if (activeChip === 'try_in' && l.stage !== 'try_in') return false;
      if (activeChip === 'received' && l.stage !== 'received') return false;
      if (activeChip === 'delivered' && l.stage !== 'delivered') return false;
      if (!q) return true;
      return (
        l.patientName.toLowerCase().includes(q) ||
        l.labName.toLowerCase().includes(q) ||
        l.workType.toLowerCase().includes(q) ||
        l.toothPalmer.toLowerCase().includes(q) ||
        l.doctorName.toLowerCase().includes(q)
      );
    });
  }, [labOrders, activeChip, searchQuery, today]);

  const filteredImplants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return implants;
    return implants.filter(
      (i) =>
        i.patientName.toLowerCase().includes(q) ||
        i.brand.toLowerCase().includes(q) ||
        i.toothPalmer.toLowerCase().includes(q) ||
        i.doctorName.toLowerCase().includes(q)
    );
  }, [implants, searchQuery]);

  const resolveCourierForLab = (labName: string, fallbackName?: string, fallbackPhone?: string) => {
    const partner = labs.find((x) => x.name === labName);
    return {
      name: (fallbackName || partner?.defaultCourierName || `پیک ${labName}`).trim(),
      phone: (fallbackPhone || partner?.defaultCourierPhone || partner?.phone || '').trim(),
    };
  };

  const dispatchCourierSms = async (
    order: LabOrder,
    opts?: {
      handoverCode?: string;
      isRemake?: boolean;
      remakeReason?: string;
      courierName?: string;
      courierPhone?: string;
    }
  ) => {
    const resolved = resolveCourierForLab(
      order.labName,
      opts?.courierName ?? order.courierName,
      opts?.courierPhone ?? order.courierPhone
    );
    const pat = patients.find((p) => p.id === order.patientId);
    const smsText = buildCourierSmsText({
      clinicName: reminderPrefs.letterhead?.clinicTitle || clinicName,
      clinicPhone: reminderPrefs.letterhead?.phone,
      labName: order.labName,
      patientName: order.patientName,
      fileNumber: pat?.fileNumber,
      workType: order.workType,
      material: order.material,
      toothPalmer: order.toothPalmer,
      shade: order.shade,
      gumShade: order.gumShade,
      unitCount: order.unitCount,
      trackingCode: order.trackingCode || `MD-${order.id.slice(-4).toUpperCase()}`,
      handoverCode: opts?.handoverCode,
      dueDateKey: order.dueDateKey,
      isRemake: opts?.isRemake,
      remakeReason: opts?.remakeReason,
      courierName: resolved.name,
    });

    try {
      await upsertMessage(
        {
          targetName: `${resolved.name} (${order.labName})`,
          targetPhone: resolved.phone || 'ثبت‌نشده',
          category: 'sms',
          title: opts?.isRemake
            ? `پیامک پیک لابراتوار (برگشت اصلاح) — ${order.patientName}`
            : `پیامک پیک لابراتوار — ${order.patientName}`,
          body: smsText,
          sentDateKey: today,
          sentTime: getCurrentJalaliTimeStr(),
          senderName: activeStaff.name,
          priority: opts?.isRemake ? 'urgent' : 'important',
          read: true,
          status: 'sent',
        },
        { skipConfirmation: true }
      );
    } catch {
      // non-blocking message log
    }

    setCourierSmsBanner({
      phone: resolved.phone,
      courierName: resolved.name,
      labName: order.labName,
      patientName: order.patientName,
      text: smsText,
      copied: false,
    });
  };

  const handleSwitchLabCategory = (nextType: 'fixed' | 'mobile') => {
    triggerHaptic('selection');
    setLabType(nextType);
    const matchingLab =
      activeLabs.find((x) => x.type === nextType) ?? activeLabs[0] ?? labs[0];
    if (matchingLab) {
      setSelectedLabName(matchingLab.name);
      if (matchingLab.defaultCourierName) setLabCourierName(matchingLab.defaultCourierName);
      if (matchingLab.defaultCourierPhone) setLabCourierPhone(matchingLab.defaultCourierPhone);
    }
    const opts = nextType === 'fixed' ? FIXED_WORK_OPTIONS : MOBILE_WORK_OPTIONS;
    const first = opts[0];
    setWorkTypeChoice(first.label);
    setCustomWorkType('');
    setMaterialChoice(first.defaultMaterial);
    setCustomMaterial('');
    setLabPipelineId(first.pipelineId);
    setLabCost(first.defaultUnitCost * Math.max(1, labUnitCount));
    setLabPatientCharge(first.defaultPatientUnitCharge * Math.max(1, labUnitCount));
    const days = matchingLab?.defaultTurnaroundDays || first.defaultDays;
    setDueDate(addDaysToJalaliKey(sendDate, days));
    if (nextType === 'mobile' && !gumShade) {
      setGumShade('لثه رگه‌دار');
    } else if (nextType === 'fixed' && !first.needsGumShade) {
      setGumShade('');
    }
  };

  const handleSelectWorkOption = (val: string) => {
    setWorkTypeChoice(val);
    if (val === CUSTOM_OTHER_VALUE) {
      setLabPipelineId(labType === 'fixed' ? 'fixed_standard' : 'mobile_quick');
      return;
    }
    const opts = labType === 'fixed' ? FIXED_WORK_OPTIONS : MOBILE_WORK_OPTIONS;
    const matched = opts.find((o) => o.label === val);
    if (matched) {
      setMaterialChoice(matched.defaultMaterial);
      setCustomMaterial('');
      setLabPipelineId(matched.pipelineId);
      setLabCost(matched.defaultUnitCost * Math.max(1, labUnitCount));
      setLabPatientCharge(matched.defaultPatientUnitCharge * Math.max(1, labUnitCount));
      setDueDate(addDaysToJalaliKey(sendDate, matched.defaultDays));
      if (matched.needsGumShade && !gumShade) {
        setGumShade('لثه رگه‌دار');
      }
    }
  };

  const openNewLabOrderSheet = () => {
    const firstLab = activeLabs[0] ?? labs[0];
    const initType: 'fixed' | 'mobile' = firstLab?.type ?? 'fixed';
    const firstWork =
      initType === 'fixed' ? FIXED_WORK_OPTIONS[0] : MOBILE_WORK_OPTIONS[0];
    const defaultDays = firstLab?.defaultTurnaroundDays || firstWork.defaultDays;

    setEditingLabOrderId(undefined);
    setLabFormStep(1);
    setOrderVerifyCheck1(false);
    setOrderVerifyCheck2(false);
    setSendCourierSmsOnSave(true);
    setPendingTrackingCode(generateLabTrackingCode());
    setPendingHandoverPin(generateHandoverPin());

    setLabPatientId(patients[0]?.id ?? '');
    setLabPatientSnapshot(patients[0] ?? null);
    setLabPatientSearch('');
    setLabTooth('LR 6');
    setLabDoctor(defaultDoctorNameForStaff);
    setSelectedLabName(firstLab?.name ?? '');
    setLabType(initType);
    setWorkTypeChoice(firstWork.label);
    setCustomWorkType('');
    setMaterialChoice(firstWork.defaultMaterial);
    setCustomMaterial('');
    setLabPipelineId(firstWork.pipelineId);
    setShade('A2');
    setShadeSystem('VITA Classical');
    setTranslucency('طبیعی (Normal)');
    setGumShade(initType === 'mobile' ? 'لثه رگه‌دار' : '');
    setLabUnitCount(1);
    setLabInitialStage('sent');
    setSendDate(today);
    setDueDate(addDaysToJalaliKey(today, defaultDays));
    setLabCost(firstWork.defaultUnitCost);
    setLabPatientCharge(firstWork.defaultPatientUnitCharge);
    setLabRemDays(reminderPrefs.labDaysBefore);
    setLabCourierName(firstLab?.defaultCourierName ?? '');
    setLabCourierPhone(firstLab?.defaultCourierPhone ?? firstLab?.phone ?? '');
    setLabLinkedTreatmentId('');
    setSyncLabCostToTreatment(true);
    setLabNotes('');
    setLabSheetOpen(true);
  };

  const openEditLabOrderSheet = (l: LabOrder) => {
    const foundPat = patients.find((p) => p.id === l.patientId) ?? null;
    const workOpts = l.labType === 'fixed' ? FIXED_WORK_OPTIONS : MOBILE_WORK_OPTIONS;
    const matOpts = l.labType === 'fixed' ? FIXED_MATERIAL_OPTIONS : MOBILE_MATERIAL_OPTIONS;
    const matchedWork = workOpts.find((w) => w.label === l.workType);
    const isPresetWork = Boolean(matchedWork);
    const isPresetMat = matOpts.some((m) => m.label === l.material);

    setEditingLabOrderId(l.id);
    setLabFormStep(1);
    setOrderVerifyCheck1(false);
    setOrderVerifyCheck2(false);
    setSendCourierSmsOnSave(false);
    setPendingTrackingCode(l.trackingCode || generateLabTrackingCode());
    setPendingHandoverPin(generateHandoverPin());

    setLabPatientId(l.patientId);
    setLabPatientSnapshot(foundPat);
    setLabPatientSearch('');
    setLabTooth(l.toothPalmer);
    setLabDoctor(l.doctorName);
    setSelectedLabName(l.labName);
    setLabType(l.labType);
    setWorkTypeChoice(isPresetWork ? l.workType : CUSTOM_OTHER_VALUE);
    setCustomWorkType(isPresetWork ? '' : l.workType);
    setMaterialChoice(isPresetMat ? l.material || matOpts[0].label : l.material ? CUSTOM_OTHER_VALUE : matOpts[0].label);
    setCustomMaterial(isPresetMat ? '' : l.material || '');
    setLabPipelineId(resolvePipelineForOrder(l).id);
    setShade(l.shade || 'A2');
    setShadeSystem(l.shadeSystem || 'VITA Classical');
    setTranslucency(l.translucency || 'طبیعی (Normal)');
    setGumShade(l.gumShade || '');
    setLabUnitCount(l.unitCount ?? 1);
    setLabInitialStage(l.stage);
    setSendDate(l.sendDateKey);
    setDueDate(l.dueDateKey);
    setLabCost(l.cost);
    setLabPatientCharge(
      l.patientCharge ??
        (matchedWork ? matchedWork.defaultPatientUnitCharge * (l.unitCount ?? 1) : 0)
    );
    setLabRemDays(l.reminderDaysBefore);
    setLabCourierName(l.courierName ?? '');
    setLabCourierPhone(l.courierPhone ?? '');
    setLabLinkedTreatmentId(l.linkedTreatmentId ?? '');
    setSyncLabCostToTreatment(false);
    setLabNotes(l.notes);
    setLabSheetOpen(true);
  };

  const buildDefaultSurgeryItemsForBrand = (
    brandName: string,
    sizeStr: string,
    docName: string,
    sDate: string,
    hDate: string,
    iDate: string,
    fixtureOwnerCost: number,
    surgeryFee: number,
    crownFee: number,
    crownLabCost: number
  ): ImplantSurgeryItem[] => [
    {
      id: `srg-${Date.now()}-1`,
      presetId: 'adj-fixture-surgery',
      category: 'fixture_surgery',
      title: `جراحی کاشت فیکسچر (${brandName})`,
      brandOrSpec: `${sizeStr} — هزینه فیکسچر با مالک`,
      quantity: 1,
      unit: 'واحد',
      patientFee: surgeryFee,
      materialOwnerCost: fixtureOwnerCost,
      labCost: 0,
      doctorName: docName,
      dateKey: sDate,
      stageTag: 'surgery',
      done: true,
    },
    {
      id: `srg-${Date.now()}-2`,
      presetId: 'adj-healing-stage2',
      category: 'healing_stage',
      title: 'مرحله دوم جراحی و بستن هیلینگ اباتمنت (Healing)',
      brandOrSpec: 'Healing Abutment',
      quantity: 1,
      unit: 'واحد',
      patientFee: 1500000,
      materialOwnerCost: 450000,
      labCost: 0,
      doctorName: docName,
      dateKey: hDate,
      stageTag: 'healing',
      done: false,
    },
    {
      id: `srg-${Date.now()}-3`,
      presetId: 'adj-prosthetic-crown',
      category: 'prosthetic_stage',
      title: 'قالب‌گیری، اباتمنت و روکش ایمپلنت',
      brandOrSpec: 'روکش زیرکونیا ایمپلنت',
      quantity: 1,
      unit: 'واحد',
      patientFee: crownFee,
      materialOwnerCost: 850000,
      labCost: crownLabCost,
      doctorName: docName,
      dateKey: iDate,
      stageTag: 'impression',
      done: false,
    },
  ];

  const recalcImplantFormTotals = (items: ImplantSurgeryItem[]) => {
    const totalFee = items.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0);
    const fixtureItem = items.find((it) => it.category === 'fixture_surgery');
    const labSum = items.reduce((s, it) => s + Math.max(0, Number(it.labCost || 0)), 0);
    setImpTotalCost(totalFee);
    if (fixtureItem) setImpFixtureOwnerCost(fixtureItem.materialOwnerCost);
    setImpLabCost(labSum);
  };

  const openNewImplantSheet = () => {
    const defaultBrand = IMPLANT_BRAND_PRESETS[5]; // Osstem TS III
    const isUpperJaw = impTooth.startsWith('UR') || impTooth.startsWith('UL');
    const defaultProto = isUpperJaw
      ? OSSEOINTEGRATION_PROTOCOLS[1] // ۴ ماهه فک بالا
      : OSSEOINTEGRATION_PROTOCOLS[0]; // ۳ ماهه فک پایین
    const dates = computeImplantTimelineDates(today, defaultProto.id, addDaysToJalaliKey);
    const defaultItems = buildDefaultSurgeryItemsForBrand(
      defaultBrand.brand,
      defaultBrand.defaultSize,
      defaultDoctorNameForStaff,
      today,
      dates.healingDateKey,
      dates.impressionDateKey,
      defaultBrand.defaultFixtureOwnerCost,
      defaultBrand.defaultSurgeryPatientFee,
      defaultBrand.defaultCrownPatientFee,
      defaultBrand.defaultLabCost
    );

    setEditingImplantId(undefined);
    setImpPatientId(patients[0]?.id ?? '');
    setImpPatientSnapshot(patients[0] ?? null);
    setImpPatientSearch('');
    setImpTooth('UR 4');
    setImpDoctor(defaultDoctorNameForStaff);
    setImpAllowMultiDoctorStages(false);
    setImpBrandChoice(defaultBrand.brand);
    setImpCustomBrand('');
    setImpSize(defaultBrand.defaultSize);
    setImpAbutmentType(IMPLANT_ABUTMENT_OPTIONS[0]);
    setImpCrownMaterial(IMPLANT_CROWN_MATERIALS[0]);
    setImpCrownShade('A2');
    setImpLabName(activeLabs[0]?.name ?? 'لابراتوار تخصصی ایمپلنت نوین');
    setImpProtocolId(defaultProto.id);
    setImpOsseoMonths(defaultProto.months);
    setImpStage('surgery');
    setSurgeryDate(today);
    setHealingDate(dates.healingDateKey);
    setImpressionDate(dates.impressionDateKey);
    setLabOrderDate(dates.labOrderDateKey);
    setDeliveryDate(dates.deliveryDateKey);
    setImpRemDays(reminderPrefs.implantDaysBefore);
    setImpStageDoctors({
      planned: defaultDoctorNameForStaff,
      surgery: defaultDoctorNameForStaff,
      osseointegration: defaultDoctorNameForStaff,
      healing: defaultDoctorNameForStaff,
      impression: defaultDoctorNameForStaff,
      lab: defaultDoctorNameForStaff,
      delivered: defaultDoctorNameForStaff,
    });
    setImpSurgeryItems(defaultItems);
    recalcImplantFormTotals(defaultItems);
    setImpPaidAmount(0);
    setImpSessionPayments([]);
    setImpNotes('');
    setImplantSheetOpen(true);
  };

  const openEditImplantSheet = (im: ImplantCase) => {
    const foundPat = patients.find((p) => p.id === im.patientId) ?? null;
    const isPresetBrand = IMPLANT_BRAND_PRESETS.some((b) => b.brand === im.brand);
    const items = ensureImplantSurgeryItems(im);
    const hasDiffDoctors =
      items.some((it) => it.doctorName !== im.doctorName) ||
      Object.values(im.stageDoctors || {}).some((d) => d && d !== im.doctorName);

    setEditingImplantId(im.id);
    setImpPatientId(im.patientId);
    setImpPatientSnapshot(foundPat);
    setImpPatientSearch('');
    setImpTooth(im.toothPalmer);
    setImpDoctor(im.doctorName);
    setImpAllowMultiDoctorStages(hasDiffDoctors);
    setImpBrandChoice(isPresetBrand ? im.brand : CUSTOM_OTHER_VALUE);
    setImpCustomBrand(isPresetBrand ? '' : im.brand);
    setImpSize(im.implantSize || '4.0 × 10 mm');
    setImpAbutmentType(im.abutmentType || IMPLANT_ABUTMENT_OPTIONS[0]);
    setImpCrownMaterial(im.crownMaterial || IMPLANT_CROWN_MATERIALS[0]);
    setImpCrownShade(im.crownShade || 'A2');
    setImpLabName(im.labName || activeLabs[0]?.name || 'لابراتوار تخصصی ایمپلنت نوین');
    setImpProtocolId(im.protocolId || (im.osseoMonths === 4 ? 'osseo-4m-maxilla' : 'osseo-3m-mandible'));
    setImpOsseoMonths(im.osseoMonths || 3);
    setImpStage(im.stage);
    setSurgeryDate(im.surgeryDateKey);
    setHealingDate(im.healingDateKey);
    setImpressionDate(im.impressionDateKey);
    setLabOrderDate(im.labOrderDateKey);
    setDeliveryDate(im.deliveryDateKey);
    setImpRemDays(im.reminderDaysBefore);
    setImpStageDoctors(
      im.stageDoctors || {
        planned: im.doctorName,
        surgery: im.doctorName,
        osseointegration: im.doctorName,
        healing: im.doctorName,
        impression: im.doctorName,
        lab: im.doctorName,
        delivered: im.doctorName,
      }
    );
    setImpSurgeryItems(items);
    setImpFixtureOwnerCost(im.fixtureCost ?? 3500000);
    setImpLabCost(im.labCost ?? 3200000);
    setImpTotalCost(im.totalCost ?? items.reduce((s, x) => s + x.patientFee, 0));
    setImpPaidAmount(im.paidAmount ?? 0);
    setImpSessionPayments(im.sessionPayments ?? []);
    setImpNotes(im.notes);
    setImplantSheetOpen(true);
  };

  const handleSelectImplantBrandPreset = (presetBrand: string) => {
    setImpBrandChoice(presetBrand);
    if (presetBrand === CUSTOM_OTHER_VALUE) return;
    const found = IMPLANT_BRAND_PRESETS.find((b) => b.brand === presetBrand);
    if (!found) return;
    setImpSize(found.defaultSize);
    setImpFixtureOwnerCost(found.defaultFixtureOwnerCost);
    setImpLabCost(found.defaultLabCost);

    const nextItems = impSurgeryItems.map((it) => {
      if (it.category === 'fixture_surgery') {
        return {
          ...it,
          title: `جراحی کاشت فیکسچر (${found.brand})`,
          brandOrSpec: `${found.defaultSize} — هزینه فیکسچر با مالک`,
          patientFee: found.defaultSurgeryPatientFee,
          materialOwnerCost: found.defaultFixtureOwnerCost,
        };
      }
      if (it.category === 'prosthetic_stage') {
        return {
          ...it,
          patientFee: found.defaultCrownPatientFee,
          labCost: found.defaultLabCost,
        };
      }
      return it;
    });
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
  };

  const handleSelectOsseoProtocol = (protoId: string, baseSurgeryDate = surgeryDate) => {
    const proto =
      OSSEOINTEGRATION_PROTOCOLS.find((p) => p.id === protoId) ?? OSSEOINTEGRATION_PROTOCOLS[0];
    setImpProtocolId(proto.id);
    setImpOsseoMonths(proto.months);
    const dates = computeImplantTimelineDates(baseSurgeryDate, proto.id, addDaysToJalaliKey);
    setHealingDate(dates.healingDateKey);
    setImpressionDate(dates.impressionDateKey);
    setLabOrderDate(dates.labOrderDateKey);
    setDeliveryDate(dates.deliveryDateKey);
  };

  const handleAddAdjunctSurgeryItem = (preset: ImplantAdjunctPreset) => {
    triggerHaptic('selection');
    const stageDoctor = impStageDoctors[preset.stageTag] || impDoctor || defaultDoctorNameForStaff;
    const stageDate =
      preset.stageTag === 'healing'
        ? healingDate
        : preset.stageTag === 'impression' || preset.stageTag === 'lab'
        ? impressionDate
        : surgeryDate;

    const newItem: ImplantSurgeryItem = {
      id: `srg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      presetId: preset.id,
      category: preset.category,
      title: preset.title,
      brandOrSpec: preset.defaultSpec,
      quantity: 1,
      unit: preset.unit,
      patientFee: preset.defaultPatientFee,
      materialOwnerCost: preset.defaultMaterialOwnerCost,
      labCost: preset.category === 'prosthetic_stage' ? impLabCost || 3200000 : 0,
      doctorName: stageDoctor,
      dateKey: stageDate,
      stageTag: preset.stageTag,
      done: preset.stageTag === 'surgery',
    };
    const next = [...impSurgeryItems, newItem];
    setImpSurgeryItems(next);
    recalcImplantFormTotals(next);

    // If Sinus Lift or Block Graft added, suggest 6-month osseointegration protocol automatically
    if (
      (preset.category === 'sinus_lift' || preset.category === 'block_graft') &&
      impOsseoMonths < 4
    ) {
      handleSelectOsseoProtocol('osseo-6m-sinus-graft', surgeryDate);
    }
  };

  const handleUpdateSurgeryItem = (id: string, patch: Partial<ImplantSurgeryItem>) => {
    const next = impSurgeryItems.map((it) => (it.id === id ? { ...it, ...patch } : it));
    setImpSurgeryItems(next);
    recalcImplantFormTotals(next);
  };

  const handleRemoveSurgeryItem = (id: string) => {
    const next = impSurgeryItems.filter((it) => it.id !== id);
    setImpSurgeryItems(next);
    recalcImplantFormTotals(next);
  };

  const openSessionPaymentModal = (im: ImplantCase, defaultStage?: ImplantStage) => {
    const stageToUse = defaultStage || im.stage;
    const stageLabel =
      IMPLANT_STEPS.find((s) => s.id === stageToUse)?.label || 'جراحی ایمپلنت';
    const stageDoc = im.stageDoctors?.[stageToUse] || im.doctorName;
    const econ = computeImplantCaseEconomics(im, staff);
    const stageItemsFee = econ.itemRows
      .filter((r) => r.stageTag === stageToUse)
      .reduce((s, r) => s + r.patientFee, 0);
    const suggestedAmount =
      stageItemsFee > 0 && stageItemsFee <= econ.remainingPatientBalance
        ? stageItemsFee
        : econ.remainingPatientBalance;

    setSessionPayModalCase(im);
    setSessionPayStage(stageToUse);
    setSessionPayTitle(`دریافتی جلسه ${stageLabel} (${im.brand})`);
    setSessionPayAmount(suggestedAmount);
    setSessionPayDate(today);
    setSessionPayMethod('pos');
    setSessionPayDoctor(stageDoc);
    setSessionPayNote('');
  };

  const handleSaveImplantSessionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionPayModalCase || sessionPayAmount <= 0) return;

    let linkedFinId: string | undefined;
    if (canManageFinance) {
      try {
        const fin = await upsertFinancial(
          {
            patientId: sessionPayModalCase.patientId,
            patientName: sessionPayModalCase.patientName,
            doctorName: sessionPayDoctor || sessionPayModalCase.doctorName,
            toothPalmer: sessionPayModalCase.toothPalmer,
            kind: 'payment',
            title: `${sessionPayTitle} · دندان ${formatPalmerUnicode(sessionPayModalCase.toothPalmer)}`,
            amount: sessionPayAmount,
            dueDateKey: sessionPayDate,
            status: 'paid',
            paymentMethod: sessionPayMethod,
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes: sessionPayNote.trim() || `دریافتی مرحله‌ای پرونده ایمپلنت ${sessionPayModalCase.brand}`,
          },
          { skipConfirmation: true }
        );
        linkedFinId = fin.id;
      } catch {
        // non-blocking finance sync
      }
    }

    const newPayment: ImplantSessionPayment = {
      id: `pay-imp-${Date.now().toString(36)}`,
      stageTag: sessionPayStage,
      sessionTitle: sessionPayTitle.trim() || 'دریافتی جلسه ایمپلنت',
      amount: sessionPayAmount,
      dateKey: sessionPayDate,
      paymentMethod: sessionPayMethod,
      doctorName: sessionPayDoctor || sessionPayModalCase.doctorName,
      linkedFinancialId: linkedFinId,
      note: sessionPayNote.trim() || undefined,
    };

    const nextPayments = [...(sessionPayModalCase.sessionPayments || []), newPayment];
    const sumSessions = nextPayments.reduce((s, p) => s + p.amount, 0);
    const nextPaid = Math.max((sessionPayModalCase.paidAmount || 0) + sessionPayAmount, sumSessions);

    await upsertImplant({
      ...sessionPayModalCase,
      paidAmount: nextPaid,
      sessionPayments: nextPayments,
    });

    triggerHaptic('success');
    setFeedback(
      `دریافتی جلسه (${formatToman(sessionPayAmount)}) برای ${sessionPayModalCase.patientName} ثبت و در مالی همگام‌سازی شد.`
    );
    setSessionPayModalCase(null);
  };

  const handleLabFormNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    const p =
      patients.find((x) => x.id === labPatientId) ??
      labRemotePatients.find((x) => x.id === labPatientId) ??
      (labPatientSnapshot && labPatientSnapshot.id === labPatientId ? labPatientSnapshot : undefined);
    const prevOrder = editingLabOrderId ? labOrders.find((x) => x.id === editingLabOrderId) : undefined;
    const resolvedPatientId = p?.id ?? prevOrder?.patientId ?? '';

    if (
      !resolvedPatientId ||
      !selectedLabName.trim() ||
      !resolvedWorkType ||
      !resolvedMaterial ||
      !labTooth.trim() ||
      !labDoctor.trim()
    ) {
      setFeedback('لطفاً تمام موارد الزامی (بیمار، لابراتوار، نوع کار، جنس، دندان و پزشک) را تکمیل کنید.');
      return;
    }
    triggerHaptic('selection');
    setOrderVerifyCheck1(false);
    setOrderVerifyCheck2(false);
    setSendCourierSmsOnSave(!editingLabOrderId && labInitialStage === 'sent');
    setLabFormStep(2);
  };

  const handleFinalSaveLabOrder = async () => {
    if (!orderVerifyCheck1 || !orderVerifyCheck2) return;
    const p =
      patients.find((x) => x.id === labPatientId) ??
      labRemotePatients.find((x) => x.id === labPatientId) ??
      (labPatientSnapshot && labPatientSnapshot.id === labPatientId ? labPatientSnapshot : undefined);
    const prevOrder = editingLabOrderId ? labOrders.find((x) => x.id === editingLabOrderId) : undefined;
    const resolvedPatientName = p?.fullName ?? prevOrder?.patientName ?? '';
    const resolvedPatientId = p?.id ?? prevOrder?.patientId ?? '';

    const pipe = LAB_PIPELINES[labPipelineId] ?? LAB_PIPELINES.fixed_standard;
    const resolvedSubIdx = resolveSubStepIndex(
      pipe.steps,
      labInitialStage,
      prevOrder?.subStepIndex
    );
    const curStepObj = pipe.steps[resolvedSubIdx] ?? pipe.steps[0];
    const nowTime = getCurrentJalaliTimeStr();
    const willSendSms = sendCourierSmsOnSave && labInitialStage === 'sent';
    const trackCode = pendingTrackingCode || prevOrder?.trackingCode || generateLabTrackingCode();

    const nextHistory = [
      ...(prevOrder?.stageHistory ?? []),
      ...(!editingLabOrderId
        ? [
            {
              stage: labInitialStage,
              subStepLabel: curStepObj.label,
              dateKey: sendDate || today,
              time: nowTime,
              verifiedBy: activeStaff.name,
              handoverCode: pendingHandoverPin,
              courierSmsSent: willSendSms,
            },
          ]
        : []),
    ];

    const saved = await upsertLabOrder(
      {
        id: editingLabOrderId,
        patientId: resolvedPatientId,
        patientName: resolvedPatientName,
        toothPalmer: labTooth,
        doctorName: labDoctor,
        labName: selectedLabName.trim(),
        labType,
        workType: resolvedWorkType,
        material: resolvedMaterial,
        shade: shade.trim() || 'A2',
        shadeSystem,
        translucency,
        gumShade: showGumShadePicker ? gumShade || undefined : undefined,
        unitCount: Math.max(1, labUnitCount),
        pipelineId: labPipelineId,
        subStepIndex: resolvedSubIdx,
        trackingCode: trackCode,
        sendDateKey: sendDate,
        dueDateKey: dueDate,
        receivedDateKey:
          labInitialStage === 'received' || labInitialStage === 'delivered'
            ? prevOrder?.receivedDateKey || today
            : '',
        cost: labCost,
        patientCharge: labPatientCharge > 0 ? labPatientCharge : undefined,
        stage: labInitialStage,
        reminderDaysBefore: labRemDays,
        paymentStatus: prevOrder?.paymentStatus ?? 'unpaid',
        paidDateKey: prevOrder?.paidDateKey,
        linkedFinancialId: prevOrder?.linkedFinancialId,
        linkedTreatmentId: labLinkedTreatmentId || undefined,
        remakeCount: prevOrder?.remakeCount,
        remakeReason: prevOrder?.remakeReason,
        courierName: labCourierName.trim() || undefined,
        courierPhone: labCourierPhone.trim() || undefined,
        courierSmsSentAt: willSendSms
          ? `${formatJalaliDisplay(today)} ${nowTime}`
          : prevOrder?.courierSmsSentAt,
        courierSmsCount: willSendSms
          ? (prevOrder?.courierSmsCount ?? 0) + 1
          : prevOrder?.courierSmsCount,
        stageHistory: nextHistory,
        notes: labNotes.trim(),
      },
      { skipConfirmation: true }
    );

    if (syncLabCostToTreatment && labLinkedTreatmentId && labCost > 0) {
      const trt = treatments.find((t) => t.id === labLinkedTreatmentId);
      if (trt && trt.labCost !== labCost) {
        try {
          await upsertTreatment({ ...trt, labCost });
        } catch {
          // ignore if user declined secondary confirmation
        }
      }
    }

    if (willSendSms) {
      await dispatchCourierSms(saved, {
        handoverCode: pendingHandoverPin,
        courierName: labCourierName.trim() || undefined,
        courierPhone: labCourierPhone.trim() || undefined,
      });
    }

    triggerHaptic('success');
    setLabSheetOpen(false);
    setEditingLabOrderId(undefined);
    setLabFormStep(1);
    setLabNotes('');
    setFeedback(
      editingLabOrderId
        ? `سفارش لابراتوار ${saved.patientName} با تایید دو مرحله‌ای ویرایش شد.`
        : willSendSms
        ? `سفارش ${saved.patientName} (${trackCode}) ثبت شد و پیامک پیک لابراتوار آماده ارسال است.`
        : `سفارش لابراتوار ${saved.patientName} (${trackCode}) با تایید دو مرحله‌ای ثبت شد.`
    );
  };

  const openStageMoveVerification = (order: LabOrder, targetSubIdx: number) => {
    if (!canManageLab || !canEditExistingRecords) return;
    const pipe = resolvePipelineForOrder(order);
    const targetStep = pipe.steps[targetSubIdx];
    if (!targetStep) return;
    const courier = resolveCourierForLab(order.labName, order.courierName, order.courierPhone);
    triggerHaptic('selection');
    setStageMoveModal({
      order,
      targetSubIdx,
      targetStep,
      handoverPin: generateHandoverPin(),
      checkedItems: targetStep.checklist.map(() => false),
      step1Confirmed: false,
      note: '',
      courierName: courier.name,
      courierPhone: courier.phone,
      sendCourierSms: Boolean(targetStep.triggersCourierSms || targetStep.stage === 'sent'),
    });
  };

  const handleConfirmStageMove = async () => {
    if (!stageMoveModal || !stageMoveModal.step1Confirmed) return;
    const {
      order,
      targetSubIdx,
      targetStep,
      handoverPin,
      note,
      courierName,
      courierPhone,
      sendCourierSms,
    } = stageMoveModal;
    const nowTime = getCurrentJalaliTimeStr();
    const shouldSms = Boolean(sendCourierSms && (targetStep.triggersCourierSms || targetStep.stage === 'sent'));
    const nextHistory = [
      ...(order.stageHistory ?? []),
      {
        stage: targetStep.stage,
        subStepLabel: targetStep.label,
        dateKey: today,
        time: nowTime,
        verifiedBy: activeStaff.name,
        handoverCode: handoverPin,
        courierSmsSent: shouldSms,
        note: note.trim() || undefined,
      },
    ];

    const updated = await upsertLabOrder(
      {
        ...order,
        stage: targetStep.stage,
        subStepIndex: targetSubIdx,
        trackingCode: order.trackingCode || generateLabTrackingCode(),
        courierName: courierName.trim() || order.courierName,
        courierPhone: courierPhone.trim() || order.courierPhone,
        receivedDateKey:
          targetStep.stage === 'received' || targetStep.stage === 'delivered'
            ? order.receivedDateKey || today
            : order.receivedDateKey,
        courierSmsSentAt: shouldSms
          ? `${formatJalaliDisplay(today)} ${nowTime}`
          : order.courierSmsSentAt,
        courierSmsCount: shouldSms
          ? (order.courierSmsCount ?? 0) + 1
          : order.courierSmsCount,
        stageHistory: nextHistory,
      },
      { skipConfirmation: true }
    );

    if (shouldSms) {
      await dispatchCourierSms(updated, {
        handoverCode: handoverPin,
        courierName: courierName.trim(),
        courierPhone: courierPhone.trim(),
      });
    }

    triggerHaptic('success');
    setStageMoveModal(null);
    setFeedback(
      shouldSms
        ? `${updated.patientName} به مرحله «${targetStep.label}» منتقل شد و پیامک پیک ثبت گردید.`
        : `${updated.patientName}: مرحله «${targetStep.label}» با تایید دو مرحله‌ای ثبت شد.`
    );
  };

  const handleConfirmRemake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remakeOrder) return;
    if (!remakeStep1Done) {
      triggerHaptic('selection');
      setRemakeStep1Done(true);
      return;
    }
    const reasonText = remakeCustomNote.trim()
      ? `${remakeReasonInput} — ${remakeCustomNote.trim()}`
      : remakeReasonInput;
    const nextCount = (remakeOrder.remakeCount ?? 0) + 1;
    const pin = generateHandoverPin();
    const nowTime = getCurrentJalaliTimeStr();
    const pipe = resolvePipelineForOrder(remakeOrder);
    const sentSubIdx = Math.max(
      0,
      pipe.steps.findIndex((s) => s.stage === 'sent')
    );

    const nextHistory = [
      ...(remakeOrder.stageHistory ?? []),
      {
        stage: 'sent' as LabStage,
        subStepLabel: `برگشت اصلاح #${toPersianDigits(nextCount)}`,
        dateKey: today,
        time: nowTime,
        verifiedBy: activeStaff.name,
        handoverCode: pin,
        courierSmsSent: remakeSendCourierSms,
        isRemake: true,
        note: reasonText,
      },
    ];

    const updated = await upsertLabOrder(
      {
        ...remakeOrder,
        stage: 'sent',
        subStepIndex: sentSubIdx,
        dueDateKey: remakeNewDueDate,
        remakeCount: nextCount,
        remakeReason: reasonText,
        courierSmsSentAt: remakeSendCourierSms
          ? `${formatJalaliDisplay(today)} ${nowTime}`
          : remakeOrder.courierSmsSentAt,
        courierSmsCount: remakeSendCourierSms
          ? (remakeOrder.courierSmsCount ?? 0) + 1
          : remakeOrder.courierSmsCount,
        stageHistory: nextHistory,
        notes: remakeOrder.notes
          ? `${remakeOrder.notes}\nبرگشت اصلاح #${toPersianDigits(nextCount)} (${formatJalaliDisplay(today)}): ${reasonText}`
          : `برگشت اصلاح #${toPersianDigits(nextCount)} (${formatJalaliDisplay(today)}): ${reasonText}`,
      },
      { skipConfirmation: true }
    );

    if (remakeSendCourierSms) {
      await dispatchCourierSms(updated, {
        handoverCode: pin,
        isRemake: true,
        remakeReason: reasonText,
      });
    }

    triggerHaptic('warning');
    setFeedback(
      `سفارش ${remakeOrder.patientName} با تایید دو مرحله‌ای جهت اصلاح به ${remakeOrder.labName} برگشت داده شد.`
    );
    setRemakeOrder(null);
    setRemakeCustomNote('');
    setRemakeStep1Done(false);
  };

  const handleSettleLabOrder = async (order: LabOrder) => {
    if (order.paymentStatus === 'paid') return;
    let finId = order.linkedFinancialId;
    if (!finId && order.cost > 0 && canManageFinance) {
      const createdFin = await upsertFinancial(
        {
          patientId: order.patientId,
          patientName: `لابراتوار ${order.labName}`,
          doctorName: order.doctorName,
          toothPalmer: order.toothPalmer,
          kind: 'expense',
          title: `تسویه لابراتوار (${order.workType} · ${order.patientName})`,
          amount: order.cost,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: 'transfer',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: `تسویه مستقیم سفارش لابراتوار ${order.labName} برای بیمار ${order.patientName}`,
        },
        { skipConfirmation: true }
      );
      finId = createdFin.id;
    }
    await upsertLabOrder({
      ...order,
      paymentStatus: 'paid',
      paidDateKey: today,
      linkedFinancialId: finId,
    });
    triggerHaptic('success');
    setFeedback(`هزینه لابراتوار ${order.patientName} (${formatToman(order.cost)}) تسویه و در مالی ثبت شد.`);
  };

  const handleSettleAllForLabPartner = async (labName: string, unpaidOrders: LabOrder[]) => {
    if (unpaidOrders.length === 0) return;
    const totalAmount = unpaidOrders.reduce((s, o) => s + o.cost, 0);
    let finId: string | undefined;
    if (totalAmount > 0 && canManageFinance) {
      const createdFin = await upsertFinancial({
        patientId: '',
        patientName: `لابراتوار ${labName}`,
        doctorName: defaultDoctorNameForStaff,
        toothPalmer: 'مطب',
        kind: 'expense',
        title: `تسویه جمعی لابراتوار ${labName} (${toPersianDigits(unpaidOrders.length)} کار)`,
        amount: totalAmount,
        dueDateKey: today,
        status: 'paid',
        paymentMethod: 'transfer',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 0,
        notes: unpaidOrders.map((o) => `${o.patientName}: ${o.workType}`).join('، '),
      });
      finId = createdFin.id;
    }
    for (const o of unpaidOrders) {
      await upsertLabOrder(
        {
          ...o,
          paymentStatus: 'paid',
          paidDateKey: today,
          linkedFinancialId: finId ?? o.linkedFinancialId,
        },
        { skipConfirmation: true }
      );
    }
    triggerHaptic('success');
    setFeedback(`حساب لابراتوار «${labName}» (${formatToman(totalAmount)}) به صورت کامل تسویه شد.`);
  };

  const handleToggleLabActive = async (lb: LabCatalogItem) => {
    if (!canManageLab || !canEditExistingRecords) return;
    const nextActive = lb.active === false;
    const next = labs.map((x) => (x.id === lb.id ? { ...x, active: nextActive } : x));
    await updateClinicCatalogs({ labs: next });
    triggerHaptic('selection');
    setFeedback(
      nextActive
        ? `لابراتوار «${lb.name}» مجدداً فعال شد.`
        : `لابراتوار «${lb.name}» غیرفعال شد (سوابق و حسابداری حفظ می‌ماند).`
    );
  };

  const handleSaveLabDirectory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newLabName.trim();
    if (!trimmedName) return;
    if (editingLabCatId) {
      const oldLab = labs.find((x) => x.id === editingLabCatId);
      const oldName = oldLab?.name ?? '';
      const next = labs.map((x) =>
        x.id === editingLabCatId
          ? {
              ...x,
              name: trimmedName,
              type: newLabType,
              phone: newLabPhone.trim(),
              address: newLabAddress.trim(),
              defaultTurnaroundDays: Math.max(1, newLabTurnaround || 5),
              defaultCourierName: newLabCourierName.trim() || undefined,
              defaultCourierPhone: newLabCourierPhone.trim() || undefined,
            }
          : x
      );
      await updateClinicCatalogs({ labs: next });

      // Cascade rename across all existing LabOrder records so history & accounting never drift!
      let renamedOrdersCount = 0;
      if (oldName && oldName !== trimmedName) {
        const affected = labOrders.filter((o) => o.labName === oldName);
        for (const ord of affected) {
          await upsertLabOrder({ ...ord, labName: trimmedName }, { skipConfirmation: true });
          renamedOrdersCount += 1;
        }
      }

      setFeedback(
        renamedOrdersCount > 0
          ? `نام لابراتوار از «${oldName}» به «${trimmedName}» تغییر کرد و ${toPersianDigits(renamedOrdersCount)} سفارش همگام‌سازی شد.`
          : `مشخصات لابراتوار «${trimmedName}» ویرایش شد.`
      );
    } else {
      const item: LabCatalogItem = {
        id: `lab-${Date.now()}`,
        name: trimmedName,
        type: newLabType,
        phone: newLabPhone.trim(),
        address: newLabAddress.trim(),
        defaultTurnaroundDays: Math.max(1, newLabTurnaround || 5),
        active: true,
        defaultCourierName: newLabCourierName.trim() || undefined,
        defaultCourierPhone: newLabCourierPhone.trim() || undefined,
      };
      await updateClinicCatalogs({ labs: [...labs, item] });
      setFeedback(`لابراتوار «${item.name}» اضافه شد.`);
    }
    setEditingLabCatId(undefined);
    setNewLabName('');
    setNewLabPhone('');
    setNewLabAddress('');
    setNewLabTurnaround(5);
    setNewLabCourierName('');
    setNewLabCourierPhone('');
  };

  const handleSaveImplant = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === impPatientId);
    if (!p || !impTooth.trim() || !impBrand.trim() || !impDoctor.trim() || !surgeryDate) {
      setFeedback('لطفاً تمام موارد الزامی ایمپلنت (بیمار، دندان پالمر، برند، پزشک و تاریخ جراحی) را تکمیل کنید.');
      return;
    }
    await upsertImplant({
      id: editingImplantId,
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: impTooth,
      doctorName: impDoctor,
      brand: impBrand.trim(),
      implantSize: impSize.trim() || undefined,
      totalCost: impTotalCost || undefined,
      paidAmount: impPaidAmount || undefined,
      surgeryDateKey: surgeryDate,
      healingDateKey: healingDate,
      impressionDateKey: impressionDate,
      labOrderDateKey: labOrderDate,
      deliveryDateKey: deliveryDate,
      stage: impStage,
      reminderDaysBefore: impRemDays,
      notes: impNotes.trim(),
    });
    setImplantSheetOpen(false);
    setEditingImplantId(undefined);
    setImpNotes('');
    setFeedback(
      editingImplantId
        ? `ایمپلنت ${p.fullName} ویرایش شد.`
        : `ایمپلنت ${p.fullName} (${formatPalmerUnicode(impTooth)}) ثبت شد.`
    );
  };

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder={
        mode === 'lab' ? 'جستجو بیمار یا لابراتوار...' : 'جستجو بیمار یا برند ایمپلنت...'
      }
      onBack={onBack}
      headerAction={
        canManageCurrent ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              if (mode === 'lab') openNewLabOrderSheet();
              else openNewImplantSheet();
            }}
            className="w-10 h-10 rounded-full text-white flex items-center justify-center shadow-sm active:scale-95 transition"
            style={{ backgroundColor: theme.primaryHex }}
            aria-label={mode === 'lab' ? 'کار لابراتوار جدید' : 'ایمپلنت جدید'}
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline shrink-0">
            بستن
          </button>
        </div>
      )}

      {/* ==================== COURIER SMS DISPATCH BANNER (AUTO-READY ON SEND / REMAKE) ==================== */}
      {mode === 'lab' && courierSmsBanner && (
        <div className="mb-3 rounded-[20px] bg-gradient-to-l from-amber-50 via-white to-pink-50 border border-amber-300/90 p-3 shadow-sm space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 leading-tight">
                  پیامک فراخوان پیک لابراتوار آماده ارسال و در تاریخچه ثبت شد
                </p>
                <p className="text-[10.5px] font-bold text-slate-500 tabular-nums mt-0.5">
                  {courierSmsBanner.courierName} · {courierSmsBanner.labName}
                  {courierSmsBanner.phone ? ` · ${toPersianDigits(courierSmsBanner.phone)}` : ' · شماره پیک ثبت نشده'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCourierSmsBanner(null)}
              className="text-[11px] font-bold text-slate-400 hover:text-slate-700 shrink-0"
            >
              بستن
            </button>
          </div>

          <pre className="rounded-xl bg-white/90 border border-slate-200/80 p-2 text-[10.5px] font-bold text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
            {courierSmsBanner.text}
          </pre>

          <div className="flex flex-wrap items-center gap-1.5">
            {courierSmsBanner.phone && (
              <a
                href={buildNativeSmsHref(courierSmsBanner.phone, courierSmsBanner.text)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1.5 shadow-xs transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>ارسال مستقیم با پیامک گوشی (SMS)</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(courierSmsBanner.text);
                setCourierSmsBanner((prev) => (prev ? { ...prev, copied: true } : null));
                triggerHaptic('selection');
              }}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-black flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{courierSmsBanner.copied ? 'کپی شد ✓' : 'کپی متن پیامک'}</span>
            </button>
            {courierSmsBanner.phone && (
              <a
                href={`tel:${courierSmsBanner.phone}`}
                className="px-2.5 py-2 rounded-xl bg-amber-100 text-amber-900 text-[11px] font-black flex items-center gap-1"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>تماس با پیک</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* ==================== LAB ORDERS CARDS (COMPACT, ZERO-OVERLAP, REAL MULTI-STEP PIPELINE) ==================== */}
      {mode === 'lab' &&
        activeChip !== 'accounting' &&
        activeChip !== 'labs_dir' &&
        activeChip !== 'settings' && (
          <PaginatedCardList
            items={filteredLabs}
            pageSize={30}
            emptyState={
              <div className="rounded-[24px] bg-white/95 border border-slate-200/80 p-8 text-center text-xs font-bold text-slate-400">
                {activeChip === 'overdue'
                  ? 'هیچ کار لابراتوار تاخیرداری وجود ندارد.'
                  : 'سفارش لابراتواری در این بخش ثبت نشده است.'}
              </div>
            }
            renderItem={(l) => {
              const pipe = resolvePipelineForOrder(l);
              const curSubIdx = resolveSubStepIndex(pipe.steps, l.stage, l.subStepIndex);
              const curSubStep = pipe.steps[curSubIdx] ?? pipe.steps[0];
              const nextSubStep =
                curSubIdx < pipe.steps.length - 1 ? pipe.steps[curSubIdx + 1] : null;
              const stageMeta =
                LAB_STEPS.find((s) => s.id === l.stage) ?? LAB_STEPS[1];
              const isOpen = expanded[l.id] ?? false;
              const pat = patients.find((p) => p.id === l.patientId);
              const labPartner = labs.find((x) => x.name === l.labName);
              const daysLeft = l.dueDateKey ? diffJalaliDays(today, l.dueDateKey) : 0;
              const isOverdue = isLabOrderOverdue(l);
              const isPaid = l.paymentStatus === 'paid';
              const shadeHex = getShadeHex(l.shade);

              return (
                <div
                  key={l.id}
                  className={`rounded-[20px] bg-white/95 border shadow-[0_2px_10px_rgba(15,23,42,0.035)] overflow-hidden transition ${
                    isOverdue ? 'border-rose-300/90' : 'border-slate-200/80'
                  }`}
                >
                  {/* COMPACT COLLAPSED HEADER (Zero overlap, ultra-compact height) */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      triggerHaptic('selection');
                      setExpanded((p) => ({ ...p, [l.id]: !isOpen }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpanded((p) => ({ ...p, [l.id]: !isOpen }));
                      }
                    }}
                    className="px-3 py-2.5 space-y-1.5 cursor-pointer hover:bg-slate-50/50 transition"
                  >
                    {/* LINE 1: Icon | Full Name + Lab & Doctor | Overdue/SubStep Pill + Chevron */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <div
                          className={`w-9 h-9 rounded-[13px] flex items-center justify-center shrink-0 mt-0.5 ${
                            isOverdue
                              ? 'bg-rose-50 text-rose-600'
                              : l.stage === 'received'
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-pink-50 text-pink-600'
                          }`}
                        >
                          <FlaskConical className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                            {l.patientName}
                          </h3>
                          <p className="text-[10.5px] font-bold text-slate-400 leading-tight break-words mt-0.5">
                            {l.labName || 'لابراتوار نامشخص'} · {l.doctorName}
                            {l.trackingCode ? ` · ${l.trackingCode}` : pat?.fileNumber ? ` · ${toPersianDigits(pat.fileNumber)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isOverdue && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[9.5px] font-black whitespace-nowrap tabular-nums">
                            {toPersianDigits(Math.abs(daysLeft))} روز تاخیر
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black whitespace-nowrap ${stageMeta.badgeCls}`}
                        >
                          {curSubStep.shortLabel}
                        </span>
                        <span className="w-6.5 h-6.5 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* LINE 2: Work + Units + Palmer + Real Shade Dot + Remake | Cost (Paid/Unpaid) + Due Date */}
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-[11px] leading-tight">
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-600 font-bold min-w-0">
                        <span className="break-words">{l.workType}</span>
                        {l.unitCount && l.unitCount > 1 && (
                          <span className="px-1.5 py-0 rounded-md bg-pink-50 text-pink-700 text-[9.5px] font-black tabular-nums">
                            {toPersianDigits(l.unitCount)} واحد
                          </span>
                        )}
                        <PalmerBadge code={l.toothPalmer} accentHex="#EC4899" size="xs" />
                        <span className="inline-flex items-center gap-1 text-slate-500 dir-ltr">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: shadeHex }}
                          />
                          <span>{l.shade}</span>
                        </span>
                        {l.remakeCount && l.remakeCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-amber-700 text-[10px] font-black">
                            <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                            اصلاح ({toPersianDigits(l.remakeCount)})
                          </span>
                        )}
                      </div>
                      <div className="text-left tabular-nums shrink-0">
                        <span
                          className={`block font-black whitespace-nowrap ${
                            isPaid ? 'text-emerald-600' : 'text-pink-600'
                          }`}
                        >
                          {shortToman(l.cost)}
                          {isPaid ? ' ✓' : ''}
                        </span>
                        <span
                          className={`block text-[9.5px] font-bold whitespace-nowrap ${
                            isOverdue ? 'text-rose-600' : 'text-slate-400'
                          }`}
                        >
                          تحویل: {formatJalaliDisplay(l.dueDateKey)}
                        </span>
                      </div>
                    </div>

                    {/* SLIM DYNAMIC REAL PIPELINE BAR (Matches exact step count of this prosthesis type) */}
                    <div
                      className="grid gap-1 pt-0.5"
                      style={{ gridTemplateColumns: `repeat(${pipe.steps.length}, minmax(0, 1fr))` }}
                    >
                      {pipe.steps.map((st, idx) => (
                        <div
                          key={st.id}
                          className={`h-1 rounded-full transition ${
                            idx <= curSubIdx
                              ? isOverdue
                                ? 'bg-rose-500'
                                : 'bg-pink-500'
                              : 'bg-slate-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* EXPANDED CLINIC DRAWER: Real Smart Pipeline (2-Step Protected), Metadata, Courier SMS, History */}
                  {isOpen && (
                    <div className="px-3 pb-3 pt-2.5 border-t border-slate-100 bg-slate-50/60 space-y-2.5">
                      {/* Interactive Real Prosthetic Clinical Timeline (Every click opens 2-step anti-error sheet!) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-black text-slate-500">
                          <span>{pipe.title}</span>
                          <span className="text-pink-600 inline-flex items-center gap-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            تایید دو مرحله‌ای فعال
                          </span>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                          {pipe.steps.map((st, idx) => {
                            const isDone = idx < curSubIdx;
                            const isCurrent = idx === curSubIdx;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                disabled={!canManageLab || !canEditExistingRecords || isCurrent}
                                onClick={() => openStageMoveVerification(l, idx)}
                                className={`py-1.5 px-1 rounded-xl text-[10px] font-black text-center transition flex flex-col items-center justify-center gap-0.5 ${
                                  isCurrent
                                    ? 'bg-pink-600 text-white shadow-sm ring-2 ring-pink-200'
                                    : isDone
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-white text-slate-500 border border-slate-200/80 hover:border-pink-300 hover:text-pink-700'
                                }`}
                              >
                                <span className="tabular-nums text-[9px] opacity-80">
                                  {isDone ? '✓' : toPersianDigits(idx + 1)}
                                </span>
                                <span className="leading-tight">{st.shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Metadata Strip: Send Date, Material & Shade Details, Payment, Courier & SMS Status */}
                      <div className="rounded-xl bg-white border border-slate-200/70 px-2.5 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px]">
                        <div>
                          <span className="block text-slate-400 font-bold">تاریخ ارسال</span>
                          <span className="font-black text-slate-800 tabular-nums">
                            {formatJalaliDisplay(l.sendDateKey)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 font-bold">جنس / متریال</span>
                          <span className="font-black text-slate-800 break-words">
                            {l.material || '—'} ({l.labType === 'fixed' ? 'ثابت' : 'متحرک'})
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 font-bold">رنگ و شفافیت</span>
                          <span className="font-black text-slate-800 inline-flex items-center gap-1 flex-wrap">
                            <span
                              className="w-3 h-3 rounded-full border border-slate-300 inline-block"
                              style={{ backgroundColor: shadeHex }}
                            />
                            <span className="dir-ltr">{l.shade}</span>
                            {l.gumShade ? ` · ${l.gumShade}` : ''}
                            {l.translucency ? ` · ${l.translucency.split(' ')[0]}` : ''}
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 font-bold">وضعیت پیک / تسویه</span>
                          <span className={`block font-black ${isPaid ? 'text-emerald-600' : 'text-amber-700'}`}>
                            {isPaid ? 'تسویه‌شده ✓' : 'تسویه‌نشده'}
                          </span>
                          {l.courierSmsSentAt && (
                            <span className="block text-[9.5px] font-bold text-emerald-700 tabular-nums">
                              پیامک پیک: {l.courierSmsSentAt}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Round-Trip Stage & Remake History (With Staff + PIN + SMS Badges) */}
                      {l.stageHistory && l.stageHistory.length > 0 && (
                        <div className="rounded-xl bg-white border border-slate-200/70 px-2.5 py-2 space-y-1">
                          <span className="block text-[10px] font-black text-slate-500">
                            تاریخچه مستند رفت و برگشت (تاییدشده)
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {l.stageHistory.map((h, hIdx) => {
                              const stLabel =
                                h.subStepLabel ||
                                LAB_STEPS.find((s) => s.id === h.stage)?.shortLabel ||
                                h.stage;
                              return (
                                <span
                                  key={`${h.stage}-${h.dateKey}-${hIdx}`}
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold tabular-nums ${
                                    h.isRemake
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {h.isRemake ? '↩ ' : ''}
                                  {stLabel} ({formatJalaliDisplay(h.dateKey)}
                                  {h.time ? ` ${h.time}` : ''})
                                  {h.verifiedBy ? ` · ${h.verifiedBy}` : ''}
                                  {h.handoverCode ? ` · کد ${toPersianDigits(h.handoverCode)}` : ''}
                                  {h.courierSmsSent ? ' · 📩پیک' : ''}
                                  {h.note ? ` — ${h.note}` : ''}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {l.notes && (
                        <p className="rounded-xl bg-white border border-slate-200/70 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 whitespace-pre-line">
                          {l.notes}
                        </p>
                      )}

                      {/* Primary Clinic Action Buttons */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {nextSubStep && canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openStageMoveVerification(l, curSubIdx + 1)}
                            className="px-3 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-black flex items-center gap-1 shadow-xs transition"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>مرحله بعد: {nextSubStep.shortLabel}</span>
                          </button>
                        )}

                        {canManageLab && (
                          <button
                            type="button"
                            onClick={() => void dispatchCourierSms(l)}
                            className="px-2.5 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>پیامک پیک</span>
                          </button>
                        )}

                        {canManageLab && canEditExistingRecords && l.stage !== 'impression' && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setRemakeOrder(l);
                              setRemakeReasonInput(REMAKE_REASONS[0]);
                              setRemakeCustomNote('');
                              setRemakeNewDueDate(addDaysToJalaliKey(today, 3));
                              setRemakeSendCourierSms(true);
                              setRemakeStep1Done(false);
                            }}
                            className="px-2.5 py-2 rounded-xl bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>برگشت اصلاح</span>
                          </button>
                        )}

                        {!isPaid && l.cost > 0 && canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => void handleSettleLabOrder(l)}
                            className="px-2.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>تسویه لب</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            setSmsTarget({
                              patientId: l.patientId,
                              patientName: l.patientName,
                              patientPhone: pat?.phone || '',
                              fileNumber: pat?.fileNumber,
                              preferredContext: 'lab',
                              customTitle:
                                l.stage === 'received'
                                  ? 'اطلاع آماده شدن کار لابراتوار'
                                  : 'پیگیری کار لابراتوار بیمار',
                              customMessage:
                                l.stage === 'received'
                                  ? `${l.patientName} عزیز، ${l.workType} شما از لابراتوار آماده و در مطب دریافت شده است. لطفاً جهت هماهنگی نوبت تحویل با پذیرش کلینیک تماس بگیرید.`
                                  : `${l.patientName} عزیز، ${l.workType} شما در مرحله «${curSubStep.label}» است و موعد تحویل آن ${formatJalaliDisplay(l.dueDateKey)} می‌باشد.`,
                            });
                          }}
                          className="px-2.5 py-2 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 text-[11px] font-black flex items-center gap-1 transition"
                        >
                          <MessageSquareText className="w-3.5 h-3.5" />
                          <span>پیامک بیمار</span>
                        </button>

                        {onQuickBookAppointment && l.stage !== 'delivered' && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              onQuickBookAppointment({
                                patientId: l.patientId,
                                patientName: l.patientName,
                                patientPhone: pat?.phone || '',
                                notes: `تحویل ${l.workType} (${formatPalmerUnicode(l.toothPalmer)}) · ${l.labName}`,
                              });
                            }}
                            className="px-2.5 py-2 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>نوبت تحویل</span>
                          </button>
                        )}

                        {pat?.phone && (
                          <a
                            href={`tel:${pat.phone}`}
                            className="px-2.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>تماس بیمار</span>
                          </a>
                        )}

                        {labPartner?.phone && (
                          <a
                            href={`tel:${labPartner.phone}`}
                            className="px-2.5 py-2 rounded-xl bg-pink-50 text-pink-700 hover:bg-pink-100 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>تماس لب</span>
                          </a>
                        )}

                        {canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openEditLabOrderSheet(l)}
                            className="px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-black flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>ویرایش</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setPrintSlip({
                              kind: 'lab_order',
                              title: 'دستور کار رسمی لابراتوار',
                              slipNumber: l.trackingCode || `LB-${l.id.slice(-5).toUpperCase()}`,
                              dateKey: l.sendDateKey,
                              patientName: l.patientName,
                              patientPhone: pat?.phone,
                              fileNumber: pat?.fileNumber,
                              doctorName: l.doctorName,
                              rows: [
                                {
                                  label: 'لابراتوار',
                                  value: `${l.labName} (${l.labType === 'fixed' ? 'پروتز ثابت' : 'پروتز متحرک'})`,
                                  highlight: 'primary',
                                },
                                {
                                  label: 'نوع کار و تعداد',
                                  value: `${l.workType}${l.unitCount && l.unitCount > 1 ? ` (${toPersianDigits(l.unitCount)} واحد)` : ''}`,
                                },
                                { label: 'جنس / متریال', value: l.material || '—' },
                                {
                                  label: 'دندان (پالمر)',
                                  value: formatPalmerUnicode(l.toothPalmer),
                                  toothPalmer: l.toothPalmer,
                                },
                                {
                                  label: 'رنگ (Shade) و شفافیت',
                                  value: `${l.shade}${l.shadeSystem ? ` (${l.shadeSystem})` : ''}${l.translucency ? ` · ${l.translucency}` : ''}${l.gumShade ? ` · ${l.gumShade}` : ''}`,
                                },
                                { label: 'مرحله فعلی خط روند', value: curSubStep.label },
                                { label: 'تاریخ ارسال', value: formatJalaliDisplay(l.sendDateKey) },
                                { label: 'موعد تحویل', value: formatJalaliDisplay(l.dueDateKey) },
                                ...(l.courierName
                                  ? [{ label: 'پیک / تحویل‌گیرنده', value: `${l.courierName}${l.courierPhone ? ` (${l.courierPhone})` : ''}` }]
                                  : []),
                                ...(l.remakeCount
                                  ? [{ label: 'سابقه اصلاح', value: `${toPersianDigits(l.remakeCount)} بار — ${l.remakeReason || ''}` }]
                                  : []),
                              ],
                              totalAmount: l.cost,
                              notes: l.notes || undefined,
                            })
                          }
                          className="px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-black flex items-center gap-1 hover:bg-slate-100"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>چاپ</span>
                        </button>

                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => void deleteLabOrder(l.id)}
                            className="px-2.5 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 text-[11px] font-black transition flex items-center gap-1"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Lock className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            }}
          />
        )}

      {/* ==================== LAB ACCOUNTING & PARTNER SETTLEMENT ==================== */}
      {mode === 'lab' && activeChip === 'accounting' && (
        <div className="space-y-3">
          {/* Compact Top Financial KPI Strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[18px] bg-white/95 border border-slate-200/80 p-2.5 text-center">
              <span className="block text-[10px] font-bold text-slate-400">جمع کارکرد لب</span>
              <span className="block text-xs sm:text-sm font-black text-slate-900 tabular-nums mt-0.5">
                {shortToman(labAccountingSummary.totalAll)}
              </span>
            </div>
            <div className="rounded-[18px] bg-white/95 border border-emerald-200/80 p-2.5 text-center">
              <span className="block text-[10px] font-bold text-emerald-600">تسویه‌شده</span>
              <span className="block text-xs sm:text-sm font-black text-emerald-700 tabular-nums mt-0.5">
                {shortToman(labAccountingSummary.totalPaid)}
              </span>
            </div>
            <div className="rounded-[18px] bg-white/95 border border-rose-200/80 p-2.5 text-center">
              <span className="block text-[10px] font-bold text-rose-600">مانده بدهی</span>
              <span className="block text-xs sm:text-sm font-black text-rose-600 tabular-nums mt-0.5">
                {shortToman(labAccountingSummary.totalUnpaid)}
              </span>
            </div>
          </div>

          {/* Per-Lab Partner Accounting Cards */}
          <div className="space-y-2">
            {labAccountingSummary.partners.map((partner) => {
              const isOpen = expandedLabLedger[partner.labName] ?? false;
              return (
                <div
                  key={partner.labName}
                  className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] overflow-hidden"
                >
                  <div className="px-3 py-2.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLabLedger((p) => ({
                            ...p,
                            [partner.labName]: !isOpen,
                          }))
                        }
                        className="min-w-0 flex-1 text-right"
                      >
                        <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                          {partner.labName}
                        </h4>
                        <p className="text-[10.5px] font-bold text-slate-400 mt-0.5 tabular-nums">
                          {toPersianDigits(partner.orders.length)} سفارش · {toPersianDigits(partner.activeCount)} فعال
                          {partner.overdueCount > 0
                            ? ` · ${toPersianDigits(partner.overdueCount)} تاخیردار`
                            : ''}
                          {partner.remakeCount > 0
                            ? ` · ${toPersianDigits(partner.remakeCount)} اصلاحی`
                            : ''}
                        </p>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-left tabular-nums leading-tight">
                          <span
                            className={`block text-[12.5px] font-black whitespace-nowrap ${
                              partner.unpaidCost > 0 ? 'text-rose-600' : 'text-emerald-600'
                            }`}
                          >
                            {partner.unpaidCost > 0
                              ? `مانده: ${shortToman(partner.unpaidCost)}`
                              : 'تسویه کامل'}
                          </span>
                          <span className="block text-[9.5px] font-bold text-slate-400 whitespace-nowrap">
                            کل: {shortToman(partner.totalCost)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLabLedger((p) => ({
                              ...p,
                              [partner.labName]: !isOpen,
                            }))
                          }
                          className="w-6.5 h-6.5 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0"
                        >
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {partner.unpaidOrders.length > 0 && canManageLab && canEditExistingRecords && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() =>
                            void handleSettleAllForLabPartner(partner.labName, partner.unpaidOrders)
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 transition"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>
                            تسویه کل مانده ({toPersianDigits(partner.unpaidOrders.length)} کار)
                          </span>
                        </button>
                        {partner.labInfo?.phone && (
                          <a
                            href={`tel:${partner.labInfo.phone}`}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black flex items-center gap-1"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>تماس</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-slate-100 bg-slate-50/60 space-y-1.5">
                      {partner.orders.length === 0 ? (
                        <p className="text-[11px] font-bold text-slate-400 text-center py-2">
                          سفارشی برای این لابراتوار ثبت نشده است.
                        </p>
                      ) : (
                        partner.orders.map((o) => {
                          const oPaid = o.paymentStatus === 'paid';
                          return (
                            <div
                              key={o.id}
                              className="rounded-xl bg-white border border-slate-200/70 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-black text-slate-900 leading-tight break-words">
                                  {o.patientName} — {o.workType}
                                </p>
                                <p className="text-[10px] font-bold text-slate-400 tabular-nums mt-0.5">
                                  {formatJalaliDisplay(o.sendDateKey)} · {o.doctorName}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`font-black tabular-nums whitespace-nowrap ${
                                    oPaid ? 'text-emerald-600' : 'text-rose-600'
                                  }`}
                                >
                                  {shortToman(o.cost)}
                                </span>
                                {!oPaid && o.cost > 0 && canManageLab && canEditExistingRecords ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleSettleLabOrder(o)}
                                    className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black"
                                  >
                                    تسویه
                                  </button>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-black">
                                    پرداخت شد
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== LAB DIRECTORY (RENAME CASCADE + ACTIVE/INACTIVE + DEFAULT COURIER) ==================== */}
      {mode === 'lab' && activeChip === 'labs_dir' && (
        <div className="space-y-3">
          {canManageLab && (editingLabCatId ? canEditExistingRecords : true) && (
            <form
              onSubmit={handleSaveLabDirectory}
              className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3 space-y-2"
            >
              {editingLabCatId && (
                <div className="rounded-xl bg-pink-50 border border-pink-200 px-2.5 py-1.5 text-[11px] font-black text-pink-800">
                  در حال ویرایش / تغییر نام لابراتوار (تغییر اسم به‌صورت خودکار در تمام سفارش‌های قبلی اعمال می‌شود)
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newLabName}
                  onChange={(e) => setNewLabName(e.target.value)}
                  placeholder={editingLabCatId ? 'نام جدید لابراتوار...' : 'نام لابراتوار جدید...'}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                />
                <select
                  value={newLabType}
                  onChange={(e) => setNewLabType(e.target.value as 'fixed' | 'mobile')}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                >
                  <option value="fixed">لابراتوار ثابت</option>
                  <option value="mobile">لابراتوار متحرک</option>
                </select>
                <input
                  type="tel"
                  value={newLabPhone}
                  onChange={(e) => setNewLabPhone(e.target.value)}
                  placeholder="تلفن ثابت / همراه لابراتوار"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newLabCourierName}
                  onChange={(e) => setNewLabCourierName(e.target.value)}
                  placeholder="نام پیک پیش‌فرض لابراتوار (اختیاری)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="tel"
                  value={newLabCourierPhone}
                  onChange={(e) => setNewLabCourierPhone(e.target.value)}
                  placeholder="موبایل پیک جهت پیامک خودکار (۰۹...)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={newLabAddress}
                  onChange={(e) => setNewLabAddress(e.target.value)}
                  placeholder="آدرس یا نام مسئول لابراتوار"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 shrink-0">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[10px] font-bold text-slate-500">تحویل پیش‌فرض:</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={newLabTurnaround}
                    onChange={(e) => setNewLabTurnaround(Math.max(1, Number(e.target.value) || 5))}
                    className="w-10 bg-transparent text-xs font-black text-center tabular-nums outline-none"
                  />
                  <span className="text-[10px] font-bold text-slate-500">روز</span>
                </div>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black py-2 px-3 transition"
                >
                  {editingLabCatId ? 'ذخیره و همگام‌سازی نام' : 'افزودن لابراتوار'}
                </button>
                {editingLabCatId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLabCatId(undefined);
                      setNewLabName('');
                      setNewLabPhone('');
                      setNewLabAddress('');
                      setNewLabTurnaround(5);
                      setNewLabCourierName('');
                      setNewLabCourierPhone('');
                    }}
                    className="px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold py-2"
                  >
                    لغو
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {labs.map((lb) => {
              const stat = labAccountingSummary.partners.find((p) => p.labName === lb.name);
              const isActive = lb.active !== false;
              return (
                <div
                  key={lb.id}
                  className={`rounded-[20px] border px-3 py-2.5 flex items-start justify-between gap-2 transition ${
                    isActive
                      ? 'bg-white/95 border-slate-200/80'
                      : 'bg-slate-50/80 border-slate-200/60 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        isActive ? 'bg-pink-50 text-pink-600' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <FlaskConical className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                          {lb.name}
                        </h4>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {isActive ? 'فعال' : 'غیرفعال'}
                        </span>
                      </div>
                      <p className="text-[10.5px] font-bold text-slate-400 mt-0.5 tabular-nums leading-tight">
                        {lb.type === 'fixed' ? 'ثابت' : 'متحرک'} · تحویل {toPersianDigits(lb.defaultTurnaroundDays || 5)} روزه
                        {lb.phone ? ` · ${toPersianDigits(lb.phone)}` : ''}
                      </p>
                      {(lb.defaultCourierName || lb.defaultCourierPhone) && (
                        <p className="text-[10px] font-bold text-amber-700 mt-0.5 tabular-nums leading-tight flex items-center gap-1">
                          <Truck className="w-3 h-3 shrink-0" />
                          <span>
                            پیک: {lb.defaultCourierName || 'ثبت‌شده'}
                            {lb.defaultCourierPhone ? ` (${toPersianDigits(lb.defaultCourierPhone)})` : ''}
                          </span>
                        </p>
                      )}
                      {lb.address && (
                        <p className="text-[10px] font-bold text-slate-500 mt-0.5 leading-tight break-words">
                          {lb.address}
                        </p>
                      )}
                      {stat && (stat.activeCount > 0 || stat.unpaidCost > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-black tabular-nums">
                          {stat.activeCount > 0 && (
                            <span className="text-pink-700">
                              {toPersianDigits(stat.activeCount)} کار فعال
                            </span>
                          )}
                          {stat.overdueCount > 0 && (
                            <span className="text-rose-600">
                              · {toPersianDigits(stat.overdueCount)} تاخیر
                            </span>
                          )}
                          {stat.unpaidCost > 0 && (
                            <span className="text-amber-700">
                              · مانده {shortToman(stat.unpaidCost)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canManageLab && canEditExistingRecords && (
                      <button
                        type="button"
                        onClick={() => void handleToggleLabActive(lb)}
                        className={`p-2 rounded-xl transition ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-amber-50 hover:text-amber-700'
                            : 'bg-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                        }`}
                        title={isActive ? 'غیرفعال کردن لابراتوار' : 'فعال کردن لابراتوار'}
                        aria-label={isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {lb.phone && (
                      <a
                        href={`tel:${lb.phone}`}
                        className="p-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        aria-label="تماس"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {canManageLab && canEditExistingRecords && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLabCatId(lb.id);
                          setNewLabName(lb.name);
                          setNewLabType(lb.type);
                          setNewLabPhone(lb.phone || '');
                          setNewLabAddress(lb.address || '');
                          setNewLabTurnaround(lb.defaultTurnaroundDays || 5);
                          setNewLabCourierName(lb.defaultCourierName || '');
                          setNewLabCourierPhone(lb.defaultCourierPhone || '');
                        }}
                        className="p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                        title="تغییر نام و ویرایش مشخصات"
                        aria-label="ویرایش"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateClinicCatalogs({ labs: labs.filter((x) => x.id !== lb.id) })
                        }
                        className="p-2 rounded-xl bg-rose-50 text-rose-600"
                        aria-label="حذف"
                        title="حذف (قفل رمز مدیر)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== IMPLANT CASES (MATCHING 001454 + LOCKED PALMER) ==================== */}
      {mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule') && (
        <PaginatedCardList
          items={filteredImplants}
          pageSize={30}
          renderItem={(im) => {
            const idx = Math.max(0, IMPLANT_STEPS.findIndex((s) => s.id === im.stage));
            const curStep = IMPLANT_STEPS[idx] ?? IMPLANT_STEPS[0];
            const nextStep =
              idx < IMPLANT_STEPS.length - 1 ? IMPLANT_STEPS[idx + 1] : null;
            const isOpen = expanded[im.id] ?? false;
            const pat = patients.find((p) => p.id === im.patientId);
            const pBalance = treatments
              .filter((t) => t.patientId === im.patientId)
              .reduce((sum, t) => sum + Math.max(0, t.finalPrice - t.paidAmount), 0);
            const impRemaining =
              im.totalCost !== undefined
                ? Math.max(0, im.totalCost - (im.paidAmount ?? 0))
                : pBalance;

            const scheduleRows = [
              { id: 'planned' as ImplantStage, label: 'برنامه‌ریزی', dateKey: im.surgeryDateKey },
              { id: 'surgery' as ImplantStage, label: 'جراحی کاشت', dateKey: im.surgeryDateKey },
              { id: 'osseointegration' as ImplantStage, label: 'استئواینتگریشن', dateKey: im.healingDateKey },
              { id: 'healing' as ImplantStage, label: 'بستن هیلینگ', dateKey: im.healingDateKey },
              { id: 'impression' as ImplantStage, label: 'قالب‌گیری', dateKey: im.impressionDateKey },
              { id: 'lab' as ImplantStage, label: 'سفارش لب', dateKey: im.labOrderDateKey },
              { id: 'delivered' as ImplantStage, label: 'تحویل روکش', dateKey: im.deliveryDateKey },
            ];

            return (
              <div
                key={im.id}
                className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] px-3 py-2.5 space-y-2"
              >
                {/* COMPACT ROW 1: Icon | Full Name + Brand & Palmer | Stage + Chevron */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-[13px] bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Anchor className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                        {im.patientName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-bold text-slate-400 mt-0.5 leading-tight">
                        <span className="break-words">{im.brand}</span>
                        <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                        {pat?.fileNumber && (
                          <span className="tabular-nums">· {toPersianDigits(pat.fileNumber)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black whitespace-nowrap ${curStep.badgeCls}`}
                    >
                      {curStep.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpanded((p) => ({ ...p, [im.id]: !isOpen }))}
                      className="w-6.5 h-6.5 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0"
                      aria-label="زمان‌بندی"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* 7-Step Horizontal Connected Progress Dots (Matching 001454) */}
                <div className="flex items-center justify-between gap-1 px-1">
                  {IMPLANT_STEPS.map((st, sIdx) => {
                    const isDone = sIdx < idx;
                    const isCurrent = sIdx === idx;
                    return (
                      <React.Fragment key={st.id}>
                        <button
                          type="button"
                          disabled={!canManageImplant || !canEditExistingRecords}
                          onClick={() => {
                            triggerHaptic('selection');
                            void upsertImplant({ ...im, stage: st.id });
                            setFeedback(`${im.patientName}: ${st.label}`);
                          }}
                          title={st.label}
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${
                            isDone
                              ? 'bg-emerald-500 text-white'
                              : isCurrent
                              ? 'bg-violet-600 text-white ring-4 ring-violet-100'
                              : 'bg-slate-100 text-slate-400 hover:bg-cyan-50'
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <CircleDot className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {sIdx < IMPLANT_STEPS.length - 1 && (
                          <div
                            className={`flex-1 h-0.5 rounded-full ${
                              sIdx < idx ? 'bg-emerald-500' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Placement Date & Cost Row */}
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      جایگذاری: {formatJalaliDisplay(im.surgeryDateKey)}
                    </span>
                    <span>{im.implantSize || im.doctorName}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-black tabular-nums">
                    <span className="text-cyan-600">
                      {im.totalCost ? shortToman(im.totalCost) : formatJalaliDisplay(im.deliveryDateKey)}
                    </span>
                    <span className={impRemaining > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                      {impRemaining > 0 ? `باقی: ${shortToman(impRemaining)}` : 'تسویه'}
                    </span>
                  </div>
                </div>

                {/* Bottom Action Row */}
                <div className="flex flex-wrap items-center gap-2">
                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!nextStep) return;
                        triggerHaptic('success');
                        void upsertImplant({ ...im, stage: nextStep.id });
                        setFeedback(`${im.patientName}: ${nextStep.label}`);
                      }}
                      disabled={!nextStep}
                      className="flex-1 py-2.5 rounded-2xl bg-slate-100 hover:bg-cyan-50 text-slate-800 text-xs font-black transition disabled:opacity-60"
                    >
                      {nextStep ? nextStep.label : curStep.label}
                    </button>
                  )}
                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => openEditImplantSheet(im)}
                      className="px-3.5 py-2.5 rounded-2xl bg-cyan-50 text-cyan-800 hover:bg-cyan-100 text-xs font-black flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      ویرایش
                    </button>
                  )}
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void deleteImplant(im.id)}
                      className="px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-600 text-xs font-bold transition flex items-center gap-1"
                      title="حذف (قفل رمز مدیر)"
                    >
                      <Lock className="w-3 h-3" />
                      حذف
                    </button>
                  )}
                </div>

                {/* Expanded 7-Stage Dates & 3D Stepper */}
                {(isOpen || activeChip === 'schedule') && (
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10.5px] tabular-nums">
                    {scheduleRows.map((st, sIdx) => {
                      const active = sIdx === idx;
                      const done = sIdx < idx;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={!canManageImplant || !canEditExistingRecords}
                          onClick={() => void upsertImplant({ ...im, stage: st.id })}
                          className={`rounded-xl p-2 border text-right flex items-center gap-2 transition ${
                            active
                              ? 'bg-cyan-600 text-white border-cyan-600'
                              : done
                              ? 'bg-cyan-50 text-cyan-900 border-cyan-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          <ImplantStage3DIcon stage={st.id} size={22} />
                          <div className="min-w-0">
                            <p className="font-black truncate">{st.label}</p>
                            <p className={`text-[9.5px] ${active ? 'text-cyan-100' : 'text-slate-400'}`}>
                              {formatJalaliDisplay(st.dateKey)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* ==================== REMINDER SETTINGS ==================== */}
      {activeChip === 'settings' && (
        <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-900">
            یادآوری {mode === 'lab' ? 'لابراتوار' : 'ایمپلنت'} (روز قبل)
          </h3>
          <input
            key={`rem-${mode}-${mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore}`}
            type="number"
            min={0}
            max={30}
            defaultValue={mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore}
            onBlur={(e) => {
              const v = Number(e.target.value);
              const cur = mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore;
              if (!Number.isNaN(v) && v !== cur) {
                void updateClinicCatalogs({
                  reminderPrefs: {
                    ...reminderPrefs,
                    ...(mode === 'lab' ? { labDaysBefore: v } : { implantDaysBefore: v }),
                  },
                });
              }
            }}
            className="w-32 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold tabular-nums"
          />
        </div>
      )}

      {/* ==================== NEW / EDIT LAB ORDER SHEET (2-STEP VERIFIED + FIXED/MOBILE + SMART SHADE + COURIER SMS) ==================== */}
      <GlassBottomSheet
        open={labSheetOpen}
        onClose={() => {
          setLabSheetOpen(false);
          setEditingLabOrderId(undefined);
          setLabFormStep(1);
        }}
        title={
          labFormStep === 2
            ? 'مرحله ۲ از ۲: تایید دو مرحله‌ای و ارسال به پیک'
            : editingLabOrderId
            ? 'ویرایش سفارش لابراتوار (مرحله ۱ از ۲)'
            : 'ثبت کار لابراتوار جدید (مرحله ۱ از ۲)'
        }
        subtitle={
          labFormStep === 2
            ? 'جهت جلوگیری از هرگونه خطای لابراتواری، اطلاعات زیر را تایید نهایی کنید'
            : formPipeline.title
        }
        accentHex="#EC4899"
        icon={
          labFormStep === 2 ? (
            <ShieldCheck className="w-5 h-5" />
          ) : editingLabOrderId ? (
            <Edit3 className="w-5 h-5" />
          ) : (
            <FlaskConical className="w-5 h-5" />
          )
        }
      >
        {labFormStep === 1 ? (
          <form onSubmit={handleLabFormNextStep} className="space-y-3">
            {/* 5M-Scale Live Searchable Patient Picker */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600">
                بیمار <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={labPatientSearch}
                  onChange={(e) => setLabPatientSearch(e.target.value)}
                  placeholder="جستجوی آنی بین ۵ میلیون پرونده (نام، موبایل یا شماره پرونده)..."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 pr-9 pl-3 py-2 text-xs font-bold"
                />
              </div>
              {labPatientSearch.trim().length >= 2 && (
                <div className="rounded-2xl border border-pink-200/80 bg-white max-h-36 overflow-y-auto divide-y divide-slate-100">
                  {labPatientLookupBusy ? (
                    <p className="text-[11px] font-bold text-slate-400 p-2.5 text-center">
                      در حال جستجو در سرور...
                    </p>
                  ) : labRemotePatients.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-400 p-2.5 text-center">
                      بیماری یافت نشد
                    </p>
                  ) : (
                    labRemotePatients.slice(0, 8).map((rp) => (
                      <button
                        key={rp.id}
                        type="button"
                        onClick={() => {
                          setLabPatientId(rp.id);
                          setLabPatientSnapshot(rp);
                          setLabPatientSearch('');
                        }}
                        className="w-full px-3 py-2 text-right hover:bg-pink-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-black text-slate-900">{rp.fullName}</span>
                        <span className="text-[10.5px] font-bold text-slate-400 tabular-nums">
                          {toPersianDigits(rp.fileNumber)} · {toPersianDigits(rp.phone)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
              <select
                value={labPatientId}
                onChange={(e) => {
                  const id = e.target.value;
                  setLabPatientId(id);
                  setLabPatientSnapshot(
                    patients.find((p) => p.id === id) ??
                      labRemotePatients.find((p) => p.id === id) ??
                      null
                  );
                  setLabLinkedTreatmentId('');
                }}
                className={`w-full rounded-2xl border bg-white px-3.5 py-2.5 text-sm font-bold ${
                  !labPatientId ? 'border-rose-300' : 'border-slate-200'
                }`}
              >
                {labPatientSnapshot &&
                  !patients.some((p) => p.id === labPatientSnapshot.id) && (
                    <option value={labPatientSnapshot.id}>
                      {labPatientSnapshot.fullName} ({labPatientSnapshot.fileNumber})
                    </option>
                  )}
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.fileNumber})
                  </option>
                ))}
              </select>
            </div>

            {/* Smart Segmented Selector: Fixed vs Mobile Prosthodontics */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-600">
                دسته لابراتوار (تغییر خودکار لیست نوع کار، جنس و خط روند)
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => handleSwitchLabCategory('fixed')}
                  className={`py-2 rounded-xl text-xs font-black transition ${
                    labType === 'fixed'
                      ? 'bg-pink-500 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white/70'
                  }`}
                >
                  پروتز ثابت (Fixed)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLabCategory('mobile')}
                  className={`py-2 rounded-xl text-xs font-black transition ${
                    labType === 'mobile'
                      ? 'bg-pink-500 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white/70'
                  }`}
                >
                  پروتز متحرک (Removable)
                </button>
              </div>
            </div>

            {/* Active Lab Partner Dropdown */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                انتخاب لابراتوار فعال <span className="text-rose-600">*</span>
              </label>
              <select
                value={selectedLabName}
                onChange={(e) => {
                  const chosenName = e.target.value;
                  setSelectedLabName(chosenName);
                  const found = labs.find((x) => x.name === chosenName);
                  if (found) {
                    if (found.defaultTurnaroundDays > 0) {
                      setDueDate(addDaysToJalaliKey(sendDate, found.defaultTurnaroundDays));
                    }
                    if (found.defaultCourierName) setLabCourierName(found.defaultCourierName);
                    if (found.defaultCourierPhone || found.phone) {
                      setLabCourierPhone(found.defaultCourierPhone || found.phone);
                    }
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {labs
                  .filter((lb) => lb.active !== false || lb.name === selectedLabName)
                  .sort((a, b) => (a.type === labType ? -1 : 1) - (b.type === labType ? -1 : 1))
                  .map((lb) => (
                    <option key={lb.id} value={lb.name}>
                      {lb.name} ({lb.type === 'fixed' ? 'ثابت' : 'متحرک'})
                      {lb.active === false ? ' [غیرفعال]' : ''}
                    </option>
                  ))}
              </select>
            </div>

            {/* Complete Fixed / Mobile Work Type Selector + Quick Chips + Custom Other */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600">
                نوع کار ({labType === 'fixed' ? 'پروتز ثابت' : 'پروتز متحرک'}) <span className="text-rose-600">*</span>
              </label>
              <div className="flex flex-wrap gap-1">
                {currentWorkOptions.slice(0, 6).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectWorkOption(opt.label)}
                    className={`px-2 py-1 rounded-xl text-[10.5px] font-black transition ${
                      workTypeChoice === opt.label
                        ? 'bg-pink-500 text-white'
                        : 'bg-pink-50/70 text-pink-800 border border-pink-200/70 hover:bg-pink-100'
                    }`}
                  >
                    {opt.label.split('(')[0].trim()}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleSelectWorkOption(CUSTOM_OTHER_VALUE)}
                  className={`px-2 py-1 rounded-xl text-[10.5px] font-black transition ${
                    workTypeChoice === CUSTOM_OTHER_VALUE
                      ? 'bg-slate-800 text-white'
                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  سایر (دلخواه)
                </button>
              </div>
              <select
                value={workTypeChoice}
                onChange={(e) => handleSelectWorkOption(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
              >
                {currentWorkOptions.map((opt) => (
                  <option key={opt.id} value={opt.label}>
                    {opt.label}
                  </option>
                ))}
                <option value={CUSTOM_OTHER_VALUE}>سایر (وارد کردن نوع کار دلخواه...)</option>
              </select>
              {workTypeChoice === CUSTOM_OTHER_VALUE && (
                <input
                  type="text"
                  required
                  value={customWorkType}
                  onChange={(e) => {
                    setCustomWorkType(e.target.value);
                    setLabPipelineId(inferPipelineId(labType, e.target.value));
                  }}
                  placeholder="نام نوع کار دلخواه را وارد کنید..."
                  className="w-full rounded-2xl border border-pink-300 bg-pink-50/30 px-3.5 py-2 text-xs font-bold"
                />
              )}
            </div>

            {/* Complete Fixed / Mobile Material Selector + Custom Other */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-600">
                  جنس / متریال ({labType === 'fixed' ? 'ثابت' : 'متحرک'}) <span className="text-rose-600">*</span>
                </label>
                <select
                  value={materialChoice}
                  onChange={(e) => setMaterialChoice(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                >
                  {currentMaterialOptions.map((m) => (
                    <option key={m.id} value={m.label}>
                      {m.label}
                    </option>
                  ))}
                  <option value={CUSTOM_OTHER_VALUE}>سایر (وارد کردن جنس/متریال دلخواه...)</option>
                </select>
                {materialChoice === CUSTOM_OTHER_VALUE && (
                  <input
                    type="text"
                    required
                    value={customMaterial}
                    onChange={(e) => setCustomMaterial(e.target.value)}
                    placeholder="نام جنس یا متریال دلخواه..."
                    className="w-full rounded-2xl border border-pink-300 bg-pink-50/30 px-3 py-2 text-xs font-bold"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">تعداد واحد</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={labUnitCount}
                  onChange={(e) => {
                    const nextUnits = Math.max(1, Number(e.target.value) || 1);
                    const prevUnits = Math.max(1, labUnitCount);
                    if (labCost > 0) {
                      const unitPrice = Math.round(labCost / prevUnits);
                      setLabCost(unitPrice * nextUnits);
                    }
                    setLabUnitCount(nextUnits);
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm font-black text-center tabular-nums"
                />
              </div>
            </div>

            {/* Smart Real Pipeline Live Preview */}
            <div className="rounded-2xl bg-pink-50/60 border border-pink-200/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-black text-pink-900">
                <span>خط روند هوشمند انتخاب‌شده: {formPipeline.title}</span>
                <span className="tabular-nums">{toPersianDigits(formPipeline.steps.length)} مرحله</span>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
                {formPipeline.steps.map((st, idx) => (
                  <React.Fragment key={st.id}>
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-pink-200/80 text-slate-700">
                      {toPersianDigits(idx + 1)}. {st.shortLabel}
                    </span>
                    {idx < formPipeline.steps.length - 1 && (
                      <span className="text-pink-400">←</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Palmer Tooth Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                شماره دندان (پالمر) <span className="text-rose-600">*</span>
              </label>
              <PalmerToothPicker
                value={labTooth}
                onChange={setLabTooth}
                label=""
                accentHex="#EC4899"
              />
            </div>

            {/* Complete Visual Tap-Only Dental Shade Picker (VITA Classical + Bleach + 3D-Master + Gingiva) */}
            <DentalShadePicker
              shade={shade}
              shadeSystem={shadeSystem}
              translucency={translucency}
              gumShade={gumShade}
              showGumShade={showGumShadePicker}
              onChange={(patch) => {
                setShade(patch.shade);
                setShadeSystem(patch.shadeSystem);
                if (patch.translucency !== undefined) setTranslucency(patch.translucency);
                if (patch.gumShade !== undefined) setGumShade(patch.gumShade);
              }}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ ارسال</label>
                <JalaliDatePicker
                  value={sendDate}
                  onChange={(nextSend) => {
                    setSendDate(nextSend);
                    const found = labs.find((x) => x.name === selectedLabName);
                    const days = found?.defaultTurnaroundDays || activeWorkMeta?.defaultDays || 5;
                    setDueDate(addDaysToJalaliKey(nextSend, days));
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">موعد تحویل</label>
                <JalaliDatePicker value={dueDate} onChange={setDueDate} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">هزینه کل لب (تومان)</label>
                <TomanAmountInput
                  value={labCost}
                  onChange={setLabCost}
                  inputClassName="rounded-2xl py-2.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">مرحله شروع</label>
                <select
                  value={labInitialStage}
                  onChange={(e) => setLabInitialStage(e.target.value as LabStage)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
                >
                  {LAB_STEPS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <DoctorLockField
                mode="name"
                value={labDoctor}
                onChange={setLabDoctor}
                doctors={doctors}
                label="پزشک"
              />
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
                <input
                  type="number"
                  value={labRemDays}
                  onChange={(e) => setLabRemDays(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
                />
              </div>
            </div>

            {/* Link to Patient Treatment (auto-sync labCost for accurate doctor share deduction) */}
            {(() => {
              const patTreatments = treatments.filter((t) => t.patientId === labPatientId);
              if (patTreatments.length === 0) return null;
              return (
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-1.5">
                  <label className="block text-[11px] font-black text-slate-700">
                    اتصال به درمان بیمار (کسر دقیق هزینه لب در سهم پزشک)
                  </label>
                  <select
                    value={labLinkedTreatmentId}
                    onChange={(e) => setLabLinkedTreatmentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                  >
                    <option value="">بدون اتصال مستقیم به درمان</option>
                    {patTreatments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({formatPalmerUnicode(t.toothPalmer)}) — {formatJalaliDisplay(t.dateKey)}
                      </option>
                    ))}
                  </select>
                  {labLinkedTreatmentId && (
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-pink-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncLabCostToTreatment}
                        onChange={(e) => setSyncLabCostToTreatment(e.target.checked)}
                        className="rounded accent-pink-600"
                      />
                      <span>ثبت خودکار این هزینه لابراتوار روی درمان انتخاب‌شده</span>
                    </label>
                  )}
                </div>
              );
            })()}

            {/* Courier / Pickup Info for Auto SMS */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-amber-500" />
                  <span>نام پیک لابراتوار</span>
                </label>
                <input
                  type="text"
                  value={labCourierName}
                  onChange={(e) => setLabCourierName(e.target.value)}
                  placeholder="مثلاً آقای رضایی"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">موبایل پیک (جهت پیامک)</label>
                <input
                  type="tel"
                  value={labCourierPhone}
                  onChange={(e) => setLabCourierPhone(e.target.value)}
                  placeholder="۰۹..."
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">دستور کار و یادداشت تکنسین</label>
              <textarea
                rows={2}
                value={labNotes}
                onChange={(e) => setLabNotes(e.target.value)}
                placeholder="جزئیات مارجین، اکلوژن، تماس، گلیز یا توضیحات لابراتوار..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
              />
            </div>

            {(!labPatientId ||
              !selectedLabName.trim() ||
              !resolvedWorkType ||
              !resolvedMaterial ||
              !labTooth.trim() ||
              !labDoctor.trim()) && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-black text-amber-900">
                لطفاً تمام موارد ستاره‌دار (*) شامل نوع کار و جنس را تکمیل کنید.
              </div>
            )}

            <button
              type="submit"
              disabled={
                !labPatientId ||
                !selectedLabName.trim() ||
                !resolvedWorkType ||
                !resolvedMaterial ||
                !labTooth.trim() ||
                !labDoctor.trim()
              }
              className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>مرحله بعد: بازبینی و تایید دو مرحله‌ای</span>
            </button>
          </form>
        ) : (
          /* ==================== STEP 2 OF 2: ANTI-ERROR VERIFICATION & COURIER SMS PREVIEW ==================== */
          <div className="space-y-3">
            <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                <span className="font-black text-slate-900">
                  {patients.find((p) => p.id === labPatientId)?.fullName ||
                    labPatientSnapshot?.fullName ||
                    'بیمار'}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-800 text-[10.5px] font-black dir-ltr">
                  {pendingTrackingCode}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="block text-slate-400 font-bold">لابراتوار</span>
                  <span className="font-black text-slate-800">
                    {selectedLabName} ({labType === 'fixed' ? 'ثابت' : 'متحرک'})
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400 font-bold">دندان (پالمر)</span>
                  <PalmerBadge code={labTooth} accentHex="#EC4899" size="xs" />
                </div>
                <div>
                  <span className="block text-slate-400 font-bold">نوع کار</span>
                  <span className="font-black text-slate-800">
                    {resolvedWorkType} ({toPersianDigits(labUnitCount)} واحد)
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400 font-bold">جنس / متریال</span>
                  <span className="font-black text-slate-800">{resolvedMaterial}</span>
                </div>
                <div>
                  <span className="block text-slate-400 font-bold">رنگ و شفافیت</span>
                  <span className="font-black text-slate-800 inline-flex items-center gap-1">
                    <span
                      className="w-3 h-3 rounded-full border border-slate-300"
                      style={{ backgroundColor: getShadeHex(shade) }}
                    />
                    <span className="dir-ltr">{shade}</span>
                    {gumShade ? ` · ${gumShade}` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400 font-bold">هزینه و موعد</span>
                  <span className="font-black text-pink-700 tabular-nums">
                    {shortToman(labCost)} · {formatJalaliDisplay(dueDate)}
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                <span className="font-bold text-amber-900">کد تایید تحویل به پیک (PIN):</span>
                <span className="font-black text-amber-900 text-sm tracking-widest tabular-nums">
                  {toPersianDigits(pendingHandoverPin)}
                </span>
              </div>
            </div>

            {/* Mandatory Two-Step Anti-Error Safety Checkboxes */}
            <div className="rounded-2xl bg-white border border-pink-200 p-3 space-y-2">
              <p className="text-[11px] font-black text-pink-800 flex items-center gap-1">
                <ShieldCheck className="w-4 h-4" />
                چک‌لیست الزامی جلوگیری از خطا (تایید مرحله دوم)
              </p>
              <label className="flex items-start gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={orderVerifyCheck1}
                  onChange={(e) => setOrderVerifyCheck1(e.target.checked)}
                  className="mt-0.5 rounded accent-pink-600 w-4 h-4"
                />
                <span>تطابق نام بیمار، شماره دندان پالمر و قالب فیزیکی روی جعبه بررسی و تایید شد.</span>
              </label>
              <label className="flex items-start gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={orderVerifyCheck2}
                  onChange={(e) => setOrderVerifyCheck2(e.target.checked)}
                  className="mt-0.5 rounded accent-pink-600 w-4 h-4"
                />
                <span>نوع کار، جنس/متریال، کد رنگ انتخاب‌شده و موعد تحویل به لابراتوار صحیح است.</span>
              </label>
            </div>

            {/* Auto Courier SMS Dispatch Option */}
            {labInitialStage === 'sent' && (
              <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3 space-y-2">
                <label className="flex items-center justify-between gap-2 text-xs font-black text-amber-900 cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-amber-600" />
                    <span>ارسال پیامک فراخوان به پیک لابراتوار پس از ثبت</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={sendCourierSmsOnSave}
                    onChange={(e) => setSendCourierSmsOnSave(e.target.checked)}
                    className="rounded accent-amber-600 w-4 h-4"
                  />
                </label>
                {sendCourierSmsOnSave && (
                  <p className="text-[10.5px] font-bold text-amber-800 tabular-nums">
                    گیرنده: {labCourierName || `پیک ${selectedLabName}`} ·{' '}
                    {labCourierPhone ? toPersianDigits(labCourierPhone) : 'شماره لابراتوار / قابل کپی'}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLabFormStep(1)}
                className="px-4 py-3 rounded-2xl bg-slate-100 text-slate-700 text-xs font-black flex items-center gap-1"
              >
                <ArrowRight className="w-4 h-4" />
                <span>بازگشت و اصلاح</span>
              </button>
              <button
                type="button"
                disabled={!orderVerifyCheck1 || !orderVerifyCheck2}
                onClick={() => void handleFinalSaveLabOrder()}
                className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {sendCourierSmsOnSave && labInitialStage === 'sent'
                    ? 'تایید نهایی، ثبت و ارسال پیامک پیک'
                    : 'تایید نهایی و ثبت سفارش'}
                </span>
              </button>
            </div>
          </div>
        )}
      </GlassBottomSheet>

      {/* ==================== TWO-STEP STAGE TRANSITION VERIFICATION SHEET ==================== */}
      <GlassBottomSheet
        open={Boolean(stageMoveModal)}
        onClose={() => setStageMoveModal(null)}
        title={
          stageMoveModal
            ? `تایید دو مرحله‌ای: ${stageMoveModal.targetStep.label}`
            : 'تایید دو مرحله‌ای مرحله'
        }
        subtitle={
          stageMoveModal
            ? `${stageMoveModal.order.patientName} · ${stageMoveModal.order.workType} (${stageMoveModal.order.labName})`
            : undefined
        }
        accentHex="#EC4899"
        icon={<ShieldCheck className="w-5 h-5" />}
      >
        {stageMoveModal && (
          <div className="space-y-3">
            {/* Step Transition Summary */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-2 text-xs">
              <div>
                <span className="block text-[10px] font-bold text-slate-400">مرحله مقصد خط روند</span>
                <span className="font-black text-pink-700">
                  {toPersianDigits(stageMoveModal.targetSubIdx + 1)}. {stageMoveModal.targetStep.label}
                </span>
              </div>
              <div className="text-left">
                <span className="block text-[10px] font-bold text-slate-400">کد تایید تحویل</span>
                <span className="font-black text-slate-900 tabular-nums tracking-wider">
                  {toPersianDigits(stageMoveModal.handoverPin)}
                </span>
              </div>
            </div>

            {/* Stage-Specific Safety Checklist */}
            <div className="rounded-2xl bg-white border border-pink-200 p-3 space-y-2">
              <p className="text-[11px] font-black text-pink-800">
                مرحله ۱ از ۲: چک‌لیست کنترل کیفیت این مرحله را تایید کنید
              </p>
              {stageMoveModal.targetStep.checklist.map((item, idx) => (
                <label
                  key={item}
                  className="flex items-start gap-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={stageMoveModal.checkedItems[idx] ?? false}
                    onChange={(e) => {
                      const next = [...stageMoveModal.checkedItems];
                      next[idx] = e.target.checked;
                      setStageMoveModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              checkedItems: next,
                              step1Confirmed: next.every(Boolean) ? prev.step1Confirmed : false,
                            }
                          : null
                      );
                    }}
                    className="mt-0.5 rounded accent-pink-600 w-4 h-4"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>

            {/* Courier SMS Section (Automatically shown when moving to Sent / Courier step) */}
            {(stageMoveModal.targetStep.triggersCourierSms ||
              stageMoveModal.targetStep.stage === 'sent') && (
              <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-3 space-y-2">
                <label className="flex items-center justify-between gap-2 text-xs font-black text-amber-900 cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-amber-600" />
                    <span>ارسال پیامک فراخوان به پیک لابراتوار</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={stageMoveModal.sendCourierSms}
                    onChange={(e) =>
                      setStageMoveModal((prev) =>
                        prev ? { ...prev, sendCourierSms: e.target.checked } : null
                      )
                    }
                    className="rounded accent-amber-600 w-4 h-4"
                  />
                </label>
                {stageMoveModal.sendCourierSms && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={stageMoveModal.courierName}
                      onChange={(e) =>
                        setStageMoveModal((prev) =>
                          prev ? { ...prev, courierName: e.target.value } : null
                        )
                      }
                      placeholder="نام پیک"
                      className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                    />
                    <input
                      type="tel"
                      value={stageMoveModal.courierPhone}
                      onChange={(e) =>
                        setStageMoveModal((prev) =>
                          prev ? { ...prev, courierPhone: e.target.value } : null
                        )
                      }
                      placeholder="موبایل پیک (۰۹...)"
                      className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت ثبت در تاریخچه (اختیاری)</label>
              <input
                type="text"
                value={stageMoveModal.note}
                onChange={(e) =>
                  setStageMoveModal((prev) => (prev ? { ...prev, note: e.target.value } : null))
                }
                placeholder="مثلاً: مارجین چک شد، رنگ عالی..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              />
            </div>

            {/* Strict Two-Step Lock Buttons */}
            {!stageMoveModal.step1Confirmed ? (
              <button
                type="button"
                disabled={!stageMoveModal.checkedItems.every(Boolean)}
                onClick={() => {
                  triggerHaptic('selection');
                  setStageMoveModal((prev) => (prev ? { ...prev, step1Confirmed: true } : null));
                }}
                className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
              >
                تایید مرحله اول (آماده ثبت نهایی)
              </button>
            ) : (
              <div className="space-y-2">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-black text-emerald-800 text-center">
                  مرحله اول تایید شد ✓ — برای جلوگیری از خطا، روی دکمه زیر کلیک نهایی کنید
                </div>
                <button
                  type="button"
                  onClick={() => void handleConfirmStageMove()}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {stageMoveModal.sendCourierSms &&
                    (stageMoveModal.targetStep.triggersCourierSms ||
                      stageMoveModal.targetStep.stage === 'sent')
                      ? 'تایید نهایی مرحله دوم و ارسال پیامک پیک'
                      : 'تایید نهایی مرحله دوم و ثبت در خط روند'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </GlassBottomSheet>

      {/* ==================== REMAKE (RETURN FOR ADJUSTMENT — 2-STEP VERIFIED + COURIER SMS) ==================== */}
      <GlassBottomSheet
        open={Boolean(remakeOrder)}
        onClose={() => {
          setRemakeOrder(null);
          setRemakeStep1Done(false);
        }}
        title={remakeOrder ? `برگشت جهت اصلاح — ${remakeOrder.patientName}` : 'برگشت جهت اصلاح'}
        subtitle={remakeOrder ? `${remakeOrder.workType} · ${remakeOrder.labName}` : undefined}
        accentHex="#F59E0B"
        icon={<RotateCcw className="w-5 h-5" />}
      >
        <form onSubmit={handleConfirmRemake} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">علت برگشت به لابراتوار</label>
            <div className="flex flex-wrap gap-1.5">
              {REMAKE_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRemakeReasonInput(r);
                    setRemakeStep1Done(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition ${
                    remakeReasonInput === r
                      ? 'bg-amber-500 text-white'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">موعد تحویل مجدد</label>
            <JalaliDatePicker value={remakeNewDueDate} onChange={setRemakeNewDueDate} />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">توضیحات تکمیلی برای تکنسین</label>
            <textarea
              rows={2}
              value={remakeCustomNote}
              onChange={(e) => setRemakeCustomNote(e.target.value)}
              placeholder="مثلاً: یک درجه روشن‌تر شود یا کانتکت مزیال بسته شود..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <label className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs font-black text-amber-900 cursor-pointer">
            <span className="flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-amber-600" />
              <span>ارسال پیامک فراخوان پیک جهت تحویل بسته اصلاحی</span>
            </span>
            <input
              type="checkbox"
              checked={remakeSendCourierSms}
              onChange={(e) => setRemakeSendCourierSms(e.target.checked)}
              className="rounded accent-amber-600 w-4 h-4"
            />
          </label>

          {remakeStep1Done && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800 text-center">
              تایید مرحله اول انجام شد — برای ثبت نهایی برگشت اصلاح و ارسال مجدد کلیک کنید
            </div>
          )}

          <button
            type="submit"
            className={`w-full py-3 rounded-2xl text-white text-sm font-black shadow-md transition ${
              remakeStep1Done
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-amber-500 hover:bg-amber-600'
            }`}
          >
            {remakeStep1Done
              ? 'تایید نهایی مرحله دوم (ثبت برگشت اصلاح و پیامک پیک)'
              : 'تایید مرحله اول برگشت جهت اصلاح'}
          </button>
        </form>
      </GlassBottomSheet>

      {/* ==================== NEW / EDIT IMPLANT SHEET ==================== */}
      <GlassBottomSheet
        open={implantSheetOpen}
        onClose={() => {
          setImplantSheetOpen(false);
          setEditingImplantId(undefined);
        }}
        title={editingImplantId ? 'ویرایش پرونده ایمپلنت' : 'ایمپلنت جدید'}
        accentHex="#06B6D4"
        icon={editingImplantId ? <Edit3 className="w-5 h-5" /> : <Anchor className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveImplant} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              بیمار <span className="text-rose-600">*</span>
            </label>
            <select
              value={impPatientId}
              onChange={(e) => setImpPatientId(e.target.value)}
              className={`w-full rounded-2xl border bg-white px-3.5 py-2.5 text-sm font-bold ${
                !impPatientId ? 'border-rose-300' : 'border-slate-200'
              }`}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              شماره دندان (پالمر) <span className="text-rose-600">*</span>
            </label>
            <PalmerToothPicker
              value={impTooth}
              onChange={setImpTooth}
              label=""
              accentHex="#06B6D4"
            />
          </div>

          {/* 1-Tap Popular Implant Brands Auto-Fill */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { brand: 'Straumann', size: '4.1 × 10 mm', cost: 22000000 },
              { brand: 'Osstem', size: '4.0 × 10 mm', cost: 14000000 },
              { brand: 'DIO', size: '4.0 × 10 mm', cost: 12000000 },
              { brand: 'Megagen', size: '4.0 × 10 mm', cost: 15000000 },
              { brand: 'Dentium', size: '4.0 × 10 mm', cost: 13500000 },
            ].map((b) => (
              <button
                key={b.brand}
                type="button"
                onClick={() => {
                  setImpBrand(b.brand);
                  setImpSize(b.size);
                  setImpTotalCost(b.cost);
                }}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black transition ${
                  impBrand === b.brand
                    ? 'bg-cyan-600 text-white'
                    : 'bg-white text-cyan-800 border border-cyan-200'
                }`}
              >
                {b.brand}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                برند <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={impBrand}
                onChange={(e) => setImpBrand(e.target.value)}
                placeholder="مثلاً Straumann"
                className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm font-bold ${
                  !impBrand.trim() ? 'border-rose-300' : 'border-slate-200'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">سایز ایمپلنت</label>
              <input
                type="text"
                value={impSize}
                onChange={(e) => setImpSize(e.target.value)}
                placeholder="4.3 × 10 mm"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm dir-ltr text-right"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">مرحله</label>
              <select
                value={impStage}
                onChange={(e) => setImpStage(e.target.value as ImplantStage)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {IMPLANT_STEPS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <DoctorLockField
              mode="name"
              value={impDoctor}
              onChange={setImpDoctor}
              doctors={doctors}
              label="پزشک"
              required
            />
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                تاریخ جایگذاری <span className="text-rose-600">*</span>
              </label>
              <JalaliDatePicker
                value={surgeryDate}
                onChange={(nextDate) => {
                  setSurgeryDate(nextDate);
                  setHealingDate(addDaysToJalaliKey(nextDate, 60));
                  setImpressionDate(addDaysToJalaliKey(nextDate, 75));
                  setLabOrderDate(addDaysToJalaliKey(nextDate, 77));
                  setDeliveryDate(addDaysToJalaliKey(nextDate, 84));
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ استئواینتگریشن</label>
              <JalaliDatePicker value={healingDate} onChange={setHealingDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ قالب‌گیری</label>
              <JalaliDatePicker value={impressionDate} onChange={setImpressionDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ روکش</label>
              <JalaliDatePicker value={deliveryDate} onChange={setDeliveryDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">سفارش لابراتوار</label>
              <JalaliDatePicker value={labOrderDate} onChange={setLabOrderDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
              <input
                type="number"
                value={impRemDays}
                onChange={(e) => setImpRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">هزینه کل (تومان)</label>
              <TomanAmountInput
                value={impTotalCost}
                onChange={setImpTotalCost}
                inputClassName="rounded-2xl py-2.5 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پرداخت‌شده (تومان)</label>
              <TomanAmountInput
                value={impPaidAmount}
                onChange={setImpPaidAmount}
                inputClassName="rounded-2xl py-2.5 text-sm bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت</label>
            <textarea
              rows={2}
              value={impNotes}
              onChange={(e) => setImpNotes(e.target.value)}
              placeholder="یادداشت..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          {(!impPatientId || !impTooth.trim() || !impBrand.trim() || !impDoctor.trim() || !surgeryDate) && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-black text-amber-900">
              لطفاً تمام موارد ستاره‌دار (*) را تکمیل کنید.
            </div>
          )}

          <button
            type="submit"
            disabled={!impPatientId || !impTooth.trim() || !impBrand.trim() || !impDoctor.trim() || !surgeryDate}
            className="w-full py-3 rounded-2xl bg-cyan-500 hover:bg-cyan-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
          >
            ذخیره ایمپلنت
          </button>
        </form>
      </GlassBottomSheet>

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </ModulePageShell>
  );
};
