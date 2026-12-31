import { matchesTreatmentOrder, planWithdrawal } from '../domain/treatmentSupply';
import { syncTreatmentVisit, visitMatches, type VisitLink } from '../domain/treatmentVisit';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { copyTextSafely } from '../utils/clipboard';
import { motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArchiveRestore,
  ArrowUpDown,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FlaskConical,
  HeartPulse,
  History,
  Link2,
  Lock,
  MessageSquareText,
  Package,
  Phone,
  Plus,
  Printer,
  ScrollText,
  Send,
  Shield,
  Sparkles,
  Stethoscope,
  Tag,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { ClinicalStepHeader, PatientMedicalAlertBanner } from '../components/ClinicalStepHeader';
import { WorkflowProgressionRail } from '../components/WorkflowProgressionRail';
import { DoctorLockField } from '../components/DoctorLockField';
import {
  getPatientMedicalAlertsSummary,
  IRAN_MEDICAL_CHECKLIST_ITEMS,
  MEDICAL_HISTORY_STATUS_LABELS,
} from '../utils/patientMedicalAlerts';
import { OperationTrustBadge } from '../components/common/OperationTrustBadge';
import { useOperationTrust } from '../hooks/useOperationTrust';
import {
  mapWriteOutcomeToTrustState,
  OperationTrustState,
} from '../domain/operationTrust';
import { findSimilarPatientCandidates, validatePatientDocument } from '../domain/clinicRules';
import { GlassBottomSheet, SheetDrillRow } from '../components/GlassBottomSheet';
import { IOS27ChipBar } from '../components/IOS27ChipBar';
import { IOSWheelPickerModal } from '../components/IOSWheelPickerModal';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  useSectionViewMode,
  ViewModeToggle,
} from '../components/MonthlyViewPrimitives';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { RadioSelectField } from '../components/RadioListPickerModal';
import { formatPalmerUnicode, PalmerBadge, PalmerInline, PalmerToothPicker } from '../components/PalmerBadge';
import {
  inferToothClinicalCategory,
  PalmerChart,
  ToothClinicalCategory,
  TreatedToothInfo,
} from '../components/PalmerChart';
import type { PatientHubTab } from '../components/PatientDetailSheet';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';

