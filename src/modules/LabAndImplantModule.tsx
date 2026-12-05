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
  QrCode,
  RotateCcw,
  ScanBarcode,
  Search,
  Send,
  ShieldCheck,
  Stethoscope,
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
import {
  LiveBarcodeScannerModal,
  ScannedImplantBarcodeResult,
} from '../components/LiveBarcodeScannerModal';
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
  IMPLANT_BONE_DENSITY_OPTIONS,
  IMPLANT_BRAND_PRESETS,
  IMPLANT_CROWN_MATERIALS,
  IMPLANT_FAILURE_REASONS,
  IMPLANT_HEALING_CUFF_OPTIONS,
  IMPLANT_IMPRESSION_TECHNIQUES,
  IMPLANT_LOADING_PROTOCOLS,
  ImplantAdjunctPreset,
  matchBarcodeToImplantPreset,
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
  FinancialItem,
  ImplantCase,
  ImplantExtraUnit,
  ImplantPreOpChecklist,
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

type PaymentMethod = 'pos' | 'card' | 'cash' | 'transfer';

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pos: 'کارت‌خوان (POS)',
  card: 'کارت به کارت',
  cash: 'نقدی',
  transfer: 'پایا / ساتنا',
};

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
    financials,
    staff,
    labs,
    labOrders,
    implants,
    inventory,
    reminderPrefs,
    upsertLabOrder,
    deleteLabOrder,
    upsertTreatment,
    upsertFinancial,
    upsertMessage,
    upsertImplant,
    deleteImplant,
    upsertInventory,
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
  const doctorShareRules = staff;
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

  // Per-Session Patient Payment / Check / Installment / Guarantee Check Modal for Implant Cases
  const [sessionPayModalCase, setSessionPayModalCase] = useState<ImplantCase | null>(null);
  const [sessionPayDocKind, setSessionPayDocKind] = useState<
    'payment' | 'check' | 'installment' | 'guarantee_check'
  >('payment');
  const [sessionPayStage, setSessionPayStage] = useState<ImplantStage>('surgery');
  const [sessionPayTitle, setSessionPayTitle] = useState('دریافتی جلسه جراحی ایمپلنت');
  const [sessionPayAmount, setSessionPayAmount] = useState(0);
  const [sessionPayDate, setSessionPayDate] = useState(today);
  const [sessionPayDueDate, setSessionPayDueDate] = useState(addDaysToJalaliKey(today, 30));
  const [sessionPayMethod, setSessionPayMethod] = useState<'pos' | 'card' | 'cash' | 'transfer'>('pos');
  const [sessionPayBankName, setSessionPayBankName] = useState('ملت');
  const [sessionPayCheckNumber, setSessionPayCheckNumber] = useState('');
  const [sessionPayInstallmentMonths, setSessionPayInstallmentMonths] = useState(3);
  const [sessionPayReminderDays, setSessionPayReminderDays] = useState(3);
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
  const [impCustomAdjunctTitle, setImpCustomAdjunctTitle] = useState('');
  const [impSessionPayments, setImpSessionPayments] = useState<ImplantSessionPayment[]>([]);
  const [impNotes, setImpNotes] = useState('');
  const [impFixtureBarcode, setImpFixtureBarcode] = useState(
    IMPLANT_BRAND_PRESETS[2]?.defaultBarcode || '8809224114010'
  );
  const [impFixtureRef, setImpFixtureRef] = useState(
    IMPLANT_BRAND_PRESETS[2]?.defaultRefCode || 'TS3-4010'
  );
  const [impFixtureLot, setImpFixtureLot] = useState(
    IMPLANT_BRAND_PRESETS[2]?.defaultLotNumber || 'LOT-OS2611'
  );
  const [impBarcodeCheckedOut, setImpBarcodeCheckedOut] = useState(true);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [barcodeCheckoutTargetCase, setBarcodeCheckoutTargetCase] = useState<ImplantCase | null>(
    null
  );

  // 6 Clinical & Operational Implant Upgrades State (Bone Density, Torque/ISQ, Suture, Healing Cuff/Impression, Multi-Unit/Bridge, Warranty, Pre-Op CBCT)
  const [impBoneDensity, setImpBoneDensity] = useState<'D1' | 'D2' | 'D3' | 'D4'>('D2');
  const [impTorqueNcm, setImpTorqueNcm] = useState<number>(35);
  const [impIsqValue, setImpIsqValue] = useState<number>(72);
  const [impLoadingProtocol, setImpLoadingProtocol] = useState<
    'two_stage' | 'one_stage' | 'one_stage_healing' | 'immediate_load' | 'immediate_loading'
  >('two_stage');
  const [impSutureDate, setImpSutureDate] = useState(addDaysToJalaliKey(today, 8));
  const [impSutureRemoved, setImpSutureRemoved] = useState(false);
  const [impHealingCuff, setImpHealingCuff] = useState(IMPLANT_HEALING_CUFF_OPTIONS[1]);
  const [impImpressionTech, setImpImpressionTech] = useState<
    'open_tray' | 'closed_tray' | 'digital_scan' | 'digital_scan_body'
  >('open_tray');
  const [impCrownRetention, setImpCrownRetention] = useState<'screw_retained' | 'cement_retained'>(
    'screw_retained'
  );
  const [impBridgeSpan, setImpBridgeSpan] = useState('');
  const [impExtraUnits, setImpExtraUnits] = useState<ImplantExtraUnit[]>([]);
  const [impExtraToothDraft, setImpExtraToothDraft] = useState('UR 5');
  const [impCreateSeparateCases, setImpCreateSeparateCases] = useState(false);
  const [impWarrantyStatus, setImpWarrantyStatus] = useState<
    'active' | 'failed_warranty_claim' | 'reimplanted_warranty'
  >('active');
  const [impFailureReason, setImpFailureReason] = useState('');
  const [impReplacedBarcode, setImpReplacedBarcode] = useState('');
  const [impReplacedLot, setImpReplacedLot] = useState('');
  const [impReimplantDate, setImpReimplantDate] = useState('');
  const [impPreOpChecklist, setImpPreOpChecklist] = useState<ImplantPreOpChecklist>({
    cbctBoneVerified: true,
    nerveSinusClearance: true,
    anticoagulantChecked: true,
    diabetesHbA1cControlled: true,
    prophylacticAntibiotic: true,
  });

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
            id: 'barcodes',
            label: 'بارکد و خروجی فیکسچر',
            count: implants.filter((i) => i.barcodeCheckedOut).length,
          },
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
        i.doctorName.toLowerCase().includes(q) ||
        (i.fixtureBarcode && i.fixtureBarcode.toLowerCase().includes(q)) ||
        (i.fixtureRefCode && i.fixtureRefCode.toLowerCase().includes(q))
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
      materialOwnerCost: 0,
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
      materialOwnerCost: 0,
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
    const defaultBrand = IMPLANT_BRAND_PRESETS[0]; // Biotem / AnyOne / Osstem top priority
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
    setImpFixtureBarcode(defaultBrand.defaultBarcode);
    setImpFixtureRef(defaultBrand.defaultRefCode);
    setImpFixtureLot(defaultBrand.defaultLotNumber);
    setImpBarcodeCheckedOut(true);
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
    setImpBoneDensity(isUpperJaw ? 'D3' : 'D2');
    setImpTorqueNcm(35);
    setImpIsqValue(72);
    setImpLoadingProtocol('two_stage');
    setImpSutureDate(dates.sutureRemovalDateKey || addDaysToJalaliKey(today, 8));
    setImpSutureRemoved(false);
    setImpHealingCuff(IMPLANT_HEALING_CUFF_OPTIONS[1]);
    setImpImpressionTech('open_tray');
    setImpCrownRetention('screw_retained');
    setImpBridgeSpan('');
    setImpExtraUnits([]);
    setImpExtraToothDraft('UR 5');
    setImpCreateSeparateCases(false);
    setImpWarrantyStatus('active');
    setImpFailureReason('');
    setImpReplacedBarcode('');
    setImpReplacedLot('');
    setImpReimplantDate('');
    setImpPreOpChecklist({
      cbctBoneVerified: true,
      nerveSinusClearance: true,
      anticoagulantChecked: true,
      diabetesHbA1cControlled: true,
      prophylacticAntibiotic: true,
    });
    setImpNotes('');
    setImplantSheetOpen(true);
  };

  const openEditImplantSheet = (im: ImplantCase) => {
    const foundPat = patients.find((p) => p.id === im.patientId) ?? null;
    const matchedPreset = IMPLANT_BRAND_PRESETS.find((b) => b.brand === im.brand);
    const isPresetBrand = Boolean(matchedPreset);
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
    setImpFixtureBarcode(im.fixtureBarcode || matchedPreset?.defaultBarcode || '');
    setImpFixtureRef(im.fixtureRefCode || matchedPreset?.defaultRefCode || '');
    setImpFixtureLot(im.fixtureLotNumber || matchedPreset?.defaultLotNumber || '');
    setImpBarcodeCheckedOut(Boolean(im.barcodeCheckedOut));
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
    setImpBoneDensity(im.boneDensity || 'D2');
    setImpTorqueNcm(im.insertionTorqueNcm ?? 35);
    setImpIsqValue(im.isqValue ?? 72);
    setImpLoadingProtocol(im.loadingProtocol || 'two_stage');
    setImpSutureDate(im.sutureRemovalDateKey || addDaysToJalaliKey(im.surgeryDateKey, 8));
    setImpSutureRemoved(Boolean(im.sutureRemoved));
    setImpHealingCuff(im.healingCuffSpec || IMPLANT_HEALING_CUFF_OPTIONS[1]);
    setImpImpressionTech(im.impressionTechnique || 'open_tray');
    setImpCrownRetention(im.crownRetentionType || 'screw_retained');
    setImpBridgeSpan(im.bridgeSpanTeeth || '');
    setImpExtraUnits(im.extraUnits || []);
    setImpCreateSeparateCases(false);
    setImpWarrantyStatus(im.warrantyStatus || 'active');
    setImpFailureReason(im.failureReason || '');
    setImpReplacedBarcode(im.replacedFixtureBarcode || '');
    setImpReplacedLot(im.replacedFixtureLot || '');
    setImpReimplantDate(im.reimplantDateKey || '');
    setImpPreOpChecklist(
      im.preOpChecklist || {
        cbctBoneVerified: true,
        nerveSinusClearance: true,
        anticoagulantChecked: true,
        diabetesHbA1cControlled: true,
        prophylacticAntibiotic: true,
      }
    );
    setImpNotes(im.notes);
    setImplantSheetOpen(true);
  };

  const handleSelectImplantBrandPreset = (presetBrand: string) => {
    setImpBrandChoice(presetBrand);
    if (presetBrand === CUSTOM_OTHER_VALUE) return;
    const found = IMPLANT_BRAND_PRESETS.find((b) => b.brand === presetBrand);
    if (!found) return;
    setImpSize(found.defaultSize);
    setImpFixtureBarcode(found.defaultBarcode);
    setImpFixtureRef(found.defaultRefCode);
    setImpFixtureLot(found.defaultLotNumber);
    setImpFixtureOwnerCost(found.defaultFixtureOwnerCost);
    setImpLabCost(found.defaultLabCost);

    const nextItems = impSurgeryItems.map((it) => {
      if (it.category === 'fixture_surgery') {
        return {
          ...it,
          title: `جراحی کاشت فیکسچر (${found.brand})`,
          brandOrSpec: `${found.defaultSize} — فقط فیکسچر با مالک (مطب)`,
          patientFee: found.defaultSurgeryPatientFee,
          materialOwnerCost: found.defaultFixtureOwnerCost,
        };
      }
      if (it.category === 'prosthetic_stage') {
        return {
          ...it,
          patientFee: found.defaultCrownPatientFee,
          materialOwnerCost: 0,
          labCost: found.defaultLabCost,
        };
      }
      return {
        ...it,
        materialOwnerCost: 0,
      };
    });
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
  };

  const handleApplyScannedBarcodeToForm = (scanRes: ScannedImplantBarcodeResult) => {
    triggerHaptic('success');
    setImpFixtureBarcode(scanRes.barcode);
    setImpFixtureRef(scanRes.refCode || '');
    setImpFixtureLot(scanRes.lotNumber || '');
    setImpBarcodeCheckedOut(true);

    if (scanRes.matchedPreset) {
      handleSelectImplantBrandPreset(scanRes.matchedPreset.brand);
      setImpFixtureBarcode(scanRes.barcode);
      setImpFixtureRef(scanRes.refCode || scanRes.matchedPreset.defaultRefCode);
      setImpFixtureLot(scanRes.lotNumber || scanRes.matchedPreset.defaultLotNumber);
    } else if (scanRes.brand) {
      const existsInPresets = IMPLANT_BRAND_PRESETS.some((b) => b.brand === scanRes.brand);
      if (existsInPresets) {
        handleSelectImplantBrandPreset(scanRes.brand);
      } else {
        setImpBrandChoice(CUSTOM_OTHER_VALUE);
        setImpCustomBrand(scanRes.brand);
      }
      if (scanRes.size) setImpSize(scanRes.size);
    }
    setFeedback(
      `بارکد فیکسچر (${scanRes.barcode} · ${scanRes.brand || ''}) اسکن و در فرم کاشت جایگذاری شد.`
    );
  };

  const handleFixtureBarcodeCheckout = async (
    targetCase: ImplantCase,
    scanRes: ScannedImplantBarcodeResult
  ) => {
    let matchedInv =
      inventory.find(
        (inv) => inv.barcode && inv.barcode.replace(/\s+/g, '') === scanRes.barcode.replace(/\s+/g, '')
      ) ||
      inventory.find(
        (inv) =>
          inv.brand &&
          (inv.brand.toLowerCase().includes(targetCase.brand.toLowerCase()) ||
            inv.name.toLowerCase().includes(targetCase.brand.toLowerCase()))
      );

    let inventoryDeductedMsg = '';
    if (matchedInv) {
      try {
        await upsertInventory(
          {
            ...matchedInv,
            quantity: Math.max(0, matchedInv.quantity - 1),
            barcode: matchedInv.barcode || scanRes.barcode,
            refCode: matchedInv.refCode || scanRes.refCode,
            lotNumber: matchedInv.lotNumber || scanRes.lotNumber,
          },
          { skipConfirmation: true }
        );
        inventoryDeductedMsg = ` و ۱ عدد از موجودی انبار (${matchedInv.name}) کسر شد`;
      } catch {
        // non-blocking inventory update
      }
    } else if (scanRes.matchedPreset) {
      // Auto-register preset barcode in inventory if not yet present, with 1 unit deducted
      try {
        const createdInv = await upsertInventory(
          {
            name: `فیکسچر ایمپلنت ${scanRes.matchedPreset.brand} (${scanRes.size || scanRes.matchedPreset.defaultSize})`,
            category: 'ایمپلنت و قطعات',
            brand: scanRes.matchedPreset.brand,
            sizeSpec: scanRes.size || scanRes.matchedPreset.defaultSize,
            barcode: scanRes.barcode,
            refCode: scanRes.refCode || scanRes.matchedPreset.defaultRefCode,
            lotNumber: scanRes.lotNumber || scanRes.matchedPreset.defaultLotNumber,
            quantity: 9,
            minQuantity: 3,
            unit: 'عدد',
            expiryKey: '1407/12/29',
            supplier: `نمایندگی ${scanRes.matchedPreset.brand}`,
          },
          { skipConfirmation: true }
        );
        matchedInv = createdInv;
        inventoryDeductedMsg = ` و قلم بارکد در انبار تعریف و ۱ عدد خروجی ثبت شد`;
      } catch {
        // non-blocking
      }
    }

    const updatedItems = ensureImplantSurgeryItems(targetCase).map((it) =>
      it.category === 'fixture_surgery' ? { ...it, done: true } : it
    );

    await upsertImplant(
      {
        ...targetCase,
        brand: scanRes.matchedPreset?.brand || targetCase.brand,
        implantSize: scanRes.size || targetCase.implantSize,
        fixtureBarcode: scanRes.barcode,
        fixtureRefCode: scanRes.refCode,
        fixtureLotNumber: scanRes.lotNumber,
        barcodeCheckedOut: true,
        barcodeCheckedOutAt: today,
        barcodeCheckedOutBy: activeStaff.name,
        linkedInventoryId: matchedInv?.id || targetCase.linkedInventoryId,
        surgeryItems: updatedItems,
      },
      { skipConfirmation: true }
    );

    triggerHaptic('success');
    setBarcodeCheckoutTargetCase(null);
    setFeedback(
      `خروجی فیکسچر با بارکد ${scanRes.barcode} برای ${targetCase.patientName} ثبت شد${inventoryDeductedMsg}.`
    );
  };

  const handleSelectOsseoProtocol = (
    protoOrId: string | { id: string; months: number },
    baseSurgeryDate = surgeryDate
  ) => {
    const targetId = typeof protoOrId === 'string' ? protoOrId : protoOrId.id;
    const proto =
      OSSEOINTEGRATION_PROTOCOLS.find((p) => p.id === targetId) ?? OSSEOINTEGRATION_PROTOCOLS[0];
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

  const openSessionPaymentModal = (
    im: ImplantCase,
    defaultStage?: ImplantStage,
    defaultKind: 'payment' | 'check' | 'installment' | 'guarantee_check' = 'payment'
  ) => {
    const stageToUse = defaultStage || im.stage;
    const stageLabel =
      IMPLANT_STEPS.find((s) => s.id === stageToUse)?.label || 'جراحی ایمپلنت';
    const stageDoc = im.stageDoctors?.[stageToUse] || im.doctorName;
    const econ = computeImplantCaseEconomics(im, staff);
    const stageItemsFee = econ.itemRows
      .filter((r) => r.stageTag === stageToUse)
      .reduce((s, r) => s + r.patientFee, 0);
    const baseRemaining =
      stageItemsFee > 0 && stageItemsFee <= econ.remainingPatientBalance
        ? stageItemsFee
        : econ.remainingPatientBalance;
    const suggestedAmount =
      defaultKind === 'guarantee_check'
        ? Math.round(Math.max(econ.remainingPatientBalance, 10000000) * 1.2)
        : baseRemaining;

    setSessionPayModalCase(im);
    setSessionPayDocKind(defaultKind);
    setSessionPayStage(stageToUse);
    setSessionPayTitle(
      defaultKind === 'check'
        ? `چک مرحله ${stageLabel} ایمپلنت (${im.brand})`
        : defaultKind === 'installment'
        ? `قسط مرحله ${stageLabel} ایمپلنت (${im.brand})`
        : defaultKind === 'guarantee_check'
        ? `چک ضمانت ۱۲۰٪ ایمپلنت (${im.brand})`
        : `دریافتی جلسه ${stageLabel} (${im.brand})`
    );
    setSessionPayAmount(suggestedAmount);
    setSessionPayDate(today);
    setSessionPayDueDate(addDaysToJalaliKey(today, 30));
    setSessionPayMethod('pos');
    setSessionPayBankName('ملت');
    setSessionPayCheckNumber('');
    setSessionPayInstallmentMonths(3);
    setSessionPayReminderDays(3);
    setSessionPayDoctor(stageDoc);
    setSessionPayNote('');
  };

  const handleSaveImplantSessionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionPayModalCase || sessionPayAmount <= 0) return;

    // 1) If Check, Guarantee Check, or Multi-Month Installment Plan was chosen:
    // Record directly in clinic financials with smart due-date reminders.
    // Remember: Doctor share is 100% based on performed work and NEVER affected by patient checks/installments!
    if (sessionPayDocKind !== 'payment') {
      if (sessionPayDocKind === 'installment' && sessionPayInstallmentMonths > 1) {
        const planId = `plan-imp-${Date.now().toString(36)}`;
        const perMonth = Math.round(sessionPayAmount / sessionPayInstallmentMonths);
        for (let i = 0; i < sessionPayInstallmentMonths; i++) {
          const isLast = i === sessionPayInstallmentMonths - 1;
          const stepAmount = isLast
            ? Math.max(0, sessionPayAmount - perMonth * (sessionPayInstallmentMonths - 1))
            : perMonth;
          const stepDue = addDaysToJalaliKey(sessionPayDueDate, i * 30);
          await upsertFinancial(
            {
              patientId: sessionPayModalCase.patientId,
              patientName: sessionPayModalCase.patientName,
              doctorName: sessionPayDoctor || sessionPayModalCase.doctorName,
              toothPalmer: sessionPayModalCase.toothPalmer,
              kind: 'installment',
              title: `قسط ${toPersianDigits(i + 1)} از ${toPersianDigits(
                sessionPayInstallmentMonths
              )} — ایمپلنت دندان ${formatPalmerUnicode(sessionPayModalCase.toothPalmer)} (${
                sessionPayModalCase.brand
              })`,
              amount: stepAmount,
              issueDateKey: sessionPayDate,
              dueDateKey: stepDue,
              status: 'pending',
              bankName: '',
              checkNumber: '',
              installmentPlanId: planId,
              installmentAmountEach: perMonth,
              installmentTotalCount: sessionPayInstallmentMonths,
              installmentPaidCount: 0,
              reminderDaysBefore: sessionPayReminderDays,
              notes:
                sessionPayNote.trim() ||
                `تقسیط مرحله ایمپلنت ${sessionPayModalCase.brand} (کارکرد پزشک مستقل از اقساط بیمار است)`,
            },
            { skipConfirmation: true }
          );
        }
        triggerHaptic('success');
        setFeedback(
          `${toPersianDigits(sessionPayInstallmentMonths)} قسط ماهانه ایمپلنت (جمعاً ${formatToman(
            sessionPayAmount
          )}) با یادآور هوشمند سررسید در بخش مالی ثبت شد.`
        );
        setSessionPayModalCase(null);
        return;
      }

      await upsertFinancial(
        {
          patientId: sessionPayModalCase.patientId,
          patientName: sessionPayModalCase.patientName,
          doctorName: sessionPayDoctor || sessionPayModalCase.doctorName,
          toothPalmer: sessionPayModalCase.toothPalmer,
          kind: sessionPayDocKind,
          title: `${sessionPayTitle.trim() || 'سند مرحله ایمپلنت'} · دندان ${formatPalmerUnicode(
            sessionPayModalCase.toothPalmer
          )}`,
          amount: sessionPayAmount,
          issueDateKey: sessionPayDate,
          dueDateKey: sessionPayDueDate,
          status: 'pending',
          bankName:
            sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check'
              ? sessionPayBankName.trim() || 'ملت'
              : '',
          checkNumber:
            sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check'
              ? sessionPayCheckNumber.trim()
              : '',
          backedTotalAmount:
            sessionPayDocKind === 'guarantee_check'
              ? Math.round(sessionPayAmount / 1.2)
              : undefined,
          reminderDaysBefore: sessionPayReminderDays,
          notes:
            sessionPayNote.trim() ||
            `ثبت‌شده از مرحله ایمپلنت ${sessionPayModalCase.brand} (کارکرد پزشک صرفاً بر اساس کار انجام‌شده است)`,
        },
        { skipConfirmation: true }
      );

      triggerHaptic('success');
      setFeedback(
        `${
          sessionPayDocKind === 'check'
            ? 'چک صیادی مرحله ایمپلنت'
            : sessionPayDocKind === 'guarantee_check'
            ? 'چک ضمانت ۱۲۰٪ ایمپلنت'
            : 'قسط مرحله ایمپلنت'
        } (${formatToman(sessionPayAmount)}) با یادآور سررسید ${formatJalaliDisplay(
          sessionPayDueDate
        )} در مالی ثبت شد.`
      );
      setSessionPayModalCase(null);
      return;
    }

    // 2) Immediate Cash / Card / POS / Transfer Payment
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

  const handleClearImplantFinancialItem = async (im: ImplantCase, fin: FinancialItem) => {
    if (fin.status === 'paid') return;
    await upsertFinancial(
      {
        ...fin,
        status: 'paid',
        installmentPaidCount: fin.installmentTotalCount || 1,
      },
      { skipConfirmation: true }
    );

    // If it's a check or installment (not a guarantee check), clearing it settles patient debt on this implant case
    if (fin.kind === 'check' || fin.kind === 'installment') {
      const newSessionPay: ImplantSessionPayment = {
        id: `pay-clr-${Date.now().toString(36)}`,
        stageTag: im.stage,
        sessionTitle: `وصول ${fin.kind === 'check' ? 'چک صیادی' : 'قسط'}: ${fin.title}`,
        amount: fin.amount,
        dateKey: today,
        paymentMethod: 'transfer',
        doctorName: fin.doctorName || im.doctorName,
        linkedFinancialId: fin.id,
        note: fin.checkNumber ? `شماره سند: ${fin.checkNumber}` : 'وصول شده در مالی',
      };
      const nextPayments = [...(im.sessionPayments || []), newSessionPay];
      const sumSessions = nextPayments.reduce((s, p) => s + p.amount, 0);
      const nextPaid = Math.max((im.paidAmount || 0) + fin.amount, sumSessions);
      await upsertImplant(
        {
          ...im,
          paidAmount: nextPaid,
          sessionPayments: nextPayments,
        },
        { skipConfirmation: true }
      );
    }

    triggerHaptic('success');
    setFeedback(
      `${fin.title} (${formatToman(fin.amount)}) وصول شد و در دریافتی پرونده ایمپلنت ${im.patientName} منظور گردید.`
    );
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

  const handleAddExtraImplantUnit = () => {
    const matchedPreset = IMPLANT_BRAND_PRESETS.find((b) => b.brand === resolvedImpBrand);
    const unitId = `exu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const unitFixtureCost = matchedPreset?.defaultFixtureOwnerCost ?? impFixtureOwnerCost ?? 4200000;
    const unitSurgeryFee = matchedPreset?.defaultSurgeryPatientFee ?? 11000000;
    const newUnit: ImplantExtraUnit = {
      id: unitId,
      toothPalmer: impExtraToothDraft || 'UR 5',
      implantSize: impSize || matchedPreset?.defaultSize || '4.0 × 10 mm',
      fixtureBarcode: matchedPreset?.defaultBarcode || impFixtureBarcode,
      fixtureRefCode: matchedPreset?.defaultRefCode || impFixtureRef,
      fixtureLotNumber: matchedPreset?.defaultLotNumber || impFixtureLot,
      fixtureOwnerCost: unitFixtureCost,
    };
    const nextExtra = [...impExtraUnits, newUnit];
    setImpExtraUnits(nextExtra);

    // If keeping bundled in one multi-unit case, also add the extra fixture surgery row so doctor share & owner fixture cost are calculated accurately
    if (!impCreateSeparateCases) {
      const srgRow: ImplantSurgeryItem = {
        id: `srg-${unitId}`,
        presetId: 'adj-fixture-surgery',
        category: 'fixture_surgery',
        title: `جراحی کاشت پایه همزمان دندان ${formatPalmerUnicode(newUnit.toothPalmer)} (${resolvedImpBrand})`,
        brandOrSpec: `${newUnit.implantSize} — فقط فیکسچر با مطب`,
        quantity: 1,
        unit: 'واحد',
        patientFee: unitSurgeryFee,
        materialOwnerCost: unitFixtureCost,
        labCost: 0,
        doctorName: impStageDoctors.surgery || impDoctor,
        dateKey: surgeryDate || today,
        stageTag: 'surgery',
        done: true,
      };
      const nextItems = [...impSurgeryItems, srgRow];
      setImpSurgeryItems(nextItems);
      recalcImplantFormTotals(nextItems);
    }
    triggerHaptic('selection');
  };

  const handleRemoveExtraImplantUnit = (unitId: string) => {
    setImpExtraUnits((prev) => prev.filter((u) => u.id !== unitId));
    const nextItems = impSurgeryItems.filter((it) => it.id !== `srg-${unitId}`);
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
  };

  const handleSyncImplantToLabOrder = async (im: ImplantCase) => {
    if (!canManageLab && !canManageImplant) return;
    const items = ensureImplantSurgeryItems(im);
    const prosthoRow = items.find((it) => it.category === 'prosthetic_stage');
    const prosthoDoc =
      prosthoRow?.doctorName ||
      im.stageDoctors?.impression ||
      im.stageDoctors?.lab ||
      im.doctorName;
    const labSettlementCost = prosthoRow?.labCost || im.labCost || 3200000;
    const patientCrownCharge = prosthoRow?.patientFee || 9500000;
    const targetLabName = im.labName || activeLabs[0]?.name || 'لابراتوار تخصصی ایمپلنت نوین';
    const existingLabOrder = im.linkedLabOrderId
      ? labOrders.find((l) => l.id === im.linkedLabOrderId)
      : labOrders.find(
          (l) => l.patientId === im.patientId && l.toothPalmer === im.toothPalmer
        );

    const impTechLabel =
      IMPLANT_IMPRESSION_TECHNIQUES.find((t) => t.id === (im.impressionTechnique || 'open_tray'))
        ?.shortLabel || 'تری باز (Open Tray)';
    const retentionLabel =
      im.crownRetentionType === 'cement_retained' ? 'سمان‌شونده' : 'پیچ‌شونده (Screw-Retained)';
    const unitCount = 1 + (im.extraUnits?.length || 0);
    const toothDisplay =
      im.extraUnits && im.extraUnits.length > 0
        ? [im.toothPalmer, ...im.extraUnits.map((u) => u.toothPalmer)].join(' + ')
        : im.toothPalmer;

    const savedLab = await upsertLabOrder(
      {
        id: existingLabOrder?.id,
        patientId: im.patientId,
        patientName: im.patientName,
        toothPalmer: toothDisplay,
        doctorName: prosthoDoc,
        labName: targetLabName,
        labType: 'fixed',
        workType: `روکش ایمپلنت ${retentionLabel} (${im.brand})`,
        material: im.crownMaterial || 'زیرکونیا مالتی‌لیر ایمپلنت',
        shade: im.crownShade || 'A2',
        shadeSystem: 'VITA Classical',
        unitCount,
        pipelineId: 'implant_prosthesis',
        subStepIndex: 1,
        trackingCode: existingLabOrder?.trackingCode || generateLabTrackingCode(),
        sendDateKey: im.labOrderDateKey || today,
        dueDateKey: im.deliveryDateKey || addDaysToJalaliKey(today, 6),
        receivedDateKey: '',
        cost: labSettlementCost,
        patientCharge: patientCrownCharge,
        stage: 'sent',
        reminderDaysBefore: im.reminderDaysBefore || 2,
        paymentStatus: existingLabOrder?.paymentStatus || 'unpaid',
        notes: `سفارش مستقیم از ماژول ایمپلنت · تکنیک قالب‌گیری: ${impTechLabel} · اباتمنت: ${
          im.abutmentType || 'Ti-Base'
        } · سایز فیکسچر: ${im.implantSize || 'استاندارد'}${
          im.bridgeSpanTeeth ? ` · ${im.bridgeSpanTeeth}` : ''
        }`,
      },
      { skipConfirmation: true }
    );

    const nextStage: ImplantStage =
      im.stage === 'impression' || im.stage === 'healing' ? 'lab' : im.stage;
    await upsertImplant(
      {
        ...im,
        linkedLabOrderId: savedLab.id,
        stage: nextStage,
      },
      { skipConfirmation: true }
    );

    triggerHaptic('success');
    setFeedback(
      `سفارش روکش ایمپلنت ${im.patientName} با کد رهگیری ${savedLab.trackingCode} مستقیماً در ماژول لابراتوار (${targetLabName}) ثبت و همگام‌سازی شد.`
    );
  };

  const openImplantPassportSlip = (im: ImplantCase) => {
    const pat = patients.find((p) => p.id === im.patientId);
    const econ = computeImplantCaseEconomics(im, doctorShareRules);
    const presetMeta = IMPLANT_BRAND_PRESETS.find((b) => b.brand === im.brand);
    const boneMeta = IMPLANT_BONE_DENSITY_OPTIONS.find((d) => d.id === (im.boneDensity || 'D2'));
    const loadMeta = IMPLANT_LOADING_PROTOCOLS.find(
      (l) => l.id === (im.loadingProtocol || 'two_stage')
    );
    const impTechMeta = IMPLANT_IMPRESSION_TECHNIQUES.find(
      (t) => t.id === (im.impressionTechnique || 'open_tray')
    );
    const prosthoDoc =
      im.stageDoctors?.impression ||
      im.stageDoctors?.delivered ||
      im.doctorName;

    setPrintSlip({
      kind: 'implant_passport',
      title: 'شناسنامه بین‌المللی و کارت گارانتی ایمپلنت (Implant Passport)',
      slipNumber: `PASS-${im.id.slice(-5).toUpperCase()}`,
      dateKey: im.surgeryDateKey,
      patientName: im.patientName,
      patientPhone: pat?.phone,
      patientNationalId: pat?.nationalId,
      fileNumber: pat?.fileNumber,
      doctorName: im.doctorName,
      rows: [
        {
          label: 'برند، کشور سازنده و سیستم فیکسچر',
          value: `${im.brand}${presetMeta ? ` — ساخت ${presetMeta.country}` : ''} · سایز: ${
            im.implantSize || 'استاندارد'
          }`,
          highlight: 'primary',
        },
        {
          label: 'شماره دندان پالمر (و پایه‌های همزمان / بریج)',
          value: `${formatPalmerUnicode(im.toothPalmer)}${
            im.extraUnits && im.extraUnits.length > 0
              ? ` + پایه‌های همزمان: ${im.extraUnits
                  .map((u) => formatPalmerUnicode(u.toothPalmer))
                  .join('، ')}`
              : ''
          }${im.bridgeSpanTeeth ? ` (${im.bridgeSpanTeeth})` : ''}`,
          toothPalmer: im.toothPalmer,
        },
        {
          label: 'بارکد اصالت فیکسچر (EAN / GS1 / REF / LOT)',
          value: `EAN: ${im.fixtureBarcode || 'ثبت‌نشده'} | REF: ${
            im.fixtureRefCode || '—'
          } | LOT: ${im.fixtureLotNumber || '—'}`,
          highlight: 'success',
        },
        {
          label: 'پارامترهای جراحی و ثبات اولیه (Primary Stability)',
          value: `تراکم استخوان: ${boneMeta?.label || im.boneDensity || 'D2'} | تورک کاشت: ${toPersianDigits(
            im.insertionTorqueNcm ?? 35
          )} Ncm | عدد ثبات ISQ: ${toPersianDigits(im.isqValue ?? 72)}`,
        },
        {
          label: 'پروتکل جراحی و وضعیت بخیه',
          value: `${loadMeta?.label || 'دومرحله‌ای استاندارد'} | موعد کشیدن بخیه: ${formatJalaliDisplay(
            im.sutureRemovalDateKey || addDaysToJalaliKey(im.surgeryDateKey, 8)
          )} (${im.sutureRemoved ? 'بخیه کشیده شد ✓' : 'در انتظار'})`,
        },
        {
          label: 'مشخصات هیلینگ، قالب‌گیری و پروتز روکش',
          value: `هیلینگ: ${im.healingCuffSpec || 'استاندارد'} | قالب‌گیری: ${
            impTechMeta?.shortLabel || 'Open Tray'
          } | اباتمنت: ${im.abutmentType || 'Ti-Base'} | روکش: ${
            im.crownMaterial || 'زیرکونیا'
          } (${im.crownRetentionType === 'cement_retained' ? 'سمان‌شونده' : 'پیچ‌شونده'} · رنگ ${
            im.crownShade || 'A2'
          })`,
        },
        {
          label: 'جراح ایمپلنت و متخصص/پزشک پروتز',
          value: `جراح کاشت: ${im.doctorName} | پزشک پروتز و روکش: ${prosthoDoc} | لابراتوار: ${
            im.labName || 'تخصصی ایمپلنت'
          }`,
        },
        {
          label: 'تقویم کامل مراحل درمان (صفر تا صد)',
          value: `جراحی: ${formatJalaliDisplay(im.surgeryDateKey)} ← هیلینگ (${toPersianDigits(
            im.osseoMonths || 3
          )} ماه): ${formatJalaliDisplay(im.healingDateKey)} ← قالب‌گیری: ${formatJalaliDisplay(
            im.impressionDateKey
          )} ← تحویل روکش: ${formatJalaliDisplay(im.deliveryDateKey)}`,
        },
        {
          label: 'وضعیت گارانتی شرکتی فیکسچر',
          value:
            im.warrantyStatus === 'reimplanted_warranty'
              ? `کاشت مجدد تحت گارانتی شرکتی انجام شد ✓ (بارکد قبلی: ${
                  im.replacedFixtureBarcode || '—'
                } · تاریخ کاشت مجدد: ${
                  im.reimplantDateKey ? formatJalaliDisplay(im.reimplantDateKey) : '—'
                })`
              : im.warrantyStatus === 'failed_warranty_claim'
              ? `درخواست تعویض گارانتی شرکت (${im.failureReason || 'عدم استئواینتگریشن'})`
              : 'گارانتی اصالت و سلامت فیکسچر فعال و معتبر است ✓',
          highlight:
            im.warrantyStatus === 'failed_warranty_claim' ? 'danger' : 'success',
        },
      ],
      totalAmount: econ.totalPatientFee,
      paidAmount: econ.totalPaidByPatient,
      balanceAmount: econ.remainingPatientBalance,
      notes:
        im.notes ||
        'این شناسنامه (Implant Passport) گواهی اصالت بارکد، سری ساخت (LOT) و مشخصات فنی فیکسچر کاشته‌شده برای بیمار است. رعایت بهداشت دهان و مراجعات دوره‌ای ۶ ماهه الزامی است.',
    });
  };

  const handleSaveImplant = async (e: React.FormEvent) => {
    e.preventDefault();
    const p =
      patients.find((x) => x.id === impPatientId) ??
      impRemotePatients.find((x) => x.id === impPatientId) ??
      (impPatientSnapshot && impPatientSnapshot.id === impPatientId ? impPatientSnapshot : undefined);
    if (!p || !impTooth.trim() || !resolvedImpBrand.trim() || !impDoctor.trim() || !surgeryDate) {
      setFeedback('لطفاً تمام موارد الزامی ایمپلنت (بیمار، دندان پالمر، برند، پزشک و تاریخ جراحی) را تکمیل کنید.');
      return;
    }

    // Enforce: ONLY the fixture_surgery row has materialOwnerCost ("فقط فیکسچر با من یعنی مطب است")
    // Also if warrantyStatus === 'reimplanted_warranty', the replacement fixture from the company is free (0 extra fixture cost).
    const normalizedItems = impSurgeryItems.map((it) =>
      it.category === 'fixture_surgery'
        ? {
            ...it,
            materialOwnerCost:
              impWarrantyStatus === 'reimplanted_warranty'
                ? 0
                : Math.max(0, Number(it.materialOwnerCost || 0)),
          }
        : { ...it, materialOwnerCost: 0 }
    );

    const itemsSumFee = normalizedItems.reduce((s, it) => s + (Number(it.patientFee) || 0), 0);
    const itemsSumFixture = normalizedItems
      .filter((it) => it.category === 'fixture_surgery')
      .reduce((s, it) => s + (Number(it.materialOwnerCost) || 0), 0);
    const itemsSumLab = normalizedItems.reduce((s, it) => s + (Number(it.labCost) || 0), 0);
    const sessionSumPaid = impSessionPayments.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);

    const finalTotalCost = normalizedItems.length > 0 ? itemsSumFee : impTotalCost;
    const finalFixtureCost = normalizedItems.length > 0 ? itemsSumFixture : impFixtureOwnerCost;
    const finalLabCost = normalizedItems.length > 0 ? itemsSumLab : impLabCost;
    const finalPaidAmount = impSessionPayments.length > 0 ? sessionSumPaid : impPaidAmount;

    const prevCase = editingImplantId ? implants.find((x) => x.id === editingImplantId) : undefined;
    const unitsToDeduct = 1 + (impExtraUnits?.length || 0);
    const shouldDeductInventoryNow =
      impBarcodeCheckedOut &&
      !prevCase?.barcodeCheckedOut &&
      Boolean(impFixtureBarcode.trim());

    let matchedInvId = prevCase?.linkedInventoryId;
    if (shouldDeductInventoryNow) {
      const matchedInv =
        inventory.find(
          (inv) =>
            inv.barcode &&
            inv.barcode.replace(/\s+/g, '') === impFixtureBarcode.replace(/\s+/g, '')
        ) ||
        inventory.find(
          (inv) =>
            inv.brand &&
            inv.brand.toLowerCase().includes(resolvedImpBrand.trim().toLowerCase())
        );
      if (matchedInv && matchedInv.quantity > 0) {
        matchedInvId = matchedInv.id;
        try {
          await upsertInventory(
            {
              ...matchedInv,
              quantity: Math.max(0, matchedInv.quantity - unitsToDeduct),
              barcode: matchedInv.barcode || impFixtureBarcode.trim(),
              refCode: matchedInv.refCode || impFixtureRef.trim(),
              lotNumber: matchedInv.lotNumber || impFixtureLot.trim(),
            },
            { skipConfirmation: true }
          );
        } catch {
          // non-blocking inventory sync
        }
      }
    }

    await upsertImplant({
      id: editingImplantId,
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: impTooth,
      doctorName: impDoctor,
      brand: resolvedImpBrand.trim(),
      implantSize: impSize.trim() || undefined,
      fixtureBarcode: impFixtureBarcode.trim() || undefined,
      fixtureRefCode: impFixtureRef.trim() || undefined,
      fixtureLotNumber: impFixtureLot.trim() || undefined,
      barcodeCheckedOut: impBarcodeCheckedOut,
      barcodeCheckedOutAt: impBarcodeCheckedOut
        ? prevCase?.barcodeCheckedOutAt || today
        : undefined,
      barcodeCheckedOutBy: impBarcodeCheckedOut
        ? prevCase?.barcodeCheckedOutBy || activeStaff.name
        : undefined,
      linkedInventoryId: matchedInvId,
      abutmentType: impAbutmentType.trim() || undefined,
      crownMaterial: impCrownMaterial.trim() || undefined,
      crownShade: impCrownShade.trim() || undefined,
      labName: impLabName.trim() || undefined,
      osseoMonths: impOsseoMonths,
      protocolId: impProtocolId,
      fixtureCost: finalFixtureCost || undefined,
      labCost: finalLabCost || undefined,
      totalCost: finalTotalCost || undefined,
      paidAmount: finalPaidAmount || undefined,
      stageDoctors: Object.keys(impStageDoctors).length > 0 ? impStageDoctors : undefined,
      surgeryItems: normalizedItems.length > 0 ? normalizedItems : undefined,
      sessionPayments: impSessionPayments.length > 0 ? impSessionPayments : undefined,
      surgeryDateKey: surgeryDate,
      healingDateKey: healingDate,
      impressionDateKey: impressionDate,
      labOrderDateKey: labOrderDate,
      deliveryDateKey: deliveryDate,
      stage: impStage,
      boneDensity: impBoneDensity,
      insertionTorqueNcm: impTorqueNcm,
      isqValue: impIsqValue,
      loadingProtocol: impLoadingProtocol,
      sutureRemovalDateKey: impSutureDate || addDaysToJalaliKey(surgeryDate, 8),
      sutureRemoved: impSutureRemoved,
      healingCuffSpec: impHealingCuff,
      impressionTechnique: impImpressionTech,
      crownRetentionType: impCrownRetention,
      linkedLabOrderId: prevCase?.linkedLabOrderId,
      bridgeSpanTeeth: impBridgeSpan.trim() || undefined,
      extraUnits: !impCreateSeparateCases && impExtraUnits.length > 0 ? impExtraUnits : undefined,
      warrantyStatus: impWarrantyStatus,
      failureReason: impWarrantyStatus !== 'active' ? impFailureReason.trim() || undefined : undefined,
      replacedFixtureBarcode:
        impWarrantyStatus !== 'active' ? impReplacedBarcode.trim() || undefined : undefined,
      replacedFixtureLot:
        impWarrantyStatus !== 'active' ? impReplacedLot.trim() || undefined : undefined,
      reimplantDateKey:
        impWarrantyStatus === 'reimplanted_warranty' ? impReimplantDate || today : undefined,
      preOpChecklist: impPreOpChecklist,
      reminderDaysBefore: impRemDays,
      notes: impNotes.trim(),
    });

    // If user chose to create separate implant cases for each extra simultaneous tooth unit
    if (!editingImplantId && impCreateSeparateCases && impExtraUnits.length > 0) {
      const matchedPreset = IMPLANT_BRAND_PRESETS.find((b) => b.brand === resolvedImpBrand);
      for (const exUnit of impExtraUnits) {
        const unitItems = buildDefaultSurgeryItemsForBrand(
          resolvedImpBrand.trim(),
          exUnit.implantSize,
          impDoctor,
          surgeryDate,
          healingDate,
          impressionDate,
          exUnit.fixtureOwnerCost,
          matchedPreset?.defaultSurgeryPatientFee ?? 11000000,
          matchedPreset?.defaultCrownPatientFee ?? 8500000,
          matchedPreset?.defaultLabCost ?? 3000000
        );
        await upsertImplant(
          {
            patientId: p.id,
            patientName: p.fullName,
            toothPalmer: exUnit.toothPalmer,
            doctorName: impDoctor,
            brand: resolvedImpBrand.trim(),
            implantSize: exUnit.implantSize,
            fixtureBarcode: exUnit.fixtureBarcode,
            fixtureRefCode: exUnit.fixtureRefCode,
            fixtureLotNumber: exUnit.fixtureLotNumber,
            barcodeCheckedOut: impBarcodeCheckedOut,
            barcodeCheckedOutAt: impBarcodeCheckedOut ? today : undefined,
            barcodeCheckedOutBy: impBarcodeCheckedOut ? activeStaff.name : undefined,
            abutmentType: impAbutmentType.trim() || undefined,
            crownMaterial: impCrownMaterial.trim() || undefined,
            crownShade: impCrownShade.trim() || undefined,
            labName: impLabName.trim() || undefined,
            osseoMonths: impOsseoMonths,
            protocolId: impProtocolId,
            fixtureCost: exUnit.fixtureOwnerCost,
            labCost: matchedPreset?.defaultLabCost ?? 3000000,
            totalCost: unitItems.reduce((s, x) => s + x.patientFee, 0),
            paidAmount: 0,
            stageDoctors: Object.keys(impStageDoctors).length > 0 ? impStageDoctors : undefined,
            surgeryItems: unitItems,
            surgeryDateKey: surgeryDate,
            healingDateKey: healingDate,
            impressionDateKey: impressionDate,
            labOrderDateKey: labOrderDate,
            deliveryDateKey: deliveryDate,
            stage: impStage,
            boneDensity: impBoneDensity,
            insertionTorqueNcm: impTorqueNcm,
            isqValue: impIsqValue,
            loadingProtocol: impLoadingProtocol,
            sutureRemovalDateKey: impSutureDate || addDaysToJalaliKey(surgeryDate, 8),
            sutureRemoved: impSutureRemoved,
            healingCuffSpec: impHealingCuff,
            impressionTechnique: impImpressionTech,
            crownRetentionType: impCrownRetention,
            bridgeSpanTeeth: impBridgeSpan.trim() || undefined,
            warrantyStatus: 'active',
            preOpChecklist: impPreOpChecklist,
            reminderDaysBefore: impRemDays,
            notes: impNotes.trim(),
          },
          { skipConfirmation: true }
        );
      }
    }

    setImplantSheetOpen(false);
    setEditingImplantId(undefined);
    setImpNotes('');
    setFeedback(
      editingImplantId
        ? `ایمپلنت ${p.fullName} ویرایش شد.`
        : shouldDeductInventoryNow
        ? `ایمپلنت ${p.fullName} (${formatPalmerUnicode(impTooth)}) با بارکد خروجی ${impFixtureBarcode} ثبت و ${toPersianDigits(unitsToDeduct)} عدد از انبار کسر شد.`
        : `ایمپلنت ${p.fullName} (${formatPalmerUnicode(impTooth)}) با خط روند و هزینه فیکسچر مالک ثبت شد.`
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
        mode === 'lab' ? 'جستجو بیمار، پزشک یا لابراتوار...' : 'جستجو بیمار، پزشک یا برند ایمپلنت...'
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

      {/* ==================== LAB ORDERS CARDS (COMPACT, ZERO-OVERLAP, CONNECTED STEP DOTS TIMELINE) ==================== */}
      {mode === 'lab' &&
        activeChip !== 'doctor_lab' &&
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
                  {/* COMPACT COLLAPSED HEADER (Zero overlap, connected circular progress timeline) */}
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
                    className="px-3 py-2.5 space-y-2 cursor-pointer hover:bg-slate-50/50 transition"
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
                            {l.labName || 'لابراتوار نامشخص'} · پزشک: {l.doctorName}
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

                    {/* LINE 2: Work + Units + Palmer + Real Shade Dot + Remake | Separated Lab Cost vs Patient Charge */}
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
                          هزینه لب: {shortToman(l.cost)}
                          {isPaid ? ' ✓' : ''}
                        </span>
                        {typeof l.patientCharge === 'number' && l.patientCharge > 0 ? (
                          <span className="block text-[9.5px] font-black text-indigo-600 whitespace-nowrap">
                            تعرفه بیمار: {shortToman(l.patientCharge)} · تحویل {formatJalaliDisplay(l.dueDateKey)}
                          </span>
                        ) : (
                          <span
                            className={`block text-[9.5px] font-bold whitespace-nowrap ${
                              isOverdue ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            تحویل: {formatJalaliDisplay(l.dueDateKey)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* CONNECTED CIRCULAR STEP TIMELINE (Matches screenshot timeline style 100%) */}
                    <div className="pt-0.5 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        {pipe.steps.map((st, idx) => {
                          const isDone = idx < curSubIdx;
                          const isCurrent = idx === curSubIdx;
                          return (
                            <React.Fragment key={st.id}>
                              <div className="flex flex-col items-center gap-0.5">
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition ${
                                    isDone
                                      ? 'bg-emerald-500 text-white'
                                      : isCurrent
                                      ? isOverdue
                                        ? 'bg-rose-600 text-white ring-2 ring-rose-100'
                                        : 'bg-pink-600 text-white ring-2 ring-pink-100'
                                      : 'bg-slate-100 text-slate-400'
                                  }`}
                                >
                                  {isDone ? (
                                    <Check className="w-3 h-3" />
                                  ) : isCurrent ? (
                                    <CircleDot className="w-3.5 h-3.5" />
                                  ) : (
                                    toPersianDigits(idx + 1)
                                  )}
                                </div>
                              </div>
                              {idx < pipe.steps.length - 1 && (
                                <div
                                  className={`flex-1 h-0.5 rounded-full ${
                                    idx < curSubIdx ? 'bg-emerald-400' : 'bg-slate-100'
                                  }`}
                                />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                      <div
                        className="grid gap-1 text-[8.5px] font-black text-center leading-tight"
                        style={{ gridTemplateColumns: `repeat(${pipe.steps.length}, minmax(0, 1fr))` }}
                      >
                        {pipe.steps.map((st, idx) => {
                          const isDone = idx < curSubIdx;
                          const isCurrent = idx === curSubIdx;
                          return (
                            <span
                              key={st.id}
                              className={`truncate ${
                                isCurrent
                                  ? 'text-pink-700'
                                  : isDone
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {st.shortLabel}
                            </span>
                          );
                        })}
                      </div>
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

                      {/* Metadata Strip: Separated Lab Cost vs Patient Tariff, Send Date, Material, Shade, Settlement */}
                      <div className="rounded-xl bg-white border border-slate-200/70 px-2.5 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px]">
                        <div>
                          <span className="block text-slate-400 font-bold">هزینه ساخت لب (تسویه با لب)</span>
                          <span className="font-black text-pink-700 tabular-nums">
                            {formatToman(l.cost)} ({isPaid ? 'تسویه‌شده ✓' : 'بدهکار به لب'})
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 font-bold">تعرفه پروتز بیمار (مجزا)</span>
                          <span className="font-black text-indigo-700 tabular-nums">
                            {l.patientCharge ? formatToman(l.patientCharge) : 'در پرونده مالی بیمار'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 font-bold">جنس و رنگ (Shade)</span>
                          <span className="font-black text-slate-800 inline-flex items-center gap-1 flex-wrap">
                            <span>{l.material || '—'}</span>
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-slate-300 inline-block"
                              style={{ backgroundColor: shadeHex }}
                            />
                            <span className="dir-ltr">{l.shade}</span>
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 font-bold">تاریخ ارسال و پزشک</span>
                          <span className="font-black text-slate-800 tabular-nums">
                            {formatJalaliDisplay(l.sendDateKey)} · {l.doctorName}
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
                                { label: 'هزینه ساخت لابراتوار (تسویه لب)', value: formatToman(l.cost) },
                                ...(l.patientCharge
                                  ? [{ label: 'تعرفه پروتز بیمار (مجزا)', value: formatToman(l.patientCharge) }]
                                  : []),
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

      {/* ==================== PER-DOCTOR LAB COST LEDGER & SHARE IMPACT (هزینه لب پزشکان و اثر روی سهم مالک) ==================== */}
      {mode === 'lab' && activeChip === 'doctor_lab' && (
        <div className="space-y-3">
          <div className="rounded-[20px] bg-gradient-to-l from-pink-50 via-white to-indigo-50 border border-pink-200/80 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-black text-slate-900">
                  لیست تفکیکی هزینه لابراتوار هر پزشک (تاثیر مستقیم بر سهم پزشک، تسویه لابراتوار و سهم مالک)
                </h3>
                <p className="text-[10.5px] font-bold text-slate-500 mt-0.5 leading-relaxed">
                  هزینه ساخت لابراتوار (تسویه با لب) کاملاً از تعرفه پروتز بیمار جداست. در این بخش ریز تمامی کارهای لابراتواری هر پزشک و اثر دقیق کسر هزینه لب روی سهم پزشک و سهم دکتر مهدی امیری (مالک) قابل بررسی و چاپ است.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-pink-600 text-white text-[10px] font-black shrink-0 tabular-nums">
                {toPersianDigits(perDoctorLabLedger.length)} پزشک
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <div className="rounded-xl bg-white/95 border border-pink-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">کل هزینه ساخت لابراتوارها</span>
                <span className="block text-xs font-black text-pink-700 tabular-nums mt-0.5">
                  {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.totalLabSettlementCost, 0))}
                </span>
              </div>
              <div className="rounded-xl bg-white/95 border border-indigo-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">کل تعرفه پروتز بیماران (مجزا)</span>
                <span className="block text-xs font-black text-indigo-700 tabular-nums mt-0.5">
                  {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.totalPatientProstheticCharge, 0))}
                </span>
              </div>
              <div className="rounded-xl bg-white/95 border border-amber-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">کسر شده از سهم پزشکان</span>
                <span className="block text-xs font-black text-amber-700 tabular-nums mt-0.5">
                  {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.doctorShareDeductionImpact, 0))}
                </span>
              </div>
              <div className="rounded-xl bg-white/95 border border-emerald-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">سهم هزینه لب مالک (دکتر امیری)</span>
                <span className="block text-xs font-black text-emerald-700 tabular-nums mt-0.5">
                  {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.ownerShareDeductionImpact, 0))}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {perDoctorLabLedger.map((docRow) => {
              const isDocOpen = expandedDoctorLab[docRow.doctorName] ?? true;
              const modelBadge =
                docRow.model === 'owner_full'
                  ? 'مالک کلینیک (۱۰۰٪)'
                  : docRow.model === 'net_half'
                  ? 'نصف خالص ((کارکرد − لب) ÷ ۲)'
                  : docRow.model === 'percent'
                  ? `${toPersianDigits(docRow.percent)}٪ پس از کسر لب`
                  : 'دستمزد ثابت هر درمان';

              return (
                <div
                  key={docRow.doctorName}
                  className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] overflow-hidden"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      triggerHaptic('selection');
                      setExpandedDoctorLab((p) => ({ ...p, [docRow.doctorName]: !isDocOpen }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedDoctorLab((p) => ({ ...p, [docRow.doctorName]: !isDocOpen }));
                      }
                    }}
                    className="px-3 py-2.5 space-y-2 cursor-pointer hover:bg-slate-50/60 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-9 h-9 rounded-[13px] bg-pink-50 text-pink-600 flex items-center justify-center shrink-0">
                          <Stethoscope className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="text-[13.5px] font-black text-slate-900">{docRow.doctorName}</h4>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[9.5px] font-black">
                              {modelBadge}
                            </span>
                          </div>
                          <p className="text-[10.5px] font-bold text-slate-400 tabular-nums mt-0.5">
                            {toPersianDigits(docRow.orders.length + docRow.implantLabItems.length)} ردیف کار لابراتواری ثبت‌شده
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setPrintSlip({
                              kind: 'lab_order',
                              title: `تراز و ریز هزینه لابراتوار پزشک — ${docRow.doctorName}`,
                              slipNumber: `DLAB-${today.replace(/\//g, '')}`,
                              dateKey: today,
                              patientName: docRow.doctorName,
                              doctorName: docRow.doctorName,
                              rows: [
                                { label: 'مدل محاسبه سهم پزشک', value: modelBadge, highlight: 'primary' },
                                { label: 'کل هزینه ساخت لابراتوار (تسویه با لب)', value: formatToman(docRow.totalLabSettlementCost) },
                                { label: 'تسویه‌شده با لابراتوار', value: formatToman(docRow.paidToLab) },
                                { label: 'مانده بدهی به لابراتوار', value: formatToman(docRow.unpaidToLab) },
                                { label: 'کل تعرفه پروتز دریافتی از بیمار (مجزا)', value: formatToman(docRow.totalPatientProstheticCharge) },
                                { label: 'سهم کسر هزینه لب از پزشک', value: formatToman(docRow.doctorShareDeductionImpact) },
                                { label: 'سهم کسر هزینه لب از مالک (دکتر مهدی امیری)', value: formatToman(docRow.ownerShareDeductionImpact) },
                                ...docRow.orders.map((o) => ({
                                  label: `${o.patientName} (${o.workType} · ${o.labName})`,
                                  value: `هزینه لب: ${shortToman(o.cost)}${o.patientCharge ? ` | تعرفه بیمار: ${shortToman(o.patientCharge)}` : ''}`,
                                  toothPalmer: o.toothPalmer,
                                })),
                              ],
                              totalAmount: docRow.totalLabSettlementCost,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black flex items-center gap-1"
                        >
                          <Printer className="w-3 h-3" />
                          <span>چاپ لیست پزشک</span>
                        </button>
                        <span className="w-6.5 h-6.5 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
                          {isDocOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[10.5px] tabular-nums">
                      <div className="rounded-xl bg-pink-50/70 border border-pink-100 px-2 py-1.5">
                        <span className="block text-[9.5px] font-bold text-pink-600">کل هزینه لب پزشک</span>
                        <span className="font-black text-pink-800">{shortToman(docRow.totalLabSettlementCost)}</span>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-2 py-1.5">
                        <span className="block text-[9.5px] font-bold text-emerald-600">تسویه‌شده با لب</span>
                        <span className="font-black text-emerald-700">{shortToman(docRow.paidToLab)}</span>
                      </div>
                      <div className="rounded-xl bg-rose-50/70 border border-rose-100 px-2 py-1.5">
                        <span className="block text-[9.5px] font-bold text-rose-600">مانده به لب</span>
                        <span className="font-black text-rose-700">{shortToman(docRow.unpaidToLab)}</span>
                      </div>
                      <div className="rounded-xl bg-amber-50/70 border border-amber-100 px-2 py-1.5">
                        <span className="block text-[9.5px] font-bold text-amber-700">اثر کسر از سهم پزشک</span>
                        <span className="font-black text-amber-800">− {shortToman(docRow.doctorShareDeductionImpact)}</span>
                      </div>
                      <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 px-2 py-1.5 col-span-2 sm:col-span-1">
                        <span className="block text-[9.5px] font-bold text-indigo-700">اثر بر سهم مالک</span>
                        <span className="font-black text-indigo-800">− {shortToman(docRow.ownerShareDeductionImpact)}</span>
                      </div>
                    </div>
                  </div>

                  {isDocOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-slate-100 bg-slate-50/60 space-y-1.5">
                      {docRow.orders.length === 0 && docRow.implantLabItems.length === 0 ? (
                        <p className="text-[11px] font-bold text-slate-400 text-center py-2">
                          هیچ سفارش لابراتواری برای این پزشک ثبت نشده است.
                        </p>
                      ) : (
                        <>
                          {docRow.orders.map((ord) => (
                            <div
                              key={ord.id}
                              className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="font-black text-slate-900">{ord.patientName}</span>
                                <span className="text-slate-400">·</span>
                                <span className="font-bold text-slate-700">{ord.workType}</span>
                                <PalmerBadge code={ord.toothPalmer} accentHex="#EC4899" size="xs" />
                                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[9.5px] font-bold">
                                  {ord.labName} · {formatJalaliDisplay(ord.sendDateKey)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 tabular-nums shrink-0">
                                <span className="px-2 py-0.5 rounded-lg bg-pink-50 text-pink-700 font-black">
                                  هزینه لب: {shortToman(ord.cost)}
                                </span>
                                {ord.patientCharge ? (
                                  <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-black">
                                    تعرفه بیمار: {shortToman(ord.patientCharge)}
                                  </span>
                                ) : null}
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                                    ord.paymentStatus === 'paid'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {ord.paymentStatus === 'paid' ? 'تسویه ✓' : 'بدهکار به لب'}
                                </span>
                              </div>
                            </div>
                          ))}
                          {docRow.implantLabItems.map((impLab, idx) => (
                            <div
                              key={`${impLab.caseId}-${idx}`}
                              className="rounded-xl bg-cyan-50/50 border border-cyan-200/80 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="px-1.5 py-0.5 rounded-md bg-cyan-600 text-white text-[9px] font-black">
                                  روکش ایمپلنت
                                </span>
                                <span className="font-black text-slate-900">{impLab.patientName}</span>
                                <span className="font-bold text-slate-700">{impLab.title}</span>
                                <PalmerBadge code={impLab.toothPalmer} accentHex="#0891B2" size="xs" />
                                <span className="text-[10px] font-bold text-slate-500">
                                  {impLab.labName} · {formatJalaliDisplay(impLab.dateKey)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 tabular-nums shrink-0">
                                <span className="px-2 py-0.5 rounded-lg bg-pink-50 text-pink-700 font-black">
                                  هزینه لب: {shortToman(impLab.labCost)}
                                </span>
                                {impLab.patientFee > 0 && (
                                  <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-black">
                                    تعرفه بیمار: {shortToman(impLab.patientFee)}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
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

      {/* ==================== IMPLANT CASES & SCHEDULE (CONNECTED TIMELINE + MULTI-DOCTOR + SESSION PAYMENTS + OWNER FIXTURE RULE) ==================== */}
      {mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule') && (
        <PaginatedCardList
          items={filteredImplants}
          pageSize={30}
          emptyState={
            <div className="rounded-[24px] bg-white/95 border border-slate-200/80 p-8 text-center text-xs font-bold text-slate-400">
              هیچ پرونده ایمپلنتی در این بخش ثبت نشده است.
            </div>
          }
          renderItem={(im) => {
            const idx = Math.max(0, IMPLANT_STEPS.findIndex((s) => s.id === im.stage));
            const curStep = IMPLANT_STEPS[idx] ?? IMPLANT_STEPS[0];
            const nextStep =
              idx < IMPLANT_STEPS.length - 1 ? IMPLANT_STEPS[idx + 1] : null;
            const isOpen = expanded[im.id] ?? false;
            const pat = patients.find((p) => p.id === im.patientId);
            const econ = computeImplantCaseEconomics(im, doctorShareRules);
            const uniqueDoctors = Array.from(
              new Set([
                im.doctorName,
                ...Object.values(im.stageDoctors || {}).filter(Boolean),
                ...econ.itemRows.map((r) => r.item.doctorName).filter(Boolean),
              ])
            );

            const scheduleRows: Array<{
              id: ImplantStage;
              label: string;
              shortLabel: string;
              dateKey: string;
              doctorName: string;
            }> = [
              {
                id: 'planned',
                label: 'برنامه‌ریزی و CBCT',
                shortLabel: 'برنامه',
                dateKey: im.surgeryDateKey,
                doctorName: im.stageDoctors?.planned || im.doctorName,
              },
              {
                id: 'surgery',
                label: 'جراحی کاشت فیکسچر',
                shortLabel: 'جراحی',
                dateKey: im.surgeryDateKey,
                doctorName: im.stageDoctors?.surgery || im.doctorName,
              },
              {
                id: 'osseointegration',
                label: `جوش خوردن (${toPersianDigits(im.osseoMonths || 3)} ماهه)`,
                shortLabel: `${toPersianDigits(im.osseoMonths || 3)} ماهه`,
                dateKey: im.healingDateKey,
                doctorName: im.stageDoctors?.osseointegration || im.doctorName,
              },
              {
                id: 'healing',
                label: 'بستن هیلینگ (سکند استیج)',
                shortLabel: 'هیلینگ',
                dateKey: im.healingDateKey,
                doctorName: im.stageDoctors?.healing || im.doctorName,
              },
              {
                id: 'impression',
                label: 'قالب‌گیری ایمپلنت',
                shortLabel: 'قالب',
                dateKey: im.impressionDateKey,
                doctorName: im.stageDoctors?.impression || im.doctorName,
              },
              {
                id: 'lab',
                label: 'سفارش لابراتوار پروتز',
                shortLabel: 'سفارش لب',
                dateKey: im.labOrderDateKey,
                doctorName: im.stageDoctors?.lab || im.doctorName,
              },
              {
                id: 'delivered',
                label: 'تحویل روکش نهایی',
                shortLabel: 'روکش',
                dateKey: im.deliveryDateKey,
                doctorName: im.stageDoctors?.delivered || im.doctorName,
              },
            ];

            return (
              <div
                key={im.id}
                className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] px-3 py-2.5 space-y-2"
              >
                {/* COMPACT ROW 1: Icon | Full Name + Brand & Palmer + Multi-Doctor Badge | Stage + Chevron */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-[13px] bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Anchor className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                          {im.patientName}
                        </h3>
                        <span className="px-1.5 py-0.5 rounded-md bg-cyan-50 text-cyan-700 text-[9.5px] font-black tabular-nums">
                          پروتکل {toPersianDigits(im.osseoMonths || 3)} ماهه
                        </span>
                        {uniqueDoctors.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[9.5px] font-black">
                            چندپزشکی ({toPersianDigits(uniqueDoctors.length)} پزشک)
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-bold text-slate-400 mt-0.5 leading-tight">
                        <span className="break-words text-slate-700 font-black">{im.brand}</span>
                        {im.implantSize && <span className="dir-ltr text-slate-500">({im.implantSize})</span>}
                        <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                        {im.extraUnits && im.extraUnits.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-cyan-50 text-cyan-800 border border-cyan-200 text-[9.5px] font-black">
                            +{toPersianDigits(im.extraUnits.length)} پایه همزمان ({im.extraUnits.map((u) => formatPalmerUnicode(u.toothPalmer)).join('، ')})
                          </span>
                        )}
                        {im.bridgeSpanTeeth && (
                          <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[9.5px] font-black">
                            {im.bridgeSpanTeeth}
                          </span>
                        )}
                        <span>· جراح: {im.doctorName}</span>
                        {(im.boneDensity || im.insertionTorqueNcm || im.isqValue) && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[9.5px] font-black dir-ltr tabular-nums">
                            {im.boneDensity || 'D2'}
                            {im.insertionTorqueNcm ? ` · ${im.insertionTorqueNcm} Ncm` : ''}
                            {im.isqValue ? ` · ISQ ${im.isqValue}` : ''}
                          </span>
                        )}
                        {im.fixtureBarcode ? (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-black dir-ltr ${
                              im.barcodeCheckedOut
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            <ScanBarcode className="w-3 h-3" />
                            <span>{im.fixtureBarcode}</span>
                            {im.barcodeCheckedOut && <span className="dir-rtl">· خروجی ثبت شد ✓</span>}
                          </span>
                        ) : null}
                        {im.warrantyStatus === 'failed_warranty_claim' && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[9.5px] font-black">
                            مرجوعی گارانتی شرکت ({im.failureReason || 'عدم جوش‌خوردن'})
                          </span>
                        )}
                        {im.warrantyStatus === 'reimplanted_warranty' && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9.5px] font-black">
                            کاشت مجدد گارانتی ✓
                          </span>
                        )}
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
                      aria-label="جزئیات و خط روند ایمپلنت"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* 7-Step Horizontal Connected Progress Dots + Stage Labels (Matching Screenshot 100%) */}
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between gap-1 px-0.5">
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
                              setFeedback(`${im.patientName}: مرحله به «${st.label}» تغییر یافت.`);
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
                  <div className="grid grid-cols-7 gap-0.5 text-[8.5px] font-black text-center leading-tight">
                    {scheduleRows.map((sr, sIdx) => {
                      const isDone = sIdx < idx;
                      const isCurrent = sIdx === idx;
                      return (
                        <span
                          key={sr.id}
                          className={`truncate ${
                            isCurrent
                              ? 'text-violet-700'
                              : isDone
                              ? 'text-emerald-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {sr.shortLabel}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Dates & Financial Summary Strip (Total Patient Fee | Session Paid | Remaining | Owner Fixture Cost) */}
                <div className="space-y-1.5 pt-1.5 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-bold text-slate-500 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-cyan-600" />
                      جراحی: {formatJalaliDisplay(im.surgeryDateKey)} · هیلینگ: {formatJalaliDisplay(im.healingDateKey)} · روکش: {formatJalaliDisplay(im.deliveryDateKey)}
                    </span>
                    <span className="text-amber-700 font-black">
                      فیکسچر با مالک: {shortToman(econ.totalFixtureOwnerCost)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10.5px] tabular-nums">
                    <div className="rounded-xl bg-cyan-50/70 border border-cyan-100 px-2 py-1">
                      <span className="block text-[9px] font-bold text-cyan-700">تعرفه کل بیمار</span>
                      <span className="font-black text-cyan-900">{shortToman(econ.totalPatientFee)}</span>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-2 py-1">
                      <span className="block text-[9px] font-bold text-emerald-700">
                        دریافتی ({toPersianDigits((im.sessionPayments || []).length || (econ.totalPaidByPatient > 0 ? 1 : 0))} جلسه)
                      </span>
                      <span className="font-black text-emerald-800">{shortToman(econ.totalPaidByPatient)}</span>
                    </div>
                    <div
                      className={`rounded-xl px-2 py-1 border ${
                        econ.remainingPatientBalance > 0
                          ? 'bg-rose-50/70 border-rose-100'
                          : 'bg-emerald-50/70 border-emerald-100'
                      }`}
                    >
                      <span
                        className={`block text-[9px] font-bold ${
                          econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        مانده بیمار
                      </span>
                      <span
                        className={`font-black ${
                          econ.remainingPatientBalance > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {econ.remainingPatientBalance > 0 ? shortToman(econ.remainingPatientBalance) : 'تسویه کامل ✓'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Compact Action Row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {canManageImplant && canEditExistingRecords && nextStep && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('success');
                        void upsertImplant({ ...im, stage: nextStep.id });
                        setFeedback(`${im.patientName}: به مرحله «${nextStep.label}» منتقل شد.`);
                      }}
                      className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black transition shadow-xs"
                    >
                      مرحله بعد: {nextStep.label}
                    </button>
                  )}

                  {canManageImplant && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setBarcodeCheckoutTargetCase(im);
                        setBarcodeScannerOpen(true);
                      }}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-black flex items-center gap-1 transition ${
                        im.barcodeCheckedOut
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                      }`}
                    >
                      <ScanBarcode className="w-3.5 h-3.5" />
                      <span>
                        {im.barcodeCheckedOut
                          ? 'بارکد خروجی ثبت شد ✓ (اسکن مجدد)'
                          : 'اسکن بارکد خروجی فیکسچر (بعد کاشت)'}
                      </span>
                    </button>
                  )}

                  {canManageImplant && (
                    <button
                      type="button"
                      onClick={() => openSessionPaymentModal(im)}
                      className="px-2.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[11px] font-black flex items-center gap-1 transition"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>+ دریافتی جلسه</span>
                    </button>
                  )}

                  {canManageImplant && canEditExistingRecords && im.stage !== 'planned' && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        const nextRemoved = !im.sutureRemoved;
                        void upsertImplant(
                          {
                            ...im,
                            sutureRemoved: nextRemoved,
                            sutureRemovalDateKey:
                              im.sutureRemovalDateKey || addDaysToJalaliKey(im.surgeryDateKey, 8),
                          },
                          { skipConfirmation: true }
                        );
                        setFeedback(
                          nextRemoved
                            ? `کشیدن بخیه ایمپلنت ${im.patientName} ثبت شد ✓`
                            : `وضعیت بخیه ${im.patientName} به «در انتظار کشیدن بخیه» تغییر یافت.`
                        );
                      }}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-black flex items-center gap-1 transition ${
                        im.sutureRemoved
                          ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                          : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {im.sutureRemoved
                          ? 'بخیه کشیده شد ✓'
                          : `موعد بخیه: ${formatJalaliDisplay(
                              im.sutureRemovalDateKey || addDaysToJalaliKey(im.surgeryDateKey, 8)
                            )}`}
                      </span>
                    </button>
                  )}

                  {(canManageImplant || canManageLab) && (
                    <button
                      type="button"
                      onClick={() => void handleSyncImplantToLabOrder(im)}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-black flex items-center gap-1 transition ${
                        im.linkedLabOrderId
                          ? 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
                          : 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200 hover:bg-fuchsia-100'
                      }`}
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>
                        {im.linkedLabOrderId
                          ? 'ثبت در لابراتوار ✓ (بروزرسانی سفارش)'
                          : 'ارسال روکش به لابراتوار'}
                      </span>
                    </button>
                  )}

                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => openEditImplantSheet(im)}
                      className="px-2.5 py-2 rounded-xl bg-cyan-50 text-cyan-800 hover:bg-cyan-100 text-[11px] font-black flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>ویرایش</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setSmsTarget({
                        patientId: im.patientId,
                        patientName: im.patientName,
                        patientPhone: pat?.phone || '',
                        fileNumber: pat?.fileNumber,
                        preferredContext: 'implant',
                        customTitle: `یادآوری مرحله ایمپلنت (${curStep.label})`,
                        customMessage: `${im.patientName} عزیز، ایمپلنت دندان (${formatPalmerUnicode(im.toothPalmer)}) شما در مرحله «${curStep.label}» قرار دارد. موعد هیلینگ: ${formatJalaliDisplay(im.healingDateKey)}، قالب‌گیری: ${formatJalaliDisplay(im.impressionDateKey)}، تحویل روکش: ${formatJalaliDisplay(im.deliveryDateKey)}.`,
                      });
                    }}
                    className="px-2.5 py-2 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 text-[11px] font-black flex items-center gap-1"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    <span>پیامک</span>
                  </button>

                  {onQuickBookAppointment && im.stage !== 'delivered' && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onQuickBookAppointment({
                          patientId: im.patientId,
                          patientName: im.patientName,
                          patientPhone: pat?.phone || '',
                          notes: `جلسه ایمپلنت (${nextStep ? nextStep.label : curStep.label}) · دندان ${formatPalmerUnicode(im.toothPalmer)} · برند ${im.brand}`,
                        });
                      }}
                      className="px-2.5 py-2 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 text-[11px] font-black flex items-center gap-1"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>نوبت جلسه</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openImplantPassportSlip(im)}
                    className="px-2.5 py-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100 text-[11px] font-black flex items-center gap-1"
                    title="چاپ شناسنامه بین‌المللی و کارت گارانتی ایمپلنت بیمار"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>پاسپورت ایمپلنت (گارانتی)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPrintSlip({
                        kind: 'pre_invoice',
                        title: 'پرونده جراحی، مراحل و مالی ایمپلنت',
                        slipNumber: `IMP-${im.id.slice(-5).toUpperCase()}`,
                        dateKey: im.surgeryDateKey,
                        patientName: im.patientName,
                        patientPhone: pat?.phone,
                        fileNumber: pat?.fileNumber,
                        doctorName: im.doctorName,
                        rows: [
                          {
                            label: 'برند و سایز فیکسچر',
                            value: `${im.brand}${im.implantSize ? ` (${im.implantSize})` : ''} · پروتکل ${toPersianDigits(im.osseoMonths || 3)} ماهه`,
                            highlight: 'primary',
                          },
                          {
                            label: 'شماره دندان (پالمر)',
                            value: formatPalmerUnicode(im.toothPalmer),
                            toothPalmer: im.toothPalmer,
                          },
                          {
                            label: 'اباتمنت و روکش',
                            value: `${im.abutmentType || '—'} | ${im.crownMaterial || '—'}${im.crownShade ? ` (${im.crownShade})` : ''}`,
                          },
                          {
                            label: 'زمان‌بندی مراحل صفر تا صد',
                            value: `جراحی: ${formatJalaliDisplay(im.surgeryDateKey)} | هیلینگ: ${formatJalaliDisplay(im.healingDateKey)} | قالب‌گیری: ${formatJalaliDisplay(im.impressionDateKey)} | تحویل روکش: ${formatJalaliDisplay(im.deliveryDateKey)}`,
                          },
                          ...econ.itemRows.map((r) => ({
                            label: `${r.item.title} (${r.item.doctorName})`,
                            value: `تعرفه بیمار: ${shortToman(r.patientFee)}${r.fixtureOwnerCost > 0 ? ` | فیکسچر مالک: ${shortToman(r.fixtureOwnerCost)}` : ''} | سهم پزشک: ${shortToman(r.doctorShare)}`,
                          })),
                          { label: 'دریافتی جلسات از بیمار', value: formatToman(econ.totalPaidByPatient) },
                          { label: 'مانده بدهی بیمار', value: formatToman(econ.remainingPatientBalance) },
                          { label: 'هزینه فیکسچر با مالک (دکتر مهدی امیری)', value: formatToman(econ.totalFixtureOwnerCost) },
                          { label: 'سهم خالص مالک از این ایمپلنت', value: formatToman(econ.totalOwnerNetShare) },
                        ],
                        totalAmount: econ.totalPatientFee,
                        notes: im.notes || undefined,
                      })
                    }
                    className="px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-black flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ مالی</span>
                  </button>

                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void deleteImplant(im.id)}
                      className="px-2.5 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 text-[11px] font-black transition flex items-center gap-1"
                      title="حذف (قفل رمز مدیر)"
                    >
                      <Lock className="w-3 h-3" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>

                {/* EXPANDED IMPLANT DRAWER: 7-Stage Dates + Clinical & Prosthetic Specs + Surgeries Breakdown + Session Payments */}
                {(isOpen || activeChip === 'schedule') && (
                  <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                    {/* 0) Clinical Room Metrics, Pre-Op CBCT Checklist, Prosthetic Specs & Direct Lab Link Strip */}
                    <div className="rounded-xl bg-cyan-50/40 border border-cyan-200/70 p-2.5 space-y-1.5 text-[10.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-black text-cyan-950">
                          شناسنامه جراحی، ثبات اولیه (Torque / ISQ)، مشخصات هیلینگ و پروتز روکش
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {im.preOpChecklist?.cbctBoneVerified !== false && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black">
                              CBCT و استخوان ✓
                            </span>
                          )}
                          {im.preOpChecklist?.nerveSinusClearance !== false && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black">
                              فاصله عصب/سینوس ✓
                            </span>
                          )}
                          {im.preOpChecklist?.prophylacticAntibiotic !== false && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black">
                              پروفیلاکسی ✓
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 tabular-nums">
                        <div className="rounded-lg bg-white border border-cyan-100 px-2 py-1">
                          <span className="block text-[9px] font-bold text-slate-400">تراکم استخوان و ثبات</span>
                          <span className="font-black text-slate-800 dir-ltr inline-block">
                            {im.boneDensity || 'D2'} · {toPersianDigits(im.insertionTorqueNcm ?? 35)} Ncm · ISQ{' '}
                            {toPersianDigits(im.isqValue ?? 72)}
                          </span>
                        </div>
                        <div className="rounded-lg bg-white border border-cyan-100 px-2 py-1">
                          <span className="block text-[9px] font-bold text-slate-400">سایز هیلینگ (GH) و بخیه</span>
                          <span className="font-black text-slate-800">
                            {im.healingCuffSpec || 'Ø4.5 × GH 3mm'} ·{' '}
                            {im.sutureRemoved ? 'بخیه کشیده شد ✓' : 'بخیه در انتظار'}
                          </span>
                        </div>
                        <div className="rounded-lg bg-white border border-cyan-100 px-2 py-1">
                          <span className="block text-[9px] font-bold text-slate-400">روش قالب‌گیری و اتصال روکش</span>
                          <span className="font-black text-slate-800">
                            {IMPLANT_IMPRESSION_TECHNIQUES.find(
                              (t) => t.id === (im.impressionTechnique || 'open_tray')
                            )?.shortLabel || 'Open Tray'}{' '}
                            ·{' '}
                            {im.crownRetentionType === 'cement_retained'
                              ? 'سمان‌شونده'
                              : 'پیچ‌شونده (Screw)'}
                          </span>
                        </div>
                        <div className="rounded-lg bg-white border border-cyan-100 px-2 py-1">
                          <span className="block text-[9px] font-bold text-slate-400">وضعیت گارانتی و لابراتوار</span>
                          <span className="font-black text-emerald-800">
                            {im.warrantyStatus === 'failed_warranty_claim'
                              ? 'مرجوعی گارانتی شرکت'
                              : im.warrantyStatus === 'reimplanted_warranty'
                              ? 'کاشت مجدد گارانتی ✓'
                              : 'گارانتی فعال ✓'}
                            {im.linkedLabOrderId ? ' · متصل به لب ✓' : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                    {/* 1) 7-Stage Schedule with Per-Stage Doctor Assignment */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10.5px] font-black text-slate-600">
                        <span>مراحل ۷گانه، تاریخ یادآوری و پزشک هر مرحله (امکان تغییر پزشک هر مرحله)</span>
                        <span className="text-cyan-700 tabular-nums">
                          یادآوری: {toPersianDigits(im.reminderDaysBefore)} روز قبل
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 text-[10.5px] tabular-nums">
                        {scheduleRows.map((st, sIdx) => {
                          const active = sIdx === idx;
                          const done = sIdx < idx;
                          return (
                            <div
                              key={st.id}
                              className={`rounded-xl p-2 border transition space-y-1.5 ${
                                active
                                  ? 'bg-cyan-50/90 border-cyan-500 ring-1 ring-cyan-200'
                                  : done
                                  ? 'bg-emerald-50/60 border-emerald-200'
                                  : 'bg-slate-50/80 border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <button
                                  type="button"
                                  disabled={!canManageImplant || !canEditExistingRecords}
                                  onClick={() => {
                                    triggerHaptic('selection');
                                    void upsertImplant({ ...im, stage: st.id });
                                    setFeedback(`${im.patientName}: مرحله به «${st.label}» تغییر یافت.`);
                                  }}
                                  className="flex items-center gap-1.5 text-right min-w-0 flex-1"
                                >
                                  <ImplantStage3DIcon stage={st.id} size={22} />
                                  <div className="min-w-0">
                                    <p className="font-black text-slate-900 truncate">{st.label}</p>
                                    <p className="text-[9.5px] font-bold text-slate-500">
                                      موعد: {formatJalaliDisplay(st.dateKey)}
                                    </p>
                                  </div>
                                </button>
                                {done && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[8.5px] font-black">
                                    انجام شد ✓
                                  </span>
                                )}
                                {active && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-cyan-600 text-white text-[8.5px] font-black">
                                    جاری
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-200/70">
                                <span className="text-[9px] font-bold text-slate-400">پزشک مرحله:</span>
                                {canManageImplant && canEditExistingRecords ? (
                                  <select
                                    value={st.doctorName}
                                    onChange={(e) => {
                                      const newDoc = e.target.value;
                                      const nextStageDocs = {
                                        ...(im.stageDoctors || {}),
                                        [st.id]: newDoc,
                                      };
                                      const updatedItems = ensureImplantSurgeryItems(im).map((item) =>
                                        item.stage === st.id ? { ...item, doctorName: newDoc } : item
                                      );
                                      void upsertImplant({
                                        ...im,
                                        stageDoctors: nextStageDocs,
                                        surgeryItems: updatedItems,
                                      });
                                      setFeedback(`پزشک مرحله «${st.shortLabel}» به ${newDoc} تغییر یافت.`);
                                    }}
                                    className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-slate-800"
                                  >
                                    {doctors.map((d) => (
                                      <option key={d.id} value={d.name}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-[10px] font-black text-slate-800">{st.doctorName}</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2) Itemized Surgeries, Sinus Lift, Bone Graft, Membrane, Healing & Prosthesis Breakdown */}
                    <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 p-2.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[10.5px] font-black text-slate-800">
                          ریز جراحی‌ها، بیومتریال (کشیدن همزمان / جراحی عقل / GBR / سینوس‌لیفت / پودر استخوان / ممبران / گرفت) و سهم پزشکان
                        </span>
                        <span className="text-[9.5px] font-black text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-full">
                          قانون قطعی: فقط فیکسچر با مطب است · کارکرد پزشک فقط از روی کار انجام‌شده محاسبه می‌شود (مستقل از چک و بدهی بیمار)
                        </span>
                      </div>

                      <div className="space-y-1">
                        {econ.itemRows.map((row) => (
                          <div
                            key={row.item.id}
                            className={`rounded-lg border px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] tabular-nums ${
                              row.isPerformed
                                ? 'bg-white border-slate-200/80'
                                : 'bg-slate-100/70 border-dashed border-slate-300'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {canManageImplant && canEditExistingRecords ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic('selection');
                                    const updatedItems = ensureImplantSurgeryItems(im).map((it) =>
                                      it.id === row.item.id
                                        ? { ...it, done: !(it.done !== false) }
                                        : it
                                    );
                                    void upsertImplant(
                                      { ...im, surgeryItems: updatedItems },
                                      { skipConfirmation: true }
                                    );
                                    setFeedback(
                                      `وضعیت «${row.item.title}» (${row.item.doctorName}) به ${
                                        row.isPerformed ? 'در انتظار انجام' : 'انجام‌شده (محاسبه در سهم پزشک)'
                                      } تغییر یافت.`
                                    );
                                  }}
                                  className={`px-2 py-0.5 rounded-md text-[9.5px] font-black transition flex items-center gap-1 ${
                                    row.isPerformed
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-200 text-slate-700 hover:bg-emerald-100'
                                  }`}
                                  title="تغییر وضعیت انجام مرحله (فقط مراحل انجام‌شده در کارکرد پزشک لحاظ می‌شوند)"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{row.isPerformed ? 'انجام شد ✓' : 'در انتظار انجام'}</span>
                                </button>
                              ) : (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                                    row.isPerformed
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-200 text-slate-600'
                                  }`}
                                >
                                  {row.isPerformed ? 'انجام شد ✓' : 'آتی'}
                                </span>
                              )}
                              <span className="font-black text-slate-900">{row.item.title}</span>
                              {(row.item.brandOrSpec || row.item.brandOrDetail) && (
                                <span className="text-[9.5px] font-bold text-slate-500">
                                  ({row.item.brandOrSpec || row.item.brandOrDetail})
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded-md bg-cyan-50 text-cyan-800 text-[9.5px] font-black">
                                پزشک: {row.item.doctorName}
                              </span>
                              <span className="text-[9.5px] font-bold text-slate-400">
                                {formatJalaliDisplay(row.item.dateKey)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                تعرفه بیمار: {shortToman(row.patientFee)}
                              </span>
                              {row.fixtureOwnerCost > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-black">
                                  فقط فیکسچر با مطب: {shortToman(row.fixtureOwnerCost)}
                                </span>
                              )}
                              {row.labCost > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 font-black">
                                  هزینه لب: {shortToman(row.labCost)}
                                </span>
                              )}
                              {row.isPerformed ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-black">
                                  سهم قطعی پزشک (انجام‌شده): {shortToman(row.doctorShare)}
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 font-bold">
                                  سهم پس از انجام: {shortToman(row.projectedDoctorShareWhenDone)}
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-black">
                                خالص مطب: {shortToman(row.ownerNetShare)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 3) Per-Session Patient Payments + Linked Checks / Installments / Guarantee Checks */}
                    {(() => {
                      const caseChecksAndInst = financials.filter(
                        (f) =>
                          f.patientId === im.patientId &&
                          (f.kind === 'check' ||
                            f.kind === 'installment' ||
                            f.kind === 'guarantee_check') &&
                          (!f.toothPalmer ||
                            f.toothPalmer === im.toothPalmer ||
                            f.title.includes('ایمپلنت'))
                      );
                      return (
                        <div className="rounded-xl bg-emerald-50/50 border border-emerald-200/80 p-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10.5px] font-black text-emerald-900">
                              دریافتی‌های هر جلسه + چک، اقساط و چک ضمانت ایمپلنت (جراحی، هیلینگ، قالب‌گیری، روکش)
                            </span>
                            {canManageImplant && (
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openSessionPaymentModal(im, im.stage, 'payment')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>دریافتی نقدی/کارت‌خوان</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openSessionPaymentModal(im, im.stage, 'check')}
                                  className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black"
                                >
                                  + چک صیادی مرحله
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openSessionPaymentModal(im, im.stage, 'installment')}
                                  className="px-2 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[10px] font-black"
                                >
                                  + تقسیط مرحله
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openSessionPaymentModal(im, im.stage, 'guarantee_check')
                                  }
                                  className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black"
                                >
                                  + چک ضمانت
                                </button>
                              </div>
                            )}
                          </div>

                          {(!im.sessionPayments || im.sessionPayments.length === 0) ? (
                            <p className="text-[10.5px] font-bold text-slate-500">
                              {econ.totalPaidByPatient > 0
                                ? `مجموع دریافتی ثبت‌شده: ${formatToman(econ.totalPaidByPatient)} (برای ثبت ریز جلسات بعدی یا چک/قسط از دکمه‌های بالا استفاده کنید)`
                                : 'هنوز دریافتی جلسه‌ای نقدی/کارت‌خوان برای این ایمپلنت ثبت نشده است.'}
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {im.sessionPayments.map((sp) => {
                                const stageKey = sp.stageTag || sp.stage || 'surgery';
                                const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                                const stLabel =
                                  IMPLANT_STEPS.find((s) => s.id === stageKey)?.label || stageKey;
                                return (
                                  <div
                                    key={sp.id}
                                    className="rounded-lg bg-white border border-emerald-200/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] tabular-nums"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-black text-emerald-800 block">
                                        {formatToman(sp.amount)} ({PAYMENT_METHOD_LABELS[methodKey]})
                                      </span>
                                      <span className="text-[9.5px] font-bold text-slate-500 block truncate">
                                        مرحله: {stLabel} · {formatJalaliDisplay(sp.dateKey)}
                                        {sp.doctorName ? ` · ${sp.doctorName}` : ''}
                                        {sp.note ? ` · ${sp.note}` : ''}
                                      </span>
                                    </div>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black shrink-0">
                                      ثبت در مالی ✓
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Linked Checks, Installments & Guarantee Checks for this Implant Case */}
                          {caseChecksAndInst.length > 0 && (
                            <div className="pt-1.5 border-t border-emerald-200/70 space-y-1">
                              <span className="block text-[10px] font-black text-slate-700">
                                چک‌ها، اقساط و ضمانت‌های متصل به این بیمار/ایمپلنت (مستقل از سهم کارکرد پزشک):
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {caseChecksAndInst.map((fin) => {
                                  const kindBadge =
                                    fin.kind === 'check'
                                      ? 'چک صیادی'
                                      : fin.kind === 'guarantee_check'
                                      ? 'چک ضمانت ۱۲۰٪'
                                      : 'قسط ایمپلنت';
                                  return (
                                    <div
                                      key={fin.id}
                                      className="rounded-lg bg-white border border-amber-200/90 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] tabular-nums"
                                    >
                                      <div className="min-w-0">
                                        <span className="font-black text-slate-900 block truncate">
                                          {kindBadge}: {formatToman(fin.amount)}
                                          {fin.bankName ? ` · بانک ${fin.bankName}` : ''}
                                          {fin.checkNumber
                                            ? ` (#${toPersianDigits(fin.checkNumber)})`
                                            : ''}
                                        </span>
                                        <span className="text-[9.5px] font-bold text-slate-500 block truncate">
                                          سررسید: {formatJalaliDisplay(fin.dueDateKey)} · یادآور:{' '}
                                          {toPersianDigits(fin.reminderDaysBefore)} روز قبل
                                        </span>
                                      </div>
                                      {fin.status === 'paid' ? (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black shrink-0">
                                          وصول شد ✓
                                        </span>
                                      ) : canManageFinance && fin.kind !== 'guarantee_check' ? (
                                        <button
                                          type="button"
                                          onClick={() => void handleClearImplantFinancialItem(im, fin)}
                                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-black shrink-0"
                                        >
                                          وصول و کسر از مانده ✓
                                        </button>
                                      ) : (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black shrink-0">
                                          {fin.kind === 'guarantee_check' ? 'نزد مطب (ضمانت)' : 'در انتظار سررسید'}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* ==================== IMPLANT SESSION PAYMENTS TAB (دریافتی جلسات ایمپلنت) ==================== */}
      {mode === 'implant' && activeChip === 'payments' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[18px] bg-white/95 border border-cyan-200/80 p-2.5 text-center">
              <span className="block text-[10px] font-bold text-cyan-700">کل تعرفه ایمپلنت‌ها</span>
              <span className="block text-xs sm:text-sm font-black text-slate-900 tabular-nums mt-0.5">
                {shortToman(
                  implants.reduce((s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPatientFee, 0)
                )}
              </span>
            </div>
            <div className="rounded-[18px] bg-white/95 border border-emerald-200/80 p-2.5 text-center">
              <span className="block text-[10px] font-bold text-emerald-700">کل دریافتی جلسات</span>
              <span className="block text-xs sm:text-sm font-black text-emerald-700 tabular-nums mt-0.5">
                {shortToman(
                  implants.reduce((s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPaidByPatient, 0)
                )}
              </span>
            </div>
            <div className="rounded-[18px] bg-white/95 border border-rose-200/80 p-2.5 text-center">
              <span className="block text-[10px] font-bold text-rose-600">مانده دریافتی از بیماران</span>
              <span className="block text-xs sm:text-sm font-black text-rose-600 tabular-nums mt-0.5">
                {shortToman(
                  implants.reduce(
                    (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).remainingPatientBalance,
                    0
                  )
                )}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {filteredImplants.map((im) => {
              const econ = computeImplantCaseEconomics(im, doctorShareRules);
              const curStep = IMPLANT_STEPS.find((s) => s.id === im.stage) ?? IMPLANT_STEPS[0];
              return (
                <div
                  key={im.id}
                  className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-black text-slate-900">{im.patientName}</span>
                      <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                      <span className="text-[10.5px] font-bold text-slate-500">
                        {im.brand} · مرحله فعلی: {curStep.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-black text-emerald-700 tabular-nums">
                        دریافتی: {shortToman(econ.totalPaidByPatient)} از {shortToman(econ.totalPatientFee)}
                      </span>
                      {canManageImplant && (
                        <button
                          type="button"
                          onClick={() => openSessionPaymentModal(im)}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-black flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>ثبت دریافتی جلسه</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {im.sessionPayments && im.sessionPayments.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {im.sessionPayments.map((sp) => {
                        const stageKey = sp.stageTag || sp.stage || 'surgery';
                        const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                        return (
                        <div
                          key={sp.id}
                          className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 flex items-center justify-between text-[10.5px] tabular-nums"
                        >
                          <div>
                            <span className="font-black text-slate-900">
                              {formatToman(sp.amount)} ({PAYMENT_METHOD_LABELS[methodKey]})
                            </span>
                            <span className="block text-[9.5px] font-bold text-slate-500">
                              {IMPLANT_STEPS.find((s) => s.id === stageKey)?.label || stageKey} ·{' '}
                              {formatJalaliDisplay(sp.dateKey)}
                              {sp.doctorName ? ` · پزشک: ${sp.doctorName}` : ''}
                            </span>
                          </div>
                          {sp.note && (
                            <span className="text-[9.5px] font-bold text-slate-500">{sp.note}</span>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[10.5px] font-bold text-slate-400">
                      هنوز پرداخت مرحله‌ای جداگانه‌ای ثبت نشده است.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== IMPLANT BARCODE CATALOG & POST-SURGERY BARCODE CHECK-OUT TAB (بارکد و خروجی فیکسچر) ==================== */}
      {mode === 'implant' && activeChip === 'barcodes' && (
        <div className="space-y-3">
          <div className="rounded-[20px] bg-gradient-to-l from-cyan-50 via-white to-emerald-50 border border-cyan-200/80 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <ScanBarcode className="w-4 h-4 text-cyan-700" />
                  <span>بانک بارکد فیکسچرها (Biotem, AnyOne, Osstem, SIC, B&B / F&B) و ثبت خروجی با اسکن زنده</span>
                </h3>
                <p className="text-[10.5px] font-bold text-slate-600 mt-0.5">
                  اسکنر زنده دوربین (بدون گرفتن عکس) بارکد GS1/EAN-13 روی جعبه ایمپلنت را تشخیص داده و خروجی فیکسچر پس از کاشت را مستقیماً از موجودی انبار کسر می‌کند. در صورت عدم دسترسی به دوربین، ورود دستی نیز فعال است.
                </p>
              </div>
              {canManageImplant && implants[0] && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    const target =
                      implants.find((i) => !i.barcodeCheckedOut) || implants[0];
                    setBarcodeCheckoutTargetCase(target);
                    setBarcodeScannerOpen(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition"
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span>اسکن زنده بارکد خروجی فیکسچر</span>
                </button>
              )}
            </div>

            {/* Post-Surgery Cases Barcode Check-Out Status List */}
            <div className="space-y-1.5 pt-1">
              <span className="block text-[10.5px] font-black text-slate-700">
                وضعیت ثبت بارکد خروجی پرونده‌های کاشت ایمپلنت:
              </span>
              {filteredImplants.map((im) => (
                <div
                  key={im.id}
                  className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-slate-900">{im.patientName}</span>
                    <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                    <span className="font-bold text-cyan-800">
                      {im.brand} {im.implantSize ? `(${im.implantSize})` : ''}
                    </span>
                    <span className="text-[10.5px] font-bold text-slate-400">
                      جراح: {im.doctorName} · {formatJalaliDisplay(im.surgeryDateKey)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {im.fixtureBarcode ? (
                      <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-800 font-black text-[11px] dir-ltr tabular-nums">
                        EAN: {im.fixtureBarcode}
                        {im.fixtureRefCode ? ` · ${im.fixtureRefCode}` : ''}
                        {im.fixtureLotNumber ? ` · ${im.fixtureLotNumber}` : ''}
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold text-[10.5px]">
                        بارکد ثبت نشده
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => openImplantPassportSlip(im)}
                      className="px-2.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100 text-[11px] font-black flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>پاسپورت گارانتی</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setBarcodeCheckoutTargetCase(im);
                        setBarcodeScannerOpen(true);
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1 transition ${
                        im.barcodeCheckedOut
                          ? 'bg-emerald-600 text-white'
                          : 'bg-cyan-600 hover:bg-cyan-700 text-white'
                      }`}
                    >
                      <ScanBarcode className="w-3.5 h-3.5" />
                      <span>
                        {im.barcodeCheckedOut
                          ? 'خروجی ثبت شد ✓ (اسکن/ویرایش بارکد)'
                          : 'اسکن بارکد خروجی پس از کاشت'}
                      </span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Complete Barcoded Implant Brand Database (Biotem, AnyOne, Osstem, SIC, B&B / F&B, etc.) */}
          <div className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3 space-y-2">
            <h4 className="text-xs font-black text-slate-900">
              کاتالوگ کامل فیکسچرهای دارای بارکد استاندارد (بایوتم، انی‌وان، آستم، SIC، B&B / F&B و سایر برندهای معتبر)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {IMPLANT_BRAND_PRESETS.map((b) => {
                const invMatch = inventory.find(
                  (inv) =>
                    (inv.barcode && inv.barcode === b.defaultBarcode) ||
                    (inv.brand && inv.brand.toLowerCase() === b.brand.toLowerCase())
                );
                return (
                  <div
                    key={b.id}
                    className="rounded-xl bg-slate-50/90 border border-slate-200/80 p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-slate-900">{b.brand}</span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800 text-[9.5px] font-black">
                          {b.country}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 dir-ltr">
                          {b.defaultSize}
                        </span>
                      </div>
                      <p className="text-[10.5px] font-bold text-slate-500 mt-0.5 dir-ltr text-right tabular-nums">
                        Barcode: {b.defaultBarcode} · {b.defaultRefCode} · {b.defaultLotNumber}
                      </p>
                      <p className="text-[10px] font-black text-amber-800 mt-0.5 tabular-nums">
                        فیکسچر با مطب: {shortToman(b.defaultFixtureOwnerCost)} · تعرفه جراحی بیمار: {shortToman(b.defaultSurgeryPatientFee)}
                      </p>
                    </div>
                    <div className="text-left shrink-0 space-y-1">
                      {invMatch && (
                        <span
                          className={`block px-2 py-0.5 rounded-full text-[9.5px] font-black text-center tabular-nums ${
                            invMatch.quantity <= invMatch.minQuantity
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          موجودی انبار: {toPersianDigits(invMatch.quantity)} {invMatch.unit}
                        </span>
                      )}
                      {canManageImplant && (
                        <button
                          type="button"
                          onClick={() => {
                            openNewImplantSheet();
                            handleSelectImplantBrandPreset(b.brand);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[10px] font-black"
                        >
                          + ثبت کاشت با این بارکد
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== IMPLANT MULTI-DOCTOR SHARES & OWNER FIXTURE RULE TAB (کارکرد و سهم ایمپلنت) ==================== */}
      {mode === 'implant' && activeChip === 'shares' && (
        <div className="space-y-3">
          <div className="rounded-[20px] bg-gradient-to-l from-cyan-50 via-white to-amber-50 border border-cyan-200/80 p-3 space-y-2">
            <h3 className="text-xs font-black text-slate-900">
              قانون قطعی محاسبه سهم پزشکان در ایمپلنت (فقط کار انجام‌شده + فقط فیکسچر با مطب + جدایی کامل از چک و اقساط بیمار)
            </h3>
            <p className="text-[10.5px] font-bold text-slate-600 leading-relaxed">
              ۱) <strong>فقط فیکسچر با من (مطب) است:</strong> فقط هزینه خرید فیکسچر بر عهده مالک کلینیک (دکتر مهدی امیری) است و از پایه سهم پزشک جراح کسر نمی‌شود.
              <br />
              ۲) <strong>کارکرد پزشک فقط از روی کار انجام‌شده:</strong> سهم هر پزشک (جراحی کاشت، جراحی عقل، سینوس‌لیفت، GBR، پیوند استخوان، گرفت، هیلینگ یا روکش) منحصراً از روی مراحلی که تیک «انجام شد ✓» خورده‌اند محاسبه می‌گردد و هیچ ربطی به چک، اقساط یا بدهی بیمار به مطب ندارد (مطب طرف حساب پرداختی بیمار است).
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
              <div className="rounded-xl bg-white border border-cyan-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">کارکرد مراحل انجام‌شده</span>
                <span className="block text-xs font-black text-cyan-800 mt-0.5">
                  {shortToman(
                    implants.reduce(
                      (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).performedPatientFee,
                      0
                    )
                  )}
                </span>
              </div>
              <div className="rounded-xl bg-white border border-amber-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">فقط هزینه فیکسچر (با مطب)</span>
                <span className="block text-xs font-black text-amber-700 mt-0.5">
                  {shortToman(
                    implants.reduce(
                      (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalFixtureOwnerCost,
                      0
                    )
                  )}
                </span>
              </div>
              <div className="rounded-xl bg-white border border-emerald-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">سهم قطعی پزشکان (انجام‌شده)</span>
                <span className="block text-xs font-black text-emerald-700 mt-0.5">
                  {shortToman(
                    implants.reduce(
                      (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalDoctorsShare,
                      0
                    )
                  )}
                </span>
              </div>
              <div className="rounded-xl bg-white border border-indigo-200/70 p-2 text-center">
                <span className="block text-[9.5px] font-bold text-slate-400">سهم خالص مطب (دکتر امیری)</span>
                <span className="block text-xs font-black text-indigo-700 mt-0.5">
                  {shortToman(
                    implants.reduce(
                      (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalOwnerNetShare,
                      0
                    )
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {filteredImplants.map((im) => {
              const econ = computeImplantCaseEconomics(im, doctorShareRules);
              const perDocList = Object.values(econ.perDoctor);
              return (
                <div
                  key={im.id}
                  className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-black text-slate-900">{im.patientName}</span>
                      <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                      <span className="text-[10.5px] font-bold text-slate-500">
                        {im.brand} {im.implantSize ? `(${im.implantSize})` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] tabular-nums">
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-black">
                        انجام‌شده: {shortToman(econ.performedPatientFee)} ({toPersianDigits(econ.performedItemsCount)} مرحله)
                      </span>
                      {econ.pendingItemsCount > 0 && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-bold">
                          آتی (انجام‌نشده): {shortToman(econ.pendingPlannedPatientFee)}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-black">
                        فقط فیکسچر با مطب: {shortToman(econ.totalFixtureOwnerCost)}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 font-black">
                        خالص مطب: {shortToman(econ.totalOwnerNetShare)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {perDocList.map((d) => (
                      <div
                        key={d.doctorName}
                        className="rounded-xl bg-slate-50 border border-slate-200/80 p-2 text-[10.5px] space-y-1 tabular-nums"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-black text-slate-900">{d.doctorName}</span>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-black">
                            سهم کار انجام‌شده: {formatToman(d.doctorShare)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[9.5px] font-bold text-slate-500">
                          <span>کارکرد انجام‌شده: {shortToman(d.grossRevenue)}</span>
                          {d.labDeduction > 0 && <span>· کسر لب: {shortToman(d.labDeduction)}</span>}
                          <span>
                            · ({toPersianDigits(d.performedCount)} انجام‌شده
                            {d.pendingCount > 0 ? ` / ${toPersianDigits(d.pendingCount)} در انتظار` : ''})
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl bg-slate-100/80 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-slate-600 tabular-nums">
                    <span>
                      حساب مطب با بیمار (مجزا از سهم پزشک): دریافتی {shortToman(econ.totalPaidByPatient)} از {shortToman(econ.totalPatientFee)}
                    </span>
                    <span className={econ.remainingPatientBalance > 0 ? 'text-rose-600 font-black' : 'text-emerald-700 font-black'}>
                      {econ.remainingPatientBalance > 0
                        ? `بدهی/اقساط بیمار به مطب: ${shortToman(econ.remainingPatientBalance)} (تاثیری بر سهم پزشک ندارد)`
                        : 'حساب بیمار با مطب تسویه است ✓'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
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
                    if (labPatientCharge > 0) {
                      const unitCharge = Math.round(labPatientCharge / prevUnits);
                      setLabPatientCharge(unitCharge * nextUnits);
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
              <div className="rounded-2xl bg-pink-50/70 border border-pink-200/80 p-2 space-y-1">
                <label className="block text-[11px] font-black text-pink-800">
                  هزینه ساخت لابراتوار — تسویه با لب (تومان)
                </label>
                <TomanAmountInput
                  value={labCost}
                  onChange={setLabCost}
                  inputClassName="rounded-xl py-2 text-sm bg-white border-pink-200"
                />
                <span className="block text-[9.5px] font-bold text-pink-700">
                  این مبلغ بدهی کلینیک به لابراتوار است و در سهم پزشک کسر می‌شود
                </span>
              </div>
              <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-2 space-y-1">
                <label className="block text-[11px] font-black text-indigo-800">
                  تعرفه پروتز برای بیمار — مجزا (تومان)
                </label>
                <TomanAmountInput
                  value={labPatientCharge}
                  onChange={setLabPatientCharge}
                  inputClassName="rounded-xl py-2 text-sm bg-white border-indigo-200"
                />
                <span className="block text-[9.5px] font-bold text-indigo-700">
                  تعرفه دریافتی از بیمار (کاملاً مجزا از هزینه تسویه با لابراتوار)
                </span>
              </div>
              <div className="col-span-2">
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
                  <span className="block text-slate-400 font-bold">لابراتوار و پزشک</span>
                  <span className="font-black text-slate-800">
                    {selectedLabName} ({labType === 'fixed' ? 'ثابت' : 'متحرک'}) · {labDoctor}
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
                  <span className="block text-slate-400 font-bold">هزینه ساخت لب vs تعرفه بیمار</span>
                  <span className="font-black text-pink-700 tabular-nums block">
                    هزینه لب: {shortToman(labCost)}
                  </span>
                  {labPatientCharge > 0 && (
                    <span className="font-black text-indigo-700 tabular-nums block text-[10px]">
                      تعرفه بیمار: {shortToman(labPatientCharge)} · تحویل {formatJalaliDisplay(dueDate)}
                    </span>
                  )}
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

      {/* ==================== NEW / EDIT IMPLANT SHEET (0-TO-100 REAL CLINICAL & FINANCIAL ENGINE) ==================== */}
      <GlassBottomSheet
        open={implantSheetOpen}
        onClose={() => {
          setImplantSheetOpen(false);
          setEditingImplantId(undefined);
        }}
        title={editingImplantId ? 'ویرایش پرونده تخصصی ایمپلنت' : 'ثبت پرونده ایمپلنت جدید (صفر تا صد)'}
        subtitle="شامل فیکسچر با مالک، سینوس‌لیفت/پودر استخوان/ممبران/گرفت، تفکیک پزشک هر مرحله و یادآور ۳ و ۴ ماهه"
        accentHex="#06B6D4"
        icon={editingImplantId ? <Edit3 className="w-5 h-5" /> : <Anchor className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveImplant} className="space-y-3">
          {/* 1) 5M-Scale Live Searchable Patient Picker */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600">
              بیمار <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={impPatientSearch}
                onChange={(e) => setImpPatientSearch(e.target.value)}
                placeholder="جستجوی آنی بین ۵ میلیون پرونده (نام، موبایل یا شماره پرونده)..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 pr-9 pl-3 py-2 text-xs font-bold"
              />
            </div>
            {impPatientSearch.trim().length >= 2 && (
              <div className="rounded-2xl border border-cyan-200/80 bg-white max-h-36 overflow-y-auto divide-y divide-slate-100">
                {impPatientLookupBusy ? (
                  <p className="text-[11px] font-bold text-slate-400 p-2.5 text-center">
                    در حال جستجو...
                  </p>
                ) : impRemotePatients.length === 0 ? (
                  <p className="text-[11px] font-bold text-slate-400 p-2.5 text-center">
                    بیماری یافت نشد
                  </p>
                ) : (
                  impRemotePatients.slice(0, 8).map((rp) => (
                    <button
                      key={rp.id}
                      type="button"
                      onClick={() => {
                        setImpPatientId(rp.id);
                        setImpPatientSnapshot(rp);
                        setImpPatientSearch('');
                      }}
                      className="w-full px-3 py-2 text-right hover:bg-cyan-50 flex items-center justify-between gap-2 text-xs"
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
              value={impPatientId}
              onChange={(e) => {
                const id = e.target.value;
                setImpPatientId(id);
                setImpPatientSnapshot(
                  patients.find((p) => p.id === id) ??
                    impRemotePatients.find((p) => p.id === id) ??
                    null
                );
              }}
              className={`w-full rounded-2xl border bg-white px-3.5 py-2.5 text-sm font-bold ${
                !impPatientId ? 'border-rose-300' : 'border-slate-200'
              }`}
            >
              {impPatientSnapshot &&
                !patients.some((p) => p.id === impPatientSnapshot.id) && (
                  <option value={impPatientSnapshot.id}>
                    {impPatientSnapshot.fullName} ({impPatientSnapshot.fileNumber})
                  </option>
                )}
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
          </div>

          {/* 2) Palmer Tooth Picker + Simultaneous Multi-Unit Placement & Bridge Support */}
          <div className="space-y-2 rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5">
            <label className="block text-xs font-bold text-slate-600">
              شماره دندان اصلی (پالمر) <span className="text-rose-600">*</span>
            </label>
            <PalmerToothPicker
              value={impTooth}
              onChange={setImpTooth}
              label=""
              accentHex="#06B6D4"
            />

            {/* Simultaneous Multi-Unit Implant Placement & Implant Bridge */}
            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black text-slate-800">
                  کاشت چندواحدی همزمان در یک جلسه / بریج روی ایمپلنت (اختیاری)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={impExtraToothDraft}
                    onChange={(e) => setImpExtraToothDraft(e.target.value)}
                    placeholder="دندان دوم (مثلاً UR 5)"
                    className="w-28 rounded-xl border border-slate-200 bg-white px-2 py-1 text-[11px] font-black dir-ltr text-center"
                  />
                  <button
                    type="button"
                    onClick={handleAddExtraImplantUnit}
                    className="px-2.5 py-1 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[10.5px] font-black flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ افزودن پایه همزمان</span>
                  </button>
                </div>
              </div>

              {impExtraUnits.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {impExtraUnits.map((exu, uIdx) => (
                      <div
                        key={exu.id}
                        className="rounded-xl bg-white border border-cyan-200 px-2.5 py-1 flex items-center gap-1.5 text-[10.5px]"
                      >
                        <span className="font-black text-cyan-800">
                          پایه {toPersianDigits(uIdx + 2)}:
                        </span>
                        <PalmerBadge code={exu.toothPalmer} accentHex="#06B6D4" size="xs" />
                        <span className="text-slate-500 dir-ltr">({exu.implantSize})</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraImplantUnit(exu.id)}
                          className="text-rose-600 hover:text-rose-800 font-black px-1"
                          title="حذف پایه"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  {!editingImplantId && (
                    <label className="flex items-center gap-1.5 text-[10.5px] font-bold text-cyan-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={impCreateSeparateCases}
                        onChange={(e) => setImpCreateSeparateCases(e.target.checked)}
                        className="rounded accent-cyan-600 w-3.5 h-3.5"
                      />
                      <span>
                        ایجاد کارت پرونده جداگانه برای هر یک از پایه‌های همزمان (در غیر این صورت همه روی یک کارت تجمیع می‌شوند)
                      </span>
                    </label>
                  )}
                </div>
              )}

              <input
                type="text"
                value={impBridgeSpan}
                onChange={(e) => setImpBridgeSpan(e.target.value)}
                placeholder="توضیح بریج ایمپلنت در صورت وجود (مثلاً: بریج ۳ واحدی روی ۲ پایه UR 4 تا UR 6)..."
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold"
              />
            </div>
          </div>

          {/* 2.5) Pre-Op CBCT & Medical Readiness Checklist */}
          <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/80 p-2.5 space-y-1.5">
            <span className="block text-xs font-black text-emerald-950">
              چک‌لیست کلینیکی و CBCT قبل از جراحی ایمپلنت
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10.5px] font-bold text-slate-800">
              {[
                {
                  key: 'cbctBoneVerified' as const,
                  label: 'تایید CBCT و ابعاد استخوان',
                },
                {
                  key: 'nerveSinusClearance' as const,
                  label: 'فاصله ایمن از عصب/سینوس',
                },
                {
                  key: 'anticoagulantChecked' as const,
                  label: 'بررسی داروهای رقیق‌کننده خون',
                },
                {
                  key: 'diabetesHbA1cControlled' as const,
                  label: 'کنترل قند خون (HbA1c) و فشار',
                },
                {
                  key: 'prophylacticAntibiotic' as const,
                  label: 'پروفیلاکسی آنتی‌بیوتیک و دهانشویه',
                },
              ].map((chk) => (
                <label
                  key={chk.key}
                  className="flex items-center gap-1.5 rounded-xl bg-white border border-emerald-200/70 px-2.5 py-1.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={impPreOpChecklist[chk.key] !== false}
                    onChange={(e) =>
                      setImpPreOpChecklist((prev) => ({
                        ...prev,
                        [chk.key]: e.target.checked,
                      }))
                    }
                    className="rounded accent-emerald-600 w-3.5 h-3.5 shrink-0"
                  />
                  <span className="truncate">{chk.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 3) Complete Implant Brand Catalog (Biotem, AnyOne, Osstem, SIC, B&B / F&B) + Live Barcode Scanner & Post-Surgery Check-Out */}
          <div className="space-y-2 rounded-2xl bg-cyan-50/40 border border-cyan-200/80 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label className="block text-xs font-black text-slate-800">
                برند فیکسچر و بارکد (بایوتم، انی‌وان، آستم، SIC، B&B / F&B و...) <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setBarcodeCheckoutTargetCase(null);
                  setBarcodeScannerOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center gap-1.5 shadow-xs transition"
              >
                <ScanBarcode className="w-4 h-4" />
                <span>اسکن زنده بارکد فیکسچر با دوربین / ورود دستی</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {IMPLANT_BRAND_PRESETS.slice(0, 10).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleSelectImplantBrandPreset(b.brand)}
                  className={`px-2 py-1 rounded-xl text-[10.5px] font-black transition ${
                    impBrandChoice === b.brand
                      ? 'bg-cyan-600 text-white'
                      : 'bg-white text-cyan-900 border border-cyan-200/80 hover:bg-cyan-100'
                  }`}
                >
                  {b.brand} ({b.country})
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleSelectImplantBrandPreset(CUSTOM_OTHER_VALUE)}
                className={`px-2 py-1 rounded-xl text-[10.5px] font-black transition ${
                  impBrandChoice === CUSTOM_OTHER_VALUE
                    ? 'bg-slate-800 text-white'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                سایر (دلخواه)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={impBrandChoice}
                onChange={(e) => handleSelectImplantBrandPreset(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              >
                {IMPLANT_BRAND_PRESETS.map((b) => (
                  <option key={b.id} value={b.brand}>
                    {b.label} — فقط فیکسچر با مطب: {shortToman(b.defaultFixtureOwnerCost)}
                  </option>
                ))}
                <option value={CUSTOM_OTHER_VALUE}>سایر (وارد کردن برند دلخواه...)</option>
              </select>
              <div>
                <input
                  type="text"
                  value={impSize}
                  onChange={(e) => setImpSize(e.target.value)}
                  placeholder="سایز فیکسچر (مثلاً 4.1 × 10 mm)"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dir-ltr text-right"
                />
              </div>
            </div>

            {impBrandChoice === CUSTOM_OTHER_VALUE && (
              <input
                type="text"
                required
                value={impCustomBrand}
                onChange={(e) => {
                  setImpCustomBrand(e.target.value);
                }}
                placeholder="نام برند دلخواه فیکسچر را وارد کنید..."
                className="w-full rounded-2xl border border-cyan-300 bg-white px-3.5 py-2 text-xs font-bold"
              />
            )}

            {/* Manual / Scanned Barcode, REF, LOT + Post-Surgery Inventory Check-out Checkbox */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  بارکد فیکسچر (اسکن یا ورود دستی)
                </label>
                <input
                  type="text"
                  value={impFixtureBarcode}
                  onChange={(e) => {
                    const val = e.target.value;
                    setImpFixtureBarcode(val);
                    const matched = matchBarcodeToImplantPreset(val);
                    if (matched) {
                      setImpBrandChoice(matched.preset.brand);
                      setImpSize(matched.detectedSize || matched.preset.defaultSize);
                      setImpFixtureRef(matched.detectedRef || matched.preset.defaultRefCode);
                      setImpFixtureLot(matched.detectedLot || matched.preset.defaultLotNumber);
                    }
                  }}
                  placeholder="مثلاً 8809541204010"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black dir-ltr text-left tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  کد رفرنس (REF)
                </label>
                <input
                  type="text"
                  value={impFixtureRef}
                  onChange={(e) => setImpFixtureRef(e.target.value)}
                  placeholder="REF Code"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold dir-ltr text-left"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  سری ساخت (LOT)
                </label>
                <input
                  type="text"
                  value={impFixtureLot}
                  onChange={(e) => setImpFixtureLot(e.target.value)}
                  placeholder="LOT Number"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold dir-ltr text-left"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50/90 border border-emerald-200 px-3 py-2 text-[11px] font-black text-emerald-900 cursor-pointer">
              <span className="flex items-center gap-1.5">
                <ScanBarcode className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  ثبت بارکد در خروجی فیکسچر پس از کاشت و کسر خودکار ۱ واحد از موجودی انبار
                </span>
              </span>
              <input
                type="checkbox"
                checked={impBarcodeCheckedOut}
                onChange={(e) => setImpBarcodeCheckedOut(e.target.checked)}
                className="rounded accent-emerald-600 w-4 h-4"
              />
            </label>
          </div>

          {/* 3.5) Surgical Room & Primary Stability Metrics (Bone Density D1-D4, Torque Ncm, ISQ, Loading Protocol, Suture Removal) */}
          <div className="rounded-2xl bg-violet-50/40 border border-violet-200/80 p-2.5 space-y-2">
            <span className="block text-xs font-black text-violet-950">
              پارامترهای اتاق جراحی، ثبات اولیه (Torque / ISQ) و یادآوری کشیدن بخیه
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  تراکم استخوان (D1 - D4)
                </label>
                <select
                  value={impBoneDensity}
                  onChange={(e) => {
                    const nextD = e.target.value as 'D1' | 'D2' | 'D3' | 'D4';
                    setImpBoneDensity(nextD);
                    const opt = IMPLANT_BONE_DENSITY_OPTIONS.find((x) => x.id === nextD);
                    if (opt) {
                      handleSelectOsseoProtocol(opt.suggestedProtocolId, surgeryDate);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-black"
                >
                  {IMPLANT_BONE_DENSITY_OPTIONS.map((bd) => (
                    <option key={bd.id} value={bd.id}>
                      {bd.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  تورک کاشت (Torque Ncm)
                </label>
                <input
                  type="number"
                  min={5}
                  max={80}
                  value={impTorqueNcm}
                  onChange={(e) => setImpTorqueNcm(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black dir-ltr text-center tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  عدد ثبات اولیه (ISQ)
                </label>
                <input
                  type="number"
                  min={30}
                  max={99}
                  value={impIsqValue}
                  onChange={(e) => setImpIsqValue(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black dir-ltr text-center tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  پروتکل کاشت (تک/دومرحله‌ای)
                </label>
                <select
                  value={impLoadingProtocol}
                  onChange={(e) =>
                    setImpLoadingProtocol(
                      e.target.value as 'two_stage' | 'one_stage_healing' | 'immediate_loading'
                    )
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold"
                >
                  {IMPLANT_LOADING_PROTOCOLS.map((lp) => (
                    <option key={lp.id} value={lp.id}>
                      {lp.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 items-center">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  تاریخ یادآوری کشیدن بخیه (۷ تا ۱۰ روز پس از جراحی)
                </label>
                <JalaliDatePicker value={impSutureDate} onChange={setImpSutureDate} />
              </div>
              <label className="flex items-center justify-between gap-2 rounded-xl bg-white border border-violet-200 px-3 py-2 text-[11px] font-black text-violet-900 cursor-pointer mt-3 sm:mt-4">
                <span>بخیه بیمار کشیده شده است ✓</span>
                <input
                  type="checkbox"
                  checked={impSutureRemoved}
                  onChange={(e) => setImpSutureRemoved(e.target.checked)}
                  className="rounded accent-violet-600 w-4 h-4"
                />
              </label>
            </div>
          </div>

          {/* 4) Prosthetic Details (Healing Cuff GH, Impression Technique, Retention Type, Abutment, Crown Material, Shade, Lab) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                سایز و ارتفاع لثه هیلینگ (GH)
              </label>
              <select
                value={impHealingCuff}
                onChange={(e) => setImpHealingCuff(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
              >
                {IMPLANT_HEALING_CUFF_OPTIONS.map((hc) => (
                  <option key={hc} value={hc}>
                    {hc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                تکنیک قالب‌گیری ایمپلنت
              </label>
              <select
                value={impImpressionTech}
                onChange={(e) =>
                  setImpImpressionTech(
                    e.target.value as 'open_tray' | 'closed_tray' | 'digital_scan_body'
                  )
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
              >
                {IMPLANT_IMPRESSION_TECHNIQUES.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                نوع اتصال روکش ایمپلنت
              </label>
              <select
                value={impCrownRetention}
                onChange={(e) =>
                  setImpCrownRetention(e.target.value as 'screw_retained' | 'cement_retained')
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
              >
                <option value="screw_retained">پیچ‌شونده (Screw-Retained)</option>
                <option value="cement_retained">سمان‌شونده (Cement-Retained)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">نوع اباتمنت</label>
              <select
                value={impAbutmentType}
                onChange={(e) => setImpAbutmentType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
              >
                {IMPLANT_ABUTMENT_OPTIONS.map((ab) => (
                  <option key={ab} value={ab}>
                    {ab}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">جنس روکش ایمپلنت</label>
              <select
                value={impCrownMaterial}
                onChange={(e) => setImpCrownMaterial(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
              >
                {IMPLANT_CROWN_MATERIALS.map((cm) => (
                  <option key={cm} value={cm}>
                    {cm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">رنگ روکش (Shade)</label>
              <input
                type="text"
                value={impCrownShade}
                onChange={(e) => setImpCrownShade(e.target.value)}
                placeholder="A2"
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-black dir-ltr text-center"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">لابراتوار سازنده روکش</label>
              <select
                value={impLabName}
                onChange={(e) => setImpLabName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
              >
                {labs.map((lb) => (
                  <option key={lb.id} value={lb.name}>
                    {lb.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4.5) Implant Failure & Company Warranty Replacement Section */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-800">
                وضعیت جوش‌خوردن و گارانتی تعویض شرکتی فیکسچر
              </span>
              <select
                value={impWarrantyStatus}
                onChange={(e) =>
                  setImpWarrantyStatus(
                    e.target.value as 'active' | 'failed_warranty_claim' | 'reimplanted_warranty'
                  )
                }
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-black"
              >
                <option value="active">گارانتی فعال و استئواینتگریشن طبیعی ✓</option>
                <option value="failed_warranty_claim">
                  عدم جوش‌خوردن (Failure) — ثبت مرجوعی گارانتی شرکت
                </option>
                <option value="reimplanted_warranty">
                  کاشت مجدد رایگان با فیکسچر تعویضی گارانتی شرکت (Re-implant)
                </option>
              </select>
            </div>

            {impWarrantyStatus !== 'active' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-200/70">
                <div>
                  <label className="block text-[10px] font-bold text-rose-700 mb-0.5">
                    علت شکست / عدم جوش‌خوردن فیکسچر
                  </label>
                  <select
                    value={impFailureReason || IMPLANT_FAILURE_REASONS[0]}
                    onChange={(e) => setImpFailureReason(e.target.value)}
                    className="w-full rounded-xl border border-rose-200 bg-white px-2 py-1.5 text-[10.5px] font-bold"
                  >
                    {IMPLANT_FAILURE_REASONS.map((fr) => (
                      <option key={fr} value={fr}>
                        {fr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    بارکد / LOT فیکسچر خارج‌شده جهت تحویل به شرکت
                  </label>
                  <input
                    type="text"
                    value={impReplacedBarcode}
                    onChange={(e) => setImpReplacedBarcode(e.target.value)}
                    placeholder="بارکد یا LOT فیکسچر قبلی..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold dir-ltr"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    تاریخ کاشت مجدد گارانتی
                  </label>
                  <JalaliDatePicker
                    value={impReimplantDate || today}
                    onChange={setImpReimplantDate}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 5) Smart 2 / 3 / 4 / 6 Month Osseointegration Protocol & Auto Timeline Dates */}
          <div className="rounded-2xl bg-cyan-50/60 border border-cyan-200/80 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-cyan-950">
                پروتکل استئواینتگریشن و زمان‌بندی خودکار یادآوری (۲، ۳، ۴ و ۶ ماهه)
              </span>
              <span className="text-[10px] font-black text-cyan-700">
                محاسبه اتوماتیک هیلینگ ← قالب‌گیری ← لابراتوار ← تحویل روکش
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {OSSEOINTEGRATION_PROTOCOLS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => handleSelectOsseoProtocol(pr)}
                  className={`p-2 rounded-xl text-right transition border ${
                    impProtocolId === pr.id
                      ? 'bg-cyan-600 text-white border-cyan-600 shadow-xs'
                      : 'bg-white text-slate-700 border-cyan-200/70 hover:bg-cyan-100/50'
                  }`}
                >
                  <span className="block text-[11px] font-black">{pr.label}</span>
                  <span
                    className={`block text-[9.5px] font-bold mt-0.5 ${
                      impProtocolId === pr.id ? 'text-cyan-100' : 'text-slate-400'
                    }`}
                  >
                    {pr.subtitle}
                  </span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  ۱. تاریخ جراحی کاشت <span className="text-rose-600">*</span>
                </label>
                <JalaliDatePicker
                  value={surgeryDate}
                  onChange={(nextDate) => {
                    setSurgeryDate(nextDate);
                    const computed = computeImplantTimelineDates(nextDate, impOsseoMonths);
                    setHealingDate(computed.healingDateKey);
                    setImpressionDate(computed.impressionDateKey);
                    setLabOrderDate(computed.labOrderDateKey);
                    setDeliveryDate(computed.deliveryDateKey);
                  }}
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  ۲. تاریخ بستن هیلینگ ({toPersianDigits(impOsseoMonths)} ماه بعد)
                </label>
                <JalaliDatePicker value={healingDate} onChange={setHealingDate} />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">۳. تاریخ قالب‌گیری</label>
                <JalaliDatePicker value={impressionDate} onChange={setImpressionDate} />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">۴. تاریخ سفارش لب</label>
                <JalaliDatePicker value={labOrderDate} onChange={setLabOrderDate} />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">۵. تاریخ تحویل روکش</label>
                <JalaliDatePicker value={deliveryDate} onChange={setDeliveryDate} />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">یادآور هوشمند (روز قبل)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={impRemDays}
                  onChange={(e) => setImpRemDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-black tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* 6) Stage & Primary Surgeon + Multi-Doctor Per-Stage Toggle */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">مرحله فعلی خط روند</label>
                <select
                  value={impStage}
                  onChange={(e) => setImpStage(e.target.value as ImplantStage)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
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
                onChange={(nextDoc) => {
                  setImpDoctor(nextDoc);
                  setImpStageDoctors((prev) => ({
                    ...prev,
                    planned: prev.planned || nextDoc,
                    surgery: prev.surgery || nextDoc,
                  }));
                }}
                doctors={doctors}
                label="پزشک اصلی / جراح کاشت"
                required
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-black text-violet-800 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={impAllowMultiDoctorStages}
                onChange={(e) => setImpAllowMultiDoctorStages(e.target.checked)}
                className="rounded accent-violet-600 w-4 h-4"
              />
              <span>
                انجام مراحل توسط پزشکان مختلف (مثلاً یک پزشک جراحی، یکی سینوس‌لیفت، یکی هیلینگ و قالب‌گیری)
              </span>
            </label>

            {impAllowMultiDoctorStages && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {[
                  { id: 'surgery' as ImplantStage, title: 'پزشک جراحی کاشت' },
                  { id: 'healing' as ImplantStage, title: 'پزشک مرحله هیلینگ' },
                  { id: 'impression' as ImplantStage, title: 'پزشک قالب‌گیری' },
                  { id: 'delivered' as ImplantStage, title: 'پزشک تحویل روکش' },
                ].map((st) => (
                  <div key={st.id}>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">{st.title}</label>
                    <select
                      value={impStageDoctors[st.id] || impDoctor}
                      onChange={(e) => {
                        const chosen = e.target.value;
                        setImpStageDoctors((prev) => ({ ...prev, [st.id]: chosen }));
                        setImpSurgeryItems((prev) =>
                          prev.map((it) => (it.stage === st.id ? { ...it, doctorName: chosen } : it))
                        );
                      }}
                      className="w-full rounded-xl border border-violet-200 bg-white px-2 py-1.5 text-[11px] font-black text-slate-800"
                    >
                      {doctors.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 7) Checkbox-Based Adjunct Procedures & Multi-Doctor Stages (کشیدن همزمان، جراحی عقل، GBR، پیوند استخوان، گرفت، سینوس‌لیفت، ممبران، پودر استخوان، هیلینگ و روکش) */}
          <div className="rounded-2xl bg-amber-50/50 border border-amber-200/80 p-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div>
                <h4 className="text-xs font-black text-slate-900">
                  چک‌لیست تیک‌دار جراحی‌های مکمل ایمپلنت (با قابلیت وارد کردن قیمت دستی و انتخاب پزشک مجزا برای هر مورد)
                </h4>
                <p className="text-[10px] font-bold text-amber-900">
                  با زدن تیک هر گزینه (کشیدن همزمان، جراحی عقل، GBR، پیوند استخوان، گرفت، سینوس‌لیفت، ممبران، پودر استخوان و...) کادر قیمت دستی و پزشک انجام‌دهنده فعال شده و مستقیم در محاسبات می‌آید. فقط هزینه فیکسچر با مطب است.
                </p>
              </div>
            </div>

            {/* Interactive Checkbox Grid for IMPLANT_ADJUNCT_PRESETS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {IMPLANT_ADJUNCT_PRESETS.map((pr) => {
                const matchedItem = impSurgeryItems.find(
                  (it) => it.presetId === pr.id || it.title === pr.title
                );
                const isChecked = Boolean(matchedItem);
                return (
                  <div
                    key={pr.id}
                    className={`rounded-xl border p-2 transition space-y-1.5 ${
                      isChecked
                        ? 'bg-white border-cyan-500 ring-1 ring-cyan-200 shadow-2xs'
                        : 'bg-white/75 border-amber-200/80 hover:bg-white'
                    }`}
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              handleAddAdjunctSurgeryItem(pr);
                            } else if (matchedItem) {
                              handleRemoveSurgeryItem(matchedItem.id);
                            }
                          }}
                          className="rounded accent-cyan-600 w-4 h-4 shrink-0"
                        />
                        <span className="text-[11px] font-black text-slate-900 truncate">
                          {pr.shortTitle || pr.title}
                        </span>
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 tabular-nums shrink-0">
                        {isChecked && matchedItem
                          ? shortToman(matchedItem.patientFee)
                          : shortToman(pr.defaultPatientFee)}
                      </span>
                    </label>

                    {isChecked && matchedItem && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 text-[10px]">
                        <div>
                          <label className="block text-[9px] font-bold text-cyan-700 mb-0.5">
                            قیمت دستی (تومان)
                          </label>
                          <TomanAmountInput
                            value={matchedItem.patientFee}
                            onChange={(v) =>
                              handleUpdateSurgeryItem(matchedItem.id, { patientFee: v })
                            }
                            inputClassName="rounded-lg py-1 text-[11px] bg-cyan-50/40"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] font-bold text-slate-500 mb-0.5">
                            پزشک انجام‌دهنده
                          </label>
                          <select
                            value={matchedItem.doctorName}
                            onChange={(e) =>
                              handleUpdateSurgeryItem(matchedItem.id, {
                                doctorName: e.target.value,
                              })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10.5px] font-black"
                          >
                            {doctors.map((d) => (
                              <option key={d.id} value={d.name}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Custom Adjunct Row Input */}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={impCustomAdjunctTitle}
                onChange={(e) => setImpCustomAdjunctTitle(e.target.value)}
                placeholder="افزودن جراحی یا بیومتریال دلخواه (سایر)..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
              <button
                type="button"
                disabled={!impCustomAdjunctTitle.trim()}
                onClick={() => {
                  if (!impCustomAdjunctTitle.trim()) return;
                  const next = [
                    ...impSurgeryItems,
                    {
                      id: `ims-${Date.now().toString(36)}`,
                      category: 'custom' as const,
                      title: impCustomAdjunctTitle.trim(),
                      brandOrDetail: '',
                      stage: impStage,
                      stageTag: impStage,
                      doctorName: impStageDoctors[impStage] || impDoctor || doctors[0]?.name || '',
                      dateKey: surgeryDate || today,
                      patientFee: 3000000,
                      materialOwnerCost: 0,
                      labCost: 0,
                      done: true,
                    },
                  ];
                  setImpSurgeryItems(next);
                  recalcImplantFormTotals(next);
                  setImpCustomAdjunctTitle('');
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 disabled:bg-slate-300 text-white text-[11px] font-black"
              >
                + افزودن سایر
              </button>
            </div>

            {/* Editable Surgery & Biomaterial Items List (With Performed Checkbox & Fixture-Only Owner Cost) */}
            <div className="space-y-2">
              {impSurgeryItems.map((it, idx) => {
                const isFixtureItem = it.category === 'fixture_surgery';
                const isDone = it.done !== false;
                return (
                  <div
                    key={it.id}
                    className={`rounded-xl border p-2.5 space-y-2 shadow-2xs ${
                      isDone
                        ? 'bg-white border-slate-200/90'
                        : 'bg-slate-50/90 border-dashed border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span className="w-5 h-5 rounded-full bg-cyan-100 text-cyan-800 text-[10px] font-black flex items-center justify-center shrink-0">
                          {toPersianDigits(idx + 1)}
                        </span>
                        <input
                          type="text"
                          value={it.title}
                          onChange={(e) =>
                            handleUpdateSurgeryItem(it.id, { title: e.target.value })
                          }
                          className="font-black text-xs text-slate-900 bg-transparent border-b border-transparent focus:border-cyan-400 outline-none w-full"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <label
                          className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer border ${
                            isDone
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                          title="فقط کارهای انجام‌شده در سهم پزشک محاسبه می‌شوند"
                        >
                          <input
                            type="checkbox"
                            checked={isDone}
                            onChange={(e) =>
                              handleUpdateSurgeryItem(it.id, { done: e.target.checked })
                            }
                            className="rounded accent-emerald-600 w-3.5 h-3.5"
                          />
                          <span>{isDone ? 'انجام شد ✓ (محاسبه در سهم پزشک)' : 'در انتظار انجام (آتی)'}</span>
                        </label>

                        <button
                          type="button"
                          onClick={() => handleRemoveSurgeryItem(it.id)}
                          className="p-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 shrink-0"
                          title="حذف این آیتم"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px]">
                      <div>
                        <label className="block text-[9.5px] font-bold text-slate-500 mb-0.5">
                          پزشک انجام‌دهنده این مرحله
                        </label>
                        <select
                          value={it.doctorName}
                          onChange={(e) =>
                            handleUpdateSurgeryItem(it.id, { doctorName: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-black"
                        >
                          {doctors.map((d) => (
                            <option key={d.id} value={d.name}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[9.5px] font-bold text-cyan-700 mb-0.5">
                          تعرفه بیمار (دستی - تومان)
                        </label>
                        <TomanAmountInput
                          value={it.patientFee}
                          onChange={(v) =>
                            handleUpdateSurgeryItem(it.id, { patientFee: v })
                          }
                          inputClassName="rounded-lg py-1 text-xs bg-white"
                        />
                      </div>

                      {isFixtureItem ? (
                        <div>
                          <label className="block text-[9.5px] font-bold text-amber-700 mb-0.5">
                            هزینه خرید فیکسچر (فقط با مطب)
                          </label>
                          <TomanAmountInput
                            value={it.materialOwnerCost || 0}
                            onChange={(v) =>
                              handleUpdateSurgeryItem(it.id, { materialOwnerCost: v })
                            }
                            inputClassName="rounded-lg py-1 text-xs bg-amber-50/40 border-amber-200"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col justify-center rounded-lg bg-slate-50 border border-slate-200/70 px-2 py-1">
                          <span className="text-[9px] font-bold text-slate-400">هزینه فیکسچر مطب</span>
                          <span className="text-[10px] font-black text-emerald-700">
                            ۰ ت (فقط فیکسچر با مطب است)
                          </span>
                        </div>
                      )}

                      <div>
                        <label className="block text-[9.5px] font-bold text-pink-700 mb-0.5">
                          هزینه ساخت لب (در صورت روکش)
                        </label>
                        <TomanAmountInput
                          value={it.labCost || 0}
                          onChange={(v) =>
                            handleUpdateSurgeryItem(it.id, { labCost: v })
                          }
                          inputClassName="rounded-lg py-1 text-xs bg-pink-50/40 border-pink-200"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Formula Preview Box */}
            {(() => {
              const sumFee = impSurgeryItems.reduce((s, x) => s + (Number(x.patientFee) || 0), 0);
              const sumPerformedFee = impSurgeryItems
                .filter((x) => x.done !== false)
                .reduce((s, x) => s + (Number(x.patientFee) || 0), 0);
              const sumFix = impSurgeryItems
                .filter((x) => x.category === 'fixture_surgery')
                .reduce((s, x) => s + (Number(x.materialOwnerCost) || 0), 0);
              const sumLab = impSurgeryItems.reduce((s, x) => s + (Number(x.labCost) || 0), 0);
              return (
                <div className="rounded-xl bg-white border border-amber-200 px-3 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[10.5px] tabular-nums">
                  <div>
                    <span className="block text-[9.5px] font-bold text-slate-400">جمع کل تعرفه بیمار</span>
                    <span className="font-black text-cyan-800">{formatToman(sumFee)}</span>
                  </div>
                  <div>
                    <span className="block text-[9.5px] font-bold text-emerald-700">کارکرد انجام‌شده (مبنای سهم پزشک)</span>
                    <span className="font-black text-emerald-700">{formatToman(sumPerformedFee)}</span>
                  </div>
                  <div>
                    <span className="block text-[9.5px] font-bold text-amber-700">فقط فیکسچر با مطب</span>
                    <span className="font-black text-amber-800">{formatToman(sumFix)}</span>
                  </div>
                  <div>
                    <span className="block text-[9.5px] font-bold text-pink-700">هزینه لب پروتز</span>
                    <span className="font-black text-pink-800">{formatToman(sumLab)}</span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 8) Initial / Total Paid Amount & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                دریافتی اولیه / پیش‌پرداخت جلسه جراحی (تومان)
              </label>
              <TomanAmountInput
                value={
                  impSessionPayments.length > 0
                    ? impSessionPayments.reduce((s, sp) => s + sp.amount, 0)
                    : impPaidAmount
                }
                onChange={(v) => {
                  setImpPaidAmount(v);
                  if (v > 0 && impSessionPayments.length === 0) {
                    setImpSessionPayments([
                      {
                        id: `isp-${Date.now().toString(36)}`,
                        stage: impStage,
                        amount: v,
                        dateKey: surgeryDate || today,
                        method: 'card',
                        doctorName: impDoctor,
                        note: 'دریافتی جلسه اول جراحی ایمپلنت',
                      },
                    ]);
                  } else if (impSessionPayments.length === 1) {
                    setImpSessionPayments([{ ...impSessionPayments[0], amount: v }]);
                  }
                }}
                inputClassName="rounded-2xl py-2.5 text-sm bg-white"
              />
              <span className="block text-[9.5px] font-bold text-slate-400 mt-0.5">
                دریافتی جلسات بعدی (هیلینگ، قالب‌گیری، روکش) را نیز می‌توانید با دکمه «+ دریافتی جلسه» روی کارت ثبت کنید.
              </span>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت جراحی و پرونده</label>
              <textarea
                rows={2}
                value={impNotes}
                onChange={(e) => setImpNotes(e.target.value)}
                placeholder="تورک کاشت (Ncm)، کیفیت استخوان (D1-D4)، نوع ممبران..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold"
              />
            </div>
          </div>

          {(!impPatientId || !impTooth.trim() || !resolvedImpBrand.trim() || !impDoctor.trim() || !surgeryDate) && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-black text-amber-900">
              لطفاً تمام موارد ستاره‌دار (*) شامل بیمار، شماره دندان پالمر، برند و تاریخ جراحی را تکمیل کنید.
            </div>
          )}

          <button
            type="submit"
            disabled={!impPatientId || !impTooth.trim() || !resolvedImpBrand.trim() || !impDoctor.trim() || !surgeryDate}
            className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
          >
            {editingImplantId ? 'ذخیره تغییرات پرونده ایمپلنت' : 'ثبت نهایی پرونده ایمپلنت و زمان‌بندی یادآورها'}
          </button>
        </form>
      </GlassBottomSheet>

      {/* ==================== PER-SESSION IMPLANT PATIENT PAYMENT / CHECK / INSTALLMENT MODAL ==================== */}
      <GlassBottomSheet
        open={Boolean(sessionPayModalCase)}
        onClose={() => setSessionPayModalCase(null)}
        title={
          sessionPayModalCase
            ? `ثبت مالی مرحله ایمپلنت — ${sessionPayModalCase.patientName}`
            : 'ثبت مالی مرحله ایمپلنت'
        }
        subtitle={
          sessionPayModalCase
            ? `دندان ${formatPalmerUnicode(sessionPayModalCase.toothPalmer)} · برند ${sessionPayModalCase.brand} · اتصال مستقیم به بخش مالی و یادآور هوشمند`
            : undefined
        }
        accentHex="#10B981"
        icon={<Wallet className="w-5 h-5" />}
      >
        {sessionPayModalCase && (
          <form onSubmit={handleSaveImplantSessionPayment} className="space-y-3">
            {(() => {
              const econ = computeImplantCaseEconomics(sessionPayModalCase, doctorShareRules);
              return (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-2.5 grid grid-cols-3 gap-2 text-center text-[10.5px] tabular-nums">
                  <div>
                    <span className="block text-[9.5px] font-bold text-slate-400">تعرفه کل ایمپلنت</span>
                    <span className="font-black text-slate-900">{shortToman(econ.totalPatientFee)}</span>
                  </div>
                  <div>
                    <span className="block text-[9.5px] font-bold text-emerald-600">دریافتی تاکنون</span>
                    <span className="font-black text-emerald-700">{shortToman(econ.totalPaidByPatient)}</span>
                  </div>
                  <div>
                    <span className="block text-[9.5px] font-bold text-rose-600">مانده قابل دریافت</span>
                    <span className="font-black text-rose-600">{shortToman(econ.remainingPatientBalance)}</span>
                  </div>
                </div>
              );
            })()}

            {/* Document Kind Selector: Cash/Card vs Check vs Installment vs Guarantee Check */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-600">
                نوع سند مالی مرحله ایمپلنت
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { id: 'payment' as const, label: 'نقدی / کارت‌خوان', color: 'bg-emerald-600' },
                  { id: 'check' as const, label: 'چک صیادی مرحله', color: 'bg-amber-500' },
                  { id: 'installment' as const, label: 'تقسیط مرحله‌ای', color: 'bg-cyan-600' },
                  { id: 'guarantee_check' as const, label: 'چک ضمانت ۱۲۰٪', color: 'bg-indigo-600' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSessionPayDocKind(opt.id);
                      const stLabel =
                        IMPLANT_STEPS.find((s) => s.id === sessionPayStage)?.label || 'جراحی ایمپلنت';
                      setSessionPayTitle(
                        opt.id === 'check'
                          ? `چک مرحله ${stLabel} ایمپلنت (${sessionPayModalCase.brand})`
                          : opt.id === 'installment'
                          ? `قسط مرحله ${stLabel} ایمپلنت (${sessionPayModalCase.brand})`
                          : opt.id === 'guarantee_check'
                          ? `چک ضمانت ۱۲۰٪ ایمپلنت (${sessionPayModalCase.brand})`
                          : `دریافتی جلسه ${stLabel} (${sessionPayModalCase.brand})`
                      );
                    }}
                    className={`py-2 px-2 rounded-xl text-[11px] font-black transition ${
                      sessionPayDocKind === opt.id
                        ? `${opt.color} text-white shadow-xs`
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="block text-[9.5px] font-bold text-amber-800 pt-0.5">
                قانون مطب: کارکرد و سهم پزشک فقط از روی مراحل انجام‌شده حساب می‌شود و چک، اقساط یا بدهی بیمار هیچ خللی در محاسبه سهم پزشک ایجاد نمی‌کند.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">مرحله جلسه درمانی</label>
                <select
                  value={sessionPayStage}
                  onChange={(e) => {
                    const st = e.target.value as ImplantStage;
                    setSessionPayStage(st);
                    setSessionPayDoctor(
                      sessionPayModalCase.stageDoctors?.[st] || sessionPayModalCase.doctorName
                    );
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                >
                  {IMPLANT_STEPS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">پزشک جلسه</label>
                <select
                  value={sessionPayDoctor}
                  onChange={(e) => setSessionPayDoctor(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {sessionPayDocKind === 'installment'
                    ? 'مبلغ کل تقسیط این مرحله (تومان)'
                    : sessionPayDocKind === 'guarantee_check'
                    ? 'مبلغ چک ضمانت (تومان)'
                    : 'مبلغ این جلسه / چک (تومان)'}{' '}
                  <span className="text-rose-600">*</span>
                </label>
                <TomanAmountInput
                  value={sessionPayAmount}
                  onChange={setSessionPayAmount}
                  inputClassName="rounded-2xl py-2.5 text-sm bg-white"
                />
              </div>

              {sessionPayDocKind === 'payment' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">روش پرداخت</label>
                  <select
                    value={sessionPayMethod}
                    onChange={(e) => setSessionPayMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              ) : sessionPayDocKind === 'installment' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    تعداد اقساط ماهانه
                  </label>
                  <select
                    value={sessionPayInstallmentMonths}
                    onChange={(e) => setSessionPayInstallmentMonths(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                  >
                    {[1, 2, 3, 4, 6, 8, 10, 12].map((m) => (
                      <option key={m} value={m}>
                        {toPersianDigits(m)} قسط ماهانه (هر قسط:{' '}
                        {shortToman(Math.round(sessionPayAmount / m))})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">نام بانک صادرکننده</label>
                  <input
                    type="text"
                    value={sessionPayBankName}
                    onChange={(e) => setSessionPayBankName(e.target.value)}
                    placeholder="ملت، ملی، سامان، صادرات..."
                    className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                  />
                </div>
              )}

              {(sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    شماره چک / شناسه ۱۶ رقمی صیادی
                  </label>
                  <input
                    type="text"
                    value={sessionPayCheckNumber}
                    onChange={(e) => setSessionPayCheckNumber(e.target.value)}
                    placeholder="شماره چک صیادی..."
                    className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold dir-ltr"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {sessionPayDocKind === 'payment' ? 'تاریخ دریافت' : 'تاریخ ثبت / تحویل سند'}
                </label>
                <JalaliDatePicker value={sessionPayDate} onChange={setSessionPayDate} />
              </div>

              {sessionPayDocKind !== 'payment' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      {sessionPayDocKind === 'installment'
                        ? 'سررسید قسط اول'
                        : 'تاریخ سررسید چک'}
                    </label>
                    <JalaliDatePicker value={sessionPayDueDate} onChange={setSessionPayDueDate} />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      یادآور هوشمند سررسید (چند روز قبل؟)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={sessionPayReminderDays}
                      onChange={(e) => setSessionPayReminderDays(Number(e.target.value))}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-black tabular-nums"
                    />
                  </div>
                </>
              )}

              <div className={sessionPayDocKind === 'payment' ? '' : 'col-span-2'}>
                <label className="block text-xs font-bold text-slate-600 mb-1">توضیح جلسه (اختیاری)</label>
                <input
                  type="text"
                  value={sessionPayNote}
                  onChange={(e) => setSessionPayNote(e.target.value)}
                  placeholder="مثلاً: دریافتی جلسه بستن هیلینگ / چک مرحله پروتز روکش..."
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={sessionPayAmount <= 0}
              className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-sm font-black shadow-md transition"
            >
              {sessionPayDocKind === 'payment'
                ? 'ثبت دریافتی جلسه و همگام‌سازی خودکار با بخش مالی'
                : sessionPayDocKind === 'check'
                ? 'ثبت چک صیادی مرحله ایمپلنت + فعال‌سازی یادآور سررسید'
                : sessionPayDocKind === 'installment'
                ? `ثبت ${toPersianDigits(sessionPayInstallmentMonths)} قسط ایمپلنت + فعال‌سازی یادآور سررسید`
                : 'ثبت چک ضمانت ۱۲۰٪ ایمپلنت در صندوق مالی'}
            </button>
          </form>
        )}
      </GlassBottomSheet>

      <LiveBarcodeScannerModal
        open={barcodeScannerOpen}
        onClose={() => {
          setBarcodeScannerOpen(false);
          setBarcodeCheckoutTargetCase(null);
        }}
        title={
          barcodeCheckoutTargetCase
            ? `اسکن بارکد خروجی فیکسچر — ${barcodeCheckoutTargetCase.patientName}`
            : 'اسکن زنده بارکد فیکسچر ایمپلنت (یا ورود دستی)'
        }
        subtitle={
          barcodeCheckoutTargetCase
            ? `دندان ${formatPalmerUnicode(barcodeCheckoutTargetCase.toothPalmer)} · برند ${barcodeCheckoutTargetCase.brand} · کسر خودکار از انبار پس از کاشت`
            : 'بارکد جعبه فیکسچر (بایوتم، انی‌وان، آستم، SIC، B&B و...) را جلوی دوربین بگیرید یا کد را دستی وارد کنید'
        }
        initialBarcode={
          barcodeCheckoutTargetCase
            ? barcodeCheckoutTargetCase.fixtureBarcode || ''
            : impFixtureBarcode
        }
        onDetected={(res: ScannedImplantBarcodeResult) => {
          if (barcodeCheckoutTargetCase) {
            void handleFixtureBarcodeCheckout(barcodeCheckoutTargetCase, res);
          } else {
            handleApplyScannedBarcodeToForm(res);
          }
        }}
      />

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </ModulePageShell>
  );
};
