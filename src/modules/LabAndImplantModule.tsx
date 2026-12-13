import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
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
import QRCode from 'qrcode';
import { ImplantStage3DIcon } from '../components/Clinical3DIcons';
import { DentalShadePicker } from '../components/DentalShadePicker';
import { DoctorLockField } from '../components/DoctorLockField';
import { GlassBottomSheet, SheetDrillRow } from '../components/GlassBottomSheet';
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
import { VoiceDictationButton } from '../components/VoiceDictationButton';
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
    requestTwoStepConfirmation,
  } = useClinic();

  const isDoctorRole = activeStaff.role === 'doctor';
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
  const [implantCardTab, setImplantCardTab] = useState<
    Record<string, 'stages' | 'surgeries' | 'finance' | 'specs'>
  >({});
  const [implantFocusedStage, setImplantFocusedStage] = useState<
    Record<string, ImplantStage>
  >({});
  const [expandedLabLedger, setExpandedLabLedger] = useState<Record<string, boolean>>({});
  const [expandedDoctorLab, setExpandedDoctorLab] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [courierQrOrder, setCourierQrOrder] = useState<LabOrder | null>(null);
  const [courierQrDataUrl, setCourierQrDataUrl] = useState('');
  const [courierLinkCopied, setCourierLinkCopied] = useState(false);
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [labSheetOpen, setLabSheetOpen] = useState(false);
  const [labSubSheet, setLabSubSheet] = useState<
    null | 'shade' | 'courier_link' | 'notes_stage'
  >(null);
  const [editingLabOrderId, setEditingLabOrderId] = useState<string | undefined>(undefined);
  const [implantSheetOpen, setImplantSheetOpen] = useState(false);
  const [implantSubSheet, setImplantSubSheet] = useState<
    null | 'surgeries' | 'doctors' | 'barcode_lab' | 'clinical'
  >(null);
  const [editingSurgeryItemId, setEditingSurgeryItemId] = useState<string | null>(null);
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
  const [sessionPayMethod, setSessionPayMethod] = useState<PaymentMethod | ''>('');
  const [sessionPayBankName, setSessionPayBankName] = useState('');
  const [sessionPayCheckNumber, setSessionPayCheckNumber] = useState('');
  const [sessionPayInstallmentMonths, setSessionPayInstallmentMonths] = useState(3);
  const [sessionPayReminderDays, setSessionPayReminderDays] = useState(3);
  const [sessionPayDoctor, setSessionPayDoctor] = useState(isDoctorRole ? defaultDoctorNameForStaff : '');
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
  const [impPatientSnapshot, setImpPatientSnapshot] = useState<Patient | null>(null);

  // New / Edit Lab Order state (2-step verified form — starts unselected)
  const [labFormStep, setLabFormStep] = useState<1 | 2>(1);
  const [orderVerifyCheck1, setOrderVerifyCheck1] = useState(false);
  const [orderVerifyCheck2, setOrderVerifyCheck2] = useState(false);
  const [sendCourierSmsOnSave, setSendCourierSmsOnSave] = useState(true);
  const [pendingTrackingCode, setPendingTrackingCode] = useState('');
  const [pendingHandoverPin, setPendingHandoverPin] = useState('');

  const [labPatientId, setLabPatientId] = useState('');
  const [labPatientSnapshot, setLabPatientSnapshot] = useState<Patient | null>(null);
  const [labTooth, setLabTooth] = useState('');
  const [labDoctor, setLabDoctor] = useState(isDoctorRole ? defaultDoctorNameForStaff : '');
  const [selectedLabName, setSelectedLabName] = useState('');
  const [labType, setLabType] = useState<'fixed' | 'mobile'>('fixed');
  const [workTypeChoice, setWorkTypeChoice] = useState('');
  const [customWorkType, setCustomWorkType] = useState('');
  const [materialChoice, setMaterialChoice] = useState('');
  const [customMaterial, setCustomMaterial] = useState('');
  const [labPipelineId, setLabPipelineId] = useState<LabPipelineId>('fixed_standard');
  const [shade, setShade] = useState('');
  const [shadeSystem, setShadeSystem] = useState('VITA Classical');
  const [translucency, setTranslucency] = useState('طبیعی (Normal)');
  const [gumShade, setGumShade] = useState('');
  const [labUnitCount, setLabUnitCount] = useState(1);
  const [labInitialStage, setLabInitialStage] = useState<LabStage>('sent');
  const [sendDate, setSendDate] = useState(today);
  const [dueDate, setDueDate] = useState(addDaysToJalaliKey(today, 5));
  /** هزینه ساخت لابراتوار (تسویه مطب با لب و کسر در فرمول پزشک) */
  const [labCost, setLabCost] = useState(0);
  /** تعرفه پروتز برای بیمار (دریافتی از بیمار — کاملاً مجزا از هزینه تسویه با لب) */
  const [labPatientCharge, setLabPatientCharge] = useState(0);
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

  // New / Edit Implant state (starts unselected to prevent accidental submissions)
  const [impPatientId, setImpPatientId] = useState('');
  const [impTooth, setImpTooth] = useState('');
  const [impDoctor, setImpDoctor] = useState(isDoctorRole ? defaultDoctorNameForStaff : '');
  const [impAllowMultiDoctorStages, setImpAllowMultiDoctorStages] = useState(false);
  const [impBrandChoice, setImpBrandChoice] = useState('');
  const [impCustomBrand, setImpCustomBrand] = useState('');
  const [impSize, setImpSize] = useState('');
  const [impAbutmentType, setImpAbutmentType] = useState(IMPLANT_ABUTMENT_OPTIONS[0]);
  const [impCrownMaterial, setImpCrownMaterial] = useState(IMPLANT_CROWN_MATERIALS[0]);
  const [impCrownShade, setImpCrownShade] = useState('A2');
  const [impLabName, setImpLabName] = useState('');
  const [impProtocolId, setImpProtocolId] = useState('osseo-3m-mandible');
  const [impOsseoMonths, setImpOsseoMonths] = useState(3);
  const [impStage, setImpStage] = useState<ImplantStage>('surgery');
  const [impFixtureOwnerCost, setImpFixtureOwnerCost] = useState(0);
  const [impLabCost, setImpLabCost] = useState(0);
  const [impTotalCost, setImpTotalCost] = useState(0);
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
        patientId?: string;
        patientName?: string;
        targetModule?: string;
        autoOpenNew?: boolean;
        toothPalmer?: string;
        doctorName?: string;
        treatmentTitle?: string;
        labCost?: number;
      };
      if (!payload.targetModule || payload.targetModule === mode) {
        sessionStorage.removeItem('minadental_focus_patient_module');
        if (payload.patientName) setSearchQuery(payload.patientName);
        if (payload.autoOpenNew) {
          const matchedPat = patients.find(
            (p) =>
              (payload.patientId && p.id === payload.patientId) ||
              (payload.patientName && p.fullName.trim() === payload.patientName.trim())
          );
          const patTrts = matchedPat
            ? treatments
                .filter(
                  (t) =>
                    t.patientId === matchedPat.id ||
                    t.patientName.trim() === matchedPat.fullName.trim()
                )
                .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
            : [];
          const latestTrt = patTrts[0];
          const resolvedTooth = payload.toothPalmer || latestTrt?.toothPalmer || '';
          const resolvedDoctor =
            payload.doctorName ||
            latestTrt?.doctorName ||
            (isDoctorRole ? defaultDoctorNameForStaff : '');

          if (mode === 'lab') {
            setEditingLabOrderId(undefined);
            if (matchedPat) {
              setLabPatientId(matchedPat.id);
              setLabPatientSnapshot(matchedPat);
            }
            if (resolvedTooth) setLabTooth(resolvedTooth);
            if (resolvedDoctor) setLabDoctor(resolvedDoctor);
            if (latestTrt) setLabLinkedTreatmentId(latestTrt.id);
            if (payload.treatmentTitle) {
              setLabNotes(`درمان مرتبط: ${payload.treatmentTitle}`);
            }
            if (payload.labCost && payload.labCost > 0) {
              setLabCost(payload.labCost);
            }
            setLabSheetOpen(true);
          } else if (mode === 'implant') {
            setEditingImplantId(undefined);
            if (matchedPat) {
              setImpPatientId(matchedPat.id);
              setImpPatientSnapshot(matchedPat);
            }
            if (resolvedTooth) setImpTooth(resolvedTooth);
            if (resolvedDoctor) {
              setImpDoctor(resolvedDoctor);
              setImpStageDoctors((prev) => ({
                ...prev,
                planned: resolvedDoctor,
                surgery: resolvedDoctor,
              }));
            }
            setImplantSheetOpen(true);
          }
        }
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode, patients, treatments, isDoctorRole, defaultDoctorNameForStaff]);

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
    setSelectedLabName('');
    setLabCourierName('');
    setLabCourierPhone('');
    setWorkTypeChoice('');
    setCustomWorkType('');
    setMaterialChoice('');
    setCustomMaterial('');
    setLabPipelineId(nextType === 'fixed' ? 'fixed_standard' : 'mobile_quick');
    setLabCost(0);
    setLabPatientCharge(0);
    setDueDate(addDaysToJalaliKey(sendDate, 5));
    if (nextType === 'fixed') {
      setGumShade('');
    }
  };

  const handleSelectWorkOption = (val: string) => {
    setWorkTypeChoice(val);
    if (!val) {
      setMaterialChoice('');
      setCustomMaterial('');
      setLabCost(0);
      setLabPatientCharge(0);
      return;
    }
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
    setEditingLabOrderId(undefined);
    setLabFormStep(1);
    setOrderVerifyCheck1(false);
    setOrderVerifyCheck2(false);
    setSendCourierSmsOnSave(true);
    setPendingTrackingCode(generateLabTrackingCode());
    setPendingHandoverPin(generateHandoverPin());

    setLabPatientId('');
    setLabPatientSnapshot(null);
    setLabPatientSearch('');
    setLabTooth('');
    setLabDoctor(isDoctorRole ? defaultDoctorNameForStaff : '');
    setSelectedLabName('');
    setLabType('fixed');
    setWorkTypeChoice('');
    setCustomWorkType('');
    setMaterialChoice('');
    setCustomMaterial('');
    setLabPipelineId('fixed_standard');
    setShade('');
    setShadeSystem('VITA Classical');
    setTranslucency('طبیعی (Normal)');
    setGumShade('');
    setLabUnitCount(1);
    setLabInitialStage('sent');
    setSendDate(today);
    setDueDate(addDaysToJalaliKey(today, 5));
    setLabCost(0);
    setLabPatientCharge(0);
    setLabRemDays(reminderPrefs.labDaysBefore);
    setLabCourierName('');
    setLabCourierPhone('');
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
    setPendingHandoverPin(l.handoverPin || generateHandoverPin());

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
    const defaultProto = OSSEOINTEGRATION_PROTOCOLS[0];
    const dates = computeImplantTimelineDates(today, defaultProto.id, addDaysToJalaliKey);
    const initialDoc = isDoctorRole ? defaultDoctorNameForStaff : '';

    setEditingImplantId(undefined);
    setImpPatientId('');
    setImpPatientSnapshot(null);
    setImpPatientSearch('');
    setImpTooth('');
    setImpDoctor(initialDoc);
    setImpAllowMultiDoctorStages(false);
    setImpBrandChoice('');
    setImpCustomBrand('');
    setImpSize('');
    setImpFixtureBarcode('');
    setImpFixtureRef('');
    setImpFixtureLot('');
    setImpBarcodeCheckedOut(false);
    setImpAbutmentType(IMPLANT_ABUTMENT_OPTIONS[0]);
    setImpCrownMaterial(IMPLANT_CROWN_MATERIALS[0]);
    setImpCrownShade('A2');
    setImpLabName('');
    setImpProtocolId(defaultProto.id);
    setImpOsseoMonths(defaultProto.months);
    setImpStage('surgery');
    setSurgeryDate(today);
    setHealingDate(dates.healingDateKey);
    setImpressionDate(dates.impressionDateKey);
    setLabOrderDate(dates.labOrderDateKey);
    setDeliveryDate(dates.deliveryDateKey);
    setImpRemDays(reminderPrefs.implantDaysBefore);
    setImpStageDoctors(
      initialDoc
        ? {
            planned: initialDoc,
            surgery: initialDoc,
            osseointegration: initialDoc,
            healing: initialDoc,
            impression: initialDoc,
            lab: initialDoc,
            delivered: initialDoc,
          }
        : {}
    );
    setImpSurgeryItems([]);
    setImpTotalCost(0);
    setImpFixtureOwnerCost(0);
    setImpLabCost(0);
    setImpPaidAmount(0);
    setImpSessionPayments([]);
    setImpBoneDensity('D2');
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
    setImpExtraToothDraft('');
    setImpCreateSeparateCases(false);
    setImpWarrantyStatus('active');
    setImpFailureReason('');
    setImpReplacedBarcode('');
    setImpReplacedLot('');
    setImpReimplantDate('');
    setImpPreOpChecklist({
      cbctBoneVerified: false,
      nerveSinusClearance: false,
      anticoagulantChecked: false,
      diabetesHbA1cControlled: false,
      prophylacticAntibiotic: false,
    });
    setImpNotes('');
    setImplantSubSheet(null);
    setEditingSurgeryItemId(null);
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
    setImplantSubSheet(null);
    setEditingSurgeryItemId(null);
    setImplantSheetOpen(true);
  };

  const handleSelectImplantBrandPreset = (presetBrand: string) => {
    setImpBrandChoice(presetBrand);
    if (!presetBrand) {
      setImpSize('');
      setImpFixtureBarcode('');
      setImpFixtureRef('');
      setImpFixtureLot('');
      setImpFixtureOwnerCost(0);
      setImpLabCost(0);
      setImpTotalCost(0);
      setImpSurgeryItems([]);
      return;
    }
    if (presetBrand === CUSTOM_OTHER_VALUE) return;
    const found = IMPLANT_BRAND_PRESETS.find((b) => b.brand === presetBrand);
    if (!found) return;
    setImpSize(found.defaultSize);
    setImpFixtureBarcode(found.defaultBarcode);
    setImpFixtureRef(found.defaultRefCode);
    setImpFixtureLot(found.defaultLotNumber);
    setImpFixtureOwnerCost(found.defaultFixtureOwnerCost);
    setImpLabCost(found.defaultLabCost);

    const nextItems =
      impSurgeryItems.length === 0
        ? buildDefaultSurgeryItemsForBrand(
            found.brand,
            found.defaultSize,
            impDoctor || defaultDoctorNameForStaff,
            surgeryDate || today,
            healingDate || today,
            impressionDate || today,
            found.defaultFixtureOwnerCost,
            found.defaultSurgeryPatientFee,
            found.defaultCrownPatientFee,
            found.defaultLabCost
          )
        : impSurgeryItems.map((it) => {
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

    await requestTwoStepConfirmation({
      kind: 'update',
      moduleLabel: 'ایمپلنت و انبار فیکسچر',
      actionTitle: `خروجی فیکسچر با بارکد (${targetCase.patientName})`,
      summaryText: `برند: ${scanRes.matchedPreset?.brand || targetCase.brand} · بارکد: ${scanRes.barcode}`,
      fields: [
        { label: 'بیمار', afterValue: targetCase.patientName },
        { label: 'دندان (پالمر)', afterValue: formatPalmerUnicode(targetCase.toothPalmer) },
        { label: 'بارکد فیکسچر', afterValue: scanRes.barcode, isChanged: true },
        { label: 'کد رفرنس / LOT', afterValue: `${scanRes.refCode || '—'} · ${scanRes.lotNumber || '—'}` },
        { label: 'تغییر انبار', afterValue: matchedInv ? `کسر ۱ عدد از ${matchedInv.name}` : 'ثبت قلم بارکد در انبار و کسر ۱ عدد', isChanged: true },
      ],
    });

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
    return newItem.id;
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
    setSessionPayMethod('');
    setSessionPayBankName('');
    setSessionPayCheckNumber('');
    setSessionPayInstallmentMonths(3);
    setSessionPayReminderDays(3);
    setSessionPayDoctor(stageDoc);
    setSessionPayNote('');
  };

  const handleSaveImplantSessionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionPayModalCase || sessionPayAmount <= 0) return;

    if (sessionPayDocKind === 'payment' && !sessionPayMethod) {
      setFeedback('انتخاب روش پرداخت الزامی است.');
      return;
    }
    if (
      (sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') &&
      (!sessionPayBankName.trim() || !sessionPayCheckNumber.trim())
    ) {
      setFeedback('برای ثبت چک ایمپلنت، وارد کردن نام بانک و شماره چک الزامی است.');
      return;
    }

    // 1) If Check, Guarantee Check, or Multi-Month Installment Plan was chosen:
    // Record directly in clinic financials with smart due-date reminders.
    // Remember: Doctor share is 100% based on performed work and NEVER affected by patient checks/installments!
    if (sessionPayDocKind !== 'payment') {
      if (sessionPayDocKind === 'installment' && sessionPayInstallmentMonths > 1) {
        const planId = `plan-imp-${Date.now().toString(36)}`;
        const perMonth = Math.round(sessionPayAmount / sessionPayInstallmentMonths);
        await requestTwoStepConfirmation({
          kind: 'create',
          moduleLabel: 'مالی ایمپلنت (اقساط)',
          actionTitle: `ثبت طرح اقساط ${toPersianDigits(sessionPayInstallmentMonths)} ماهه ایمپلنت`,
          summaryText: `بیمار: ${sessionPayModalCase.patientName} · مبلغ کل: ${formatToman(sessionPayAmount)}`,
          fields: [
            { label: 'بیمار', afterValue: sessionPayModalCase.patientName },
            { label: 'دندان و برند', afterValue: `${formatPalmerUnicode(sessionPayModalCase.toothPalmer)} · ${sessionPayModalCase.brand}` },
            { label: 'جمع مبلغ تقسیط', afterValue: formatToman(sessionPayAmount), isChanged: true },
            { label: 'تعداد اقساط', afterValue: `${toPersianDigits(sessionPayInstallmentMonths)} قسط · حدود ${formatToman(perMonth)}`, isChanged: true },
            { label: 'شروع سررسید', afterValue: formatJalaliDisplay(sessionPayDueDate) },
          ],
        });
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
          )}) با یادآور سررسید در بخش مالی ثبت شد.`
        );
        setSessionPayModalCase(null);
        return;
      }

      await upsertFinancial({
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
            ? sessionPayBankName.trim()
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
      });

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

    // 2) Immediate Cash / Card / POS / Transfer Payment — ONE consolidated 2-step preview BEFORE writing financial + implant
    const confirmedMethod = sessionPayMethod as PaymentMethod;
    await requestTwoStepConfirmation({
      kind: 'create',
      moduleLabel: 'مالی و ایمپلنت',
      actionTitle: `تأیید دریافتی جلسه ایمپلنت (${sessionPayModalCase.patientName})`,
      summaryText: `مبلغ: ${formatToman(sessionPayAmount)} · روش: ${PAYMENT_METHOD_LABELS[confirmedMethod]}`,
      fields: [
        { label: 'نام بیمار', afterValue: sessionPayModalCase.patientName },
        { label: 'دندان و برند', afterValue: `${formatPalmerUnicode(sessionPayModalCase.toothPalmer)} · ${sessionPayModalCase.brand}` },
        { label: 'عنوان دریافتی', afterValue: sessionPayTitle.trim() || 'دریافتی جلسه ایمپلنت' },
        { label: 'مبلغ دریافتی', afterValue: formatToman(sessionPayAmount), isChanged: true },
        { label: 'روش پرداخت', afterValue: PAYMENT_METHOD_LABELS[confirmedMethod], isChanged: true },
        { label: 'تاریخ', afterValue: formatJalaliDisplay(sessionPayDate) },
      ],
    });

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
            paymentMethod: confirmedMethod,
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
      paymentMethod: confirmedMethod,
      doctorName: sessionPayDoctor || sessionPayModalCase.doctorName,
      linkedFinancialId: linkedFinId,
      note: sessionPayNote.trim() || undefined,
    };

    const nextPayments = [...(sessionPayModalCase.sessionPayments || []), newPayment];
    const sumSessions = nextPayments.reduce((s, p) => s + p.amount, 0);
    const nextPaid = Math.max((sessionPayModalCase.paidAmount || 0) + sessionPayAmount, sumSessions);

    await upsertImplant(
      {
        ...sessionPayModalCase,
        paidAmount: nextPaid,
        sessionPayments: nextPayments,
      },
      { skipConfirmation: true }
    );

    triggerHaptic('success');
    setFeedback(
      `دریافتی جلسه (${formatToman(sessionPayAmount)}) برای ${sessionPayModalCase.patientName} ثبت و در مالی همگام‌سازی شد.`
    );
    setSessionPayModalCase(null);
  };

  const handleClearImplantFinancialItem = async (im: ImplantCase, fin: FinancialItem) => {
    if (fin.status === 'paid') return;
    await upsertFinancial({
      ...fin,
      status: 'paid',
      installmentPaidCount: fin.installmentTotalCount || 1,
    });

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
        handoverPin: pendingHandoverPin.trim() || prevOrder?.handoverPin || undefined,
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
    try {
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'تسویه لابراتوار و مالی',
        actionTitle: `تأیید تسویه سفارش لابراتوار (${order.labName})`,
        summaryText: `بیمار: ${order.patientName} · مبلغ: ${formatToman(order.cost)}`,
        fields: [
          { label: 'لابراتوار', afterValue: order.labName },
          { label: 'بیمار و نوع کار', afterValue: `${order.patientName} · ${order.workType}` },
          { label: 'مبلغ تسویه', afterValue: formatToman(order.cost), isChanged: true },
          { label: 'ثبت سند هزینه مالی', afterValue: canManageFinance && order.cost > 0 ? 'بله (ثبت خودکار)' : 'خیر' },
        ],
      });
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
      await upsertLabOrder(
        {
          ...order,
          paymentStatus: 'paid',
          paidDateKey: today,
          linkedFinancialId: finId,
        },
        { skipConfirmation: true }
      );
      triggerHaptic('success');
      setFeedback(`هزینه لابراتوار ${order.patientName} (${formatToman(order.cost)}) تسویه و در مالی ثبت شد.`);
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      setFeedback('تسویه سفارش لابراتوار تکمیل نشد.');
    }
  };

  const handleSettleAllForLabPartner = async (labName: string, unpaidOrders: LabOrder[]) => {
    if (unpaidOrders.length === 0) return;
    try {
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
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      setFeedback('تسویه جمعی لابراتوار تکمیل نشد.');
    }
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

    try {
      await requestTwoStepConfirmation({
        kind: existingLabOrder ? 'update' : 'create',
        moduleLabel: 'ارسال ایمپلنت به لابراتوار',
        actionTitle: `تأیید ارسال روکش ایمپلنت به ${targetLabName}`,
        summaryText: `بیمار: ${im.patientName} · دندان: ${formatPalmerUnicode(toothDisplay)}`,
        fields: [
          { label: 'بیمار', afterValue: im.patientName },
          { label: 'لابراتوار مقصد', afterValue: targetLabName, isChanged: true },
          { label: 'نوع پروتز', afterValue: `روکش ایمپلنت ${retentionLabel} (${im.brand})` },
          { label: 'دندان و تعداد واحد', afterValue: `${formatPalmerUnicode(toothDisplay)} (${toPersianDigits(unitCount)} واحد)` },
          { label: 'هزینه ساخت لابراتوار', afterValue: formatToman(labSettlementCost), isChanged: true },
        ],
      });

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
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      setFeedback('ارسال روکش ایمپلنت به لابراتوار تکمیل نشد.');
    }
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
          label: 'تقویم کامل مراحل درمان',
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
    const shouldRestoreInventoryNow =
      !impBarcodeCheckedOut &&
      Boolean(prevCase?.barcodeCheckedOut);

    let matchedInvId = prevCase?.linkedInventoryId;
    let savedMainImplant: ImplantCase;
    try {
      savedMainImplant = await upsertImplant({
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

    // Only deduct/restore fixture inventory AFTER 2-step implant confirmation succeeds (prevents orphan inventory changes on cancel)
    if (shouldDeductInventoryNow) {
      const cleanCode = impFixtureBarcode.replace(/\s+/g, '');
      const matchedInv =
        inventory.find(
          (inv) =>
            inv.barcode &&
            inv.barcode.replace(/\s+/g, '') === cleanCode
        ) ||
        inventory.find(
          (inv) =>
            inv.brand &&
            inv.brand.toLowerCase().includes(resolvedImpBrand.trim().toLowerCase())
        );
      if (matchedInv) {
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
          if (savedMainImplant.linkedInventoryId !== matchedInv.id) {
            await upsertImplant(
              { ...savedMainImplant, linkedInventoryId: matchedInv.id },
              { skipConfirmation: true }
            );
          }
        } catch {
          // non-blocking inventory sync
        }
      } else {
        const matchedPreset = IMPLANT_BRAND_PRESETS.find((b) => b.brand === resolvedImpBrand.trim());
        try {
          const createdInv = await upsertInventory(
            {
              name: `فیکسچر ایمپلنت ${resolvedImpBrand.trim()} (${impSize.trim() || matchedPreset?.defaultSize || '4.0×10'})`,
              category: 'فیکسچر و قطعات ایمپلنت',
              brand: resolvedImpBrand.trim(),
              barcode: impFixtureBarcode.trim(),
              refCode: impFixtureRef.trim() || matchedPreset?.defaultRefCode || '',
              lotNumber: impFixtureLot.trim() || matchedPreset?.defaultLotNumber || '',
              quantity: Math.max(0, 10 - unitsToDeduct),
              minQuantity: 3,
              unit: 'عدد',
              expiryKey: addDaysToJalaliKey(today, 730),
              supplier: `نمایندگی رسمی ${resolvedImpBrand.trim()}`,
            },
            { skipConfirmation: true }
          );
          matchedInvId = createdInv.id;
          await upsertImplant(
            { ...savedMainImplant, linkedInventoryId: createdInv.id },
            { skipConfirmation: true }
          );
        } catch {
          // non-blocking inventory sync
        }
      }
    } else if (shouldRestoreInventoryNow && prevCase) {
      const targetInv =
        (prevCase.linkedInventoryId &&
          inventory.find((inv) => inv.id === prevCase.linkedInventoryId)) ||
        inventory.find(
          (inv) =>
            inv.barcode &&
            prevCase.fixtureBarcode &&
            inv.barcode.replace(/\s+/g, '') === prevCase.fixtureBarcode.replace(/\s+/g, '')
        );
      if (targetInv) {
        try {
          await upsertInventory(
            {
              ...targetInv,
              quantity: targetInv.quantity + unitsToDeduct,
            },
            { skipConfirmation: true }
          );
        } catch {
          // non-blocking inventory restore
        }
      }
    }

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
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      setFeedback('ذخیره پرونده ایمپلنت تکمیل نشد.');
    }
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

                      {/* Vertical Colored Prices & Metadata */}
                      <div className="rounded-xl bg-white border border-slate-200/70 p-2.5 space-y-1 text-[11px] font-bold tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">هزینه لب</span>
                          <span className="font-black text-pink-600">
                            {shortToman(l.cost)} · {isPaid ? 'تسویه' : 'باز'}
                          </span>
                        </div>
                        {l.patientCharge ? (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">تعرفه بیمار</span>
                            <span className="font-black text-cyan-700">{shortToman(l.patientCharge)}</span>
                          </div>
                        ) : null}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                          <span className="text-slate-500">رنگ و جنس</span>
                          <span className="font-black text-slate-800 inline-flex items-center gap-1">
                            <span>{l.material || '—'}</span>
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-slate-300 inline-block"
                              style={{ backgroundColor: shadeHex }}
                            />
                            <span className="dir-ltr">{l.shade}</span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">ارسال · پزشک</span>
                          <span className="font-black text-slate-700">
                            {formatJalaliDisplay(l.sendDateKey)} · {l.doctorName}
                          </span>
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

                        <button
                          type="button"
                          onClick={async () => {
                            const code = l.trackingCode || `MD-${l.id.slice(-5).toUpperCase()}`;
                            const url = `${window.location.origin}?courier=${encodeURIComponent(code)}`;
                            setCourierQrOrder({ ...l, trackingCode: code });
                            setCourierLinkCopied(false);
                            try {
                              const qrUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
                              setCourierQrDataUrl(qrUrl);
                            } catch {
                              setCourierQrDataUrl('');
                            }
                          }}
                          className="px-2.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-black flex items-center gap-1 hover:bg-amber-100"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR پیک</span>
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
          <div className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3.5 space-y-1.5 text-[11.5px] font-bold tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">هزینه لب</span>
              <span className="font-black text-pink-600">
                {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.totalLabSettlementCost, 0))}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">تعرفه بیماران</span>
              <span className="font-black text-cyan-700">
                {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.totalPatientProstheticCharge, 0))}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">سهم کسر پزشکان</span>
              <span className="font-black text-amber-600">
                {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.doctorShareDeductionImpact, 0))}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">سهم کسر مطب</span>
              <span className="font-black text-indigo-600">
                {shortToman(perDoctorLabLedger.reduce((s, d) => s + d.ownerShareDeductionImpact, 0))}
              </span>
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

                    <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-2.5 space-y-1 text-[11px] font-bold tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">هزینه لب</span>
                        <span className="font-black text-pink-600">{shortToman(docRow.totalLabSettlementCost)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">پرداختی به لب</span>
                        <span className="font-black text-emerald-600">{shortToman(docRow.paidToLab)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">مانده به لب</span>
                        <span className={`font-black ${docRow.unpaidToLab > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {docRow.unpaidToLab > 0 ? shortToman(docRow.unpaidToLab) : 'تسویه'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                        <span className="text-slate-500">کسر از پزشک</span>
                        <span className="font-black text-amber-600">− {shortToman(docRow.doctorShareDeductionImpact)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">کسر از مطب</span>
                        <span className="font-black text-indigo-600">− {shortToman(docRow.ownerShareDeductionImpact)}</span>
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
          {/* Fixed-Position Vertical Colored Lab Accounting Summary */}
          <div className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">جمع کارکرد لب</span>
              <span className="font-black text-cyan-700">{formatToman(labAccountingSummary.totalAll)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">تسویه‌شده</span>
              <span className="font-black text-emerald-700">{formatToman(labAccountingSummary.totalPaid)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">مانده بدهی</span>
              <span className={`font-black ${labAccountingSummary.totalUnpaid > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {formatToman(labAccountingSummary.totalUnpaid)}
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
                  ویرایش لابراتوار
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
      {mode === 'implant' && activeChip === 'schedule' && (
        <div className="mb-3 rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2 text-xs tabular-nums">
          <div className="flex items-center justify-between">
            <span className="font-bold text-rose-600">کشیدن بخیه</span>
            <span className="font-black text-rose-600">
              {toPersianDigits(
                implants.filter(
                  (i) => i.stage !== 'planned' && i.stage !== 'delivered' && !i.sutureRemoved
                ).length
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-600">فراخوان هیلینگ</span>
            <span className="font-black text-amber-600">
              {toPersianDigits(
                implants.filter(
                  (i) => i.stage === 'surgery' || i.stage === 'osseointegration' || i.stage === 'healing'
                ).length
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-indigo-600">قالب و لابراتوار</span>
            <span className="font-black text-indigo-600">
              {toPersianDigits(
                implants.filter((i) => i.stage === 'impression' || i.stage === 'lab').length
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-600">تحویل‌شده</span>
            <span className="font-black text-emerald-600">
              {toPersianDigits(implants.filter((i) => i.stage === 'delivered').length)}
            </span>
          </div>
        </div>
      )}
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

            const cardTab = implantCardTab[im.id] ?? 'stages';
            const focusedStageId = implantFocusedStage[im.id] ?? im.stage;
            const focusedStageIdx = Math.max(
              0,
              scheduleRows.findIndex((s) => s.id === focusedStageId)
            );
            const focusedRow = scheduleRows[focusedStageIdx] ?? scheduleRows[idx] ?? scheduleRows[0];
            const focusedIsDone = focusedStageIdx < idx;
            const focusedIsCurrent = focusedStageIdx === idx;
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
            const financeCount = (im.sessionPayments?.length || 0) + caseChecksAndInst.length;

            const focusStage = (stageId: ImplantStage) => {
              triggerHaptic('selection');
              setImplantFocusedStage((p) => ({ ...p, [im.id]: stageId }));
              setImplantCardTab((p) => ({ ...p, [im.id]: 'stages' }));
              if (!isOpen) {
                setExpanded((p) => ({ ...p, [im.id]: true }));
              }
            };

            return (
              <div
                key={im.id}
                className="rounded-[24px] bg-white/95 border border-slate-200/80 shadow-[0_2px_12px_rgba(15,23,42,0.04)] px-3.5 py-3 space-y-2.5 overflow-hidden"
              >
                {/* ROW 1: Icon + Patient Name & Brand/Palmer (Right) | Stage Pill (Left) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    triggerHaptic('selection');
                    setExpanded((p) => ({ ...p, [im.id]: !isOpen }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpanded((p) => ({ ...p, [im.id]: !isOpen }));
                    }
                  }}
                  className="flex items-center justify-between gap-2.5 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-[14px] bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0">
                      <Anchor className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14px] font-black text-slate-900 leading-tight truncate">
                        {im.patientName}
                      </h3>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 mt-0.5 truncate">
                        <span className="truncate">{im.brand}</span>
                        <span>·</span>
                        <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[10.5px] font-black whitespace-nowrap shrink-0 ${curStep.badgeCls}`}
                  >
                    {curStep.label}
                  </span>
                </div>

                {/* ROW 2: Clean 7-Dot Connected Progress Rail (No cramped label clutter) */}
                <div className="flex items-center justify-between gap-1 px-1 py-0.5">
                  {IMPLANT_STEPS.map((st, sIdx) => {
                    const isDone = sIdx < idx;
                    const isCurrent = sIdx === idx;
                    const isFocused = isOpen && cardTab === 'stages' && focusedStageId === st.id;
                    return (
                      <React.Fragment key={st.id}>
                        <button
                          type="button"
                          onClick={() => focusStage(st.id)}
                          title={st.label}
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${
                            isDone
                              ? 'bg-emerald-500 text-white'
                              : isCurrent
                              ? 'bg-violet-600 text-white ring-4 ring-violet-100'
                              : 'bg-slate-100 text-slate-400 hover:bg-cyan-50'
                          } ${isFocused ? 'ring-2 ring-offset-1 ring-cyan-500 scale-105' : ''}`}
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

                {/* ROW 3: Quiet Single Date Line + Details Toggle */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] font-bold text-slate-400 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    جایگذاری: {formatJalaliDisplay(im.surgeryDateKey)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setExpanded((p) => ({ ...p, [im.id]: !isOpen }));
                    }}
                    className="inline-flex items-center gap-1 text-cyan-700 font-black"
                  >
                    <span>{isOpen ? 'بستن' : 'جزئیات'}</span>
                    {isOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* ROW 4: Fixed-Position Vertical Colored Price Stack */}
                <div className="pt-2 border-t border-slate-100 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">هزینه کل</span>
                    <span className="font-black text-cyan-600">{shortToman(econ.totalPatientFee)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">دریافتی</span>
                    <span className="font-black text-emerald-600">{shortToman(econ.totalPaidByPatient)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">مانده</span>
                    <span
                      className={`font-black ${
                        econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {econ.remainingPatientBalance > 0
                        ? shortToman(econ.remainingPatientBalance)
                        : 'تسویه ✓'}
                    </span>
                  </div>
                </div>

                {/* ROW 5: Clean Stage Selector Dropdown + Edit / Delete (Matching Reference Card) */}
                <div className="flex items-center gap-2 pt-0.5">
                  {canManageImplant && canEditExistingRecords ? (
                    <select
                      value={im.stage}
                      onChange={(e) => {
                        const nextSt = e.target.value as ImplantStage;
                        const label = IMPLANT_STEPS.find((s) => s.id === nextSt)?.label || nextSt;
                        triggerHaptic('selection');
                        void upsertImplant({ ...im, stage: nextSt });
                        setImplantFocusedStage((p) => ({ ...p, [im.id]: nextSt }));
                        setFeedback(`${im.patientName}: مرحله به «${label}» تغییر یافت.`);
                      }}
                      className="flex-1 min-w-0 h-10 rounded-2xl bg-slate-50 border border-slate-200/80 px-3 text-xs font-black text-slate-800"
                    >
                      {IMPLANT_STEPS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex-1 h-10 rounded-2xl bg-slate-50 border border-slate-200/80 px-3 flex items-center text-xs font-black text-slate-700">
                      {curStep.label}
                    </div>
                  )}

                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => openEditImplantSheet(im)}
                      className="h-10 px-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-700 hover:bg-cyan-50 hover:text-cyan-700 text-xs font-black shrink-0"
                    >
                      ویرایش
                    </button>
                  )}

                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void deleteImplant(im.id)}
                      className="h-10 px-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-500 hover:bg-rose-50 hover:text-rose-600 text-xs font-black shrink-0"
                      title="حذف (قفل رمز مدیر)"
                    >
                      حذف
                    </button>
                  )}
                </div>

                {/* EXPANDED SMART CHIP DRAWER (Only opens on demand) */}
                {(isOpen || activeChip === 'schedule') && (
                  <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                    {/* Single-Row Quick Tools Strip inside Drawer */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {canManageImplant && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            setBarcodeCheckoutTargetCase(im);
                            setBarcodeScannerOpen(true);
                          }}
                          className={`shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl border text-[10.5px] font-black flex items-center gap-1 ${
                            im.barcodeCheckedOut
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                        >
                          <ScanBarcode className="w-3.5 h-3.5" />
                          <span>{im.barcodeCheckedOut ? 'بارکد ✓' : 'اسکن بارکد'}</span>
                        </button>
                      )}
                      {canManageImplant && (
                        <button
                          type="button"
                          onClick={() => openSessionPaymentModal(im)}
                          className="shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-black flex items-center gap-1"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>+ دریافتی</span>
                        </button>
                      )}
                      {canManageImplant && canEditExistingRecords && im.stage !== 'planned' && (
                        <button
                          type="button"
                          onClick={async () => {
                            triggerHaptic('selection');
                            const nextRemoved = !im.sutureRemoved;
                            await upsertImplant({
                              ...im,
                              sutureRemoved: nextRemoved,
                              sutureRemovalDateKey:
                                im.sutureRemovalDateKey || addDaysToJalaliKey(im.surgeryDateKey, 8),
                            });
                            setFeedback(
                              nextRemoved
                                ? `بخیه ${im.patientName} کشیده شد ✓`
                                : `بخیه ${im.patientName} در انتظار`
                            );
                          }}
                          className={`shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl border text-[10.5px] font-black flex items-center gap-1 ${
                            im.sutureRemoved
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{im.sutureRemoved ? 'بخیه ✓' : 'بخیه'}</span>
                        </button>
                      )}
                      {(canManageImplant || canManageLab) && (
                        <button
                          type="button"
                          onClick={() => void handleSyncImplantToLabOrder(im)}
                          className="shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl bg-fuchsia-50 text-fuchsia-800 border border-fuchsia-200 text-[10.5px] font-black flex items-center gap-1"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>{im.linkedLabOrderId ? 'لب ✓' : 'ارسال لب'}</span>
                        </button>
                      )}
                      {onQuickBookAppointment && im.stage !== 'delivered' && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            onQuickBookAppointment({
                              patientId: im.patientId,
                              patientName: im.patientName,
                              patientPhone: pat?.phone || '',
                              notes: `جلسه ایمپلنت (${nextStep ? nextStep.label : curStep.label}) · دندان ${formatPalmerUnicode(im.toothPalmer)}`,
                            });
                          }}
                          className="shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl bg-sky-50 text-sky-700 text-[10.5px] font-black flex items-center gap-1"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>نوبت</span>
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
                            customTitle: `یادآوری ایمپلنت (${curStep.label})`,
                            customMessage: `${im.patientName} عزیز، ایمپلنت دندان (${formatPalmerUnicode(im.toothPalmer)}) شما در مرحله «${curStep.label}» قرار دارد.`,
                          });
                        }}
                        className="shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl bg-violet-50 text-violet-700 text-[10.5px] font-black flex items-center gap-1"
                      >
                        <MessageSquareText className="w-3.5 h-3.5" />
                        <span>پیامک</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openImplantPassportSlip(im)}
                        className="shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-[10.5px] font-black flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>پاسپورت</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPrintSlip({
                            kind: 'pre_invoice',
                            title: 'پرونده ایمپلنت',
                            slipNumber: `IMP-${im.id.slice(-5).toUpperCase()}`,
                            dateKey: im.surgeryDateKey,
                            patientName: im.patientName,
                            patientPhone: pat?.phone,
                            fileNumber: pat?.fileNumber,
                            doctorName: im.doctorName,
                            rows: [
                              {
                                label: 'برند و سایز',
                                value: `${im.brand}${im.implantSize ? ` (${im.implantSize})` : ''}`,
                                highlight: 'primary',
                              },
                              {
                                label: 'دندان',
                                value: formatPalmerUnicode(im.toothPalmer),
                                toothPalmer: im.toothPalmer,
                              },
                              ...econ.itemRows.map((r) => ({
                                label: `${r.item.title} (${r.item.doctorName})`,
                                value: `${shortToman(r.patientFee)} | سهم پزشک: ${shortToman(r.doctorShare)}`,
                              })),
                              { label: 'دریافتی', value: formatToman(econ.totalPaidByPatient) },
                              { label: 'باقی‌مانده', value: formatToman(econ.remainingPatientBalance) },
                              { label: 'فیکسچر مطب', value: formatToman(econ.totalFixtureOwnerCost) },
                            ],
                            totalAmount: econ.totalPatientFee,
                            notes: im.notes || undefined,
                          })
                        }
                        className="shrink-0 whitespace-nowrap h-8 px-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[10.5px] font-black flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ</span>
                      </button>
                    </div>
                    {/* 4-Tab Segmented Chip Switcher */}
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100/90 border border-slate-200/70">
                      {(
                        [
                          { id: 'stages', label: 'مراحل' },
                          {
                            id: 'surgeries',
                            label: `جراحی (${toPersianDigits(econ.itemRows.length)})`,
                          },
                          {
                            id: 'finance',
                            label:
                              financeCount > 0
                                ? `مالی (${toPersianDigits(financeCount)})`
                                : 'مالی و چک',
                          },
                          { id: 'specs', label: 'شناسنامه' },
                        ] as const
                      ).map((tab) => {
                        const isActiveTab = cardTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setImplantCardTab((p) => ({ ...p, [im.id]: tab.id }));
                            }}
                            className={`h-8 rounded-xl text-[10.5px] font-black whitespace-nowrap transition ${
                              isActiveTab
                                ? 'bg-white text-cyan-700 shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* TAB 1: INTERACTIVE STAGE WHEEL / STEPPER (Replaces 7 stacked cards with 1 sleek selector) */}
                    {cardTab === 'stages' && focusedRow && (
                      <div className="space-y-2">
                        {/* Horizontal Snap-Scroll Stage Wheel Rail */}
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 snap-x snap-mandatory">
                          {scheduleRows.map((st, sIdx) => {
                            const selected = st.id === focusedRow.id;
                            const done = sIdx < idx;
                            const current = sIdx === idx;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => {
                                  triggerHaptic('selection');
                                  setImplantFocusedStage((p) => ({ ...p, [im.id]: st.id }));
                                }}
                                className={`snap-center shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[10.5px] font-black whitespace-nowrap transition ${
                                  selected
                                    ? 'bg-cyan-600 text-white border-cyan-600 shadow-xs'
                                    : current
                                    ? 'bg-violet-50 text-violet-800 border-violet-300'
                                    : done
                                    ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    selected
                                      ? 'bg-white'
                                      : done
                                      ? 'bg-emerald-500'
                                      : current
                                      ? 'bg-violet-600'
                                      : 'bg-slate-300'
                                  }`}
                                />
                                <span>{st.shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Single Focused Stage Control Card with Prev/Next Wheel Arrows */}
                        <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-2.5 space-y-2 tabular-nums">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              disabled={focusedStageIdx <= 0}
                              onClick={() => {
                                const prev = scheduleRows[focusedStageIdx - 1];
                                if (prev) {
                                  triggerHaptic('selection');
                                  setImplantFocusedStage((p) => ({ ...p, [im.id]: prev.id }));
                                }
                              }}
                              className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-600 disabled:opacity-35 flex items-center justify-center shrink-0"
                              aria-label="مرحله قبلی"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>

                            <div className="flex items-center gap-2 min-w-0 flex-1 justify-center">
                              <ImplantStage3DIcon stage={focusedRow.id} size={24} />
                              <div className="min-w-0 text-right">
                                <p className="text-[12px] font-black text-slate-900 truncate">
                                  {focusedRow.label}
                                </p>
                                <p className="text-[10px] font-bold text-slate-500">
                                  {formatJalaliDisplay(focusedRow.dateKey)} · یادآور{' '}
                                  {toPersianDigits(im.reminderDaysBefore)} روز قبل
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={focusedStageIdx >= scheduleRows.length - 1}
                              onClick={() => {
                                const next = scheduleRows[focusedStageIdx + 1];
                                if (next) {
                                  triggerHaptic('selection');
                                  setImplantFocusedStage((p) => ({ ...p, [im.id]: next.id }));
                                }
                              }}
                              className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-600 disabled:opacity-35 flex items-center justify-center shrink-0"
                              aria-label="مرحله بعدی"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                پزشک:
                              </span>
                              {canManageImplant && canEditExistingRecords ? (
                                <select
                                  value={focusedRow.doctorName}
                                  onChange={(e) => {
                                    const newDoc = e.target.value;
                                    const nextStageDocs = {
                                      ...(im.stageDoctors || {}),
                                      [focusedRow.id]: newDoc,
                                    };
                                    const updatedItems = ensureImplantSurgeryItems(im).map((item) =>
                                      item.stage === focusedRow.id
                                        ? { ...item, doctorName: newDoc }
                                        : item
                                    );
                                    void upsertImplant({
                                      ...im,
                                      stageDoctors: nextStageDocs,
                                      surgeryItems: updatedItems,
                                    });
                                    setFeedback(
                                      `پزشک مرحله «${focusedRow.shortLabel}» به ${newDoc} تغییر یافت.`
                                    );
                                  }}
                                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-black text-slate-800"
                                >
                                  {doctors.map((d) => (
                                    <option key={d.id} value={d.name}>
                                      {d.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-[10.5px] font-black text-slate-800 truncate">
                                  {focusedRow.doctorName}
                                </span>
                              )}
                            </div>

                            {canManageImplant && canEditExistingRecords && !focusedIsCurrent ? (
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic('success');
                                  void upsertImplant({ ...im, stage: focusedRow.id });
                                  setFeedback(
                                    `${im.patientName}: مرحله به «${focusedRow.label}» تغییر یافت.`
                                  );
                                }}
                                className="shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-xl bg-cyan-600 text-white text-[10px] font-black"
                              >
                                ثبت مرحله جاری
                              </button>
                            ) : (
                              <span
                                className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-xl text-[10px] font-black ${
                                  focusedIsCurrent
                                    ? 'bg-violet-100 text-violet-800'
                                    : focusedIsDone
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {focusedIsCurrent
                                  ? 'مرحله جاری'
                                  : focusedIsDone
                                  ? 'انجام شد ✓'
                                  : 'آتی'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* TAB 2: SURGERIES & DOCTOR SHARES (Zero overflow, zero verbose banners) */}
                    {cardTab === 'surgeries' && (
                      <div className="space-y-1.5 tabular-nums">
                        {econ.itemRows.map((row) => (
                          <div
                            key={row.item.id}
                            className={`rounded-2xl border p-2.5 space-y-1.5 min-w-0 ${
                              row.isPerformed
                                ? 'bg-white border-slate-200/80'
                                : 'bg-slate-50/80 border-dashed border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                {canManageImplant && canEditExistingRecords ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      triggerHaptic('selection');
                                      const updatedItems = ensureImplantSurgeryItems(im).map((it) =>
                                        it.id === row.item.id
                                          ? { ...it, done: !(it.done !== false) }
                                          : it
                                      );
                                      await upsertImplant({ ...im, surgeryItems: updatedItems });
                                      setFeedback(
                                        `وضعیت «${row.item.title}» به ${
                                          row.isPerformed ? 'آتی' : 'انجام‌شده'
                                        } تغییر یافت.`
                                      );
                                    }}
                                    className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-lg text-[9.5px] font-black flex items-center gap-0.5 transition ${
                                      row.isPerformed
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-200 text-slate-700'
                                    }`}
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>{row.isPerformed ? 'انجام شد' : 'آتی'}</span>
                                  </button>
                                ) : (
                                  <span
                                    className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-black ${
                                      row.isPerformed
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {row.isPerformed ? 'انجام شد' : 'آتی'}
                                  </span>
                                )}
                                <span className="text-[11.5px] font-black text-slate-900 truncate">
                                  {row.item.title}
                                </span>
                              </div>
                              <span className="text-[10px] font-bold text-cyan-700 shrink-0 whitespace-nowrap">
                                {row.item.doctorName}
                              </span>
                            </div>

                            <div className="pt-1.5 border-t border-slate-100 space-y-1 text-[11px] tabular-nums">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500">تعرفه</span>
                                <span className="font-black text-cyan-700">{shortToman(row.patientFee)}</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500">سهم پزشک</span>
                                <span className={`font-black ${row.isPerformed ? 'text-emerald-600' : 'text-slate-400'}`}>
                                  {shortToman(row.isPerformed ? row.doctorShare : row.projectedDoctorShareWhenDone)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500">خالص مطب</span>
                                <span className="font-black text-indigo-600">{shortToman(row.ownerNetShare)}</span>
                              </div>
                              {row.fixtureOwnerCost > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-500">فیکسچر</span>
                                  <span className="font-black text-amber-600">{shortToman(row.fixtureOwnerCost)}</span>
                                </div>
                              )}
                              {row.labCost > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-500">لابراتوار</span>
                                  <span className="font-black text-pink-600">{shortToman(row.labCost)}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* TAB 3: FINANCE, SESSION PAYMENTS & CHECKS */}
                    {cardTab === 'finance' && (
                      <div className="space-y-2 tabular-nums">
                        {canManageImplant && (
                          <div className="grid grid-cols-4 gap-1">
                            <button
                              type="button"
                              onClick={() => openSessionPaymentModal(im, im.stage, 'payment')}
                              className="h-8 rounded-xl bg-emerald-600 text-white text-[10px] font-black whitespace-nowrap"
                            >
                              + نقد/کارت
                            </button>
                            <button
                              type="button"
                              onClick={() => openSessionPaymentModal(im, im.stage, 'check')}
                              className="h-8 rounded-xl bg-amber-500 text-white text-[10px] font-black whitespace-nowrap"
                            >
                              + چک
                            </button>
                            <button
                              type="button"
                              onClick={() => openSessionPaymentModal(im, im.stage, 'installment')}
                              className="h-8 rounded-xl bg-cyan-600 text-white text-[10px] font-black whitespace-nowrap"
                            >
                              + قسط
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openSessionPaymentModal(im, im.stage, 'guarantee_check')
                              }
                              className="h-8 rounded-xl bg-indigo-600 text-white text-[10px] font-black whitespace-nowrap"
                            >
                              + ضمانت
                            </button>
                          </div>
                        )}

                        {im.sessionPayments && im.sessionPayments.length > 0 && (
                          <div className="space-y-1">
                            {im.sessionPayments.map((sp) => {
                              const stageKey = sp.stageTag || sp.stage || 'surgery';
                              const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                              const stLabel =
                                IMPLANT_STEPS.find((s) => s.id === stageKey)?.shortLabel || stageKey;
                              return (
                                <div
                                  key={sp.id}
                                  className="rounded-xl bg-emerald-50/50 border border-emerald-200/70 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-black text-emerald-800 block truncate">
                                      {shortToman(sp.amount)} · {PAYMENT_METHOD_LABELS[methodKey]}
                                    </span>
                                    <span className="text-[9.5px] font-bold text-slate-500 block truncate">
                                      {stLabel} · {formatJalaliDisplay(sp.dateKey)}
                                    </span>
                                  </div>
                                  <span className="text-[9.5px] font-black text-emerald-700 shrink-0">
                                    ثبت ✓
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {caseChecksAndInst.length > 0 && (
                          <div className="space-y-1">
                            {caseChecksAndInst.map((fin) => {
                              const kindLabel =
                                fin.kind === 'check'
                                  ? 'چک'
                                  : fin.kind === 'guarantee_check'
                                  ? 'ضمانت'
                                  : 'قسط';
                              return (
                                <div
                                  key={fin.id}
                                  className="rounded-xl bg-amber-50/50 border border-amber-200/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-black text-slate-900 block truncate">
                                      {kindLabel}: {shortToman(fin.amount)}
                                      {fin.bankName ? ` · ${fin.bankName}` : ''}
                                    </span>
                                    <span className="text-[9.5px] font-bold text-slate-500 block truncate">
                                      سررسید: {formatJalaliDisplay(fin.dueDateKey)}
                                    </span>
                                  </div>
                                  {fin.status === 'paid' ? (
                                    <span className="text-[9.5px] font-black text-emerald-700 shrink-0">
                                      وصول ✓
                                    </span>
                                  ) : canManageFinance && fin.kind !== 'guarantee_check' ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleClearImplantFinancialItem(im, fin)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[9.5px] font-black shrink-0"
                                    >
                                      وصول ✓
                                    </button>
                                  ) : (
                                    <span className="text-[9.5px] font-black text-amber-700 shrink-0">
                                      {fin.kind === 'guarantee_check' ? 'نزد مطب' : 'در انتظار'}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {(!im.sessionPayments || im.sessionPayments.length === 0) &&
                          caseChecksAndInst.length === 0 && (
                            <p className="text-[10.5px] font-bold text-slate-400 text-center py-2">
                              {econ.totalPaidByPatient > 0
                                ? `دریافتی ثبت‌شده: ${shortToman(econ.totalPaidByPatient)}`
                                : 'دریافتی یا چکی ثبت نشده است.'}
                            </p>
                          )}
                      </div>
                    )}

                    {/* TAB 4: COMPACT CLINICAL & PROSTHETIC SPECS */}
                    {cardTab === 'specs' && (
                      <div className="space-y-1.5 text-[10.5px] tabular-nums">
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-1.5">
                            <span className="block text-[9px] font-bold text-slate-400">
                              تراکم و ثبات
                            </span>
                            <span className="font-black text-slate-800 dir-ltr inline-block">
                              {im.boneDensity || 'D2'} · {toPersianDigits(im.insertionTorqueNcm ?? 35)}{' '}
                              Ncm · ISQ {toPersianDigits(im.isqValue ?? 72)}
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-1.5">
                            <span className="block text-[9px] font-bold text-slate-400">
                              هیلینگ و بخیه
                            </span>
                            <span className="font-black text-slate-800 block truncate">
                              {im.healingCuffSpec || 'Ø4.5 × GH 3mm'} ·{' '}
                              {im.sutureRemoved ? 'بخیه ✓' : 'انتظار بخیه'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-1.5">
                            <span className="block text-[9px] font-bold text-slate-400">
                              قالب و اتصال
                            </span>
                            <span className="font-black text-slate-800 block truncate">
                              {IMPLANT_IMPRESSION_TECHNIQUES.find(
                                (t) => t.id === (im.impressionTechnique || 'open_tray')
                              )?.shortLabel || 'Open Tray'}{' '}
                              · {im.crownRetentionType === 'cement_retained' ? 'سمان' : 'پیچ‌شونده'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-1.5">
                            <span className="block text-[9px] font-bold text-slate-400">
                              گارانتی و فیکسچر
                            </span>
                            <span className="font-black text-emerald-700 block truncate">
                              {im.warrantyStatus === 'failed_warranty_claim'
                                ? 'مرجوعی گارانتی'
                                : im.warrantyStatus === 'reimplanted_warranty'
                                ? 'کاشت مجدد ✓'
                                : 'گارانتی فعال ✓'}
                              {' · '}
                              {shortToman(econ.totalFixtureOwnerCost)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[9.5px] font-bold text-slate-500">
                          <span>
                            پروتکل {toPersianDigits(im.osseoMonths || 3)} ماهه
                            {im.preOpChecklist?.cbctBoneVerified !== false ? ' · CBCT ✓' : ''}
                            {im.preOpChecklist?.nerveSinusClearance !== false ? ' · سینوس ✓' : ''}
                            {im.preOpChecklist?.prophylacticAntibiotic !== false
                              ? ' · پروفیلاکسی ✓'
                              : ''}
                          </span>
                          {im.fixtureBarcode && (
                            <span className="dir-ltr font-black text-slate-700">
                              {im.fixtureBarcode} {im.barcodeCheckedOut ? '✓' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* ==================== IMPLANT SESSION PAYMENTS TAB ==================== */}
      {mode === 'implant' && activeChip === 'payments' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">هزینه کل</span>
              <span className="font-black text-cyan-600">
                {shortToman(
                  implants.reduce((s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPatientFee, 0)
                )}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">دریافتی</span>
              <span className="font-black text-emerald-600">
                {shortToman(
                  implants.reduce((s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPaidByPatient, 0)
                )}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
              <span className="font-bold text-slate-500">مانده</span>
              <span className="font-black text-rose-600">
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
                  className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[13.5px] font-black text-slate-900 truncate">{im.patientName}</span>
                      <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${curStep.badgeCls}`}>
                        {curStep.shortLabel}
                      </span>
                      {canManageImplant && (
                        <button
                          type="button"
                          onClick={() => openSessionPaymentModal(im)}
                          className="h-8 px-2.5 rounded-xl bg-emerald-600 text-white text-[10.5px] font-black flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>دریافتی</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">هزینه کل</span>
                      <span className="font-black text-cyan-600">{shortToman(econ.totalPatientFee)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">دریافتی</span>
                      <span className="font-black text-emerald-600">{shortToman(econ.totalPaidByPatient)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">مانده</span>
                      <span className={`font-black ${econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {econ.remainingPatientBalance > 0 ? shortToman(econ.remainingPatientBalance) : 'تسویه ✓'}
                      </span>
                    </div>
                  </div>

                  {im.sessionPayments && im.sessionPayments.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      {im.sessionPayments.map((sp) => {
                        const stageKey = sp.stageTag || sp.stage || 'surgery';
                        const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                        return (
                          <div
                            key={sp.id}
                            className="rounded-xl bg-slate-50 px-2.5 py-1.5 flex items-center justify-between text-[11px] tabular-nums"
                          >
                            <span className="font-bold text-slate-600 truncate">
                              {IMPLANT_STEPS.find((s) => s.id === stageKey)?.shortLabel || stageKey} · {formatJalaliDisplay(sp.dateKey)}
                            </span>
                            <span className="font-black text-emerald-600 shrink-0">
                              {shortToman(sp.amount)} · {PAYMENT_METHOD_LABELS[methodKey]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== IMPLANT BARCODE TAB ==================== */}
      {mode === 'implant' && activeChip === 'barcodes' && (
        <div className="space-y-3">
          {canManageImplant && implants[0] && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                const target = implants.find((i) => !i.barcodeCheckedOut) || implants[0];
                setBarcodeCheckoutTargetCase(target);
                setBarcodeScannerOpen(true);
              }}
              className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm"
            >
              <ScanBarcode className="w-4 h-4" />
              <span>اسکن بارکد فیکسچر</span>
            </button>
          )}

          <div className="space-y-2">
            {filteredImplants.map((im) => (
              <div
                key={im.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-black text-slate-900 truncate">{im.patientName}</span>
                    <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      im.barcodeCheckedOut
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {im.barcodeCheckedOut ? 'ثبت شد ✓' : 'ثبت نشده'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 tabular-nums">
                  <span className="truncate">{im.brand}</span>
                  <span className="dir-ltr text-slate-700 shrink-0">
                    {im.fixtureBarcode || '—'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setBarcodeCheckoutTargetCase(im);
                      setBarcodeScannerOpen(true);
                    }}
                    className="flex-1 h-9 rounded-xl bg-cyan-600 text-white text-[11px] font-black flex items-center justify-center gap-1"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>اسکن</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openImplantPassportSlip(im)}
                    className="h-9 px-3 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>پاسپورت</span>
                  </button>
                  {im.barcodeCheckedOut && canManageImplant && (
                    <button
                      type="button"
                      onClick={async () => {
                        triggerHaptic('selection');
                        const unitsCount = 1 + (im.extraUnits?.length || 0);
                        const targetInv =
                          (im.linkedInventoryId &&
                            inventory.find((inv) => inv.id === im.linkedInventoryId)) ||
                          inventory.find(
                            (inv) =>
                              inv.barcode &&
                              im.fixtureBarcode &&
                              inv.barcode.replace(/\s+/g, '') === im.fixtureBarcode.replace(/\s+/g, '')
                          );
                        await upsertImplant({
                          ...im,
                          barcodeCheckedOut: false,
                          barcodeCheckedOutAt: undefined,
                        });
                        if (targetInv) {
                          await upsertInventory(
                            { ...targetInv, quantity: targetInv.quantity + unitsCount },
                            { skipConfirmation: true }
                          );
                        }
                        setFeedback(`خروجی فیکسچر ${im.patientName} به انبار برگشت.`);
                      }}
                      className="h-9 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-black"
                    >
                      برگشت
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5">
            <span className="block text-xs font-black text-slate-800">فیکسچرها</span>
            <div className="space-y-2">
              {IMPLANT_BRAND_PRESETS.map((b) => {
                const invMatch = inventory.find(
                  (inv) =>
                    (inv.barcode && inv.barcode === b.defaultBarcode) ||
                    (inv.brand && inv.brand.toLowerCase() === b.brand.toLowerCase())
                );
                return (
                  <div
                    key={b.id}
                    className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-slate-900">{b.brand}</span>
                      <div className="flex items-center gap-1.5">
                        {invMatch && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                              invMatch.quantity <= invMatch.minQuantity
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {toPersianDigits(invMatch.quantity)} {invMatch.unit}
                          </span>
                        )}
                        {canManageImplant && (
                          <button
                            type="button"
                            onClick={() => {
                              openNewImplantSheet();
                              handleSelectImplantBrandPreset(b.brand);
                            }}
                            className="h-7 px-2.5 rounded-lg bg-cyan-600 text-white text-[10.5px] font-black"
                          >
                            + ثبت
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1 pt-1.5 border-t border-slate-200/60 text-[11px] tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-400">بارکد</span>
                        <span className="font-bold text-slate-600 dir-ltr">{b.defaultBarcode}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-400">فیکسچر</span>
                        <span className="font-black text-amber-600">{shortToman(b.defaultFixtureOwnerCost)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-400">تعرفه جراحی</span>
                        <span className="font-black text-cyan-600">{shortToman(b.defaultSurgeryPatientFee)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== IMPLANT SHARES TAB ==================== */}
      {mode === 'implant' && activeChip === 'shares' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-2 text-xs tabular-nums">
            <span className="block font-black text-slate-800 pb-1">کارکرد ایمپلنت</span>
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-700">کارکرد</span>
              <span className="font-black text-cyan-700">
                {shortToman(
                  implants.reduce(
                    (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).performedPatientFee,
                    0
                  )
                )}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-600">فیکسچر</span>
              <span className="font-black text-amber-600">
                {shortToman(
                  implants.reduce(
                    (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalFixtureOwnerCost,
                    0
                  )
                )}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-600">سهم پزشکان</span>
              <span className="font-black text-emerald-600">
                {shortToman(
                  implants.reduce(
                    (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalDoctorsShare,
                    0
                  )
                )}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="font-bold text-indigo-700">خالص مطب</span>
              <span className="font-black text-indigo-700">
                {shortToman(
                  implants.reduce(
                    (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalOwnerNetShare,
                    0
                  )
                )}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {filteredImplants.map((im) => {
              const econ = computeImplantCaseEconomics(im, doctorShareRules);
              const perDocList = Object.values(econ.perDoctor);
              return (
                <div
                  key={im.id}
                  className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[13.5px] font-black text-slate-900 truncate">{im.patientName}</span>
                      <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                    </div>
                    <span className="text-[11px] font-bold text-slate-400 shrink-0">{im.brand}</span>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">کارکرد</span>
                      <span className="font-black text-cyan-600">{shortToman(econ.performedPatientFee)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">فیکسچر</span>
                      <span className="font-black text-amber-600">{shortToman(econ.totalFixtureOwnerCost)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">خالص مطب</span>
                      <span className="font-black text-indigo-600">{shortToman(econ.totalOwnerNetShare)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">مانده بیمار</span>
                      <span className={`font-black ${econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {econ.remainingPatientBalance > 0 ? shortToman(econ.remainingPatientBalance) : 'تسویه ✓'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    {perDocList.map((d) => (
                      <div
                        key={d.doctorName}
                        className="rounded-xl bg-slate-50 px-3 py-2 space-y-1 text-[11px] tabular-nums"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-black text-slate-900">{d.doctorName}</span>
                          <span className="font-black text-emerald-600">{shortToman(d.doctorShare)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-500">
                          <span>کارکرد</span>
                          <span>{shortToman(d.grossRevenue)}</span>
                        </div>
                        {d.labDeduction > 0 && (
                          <div className="flex items-center justify-between text-[10.5px] font-bold text-pink-600">
                            <span>لابراتوار</span>
                            <span>{shortToman(d.labDeduction)}</span>
                          </div>
                        )}
                      </div>
                    ))}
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

      {/* ==================== NEW / EDIT LAB ORDER SHEET (iOS 27 STACKED SUB-SHEETS) ==================== */}
      {(() => {
        const currentStageLabel =
          LAB_STEPS.find((st) => st.id === labInitialStage)?.shortLabel || 'ارسال';
        const patTreatmentsForLab = treatments.filter((t) => t.patientId === labPatientId);
        const canProceedLab =
          Boolean(labPatientId) &&
          Boolean(selectedLabName.trim()) &&
          Boolean(resolvedWorkType) &&
          Boolean(resolvedMaterial) &&
          Boolean(labTooth.trim()) &&
          Boolean(labDoctor.trim());

        return (
          <>
            <GlassBottomSheet
              open={labSheetOpen}
              onClose={() => {
                setLabSheetOpen(false);
                setLabSubSheet(null);
                setEditingLabOrderId(undefined);
                setLabFormStep(1);
              }}
              title={
                labFormStep === 2
                  ? 'تایید نهایی سفارش'
                  : editingLabOrderId
                  ? 'ویرایش سفارش لابراتوار'
                  : 'سفارش لابراتوار جدید'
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
              footer={
                labFormStep === 1 ? (
                  <button
                    type="submit"
                    form="lab-order-main-form"
                    disabled={!canProceedLab}
                    className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>مرحله بعد: بازبینی و تایید</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLabFormStep(1)}
                      className="px-4 py-3 rounded-2xl bg-slate-100 text-slate-700 text-xs font-black flex items-center gap-1"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>بازگشت</span>
                    </button>
                    <button
                      type="button"
                      disabled={!orderVerifyCheck1 || !orderVerifyCheck2}
                      onClick={() => void handleFinalSaveLabOrder()}
                      className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>تایید نهایی و ثبت</span>
                    </button>
                  </div>
                )
              }
            >
              {labFormStep === 1 ? (
                <form id="lab-order-main-form" onSubmit={handleLabFormNextStep} className="space-y-2.5">
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
                    {/* Patient Search & Select */}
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
                          placeholder="جستجو..."
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 pr-9 pl-3 py-2 text-xs font-bold"
                        />
                      </div>
                      {labPatientSearch.trim().length >= 2 && (
                        <div className="rounded-2xl border border-pink-200/80 bg-white max-h-32 overflow-y-auto divide-y divide-slate-100">
                          {labPatientLookupBusy ? (
                            <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                              در حال جستجو...
                            </p>
                          ) : labRemotePatients.length === 0 ? (
                            <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                              یافت نشد
                            </p>
                          ) : (
                            labRemotePatients.slice(0, 6).map((rp) => (
                              <button
                                key={rp.id}
                                type="button"
                                onClick={() => {
                                  setLabPatientId(rp.id);
                                  setLabPatientSnapshot(rp);
                                  setLabPatientSearch('');
                                  const latest = treatments
                                    .filter((t) => t.patientId === rp.id || t.patientName.trim() === rp.fullName.trim())
                                    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
                                  if (latest?.toothPalmer) setLabTooth(latest.toothPalmer);
                                  if (latest?.doctorName && !labDoctor.trim()) setLabDoctor(latest.doctorName);
                                  if (latest) setLabLinkedTreatmentId(latest.id);
                                }}
                                className="w-full px-3 py-2 text-right hover:bg-pink-50 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="font-black text-slate-900">{rp.fullName}</span>
                                <span className="text-[10.5px] font-bold text-slate-400 tabular-nums">
                                  {toPersianDigits(rp.fileNumber)}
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
                          const snap =
                            patients.find((p) => p.id === id) ??
                            labRemotePatients.find((p) => p.id === id) ??
                            null;
                          setLabPatientSnapshot(snap);
                          const latest = id
                            ? treatments
                                .filter(
                                  (t) =>
                                    t.patientId === id ||
                                    (snap && t.patientName.trim() === snap.fullName.trim())
                                )
                                .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0]
                            : undefined;
                          if (latest?.toothPalmer) {
                            setLabTooth(latest.toothPalmer);
                            setLabLinkedTreatmentId(latest.id);
                            if (latest.doctorName && !labDoctor.trim()) {
                              setLabDoctor(latest.doctorName);
                            }
                          } else {
                            setLabLinkedTreatmentId('');
                          }
                        }}
                        className={`w-full rounded-2xl border bg-slate-50 px-3.5 py-2.5 text-sm font-bold ${
                          !labPatientId ? 'border-rose-300' : 'border-slate-200'
                        }`}
                      >
                        <option value="">— انتخاب بیمار —</option>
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

                    {/* Category + Lab Partner */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">دسته</label>
                        <select
                          value={labType}
                          onChange={(e) => handleSwitchLabCategory(e.target.value as 'fixed' | 'mobile')}
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                        >
                          <option value="fixed">پروتز ثابت</option>
                          <option value="mobile">پروتز متحرک</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          لابراتوار <span className="text-rose-600">*</span>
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
                          className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold ${
                            !selectedLabName ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        >
                          <option value="">— انتخاب لابراتوار —</option>
                          {labs
                            .filter((lb) => lb.active !== false || lb.name === selectedLabName)
                            .sort((a, b) => (a.type === labType ? -1 : 1) - (b.type === labType ? -1 : 1))
                            .map((lb) => (
                              <option key={lb.id} value={lb.name}>
                                {lb.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {/* Work Type + Unit Count */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          نوع کار <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={workTypeChoice}
                          onChange={(e) => handleSelectWorkOption(e.target.value)}
                          className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold ${
                            !workTypeChoice ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        >
                          <option value="">— انتخاب نوع کار —</option>
                          {currentWorkOptions.map((opt) => (
                            <option key={opt.id} value={opt.label}>
                              {opt.label}
                            </option>
                          ))}
                          <option value={CUSTOM_OTHER_VALUE}>سایر...</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">واحد</label>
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
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-sm font-black text-center tabular-nums"
                        />
                      </div>
                    </div>

                    {workTypeChoice === CUSTOM_OTHER_VALUE && (
                      <input
                        type="text"
                        required
                        value={customWorkType}
                        onChange={(e) => {
                          setCustomWorkType(e.target.value);
                          setLabPipelineId(inferPipelineId(labType, e.target.value));
                        }}
                        placeholder="نام نوع کار..."
                        className="w-full rounded-2xl border border-pink-300 bg-white px-3.5 py-2 text-xs font-bold"
                      />
                    )}

                    {/* Material + Doctor */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          جنس / متریال <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={materialChoice}
                          onChange={(e) => setMaterialChoice(e.target.value)}
                          className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold ${
                            !materialChoice ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        >
                          <option value="">— انتخاب متریال —</option>
                          {currentMaterialOptions.map((m) => (
                            <option key={m.id} value={m.label}>
                              {m.label}
                            </option>
                          ))}
                          <option value={CUSTOM_OTHER_VALUE}>سایر...</option>
                        </select>
                      </div>
                      <DoctorLockField
                        mode="name"
                        value={labDoctor}
                        onChange={setLabDoctor}
                        doctors={doctors}
                        label="پزشک مسئول لابراتوار (قابل تغییر)"
                        defaultUnlocked
                        allowOverrideCheckbox
                        overrideLabel="تغییر پزشک (انجام توسط پزشک دیگر)"
                        required
                      />
                    </div>

                    {materialChoice === CUSTOM_OTHER_VALUE && (
                      <input
                        type="text"
                        required
                        value={customMaterial}
                        onChange={(e) => setCustomMaterial(e.target.value)}
                        placeholder="نام متریال *"
                        className="w-full rounded-2xl border border-pink-300 bg-white px-3 py-2 text-xs font-bold"
                      />
                    )}

                    {/* Palmer Tooth Picker + Quick Auto-Filled Treated Teeth */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-600">
                        شماره دندان <span className="text-rose-600">*</span>
                      </label>
                      {patTreatmentsForLab.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                          <span className="text-[10px] font-black text-pink-700 shrink-0">
                            دندان‌های درمان‌شده:
                          </span>
                          {patTreatmentsForLab.slice(0, 6).map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                if (t.toothPalmer) setLabTooth(t.toothPalmer);
                                setLabLinkedTreatmentId(t.id);
                                if (t.doctorName) setLabDoctor(t.doctorName);
                              }}
                              className={`shrink-0 px-2 py-1 rounded-xl border text-[10px] font-black transition ${
                                labTooth === t.toothPalmer
                                  ? 'bg-pink-600 text-white border-pink-600'
                                  : 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
                              }`}
                            >
                              {formatPalmerUnicode(t.toothPalmer)} · {t.title}
                            </button>
                          ))}
                        </div>
                      )}
                      <PalmerToothPicker
                        value={labTooth}
                        onChange={setLabTooth}
                        required
                        label=""
                        accentHex="#EC4899"
                      />
                    </div>

                    {/* Dates */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          تاریخ ارسال <span className="text-rose-600">*</span>
                        </label>
                        <JalaliDatePicker
                          required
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
                        <label className="block text-xs font-bold text-slate-600 mb-1">
                          موعد تحویل <span className="text-rose-600">*</span>
                        </label>
                        <JalaliDatePicker required value={dueDate} onChange={setDueDate} />
                      </div>
                    </div>
                  </div>

                  {/* Fixed-Position Vertical Colored Price Card + Inputs */}
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
                    <div className="space-y-1.5 rounded-xl bg-slate-50/90 border border-slate-100 px-3 py-2 text-xs tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500">هزینه لابراتوار</span>
                        <span className="font-black text-pink-700">{formatToman(labCost)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500">تعرفه بیمار</span>
                        <span className="font-black text-cyan-700">{formatToman(labPatientCharge)}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-pink-700 mb-1">هزینه لابراتوار</label>
                        <TomanAmountInput
                          value={labCost}
                          onChange={setLabCost}
                          inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-cyan-700 mb-1">تعرفه بیمار</label>
                        <TomanAmountInput
                          value={labPatientCharge}
                          onChange={setLabPatientCharge}
                          inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                        />
                      </div>
                    </div>
                  </div>

                  {/* iOS 27 Stacked Sub-Sheet Drill Rows */}
                  <div className="space-y-2">
                    <SheetDrillRow
                      label="رنگ دندان و لثه"
                      value={gumShade ? `${shade} · ${gumShade}` : shade}
                      valueTone="pink"
                      icon={<CircleDot className="w-4 h-4" />}
                      iconBgClass="bg-pink-50 text-pink-600"
                      onClick={() => setLabSubSheet('shade')}
                    />
                    <SheetDrillRow
                      label="پیک و اتصال به درمان"
                      value={
                        labCourierName
                          ? labCourierName
                          : labLinkedTreatmentId
                          ? 'متصل ✓'
                          : 'تنظیم'
                      }
                      valueTone={labCourierName || labLinkedTreatmentId ? 'amber' : 'slate'}
                      icon={<Truck className="w-4 h-4" />}
                      iconBgClass="bg-amber-50 text-amber-600"
                      onClick={() => setLabSubSheet('courier_link')}
                    />
                    <SheetDrillRow
                      label="مرحله شروع، یادآور و یادداشت"
                      value={`${currentStageLabel} · ${toPersianDigits(labRemDays)} روز`}
                      valueTone="violet"
                      icon={<Clock className="w-4 h-4" />}
                      iconBgClass="bg-violet-50 text-violet-600"
                      onClick={() => setLabSubSheet('notes_stage')}
                    />
                  </div>
                </form>
              ) : (
                /* ==================== STEP 2 OF 2: ANTI-ERROR VERIFICATION ==================== */
                <div className="space-y-2.5">
                  <div className="rounded-2xl bg-white border border-slate-200/90 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="font-black text-slate-900">
                        {patients.find((p) => p.id === labPatientId)?.fullName ||
                          labPatientSnapshot?.fullName ||
                          'بیمار'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-800 text-[10.5px] font-black dir-ltr">
                        {pendingTrackingCode}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-bold">لابراتوار</span>
                        <span className="font-black text-slate-800">{selectedLabName}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-bold">پزشک</span>
                        <span className="font-black text-slate-800">{labDoctor}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-bold">دندان</span>
                        <PalmerBadge code={labTooth} accentHex="#EC4899" size="xs" />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-bold">کار و متریال</span>
                        <span className="font-black text-slate-800">
                          {resolvedWorkType} ({toPersianDigits(labUnitCount)}) · {resolvedMaterial}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-bold">رنگ</span>
                        <span className="font-black text-slate-800 inline-flex items-center gap-1">
                          <span
                            className="w-3 h-3 rounded-full border border-slate-300"
                            style={{ backgroundColor: getShadeHex(shade) }}
                          />
                          <span className="dir-ltr">{shade}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-bold">موعد تحویل</span>
                        <span className="font-black text-slate-800 tabular-nums">
                          {formatJalaliDisplay(dueDate)}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-1 text-xs tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-bold">هزینه لابراتوار</span>
                        <span className="font-black text-pink-700">{formatToman(labCost)}</span>
                      </div>
                      {labPatientCharge > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-bold">تعرفه بیمار</span>
                          <span className="font-black text-cyan-700">{formatToman(labPatientCharge)}</span>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-amber-900">کد تحویل پیک (PIN)</span>
                      <span className="font-black text-amber-900 text-sm tracking-widest tabular-nums">
                        {toPersianDigits(pendingHandoverPin)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white border border-pink-200 p-3 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={orderVerifyCheck1}
                        onChange={(e) => setOrderVerifyCheck1(e.target.checked)}
                        className="rounded accent-pink-600 w-4 h-4"
                      />
                      <span>تطابق بیمار، دندان پالمر و قالب تایید شد</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={orderVerifyCheck2}
                        onChange={(e) => setOrderVerifyCheck2(e.target.checked)}
                        className="rounded accent-pink-600 w-4 h-4"
                      />
                      <span>نوع کار، متریال، رنگ و تاریخ تحویل صحیح است</span>
                    </label>
                  </div>

                  {labInitialStage === 'sent' && (
                    <label className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50/70 border border-amber-200 p-3 text-xs font-black text-amber-900 cursor-pointer">
                      <span className="flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-amber-600" />
                        <span>ارسال پیامک به پیک</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={sendCourierSmsOnSave}
                        onChange={(e) => setSendCourierSmsOnSave(e.target.checked)}
                        className="rounded accent-amber-600 w-4 h-4"
                      />
                    </label>
                  )}
                </div>
              )}
            </GlassBottomSheet>

            {/* ==================== LAB STACKED SUB-SHEET 1: DENTAL SHADE ==================== */}
            <GlassBottomSheet
              open={labSheetOpen && labSubSheet === 'shade'}
              onClose={() => setLabSubSheet(null)}
              stackLevel={1}
              title="رنگ دندان و لثه"
              accentHex="#EC4899"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setLabSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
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
            </GlassBottomSheet>

            {/* ==================== LAB STACKED SUB-SHEET 2: COURIER & TREATMENT LINK ==================== */}
            <GlassBottomSheet
              open={labSheetOpen && labSubSheet === 'courier_link'}
              onClose={() => setLabSubSheet(null)}
              stackLevel={1}
              title="پیک و اتصال به درمان"
              accentHex="#F59E0B"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setLabSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">نام پیک</label>
                    <input
                      type="text"
                      value={labCourierName}
                      onChange={(e) => setLabCourierName(e.target.value)}
                      placeholder="نام پیک"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">موبایل پیک</label>
                    <input
                      type="tel"
                      value={labCourierPhone}
                      onChange={(e) => setLabCourierPhone(e.target.value)}
                      placeholder="۰۹..."
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs tabular-nums"
                    />
                  </div>
                </div>

                {patTreatmentsForLab.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="block text-xs font-bold text-slate-600">اتصال به درمان</label>
                    <select
                      value={labLinkedTreatmentId}
                      onChange={(e) => setLabLinkedTreatmentId(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      <option value="">بدون اتصال</option>
                      {patTreatmentsForLab.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({formatPalmerUnicode(t.toothPalmer)}) · {formatJalaliDisplay(t.dateKey)}
                        </option>
                      ))}
                    </select>
                    {labLinkedTreatmentId && (
                      <label className="flex items-center justify-between rounded-xl bg-pink-50/70 border border-pink-200 px-3 py-2 text-xs font-bold text-pink-800 cursor-pointer">
                        <span>ثبت خودکار هزینه لب روی درمان</span>
                        <input
                          type="checkbox"
                          checked={syncLabCostToTreatment}
                          onChange={(e) => setSyncLabCostToTreatment(e.target.checked)}
                          className="rounded accent-pink-600 w-4 h-4"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            </GlassBottomSheet>

            {/* ==================== LAB STACKED SUB-SHEET 3: STAGE, REMINDER & NOTES ==================== */}
            <GlassBottomSheet
              open={labSheetOpen && labSubSheet === 'notes_stage'}
              onClose={() => setLabSubSheet(null)}
              stackLevel={1}
              title="مرحله شروع، یادآور و یادداشت"
              accentHex="#7C3AED"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setLabSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">مرحله شروع</label>
                    <select
                      value={labInitialStage}
                      onChange={(e) => setLabInitialStage(e.target.value as LabStage)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {LAB_STEPS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
                    <input
                      type="number"
                      value={labRemDays}
                      onChange={(e) => setLabRemDays(Number(e.target.value))}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    پین امنیتی تحویل پیک ۴ رقمی (اختیاری)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={pendingHandoverPin}
                    onChange={(e) => setPendingHandoverPin(e.target.value.replace(/\s/g, ''))}
                    placeholder="مثلاً 4821"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-black tracking-widest"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600">یادداشت تکنسین</label>
                    <VoiceDictationButton
                      compact
                      onTranscript={(t) => setLabNotes((prev) => (prev ? `${prev} ${t}` : t))}
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={labNotes}
                    onChange={(e) => setLabNotes(e.target.value)}
                    placeholder="یادداشت..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold"
                  />
                </div>
              </div>
            </GlassBottomSheet>
          </>
        );
      })()}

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
            <label className="block text-xs font-bold text-slate-600 mb-1">علت برگشت</label>
            <select
              value={remakeReasonInput}
              onChange={(e) => {
                setRemakeReasonInput(e.target.value);
                setRemakeStep1Done(false);
              }}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
            >
              {REMAKE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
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

      {/* ==================== NEW / EDIT IMPLANT SHEET (iOS 27 STACKED SUB-SHEETS) ==================== */}
      {(() => {
        const totalImpFee = impSurgeryItems.reduce((s, x) => s + (Number(x.patientFee) || 0), 0);
        const totalImpPaid =
          impSessionPayments.length > 0
            ? impSessionPayments.reduce((s, sp) => s + sp.amount, 0)
            : impPaidAmount;
        const totalImpRemain = Math.max(0, totalImpFee - totalImpPaid);
        const totalImpFixtureCost = impSurgeryItems.reduce(
          (s, x) => s + (Number(x.materialOwnerCost) || 0),
          0
        );
        const totalImpLabCost = impSurgeryItems.reduce((s, x) => s + (Number(x.labCost) || 0), 0);
        const preOpApprovedCount = Object.values(impPreOpChecklist).filter((v) => v !== false).length;
        const activeEditSurgeryItem = editingSurgeryItemId
          ? impSurgeryItems.find((it) => it.id === editingSurgeryItemId) ?? null
          : null;

        return (
          <>
            <GlassBottomSheet
              open={implantSheetOpen}
              onClose={() => {
                setImplantSheetOpen(false);
                setEditingImplantId(undefined);
                setImplantSubSheet(null);
                setEditingSurgeryItemId(null);
              }}
              title={editingImplantId ? 'ویرایش ایمپلنت' : 'ایمپلنت جدید'}
              accentHex="#06B6D4"
              icon={editingImplantId ? <Edit3 className="w-5 h-5" /> : <Anchor className="w-5 h-5" />}
              footer={
                <button
                  type="submit"
                  form="implant-main-form"
                  disabled={
                    !impPatientId ||
                    !impTooth.trim() ||
                    !resolvedImpBrand.trim() ||
                    !impDoctor.trim() ||
                    !surgeryDate
                  }
                  className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
                >
                  ذخیره
                </button>
              }
            >
              <form id="implant-main-form" onSubmit={handleSaveImplant} className="space-y-2.5">
                {/* Core Clinical Fields */}
                <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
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
                        placeholder="جستجو..."
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 pr-9 pl-3 py-2 text-xs font-bold"
                      />
                    </div>
                    {impPatientSearch.trim().length >= 2 && (
                      <div className="rounded-2xl border border-cyan-200/80 bg-white max-h-32 overflow-y-auto divide-y divide-slate-100">
                        {impPatientLookupBusy ? (
                          <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                            در حال جستجو...
                          </p>
                        ) : impRemotePatients.length === 0 ? (
                          <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                            یافت نشد
                          </p>
                        ) : (
                          impRemotePatients.slice(0, 6).map((rp) => (
                            <button
                              key={rp.id}
                              type="button"
                              onClick={() => {
                                setImpPatientId(rp.id);
                                setImpPatientSnapshot(rp);
                                setImpPatientSearch('');
                                const latest = treatments
                                  .filter((t) => t.patientId === rp.id || t.patientName.trim() === rp.fullName.trim())
                                  .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
                                if (latest?.toothPalmer) setImpTooth(latest.toothPalmer);
                                if (latest?.doctorName && !impDoctor.trim()) setImpDoctor(latest.doctorName);
                              }}
                              className="w-full px-3 py-2 text-right hover:bg-cyan-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-black text-slate-900">{rp.fullName}</span>
                              <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                                {toPersianDigits(rp.fileNumber)}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                    <select
                      required
                      value={impPatientId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setImpPatientId(id);
                        const snap =
                          patients.find((p) => p.id === id) ??
                          impRemotePatients.find((p) => p.id === id) ??
                          null;
                        setImpPatientSnapshot(snap);
                        const latest = id
                          ? treatments
                              .filter(
                                (t) =>
                                  t.patientId === id ||
                                  (snap && t.patientName.trim() === snap.fullName.trim())
                              )
                              .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0]
                          : undefined;
                        if (latest?.toothPalmer) setImpTooth(latest.toothPalmer);
                        if (latest?.doctorName && !impDoctor.trim()) setImpDoctor(latest.doctorName);
                      }}
                      className={`w-full rounded-2xl border bg-slate-50 px-3.5 py-2.5 text-sm font-bold ${
                        !impPatientId ? 'border-rose-300' : 'border-slate-200'
                      }`}
                    >
                      <option value="">— انتخاب بیمار —</option>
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

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-600">
                      شماره دندان <span className="text-rose-600">*</span>
                    </label>
                    {impPatientId && (() => {
                      const impPatTrts = treatments
                        .filter((t) => t.patientId === impPatientId && t.toothPalmer)
                        .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
                        .slice(0, 6);
                      if (impPatTrts.length === 0) return null;
                      return (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                          <span className="text-[10px] font-black text-cyan-800 shrink-0">
                            دندان‌های ثبت‌شده:
                          </span>
                          {impPatTrts.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setImpTooth(t.toothPalmer);
                                if (t.doctorName) setImpDoctor(t.doctorName);
                              }}
                              className={`shrink-0 px-2 py-1 rounded-xl border text-[10px] font-black transition ${
                                impTooth === t.toothPalmer
                                  ? 'bg-cyan-600 text-white border-cyan-600'
                                  : 'bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100'
                              }`}
                            >
                              {formatPalmerUnicode(t.toothPalmer)} · {t.title}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    <PalmerToothPicker
                      value={impTooth}
                      onChange={setImpTooth}
                      required
                      label=""
                      accentHex="#06B6D4"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        برند <span className="text-rose-600">*</span>
                      </label>
                      <select
                        value={impBrandChoice}
                        onChange={(e) => handleSelectImplantBrandPreset(e.target.value)}
                        className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold ${
                          !impBrandChoice ? 'border-rose-300' : 'border-slate-200'
                        }`}
                      >
                        <option value="">— انتخاب برند ایمپلنت —</option>
                        {IMPLANT_BRAND_PRESETS.map((b) => (
                          <option key={b.id} value={b.brand}>
                            {b.brand}
                          </option>
                        ))}
                        <option value={CUSTOM_OTHER_VALUE}>سایر...</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">سایز ایمپلنت</label>
                      <input
                        type="text"
                        value={impSize}
                        onChange={(e) => setImpSize(e.target.value)}
                        placeholder="4.0 × 10 mm"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold dir-ltr text-center"
                      />
                    </div>
                  </div>

                  {impBrandChoice === CUSTOM_OTHER_VALUE && (
                    <input
                      type="text"
                      required
                      value={impCustomBrand}
                      onChange={(e) => setImpCustomBrand(e.target.value)}
                      placeholder="نام برند..."
                      className="w-full rounded-2xl border border-cyan-300 bg-white px-3.5 py-2.5 text-xs font-bold"
                    />
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">مرحله</label>
                      <select
                        value={impStage}
                        onChange={(e) => setImpStage(e.target.value as ImplantStage)}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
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
                      label="پزشک ایمپلنت (قابل تغییر)"
                      defaultUnlocked
                      allowOverrideCheckbox
                      overrideLabel="تغییر پزشک (انجام ایمپلنت توسط پزشک دیگر)"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">پروتکل جوش‌خوردن</label>
                    <select
                      value={impProtocolId}
                      onChange={(e) => {
                        const matched = OSSEOINTEGRATION_PROTOCOLS.find((p) => p.id === e.target.value);
                        if (matched) handleSelectOsseoProtocol(matched);
                      }}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {OSSEOINTEGRATION_PROTOCOLS.map((pr) => (
                        <option key={pr.id} value={pr.id}>
                          {pr.label} · {pr.subtitle}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        تاریخ جایگذاری <span className="text-rose-600">*</span>
                      </label>
                      <JalaliDatePicker
                        required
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
                      <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ هیلینگ</label>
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
                  </div>
                </div>

                {/* Fixed-Position Vertical Colored Financial Summary + Quick Inputs */}
                <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
                  <div className="space-y-1.5 rounded-xl bg-slate-50/90 border border-slate-100 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">هزینه کل</span>
                      <span className="font-black text-cyan-700 tabular-nums">
                        {formatToman(totalImpFee)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">پرداخت‌شده</span>
                      <span className="font-black text-emerald-700 tabular-nums">
                        {formatToman(totalImpPaid)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">مانده</span>
                      <span
                        className={`font-black tabular-nums ${
                          totalImpRemain > 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatToman(totalImpRemain)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">هزینه کل (تومان)</label>
                      <TomanAmountInput
                        value={totalImpFee}
                        onChange={(v) => {
                          const firstFixture =
                            impSurgeryItems.find((x) => x.category === 'fixture_surgery') ||
                            impSurgeryItems[0];
                          if (firstFixture) {
                            const othersSum = impSurgeryItems
                              .filter((x) => x.id !== firstFixture.id)
                              .reduce((s, x) => s + (Number(x.patientFee) || 0), 0);
                            handleUpdateSurgeryItem(firstFixture.id, {
                              patientFee: Math.max(0, v - othersSum),
                            });
                          }
                        }}
                        inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">پرداخت‌شده (تومان)</label>
                      <TomanAmountInput
                        value={totalImpPaid}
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
                                note: 'دریافتی جلسه جراحی',
                              },
                            ]);
                          } else if (impSessionPayments.length === 1) {
                            setImpSessionPayments([{ ...impSessionPayments[0], amount: v }]);
                          }
                        }}
                        inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                      />
                    </div>
                  </div>
                </div>

                {/* iOS 27 Stacked Sub-Sheet Drill Rows */}
                <div className="space-y-2">
                  <SheetDrillRow
                    label="جراحی مکمل (سینوس‌لیفت / GBR / پیوند)"
                    value={`${toPersianDigits(impSurgeryItems.length)} مورد · ${shortToman(totalImpFee)}`}
                    valueTone="cyan"
                    icon={<Stethoscope className="w-4 h-4" />}
                    iconBgClass="bg-cyan-50 text-cyan-600"
                    onClick={() => setImplantSubSheet('surgeries')}
                  />
                  <SheetDrillRow
                    label="پزشک هر مرحله"
                    value={impAllowMultiDoctorStages ? 'پزشک مجزا' : impDoctor || 'انتخاب'}
                    valueTone={impAllowMultiDoctorStages ? 'violet' : 'slate'}
                    icon={<UserCheck className="w-4 h-4" />}
                    iconBgClass="bg-violet-50 text-violet-600"
                    onClick={() => setImplantSubSheet('doctors')}
                  />
                  <SheetDrillRow
                    label="بارکد و لابراتوار"
                    value={impFixtureBarcode ? 'بارکد ✓' : impLabName || 'تنظیم'}
                    valueTone={impFixtureBarcode ? 'emerald' : 'amber'}
                    icon={<ScanBarcode className="w-4 h-4" />}
                    iconBgClass="bg-amber-50 text-amber-600"
                    onClick={() => setImplantSubSheet('barcode_lab')}
                  />
                  <SheetDrillRow
                    label="مشخصات بالینی و گارانتی"
                    value={`${impBoneDensity} · ${toPersianDigits(preOpApprovedCount)}/۵`}
                    valueTone={impWarrantyStatus !== 'active' ? 'rose' : 'emerald'}
                    icon={<ShieldCheck className="w-4 h-4" />}
                    iconBgClass="bg-emerald-50 text-emerald-600"
                    onClick={() => setImplantSubSheet('clinical')}
                  />
                </div>

                {/* Notes */}
                <div className="rounded-2xl bg-white border border-slate-200/80 p-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600">یادداشت</label>
                    <VoiceDictationButton
                      compact
                      onTranscript={(t) => setImpNotes((prev) => (prev ? `${prev} ${t}` : t))}
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={impNotes}
                    onChange={(e) => setImpNotes(e.target.value)}
                    placeholder="یادداشت..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold"
                  />
                </div>
              </form>
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 1: SURGERIES & ADJUNCTS (SINUS LIFT / GBR / GRAFT) ==================== */}
            <GlassBottomSheet
              open={implantSheetOpen && implantSubSheet === 'surgeries'}
              onClose={() => {
                setEditingSurgeryItemId(null);
                setImplantSubSheet(null);
              }}
              stackLevel={1}
              title="جراحی مکمل و بیومتریال"
              subtitle={`${toPersianDigits(impSurgeryItems.length)} مورد ثبت‌شده`}
              accentHex="#06B6D4"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setImplantSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
              {/* Add Adjunct Dropdown */}
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">افزودن جراحی مکمل</label>
                  <select
                    value=""
                    onChange={(e) => {
                      const pr = IMPLANT_ADJUNCT_PRESETS.find((x) => x.id === e.target.value);
                      if (pr) {
                        const newId = handleAddAdjunctSurgeryItem(pr);
                        setEditingSurgeryItemId(newId);
                      }
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="">انتخاب جراحی یا بیومتریال...</option>
                    {IMPLANT_ADJUNCT_PRESETS.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.shortTitle} · {shortToman(pr.defaultPatientFee)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={impCustomAdjunctTitle}
                    onChange={(e) => setImpCustomAdjunctTitle(e.target.value)}
                    placeholder="مورد دلخواه..."
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                  />
                  <button
                    type="button"
                    disabled={!impCustomAdjunctTitle.trim()}
                    onClick={() => {
                      if (!impCustomAdjunctTitle.trim()) return;
                      const customId = `ims-${Date.now().toString(36)}`;
                      const next = [
                        ...impSurgeryItems,
                        {
                          id: customId,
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
                      setEditingSurgeryItemId(customId);
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-800 disabled:bg-slate-300 text-white text-xs font-black"
                  >
                    + افزودن
                  </button>
                </div>
              </div>

              {/* Fixed-Position Vertical Colored Totals */}
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">جمع تعرفه جراحی‌ها</span>
                  <span className="font-black text-cyan-700 tabular-nums">
                    {formatToman(totalImpFee)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">فیکسچر مطب</span>
                  <span className="font-black text-amber-700 tabular-nums">
                    {formatToman(totalImpFixtureCost)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">جمع هزینه لابراتوار</span>
                  <span className="font-black text-pink-700 tabular-nums">
                    {formatToman(totalImpLabCost)}
                  </span>
                </div>
              </div>

              {/* Clean Tappable Surgery Item Cards (Tap to open Level-2 Editor) */}
              <div className="space-y-2">
                {impSurgeryItems.map((it) => {
                  const isFixtureItem = it.category === 'fixture_surgery';
                  const isDone = it.done !== false;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setEditingSurgeryItemId(it.id);
                      }}
                      className="w-full text-right rounded-2xl bg-white border border-slate-200/85 hover:border-cyan-300 active:scale-[0.99] p-3 space-y-2 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-black text-slate-900 truncate">{it.title}</p>
                          <p className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                            {it.doctorName}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                              isDone
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {isDone ? 'انجام شد' : 'در انتظار'}
                          </span>
                          <ChevronLeft className="w-4 h-4 text-slate-400" />
                        </div>
                      </div>

                      <div className="space-y-1 pt-1.5 border-t border-slate-100 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-400">تعرفه</span>
                          <span className="font-black text-cyan-700 tabular-nums">
                            {formatToman(it.patientFee)}
                          </span>
                        </div>
                        {isFixtureItem && (
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-400">فیکسچر مطب</span>
                            <span className="font-black text-amber-700 tabular-nums">
                              {formatToman(it.materialOwnerCost || 0)}
                            </span>
                          </div>
                        )}
                        {(it.labCost || 0) > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-400">لابراتوار</span>
                            <span className="font-black text-pink-700 tabular-nums">
                              {formatToman(it.labCost || 0)}
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </GlassBottomSheet>

            {/* ==================== STACKED LEVEL-2 SUB-SHEET: SURGERY ITEM EDITOR ==================== */}
            <GlassBottomSheet
              open={implantSheetOpen && implantSubSheet === 'surgeries' && Boolean(activeEditSurgeryItem)}
              onClose={() => setEditingSurgeryItemId(null)}
              stackLevel={2}
              title={activeEditSurgeryItem?.title || 'ویرایش مورد'}
              accentHex="#0891B2"
              footer={
                activeEditSurgeryItem && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('warning');
                        handleRemoveSurgeryItem(activeEditSurgeryItem.id);
                        setEditingSurgeryItemId(null);
                      }}
                      className="px-4 py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-black flex items-center gap-1.5 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>حذف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('success');
                        setEditingSurgeryItemId(null);
                      }}
                      className="flex-1 py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition"
                    >
                      تایید و بازگشت
                    </button>
                  </div>
                )
              }
            >
              {activeEditSurgeryItem && (
                <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">عنوان</label>
                    <input
                      type="text"
                      value={activeEditSurgeryItem.title}
                      onChange={(e) =>
                        handleUpdateSurgeryItem(activeEditSurgeryItem.id, { title: e.target.value })
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">پزشک</label>
                    <select
                      value={activeEditSurgeryItem.doctorName}
                      onChange={(e) =>
                        handleUpdateSurgeryItem(activeEditSurgeryItem.id, {
                          doctorName: e.target.value,
                        })
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black"
                    >
                      {doctors.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center justify-between rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2.5 text-xs font-black text-emerald-900 cursor-pointer">
                    <span>انجام شده</span>
                    <input
                      type="checkbox"
                      checked={activeEditSurgeryItem.done !== false}
                      onChange={(e) =>
                        handleUpdateSurgeryItem(activeEditSurgeryItem.id, {
                          done: e.target.checked,
                        })
                      }
                      className="rounded accent-emerald-600 w-4 h-4"
                    />
                  </label>

                  <div>
                    <label className="block text-xs font-bold text-cyan-700 mb-1">تعرفه بیمار (تومان)</label>
                    <TomanAmountInput
                      value={activeEditSurgeryItem.patientFee}
                      onChange={(v) =>
                        handleUpdateSurgeryItem(activeEditSurgeryItem.id, { patientFee: v })
                      }
                      inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                    />
                  </div>

                  {activeEditSurgeryItem.category === 'fixture_surgery' && (
                    <div>
                      <label className="block text-xs font-bold text-amber-700 mb-1">
                        هزینه فیکسچر مطب (تومان)
                      </label>
                      <TomanAmountInput
                        value={activeEditSurgeryItem.materialOwnerCost || 0}
                        onChange={(v) =>
                          handleUpdateSurgeryItem(activeEditSurgeryItem.id, {
                            materialOwnerCost: v,
                          })
                        }
                        inputClassName="rounded-2xl py-2.5 text-sm bg-amber-50/40 border-amber-200"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-pink-700 mb-1">
                      هزینه لابراتوار (تومان)
                    </label>
                    <TomanAmountInput
                      value={activeEditSurgeryItem.labCost || 0}
                      onChange={(v) =>
                        handleUpdateSurgeryItem(activeEditSurgeryItem.id, { labCost: v })
                      }
                      inputClassName="rounded-2xl py-2.5 text-sm bg-pink-50/40 border-pink-200"
                    />
                  </div>
                </div>
              )}
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 2: MULTI-DOCTOR PER STAGE ==================== */}
            <GlassBottomSheet
              open={implantSheetOpen && implantSubSheet === 'doctors'}
              onClose={() => setImplantSubSheet(null)}
              stackLevel={1}
              title="پزشک هر مرحله"
              accentHex="#7C3AED"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setImplantSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
                <label className="flex items-center justify-between gap-2 rounded-2xl bg-violet-50/60 border border-violet-200/70 px-3 py-2.5 text-xs font-black text-violet-900 cursor-pointer">
                  <span>پزشک مجزا برای هر مرحله</span>
                  <input
                    type="checkbox"
                    checked={impAllowMultiDoctorStages}
                    onChange={(e) => setImpAllowMultiDoctorStages(e.target.checked)}
                    className="rounded accent-violet-600 w-4 h-4"
                  />
                </label>

                <div className="space-y-2.5">
                  {[
                    { id: 'surgery' as ImplantStage, title: 'پزشک جراحی' },
                    { id: 'healing' as ImplantStage, title: 'پزشک هیلینگ' },
                    { id: 'impression' as ImplantStage, title: 'پزشک قالب‌گیری' },
                    { id: 'delivered' as ImplantStage, title: 'پزشک تحویل روکش' },
                  ].map((st) => (
                    <div key={st.id}>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {st.title}
                      </label>
                      <select
                        disabled={!impAllowMultiDoctorStages}
                        value={impStageDoctors[st.id] || impDoctor}
                        onChange={(e) => {
                          const chosen = e.target.value;
                          setImpStageDoctors((prev) => ({ ...prev, [st.id]: chosen }));
                          setImpSurgeryItems((prev) =>
                            prev.map((it) =>
                              it.stage === st.id || it.stageTag === st.id
                                ? { ...it, doctorName: chosen }
                                : it
                            )
                          );
                        }}
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 disabled:opacity-50 px-3 py-2.5 text-xs font-black"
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
              </div>
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 3: BARCODE & LAB ==================== */}
            <GlassBottomSheet
              open={implantSheetOpen && implantSubSheet === 'barcode_lab'}
              onClose={() => setImplantSubSheet(null)}
              stackLevel={1}
              title="بارکد و لابراتوار"
              accentHex="#F59E0B"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setImplantSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setBarcodeCheckoutTargetCase(null);
                    setBarcodeScannerOpen(true);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-cyan-600 text-white text-xs font-black flex items-center justify-center gap-2"
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span>اسکن بارکد فیکسچر</span>
                </button>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">بارکد</label>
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
                      placeholder="880..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-black dir-ltr tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">REF</label>
                    <input
                      type="text"
                      value={impFixtureRef}
                      onChange={(e) => setImpFixtureRef(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold dir-ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">LOT</label>
                    <input
                      type="text"
                      value={impFixtureLot}
                      onChange={(e) => setImpFixtureLot(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold dir-ltr"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-2xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs font-black text-emerald-900 cursor-pointer">
                  <span>ثبت خروجی و کسر از انبار</span>
                  <input
                    type="checkbox"
                    checked={impBarcodeCheckedOut}
                    onChange={(e) => setImpBarcodeCheckedOut(e.target.checked)}
                    className="rounded accent-emerald-600 w-4 h-4"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">لابراتوار</label>
                    <select
                      value={impLabName}
                      onChange={(e) => setImpLabName(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      <option value="">— انتخاب لابراتوار —</option>
                      {labs.map((lb) => (
                        <option key={lb.id} value={lb.name}>
                          {lb.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ سفارش لب</label>
                    <JalaliDatePicker value={labOrderDate} onChange={setLabOrderDate} />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">اباتمنت</label>
                    <select
                      value={impAbutmentType}
                      onChange={(e) => setImpAbutmentType(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {IMPLANT_ABUTMENT_OPTIONS.map((ab) => (
                        <option key={ab} value={ab}>
                          {ab}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">جنس روکش</label>
                    <select
                      value={impCrownMaterial}
                      onChange={(e) => setImpCrownMaterial(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {IMPLANT_CROWN_MATERIALS.map((cm) => (
                        <option key={cm} value={cm}>
                          {cm}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">قالب‌گیری</label>
                    <select
                      value={impImpressionTech}
                      onChange={(e) =>
                        setImpImpressionTech(
                          e.target.value as
                            | 'open_tray'
                            | 'closed_tray'
                            | 'digital_scan'
                            | 'digital_scan_body'
                        )
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {IMPLANT_IMPRESSION_TECHNIQUES.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">اتصال روکش</label>
                    <select
                      value={impCrownRetention}
                      onChange={(e) =>
                        setImpCrownRetention(e.target.value as 'screw_retained' | 'cement_retained')
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      <option value="screw_retained">پیچ‌شونده</option>
                      <option value="cement_retained">سمان‌شونده</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">رنگ روکش</label>
                    <input
                      type="text"
                      value={impCrownShade}
                      onChange={(e) => setImpCrownShade(e.target.value)}
                      placeholder="A2"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black dir-ltr text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={impRemDays}
                      onChange={(e) => setImpRemDays(Number(e.target.value))}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 4: CLINICAL SPECS & WARRANTY ==================== */}
            <GlassBottomSheet
              open={implantSheetOpen && implantSubSheet === 'clinical'}
              onClose={() => setImplantSubSheet(null)}
              stackLevel={1}
              title="مشخصات بالینی و گارانتی"
              accentHex="#10B981"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setImplantSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition"
                >
                  تایید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">تراکم استخوان</label>
                    <select
                      value={impBoneDensity}
                      onChange={(e) => {
                        const nextD = e.target.value as 'D1' | 'D2' | 'D3' | 'D4';
                        setImpBoneDensity(nextD);
                        const opt = IMPLANT_BONE_DENSITY_OPTIONS.find((x) => x.id === nextD);
                        if (opt) handleSelectOsseoProtocol(opt.suggestedProtocolId, surgeryDate);
                      }}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {IMPLANT_BONE_DENSITY_OPTIONS.map((bd) => (
                        <option key={bd.id} value={bd.id}>
                          {bd.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">سایز هیلینگ</label>
                    <select
                      value={impHealingCuff}
                      onChange={(e) => setImpHealingCuff(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {IMPLANT_HEALING_CUFF_OPTIONS.map((hc) => (
                        <option key={hc} value={hc}>
                          {hc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">تورک (Ncm)</label>
                    <input
                      type="number"
                      min={5}
                      max={80}
                      value={impTorqueNcm}
                      onChange={(e) => setImpTorqueNcm(Number(e.target.value))}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black dir-ltr text-center tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">ثبات (ISQ)</label>
                    <input
                      type="number"
                      min={30}
                      max={99}
                      value={impIsqValue}
                      onChange={(e) => setImpIsqValue(Number(e.target.value))}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black dir-ltr text-center tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">پروتکل کاشت</label>
                    <select
                      value={impLoadingProtocol}
                      onChange={(e) =>
                        setImpLoadingProtocol(
                          e.target.value as
                            | 'two_stage'
                            | 'one_stage'
                            | 'one_stage_healing'
                            | 'immediate_load'
                            | 'immediate_loading'
                        )
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                    >
                      {IMPLANT_LOADING_PROTOCOLS.map((lp) => (
                        <option key={lp.id} value={lp.id}>
                          {lp.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ بخیه</label>
                    <JalaliDatePicker value={impSutureDate} onChange={setImpSutureDate} />
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs font-black text-slate-800 cursor-pointer">
                  <span>بخیه کشیده شد</span>
                  <input
                    type="checkbox"
                    checked={impSutureRemoved}
                    onChange={(e) => setImpSutureRemoved(e.target.checked)}
                    className="rounded accent-cyan-600 w-4 h-4"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={impExtraToothDraft}
                    onChange={(e) => setImpExtraToothDraft(e.target.value)}
                    placeholder="پایه همزمان (مثلاً UR 5)"
                    className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold dir-ltr text-right"
                  />
                  <button
                    type="button"
                    onClick={handleAddExtraImplantUnit}
                    className="px-3 py-2 rounded-2xl bg-cyan-600 text-white text-xs font-black"
                  >
                    + پایه
                  </button>
                </div>
                {impExtraUnits.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {impExtraUnits.map((exu) => (
                      <span
                        key={exu.id}
                        className="rounded-xl bg-cyan-50 border border-cyan-200 px-2.5 py-1 text-[11px] font-black text-cyan-800 flex items-center gap-1.5"
                      >
                        <PalmerBadge code={exu.toothPalmer} accentHex="#06B6D4" size="xs" />
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraImplantUnit(exu.id)}
                          className="text-rose-600"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">گارانتی</label>
                  <select
                    value={impWarrantyStatus}
                    onChange={(e) =>
                      setImpWarrantyStatus(
                        e.target.value as 'active' | 'failed_warranty_claim' | 'reimplanted_warranty'
                      )
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="active">گارانتی فعال</option>
                    <option value="failed_warranty_claim">مرجوعی گارانتی</option>
                    <option value="reimplanted_warranty">کاشت مجدد گارانتی</option>
                  </select>
                </div>

                {impWarrantyStatus !== 'active' && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={impFailureReason || IMPLANT_FAILURE_REASONS[0]}
                      onChange={(e) => setImpFailureReason(e.target.value)}
                      className="rounded-xl border border-rose-200 bg-white px-2.5 py-2 text-xs font-bold"
                    >
                      {IMPLANT_FAILURE_REASONS.map((fr) => (
                        <option key={fr} value={fr}>
                          {fr}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={impReplacedBarcode}
                      onChange={(e) => setImpReplacedBarcode(e.target.value)}
                      placeholder="بارکد قبلی"
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold dir-ltr"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">تاییدیه قبل عمل</label>
                  <select
                    value=""
                    onChange={(e) => {
                      const k = e.target.value as keyof ImplantPreOpChecklist;
                      if (!k) return;
                      setImpPreOpChecklist((prev) => ({
                        ...prev,
                        [k]: prev[k] === false ? true : false,
                      }));
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="">
                      تغییر وضعیت ({toPersianDigits(preOpApprovedCount)} از ۵ تایید شده)
                    </option>
                    <option value="cbctBoneVerified">
                      {impPreOpChecklist.cbctBoneVerified !== false ? '✓ ' : '○ '}CBCT
                    </option>
                    <option value="nerveSinusClearance">
                      {impPreOpChecklist.nerveSinusClearance !== false ? '✓ ' : '○ '}عصب و سینوس
                    </option>
                    <option value="anticoagulantChecked">
                      {impPreOpChecklist.anticoagulantChecked !== false ? '✓ ' : '○ '}ضدانعقاد
                    </option>
                    <option value="diabetesHbA1cControlled">
                      {impPreOpChecklist.diabetesHbA1cControlled !== false ? '✓ ' : '○ '}قند و فشار
                    </option>
                    <option value="prophylacticAntibiotic">
                      {impPreOpChecklist.prophylacticAntibiotic !== false ? '✓ ' : '○ '}پروفیلاکسی
                    </option>
                  </select>
                </div>
              </div>
            </GlassBottomSheet>
          </>
        );
      })()}

      {/* ==================== PER-SESSION IMPLANT PATIENT PAYMENT / CHECK / INSTALLMENT MODAL ==================== */}
      <GlassBottomSheet
        open={Boolean(sessionPayModalCase)}
        onClose={() => setSessionPayModalCase(null)}
        title="ثبت دریافتی"
        accentHex="#10B981"
        icon={<Wallet className="w-5 h-5" />}
      >
        {sessionPayModalCase && (
          <form onSubmit={handleSaveImplantSessionPayment} className="space-y-3">
            {(() => {
              const econ = computeImplantCaseEconomics(sessionPayModalCase, doctorShareRules);
              return (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">هزینه کل</span>
                    <span className="font-black text-cyan-600">{shortToman(econ.totalPatientFee)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">دریافتی</span>
                    <span className="font-black text-emerald-600">{shortToman(econ.totalPaidByPatient)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">مانده</span>
                    <span className="font-black text-rose-600">{shortToman(econ.remainingPatientBalance)}</span>
                  </div>
                </div>
              );
            })()}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نوع سند</label>
              <select
                value={sessionPayDocKind}
                onChange={(e) => {
                  const id = e.target.value as 'payment' | 'check' | 'installment' | 'guarantee_check';
                  setSessionPayDocKind(id);
                  const stLabel = IMPLANT_STEPS.find((s) => s.id === sessionPayStage)?.shortLabel || 'جراحی';
                  setSessionPayTitle(
                    id === 'check'
                      ? `چک ${stLabel} ایمپلنت`
                      : id === 'installment'
                      ? `قسط ${stLabel} ایمپلنت`
                      : id === 'guarantee_check'
                      ? `چک ضمانت ایمپلنت`
                      : `دریافتی ${stLabel} ایمپلنت`
                  );
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              >
                <option value="payment">نقدی / کارت‌خوان</option>
                <option value="check">چک صیادی</option>
                <option value="installment">اقساط ماهانه</option>
                <option value="guarantee_check">چک ضمانت</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">مرحله</label>
                <select
                  value={sessionPayStage}
                  onChange={(e) => {
                    const st = e.target.value as ImplantStage;
                    setSessionPayStage(st);
                    setSessionPayDoctor(
                      sessionPayModalCase.stageDoctors?.[st] || sessionPayModalCase.doctorName
                    );
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                >
                  {IMPLANT_STEPS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">پزشک</label>
                <select
                  value={sessionPayDoctor}
                  onChange={(e) => setSessionPayDoctor(e.target.value)}
                  className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold ${
                    !sessionPayDoctor ? 'border-rose-300' : 'border-slate-200'
                  }`}
                >
                  <option value="">— انتخاب پزشک —</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">مبلغ (تومان)</label>
                <TomanAmountInput
                  value={sessionPayAmount}
                  onChange={setSessionPayAmount}
                  inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                />
              </div>

              {sessionPayDocKind === 'payment' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    روش پرداخت <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={sessionPayMethod}
                    onChange={(e) => setSessionPayMethod(e.target.value as PaymentMethod | '')}
                    className={`w-full rounded-2xl border bg-slate-50 px-3 py-2.5 text-xs font-bold ${
                      !sessionPayMethod ? 'border-rose-300' : 'border-slate-200'
                    }`}
                  >
                    <option value="">— انتخاب روش پرداخت —</option>
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              ) : sessionPayDocKind === 'installment' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">تعداد قسط</label>
                  <select
                    value={sessionPayInstallmentMonths}
                    onChange={(e) => setSessionPayInstallmentMonths(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    {[1, 2, 3, 4, 6, 8, 10, 12].map((m) => (
                      <option key={m} value={m}>
                        {toPersianDigits(m)} قسط
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">بانک</label>
                  <input
                    type="text"
                    value={sessionPayBankName}
                    onChange={(e) => setSessionPayBankName(e.target.value)}
                    placeholder="ملت، ملی..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
              )}

              {(sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">شماره چک</label>
                  <input
                    type="text"
                    value={sessionPayCheckNumber}
                    onChange={(e) => setSessionPayCheckNumber(e.target.value)}
                    placeholder="شماره..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold dir-ltr"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ</label>
                <JalaliDatePicker value={sessionPayDate} onChange={setSessionPayDate} />
              </div>

              {sessionPayDocKind !== 'payment' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">سررسید</label>
                    <JalaliDatePicker value={sessionPayDueDate} onChange={setSessionPayDueDate} />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={sessionPayReminderDays}
                      onChange={(e) => setSessionPayReminderDays(Number(e.target.value))}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-black tabular-nums"
                    />
                  </div>
                </>
              )}

              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت</label>
                <input
                  type="text"
                  value={sessionPayNote}
                  onChange={(e) => setSessionPayNote(e.target.value)}
                  placeholder="یادداشت..."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={
                sessionPayAmount <= 0 ||
                !sessionPayDoctor ||
                (sessionPayDocKind === 'payment' && !sessionPayMethod)
              }
              className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-sm font-black shadow-md transition"
            >
              ثبت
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

      <GlassBottomSheet
        open={Boolean(courierQrOrder)}
        onClose={() => setCourierQrOrder(null)}
        title="بارکد QR تایید تحویل پیک لابراتوار"
        subtitle={
          courierQrOrder
            ? `${courierQrOrder.workType} · ${courierQrOrder.labName}`
            : undefined
        }
        icon={<QrCode className="w-5 h-5" />}
        accentHex="#D97706"
      >
        {courierQrOrder && (
          <div className="space-y-4 text-center">
            {courierQrDataUrl && (
              <div className="inline-block p-3 bg-white rounded-3xl border border-amber-200 shadow-sm">
                <img
                  src={courierQrDataUrl}
                  alt="کد QR تحویل پیک"
                  className="w-44 h-44 mx-auto rounded-xl"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-2xl border border-slate-200 p-3">
              <div>
                <span className="text-[10px] text-slate-400 block">کد رهگیری</span>
                <span className="font-mono font-black text-slate-900">
                  {courierQrOrder.trackingCode}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">پین امنیتی تحویل</span>
                <span className="font-mono font-black text-amber-700 tracking-widest">
                  {courierQrOrder.handoverPin || 'بدون پین'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const link = `${window.location.origin}?courier=${encodeURIComponent(
                    courierQrOrder.trackingCode || ''
                  )}`;
                  void navigator.clipboard?.writeText(link);
                  setCourierLinkCopied(true);
                }}
                className="py-2.5 rounded-2xl bg-amber-600 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                <span>{courierLinkCopied ? 'کپی شد!' : 'کپی لینک پیک'}</span>
              </button>
              <a
                href={`?courier=${encodeURIComponent(courierQrOrder.trackingCode || '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Truck className="w-4 h-4" />
                <span>باز کردن صفحه پیک</span>
              </a>
            </div>
            <p className="text-[11px] font-bold text-slate-500">
              پیک یا تکنسین لابراتوار با اسکن این بارکد وضعیت ارسال یا دریافت را بدون مشاهده شماره تماس یا قیمت ثبت می‌کند.
            </p>
          </div>
        )}
      </GlassBottomSheet>

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </ModulePageShell>
  );
};
