import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { copyTextSafely } from '../utils/clipboard';
import { isValidJalaliDateOrder, isValidLandlineOrMobile } from '../utils/formSafeguards';
import {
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
import { ClinicalStepHeader } from '../components/ClinicalStepHeader';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { useOperationTrust } from '../hooks/useOperationTrust';
import { CallerBookPrefill } from '../components/IncomingCallModal';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { RadioSelectField } from '../components/RadioListPickerModal';
import type { ScannedImplantBarcodeResult } from '../components/LiveBarcodeScannerModal';

const LiveBarcodeScannerModal = lazy(() =>
  import('../components/LiveBarcodeScannerModal').then((m) => ({
    default: m.LiveBarcodeScannerModal,
  }))
);
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  useSectionViewMode,
  ViewModeToggle,
} from '../components/MonthlyViewPrimitives';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { MinaCard } from '../components/UnifiedRecordCard';
import { WorkflowProgressionRail } from '../components/WorkflowProgressionRail';
import { getNextImplantStage } from '../config/clinicWorkflowHierarchy';
import { useClinic } from '../context/ClinicContext';
import {
  clearWorkflowDraft,
  IMPLANT_DRAFT_STORAGE_KEY,
  loadWorkflowDraft,
  saveWorkflowDraft,
} from '../utils/draftStorage';
import {
  detectTreatmentLabRequirement,
  getActiveClinicalContextForPatient,
  getLatestActiveClinicalContext,
  saveActiveClinicalContext,
} from '../utils/clinicalContextMemory';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import {
  computeImplantTimelineDates,
  getAllImplantBrandPresets,
  IMPLANT_ABUTMENT_OPTIONS,
  IMPLANT_BONE_DENSITY_OPTIONS,
  IMPLANT_BRAND_PRESETS,
  IMPLANT_CROWN_MATERIALS,
  IMPLANT_HEALING_CUFF_OPTIONS,
  IMPLANT_IMPRESSION_TECHNIQUES,
  IMPLANT_LOADING_PROTOCOLS,
  ImplantAdjunctPreset,
  matchBarcodeToImplantPreset,
  OSSEOINTEGRATION_PROTOCOLS,
  setCustomImplantBrandsCache,
  setImplantAdjunctOverridesCache,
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
  CustomImplantBrand,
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
import { buildTelHref, isValidSayadiIdFormat, normalizeSayadiId } from '../utils/iranValidation';
import {
  computeImplantCaseEconomics,
  computeImplantPricingBreakdown,
  computePerDoctorLabLedger,
  distributeCombinedFeeAcrossItems,
  ensureImplantSurgeryItems,
  isImplantCrownItem,
} from '../utils/implantShareCalc';
import {
  getDefaultCrownLabCostFromCatalog,
  matchesFinancialToImplantCase,
  resolveEffectiveSaveStage,
  validateImplantDraft,
} from '../utils/implantDomain';
import {
  addDaysToJalaliKey,
  diffJalaliDays,
  formatJalaliDisplay,
  formatPersianNumber,
  formatToman,
  getTodayJalaliKey,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';
import {
  IMPLANT_STEPS,
  LAB_STEPS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  REMAKE_REASONS,
  shortToman,
} from './lab/constants';
import { CourierQrModal } from './lab/CourierQrModal';
import { DoctorLabLedgerTab } from './lab/DoctorLabLedgerTab';
import {
  ImplantCrownStageModal,
  ImplantPricingModal,
  ImplantSurgeryItemEditModal,
} from './lab/ImplantCrownStageModal';
import { ImplantOrderFormSheet, ImplantSubSheetKey } from './lab/ImplantOrderFormSheet';
import { ImplantSessionPayModal } from './lab/ImplantSessionPayModal';
import {
  ImplantBarcodesTab,
  ImplantPaymentsTab,
  ImplantSharesTab,
} from './lab/ImplantSubTabs';
import { LabAccountingTab } from './lab/LabAccountingTab';
import { LabDirectoryTab } from './lab/LabDirectoryTab';
import { LabOrderFormSheet } from './lab/LabOrderFormSheet';
import { LabRemakeSheet, LabStageTransitionSheet } from './lab/LabTransitionSheets';

interface LabAndImplantModuleProps {
  mode: 'lab' | 'implant';
  onBack: () => void;
  onNavigate?: (mod: ModuleId) => void;
  onQuickBookAppointment?: (prefill: CallerBookPrefill) => void;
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

  const customImplantBrands = useMemo(
    () => reminderPrefs.customImplantBrands ?? [],
    [reminderPrefs.customImplantBrands]
  );

  useEffect(() => {
    setCustomImplantBrandsCache(customImplantBrands);
  }, [customImplantBrands]);

  const implantAdjunctOverrides = useMemo(
    () => reminderPrefs.implantAdjunctPriceOverrides ?? {},
    [reminderPrefs.implantAdjunctPriceOverrides]
  );

  useEffect(() => {
    setImplantAdjunctOverridesCache(implantAdjunctOverrides);
  }, [implantAdjunctOverrides]);

  const allImplantBrandPresets = useMemo(
    () => getAllImplantBrandPresets(customImplantBrands),
    [customImplantBrands]
  );

  const handleSaveCustomImplantBrand = async (brand: CustomImplantBrand) => {
    try {
      const existingById = customImplantBrands.findIndex((b) => b.id === brand.id);
      const existingByName = customImplantBrands.findIndex(
        (b) => b.brand.trim().toLowerCase() === brand.brand.trim().toLowerCase()
      );
      const existing = existingById >= 0 ? existingById : existingByName;
      const nextBrands =
        existing >= 0
          ? customImplantBrands.map((b, i) => (i === existing ? brand : b))
          : [brand, ...customImplantBrands];
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          customImplantBrands: nextBrands,
        },
      });
      setCustomImplantBrandsCache(nextBrands);
      setFeedback(`برند «${brand.brand}» و قیمت‌های آن در کل مطب و اسکن زنده ذخیره شد.`);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ذخیره برند ایمپلنت تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    }
  };

  const handleSaveImplantAdjunctOverride = async (
    presetId: string,
    defaultPatientFee: number,
    defaultLabCost?: number
  ) => {
    try {
      const nextOverrides = {
        ...implantAdjunctOverrides,
        [presetId]: {
          defaultPatientFee: Math.max(0, Math.round(defaultPatientFee)),
          ...(defaultLabCost !== undefined
            ? { defaultLabCost: Math.max(0, Math.round(defaultLabCost)) }
            : {}),
        },
      };
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          implantAdjunctPriceOverrides: nextOverrides,
        },
      });
      setImplantAdjunctOverridesCache(nextOverrides);
      setFeedback('تعرفه جدید در کل مطب و فرم‌های جراحی اعمال شد.');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ذخیره تعرفه جدید تکمیل نشد.');
      }
    }
  };

  const handleDeleteCustomImplantBrand = async (brandId: string) => {
    try {
      const nextBrands = customImplantBrands.filter((b) => b.id !== brandId);
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          customImplantBrands: nextBrands,
        },
      });
      setCustomImplantBrandsCache(nextBrands);
      setFeedback('برند اختصاصی حذف شد.');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('حذف برند اختصاصی تکمیل نشد.');
      }
    }
  };

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'lab' ? 'all' : 'cases'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [listViewMode, setListViewMode] = useSectionViewMode(mode, 'monthly');
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [implantCardTab, setImplantCardTab] = useState<
    Record<string, 'stages' | 'surgeries' | 'finance' | 'specs'>
  >({});
  const [implantFocusedStage, setImplantFocusedStage] = useState<
    Record<string, ImplantStage>
  >({});
  const [expandedLabLedger, setExpandedLabLedger] = useState<Record<string, boolean>>({});
  const [expandedDoctorLab, setExpandedDoctorLab] = useState<Record<string, boolean>>({});
  const [feedback, setFeedbackRaw] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const setFeedback = (msg: string) => {
    setFeedbackTone('success');
    setFeedbackRaw(msg);
  };
  const setErrorFeedback = (msg: string) => {
    setFeedbackTone('error');
    setFeedbackRaw(msg);
  };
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
  const [implantSubSheet, setImplantSubSheet] = useState<ImplantSubSheetKey>(null);
  const [editingSurgeryItemId, setEditingSurgeryItemId] = useState<string | null>(null);
  const [editingImplantId, setEditingImplantId] = useState<string | undefined>(undefined);
  const [crownStageModalTarget, setCrownStageModalTarget] = useState<{
    implant: ImplantCase;
    targetStage: ImplantStage;
  } | null>(null);
  const [pricingModalTarget, setPricingModalTarget] = useState<ImplantCase | null>(null);
  const [cardItemEditTarget, setCardItemEditTarget] = useState<{
    implant: ImplantCase;
    item: ImplantSurgeryItem;
  } | null>(null);

  // Interactive Lab Payment Settlement Sheet State
  const [labSettleTarget, setLabSettleTarget] = useState<
    | null
    | { mode: 'single'; order: LabOrder }
    | { mode: 'partner'; labName: string; unpaidOrders: LabOrder[] }
  >(null);
  const [labSettleMethod, setLabSettleMethod] = useState<'transfer' | 'pos' | 'cash'>('transfer');
  const [labSettleDateKey, setLabSettleDateKey] = useState<string>(today);
  const [labSettleBankAccountId, setLabSettleBankAccountId] = useState<string>('');
  const [labSettleNote, setLabSettleNote] = useState<string>('');
  const [labSettleBusy, setLabSettleBusy] = useState<boolean>(false);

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
  const [sessionPaySayadiId, setSessionPaySayadiId] = useState('');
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
  const [barcodeScannerExtraUnitId, setBarcodeScannerExtraUnitId] = useState<string | null>(null);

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
  const [impDraftRestored, setImpDraftRestored] = useState(false);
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
        extraTeeth?: string[];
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
            const focusTitle = payload.treatmentTitle || latestTrt?.title || '';
            const detLab = focusTitle || payload.labCost
              ? detectTreatmentLabRequirement(focusTitle, payload.labCost || 0)
              : null;
            if (detLab && (detLab.requiresLab || (payload.labCost && payload.labCost > 0))) {
              setLabType(detLab.labType);
              setWorkTypeChoice(detLab.workType);
              setMaterialChoice(detLab.defaultMaterial);
              setLabPipelineId(detLab.pipelineId);
              setDueDate(addDaysToJalaliKey(today, detLab.defaultDays));
              setLabPatientCharge(detLab.defaultPatientCharge);
              setLabCost(payload.labCost && payload.labCost > 0 ? payload.labCost : detLab.defaultLabCost);
              const matchingLab =
                labs.find((lb) => lb.active !== false && lb.type === detLab.labType) ||
                labs.find((lb) => lb.active !== false) ||
                labs[0];
              if (matchingLab && !selectedLabName) {
                setSelectedLabName(matchingLab.name);
              }
            } else if (payload.labCost && payload.labCost > 0) {
              setLabCost(payload.labCost);
            }
            if (payload.treatmentTitle) {
              setLabNotes(`درمان مرتبط: ${payload.treatmentTitle}`);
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
            const cleanExtras = Array.isArray(payload.extraTeeth)
              ? payload.extraTeeth.filter((t) => Boolean(t?.trim()) && t.trim() !== resolvedTooth)
              : [];
            if (cleanExtras.length > 0) {
              const nowTs = Date.now();
              const prefilledUnits = cleanExtras.map((toothCode, idx) => ({
                id: `ex-${nowTs}-${idx}`,
                toothPalmer: toothCode.trim(),
                brand: 'Biotem',
                implantSize: '4.0×10mm',
                fixtureOwnerCost: 2_600_000,
                surgeryFee: 11_000_000,
              }));
              setImpExtraUnits(prefilledUnits);
              setImpSurgeryItems((prev) => [
                ...prev.filter((it) => !it.id.startsWith('srg-ex-')),
                ...prefilledUnits.map((u) => ({
                  id: `srg-${u.id}`,
                  category: 'fixture_surgery' as const,
                  title: `کاشت فیکسچر دندان ${u.toothPalmer} (${u.brand})`,
                  brandOrSpec: u.implantSize,
                  doctorName: resolvedDoctor || activeStaff.name,
                  patientFee: u.surgeryFee || 11_000_000,
                  materialOwnerCost: u.fixtureOwnerCost || 2_600_000,
                  dateKey: today,
                  done: false,
                })),
              ]);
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
          { id: 'overdue', label: 'تأخیردار', count: overdueLabsCount },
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
            label: 'تحویل',
            count: labOrders.filter((l) => l.stage === 'delivered').length,
          },
          { id: 'doctor_lab', label: 'پزشکان', count: perDoctorLabLedger.length },
          { id: 'accounting', label: 'حساب', count: unpaidLabsCount },
          { id: 'labs_dir', label: 'لابراتوارها', count: labs.length },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [
          { id: 'cases', label: 'پرونده‌ها', count: implants.length },
          {
            id: 'barcodes',
            label: 'بارکدها',
            count: implants.filter((i) => i.barcodeCheckedOut).length,
          },
          {
            id: 'schedule',
            label: 'زمان‌بندی',
            count: implants.filter((i) => i.stage !== 'delivered').length,
          },
          {
            id: 'payments',
            label: 'پرداخت‌ها',
            count: totalImplantSessionPaymentsCount,
          },
          {
            id: 'shares',
            label: 'کارکرد',
            count: implants.length,
          },
          { id: 'settings', label: 'تنظیمات' },
        ];

  const filteredLabs = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return labOrders.filter((l) => {
      if (activeChip === 'overdue' && !isLabOrderOverdue(l)) return false;
      if (activeChip === 'sent' && l.stage !== 'sent' && l.stage !== 'impression') return false;
      if (activeChip === 'try_in' && l.stage !== 'try_in') return false;
      if (activeChip === 'received' && l.stage !== 'received') return false;
      if (activeChip === 'delivered' && l.stage !== 'delivered') return false;
      if (!q) return true;
      return (
        matchesPersianSearch(l.patientName, q) ||
        matchesPersianSearch(l.labName, q) ||
        matchesPersianSearch(l.workType, q) ||
        matchesPersianSearch(l.toothPalmer, q) ||
        matchesPersianSearch(l.doctorName, q)
      );
    });
  }, [labOrders, activeChip, searchQuery, today]);

  const filteredImplants = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    if (!q) return implants;
    return implants.filter(
      (i) =>
        matchesPersianSearch(i.patientName, q) ||
        matchesPersianSearch(i.brand, q) ||
        matchesPersianSearch(i.toothPalmer, q) ||
        matchesPersianSearch(i.doctorName, q) ||
        matchesPersianSearch(i.fixtureBarcode, q) ||
        matchesPersianSearch(i.fixtureRefCode, q)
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

  const lastAutoPrefilledLabPatientRef = React.useRef<string>('');
  const labOrderSaveLockRef = useRef(false);
  const labDirSaveLockRef = useRef(false);
  const sessionPayLockRef = useRef(false);
  const stageMoveLockRef = useRef(false);
  const remakeLockRef = useRef(false);
  const labSettleLockRef = useRef(false);
  const implantSaveLockRef = useRef(false);
  const deleteActionLockRef = useRef(false);
  const implantQuickActionLockRef = useRef(false);
  const syncLabLockRef = useRef(false);
  const barcodeCheckoutLockRef = useRef(false);
  const [labFormError, setLabFormError] = useState('');
  const [isSavingLabOrder, setIsSavingLabOrder] = useState(false);
  const labTrust = useOperationTrust('IDLE');
  const impTrust = useOperationTrust('IDLE');

  const applyClinicalContextToLabForm = (patientId: string) => {
    const p =
      patients.find((x) => x.id === patientId) ??
      labRemotePatients.find((x) => x.id === patientId) ??
      (labPatientSnapshot && labPatientSnapshot.id === patientId ? labPatientSnapshot : undefined);
    const savedCtx = getActiveClinicalContextForPatient(patientId, p?.fullName);
    const patTrts = treatments
      .filter(
        (t) =>
          t.patientId === patientId ||
          (p?.fullName && t.patientName.trim() === p.fullName.trim())
      )
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    const latestTrt = patTrts[0];
    const resolvedTooth = savedCtx?.toothPalmer || latestTrt?.toothPalmer || '';
    const resolvedDoc =
      savedCtx?.doctorName ||
      latestTrt?.doctorName ||
      (isDoctorRole ? defaultDoctorNameForStaff : '');
    if (resolvedTooth && !labTooth.trim()) setLabTooth(resolvedTooth);
    if (resolvedDoc && !labDoctor.trim()) setLabDoctor(resolvedDoc);
    if (latestTrt && !labLinkedTreatmentId) setLabLinkedTreatmentId(latestTrt.id);
    if (savedCtx?.treatmentId && !labLinkedTreatmentId) {
      setLabLinkedTreatmentId(savedCtx.treatmentId);
    }

    const workTitle = savedCtx?.labWorkType || savedCtx?.treatmentTitle || latestTrt?.title || '';
    const explicitCost = savedCtx?.labCost ?? latestTrt?.labCost ?? 0;
    const det = workTitle ? detectTreatmentLabRequirement(workTitle, explicitCost) : null;
    if (det && (det.requiresLab || explicitCost > 0)) {
      if (!workTypeChoice) {
        setLabType(det.labType);
        setWorkTypeChoice(det.workType);
        setMaterialChoice(det.defaultMaterial);
        setLabPipelineId(det.pipelineId);
        setDueDate(addDaysToJalaliKey(sendDate || today, det.defaultDays));
        setLabPatientCharge((prev) => (prev > 0 ? prev : det.defaultPatientCharge));
      }
      if (labCost <= 0) {
        setLabCost(explicitCost > 0 ? explicitCost : det.defaultLabCost);
      }
      if (!selectedLabName.trim()) {
        const defaultLab =
          labs.find((lb) => lb.active !== false && lb.type === det.labType) ||
          labs.find((lb) => lb.active !== false) ||
          labs[0];
        if (defaultLab) setSelectedLabName(defaultLab.name);
      }
    }
    if (!labNotes.trim() && (savedCtx?.treatmentTitle || latestTrt?.title)) {
      setLabNotes(`درمان مرتبط: ${savedCtx?.treatmentTitle || latestTrt?.title}`);
    }
  };

  React.useEffect(() => {
    if (!labSheetOpen) {
      lastAutoPrefilledLabPatientRef.current = '';
      return;
    }
    if (editingLabOrderId || !labPatientId) return;
    if (lastAutoPrefilledLabPatientRef.current === labPatientId) return;
    lastAutoPrefilledLabPatientRef.current = labPatientId;
    applyClinicalContextToLabForm(labPatientId);
  });

  const openNewLabOrderSheet = () => {
    setEditingLabOrderId(undefined);
    setLabFormStep(1);
    setOrderVerifyCheck1(false);
    setOrderVerifyCheck2(false);
    setSendCourierSmsOnSave(true);
    setPendingTrackingCode(generateLabTrackingCode());
    setPendingHandoverPin(generateHandoverPin());

    const latestCtx = getLatestActiveClinicalContext();
    const matchedLatestPat =
      latestCtx && latestCtx.patientId && (!latestCtx.dateKey || latestCtx.dateKey === today)
        ? patients.find((p) => p.id === latestCtx.patientId) ?? null
        : null;
    const det =
      matchedLatestPat && latestCtx
        ? detectTreatmentLabRequirement(
            latestCtx.labWorkType || latestCtx.treatmentTitle || '',
            latestCtx.labCost || 0
          )
        : null;
    const hasLabSeed = Boolean(matchedLatestPat && det && (det.requiresLab || (latestCtx?.labCost ?? 0) > 0));
    const defaultActiveLab =
      det && hasLabSeed
        ? labs.find((lb) => lb.active !== false && lb.type === det.labType) ||
          labs.find((lb) => lb.active !== false) ||
          labs[0]
        : null;

    if (matchedLatestPat && latestCtx) {
      lastAutoPrefilledLabPatientRef.current = matchedLatestPat.id;
    } else {
      lastAutoPrefilledLabPatientRef.current = '';
    }

    setLabPatientId(matchedLatestPat?.id || '');
    setLabPatientSnapshot(matchedLatestPat);
    setLabPatientSearch('');
    setLabTooth(matchedLatestPat ? latestCtx?.toothPalmer || '' : '');
    setLabDoctor(
      matchedLatestPat && latestCtx?.doctorName
        ? latestCtx.doctorName
        : isDoctorRole
        ? defaultDoctorNameForStaff
        : ''
    );
    setSelectedLabName(defaultActiveLab?.name || '');
    setLabType(hasLabSeed && det ? det.labType : 'fixed');
    setWorkTypeChoice(hasLabSeed && det ? det.workType : '');
    setCustomWorkType('');
    setMaterialChoice(hasLabSeed && det ? det.defaultMaterial : '');
    setCustomMaterial('');
    setLabPipelineId(hasLabSeed && det ? det.pipelineId : 'fixed_standard');
    setShade('');
    setShadeSystem('VITA Classical');
    setTranslucency('طبیعی (Normal)');
    setGumShade('');
    setLabUnitCount(1);
    setLabInitialStage('sent');
    setSendDate(today);
    setDueDate(addDaysToJalaliKey(today, hasLabSeed && det ? det.defaultDays : 5));
    setLabCost(
      hasLabSeed && det
        ? latestCtx?.labCost && latestCtx.labCost > 0
          ? latestCtx.labCost
          : det.defaultLabCost
        : 0
    );
    setLabPatientCharge(hasLabSeed && det ? det.defaultPatientCharge : 0);
    setLabRemDays(reminderPrefs.labDaysBefore);
    setLabCourierName('');
    setLabCourierPhone('');
    setLabLinkedTreatmentId(matchedLatestPat ? latestCtx?.treatmentId || '' : '');
    setSyncLabCostToTreatment(true);
    setLabNotes(
      matchedLatestPat && latestCtx?.treatmentTitle
        ? `درمان مرتبط: ${latestCtx.treatmentTitle}`
        : ''
    );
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
      id: securePrefixedId('srg', 8),
      presetId: 'adj-fixture-surgery',
      category: 'fixture_surgery',
      title: `پکیج کامل ایمپلنت (${brandName}) — فیکسچر + هیلینگ + اباتمنت`,
      brandOrSpec: `${sizeStr} — پکیج ۰ تا ۱۰۰ (هزینه فیکسچر با مالک)`,
      quantity: 1,
      unit: 'واحد',
      patientFee: surgeryFee,
      originalFee: surgeryFee,
      discountAmount: 0,
      materialOwnerCost: fixtureOwnerCost,
      labCost: 0,
      doctorName: docName,
      dateKey: sDate,
      stageTag: 'surgery',
      done: true,
    },
    {
      id: securePrefixedId('srg', 8),
      presetId: 'adj-healing-stage2',
      category: 'healing_stage',
      title: 'مرحله دوم و بستن هیلینگ (شامل پکیج پایه)',
      brandOrSpec: 'شامل پکیج ۰ تا ۱۰۰ ایمپلنت',
      quantity: 1,
      unit: 'واحد',
      patientFee: 0,
      originalFee: 0,
      discountAmount: 0,
      includedInPackage: true,
      materialOwnerCost: 0,
      labCost: 0,
      doctorName: docName,
      dateKey: hDate,
      stageTag: 'healing',
      done: false,
    },
    {
      id: securePrefixedId('srg', 8),
      presetId: 'adj-prosthetic-crown',
      category: 'prosthetic_stage',
      title: 'روکش ایمپلنت (قیمت جداگانه)',
      brandOrSpec: 'روکش زیرکونیا ایمپلنت — لحاظ در مرحله روکش',
      quantity: 1,
      unit: 'واحد',
      patientFee: crownFee,
      originalFee: crownFee,
      discountAmount: 0,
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

  const resetImplantFormFields = () => {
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
    setImpDraftRestored(false);
  };

  const handleResetImplantDraft = () => {
    clearWorkflowDraft(IMPLANT_DRAFT_STORAGE_KEY);
    resetImplantFormFields();
  };

  const openNewImplantSheet = () => {
    resetImplantFormFields();
    const saved = loadWorkflowDraft<{
      impPatientId?: string;
      impTooth?: string;
      impDoctor?: string;
      impBrandChoice?: string;
      impCustomBrand?: string;
      impSize?: string;
      impStage?: ImplantStage;
      impProtocolId?: string;
      impOsseoMonths?: number;
      surgeryDate?: string;
      healingDate?: string;
      impressionDate?: string;
      labOrderDate?: string;
      deliveryDate?: string;
      impSurgeryItems?: ImplantSurgeryItem[];
      impPaidAmount?: number;
      impSessionPayments?: ImplantSessionPayment[];
      impExtraUnits?: ImplantExtraUnit[];
      impBridgeSpan?: string;
      impCreateSeparateCases?: boolean;
      impNotes?: string;
      impStageDoctors?: Partial<Record<ImplantStage, string>>;
      impAllowMultiDoctorStages?: boolean;
    }>(IMPLANT_DRAFT_STORAGE_KEY);

    if (
      saved?.payload &&
      (saved.payload.impPatientId ||
        saved.payload.impTooth ||
        (saved.payload.impSurgeryItems && saved.payload.impSurgeryItems.length > 0))
    ) {
      const d = saved.payload;
      if (d.impPatientId) {
        setImpPatientId(d.impPatientId);
        const snap = patients.find((p) => p.id === d.impPatientId) ?? null;
        setImpPatientSnapshot(snap);
      }
      if (d.impTooth) setImpTooth(d.impTooth);
      if (d.impDoctor) setImpDoctor(d.impDoctor);
      if (d.impBrandChoice) setImpBrandChoice(d.impBrandChoice);
      if (d.impCustomBrand) setImpCustomBrand(d.impCustomBrand);
      if (d.impSize) setImpSize(d.impSize);
      if (d.impStage) setImpStage(d.impStage);
      if (d.impProtocolId) setImpProtocolId(d.impProtocolId);
      if (typeof d.impOsseoMonths === 'number') setImpOsseoMonths(d.impOsseoMonths);
      if (d.surgeryDate) setSurgeryDate(d.surgeryDate);
      if (d.healingDate) setHealingDate(d.healingDate);
      if (d.impressionDate) setImpressionDate(d.impressionDate);
      if (d.labOrderDate) setLabOrderDate(d.labOrderDate);
      if (d.deliveryDate) setDeliveryDate(d.deliveryDate);
      if (Array.isArray(d.impSurgeryItems)) {
        setImpSurgeryItems(d.impSurgeryItems);
        recalcImplantFormTotals(d.impSurgeryItems);
      }
      if (typeof d.impPaidAmount === 'number') setImpPaidAmount(d.impPaidAmount);
      if (Array.isArray(d.impSessionPayments)) setImpSessionPayments(d.impSessionPayments);
      if (Array.isArray(d.impExtraUnits)) setImpExtraUnits(d.impExtraUnits);
      if (typeof d.impBridgeSpan === 'string') setImpBridgeSpan(d.impBridgeSpan);
      // Consolidated single-session billing is always enforced; never restore split-case flag from stale drafts
      setImpCreateSeparateCases(false);
      if (d.impNotes) setImpNotes(d.impNotes);
      if (d.impStageDoctors) setImpStageDoctors(d.impStageDoctors);
      if (typeof d.impAllowMultiDoctorStages === 'boolean') {
        setImpAllowMultiDoctorStages(d.impAllowMultiDoctorStages);
      }
      setImpDraftRestored(true);
    }
    setImplantSheetOpen(true);
  };

  // Auto-save half-completed new implant form draft continuously so unfinished work is never lost
  React.useEffect(() => {
    if (!implantSheetOpen || editingImplantId) return;
    const hasMeaningfulInput =
      Boolean(impPatientId) ||
      Boolean(impTooth.trim()) ||
      Boolean(impBrandChoice) ||
      impSurgeryItems.length > 0 ||
      impExtraUnits.length > 0 ||
      Boolean(impBridgeSpan.trim()) ||
      Boolean(impNotes.trim());
    if (!hasMeaningfulInput) return;

    const timer = window.setTimeout(() => {
      saveWorkflowDraft(IMPLANT_DRAFT_STORAGE_KEY, {
        impPatientId,
        impTooth,
        impDoctor,
        impBrandChoice,
        impCustomBrand,
        impSize,
        impStage,
        impProtocolId,
        impOsseoMonths,
        surgeryDate,
        healingDate,
        impressionDate,
        labOrderDate,
        deliveryDate,
        impSurgeryItems,
        impPaidAmount,
        impSessionPayments,
        impExtraUnits,
        impBridgeSpan,
        impCreateSeparateCases,
        impNotes,
        impStageDoctors,
        impAllowMultiDoctorStages,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    implantSheetOpen,
    editingImplantId,
    impPatientId,
    impTooth,
    impDoctor,
    impBrandChoice,
    impCustomBrand,
    impSize,
    impStage,
    impProtocolId,
    impOsseoMonths,
    surgeryDate,
    healingDate,
    impressionDate,
    labOrderDate,
    deliveryDate,
    impSurgeryItems,
    impPaidAmount,
    impSessionPayments,
    impExtraUnits,
    impBridgeSpan,
    impCreateSeparateCases,
    impNotes,
    impStageDoctors,
    impAllowMultiDoctorStages,
  ]);

  const openEditImplantSheet = (im: ImplantCase) => {
    const foundPat = patients.find((p) => p.id === im.patientId) ?? null;
    const matchedPreset = allImplantBrandPresets.find((b) => b.brand === im.brand);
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
    setImpLabName(im.labName || activeLabs[0]?.name || '');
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
    setImpFixtureOwnerCost(im.fixtureCost ?? 0);
    setImpLabCost(im.labCost ?? 0);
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
    const found = allImplantBrandPresets.find((b) => b.brand === presetBrand);
    if (!found) return;
    setImpSize(found.defaultSize);
    setImpFixtureBarcode(found.defaultBarcode);
    setImpFixtureRef(found.defaultRefCode);
    setImpFixtureLot(found.defaultLotNumber);
    setImpFixtureOwnerCost(found.defaultFixtureOwnerCost);
    setImpLabCost(found.defaultLabCost);

    const unitCount = 1 + impExtraUnits.length;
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
            found.defaultCrownPatientFee * unitCount,
            found.defaultLabCost * unitCount
          ).map((it) =>
            it.category === 'prosthetic_stage' ? { ...it, quantity: unitCount } : it
          )
        : impSurgeryItems.map((it) => {
            if (it.category === 'fixture_surgery') {
              return {
                ...it,
                title: `پکیج کامل ایمپلنت (${found.brand}) — فیکسچر + هیلینگ + اباتمنت`,
                brandOrSpec: `${found.defaultSize} — پکیج ۰ تا ۱۰۰ (فقط فیکسچر با مالک)`,
                patientFee: found.defaultSurgeryPatientFee,
                originalFee: found.defaultSurgeryPatientFee,
                discountAmount: 0,
                materialOwnerCost: found.defaultFixtureOwnerCost,
              };
            }
            if (it.category === 'prosthetic_stage' || it.category === 'prosthetic_crown') {
              const totalCrown = found.defaultCrownPatientFee * unitCount;
              return {
                ...it,
                title: 'روکش ایمپلنت (قیمت جداگانه)',
                quantity: unitCount,
                patientFee: totalCrown,
                originalFee: totalCrown,
                discountAmount: 0,
                materialOwnerCost: 0,
                labCost: found.defaultLabCost * unitCount,
              };
            }
            return {
              ...it,
              materialOwnerCost: 0,
            };
          });
    setImpSurgeryItems(nextItems);
    setImpExtraUnits((prev) =>
      prev.map((u) => ({
        ...u,
        brand: found.brand,
        implantSize: u.implantSize || found.defaultSize,
        fixtureOwnerCost: found.defaultFixtureOwnerCost,
        surgeryFee: found.defaultSurgeryPatientFee,
      }))
    );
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
      setFeedback(
        `بارکد «${scanRes.matchedPreset.brand}» شناسایی شد و قیمت پکیج و فیکسچر از کاتالوگ جایگذاری شد.`
      );
      return;
    }
    if (scanRes.brand) {
      const existsInPresets = allImplantBrandPresets.some((b) => b.brand === scanRes.brand);
      if (existsInPresets) {
        handleSelectImplantBrandPreset(scanRes.brand);
        if (scanRes.size) setImpSize(scanRes.size);
        setFeedback(`بارکد «${scanRes.brand}» اسکن و قیمت آن جایگذاری شد.`);
        return;
      }
      setImpBrandChoice(CUSTOM_OTHER_VALUE);
      setImpCustomBrand(scanRes.brand);
      if (scanRes.size) setImpSize(scanRes.size);
    }
    // Unmatched barcode -> direct user straight to Pricing popup to enter required brand price
    setImplantSubSheet('pricing');
    setFeedback(
      `بارکد ${scanRes.barcode} در کاتالوگ یافت نشد — لطفاً قیمت پکیج و فیکسچر مطب را دستی وارد کنید یا برند را در تب «بارکد و تعرفه» ثبت نمایید.`
    );
  };

  const handleFixtureBarcodeCheckout = async (
    targetCase: ImplantCase,
    scanRes: ScannedImplantBarcodeResult
  ) => {
    if (barcodeCheckoutLockRef.current) return;
    barcodeCheckoutLockRef.current = true;
    try {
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

      const effectiveExpiry = scanRes.expiryDateKey || matchedInv?.expiryKey;
      if (effectiveExpiry && !isValidJalaliDateOrder(today, effectiveExpiry)) {
        setErrorFeedback(
          `هشدار ایمنی: فیکسچر اسکن‌شده منقضی شده است (تاریخ انقضا: ${formatJalaliDisplay(effectiveExpiry)}). خروج این فیکسچر مسدود شد.`
        );
        return;
      }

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
              expiryKey: scanRes.expiryDateKey || addDaysToJalaliKey(today, 730),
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
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت خروجی بارکد فیکسچر تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      barcodeCheckoutLockRef.current = false;
    }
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
      id: securePrefixedId('srg', 8),
      presetId: preset.id,
      category: preset.category,
      title: preset.title,
      brandOrSpec: preset.defaultSpec,
      quantity: 1,
      unit: preset.unit,
      patientFee: preset.defaultPatientFee,
      materialOwnerCost: preset.defaultMaterialOwnerCost,
      labCost:
        preset.category === 'prosthetic_stage'
          ? impLabCost || preset.defaultLabCost || getDefaultCrownLabCostFromCatalog(implantAdjunctOverrides)
          : 0,
      doctorName: stageDoctor,
      dateKey: stageDate,
      stageTag: preset.stageTag,
      done: preset.stageTag === 'surgery',
    };
    const next = [...impSurgeryItems, newItem];
    setImpSurgeryItems(next);
    recalcImplantFormTotals(next);

    // If Sinus Lift, Ridge Split, GBR, or Block Graft added, suggest 6-month osseointegration protocol automatically
    if (
      (preset.category === 'sinus_lift' ||
        preset.category === 'ridge_split' ||
        preset.category === 'gbr_block' ||
        preset.category === 'block_graft') &&
      impOsseoMonths < 4
    ) {
      handleSelectOsseoProtocol('sinus_gbr_6m', surgeryDate);
    }
    return newItem.id;
  };

  const syncExtraUnitsFromItems = (items: ImplantSurgeryItem[]) => {
    setImpExtraUnits((prev) => {
      let changed = false;
      const next = prev.map((u) => {
        const linked = items.find((it) => it.id === `srg-${u.id}`);
        if (!linked) return u;
        const nextFee = Math.max(0, Math.round(Number(linked.patientFee || 0)));
        const nextOwner = Math.max(0, Math.round(Number(linked.materialOwnerCost || 0)));
        if (u.surgeryFee === nextFee && u.fixtureOwnerCost === nextOwner) return u;
        changed = true;
        return { ...u, surgeryFee: nextFee, fixtureOwnerCost: nextOwner };
      });
      return changed ? next : prev;
    });
  };

  const scaleCrownItemsForUnitCount = (
    items: ImplantSurgeryItem[],
    prevUnitCount: number,
    nextUnitCount: number
  ): ImplantSurgeryItem[] => {
    const safePrev = Math.max(1, prevUnitCount);
    const safeNext = Math.max(1, nextUnitCount);
    if (safePrev === safeNext) return items;
    const matchedPreset = allImplantBrandPresets.find((b) => b.brand === resolvedImpBrand);
    const crownItems = items.filter(
      (it) => it.category === 'prosthetic_stage' || it.category === 'prosthetic_crown'
    );
    if (crownItems.length === 0) return items;
    // Only auto-scale single consolidated crown row so separate per-unit custom rows stay untouched
    if (crownItems.length !== 1) return items;
    const target = crownItems[0];
    const perUnitFee =
      target.patientFee > 0
        ? Math.round(target.patientFee / safePrev)
        : matchedPreset?.defaultCrownPatientFee ?? 0;
    const targetLab = Number(target.labCost || 0);
    const perUnitLab =
      targetLab > 0
        ? Math.round(targetLab / safePrev)
        : matchedPreset?.defaultLabCost ?? 0;
    const scaledFee = perUnitFee * safeNext;
    const scaledLab = perUnitLab * safeNext;
    return items.map((it) =>
      it.id === target.id
        ? {
            ...it,
            quantity: safeNext,
            patientFee: scaledFee,
            originalFee: scaledFee,
            discountAmount: 0,
            labCost: scaledLab,
          }
        : it
    );
  };

  const handleUpdateSurgeryItem = (id: string, patch: Partial<ImplantSurgeryItem>) => {
    const next = impSurgeryItems.map((it) => (it.id === id ? { ...it, ...patch } : it));
    setImpSurgeryItems(next);
    if (id.startsWith('srg-')) {
      syncExtraUnitsFromItems(next);
    }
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
    setSessionPaySayadiId('');
    setSessionPayInstallmentMonths(3);
    setSessionPayReminderDays(3);
    setSessionPayDoctor(stageDoc);
    setSessionPayNote('');
  };

  const handleSaveImplantSessionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionPayModalCase || sessionPayLockRef.current) return;
    if (sessionPayAmount <= 0 || !Number.isInteger(sessionPayAmount)) {
      setErrorFeedback('مبلغ پرداخت باید عدد صحیح و بزرگ‌تر از صفر باشد.');
      return;
    }

    if (sessionPayDocKind === 'payment' && !sessionPayMethod) {
      setErrorFeedback('انتخاب روش پرداخت الزامی است.');
      return;
    }
    if (
      (sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') &&
      (!sessionPayBankName.trim() || !sessionPayCheckNumber.trim())
    ) {
      setErrorFeedback('برای ثبت چک ایمپلنت، وارد کردن نام بانک و شماره چک الزامی است.');
      return;
    }
    const cleanSayadi = normalizeSayadiId(sessionPaySayadiId);
    if (
      (sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') &&
      cleanSayadi.length > 0 &&
      !isValidSayadiIdFormat(cleanSayadi)
    ) {
      setErrorFeedback('شناسه صیادی چک باید دقیقاً ۱۶ رقم معتبر و غیرتکراری باشد.');
      return;
    }
    if (
      (sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') &&
      cleanSayadi.length > 0 &&
      financials.some(
        (f) =>
          (f.kind === 'check' || f.kind === 'guarantee_check') &&
          f.status !== 'returned' &&
          f.sayadiStatus !== 'replaced' &&
          normalizeSayadiId(f.sayadiId || '') === cleanSayadi
      )
    ) {
      setErrorFeedback('این شناسه صیادی قبلاً برای چک فعال دیگری ثبت شده است.');
      return;
    }
    if (
      (sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') &&
      sessionPayCheckNumber.trim() &&
      sessionPayBankName.trim() &&
      financials.some(
        (f) =>
          (f.kind === 'check' || f.kind === 'guarantee_check') &&
          f.status !== 'returned' &&
          f.sayadiStatus !== 'replaced' &&
          String(f.checkNumber || '').trim() === sessionPayCheckNumber.trim() &&
          String(f.bankName || '').trim() === sessionPayBankName.trim()
      )
    ) {
      setErrorFeedback('چک دیگری با همین شماره چک و نام بانک قبلاً در سیستم ثبت شده است.');
      return;
    }

    // 1) If Check, Guarantee Check, or Multi-Month Installment Plan was chosen:
    // Record directly in clinic financials with smart due-date reminders.
    // Remember: Doctor share is 100% based on performed work and NEVER affected by patient checks/installments!
    sessionPayLockRef.current = true;
    try {
    if (sessionPayDocKind !== 'payment') {
      if (sessionPayDocKind === 'installment' && sessionPayInstallmentMonths > 1) {
        const planId = securePrefixedId('plan-imp', 8);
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
        sayadiId:
          (sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check') &&
          cleanSayadi
            ? cleanSayadi
            : undefined,
        sayadiStatus:
          sessionPayDocKind === 'check' || sessionPayDocKind === 'guarantee_check'
            ? cleanSayadi.length === 16
              ? 'registered'
              : 'unregistered'
            : undefined,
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
      id: securePrefixedId('pay-imp', 8),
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
    } finally {
      sessionPayLockRef.current = false;
    }
  };

  const handleClearImplantFinancialItem = async (im: ImplantCase, fin: FinancialItem) => {
    if (implantQuickActionLockRef.current) return;
    if (fin.status === 'paid') {
      setErrorFeedback('این مورد مالی قبلاً تسویه شده است.');
      return;
    }
    implantQuickActionLockRef.current = true;
    try {
      await upsertFinancial({
        ...fin,
        status: 'paid',
        installmentPaidCount: fin.installmentTotalCount || 1,
      });

      // If it's a check or installment (not a guarantee check), clearing it settles patient debt on this implant case
      if (fin.kind === 'check' || fin.kind === 'installment') {
        const newSessionPay: ImplantSessionPayment = {
          id: securePrefixedId('pay-clr', 8),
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
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت وصول و همگام‌سازی مالی ایمپلنت تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      implantQuickActionLockRef.current = false;
    }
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
      const msg = 'لطفاً تمام موارد الزامی (بیمار، لابراتوار، نوع کار، جنس، دندان و پزشک) را تکمیل کنید.';
      labTrust.markValidationError(msg);
      setLabFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (labCourierPhone.trim() && !isValidLandlineOrMobile(labCourierPhone)) {
      const msg = 'شماره تماس پیک معتبر نیست (موبایل یا تلفن ثابت معتبر با پیش‌شماره وارد کنید).';
      labTrust.markValidationError(msg);
      setLabFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    setLabFormError('');
    labTrust.reset();
    triggerHaptic('selection');
    setOrderVerifyCheck1(false);
    setOrderVerifyCheck2(false);
    setSendCourierSmsOnSave(!editingLabOrderId && labInitialStage === 'sent');
    setLabFormStep(2);
  };

  const handleFinalSaveLabOrder = async () => {
    if (!orderVerifyCheck1 || !orderVerifyCheck2 || labOrderSaveLockRef.current) return;
    setLabFormError('');
    labTrust.markValidating();
    if (!Number.isFinite(labCost) || labCost < 0) {
      const msg = 'هزینه لابراتوار نمی‌تواند منفی یا نامعتبر باشد.';
      labTrust.markValidationError(msg);
      setLabFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (labCourierPhone.trim() && !isValidLandlineOrMobile(labCourierPhone)) {
      const msg = 'شماره تماس پیک معتبر نیست (موبایل یا تلفن ثابت معتبر با پیش‌شماره وارد کنید).';
      labTrust.markValidationError(msg);
      setLabFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (!isValidJalaliDateOrder(sendDate, dueDate)) {
      const msg = 'تاریخ تحویل لابراتوار نمی‌تواند قبل از تاریخ ارسال باشد.';
      labTrust.markValidationError(msg);
      setLabFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    labOrderSaveLockRef.current = true;
    setIsSavingLabOrder(true);
    labTrust.markSubmitting();
    try {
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

      let syncWarning = '';
      if (syncLabCostToTreatment && labLinkedTreatmentId && labCost > 0) {
        const trt = treatments.find((t) => t.id === labLinkedTreatmentId);
        if (trt && trt.labCost !== labCost) {
          try {
            await upsertTreatment({ ...trt, labCost });
          } catch (syncErr) {
            if (!(syncErr instanceof Error && syncErr.message === 'CANCELLED')) {
              syncWarning = ' (همگام‌سازی هزینه با درمان انجام نشد)';
            }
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

      saveActiveClinicalContext({
        patientId: resolvedPatientId,
        patientName: resolvedPatientName,
        toothPalmer: labTooth,
        doctorName: labDoctor,
        treatmentId: labLinkedTreatmentId || undefined,
        requiresLab: true,
        labWorkType: resolvedWorkType,
        labType,
        labCost,
        labOrderId: saved.id,
        dateKey: sendDate || today,
      });

      labTrust.markCommitted(false);
      triggerHaptic('success');
      setLabSheetOpen(false);
      setEditingLabOrderId(undefined);
      setLabFormStep(1);
      setLabNotes('');
      setFeedback(
        (editingLabOrderId
          ? `سفارش لابراتوار ${saved.patientName} با تأیید دو مرحله‌ای ویرایش شد.`
          : willSendSms
          ? `سفارش ${saved.patientName} (${trackCode}) ثبت شد و پیامک پیک لابراتوار آماده ارسال است.`
          : `سفارش لابراتوار ${saved.patientName} (${trackCode}) با تأیید دو مرحله‌ای ثبت شد.`) +
          syncWarning
      );
    } catch (err) {
      const mapped = labTrust.markError(err, 'ثبت سفارش لابراتوار تکمیل نشد. لطفاً دوباره تلاش کنید.');
      if (mapped.state !== 'CANCELLED') {
        setLabFormError(mapped.message);
        setErrorFeedback(mapped.message);
      }
    } finally {
      labOrderSaveLockRef.current = false;
      setIsSavingLabOrder(false);
    }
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
    if (!stageMoveModal || !stageMoveModal.step1Confirmed || stageMoveLockRef.current) return;
    if (
      stageMoveModal.sendCourierSms &&
      stageMoveModal.courierPhone.trim() &&
      !isValidLandlineOrMobile(stageMoveModal.courierPhone)
    ) {
      setErrorFeedback('شماره تماس پیک معتبر نیست (موبایل یا تلفن ثابت معتبر وارد کنید).');
      return;
    }
    stageMoveLockRef.current = true;
    try {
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
        : `${updated.patientName}: مرحله «${targetStep.label}» با تأیید دو مرحله‌ای ثبت شد.`
    );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('تغییر مرحله سفارش لابراتوار تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      stageMoveLockRef.current = false;
    }
  };

  const handleConfirmRemake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remakeOrder || remakeLockRef.current) return;
    if (remakeNewDueDate && !isValidJalaliDateOrder(today, remakeNewDueDate)) {
      setErrorFeedback('تاریخ تحویل جدید برگشت اصلاح نمی‌تواند قبل از امروز باشد.');
      return;
    }
    if (!remakeStep1Done) {
      triggerHaptic('selection');
      setRemakeStep1Done(true);
      return;
    }
    remakeLockRef.current = true;
    try {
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
      `سفارش ${remakeOrder.patientName} با تأیید دو مرحله‌ای جهت اصلاح به ${remakeOrder.labName} برگشت داده شد.`
    );
    setRemakeOrder(null);
    setRemakeCustomNote('');
    setRemakeStep1Done(false);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت برگشت اصلاح سفارش تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      remakeLockRef.current = false;
    }
  };

  const handleSettleLabOrder = async (order: LabOrder) => {
    if (order.paymentStatus === 'paid') return;
    triggerHaptic('selection');
    setLabSettleMethod('transfer');
    setLabSettleDateKey(today);
    setLabSettleBankAccountId('');
    setLabSettleNote('');
    setLabSettleTarget({ mode: 'single', order });
  };

  const handleSettleAllForLabPartner = async (labName: string, unpaidOrders: LabOrder[]) => {
    if (unpaidOrders.length === 0) return;
    triggerHaptic('selection');
    setLabSettleMethod('transfer');
    setLabSettleDateKey(today);
    setLabSettleBankAccountId('');
    setLabSettleNote('');
    setLabSettleTarget({ mode: 'partner', labName, unpaidOrders });
  };

  const handleConfirmLabSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labSettleTarget || labSettleBusy || labSettleLockRef.current) return;
    labSettleLockRef.current = true;
    setLabSettleBusy(true);
    const chosenDate = labSettleDateKey || today;
    const bankAccounts = reminderPrefs.bankAccounts ?? [];
    const chosenAcc = bankAccounts.find((a) => a.id === labSettleBankAccountId);

    try {
      if (labSettleTarget.mode === 'single') {
        const order = labSettleTarget.order;
        if (order.paymentStatus === 'paid') {
          setErrorFeedback('این سفارش لابراتوار قبلاً تسویه شده است.');
          return;
        }
        let finId = order.linkedFinancialId;
        if (!finId && order.cost > 0 && canManageFinance) {
          const createdFin = await upsertFinancial({
            patientId: order.patientId,
            patientName: `لابراتوار ${order.labName}`,
            vendorName: order.labName,
            linkedLabOrderId: order.id,
            doctorName: order.doctorName,
            toothPalmer: order.toothPalmer,
            kind: 'expense',
            subType: 'lab_payment',
            expenseCategory: 'lab',
            title: `تسویه لابراتوار (${order.workType} · ${order.patientName})`,
            amount: order.cost,
            issueDateKey: chosenDate,
            dueDateKey: chosenDate,
            status: 'paid',
            paymentMethod: labSettleMethod,
            bankAccountId: chosenAcc?.id,
            bankAccountName: chosenAcc?.label,
            bankName: chosenAcc?.bankName || '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes:
              labSettleNote.trim() ||
              `تسویه سفارش لابراتوار ${order.labName} برای بیمار ${order.patientName}`,
          });
          finId = createdFin.id;
        }
        await upsertLabOrder(
          {
            ...order,
            paymentStatus: 'paid',
            paidDateKey: chosenDate,
            linkedFinancialId: finId,
          },
          { skipConfirmation: true }
        );
        triggerHaptic('success');
        setFeedback(
          `هزینه لابراتوار ${order.patientName} (${formatToman(order.cost)}) در تاریخ ${formatJalaliDisplay(chosenDate)} تسویه و ثبت شد.`
        );
      } else {
        const { labName, unpaidOrders } = labSettleTarget;
        const totalAmount = unpaidOrders.reduce((s, o) => s + o.cost, 0);
        let finId: string | undefined;
        if (totalAmount > 0 && canManageFinance) {
          const createdFin = await upsertFinancial({
            patientId: '',
            patientName: `لابراتوار ${labName}`,
            vendorName: labName,
            linkedLabOrderId: unpaidOrders.map((o) => o.id).join(','),
            doctorName: defaultDoctorNameForStaff,
            toothPalmer: 'مطب',
            kind: 'expense',
            subType: 'lab_payment',
            expenseCategory: 'lab',
            title: `تسویه جمعی لابراتوار ${labName} (${toPersianDigits(unpaidOrders.length)} کار)`,
            amount: totalAmount,
            issueDateKey: chosenDate,
            dueDateKey: chosenDate,
            status: 'paid',
            paymentMethod: labSettleMethod,
            bankAccountId: chosenAcc?.id,
            bankAccountName: chosenAcc?.label,
            bankName: chosenAcc?.bankName || '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes:
              labSettleNote.trim() ||
              unpaidOrders.map((o) => `${o.patientName}: ${o.workType}`).join('، '),
          });
          finId = createdFin.id;
        }
        for (const o of unpaidOrders) {
          await upsertLabOrder(
            {
              ...o,
              paymentStatus: 'paid',
              paidDateKey: chosenDate,
              linkedFinancialId: finId ?? o.linkedFinancialId,
            },
            { skipConfirmation: true }
          );
        }
        triggerHaptic('success');
        setFeedback(
          `حساب لابراتوار «${labName}» (${formatToman(totalAmount)}) در تاریخ ${formatJalaliDisplay(chosenDate)} کامل تسویه شد.`
        );
      }
      setLabSettleTarget(null);
      setLabSettleNote('');
      setLabSettleBankAccountId('');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت پرداخت لابراتوار تکمیل نشد.');
      }
    } finally {
      labSettleLockRef.current = false;
      setLabSettleBusy(false);
    }
  };

  const handleToggleLabActive = async (lb: LabCatalogItem) => {
    if (!canManageLab || !canEditExistingRecords) return;
    try {
      const nextActive = lb.active === false;
      const next = labs.map((x) => (x.id === lb.id ? { ...x, active: nextActive } : x));
      await updateClinicCatalogs({ labs: next });
      triggerHaptic('selection');
      setFeedback(
        nextActive
          ? `لابراتوار «${lb.name}» مجدداً فعال شد.`
          : `لابراتوار «${lb.name}» غیرفعال شد (سوابق و حسابداری حفظ می‌ماند).`
      );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('تغییر وضعیت فعال بودن لابراتوار انجام نشد.');
      }
    }
  };

  const handleSaveLabDirectory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (labDirSaveLockRef.current) return;
    const trimmedName = newLabName.trim();
    if (!trimmedName) {
      setErrorFeedback('وارد کردن نام لابراتوار الزامی است.');
      return;
    }
    const dupLab = labs.find(
      (x) =>
        x.id !== editingLabCatId &&
        x.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (dupLab) {
      setErrorFeedback(`لابراتوار «${trimmedName}» قبلاً در لیست ثبت شده است.`);
      return;
    }
    if (newLabPhone.trim() && !isValidLandlineOrMobile(newLabPhone)) {
      setErrorFeedback('شماره تلفن لابراتوار معتبر نیست (شماره موبایل یا ثابت با پیش‌شماره).');
      return;
    }
    if (newLabCourierPhone.trim() && !isValidLandlineOrMobile(newLabCourierPhone)) {
      setErrorFeedback('شماره موبایل پیک معتبر نیست.');
      return;
    }
    labDirSaveLockRef.current = true;
    try {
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
          id: securePrefixedId('lab', 8),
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
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ذخیره مشخصات لابراتوار تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      labDirSaveLockRef.current = false;
    }
  };

  const handleAddExtraImplantUnit = () => {
    const matchedPreset = allImplantBrandPresets.find((b) => b.brand === resolvedImpBrand);
    const unitId = securePrefixedId('exu', 8);
    const unitFixtureCost = matchedPreset?.defaultFixtureOwnerCost ?? (impFixtureOwnerCost > 0 ? impFixtureOwnerCost : 0);
    const unitSurgeryFee = matchedPreset?.defaultSurgeryPatientFee ?? 0;
    const prevUnitCount = 1 + impExtraUnits.length;
    const newUnit: ImplantExtraUnit = {
      id: unitId,
      toothPalmer: impExtraToothDraft || 'UR 5',
      brand: resolvedImpBrand || matchedPreset?.brand || '',
      implantSize: impSize || matchedPreset?.defaultSize || '4.0 × 10 mm',
      fixtureBarcode: matchedPreset?.defaultBarcode || impFixtureBarcode,
      fixtureRefCode: matchedPreset?.defaultRefCode || impFixtureRef,
      fixtureLotNumber: matchedPreset?.defaultLotNumber || impFixtureLot,
      fixtureOwnerCost: unitFixtureCost,
      surgeryFee: unitSurgeryFee,
    };
    const nextExtra = [...impExtraUnits, newUnit];
    setImpExtraUnits(nextExtra);

    // Always bundle into one consolidated multi-unit case with exact per-tooth package row
    const srgRow: ImplantSurgeryItem = {
      id: `srg-${unitId}`,
      presetId: 'adj-fixture-surgery',
      category: 'fixture_surgery',
      title: `پکیج کامل دندان ${formatPalmerUnicode(newUnit.toothPalmer)} (${resolvedImpBrand || 'ایمپلنت'}) — فیکسچر + هیلینگ + اباتمنت`,
      brandOrSpec: `${newUnit.implantSize} — فقط فیکسچر با مطب`,
      quantity: 1,
      unit: 'واحد',
      patientFee: unitSurgeryFee,
      originalFee: unitSurgeryFee,
      discountAmount: 0,
      materialOwnerCost: unitFixtureCost,
      labCost: 0,
      doctorName: impStageDoctors.surgery || impDoctor,
      dateKey: surgeryDate || today,
      stageTag: 'surgery',
      done: impStage !== 'planned',
    };
    const nextItems = scaleCrownItemsForUnitCount(
      [...impSurgeryItems, srgRow],
      prevUnitCount,
      1 + nextExtra.length
    );
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
    triggerHaptic('selection');
  };

  const handleRemoveExtraImplantUnit = (unitId: string) => {
    const prevUnitCount = 1 + impExtraUnits.length;
    const nextExtra = impExtraUnits.filter((u) => u.id !== unitId);
    setImpExtraUnits(nextExtra);
    const nextItems = scaleCrownItemsForUnitCount(
      impSurgeryItems.filter((it) => it.id !== `srg-${unitId}`),
      prevUnitCount,
      1 + nextExtra.length
    );
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
  };

  const handleUpdateExtraImplantUnit = (unitId: string, patch: Partial<ImplantExtraUnit>) => {
    setImpExtraUnits((prev) =>
      prev.map((u) => {
        if (u.id !== unitId) return u;
        const merged: ImplantExtraUnit = { ...u, ...patch };
        return merged;
      })
    );
    const targetUnit = impExtraUnits.find((u) => u.id === unitId);
    if (!targetUnit) return;
    const mergedUnit: ImplantExtraUnit = { ...targetUnit, ...patch };
    const unitBrand = mergedUnit.brand || resolvedImpBrand || 'ایمپلنت';
    const nextItems = impSurgeryItems.map((it) => {
      if (it.id !== `srg-${unitId}`) return it;
      const updatedFee =
        typeof mergedUnit.surgeryFee === 'number' ? Math.max(0, Math.round(mergedUnit.surgeryFee)) : it.patientFee;
      return {
        ...it,
        title: `پکیج کامل دندان ${formatPalmerUnicode(mergedUnit.toothPalmer)} (${unitBrand}) — فیکسچر + هیلینگ + اباتمنت`,
        brandOrSpec: `${mergedUnit.implantSize || 'استاندارد'} — فقط فیکسچر با مطب`,
        brandOrDetail: `${mergedUnit.implantSize || 'استاندارد'} — فقط فیکسچر با مطب`,
        patientFee: updatedFee,
        ...(typeof mergedUnit.surgeryFee === 'number'
          ? { originalFee: updatedFee, discountAmount: 0 }
          : {}),
        materialOwnerCost:
          typeof mergedUnit.fixtureOwnerCost === 'number'
            ? Math.max(0, Math.round(mergedUnit.fixtureOwnerCost))
            : it.materialOwnerCost,
      };
    });
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
  };

  const handleToggleImplantTooth = (palmerCode: string) => {
    const clean = palmerCode.trim().toUpperCase();
    if (!clean) return;
    const primaryClean = impTooth.trim().toUpperCase();

    // If no primary tooth yet, set it as primary
    if (!primaryClean) {
      setImpTooth(clean);
      return;
    }

    // If clicking the primary tooth: promote first extra tooth to primary (or clear if none)
    if (primaryClean === clean) {
      if (impExtraUnits.length > 0) {
        const prevUnitCount = 1 + impExtraUnits.length;
        const [firstExtra, ...rest] = impExtraUnits;
        setImpTooth(firstExtra.toothPalmer);
        setImpExtraUnits(rest);
        const nextItems = scaleCrownItemsForUnitCount(
          impSurgeryItems.filter((it) => it.id !== `srg-${firstExtra.id}`),
          prevUnitCount,
          1 + rest.length
        );
        setImpSurgeryItems(nextItems);
        recalcImplantFormTotals(nextItems);
      } else {
        setImpTooth('');
      }
      return;
    }

    // If already in extraUnits, remove it and its linked fixture row
    const existingExtra = impExtraUnits.find(
      (u) => u.toothPalmer.trim().toUpperCase() === clean
    );
    if (existingExtra) {
      handleRemoveExtraImplantUnit(existingExtra.id);
      return;
    }

    // Otherwise add as simultaneous implant tooth unit + fixture row inside one consolidated case
    const matchedPreset = allImplantBrandPresets.find((b) => b.brand === resolvedImpBrand);
    const unitId = securePrefixedId('exu', 8);
    const unitFixtureCost = matchedPreset?.defaultFixtureOwnerCost ?? (impFixtureOwnerCost > 0 ? impFixtureOwnerCost : 0);
    const unitSurgeryFee = matchedPreset?.defaultSurgeryPatientFee ?? 0;
    const prevUnitCount = 1 + impExtraUnits.length;
    const newUnit: ImplantExtraUnit = {
      id: unitId,
      toothPalmer: clean,
      brand: resolvedImpBrand || matchedPreset?.brand || '',
      implantSize: impSize || matchedPreset?.defaultSize || '4.0 × 10 mm',
      fixtureBarcode: matchedPreset?.defaultBarcode || impFixtureBarcode,
      fixtureRefCode: matchedPreset?.defaultRefCode || impFixtureRef,
      fixtureLotNumber: matchedPreset?.defaultLotNumber || impFixtureLot,
      fixtureOwnerCost: unitFixtureCost,
      surgeryFee: unitSurgeryFee,
    };
    const nextExtra = [...impExtraUnits, newUnit];
    setImpExtraUnits(nextExtra);

    const srgRow: ImplantSurgeryItem = {
      id: `srg-${unitId}`,
      presetId: 'adj-fixture-surgery',
      category: 'fixture_surgery',
      title: `پکیج کامل دندان ${formatPalmerUnicode(clean)} (${resolvedImpBrand || 'ایمپلنت'}) — فیکسچر + هیلینگ + اباتمنت`,
      brandOrSpec: `${newUnit.implantSize} — فقط فیکسچر با مطب`,
      quantity: 1,
      unit: 'واحد',
      patientFee: unitSurgeryFee,
      originalFee: unitSurgeryFee,
      discountAmount: 0,
      materialOwnerCost: unitFixtureCost,
      labCost: 0,
      doctorName: impStageDoctors.surgery || impDoctor || defaultDoctorNameForStaff,
      dateKey: surgeryDate || today,
      stageTag: 'surgery',
      stage: 'surgery',
      done: impStage !== 'planned',
    };
    const nextItems = scaleCrownItemsForUnitCount(
      [...impSurgeryItems, srgRow],
      prevUnitCount,
      1 + nextExtra.length
    );
    setImpSurgeryItems(nextItems);
    recalcImplantFormTotals(nextItems);
  };

  const handleSyncImplantToLabOrder = async (im: ImplantCase) => {
    if ((!canManageLab && !canManageImplant) || syncLabLockRef.current) return;
    const items = ensureImplantSurgeryItems(im);
    const pricingBreakdown = computeImplantPricingBreakdown(items);
    const prosthoRow = items.find(
      (it) => it.category === 'prosthetic_stage' || it.category === 'prosthetic_crown'
    );
    const prosthoDoc =
      prosthoRow?.doctorName ||
      im.stageDoctors?.impression ||
      im.stageDoctors?.lab ||
      im.doctorName;
    const labSettlementCost =
      pricingBreakdown.crownLabCost ||
      im.labCost ||
      getDefaultCrownLabCostFromCatalog(implantAdjunctOverrides);
    const patientCrownCharge = pricingBreakdown.crownFee || 0;
    const targetLabName = (im.labName || activeLabs[0]?.name || '').trim();
    if (!targetLabName) {
      setErrorFeedback('ابتدا حداقل یک لابراتوار فعال در بخش لابراتوار ثبت یا انتخاب کنید.');
      return;
    }
    const existingLabOrder = im.linkedLabOrderId
      ? labOrders.find((l) => l.id === im.linkedLabOrderId)
      : labOrders.find(
          (l) => l.patientId === im.patientId && l.toothPalmer === im.toothPalmer
        );

    const impTechLabel =
      IMPLANT_IMPRESSION_TECHNIQUES.find((t) => t.id === (im.impressionTechnique || 'open_tray'))
        ?.shortLabel || 'تری باز (Open Tray)';
    const retentionLabel =
      im.crownRetentionType === 'cement_retained' ? 'سمان‌شونده' : 'پیچ‌شونده';
    const unitCount = 1 + (im.extraUnits?.length || 0);
    const toothDisplay =
      im.extraUnits && im.extraUnits.length > 0
        ? [im.toothPalmer, ...im.extraUnits.map((u) => u.toothPalmer)].join(' + ')
        : im.toothPalmer;

    syncLabLockRef.current = true;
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
      setErrorFeedback('ارسال روکش ایمپلنت به لابراتوار تکمیل نشد.');
    } finally {
      syncLabLockRef.current = false;
    }
  };

  const openImplantPassportSlip = (im: ImplantCase) => {
    const pat = patients.find((p) => p.id === im.patientId);
    const econ = computeImplantCaseEconomics(im, doctorShareRules);
    const presetMeta = allImplantBrandPresets.find((b) => b.brand === im.brand);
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

  const handleSaveImplant = async (
    e: React.FormEvent,
    options?: { allowPartial?: boolean }
  ) => {
    e.preventDefault();
    if (implantSaveLockRef.current) return;
    const allowPartial = Boolean(options?.allowPartial);
    const p =
      patients.find((x) => x.id === impPatientId) ??
      impRemotePatients.find((x) => x.id === impPatientId) ??
      (impPatientSnapshot && impPatientSnapshot.id === impPatientId ? impPatientSnapshot : undefined);
    const effectiveBrand =
      resolvedImpBrand.trim() || (allowPartial ? 'برند در انتظار انتخاب' : '');
    const effectiveDoctor =
      impDoctor.trim() ||
      (allowPartial ? defaultDoctorNameForStaff || doctors[0]?.name || 'دکتر مهدی امیری' : '');
    const effectiveSurgeryDate = surgeryDate || (allowPartial ? today : '');
    const effectiveStage = resolveEffectiveSaveStage({
      selectedStage: impStage,
      isEditing: Boolean(editingImplantId),
      allowPartial,
    });

    if (!p || !impTooth.trim() || !effectiveBrand || !effectiveDoctor || !effectiveSurgeryDate) {
      setErrorFeedback('لطفاً تمام موارد الزامی ایمپلنت (بیمار، دندان پالمر، برند، پزشک و تاریخ جراحی) را تکمیل کنید.');
      return;
    }
    if (
      !allowPartial &&
      ((healingDate && !isValidJalaliDateOrder(effectiveSurgeryDate, healingDate)) ||
        (impressionDate && !isValidJalaliDateOrder(effectiveSurgeryDate, impressionDate)) ||
        (deliveryDate && !isValidJalaliDateOrder(effectiveSurgeryDate, deliveryDate)) ||
        (healingDate && impressionDate && !isValidJalaliDateOrder(healingDate, impressionDate)) ||
        (impressionDate && deliveryDate && !isValidJalaliDateOrder(impressionDate, deliveryDate)))
    ) {
      setErrorFeedback('ترتیب تاریخ مراحل ایمپلنت (جراحی، هیلینگ، قالب‌گیری، تحویل روکش) نامعتبر است.');
      return;
    }

    // Enforce: ONLY the fixture_surgery row has materialOwnerCost ("فقط فیکسچر با من یعنی مطب است")
    // Also clamp negative fees and discounts exceeding originalFee, and zero replacement fixture cost under warranty.
    const normalizedItems = impSurgeryItems.map((it) => {
      const rawFee = Math.max(0, Math.round(Number(it.patientFee || 0)));
      const rawDisc = Math.max(0, Math.round(Number(it.discountAmount || 0)));
      const rawOrig =
        typeof it.originalFee === 'number' && Number.isFinite(it.originalFee)
          ? Math.max(0, Math.round(it.originalFee))
          : rawFee + rawDisc;
      const clampedDisc = Math.min(rawDisc, rawOrig);
      const finalFee = clampedDisc > 0 ? Math.max(0, rawOrig - clampedDisc) : rawFee;
      const finalOrig = clampedDisc > 0 ? rawOrig : Math.max(rawOrig, rawFee);

      return it.category === 'fixture_surgery'
        ? {
            ...it,
            patientFee: finalFee,
            originalFee: finalOrig,
            discountAmount: clampedDisc,
            materialOwnerCost:
              impWarrantyStatus === 'reimplanted_warranty'
                ? 0
                : Math.max(0, Math.round(Number(it.materialOwnerCost || 0))),
            labCost: Math.max(0, Math.round(Number(it.labCost || 0))),
          }
        : {
            ...it,
            patientFee: finalFee,
            originalFee: finalOrig,
            discountAmount: clampedDisc,
            materialOwnerCost: 0,
            labCost: Math.max(0, Math.round(Number(it.labCost || 0))),
          };
    });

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

    if (!allowPartial) {
      const bd = computeImplantPricingBreakdown(normalizedItems);
      const effectivePkgFee = normalizedItems.length > 0 ? bd.packageBaseFee : impTotalCost;
      const validation = validateImplantDraft({
        hasPatient: Boolean(p),
        toothPalmer: impTooth,
        brand: effectiveBrand,
        doctorName: effectiveDoctor,
        surgeryDateKey: effectiveSurgeryDate,
        stage: effectiveStage,
        packageBaseFee: effectivePkgFee,
        fixtureOwnerCost: finalFixtureCost,
        crownFee: bd.crownFee,
        warrantyStatus: impWarrantyStatus,
      });
      if (!validation.valid) {
        const msg = `برای جلوگیری از ثبت اشتباه، تکمیل این موارد اجباری است: ${validation.missingLabels.join('، ')}`;
        impTrust.markValidationError(msg);
        setImplantSubSheet('pricing');
        setErrorFeedback(msg);
        return;
      }
    }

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
    implantSaveLockRef.current = true;
    impTrust.markSubmitting();
    try {
      savedMainImplant = await upsertImplant({
      id: editingImplantId,
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: impTooth,
      doctorName: effectiveDoctor,
      brand: effectiveBrand,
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
      surgeryDateKey: effectiveSurgeryDate,
      healingDateKey: healingDate,
      impressionDateKey: impressionDate,
      labOrderDateKey: labOrderDate,
      deliveryDateKey: deliveryDate,
      stage: effectiveStage,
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
      extraUnits: impExtraUnits.length > 0 ? impExtraUnits : undefined,
      warrantyStatus: impWarrantyStatus,
      failureReason: impWarrantyStatus !== 'active' ? impFailureReason.trim() || undefined : undefined,
      replacedFixtureBarcode:
        impWarrantyStatus !== 'active' ? impReplacedBarcode.trim() || undefined : undefined,
      replacedFixtureLot:
        impWarrantyStatus !== 'active' ? impReplacedLot.trim() || undefined : undefined,
      reimplantDateKey:
        impWarrantyStatus === 'reimplanted_warranty' ? impReimplantDate || today : undefined,
      preOpChecklist: impPreOpChecklist,
      consolidatedSessionBilling: true,
      crownPricedSeparately: true,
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
        const matchedPreset = allImplantBrandPresets.find((b) => b.brand === resolvedImpBrand.trim());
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

    // Consolidated single-session billing enforced: multi-tooth sessions never split into separate financial implant cases.

      if (!editingImplantId) {
        clearWorkflowDraft(IMPLANT_DRAFT_STORAGE_KEY);
      }
      impTrust.markCommitted(false);
      setImpDraftRestored(false);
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
      const mapped = impTrust.markError(err, 'ذخیره پرونده ایمپلنت تکمیل نشد.');
      if (mapped.state === 'CANCELLED') return;
      setErrorFeedback(mapped.message);
    } finally {
      implantSaveLockRef.current = false;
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
        <div className="flex items-center gap-1.5 shrink-0">
          {((mode === 'lab' &&
            activeChip !== 'doctor_lab' &&
            activeChip !== 'accounting' &&
            activeChip !== 'labs_dir' &&
            activeChip !== 'settings') ||
            (mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule'))) && (
            <ViewModeToggle mode={listViewMode} onChange={setListViewMode} />
          )}
          {canManageCurrent && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                if (mode === 'lab') openNewLabOrderSheet();
                else openNewImplantSheet();
              }}
              className="w-9 h-9 rounded-full text-white flex items-center justify-center shadow-sm active:scale-95 transition"
              style={{ backgroundColor: theme.primaryHex }}
              aria-label={mode === 'lab' ? 'کار لابراتوار جدید' : 'ایمپلنت جدید'}
            >
              <Plus className="w-5 h-5" />
            </button>
          )}
        </div>
      }
    >
      {feedback && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`mb-2.5 rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
            feedbackTone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline shrink-0">
            بستن
          </button>
        </div>
      )}

      {/* ==================== COURIER SMS DISPATCH BANNER (AUTO-READY ON SEND / REMAKE) ==================== */}
      {mode === 'lab' && courierSmsBanner && (
        <div className="mb-3 rounded-[20px] bg-gradient-to-l from-amber-50 via-white to-pink-50 dark:from-amber-950/50 dark:via-slate-900 dark:to-pink-950/40 border border-amber-300/90 dark:border-amber-700/70 p-3 shadow-sm space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 dark:text-slate-100 leading-tight">
                  پیامک فراخوان پیک لابراتوار آماده ارسال و در تاریخچه ثبت شد
                </p>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {courierSmsBanner.courierName} · {courierSmsBanner.labName}
                  {courierSmsBanner.phone ? ` · ${toPersianDigits(courierSmsBanner.phone)}` : ' · شماره پیک ثبت نشده'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCourierSmsBanner(null)}
              className="text-[11px] font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            >
              بستن
            </button>
          </div>

          <pre className="rounded-xl bg-white/90 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-700 p-2 text-[11px] font-bold text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
            {courierSmsBanner.text}
          </pre>

          <div className="flex flex-wrap items-center gap-1.5">
            {courierSmsBanner.phone && (
              <a
                href={buildNativeSmsHref(courierSmsBanner.phone, courierSmsBanner.text)}
                className="min-h-[38px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1.5 shadow-xs transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>ارسال مستقیم با پیامک گوشی</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                void copyTextSafely(courierSmsBanner.text).then((ok) => {
                  if (ok) {
                    setCourierSmsBanner((prev) => (prev ? { ...prev, copied: true } : null));
                    triggerHaptic('selection');
                  } else {
                    setErrorFeedback('کپی خودکار انجام نشد؛ لطفاً متن پیامک را دستی انتخاب و کپی کنید.');
                  }
                });
              }}
              className="min-h-[38px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-[11px] font-black flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{courierSmsBanner.copied ? 'کپی شد ✓' : 'کپی متن پیامک'}</span>
            </button>
            {courierSmsBanner.phone && (
              <a
                href={buildTelHref(courierSmsBanner.phone)}
                className="min-h-[38px] px-2.5 py-2 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-400/30 text-[11px] font-black flex items-center gap-1"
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
          <div className="mb-2.5">
            <WorkflowProgressionRail
              workflowId="lab"
              compact
              stepCounts={{
                impression: labOrders.filter((x) => x.stage === 'impression').length,
                sent: labOrders.filter((x) => x.stage === 'sent').length,
                try_in: labOrders.filter((x) => x.stage === 'try_in').length,
                received: labOrders.filter((x) => x.stage === 'received').length,
                delivered: labOrders.filter((x) => x.stage === 'delivered').length,
              }}
              nextActionHint="روی هر سفارش لابراتوار بزنید و دکمه «مرحله بعد» را کلیک کنید تا با تأیید دو مرحله‌ای جلو برود."
            />
          </div>
        )}
      {mode === 'lab' &&
        activeChip !== 'doctor_lab' &&
        activeChip !== 'accounting' &&
        activeChip !== 'labs_dir' &&
        activeChip !== 'settings' && (
          listViewMode === 'monthly' && filteredLabs.length > 0 ? (
            <div className="space-y-2">
              {groupItemsByJalaliMonth(
                filteredLabs,
                (l) => l.dueDateKey || l.sendDateKey,
                (l) => l.cost || 0
              ).map((group) => {
                const gKey = `lab-${group.ymKey}`;
                const collapsed = Boolean(collapsedMonths[gKey]);
                return (
                  <div key={gKey} className="space-y-1.5">
                    <MonthlyGroupHeader
                      label={group.label}
                      count={group.items.length}
                      countUnit="سفارش"
                      totalAmount={group.totalAmount}
                      showTotal={group.totalAmount > 0}
                      totalTone="rose"
                      collapsed={collapsed}
                      onToggle={() =>
                        setCollapsedMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                      }
                    />
                    {!collapsed && (
                      <div className="space-y-1.5">
                        {group.items.map((l) => {
                          const isOver = isLabOrderOverdue(l);
                          const stMeta = LAB_STEPS.find((s) => s.id === l.stage) ?? LAB_STEPS[1];
                          const tone = isOver
                            ? 'rose'
                            : l.stage === 'delivered'
                            ? 'emerald'
                            : 'violet';
                          return (
                            <MonthlyCompactRow
                              key={l.id}
                              tone={tone}
                              title={`${l.patientName} · ${l.workType}`}
                              subtitle={`${l.labName} · ${l.toothPalmer || '—'} · تحویل ${formatJalaliDisplay(l.dueDateKey)}`}
                              metric={l.cost ? shortToman(l.cost) : '—'}
                              metricTone={l.paymentStatus === 'paid' ? 'emerald' : 'rose'}
                              badgeText={isOver ? 'تأخیردار' : stMeta.label}
                              badgeTone={tone}
                              onClick={() => openEditLabOrderSheet(l)}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
          <PaginatedCardList
            desktopCols={2}
            items={filteredLabs}
            pageSize={30}
            emptyState={
              <div
                className={`rounded-[24px] border p-6 text-center space-y-3 shadow-[0_3px_14px_rgba(15,23,42,0.04)] ${
                  activeChip === 'overdue'
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200/80 dark:border-emerald-500/30'
                    : 'bg-white/95 dark:bg-slate-900/95 border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                    activeChip === 'overdue'
                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-pink-50 dark:bg-pink-500/20 text-pink-600 dark:text-pink-300'
                  }`}
                >
                  {activeChip === 'overdue' ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <FlaskConical className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {activeChip === 'overdue'
                      ? 'هیچ کار لابراتوار تأخیرداری وجود ندارد'
                      : searchQuery.trim()
                      ? 'سفارشی با این جستجو یافت نشد'
                      : 'سفارش لابراتواری در این بخش ثبت نشده است'}
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {activeChip === 'overdue'
                      ? 'همه کارهای پروتز و لابراتوار مطابق زمان‌بندی در حال پیگیری هستند.'
                      : 'با ثبت سفارش، مراحل تحویل پیک، رنگ دندان و حساب لابراتوار یکپارچه مدیریت می‌شود.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {(activeChip !== 'all' || searchQuery.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChip('all');
                        setSearchQuery('');
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                    >
                      نمایش همه سفارش‌ها
                    </button>
                  )}
                  {canManageCurrent && (
                    <button
                      type="button"
                      onClick={openNewLabOrderSheet}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>سفارش لابراتوار جدید</span>
                    </button>
                  )}
                </div>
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
                <MinaCard
                  key={l.id}
                  moduleId="lab"
                  patientId={l.patientId}
                  patientName={l.patientName}
                  patientPhone={pat?.phone}
                  fileNumber={l.trackingCode || pat?.fileNumber}
                  recordTitle={`${l.workType}${l.unitCount && l.unitCount > 1 ? ` (${toPersianDigits(l.unitCount)} واحد)` : ''}${l.shade ? ` · ${l.shade}` : ''}`}
                  toothPalmer={l.toothPalmer}
                  statusLabel={curSubStep.shortLabel}
                  statusTone={
                    isOverdue
                      ? 'danger'
                      : l.stage === 'received' || l.stage === 'delivered'
                      ? 'success'
                      : 'info'
                  }
                  doctorName={l.doctorName}
                  dateLabel="تحویل"
                  dateText={formatJalaliDisplay(l.dueDateKey)}
                  amountLabel="هزینه لابراتوار"
                  amountText={shortToman(l.cost)}
                  amountTone={isPaid ? 'success' : 'warning'}
                  balanceLabel="تعرفه بیمار"
                  balanceText={
                    typeof l.patientCharge === 'number' && l.patientCharge > 0
                      ? shortToman(l.patientCharge)
                      : isPaid
                      ? 'تسویه'
                      : 'در انتظار'
                  }
                  balanceTone={isPaid ? 'success' : 'neutral'}
                  accentHex="#EC4899"
                  smsContextHint="lab"
                  onOpenSmartSms={(target) =>
                    setSmsTarget({
                      ...target,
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
                    })
                  }
                  collapsible
                  expanded={isOpen}
                  onToggleExpand={() => setExpanded((p) => ({ ...p, [l.id]: !isOpen }))}
                >
                  {/* EXPANDED CLINIC DRAWER: Real Smart Pipeline (2-Step Protected), Metadata, Courier SMS, History */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span>{l.labName || 'لابراتوار نامشخص'}</span>
                      <span className="inline-flex items-center gap-1 dir-ltr">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: shadeHex }}
                        />
                        <span>{l.shade || '—'}</span>
                      </span>
                    </div>
                      {/* Interactive Real Prosthetic Clinical Timeline (Every click opens 2-step anti-error sheet!) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-black text-slate-500 dark:text-slate-400">
                          <span>{pipe.title}</span>
                          <span className="text-pink-600 dark:text-pink-300 inline-flex items-center gap-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            تأیید دو مرحله‌ای فعال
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
                                className={`min-h-[40px] py-1.5 px-1 rounded-xl text-[11px] font-black text-center transition flex flex-col items-center justify-center gap-0.5 ${
                                  isCurrent
                                    ? 'bg-pink-600 text-white shadow-sm ring-2 ring-pink-200 dark:ring-pink-400/40'
                                    : isDone
                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-400/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                                    : 'bg-white dark:bg-slate-800/80 text-slate-500 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-pink-300 dark:hover:border-pink-400/50 hover:text-pink-700 dark:hover:text-pink-300'
                                }`}
                              >
                                <span className="tabular-nums text-[11px] opacity-80">
                                  {isDone ? '✓' : toPersianDigits(idx + 1)}
                                </span>
                                <span className="leading-tight">{st.shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Vertical Colored Prices & Metadata */}
                      <div className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-2.5 space-y-1 text-[11px] font-bold tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-slate-400">هزینه لابراتوار</span>
                          <span className="font-black text-pink-600 dark:text-pink-300">
                            {shortToman(l.cost)} · {isPaid ? 'تسویه' : 'باز'}
                          </span>
                        </div>
                        {l.patientCharge ? (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 dark:text-slate-400">تعرفه بیمار</span>
                            <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(l.patientCharge)}</span>
                          </div>
                        ) : null}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-slate-500 dark:text-slate-400">رنگ و جنس</span>
                          <span className="font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                            <span>{l.material || '—'}</span>
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-600 inline-block"
                              style={{ backgroundColor: shadeHex }}
                            />
                            <span className="dir-ltr">{l.shade}</span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-slate-400">ارسال · پزشک</span>
                          <span className="font-black text-slate-700 dark:text-slate-200">
                            {formatJalaliDisplay(l.sendDateKey)} · {l.doctorName}
                          </span>
                        </div>
                      </div>

                      {/* Round-Trip Stage & Remake History (With Staff + PIN + SMS Badges) */}
                      {l.stageHistory && l.stageHistory.length > 0 && (
                        <div className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 px-2.5 py-2 space-y-1">
                          <span className="block text-[11px] font-black text-slate-500 dark:text-slate-400">
                            تاریخچه مستند رفت و برگشت (تأییدشده)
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
                                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums ${
                                    h.isRemake
                                      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-400/30'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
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
                        <p className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-pre-line">
                          {l.notes}
                        </p>
                      )}

                      {/* Primary Clinic Action Buttons */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {nextSubStep && canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openStageMoveVerification(l, curSubIdx + 1)}
                            className="min-h-[38px] px-3 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-black flex items-center gap-1 shadow-xs transition"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>مرحله بعد: {nextSubStep.shortLabel}</span>
                          </button>
                        )}

                        {curSubIdx > 0 && canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openStageMoveVerification(l, curSubIdx - 1)}
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-black flex items-center gap-1 transition"
                            title="برگشت به مرحله قبلی لابراتوار"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                            <span>مرحله قبل</span>
                          </button>
                        )}

                        {canManageLab && (
                          <button
                            type="button"
                            onClick={() => void dispatchCourierSms(l)}
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-400/30 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-[11px] font-black flex items-center gap-1 transition"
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
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-400/30 hover:bg-orange-100 dark:hover:bg-orange-500/25 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>برگشت اصلاح</span>
                          </button>
                        )}

                        {!isPaid && l.cost > 0 && canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => void handleSettleLabOrder(l)}
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-400/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>تسویه لابراتوار</span>
                          </button>
                        )}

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
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-200 border border-sky-200/80 dark:border-sky-400/30 hover:bg-sky-100 dark:hover:bg-sky-500/25 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>نوبت تحویل</span>
                          </button>
                        )}

                        {labPartner?.phone && (
                          <a
                            href={buildTelHref(labPartner.phone)}
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-pink-50 dark:bg-pink-500/15 text-pink-700 dark:text-pink-200 border border-pink-200/80 dark:border-pink-400/30 hover:bg-pink-100 dark:hover:bg-pink-500/25 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>تماس لابراتوار</span>
                          </a>
                        )}

                        {canManageLab && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openEditLabOrderSheet(l)}
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-black flex items-center gap-1"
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
                                  label: 'رنگ و شفافیت',
                                  value: `${l.shade}${l.shadeSystem ? ` (${l.shadeSystem})` : ''}${l.translucency ? ` · ${l.translucency}` : ''}${l.gumShade ? ` · ${l.gumShade}` : ''}`,
                                },
                                { label: 'مرحله فعلی خط روند', value: curSubStep.label },
                                { label: 'تاریخ ارسال', value: formatJalaliDisplay(l.sendDateKey) },
                                { label: 'موعد تحویل', value: formatJalaliDisplay(l.dueDateKey) },
                                { label: 'هزینه ساخت لابراتوار', value: formatToman(l.cost) },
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
                          className="min-h-[38px] px-2.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700"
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
                          className="min-h-[38px] px-2.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200 text-[11px] font-black flex items-center gap-1 hover:bg-amber-100 dark:hover:bg-amber-500/25"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR پیک</span>
                        </button>

                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => {
                              if (deleteActionLockRef.current) return;
                              deleteActionLockRef.current = true;
                              void deleteLabOrder(l.id)
                                .catch((err) => {
                                  if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                    setErrorFeedback('حذف سفارش لابراتوار تکمیل نشد. لطفاً دوباره تلاش کنید.');
                                  }
                                })
                                .finally(() => {
                                  deleteActionLockRef.current = false;
                                });
                            }}
                            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200/80 dark:border-rose-400/30 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-[11px] font-black transition flex items-center gap-1"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Lock className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </div>
                </MinaCard>
              );
            }}
          />
          )
        )}

      {/* ==================== PER-DOCTOR LAB COST LEDGER & SHARE IMPACT (هزینه لب پزشکان و اثر روی سهم مالک) ==================== */}
      {mode === 'lab' && activeChip === 'doctor_lab' && (
        <DoctorLabLedgerTab
          perDoctorLabLedger={perDoctorLabLedger}
          expandedDoctorLab={expandedDoctorLab}
          setExpandedDoctorLab={setExpandedDoctorLab}
          today={today}
          onPrintSlip={setPrintSlip}
        />
      )}

      {/* ==================== LAB ACCOUNTING & PARTNER SETTLEMENT ==================== */}
      {mode === 'lab' && activeChip === 'accounting' && (
        <LabAccountingTab
          summary={labAccountingSummary}
          expandedLabLedger={expandedLabLedger}
          setExpandedLabLedger={setExpandedLabLedger}
          canManageLab={canManageLab}
          canEditExistingRecords={canEditExistingRecords}
          isAdminUser={isAdminUser}
          today={today}
          onPrintSlip={setPrintSlip}
          onSettleAllForLabPartner={handleSettleAllForLabPartner}
          onSettleLabOrder={handleSettleLabOrder}
          onEditLabOrder={openEditLabOrderSheet}
        />
      )}

      {/* ==================== LAB DIRECTORY (RENAME CASCADE + ACTIVE/INACTIVE + DEFAULT COURIER) ==================== */}
      {mode === 'lab' && activeChip === 'labs_dir' && (
        <LabDirectoryTab
          labs={labs}
          partners={labAccountingSummary.partners}
          canManageLab={canManageLab}
          canEditExistingRecords={canEditExistingRecords}
          isAdminUser={isAdminUser}
          editingLabCatId={editingLabCatId}
          newLabName={newLabName}
          newLabType={newLabType}
          newLabPhone={newLabPhone}
          newLabCourierName={newLabCourierName}
          newLabCourierPhone={newLabCourierPhone}
          newLabAddress={newLabAddress}
          newLabTurnaround={newLabTurnaround}
          setNewLabName={setNewLabName}
          setNewLabType={setNewLabType}
          setNewLabPhone={setNewLabPhone}
          setNewLabCourierName={setNewLabCourierName}
          setNewLabCourierPhone={setNewLabCourierPhone}
          setNewLabAddress={setNewLabAddress}
          setNewLabTurnaround={setNewLabTurnaround}
          onSubmit={handleSaveLabDirectory}
          onCancelEdit={() => {
            setEditingLabCatId(undefined);
            setNewLabName('');
            setNewLabPhone('');
            setNewLabAddress('');
            setNewLabTurnaround(5);
            setNewLabCourierName('');
            setNewLabCourierPhone('');
          }}
          onStartEdit={(lb) => {
            setEditingLabCatId(lb.id);
            setNewLabName(lb.name);
            setNewLabType(lb.type);
            setNewLabPhone(lb.phone || '');
            setNewLabAddress(lb.address || '');
            setNewLabTurnaround(lb.defaultTurnaroundDays || 5);
            setNewLabCourierName(lb.defaultCourierName || '');
            setNewLabCourierPhone(lb.defaultCourierPhone || '');
          }}
          onToggleLabActive={handleToggleLabActive}
          onDeleteLab={async (labId) => {
            await updateClinicCatalogs({ labs: labs.filter((x) => x.id !== labId) });
          }}
        />
      )}

      {/* ==================== IMPLANT CASES & SCHEDULE (CONNECTED TIMELINE + MULTI-DOCTOR + SESSION PAYMENTS + OWNER FIXTURE RULE) ==================== */}
      {mode === 'implant' && activeChip === 'schedule' && (
        <div className="mb-3 rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2 text-xs tabular-nums">
          <div className="flex items-center justify-between">
            <span className="font-bold text-rose-600 dark:text-rose-300">کشیدن بخیه</span>
            <span className="font-black text-rose-600 dark:text-rose-300">
              {toPersianDigits(
                implants.filter(
                  (i) => i.stage !== 'planned' && i.stage !== 'delivered' && !i.sutureRemoved
                ).length
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-600 dark:text-amber-300">فراخوان هیلینگ</span>
            <span className="font-black text-amber-600 dark:text-amber-300">
              {toPersianDigits(
                implants.filter(
                  (i) => i.stage === 'surgery' || i.stage === 'osseointegration' || i.stage === 'healing'
                ).length
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-indigo-600 dark:text-indigo-300">قالب و لابراتوار</span>
            <span className="font-black text-indigo-600 dark:text-indigo-300">
              {toPersianDigits(
                implants.filter((i) => i.stage === 'impression' || i.stage === 'lab').length
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-600 dark:text-emerald-300">تحویل‌شده</span>
            <span className="font-black text-emerald-600 dark:text-emerald-300">
              {toPersianDigits(implants.filter((i) => i.stage === 'delivered').length)}
            </span>
          </div>
        </div>
      )}
      {mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule') && (
        <div className="mb-2.5">
          <WorkflowProgressionRail
            workflowId="implant"
            compact
            stepCounts={{
              planned: implants.filter((i) => i.stage === 'planned').length,
              surgery: implants.filter((i) => i.stage === 'surgery').length,
              osseointegration: implants.filter((i) => i.stage === 'osseointegration').length,
              healing: implants.filter((i) => i.stage === 'healing').length,
              impression: implants.filter((i) => i.stage === 'impression').length,
              lab: implants.filter((i) => i.stage === 'lab').length,
              delivered: implants.filter((i) => i.stage === 'delivered').length,
            }}
            nextActionHint="روی هر پرونده ایمپلنت، دکمه «مرحله بعد» را بزنید تا از طرح و جراحی تا تحویل روکش بدون خطا پیش برود."
          />
        </div>
      )}
      {mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule') && (
        listViewMode === 'monthly' && filteredImplants.length > 0 ? (
          <div className="space-y-2">
            {groupItemsByJalaliMonth(
              filteredImplants,
              (im) => im.surgeryDateKey || im.deliveryDateKey,
              (im) => im.totalCost || 0
            ).map((group) => {
              const gKey = `imp-${group.ymKey}`;
              const collapsed = Boolean(collapsedMonths[gKey]);
              return (
                <div key={gKey} className="space-y-1.5">
                  <MonthlyGroupHeader
                    label={group.label}
                    count={group.items.length}
                    countUnit="پرونده"
                    totalAmount={group.totalAmount}
                    showTotal={group.totalAmount > 0}
                    totalTone="cyan"
                    collapsed={collapsed}
                    onToggle={() =>
                      setCollapsedMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                    }
                  />
                  {!collapsed && (
                    <div className="space-y-1.5">
                      {group.items.map((im) => {
                        const tone =
                          im.stage === 'delivered'
                            ? 'emerald'
                            : im.stage === 'planned'
                            ? 'amber'
                            : 'cyan';
                        const stageLabel =
                          im.stage === 'delivered'
                            ? 'تحویل‌شده'
                            : im.stage === 'planned'
                            ? 'طرح جراحی'
                            : im.stage === 'healing'
                            ? 'هیلینگ'
                            : im.stage === 'impression'
                            ? 'قالب‌گیری'
                            : im.stage === 'lab'
                            ? 'لابراتوار'
                            : 'جراحی‌شده';
                        return (
                          <MonthlyCompactRow
                            key={im.id}
                            tone={tone}
                            title={`${im.patientName} · ${im.brand}`}
                            subtitle={`${im.toothPalmer || '—'} · ${im.doctorName || '—'} · ${formatJalaliDisplay(im.surgeryDateKey)}`}
                            metric={im.totalCost ? shortToman(im.totalCost) : '—'}
                            metricTone={tone}
                            badgeText={stageLabel}
                            badgeTone={tone}
                            onClick={() => openEditImplantSheet(im)}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
        <PaginatedCardList
          desktopCols={2}
          items={filteredImplants}
          pageSize={30}
          emptyState={
            <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-cyan-50 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 flex items-center justify-center mx-auto">
                <Stethoscope className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                  {searchQuery.trim()
                    ? 'پرونده ایمپلنتی با این جستجو یافت نشد'
                    : 'هنوز پرونده ایمپلنتی ثبت نشده است'}
                </p>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  مراحل جراحی، بارکد فیکسچر، پروتز، گارانتی و دریافتی‌های مرحله‌ای در این بخش ثبت می‌شوند.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                  >
                    پاک کردن جستجو
                  </button>
                )}
                {canManageCurrent && (
                  <button
                    type="button"
                    onClick={openNewImplantSheet}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ثبت پرونده ایمپلنت</span>
                  </button>
                )}
              </div>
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
                label: 'بستن هیلینگ (مرحله دوم)',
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
                shortLabel: 'لابراتوار',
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
            const samePatientImplantCount = implants.filter(
              (other) => other.patientId === im.patientId
            ).length;
            const caseChecksAndInst = financials.filter(
              (f) =>
                (f.kind === 'check' ||
                  f.kind === 'installment' ||
                  f.kind === 'guarantee_check') &&
                matchesFinancialToImplantCase(f, im, samePatientImplantCount)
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

            const allCaseTeeth = [
              im.toothPalmer,
              ...(im.extraUnits || []).map((u) => u.toothPalmer),
            ]
              .filter(Boolean)
              .join('، ');

            return (
              <MinaCard
                key={im.id}
                moduleId="implant"
                patientId={im.patientId}
                patientName={im.patientName}
                patientPhone={pat?.phone}
                fileNumber={pat?.fileNumber}
                recordTitle={
                  im.extraUnits && im.extraUnits.length > 0
                    ? `${im.brand} (${toPersianDigits(1 + im.extraUnits.length)} واحد)`
                    : im.brand
                }
                toothPalmer={allCaseTeeth}
                statusLabel={curStep.label}
                statusTone={im.stage === 'delivered' ? 'success' : 'info'}
                doctorName={im.doctorName}
                dateLabel="جایگذاری"
                dateText={formatJalaliDisplay(im.surgeryDateKey)}
                amountLabel="پرداختی"
                amountText={econ.totalPaidByPatient > 0 ? shortToman(econ.totalPaidByPatient) : '۰ تومان'}
                amountTone={econ.totalPaidByPatient > 0 ? 'success' : 'neutral'}
                balanceLabel="مانده"
                balanceText={
                  econ.remainingPatientBalance > 0
                    ? shortToman(econ.remainingPatientBalance)
                    : 'تسویه'
                }
                balanceTone={econ.remainingPatientBalance > 0 ? 'danger' : 'success'}
                accentHex="#06B6D4"
                smsContextHint="followup"
                onOpenSmartSms={(target) =>
                  setSmsTarget({
                    ...target,
                    patientId: im.patientId,
                    patientName: im.patientName,
                    patientPhone: pat?.phone || '',
                    fileNumber: pat?.fileNumber,
                    preferredContext: 'implant',
                    customTitle: `یادآوری ایمپلنت (${curStep.label})`,
                    customMessage: `${im.patientName} عزیز، ایمپلنت دندان (${formatPalmerUnicode(im.toothPalmer)}) شما در مرحله «${curStep.label}» قرار دارد.`,
                  })
                }
                collapsible
                expanded={isOpen}
                onToggleExpand={() => setExpanded((p) => ({ ...p, [im.id]: !isOpen }))}
              >
                <div className="space-y-2.5">
                {/* ROW 2: Accessible Labeled 7-Step Connected Progress Rail (44px+ tap target, non-hue-only) */}
                <div className="flex items-start justify-between gap-0.5 px-0.5 py-0.5 overflow-x-auto no-scrollbar">
                  {IMPLANT_STEPS.map((st, sIdx) => {
                    const isDone = sIdx < idx;
                    const isCurrent = sIdx === idx;
                    const isFocused = isOpen && cardTab === 'stages' && focusedStageId === st.id;
                    return (
                      <React.Fragment key={st.id}>
                        <button
                          type="button"
                          onClick={() => focusStage(st.id)}
                          aria-label={`مرحله ${toPersianDigits(sIdx + 1)}: ${st.label}${isDone ? ' (انجام‌شده)' : isCurrent ? ' (فعلی)' : ''}`}
                          aria-current={isCurrent ? 'step' : undefined}
                          className="min-w-[40px] min-h-[44px] flex flex-col items-center justify-start gap-1 shrink-0 group transition"
                        >
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-black tabular-nums transition ${
                              isDone
                                ? 'bg-emerald-500 text-white'
                                : isCurrent
                                ? 'bg-violet-600 text-white ring-4 ring-violet-100 dark:ring-violet-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-cyan-50 dark:group-hover:bg-cyan-500/20'
                            } ${isFocused ? 'ring-2 ring-offset-1 dark:ring-offset-slate-900 ring-cyan-500 scale-105' : ''}`}
                          >
                            {isDone ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              toPersianDigits(sIdx + 1)
                            )}
                          </span>
                          <span
                            className={`text-[11px] leading-none whitespace-nowrap ${
                              isCurrent
                                ? 'font-black text-violet-700 dark:text-violet-300'
                                : isDone
                                ? 'font-bold text-emerald-700 dark:text-emerald-300'
                                : 'font-bold text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {st.shortLabel}
                          </span>
                        </button>
                        {sIdx < IMPLANT_STEPS.length - 1 && (
                          <div
                            className={`flex-1 min-w-[6px] h-0.5 mt-3.5 rounded-full ${
                              sIdx < idx ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* ROW 3: Fixed, Orderly, Color-Coded Date Grid + Details Toggle */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 tabular-nums">
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-black">
                    <div className="rounded-lg bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 px-2 py-1 flex items-center justify-between gap-1 text-blue-800 dark:text-blue-200">
                      <span>جراحی</span>
                      <span>{formatJalaliDisplay(im.surgeryDateKey)}</span>
                    </div>
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/30 px-2 py-1 flex items-center justify-between gap-1 text-amber-800 dark:text-amber-200">
                      <span>هیلینگ</span>
                      <span>{im.healingDateKey ? formatJalaliDisplay(im.healingDateKey) : '—'}</span>
                    </div>
                    <div className="rounded-lg bg-violet-50 dark:bg-violet-500/15 border border-violet-200/80 dark:border-violet-400/30 px-2 py-1 flex items-center justify-between gap-1 text-violet-800 dark:text-violet-200">
                      <span>قالب‌گیری</span>
                      <span>{im.impressionDateKey ? formatJalaliDisplay(im.impressionDateKey) : '—'}</span>
                    </div>
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 px-2 py-1 flex items-center justify-between gap-1 text-emerald-800 dark:text-emerald-200">
                      <span>روکش</span>
                      <span>{im.deliveryDateKey ? formatJalaliDisplay(im.deliveryDateKey) : '—'}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="text-indigo-700 dark:text-indigo-300 dir-ltr truncate">
                      {[im.brand, im.implantSize].filter(Boolean).join(' · ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setExpanded((p) => ({ ...p, [im.id]: !isOpen }));
                      }}
                      className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-300 font-black shrink-0"
                    >
                      <span>{isOpen ? 'بستن' : 'جزئیات'}</span>
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* ROW 4: Fixed-Position Vertical Colored Price Stack (0-to-100 Package vs Separate Crown) */}
                {(() => {
                  const cardBreakdown = computeImplantPricingBreakdown(
                    econ.itemRows.map((r) => r.item)
                  );
                  const canEditPrice = Boolean(canManageImplant && canEditExistingRecords);
                  return (
                    <div
                      onClick={() => {
                        if (!canEditPrice) return;
                        triggerHaptic('selection');
                        setPricingModalTarget(im);
                      }}
                      className={`pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs tabular-nums rounded-xl transition ${
                        canEditPrice ? 'cursor-pointer hover:bg-cyan-50/50 dark:hover:bg-cyan-500/10 -mx-1 px-1 pb-1' : ''
                      }`}
                    >
                      {canEditPrice && (
                        <div className="flex items-center justify-between pb-0.5 text-[11px]">
                          <span className="font-black text-cyan-700 dark:text-cyan-300">
                            خلاصه مالی یکپارچه (لمس برای پاپ‌آپ قیمت)
                          </span>
                          <span className="font-black text-cyan-600 dark:text-cyan-400">ویرایش دستی</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500 dark:text-slate-400">
                          پکیج ایمپلنت (فیکسچر+هیلینگ+اباتمنت)
                        </span>
                        <span className="font-black text-cyan-700 dark:text-cyan-300">
                          {shortToman(cardBreakdown.packageBaseFee)}
                        </span>
                      </div>
                      {cardBreakdown.hasExtraction && (
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-500 dark:text-slate-400">کشیدن همزمان</span>
                          <span
                            className={`font-black ${
                              cardBreakdown.extractionNetFee === 0
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {cardBreakdown.extractionNetFee === 0
                              ? 'رایگان ✓'
                              : cardBreakdown.extractionDiscountAmount > 0
                              ? `${shortToman(cardBreakdown.extractionNetFee)} (تخفیف)`
                              : shortToman(cardBreakdown.extractionNetFee)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500 dark:text-slate-400">روکش (جداگانه)</span>
                        <span className="font-black text-violet-700 dark:text-violet-300">
                          {shortToman(cardBreakdown.crownFee)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                        <span className="font-black text-slate-700 dark:text-slate-200">هزینه کل با روکش</span>
                        <span className="font-black text-cyan-600 dark:text-cyan-300">
                          {shortToman(econ.totalPatientFee)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500 dark:text-slate-400">دریافتی</span>
                        <span className="font-black text-emerald-600 dark:text-emerald-300">
                          {shortToman(econ.totalPaidByPatient)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500 dark:text-slate-400">مانده</span>
                        <span
                          className={`font-black ${
                            econ.remainingPatientBalance > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'
                          }`}
                        >
                          {econ.remainingPatientBalance > 0
                            ? shortToman(econ.remainingPatientBalance)
                            : 'تسویه ✓'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* ROW 4.5: Unmistakable 1-Tap Next Stage Progression Button (Opens Crown Pricing Popup on Crown Stages!) */}
                {(() => {
                  const nextImpStep = getNextImplantStage(im.stage);
                  if (!nextImpStep) {
                    return (
                      <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 px-3 py-2 text-[11px] font-black text-emerald-800 dark:text-emerald-200 flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>تمام ۷ مرحله ایمپلنت تکمیل و روکش تحویل شد</span>
                      </div>
                    );
                  }
                  if (!canManageImplant || !canEditExistingRecords) return null;
                  const entersCrownStage =
                    nextImpStep.id === 'impression' ||
                    nextImpStep.id === 'lab' ||
                    nextImpStep.id === 'delivered';
                  return (
                    <button
                      type="button"
                      onClick={async () => {
                        if (implantQuickActionLockRef.current) return;
                        triggerHaptic(entersCrownStage ? 'selection' : 'success');
                        if (entersCrownStage) {
                          setCrownStageModalTarget({
                            implant: im,
                            targetStage: nextImpStep.id,
                          });
                          return;
                        }
                        implantQuickActionLockRef.current = true;
                        try {
                          await upsertImplant({ ...im, stage: nextImpStep.id });
                          setImplantFocusedStage((p) => ({ ...p, [im.id]: nextImpStep.id }));
                          setFeedback(`${im.patientName}: به مرحله «${nextImpStep.label}» منتقل شد.`);
                        } catch (err) {
                          if (!(err instanceof Error && err.message === 'CANCELLED')) {
                            setErrorFeedback('تغییر مرحله ایمپلنت تکمیل نشد. لطفاً دوباره تلاش کنید.');
                          }
                        } finally {
                          implantQuickActionLockRef.current = false;
                        }
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs transition active:scale-[0.99]"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {entersCrownStage
                          ? `مرحله بعد: ${nextImpStep.label} (تنظیم روکش)`
                          : `مرحله بعد: ${nextImpStep.label}`}
                      </span>
                    </button>
                  );
                })()}

                {/* ROW 5: Clean Stage Selector Dropdown + Edit / Delete (Matching Reference Card) */}
                <div className="flex items-center gap-2 pt-0.5">
                  {canManageImplant && canEditExistingRecords ? (
                    <RadioSelectField
                      title="تغییر مرحله ایمپلنت"
                      value={im.stage}
                      accentHex="#06B6D4"
                      stackLevel={2}
                      className="flex-1 min-w-0 h-10 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 px-3 text-xs font-black text-slate-800 dark:text-slate-100"
                      options={IMPLANT_STEPS.map((st) => ({
                        value: st.id,
                        label: st.label,
                      }))}
                      onChange={(val) => {
                        const nextSt = val as ImplantStage;
                        if (
                          nextSt !== im.stage &&
                          (nextSt === 'impression' ||
                            nextSt === 'lab' ||
                            nextSt === 'delivered')
                        ) {
                          triggerHaptic('selection');
                          setCrownStageModalTarget({ implant: im, targetStage: nextSt });
                          return;
                        }
                        if (implantQuickActionLockRef.current) return;
                        const label = IMPLANT_STEPS.find((s) => s.id === nextSt)?.label || nextSt;
                        triggerHaptic('selection');
                        implantQuickActionLockRef.current = true;
                        void upsertImplant({ ...im, stage: nextSt })
                          .then(() => {
                            setImplantFocusedStage((p) => ({ ...p, [im.id]: nextSt }));
                            setFeedback(`${im.patientName}: مرحله به «${label}» تغییر یافت.`);
                          })
                          .catch((err) => {
                            if (!(err instanceof Error && err.message === 'CANCELLED')) {
                              setErrorFeedback('تغییر مرحله ایمپلنت تکمیل نشد.');
                            }
                          })
                          .finally(() => {
                            implantQuickActionLockRef.current = false;
                          });
                      }}
                    />
                  ) : (
                    <div className="flex-1 h-10 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 px-3 flex items-center text-xs font-black text-slate-700 dark:text-slate-200">
                      {curStep.label}
                    </div>
                  )}

                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => openEditImplantSheet(im)}
                      className="h-10 px-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-cyan-50 dark:hover:bg-cyan-500/15 hover:text-cyan-700 dark:hover:text-cyan-300 text-xs font-black shrink-0"
                    >
                      ویرایش
                    </button>
                  )}

                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => {
                        if (deleteActionLockRef.current) return;
                        deleteActionLockRef.current = true;
                        void deleteImplant(im.id)
                          .catch((err) => {
                            if (!(err instanceof Error && err.message === 'CANCELLED')) {
                              setErrorFeedback('حذف پرونده ایمپلنت تکمیل نشد. لطفاً دوباره تلاش کنید.');
                            }
                          })
                          .finally(() => {
                            deleteActionLockRef.current = false;
                          });
                      }}
                      className="h-10 px-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-300 text-xs font-black shrink-0"
                      title="حذف (قفل رمز مدیر)"
                    >
                      حذف
                    </button>
                  )}
                </div>

                {/* EXPANDED SMART CHIP DRAWER (Only opens on demand) */}
                {(isOpen || activeChip === 'schedule') && (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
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
                          className={`shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                            im.barcodeCheckedOut
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-400/30'
                              : 'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-400/40'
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
                          className="shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-400/30 text-[11px] font-black flex items-center gap-1"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>+ دریافتی</span>
                        </button>
                      )}
                      {canManageImplant && canEditExistingRecords && im.stage !== 'planned' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (implantQuickActionLockRef.current) return;
                            implantQuickActionLockRef.current = true;
                            try {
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
                            } catch (err) {
                              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                triggerHaptic('error');
                                setErrorFeedback('تغییر وضعیت کشیدن بخیه تکمیل نشد.');
                              }
                            } finally {
                              implantQuickActionLockRef.current = false;
                            }
                          }}
                          className={`shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                            im.sutureRemoved
                              ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-400/30'
                              : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-400/30'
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
                          className="shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-500/15 text-fuchsia-800 dark:text-fuchsia-200 border border-fuchsia-200 dark:border-fuchsia-400/30 text-[11px] font-black flex items-center gap-1"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>{im.linkedLabOrderId ? 'لابراتوار ✓' : 'ارسال لابراتوار'}</span>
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
                          className="shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200/80 dark:border-sky-400/30 text-sky-700 dark:text-sky-200 text-[11px] font-black flex items-center gap-1"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>نوبت</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openImplantPassportSlip(im)}
                        className="shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-400/30 text-[11px] font-black flex items-center gap-1"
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
                        className="shrink-0 whitespace-nowrap min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ</span>
                      </button>
                    </div>
                    {/* 4-Tab Segmented Chip Switcher */}
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700">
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
                            className={`min-h-[36px] rounded-xl text-[11px] font-black whitespace-nowrap transition ${
                              isActiveTab
                                ? 'bg-white dark:bg-slate-900 text-cyan-700 dark:text-cyan-300 shadow-xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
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
                                className={`snap-center shrink-0 min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-black whitespace-nowrap transition ${
                                  selected
                                    ? 'bg-cyan-600 text-white border-cyan-600 shadow-xs'
                                    : current
                                    ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-800 dark:text-violet-300 border-violet-300 dark:border-violet-700/60'
                                    : done
                                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50'
                                    : 'bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    selected
                                      ? 'bg-white'
                                      : done
                                      ? 'bg-emerald-500'
                                      : current
                                      ? 'bg-violet-600 dark:bg-violet-400'
                                      : 'bg-slate-300 dark:bg-slate-600'
                                  }`}
                                />
                                <span>{st.shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Single Focused Stage Control Card with Prev/Next Wheel Arrows */}
                        <div className="rounded-2xl bg-slate-50/80 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 p-2.5 space-y-2 tabular-nums">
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
                              className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center shrink-0"
                              aria-label="مرحله قبلی"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>

                            <div className="flex items-center gap-2 min-w-0 flex-1 justify-center">
                              <ImplantStage3DIcon stage={focusedRow.id} size={24} />
                              <div className="min-w-0 text-right">
                                <p className="text-[12px] font-black text-slate-900 dark:text-slate-100 truncate">
                                  {focusedRow.label}
                                </p>
                                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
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
                              className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center shrink-0"
                              aria-label="مرحله بعدی"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                                پزشک این مرحله:
                              </span>
                              {canManageImplant && canEditExistingRecords ? (
                                <RadioSelectField
                                  title={`پزشک مرحله ${focusedRow.shortLabel}`}
                                  value={focusedRow.doctorName}
                                  accentHex="#06B6D4"
                                  stackLevel={2}
                                  className="min-w-0 flex-1 min-h-[36px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1 text-[11px] font-black text-slate-800 dark:text-slate-100"
                                  options={doctors.map((d) => ({
                                    value: d.name,
                                    label: d.name,
                                  }))}
                                  onChange={(newDoc) => {
                                    if (implantQuickActionLockRef.current) return;
                                    const nextStageDocs = {
                                      ...(im.stageDoctors || {}),
                                      [focusedRow.id]: newDoc,
                                    };
                                    const updatedItems = ensureImplantSurgeryItems(im).map((item) =>
                                      item.stage === focusedRow.id
                                        ? { ...item, doctorName: newDoc }
                                        : item
                                    );
                                    implantQuickActionLockRef.current = true;
                                    void upsertImplant({
                                      ...im,
                                      stageDoctors: nextStageDocs,
                                      surgeryItems: updatedItems,
                                    })
                                      .then(() => {
                                        setFeedback(
                                          `پزشک مرحله «${focusedRow.shortLabel}» به ${newDoc} تغییر یافت.`
                                        );
                                      })
                                      .catch((err) => {
                                        if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                          setErrorFeedback('تغییر پزشک مرحله تکمیل نشد.');
                                        }
                                      })
                                      .finally(() => {
                                        implantQuickActionLockRef.current = false;
                                      });
                                  }}
                                />
                              ) : (
                                <span className="text-[11px] font-black text-slate-800 dark:text-slate-100 truncate">
                                  {focusedRow.doctorName}
                                </span>
                              )}
                            </div>

                            {canManageImplant && canEditExistingRecords && !focusedIsCurrent ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (implantQuickActionLockRef.current) return;
                                  triggerHaptic('success');
                                  if (
                                    focusedRow.id === 'impression' ||
                                    focusedRow.id === 'lab' ||
                                    focusedRow.id === 'delivered'
                                  ) {
                                    setCrownStageModalTarget({
                                      implant: im,
                                      targetStage: focusedRow.id,
                                    });
                                    return;
                                  }
                                  implantQuickActionLockRef.current = true;
                                  try {
                                    await upsertImplant({ ...im, stage: focusedRow.id });
                                    setFeedback(
                                      `${im.patientName}: مرحله به «${focusedRow.label}» تغییر یافت.`
                                    );
                                  } catch (err) {
                                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                      setErrorFeedback('تغییر مرحله ایمپلنت تکمیل نشد.');
                                    }
                                  } finally {
                                    implantQuickActionLockRef.current = false;
                                  }
                                }}
                                className="shrink-0 whitespace-nowrap min-h-[36px] px-2.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black transition"
                              >
                                ثبت مرحله جاری
                              </button>
                            ) : (
                              <span
                                className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-xl text-[11px] font-black ${
                                  focusedIsCurrent
                                    ? 'bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300'
                                    : focusedIsDone
                                    ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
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
                            onClick={() => {
                              if (!canManageImplant || !canEditExistingRecords) return;
                              triggerHaptic('selection');
                              setCardItemEditTarget({ implant: im, item: row.item });
                            }}
                            className={`rounded-2xl border p-2.5 space-y-1.5 min-w-0 transition ${
                              canManageImplant && canEditExistingRecords
                                ? 'cursor-pointer hover:border-cyan-300 dark:hover:border-cyan-500/60 active:scale-[0.995]'
                                : ''
                            } ${
                              row.isPerformed
                                ? 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-white/10'
                                : 'bg-slate-50/80 dark:bg-white/5 border-dashed border-slate-300 dark:border-white/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                {canManageImplant && canEditExistingRecords ? (
                                  <button
                                    type="button"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      if (implantQuickActionLockRef.current) return;
                                      implantQuickActionLockRef.current = true;
                                      triggerHaptic('selection');
                                      try {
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
                                      } catch (err) {
                                        if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                          setErrorFeedback('تغییر وضعیت آیتم جراحی تکمیل نشد.');
                                        }
                                      } finally {
                                        implantQuickActionLockRef.current = false;
                                      }
                                    }}
                                    className={`shrink-0 whitespace-nowrap min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-0.5 transition ${
                                      row.isPerformed
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>{row.isPerformed ? 'انجام شد' : 'آتی'}</span>
                                  </button>
                                ) : (
                                  <span
                                    className={`shrink-0 px-1.5 py-0.5 rounded text-[11px] font-black ${
                                      row.isPerformed
                                        ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {row.isPerformed ? 'انجام شد' : 'آتی'}
                                  </span>
                                )}
                                <span className="text-[11.5px] font-black text-slate-900 dark:text-slate-100 truncate">
                                  {row.item.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[11px] font-bold text-cyan-700 dark:text-cyan-400 whitespace-nowrap">
                                  {row.item.doctorName}
                                </span>
                                {canManageImplant && canEditExistingRecords && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic('selection');
                                      setCardItemEditTarget({ implant: im, item: row.item });
                                    }}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 text-cyan-700 dark:text-cyan-300 text-[11px] font-black transition"
                                  >
                                    قیمت/ویرایش
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="pt-1.5 border-t border-slate-100 dark:border-white/10 space-y-1 text-[11px] tabular-nums">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500 dark:text-slate-400">تعرفه</span>
                                <span className="font-black text-cyan-700 dark:text-cyan-300">
                                  {row.patientFee === 0 && (row.item.discountAmount || 0) > 0
                                    ? 'رایگان (تخفیف ۱۰۰٪)'
                                    : shortToman(row.patientFee)}
                                </span>
                              </div>
                              {(row.item.discountAmount || 0) > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-500 dark:text-slate-400">تخفیف</span>
                                  <span className="font-black text-amber-600 dark:text-amber-400">
                                    {shortToman(row.item.discountAmount || 0)}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500 dark:text-slate-400">سهم پزشک</span>
                                <span className={`font-black ${row.isPerformed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>
                                  {shortToman(row.isPerformed ? row.doctorShare : row.projectedDoctorShareWhenDone)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500 dark:text-slate-400">خالص مطب</span>
                                <span className="font-black text-indigo-600 dark:text-indigo-400">{shortToman(row.ownerNetShare)}</span>
                              </div>
                              {row.fixtureOwnerCost > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-500 dark:text-slate-400">فیکسچر</span>
                                  <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(row.fixtureOwnerCost)}</span>
                                </div>
                              )}
                              {row.labCost > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-500 dark:text-slate-400">لابراتوار</span>
                                  <span className="font-black text-pink-600 dark:text-pink-400">{shortToman(row.labCost)}</span>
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
                        {canManageImplant && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setPricingModalTarget(im);
                            }}
                            className="w-full min-h-[40px] rounded-xl bg-cyan-50 dark:bg-cyan-950/40 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 border border-cyan-200/90 dark:border-cyan-700/60 text-cyan-900 dark:text-cyan-200 text-[11px] font-black flex items-center justify-center gap-1.5 transition"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>ویرایش دستی قیمت پکیج، کشیدن همزمان و روکش</span>
                          </button>
                        )}
                        {canManageImplant && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            <button
                              type="button"
                              onClick={() => openSessionPaymentModal(im, im.stage, 'payment')}
                              className="min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black whitespace-nowrap transition"
                            >
                              + نقد/کارت
                            </button>
                            <button
                              type="button"
                              onClick={() => openSessionPaymentModal(im, im.stage, 'check')}
                              className="min-h-[38px] rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black whitespace-nowrap transition"
                            >
                              + چک
                            </button>
                            <button
                              type="button"
                              onClick={() => openSessionPaymentModal(im, im.stage, 'installment')}
                              className="min-h-[38px] rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black whitespace-nowrap transition"
                            >
                              + قسط
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openSessionPaymentModal(im, im.stage, 'guarantee_check')
                              }
                              className="min-h-[38px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black whitespace-nowrap transition"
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
                                  className="rounded-xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-black text-emerald-800 dark:text-emerald-300 block truncate">
                                      {shortToman(sp.amount)} · {PAYMENT_METHOD_LABELS[methodKey]}
                                    </span>
                                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block truncate">
                                      {stLabel} · {formatJalaliDisplay(sp.dateKey)}
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 shrink-0">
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
                                  className="rounded-xl bg-amber-50/50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-black text-slate-900 dark:text-slate-100 block truncate">
                                      {kindLabel}: {shortToman(fin.amount)}
                                      {fin.bankName ? ` · ${fin.bankName}` : ''}
                                    </span>
                                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block truncate">
                                      سررسید: {formatJalaliDisplay(fin.dueDateKey)}
                                    </span>
                                  </div>
                                  {fin.status === 'paid' ? (
                                    <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 shrink-0">
                                      وصول ✓
                                    </span>
                                  ) : canManageFinance && fin.kind !== 'guarantee_check' ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleClearImplantFinancialItem(im, fin)}
                                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black shrink-0 transition"
                                    >
                                      وصول ✓
                                    </button>
                                  ) : (
                                    <span className="text-[11px] font-black text-amber-700 dark:text-amber-400 shrink-0">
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
                            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center py-2">
                              {econ.totalPaidByPatient > 0
                                ? `دریافتی ثبت‌شده: ${shortToman(econ.totalPaidByPatient)}`
                                : 'دریافتی یا چکی ثبت نشده است.'}
                            </p>
                          )}
                      </div>
                    )}

                    {/* TAB 4: COMPACT CLINICAL & PROSTHETIC SPECS */}
                    {cardTab === 'specs' && (
                      <div className="space-y-1.5 text-[11px] tabular-nums">
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-1.5">
                            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              تراکم و ثبات
                            </span>
                            <span className="font-black text-slate-800 dark:text-slate-100 dir-ltr inline-block">
                              {im.boneDensity || 'D2'} · {toPersianDigits(im.insertionTorqueNcm ?? 35)}{' '}
                              Ncm · ISQ {toPersianDigits(im.isqValue ?? 72)}
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-1.5">
                            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              هیلینگ و بخیه
                            </span>
                            <span className="font-black text-slate-800 dark:text-slate-100 block truncate">
                              {im.healingCuffSpec || 'Ø4.5 × GH 3mm'} ·{' '}
                              {im.sutureRemoved ? 'بخیه ✓' : 'انتظار بخیه'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-1.5">
                            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              قالب و اتصال
                            </span>
                            <span className="font-black text-slate-800 dark:text-slate-100 block truncate">
                              {IMPLANT_IMPRESSION_TECHNIQUES.find(
                                (t) => t.id === (im.impressionTechnique || 'open_tray')
                              )?.shortLabel || 'Open Tray'}{' '}
                              · {im.crownRetentionType === 'cement_retained' ? 'سمان' : 'پیچ‌شونده'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-1.5">
                            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              گارانتی و فیکسچر
                            </span>
                            <span className="font-black text-emerald-700 dark:text-emerald-400 block truncate">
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

                        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <span>
                            پروتکل {toPersianDigits(im.osseoMonths || 3)} ماهه
                            {im.preOpChecklist?.cbctBoneVerified !== false ? ' · CBCT ✓' : ''}
                            {im.preOpChecklist?.nerveSinusClearance !== false ? ' · سینوس ✓' : ''}
                            {im.preOpChecklist?.prophylacticAntibiotic !== false
                              ? ' · پروفیلاکسی ✓'
                              : ''}
                          </span>
                          {im.fixtureBarcode && (
                            <span className="dir-ltr font-black text-slate-700 dark:text-slate-200">
                              {im.fixtureBarcode} {im.barcodeCheckedOut ? '✓' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                </div>
              </MinaCard>
            );
          }}
        />
        )
      )}

      {/* ==================== IMPLANT SESSION PAYMENTS TAB ==================== */}
      {mode === 'implant' && activeChip === 'payments' && (
        <ImplantPaymentsTab
          implants={implants}
          filteredImplants={filteredImplants}
          doctorShareRules={doctorShareRules}
          canManageImplant={canManageImplant}
          isAdminUser={isAdminUser}
          onOpenSessionPaymentModal={openSessionPaymentModal}
          onEditImplant={openEditImplantSheet}
          onUpdateSessionPayment={async (im, updatedSp) => {
            if (!isAdminUser || sessionPayLockRef.current) return;
            sessionPayLockRef.current = true;
            try {
              const nextPayments = (im.sessionPayments || []).map((sp) =>
                sp.id === updatedSp.id ? updatedSp : sp
              );
              const nextPaid = nextPayments.reduce((s, sp) => s + Math.max(0, sp.amount || 0), 0);
              await upsertImplant({
                ...im,
                sessionPayments: nextPayments,
                paidAmount: nextPaid,
              });
              triggerHaptic('success');
              setFeedback('پرداخت مرحله‌ای ایمپلنت توسط مدیر ویرایش شد.');
            } catch (err) {
              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                setErrorFeedback('ویرایش پرداخت مرحله‌ای ایمپلنت تکمیل نشد.');
              }
            } finally {
              sessionPayLockRef.current = false;
            }
          }}
          onDeleteSessionPayment={async (im, paymentId) => {
            if (!isAdminUser || sessionPayLockRef.current) return;
            sessionPayLockRef.current = true;
            try {
              const nextPayments = (im.sessionPayments || []).filter((sp) => sp.id !== paymentId);
              const nextPaid = nextPayments.reduce((s, sp) => s + Math.max(0, sp.amount || 0), 0);
              await upsertImplant({
                ...im,
                sessionPayments: nextPayments,
                paidAmount: nextPaid,
              });
              triggerHaptic('light');
              setFeedback('پرداخت مرحله‌ای ایمپلنت توسط مدیر حذف شد.');
            } catch (err) {
              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                setErrorFeedback('حذف پرداخت مرحله‌ای ایمپلنت تکمیل نشد.');
              }
            } finally {
              sessionPayLockRef.current = false;
            }
          }}
        />
      )}

      {/* ==================== IMPLANT BARCODE TAB ==================== */}
      {mode === 'implant' && activeChip === 'barcodes' && (
        <ImplantBarcodesTab
          implants={implants}
          filteredImplants={filteredImplants}
          inventory={inventory}
          canManageImplant={canManageImplant}
          isAdminUser={isAdminUser}
          onEditImplant={openEditImplantSheet}
          customBrands={customImplantBrands}
          onSaveCustomBrand={handleSaveCustomImplantBrand}
          onDeleteCustomBrand={handleDeleteCustomImplantBrand}
          adjunctOverrides={implantAdjunctOverrides}
          onSaveAdjunctOverride={handleSaveImplantAdjunctOverride}
          onScanTargetCase={(im) => {
            setBarcodeCheckoutTargetCase(im);
            setBarcodeScannerOpen(true);
          }}
          onOpenImplantPassportSlip={openImplantPassportSlip}
          onReturnFixtureToInventory={async (im) => {
            if (barcodeCheckoutLockRef.current) return;
            barcodeCheckoutLockRef.current = true;
            try {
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
            } catch (err) {
              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                setErrorFeedback('برگشت فیکسچر به انبار تکمیل نشد. لطفاً دوباره تلاش کنید.');
              }
            } finally {
              barcodeCheckoutLockRef.current = false;
            }
          }}
          onQuickCreatePreset={(brand) => {
            openNewImplantSheet();
            handleSelectImplantBrandPreset(brand);
          }}
        />
      )}

      {/* ==================== IMPLANT SHARES TAB ==================== */}
      {mode === 'implant' && activeChip === 'shares' && (
        <ImplantSharesTab
          implants={implants}
          filteredImplants={filteredImplants}
          doctorShareRules={doctorShareRules}
          isAdminUser={isAdminUser}
          onEditImplant={openEditImplantSheet}
        />
      )}

      {/* ==================== REMINDER SETTINGS ==================== */}
      {activeChip === 'settings' && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
            یادآوری {mode === 'lab' ? 'لابراتوار' : 'ایمپلنت'} (روز قبل)
          </h3>
          <input
            key={`rem-${mode}-${mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore}`}
            type="text"
            inputMode="numeric"
            defaultValue={toPersianDigits(
              mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore
            )}
            onBlur={(e) => {
              const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
              const v = d ? Math.max(0, Math.min(30, Number(d))) : 0;
              e.target.value = toPersianDigits(v);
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
            className="w-32 min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-sm font-bold text-slate-900 dark:text-slate-100 text-center tabular-nums"
          />
        </div>
      )}

      {/* ==================== NEW / EDIT LAB ORDER SHEET (iOS 27 STACKED SUB-SHEETS) ==================== */}
      <LabOrderFormSheet
        open={labSheetOpen}
        labSubSheet={labSubSheet}
        setLabSubSheet={setLabSubSheet}
        editingLabOrderId={editingLabOrderId}
        labFormStep={labFormStep}
        setLabFormStep={setLabFormStep}
        onClose={() => {
          setLabSheetOpen(false);
          setLabSubSheet(null);
          setEditingLabOrderId(undefined);
          setLabFormStep(1);
        }}
        patients={patients}
        treatments={treatments}
        labs={labs}
        doctors={doctors}
        labPatientId={labPatientId}
        setLabPatientId={setLabPatientId}
        labPatientSnapshot={labPatientSnapshot}
        setLabPatientSnapshot={setLabPatientSnapshot}
        labPatientSearch={labPatientSearch}
        setLabPatientSearch={setLabPatientSearch}
        labPatientLookupBusy={labPatientLookupBusy}
        labRemotePatients={labRemotePatients}
        labType={labType}
        onSwitchLabCategory={handleSwitchLabCategory}
        selectedLabName={selectedLabName}
        setSelectedLabName={setSelectedLabName}
        workTypeChoice={workTypeChoice}
        onSelectWorkOption={handleSelectWorkOption}
        currentWorkOptions={currentWorkOptions}
        customWorkType={customWorkType}
        setCustomWorkType={setCustomWorkType}
        setLabPipelineId={setLabPipelineId}
        resolvedWorkType={resolvedWorkType}
        labUnitCount={labUnitCount}
        setLabUnitCount={setLabUnitCount}
        materialChoice={materialChoice}
        setMaterialChoice={setMaterialChoice}
        currentMaterialOptions={currentMaterialOptions}
        customMaterial={customMaterial}
        setCustomMaterial={setCustomMaterial}
        resolvedMaterial={resolvedMaterial}
        labDoctor={labDoctor}
        setLabDoctor={setLabDoctor}
        labTooth={labTooth}
        setLabTooth={setLabTooth}
        sendDate={sendDate}
        setSendDate={setSendDate}
        dueDate={dueDate}
        setDueDate={setDueDate}
        activeWorkDefaultDays={activeWorkMeta?.defaultDays}
        labCost={labCost}
        setLabCost={setLabCost}
        labPatientCharge={labPatientCharge}
        setLabPatientCharge={setLabPatientCharge}
        shade={shade}
        setShade={setShade}
        shadeSystem={shadeSystem}
        setShadeSystem={setShadeSystem}
        translucency={translucency}
        setTranslucency={setTranslucency}
        gumShade={gumShade}
        setGumShade={setGumShade}
        showGumShadePicker={showGumShadePicker}
        labCourierName={labCourierName}
        setLabCourierName={setLabCourierName}
        labCourierPhone={labCourierPhone}
        setLabCourierPhone={setLabCourierPhone}
        labLinkedTreatmentId={labLinkedTreatmentId}
        setLabLinkedTreatmentId={setLabLinkedTreatmentId}
        syncLabCostToTreatment={syncLabCostToTreatment}
        setSyncLabCostToTreatment={setSyncLabCostToTreatment}
        labInitialStage={labInitialStage}
        setLabInitialStage={setLabInitialStage}
        labRemDays={labRemDays}
        setLabRemDays={setLabRemDays}
        pendingTrackingCode={pendingTrackingCode}
        pendingHandoverPin={pendingHandoverPin}
        setPendingHandoverPin={setPendingHandoverPin}
        labNotes={labNotes}
        setLabNotes={setLabNotes}
        orderVerifyCheck1={orderVerifyCheck1}
        setOrderVerifyCheck1={setOrderVerifyCheck1}
        orderVerifyCheck2={orderVerifyCheck2}
        setOrderVerifyCheck2={setOrderVerifyCheck2}
        sendCourierSmsOnSave={sendCourierSmsOnSave}
        setSendCourierSmsOnSave={setSendCourierSmsOnSave}
        onNextStep={handleLabFormNextStep}
        onFinalSave={handleFinalSaveLabOrder}
        formError={labFormError}
        isSaving={isSavingLabOrder}
        trustState={labTrust.state}
        trustDetail={labTrust.detail}
      />

      {/* ==================== TWO-STEP STAGE TRANSITION VERIFICATION SHEET ==================== */}
      <LabStageTransitionSheet
        stageMoveModal={stageMoveModal}
        setStageMoveModal={setStageMoveModal}
        onConfirmStageMove={handleConfirmStageMove}
      />

      {/* ==================== REMAKE (RETURN FOR ADJUSTMENT — 2-STEP VERIFIED + COURIER SMS) ==================== */}
      <LabRemakeSheet
        remakeOrder={remakeOrder}
        remakeReasonInput={remakeReasonInput}
        remakeNewDueDate={remakeNewDueDate}
        remakeCustomNote={remakeCustomNote}
        remakeSendCourierSms={remakeSendCourierSms}
        remakeStep1Done={remakeStep1Done}
        setRemakeReasonInput={setRemakeReasonInput}
        setRemakeNewDueDate={setRemakeNewDueDate}
        setRemakeCustomNote={setRemakeCustomNote}
        setRemakeSendCourierSms={setRemakeSendCourierSms}
        setRemakeStep1Done={setRemakeStep1Done}
        onClose={() => {
          setRemakeOrder(null);
          setRemakeStep1Done(false);
        }}
        onSubmit={handleConfirmRemake}
      />

      {/* ==================== NEW / EDIT IMPLANT SHEET (iOS 27 STACKED SUB-SHEETS) ==================== */}
      <ImplantOrderFormSheet
        open={implantSheetOpen}
        implantSubSheet={implantSubSheet}
        setImplantSubSheet={setImplantSubSheet}
        editingImplantId={editingImplantId}
        editingSurgeryItemId={editingSurgeryItemId}
        setEditingSurgeryItemId={setEditingSurgeryItemId}
        today={today}
        onClose={() => {
          setImplantSheetOpen(false);
          setEditingImplantId(undefined);
          setImplantSubSheet(null);
          setEditingSurgeryItemId(null);
        }}
        patients={patients}
        treatments={treatments}
        labs={labs}
        doctors={doctors}
        impPatientId={impPatientId}
        setImpPatientId={setImpPatientId}
        impPatientSnapshot={impPatientSnapshot}
        setImpPatientSnapshot={setImpPatientSnapshot}
        impPatientSearch={impPatientSearch}
        setImpPatientSearch={setImpPatientSearch}
        impPatientLookupBusy={impPatientLookupBusy}
        impRemotePatients={impRemotePatients}
        impTooth={impTooth}
        setImpTooth={setImpTooth}
        impBrandChoice={impBrandChoice}
        setImpBrandChoice={setImpBrandChoice}
        impCustomBrand={impCustomBrand}
        setImpCustomBrand={setImpCustomBrand}
        resolvedImpBrand={resolvedImpBrand}
        impSize={impSize}
        setImpSize={setImpSize}
        impStage={impStage}
        setImpStage={setImpStage}
        impDoctor={impDoctor}
        setImpDoctor={setImpDoctor}
        impAllowMultiDoctorStages={impAllowMultiDoctorStages}
        setImpAllowMultiDoctorStages={setImpAllowMultiDoctorStages}
        impStageDoctors={impStageDoctors}
        setImpStageDoctors={setImpStageDoctors}
        impProtocolId={impProtocolId}
        impOsseoMonths={impOsseoMonths}
        surgeryDate={surgeryDate}
        setSurgeryDate={setSurgeryDate}
        healingDate={healingDate}
        setHealingDate={setHealingDate}
        impressionDate={impressionDate}
        setImpressionDate={setImpressionDate}
        labOrderDate={labOrderDate}
        setLabOrderDate={setLabOrderDate}
        deliveryDate={deliveryDate}
        setDeliveryDate={setDeliveryDate}
        impSurgeryItems={impSurgeryItems}
        setImpSurgeryItems={setImpSurgeryItems}
        impCustomAdjunctTitle={impCustomAdjunctTitle}
        setImpCustomAdjunctTitle={setImpCustomAdjunctTitle}
        impPaidAmount={impPaidAmount}
        setImpPaidAmount={setImpPaidAmount}
        impSessionPayments={impSessionPayments}
        setImpSessionPayments={setImpSessionPayments}
        impNotes={impNotes}
        setImpNotes={setImpNotes}
        impFixtureBarcode={impFixtureBarcode}
        setImpFixtureBarcode={setImpFixtureBarcode}
        impFixtureRef={impFixtureRef}
        setImpFixtureRef={setImpFixtureRef}
        impFixtureLot={impFixtureLot}
        setImpFixtureLot={setImpFixtureLot}
        impBarcodeCheckedOut={impBarcodeCheckedOut}
        setImpBarcodeCheckedOut={setImpBarcodeCheckedOut}
        impLabName={impLabName}
        setImpLabName={setImpLabName}
        impAbutmentType={impAbutmentType}
        setImpAbutmentType={setImpAbutmentType}
        impCrownMaterial={impCrownMaterial}
        setImpCrownMaterial={setImpCrownMaterial}
        impCrownShade={impCrownShade}
        setImpCrownShade={setImpCrownShade}
        impImpressionTech={impImpressionTech}
        setImpImpressionTech={setImpImpressionTech}
        impCrownRetention={impCrownRetention}
        setImpCrownRetention={setImpCrownRetention}
        impRemDays={impRemDays}
        setImpRemDays={setImpRemDays}
        impBoneDensity={impBoneDensity}
        setImpBoneDensity={setImpBoneDensity}
        impTorqueNcm={impTorqueNcm}
        setImpTorqueNcm={setImpTorqueNcm}
        impIsqValue={impIsqValue}
        setImpIsqValue={setImpIsqValue}
        impLoadingProtocol={impLoadingProtocol}
        setImpLoadingProtocol={setImpLoadingProtocol}
        impSutureDate={impSutureDate}
        setImpSutureDate={setImpSutureDate}
        impSutureRemoved={impSutureRemoved}
        setImpSutureRemoved={setImpSutureRemoved}
        impHealingCuff={impHealingCuff}
        setImpHealingCuff={setImpHealingCuff}
        impExtraToothDraft={impExtraToothDraft}
        setImpExtraToothDraft={setImpExtraToothDraft}
        impExtraUnits={impExtraUnits}
        impCreateSeparateCases={impCreateSeparateCases}
        setImpCreateSeparateCases={setImpCreateSeparateCases}
        impDraftRestored={impDraftRestored}
        impWarrantyStatus={impWarrantyStatus}
        setImpWarrantyStatus={setImpWarrantyStatus}
        impFailureReason={impFailureReason}
        setImpFailureReason={setImpFailureReason}
        impReplacedBarcode={impReplacedBarcode}
        setImpReplacedBarcode={setImpReplacedBarcode}
        impPreOpChecklist={impPreOpChecklist}
        setImpPreOpChecklist={setImpPreOpChecklist}
        impBridgeSpan={impBridgeSpan}
        setImpBridgeSpan={setImpBridgeSpan}
        onSave={handleSaveImplant}
        trustState={impTrust.state}
        trustDetail={impTrust.detail}
        onResetDraft={handleResetImplantDraft}
        onToggleImplantTooth={handleToggleImplantTooth}
        onSelectBrandPreset={handleSelectImplantBrandPreset}
        onSelectOsseoProtocol={handleSelectOsseoProtocol}
        onAddAdjunctSurgeryItem={handleAddAdjunctSurgeryItem}
        onUpdateSurgeryItem={handleUpdateSurgeryItem}
        onRemoveSurgeryItem={handleRemoveSurgeryItem}
        onRecalcTotals={recalcImplantFormTotals}
        onSyncExtraUnitsFromItems={syncExtraUnitsFromItems}
        onAddExtraUnit={handleAddExtraImplantUnit}
        onUpdateExtraUnit={handleUpdateExtraImplantUnit}
        onRemoveExtraUnit={handleRemoveExtraImplantUnit}
        onOpenBarcodeScanner={() => {
          triggerHaptic('selection');
          setBarcodeCheckoutTargetCase(null);
          setBarcodeScannerExtraUnitId(null);
          setBarcodeScannerOpen(true);
        }}
        onOpenExtraUnitBarcodeScanner={(unitId: string) => {
          triggerHaptic('selection');
          setBarcodeCheckoutTargetCase(null);
          setBarcodeScannerExtraUnitId(unitId);
          setBarcodeScannerOpen(true);
        }}
        customBrands={customImplantBrands}
        onSaveCustomBrand={handleSaveCustomImplantBrand}
        onDeleteCustomBrand={handleDeleteCustomImplantBrand}
      />

      {/* ==================== PER-SESSION IMPLANT PATIENT PAYMENT / CHECK / INSTALLMENT MODAL ==================== */}
      <ImplantSessionPayModal
        targetCase={sessionPayModalCase}
        doctorShareRules={doctorShareRules}
        doctors={doctors}
        docKind={sessionPayDocKind}
        setDocKind={setSessionPayDocKind}
        stage={sessionPayStage}
        setStage={setSessionPayStage}
        setTitle={setSessionPayTitle}
        amount={sessionPayAmount}
        setAmount={setSessionPayAmount}
        date={sessionPayDate}
        setDate={setSessionPayDate}
        dueDate={sessionPayDueDate}
        setDueDate={setSessionPayDueDate}
        method={sessionPayMethod}
        setMethod={setSessionPayMethod}
        bankName={sessionPayBankName}
        setBankName={setSessionPayBankName}
        checkNumber={sessionPayCheckNumber}
        setCheckNumber={setSessionPayCheckNumber}
        sayadiId={sessionPaySayadiId}
        setSayadiId={setSessionPaySayadiId}
        installmentMonths={sessionPayInstallmentMonths}
        setInstallmentMonths={setSessionPayInstallmentMonths}
        reminderDays={sessionPayReminderDays}
        setReminderDays={setSessionPayReminderDays}
        doctor={sessionPayDoctor}
        setDoctor={setSessionPayDoctor}
        note={sessionPayNote}
        setNote={setSessionPayNote}
        onSubmit={handleSaveImplantSessionPayment}
        onClose={() => setSessionPayModalCase(null)}
      />

      {/* ==================== CROWN STAGE PRICING POPUP ==================== */}
      <ImplantCrownStageModal
        open={Boolean(crownStageModalTarget)}
        targetCase={crownStageModalTarget?.implant || null}
        targetStage={crownStageModalTarget?.targetStage || 'impression'}
        doctors={doctors}
        onClose={() => setCrownStageModalTarget(null)}
        onConfirm={async ({
          targetStage,
          crownTotalFee,
          crownLabCost,
          crownDoctorName,
          markCrownDone,
          crownUnitCount,
          bridgeSpanTeeth,
        }) => {
          if (!crownStageModalTarget) return;
          const targetIm = crownStageModalTarget.implant;
          const currentItems = ensureImplantSurgeryItems(targetIm);
          const crownItems = currentItems.filter(isImplantCrownItem);
          const safeUnits = Math.max(1, crownUnitCount || 1 + (targetIm.extraUnits?.length || 0));
          const spanLabel = bridgeSpanTeeth?.trim() || '';
          const crownTitle = spanLabel
            ? `روکش/بریج (${spanLabel})`
            : safeUnits > 1
            ? `روکش ایمپلنت جمعی (${toPersianDigits(safeUnits)} واحد)`
            : 'روکش ایمپلنت (قیمت جداگانه)';
          let nextItems: ImplantSurgeryItem[];
          if (crownItems.length > 0) {
            const distributed = distributeCombinedFeeAcrossItems(
              currentItems,
              isImplantCrownItem,
              crownTotalFee
            );
            const firstCrownId = distributed.find(isImplantCrownItem)?.id;
            nextItems = distributed.map((it) =>
              isImplantCrownItem(it)
                ? {
                    ...it,
                    title: it.id === firstCrownId ? crownTitle : it.title,
                    quantity:
                      crownItems.length === 1
                        ? safeUnits
                        : it.id === firstCrownId
                        ? Math.max(1, safeUnits - (crownItems.length - 1))
                        : 1,
                    doctorName: crownDoctorName || it.doctorName,
                    labCost: it.id === firstCrownId ? crownLabCost : 0,
                    materialOwnerCost: 0,
                    done: markCrownDone,
                  }
                : it
            );
          } else {
            nextItems = [
              ...currentItems,
              {
                id: securePrefixedId('srg-crn', 8),
                presetId: 'adj-prosthetic-crown',
                category: 'prosthetic_stage',
                title: crownTitle,
                brandOrSpec: targetIm.crownMaterial || 'روکش زیرکونیا ایمپلنت',
                quantity: safeUnits,
                unit: 'واحد',
                patientFee: crownTotalFee,
                originalFee: crownTotalFee,
                discountAmount: 0,
                materialOwnerCost: 0,
                labCost: crownLabCost,
                doctorName: crownDoctorName || targetIm.doctorName,
                dateKey: today,
                stageTag: targetStage,
                stage: targetStage,
                done: markCrownDone,
              },
            ];
          }
          const nextTotal = nextItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0);
          const nextLab = nextItems.reduce((s, it) => s + Math.max(0, Number(it.labCost || 0)), 0);
          await upsertImplant({
            ...targetIm,
            bridgeSpanTeeth: spanLabel || targetIm.bridgeSpanTeeth,
            stage: targetStage,
            stageDoctors: {
              ...(targetIm.stageDoctors || {}),
              [targetStage]: crownDoctorName || targetIm.doctorName,
            },
            surgeryItems: nextItems,
            totalCost: nextTotal,
            labCost: nextLab,
            crownPricedSeparately: true,
          });
          setImplantFocusedStage((p) => ({ ...p, [targetIm.id]: targetStage }));
          const stageLabel = IMPLANT_STEPS.find((s) => s.id === targetStage)?.label || targetStage;
          setFeedback(
            `${targetIm.patientName}: قیمت روکش (${formatToman(crownTotalFee)}) ثبت و به مرحله «${stageLabel}» منتقل شد.`
          );
        }}
      />

      {/* ==================== CASE CARD QUICK PRICING / EXTRACTION / CROWN POPUP ==================== */}
      <ImplantPricingModal
        open={Boolean(pricingModalTarget)}
        targetCase={pricingModalTarget}
        today={today}
        onClose={() => setPricingModalTarget(null)}
        onSave={async (updatedCase) => {
          try {
            await upsertImplant(updatedCase);
            setFeedback(
              `${updatedCase.patientName}: قیمت پکیج، کشیدن و روکش به‌صورت دستی ذخیره شد.`
            );
          } catch (err) {
            if (!(err instanceof Error && err.message === 'CANCELLED')) {
              setErrorFeedback('ذخیره قیمت‌گذاری ایمپلنت تکمیل نشد.');
            }
          }
        }}
      />

      {/* ==================== CASE CARD SURGERY ITEM POPUP EDITOR ==================== */}
      <ImplantSurgeryItemEditModal
        open={Boolean(cardItemEditTarget)}
        item={cardItemEditTarget?.item || null}
        doctors={doctors}
        onClose={() => setCardItemEditTarget(null)}
        onSave={async (updatedItem) => {
          if (!cardItemEditTarget) return;
          try {
            const targetIm = cardItemEditTarget.implant;
            const nextItems = ensureImplantSurgeryItems(targetIm).map((it) =>
              it.id === updatedItem.id
                ? {
                    ...updatedItem,
                    materialOwnerCost:
                      updatedItem.category === 'fixture_surgery'
                        ? Math.max(0, Number(updatedItem.materialOwnerCost || 0))
                        : 0,
                  }
                : it
            );
            const nextTotal = nextItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0);
            const nextFixture = nextItems
              .filter((it) => it.category === 'fixture_surgery')
              .reduce((s, it) => s + Math.max(0, Number(it.materialOwnerCost || 0)), 0);
            const nextLab = nextItems.reduce((s, it) => s + Math.max(0, Number(it.labCost || 0)), 0);
            await upsertImplant({
              ...targetIm,
              surgeryItems: nextItems,
              totalCost: nextTotal,
              fixtureCost: nextFixture,
              labCost: nextLab,
            });
            setFeedback(`${targetIm.patientName}: مبلغ و جزئیات «${updatedItem.title}» ذخیره شد.`);
          } catch (err) {
            if (!(err instanceof Error && err.message === 'CANCELLED')) {
              setErrorFeedback('ذخیره آیتم جراحی ایمپلنت تکمیل نشد.');
            }
          }
        }}
        onDelete={async (itemId) => {
          if (!cardItemEditTarget) return;
          try {
            const targetIm = cardItemEditTarget.implant;
            const nextItems = ensureImplantSurgeryItems(targetIm).filter((it) => it.id !== itemId);
            const nextTotal = nextItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0);
            const nextLab = nextItems.reduce((s, it) => s + Math.max(0, Number(it.labCost || 0)), 0);
            await upsertImplant({
              ...targetIm,
              surgeryItems: nextItems,
              totalCost: nextTotal,
              labCost: nextLab,
            });
            setFeedback(`${targetIm.patientName}: آیتم انتخابی حذف شد.`);
          } catch (err) {
            if (!(err instanceof Error && err.message === 'CANCELLED')) {
              setErrorFeedback('حذف آیتم جراحی ایمپلنت تکمیل نشد.');
            }
          }
        }}
      />

      {barcodeScannerOpen && (
        <Suspense fallback={null}>
          <LiveBarcodeScannerModal
            open
            onClose={() => {
              setBarcodeScannerOpen(false);
              setBarcodeCheckoutTargetCase(null);
              setBarcodeScannerExtraUnitId(null);
            }}
            title={
              barcodeCheckoutTargetCase
                ? `اسکن بارکد خروجی فیکسچر — ${barcodeCheckoutTargetCase.patientName}`
                : barcodeScannerExtraUnitId
                ? `اسکن زنده بارکد دندان ${formatPalmerUnicode(
                    impExtraUnits.find((u) => u.id === barcodeScannerExtraUnitId)?.toothPalmer || ''
                  )}`
                : 'اسکن زنده بارکد فیکسچر ایمپلنت'
            }
            subtitle={
              barcodeCheckoutTargetCase
                ? `دندان ${formatPalmerUnicode(barcodeCheckoutTargetCase.toothPalmer)} · برند ${barcodeCheckoutTargetCase.brand} · کسر خودکار از انبار پس از کاشت`
                : 'بارکد جعبه فیکسچر (GS1 DataMatrix / Code-128 / HIBC / EAN) را مقابل دوربین بگیرید'
            }
            initialBarcode={
              barcodeCheckoutTargetCase
                ? barcodeCheckoutTargetCase.fixtureBarcode || ''
                : barcodeScannerExtraUnitId
                ? impExtraUnits.find((u) => u.id === barcodeScannerExtraUnitId)?.fixtureBarcode || ''
                : impFixtureBarcode
            }
            onDetected={(res: ScannedImplantBarcodeResult) => {
              if (barcodeCheckoutTargetCase) {
                void handleFixtureBarcodeCheckout(barcodeCheckoutTargetCase, res);
              } else if (barcodeScannerExtraUnitId) {
                const matched = res.matchedPreset;
                handleUpdateExtraImplantUnit(barcodeScannerExtraUnitId, {
                  brand: res.brand || matched?.brand,
                  implantSize: res.size || matched?.defaultSize,
                  fixtureBarcode: res.barcode,
                  fixtureRefCode: res.refCode || matched?.defaultRefCode,
                  fixtureLotNumber: res.lotNumber || matched?.defaultLotNumber,
                  ...(matched
                    ? {
                        fixtureOwnerCost: matched.defaultFixtureOwnerCost,
                        surgeryFee: matched.defaultSurgeryPatientFee,
                      }
                    : {}),
                });
                setBarcodeScannerExtraUnitId(null);
                setFeedback(
                  `بارکد واقعی ${res.barcode} روی دندان انتخابی ثبت شد${res.lotNumber ? ` (LOT: ${res.lotNumber})` : ''}.`
                );
              } else {
                handleApplyScannedBarcodeToForm(res);
              }
            }}
          />
        </Suspense>
      )}

      <CourierQrModal
        order={courierQrOrder}
        qrDataUrl={courierQrDataUrl}
        linkCopied={courierLinkCopied}
        onCopyLink={() => {
          if (!courierQrOrder) return;
          const link = `${window.location.origin}?courier=${encodeURIComponent(
            courierQrOrder.trackingCode || ''
          )}`;
          void copyTextSafely(link).then((ok) => {
            if (ok) {
              setCourierLinkCopied(true);
            } else {
              setErrorFeedback('کپی خودکار لینک پیک در این مرورگر انجام نشد.');
            }
          });
        }}
        onClose={() => setCourierQrOrder(null)}
      />

      {(() => {
        const labSettleAmount = labSettleTarget
          ? labSettleTarget.mode === 'single'
            ? labSettleTarget.order.cost
            : labSettleTarget.unpaidOrders.reduce((s, o) => s + o.cost, 0)
          : 0;
        const labSettleDisabled = labSettleBusy || labSettleAmount <= 0;
        return (
      <GlassBottomSheet
        open={Boolean(labSettleTarget)}
        onClose={() => setLabSettleTarget(null)}
        confirmOnClose={Boolean(labSettleTarget)}
        title="ثبت پرداخت به لابراتوار"
        subtitle={
          labSettleTarget
            ? labSettleTarget.mode === 'single'
              ? `${labSettleTarget.order.labName} · ${labSettleTarget.order.patientName}`
              : `لابراتوار ${labSettleTarget.labName} · ${toPersianDigits(labSettleTarget.unpaidOrders.length)} کار`
            : ''
        }
        accentHex="#DB2777"
        icon={<Wallet className="w-5 h-5" />}
        footer={
          <div className="space-y-2">
            {labSettleTarget && labSettleAmount <= 0 && (
              <p
                role="alert"
                className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-700/60 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-200 text-center"
              >
                جمع مبلغ قابل پرداخت صفر است و نیاز به ثبت تراکنش تسویه ندارد.
              </p>
            )}
            <button
              type="submit"
              form="lab-settle-confirm-form"
              disabled={labSettleDisabled}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-pink-600 hover:bg-pink-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition"
            >
              {labSettleBusy ? 'در حال ثبت...' : 'تأیید و ثبت پرداخت لابراتوار'}
            </button>
          </div>
        }
      >
        {labSettleTarget && (
          <form id="lab-settle-confirm-form" onSubmit={handleConfirmLabSettlement} className="space-y-3">
            <WorkflowProgressionRail
              workflowId="lab_settlement"
              compact
              currentStepIndex={2}
            />
            <ClinicalStepHeader step={1} title="خلاصه مبلغ قابل پرداخت" tone="pink" />
            <div className="rounded-2xl bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-800/60 p-3 space-y-1 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-600 dark:text-slate-300">نام لابراتوار:</span>
                <strong className="font-black text-slate-900 dark:text-slate-100">
                  {labSettleTarget.mode === 'single'
                    ? labSettleTarget.order.labName
                    : labSettleTarget.labName}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-600 dark:text-slate-300">بابت:</span>
                <strong className="font-black text-slate-900 dark:text-slate-100">
                  {labSettleTarget.mode === 'single'
                    ? `${labSettleTarget.order.patientName} · ${labSettleTarget.order.workType}`
                    : `${toPersianDigits(labSettleTarget.unpaidOrders.length)} سفارش تسویه‌نشده`}
                </strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-pink-200 dark:border-pink-800/60">
                <span className="font-black text-pink-900 dark:text-pink-200">جمع مبلغ پرداخت:</span>
                <strong className="font-black text-pink-700 dark:text-pink-300">
                  {formatToman(labSettleAmount)}
                </strong>
              </div>
            </div>

            <ClinicalStepHeader step={2} title="روش پرداخت، تاریخ و حساب مبدأ" tone="pink" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  روش پرداخت *
                </label>
                <RadioSelectField
                  title="روش پرداخت به لابراتوار"
                  stackLevel={2}
                  value={labSettleMethod}
                  onChange={(val) => setLabSettleMethod(val as 'transfer' | 'pos' | 'cash')}
                  options={[
                    { value: 'transfer', label: 'کارت‌به‌کارت / پایا' },
                    { value: 'pos', label: 'کارتخوان / پوز مطب' },
                    { value: 'cash', label: 'نقدی از صندوق' },
                  ]}
                  className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  تاریخ پرداخت *
                </label>
                <JalaliDatePicker value={labSettleDateKey} onChange={setLabSettleDateKey} />
              </div>
            </div>

            {(reminderPrefs.bankAccounts ?? []).length > 0 && labSettleMethod !== 'cash' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  برداشت از حساب یا پوز مطب (اختیاری)
                </label>
                <RadioSelectField
                  title="انتخاب حساب / پوز پرداخت‌کننده"
                  stackLevel={2}
                  value={labSettleBankAccountId}
                  onChange={setLabSettleBankAccountId}
                  options={[
                    { value: '', label: '— بدون کسر از حساب مشخص —' },
                    ...(reminderPrefs.bankAccounts ?? []).map((acc) => ({
                      value: acc.id,
                      label: `${acc.label} (${acc.bankName})`,
                    })),
                  ]}
                  className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                شماره فاکتور یا پیگیری (اختیاری)
              </label>
              <input
                type="text"
                value={labSettleNote}
                onChange={(e) => setLabSettleNote(e.target.value)}
                placeholder="شماره فاکتور لابراتوار یا کد پیگیری..."
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </form>
        )}
      </GlassBottomSheet>
        );
      })()}

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </ModulePageShell>
  );
};