const PatientDetailSheet = lazy(() =>
  import('../components/PatientDetailSheet').then((m) => ({ default: m.PatientDetailSheet }))
);
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import {
  StepConfirmPopup,
  StepPopupAction,
  StepPopupDetail,
} from '../components/StepConfirmPopup';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { ToothSurfaceEndoPanel } from '../components/ToothSurfaceEndoPanel';
import { MinaCard } from '../components/UnifiedRecordCard';
import { VoiceDictationButton } from '../components/VoiceDictationButton';
import { FullMouthVisitPlannerSheet } from '../components/FullMouthVisitPlannerSheet';
import { useClinic } from '../context/ClinicContext';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import { MODULE_THEMES } from '../theme/moduleThemes';
import {
  ImplantStage,
  LabStage,
  MedicalHistoryStatus,
  ModuleId,
  Patient,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
  ToothSurfaceCondition,
  ToothSurfaceKey,
  Treatment,
} from '../types/clinic';
import {
  CLINICAL_PROCEDURE_PRESETS,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import {
  evaluatePatientGuaranteeCoverage,
  validateNewCommitmentAgainstGuarantee,
} from '../utils/guaranteeValidation';
import { triggerHaptic } from '../utils/haptics';
import { advanceToNextRequiredStep } from '../utils/formAutoAdvance';
import {
  buildTelHref,
  calculateJalaliAge,
  IRAN_BASE_INSURANCES,
  IRAN_SUPPLEMENTARY_INSURANCES,
  isValidIranianMobile,
  normalizeIranianMobile,
  PATIENT_REFERRAL_SOURCES,
} from '../utils/iranValidation';
import {
  addJalaliDays,
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  formatPersianNumber,
  PERSIAN_MONTHS,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';
import { suggestPostVisitNextSession } from '../domain/clinicContinuity';
import { buildPostOpMessage, detectPostOpProtocol } from '../utils/postOpProtocols';
import { buildPatientRunningLedger } from '../utils/patientLedger';
import {
  formatTreatmentInvoiceDetail,
  summarizeTreatmentSurfaces,
} from '../utils/treatmentInvoiceDetail';
import { getPatientLastVisitInfo, getPatientTagMeta } from '../utils/patientTags';
import { createPatientIntakeSqlApi } from '../utils/sqlSyncClient';
import { generateLabTrackingCode } from '../data/labCatalog';
import {
  clearWorkflowDraft,
  loadWorkflowDraft,
  saveWorkflowDraft,
  TREATMENT_DRAFT_STORAGE_KEY,
} from '../utils/draftStorage';
import {
  detectTreatmentLabRequirement,
  getActiveClinicalContextForPatient,
  saveActiveClinicalContext,
  suggestNextClinicalProcedure,
} from '../utils/clinicalContextMemory';

interface PatientsAndTreatmentsModuleProps {
  mode: 'patients' | 'treatments';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
}

const AVATAR_COLORS = [
  'bg-emerald-500',
  'bg-pink-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-amber-500',
  'bg-teal-500',
  'bg-indigo-500',
  'bg-rose-500',
];

const LAB_STAGES_FA: Record<string, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال‌شده',
  try_in: 'پرو',
  received: 'دریافت‌شده',
  delivered: 'تحویل‌شده',
};

const IMPLANT_STAGES_FA: Record<string, string> = {
  planned: 'برنامه‌ریزی',
  surgery: 'جراحی',
  osseointegration: 'ادغام استخوان',
  healing: 'هیلینگ',
  impression: 'قالب‌گیری',
  lab: 'لابراتوار',
  delivered: 'تحویل روکش',
};

const TRT_STATUS_META: Record<Treatment['status'], { label: string; cls: string }> = {
  planned: { label: 'برنامه‌ریزی', cls: 'bg-sky-100 text-sky-700' },
  in_progress: { label: 'در حال انجام', cls: 'bg-amber-100 text-amber-800' },
  completed: { label: 'تکمیل‌شده', cls: 'bg-emerald-100 text-emerald-700' },
};

function shortToman(val: number): string {
  return `${formatPersianNumber(val)} ت`;
}

export const PatientsAndTreatmentsModule: React.FC<PatientsAndTreatmentsModuleProps> = ({
  mode,
  onBack,
  onNavigate,
}) => {
  const {
    patients,
    archivedPatients,
    appointments,
    treatments,
    labOrders,
    labs,
    implants,
    financials,
    inventory,
    services,
    staff,
    clinicName,
    reminderPrefs,
    totalCloudPatients,
    loadingMorePatients,
    loadMorePatientsCloud,
    searchPatientsCloud,
    treatmentsHasMore,
    loadingMoreTreatments,
    loadMoreTreatmentsCloud,
    searchTreatmentsCloud,
    hydratePatientDossier,
    getPatientDebtInfo,
    hasPermission,
    canEditLockedPrices,
    upsertPatient,
    restoreArchivedPatient,
    upsertAppointment,
    upsertTreatment,
    deleteTreatment,
    consumeInventoryForTreatment,
    upsertLabOrder,
    upsertImplant,
    activeStaff,
    isAdminUser,
    defaultDoctorIdForStaff,
    defaultDoctorNameForStaff,
    strictAdminOnlyEdit,
  } = useClinic();

  const canWritePatients = hasPermission('patients_write');
  const canWriteTreatments = hasPermission('treatments_write');
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const theme = MODULE_THEMES[mode];
  const [activeChip, setActiveChip] = useState<string>(
    mode === 'patients' ? 'list' : 'records'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [patientListFilter, setPatientListFilter] = useState<
    | 'all'
    | 'debtors'
    | 'checks'
    | 'installments'
    | 'alerts'
    | 'recall_due'
    | 'insurance'
    | 'incomplete_plan'
    | 'incomplete_profile'
    | 'inactive_6m'
    | 'tagged'
  >('all');
  const [newIntakeBusy, setNewIntakeBusy] = useState(false);
  const [newIntakeUrl, setNewIntakeUrl] = useState('');
  const [newIntakeCopied, setNewIntakeCopied] = useState(false);
  const [newIntakeError, setNewIntakeError] = useState('');
  const [patientSortBy, setPatientSortBy] = useState<'default' | 'debt_desc' | 'name_asc' | 'file_desc'>('default');
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'lab' | 'implant' | 'treatment' | 'appointment'>('all');
  const [trtStatusFilter, setTrtStatusFilter] = useState<'all' | Treatment['status']>('all');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [listViewMode, setListViewMode] = useSectionViewMode(mode, 'monthly');
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? '');
  const [selectedTooth, setSelectedTooth] = useState<string>('UR 1');
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [activeDetailPatientId, setActiveDetailPatientId] = useState<string | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<PatientHubTab>('info');
  const [patientSheetOpen, setPatientSheetOpen] = useState(false);
  const [patientSubSheet, setPatientSubSheet] = useState<
    null | 'medical' | 'insurance' | 'recall_extra'
  >(null);
  const [treatmentSheetOpen, setTreatmentSheetOpen] = useState(false);
  const [trtSubSheetOpen, setTrtSubSheetOpen] = useState(false);
  const [editingTreatmentId, setEditingTreatmentId] = useState<string | undefined>(undefined);
  const [sortWheelOpen, setSortWheelOpen] = useState(false);
  const [palmerPatientWheelOpen, setPalmerPatientWheelOpen] = useState(false);
  const [trtPatientWheelOpen, setTrtPatientWheelOpen] = useState(false);
  const [trtDoctorWheelOpen, setTrtDoctorWheelOpen] = useState(false);
  const [trtServiceWheelOpen, setTrtServiceWheelOpen] = useState(false);

  const activeDetailPatient = useMemo(
    () => (activeDetailPatientId ? patients.find((p) => p.id === activeDetailPatientId) ?? null : null),
    [patients, activeDetailPatientId]
  );

  const nextPatientFileNumber = useMemo(() => {
    let maxNum = 1044;
    [...patients, ...archivedPatients].forEach((p) => {
      const m = toEnglishDigits(p.fileNumber || '').match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n >= maxNum) maxNum = n;
      }
    });
    return `MN-${maxNum + 1}`;
  }, [patients, archivedPatients]);

  // Patient Form State (Frosted Sheet)
  const [editingPatientId, setEditingPatientId] = useState<string | undefined>(undefined);
  const [fileNumber, setFileNumber] = useState(nextPatientFileNumber);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [idType, setIdType] = useState<NonNullable<Patient['idType']>>('iranian');
  const [gender, setGender] = useState<NonNullable<Patient['gender']> | ''>('');
  const [nationalId, setNationalId] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [birthMonth, setBirthMonth] = useState<number | ''>('');
  const [birthDay, setBirthDay] = useState<number | ''>('');
  const [insurance, setInsurance] = useState('');
  const [insuranceDetail, setInsuranceDetail] = useState<PatientInsuranceDetail>({});
  const [medicalChecklist, setMedicalChecklist] = useState<PatientMedicalChecklist>({});
  const [medications, setMedications] = useState('');
  const [address, setAddress] = useState('');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [medicalHistoryStatus, setMedicalHistoryStatus] =
    useState<MedicalHistoryStatus>('not_collected');
  const [referralSource, setReferralSource] = useState('');
  const [referrerName, setReferrerName] = useState('');
  const [recallDateKey, setRecallDateKey] = useState('');
  const [recallMonths, setRecallMonths] = useState<number>(6);
  const [allowSharedFamilyPhone, setAllowSharedFamilyPhone] = useState(false);
  const [allowSimilarNamePatient, setAllowSimilarNamePatient] = useState(false);
  const [similarNameMatch, setSimilarNameMatch] = useState<Patient | null>(null);
  const [patientTrustState, setPatientTrustState] = useState<OperationTrustState>('IDLE');
  const [familyHeadId, setFamilyHeadId] = useState<string | undefined>(undefined);
  const [familyHeadName, setFamilyHeadName] = useState<string | undefined>(undefined);
  const [familyRelation, setFamilyRelation] = useState('');
  const [sharedPhoneMatch, setSharedPhoneMatch] = useState<Patient | null>(null);
  const [patientNotes, setPatientNotes] = useState('');
  const [patientFormError, setPatientFormError] = useState('');
  const [duplicateExistingPatient, setDuplicateExistingPatient] = useState<Patient | null>(null);
  const patientSubmitLockRef = useRef(false);
  const treatmentSubmitLockRef = useRef(false);
  const trtStatusActionLockRef = useRef<string | null>(null);
  const quickDossierActionLockRef = useRef(false);
  const [trtFormError, setTrtFormError] = useState('');
  const [isSavingPatient, setIsSavingPatient] = useState(false);
  const [isSavingTreatment, setIsSavingTreatment] = useState(false);
  const trtTrust = useOperationTrust('IDLE');

  // Treatment Form State (Frosted Sheet — starts unselected to prevent accidental submission)
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const isDoctorRole = activeStaff.role === 'doctor';
  const [visitPlannerOpen, setVisitPlannerOpen] = useState(false);
  const [visitPlannerPatient, setVisitPlannerPatient] = useState<Patient | null>(null);
  const [trtPatientId, setTrtPatientId] = useState('');
  const [trtDoctorId, setTrtDoctorId] = useState(isDoctorRole ? defaultDoctorIdForStaff : '');
  const [trtServiceId, setTrtServiceId] = useState('');
  const [trtTitle, setTrtTitle] = useState('');
  const [trtProcedureShort, setTrtProcedureShort] = useState('');
  const [trtDiagnosis, setTrtDiagnosis] = useState('');
  const [trtPlan, setTrtPlan] = useState('');
  const [trtDateKey, setTrtDateKey] = useState(getTodayJalaliKey());
  const [trtBasePrice, setTrtBasePrice] = useState<number>(0);
  const [trtDiscount, setTrtDiscount] = useState<number>(0);
  const [trtInsuranceShare, setTrtInsuranceShare] = useState<number>(0);
  const [trtInsuranceClaimStatus, setTrtInsuranceClaimStatus] = useState<
    NonNullable<Treatment['insuranceClaimStatus']>
  >('none');
  const [trtPaidAmount, setTrtPaidAmount] = useState<number>(0);
  const [trtPaymentMethod, setTrtPaymentMethod] = useState<'pos' | 'transfer' | 'cash' | ''>('');
  const [trtLabCost, setTrtLabCost] = useState<number>(0);
  const [trtMaterialCost, setTrtMaterialCost] = useState<number>(0);
  const [trtOtherCost, setTrtOtherCost] = useState<number>(0);
  const [trtStatus, setTrtStatus] = useState<'planned' | 'in_progress' | 'completed'>('planned');
  const [trtNotes, setTrtNotes] = useState('');
  const [trtConsumables, setTrtConsumables] = useState<
    Array<{ inventoryItemId: string; itemName: string; quantityPieces: number; unitName?: string }>
  >([]);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error' | 'pending'>('success');
  const setSuccessFeedback = (msg: string) => {
    setFeedbackTone('success');
    setFeedbackMsg(msg);
  };
  const setErrorFeedback = (msg: string) => {
    setFeedbackTone('error');
    setFeedbackMsg(msg);
  };
  const [linkedVisit, setLinkedVisit] = useState<VisitLink | null>(null);
  const [trtSurfaces, setTrtSurfaces] = useState<ToothSurfaceKey[]>([]);
  const [trtSurfaceMaterial, setTrtSurfaceMaterial] = useState<ToothSurfaceCondition>('composite');
  const [trtAutoSendToLab, setTrtAutoSendToLab] = useState(false);
  const [trtAutoLabManualOverride, setTrtAutoLabManualOverride] = useState(false);
  const [hasRestoredTrtDraft, setHasRestoredTrtDraft] = useState(false);
  const [lastSavedTrtHandoff, setLastSavedTrtHandoff] = useState<{
    patientId: string;
    patientName: string;
    toothPalmer: string;
    fullTitle: string;
    doctorName: string;
    remainingAmount: number;
    labCost: number;
  } | null>(null);
  const [lastSavedPatientHandoff, setLastSavedPatientHandoff] = useState<{
    patientId: string;
    fullName: string;
    phone: string;
    fileNumber: string;
  } | null>(null);
  const [completedTrtPopup, setCompletedTrtPopup] = useState<{
    patientId: string;
    patientName: string;
    patientPhone: string;
    toothPalmer: string;
    fullTitle: string;
    rawTitle: string;
    doctorName: string;
    remainingAmount: number;
    labCost: number;
    autoCreatedLabWorkType?: string;
    requiresLab?: boolean;
  } | null>(null);

  const detectedTrtLabReq = useMemo(
    () => detectTreatmentLabRequirement(trtTitle, trtLabCost),
    [trtTitle, trtLabCost]
  );

  useEffect(() => {
    if (trtAutoLabManualOverride) return;
    setTrtAutoSendToLab(detectedTrtLabReq.requiresLab);
  }, [detectedTrtLabReq.requiresLab, trtAutoLabManualOverride]);

  useEffect(() => {
    if (!treatmentSheetOpen || editingTreatmentId) return;
    const hasMeaningful =
      Boolean(trtPatientId) ||
      Boolean(selectedTooth.trim()) ||
      Boolean(trtTitle.trim()) ||
      trtBasePrice > 0 ||
      Boolean(trtDiagnosis.trim());
    if (!hasMeaningful) return;

    const timer = window.setTimeout(() => {
      saveWorkflowDraft(TREATMENT_DRAFT_STORAGE_KEY, {
        trtPatientId,
        trtDoctorId,
        trtServiceId,
        trtTitle,
        trtProcedureShort,
        selectedTooth,
        trtDiagnosis,
        trtPlan,
        trtDateKey,
        trtBasePrice,
        trtLabCost,
        trtMaterialCost,
        trtOtherCost,
        trtDiscount,
        trtInsuranceShare,
        trtPaidAmount,
        trtPaymentMethod,
        trtStatus,
        trtNotes,
        trtAutoSendToLab,
        trtSurfaces,
        trtSurfaceMaterial,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    treatmentSheetOpen,
    editingTreatmentId,
    trtPatientId,
    trtDoctorId,
    trtServiceId,
    trtTitle,
    trtProcedureShort,
    selectedTooth,
    trtDiagnosis,
    trtPlan,
    trtDateKey,
    trtBasePrice,
    trtLabCost,
    trtMaterialCost,
    trtOtherCost,
    trtDiscount,
    trtInsuranceShare,
    trtPaidAmount,
    trtPaymentMethod,
    trtStatus,
    trtNotes,
    trtAutoSendToLab,
    trtSurfaces,
    trtSurfaceMaterial,
  ]);

  const openPostTreatmentHandoff = (payload: {
    patientId: string;
    patientName: string;
    patientPhone: string;
    toothPalmer: string;
    fullTitle: string;
    rawTitle: string;
    doctorName: string;
    remainingAmount: number;
    labCost: number;
    autoCreatedLabWorkType?: string;
    requiresLab?: boolean;
  }) => {
    window.setTimeout(() => {
      setCompletedTrtPopup(payload);
    }, 80);
  };

  const jumpFromTreatmentToModule = (
    payload: {
      patientId: string;
      patientName: string;
      toothPalmer: string;
      fullTitle: string;
      doctorName: string;
      remainingAmount: number;
      labCost: number;
    },
    targetModule: 'finance' | 'lab' | 'implant'
  ) => {
    triggerHaptic('selection');
    sessionStorage.setItem(
      'minadental_focus_patient_module',
      JSON.stringify({
        patientId: payload.patientId,
        patientName: payload.patientName,
        targetModule,
        autoOpenNew: true,
        toothPalmer: payload.toothPalmer,
        doctorName: payload.doctorName,
        treatmentTitle: payload.fullTitle,
        remainingAmount: payload.remainingAmount,
        labCost: payload.labCost,
      })
    );
    onNavigate?.(targetModule);
  };

  useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_treatment');
    if (!raw) return;
    sessionStorage.removeItem('minadental_focus_patient_treatment');
    try {
      const payload = JSON.parse(raw) as {
        appointmentId?: string;
        dateKey?: string;
        time?: string;
        patientId?: string;
        patientName?: string;
        toothPalmer?: string;
        reason?: string;
        sessionStep?: string;
        doctorName?: string;
        unitName?: string;
      };
      const matchedPat = patients.find(
        (p) =>
          Boolean(payload.patientId && p.id === payload.patientId)
      );
      if (mode === 'treatments' && payload.appointmentId) {
        const link = {id:payload.appointmentId, patientId:payload.patientId || '',
          doctorName:payload.doctorName || '', dateKey:payload.dateKey || '', time:payload.time || ''};
        if (!matchedPat || !visitMatches(link,appointments.find(a=>a.id===link.id))) {
          setErrorFeedback('پرونده یا نوبت تغییر کرده یا هنوز بارگذاری نشده است. از تقویم دوباره آن را انتخاب کنید.');
          return;
        }
        setLinkedVisit(link);
        setSelectedTooth(payload.toothPalmer?.trim() || '');
        setTrtSurfaces([]);
      }
      if (matchedPat) {
        setSelectedPatientId(matchedPat.id);
        setTrtPatientId(matchedPat.id);
        if (mode === 'patients') {
          setActiveDetailTab('info');
          setActiveDetailPatientId(matchedPat.id);
        }
      }
      if (payload.doctorName) {
        const matchedDoc = doctors.find((d) => d.name.trim() === payload.doctorName?.trim());
        if (matchedDoc) setTrtDoctorId(matchedDoc.id);
      }
      if (payload.toothPalmer) {
        setSelectedTooth(payload.toothPalmer);
        const existingSurf = matchedPat?.toothSurfaceMap?.[payload.toothPalmer];
        if (existingSurf) {
          const keys = (['M', 'O', 'D', 'B', 'L'] as ToothSurfaceKey[]).filter(
            (k) => existingSurf[k] && existingSurf[k] !== 'healthy'
          );
          setTrtSurfaces(keys);
        }
      }
      if (payload.reason) {
        const tag = inferClinicalProcedureTag(payload.reason, undefined, payload.toothPalmer);
        if (tag) {
          setTrtProcedureShort(tag.shortLabel);
          const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === tag.shortLabel);
          if (preset && preset.defaultPrice > 0) setTrtBasePrice(preset.defaultPrice);
          if (preset && preset.defaultLabCost > 0) setTrtLabCost(preset.defaultLabCost);
        }
        const matchedSrv = services.find(
          (s) => s.title.trim() === payload.reason?.trim()
        );
        if (matchedSrv) {
          setTrtServiceId(matchedSrv.id);
          setTrtBasePrice(matchedSrv.price);
          setTrtLabCost(matchedSrv.defaultLabCost);
        }
        setTrtTitle(payload.reason);
      }
      if (mode === 'treatments') {
        setTreatmentSheetOpen(true);
      }
    } catch {
      // ignore invalid payload
    }
  }, [patients, doctors, services, mode, appointments]);

  useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_module');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        patientId?: string;
        patientName?: string;
        targetModule?: ModuleId;
        openDossier?: boolean;
        initialTab?: PatientHubTab;
      };
      if (payload.targetModule && payload.targetModule !== mode) return;
      sessionStorage.removeItem('minadental_focus_patient_module');
      if (payload.patientName && !payload.openDossier) {
        setSearchQuery(payload.patientName);
      }
      if (payload.patientId) {
        setSelectedPatientId(payload.patientId);
        setTrtPatientId(payload.patientId);
        if (payload.openDossier && mode === 'patients') {
          setActiveDetailTab(payload.initialTab || 'info');
          setActiveDetailPatientId(payload.patientId);
          void hydratePatientDossier(payload.patientId);
        }
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode, hydratePatientDossier]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const timer = window.setTimeout(() => {
      if (mode === 'patients') {
        void searchPatientsCloud(q);
      } else {
        void searchTreatmentsCloud(q);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [mode, searchQuery, searchPatientsCloud, searchTreatmentsCloud]);

  const matchPatientRecord = (
    p: Patient,
    rec: { patientId?: string; patientName?: string; patientPhone?: string }
  ) => {
    return Boolean(p.id && rec.patientId === p.id);
  };

  const activeWorkflowCount =
    labOrders.length +
    implants.length +
    treatments.filter((t) => t.status !== 'completed').length;
  const palmerRecordCount = useMemo(() => {
    const teethSet = new Set<string>();
    treatments.forEach((t) => {
      if (t.toothPalmer) teethSet.add(`${t.patientId}:${t.toothPalmer}`);
    });
    implants.forEach((i) => {
      if (i.toothPalmer) teethSet.add(`${i.patientId}:${i.toothPalmer}`);
    });
    labOrders.forEach((l) => {
      if (l.toothPalmer) teethSet.add(`${l.patientId}:${l.toothPalmer}`);
    });
    patients.forEach((p) => {
      if (p.toothStatuses) {
        Object.keys(p.toothStatuses).forEach((code) => teethSet.add(`${p.id}:${code}`));
      }
    });
    return teethSet.size;
  }, [treatments, implants, labOrders, patients]);

  const chips: ModuleChip[] =
    mode === 'patients'
      ? [
          { id: 'list', label: 'بیماران', count: totalCloudPatients ?? patients.length },
          { id: 'palmer', label: 'چارت پالمر', count: palmerRecordCount },
          { id: 'timeline', label: 'روندها', count: activeWorkflowCount },
          ...(isAdminUser
            ? [
                {
                  id: 'archive',
                  label: 'بایگانی',
                  count: archivedPatients.length,
                },
              ]
            : []),
        ]
      : [
          { id: 'records', label: 'درمان‌ها', count: treatments.length },
          { id: 'catalog', label: 'تعرفه‌ها', count: services.length },
        ];

  const patientFilterCounts = useMemo(() => {
    const todayKey = getTodayJalaliKey();
    let debtors = 0;
    let checks = 0;
    let installments = 0;
    let alerts = 0;
    let recall_due = 0;
    let insurance = 0;
    let incomplete_plan = 0;
    let incomplete_profile = 0;
    let inactive_6m = 0;
    let tagged = 0;

    for (const p of patients) {
      if (getPatientDebtInfo(p.id, p.fullName, p.phone).totalDebt > 0) debtors += 1;
      const pFins = financials.filter((f) => matchPatientRecord(p, f));
      if (
        pFins.some(
          (f) =>
            (f.kind === 'check' || f.kind === 'guarantee_check') &&
            f.status !== 'paid' &&
            f.status !== 'returned'
        )
      ) {
        checks += 1;
      }
      if (pFins.some((f) => f.kind === 'installment' && f.status !== 'paid')) {
        installments += 1;
      }
      const hasChecklist = Boolean(
        p.medicalChecklist && Object.values(p.medicalChecklist).some(Boolean)
      );
      if (
        hasChecklist ||
        Boolean(p.medicalAlerts && p.medicalAlerts.trim() && p.medicalAlerts !== 'ندارد')
      ) {
        alerts += 1;
      }
      if (p.recallDateKey && p.recallDateKey <= todayKey) recall_due += 1;
      const hasInsMeta = Boolean(
        (p.insurance && p.insurance !== 'آزاد' && !p.insurance.startsWith('آزاد')) ||
          (p.insuranceDetail?.baseInsurer && !p.insuranceDetail.baseInsurer.startsWith('آزاد')) ||
          (p.insuranceDetail?.supplementaryInsurer &&
            p.insuranceDetail.supplementaryInsurer !== 'ندارد')
      );
      const hasInsClaim = treatments.some(
        (t) => matchPatientRecord(p, t) && (t.insuranceShare || 0) > 0
      );
      if (hasInsMeta || hasInsClaim) insurance += 1;
      if (treatments.some((t) => matchPatientRecord(p, t) && t.status === 'planned')) {
        incomplete_plan += 1;
      }
      if (
        getPatientLastVisitInfo({
          patient: p,
          treatments,
          appointments,
          todayKey,
        }).isInactive6Months
      ) {
        inactive_6m += 1;
      }
      if (p.tags && p.tags.length > 0) tagged += 1;
      if (
        !String(p.nationalId || '').trim() ||
        !p.gender ||
        !isValidIranianMobile(p.phone || '')
      ) {
        incomplete_profile += 1;
      }
    }

    return {
      all: patients.length,
      debtors,
      checks,
      installments,
      alerts,
      recall_due,
      insurance,
      incomplete_plan,
      inactive_6m,
      tagged,
      incomplete_profile,
    };
  }, [patients, financials, treatments, appointments, getPatientDebtInfo]);

  const filteredPatients = useMemo(() => {
    const todayKey = getTodayJalaliKey();
    const q = normalizePersianSearch(searchQuery);
    const list = patients.filter((p) => {
      if (q) {
        const hit =
          matchesPersianSearch(p.fullName, q) ||
          matchesPersianSearch(p.fileNumber, q) ||
          matchesPersianSearch(p.phone, q) ||
          matchesPersianSearch(p.secondaryPhone, q) ||
          matchesPersianSearch(p.nationalId, q);
        if (!hit) return false;
      }
      if (patientListFilter === 'debtors') {
        return getPatientDebtInfo(p.id, p.fullName, p.phone).totalDebt > 0;
      }
      if (patientListFilter === 'checks') {
        return financials.some(
          (f) =>
            matchPatientRecord(p, f) &&
            (f.kind === 'check' || f.kind === 'guarantee_check') &&
            f.status !== 'paid' &&
            f.status !== 'returned'
        );
      }
      if (patientListFilter === 'installments') {
        return financials.some(
          (f) => matchPatientRecord(p, f) && f.kind === 'installment' && f.status !== 'paid'
        );
      }
      if (patientListFilter === 'alerts') {
        const hasChecklist = Boolean(
          p.medicalChecklist && Object.values(p.medicalChecklist).some(Boolean)
        );
        return (
          hasChecklist ||
          Boolean(p.medicalAlerts && p.medicalAlerts.trim() && p.medicalAlerts !== 'ندارد')
        );
      }
      if (patientListFilter === 'recall_due') {
        return Boolean(p.recallDateKey && p.recallDateKey <= todayKey);
      }
      if (patientListFilter === 'insurance') {
        const hasInsMeta = Boolean(
          (p.insurance && p.insurance !== 'آزاد' && !p.insurance.startsWith('آزاد')) ||
            (p.insuranceDetail?.baseInsurer && !p.insuranceDetail.baseInsurer.startsWith('آزاد')) ||
            (p.insuranceDetail?.supplementaryInsurer &&
              p.insuranceDetail.supplementaryInsurer !== 'ندارد')
        );
        const hasInsClaim = treatments.some(
          (t) => matchPatientRecord(p, t) && (t.insuranceShare || 0) > 0
        );
        return hasInsMeta || hasInsClaim;
      }
      if (patientListFilter === 'incomplete_plan') {
        return treatments.some((t) => matchPatientRecord(p, t) && t.status === 'planned');
      }
      if (patientListFilter === 'incomplete_profile') {
        return (
          !String(p.nationalId || '').trim() ||
          !p.gender ||
          !isValidIranianMobile(p.phone || '')
        );
      }
      if (patientListFilter === 'inactive_6m') {
        return getPatientLastVisitInfo({
          patient: p,
          treatments,
          appointments,
          todayKey,
        }).isInactive6Months;
      }
      if (patientListFilter === 'tagged') {
        return Boolean(p.tags && p.tags.length > 0);
      }
      return true;
    });

    if (patientSortBy === 'default') return list;
    return [...list].sort((a, b) => {
      if (patientSortBy === 'debt_desc') {
        return (
          getPatientDebtInfo(b.id, b.fullName, b.phone).totalDebt -
          getPatientDebtInfo(a.id, a.fullName, a.phone).totalDebt
        );
      }
      if (patientSortBy === 'name_asc') {
        return a.fullName.localeCompare(b.fullName, 'fa');
      }
      const numA = parseInt(toEnglishDigits(a.fileNumber).replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(toEnglishDigits(b.fileNumber).replace(/\D/g, ''), 10) || 0;
      return numB - numA;
    });
  }, [
    patients,
    searchQuery,
    patientListFilter,
    patientSortBy,
    financials,
    treatments,
    appointments,
    getPatientDebtInfo,
  ]);

  const filteredTreatments = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return treatments.filter((t) => {
      if (trtStatusFilter !== 'all' && t.status !== trtStatusFilter) return false;
      if (!q) return true;
      return (
        matchesPersianSearch(t.patientName, q) ||
        matchesPersianSearch(t.title, q) ||
        matchesPersianSearch(t.diagnosis, q) ||
        matchesPersianSearch(t.doctorName, q) ||
        matchesPersianSearch(t.toothPalmer, q)
      );
    });
  }, [treatments, trtStatusFilter, searchQuery]);

  const treatmentStats = useMemo(() => {
    const activeTrts = treatments.filter((t) => t.status !== 'planned');
    const doctorFee = activeTrts.reduce((s, t) => s + t.basePrice, 0);
    const labTotal = activeTrts.reduce((s, t) => s + t.labCost, 0);
    const materialTotal = activeTrts.reduce((s, t) => s + (t.materialCost ?? 0), 0);
    const total = activeTrts.reduce(
      (s, t) => s + Math.max(0, t.finalPrice - Math.min(t.finalPrice, Math.max(0, t.insuranceShare || 0))),
      0
    );
    const paid = activeTrts.reduce((s, t) => s + t.paidAmount, 0);
    const remaining = Math.max(0, total - paid);
    return { doctorFee, labTotal, materialTotal, total, paid, remaining };
  }, [treatments]);

  const matchedSearchDebtors = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return filteredPatients
      .map((p) => ({
        patient: p,
        debt: getPatientDebtInfo(p.id, p.fullName, p.phone),
      }))
      .filter((x) => x.debt.totalDebt > 0);
  }, [searchQuery, filteredPatients, getPatientDebtInfo]);

  const selectedPatientTeeth = useMemo(() => {
    const activePid = selectedPatientId || trtPatientId;
    const pat = patients.find((p) => p.id === activePid);
    const patTrts = treatments.filter((t) => (pat ? matchPatientRecord(pat, t) : t.patientId === activePid));
    const patImps = implants.filter((im) => (pat ? matchPatientRecord(pat, im) : im.patientId === activePid));
    const patLabs = labOrders.filter((l) => (pat ? matchPatientRecord(pat, l) : l.patientId === activePid));

    const map: Record<string, TreatedToothInfo> = {};
    const codes = new Set<string>([
      ...patTrts.map((t) => t.toothPalmer).filter(Boolean),
      ...patImps.map((i) => i.toothPalmer).filter(Boolean),
      ...patLabs.map((l) => l.toothPalmer).filter(Boolean),
      ...Object.keys(pat?.toothStatuses || {}),
    ]);
    codes.forEach((code) => {
      const tList = patTrts.filter((t) => t.toothPalmer === code);
      const iList = patImps.filter((i) => i.toothPalmer === code);
      const lList = patLabs.filter((l) => l.toothPalmer === code);
      const count = tList.length + iList.length + lList.length;
      const manualCat = pat?.toothStatuses?.[code] as ToothClinicalCategory | undefined;
      if (count === 0 && (!manualCat || manualCat === 'healthy')) return;
      const status: Treatment['status'] = tList.some((x) => x.status === 'in_progress')
        ? 'in_progress'
        : tList.some((x) => x.status === 'planned')
        ? 'planned'
        : 'completed';
      map[code] = {
        count,
        status,
        category: manualCat || inferToothClinicalCategory(tList, iList, lList),
        manualStatus: Boolean(manualCat),
      };
    });
    return map;
  }, [patients, treatments, implants, labOrders, selectedPatientId, trtPatientId]);

  const openNewPatientSheet = () => {
    setEditingPatientId(undefined);
    setFileNumber(nextPatientFileNumber);
    setFullName('');
    setPhone('');
    setSecondaryPhone('');
    setIdType('iranian');
    setGender('');
    setNationalId('');
    setBirthYear('');
    setBirthMonth('');
    setBirthDay('');
    setInsurance('');
    setInsuranceDetail({ baseInsurer: IRAN_BASE_INSURANCES[0], supplementaryInsurer: 'ندارد' });
    setMedicalChecklist({});
    setMedications('');
    setAddress('');
    setMedicalAlerts('');
    setMedicalHistoryStatus('not_collected');
    setReferralSource('');
    setReferrerName('');
    setRecallDateKey('');
    setRecallMonths(6);
    setAllowSharedFamilyPhone(false);
    setAllowSimilarNamePatient(false);
    setSimilarNameMatch(null);
    setPatientTrustState('IDLE');
    setFamilyHeadId(undefined);
    setFamilyHeadName(undefined);
    setFamilyRelation('');
    setSharedPhoneMatch(null);
    setPatientNotes('');
    setPatientFormError('');
    setDuplicateExistingPatient(null);
    setPatientSheetOpen(true);
  };

  const handleEditPatient = (p: Patient) => {
    setEditingPatientId(p.id);
    setFileNumber(p.fileNumber);
    setFullName(p.fullName);
    setPhone(p.phone);
    setSecondaryPhone(p.secondaryPhone ?? '');
    setIdType(p.idType ?? 'iranian');
    setGender(p.gender ?? '');
    setNationalId(p.nationalId);
    setBirthYear(p.birthYear);
    setBirthMonth(p.birthMonth ?? '');
    setBirthDay(p.birthDay ?? '');
    setInsurance(p.insurance ?? '');
    setInsuranceDetail(
      p.insuranceDetail ?? {
        baseInsurer: p.insurance || IRAN_BASE_INSURANCES[0],
        supplementaryInsurer: 'ندارد',
      }
    );
    setMedicalChecklist(p.medicalChecklist ?? {});
    setMedications(p.medications ?? '');
    setAddress(p.address ?? '');
    const medSummary = getPatientMedicalAlertsSummary(p);
    setMedicalAlerts(medSummary.freeText);
    setMedicalHistoryStatus(medSummary.medicalHistoryStatus);
    setReferralSource(p.referralSource ?? '');
    setReferrerName(p.referrerName ?? '');
    setRecallDateKey(p.recallDateKey ?? '');
    setRecallMonths(p.recallMonths ?? 6);
    setAllowSharedFamilyPhone(Boolean(p.familyHeadId));
    setAllowSimilarNamePatient(false);
    setSimilarNameMatch(null);
    setPatientTrustState('IDLE');
    setFamilyHeadId(p.familyHeadId);
    setFamilyHeadName(p.familyHeadName);
    setFamilyRelation(p.familyRelation ?? '');
    setSharedPhoneMatch(null);
    setPatientNotes(p.notes);
    setPatientFormError('');
    setDuplicateExistingPatient(null);
    setPatientSheetOpen(true);
  };

  const patientDocument = validatePatientDocument(idType, nationalId, true);

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (patientSubmitLockRef.current) return;
    setPatientFormError('');
    setDuplicateExistingPatient(null);
    setSharedPhoneMatch(null);
    setSimilarNameMatch(null);
    setPatientTrustState('VALIDATING');

    const cleanName = fullName.trim();
    const cleanPhone = normalizeIranianMobile(phone);
    const cleanSecondary = toEnglishDigits(secondaryPhone.trim()).replace(/[\s\-()]/g, '');

    const cleanFileNo = toEnglishDigits(fileNumber.trim()).toUpperCase();
    const cleanBirth = toEnglishDigits(birthYear.trim()).replace(/\D/g, '');

    if (!cleanName) {
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError('نام و نام خانوادگی بیمار الزامی است.');
      return;
    }
    if (!isValidIranianMobile(cleanPhone)) {
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError('شماره موبایل معتبر ۱۱ رقمی با شروع ۰۹ وارد کنید (مثلاً 09123456789).');
      return;
    }
    if (!patientDocument.ok) {
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError(patientDocument.message);
      return;
    }
    const cleanNat = patientDocument.value;
    if (!cleanFileNo) {
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError('شماره پرونده بیمار الزامی است.');
      return;
    }
    if (!gender) {
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError('انتخاب جنسیت بیمار (خانم / آقا) الزامی است.');
      return;
    }
    if (cleanBirth && calculateJalaliAge(cleanBirth) === null) {
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError('سال تولد شمسی ۴ رقمی معتبر وارد کنید (مثلاً ۱۳۷۰).');
      return;
    }

    const candidates = findSimilarPatientCandidates(
      {
        editingId: editingPatientId,
        fullName: cleanName,
        phone: cleanPhone,
        secondaryPhone: cleanSecondary,
        nationalId: cleanNat,
        fileNumber: cleanFileNo,
      },
      [...patients, ...archivedPatients]
    );

    const dupNatCandidate = candidates.find((c) => c.reasons.includes('exact_national_id'));
    if (dupNatCandidate) {
      const dupNat = dupNatCandidate.patient;
      setDuplicateExistingPatient(dupNat);
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError(
        `بیماری با این کد ملی/شناسه قبلاً ثبت شده است: ${dupNat.fullName} (پرونده ${dupNat.fileNumber}).`
      );
      return;
    }

    const dupFileCandidate = candidates.find((c) => c.reasons.includes('exact_file_number'));
    if (dupFileCandidate) {
      const dupFile = dupFileCandidate.patient;
      setDuplicateExistingPatient(dupFile);
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError(
        `شماره پرونده «${cleanFileNo}» قبلاً برای «${dupFile.fullName}» ثبت شده است. شماره پرونده دیگری وارد کنید.`
      );
      return;
    }

    const dupPhoneCandidate = candidates.find(
      (c) => c.reasons.includes('exact_phone') || c.reasons.includes('shared_secondary_phone')
    );
    const dupPhone = dupPhoneCandidate?.patient;
    if (dupPhone && !allowSharedFamilyPhone) {
      setSharedPhoneMatch(dupPhone);
      setDuplicateExistingPatient(dupPhone);
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError(
        dupPhoneCandidate.reasons.includes('shared_secondary_phone')
          ? `این شماره تماس به‌عنوان شماره همراه دوم یا اصلی برای «${dupPhone.fullName}» (پرونده ${dupPhone.fileNumber}) ثبت شده است. برای جلوگیری از تکراری شدن، پرونده موجود را باز کنید یا به‌عنوان عضو خانواده ثبت کنید.`
          : `این شماره موبایل قبلاً برای «${dupPhone.fullName}» (پرونده ${dupPhone.fileNumber}) ثبت شده است. اگر این بیمار فرزند یا عضو خانواده ایشان است، دکمه ثبت به‌عنوان عضو خانواده را بزنید.`
      );
      return;
    }

    const similarCandidate = candidates.find((c) => c.reasons.includes('similar_name'));
    if (similarCandidate && !allowSimilarNamePatient) {
      setSimilarNameMatch(similarCandidate.patient);
      setDuplicateExistingPatient(similarCandidate.patient);
      setPatientTrustState('VALIDATION_ERROR');
      setPatientFormError(
        `پرونده مشابهی با نام «${similarCandidate.patient.fullName}» (پرونده ${similarCandidate.patient.fileNumber}) یافت شد. ادغام خودکار انجام نمی‌شود؛ یکی از گزینه‌های زیر را انتخاب کنید.`
      );
      return;
    }

    const combinedInsurance = [
      insuranceDetail.baseInsurer && !insuranceDetail.baseInsurer.startsWith('آزاد')
        ? insuranceDetail.baseInsurer
        : '',
      insuranceDetail.supplementaryInsurer && insuranceDetail.supplementaryInsurer !== 'ندارد'
        ? insuranceDetail.supplementaryInsurer
        : '',
    ]
      .filter(Boolean)
      .join(' + ') || insurance.trim() || undefined;

    const checklistLabels: string[] = [];
    if (medicalChecklist.pregnantOrNursing) checklistLabels.push('بارداری/شیردهی');
    if (medicalChecklist.hypertension) checklistLabels.push('فشار خون');
    if (medicalChecklist.diabetes) checklistLabels.push('دیابت');
    if (medicalChecklist.heartOrValve) checklistLabels.push('بیماری قلبی');
    if (medicalChecklist.bloodThinners) checklistLabels.push('رقیق‌کننده خون');
    if (medicalChecklist.bisphosphonates) checklistLabels.push('بیس‌فسفونات');
    if (medicalChecklist.infectiousRisk) checklistLabels.push('احتیاط عفونی');
    if (medicalChecklist.anestheticAllergy) checklistLabels.push('حساسیت بی‌حسی');
    if (medicalChecklist.penicillinAllergy) checklistLabels.push('حساسیت پنی‌سیلین');
    if (medicalChecklist.asthmaOrEpilepsy) checklistLabels.push('آسم/صرع');

    const hasAnyMedContent =
      checklistLabels.length > 0 || Boolean(medicalAlerts.trim()) || Boolean(medications.trim());
    const finalMedicalHistoryStatus: MedicalHistoryStatus = hasAnyMedContent
      ? medicalHistoryStatus === 'needs_doctor_review'
        ? 'needs_doctor_review'
        : 'has_history'
      : medicalHistoryStatus === 'confirmed_none' || medicalHistoryStatus === 'needs_doctor_review'
      ? medicalHistoryStatus
      : 'not_collected';
    const finalMedicalAlerts =
      medicalAlerts.trim() || (checklistLabels.length > 0 ? checklistLabels.join('، ') : '');

    const prevPatient = editingPatientId
      ? patients.find((p) => p.id === editingPatientId)
      : undefined;
    patientSubmitLockRef.current = true;
    setIsSavingPatient(true);
    setPatientTrustState('SUBMITTING');
    try {
      let confirmed = false;
      let pendingAppointments = 0;
      const saved = await upsertPatient({
        id: editingPatientId,
        fileNumber: cleanFileNo,
        fullName: cleanName,
        phone: cleanPhone,
        secondaryPhone: cleanSecondary || undefined,
        idType,
        gender: gender || undefined,
        nationalId: cleanNat,
        birthYear: cleanBirth,
        birthMonth: birthMonth ? Number(birthMonth) : undefined,
        birthDay: birthDay ? Number(birthDay) : undefined,
        insurance: combinedInsurance,
        insuranceDetail:
          Object.values(insuranceDetail).some((v) => v !== undefined && v !== '' && v !== 'ندارد')
            ? insuranceDetail
            : undefined,
        medicalChecklist: Object.values(medicalChecklist).some(Boolean)
          ? medicalChecklist
          : undefined,
        medications: medications.trim() || undefined,
        address: address.trim() || undefined,
        medicalAlerts: finalMedicalAlerts,
        medicalHistoryStatus: finalMedicalHistoryStatus,
        referralSource: referralSource || undefined,
        referrerName: referrerName.trim() || undefined,
        familyHeadId: allowSharedFamilyPhone ? familyHeadId || dupPhone?.id : undefined,
        familyHeadName: allowSharedFamilyPhone ? familyHeadName || dupPhone?.fullName : undefined,
        familyRelation: allowSharedFamilyPhone ? familyRelation.trim() || 'عضو خانواده' : undefined,
        recallDateKey: recallDateKey || undefined,
        recallMonths: recallDateKey ? recallMonths : undefined,
        notes: patientNotes.trim(),
      }, { onSaved: result => { confirmed = result === 'ok'; } });
      // Cascade updated name / phone to active future appointments so SMS reminders stay accurate
      let syncedApts = 0;
      if (
        prevPatient &&
        (prevPatient.fullName !== saved.fullName || prevPatient.phone !== saved.phone)
      ) {
        const activeToSync = appointments.filter(
          (a) =>
            a.patientId === saved.id &&
            a.status !== 'cancelled' &&
            a.status !== 'no_show' &&
            a.status !== 'completed' &&
            (a.patientName !== saved.fullName || a.patientPhone !== saved.phone)
        );
        for (const apt of activeToSync) {
          try {
            await upsertAppointment(
              { ...apt, patientName: saved.fullName, patientPhone: saved.phone },
              { skipConfirmation: true, onSaved: result => {
                if (result === 'ok') syncedApts += 1;
                else pendingAppointments += 1;
              } }
            );
          } catch {
            pendingAppointments += 1;
          }
        }
      }
      setPatientTrustState(confirmed ? 'SERVER_CONFIRMED' : mapWriteOutcomeToTrustState('offline_queued'));
      setPatientSheetOpen(false);
      setSelectedPatientId(saved.id);
      setLastSavedTrtHandoff(null);
      setLastSavedPatientHandoff({
        patientId: saved.id,
        fullName: saved.fullName,
        phone: saved.phone,
        fileNumber: saved.fileNumber,
      });
      if (!confirmed || pendingAppointments > 0) {
        setFeedbackTone('pending');
        setFeedbackMsg([
          confirmed ? 'پرونده در سرور ثبت شد.' : 'پرونده روی دستگاه ذخیره شد و در صف همگام‌سازی است. دوباره ثبت نکنید.',
          pendingAppointments ? 'تغییرات ' + toPersianDigits(pendingAppointments) + ' نوبت هنوز تأیید نشده است.' : '',
        ].filter(Boolean).join(' '));
      } else setSuccessFeedback(
        syncedApts > 0
          ? `پرونده ${saved.fullName} (شماره ${toPersianDigits(saved.fileNumber)}) ذخیره و ${toPersianDigits(syncedApts)} نوبت فعال همگام‌سازی شد.`
          : `پرونده ${saved.fullName} (شماره ${toPersianDigits(saved.fileNumber)}) ذخیره شد.`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        setPatientTrustState(mapWriteOutcomeToTrustState('cancelled'));
        return;
      }
      if (err instanceof Error && err.message === 'CONFLICT_STALE_VERSION') {
        setPatientTrustState(mapWriteOutcomeToTrustState('conflict'));
        setPatientFormError(
          'تعارض نسخه رخ داد — پرونده در دستگاه دیگری تغییر کرده است. ابتدا تعارض را بررسی کنید.'
        );
        setErrorFeedback('تعارض نسخه در ذخیره پرونده بیمار.');
        return;
      }
      if (err instanceof Error && /timeout/i.test(err.message)) {
        setPatientTrustState(mapWriteOutcomeToTrustState('timeout'));
        setPatientFormError(
          'پاسخ سرور دریافت نشد (نتیجه نامشخص). پیش از ثبت دوباره، فهرست بیماران را بررسی کنید.'
        );
        setErrorFeedback('نتیجه ذخیره پرونده نامشخص است — نیاز به بررسی.');
        return;
      }
      setPatientTrustState('FAILED');
      setPatientFormError('ذخیره پرونده بیمار تکمیل نشد. لطفاً دوباره تلاش کنید.');
      setErrorFeedback('ذخیره پرونده بیمار تکمیل نشد.');
    } finally {
      patientSubmitLockRef.current = false;
      setIsSavingPatient(false);
    }
  };

  const applyPatientContextMemory = (pid: string) => {
    if (!pid) return;
    const pat = patients.find((p) => p.id === pid);
    const savedCtx = getActiveClinicalContextForPatient(pid, pat?.fullName);
    const pTrts = treatments
      .filter((t) => (pat ? matchPatientRecord(pat, t) : t.patientId === pid))
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    const latestTrt = pTrts[0];

    if (!selectedTooth.trim()) {
      const ctxTooth = savedCtx?.toothPalmer || latestTrt?.toothPalmer || '';
      if (ctxTooth) {
        setSelectedTooth(ctxTooth);
        const existingSurf = pat?.toothSurfaceMap?.[ctxTooth];
        if (existingSurf) {
          const keys = (['M', 'O', 'D', 'B', 'L'] as ToothSurfaceKey[]).filter(
            (k) => existingSurf[k] && existingSurf[k] !== 'healthy'
          );
          setTrtSurfaces(keys);
        }
      }
    }
    if (!trtDoctorId && !isDoctorRole) {
      const ctxDocId =
        savedCtx?.doctorId ||
        latestTrt?.doctorId ||
        doctors.find((d) => d.name === savedCtx?.doctorName)?.id ||
        '';
      if (ctxDocId) setTrtDoctorId(ctxDocId);
    }
  };

  const resetTreatmentSheetFields = (prefillPatientId?: string, keepCurrentTooth = false) => {
    setLinkedVisit(null);
    setEditingTreatmentId(undefined);
    setTrtPatientId(prefillPatientId || '');
    setTrtDoctorId(isDoctorRole ? defaultDoctorIdForStaff : '');
    setTrtServiceId('');
    setTrtTitle('');
    setTrtProcedureShort('');
    if (!keepCurrentTooth) setSelectedTooth('');
    setTrtDiagnosis('');
    setTrtPlan('');
    setTrtDateKey(getTodayJalaliKey());
    setTrtBasePrice(0);
    setTrtLabCost(0);
    setTrtMaterialCost(0);
    setTrtOtherCost(0);
    setTrtDiscount(0);
    setTrtInsuranceShare(0);
    setTrtInsuranceClaimStatus('none');
    setTrtPaidAmount(0);
    setTrtPaymentMethod('');
    setTrtStatus('planned');
    setTrtNotes('');
    setTrtConsumables([]);
    setTrtSurfaces([]);
    setTrtSurfaceMaterial('composite');
    setTrtAutoSendToLab(false);
    setTrtAutoLabManualOverride(false);
    setHasRestoredTrtDraft(false);
    if (prefillPatientId) applyPatientContextMemory(prefillPatientId);
  };

  const openNewTreatmentSheet = (prefillPatientId?: string, keepCurrentTooth = false) => {
    setLinkedVisit(null);
    const draftEnv = loadWorkflowDraft<{
      trtPatientId?: string;
      trtDoctorId?: string;
      trtServiceId?: string;
      trtTitle?: string;
      trtProcedureShort?: string;
      selectedTooth?: string;
      trtDiagnosis?: string;
      trtPlan?: string;
      trtDateKey?: string;
      trtBasePrice?: number;
      trtLabCost?: number;
      trtMaterialCost?: number;
      trtOtherCost?: number;
      trtDiscount?: number;
      trtInsuranceShare?: number;
      trtPaidAmount?: number;
      trtPaymentMethod?: 'pos' | 'transfer' | 'cash' | '';
      trtStatus?: 'planned' | 'in_progress' | 'completed';
      trtNotes?: string;
      trtAutoSendToLab?: boolean;
      trtSurfaces?: ToothSurfaceKey[];
      trtSurfaceMaterial?: ToothSurfaceCondition;
    }>(TREATMENT_DRAFT_STORAGE_KEY);

    if (
      draftEnv?.payload &&
      (!prefillPatientId || !draftEnv.payload.trtPatientId || draftEnv.payload.trtPatientId === prefillPatientId)
    ) {
      const d = draftEnv.payload;
      setEditingTreatmentId(undefined);
      setTrtPatientId(prefillPatientId || d.trtPatientId || '');
      setTrtDoctorId(d.trtDoctorId || (isDoctorRole ? defaultDoctorIdForStaff : ''));
      setTrtServiceId(d.trtServiceId || '');
      setTrtTitle(d.trtTitle || '');
      setTrtProcedureShort(d.trtProcedureShort || '');
      if (!keepCurrentTooth) setSelectedTooth(d.selectedTooth || '');
      setTrtDiagnosis(d.trtDiagnosis || '');
      setTrtPlan(d.trtPlan || '');
      setTrtDateKey(d.trtDateKey || getTodayJalaliKey());
      setTrtBasePrice(d.trtBasePrice || 0);
      setTrtLabCost(d.trtLabCost || 0);
      setTrtMaterialCost(d.trtMaterialCost || 0);
      setTrtOtherCost(d.trtOtherCost || 0);
      setTrtDiscount(d.trtDiscount || 0);
      setTrtInsuranceShare(d.trtInsuranceShare || 0);
      setTrtInsuranceClaimStatus((d.trtInsuranceShare || 0) > 0 ? 'pending' : 'none');
      setTrtPaidAmount(d.trtPaidAmount || 0);
      setTrtPaymentMethod(d.trtPaymentMethod || '');
      setTrtStatus(d.trtStatus || 'planned');
      setTrtNotes(d.trtNotes || '');
      setTrtConsumables([]);
      setTrtSurfaces(Array.isArray(d.trtSurfaces) ? d.trtSurfaces : []);
      setTrtSurfaceMaterial(d.trtSurfaceMaterial || 'composite');
      setTrtAutoSendToLab(Boolean(d.trtAutoSendToLab));
      setTrtAutoLabManualOverride(false);
      setHasRestoredTrtDraft(true);
      setTreatmentSheetOpen(true);
      return;
    }

    resetTreatmentSheetFields(prefillPatientId, keepCurrentTooth);
    setTreatmentSheetOpen(true);
  };

  const openEditTreatmentSheet = (t: Treatment) => {
    setLinkedVisit(null);
    setEditingTreatmentId(t.id);
    setTrtPatientId(t.patientId);
    setTrtDoctorId(t.doctorId);
    setTrtServiceId(t.serviceId);
    setSelectedTooth(t.toothPalmer || 'UR 1');
    setTrtTitle(t.title);
    setTrtProcedureShort(inferClinicalProcedureTag(t.title)?.shortLabel || '');
    setTrtDiagnosis(t.diagnosis ?? '');
    setTrtPlan(t.treatmentPlan ?? '');
    setTrtDateKey(t.dateKey || getTodayJalaliKey());
    setTrtBasePrice(t.basePrice);
    setTrtLabCost(t.labCost);
    setTrtMaterialCost(t.materialCost ?? 0);
    setTrtOtherCost(t.otherCost ?? 0);
    setTrtDiscount(t.discount);
    setTrtInsuranceShare(t.insuranceShare ?? 0);
    setTrtInsuranceClaimStatus(
      t.insuranceClaimStatus ?? ((t.insuranceShare ?? 0) > 0 ? 'pending' : 'none')
    );
    setTrtPaidAmount(t.paidAmount);
    setTrtPaymentMethod(
      t.paymentMethod === 'cash' || t.paymentMethod === 'transfer' || t.paymentMethod === 'pos'
        ? t.paymentMethod
        : t.paymentMethod === 'card'
        ? 'pos'
        : ''
    );
    setTrtStatus(t.status);
    setTrtNotes(t.notes);
    setTrtAutoLabManualOverride(false);
    setTrtAutoSendToLab(detectTreatmentLabRequirement(t.title, t.labCost).requiresLab);
    setHasRestoredTrtDraft(false);
    const editSurfKeys = t.surfaceConditions
      ? (['M', 'O', 'D', 'B', 'L'] as ToothSurfaceKey[]).filter(
          (k) => t.surfaceConditions?.[k] && t.surfaceConditions[k] !== 'healthy'
        )
      : [];
    setTrtSurfaces(editSurfKeys);
    const firstCond = editSurfKeys.length > 0 ? t.surfaceConditions?.[editSurfKeys[0]] : undefined;
    setTrtSurfaceMaterial(firstCond && firstCond !== 'healthy' ? firstCond : 'composite');
    setTrtConsumables(
      (t.consumedInventory ?? []).map((c) => ({
        inventoryItemId: c.itemId,
        itemName: c.itemName,
        quantityPieces: c.quantity,
      }))
    );
    setTreatmentSheetOpen(true);
  };

  const recordedSupply = !!(editingTreatmentId &&
    treatments.find(t => t.id === editingTreatmentId)?.consumedInventory?.length);
  const handleServiceSelect = (serviceId: string) => {
    setTrtServiceId(serviceId);
    const srv = services.find((s) => s.id === serviceId);
    if (srv) {
      setTrtTitle(srv.title);
      const inferred = inferClinicalProcedureTag(srv.title);
      if (inferred) setTrtProcedureShort(inferred.shortLabel);
      setTrtBasePrice(srv.price);
      setTrtLabCost(srv.defaultLabCost);
    }
  };

  const handleSaveTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (treatmentSubmitLockRef.current) return;
    setTrtFormError('');
    trtTrust.markValidating();
    const failTrt = (msg: string) => {
      trtTrust.markValidationError(msg);
      setTrtFormError(msg);
      setErrorFeedback(msg);
    };
    const patient = patients.find((p) => p.id === trtPatientId);
    const doctor = doctors.find((d) => d.id === trtDoctorId);
    if (!patient) {
      failTrt('انتخاب بیمار الزامی است.');
      return;
    }
    if (!doctor) {
      failTrt('انتخاب پزشک معالج الزامی است.');
      return;
    }
    if (!selectedTooth.trim()) {
      failTrt('انتخاب دندان (سیستم پالمر) الزامی است.');
      return;
    }
    if (!trtTitle.trim()) {
      failTrt('انتخاب یا وارد کردن عنوان خدمت درمانی الزامی است.');
      return;
    }
    const safeBase = Number.isFinite(trtBasePrice) ? trtBasePrice : -1;
    const safeLab = Number.isFinite(trtLabCost) ? trtLabCost : -1;
    const safeMat = Number.isFinite(trtMaterialCost) ? trtMaterialCost : -1;
    const safeOther = Number.isFinite(trtOtherCost) ? trtOtherCost : -1;
    const safeDiscount = Number.isFinite(trtDiscount) ? trtDiscount : -1;
    const safePaid = Number.isFinite(trtPaidAmount) ? trtPaidAmount : -1;
    const safeInsInput = Number.isFinite(trtInsuranceShare) ? trtInsuranceShare : 0;

    if ([safeBase, safeLab, safeMat, safeOther, safeDiscount, safePaid].some((v) => v < 0)) {
      failTrt('مبالغ درمان، تخفیف و پرداختی نمی‌توانند منفی یا نامعتبر باشند.');
      return;
    }

    const grossTotal = safeBase + safeLab + safeMat + safeOther;
    if (grossTotal <= 0) {
      failTrt('مبلغ خدمت درمانی باید بیشتر از صفر باشد.');
      return;
    }

    const maxSecDiscountPct = reminderPrefs.maxSecretaryDiscountPercent ?? 10;
    if (!isAdminUser && safeDiscount > 0 && grossTotal > 0) {
      const pct = Math.round((safeDiscount / grossTotal) * 100);
      if (pct > maxSecDiscountPct) {
        failTrt(
          `سقف تخفیف مجاز منشی ${toPersianDigits(maxSecDiscountPct)}٪ است (نیاز به تأیید مدیر).`
        );
        return;
      }
    }
    const finalPrice = Math.max(0, grossTotal - safeDiscount);
    const safeInsurance = Math.min(finalPrice, Math.max(0, safeInsInput));
    const maxPatientPayable = Math.max(0, finalPrice - safeInsurance);
    if (safePaid > maxPatientPayable) {
      failTrt(
        `مبلغ پرداختی (${shortToman(safePaid)}) از سهم قابل پرداخت بیمار (${shortToman(maxPatientPayable)}) بیشتر است.`
      );
      return;
    }
    if (safePaid > 0 && !trtPaymentMethod) {
      failTrt('لطفاً روش پرداخت (کارتخوان، موبایل/اینترنتی یا نقدی) را انتخاب کنید.');
      return;
    }
    const normTitle = normalizePersianSearch(trtTitle.trim());
    const targetDateKey = trtDateKey || getTodayJalaliKey();
    const dupTrt = treatments.find((x) => {
      if (editingTreatmentId && x.id === editingTreatmentId) return false;
      if (x.patientId !== patient.id) return false;
      if ((x.toothPalmer || '').trim() !== selectedTooth.trim()) return false;
      if (x.dateKey !== targetDateKey) return false;
      const sameTitle = normalizePersianSearch(x.title || '') === normTitle;
      const sameService = Boolean(trtServiceId && x.serviceId && x.serviceId === trtServiceId);
      return sameTitle || sameService;
    });
    if (dupTrt) {
      const who = dupTrt.recordedByName || dupTrt.doctorName || 'یکی از پرسنل';
      failTrt(
        `این درمان قبلاً توسط «${who}» در همین تاریخ برای همین دندان ثبت شده است (جلوگیری از ثبت و مبلغ تکراری).`
      );
      return;
    }
    const addedUnpaid =
      trtStatus === 'planned' ? 0 : Math.max(0, finalPrice - safeInsurance - safePaid);
    const trtCoverage = evaluatePatientGuaranteeCoverage({
      patientId: patient.id,
      patientName: patient.fullName,
      financials,
      treatments,
      implants,
      excludeTreatmentId: editingTreatmentId,
    });
    if (trtCoverage.heldGuaranteeTotal > 0 && addedUnpaid > 0) {
      const checkRes = validateNewCommitmentAgainstGuarantee({
        coverage: trtCoverage,
        addedDebtOrInstallment: addedUnpaid,
      });
      if (!checkRes.ok) {
        failTrt(checkRes.error);
        return;
      }
    }

    const existingTrt = editingTreatmentId
      ? treatments.find((x) => x.id === editingTreatmentId)
      : undefined;

    if (editingTreatmentId && !existingTrt) {
      setTrtFormError('درمان یافت نشد. پرونده را دوباره باز کنید.');
      return;
    }
    const plan = planWithdrawal(trtStatus, recordedSupply, hasPermission('inventory_manage'), trtConsumables, inventory);
    if (plan.error) {
      setTrtFormError(plan.error);
      setErrorFeedback(plan.error);
      return;
    }

    const explicitSurfaceConditions: Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>> | undefined =
      trtSurfaces.length > 0
        ? trtSurfaces.reduce((acc, k) => {
            acc[k] = trtSurfaceMaterial;
            return acc;
          }, {} as Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>>)
        : undefined;

    const snapSurfaces =
      explicitSurfaceConditions ||
      existingTrt?.surfaceConditions ||
      (selectedTooth ? patient.toothSurfaceMap?.[selectedTooth] : undefined);
    const snapEndo =
      existingTrt?.endoSnapshot ||
      (selectedTooth ? patient.endoRecords?.[selectedTooth] : undefined);

    treatmentSubmitLockRef.current = true;
    setIsSavingTreatment(true);
    trtTrust.markSubmitting();
    let treatmentSaved = false;
    try {
      const savedTrt = await upsertTreatment({
        id: editingTreatmentId,
        patientId: patient.id,
        patientName: patient.fullName,
        doctorId: doctor.id,
        doctorName: doctor.name,
        toothPalmer: selectedTooth,
        serviceId: trtServiceId,
        title: trtTitle.trim(),
        diagnosis: trtDiagnosis.trim() || undefined,
        treatmentPlan: trtPlan.trim() || undefined,
        basePrice: safeBase,
        discount: safeDiscount,
        finalPrice,
        paidAmount: safePaid,
        labCost: safeLab,
        insuranceShare: safeInsurance > 0 ? safeInsurance : undefined,
        insuranceClaimStatus: safeInsurance > 0 ? trtInsuranceClaimStatus : 'none',
        surfaceConditions: snapSurfaces,
        endoSnapshot: snapEndo,
        consumedInventory:
          plan.withdraw
            ? trtConsumables.map((c) => ({
                itemId: c.inventoryItemId,
                itemName: c.itemName,
                quantity: c.quantityPieces,
                unit: inventory.find((x) => x.id === c.inventoryItemId)?.unit || 'عدد',
              }))
            : existingTrt?.consumedInventory,
        materialCost: safeMat || undefined,
        otherCost: safeOther || undefined,
        dateKey: trtDateKey || existingTrt?.dateKey || getTodayJalaliKey(),
        status: trtStatus,
        paymentMethod: safePaid > 0 && trtPaymentMethod ? trtPaymentMethod : undefined,
        priceLocked: true,
        notes: trtNotes.trim(),
      });

      treatmentSaved = true;
      if (explicitSurfaceConditions && selectedTooth) {
        await upsertPatient(
          {
            ...patient,
            toothSurfaceMap: {
              ...(patient.toothSurfaceMap ?? {}),
              [selectedTooth]: {
                ...(patient.toothSurfaceMap?.[selectedTooth] ?? {}),
                ...explicitSurfaceConditions,
              },
            },
          },
          { skipConfirmation: true }
        );
      }

      if (plan.withdraw) {
        await consumeInventoryForTreatment({
          patientId: patient.id,
          patientName: patient.fullName,
          treatmentId: savedTrt.id,
          consumables: trtConsumables,
        });
      }

      const visitResult = await syncTreatmentVisit(
        editingTreatmentId ? null : linkedVisit,
        appointments.find(a => a.id === linkedVisit?.id),
        savedTrt,
        canEditExistingRecords && (isAdminUser || hasPermission('appointments_write')),
        visit => upsertAppointment(visit, {skipConfirmation:true})
      );
      setLinkedVisit(null);

      const savedDetail = formatTreatmentInvoiceDetail(savedTrt);
      const trtRemainingNow = Math.max(0, finalPrice - safeInsurance - trtPaidAmount);
      const labReq = detectTreatmentLabRequirement(trtTitle.trim(), trtLabCost);
      let autoCreatedLabWorkType: string | undefined;
      let autoCreatedLabOrderId: string | undefined;

      if (trtAutoSendToLab && (trtStatus === 'completed' || trtStatus === 'in_progress')) {
        const existingLinkedLab = labOrders.find(
          (lo) =>
            matchesTreatmentOrder(lo, patient.id, savedTrt.id,
              lo.toothPalmer === selectedTooth &&
              lo.sendDateKey === (trtDateKey || getTodayJalaliKey()) &&
              lo.workType === labReq.workType)
        );
        if (existingLinkedLab) {
          autoCreatedLabOrderId = existingLinkedLab.id;
          autoCreatedLabWorkType = existingLinkedLab.workType;
        } else {
          const activeDefaultLab = labs.find((l) => l.active !== false) || labs[0];
          const sendDateKeyNow = trtDateKey || getTodayJalaliKey();
          const createdLabOrder = await upsertLabOrder(
            {
              patientId: patient.id,
              patientName: patient.fullName,
              toothPalmer: selectedTooth,
              doctorName: doctor.name,
              labName: activeDefaultLab?.name || 'لابراتوار طرف قرارداد مطب',
              labType: labReq.labType,
              workType: labReq.workType,
              material: labReq.defaultMaterial,
              shade: 'A2',
              shadeSystem: 'VITA Classical',
              translucency: 'طبیعی (Normal)',
              unitCount: 1,
              pipelineId: labReq.pipelineId,
              subStepIndex: 1,
              trackingCode: generateLabTrackingCode(),
              sendDateKey: sendDateKeyNow,
              dueDateKey: addJalaliDays(
                sendDateKeyNow,
                activeDefaultLab?.defaultTurnaroundDays || labReq.defaultDays
              ),
              receivedDateKey: '',
              cost: trtLabCost > 0 ? trtLabCost : labReq.defaultLabCost,
              patientCharge: finalPrice,
              stage: 'sent',
              reminderDaysBefore: reminderPrefs.labDaysBefore || 1,
              linkedTreatmentId: savedTrt.id,
              paymentStatus: 'unpaid',
              notes: `ثبت خودکار از پرونده درمان (${savedDetail.fullTitle})`,
            },
            { skipConfirmation: true }
          );
          autoCreatedLabOrderId = createdLabOrder.id;
          autoCreatedLabWorkType = createdLabOrder.workType;
        }
      }

      saveActiveClinicalContext({
        patientId: patient.id,
        patientName: patient.fullName,
        patientPhone: patient.phone,
        toothPalmer: selectedTooth,
        doctorId: doctor.id,
        doctorName: doctor.name,
        treatmentId: savedTrt.id,
        treatmentTitle: savedDetail.fullTitle,
        procedureShort: trtProcedureShort || inferClinicalProcedureTag(trtTitle.trim())?.shortLabel,
        requiresLab: labReq.requiresLab || trtAutoSendToLab,
        labWorkType: autoCreatedLabWorkType || labReq.workType,
        labType: labReq.labType,
        labCost: trtLabCost > 0 ? trtLabCost : labReq.defaultLabCost,
        labOrderId: autoCreatedLabOrderId,
        treatmentFee: finalPrice,
        paidAmount: trtPaidAmount,
        remainingAmount: trtRemainingNow,
        diagnosis: trtDiagnosis.trim() || undefined,
        status: trtStatus,
        dateKey: savedTrt.dateKey,
      });

      clearWorkflowDraft(TREATMENT_DRAFT_STORAGE_KEY);
      setHasRestoredTrtDraft(false);

      setLastSavedTrtHandoff({
        patientId: patient.id,
        patientName: patient.fullName,
        toothPalmer: selectedTooth,
        fullTitle: savedDetail.fullTitle,
        doctorName: doctor.name,
        remainingAmount: trtRemainingNow,
        labCost: trtLabCost,
      });
      trtTrust.markCommitted(false);
      setTreatmentSheetOpen(false);
      setTrtConsumables([]);
      setTrtSurfaces([]);
      if (visitResult === 'review') {
        setFeedbackTone('pending');
        setFeedbackMsg('درمان ذخیره شد. وضعیت نوبت را با پذیرش بررسی کنید. درمان را دوباره ثبت نکنید.');
      } else setSuccessFeedback(
        autoCreatedLabWorkType
          ? `درمان ${patient.fullName} (${formatPalmerUnicode(selectedTooth)}) ثبت و سفارش «${autoCreatedLabWorkType}» خودکار به لابراتوار ارسال شد ✓`
          : `درمان ${patient.fullName} (${formatPalmerUnicode(selectedTooth)} — ${savedDetail.fullTitle}) ذخیره شد.`
      );
      if (trtStatus === 'completed' || trtStatus === 'in_progress') {
        openPostTreatmentHandoff({
          patientId: patient.id,
          patientName: patient.fullName,
          patientPhone: patient.phone,
          toothPalmer: selectedTooth,
          fullTitle: savedDetail.fullTitle,
          rawTitle: trtTitle.trim(),
          doctorName: doctor.name,
          remainingAmount: trtRemainingNow,
          labCost: trtLabCost,
          autoCreatedLabWorkType,
          requiresLab: labReq.requiresLab || trtAutoSendToLab,
        });
      }
    } catch (err) {
      if (treatmentSaved) {
        setLinkedVisit(null);
        setTreatmentSheetOpen(false);
        clearWorkflowDraft(TREATMENT_DRAFT_STORAGE_KEY);
        setHasRestoredTrtDraft(false);
        trtTrust.markCommitted(false);
        setErrorFeedback('درمان ذخیره شد ولی بخشی از مراحل بعدی کامل نشد. پیش از هر اقدام، پرونده، نوبت، مواد مصرفی و سفارش لابراتوار را بررسی کنید. درمان را دوباره ثبت نکنید.');
        return;
      }
      const mapped = trtTrust.markError(err, 'ذخیره درمان تکمیل نشد. لطفاً دوباره تلاش کنید.');
      if (mapped.state === 'CANCELLED') return;
      setTrtFormError(mapped.message);
      setErrorFeedback(mapped.message);
    } finally {
      treatmentSubmitLockRef.current = false;
      setIsSavingTreatment(false);
    }
  };

  const openPatientStatement = (p: Patient) => {
    const pTreatments = treatments.filter((t) => matchPatientRecord(p, t));
    const pFinancials = financials.filter((f) => matchPatientRecord(p, f));
    const debt = getPatientDebtInfo(p.id, p.fullName, p.phone);
    const ledger = buildPatientRunningLedger({
      treatments: pTreatments,
      financials: pFinancials,
      fallbackDateKey: getTodayJalaliKey(),
    });
    setPrintSlip({
      kind: 'receipt',
      title: 'صورت‌حساب و کاردکس بیمار',
      slipNumber: p.fileNumber,
      patientName: p.fullName,
      patientPhone: p.phone,
      secondaryPhone: p.secondaryPhone,
      patientNationalId: p.nationalId,
      fileNumber: p.fileNumber,
      doctorName: pTreatments[0]?.doctorName || 'دکتر مهدی امیری',
      rows:
        pTreatments.length > 0
          ? pTreatments.slice(0, 12).map((t) => {
              const det = formatTreatmentInvoiceDetail(t);
              return {
                label: det.fullTitle,
                detail: [t.doctorName ? `پزشک: ${t.doctorName}` : '', det.detailSubtitle]
                  .filter(Boolean)
                  .join(' · ') || undefined,
                toothPalmer: t.toothPalmer || undefined,
                value: formatToman(t.finalPrice),
              };
            })
          : [{ label: 'شرح', value: 'بدون درمان ثبت‌شده' }],
      ledgerRows: ledger.chronological.map((entry, idx) => ({
        rowNum: idx + 1,
        dateLabel: formatJalaliDisplay(entry.dateKey),
        toothPalmer: entry.toothPalmer,
        title: entry.title,
        detail: entry.notes || undefined,
        doctorName: entry.doctorName,
        debit: entry.debit,
        credit: entry.credit,
        runningBalance: entry.runningBalance,
      })),
      totalAmount: debt.totalCost,
      paidAmount: debt.totalPaid,
      balanceAmount: ledger.finalBalance,
      notes: p.medicalAlerts !== 'ندارد' ? p.medicalAlerts : undefined,
    });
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
        mode === 'patients'
          ? 'جستجو با نام، تلفن یا کد ملی...'
          : 'جستجو بیمار، درمان یا دندان...'
      }
      onBack={onBack}
      headerAction={
        <div className="flex items-center gap-1.5 shrink-0">
          {((mode === 'patients' && activeChip === 'list') ||
            (mode === 'treatments' && activeChip === 'records')) && (
            <ViewModeToggle mode={listViewMode} onChange={setListViewMode} />
          )}
          {mode === 'patients' ? (
            canWritePatients && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  openNewPatientSheet();
                }}
                className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition"
                aria-label="بیمار جدید"
              >
                <Plus className="w-5 h-5" />
              </button>
            )
          ) : (
            canWriteTreatments && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  openNewTreatmentSheet();
                }}
                className="w-9 h-9 rounded-full bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center shadow-sm active:scale-95 transition"
                aria-label="درمان جدید"
              >
                <Plus className="w-5 h-5" />
              </button>
            )
          )}
        </div>
      }
    >
      {feedbackMsg && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`mb-3 rounded-2xl border px-3.5 py-2.5 text-xs font-bold space-y-2 ${
            feedbackTone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
              : feedbackTone === 'pending'
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span>{feedbackMsg}</span>
            <button
              type="button"
              onClick={() => {
                setFeedbackMsg('');
                setFeedbackTone('success');
                setLastSavedTrtHandoff(null);
                setLastSavedPatientHandoff(null);
              }}
              className="underline shrink-0"
            >
              بستن
            </button>
          </div>
          {lastSavedPatientHandoff && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/50">
              <span className="text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                مرحله بعدی پذیرش:
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  sessionStorage.setItem(
                    'minadental_focus_patient_module',
                    JSON.stringify({
                      patientId: lastSavedPatientHandoff.patientId,
                      patientName: lastSavedPatientHandoff.fullName,
                      patientPhone: lastSavedPatientHandoff.phone,
                      targetModule: 'appointments',
                      autoOpenNew: true,
                    })
                  );
                  onNavigate('appointments');
                }}
                className="min-h-9 px-3 py-1.5 rounded-xl bg-[#0066FF] hover:bg-blue-700 text-white text-[11px] font-black flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <Calendar className="w-3 h-3" />
                ثبت نوبت برای بیمار
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveDetailTab('chart');
                  setActiveDetailPatientId(lastSavedPatientHandoff.patientId);
                  setLastSavedPatientHandoff(null);
                }}
                className="min-h-9 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-black flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <Stethoscope className="w-3 h-3" />
                چارت و طرح درمان
              </button>
            </div>
          )}
          {lastSavedTrtHandoff && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/50">
              <span className="text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                ادامه خودکار با همین دندان:
              </span>
              <button
                type="button"
                onClick={() => jumpFromTreatmentToModule(lastSavedTrtHandoff, 'finance')}
                className="min-h-9 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <Wallet className="w-3 h-3" />
                ثبت پرداخت مالی
              </button>
              <button
                type="button"
                onClick={() => jumpFromTreatmentToModule(lastSavedTrtHandoff, 'lab')}
                className="min-h-9 px-3 py-1.5 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-[11px] font-black flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <FlaskConical className="w-3 h-3" />
                ارسال به لابراتوار
              </button>
              <button
                type="button"
                onClick={() => jumpFromTreatmentToModule(lastSavedTrtHandoff, 'implant')}
                className="min-h-9 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <Stethoscope className="w-3 h-3" />
                ثبت ایمپلنت
              </button>
            </div>
          )}
        </div>
      )}

      {/* DEBTOR ALERT ON SEARCH */}
      {searchQuery.trim() && matchedSearchDebtors.length > 0 && (
        <div className="mb-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-black text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>بدهکار در نتایج ({toPersianDigits(matchedSearchDebtors.length)})</span>
          </div>
          {matchedSearchDebtors.map(({ patient: dp, debt }) => (
            <div
              key={dp.id}
              className="rounded-xl bg-white dark:bg-slate-900 px-3 py-2 border border-rose-100 dark:border-rose-900/50 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-slate-900 dark:text-slate-100 leading-snug break-words">{dp.fullName}</p>
                <p className="text-[11px] font-extrabold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                  {formatToman(debt.totalDebt)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={buildTelHref(dp.phone)}
                  className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center"
                >
                  <Phone className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() =>
                    setSmsTarget({
                      patientId: dp.id,
                      patientName: dp.fullName,
                      patientPhone: dp.phone,
                      fileNumber: dp.fileNumber,
                      preferredContext: 'debt',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold flex items-center gap-1"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  پیامک
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== PATIENTS LIST ==================== */}
      {mode === 'patients' && activeChip === 'list' && (
        <div className="space-y-2.5">
          <WorkflowProgressionRail
            workflowId="patients"
            compact
            nextActionHint="برای ثبت بیمار جدید دکمه + بالا را بزنید؛ پس از ذخیره مستقیم به نوبت یا طرح درمان می‌روید."
          />
          {/* Single iOS 27 Liquid Glass Filter & Sort Chip Bar (Unique Colored Icon + Live Count per Chip) */}
          <div className="overflow-x-auto no-scrollbar ios-momentum-scroll rounded-[17px] ios27-chip-track p-1">
            <div className="flex items-center gap-1 w-max">
              {(
                [
                  {
                    id: 'all',
                    label: 'همه',
                    count: patientFilterCounts.all,
                    color: '#10B981',
                    icon: <Users className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'debtors',
                    label: 'بدهکاران',
                    count: patientFilterCounts.debtors,
                    color: '#E11D48',
                    icon: <Wallet className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'checks',
                    label: 'چک‌ها',
                    count: patientFilterCounts.checks,
                    color: '#D97706',
                    icon: <ScrollText className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'installments',
                    label: 'اقساط',
                    count: patientFilterCounts.installments,
                    color: '#2563EB',
                    icon: <CreditCard className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'alerts',
                    label: 'حساسیت پزشکی',
                    count: patientFilterCounts.alerts,
                    color: '#EF4444',
                    icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'recall_due',
                    label: 'چکاپ دوره‌ای',
                    count: patientFilterCounts.recall_due,
                    color: '#6366F1',
                    icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'insurance',
                    label: 'دارای بیمه',
                    count: patientFilterCounts.insurance,
                    color: '#0D9488',
                    icon: <Shield className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'incomplete_plan',
                    label: 'طرح درمان ناتمام',
                    count: patientFilterCounts.incomplete_plan,
                    color: '#8B5CF6',
                    icon: <ClipboardList className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'incomplete_profile',
                    label: 'پرونده ناقص',
                    count: patientFilterCounts.incomplete_profile,
                    color: '#D97706',
                    icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'inactive_6m',
                    label: 'غیرفعال (+۶ ماه)',
                    count: patientFilterCounts.inactive_6m,
                    color: '#EA580C',
                    icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
                  },
                  {
                    id: 'tagged',
                    label: 'VIP / برچسب‌دار',
                    count: patientFilterCounts.tagged,
                    color: '#C026D3',
                    icon: <Tag className="w-3.5 h-3.5 shrink-0" />,
                  },
                ] as const
              ).map((flt) => {
                const isActive = patientListFilter === flt.id;
                return (
                  <motion.button
                    key={flt.id}
                    type="button"
                    whileTap={{ scale: 0.95, y: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    onClick={() => {
                      triggerHaptic('selection');
                      setPatientListFilter(flt.id);
                    }}
                    className={`relative px-3 py-1.5 rounded-[13px] text-[11px] font-black whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors min-h-[36px] ${
                      isActive
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="patients-filter-active-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                        className="absolute inset-0 rounded-[13px] ios27-active-pill"
                      />
                    )}
                    <span className="relative z-10 flex items-center" style={{ color: flt.color }}>
                      {flt.icon}
                    </span>
                    <span className="relative z-10" style={isActive ? { color: flt.color } : undefined}>
                      {flt.label}
                    </span>
                    <span
                      className="relative z-10 text-[11px] font-black tabular-nums min-w-[19px] h-[19px] px-1.5 rounded-full flex items-center justify-center transition-colors"
                      style={{
                        backgroundColor: isActive
                          ? flt.count > 0
                            ? flt.color
                            : `${flt.color}1E`
                          : flt.count > 0
                          ? `${flt.color}1D`
                          : `${flt.color}12`,
                        color: isActive
                          ? flt.count > 0
                            ? '#FFFFFF'
                            : flt.color
                          : flt.count > 0
                          ? flt.color
                          : `${flt.color}B8`,
                      }}
                    >
                      {toPersianDigits(flt.count)}
                    </span>
                  </motion.button>
                );
              })}

              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  triggerHaptic('selection');
                  setSortWheelOpen(true);
                }}
                className={`px-3 py-1.5 rounded-[13px] text-[11px] font-black whitespace-nowrap shrink-0 flex items-center gap-1 min-h-[36px] transition ${
                  patientSortBy !== 'default'
                    ? 'bg-slate-900 dark:bg-sky-600 text-white shadow-xs'
                    : 'bg-white/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700'
                }`}
                aria-label="مرتب‌سازی بیماران"
              >
                <ArrowUpDown className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                <span>
                  {patientSortBy === 'debt_desc'
                    ? 'بیشترین بدهی'
                    : patientSortBy === 'file_desc'
                    ? 'شماره پرونده'
                    : patientSortBy === 'name_asc'
                    ? 'نام'
                    : 'مرتب‌سازی'}
                </span>
              </motion.button>
            </div>
          </div>

          {listViewMode === 'monthly' && filteredPatients.length > 0 ? (
            <div className="space-y-2">
              {groupItemsByJalaliMonth(
                filteredPatients,
                (p) => p.recallDateKey || '',
                (p) => getPatientDebtInfo(p.id, p.fullName, p.phone).totalDebt
              ).map((group) => {
                const gKey = `pat-${group.ymKey}`;
                const collapsed = Boolean(collapsedMonths[gKey]);
                return (
                  <div key={gKey} className="space-y-1.5">
                    <MonthlyGroupHeader
                      label={group.label === 'سایر موارد' ? 'همه پرونده‌ها' : group.label}
                      count={group.items.length}
                      countUnit="بیمار"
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
                        {group.items.map((p) => {
                          const dInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
                          const hasDebt = dInfo.totalDebt > 0;
                          const hasCredit = dInfo.creditBalance > 0;
                          const hasAlert = Boolean(p.medicalAlerts && p.medicalAlerts !== 'ندارد');
                          return (
                            <MonthlyCompactRow
                              key={p.id}
                              tone={hasDebt ? 'rose' : hasAlert ? 'amber' : hasCredit ? 'indigo' : 'emerald'}
                              title={p.fullName}
                              subtitle={p.recallDateKey ? `یادآور: ${formatJalaliDisplay(p.recallDateKey)}` : 'پرونده فعال'}
                              fileNumber={p.fileNumber || '—'}
                              isDebtor={hasDebt}
                              metric={
                                hasDebt
                                  ? shortToman(dInfo.totalDebt)
                                  : hasCredit
                                  ? shortToman(dInfo.creditBalance)
                                  : 'تسویه'
                              }
                              metricTone={hasDebt ? 'rose' : hasCredit ? 'indigo' : 'emerald'}
                              badgeText={
                                hasAlert
                                  ? 'هشدار پزشکی'
                                  : hasDebt
                                  ? 'بدهکار'
                                  : hasCredit
                                  ? 'طلبکار'
                                  : 'پرونده فعال'
                              }
                              badgeTone={
                                hasAlert
                                  ? 'amber'
                                  : hasDebt
                                  ? 'rose'
                                  : hasCredit
                                  ? 'indigo'
                                  : 'emerald'
                              }
                              onClick={() => {
                                triggerHaptic('selection');
                                setActiveDetailTab('info');
                                setActiveDetailPatientId(p.id);
                              }}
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
            items={filteredPatients}
            pageSize={30}
            totalCloudCount={
              searchQuery.trim() || patientListFilter !== 'all'
                ? undefined
                : totalCloudPatients ?? undefined
            }
            onLoadMoreCloud={loadMorePatientsCloud}
            loadingMoreCloud={loadingMorePatients}
            emptyState={
              <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                  <Users className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {searchQuery.trim() || patientListFilter !== 'all'
                      ? 'بیماری با این جستجو یا فیلتر یافت نشد'
                      : 'هنوز پرونده بیماری ثبت نشده است'}
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {searchQuery.trim() || patientListFilter !== 'all'
                      ? 'فیلترها را پاک کنید یا پرونده جدید تشکیل دهید.'
                      : 'با ثبت اولین بیمار، چارت پالمر، نوبت‌ها و حساب مالی او یکجا مدیریت می‌شود.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {(searchQuery.trim() || patientListFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setPatientListFilter('all');
                      }}
                      className="min-h-10 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                    >
                      نمایش همه بیماران
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openNewPatientSheet}
                    className="min-h-10 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>ثبت بیمار جدید</span>
                  </button>
                </div>
              </div>
            }
            renderItem={(p, idx) => {
              const pTreatments = treatments.filter((t) => matchPatientRecord(p, t));
              const pAppointments = appointments.filter(
                (a) => matchPatientRecord(p, a) && a.status !== 'cancelled'
              );
              const pLabs = labOrders.filter((l) => matchPatientRecord(p, l));
              const pImplants = implants.filter((i) => matchPatientRecord(p, i));
              const pFinancials = financials.filter((f) => matchPatientRecord(p, f));
              const pInstallments = pFinancials.filter((f) => f.kind === 'installment' && f.status !== 'paid');
              const pChecks = pFinancials.filter(
                (f) => (f.kind === 'check' || f.kind === 'guarantee_check') && f.status !== 'paid' && f.status !== 'returned'
              );
              const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
              const balance = debtInfo.totalDebt;
              const totalFee = debtInfo.totalCost;
              const hasAlert = Boolean(
                (p.medicalChecklist && Object.values(p.medicalChecklist).some(Boolean)) ||
                  (p.medicalAlerts && p.medicalAlerts.trim() && p.medicalAlerts !== 'ندارد')
              );
              const isRecallDue = Boolean(p.recallDateKey && p.recallDateKey <= getTodayJalaliKey());
              const ageVal = calculateJalaliAge(p.birthYear);
              const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length];
              const isExpanded = expandedCards[p.id] ?? false;

              const hasStatusBadges = Boolean(
                hasAlert ||
                  isRecallDue ||
                  p.familyRelation ||
                  pInstallments.length > 0 ||
                  pChecks.length > 0 ||
                  (p.tags && p.tags.length > 0)
              );

              const latestTrt = pTreatments[0];
              const summaryTitle = latestTrt?.title
                ? latestTrt.title
                : pTreatments.length > 0
                ? `${toPersianDigits(pTreatments.length)} درمان ثبت‌شده`
                : 'پرونده بیمار';

              return (
                <MinaCard
                  key={p.id}
                  moduleId="patients"
                  patientId={p.id}
                  patientName={p.fullName}
                  patientPhone={p.phone}
                  fileNumber={p.fileNumber}
                  recordTitle={summaryTitle}
                  toothPalmer={latestTrt?.toothPalmer}
                  statusLabel={
                    balance > 0 ? 'بدهکار' : debtInfo.creditBalance > 0 ? 'بستانکار' : 'تسویه'
                  }
                  statusTone={
                    balance > 0 ? 'danger' : debtInfo.creditBalance > 0 ? 'info' : 'success'
                  }
                  doctorName={latestTrt?.doctorName || ''}
                  dateLabel="سن"
                  dateText={ageVal !== null ? `${toPersianDigits(ageVal)} سال` : 'ثبت نشده'}
                  amountLabel="پرداختی"
                  amountText={debtInfo.totalPaid > 0 ? shortToman(debtInfo.totalPaid) : '۰ تومان'}
                  amountTone={debtInfo.totalPaid > 0 ? 'success' : 'neutral'}
                  balanceLabel={debtInfo.creditBalance > 0 ? 'بستانکاری' : 'مانده'}
                  balanceText={
                    balance > 0
                      ? shortToman(balance)
                      : debtInfo.creditBalance > 0
                      ? shortToman(debtInfo.creditBalance)
                      : 'تسویه'
                  }
                  balanceTone={
                    balance > 0 ? 'danger' : debtInfo.creditBalance > 0 ? 'info' : 'success'
                  }
                  accentHex="#0EA5E9"
                  smsContextHint="general"
                  onOpenSmartSms={(t) => setSmsTarget(t)}
                  onClick={() => {
                    setActiveDetailTab('info');
                    setActiveDetailPatientId(p.id);
                  }}
                  collapsible
                  expanded={isExpanded}
                  onToggleExpand={() =>
                    setExpandedCards((prev) => ({ ...prev, [p.id]: !isExpanded }))
                  }
                  quickModuleSlots={[
                    {
                      key: 'checks',
                      label: 'چک',
                      count: pChecks.length,
                      onClick: () => {
                        sessionStorage.setItem(
                          'minadental_focus_patient_module',
                          JSON.stringify({
                            patientId: p.id,
                            patientName: p.fullName,
                            patientPhone: p.phone,
                            targetModule: 'finance',
                            chip: 'checks',
                          })
                        );
                        onNavigate('finance');
                      },
                    },
                    {
                      key: 'installments',
                      label: 'اقساط',
                      count: pInstallments.length,
                      onClick: () => {
                        sessionStorage.setItem(
                          'minadental_focus_patient_module',
                          JSON.stringify({
                            patientId: p.id,
                            patientName: p.fullName,
                            patientPhone: p.phone,
                            targetModule: 'finance',
                            chip: 'installments',
                          })
                        );
                        onNavigate('finance');
                      },
                    },
                    {
                      key: 'implant',
                      label: 'ایمپلنت',
                      count: pImplants.length,
                      onClick: () => {
                        sessionStorage.setItem(
                          'minadental_focus_patient_module',
                          JSON.stringify({
                            patientId: p.id,
                            patientName: p.fullName,
                            patientPhone: p.phone,
                            targetModule: 'implant',
                          })
                        );
                        onNavigate('implant');
                      },
                    },
                    {
                      key: 'lab',
                      label: 'لابراتوار',
                      count: pLabs.length,
                      onClick: () => {
                        sessionStorage.setItem(
                          'minadental_focus_patient_module',
                          JSON.stringify({
                            patientId: p.id,
                            patientName: p.fullName,
                            patientPhone: p.phone,
                            targetModule: 'lab',
                          })
                        );
                        onNavigate('lab');
                      },
                    },
                  ]}
                >
                  {/* Expanded Patient Card Drawer: Badges, Inactive Re-invite, Treatments, Live Progress & Cross-Module Navigation */}
                  <div className="space-y-2.5">
                    {hasStatusBadges && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-extrabold leading-tight">
                        {hasAlert && (() => {
                          const mc = p.medicalChecklist;
                          const alertItems: string[] = [];
                          if (mc?.penicillinAllergy) alertItems.push('حساسیت پنی‌سیلین');
                          if (mc?.anestheticAllergy) alertItems.push('حساسیت بی‌حسی');
                          if (mc?.heartOrValve) alertItems.push('قلبی/دریچه');
                          if (mc?.hypertension) alertItems.push('فشار خون');
                          if (mc?.diabetes) alertItems.push('دیابت');
                          if (mc?.bloodThinners) alertItems.push('رقیق‌کننده خون');
                          if (mc?.pregnantOrNursing) alertItems.push('بارداری/شیردهی');
                          if (mc?.bisphosphonates) alertItems.push('بیس‌فسفونات');
                          if (mc?.infectiousRisk) alertItems.push('ریسک عفونی');
                          if (mc?.asthmaOrEpilepsy) alertItems.push('آسم/صرع');
                          const rawAlert =
                            p.medicalAlerts && p.medicalAlerts.trim() && p.medicalAlerts !== 'ندارد'
                              ? p.medicalAlerts.trim()
                              : '';
                          const alertDetail = alertItems.length > 0 ? alertItems.join('، ') : rawAlert;
                          if (!alertDetail) return null;
                          return (
                            <span className="inline-flex items-center gap-1 text-rose-700">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>هشدار پزشکی: {alertDetail}</span>
                            </span>
                          );
                        })()}
                        {isRecallDue && <span className="text-indigo-700">چکاپ دوره‌ای</span>}
                        {p.familyRelation && <span className="text-teal-700">{p.familyRelation}</span>}
                        {pInstallments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-blue-700 tabular-nums">
                            <CreditCard className="w-3 h-3 shrink-0" />
                            <span>اقساط ({toPersianDigits(pInstallments.length)})</span>
                          </span>
                        )}
                        {pChecks.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-amber-800 tabular-nums">
                            <ScrollText className="w-3 h-3 shrink-0" />
                            <span>چک ({toPersianDigits(pChecks.length)})</span>
                          </span>
                        )}
                        {(p.tags || []).map((tid) => {
                          const meta = getPatientTagMeta(tid);
                          if (!meta) return null;
                          return (
                            <span
                              key={tid}
                              className={`px-1.5 py-0 rounded-md border text-[11px] font-black ${meta.chipCls}`}
                            >
                              {meta.shortLabel}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {patientListFilter === 'inactive_6m' && (() => {
                      const visitInfo = getPatientLastVisitInfo({
                        patient: p,
                        treatments,
                        appointments,
                      });
                      const monthsAgo =
                        visitInfo.daysSinceLastVisit !== null
                          ? Math.max(6, Math.round(visitInfo.daysSinceLastVisit / 30))
                          : 6;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-orange-50/90 border border-orange-200/80 px-2 py-1">
                          <span className="text-[11px] font-bold text-orange-800 tabular-nums">
                            آخرین مراجعه: حدود {toPersianDigits(monthsAgo)} ماه پیش
                          </span>
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              triggerHaptic('selection');
                              setSmsTarget({
                                patientId: p.id,
                                patientName: p.fullName,
                                patientPhone: p.phone,
                                fileNumber: p.fileNumber,
                                preferredContext: 'followup',
                                customTitle: 'دعوت مجدد برای معاینه دوره‌ای',
                                customMessage: `${p.fullName} عزیز، مدتی است از آخرین مراجعه شما می‌گذرد. برای حفظ سلامت دندان‌ها و چکاپ دوره‌ای رایگان/تخصصی، با پذیرش کلینیک تماس بگیرید.`,
                              });
                            }}
                            className="px-2 py-0.5 rounded-lg bg-orange-600 text-white text-[11px] font-black flex items-center gap-1 shrink-0"
                          >
                            <Send className="w-2.5 h-2.5 shrink-0" />
                            <span>دعوت مجدد</span>
                          </button>
                        </div>
                      );
                    })()}

                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2.5 space-y-1 text-[11px] font-bold tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">هزینه کل</span>
                          <span className="font-black text-cyan-700">{shortToman(totalFee)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">دریافتی کل پرونده</span>
                          <span className="font-black text-emerald-600">{shortToman(debtInfo.totalPaid)}</span>
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                          <span className="text-slate-600">
                            {debtInfo.creditBalance > 0 ? 'اضافه‌پرداخت (بستانکار)' : 'مانده کل پرونده'}
                          </span>
                          <span
                            className={`font-black ${
                              balance > 0
                                ? 'text-rose-600'
                                : debtInfo.creditBalance > 0
                                ? 'text-sky-700'
                                : 'text-emerald-600'
                            }`}
                          >
                            {balance > 0
                              ? shortToman(balance)
                              : debtInfo.creditBalance > 0
                              ? `${shortToman(debtInfo.creditBalance)} بستانکار`
                              : 'تسویه'}
                          </span>
                        </div>
                      </div>
                      {(p.nationalId || p.secondaryPhone || p.insurance) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-slate-600">
                          {p.nationalId && (
                            <span className="tabular-nums">
                              کد ملی:{' '}
                              <span dir="ltr" className="inline-block">
                                {p.nationalId.length > 4
                                  ? `••••••${toPersianDigits(p.nationalId.slice(-4))}`
                                  : toPersianDigits(p.nationalId)}
                              </span>
                            </span>
                          )}
                          {p.secondaryPhone && (
                            <a href={buildTelHref(p.secondaryPhone)} className="text-emerald-700 tabular-nums">
                              تلفن دوم: <bdi dir="ltr">{toPersianDigits(p.secondaryPhone)}</bdi>
                            </a>
                          )}
                          {p.insurance && <span>بیمه: {p.insurance}</span>}
                        </div>
                      )}
                      <div className="grid grid-cols-6 gap-1.5 text-center">
                        {[
                          { label: 'نوبت', count: pAppointments.length, target: 'appointments' as ModuleId, cls: 'bg-sky-50 text-sky-700' },
                          { label: 'درمان', count: pTreatments.length, target: 'treatments' as ModuleId, cls: 'bg-violet-50 text-violet-700' },
                          { label: 'ایمپلنت', count: pImplants.length, target: 'implant' as ModuleId, cls: 'bg-cyan-50 text-cyan-700' },
                          { label: 'لابراتوار', count: pLabs.length, target: 'lab' as ModuleId, cls: 'bg-pink-50 text-pink-700' },
                          { label: 'قسط', count: pInstallments.length, target: 'finance' as ModuleId, chip: 'installments', cls: 'bg-emerald-50 text-emerald-700' },
                          { label: 'چک', count: pChecks.length, target: 'finance' as ModuleId, chip: 'checks', cls: 'bg-amber-50 text-amber-700' },
                        ].map((cell) => (
                          <button
                            key={cell.label}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              sessionStorage.setItem(
                                'minadental_focus_patient_module',
                                JSON.stringify({
                                  patientId: p.id,
                                  patientName: p.fullName,
                                  patientPhone: p.phone,
                                  targetModule: cell.target,
                                  chip: 'chip' in cell ? cell.chip : undefined,
                                })
                              );
                              onNavigate(cell.target);
                            }}
                            className={`rounded-xl py-1.5 px-1 ${cell.cls}`}
                          >
                            <span className="block text-xs font-black tabular-nums">
                              {toPersianDigits(cell.count)}
                            </span>
                            <span className="block text-[11px] font-bold">{cell.label}</span>
                          </button>
                        ))}
                      </div>

                      {/* Inline Recent Treatments Preview */}
                      {pTreatments.length > 0 && (
                        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2.5 space-y-1.5">
                          <span className="block text-[11px] font-black text-slate-600 dark:text-slate-300">
                            آخرین درمان‌ها
                          </span>
                          {pTreatments.slice(0, 2).map((t) => {
                            const trtRem = Math.max(0, t.finalPrice - t.paidAmount);
                            return (
                              <div
                                key={t.id}
                                className="flex items-center justify-between gap-2 text-[11px] py-1 border-t first:border-t-0 border-slate-100 dark:border-slate-800"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <PalmerBadge code={t.toothPalmer} accentHex="#7C3AED" size="xs" />
                                  <div className="min-w-0">
                                    <p className="font-black text-slate-800 dark:text-slate-100 truncate">{t.title}</p>
                                    <p className="text-[11px] text-slate-400 dark:text-slate-400 truncate">
                                      {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                                    </p>
                                  </div>
                                </div>
                                <div className="text-left shrink-0 tabular-nums">
                                  <span className="block font-black text-violet-700 dark:text-violet-300">
                                    {shortToman(t.finalPrice)}
                                  </span>
                                  <span
                                    className={`block text-[11px] font-bold ${
                                      trtRem > 0
                                        ? balance === 0
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-rose-500 dark:text-rose-400'
                                        : 'text-emerald-600 dark:text-emerald-400'
                                    }`}
                                  >
                                    {trtRem > 0
                                      ? balance === 0
                                        ? 'تسویه در حساب کل'
                                        : `مانده درمان: ${shortToman(trtRem)}`
                                      : 'تسویه'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                          {balance === 0 && pTreatments.some((t) => Math.max(0, t.finalPrice - t.paidAmount) > 0) && (
                            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                              جمع پرداخت‌های عمومی ثبت‌شده در صندوق کل پرونده را تسویه کرده است.
                            </p>
                          )}
                        </div>
                      )}

                      {/* Live Clinical Stage Trackers (Lab & Implant) directly on Patient Card */}
                      {pLabs.slice(0, 1).map((l) => {
                        const steps = ['impression', 'sent', 'try_in', 'received', 'delivered'];
                        const stepIdx = Math.max(0, steps.indexOf(l.stage));
                        return (
                          <div key={l.id} className="rounded-xl bg-pink-50/80 dark:bg-pink-950/35 px-2.5 py-2 space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-black text-pink-800 dark:text-pink-200">
                              <span className="inline-flex items-center gap-1 flex-wrap">
                                <span>لابراتوار: {l.workType}</span>
                                <PalmerInline code={l.toothPalmer} className="text-pink-900 dark:text-pink-100" />
                              </span>
                              <span>{LAB_STAGES_FA[l.stage]}</span>
                            </div>
                            <div className="grid grid-cols-5 gap-1">
                              {steps.map((st, sIdx) => (
                                <div
                                  key={st}
                                  className={`h-1.5 rounded-full ${
                                    sIdx <= stepIdx ? 'bg-pink-500' : 'bg-pink-200/70 dark:bg-pink-900/50'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      {pImplants.slice(0, 1).map((im) => {
                        const steps = [
                          'planned',
                          'surgery',
                          'osseointegration',
                          'healing',
                          'impression',
                          'lab',
                          'delivered',
                        ];
                        const stepIdx = Math.max(0, steps.indexOf(im.stage));
                        return (
                          <div key={im.id} className="rounded-xl bg-cyan-50/80 dark:bg-cyan-950/35 px-2.5 py-2 space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-black text-cyan-800 dark:text-cyan-200">
                              <span className="inline-flex items-center gap-1 flex-wrap">
                                <span>ایمپلنت {im.brand}</span>
                                <PalmerInline code={im.toothPalmer} className="text-cyan-900 dark:text-cyan-100" />
                              </span>
                              <span>{IMPLANT_STAGES_FA[im.stage]}</span>
                            </div>
                            <div className="grid grid-cols-7 gap-1">
                              {steps.map((st, sIdx) => (
                                <div
                                  key={st}
                                  className={`h-1.5 rounded-full ${
                                    sIdx <= stepIdx ? 'bg-cyan-500' : 'bg-cyan-200/70 dark:bg-cyan-900/50'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDetailTab('info');
                            setActiveDetailPatientId(p.id);
                          }}
                          className="flex-1 min-h-10 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition whitespace-nowrap"
                        >
                          پرونده کامل
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDetailTab('history');
                            setActiveDetailPatientId(p.id);
                          }}
                          className="min-h-10 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-1 transition whitespace-nowrap"
                        >
                          <History className="w-3.5 h-3.5" />
                          تاریخچه
                        </button>
                        <button
                          type="button"
                          onClick={() => openPatientStatement(p)}
                          className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shrink-0 border border-transparent dark:border-slate-700"
                          title="چاپ صورت‌حساب"
                          aria-label="چاپ صورت‌حساب"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                </MinaCard>
              );
            }}
          />
          )}
        </div>
      )}

      {/* ==================== PALMER CHART TAB (11-CATEGORY + TOOTH HISTORY) ==================== */}
      {mode === 'patients' && activeChip === 'palmer' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPalmerPatientWheelOpen(true)}
              className="flex-1 min-h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-2 text-xs font-black text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2 transition min-w-[160px]"
            >
              <span className="truncate">
                {(() => {
                  const activePat = patients.find((p) => p.id === selectedPatientId) || patients[0];
                  return activePat
                    ? `${activePat.fullName} (${toPersianDigits(activePat.fileNumber)})`
                    : 'انتخاب بیمار';
                })()}
              </span>
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
            {canWriteTreatments && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const activePat = patients.find((p) => p.id === selectedPatientId) || patients[0] || null;
                    setVisitPlannerPatient(activePat);
                    setVisitPlannerOpen(true);
                  }}
                  className="min-h-10 px-2.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/60 text-sky-800 dark:text-sky-200 text-xs font-black flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>ویزیت کلی</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewTreatmentSheet(selectedPatientId)}
                  className="min-h-10 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shrink-0 whitespace-nowrap"
                >
                  + درمان دندان
                </button>
              </div>
            )}
          </div>
          {(() => {
            const activePat = patients.find((p) => p.id === (selectedPatientId || trtPatientId));
            return (
              <>
                <PalmerChart
                  selectedTooth={selectedTooth}
                  onSelectTooth={setSelectedTooth}
                  treatedTeeth={selectedPatientTeeth}
                  toothSurfaceMap={activePat?.toothSurfaceMap}
                  endoRecords={activePat?.endoRecords}
                  onSetToothStatus={
                    canWritePatients && canEditExistingRecords
                      ? (toothCode, status) => {
                          if (!activePat) return;
                          const nextMap = { ...(activePat.toothStatuses || {}) };
                          if (!status) {
                            delete nextMap[toothCode];
                          } else {
                            nextMap[toothCode] = status;
                          }
                          if (quickDossierActionLockRef.current) return;
                          quickDossierActionLockRef.current = true;
                          void upsertPatient({ ...activePat, toothStatuses: nextMap })
                            .catch((err) => {
                              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                setErrorFeedback('ذخیره وضعیت دندان در نمودار انجام نشد.');
                              }
                            })
                            .finally(() => {
                              quickDossierActionLockRef.current = false;
                            });
                        }
                      : undefined
                  }
                />
                {activePat && (
                  <ToothSurfaceEndoPanel
                    toothPalmer={selectedTooth}
                    patientName={activePat.fullName}
                    patientPhone={activePat.phone}
                    fileNumber={activePat.fileNumber}
                    doctorName={defaultDoctorNameForStaff}
                    toothSurfaceMap={activePat.toothSurfaceMap}
                    endoRecords={activePat.endoRecords}
                    canEdit={canWritePatients && canEditExistingRecords}
                    onSaveSurfaceMap={async (nextMap) => {
                      await upsertPatient({ ...activePat, toothSurfaceMap: nextMap });
                    }}
                    onSaveEndoRecord={async (toothCode, record) => {
                      const nextEndo = { ...(activePat.endoRecords || {}) };
                      if (!record) {
                        delete nextEndo[toothCode];
                      } else {
                        nextEndo[toothCode] = record;
                      }
                      const nextStatuses = { ...(activePat.toothStatuses || {}) };
                      if (record && !nextStatuses[toothCode]) {
                        nextStatuses[toothCode] = 'endo';
                      }
                      await upsertPatient({
                        ...activePat,
                        endoRecords: nextEndo,
                        toothStatuses: nextStatuses,
                      });
                    }}
                    onPrintEndoSlip={(slip) => setPrintSlip(slip)}
                  />
                )}
              </>
            );
          })()}
          {(() => {
            const activePat = patients.find((p) => p.id === (selectedPatientId || trtPatientId));
            if (!activePat) return null;
            const toothTrts = treatments.filter(
              (t) => matchPatientRecord(activePat, t) && t.toothPalmer === selectedTooth
            );
            const toothLabs = labOrders.filter(
              (l) => matchPatientRecord(activePat, l) && l.toothPalmer === selectedTooth
            );
            const toothImps = implants.filter(
              (im) => matchPatientRecord(activePat, im) && im.toothPalmer === selectedTooth
            );
            return (
              <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900 dark:text-slate-100 inline-flex items-center gap-1 flex-wrap">
                    <span>سوابق دندان</span>
                    <PalmerInline code={selectedTooth} className="text-rose-700 dark:text-rose-400" />
                    <span>برای {activePat.fullName}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDetailTab('history');
                      setActiveDetailPatientId(activePat.id);
                    }}
                    className="text-[11px] font-black text-teal-600 dark:text-teal-400"
                  >
                    تاریخچه کامل بیمار
                  </button>
                </div>
                {toothTrts.length === 0 && toothLabs.length === 0 && toothImps.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-bold py-2">
                    هنوز سابقه‌ای برای این دندان ثبت نشده است.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {toothTrts.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl bg-violet-50/70 dark:bg-violet-950/35 px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-black text-violet-900 dark:text-violet-200 block">{t.title}</span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                          </span>
                        </div>
                        <span className="font-black text-violet-700 dark:text-violet-300 tabular-nums">
                          {shortToman(t.finalPrice)}
                        </span>
                      </div>
                    ))}
                    {toothLabs.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-xl bg-pink-50/70 dark:bg-pink-950/35 px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-black text-pink-900 dark:text-pink-200 block">
                            لابراتوار: {l.workType} ({l.labName})
                          </span>
                          <span className="text-[11px] text-pink-700 dark:text-pink-300">
                            {LAB_STAGES_FA[l.stage]} · تحویل {formatJalaliDisplay(l.dueDateKey)}
                          </span>
                        </div>
                        <span className="font-black text-pink-700 dark:text-pink-300 tabular-nums">{shortToman(l.cost)}</span>
                      </div>
                    ))}
                    {toothImps.map((im) => (
                      <div
                        key={im.id}
                        className="rounded-xl bg-cyan-50/70 dark:bg-cyan-950/35 px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-black text-cyan-900 dark:text-cyan-200 block">ایمپلنت {im.brand}</span>
                          <span className="text-[11px] text-cyan-700 dark:text-cyan-300">
                            {IMPLANT_STAGES_FA[im.stage]} · جراحی {formatJalaliDisplay(im.surgeryDateKey)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* ==================== UNIFIED CLINICAL TIMELINE TAB ==================== */}
      {mode === 'patients' && activeChip === 'timeline' && (
        <div className="space-y-2.5">
          {/* Unified iOS 27 Workflow Timeline Sub-Chips (Unique Color + Live Count per Chip) */}
          <IOS27ChipBar
            size="sm"
            layoutNamespace="patients-timeline-filter"
            activeId={timelineFilter}
            onSelect={(id) =>
              setTimelineFilter(id as 'all' | 'lab' | 'implant' | 'treatment' | 'appointment')
            }
            items={[
              {
                id: 'all',
                label: 'همه روندها',
                count: activeWorkflowCount,
                icon: <Activity className="w-3.5 h-3.5" />,
                color: '#059669',
              },
              {
                id: 'lab',
                label: 'لابراتوار',
                count: labOrders.length,
                icon: <FlaskConical className="w-3.5 h-3.5" />,
                color: '#DB2777',
              },
              {
                id: 'implant',
                label: 'ایمپلنت',
                count: implants.length,
                icon: <Stethoscope className="w-3.5 h-3.5" />,
                color: '#0891B2',
              },
              {
                id: 'treatment',
                label: 'درمان‌های فعال',
                count: treatments.filter((t) => t.status !== 'completed').length,
                icon: <Stethoscope className="w-3.5 h-3.5" />,
                color: '#7C3AED',
              },
              {
                id: 'appointment',
                label: 'نوبت‌ها',
                count: appointments.length,
                icon: <Calendar className="w-3.5 h-3.5" />,
                color: '#2563EB',
              },
            ]}
          />

          {(() => {
            const labStagesOrder: LabStage[] = ['impression', 'sent', 'try_in', 'received', 'delivered'];
            const impStagesOrder: ImplantStage[] = [
              'planned',
              'surgery',
              'osseointegration',
              'healing',
              'impression',
              'lab',
              'delivered',
            ];
            const cards = patients
              .map((p) => {
                const pLabs =
                  timelineFilter === 'all' || timelineFilter === 'lab'
                    ? labOrders.filter((l) => matchPatientRecord(p, l))
                    : [];
                const pImplants =
                  timelineFilter === 'all' || timelineFilter === 'implant'
                    ? implants.filter((i) => matchPatientRecord(p, i))
                    : [];
                const pActiveTrts =
                  timelineFilter === 'all' || timelineFilter === 'treatment'
                    ? treatments.filter(
                        (t) =>
                          matchPatientRecord(p, t) &&
                          (timelineFilter === 'treatment' || t.status !== 'completed')
                      )
                    : [];
                const pApts =
                  timelineFilter === 'appointment'
                    ? appointments.filter((a) => matchPatientRecord(p, a))
                    : [];
                if (
                  pLabs.length === 0 &&
                  pImplants.length === 0 &&
                  pActiveTrts.length === 0 &&
                  pApts.length === 0
                ) {
                  return null;
                }
                return (
                  <div
                    key={p.id}
                    className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{p.fullName}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDetailTab('history');
                            setActiveDetailPatientId(p.id);
                          }}
                          className="min-h-10 px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 hover:bg-teal-100 text-xs font-black whitespace-nowrap"
                        >
                          تاریخچه
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDetailTab('info');
                            setActiveDetailPatientId(p.id);
                          }}
                          className="min-h-10 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-black whitespace-nowrap"
                        >
                          پرونده
                        </button>
                      </div>
                    </div>

                    {pLabs.map((l) => {
                      const idx = Math.max(0, labStagesOrder.indexOf(l.stage));
                      const nextStage = labStagesOrder[idx + 1];
                      return (
                        <div key={l.id} className="rounded-xl bg-pink-50/70 dark:bg-pink-950/35 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-bold text-pink-900 dark:text-pink-200 flex items-center gap-1.5 min-w-0">
                              <PalmerBadge code={l.toothPalmer} accentHex="#DB2777" size="xs" />
                              <span className="min-w-0 break-words leading-snug">
                                {l.workType} ({l.labName})
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-black text-pink-700 dark:text-pink-300 whitespace-nowrap">
                                {LAB_STAGES_FA[l.stage]}
                              </span>
                              {nextStage && hasPermission('lab_manage') && canEditExistingRecords && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (quickDossierActionLockRef.current) return;
                                    quickDossierActionLockRef.current = true;
                                    void upsertLabOrder({ ...l, stage: nextStage })
                                      .then(() => {
                                        setSuccessFeedback(
                                          `مرحله سفارش لابراتوار به «${LAB_STAGES_FA[nextStage]}» تغییر یافت.`
                                        );
                                      })
                                      .catch((err) => {
                                        if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                          setErrorFeedback('تغییر مرحله سفارش لابراتوار انجام نشد.');
                                        }
                                      })
                                      .finally(() => {
                                        quickDossierActionLockRef.current = false;
                                      });
                                  }}
                                  className="min-h-9 px-2.5 py-1 rounded-lg bg-pink-600 text-white text-[11px] font-black whitespace-nowrap shrink-0"
                                >
                                  مرحله بعد
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-5 gap-1">
                            {labStagesOrder.map((st, sIdx) => (
                              <div
                                key={st}
                                className={`h-1.5 rounded-full ${sIdx <= idx ? 'bg-pink-500' : 'bg-pink-200/60 dark:bg-pink-900/50'}`}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {pImplants.map((im) => {
                      const idx = Math.max(0, impStagesOrder.indexOf(im.stage));
                      const nextStage = impStagesOrder[idx + 1];
                      return (
                        <div key={im.id} className="rounded-xl bg-cyan-50/70 dark:bg-cyan-950/35 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-bold text-cyan-900 dark:text-cyan-200 flex items-center gap-1.5 min-w-0">
                              <PalmerBadge code={im.toothPalmer} accentHex="#0891B2" size="xs" />
                              <span className="min-w-0 break-words leading-snug">
                                ایمپلنت {im.brand}
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-black text-cyan-700 dark:text-cyan-300 whitespace-nowrap">
                                {IMPLANT_STAGES_FA[im.stage]}
                              </span>
                              {nextStage && hasPermission('implant_manage') && canEditExistingRecords && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (quickDossierActionLockRef.current) return;
                                    quickDossierActionLockRef.current = true;
                                    void upsertImplant({ ...im, stage: nextStage })
                                      .then(() => {
                                        setSuccessFeedback(
                                          `مرحله ایمپلنت به «${IMPLANT_STAGES_FA[nextStage]}» تغییر یافت.`
                                        );
                                      })
                                      .catch((err) => {
                                        if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                          setErrorFeedback('تغییر مرحله ایمپلنت انجام نشد.');
                                        }
                                      })
                                      .finally(() => {
                                        quickDossierActionLockRef.current = false;
                                      });
                                  }}
                                  className="min-h-9 px-2.5 py-1 rounded-lg bg-cyan-600 text-white text-[11px] font-black whitespace-nowrap shrink-0"
                                >
                                  مرحله بعد
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-7 gap-1">
                            {impStagesOrder.map((st, sIdx) => (
                              <div
                                key={st}
                                className={`h-1.5 rounded-full ${sIdx <= idx ? 'bg-cyan-500' : 'bg-cyan-200/60 dark:bg-cyan-900/50'}`}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {pActiveTrts.map((t) => (
                      <div key={t.id} className="rounded-xl bg-violet-50/70 dark:bg-violet-950/35 p-2.5 flex items-center justify-between text-xs">
                        <span className="font-bold text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
                          <PalmerBadge code={t.toothPalmer} accentHex="#7C3AED" size="xs" />
                          {t.title} · {t.doctorName}
                        </span>
                        <span className="text-[11px] font-black text-violet-700 dark:text-violet-300">
                          {TRT_STATUS_META[t.status].label}
                        </span>
                      </div>
                    ))}

                    {pApts.map((a) => (
                      <div key={a.id} className="rounded-xl bg-sky-50/70 dark:bg-sky-950/35 p-2.5 flex items-center justify-between text-xs">
                        <span className="font-bold text-sky-900 dark:text-sky-200">
                          نوبت {a.reason} · {formatJalaliDisplay(a.dateKey)} ({toPersianDigits(a.time)})
                        </span>
                        <span className="text-[11px] font-black text-sky-700 dark:text-sky-300">{a.doctorName}</span>
                      </div>
                    ))}
                  </div>
                );
              })
              .filter(Boolean);

            if (cards.length === 0) {
              return (
                <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                  مورد فعالی در این فیلتر ثبت نشده است.
                </div>
              );
            }
            return cards;
          })()}
        </div>
      )}

      {/* ==================== ARCHIVED PATIENTS TAB (ADMIN) ==================== */}
      {mode === 'patients' && activeChip === 'archive' && isAdminUser && (
        <div className="space-y-2.5">
          {archivedPatients.length === 0 ? (
            <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              پرونده بایگانی‌شده‌ای وجود ندارد. تمام پرونده‌های حذف‌شده با پشتیبان خودکار به این بخش منتقل می‌شوند.
            </div>
          ) : (
            archivedPatients.map((ap) => (
              <div
                key={ap.id}
                className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">{ap.fullName}</p>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    پرونده {toPersianDigits(ap.fileNumber)} · {toPersianDigits(ap.phone)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void restoreArchivedPatient(ap.id)}
                  className="min-h-10 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1 whitespace-nowrap"
                >
                  <ArchiveRestore className="w-3.5 h-3.5" />
                  بازگردانی
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== TREATMENTS LIST (MATCHING 023700 & 023742) ==================== */}
      {mode === 'treatments' && activeChip === 'records' && (
        <div className="space-y-3">
          <WorkflowProgressionRail
            workflowId="treatments"
            compact
            stepCounts={{
              planned: treatments.filter((t) => t.status === 'planned').length,
              in_progress: treatments.filter((t) => t.status === 'in_progress').length,
              completed: treatments.filter((t) => t.status === 'completed').length,
            }}
            nextActionHint="روی هر طرح درمان، دکمه «شروع درمان» یا «تبدیل به انجام‌شده» را بزنید تا به مرحله بعد و صندوق برود."
          />
          {/* Vertical Colored Clinical Summary Card */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1.5 text-[11.5px] font-bold tabular-nums shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">هزینه کل</span>
              <span className="font-black text-cyan-700 dark:text-cyan-400">{shortToman(treatmentStats.total)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">دریافتی</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(treatmentStats.paid)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">مانده</span>
              <span className={`font-black ${treatmentStats.remaining > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {treatmentStats.remaining > 0 ? shortToman(treatmentStats.remaining) : 'تسویه'}
              </span>
            </div>
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">تعرفه پایه</span>
                <span className="font-black text-violet-700 dark:text-violet-400">{shortToman(treatmentStats.doctorFee)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">لابراتوار</span>
                <span className="font-black text-pink-600 dark:text-pink-400">{shortToman(treatmentStats.labTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">مواد مصرفی</span>
                <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(treatmentStats.materialTotal)}</span>
              </div>
            </div>
          </div>

          {canWriteTreatments && (
            <div className="rounded-[20px] bg-gradient-to-l from-sky-50 via-white to-violet-50/70 dark:from-sky-950/40 dark:via-slate-900 dark:to-violet-950/40 border border-sky-200/80 dark:border-sky-800/50 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                  ویزیت و طرح درمان کلی
                </p>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                  انتخاب کار هر دندان · ذخیره خودکار پیش‌نویس
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVisitPlannerPatient(null);
                  setVisitPlannerOpen(true);
                }}
                className="min-h-10 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>ویزیت کلی</span>
              </button>
            </div>
          )}

          {/* Unified iOS 27 Treatment Status Filter Chips (Unique Color + Live Count per Chip) */}
          <IOS27ChipBar
            size="sm"
            layoutNamespace="treatments-status-filter"
            activeId={trtStatusFilter}
            onSelect={(id) => setTrtStatusFilter(id as 'all' | Treatment['status'])}
            items={[
              {
                id: 'all',
                label: 'همه',
                count: treatments.length,
                icon: <Stethoscope className="w-3.5 h-3.5" />,
                color: '#7C3AED',
              },
              {
                id: 'planned',
                label: 'برنامه‌ریزی',
                count: treatments.filter((t) => t.status === 'planned').length,
                icon: <Clock className="w-3.5 h-3.5" />,
                color: '#D97706',
              },
              {
                id: 'in_progress',
                label: 'در حال انجام',
                count: treatments.filter((t) => t.status === 'in_progress').length,
                icon: <Activity className="w-3.5 h-3.5" />,
                color: '#0284C7',
              },
              {
                id: 'completed',
                label: 'تکمیل‌شده',
                count: treatments.filter((t) => t.status === 'completed').length,
                icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                color: '#059669',
              },
            ]}
          />

          {/* Expandable Treatment Cards (Matching 023742) */}
          {listViewMode === 'monthly' && filteredTreatments.length > 0 ? (
            <div className="space-y-2">
              {groupItemsByJalaliMonth(
                filteredTreatments,
                (t) => t.dateKey,
                (t) => Math.max(0, t.finalPrice)
              ).map((group) => {
                const gKey = `trt-${group.ymKey}`;
                const collapsed = Boolean(collapsedMonths[gKey]);
                return (
                  <div key={gKey} className="space-y-1.5">
                    <MonthlyGroupHeader
                      label={group.label}
                      count={group.items.length}
                      countUnit="درمان"
                      totalAmount={group.totalAmount}
                      showTotal
                      totalTone="violet"
                      collapsed={collapsed}
                      onToggle={() =>
                        setCollapsedMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                      }
                    />
                    {!collapsed && (
                      <div className="space-y-1.5">
                        {group.items.map((t) => {
                          const matchedPat = patients.find((p) => matchPatientRecord(p, t));
                          const trtRemaining = Math.max(
                            0,
                            t.finalPrice - t.paidAmount - (t.insuranceShare ?? 0)
                          );
                          const tone =
                            t.status === 'completed'
                              ? 'emerald'
                              : t.status === 'in_progress'
                              ? 'cyan'
                              : 'amber';
                          return (
                            <MonthlyCompactRow
                              key={t.id}
                              tone={tone}
                              title={`${t.patientName} · ${t.title}`}
                              subtitle={`${t.toothPalmer || 'عمومی'} · ${t.doctorName} · ${formatJalaliDisplay(t.dateKey)}`}
                              fileNumber={matchedPat?.fileNumber || '—'}
                              isDebtor={t.status !== 'planned' && trtRemaining > 0}
                              metric={shortToman(t.finalPrice)}
                              metricTone={tone}
                              badgeText={
                                t.status === 'completed'
                                  ? 'تکمیل'
                                  : t.status === 'in_progress'
                                  ? 'در حال انجام'
                                  : 'طرح درمان'
                              }
                              badgeTone={tone}
                              onClick={() => {
                                triggerHaptic('selection');
                                openEditTreatmentSheet(t);
                              }}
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
            items={filteredTreatments}
            pageSize={30}
            hasMoreCloudOverride={treatmentsHasMore}
            loadingMoreCloud={loadingMoreTreatments}
            onLoadMoreCloud={loadMoreTreatmentsCloud}
            emptyState={
              <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center mx-auto">
                  <Stethoscope className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {searchQuery.trim() || trtStatusFilter !== 'all'
                      ? 'درمانی با این فیلتر یا عبارت یافت نشد'
                      : 'هنوز درمانی ثبت نشده است'}
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {searchQuery.trim() || trtStatusFilter !== 'all'
                      ? 'فیلتر وضعیت را روی همه بگذارید یا درمان جدید ثبت کنید.'
                      : 'برای شروع طرح درمان، تعرفه و محاسبه خودکار سهم پزشک، اولین درمان را ثبت کنید.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {(searchQuery.trim() || trtStatusFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setTrtStatusFilter('all');
                      }}
                      className="min-h-10 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                    >
                      نمایش همه درمان‌ها
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openNewTreatmentSheet()}
                    className="min-h-10 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ثبت درمان جدید</span>
                  </button>
                </div>
              </div>
            }
            renderItem={(t) => {
              const insShare = Math.min(t.finalPrice, Math.max(0, t.insuranceShare || 0));
              const patientDue = Math.max(0, t.finalPrice - insShare);
              const remaining = Math.max(0, patientDue - t.paidAmount);
              const pct = patientDue > 0 ? Math.min(100, Math.round((t.paidAmount / patientDue) * 100)) : 100;
              const isOpen = expandedCards[t.id] ?? false;
              const stMeta = TRT_STATUS_META[t.status] ?? TRT_STATUS_META.planned;

              const det = formatTreatmentInvoiceDetail(t);
              return (
                <MinaCard
                  key={t.id}
                  moduleId="treatments"
                  patientId={t.patientId}
                  patientName={t.patientName}
                  recordTitle={det.fullTitle}
                  toothPalmer={t.toothPalmer}
                  statusLabel={stMeta.label}
                  statusTone={
                    t.status === 'completed'
                      ? 'success'
                      : t.status === 'in_progress'
                      ? 'warning'
                      : 'info'
                  }
                  doctorName={t.doctorName}
                  dateLabel="تاریخ"
                  dateText={formatJalaliDisplay(t.dateKey)}
                  amountLabel="پرداختی"
                  amountText={t.paidAmount > 0 ? shortToman(t.paidAmount) : '۰ تومان'}
                  amountTone={t.paidAmount > 0 ? 'success' : 'neutral'}
                  balanceLabel="مانده"
                  balanceText={remaining > 0 ? shortToman(remaining) : 'تسویه'}
                  balanceTone={remaining > 0 ? 'danger' : 'success'}
                  accentHex="#7C3AED"
                  smsContextHint="followup"
                  onOpenSmartSms={(target) => setSmsTarget(target)}
                  collapsible
                  expanded={isOpen}
                  onToggleExpand={() =>
                    setExpandedCards((prev) => ({ ...prev, [t.id]: !isOpen }))
                  }
                >
                  <div className="space-y-3">
                    {det.detailSubtitle && (
                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-snug">
                        {det.detailSubtitle}
                      </p>
                    )}
                      {/* Cost Breakdown Box */}
                      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-1.5 text-xs">
                        <span className="block font-black text-slate-800 dark:text-slate-100 mb-1">تفکیک هزینه‌ها</span>
                        <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                          <span>تعرفه پایه درمان</span>
                          <span className="font-black text-violet-700 dark:text-violet-400 tabular-nums">
                            {shortToman(t.basePrice)}
                          </span>
                        </div>
                        {t.labCost > 0 && (
                          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                            <span>لابراتوار</span>
                            <span className="font-black text-pink-600 dark:text-pink-400 tabular-nums">
                              {shortToman(t.labCost)}
                            </span>
                          </div>
                        )}
                        {(t.materialCost ?? 0) > 0 && (
                          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                            <span>مواد مصرفی</span>
                            <span className="font-black text-orange-600 dark:text-orange-400 tabular-nums">
                              {shortToman(t.materialCost ?? 0)}
                            </span>
                          </div>
                        )}
                        {t.discount > 0 && (
                          <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                            <span>تخفیف</span>
                            <span className="font-black tabular-nums">−{shortToman(t.discount)}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800 font-black">
                          <span className="text-slate-900 dark:text-slate-100">مجموع</span>
                          <span className="text-violet-700 dark:text-violet-400 tabular-nums">{shortToman(t.finalPrice)}</span>
                        </div>
                      </div>

                      {/* Payment Progress */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">
                            پرداخت: {shortToman(t.paidAmount)} / {shortToman(t.finalPrice)}
                          </span>
                          <span className="text-violet-700 dark:text-violet-400 font-black">{toPersianDigits(pct)}٪</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-violet-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {(t.recordedByName || (t.paidAmount > 0 && t.paymentMethod)) && (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {t.recordedByName && (
                              <span>
                                ثبت توسط: <strong className="text-slate-700 dark:text-slate-200">{t.recordedByName}</strong>
                                {t.recordedByRole
                                  ? ` (${
                                      t.recordedByRole === 'admin'
                                        ? 'مدیر'
                                        : t.recordedByRole === 'doctor'
                                        ? 'پزشک'
                                        : t.recordedByRole === 'secretary'
                                        ? 'منشی'
                                        : 'حسابدار'
                                    })`
                                  : ''}
                              </span>
                            )}
                            {t.paidAmount > 0 && t.paymentMethod && (
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-black">
                                {t.paymentMethod === 'cash'
                                  ? 'نقدی'
                                  : t.paymentMethod === 'transfer'
                                  ? 'موبایل / اینترنتی'
                                  : 'کارتخوان (پوز)'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Iranian Standard 1-Tap Plan-to-Performed Conversion + Status Switch */}
                      {canWriteTreatments && canEditExistingRecords && (
                        <div className="space-y-2">
                          {t.status !== 'completed' && (
                            <div className="flex items-center gap-1.5">
                              {t.status === 'planned' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (trtStatusActionLockRef.current === t.id) return;
                                    trtStatusActionLockRef.current = t.id;
                                    triggerHaptic('selection');
                                    try {
                                      await upsertTreatment({
                                        ...t,
                                        status: 'in_progress',
                                        dateKey: getTodayJalaliKey(),
                                      });
                                      setSuccessFeedback(`طرح درمان ${t.patientName} وارد مرحله اجرا شد.`);
                                    } catch (err) {
                                      if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                        setErrorFeedback('تغییر وضعیت طرح درمان تکمیل نشد؛ لطفاً دوباره تلاش کنید.');
                                      }
                                    } finally {
                                      if (trtStatusActionLockRef.current === t.id) {
                                        trtStatusActionLockRef.current = null;
                                      }
                                    }
                                  }}
                                  className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black flex items-center justify-center gap-1 active:scale-95 transition"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>شروع درمان</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  if (trtStatusActionLockRef.current === t.id) return;
                                  trtStatusActionLockRef.current = t.id;
                                  triggerHaptic('success');
                                  const todayNow = getTodayJalaliKey();
                                  try {
                                    await upsertTreatment({
                                      ...t,
                                      status: 'completed',
                                      dateKey: todayNow,
                                    });
                                    const insShare = Math.min(
                                      Math.max(0, t.finalPrice),
                                      Math.max(0, t.insuranceShare || 0)
                                    );
                                    const remNow = Math.max(0, t.finalPrice - insShare - t.paidAmount);
                                    const matchedPat = patients.find((p) => p.id === t.patientId);
                                    setLastSavedPatientHandoff(null);
                                    setLastSavedTrtHandoff({
                                      patientId: t.patientId,
                                      patientName: t.patientName,
                                      toothPalmer: t.toothPalmer,
                                      fullTitle: det.fullTitle,
                                      doctorName: t.doctorName,
                                      remainingAmount: remNow,
                                      labCost: t.labCost || 0,
                                    });
                                    setSuccessFeedback(
                                      `درمان «${det.fullTitle}» برای ${t.patientName} به انجام‌شده تبدیل و به حساب بیمار اضافه شد.`
                                    );
                                    openPostTreatmentHandoff({
                                      patientId: t.patientId,
                                      patientName: t.patientName,
                                      patientPhone: matchedPat?.phone || '',
                                      toothPalmer: t.toothPalmer,
                                      fullTitle: det.fullTitle,
                                      rawTitle: t.title,
                                      doctorName: t.doctorName,
                                      remainingAmount: remNow,
                                      labCost: t.labCost || 0,
                                    });
                                  } catch (err) {
                                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                      setErrorFeedback('تکمیل درمان انجام نشد؛ لطفاً اتصال را بررسی کنید و دوباره تلاش کنید.');
                                    }
                                  } finally {
                                    if (trtStatusActionLockRef.current === t.id) {
                                      trtStatusActionLockRef.current = null;
                                    }
                                  }
                                }}
                                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1 active:scale-95 transition"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {t.status === 'planned'
                                    ? 'تبدیل به درمان انجام‌شده'
                                    : 'تکمیل درمان و ارجاع به صندوق'}
                                </span>
                              </button>
                            </div>
                          )}
                          <RadioSelectField
                            title="تغییر وضعیت درمان"
                            value={t.status}
                            accentHex="#7C3AED"
                            stackLevel={1}
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-100"
                            options={[
                              { value: 'planned', label: 'طرح درمان (برنامه‌ریزی)' },
                              { value: 'in_progress', label: 'در حال انجام' },
                              { value: 'completed', label: 'درمان انجام‌شده (تکمیل)' },
                            ]}
                            onChange={async (val) => {
                              if (trtStatusActionLockRef.current === t.id) return;
                              trtStatusActionLockRef.current = t.id;
                              try {
                                await upsertTreatment({
                                  ...t,
                                  status: val as Treatment['status'],
                                });
                                setSuccessFeedback(`وضعیت درمان ${t.patientName} به‌روزرسانی شد.`);
                              } catch (err) {
                                if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                  setErrorFeedback('تغییر وضعیت درمان انجام نشد.');
                                }
                              } finally {
                                if (trtStatusActionLockRef.current === t.id) {
                                  trtStatusActionLockRef.current = null;
                                }
                              }
                            }}
                          />
                        </div>
                      )}

                      {/* Direct 1-Tap Clinical Handoff Bar (Carries Exact Tooth & Details, Editable Doctor) */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const det = formatTreatmentInvoiceDetail(t);
                            jumpFromTreatmentToModule(
                              {
                                patientId: t.patientId,
                                patientName: t.patientName,
                                toothPalmer: t.toothPalmer,
                                fullTitle: det.fullTitle,
                                doctorName: t.doctorName,
                                remainingAmount: remaining,
                                labCost: t.labCost || 0,
                              },
                              'finance'
                            );
                          }}
                          className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1 active:scale-95 transition"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>مالی</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const det = formatTreatmentInvoiceDetail(t);
                            jumpFromTreatmentToModule(
                              {
                                patientId: t.patientId,
                                patientName: t.patientName,
                                toothPalmer: t.toothPalmer,
                                fullTitle: det.fullTitle,
                                doctorName: t.doctorName,
                                remainingAmount: remaining,
                                labCost: t.labCost || 0,
                              },
                              'lab'
                            );
                          }}
                          className="py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-[11px] font-black flex items-center justify-center gap-1 active:scale-95 transition"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>لابراتوار</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const det = formatTreatmentInvoiceDetail(t);
                            jumpFromTreatmentToModule(
                              {
                                patientId: t.patientId,
                                patientName: t.patientName,
                                toothPalmer: t.toothPalmer,
                                fullTitle: det.fullTitle,
                                doctorName: t.doctorName,
                                remainingAmount: remaining,
                                labCost: t.labCost || 0,
                              },
                              'implant'
                            );
                          }}
                          className="py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center justify-center gap-1 active:scale-95 transition"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          <span>ایمپلنت</span>
                        </button>
                      </div>

                      {/* Action Row */}
                      <div className="flex flex-wrap items-center gap-2">
                        {canWriteTreatments && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openEditTreatmentSheet(t)}
                            className="flex-1 min-h-10 py-2 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 text-xs font-black flex items-center justify-center gap-1 whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            ویرایش
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const patObj = patients.find((p) => p.id === t.patientId);
                            if (patObj) openPatientStatement(patObj);
                          }}
                          className="flex-1 min-h-10 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          فاکتور کامل
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDetailTab('chart');
                            setActiveDetailPatientId(t.patientId);
                          }}
                          className="flex-1 min-h-10 py-2 rounded-xl bg-cyan-50 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300 text-xs font-black whitespace-nowrap"
                        >
                          چارت پالمر
                        </button>
                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => {
                              void deleteTreatment(t.id).catch((err) => {
                                if (err instanceof Error && err.message === 'CANCELLED') return;
                                setErrorFeedback('حذف درمان انجام نشد؛ قفل رمز مدیر یا دسترسی را بررسی کنید.');
                              });
                            }}
                            className="min-h-10 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-black flex items-center gap-1 whitespace-nowrap"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Lock className="w-3 h-3" />
                            <Trash2 className="w-3.5 h-3.5" />
                            حذف
                          </button>
                        )}
                      </div>
                    </div>
                </MinaCard>
              );
            }}
          />
          )}
        </div>
      )}

      {/* ==================== SERVICE CATALOG TAB ==================== */}
      {mode === 'treatments' && activeChip === 'catalog' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {services.map((s) => (
            <div
              key={s.id}
              className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-violet-600 dark:text-violet-400">{s.category}</span>
                <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{s.title}</h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                  {shortToman(s.price)}
                </span>
                {canWriteTreatments && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      resetTreatmentSheetFields();
                      handleServiceSelect(s.id);
                      setTreatmentSheetOpen(true);
                    }}
                    className="min-h-9 px-2.5 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-800/50 text-[11px] font-black whitespace-nowrap"
                  >
                    + ثبت
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== NEW / EDIT PATIENT FROSTED SHEET (iOS 27 STACKED SUB-SHEETS) ==================== */}
      {(() => {
        const medItems = [
          { key: 'pregnantOrNursing', label: 'بارداری / شیردهی' },
          { key: 'hypertension', label: 'فشار خون' },
          { key: 'diabetes', label: 'دیابت' },
          { key: 'heartOrValve', label: 'بیماری قلبی' },
          { key: 'bloodThinners', label: 'رقیق‌کننده خون' },
          { key: 'bisphosphonates', label: 'بیس‌فسفونات' },
          { key: 'anestheticAllergy', label: 'حساسیت لیدوکائین' },
          { key: 'penicillinAllergy', label: 'حساسیت پنی‌سیلین' },
          { key: 'infectiousRisk', label: 'احتیاط عفونی' },
          { key: 'asthmaOrEpilepsy', label: 'آسم / صرع' },
        ] as const;
        const selectedMeds = medItems.filter((it) => Boolean(medicalChecklist[it.key]));
        const medBadgeCount =
          selectedMeds.length + (medicalAlerts.trim() ? 1 : 0) + (medications.trim() ? 1 : 0);
        const insuranceSummary =
          insuranceDetail.supplementaryInsurer && insuranceDetail.supplementaryInsurer !== 'ندارد'
            ? insuranceDetail.supplementaryInsurer
            : insuranceDetail.baseInsurer && insuranceDetail.baseInsurer !== 'آزاد'
            ? insuranceDetail.baseInsurer
            : 'آزاد';

        return (
          <>
            <GlassBottomSheet
              open={patientSheetOpen}
              confirmOnClose={Boolean(fullName.trim() || phone.trim() || nationalId.trim() || patientNotes.trim())}
              onClose={() => {
                setPatientSheetOpen(false);
                setPatientSubSheet(null);
                setNewIntakeUrl('');
                setNewIntakeError('');
                setNewIntakeCopied(false);
              }}
              title={editingPatientId ? 'ویرایش بیمار' : 'بیمار جدید'}
              accentHex="#10B981"
              icon={<UserPlus className="w-5 h-5" />}
              footer={
                <button
                  type="submit"
                  form="patient-main-form"
                  disabled={isSavingPatient}
                  className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-300 disabled:text-slate-500 text-white font-black text-sm shadow-sm transition flex items-center justify-center gap-2"
                >
                  {isSavingPatient && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isSavingPatient ? 'در حال ذخیره...' : 'ذخیره پرونده بیمار'}</span>
                </button>
              }
            >
              {!editingPatientId && (
                <div className="rounded-2xl bg-emerald-50/90 border border-emerald-200/80 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-emerald-900 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      لینک پذیرش آنلاین
                    </span>
                    <button
                      type="button"
                      disabled={newIntakeBusy}
                      onClick={async () => {
                        triggerHaptic('selection');
                        setNewIntakeError('');
                        setNewIntakeBusy(true);
                        try {
                          const res = await createPatientIntakeSqlApi({
                            mode: 'new_patient',
                            patientNameHint: fullName.trim() || undefined,
                            patientPhoneHint: phone.trim() || undefined,
                          });
                          setNewIntakeUrl(res.intake.publicUrl || '');
                        } catch (err) {
                          setNewIntakeError(
                            err instanceof Error ? err.message : 'ایجاد لینک پذیرش ناموفق بود.'
                          );
                        } finally {
                          setNewIntakeBusy(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black shrink-0 disabled:opacity-60"
                    >
                      {newIntakeBusy ? 'در حال ساخت...' : newIntakeUrl ? 'لینک جدید' : 'ساخت لینک'}
                    </button>
                  </div>
                  {newIntakeError && (
                    <p className="text-[11px] font-bold text-rose-600">{newIntakeError}</p>
                  )}
                  {newIntakeUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-emerald-200/60">
                      <span className="text-[11px] font-bold text-emerald-800 truncate max-w-[200px] dir-ltr">
                        {newIntakeUrl}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void copyTextSafely(newIntakeUrl).then((ok) => {
                              if (ok) {
                                setNewIntakeCopied(true);
                                triggerHaptic('success');
                                setTimeout(() => setNewIntakeCopied(false), 2000);
                              } else {
                                setErrorFeedback('کپی خودکار انجام نشد؛ لطفاً لینک را دستی انتخاب و کپی کنید.');
                              }
                            });
                          }}
                          className="px-2.5 py-1 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-[11px] font-black flex items-center gap-1"
                        >
                          {newIntakeCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {newIntakeCopied ? 'کپی شد' : 'کپی لینک'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSmsTarget({
                              patientName: fullName.trim() || 'بیمار گرامی',
                              patientPhone: phone.trim(),
                              preferredContext: 'general',
                              customTitle: 'ارسال لینک پذیرش آنلاین بیمار جدید',
                              customMessage: `بیمار گرامی، لطفاً پیش از مراجعه به مطب، فرم پذیرش و شرح‌حال پزشکی خود را از لینک زیر تکمیل فرمایید:\n${newIntakeUrl}`,
                            });
                          }}
                          className="px-2.5 py-1 rounded-xl bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          ارسال پیامک
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <form id="patient-main-form" onSubmit={handleSavePatient} className="space-y-2.5">
                {/* Step 1: Core Identity & Iranian File Number */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
                  <ClinicalStepHeader
                    step={1}
                    title="مشخصات هویتی و شماره پرونده"
                    hint="پذیرش استاندارد"
                    tone="emerald"
                  />
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">نوع هویت</label>
                    <RadioSelectField
                      title="نوع هویت"
                      value={idType}
                      accentHex="#0066FF"
                      stackLevel={1}
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: 'iranian', label: 'کد ملی ایرانی' },
                        { value: 'foreign', label: 'اتباع / گذرنامه' },
                        { value: 'infant', label: 'کودک / نوزاد' },
                      ]}
                      onChange={(val) => setIdType(val as 'iranian' | 'foreign' | 'infant')}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        نام و نام خانوادگی <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        name="name"
                        autoComplete="name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="نام کامل"
                        className={`w-full rounded-2xl border bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 ${
                          patientFormError && !fullName.trim() ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        تلفن همراه <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="tel"
                        name="tel"
                        autoComplete="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          setAllowSharedFamilyPhone(false);
                          setSharedPhoneMatch(null);
                        }}
                        placeholder="۰۹۱۲..."
                        dir={phone ? 'ltr' : 'rtl'}
                        className={`w-full rounded-2xl border bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-sm tabular-nums text-right text-slate-900 dark:text-slate-100 ${
                          (phone.trim() && !isValidIranianMobile(normalizeIranianMobile(phone))) ||
                          (patientFormError && !isValidIranianMobile(phone))
                            ? 'border-rose-400'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      />
                      {phone.trim() && (
                        <p
                          className={`mt-1 text-[11px] font-bold ${
                            isValidIranianMobile(normalizeIranianMobile(phone))
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isValidIranianMobile(normalizeIranianMobile(phone))
                            ? '✓ شماره همراه معتبر است'
                            : '۱۱ رقم با شروع ۰۹ وارد کنید'}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="patient-document" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {idType === 'foreign' ? (
                          <>کد فراگیر / گذرنامه <span className="text-rose-600">*</span></>
                        ) : idType === 'infant' ? (
                          'کد ملی (اختیاری)'
                        ) : (
                          <>کد ملی ۱۰ رقمی <span className="text-rose-600">*</span></>
                        )}
                      </label>
                      <input
                        type="text"
                        name="national-id"
                        autoComplete="off"
                        required={idType !== 'infant'}
                        inputMode={idType === 'foreign' ? 'text' : 'numeric'}
                        id="patient-document"
                        aria-invalid={Boolean(nationalId.trim() && !patientDocument.ok)}
                        aria-describedby={nationalId.trim() ? 'patient-document-result' : undefined}
                        value={nationalId}
                        onChange={(e) => setNationalId(e.target.value)}
                        dir={nationalId ? 'ltr' : 'rtl'}
                        placeholder={idType === 'foreign' ? 'کد فراگیر / گذرنامه' : 'مثلاً ۰۰۱۲۳۴۵۶۷۸'}
                        className={`w-full rounded-2xl border bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-sm tabular-nums text-right text-slate-900 dark:text-slate-100 ${
                          nationalId.trim() && !patientDocument.ok
                            ? 'border-rose-400'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      />
                      {nationalId.trim() && (
                        <p
                          id="patient-document-result"
                          role="status"
                          className={`mt-1 text-[11px] font-bold ${
                            patientDocument.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {patientDocument.ok
                            ? 'قالب شناسه درست است'
                            : patientDocument.message}
                        </p>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          شماره پرونده <span className="text-rose-600">*</span>
                        </label>
                        {!editingPatientId && (
                          <button
                            type="button"
                            onClick={() => setFileNumber(nextPatientFileNumber)}
                            className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                          >
                            <span>خودکار</span>
                            <span dir="ltr" className="tabular-nums">({nextPatientFileNumber})</span>
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        required
                        value={fileNumber}
                        onChange={(e) => setFileNumber(toEnglishDigits(e.target.value))}
                        dir={fileNumber ? 'ltr' : 'rtl'}
                        className={`w-full rounded-2xl border bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-sm font-bold tabular-nums text-right text-slate-900 dark:text-slate-100 ${
                          patientFormError && !fileNumber.trim() ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      جنسیت <span className="text-rose-600">*</span>
                    </label>
                    <RadioSelectField
                      title="جنسیت بیمار"
                      value={gender}
                      placeholder="— انتخاب جنسیت —"
                      accentHex="#0066FF"
                      stackLevel={1}
                      className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                        patientFormError && !gender ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                      }`}
                      options={[
                        { value: 'female', label: 'خانم' },
                        { value: 'male', label: 'آقا' },
                      ]}
                      onChange={(val) => setGender(val as '' | 'female' | 'male')}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">سال تولد</label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={birthYear}
                          onChange={(e) => setBirthYear(e.target.value)}
                          placeholder="۱۳۷۰"
                          className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-2.5 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
                        />
                        <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-3 pointer-events-none hidden sm:block" />
                      </div>
                      {birthYear.trim() && (() => {
                        const ageNow = calculateJalaliAge(birthYear);
                        return (
                          <p
                            className={`mt-1 text-[11px] font-bold tabular-nums ${
                              ageNow !== null
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {ageNow !== null ? `سن: ${toPersianDigits(ageNow)} سال` : '۴ رقم شمسی (مثلاً ۱۳۷۰)'}
                          </p>
                        );
                      })()}
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">ماه تولد</label>
                      <RadioSelectField
                        title="ماه تولد"
                        value={birthMonth ? String(birthMonth) : ''}
                        placeholder="ماه..."
                        accentHex="#0066FF"
                        stackLevel={1}
                        className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                        options={[
                          { value: '', label: 'نامشخص' },
                          ...PERSIAN_MONTHS.map((m, idx) => ({
                            value: String(idx + 1),
                            label: m,
                          })),
                        ]}
                        onChange={(val) => setBirthMonth(val ? Number(val) : '')}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">روز تولد</label>
                      <RadioSelectField
                        title="روز تولد"
                        value={birthDay ? String(birthDay) : ''}
                        placeholder="روز..."
                        accentHex="#0066FF"
                        stackLevel={1}
                        className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                        options={[
                          { value: '', label: 'نامشخص' },
                          ...Array.from({ length: 31 }, (_, i) => i + 1).map((d) => ({
                            value: String(d),
                            label: toPersianDigits(d),
                          })),
                        ]}
                        onChange={(val) => setBirthDay(val ? Number(val) : '')}
                      />
                    </div>
                  </div>
                </div>

                {allowSharedFamilyPhone && (
                  <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 p-3 space-y-2">
                    <p className="text-[11px] font-black text-indigo-800 dark:text-indigo-200">
                      عضو خانواده: {familyHeadName || sharedPhoneMatch?.fullName}
                    </p>
                    <input
                      type="text"
                      value={familyRelation}
                      onChange={(e) => setFamilyRelation(e.target.value)}
                      placeholder="نسبت خانوادگی"
                      className="w-full rounded-xl border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

                {/* Step 2: Quick Iranian Medical Red Flags + Sub-Sheets (Medical, Insurance, Recall) */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
                  <ClinicalStepHeader
                    step={2}
                    title="سوابق پزشکی حیاتی، بیمه و پیگیری"
                    hint="تیک سریع هشدارها"
                    tone="emerald"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {IRAN_MEDICAL_CHECKLIST_ITEMS.slice(0, 8).map((flag) => {
                      const active = Boolean(medicalChecklist[flag.key]);
                      return (
                        <button
                          key={flag.key}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            setMedicalChecklist((prev) => ({
                              ...prev,
                              [flag.key]: !prev[flag.key],
                            }));
                          }}
                          className={`min-h-9 px-2.5 py-1 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                            active
                              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-rose-50 hover:border-rose-200'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {flag.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <span className="block text-[11px] font-black text-slate-600 dark:text-slate-300">
                      وضعیت دریافت سابقه پزشکی (تفکیک دقیق از «فاقد سابقه»)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'not_collected', label: 'دریافت نشده' },
                          { id: 'confirmed_none', label: 'فاقد سابقه (تأیید)' },
                          { id: 'needs_doctor_review', label: 'بررسی پزشک' },
                        ] as const
                      ).map((opt) => {
                        const isSelected = medicalHistoryStatus === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setMedicalHistoryStatus(opt.id);
                            }}
                            className={`min-h-9 px-2 py-1 rounded-xl text-[11px] font-black border transition ${
                              isSelected
                                ? opt.id === 'confirmed_none'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : opt.id === 'needs_doctor_review'
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-amber-500 text-white border-amber-500'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* iOS 27 Stacked Sub-Sheet Drill Rows */}
                <div className="space-y-2">
                  <SheetDrillRow
                    label="جزئیات سوابق پزشکی و داروها"
                    value={
                      medBadgeCount > 0
                        ? `${toPersianDigits(medBadgeCount)} مورد`
                        : MEDICAL_HISTORY_STATUS_LABELS[medicalHistoryStatus]
                    }
                    valueTone={
                      medBadgeCount > 0 || medicalHistoryStatus === 'needs_doctor_review'
                        ? 'rose'
                        : medicalHistoryStatus === 'confirmed_none'
                        ? 'emerald'
                        : 'slate'
                    }
                    icon={<Activity className="w-4 h-4" />}
                    iconBgClass="bg-rose-50 text-rose-600"
                    onClick={() => setPatientSubSheet('medical')}
                  />
                  <SheetDrillRow
                    label="بیمه پایه و تکمیلی"
                    value={insuranceSummary}
                    valueTone={insuranceSummary !== 'آزاد' ? 'cyan' : 'slate'}
                    icon={<Shield className="w-4 h-4" />}
                    iconBgClass="bg-cyan-50 text-cyan-600"
                    onClick={() => setPatientSubSheet('insurance')}
                  />
                  <SheetDrillRow
                    label="معرف، آدرس و چکاپ دوره‌ای"
                    value={`${toPersianDigits(recallMonths)} ماهه`}
                    valueTone="emerald"
                    icon={<Clock className="w-4 h-4" />}
                    iconBgClass="bg-emerald-50 text-emerald-600"
                    onClick={() => setPatientSubSheet('recall_extra')}
                  />
                </div>

                {(() => {
                  const missing: string[] = [];
                  if (!fullName.trim()) missing.push('نام و نام خانوادگی');
                  if (!isValidIranianMobile(normalizeIranianMobile(phone))) {
                    missing.push('موبایل معتبر');
                  }
                  if (!patientDocument.ok) {
                    missing.push(idType === 'foreign' ? 'شناسه اتباع یا گذرنامه معتبر' : 'کد ملی معتبر');
                  }
                  if (!fileNumber.trim()) missing.push('شماره پرونده');
                  if (!gender) missing.push('جنسیت');
                  if (birthYear.trim() && calculateJalaliAge(birthYear) === null) {
                    missing.push('سال تولد ۴ رقمی معتبر');
                  }
                  if (missing.length === 0) return null;
                  return (
                    <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-[11px] font-black text-amber-900 dark:text-amber-200">
                      الزامی برای ذخیره پرونده: {missing.join(' · ')}
                    </div>
                  );
                })()}

                {patientTrustState !== 'IDLE' && (
                  <OperationTrustBadge state={patientTrustState} />
                )}

                {patientFormError && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-3 py-2.5 text-xs font-black text-rose-800 dark:text-rose-200 space-y-2">
                    <p>{patientFormError}</p>
                    <div className="flex flex-wrap gap-2">
                      {sharedPhoneMatch && (
                        <button
                          type="button"
                          onClick={() => {
                            setAllowSharedFamilyPhone(true);
                            setFamilyHeadId(sharedPhoneMatch.id);
                            setFamilyHeadName(sharedPhoneMatch.fullName);
                            setPatientFormError('');
                            setPatientTrustState('EDITING');
                          }}
                          className="min-h-9 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-black"
                        >
                          ثبت عضو خانواده «{sharedPhoneMatch.fullName}»
                        </button>
                      )}
                      {similarNameMatch && (
                        <button
                          type="button"
                          onClick={() => {
                            setAllowSimilarNamePatient(true);
                            setSimilarNameMatch(null);
                            setPatientFormError('');
                            setPatientTrustState('EDITING');
                          }}
                          className="min-h-9 px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[11px] font-black"
                        >
                          تأیید بیمار مستقل (غیرتکراری)
                        </button>
                      )}
                      {duplicateExistingPatient && (
                        <button
                          type="button"
                          onClick={() => {
                            setPatientSheetOpen(false);
                            setPatientSubSheet(null);
                            setActiveDetailTab('info');
                            setActiveDetailPatientId(duplicateExistingPatient.id);
                          }}
                          className="min-h-9 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-black"
                        >
                          باز کردن پرونده {duplicateExistingPatient.fullName}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </form>
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 1: MEDICAL HISTORY ==================== */}
            <GlassBottomSheet
              open={patientSheetOpen && patientSubSheet === 'medical'}
              onClose={() => setPatientSubSheet(null)}
              stackLevel={1}
              title="سوابق پزشکی و حساسیت"
              accentHex="#F43F5E"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setPatientSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-black shadow-md transition"
                >
                  تأیید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">افزودن سابقه پزشکی</label>
                  <RadioSelectField
                    title="افزودن سابقه پزشکی"
                    value=""
                    placeholder="انتخاب سابقه..."
                    searchable
                    accentHex="#E11D48"
                    stackLevel={2}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={medItems
                      .filter((it) => !medicalChecklist[it.key])
                      .map((it) => ({ value: it.key, label: it.label }))}
                    onChange={(val) => {
                      const k = val as (typeof medItems)[number]['key'] | '';
                      if (!k) return;
                      setMedicalChecklist((prev) => ({ ...prev, [k]: true }));
                    }}
                  />
                </div>

                {selectedMeds.length > 0 && (
                  <div className="space-y-1.5">
                    {selectedMeds.map((it) => (
                      <div
                        key={it.key}
                        className="flex items-center justify-between rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
                      >
                        <span>{it.label}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setMedicalChecklist((prev) => ({ ...prev, [it.key]: false }))
                          }
                          className="text-rose-500 dark:text-rose-300 hover:text-rose-700 px-1.5"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">سایر حساسیت‌ها</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={medicalAlerts}
                      onChange={(e) => setMedicalAlerts(e.target.value)}
                      placeholder="حساسیت دارویی یا غذایی..."
                      className="flex-1 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                    <VoiceDictationButton
                      compact
                      onTranscript={(txt) =>
                        setMedicalAlerts((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">داروهای مصرفی</label>
                  <input
                    type="text"
                    value={medications}
                    onChange={(e) => setMedications(e.target.value)}
                    placeholder="داروهای فعلی..."
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 2: INSURANCE ==================== */}
            <GlassBottomSheet
              open={patientSheetOpen && patientSubSheet === 'insurance'}
              onClose={() => setPatientSubSheet(null)}
              stackLevel={1}
              title="بیمه پایه و تکمیلی"
              accentHex="#06B6D4"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setPatientSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition"
                >
                  تأیید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">بیمه پایه</label>
                    <RadioSelectField
                      title="بیمه پایه"
                      value={insuranceDetail.baseInsurer || IRAN_BASE_INSURANCES[0]}
                      accentHex="#06B6D4"
                      stackLevel={2}
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={IRAN_BASE_INSURANCES.map((b) => ({ value: b, label: b }))}
                      onChange={(val) =>
                        setInsuranceDetail((prev) => ({ ...prev, baseInsurer: val }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">بیمه تکمیلی</label>
                    <RadioSelectField
                      title="بیمه تکمیلی"
                      value={insuranceDetail.supplementaryInsurer || 'ندارد'}
                      searchable
                      accentHex="#06B6D4"
                      stackLevel={2}
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={IRAN_SUPPLEMENTARY_INSURANCES.map((sup) => ({
                        value: sup,
                        label: sup,
                      }))}
                      onChange={(val) =>
                        setInsuranceDetail((prev) => ({
                          ...prev,
                          supplementaryInsurer: val,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">شماره بیمه‌نامه</label>
                    <input
                      type="text"
                      value={insuranceDetail.policyNumber || ''}
                      onChange={(e) =>
                        setInsuranceDetail((prev) => ({ ...prev, policyNumber: e.target.value }))
                      }
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">شماره معرفی‌نامه</label>
                    <input
                      type="text"
                      value={insuranceDetail.referralNumber || ''}
                      onChange={(e) =>
                        setInsuranceDetail((prev) => ({ ...prev, referralNumber: e.target.value }))
                      }
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">درصد فرانشیز</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={
                        insuranceDetail.franchisePercent !== undefined
                          ? toPersianDigits(insuranceDetail.franchisePercent)
                          : ''
                      }
                      onChange={(e) => {
                        const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                        setInsuranceDetail((prev) => ({
                          ...prev,
                          franchisePercent: d ? Math.max(0, Math.min(100, Number(d))) : undefined,
                        }));
                      }}
                      placeholder="۱۰"
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">سقف تعهد سالانه</label>
                    <TomanAmountInput
                      value={insuranceDetail.annualCeiling || 0}
                      onChange={(v) =>
                        setInsuranceDetail((prev) => ({
                          ...prev,
                          annualCeiling: v > 0 ? v : undefined,
                        }))
                      }
                      placeholder="۰"
                      inputClassName="rounded-2xl py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80"
                    />
                  </div>
                </div>
              </div>
            </GlassBottomSheet>

            {/* ==================== STACKED SUB-SHEET 3: RECALL, REFERRAL & ADDRESS ==================== */}
            <GlassBottomSheet
              open={patientSheetOpen && patientSubSheet === 'recall_extra'}
              onClose={() => setPatientSubSheet(null)}
              stackLevel={1}
              title="چکاپ دوره‌ای، معرف و آدرس"
              accentHex="#10B981"
              footer={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    setPatientSubSheet(null);
                  }}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition"
                >
                  تأیید و بازگشت
                </button>
              }
            >
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">دوره چکاپ</label>
                    <RadioSelectField
                      title="دوره چکاپ دوره‌ای"
                      value={String(recallMonths)}
                      accentHex="#10B981"
                      stackLevel={2}
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: '3', label: '۳ ماهه' },
                        { value: '6', label: '۶ ماهه' },
                        { value: '12', label: '۱۲ ماهه' },
                      ]}
                      onChange={(val) => {
                        const m = Number(val);
                        setRecallMonths(m);
                        setRecallDateKey(addJalaliMonths(getTodayJalaliKey(), m));
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تاریخ چکاپ</label>
                    <JalaliDatePicker modal value={recallDateKey} onChange={setRecallDateKey} />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">نحوه آشنایی</label>
                    <RadioSelectField
                      title="نحوه آشنایی با مطب"
                      value={referralSource}
                      placeholder="انتخاب..."
                      accentHex="#10B981"
                      stackLevel={2}
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: '', label: 'انتخاب نشده' },
                        ...PATIENT_REFERRAL_SOURCES.map((src) => ({
                          value: src,
                          label: src,
                        })),
                      ]}
                      onChange={(val) => setReferralSource(val)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">نام معرف</label>
                    <input
                      type="text"
                      value={referrerName}
                      onChange={(e) => setReferrerName(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تلفن دوم / منزل</label>
                  <input
                    type="tel"
                    autoComplete="tel-national"
                    value={secondaryPhone}
                    onChange={(e) => setSecondaryPhone(e.target.value)}
                    dir={secondaryPhone ? 'ltr' : 'rtl'}
                    placeholder="مثلاً ۰۲۱-۸۸۷۷۶۶۵۵"
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 tabular-nums text-right"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">آدرس</label>
                  <input
                    type="text"
                    name="street-address"
                    autoComplete="street-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">یادداشت</label>
                    <VoiceDictationButton
                      compact
                      onTranscript={(txt) =>
                        setPatientNotes((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                      }
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={patientNotes}
                    onChange={(e) => setPatientNotes(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </GlassBottomSheet>
          </>
        );
      })()}

      {/* ==================== NEW / EDIT TREATMENT FROSTED SHEET (023710 - 023731, L-SHAPED PALMER) ==================== */}
      <GlassBottomSheet
        open={treatmentSheetOpen}
        confirmOnClose={Boolean(trtTitle.trim() || selectedTooth.trim() || trtBasePrice > 0 || trtNotes.trim())}
        onClose={() => {
          setLinkedVisit(null);
          setTreatmentSheetOpen(false);
          setTrtSubSheetOpen(false);
        }}
        title={editingTreatmentId ? 'ویرایش درمان' : 'درمان جدید'}
        accentHex="#7C3AED"
        icon={<Stethoscope className="w-5 h-5" />}
        footer={
          (() => {
            const grossTotal = trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost;
            const finalAmt = Math.max(0, grossTotal - trtDiscount);
            const safeIns = Math.min(finalAmt, Math.max(0, trtInsuranceShare));
            const maxPayable = Math.max(0, finalAmt - safeIns);
            const maxSecDiscPct = reminderPrefs.maxSecretaryDiscountPercent ?? 10;
            const discExceeded =
              !isAdminUser &&
              trtDiscount > 0 &&
              grossTotal > 0 &&
              Math.round((trtDiscount / grossTotal) * 100) > maxSecDiscPct;
            const isDupTrt = treatments.some((x) => {
              if (editingTreatmentId && x.id === editingTreatmentId) return false;
              if (x.patientId !== trtPatientId) return false;
              if ((x.toothPalmer || '').trim() !== selectedTooth.trim()) return false;
              if (x.dateKey !== (trtDateKey || getTodayJalaliKey())) return false;
              const sameTitle =
                Boolean(trtTitle.trim()) &&
                normalizePersianSearch(x.title || '') === normalizePersianSearch(trtTitle.trim());
              const sameService = Boolean(trtServiceId && x.serviceId && x.serviceId === trtServiceId);
              return sameTitle || sameService;
            });
            return (
              <button
                type="submit"
                form="treatment-entry-form"
                disabled={
                  isSavingTreatment ||
                  !trtPatientId ||
                  !trtDoctorId ||
                  !selectedTooth.trim() ||
                  !trtTitle.trim() ||
                  grossTotal <= 0 ||
                  trtPaidAmount > maxPayable ||
                  (trtPaidAmount > 0 && !trtPaymentMethod) ||
                  discExceeded ||
                  isDupTrt
                }
                className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white font-black text-sm shadow-sm transition flex items-center justify-center gap-2"
              >
                {isSavingTreatment && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSavingTreatment ? 'در حال ذخیره...' : 'ذخیره درمان'}</span>
              </button>
            );
          })()
        }
      >
        <form id="treatment-entry-form" onSubmit={handleSaveTreatment} className="space-y-3">
          {trtTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={trtTrust.state} detail={trtTrust.detail || undefined} />
          )}
          {trtFormError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 px-3 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-200">
              {trtFormError}
            </div>
          )}
          {hasRestoredTrtDraft && !editingTreatmentId && (
            <div className="rounded-2xl bg-sky-50 border border-sky-200 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-bold text-sky-900">
              <span>ادامه مراحل پیش‌نویس ذخیره‌شده بازیابی شد.</span>
              <button
                type="button"
                onClick={() => {
                  clearWorkflowDraft(TREATMENT_DRAFT_STORAGE_KEY);
                  resetTreatmentSheetFields();
                }}
                className="px-2 py-1 rounded-lg bg-white border border-sky-200 text-sky-800 font-black shrink-0"
              >
                شروع فرم جدید
              </button>
            </div>
          )}
          {(() => {
            if (!trtPatientId || !selectedTooth.trim() || (!trtTitle.trim() && !trtServiceId)) return null;
            const normTitle = normalizePersianSearch(trtTitle.trim());
            const targetDk = trtDateKey || getTodayJalaliKey();
            const dup = treatments.find((x) => {
              if (editingTreatmentId && x.id === editingTreatmentId) return false;
              if (x.patientId !== trtPatientId) return false;
              if ((x.toothPalmer || '').trim() !== selectedTooth.trim()) return false;
              if (x.dateKey !== targetDk) return false;
              const sameTitle = Boolean(normTitle) && normalizePersianSearch(x.title || '') === normTitle;
              const sameService = Boolean(trtServiceId && x.serviceId && x.serviceId === trtServiceId);
              return sameTitle || sameService;
            });
            if (!dup) return null;
            const roleFa =
              dup.recordedByRole === 'admin'
                ? 'مدیر'
                : dup.recordedByRole === 'doctor'
                ? 'پزشک'
                : dup.recordedByRole === 'secretary'
                ? 'منشی'
                : dup.recordedByRole === 'accountant'
                ? 'حسابدار'
                : '';
            const who = dup.recordedByName || dup.doctorName || 'یکی از پرسنل';
            return (
              <div className="rounded-2xl bg-rose-50 border border-rose-300 px-3 py-2.5 text-[11px] font-bold text-rose-900 space-y-1">
                <div className="flex items-center gap-1.5 font-black text-rose-800">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>این کار قبلاً ثبت شده است (جلوگیری از ثبت تکراری)</span>
                </div>
                <p className="leading-relaxed">
                  ثبت‌شده توسط <strong>{who}</strong>
                  {roleFa ? ` (${roleFa})` : ''} در تاریخ {formatJalaliDisplay(dup.dateKey)} · مبلغ{' '}
                  {shortToman(dup.finalPrice)}
                  {dup.paidAmount > 0 ? ` · پرداختی ${shortToman(dup.paidAmount)}` : ''}
                </p>
              </div>
            );
          })()}
          {/* Step 1: Patient, Clinical Medical Alerts & Treating Doctor */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={1}
              title="بیمار، پزشک معالج و هشدارهای پرونده"
              tone="violet"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  بیمار <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setTrtPatientWheelOpen(true)}
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 px-3 py-2.5 text-xs font-bold flex items-center justify-between gap-1.5 transition"
                >
                  <span className="truncate text-slate-900 dark:text-slate-100">
                    {patients.find((p) => p.id === trtPatientId)?.fullName || 'انتخاب بیمار'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
              <DoctorLockField
                mode="id"
                value={trtDoctorId}
                onChange={setTrtDoctorId}
                doctors={doctors}
                label="پزشک"
                required
                onOpenCustomPicker={() => setTrtDoctorWheelOpen(true)}
              />
            </div>

            {(() => {
              if (!trtPatientId || editingTreatmentId) return null;
              const pat = patients.find((p) => p.id === trtPatientId);
              const latestPatTrt = treatments
                .filter((t) => (pat ? matchPatientRecord(pat, t) : t.patientId === trtPatientId))
                .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
              if (!latestPatTrt) return null;
              const nextSug = suggestNextClinicalProcedure(latestPatTrt.title);
              if (!nextSug) return null;
              return (
                <div className="rounded-2xl bg-violet-50/80 border border-violet-200/80 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5 text-[11px] font-black text-violet-950">
                    <span className="truncate">
                      سابقه اخیر دندان {formatPalmerUnicode(latestPatTrt.toothPalmer || selectedTooth || 'UR 1')}: {latestPatTrt.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {nextSug.options.map((opt) => {
                      const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === opt.presetShortLabel);
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            if (latestPatTrt.toothPalmer) setSelectedTooth(latestPatTrt.toothPalmer);
                            if (latestPatTrt.doctorId && !isDoctorRole) setTrtDoctorId(latestPatTrt.doctorId);
                            if (preset) {
                              setTrtProcedureShort(preset.shortLabel);
                              setTrtTitle(preset.fullTitle);
                              setTrtBasePrice(preset.defaultPrice);
                              setTrtLabCost(preset.defaultLabCost);
                            } else {
                              setTrtTitle(opt.label);
                            }
                            setTrtAutoLabManualOverride(false);
                          }}
                          className="px-2.5 py-1 rounded-xl bg-white hover:bg-violet-100 border border-violet-300 text-violet-900 text-[11px] font-black transition active:scale-95"
                        >
                          ادامه خودکار: {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <PatientMedicalAlertBanner
              patient={patients.find((p) => p.id === trtPatientId)}
              showInsuranceBadge
            />
          </div>

          {/* Step 2: Clinical Mode (Plan vs Performed) + Palmer Tooth & Surfaces */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={2}
              title="مرحله ثبت، انتخاب دندان (پالمر) و سطوح"
              hint={trtStatus === 'planned' ? 'پیش‌فاکتور بدون بدهی' : 'ثبت در دفتر مالی'}
              tone="violet"
            />

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'planned', label: 'طرح درمان', activeCls: 'bg-sky-600 text-white border-sky-600' },
                  { id: 'in_progress', label: 'در حال انجام', activeCls: 'bg-amber-500 text-white border-amber-500' },
                  { id: 'completed', label: 'انجام‌شده ✓', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                ] as const
              ).map((st) => {
                const isAct = trtStatus === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setTrtStatus(st.id);
                    }}
                    className={`min-h-10 py-2 px-2 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                      isAct
                        ? `${st.activeCls} shadow-xs`
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>

            {/* Locked L-Shaped Palmer Tooth Picker */}
            <PalmerToothPicker
              value={selectedTooth}
              onChange={(nextTooth) => {
                setSelectedTooth(nextTooth);
                const patObj = patients.find((p) => p.id === trtPatientId);
                const existingSurf = patObj?.toothSurfaceMap?.[nextTooth];
                if (existingSurf) {
                  const keys = (['M', 'O', 'D', 'B', 'L'] as ToothSurfaceKey[]).filter(
                    (k) => existingSurf[k] && existingSurf[k] !== 'healthy'
                  );
                  setTrtSurfaces(keys);
                }
              }}
              required
              onAfterSelect={() => {
                if (!trtTitle.trim()) {
                  setTrtServiceWheelOpen(true);
                }
              }}
              label="دندان (سیستم پالمر)"
              accentHex="#7C3AED"
            />

            {/* 1-Tap Dental Surfaces Selector (M / O / D / B / L) for Complete Invoice Details */}
            <div className="rounded-2xl bg-violet-50/60 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/50 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-black text-violet-950 dark:text-violet-200">
                  سطوح درگیر دندان (برای ثبت دقیق در فاکتور)
                </span>
                {trtSurfaces.length > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-violet-600 text-white text-[11px] font-black">
                    {summarizeTreatmentSurfaces(
                      trtSurfaces.reduce((acc, k) => {
                        acc[k] = trtSurfaceMaterial;
                        return acc;
                      }, {} as Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>>)
                    )}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(
                  [
                    { k: 'M', label: 'M مزیال' },
                    { k: 'O', label: 'O اکلوزال' },
                    { k: 'D', label: 'D دیستال' },
                    { k: 'B', label: 'B باکال' },
                    { k: 'L', label: 'L لینگوال' },
                  ] as const
                ).map(({ k, label }) => {
                  const active = trtSurfaces.includes(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setTrtSurfaces((prev) =>
                          prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]
                        );
                      }}
                      className={`py-1.5 px-1 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                        active
                          ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-violet-200 dark:border-violet-800/50 hover:bg-violet-100/60'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {trtSurfaces.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'composite', label: 'کامپوزیت' },
                      { id: 'amalgam', label: 'آمالگام' },
                      { id: 'crown', label: 'روکش' },
                      { id: 'temp', label: 'پانسمان' },
                      { id: 'sealant', label: 'سیلانت' },
                    ] as const
                  ).map((mat) => (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setTrtSurfaceMaterial(mat.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black shrink-0 border ${
                        trtSurfaceMaterial === mat.id
                          ? 'bg-slate-900 dark:bg-violet-600 text-white border-slate-900 dark:border-violet-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {mat.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Step 3: Service Selector, Clinical Diagnosis & Date */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={3}
              title="خدمت درمانی، تشخیص و تاریخ"
              tone="violet"
            />
            <RadioSelectField
              title="انتخاب سریع خدمت درمانی"
              value={CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === trtProcedureShort)?.id || ''}
              placeholder="انتخاب سریع خدمت..."
              searchable
              accentHex="#7C3AED"
              stackLevel={1}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              options={CLINICAL_PROCEDURE_PRESETS.map((preset) => ({
                value: preset.id,
                label: preset.shortLabel,
                subtitle: shortToman(preset.defaultPrice),
              }))}
              onChange={(presetId) => {
                const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.id === presetId);
                if (!preset) return;
                setTrtProcedureShort(preset.shortLabel);
                setTrtTitle(preset.fullTitle);
                setTrtBasePrice(preset.defaultPrice);
                setTrtLabCost(preset.defaultLabCost);
              }}
            />
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setTrtServiceWheelOpen(true);
              }}
              className="w-full rounded-xl border border-violet-200/80 dark:border-violet-800/50 bg-violet-50/40 dark:bg-violet-950/30 hover:bg-violet-50 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2 transition"
            >
              <span className="truncate">
                {(() => {
                  const s = services.find((item) => item.id === trtServiceId);
                  return s ? `${s.title} · ${shortToman(s.price)}` : 'لیست تعرفه‌های مطب';
                })()}
              </span>
              <ChevronDown className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
            </button>
            <input
              type="text"
              required
              value={trtTitle}
              onChange={(e) => {
                setTrtTitle(e.target.value);
                setTrtAutoLabManualOverride(false);
              }}
              placeholder="نام خدمت درمانی *"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
            <label
              className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 cursor-pointer transition ${
                trtAutoSendToLab
                  ? 'bg-pink-50/90 dark:bg-pink-950/40 border-pink-300 dark:border-pink-800/60 text-pink-950 dark:text-pink-200'
                  : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={trtAutoSendToLab}
                  onChange={(e) => {
                    setTrtAutoLabManualOverride(true);
                    setTrtAutoSendToLab(e.target.checked);
                  }}
                  className="w-4 h-4 accent-pink-600 rounded shrink-0"
                />
                <div className="min-w-0">
                  <span className="block text-[11px] font-black truncate">
                    ارسال خودکار به بخش لابراتوار پس از ثبت
                  </span>
                  <span className="block text-[11px] font-bold opacity-80 truncate">
                    {trtAutoSendToLab
                      ? `تشخیص خودکار: ${detectedTrtLabReq.workType} (${detectedTrtLabReq.reason})`
                      : detectedTrtLabReq.reason}
                  </span>
                </div>
              </div>
              <FlaskConical
                className={`w-4 h-4 shrink-0 ${
                  trtAutoSendToLab ? 'text-pink-600' : 'text-slate-400'
                }`}
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">تشخیص بالینی</label>
                  <VoiceDictationButton
                    compact
                    onTranscript={(txt) =>
                      setTrtDiagnosis((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                    }
                  />
                </div>
                <input
                  type="text"
                  value={trtDiagnosis}
                  onChange={(e) => setTrtDiagnosis(e.target.value)}
                  placeholder="مثلاً پوسیدگی عمیق / پالپیت..."
                  className="w-full min-w-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <JalaliDatePicker
                modal
                required
                label="تاریخ درمان"
                value={trtDateKey}
                onChange={setTrtDateKey}
              />
            </div>
          </div>

          {/* Step 4: Primary Cost, Auto-Insurance Franchise & Payment Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={4}
              title="تعرفه، سهم بیمه و دریافتی صندوق"
              tone="violet"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  تعرفه پایه درمان <span className="text-rose-600">*</span>
                </label>
                <TomanAmountInput
                  disabled={Boolean(editingTreatmentId) && !canEditLockedPrices}
                  value={trtBasePrice}
                  onChange={setTrtBasePrice}
                  showReadableHint
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">پرداختی این جلسه</label>
                  <button
                    type="button"
                    onClick={() => {
                      const payable = Math.max(
                        0,
                        Math.max(0, trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost - trtDiscount) -
                          trtInsuranceShare
                      );
                      setTrtPaidAmount(payable);
                    }}
                    className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    تسویه کامل
                  </button>
                </div>
                <TomanAmountInput
                  value={trtPaidAmount}
                  onChange={setTrtPaidAmount}
                  showReadableHint
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
            </div>

            {trtPaidAmount > 0 && (
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  روش پرداخت <span className="text-rose-600">*</span>
                </label>
                <RadioSelectField
                  title="روش پرداخت"
                  stackLevel={2}
                  placeholder="— انتخاب روش پرداخت —"
                  value={trtPaymentMethod}
                  onChange={(val) => setTrtPaymentMethod(val as 'pos' | 'transfer' | 'cash' | '')}
                  options={[
                    { value: '', label: '— انتخاب روش پرداخت —' },
                    { value: 'pos', label: 'کارتخوان (پوز)' },
                    { value: 'transfer', label: 'موبایل / اینترنتی (کارت‌به‌کارت)' },
                    { value: 'cash', label: 'نقدی' },
                  ]}
                  className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                    !trtPaymentMethod ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
                {trtPaymentMethod === 'pos' && (
                  <p className="text-[11px] font-bold text-sky-700 dark:text-sky-300 px-1">
                    این مبلغ به‌صورت خودکار در بخش «پوز و جابجایی» ثبت می‌شود.
                  </p>
                )}
              </div>
            )}

            {(() => {
              const selectedPat = patients.find((p) => p.id === trtPatientId);
              const fran = selectedPat?.insuranceDetail?.franchisePercent;
              if (typeof fran !== 'number' || fran <= 0 || fran >= 100) return null;
              const coverPct = 100 - fran;
              return (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    const netFee = Math.max(
                      0,
                      trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost - trtDiscount
                    );
                    setTrtInsuranceShare(Math.round((netFee * coverPct) / 100));
                    setTrtInsuranceClaimStatus('pending');
                  }}
                  className="w-full py-1.5 px-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 border border-teal-200 dark:border-teal-800/60 text-teal-800 dark:text-teal-300 text-[11px] font-black transition"
                >
                  محاسبه خودکار سهم بیمه بیمار ({toPersianDigits(coverPct)}٪ پوشش · فرانشیز {toPersianDigits(fran)}٪)
                </button>
              );
            })()}

            {Boolean(editingTreatmentId) && !canEditLockedPrices && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                قفل قیمت
              </p>
            )}

            {(() => {
              const payable = Math.max(
                0,
                Math.max(0, trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost - trtDiscount) -
                  trtInsuranceShare
              );
              const rem = Math.max(0, payable - trtPaidAmount);
              return (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-[11.5px] font-bold tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">سهم پرداختی بیمار</span>
                    <span className="font-black text-cyan-700 dark:text-cyan-400">{shortToman(payable)}</span>
                  </div>
                  {trtInsuranceShare > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">سهم بیمه</span>
                      <span className="font-black text-teal-700 dark:text-teal-400">{shortToman(trtInsuranceShare)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">دریافتی</span>
                    <span className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(trtPaidAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">مانده</span>
                    <span className={`font-black ${rem > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {rem > 0 ? shortToman(rem) : 'تسویه'}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Stacked Sub-Sheet Drill Row for Lab, Materials, Discount, Insurance & Plan */}
          {(() => {
            const parts: string[] = [];
            if (trtLabCost > 0) parts.push(`لابراتوار ${shortToman(trtLabCost)}`);
            if (trtMaterialCost > 0) parts.push(`مواد ${shortToman(trtMaterialCost)}`);
            if (trtConsumables.length > 0) parts.push(`${toPersianDigits(trtConsumables.length)} قلم انبار`);
            if (trtOtherCost > 0) parts.push(`سایر ${shortToman(trtOtherCost)}`);
            if (trtDiscount > 0) parts.push(`تخفیف ${shortToman(trtDiscount)}`);
            if (trtInsuranceShare > 0) parts.push(`بیمه ${shortToman(trtInsuranceShare)}`);
            if (trtPlan.trim()) parts.push('طرح درمان');
            if (trtNotes.trim()) parts.push('یادداشت');
            return (
              <SheetDrillRow
                icon={<Wallet className="w-4 h-4" />}
                iconBgClass="bg-violet-50 text-violet-600"
                label="لابراتوار، مواد و بیمه"
                value={parts.length > 0 ? parts.slice(0, 2).join(' · ') : 'اختیاری'}
                valueTone={parts.length > 0 ? 'violet' : 'slate'}
                onClick={() => {
                  triggerHaptic('selection');
                  setTrtSubSheetOpen(true);
                }}
              />
            );
          })()}

          {(() => {
            const pat = patients.find((p) => p.id === trtPatientId);
            if (!pat) return null;
            const grossTotal = trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost;
            const finalPrice = Math.max(0, grossTotal - trtDiscount);
            const safeIns = Math.min(finalPrice, Math.max(0, trtInsuranceShare));
            const addedUnpaid =
              trtStatus === 'planned' ? 0 : Math.max(0, finalPrice - safeIns - trtPaidAmount);
            const cov = evaluatePatientGuaranteeCoverage({
              patientId: pat.id,
              patientName: pat.fullName,
              financials,
              treatments,
              implants,
              excludeTreatmentId: editingTreatmentId,
            });
            if (cov.heldGuaranteeTotal <= 0) return null;
            const res = validateNewCommitmentAgainstGuarantee({
              coverage: cov,
              addedDebtOrInstallment: addedUnpaid,
            });
            if (res.ok) return null;
            return (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800/60 px-3 py-2.5 text-xs font-black text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{res.error}</span>
              </div>
            );
          })()}

          {(() => {
            const trtMissing: string[] = [];
            const grossTotal = trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost;
            const finalPrice = Math.max(0, grossTotal - trtDiscount);
            const safeIns = Math.min(finalPrice, Math.max(0, trtInsuranceShare));
            const maxPayable = Math.max(0, finalPrice - safeIns);
            const maxSecDiscPct = reminderPrefs.maxSecretaryDiscountPercent ?? 10;
            const discExceeded =
              !isAdminUser &&
              trtDiscount > 0 &&
              grossTotal > 0 &&
              Math.round((trtDiscount / grossTotal) * 100) > maxSecDiscPct;
            if (!trtPatientId) trtMissing.push('بیمار');
            if (!trtDoctorId) trtMissing.push('پزشک');
            if (!selectedTooth.trim()) trtMissing.push('دندان پالمر');
            if (!trtTitle.trim()) trtMissing.push('عنوان خدمت');
            if (grossTotal <= 0) {
              trtMissing.push('مبلغ درمان');
            }
            if (trtPaidAmount > 0 && !trtPaymentMethod) {
              trtMissing.push('روش پرداخت');
            }
            return (
              <>
                {trtPaidAmount > maxPayable && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200">
                    پرداختی ({shortToman(trtPaidAmount)}) از سهم قابل پرداخت بیمار ({shortToman(maxPayable)}) بیشتر است.
                  </div>
                )}
                {discExceeded && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200">
                    سقف تخفیف مجاز منشی {toPersianDigits(maxSecDiscPct)}٪ است (نیاز به تأیید مدیر).
                  </div>
                )}
                {trtMissing.length > 0 && (
                  <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-[11px] font-black text-amber-900 dark:text-amber-200">
                    الزامی: {trtMissing.join(' · ')}
                  </div>
                )}
              </>
            );
          })()}
        </form>
      </GlassBottomSheet>

      {/* STACKED SUB-SHEET: TREATMENT SECONDARY COSTS, INSURANCE & PLAN (LEVEL 1) */}
      <GlassBottomSheet
        open={treatmentSheetOpen && trtSubSheetOpen}
        onClose={() => setTrtSubSheetOpen(false)}
        stackLevel={1}
        title="جزئیات مالی و طرح درمان"
        subtitle="لابراتوار، مواد و بیمه"
        accentHex="#7C3AED"
        icon={<Wallet className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => setTrtSubSheetOpen(false)}
            className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black shadow-sm transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="space-y-3">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">هزینه لابراتوار</label>
              <TomanAmountInput
                value={trtLabCost}
                onChange={setTrtLabCost}
                inputClassName="rounded-xl py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">مواد مصرفی</label>
              <TomanAmountInput
                value={trtMaterialCost}
                onChange={setTrtMaterialCost}
                inputClassName="rounded-xl py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">سایر هزینه‌ها</label>
              <TomanAmountInput
                value={trtOtherCost}
                onChange={setTrtOtherCost}
                inputClassName="rounded-xl py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تخفیف (تومان)</label>
              <TomanAmountInput
                disabled={Boolean(editingTreatmentId) && !canEditLockedPrices}
                value={trtDiscount}
                onChange={setTrtDiscount}
                inputClassName="rounded-xl py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">سهم بیمه</label>
              <TomanAmountInput
                value={trtInsuranceShare}
                onChange={(v) => {
                  setTrtInsuranceShare(v);
                  if (v > 0 && trtInsuranceClaimStatus === 'none') setTrtInsuranceClaimStatus('pending');
                  if (v <= 0) setTrtInsuranceClaimStatus('none');
                }}
                inputClassName="rounded-xl py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">مطالبه بیمه</label>
              <RadioSelectField
                title="وضعیت مطالبه بیمه"
                value={trtInsuranceClaimStatus}
                accentHex="#0D9488"
                stackLevel={1}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={[
                  { value: 'none', label: 'آزاد' },
                  { value: 'pending', label: 'در انتظار' },
                  { value: 'submitted', label: 'ارسال‌شده' },
                  { value: 'settled', label: 'تسویه‌شده' },
                ]}
                onChange={(val) =>
                  setTrtInsuranceClaimStatus(
                    val as NonNullable<Treatment['insuranceClaimStatus']>
                  )
                }
              />
            </div>
          </div>

          {!editingTreatmentId && inventory.length > 0 && (
            <div className="rounded-2xl bg-cyan-50/60 border border-cyan-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-cyan-900 inline-flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-cyan-600" />
                  کسر متریال مصرفی از انبار (از نزدیک‌ترین انقضا)
                </span>
                {trtConsumables.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-cyan-600 text-white text-[11px] font-black">
                    {toPersianDigits(trtConsumables.length)} قلم
                  </span>
                )}
              </div>
              {recordedSupply || trtStatus === 'planned' || !hasPermission('inventory_manage') ? (
                <p className="text-xs leading-6">{recordedSupply
                  ? 'مصرف قبلاً ثبت شده است. اصلاح موجودی را در انبار انجام دهید.'
                  : trtStatus === 'planned' ? 'پس از شروع درمان می‌توانید مواد مصرفی را انتخاب کنید.'
                  : 'انتخاب مواد به دسترسی مدیریت انبار نیاز دارد.'}</p>
              ) : <RadioSelectField
                title="انتخاب متریال مصرفی جلسه درمان"
                value=""
                placeholder="+ انتخاب متریال مصرفی جلسه درمان..."
                searchable
                searchPlaceholder="جستجوی نام متریال..."
                accentHex="#06B6D4"
                stackLevel={1}
                className="w-full rounded-xl border border-cyan-200 dark:border-cyan-400/30 bg-white dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={inventory
                  .filter((i) => i.quantity > 0)
                  .map((i) => ({
                    value: i.id,
                    label: i.name,
                    subtitle: `موجودی: ${toPersianDigits(i.quantity)} ${i.baseUnitName || i.unit}`,
                  }))}
                onChange={(invId) => {
                  const inv = inventory.find((x) => x.id === invId);
                  if (!inv) return;
                  setTrtConsumables((prev) => {
                    const idx = prev.findIndex((c) => c.inventoryItemId === inv.id);
                    if (idx >= 0) {
                      return prev.map((c, i) =>
                        i === idx ? { ...c, quantityPieces: c.quantityPieces + 1 } : c
                      );
                    }
                    return [
                      ...prev,
                      {
                        inventoryItemId: inv.id,
                        itemName: inv.name,
                        quantityPieces: 1,
                        unitName: inv.location || 'انبار مرکزی',
                      },
                    ];
                  });
                }}
              />}
              {trtConsumables.map((c, idx) => (
                <div
                  key={c.inventoryItemId}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white border border-cyan-100 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-bold text-slate-800 truncate flex-1">{c.itemName}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={recordedSupply}
                    value={toPersianDigits(c.quantityPieces)}
                    onChange={(e) => {
                      const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                      const q = Math.max(1, Number(d) || 1);
                      setTrtConsumables((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, quantityPieces: q } : x))
                      );
                    }}
                    className="w-14 rounded-lg bg-slate-100 px-1.5 py-1 text-center font-black tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={recordedSupply}
                    onClick={() => setTrtConsumables((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-rose-600 font-black text-[11px]"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}

          <input
            type="text"
            value={trtPlan}
            onChange={(e) => setTrtPlan(e.target.value)}
            placeholder="طرح درمان..."
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
          />
          <div className="flex items-start gap-1.5">
            <textarea
              rows={2}
              value={trtNotes}
              onChange={(e) => setTrtNotes(e.target.value)}
              placeholder="یادداشت..."
              className="flex-1 min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
            />
            <VoiceDictationButton
              compact
              onTranscript={(txt) =>
                setTrtNotes((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
              }
            />
          </div>
        </div>
      </GlassBottomSheet>

      <IOSWheelPickerModal
        open={sortWheelOpen}
        onClose={() => setSortWheelOpen(false)}
        title="مرتب‌سازی لیست بیماران"
        accentHex="#10B981"
        options={[
          { value: 'default', label: 'پیش‌فرض کلینیک' },
          { value: 'debt_desc', label: 'بیشترین بدهی' },
          { value: 'file_desc', label: 'جدیدترین شماره پرونده' },
          { value: 'name_asc', label: 'نام بیمار (الف تا ی)' },
        ]}
        value={patientSortBy}
        onChange={(v) => setPatientSortBy(v as 'default' | 'debt_desc' | 'name_asc' | 'file_desc')}
      />

      <IOSWheelPickerModal
        open={palmerPatientWheelOpen}
        onClose={() => setPalmerPatientWheelOpen(false)}
        title="انتخاب بیمار برای چارت پالمر"
        accentHex="#E11D48"
        searchable
        options={patients.map((p) => ({
          value: p.id,
          label: p.fullName,
          subtitle: `پرونده ${toPersianDigits(p.fileNumber)} · ${toPersianDigits(p.phone)}`,
        }))}
        value={selectedPatientId}
        onChange={(pid) => {
          setSelectedPatientId(pid);
          if (linkedVisit && linkedVisit.patientId !== pid) setLinkedVisit(null);
          setTrtPatientId(pid);
        }}
      />

      <IOSWheelPickerModal
        open={trtPatientWheelOpen}
        onClose={() => setTrtPatientWheelOpen(false)}
        title="انتخاب بیمار"
        accentHex="#7C3AED"
        searchable
        options={patients.map((p) => ({
          value: p.id,
          label: p.fullName,
          subtitle: `پرونده ${toPersianDigits(p.fileNumber)} · ${toPersianDigits(p.phone)}`,
        }))}
        value={trtPatientId}
        onChange={(pid) => {
          if (linkedVisit && linkedVisit.patientId !== pid) setLinkedVisit(null);
          setTrtPatientId(pid);
          applyPatientContextMemory(pid);
          advanceToNextRequiredStep(
            [
              { id: 'patient', isFilled: true },
              {
                id: 'doctor',
                isFilled: Boolean(trtDoctorId) || isDoctorRole,
                onActivate: () => setTrtDoctorWheelOpen(true),
              },
              {
                id: 'service',
                isFilled: Boolean(trtTitle.trim()),
                onActivate: () => setTrtServiceWheelOpen(true),
              },
            ],
            'patient'
          );
        }}
      />

      <IOSWheelPickerModal
        open={trtDoctorWheelOpen}
        onClose={() => setTrtDoctorWheelOpen(false)}
        title="انتخاب پزشک معالج"
        accentHex="#7C3AED"
        options={doctors.map((d) => ({
          value: d.id,
          label: d.name,
        }))}
        value={trtDoctorId}
        onChange={(did) => {
          setTrtDoctorId(did);
          advanceToNextRequiredStep(
            [
              { id: 'doctor', isFilled: true },
              {
                id: 'service',
                isFilled: Boolean(trtTitle.trim()),
                onActivate: () => setTrtServiceWheelOpen(true),
              },
            ],
            'doctor'
          );
        }}
      />

      <IOSWheelPickerModal
        open={trtServiceWheelOpen}
        onClose={() => setTrtServiceWheelOpen(false)}
        title="انتخاب خدمت درمانی"
        accentHex="#7C3AED"
        searchable
        options={services.map((s) => ({
          value: s.id,
          label: s.title,
          subtitle: s.category,
          badge: shortToman(s.price),
          category: s.category,
        }))}
        value={trtServiceId}
        onChange={(sid) => {
          handleServiceSelect(sid);
          advanceToNextRequiredStep(
            [
              { id: 'service', isFilled: true },
              {
                id: 'tooth',
                isFilled: Boolean(selectedTooth.trim()),
                stepSelector: '#treatment-entry-form [data-required-field="true"][data-required-filled="false"]',
              },
            ],
            'service'
          );
        }}
      />

      <FullMouthVisitPlannerSheet
        open={visitPlannerOpen}
        onClose={() => setVisitPlannerOpen(false)}
        initialPatient={visitPlannerPatient}
        stackLevel={0}
        onOpenImplantForTooth={(pat, tooth, doc, extraTeeth) => {
          try {
            sessionStorage.setItem(
              'minadental_focus_patient_module',
              JSON.stringify({
                patientId: pat.id,
                patientName: pat.fullName,
                targetModule: 'implant',
                autoOpenNew: true,
                toothPalmer: tooth,
                extraTeeth: extraTeeth && extraTeeth.length > 0 ? extraTeeth : undefined,
                doctorName: doc,
              })
            );
          } catch {
            // ignore storage errors
          }
          setVisitPlannerOpen(false);
          onNavigate?.('implant');
        }}
      />

      {(() => {
        if (!completedTrtPopup) return null;
        const todayNow = getTodayJalaliKey();
        const nextSug = suggestPostVisitNextSession({
          reason: completedTrtPopup.rawTitle,
          sessionStep: '',
          notes: '',
        });
        const suggestedDate = addJalaliDays(todayNow, nextSug.daysAhead);
        const postOpProto = detectPostOpProtocol(completedTrtPopup.rawTitle);
        const postOpSms = buildPostOpMessage({
          protocol: postOpProto,
          patientName: completedTrtPopup.patientName,
          toothPalmer: completedTrtPopup.toothPalmer,
          clinicName: clinicName || 'کلینیک مینادنتال',
          clinicPhone: reminderPrefs.letterhead?.phone || '',
        });
        const details: StepPopupDetail[] = [
          { label: 'بیمار', value: completedTrtPopup.patientName },
          { label: 'درمان ثبت‌شده', value: completedTrtPopup.fullTitle },
          ...(completedTrtPopup.toothPalmer
            ? [{ label: 'دندان', value: formatPalmerUnicode(completedTrtPopup.toothPalmer) }]
            : []),
          ...(completedTrtPopup.autoCreatedLabWorkType
            ? [
                {
                  label: 'سفارش لابراتوار',
                  value: `${completedTrtPopup.autoCreatedLabWorkType} (ثبت خودکار شد ✓)`,
                },
              ]
            : []),
          {
            label: 'مانده بدهی این درمان',
            value:
              completedTrtPopup.remainingAmount > 0
                ? formatToman(completedTrtPopup.remainingAmount)
                : 'تسویه کامل',
          },
          {
            label: 'پیشنهاد جلسه بعد',
            value: `${nextSug.title} (${formatJalaliDisplay(suggestedDate)})`,
          },
        ];

        const actions: StepPopupAction[] = [
          {
            label:
              completedTrtPopup.remainingAmount > 0
                ? `رفتن به مالی و دریافت هزینه (${formatToman(completedTrtPopup.remainingAmount)})`
                : 'مشاهده وضعیت مالی و صندوق',
            tone: 'primary',
            icon: <Wallet className="w-4 h-4 shrink-0" />,
            onClick: () => jumpFromTreatmentToModule(completedTrtPopup, 'finance'),
          },
          ...(completedTrtPopup.remainingAmount > 0
            ? [
                {
                  label: 'بیمار فعلاً پرداخت نمی‌کند (ثبت بدهی در پرونده)',
                  tone: 'neutral' as const,
                  icon: <Clock className="w-4 h-4 shrink-0 text-amber-600" />,
                  onClick: () => {
                    triggerHaptic('selection');
                    setSuccessFeedback(
                      `مبلغ ${formatToman(
                        completedTrtPopup.remainingAmount
                      )} به‌عنوان مانده بدهی در پرونده «${completedTrtPopup.patientName}» ذخیره شد.`
                    );
                    setCompletedTrtPopup(null);
                  },
                },
              ]
            : []),
          ...(completedTrtPopup.autoCreatedLabWorkType
            ? [
                {
                  label: `ورود به لابراتوار (${completedTrtPopup.autoCreatedLabWorkType})`,
                  tone: 'neutral' as const,
                  icon: <FlaskConical className="w-4 h-4 shrink-0 text-pink-600" />,
                  onClick: () => {
                    triggerHaptic('selection');
                    sessionStorage.setItem(
                      'minadental_focus_patient_module',
                      JSON.stringify({
                        patientId: completedTrtPopup.patientId,
                        patientName: completedTrtPopup.patientName,
                        targetModule: 'lab',
                        autoOpenNew: false,
                        toothPalmer: completedTrtPopup.toothPalmer,
                        doctorName: completedTrtPopup.doctorName,
                      })
                    );
                    onNavigate?.('lab');
                  },
                },
              ]
            : completedTrtPopup.requiresLab || completedTrtPopup.labCost > 0 || nextSug.isLabRelated
            ? [
                {
                  label: 'ارسال به لابراتوار (پر کردن خودکار)',
                  tone: 'neutral' as const,
                  icon: <FlaskConical className="w-4 h-4 shrink-0 text-pink-600" />,
                  onClick: () => jumpFromTreatmentToModule(completedTrtPopup, 'lab'),
                },
              ]
            : []),
          {
            label: `ثبت نوبت جلسه بعد: ${nextSug.title}`,
            tone: 'neutral',
            icon: <Calendar className="w-4 h-4 shrink-0 text-sky-600" />,
            onClick: () => {
              triggerHaptic('selection');
              sessionStorage.setItem(
                'minadental_focus_patient_module',
                JSON.stringify({
                  patientId: completedTrtPopup.patientId,
                  patientName: completedTrtPopup.patientName,
                  patientPhone: completedTrtPopup.patientPhone,
                  targetModule: 'appointments',
                  autoOpenNew: true,
                  dateKey: suggestedDate,
                  reason: nextSug.title,
                  doctorName: completedTrtPopup.doctorName,
                  toothPalmer: completedTrtPopup.toothPalmer,
                  notes: `ادامه درمان: ${completedTrtPopup.fullTitle}`,
                })
              );
              onNavigate?.('appointments');
            },
          },
          {
            label: `ارسال مراقبت‌های پس از درمان (${postOpProto.shortLabel})`,
            tone: 'neutral',
            icon: <HeartPulse className="w-4 h-4 shrink-0 text-rose-600" />,
            onClick: () => {
              setSmsTarget({
                patientId: completedTrtPopup.patientId,
                patientName: completedTrtPopup.patientName,
                patientPhone: completedTrtPopup.patientPhone,
                customToothPalmer: completedTrtPopup.toothPalmer,
                preferredContext: 'followup',
                customTitle: `مراقبت‌های پس از درمان (${postOpProto.shortLabel})`,
                customMessage: postOpSms,
              });
            },
          },
        ];

        return (
          <StepConfirmPopup
            open
            title={
              completedTrtPopup.autoCreatedLabWorkType
                ? 'درمان و سفارش لابراتوار خودکار ثبت شد'
                : 'درمان ثبت شد — وضعیت تسویه مالی'
            }
            description={
              completedTrtPopup.autoCreatedLabWorkType
                ? `سفارش «${completedTrtPopup.autoCreatedLabWorkType}» برای دندان ${formatPalmerUnicode(
                    completedTrtPopup.toothPalmer
                  )} در لابراتوار ذخیره شد. آیا هزینه بیمار در صندوق دریافت شود؟`
                : completedTrtPopup.remainingAmount > 0
                ? 'برای دریافت هزینه به بخش مالی بروید یا اگر بیمار فعلاً پرداخت نمی‌کند، بدهی در پرونده ذخیره بماند.'
                : nextSug.note
            }
            tone="primary"
            details={details}
            actions={actions}
            dismissLabel="باشه، بستن"
            onClose={() => setCompletedTrtPopup(null)}
          />
        );
      })()}

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <Suspense fallback={null}>
        <PatientDetailSheet
          patient={activeDetailPatient}
          initialTab={activeDetailTab}
          onNavigate={onNavigate}
          onClose={() => setActiveDetailPatientId(null)}
          onEditPatient={(pat) => {
            setActiveDetailPatientId(null);
            handleEditPatient(pat);
          }}
        />
      </Suspense>
    </ModulePageShell>
  );
};
