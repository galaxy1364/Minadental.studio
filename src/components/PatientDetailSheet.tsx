import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { secureRandomToken } from '../utils/secureId';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowUpCircle,
  Barcode,
  Bell,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Heart,
  HeartPulse,
  History,
  Link2,
  Lock,
  MapPin,
  MessageSquareText,
  Package,
  Phone,
  Pill,
  Play,
  Plus,
  Printer,
  QrCode,
  ScrollText,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Tag,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { IMPLANT_ADJUNCT_PRESETS, getAllImplantBrandPresets } from '../data/implantCatalog';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { WorkflowProgressionRail } from './WorkflowProgressionRail';
import { resolveCheckLifecycleState } from '../config/clinicWorkflowHierarchy';
import { DoctorLockField } from './DoctorLockField';
import { Badge, EmptyState, StatCard } from './ui';
import {
  Appointment,
  ImplantExtraUnit,
  ImplantStage,
  ImplantSurgeryItem,
  LabStage,
  ModuleId,
  Patient,
  PatientTagId,
  Treatment,
} from '../types/clinic';
import {
  evaluatePatientGuaranteeCoverage,
  formatGuaranteeReturnBlockers,
  getInstallmentRemainingAmount,
  maxWorkCeilingForGuarantee,
  validateNewCommitmentAgainstGuarantee,
} from '../utils/guaranteeValidation';
import { triggerHaptic } from '../utils/haptics';
import { advanceToNextRequiredStep } from '../utils/formAutoAdvance';
import { formatTreatmentInvoiceDetail } from '../utils/treatmentInvoiceDetail';
import {
  buildTelHref,
  calculateJalaliAge,
  getCurrentIranTehranTimeHHMM,
  isPediatricPatient,
  toAsciiDigits,
} from '../utils/iranValidation';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getJalaliKeyInTehran,
  getTodayJalaliKey,
  gregorianToJalali,
  jalaliToKey,
  PERSIAN_MONTHS,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';
import { buildPatientRunningLedger } from '../utils/patientLedger';
import { PATIENT_TAG_META } from '../utils/patientTags';
import {
  buildPostOpMessage,
  detectPostOpProtocol,
  POST_OP_PROTOCOLS,
  PostOpProtocolId,
} from '../utils/postOpProtocols';
import { IOS27ChipBar } from './IOS27ChipBar';
import {
  createPatientIntakeSqlApi,
  fetchPatientAuditLogsSql,
  PatientAuditLogEntry,
} from '../utils/sqlSyncClient';
import { ClockTimePickerModal, formatPersianTime12 } from './ClockTimePickerModal';
import { GlassBottomSheet } from './GlassBottomSheet';
import { IOSWheelPickerModal } from './IOSWheelPickerModal';
import { JalaliDatePicker } from './JalaliDatePicker';
import { RadioSelectField } from './RadioListPickerModal';
import type { ScannedImplantBarcodeResult } from './LiveBarcodeScannerModal';

const LiveBarcodeScannerModal = lazy(() =>
  import('./LiveBarcodeScannerModal').then((m) => ({ default: m.LiveBarcodeScannerModal }))
);
import {
  formatPalmerUnicode,
  PalmerBadge,
  PalmerInline,
  PalmerMultiToothPicker,
  PalmerToothPicker,
} from './PalmerBadge';
import {
  inferToothClinicalCategory,
  PalmerChart,
  ToothClinicalCategory,
  TreatedToothInfo,
} from './PalmerChart';
import { PatientConsentsTab } from './PatientConsentsTab';
import { PatientImagingTab } from './PatientImagingTab';
import { PatientPrescriptionTab } from './PatientPrescriptionTab';
import { PrintSlipData, PrintSlipModal } from './PrintSlipModal';
import { SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';
import { TomanAmountInput } from './TomanAmountInput';
import { ToothSurfaceEndoPanel } from './ToothSurfaceEndoPanel';
import { PatientFinancialHistoryDetail } from './PatientFinancialHistoryPanel';
import { MinaCard } from './UnifiedRecordCard';
import { AdminEditTarget, AdminRecordEditSheet } from './AdminRecordEditSheet';
import { VoiceDictationButton } from './VoiceDictationButton';
import { FullMouthVisitPlannerSheet } from './FullMouthVisitPlannerSheet';
import { evaluateDentalDrugInteractions } from '../utils/drugInteractions';

export type PatientHubTab =
  | 'info'
  | 'history'
  | 'appointments'
  | 'chart'
  | 'treatments'
  | 'imaging'
  | 'consents'
  | 'rx'
  | 'payments'
  | 'installments'
  | 'checks'
  | 'promissory'
  | 'lab'
  | 'implant'
  | 'messages'
  | 'reminders';

const IMPLANT_7_STAGES: { id: ImplantStage; label: string }[] = [
  { id: 'planned', label: 'برنامه‌ریزی' },
  { id: 'surgery', label: 'جراحی' },
  { id: 'osseointegration', label: 'استئواینتگریشن' },
  { id: 'healing', label: 'هیلینگ' },
  { id: 'impression', label: 'قالب‌گیری' },
  { id: 'lab', label: 'اباتمنت و لابراتوار' },
  { id: 'delivered', label: 'تحویل روکش' },
];

const LAB_STAGE_LABELS: Record<LabStage, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال‌شده',
  try_in: 'پرو فریم',
  received: 'دریافت‌شده',
  delivered: 'تحویل به بیمار',
};

const APT_STATUS_LABELS: Record<Appointment['status'], { label: string; cls: string }> = {
  scheduled: { label: 'رزرو‌شده', cls: 'bg-sky-100 text-sky-700' },
  confirmed: { label: 'تأییدشده', cls: 'bg-indigo-100 text-indigo-700' },
  arrived: { label: 'حاضر در مطب', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'در حال درمان', cls: 'bg-purple-100 text-purple-700' },
  completed: { label: 'انجام‌شده', cls: 'bg-emerald-100 text-emerald-700' },
  cancelled: { label: 'لغوشده', cls: 'bg-rose-100 text-rose-700' },
  no_show: { label: 'عدم حضور', cls: 'bg-slate-200 text-slate-700' },
  waitlist: { label: 'لیست انتظار', cls: 'bg-orange-100 text-orange-700' },
};

type HistoryCategory = 'ledger' | 'all' | 'treatment' | 'appointment' | 'finance' | 'lab_implant' | 'message' | 'audit';

interface TimelineEntry {
  id: string;
  dateKey: string;
  timeStr?: string;
  category: Exclude<HistoryCategory, 'all' | 'ledger'>;
  title: string;
  subtitle: string;
  badgeText: string;
  badgeCls: string;
  amountText?: string;
  toothPalmer?: string;
}

function cleanPhone(raw?: string): string {
  return toAsciiDigits(String(raw || '')).replace(/\D/g, '');
}

function formatAuditIsoToJalali(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const jKey = getJalaliKeyInTehran(dt);
  const hhmm = getCurrentIranTehranTimeHHMM(dt);
  return `${formatJalaliDisplay(jKey)} · ${toPersianDigits(hhmm)}`;
}

function translateAuditAction(action: string): string {
  switch (action) {
    case 'UPSERT':
      return 'ثبت / به‌روزرسانی';
    case 'DELETE':
      return 'حذف رکورد';
    case 'ARCHIVE_PATIENT':
      return 'بایگانی پرونده';
    case 'RESTORE_PATIENT':
      return 'بازگردانی از بایگانی';
    default:
      return action;
  }
}

interface PatientDetailSheetProps {
  patient: Patient | null;
  onClose: () => void;
  onEditPatient: (p: Patient) => void;
  onNavigate?: (mod: ModuleId) => void;
  initialTab?: PatientHubTab;
}

export const PatientDetailSheet: React.FC<PatientDetailSheetProps> = ({
  patient,
  onClose,
  onEditPatient,
  onNavigate,
  initialTab = 'info',
}) => {
  const {
    patients,
    appointments,
    treatments,
    financials,
    hydratePatientDossier,
    labOrders,
    implants,
    inventory,
    messages,
    notifications,
    customReminders,
    staff,
    activeStaff,
    labs,
    services,
    upsertTreatment,
    deleteTreatment,
    upsertFinancial,
    deleteFinancial,
    upsertLabOrder,
    deleteLabOrder,
    upsertImplant,
    deleteImplant,
    upsertInventory,
    consumeInventoryForTreatment,
    upsertCustomReminder,
    deleteCustomReminder,
    toggleCustomReminderDone,
    upsertPatient,
    deletePatient,
    clinicName,
    reminderPrefs,
    canEditLockedPrices,
    isAdminUser,
    defaultDoctorIdForStaff,
    defaultDoctorNameForStaff,
    strictAdminOnlyEdit,
    firebaseUser,
    requestTwoStepConfirmation,
  } = useClinic();
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;
  const isDoctorRole = activeStaff.role === 'doctor';

  const [activeTab, setActiveTab] = useState<PatientHubTab>(initialTab);
  const [selectedTooth, setSelectedTooth] = useState('UR 6');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryCategory>('ledger');
  const [serviceWheelOpen, setServiceWheelOpen] = useState(false);
  const [doctorWheelOpen, setDoctorWheelOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<PatientAuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [medicalAlertDismissed, setMedicalAlertDismissed] = useState(false);
  const [postOpModal, setPostOpModal] = useState<{
    treatment: Treatment;
    protocolId: PostOpProtocolId;
  } | null>(null);
  const [postOpSavedMsg, setPostOpSavedMsg] = useState('');
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [intakeUrl, setIntakeUrl] = useState('');
  const [intakeCopied, setIntakeCopied] = useState(false);
  const [intakeError, setIntakeError] = useState('');

  // Inline creation drawer flags per tab
  const [showAddTrt, setShowAddTrt] = useState(false);
  const [editingTrtId, setEditingTrtId] = useState<string | undefined>(undefined);
  const [showAddPay, setShowAddPay] = useState(false);
  const [showAddInst, setShowAddInst] = useState(false);
  const [showAddCheck, setShowAddCheck] = useState(false);
  const [showAddProm, setShowAddProm] = useState(false);
  const [showAddLab, setShowAddLab] = useState(false);
  const [showAddImp, setShowAddImp] = useState(false);
  const [showAddRem, setShowAddRem] = useState(false);

  const doctors = useMemo(
    () => staff.filter((s) => s.role === 'admin' || s.role === 'doctor'),
    [staff]
  );
  const today = getTodayJalaliKey();

  // Inline form states (start UNSELECTED so staff must consciously choose values)
  const [trtServiceId, setTrtServiceId] = useState('');
  const [trtTitle, setTrtTitle] = useState('');
  const [trtTooth, setTrtTooth] = useState('');
  const [trtPrice, setTrtPrice] = useState(0);
  const [trtDiscount, setTrtDiscount] = useState(0);
  const [trtLabCost, setTrtLabCost] = useState(0);
  const [trtPaid, setTrtPaid] = useState(0);
  const [trtInsuranceShare, setTrtInsuranceShare] = useState(0);
  const [trtInsuranceClaimStatus, setTrtInsuranceClaimStatus] = useState<
    NonNullable<Treatment['insuranceClaimStatus']>
  >('none');
  const [trtStatus, setTrtStatus] = useState<Treatment['status']>('completed');
  const [trtDateKey, setTrtDateKey] = useState(today);
  const [trtDoctorId, setTrtDoctorId] = useState(isDoctorRole ? defaultDoctorIdForStaff : '');
  const [payDoctorName, setPayDoctorName] = useState(isDoctorRole ? defaultDoctorNameForStaff : '');
  const [labDoctorName, setLabDoctorName] = useState(isDoctorRole ? defaultDoctorNameForStaff : '');
  const [trtNotes, setTrtNotes] = useState('');
  const [trtError, setTrtError] = useState('');
  const [trtAuto24hReminder, setTrtAuto24hReminder] = useState(false);
  const [trtShowConsumables, setTrtShowConsumables] = useState(false);
  const [trtConsumables, setTrtConsumables] = useState<
    Array<{ inventoryItemId: string; itemName: string; quantityPieces: number; unitName?: string }>
  >([]);
  const [visitPlannerOpen, setVisitPlannerOpen] = useState(false);
  const [adminEditTarget, setAdminEditTarget] = useState<AdminEditTarget | null>(null);

  useEffect(() => {
    setIntakeUrl('');
    setIntakeError('');
    setIntakeCopied(false);
    setPostOpModal(null);
    setPostOpSavedMsg('');
  }, [patient?.id]);

  useEffect(() => {
    if (!editingTrtId) {
      setTrtAuto24hReminder(detectPostOpProtocol(trtTitle).needs24hCallByDefault);
    }
  }, [trtTitle, editingTrtId]);

  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'card' | 'cash' | 'transfer' | ''>('');
  const [payBankAccountId, setPayBankAccountId] = useState('');
  const [payTreatmentId, setPayTreatmentId] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [payNotes, setPayNotes] = useState('');
  const clinicBankAccounts = reminderPrefs.bankAccounts ?? [];

  const [instTotal, setInstTotal] = useState(0);
  const [instCount, setInstCount] = useState(3);
  const [instStart, setInstStart] = useState(today);
  const [instReminderDays, setInstReminderDays] = useState(3);
  const [instNotes, setInstNotes] = useState('');
  const [instError, setInstError] = useState('');

  const [chkKind, setChkKind] = useState<'check' | 'guarantee_check'>('check');
  const [chkNum, setChkNum] = useState('');
  const [chkBank, setChkBank] = useState('');
  const [chkAmount, setChkAmount] = useState(0);
  const [chkIssue, setChkIssue] = useState(today);
  const [chkDue, setChkDue] = useState(addDaysToJalaliKey(today, 30));
  const [chkPlanId, setChkPlanId] = useState('');
  const [chkReminderDays, setChkReminderDays] = useState(3);
  const [chkNotes, setChkNotes] = useState('');
  const [chkError, setChkError] = useState('');
  const [endorsingCheckId, setEndorsingCheckId] = useState<string | null>(null);
  const [endorseRecipient, setEndorseRecipient] = useState('');

  const [promNum, setPromNum] = useState('');
  const [promAmount, setPromAmount] = useState(0);
  const [promGuarantor, setPromGuarantor] = useState('');
  const [promGuarantorPhone, setPromGuarantorPhone] = useState('');
  const [promDue, setPromDue] = useState(addDaysToJalaliKey(today, 45));
  const [promNotes, setPromNotes] = useState('');

  const [labName, setLabName] = useState('');
  const [labWorkType, setLabWorkType] = useState('');
  const [labMaterial, setLabMaterial] = useState('');
  const [labTooth, setLabTooth] = useState('');
  const [labShade, setLabShade] = useState('');
  const [labDue, setLabDue] = useState(addDaysToJalaliKey(today, 7));
  const [labCost, setLabCost] = useState(0);
  const [labReminderDays, setLabReminderDays] = useState(1);

  const [impTooth, setImpTooth] = useState('');
  const [impExtraUnits, setImpExtraUnits] = useState<ImplantExtraUnit[]>([]);
  const [impMultiMode, setImpMultiMode] = useState<'unified' | 'separate'>('unified');
  const [impDoctorId, setImpDoctorId] = useState(isDoctorRole ? defaultDoctorIdForStaff : '');
  const [impBrand, setImpBrand] = useState('');
  const [impSize, setImpSize] = useState('');
  const [impBarcode, setImpBarcode] = useState('');
  const [impRefCode, setImpRefCode] = useState('');
  const [impLotNumber, setImpLotNumber] = useState('');
  const [impFixtureOwnerCost, setImpFixtureOwnerCost] = useState(0);
  const [impSurgeryDate, setImpSurgeryDate] = useState(today);
  const [impHealingDate, setImpHealingDate] = useState(addDaysToJalaliKey(today, 75));
  const [impImpressionDate, setImpImpressionDate] = useState(addDaysToJalaliKey(today, 90));
  const [impLabOrderDate, setImpLabOrderDate] = useState(addDaysToJalaliKey(today, 95));
  const [impDeliveryDate, setImpDeliveryDate] = useState(addDaysToJalaliKey(today, 105));
  const [impReminderDays, setImpReminderDays] = useState(3);
  const [impCost, setImpCost] = useState(0);
  const [impNotes, setImpNotes] = useState('');
  const [impAdjunctItems, setImpAdjunctItems] = useState<ImplantSurgeryItem[]>([]);
  const [impScannerTarget, setImpScannerTarget] = useState<'form' | string | null>(null);

  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState(today);
  const [remTime, setRemTime] = useState('09:00');
  const [remTimeModalOpen, setRemTimeModalOpen] = useState(false);
  const [remPriority, setRemPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [remNotes, setRemNotes] = useState('');

  const [dossierCounts, setDossierCounts] = useState<{ imaging?: number; consents?: number }>({});

  // Reset tab, open drawers, and drafts cleanly whenever a different patient or initialTab opens
  useEffect(() => {
    if (!patient) return;
    let cancelled = false;
    setDossierCounts({});
    void hydratePatientDossier(patient.id).then((counts) => {
      if (cancelled || !counts) return;
      setDossierCounts({
        imaging: counts.attachmentsCount,
        consents: counts.consentsCount,
      });
    });
    setActiveTab(initialTab);
    setShowAddTrt(false);
    setEditingTrtId(undefined);
    setShowAddPay(false);
    setShowAddInst(false);
    setShowAddCheck(false);
    setShowAddProm(false);
    setShowAddLab(false);
    setShowAddImp(false);
    setShowAddRem(false);
    setEndorsingCheckId(null);
    setInstError('');
    setTrtError('');
    setChkError('');
    setMedicalAlertDismissed(false);
    setHistoryFilter('ledger');
    const latestTrt = treatments.find(
      (t) => t.patientId === patient.id || t.patientName.trim() === patient.fullName.trim()
    );
    const defaultTooth = latestTrt?.toothPalmer || 'UR 6';
    setSelectedTooth(defaultTooth);
    setTrtTooth(defaultTooth);
    setTrtDiscount(0);
    setTrtConsumables([]);
    setTrtShowConsumables(false);
    setPayAmount(0);
    setPayTreatmentId('');
    setPayNotes('');
    setPayDate(today);
    setImpSurgeryDate(today);
    setImpHealingDate(addDaysToJalaliKey(today, 75));
    setImpImpressionDate(addDaysToJalaliKey(today, 90));
    setImpLabOrderDate(addDaysToJalaliKey(today, 95));
    setImpDeliveryDate(addDaysToJalaliKey(today, 105));
    setImpNotes('');
    setRemDate(today);
    setRemTitle('');
    setRemNotes('');
    return () => {
      cancelled = true;
    };
  }, [patient?.id, initialTab]);

  // Load server-side audit history when viewing the History tab
  useEffect(() => {
    if (!patient || activeTab !== 'history') return;
    if (!firebaseUser?.emailVerified || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setAuditLogs([]);
      return;
    }
    let cancelled = false;
    setAuditLoading(true);
    fetchPatientAuditLogsSql(patient.id)
      .then((logs) => {
        if (!cancelled) setAuditLogs(logs);
      })
      .catch(() => {
        if (!cancelled) setAuditLogs([]);
      })
      .finally(() => {
        if (!cancelled) setAuditLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [patient?.id, activeTab, firebaseUser?.emailVerified]);

  const normName = patient?.fullName.trim() || '';
  const normPhone = cleanPhone(patient?.phone);

  const matchesRecord = (rec: { patientId?: string; patientName?: string; patientPhone?: string }) => {
    if (!patient) return false;
    if (rec.patientId && rec.patientId === patient.id) return true;
    if (normName && rec.patientName && rec.patientName.trim() === normName) return true;
    if (normPhone && rec.patientPhone && cleanPhone(rec.patientPhone) === normPhone) return true;
    return false;
  };

  const pTreatments = patient ? treatments.filter((t) => matchesRecord(t)) : [];
  const pAppointments = patient
    ? [...appointments.filter((a) => matchesRecord(a))].sort((a, b) =>
        `${b.dateKey} ${b.time}`.localeCompare(`${a.dateKey} ${a.time}`)
      )
    : [];
  const pFinancials = patient ? financials.filter((f) => matchesRecord(f)) : [];
  const pPayments = pFinancials.filter((f) => f.kind === 'payment');
  const pInstallments = pFinancials.filter((f) => f.kind === 'installment');
  const pChecks = pFinancials.filter((f) => f.kind === 'check' || f.kind === 'guarantee_check');
  const pPromissory = pFinancials.filter((f) => f.kind === 'promissory_note');
  const pLabs = patient ? labOrders.filter((l) => matchesRecord(l)) : [];
  const pImplants = patient ? implants.filter((i) => matchesRecord(i)) : [];
  const pMessages = patient
    ? messages.filter(
        (m) =>
          (normPhone && cleanPhone(m.targetPhone) === normPhone) ||
          (normName && m.targetName.trim() === normName)
      )
    : [];
  const pCustomRems = patient ? customReminders.filter((r) => matchesRecord(r)) : [];
  const pAutoRems = patient ? notifications.filter((n) => matchesRecord(n) && !n.isCustom) : [];

  // Unified chronological clinical & financial timeline (called unconditionally before early return)
  const unifiedTimeline = useMemo<TimelineEntry[]>(() => {
    if (!patient) return [];
    const items: TimelineEntry[] = [];

    pTreatments.forEach((t) => {
      items.push({
        id: `trt-${t.id}`,
        dateKey: t.dateKey || today,
        category: 'treatment',
        title: `درمان: ${t.title}`,
        subtitle: `${t.doctorName}${t.diagnosis ? ` · تشخیص: ${t.diagnosis}` : ''}`,
        badgeText:
          t.status === 'completed'
            ? 'تکمیل‌شده'
            : t.status === 'in_progress'
            ? 'در حال انجام'
            : 'طرح درمان',
        badgeCls:
          t.status === 'completed'
            ? 'bg-emerald-100 text-emerald-700'
            : t.status === 'in_progress'
            ? 'bg-amber-100 text-amber-800'
            : 'bg-sky-100 text-sky-700',
        amountText: `${formatToman(t.finalPrice)}${
          t.paidAmount > 0 ? ` (پرداختی: ${formatToman(t.paidAmount)})` : ''
        }`,
        toothPalmer: t.toothPalmer,
      });
    });

    pAppointments.forEach((a) => {
      const meta = APT_STATUS_LABELS[a.status] || APT_STATUS_LABELS.scheduled;
      items.push({
        id: `apt-${a.id}`,
        dateKey: a.dateKey || today,
        timeStr: a.time,
        category: 'appointment',
        title: `نوبت: ${a.reason}`,
        subtitle: `${a.doctorName}${a.unitName ? ` · ${a.unitName}` : ''}`,
        badgeText: meta.label,
        badgeCls: meta.cls,
        toothPalmer: a.toothPalmer,
      });
    });

    pFinancials.forEach((f) => {
      const kindLabel =
        f.kind === 'payment'
          ? 'پرداخت'
          : f.kind === 'installment'
          ? 'قسط'
          : f.kind === 'guarantee_check'
          ? 'چک ضمانت'
          : f.kind === 'check'
          ? 'چک'
          : f.kind === 'promissory_note'
          ? 'سفته'
          : 'تراکنش';
      items.push({
        id: `fin-${f.id}`,
        dateKey: f.issueDateKey || f.dueDateKey || today,
        category: 'finance',
        title: `${kindLabel}: ${f.title}`,
        subtitle: `${f.bankName ? `بانک ${f.bankName} · ` : ''}تاریخ/سررسید: ${formatJalaliDisplay(
          f.dueDateKey
        )}`,
        badgeText:
          f.status === 'paid'
            ? f.endorsedTo
              ? `خرج به ${f.endorsedTo}`
              : 'تسویه / وصول'
            : f.status === 'returned'
            ? 'عودت‌شده'
            : f.status === 'bounced'
            ? 'برگشتی'
            : 'در جریان',
        badgeCls:
          f.status === 'paid'
            ? 'bg-emerald-100 text-emerald-700'
            : f.status === 'bounced'
            ? 'bg-rose-100 text-rose-700'
            : 'bg-amber-100 text-amber-800',
        amountText: formatToman(f.amount),
        toothPalmer: f.toothPalmer || undefined,
      });
    });

    pLabs.forEach((l) => {
      items.push({
        id: `lab-${l.id}`,
        dateKey: l.sendDateKey || l.dueDateKey || today,
        category: 'lab_implant',
        title: `لابراتوار: ${l.workType} (${l.labName})`,
        subtitle: `رنگ ${l.shade} · موعد تحویل: ${formatJalaliDisplay(l.dueDateKey)}`,
        badgeText: LAB_STAGE_LABELS[l.stage],
        badgeCls: 'bg-pink-100 text-pink-700',
        amountText: l.cost > 0 ? formatToman(l.cost) : undefined,
        toothPalmer: l.toothPalmer,
      });
    });

    pImplants.forEach((im) => {
      const stageLbl = IMPLANT_7_STAGES.find((s) => s.id === im.stage)?.label || im.stage;
      items.push({
        id: `imp-${im.id}`,
        dateKey: im.surgeryDateKey || today,
        category: 'lab_implant',
        title: `ایمپلنت ${im.brand}${im.implantSize ? ` (${im.implantSize})` : ''}`,
        subtitle: `${im.doctorName} · تحویل پیش‌بینی‌شده: ${formatJalaliDisplay(
          im.deliveryDateKey
        )}`,
        badgeText: stageLbl,
        badgeCls: 'bg-cyan-100 text-cyan-800',
        amountText: im.totalCost ? formatToman(im.totalCost) : undefined,
        toothPalmer: im.toothPalmer,
      });
    });

    pMessages.forEach((m) => {
      items.push({
        id: `msg-${m.id}`,
        dateKey: m.sentDateKey || today,
        timeStr: m.sentTime,
        category: 'message',
        title: `پیامک: ${m.title}`,
        subtitle: m.body,
        badgeText: m.status === 'sent' ? 'ارسال‌شده' : m.status === 'scheduled' ? 'زمان‌بندی' : 'پیش‌نویس',
        badgeCls: 'bg-orange-100 text-orange-700',
      });
    });

    return items.sort((a, b) =>
      `${b.dateKey} ${b.timeStr || '23:59'}`.localeCompare(`${a.dateKey} ${a.timeStr || '23:59'}`)
    );
  }, [patient, pTreatments, pAppointments, pFinancials, pLabs, pImplants, pMessages, today]);

  const patientLedger = useMemo(() => {
    if (!patient) {
      return {
        chronological: [],
        newestFirst: [],
        totalCharges: 0,
        totalInsuranceShare: 0,
        totalPayments: 0,
        finalBalance: 0,
        plannedEstimateTotal: 0,
        plannedCount: 0,
      };
    }
    return buildPatientRunningLedger({
      treatments: pTreatments,
      financials: pFinancials,
      implants: pImplants,
      fallbackDateKey: today,
    });
  }, [patient, pTreatments, pFinancials, pImplants, today]);

  const systemicRiskEval = useMemo(
    () => evaluateDentalDrugInteractions(patient, [], showAddTrt ? trtTitle : 'جراحی ایمپلنت'),
    [patient, showAddTrt, trtTitle]
  );

  if (!patient) return null;

  // Active treatments only (exclude 'planned' treatment proposals) & deduct insurance share from patient-payable total
  const plannedTreatments = pTreatments.filter((t) => t.status === 'planned');
  const activeTreatments = pTreatments.filter((t) => t.status !== 'planned');

  const plannedEstimateTotal = plannedTreatments.reduce((s, t) => {
    const gross = Math.max(0, t.finalPrice);
    const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
    return s + Math.max(0, gross - ins);
  }, 0);
  const insuranceShareTotal = activeTreatments.reduce((s, t) => {
    const gross = Math.max(0, t.finalPrice);
    return s + Math.min(gross, Math.max(0, t.insuranceShare || 0));
  }, 0);
  const insurancePendingTotal = activeTreatments
    .filter((t) => (t.insuranceShare || 0) > 0 && t.insuranceClaimStatus !== 'settled')
    .reduce((s, t) => s + Math.min(Math.max(0, t.finalPrice), Math.max(0, t.insuranceShare || 0)), 0);

  // Standalone implant cases not already duplicated as an implant treatment row on the same tooth
  const standaloneImplants = pImplants.filter(
    (im) =>
      im.stage !== 'planned' &&
      !activeTreatments.some(
        (t) => t.toothPalmer === im.toothPalmer && t.title.includes('ایمپلنت')
      )
  );
  const linkedImplantFinIds = new Set(
    standaloneImplants.flatMap((im) =>
      (im.sessionPayments || []).map((sp) => sp.linkedFinancialId).filter(Boolean)
    )
  );
  const implantCostTotal = standaloneImplants.reduce((s, im) => {
    const itemsSum = (im.surgeryItems || []).reduce((acc, it) => acc + (it.patientFee || 0), 0);
    return s + (itemsSum > 0 ? itemsSum : Math.max(0, im.totalCost || 0));
  }, 0);
  const paidFromImplants = standaloneImplants.reduce((s, im) => {
    const sessionSum = (im.sessionPayments || []).reduce((acc, sp) => acc + (sp.amount || 0), 0);
    return s + Math.max(im.paidAmount || 0, sessionSum);
  }, 0);

  const totalCost =
    activeTreatments.reduce((s, t) => {
      const gross = Math.max(0, t.finalPrice);
      const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
      return s + Math.max(0, gross - ins);
    }, 0) + implantCostTotal;
  const paidFromTreatments =
    activeTreatments.reduce((s, t) => s + Math.max(0, t.paidAmount), 0) + paidFromImplants;
  const paidFromReceipts = pPayments
    .filter(
      (p) =>
        p.status === 'paid' &&
        p.subType !== 'credit_usage' &&
        !linkedImplantFinIds.has(p.id)
    )
    .reduce((s, p) => s + Math.max(0, p.amount), 0);
  const paidFromClearedChecks = pChecks
    .filter((c) => c.kind === 'check' && c.status === 'paid' && !linkedImplantFinIds.has(c.id))
    .reduce((s, c) => s + Math.max(0, c.amount), 0);
  const refundsToPatient = pFinancials
    .filter((f) => f.subType === 'refund' && f.status === 'paid')
    .reduce((s, f) => s + Math.max(0, f.amount), 0);
  const totalPaid = Math.max(
    0,
    paidFromTreatments + paidFromReceipts + paidFromClearedChecks - refundsToPatient
  );
  const remaining = Math.max(0, totalCost - totalPaid);
  const creditBalance = Math.max(0, totalPaid - totalCost);

  const openInstallmentTotal = pInstallments
    .filter((f) => f.status === 'pending' || f.status === 'bounced')
    .reduce((s, f) => s + getInstallmentRemainingAmount(f), 0);
  const openChecksTotal = pChecks
    .filter(
      (f) =>
        f.kind === 'check' &&
        f.sayadiStatus !== 'replaced' &&
        (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + f.amount, 0);

  const medicalRedFlags: string[] = [];
  const mc = patient.medicalChecklist;
  if (mc?.pregnantOrNursing) medicalRedFlags.push('بارداری / شیردهی');
  if (mc?.bloodThinners) medicalRedFlags.push('رقیق‌کننده خون (آسپرین/وارفارین)');
  if (mc?.anestheticAllergy) medicalRedFlags.push('حساسیت به بی‌حسی/لیدوکائین');
  if (mc?.penicillinAllergy) medicalRedFlags.push('حساسیت به پنی‌سیلین');
  if (mc?.heartOrValve) medicalRedFlags.push('بیماری قلبی / دریچه‌ای');
  if (mc?.hypertension) medicalRedFlags.push('فشار خون بالا');
  if (mc?.diabetes) medicalRedFlags.push('دیابت');
  if (mc?.bisphosphonates) medicalRedFlags.push('مصرف بیس‌فسفونات');
  if (mc?.infectiousRisk) medicalRedFlags.push('پروتکل کنترل عفونت ویژه');
  if (mc?.asthmaOrEpilepsy) medicalRedFlags.push('آسم / صرع');

  const familyMembers = patients.filter(
    (other) =>
      other.id !== patient.id &&
      ((normPhone && cleanPhone(other.phone) === normPhone) ||
        (patient.familyHeadId && (other.id === patient.familyHeadId || other.familyHeadId === patient.familyHeadId)) ||
        other.familyHeadId === patient.id)
  );
  const patientAge = calculateJalaliAge(patient.birthYear);
  const isPediatric = isPediatricPatient(patient.birthYear);

  // 11-category Palmer Tooth Map from real Treatments + Implants + Lab Orders + manual toothStatuses
  const treatedTeethMap: Record<string, TreatedToothInfo> = {};
  const allToothCodes = new Set<string>([
    ...pTreatments.map((t) => t.toothPalmer).filter(Boolean),
    ...pImplants.map((im) => im.toothPalmer).filter(Boolean),
    ...pLabs.map((l) => l.toothPalmer).filter(Boolean),
    ...Object.keys(patient.toothStatuses || {}),
  ]);
  allToothCodes.forEach((code) => {
    const tList = pTreatments.filter((t) => t.toothPalmer === code);
    const iList = pImplants.filter((im) => im.toothPalmer === code);
    const lList = pLabs.filter((l) => l.toothPalmer === code);
    const totalItems = tList.length + iList.length + lList.length;
    const manualCat = patient.toothStatuses?.[code] as ToothClinicalCategory | undefined;
    if (totalItems === 0 && (!manualCat || manualCat === 'healthy')) return;
    const status: Treatment['status'] = tList.some((x) => x.status === 'in_progress')
      ? 'in_progress'
      : tList.some((x) => x.status === 'planned')
      ? 'planned'
      : 'completed';
    treatedTeethMap[code] = {
      count: totalItems,
      status,
      category: manualCat || inferToothClinicalCategory(tList, iList, lList),
      manualStatus: Boolean(manualCat),
    };
  });

  const tabs: {
    id: PatientHubTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
    color: string;
  }[] = [
    { id: 'info', label: 'اطلاعات', icon: <FileText className="w-3.5 h-3.5" />, color: '#10B981' },
    {
      id: 'history',
      label: 'تاریخچه',
      icon: <History className="w-3.5 h-3.5" />,
      count: unifiedTimeline.length,
      color: '#0F766E',
    },
    {
      id: 'appointments',
      label: 'نوبت‌ها',
      icon: <CalendarClock className="w-3.5 h-3.5" />,
      count: pAppointments.length,
      color: '#0284C7',
    },
    {
      id: 'chart',
      label: 'چارت',
      icon: <Activity className="w-3.5 h-3.5" />,
      count: Object.keys(treatedTeethMap).length,
      color: '#E11D48',
    },
    {
      id: 'treatments',
      label: 'درمان',
      icon: <Stethoscope className="w-3.5 h-3.5" />,
      count: pTreatments.length,
      color: '#8B5CF6',
    },
    {
      id: 'imaging',
      label: 'تصاویر و گرافی',
      icon: <Camera className="w-3.5 h-3.5" />,
      count: dossierCounts.imaging,
      color: '#4F46E5',
    },
    {
      id: 'consents',
      label: 'رضایت‌نامه',
      icon: <FileCheck2 className="w-3.5 h-3.5" />,
      count: dossierCounts.consents,
      color: '#0D9488',
    },
    {
      id: 'rx',
      label: 'نسخه و گرافی',
      icon: <Pill className="w-3.5 h-3.5" />,
      color: '#0369A1',
    },
    {
      id: 'payments',
      label: 'پرداخت',
      icon: <Wallet className="w-3.5 h-3.5" />,
      count: pPayments.length,
      color: '#16A34A',
    },
    {
      id: 'installments',
      label: 'اقساط',
      icon: <CreditCard className="w-3.5 h-3.5" />,
      count: pInstallments.length,
      color: '#2563EB',
    },
    {
      id: 'checks',
      label: 'چک‌ها',
      icon: <ScrollText className="w-3.5 h-3.5" />,
      count: pChecks.length,
      color: '#D97706',
    },
    {
      id: 'promissory',
      label: 'سفته',
      icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
      count: pPromissory.length,
      color: '#6366F1',
    },
    {
      id: 'lab',
      label: 'لابراتوار',
      icon: <FlaskConical className="w-3.5 h-3.5" />,
      count: pLabs.length,
      color: '#EC4899',
    },
    {
      id: 'implant',
      label: 'ایمپلنت',
      icon: <Stethoscope className="w-3.5 h-3.5" />,
      count: pImplants.length,
      color: '#06B6D4',
    },
    {
      id: 'messages',
      label: 'پیامک‌ها',
      icon: <MessageSquareText className="w-3.5 h-3.5" />,
      count: pMessages.length,
      color: '#F97316',
    },
    {
      id: 'reminders',
      label: 'یادآوری',
      icon: <Bell className="w-3.5 h-3.5" />,
      count: pCustomRems.filter((r) => !r.done).length + pAutoRems.length,
      color: '#EF4444',
    },
  ];

  const openInlineNewTrt = (prefillTooth?: string) => {
    setEditingTrtId(undefined);
    setTrtServiceId('');
    setTrtTitle('');
    setTrtTooth(prefillTooth || '');
    setTrtPrice(0);
    setTrtDiscount(0);
    setTrtLabCost(0);
    setTrtPaid(0);
    setTrtInsuranceShare(0);
    setTrtInsuranceClaimStatus('none');
    setTrtStatus('completed');
    setTrtDateKey(today);
    setTrtDoctorId(isDoctorRole ? defaultDoctorIdForStaff : '');
    setTrtNotes('');
    setTrtError('');
    setShowAddTrt(true);
  };

  const openInlineEditTrt = (t: Treatment) => {
    setEditingTrtId(t.id);
    setTrtServiceId(t.serviceId || '');
    setTrtTitle(t.title);
    setTrtTooth(t.toothPalmer || '');
    setTrtPrice(t.finalPrice + (t.discount || 0));
    setTrtDiscount(t.discount || 0);
    setTrtLabCost(t.labCost || 0);
    setTrtPaid(t.paidAmount || 0);
    setTrtInsuranceShare(t.insuranceShare || 0);
    setTrtInsuranceClaimStatus(t.insuranceClaimStatus || ((t.insuranceShare || 0) > 0 ? 'pending' : 'none'));
    setTrtStatus(t.status);
    setTrtDateKey(t.dateKey || today);
    setTrtDoctorId(t.doctorId || (isDoctorRole ? defaultDoctorIdForStaff : ''));
    setTrtNotes(t.notes || '');
    setTrtError('');
    setShowAddTrt(true);
  };

  const syncClearedFinancialToImplant = async (
    f: typeof financials[number],
    clearedAmount: number,
    linkedFinancialIdOverride?: string
  ) => {
    if (clearedAmount <= 0 || (f.kind !== 'check' && f.kind !== 'installment')) return;
    const matchedImp =
      implants.find(
        (im) =>
          im.patientId === f.patientId &&
          Boolean(f.toothPalmer) &&
          im.toothPalmer === f.toothPalmer
      ) ||
      implants.find(
        (im) =>
          (im.patientId === f.patientId || im.patientName === f.patientName) &&
          f.title.includes('ایمپلنت')
      );
    if (!matchedImp) return;
    const linkId = linkedFinancialIdOverride || f.id;
    const alreadySynced = (matchedImp.sessionPayments || []).some(
      (sp) => sp.linkedFinancialId === linkId || sp.linkedFinancialId === f.id
    );
    if (alreadySynced) return;
    const nextPayments = [
      ...(matchedImp.sessionPayments || []),
      {
        id: `pay-fin-${Date.now().toString(36)}`,
        stageTag: matchedImp.stage,
        sessionTitle: `وصول ${f.kind === 'check' ? 'چک صیادی' : 'قسط'}: ${f.title}`,
        amount: clearedAmount,
        dateKey: today,
        paymentMethod: 'transfer' as const,
        doctorName: f.doctorName || matchedImp.doctorName,
        linkedFinancialId: linkId,
        note: f.checkNumber ? `شماره سند: ${f.checkNumber}` : 'تسویه‌شده از پرونده بیمار',
      },
    ];
    const sumSessions = nextPayments.reduce((s, p) => s + p.amount, 0);
    const nextPaid = Math.max((matchedImp.paidAmount || 0) + clearedAmount, sumSessions);
    try {
      await upsertImplant(
        {
          ...matchedImp,
          paidAmount: nextPaid,
          sessionPayments: nextPayments,
        },
        { skipConfirmation: true }
      );
    } catch {
      // non-blocking implant sync
    }
  };

  const handlePayInstallmentStep = async (item: typeof pInstallments[number]) => {
    if (item.installmentPlanId) {
      await requestTwoStepConfirmation({
        kind: 'update',
        moduleLabel: 'اقساط و دریافتی بیمار',
        actionTitle: `ثبت وصول ${item.title}`,
        summaryText: `${patient.fullName} · مبلغ ${formatToman(item.amount)}`,
        fields: [
          { label: 'بیمار', afterValue: patient.fullName },
          { label: 'عنوان قسط', afterValue: item.title },
          { label: 'مبلغ دریافتی', afterValue: formatToman(item.amount), isChanged: true },
          { label: 'سررسید قسط', afterValue: formatJalaliDisplay(item.dueDateKey) },
        ],
      });
      await upsertFinancial(
        {
          ...item,
          installmentPaidCount: 1,
          status: 'paid',
        },
        { skipConfirmation: true }
      );
      const createdPay = await upsertFinancial(
        {
          patientId: patient.id,
          patientName: patient.fullName,
          doctorName: item.doctorName || defaultDoctorNameForStaff,
          toothPalmer: item.toothPalmer || '',
          kind: 'payment',
          title: `پرداخت ${item.title}`,
          amount: item.amount,
          issueDateKey: today,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: 'card',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: `سررسید ${formatJalaliDisplay(item.dueDateKey)}`,
        },
        { skipConfirmation: true }
      );
      await syncClearedFinancialToImplant(item, item.amount, createdPay.id);
      return;
    }

    const totalSteps = Math.max(1, item.installmentTotalCount || 1);
    const paidSteps = Math.min(totalSteps, item.installmentPaidCount || 0);
    const remBefore = getInstallmentRemainingAmount(item);
    const stepAmt = Math.min(
      remBefore,
      item.installmentAmountEach || Math.round(remBefore / Math.max(1, totalSteps - paidSteps))
    );
    const nextPaid = Math.min(totalSteps, paidSteps + 1);
    const nextRem = Math.max(0, remBefore - stepAmt);
    await requestTwoStepConfirmation({
      kind: 'update',
      moduleLabel: 'اقساط و دریافتی بیمار',
      actionTitle: `پرداخت قسط ${toPersianDigits(nextPaid)} از ${toPersianDigits(totalSteps)}`,
      summaryText: `${patient.fullName} · مبلغ ${formatToman(stepAmt)}`,
      fields: [
        { label: 'بیمار', afterValue: patient.fullName },
        { label: 'مبلغ قسط', afterValue: formatToman(stepAmt), isChanged: true },
        { label: 'مانده اقساط پس از پرداخت', afterValue: formatToman(nextRem), isChanged: true },
      ],
    });
    await upsertFinancial(
      {
        ...item,
        installmentTotalCount: totalSteps,
        installmentPaidCount: nextPaid,
        status: nextPaid >= totalSteps || nextRem <= 0 ? 'paid' : 'pending',
        dueDateKey: addDaysToJalaliKey(item.dueDateKey, 30),
      },
      { skipConfirmation: true }
    );
    const createdPay = await upsertFinancial(
      {
        patientId: patient.id,
        patientName: patient.fullName,
        doctorName: item.doctorName || defaultDoctorNameForStaff,
        toothPalmer: item.toothPalmer || '',
        kind: 'payment',
        title: `پرداخت قسط ${toPersianDigits(nextPaid)} از ${toPersianDigits(totalSteps)} (${item.title})`,
        amount: stepAmt,
        issueDateKey: today,
        dueDateKey: today,
        status: 'paid',
        paymentMethod: 'card',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 0,
        notes: `وصول قسط ${item.title}`,
      },
      { skipConfirmation: true }
    );
    await syncClearedFinancialToImplant(item, stepAmt, createdPay.id);
  };

  const completedApts = pAppointments.filter((a) => a.status === 'completed').length;
  const missedApts = pAppointments.filter(
    (a) => a.status === 'cancelled' || a.status === 'no_show'
  ).length;
  const patientCoverage = evaluatePatientGuaranteeCoverage({
    patientId: patient.id,
    patientName: patient.fullName,
    financials,
    treatments,
    implants,
  });

  const hasClinicalMedicalAlert =
    medicalRedFlags.length > 0 ||
    systemicRiskEval.alerts.length > 0 ||
    systemicRiskEval.anesthesiaAlerts.length > 0 ||
    Boolean(patient.medicalAlerts && patient.medicalAlerts !== 'ندارد');

  return (
    <>
      <GlassBottomSheet
        open={Boolean(patient)}
        onClose={onClose}
        title={patient.fullName}
        subtitle={`پرونده ${toPersianDigits(patient.fileNumber)} · ${toPersianDigits(patient.phone)}`}
        accentHex="#10B981"
        icon={<Users className="w-5 h-5" />}
        maxWidthClass="max-w-4xl"
        headerExtra={
          hasClinicalMedicalAlert && medicalAlertDismissed ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setMedicalAlertDismissed(false);
              }}
              title="نمایش مجدد هشدار پزشکی و دارویی بیمار"
              className="h-8 px-2.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black flex items-center gap-1 transition"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>هشدار پزشکی</span>
            </button>
          ) : undefined
        }
        footer={
          <div className="flex items-center gap-2">
            {canEditExistingRecords && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditPatient(patient);
                }}
                className="flex-1 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-black transition"
              >
                ویرایش پرونده
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setPrintSlip({
                  kind: 'receipt',
                  title: 'صورت‌حساب و کاردکس بیمار',
                  slipNumber: patient.fileNumber,
                  patientName: patient.fullName,
                  patientPhone: patient.phone,
                  secondaryPhone: patient.secondaryPhone,
                  patientNationalId: patient.nationalId,
                  fileNumber: patient.fileNumber,
                  doctorName: pTreatments[0]?.doctorName || 'دکتر مهدی امیری',
                  rows:
                    pTreatments.length > 0
                      ? pTreatments.slice(0, 8).map((t) => ({
                          label: `${t.title} (${formatPalmerUnicode(t.toothPalmer)})`,
                          value: formatToman(t.finalPrice),
                        }))
                      : [{ label: 'شرح', value: 'پرونده بدون درمان' }],
                  ledgerRows: patientLedger.chronological.map((entry, idx) => ({
                    rowNum: idx + 1,
                    dateLabel: formatJalaliDisplay(entry.dateKey),
                    toothPalmer: entry.toothPalmer,
                    title: entry.title,
                    doctorName: entry.doctorName,
                    debit: entry.debit,
                    credit: entry.credit,
                    runningBalance: entry.runningBalance,
                  })),
                  totalAmount: totalCost,
                  paidAmount: totalPaid,
                  balanceAmount: patientLedger.finalBalance,
                  notes: patient.medicalAlerts !== 'ندارد' ? patient.medicalAlerts : undefined,
                })
              }
              className="px-3.5 py-3 rounded-2xl bg-slate-900 text-white text-xs font-black flex items-center gap-1.5"
              title="چاپ صورت‌حساب"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ</span>
            </button>
            {isAdminUser ? (
              <button
                type="button"
                onClick={async () => {
                  await deletePatient(patient.id);
                  onClose();
                }}
                className="flex-1 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black transition flex items-center justify-center gap-1"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>بایگانی / حذف پرونده</span>
              </button>
            ) : (
              <span className="px-3 py-3 rounded-2xl bg-slate-100 text-slate-500 text-[11px] font-bold flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                قفل مدیر
              </span>
            )}
          </div>
        }
      >
        {/* Dismissible Clinical & Drug Allergy Red-Flag Banner */}
        {hasClinicalMedicalAlert && !medicalAlertDismissed && (
          <div className="rounded-[18px] bg-rose-50 border border-rose-200 px-3 py-2 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-rose-800 text-xs font-black min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>هشدار بالینی و سابقه پزشکی مهم بیمار</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setMedicalAlertDismissed(true);
                }}
                aria-label="بستن هشدار پزشکی و دارویی"
                title="بستن هشدار"
                className="w-6.5 h-6.5 rounded-full bg-rose-100/90 hover:bg-rose-200 text-rose-700 flex items-center justify-center shrink-0 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {medicalRedFlags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {medicalRedFlags.map((flag) => (
                  <span
                    key={flag}
                    className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-black"
                  >
                    {flag}
                  </span>
                ))}
              </div>
            )}
            {patient.medicalAlerts && patient.medicalAlerts !== 'ندارد' && (
              <p className="text-[11px] font-bold text-rose-900 leading-snug">{patient.medicalAlerts}</p>
            )}
            {(systemicRiskEval.alerts.length > 0 || systemicRiskEval.anesthesiaAlerts.length > 0) && (
              <div className="pt-1 border-t border-rose-200/70 space-y-1 text-[11px] font-bold text-rose-900">
                {[...systemicRiskEval.alerts, ...systemicRiskEval.anesthesiaAlerts].map((al) => (
                  <p key={al.id}>
                    • <strong>{al.title}:</strong> {al.recommendation}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Fixed-Position Vertical Colored Financial Summary */}
        <div className="rounded-[20px] bg-white px-3.5 py-2.5 shadow-xs border border-slate-200/70 space-y-1.5 text-xs font-bold tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">سهم بیمار (فعال)</span>
            <strong className="font-black text-cyan-700">{formatToman(totalCost)}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">پرداخت‌شده</span>
            <strong className="font-black text-emerald-600">{formatToman(totalPaid)}</strong>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
            <span className="text-slate-600 font-black">
              {creditBalance > 0 ? 'بستانکاری (کیف پول)' : 'مانده بدهی'}
            </span>
            <div className="flex items-center gap-2">
              <strong
                className={`font-black ${
                  creditBalance > 0
                    ? 'text-sky-600'
                    : remaining > 0
                    ? 'text-rose-600'
                    : 'text-emerald-600'
                }`}
              >
                {creditBalance > 0 ? formatToman(creditBalance) : formatToman(remaining)}
              </strong>
              {creditBalance > 0 && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.setItem(
                      'minadental_focus_patient_module',
                      JSON.stringify({
                        patientId: patient.id,
                        patientName: patient.fullName,
                        targetModule: 'finance',
                        chip: 'wallets_refunds',
                      })
                    );
                    onClose();
                    onNavigate('finance');
                  }}
                  className="px-2 py-0.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-black"
                >
                  عودت / کیف پول
                </button>
              )}
            </div>
          </div>

          {openInstallmentTotal > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('installments')}
              className="w-full flex items-center justify-between pt-1 border-t border-slate-100 text-right"
            >
              <span className="text-slate-500">باقی اقساط</span>
              <strong className="font-black text-blue-600">{formatToman(openInstallmentTotal)}</strong>
            </button>
          )}
          {openChecksTotal > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('checks')}
              className="w-full flex items-center justify-between pt-1 border-t border-slate-100 text-right"
            >
              <span className="text-slate-500">چک در جریان</span>
              <strong className="font-black text-amber-600">{formatToman(openChecksTotal)}</strong>
            </button>
          )}
          {plannedEstimateTotal > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('treatments')}
              className="w-full flex items-center justify-between pt-1 border-t border-slate-100 text-right"
            >
              <span className="text-slate-500">
                طرح درمان ({toPersianDigits(plannedTreatments.length)})
              </span>
              <strong className="font-black text-indigo-600">
                {formatToman(plannedEstimateTotal)}
              </strong>
            </button>
          )}
          {insuranceShareTotal > 0 && (
            <button
              type="button"
              onClick={() => {
                if (onNavigate && insurancePendingTotal > 0) {
                  sessionStorage.setItem(
                    'minadental_focus_patient_module',
                    JSON.stringify({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      targetModule: 'finance',
                      chip: 'insurance',
                    })
                  );
                  onClose();
                  onNavigate('finance');
                } else {
                  setActiveTab('treatments');
                }
              }}
              className="w-full flex items-center justify-between pt-1 border-t border-slate-100 text-right"
            >
              <span className="text-slate-500">
                سهم بیمه ({insurancePendingTotal > 0 ? 'مطالبه باز' : 'تسویه'})
              </span>
              <strong className="font-black text-violet-600">
                {formatToman(insuranceShareTotal)}
              </strong>
            </button>
          )}
        </div>

        {/* Horizontal 16-Tab iOS 27 Liquid Glass Bar (Always-Colored Distinct Icons + Live Counts) */}
        <IOS27ChipBar
          items={tabs}
          activeId={activeTab}
          onSelect={(id) => setActiveTab(id as PatientHubTab)}
          layoutNamespace={`patient-hub-${patient.id}`}
        />

        {/* TAB 1: اطلاعات */}
        {activeTab === 'info' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <a
                href={buildTelHref(patient.phone)}
                className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3.5 block hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  تلفن
                </span>
                <span className="block text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums mt-1 dir-ltr text-right">
                  {toPersianDigits(patient.phone)}
                </span>
              </a>
              <div className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  {patient.idType === 'foreign'
                    ? 'کد فراگیر / گذرنامه'
                    : patient.idType === 'infant'
                    ? 'نوزاد / شناسنامه'
                    : 'کد ملی'}
                </span>
                <span className="block text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {patient.nationalId ? toPersianDigits(patient.nationalId) : '—'}
                </span>
              </div>
              <div className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  سال تولد و سن
                </span>
                <span className="block text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {patient.birthDay && patient.birthMonth
                    ? `${toPersianDigits(patient.birthDay)} ${PERSIAN_MONTHS[patient.birthMonth - 1]} `
                    : ''}
                  {patient.birthYear ? toPersianDigits(patient.birthYear) : '—'}
                  {patientAge !== null ? ` (${toPersianDigits(patientAge)} سال)` : ''}
                  {patient.gender ? ` · ${patient.gender === 'female' ? 'خانم' : 'آقا'}` : ''}
                </span>
                {isPediatric && (
                  <Badge tone="info" className="mt-1">
                    بیمار کودک (اطفال)
                  </Badge>
                )}
              </div>
              {patient.secondaryPhone ? (
                <a
                  href={buildTelHref(patient.secondaryPhone)}
                  className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3.5 block hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    تلفن دوم / منزل
                  </span>
                  <span className="block text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums mt-1 dir-ltr text-right">
                    {toPersianDigits(patient.secondaryPhone)}
                  </span>
                </a>
              ) : (
                <div className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3.5">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    تلفن دوم / منزل
                  </span>
                  <span className="block text-sm font-black text-slate-900 dark:text-slate-100 mt-1">—</span>
                </div>
              )}

              {/* Base & Supplementary Insurance Card */}
              <div className="rounded-[20px] bg-white p-3.5 col-span-2 space-y-1.5">
                <span className="text-[11px] font-bold text-teal-600 flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" />
                  بیمه پایه و تکمیلی
                </span>
                <div className="text-xs font-black text-slate-900 flex flex-wrap gap-x-3 gap-y-1">
                  <span>
                    پایه: {patient.insuranceDetail?.baseInsurer || patient.insurance || 'آزاد'}
                  </span>
                  {patient.insuranceDetail?.supplementaryInsurer &&
                    patient.insuranceDetail.supplementaryInsurer !== 'ندارد' && (
                      <span className="text-teal-700">
                        تکمیلی: {patient.insuranceDetail.supplementaryInsurer}
                      </span>
                    )}
                </div>
                {(patient.insuranceDetail?.policyNumber ||
                  patient.insuranceDetail?.referralNumber ||
                  patient.insuranceDetail?.franchisePercent !== undefined ||
                  patient.insuranceDetail?.annualCeiling) && (
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold text-slate-600 tabular-nums">
                    {patient.insuranceDetail.policyNumber && (
                      <span>شماره بیمه‌نامه: {toPersianDigits(patient.insuranceDetail.policyNumber)}</span>
                    )}
                    {patient.insuranceDetail.referralNumber && (
                      <span>معرفی‌نامه: {toPersianDigits(patient.insuranceDetail.referralNumber)}</span>
                    )}
                    {patient.insuranceDetail.referralExpiryKey && (
                      <span>
                        اعتبار: {formatJalaliDisplay(patient.insuranceDetail.referralExpiryKey)}
                      </span>
                    )}
                    {typeof patient.insuranceDetail.franchisePercent === 'number' &&
                      patient.insuranceDetail.franchisePercent > 0 && (
                        <span className="text-amber-700">
                          فرانشیز: {toPersianDigits(patient.insuranceDetail.franchisePercent)}٪
                        </span>
                      )}
                    {typeof patient.insuranceDetail.annualCeiling === 'number' &&
                      patient.insuranceDetail.annualCeiling > 0 && (
                        <span className="text-emerald-700">
                          سقف سالانه: {formatToman(patient.insuranceDetail.annualCeiling)}
                        </span>
                      )}
                  </div>
                )}
              </div>
            </div>

            {/* Periodic Recall 6/12-Month Tracker */}
            <div className="rounded-[20px] bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-indigo-700 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  چکاپ و پیگیری دوره‌ای (Recall)
                </span>
                {patient.recallDateKey && (
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums ${
                      patient.recallDateKey <= today
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-indigo-50 text-indigo-700'
                    }`}
                  >
                    {formatJalaliDisplay(patient.recallDateKey)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditExistingRecords &&
                  ([3, 6, 12] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        const nextKey = addJalaliMonths(today, m);
                        void upsertPatient({
                          ...patient,
                          recallDateKey: nextKey,
                          recallMonths: m,
                        });
                      }}
                      className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-[11px] font-black"
                    >
                      تنظیم +{toPersianDigits(m)} ماه
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() =>
                    setSmsTarget({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      patientPhone: patient.phone,
                      fileNumber: patient.fileNumber,
                      preferredContext: 'followup',
                      customTitle: 'یادآوری معاینه و جرم‌گیری دوره‌ای ۶ ماهه',
                      customMessage: `${patient.fullName} عزیز، زمان معاینه دوره‌ای و چکاپ دندانپزشکی شما در کلینیک فرا رسیده است. جهت رزرو وقت معاینه با پذیرش تماس بگیرید.`,
                    })
                  }
                  className="px-2.5 py-1 rounded-xl bg-indigo-600 text-white text-[11px] font-black flex items-center gap-1"
                >
                  <MessageSquareText className="w-3 h-3" />
                  پیامک چکاپ دوره‌ای
                </button>

                <button
                  type="button"
                  disabled={intakeBusy}
                  onClick={async () => {
                    triggerHaptic('selection');
                    setIntakeError('');
                    setIntakeBusy(true);
                    try {
                      const res = await createPatientIntakeSqlApi({
                        mode: 'update_existing',
                        patientId: patient.id,
                        patientNameHint: patient.fullName,
                        patientPhoneHint: patient.phone,
                      });
                      setIntakeUrl(res.intake.publicUrl || '');
                    } catch (err) {
                      setIntakeError(
                        err instanceof Error ? err.message : 'ایجاد لینک شرح‌حال آنلاین ناموفق بود.'
                      );
                    } finally {
                      setIntakeBusy(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1 disabled:opacity-60"
                >
                  <Link2 className="w-3 h-3" />
                  {intakeBusy ? 'در حال ساخت لینک...' : 'لینک شرح‌حال آنلاین'}
                </button>
              </div>

              {patient.lastIntakeAtIso && (
                <p className="text-[11px] font-bold text-emerald-700">
                  ✓ شرح‌حال آنلاین توسط بیمار تکمیل شده ({formatAuditIsoToJalali(patient.lastIntakeAtIso)})
                </p>
              )}

              {intakeError && (
                <p className="text-[11px] font-bold text-rose-600">{intakeError}</p>
              )}

              {intakeUrl && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-emerald-900">
                    لینک تکمیل شرح‌حال آماده ارسال به گوشی بیمار (اعتبار ۷۲ ساعت):
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(intakeUrl);
                        setIntakeCopied(true);
                        triggerHaptic('success');
                        setTimeout(() => setIntakeCopied(false), 2000);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-[11px] font-black flex items-center gap-1"
                    >
                      {intakeCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {intakeCopied ? 'کپی شد' : 'کپی لینک'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = `${patient.fullName} عزیز، لطفاً پیش از مراجعه به ${clinicName}، فرم شرح‌حال پزشکی خود را از لینک زیر تکمیل فرمایید:\n${intakeUrl}`;
                        setSmsTarget({
                          patientId: patient.id,
                          patientName: patient.fullName,
                          patientPhone: patient.phone,
                          fileNumber: patient.fileNumber,
                          preferredContext: 'general',
                          customTitle: 'ارسال لینک تکمیل شرح‌حال آنلاین',
                          customMessage: msg,
                        });
                      }}
                      className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      ارسال پیامک / واتساپ
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Smart Clinical & Behavioral Tags (1-Tap Toggle) */}
            <div className="rounded-[20px] bg-white p-3.5 space-y-2">
              <span className="text-xs font-black text-fuchsia-700 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5" />
                برچسب‌های رفتاری و بالینی بیمار
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PATIENT_TAG_META.map((tag) => {
                  const active = (patient.tags || []).includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      disabled={!canEditExistingRecords}
                      onClick={() => {
                        triggerHaptic('selection');
                        const current = patient.tags || [];
                        const nextTags: PatientTagId[] = active
                          ? current.filter((x) => x !== tag.id)
                          : [...current, tag.id];
                        void upsertPatient({ ...patient, tags: nextTags });
                      }}
                      className={`px-2.5 py-1 rounded-xl border text-[11px] font-black transition active:scale-95 ${
                        active ? tag.activeCls : tag.chipCls
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {tag.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Family Members Linked Under Shared Phone / Head */}
            {(familyMembers.length > 0 || patient.familyHeadName) && (
              <div className="rounded-[20px] bg-indigo-50/70 border border-indigo-200/80 p-3.5 space-y-1.5">
                <span className="text-xs font-black text-indigo-800 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  پرونده خانوادگی متصل
                </span>
                {patient.familyHeadName && (
                  <p className="text-[11px] font-bold text-indigo-900">
                    نسبت: {patient.familyRelation || 'عضو خانواده'} ({patient.familyHeadName})
                  </p>
                )}
                {familyMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {familyMembers.map((fm) => (
                      <span
                        key={fm.id}
                        className="px-2.5 py-1 rounded-xl bg-white border border-indigo-200 text-[11px] font-black text-slate-800"
                      >
                        {fm.fullName} ({toPersianDigits(fm.fileNumber)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-[20px] bg-white p-3.5 space-y-1">
              <span className="text-xs font-black text-purple-600 flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5" />
                سابقه پزشکی و حساسیت‌ها
              </span>
              <p className="text-xs font-bold text-slate-800">{patient.medicalAlerts || 'ندارد'}</p>
            </div>

            <div className="rounded-[20px] bg-white p-3.5 space-y-1">
              <span className="text-xs font-black text-sky-600 flex items-center gap-1.5">
                <Pill className="w-3.5 h-3.5" />
                داروها
              </span>
              <p className="text-xs font-bold text-slate-800">{patient.medications || 'ندارد'}</p>
            </div>

            {(patient.referralSource || patient.referrerName) && (
              <div className="rounded-[20px] bg-white p-3.5 space-y-1">
                <span className="text-xs font-black text-slate-600">معرف / نحوه آشنایی</span>
                <p className="text-xs font-bold text-slate-800">
                  {[patient.referralSource, patient.referrerName].filter(Boolean).join(' — ')}
                </p>
              </div>
            )}

            {patient.address && (
              <div className="rounded-[20px] bg-white p-3.5 space-y-1">
                <span className="text-xs font-black text-slate-600 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  آدرس
                </span>
                <p className="text-xs font-bold text-slate-800">{patient.address}</p>
              </div>
            )}

            <div className="rounded-[20px] bg-white p-3.5 space-y-1">
              <span className="text-xs font-black text-slate-600">یادداشت پرونده</span>
              <p className="text-xs font-bold text-slate-800">{patient.notes || '—'}</p>
            </div>
          </div>
        )}

        {/* TAB 2: تاریخچه کامل بیمار (Chronological Running Ledger + Timeline + Server Audit Trail) */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4.5 h-4.5 text-teal-700" />
                <span className="text-sm font-black text-slate-900">کاردکس و تاریخچه جامع بیمار</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPrintSlip({
                    kind: 'receipt',
                    title: 'صورت‌حساب و کاردکس تاریخچه بیمار',
                    slipNumber: patient.fileNumber,
                    patientName: patient.fullName,
                    patientPhone: patient.phone,
                    secondaryPhone: patient.secondaryPhone,
                    patientNationalId: patient.nationalId,
                    fileNumber: patient.fileNumber,
                    doctorName: pTreatments[0]?.doctorName || 'دکتر مهدی امیری',
                    rows:
                      unifiedTimeline.length > 0
                        ? unifiedTimeline.slice(0, 14).map((ev) => ({
                            label: `${formatJalaliDisplay(ev.dateKey)} — ${ev.title}`,
                            value: ev.amountText || ev.badgeText,
                          }))
                        : [{ label: 'وضعیت', value: 'سابقه‌ای ثبت نشده است' }],
                    ledgerRows: patientLedger.chronological.map((entry, idx) => ({
                      rowNum: idx + 1,
                      dateLabel: formatJalaliDisplay(entry.dateKey),
                      toothPalmer: entry.toothPalmer,
                      title: entry.title,
                      doctorName: entry.doctorName,
                      debit: entry.debit,
                      credit: entry.credit,
                      runningBalance: entry.runningBalance,
                    })),
                    totalAmount: totalCost,
                    paidAmount: totalPaid,
                    balanceAmount: patientLedger.finalBalance,
                    notes: patient.medicalAlerts !== 'ندارد' ? patient.medicalAlerts : undefined,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-[11px] font-black flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                چاپ روی سربرگ
              </button>
            </div>

            {/* Unified iOS 27 History & Workflow Category Chips (Unique Color + Live Count per Chip) */}
            <IOS27ChipBar
              size="sm"
              layoutNamespace={`patient-history-${patient.id}`}
              activeId={historyFilter}
              onSelect={(id) => setHistoryFilter(id as HistoryCategory)}
              items={[
                {
                  id: 'ledger',
                  label: 'کاردکس لحظه‌ای',
                  count: patientLedger.chronological.length,
                  icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
                  color: '#0D9488',
                },
                {
                  id: 'all',
                  label: 'همه رویدادها',
                  count: unifiedTimeline.length,
                  icon: <History className="w-3.5 h-3.5" />,
                  color: '#4F46E5',
                },
                {
                  id: 'treatment',
                  label: 'درمان',
                  count: unifiedTimeline.filter((e) => e.category === 'treatment').length,
                  icon: <Stethoscope className="w-3.5 h-3.5" />,
                  color: '#7C3AED',
                },
                {
                  id: 'appointment',
                  label: 'نوبت‌ها',
                  count: unifiedTimeline.filter((e) => e.category === 'appointment').length,
                  icon: <CalendarClock className="w-3.5 h-3.5" />,
                  color: '#0284C7',
                },
                {
                  id: 'finance',
                  label: 'مالی',
                  count: unifiedTimeline.filter((e) => e.category === 'finance').length,
                  icon: <Wallet className="w-3.5 h-3.5" />,
                  color: '#16A34A',
                },
                {
                  id: 'lab_implant',
                  label: 'لابراتوار و ایمپلنت',
                  count: unifiedTimeline.filter((e) => e.category === 'lab_implant').length,
                  icon: <FlaskConical className="w-3.5 h-3.5" />,
                  color: '#DB2777',
                },
                {
                  id: 'message',
                  label: 'پیامک',
                  count: unifiedTimeline.filter((e) => e.category === 'message').length,
                  icon: <MessageSquareText className="w-3.5 h-3.5" />,
                  color: '#EA580C',
                },
                {
                  id: 'audit',
                  label: 'گزارش تغییرات',
                  count: auditLogs.length,
                  icon: <ShieldCheck className="w-3.5 h-3.5" />,
                  color: '#E11D48',
                },
              ]}
            />

            {historyFilter === 'ledger' ? (
              <PatientFinancialHistoryDetail
                ledger={patientLedger}
                patientName={patient.fullName}
                fileNumber={patient.fileNumber}
                onPrint={() =>
                  setPrintSlip({
                    kind: 'receipt',
                    title: 'تاریخچه و صورت‌حساب کامل مالی بیمار',
                    slipNumber: patient.fileNumber,
                    dateKey: today,
                    patientName: patient.fullName,
                    patientPhone: patient.phone,
                    secondaryPhone: patient.secondaryPhone,
                    patientNationalId: patient.nationalId,
                    fileNumber: patient.fileNumber,
                    doctorName: pTreatments[0]?.doctorName || 'دکتر مهدی امیری',
                    rows: [
                      { label: 'بیمار', value: patient.fullName, highlight: 'primary' },
                      { label: 'شماره پرونده', value: toPersianDigits(patient.fileNumber) },
                    ],
                    ledgerRows: patientLedger.chronological.map((entry, idx) => ({
                      rowNum: idx + 1,
                      dateLabel: formatJalaliDisplay(entry.dateKey),
                      toothPalmer: entry.toothPalmer || undefined,
                      title: entry.title,
                      detail: entry.notes || undefined,
                      doctorName: entry.doctorName || undefined,
                      debit: entry.debit,
                      credit: entry.credit,
                      runningBalance: entry.runningBalance,
                    })),
                    totalAmount: patientLedger.totalCharges,
                    paidAmount: patientLedger.totalPayments,
                    balanceAmount: patientLedger.finalBalance,
                  })
                }
              />
            ) : historyFilter === 'audit' ? (
              <div className="space-y-2">
                {auditLoading ? (
                  <p role="status" aria-live="polite" className="text-center text-xs font-bold text-slate-500 dark:text-slate-400 py-8">
                    در حال بارگذاری گزارش تغییرات ثبت‌شده روی سرور...
                  </p>
                ) : auditLogs.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<UserCheck className="w-5 h-5" strokeWidth={1.75} />}
                    title="هنوز گزارش تغییر سروری برای این پرونده ثبت یا دریافت نشده است"
                    description="تغییرات کاربران بعد از اتصال حساب ابری در پایگاه‌داده ثبت و نمایش داده می‌شود."
                  />
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3 space-y-1 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900 dark:text-slate-100">
                          {translateAuditAction(log.action)}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatAuditIsoToJalali(log.createdAtIso)}
                        </span>
                      </div>
                      <p className="text-[11.5px] font-bold text-teal-700 dark:text-teal-300">{log.summary}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        توسط: {log.actorName} ({log.actorEmail})
                      </p>
                    </div>
                  ))
                )}
              </div>
            ) : (
              (() => {
                const visible = unifiedTimeline.filter(
                  (item) => historyFilter === 'all' || item.category === historyFilter
                );
                if (visible.length === 0) {
                  return (
                    <p className="text-center text-xs font-bold text-slate-500 py-8">
                      رویدادی در این بخش ثبت نشده است
                    </p>
                  );
                }
                return (
                  <div className="space-y-2">
                    {visible.map((ev) => (
                      <div key={ev.id} className="rounded-[20px] bg-white p-3.5 space-y-1.5 shadow-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {ev.toothPalmer && (
                                <PalmerBadge code={ev.toothPalmer} accentHex="#0F766E" size="xs" />
                              )}
                              <p className="text-xs font-black text-slate-900">{ev.title}</p>
                            </div>
                            <p className="text-[11px] font-bold text-slate-500 mt-0.5 line-clamp-2">
                              {ev.subtitle}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-xl text-[11px] font-black shrink-0 ${ev.badgeCls}`}
                          >
                            {ev.badgeText}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px] tabular-nums">
                          <span className="font-bold text-slate-400">
                            {formatJalaliDisplay(ev.dateKey)}
                            {ev.timeStr ? ` · ${formatPersianTime12(ev.timeStr)}` : ''}
                          </span>
                          {ev.amountText && (
                            <span className="font-black text-slate-800">{ev.amountText}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* TAB 3: نوبت‌ها (Appointments History) */}
        {activeTab === 'appointments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4.5 h-4.5 text-sky-600" />
                <span className="text-sm font-black text-slate-900">تاریخچه نوبت‌ها و مراجعات</span>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.setItem(
                      'minadental_focus_patient_module',
                      JSON.stringify({
                        patientId: patient.id,
                        patientName: patient.fullName,
                        targetModule: 'appointments',
                      })
                    );
                    onClose();
                    onNavigate('appointments');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                >
                  مشاهده در نوبت‌دهی
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <StatCard label="کل نوبت‌ها" value={toPersianDigits(pAppointments.length)} tone="neutral" />
              <StatCard label="انجام‌شده" value={toPersianDigits(completedApts)} tone="success" />
              <StatCard label="لغو / عدم حضور" value={toPersianDigits(missedApts)} tone="danger" />
            </div>

            {pAppointments.length === 0 ? (
              <EmptyState
                compact
                icon={<Calendar className="w-5 h-5" strokeWidth={1.75} />}
                title="نوبتی برای این بیمار ثبت نشده است"
              />
            ) : (
              pAppointments.map((a) => {
                const st = APT_STATUS_LABELS[a.status] || APT_STATUS_LABELS.scheduled;
                const statusTone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' =
                  a.status === 'completed'
                    ? 'success'
                    : a.status === 'cancelled' || a.status === 'no_show'
                    ? 'danger'
                    : a.status === 'arrived' || a.status === 'in_progress'
                    ? 'info'
                    : 'warning';
                return (
                  <MinaCard
                    key={a.id}
                    moduleId="dossier_appointments"
                    patientId={patient.id}
                    patientName={patient.fullName}
                    patientPhone={patient.phone}
                    fileNumber={patient.fileNumber}
                    recordTitle={a.reason}
                    toothPalmer={a.toothPalmer}
                    statusLabel={st.label}
                    statusTone={statusTone}
                    doctorName={a.doctorName}
                    dateLabel="تاریخ نوبت"
                    dateText={formatJalaliDisplay(a.dateKey)}
                    amountLabel="ساعت و مدت"
                    amountText={`${formatPersianTime12(a.time)} · ${toPersianDigits(a.durationMin)} د`}
                    amountTone="neutral"
                    balanceLabel="یونیت"
                    balanceText={a.unitName || 'یونیت ۱'}
                    balanceTone="info"
                    accentHex="#0284C7"
                    collapsible={Boolean(a.notes)}
                  >
                    {a.notes && <p className="text-[11px] font-bold text-slate-600">{a.notes}</p>}
                  </MinaCard>
                );
              })
            )}
          </div>
        )}

        {/* TAB 4: چارت پالمر */}
        {activeTab === 'chart' && (
          <div className="space-y-3">
            {isPediatric && (
              <div className="rounded-2xl bg-pink-50 border border-pink-200 px-3 py-2 text-[11px] font-black text-pink-800">
                بیمار کودک ({patientAge !== null ? `${toPersianDigits(patientAge)} ساله` : 'اطفال'}) — می‌توانید دندان‌های شیری (A تا E) را از کلید «شیری» روی چارت انتخاب کنید.
              </div>
            )}
            <PalmerChart
              selectedTooth={selectedTooth}
              onSelectTooth={setSelectedTooth}
              treatedTeeth={treatedTeethMap}
              toothSurfaceMap={patient.toothSurfaceMap}
              endoRecords={patient.endoRecords}
              onSetToothStatus={
                canEditExistingRecords
                  ? (toothCode, status) => {
                      const nextMap = { ...(patient.toothStatuses || {}) };
                      if (!status) {
                        delete nextMap[toothCode];
                      } else {
                        nextMap[toothCode] = status;
                      }
                      void upsertPatient({ ...patient, toothStatuses: nextMap });
                    }
                  : undefined
              }
            />
            <ToothSurfaceEndoPanel
              toothPalmer={selectedTooth}
              patientName={patient.fullName}
              patientPhone={patient.phone}
              fileNumber={patient.fileNumber}
              doctorName={defaultDoctorNameForStaff}
              toothSurfaceMap={patient.toothSurfaceMap}
              endoRecords={patient.endoRecords}
              canEdit={canEditExistingRecords}
              onSaveSurfaceMap={async (nextMap) => {
                await upsertPatient({ ...patient, toothSurfaceMap: nextMap });
              }}
              onSaveEndoRecord={async (toothCode, record) => {
                const nextEndo = { ...(patient.endoRecords || {}) };
                if (!record) {
                  delete nextEndo[toothCode];
                } else {
                  nextEndo[toothCode] = record;
                }
                const nextStatuses = { ...(patient.toothStatuses || {}) };
                if (record && !nextStatuses[toothCode]) {
                  nextStatuses[toothCode] = 'endo';
                }
                await upsertPatient({
                  ...patient,
                  endoRecords: nextEndo,
                  toothStatuses: nextStatuses,
                });
              }}
              onPrintEndoSlip={(slip) => setPrintSlip(slip)}
            />
            <div className="rounded-[20px] bg-white p-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-900">عملیات سریع دندان انتخاب‌شده</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <PalmerBadge code={selectedTooth} accentHex="#E11D48" size="xs" />
                <button
                  type="button"
                  onClick={() => setVisitPlannerOpen(true)}
                  className="px-2.5 py-1 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-black flex items-center gap-1"
                >
                  <ClipboardList className="w-3 h-3" />
                  <span>ویزیت کلی</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openInlineNewTrt(selectedTooth);
                    setActiveTab('treatments');
                  }}
                  className="px-2.5 py-1 rounded-xl bg-violet-600 text-white text-[11px] font-black"
                >
                  + درمان این دندان
                </button>
              </div>
            </div>

            {(() => {
              const toothTrts = pTreatments.filter((t) => t.toothPalmer === selectedTooth);
              const toothLabs = pLabs.filter((l) => l.toothPalmer === selectedTooth);
              const toothImps = pImplants.filter((im) => im.toothPalmer === selectedTooth);
              if (toothTrts.length === 0 && toothLabs.length === 0 && toothImps.length === 0) {
                return (
                  <p
                    role="status"
                    aria-live="polite"
                    className="text-center text-xs font-bold text-slate-500 dark:text-slate-400 py-3"
                  >
                    هنوز سابقه‌ای روی دندان <PalmerInline code={selectedTooth} className="text-slate-800 dark:text-slate-100" /> ثبت نشده است.
                  </p>
                );
              }
              return (
                <div className="space-y-2">
                  {toothTrts.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-black text-slate-900 dark:text-slate-100">{t.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                        </p>
                      </div>
                      <span className="text-xs font-black text-violet-600 tabular-nums">
                        {formatToman(t.finalPrice)}
                      </span>
                    </div>
                  ))}
                  {toothLabs.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-[20px] bg-pink-50/70 p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-black text-pink-900">
                          لابراتوار: {l.workType} ({l.labName})
                        </p>
                        <p className="text-[11px] text-pink-700 mt-0.5">
                          مرحله: {LAB_STAGE_LABELS[l.stage]} · تحویل: {formatJalaliDisplay(l.dueDateKey)}
                        </p>
                      </div>
                      <span className="text-xs font-black text-pink-700 tabular-nums">
                        {formatToman(l.cost)}
                      </span>
                    </div>
                  ))}
                  {toothImps.map((im) => (
                    <div
                      key={im.id}
                      className="rounded-[20px] bg-cyan-50/70 p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-black text-cyan-900">ایمپلنت {im.brand}</p>
                        <p className="text-[11px] text-cyan-700 mt-0.5">
                          جراحی: {formatJalaliDisplay(im.surgeryDateKey)} ·{' '}
                          {IMPLANT_7_STAGES.find((s) => s.id === im.stage)?.label}
                        </p>
                      </div>
                      {im.totalCost && (
                        <span className="text-xs font-black text-cyan-700 tabular-nums">
                          {formatToman(im.totalCost)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {/* TAB 5: درمان */}
        {activeTab === 'treatments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4.5 h-4.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">درمان‌ها</span>
                <Badge tone="brand">{toPersianDigits(pTreatments.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddTrt}
                onClick={() => (showAddTrt ? setShowAddTrt(false) : openInlineNewTrt())}
                className="w-9 h-9 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                aria-label="درمان جدید"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            {showAddTrt && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-violet-700 dark:text-violet-300">
                  {editingTrtId ? 'ویرایش درمان' : 'ثبت درمان یا طرح درمان جدید'}
                </h4>
                <ClinicalStepHeader
                  step={1}
                  title="نوع ثبت، دندان (پالمر) و پزشک معالج"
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
                        aria-pressed={isAct}
                        onClick={() => {
                          triggerHaptic('selection');
                          setTrtStatus(st.id);
                        }}
                        className={`py-2 px-2 rounded-xl text-[11px] font-black border transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                          isAct
                            ? `${st.activeCls} shadow-xs`
                            : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-2">
                  <PalmerToothPicker
                    value={trtTooth}
                    onChange={setTrtTooth}
                    label="دندان (سیستم پالمر)"
                    required
                    accentHex="#8B5CF6"
                    onAfterSelect={() => {
                      advanceToNextRequiredStep(
                        [
                          { id: 'tooth', isFilled: true },
                          {
                            id: 'doctor',
                            isFilled: Boolean(trtDoctorId),
                            onActivate: () => setDoctorWheelOpen(true),
                          },
                        ],
                        'tooth',
                        160
                      );
                    }}
                  />
                  <DoctorLockField
                    mode="id"
                    value={trtDoctorId}
                    onChange={setTrtDoctorId}
                    doctors={doctors}
                    label="پزشک معالج"
                    required
                    onOpenCustomPicker={() => setDoctorWheelOpen(true)}
                    compact
                  />
                </div>
                <ClinicalStepHeader
                  step={2}
                  title="انتخاب خدمت درمانی و تاریخ"
                  tone="violet"
                />
                <div>
                  <span className="block text-[11px] font-bold text-slate-500 mb-1">
                    خدمت درمانی <span className="text-rose-500 font-black">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setServiceWheelOpen(true)}
                    className="w-full rounded-2xl bg-slate-100 hover:bg-slate-200/70 border border-transparent px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 transition"
                  >
                    <span className="truncate text-slate-900 font-black">
                      {services.find((s) => s.id === trtServiceId)
                        ? `${services.find((s) => s.id === trtServiceId)?.title} (${formatToman(
                            services.find((s) => s.id === trtServiceId)?.price || 0
                          )})`
                        : 'انتخاب خدمت درمانی *'}
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 mb-1">
                      عنوان درمان <span className="text-rose-500 font-black">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      value={trtTitle}
                      onChange={(e) => setTrtTitle(e.target.value)}
                      placeholder="عنوان درمان *"
                      className="w-full rounded-2xl bg-slate-100 border border-transparent px-3.5 py-2.5 text-xs font-bold focus:outline-none"
                    />
                  </div>
                  <JalaliDatePicker modal value={trtDateKey} onChange={setTrtDateKey} label="تاریخ درمان" required />
                </div>
                <ClinicalStepHeader
                  step={3}
                  title="تعرفه، سهم بیمه و پرداختی صندوق"
                  tone="violet"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TomanAmountInput
                    disabled={Boolean(editingTrtId) && !canEditLockedPrices}
                    value={trtPrice}
                    onChange={setTrtPrice}
                    placeholder="مبلغ تعرفه"
                    label="مبلغ کل درمان"
                    showReadableHint
                    required
                  />
                  <TomanAmountInput
                    disabled={Boolean(editingTrtId) && !canEditLockedPrices}
                    value={trtDiscount}
                    onChange={setTrtDiscount}
                    placeholder="تخفیف"
                    label="تخفیف (تومان)"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TomanAmountInput
                    disabled={Boolean(editingTrtId) && !canEditLockedPrices}
                    value={trtLabCost}
                    onChange={setTrtLabCost}
                    placeholder="هزینه لابراتوار"
                    label="هزینه لابراتوار"
                  />
                  <TomanAmountInput
                    value={trtPaid}
                    onChange={setTrtPaid}
                    placeholder="پرداختی همین جلسه"
                    label="پرداختی همین جلسه"
                    showReadableHint
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TomanAmountInput
                    value={trtInsuranceShare}
                    onChange={(v) => {
                      setTrtInsuranceShare(v);
                      if (v > 0 && trtInsuranceClaimStatus === 'none') {
                        setTrtInsuranceClaimStatus('pending');
                      } else if (v <= 0) {
                        setTrtInsuranceClaimStatus('none');
                      }
                    }}
                    placeholder="سهم بیمه (تومان)"
                    label="سهم بیمه پایه/تکمیلی"
                  />
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      وضعیت مطالبه از بیمه
                    </label>
                    <RadioSelectField
                      title="وضعیت مطالبه از بیمه"
                      value={trtInsuranceClaimStatus}
                      accentHex="#0D9488"
                      stackLevel={2}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: 'none', label: 'بدون سهم بیمه (آزاد)' },
                        { value: 'pending', label: 'در انتظار ارسال به بیمه' },
                        { value: 'submitted', label: 'ارسال‌شده به بیمه' },
                        { value: 'settled', label: 'تسویه‌شده توسط بیمه' },
                      ]}
                      onChange={(val) =>
                        setTrtInsuranceClaimStatus(
                          val as NonNullable<Treatment['insuranceClaimStatus']>
                        )
                      }
                    />
                  </div>
                </div>
                {patient.insuranceDetail?.franchisePercent !== undefined &&
                  patient.insuranceDetail.franchisePercent > 0 &&
                  patient.insuranceDetail.franchisePercent < 100 && (
                    <button
                      type="button"
                      onClick={() => {
                        const netFee = Math.max(0, trtPrice - trtDiscount);
                        const insPct = 100 - (patient.insuranceDetail?.franchisePercent || 0);
                        setTrtInsuranceShare(Math.round((netFee * insPct) / 100));
                        setTrtInsuranceClaimStatus('pending');
                      }}
                      className="text-[11px] font-black text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-xl"
                    >
                      محاسبه خودکار سهم بیمه ({toPersianDigits(100 - patient.insuranceDetail.franchisePercent)}٪ پوشش، فرانشیز {toPersianDigits(patient.insuranceDetail.franchisePercent)}٪)
                    </button>
                  )}
                <div className="rounded-xl bg-violet-50 px-3 py-2 space-y-1 text-[11px] font-black text-violet-900 tabular-nums">
                  <div className="flex items-center justify-between">
                    <span>جمع پس از تخفیف:</span>
                    <span>{formatToman(Math.max(0, trtPrice - trtDiscount))}</span>
                  </div>
                  {trtInsuranceShare > 0 && (
                    <div className="flex items-center justify-between text-teal-700">
                      <span>سهم پرداختی بیمار (کسر سهم بیمه):</span>
                      <span>
                        {formatToman(Math.max(0, Math.max(0, trtPrice - trtDiscount) - trtInsuranceShare))}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={trtNotes}
                    onChange={(e) => setTrtNotes(e.target.value)}
                    placeholder="یادداشت درمان..."
                    className="flex-1 min-w-0 rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                  />
                  <VoiceDictationButton
                    compact
                    onTranscript={(txt) =>
                      setTrtNotes((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                    }
                  />
                </div>
                {!editingTrtId && inventory.length > 0 && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2">
                    <button
                      type="button"
                      onClick={() => setTrtShowConsumables((v) => !v)}
                      className="w-full flex items-center justify-between text-[11px] font-black text-slate-800"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-cyan-600" />
                        کسر متریال مصرفی از انبار (از نزدیک‌ترین انقضا)
                        {trtConsumables.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-cyan-100 text-cyan-800 text-[11px]">
                            {toPersianDigits(trtConsumables.length)} قلم
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 transition ${
                          trtShowConsumables ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {trtShowConsumables && (
                      <div className="space-y-1.5 pt-1">
                        <RadioSelectField
                          title="افزودن متریال مصرفی از انبار"
                          value=""
                          placeholder="+ افزودن متریال مصرف‌شده..."
                          searchable
                          searchPlaceholder="جستجوی نام متریال..."
                          accentHex="#06B6D4"
                          stackLevel={2}
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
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
                              const existingIdx = prev.findIndex((c) => c.inventoryItemId === inv.id);
                              if (existingIdx >= 0) {
                                return prev.map((c, idx) =>
                                  idx === existingIdx
                                    ? { ...c, quantityPieces: c.quantityPieces + 1 }
                                    : c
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
                        />
                        {trtConsumables.map((c, idx) => (
                          <div
                            key={c.inventoryItemId}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="font-bold text-slate-800 truncate flex-1">{c.itemName}</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={toPersianDigits(c.quantityPieces)}
                              onChange={(e) => {
                                const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                                const q = Math.max(1, Number(d) || 1);
                                setTrtConsumables((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, quantityPieces: q } : x))
                                );
                              }}
                              className="w-12 rounded-lg bg-slate-100 px-1 py-0.5 text-center font-black text-xs tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setTrtConsumables((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-rose-600 text-[11px] font-black"
                            >
                              حذف
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {!editingTrtId && trtStatus !== 'planned' && (
                  <label className="flex items-center justify-between gap-2 rounded-2xl bg-teal-50/80 border border-teal-200/80 px-3 py-2 cursor-pointer">
                    <span className="text-[11px] font-black text-teal-900 flex items-center gap-1.5">
                      <HeartPulse className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      ثبت خودکار یادآور تماس حال‌پرسی ۲۴ ساعته (فردا)
                    </span>
                    <input
                      type="checkbox"
                      checked={trtAuto24hReminder}
                      onChange={(e) => setTrtAuto24hReminder(e.target.checked)}
                      className="w-4 h-4 accent-teal-600 rounded"
                    />
                  </label>
                )}
                {trtError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800">
                    {trtError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setTrtError('');
                    const doc = doctors.find((d) => d.id === trtDoctorId);
                    if (!trtTitle.trim() || !doc) {
                      setTrtError('لطفاً عنوان درمان و پزشک معالج را انتخاب کنید.');
                      return;
                    }
                    const existingTrt = editingTrtId
                      ? treatments.find((x) => x.id === editingTrtId)
                      : undefined;
                    const maxSecDiscountPct = reminderPrefs.maxSecretaryDiscountPercent ?? 10;
                    if (!isAdminUser && trtDiscount > 0 && trtPrice > 0) {
                      const pct = Math.round((trtDiscount / trtPrice) * 100);
                      if (pct > maxSecDiscountPct) {
                        setTrtError(
                          `سقف تخفیف مجاز منشی ${toPersianDigits(maxSecDiscountPct)}٪ است (نیاز به تأیید مدیر).`
                        );
                        return;
                      }
                    }
                    const finalAmount = Math.max(0, trtPrice - trtDiscount);
                    const safeIns = Math.min(finalAmount, Math.max(0, trtInsuranceShare));
                    const addedUnpaid =
                      trtStatus === 'planned' ? 0 : Math.max(0, finalAmount - safeIns - trtPaid);
                    const cov = evaluatePatientGuaranteeCoverage({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      financials,
                      treatments,
                      implants,
                      excludeTreatmentId: editingTrtId,
                    });
                    if (cov.heldGuaranteeTotal > 0 && addedUnpaid > 0) {
                      const checkRes = validateNewCommitmentAgainstGuarantee({
                        coverage: cov,
                        addedDebtOrInstallment: addedUnpaid,
                      });
                      if (!checkRes.ok) {
                        setTrtError(checkRes.error);
                        return;
                      }
                    }
                    const savedDateKey = trtDateKey || existingTrt?.dateKey || today;
                    const snapSurfaces =
                      existingTrt?.surfaceConditions ||
                      (trtTooth ? patient.toothSurfaceMap?.[trtTooth] : undefined);
                    const snapEndo =
                      existingTrt?.endoSnapshot ||
                      (trtTooth ? patient.endoRecords?.[trtTooth] : undefined);
                    const savedTrt = await upsertTreatment({
                      id: editingTrtId,
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorId: doc.id,
                      doctorName: doc.name,
                      toothPalmer: trtTooth,
                      serviceId: trtServiceId || 'srv-custom',
                      title: trtTitle.trim(),
                      basePrice: Math.max(0, trtPrice - trtLabCost),
                      discount: Math.max(0, trtDiscount),
                      finalPrice: finalAmount,
                      paidAmount: trtPaid,
                      labCost: trtLabCost,
                      insuranceShare: safeIns > 0 ? safeIns : undefined,
                      insuranceClaimStatus: safeIns > 0 ? trtInsuranceClaimStatus : 'none',
                      surfaceConditions: snapSurfaces,
                      endoSnapshot: snapEndo,
                      consumedInventory:
                        trtConsumables.length > 0
                          ? trtConsumables.map((c) => ({
                              itemId: c.inventoryItemId,
                              itemName: c.itemName,
                              quantity: c.quantityPieces,
                              unit:
                                inventory.find((x) => x.id === c.inventoryItemId)?.unit || 'عدد',
                            }))
                          : existingTrt?.consumedInventory,
                      dateKey: savedDateKey,
                      status: trtStatus,
                      priceLocked: true,
                      notes: trtNotes.trim(),
                    });
                    if (!editingTrtId && trtConsumables.length > 0) {
                      await consumeInventoryForTreatment({
                        patientId: patient.id,
                        patientName: patient.fullName,
                        treatmentId: savedTrt.id,
                        consumables: trtConsumables,
                      });
                    }
                    if (!editingTrtId && trtStatus !== 'planned' && trtAuto24hReminder) {
                      await upsertCustomReminder({
                        title: `تماس حال‌پرسی ۲۴ ساعته: ${trtTitle.trim()}`,
                        notes: `بیمار: ${patient.fullName} · دندان ${formatPalmerUnicode(trtTooth)} · بررسی درد، تورم و مصرف دارو`,
                        patientId: patient.id,
                        patientName: patient.fullName,
                        dueDateKey: addDaysToJalaliKey(savedDateKey, 1),
                        time: '10:00',
                        category: 'appointment',
                        priority: 'high',
                        done: false,
                      });
                    }
                    setShowAddTrt(false);
                    setEditingTrtId(undefined);
                    setTrtNotes('');
                    setTrtConsumables([]);
                    setTrtShowConsumables(false);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-violet-600 text-white text-xs font-black"
                >
                  {editingTrtId ? 'به‌روزرسانی درمان' : 'ذخیره درمان'}
                </button>
              </div>
            )}

            {/* Full-Mouth Pre-Treatment Visit & Examination Planner Launcher */}
            <div className="rounded-[20px] bg-gradient-to-l from-sky-50 via-white to-violet-50/70 border border-sky-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11.5px] font-black text-slate-900 truncate">
                  ویزیت و طرح درمان کلی (قبل از شروع درمان)
                </p>
                <p className="text-[11px] font-bold text-slate-500 truncate">
                  {plannedTreatments.length > 0
                    ? `${toPersianDigits(plannedTreatments.length)} خدمت در طرح درمان ثبت شده است · پیشروی مرحله‌ای`
                    : 'معاینه کل دهان و ثبت کار هر دندان پیش از درمان واقعی'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVisitPlannerOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black flex items-center gap-1 shrink-0 transition"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>ویزیت کلی</span>
              </button>
            </div>

            {/* Planned Treatment Proposals (Pre-Invoice — Separated from Active Debt) */}
            {plannedTreatments.length > 0 && (
              <div className="rounded-[22px] bg-sky-50/80 border border-sky-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black text-sky-900">
                      طرح درمان پیشنهادی / پیش‌فاکتور ({toPersianDigits(plannedTreatments.length)})
                    </h4>
                    <p className="text-[11px] font-bold text-sky-700">
                      تا پیش از تأیید و شروع درمان، به بدهی فعال بیمار اضافه نمی‌شود.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPrintSlip({
                        kind: 'pre_invoice',
                        title: 'پیش‌فاکتور و طرح درمان پیشنهادی',
                        slipNumber: `PRE-${patient.fileNumber}`,
                        dateKey: today,
                        patientName: patient.fullName,
                        patientPhone: patient.phone,
                        patientNationalId: patient.nationalId,
                        fileNumber: patient.fileNumber,
                        doctorName: plannedTreatments[0]?.doctorName || defaultDoctorNameForStaff,
                        rows: plannedTreatments.map((t) => {
                          const det = formatTreatmentInvoiceDetail(t);
                          return {
                            label: det.fullTitle,
                            detail: [
                              t.doctorName ? `پزشک: ${t.doctorName}` : '',
                              det.detailSubtitle,
                            ]
                              .filter(Boolean)
                              .join(' · ') || undefined,
                            toothPalmer: t.toothPalmer || undefined,
                            value: formatToman(Math.max(0, t.finalPrice - (t.insuranceShare || 0))),
                          };
                        }),
                        totalAmount: plannedEstimateTotal,
                        notes: 'این برگه صرفاً برآورد طرح درمان پیشنهادی است و پس از تأیید بیمار وارد مرحله اجرا می‌شود.',
                      })
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-sky-700 text-white text-[11px] font-black flex items-center gap-1 shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ پیش‌فاکتور</span>
                  </button>
                </div>

                {plannedTreatments.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-2xl bg-white border border-sky-200/80 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {t.toothPalmer && (
                            <PalmerBadge code={t.toothPalmer} accentHex="#0284C7" size="xs" />
                          )}
                          <p className="text-xs font-black text-slate-900">{t.title}</p>
                        </div>
                        <p className="text-[11px] font-bold text-slate-500 mt-0.5 tabular-nums">
                          {t.doctorName} · برآورد: {formatToman(t.finalPrice)}
                          {(t.insuranceShare || 0) > 0
                            ? ` (سهم بیمه: ${formatToman(t.insuranceShare || 0)})`
                            : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              void upsertTreatment({
                                ...t,
                                status: 'in_progress',
                                dateKey: today,
                              });
                            }}
                            className="px-2 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <Play className="w-3 h-3" />
                            <span>شروع</span>
                          </button>
                        )}
                        {canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('success');
                              void upsertTreatment({
                                ...t,
                                status: 'completed',
                                dateKey: today,
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>انجام شد ✓</span>
                          </button>
                        )}
                        {canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openInlineEditTrt(t)}
                            className="w-7 h-7 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTreatments.length === 0 && plannedTreatments.length === 0 ? (
              <EmptyState
                compact
                icon={<Stethoscope className="w-5 h-5" aria-hidden="true" />}
                title="درمانی ثبت نشده است"
                description="برای ثبت درمان یا طرح درمان جدید از دکمه + بالای بخش استفاده کنید."
              />
            ) : (
              activeTreatments.map((t) => {
                const insShare = Math.min(Math.max(0, t.finalPrice), Math.max(0, t.insuranceShare || 0));
                const patientPayable = Math.max(0, t.finalPrice - insShare);
                const trtRemaining = Math.max(0, patientPayable - t.paidAmount);
                return (
                  <MinaCard
                    key={t.id}
                    moduleId="dossier_treatments"
                    patientId={patient.id}
                    patientName={patient.fullName}
                    patientPhone={patient.phone}
                    fileNumber={patient.fileNumber}
                    recordTitle={t.title}
                    toothPalmer={t.toothPalmer}
                    statusLabel={t.status === 'completed' ? 'تکمیل‌شده' : 'در حال انجام'}
                    statusTone={t.status === 'completed' ? 'success' : 'info'}
                    doctorName={t.doctorName}
                    dateLabel="تاریخ درمان"
                    dateText={formatJalaliDisplay(t.dateKey)}
                    amountLabel="سهم بیمار / پرداختی"
                    amountText={
                      t.paidAmount > 0
                        ? `${formatToman(t.paidAmount)} / ${formatToman(patientPayable)}`
                        : formatToman(patientPayable)
                    }
                    amountTone="neutral"
                    balanceLabel="مانده درمان"
                    balanceText={trtRemaining > 0 ? formatToman(trtRemaining) : 'تسویه'}
                    balanceTone={trtRemaining > 0 ? 'danger' : 'success'}
                    accentHex="#8B5CF6"
                    collapsible
                    footerActions={
                      <div className="w-full flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setPostOpSavedMsg('');
                              setPostOpModal({
                                treatment: t,
                                protocolId: detectPostOpProtocol(t.title).id,
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200/80 text-teal-700 text-[11px] font-black flex items-center gap-1 transition"
                          >
                            <HeartPulse className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                            <span>مراقبت پس از درمان</span>
                          </button>
                          {insShare > 0 && (
                            <button
                              type="button"
                              disabled={!canEditExistingRecords}
                              onClick={() => {
                                const nextClaim: Treatment['insuranceClaimStatus'] =
                                  t.insuranceClaimStatus === 'pending'
                                    ? 'submitted'
                                    : t.insuranceClaimStatus === 'submitted'
                                    ? 'settled'
                                    : 'pending';
                                void upsertTreatment({ ...t, insuranceClaimStatus: nextClaim });
                              }}
                              className={`px-2 py-1 rounded-xl text-[11px] font-black ${
                                t.insuranceClaimStatus === 'settled'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : t.insuranceClaimStatus === 'submitted'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-teal-100 text-teal-800'
                              }`}
                            >
                              بیمه: {formatToman(insShare)} (
                              {t.insuranceClaimStatus === 'settled'
                                ? 'تسویه'
                                : t.insuranceClaimStatus === 'submitted'
                                ? 'ارسال‌شده'
                                : 'در انتظار'}
                              )
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {canEditExistingRecords && (
                            <button
                              type="button"
                              onClick={() => openInlineEditTrt(t)}
                              className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:text-violet-700 text-[11px] font-black flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>ویرایش</span>
                            </button>
                          )}
                          {isAdminUser && (
                            <button
                              type="button"
                              onClick={() => void deleteTreatment(t.id)}
                              className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                              title="حذف (قفل رمز مدیر)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    }
                  >
                    {(t.labCost > 0 || t.notes) && (
                      <div className="space-y-1 text-[11px] font-bold text-slate-600">
                        {t.labCost > 0 && (
                          <p className="tabular-nums">هزینه لابراتوار: {formatToman(t.labCost)}</p>
                        )}
                        {t.notes && <p>{t.notes}</p>}
                      </div>
                    )}
                  </MinaCard>
                );
              })
            )}
          </div>
        )}

        {/* TAB: تصاویر و گرافی */}
        {activeTab === 'imaging' && (
          <PatientImagingTab
            patient={patient}
            canWrite={canEditExistingRecords}
            isAdminUser={isAdminUser}
            cloudConnected={Boolean(firebaseUser?.emailVerified)}
            defaultTooth={selectedTooth}
          />
        )}

        {/* TAB: رضایت‌نامه قانونی و لینک زنده */}
        {activeTab === 'consents' && (
          <PatientConsentsTab
            patient={patient}
            doctors={doctors}
            canWrite={canEditExistingRecords}
            isAdminUser={isAdminUser}
            cloudConnected={Boolean(firebaseUser?.emailVerified)}
            defaultTooth={selectedTooth}
            onOpenPrint={setPrintSlip}
            onOpenSms={setSmsTarget}
          />
        )}

        {/* TAB: نسخه دارویی و معرفی رادیوگرافی */}
        {activeTab === 'rx' && (
          <PatientPrescriptionTab
            patient={patient}
            doctors={doctors}
            defaultTooth={selectedTooth}
            onOpenPrint={setPrintSlip}
          />
        )}

        {/* TAB 6: پرداخت */}
        {activeTab === 'payments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">پرداخت‌ها</span>
                <Badge tone="success">{toPersianDigits(pPayments.length)}</Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const activeTrts = pTreatments.filter((t) => t.status !== 'planned');
                    const grossSum = activeTrts.reduce((s, t) => s + (t.basePrice + t.labCost), 0);
                    const discSum = activeTrts.reduce((s, t) => s + (t.discount || 0), 0);
                    const insSum = activeTrts.reduce((s, t) => s + (t.insuranceShare || 0), 0);
                    const patientShare = Math.max(0, totalCost - insSum);
                    setPrintSlip({
                      kind: 'official_invoice',
                      title: 'فاکتور رسمی خدمات درمانی',
                      slipNumber: `INV-${patient.fileNumber}`,
                      trackingCode: `MD-${patient.fileNumber}-${today.replace(/-/g, '')}`,
                      dateKey: today,
                      patientName: patient.fullName,
                      patientPhone: patient.phone,
                      patientNationalId: patient.nationalId,
                      fileNumber: patient.fileNumber,
                      insuranceName: patient.insurance,
                      doctorName: activeTrts[0]?.doctorName || defaultDoctorNameForStaff,
                      rows:
                        activeTrts.length > 0
                          ? activeTrts.map((t) => {
                              const det = formatTreatmentInvoiceDetail(t);
                              return {
                                label: `${det.fullTitle} · ${formatJalaliDisplay(t.dateKey)}`,
                                detail: [
                                  t.doctorName ? `پزشک: ${t.doctorName}` : '',
                                  det.detailSubtitle,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || undefined,
                                value: formatToman(t.finalPrice),
                                toothPalmer: t.toothPalmer || undefined,
                              };
                            })
                          : [{ label: 'جمع کل خدمات پرونده', value: formatToman(totalCost) }],
                      ledgerRows:
                        patientLedger.chronological.length > 0
                          ? patientLedger.chronological.map((entry, idx) => ({
                              rowNum: idx + 1,
                              dateLabel: formatJalaliDisplay(entry.dateKey),
                              toothPalmer: entry.toothPalmer || undefined,
                              title: entry.title,
                              detail: entry.notes || undefined,
                              doctorName: entry.doctorName || undefined,
                              debit: entry.debit,
                              credit: entry.credit,
                              runningBalance: entry.runningBalance,
                            }))
                          : undefined,
                      totalAmount: Math.max(grossSum, totalCost),
                      discountTotal: discSum,
                      insuranceShareTotal: insSum,
                      patientShareTotal: patientShare,
                      paidAmount: totalPaid,
                      balanceAmount: remaining,
                    });
                  }}
                  className="px-2.5 py-2 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-[11px] font-black flex items-center gap-1 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>فاکتور رسمی QR</span>
                </button>
                <button
                  type="button"
                  aria-expanded={showAddPay}
                  onClick={() => setShowAddPay((v) => !v)}
                  className="w-9 h-9 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  aria-label="پرداخت جدید"
                >
                  <Plus className="w-4.5 h-4.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {showAddPay && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-emerald-700 dark:text-emerald-400">دریافت پرداخت</h4>
                <TomanAmountInput
                  value={payAmount}
                  onChange={setPayAmount}
                  label="مبلغ پرداخت (تومان)"
                  placeholder="مبلغ پرداخت (تومان)"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 mb-1">
                      روش پرداخت <span className="text-rose-500 font-black">*</span>
                    </span>
                    <RadioSelectField
                      title="روش پرداخت"
                      value={payMethod}
                      placeholder="— انتخاب روش پرداخت —"
                      accentHex="#10B981"
                      stackLevel={2}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: 'card', label: 'کارتخوان' },
                        { value: 'cash', label: 'نقدی' },
                        { value: 'transfer', label: 'انتقال بانکی / کارت‌به‌کارت' },
                      ]}
                      onChange={(val) => setPayMethod(val as 'card' | 'cash' | 'transfer' | '')}
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 mb-1">درمان مرتبط</span>
                    <RadioSelectField
                      title="درمان مرتبط با پرداخت"
                      value={payTreatmentId}
                      placeholder="علی‌الحساب / بدون درمان"
                      searchable
                      accentHex="#10B981"
                      stackLevel={2}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: '', label: 'علی‌الحساب / بدون درمان' },
                        ...pTreatments.map((tr) => ({
                          value: tr.id,
                          label: `${tr.title}${tr.toothPalmer ? ` (${formatPalmerUnicode(tr.toothPalmer)})` : ''}`,
                        })),
                      ]}
                      onChange={(tid) => {
                        setPayTreatmentId(tid);
                        const linked = pTreatments.find((tr) => tr.id === tid);
                        if (linked) {
                          const remTrt = Math.max(0, linked.finalPrice - linked.paidAmount);
                          if (payAmount <= 0 && remTrt > 0) setPayAmount(remTrt);
                          if (!payNotes.trim()) {
                            setPayNotes(
                              `بابت ${linked.title}${
                                linked.toothPalmer ? ` (${formatPalmerUnicode(linked.toothPalmer)})` : ''
                              }`
                            );
                          }
                        }
                      }}
                    />
                  </div>
                </div>
                {clinicBankAccounts.length > 0 && (
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 mb-1">حساب / کارتخوان</span>
                    <RadioSelectField
                      title="حساب بانکی / کارتخوان"
                      value={payBankAccountId}
                      placeholder="انتخاب حساب / کارتخوان..."
                      accentHex="#10B981"
                      stackLevel={2}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[
                        { value: '', label: 'بدون انتخاب حساب' },
                        ...clinicBankAccounts.map((acc) => ({
                          value: acc.id,
                          label: acc.label,
                          subtitle: acc.bankName,
                        })),
                      ]}
                      onChange={(val) => setPayBankAccountId(val)}
                    />
                  </div>
                )}
                <JalaliDatePicker modal value={payDate} onChange={setPayDate} label="تاریخ دریافت" required />
                <DoctorLockField
                  mode="name"
                  value={payDoctorName}
                  onChange={setPayDoctorName}
                  doctors={doctors}
                  label="پزشک مرتبط با پرداخت / بیعانه"
                  overrideLabel="تغییر پزشک (بیعانه قبل / درمان تکمیل‌شده / تحویل)"
                  compact
                />
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="شرح پرداخت..."
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                {(payAmount <= 0 || !payMethod) && (
                  <p className="text-[11px] font-bold text-slate-500 px-1">
                    برای ثبت پرداخت تکمیل کنید:{' '}
                    {[payAmount <= 0 ? 'مبلغ' : null, !payMethod ? 'روش پرداخت' : null]
                      .filter(Boolean)
                      .join('، ')}
                  </p>
                )}
                <button
                  type="button"
                  disabled={payAmount <= 0 || !payMethod}
                  onClick={async () => {
                    if (payAmount <= 0 || !payMethod) return;
                    const linked = pTreatments.find((tr) => tr.id === payTreatmentId);
                    await upsertFinancial({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorName: payDoctorName || linked?.doctorName || '',
                      toothPalmer: linked?.toothPalmer || '',
                      kind: 'payment',
                      title:
                        payNotes.trim() ||
                        (linked ? `پرداخت بابت ${linked.title}` : 'پرداخت بیمار'),
                      amount: payAmount,
                      issueDateKey: payDate,
                      dueDateKey: payDate,
                      status: 'paid',
                      paymentMethod: payMethod,
                      bankAccountId: payBankAccountId || undefined,
                      bankAccountName: payBankAccountId
                        ? clinicBankAccounts.find((b) => b.id === payBankAccountId)?.label
                        : undefined,
                      bankName: '',
                      checkNumber: '',
                      reminderDaysBefore: 0,
                      notes: payNotes.trim(),
                    });
                    setShowAddPay(false);
                    setPayAmount(0);
                    setPayMethod('');
                    setPayBankAccountId('');
                    setPayTreatmentId('');
                    setPayNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-emerald-500 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-black"
                >
                  ثبت پرداخت
                </button>
              </div>
            )}

            {pPayments.length === 0 ? (
              <EmptyState
                compact
                icon={<Wallet className="w-5 h-5" aria-hidden="true" />}
                title="پرداختی ثبت نشده است"
                description="برای ثبت دریافت نقدی، کارتخوان یا انتقال بانکی از دکمه + بالا استفاده کنید."
              />
            ) : (
              pPayments.map((pay) => {
                const methodLabel =
                  pay.paymentMethod === 'cash'
                    ? 'نقدی'
                    : pay.paymentMethod === 'transfer'
                    ? 'انتقال بانکی'
                    : 'کارتخوان';
                return (
                  <MinaCard
                    key={pay.id}
                    moduleId="dossier_payments"
                    patientId={patient.id}
                    patientName={patient.fullName}
                    patientPhone={patient.phone}
                    fileNumber={patient.fileNumber}
                    recordTitle={pay.title || 'دریافت واقعی بیمار'}
                    toothPalmer={pay.toothPalmer}
                    statusLabel="پرداخت‌شده"
                    statusTone="success"
                    doctorName={pay.doctorName || 'صندوق مطب'}
                    dateLabel="تاریخ دریافت"
                    dateText={formatJalaliDisplay(pay.dueDateKey)}
                    amountLabel="مبلغ دریافتی"
                    amountText={formatToman(pay.amount)}
                    amountTone="success"
                    balanceLabel="روش پرداخت"
                    balanceText={methodLabel}
                    balanceTone="neutral"
                    accentHex="#16A34A"
                    collapsible={isAdminUser || Boolean(pay.notes)}
                    footerActions={
                      isAdminUser ? (
                        <div className="w-full flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAdminEditTarget({ type: 'financial', record: pay })}
                            className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-black flex items-center gap-1"
                            title="ویرایش کامل مدیر"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>ویرایش</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteFinancial(pay.id)}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-[11px] font-black flex items-center gap-1"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف رسید</span>
                          </button>
                        </div>
                      ) : undefined
                    }
                  >
                    {pay.notes && <p className="text-[11px] font-bold text-slate-600">{pay.notes}</p>}
                  </MinaCard>
                );
              })
            )}
          </div>
        )}

        {/* TAB 7: اقساط */}
        {activeTab === 'installments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">اقساط</span>
                <Badge tone="info">{toPersianDigits(pInstallments.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddInst}
                onClick={() => setShowAddInst((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-label="پلن اقساطی جدید"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            {patientCoverage.heldGuaranteeTotal > 0 && (
              <div
                role="status"
                className={`rounded-[20px] p-3 border text-xs space-y-1 ${
                  patientCoverage.isExceeded
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                    : 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-950 dark:text-indigo-200'
                }`}
              >
                <div className="flex items-center justify-between font-black">
                  <span>وضعیت پوشش چک ضمانت (۱۲۰٪)</span>
                  <span className="tabular-nums">
                    چک ضمانت: {formatToman(patientCoverage.heldGuaranteeTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                  <span>سقف کار مجاز: {formatToman(patientCoverage.maxCoveredPrincipal)}</span>
                  <span>تعهد فعلی: {formatToman(patientCoverage.activeCommitment)}</span>
                </div>
                {patientCoverage.isExceeded && (
                  <p className="text-[11px] font-black text-rose-700">
                    هشدار کسری ضمانت: مبلغ کار از سقف چک ضمانت بیشتر است ({formatToman(patientCoverage.shortfallGuarantee)} کسری چک ضمانت).
                  </p>
                )}
              </div>
            )}

            <WorkflowProgressionRail
              workflowId="installments"
              compact
              nextActionHint="برای ایجاد اقساط جدید دکمه + بالا را بزنید یا روی هر قسط دکمه «پرداخت» را کلیک کنید."
            />

            {showAddInst && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <ClinicalStepHeader
                  step={1}
                  title="مبلغ کل اقساط و تعداد ماه"
                  hint="محاسبه خودکار"
                  tone="blue"
                />
                <TomanAmountInput
                  value={instTotal}
                  onChange={setInstTotal}
                  label="مبلغ کل اقساط (تومان)"
                  placeholder="مبلغ کل اقساط (تومان)"
                  required
                />
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {[3, 6, 10, 12].map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={instCount === m}
                      onClick={() => setInstCount(m)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        instCount === m
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {toPersianDigits(m)} ماهه
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">مبلغ هر قسط</span>
                    <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-3 py-2.5 text-xs font-black text-slate-700 dark:text-slate-200 tabular-nums">
                      {instTotal > 0 && instCount > 0
                        ? formatToman(Math.round(instTotal / instCount))
                        : 'محاسبه خودکار'}
                    </div>
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      تعداد ماه <span className="text-rose-500 font-black">*</span>
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={toPersianDigits(instCount)}
                      onChange={(e) => {
                        const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                        setInstCount(Math.max(1, Math.min(48, Number(d) || 1)));
                      }}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    />
                  </div>
                </div>
                <ClinicalStepHeader
                  step={2}
                  title="تاریخ شروع اولین قسط و یادآوری"
                  tone="blue"
                />
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker
                    modal
                    value={instStart}
                    onChange={setInstStart}
                    label="تاریخ شروع اولین قسط"
                    required
                  />
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">یادآوری قبل سررسید</span>
                    <RadioSelectField
                      title="یادآوری قبل سررسید قسط"
                      value={String(instReminderDays)}
                      accentHex="#4F46E5"
                      stackLevel={2}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[1, 2, 3, 5, 7].map((d) => ({
                        value: String(d),
                        label: `${toPersianDigits(d)} روز قبل`,
                      }))}
                      onChange={(val) => setInstReminderDays(Number(val))}
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={instNotes}
                  onChange={(e) => setInstNotes(e.target.value)}
                  placeholder="یادداشت پلن اقساطی..."
                  className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
                {instError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200"
                  >
                    {instError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setInstError('');
                    if (instTotal <= 0) return;
                    const months = Math.max(1, Math.min(48, Math.round(instCount)));
                    const cov = evaluatePatientGuaranteeCoverage({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      financials,
                      treatments,
                      implants,
                    });
                    if (cov.heldGuaranteeTotal > 0) {
                      const checkRes = validateNewCommitmentAgainstGuarantee({
                        coverage: cov,
                        addedDebtOrInstallment: instTotal,
                      });
                      if (!checkRes.ok) {
                        setInstError(checkRes.error);
                        return;
                      }
                    }
                    const planId = `plan_${Date.now().toString(36)}`;
                    const baseEach = Math.floor(instTotal / months);
                    const remainder = instTotal - baseEach * months;
                    await requestTwoStepConfirmation({
                      kind: 'create',
                      moduleLabel: 'تقسیط پرونده بیمار',
                      actionTitle: `ثبت طرح ${toPersianDigits(months)} قسط ماهانه (${patient.fullName})`,
                      summaryText: `جمع کل ${formatToman(instTotal)} · مبلغ هر قسط ${formatToman(baseEach)}`,
                      fields: [
                        { label: 'بیمار', afterValue: patient.fullName },
                        { label: 'مبلغ کل تقسیط', afterValue: formatToman(instTotal), isChanged: true },
                        { label: 'تعداد اقساط', afterValue: `${toPersianDigits(months)} ماهه` },
                        { label: 'شروع سررسید', afterValue: formatJalaliDisplay(instStart) },
                      ],
                    });
                    for (let i = 0; i < months; i += 1) {
                      const amt = i === 0 ? baseEach + remainder : baseEach;
                      await upsertFinancial(
                        {
                          patientId: patient.id,
                          patientName: patient.fullName,
                          doctorName: defaultDoctorNameForStaff,
                          toothPalmer: '',
                          kind: 'installment',
                          title: `قسط ${toPersianDigits(i + 1)} از ${toPersianDigits(months)} (${toPersianDigits(months)} ماهه)`,
                          amount: amt,
                          issueDateKey: today,
                          dueDateKey: addJalaliMonths(instStart, i),
                          status: 'pending',
                          bankName: '',
                          checkNumber: '',
                          installmentPlanId: planId,
                          installmentTotalCount: months,
                          installmentPaidCount: 0,
                          installmentAmountEach: amt,
                          reminderDaysBefore: instReminderDays,
                          notes: instNotes.trim() || 'تقسیط خودکار ماهانه',
                        },
                        { skipConfirmation: true }
                      );
                    }
                    setShowAddInst(false);
                    setInstTotal(0);
                    setInstNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  ثبت خودکار {toPersianDigits(Math.max(1, instCount))} قسط ماهانه
                </button>
              </div>
            )}

            {pInstallments.length === 0 ? (
              <EmptyState
                compact
                icon={<CreditCard className="w-5 h-5" aria-hidden="true" />}
                title="قسطی ثبت نشده است"
                description="برای ایجاد دفترچه اقساط ماهانه از دکمه + بالا استفاده کنید."
              />
            ) : (
              (() => {
                const planGroups = new Map<string, typeof pInstallments>();
                pInstallments.forEach((item) => {
                  const key = item.installmentPlanId || `single-${item.id}`;
                  const list = planGroups.get(key) || [];
                  list.push(item);
                  planGroups.set(key, list);
                });

                return Array.from(planGroups.entries()).map(([groupKey, groupItems]) => {
                  const sortedItems = [...groupItems].sort((a, b) =>
                    a.dueDateKey.localeCompare(b.dueDateKey)
                  );
                  const isMultiMonthPlan =
                    Boolean(sortedItems[0]?.installmentPlanId) && sortedItems.length > 1;

                  if (!isMultiMonthPlan) {
                    const inst = sortedItems[0];
                    const totalSteps = Math.max(1, inst.installmentTotalCount || 1);
                    const paidSteps =
                      inst.installmentPaidCount || (inst.status === 'paid' ? totalSteps : 0);
                    const remainingInstAmt = getInstallmentRemainingAmount(inst);
                    const eachAmt = Math.min(
                      remainingInstAmt || inst.amount,
                      inst.installmentAmountEach ||
                        Math.round(remainingInstAmt / Math.max(1, totalSteps - paidSteps))
                    );
                    const pct = Math.min(100, Math.round((paidSteps / totalSteps) * 100));
                    return (
                      <div key={inst.id} className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-black text-slate-900 dark:text-slate-100">{inst.title}</span>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={inst.status === 'paid' ? 'success' : 'info'}>
                              {inst.status === 'paid' ? 'تسویه' : 'فعال'}
                            </Badge>
                            {isAdminUser && (
                              <button
                                type="button"
                                onClick={() => void deleteFinancial(inst.id)}
                                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-rose-600 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                title="حذف (قفل رمز مدیر)"
                                aria-label="حذف قسط"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                          <span>باقی: {formatToman(remainingInstAmt)}</span>
                          <span>
                            {toPersianDigits(paidSteps)} از {toPersianDigits(totalSteps)} قسط ({toPersianDigits(pct)}٪)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                          <span>هر قسط: {formatToman(eachAmt)}</span>
                          <span>سررسید: {formatJalaliDisplay(inst.dueDateKey)}</span>
                        </div>
                        {inst.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => void handlePayInstallmentStep(inst)}
                            className="w-full py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            <span>ثبت پرداخت قسط ({formatToman(eachAmt)})</span>
                          </button>
                        )}
                      </div>
                    );
                  }

                  const totalMonths = sortedItems.length;
                  const paidMonths = sortedItems.filter((x) => x.status === 'paid').length;
                  const totalPlanAmt = sortedItems.reduce((s, x) => s + x.amount, 0);
                  const paidPlanAmt = sortedItems
                    .filter((x) => x.status === 'paid')
                    .reduce((s, x) => s + x.amount, 0);
                  const remainingPlanAmt = Math.max(0, totalPlanAmt - paidPlanAmt);
                  const planPct = Math.min(100, Math.round((paidMonths / totalMonths) * 100));
                  const nextDueItem = sortedItems.find((x) => x.status !== 'paid');

                  return (
                    <div key={groupKey} className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-black text-slate-900 dark:text-slate-100 block">
                            پلن اقساطی {toPersianDigits(totalMonths)} ماهه
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {sortedItems[0]?.notes || 'تقسیط خودکار ماهانه'}
                          </span>
                        </div>
                        <Badge tone={remainingPlanAmt === 0 ? 'success' : 'info'}>
                          {remainingPlanAmt === 0 ? 'تسویه کامل' : 'فعال'}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>پرداخت‌شده: {formatToman(paidPlanAmt)}</span>
                        <span>باقی: {formatToman(remainingPlanAmt)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-500 transition-all"
                          style={{ width: `${planPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-black text-blue-700 dark:text-blue-400 tabular-nums">
                        <span>
                          {toPersianDigits(paidMonths)} از {toPersianDigits(totalMonths)} قسط ({toPersianDigits(planPct)}٪)
                        </span>
                        {nextDueItem && (
                          <span className="text-amber-700 dark:text-amber-400">
                            سررسید بعدی: {formatJalaliDisplay(nextDueItem.dueDateKey)}
                          </span>
                        )}
                      </div>

                      {nextDueItem && (
                        <button
                          type="button"
                          onClick={() => void handlePayInstallmentStep(nextDueItem)}
                          className="w-full py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>ثبت پرداخت قسط جاری ({formatToman(nextDueItem.amount)})</span>
                        </button>
                      )}

                      <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                        {sortedItems.map((inst, idx) => (
                          <div
                            key={inst.id}
                            className={`rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] ${
                              inst.status === 'paid'
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                                : 'bg-slate-50 dark:bg-slate-800/70'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-black text-slate-800 dark:text-slate-100 block truncate">
                                قسط {toPersianDigits(idx + 1)} از {toPersianDigits(totalMonths)} ·{' '}
                                {formatJalaliDisplay(inst.dueDateKey)}
                              </span>
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatToman(inst.amount)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {inst.status === 'paid' ? (
                                <Badge tone="success">پرداخت‌شده</Badge>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handlePayInstallmentStep(inst)}
                                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-black text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                >
                                  ثبت پرداخت
                                </button>
                              )}
                              {isAdminUser && (
                                <button
                                  type="button"
                                  onClick={() => void deleteFinancial(inst.id)}
                                  className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 text-slate-400 hover:text-rose-600 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                  title="حذف قسط"
                                  aria-label="حذف قسط"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>
        )}

        {/* TAB 8: چک‌ها (Spendable + Guarantee 120% + Endorse) */}
        {activeTab === 'checks' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScrollText className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">چک‌ها (پاس‌شدنی و ضمانت)</span>
                <Badge tone="warning">{toPersianDigits(pChecks.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddCheck}
                onClick={() => {
                  setChkError('');
                  setShowAddCheck((v) => !v);
                }}
                className="w-9 h-9 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                aria-label="ثبت چک جدید"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            <WorkflowProgressionRail
              workflowId="checks"
              compact
              nextActionHint="برای هر چک پاس‌شدنی: پس از ثبت، در سررسید «وصول شد» بزنید یا با «خرج چک» به لابراتوار/تجهیزات انتقال دهید."
            />

            {showAddCheck && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <ClinicalStepHeader
                  step={1}
                  title="نوع چک (پاس‌شدنی یا ضمانت ۱۲۰٪)"
                  tone="violet"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={chkKind === 'check'}
                    onClick={() => setChkKind('check')}
                    className={`py-2 rounded-xl text-xs font-black border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      chkKind === 'check'
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    چک پاس‌شدنی (قابل خرج)
                  </button>
                  <button
                    type="button"
                    aria-pressed={chkKind === 'guarantee_check'}
                    onClick={() => setChkKind('guarantee_check')}
                    className={`py-2 rounded-xl text-xs font-black border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      chkKind === 'guarantee_check'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    چک ضمانت (۱۲۰٪ کار)
                  </button>
                </div>
                <ClinicalStepHeader
                  step={2}
                  title="شماره چک، بانک، مبلغ و تاریخ سررسید"
                  tone="violet"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={chkNum}
                    onChange={(e) => setChkNum(e.target.value)}
                    placeholder="شماره چک"
                    className="rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  />
                  <input
                    type="text"
                    value={chkBank}
                    onChange={(e) => setChkBank(e.target.value)}
                    placeholder="نام بانک"
                    className="rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  />
                </div>
                <TomanAmountInput
                  value={chkAmount}
                  onChange={setChkAmount}
                  label="مبلغ چک (تومان)"
                  placeholder="مبلغ چک (تومان)"
                  required
                />
                {chkKind === 'guarantee_check' && chkAmount > 0 && (
                  <div
                    role="status"
                    className="rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800 px-3 py-2 text-[11px] font-black text-indigo-800 dark:text-indigo-200 flex items-center justify-between"
                  >
                    <span>حداکثر سقف کار / اقساط مجاز (معادل ۱۲۰٪ ضمانت):</span>
                    <span className="tabular-nums">{formatToman(maxWorkCeilingForGuarantee(chkAmount))}</span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker modal value={chkIssue} onChange={setChkIssue} label="تاریخ صدور" required />
                  <JalaliDatePicker modal value={chkDue} onChange={setChkDue} label="تاریخ سررسید" required />
                </div>
                <div>
                  <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">یادآوری قبل سررسید</span>
                  <RadioSelectField
                    title="یادآوری قبل سررسید چک"
                    value={String(chkReminderDays)}
                    accentHex="#F59E0B"
                    stackLevel={2}
                    className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[1, 2, 3, 5, 7].map((d) => ({
                      value: String(d),
                      label: `${toPersianDigits(d)} روز قبل`,
                    }))}
                    onChange={(val) => setChkReminderDays(Number(val))}
                  />
                </div>
                {chkKind === 'check' && pInstallments.length > 0 && (
                  <RadioSelectField
                    title="پلن اقساطی مرتبط"
                    value={chkPlanId}
                    placeholder="بدون پلن اقساطی مرتبط"
                    accentHex="#F59E0B"
                    stackLevel={2}
                    className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      { value: '', label: 'بدون پلن اقساطی مرتبط' },
                      ...pInstallments.map((pl) => ({ value: pl.id, label: pl.title })),
                    ]}
                    onChange={(val) => setChkPlanId(val)}
                  />
                )}
                <input
                  type="text"
                  value={chkNotes}
                  onChange={(e) => setChkNotes(e.target.value)}
                  placeholder="یادداشت چک..."
                  className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                />
                {chkError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200"
                  >
                    {chkError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setChkError('');
                    if (chkAmount <= 0) {
                      setChkError('مبلغ چک را وارد کنید.');
                      return;
                    }
                    await upsertFinancial({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorName: defaultDoctorNameForStaff,
                      toothPalmer: '',
                      kind: chkKind,
                      title:
                        chkNotes.trim() ||
                        `${chkKind === 'guarantee_check' ? 'چک ضمانت' : 'چک'} ${chkNum || 'بانکی'}`,
                      amount: chkAmount,
                      issueDateKey: chkIssue,
                      dueDateKey: chkDue,
                      status: 'pending',
                      bankName: chkBank.trim() || 'بانک',
                      checkNumber: chkNum.trim(),
                      installmentPlanId: chkKind === 'check' ? chkPlanId || undefined : undefined,
                      reminderDaysBefore: chkReminderDays,
                      notes: chkNotes.trim(),
                    });
                    setShowAddCheck(false);
                    setChkNum('');
                    setChkAmount(0);
                    setChkNotes('');
                  }}
                  className={`w-full py-2.5 rounded-2xl text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    chkKind === 'guarantee_check' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-500 hover:bg-amber-600'
                  }`}
                >
                  {chkKind === 'guarantee_check' ? 'ثبت چک ضمانت' : 'ثبت چک پاس‌شدنی'}
                </button>
              </div>
            )}

            {chkError && !showAddCheck && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200"
              >
                {chkError}
              </div>
            )}

            {pChecks.length === 0 ? (
              <EmptyState
                compact
                icon={<ScrollText className="w-5 h-5" aria-hidden="true" />}
                title="چکی ثبت نشده است"
                description="برای ثبت چک پاس‌شدنی یا چک ضمانت ۱۲۰٪ از دکمه + بالا استفاده کنید."
              />
            ) : (
              pChecks.map((c) => {
                const statusLabel =
                  c.status === 'paid'
                    ? c.endorsedTo
                      ? 'خرج‌شده'
                      : 'وصول‌شده'
                    : c.status === 'returned'
                    ? 'عودت‌شده'
                    : c.status === 'bounced'
                    ? 'برگشتی'
                    : c.kind === 'guarantee_check'
                    ? 'نزد مطب'
                    : 'در جریان';
                const statusTone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' =
                  c.status === 'paid'
                    ? 'success'
                    : c.status === 'returned'
                    ? 'info'
                    : c.status === 'bounced'
                    ? 'danger'
                    : 'warning';
                return (
                  <MinaCard
                    key={c.id}
                    moduleId="dossier_checks"
                    patientId={patient.id}
                    patientName={patient.fullName}
                    patientPhone={patient.phone}
                    fileNumber={patient.fileNumber}
                    recordTitle={`${c.kind === 'guarantee_check' ? 'چک ضمانت' : 'چک پاس‌شدنی'} ${
                      c.checkNumber ? toPersianDigits(c.checkNumber) : c.title
                    }`}
                    toothPalmer={c.toothPalmer}
                    statusLabel={statusLabel}
                    statusTone={statusTone}
                    doctorName={c.doctorName || 'حسابداری مطب'}
                    dateLabel="سررسید چک"
                    dateText={formatJalaliDisplay(c.dueDateKey)}
                    amountLabel="مبلغ چک"
                    amountText={formatToman(c.amount)}
                    amountTone={c.status === 'paid' ? 'success' : 'warning'}
                    balanceLabel={c.kind === 'guarantee_check' ? 'سقف کار مجاز' : 'بانک'}
                    balanceText={
                      c.kind === 'guarantee_check'
                        ? formatToman(maxWorkCeilingForGuarantee(c.amount))
                        : c.bankName || '—'
                    }
                    balanceTone={c.kind === 'guarantee_check' ? 'info' : 'neutral'}
                    accentHex={c.kind === 'guarantee_check' ? '#4F46E5' : '#D97706'}
                    collapsible
                    footerActions={
                      <div className="w-full space-y-2">
                        {c.status === 'pending' && c.kind !== 'guarantee_check' && (
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await upsertFinancial({ ...c, status: 'paid', sayadiStatus: 'cleared' });
                                await syncClearedFinancialToImplant(c, c.amount, c.id);
                              }}
                              className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                            >
                              وصول شد
                            </button>
                            <button
                              type="button"
                              aria-expanded={endorsingCheckId === c.id}
                              onClick={() =>
                                setEndorsingCheckId((prev) => (prev === c.id ? null : c.id))
                              }
                              className="py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            >
                              خرج چک
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void upsertFinancial({
                                  ...c,
                                  status: 'bounced',
                                  sayadiStatus: 'bounced',
                                })
                              }
                              className="py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                            >
                              برگشت خورد
                            </button>
                          </div>
                        )}
                        {endorsingCheckId === c.id && (
                          <div className="space-y-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800 p-2.5">
                            <span className="block text-[11px] font-black text-indigo-900 dark:text-indigo-200">
                              خرج کردن این چک به چه کسی؟
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {['لابراتوار', 'تجهیزات', 'پزشک همکار', 'هزینه مطب'].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  aria-pressed={endorseRecipient === preset}
                                  onClick={() => setEndorseRecipient(preset)}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-black border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                    endorseRecipient === preset
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-white dark:bg-slate-800 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700'
                                  }`}
                                >
                                  {preset}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={endorseRecipient}
                                onChange={(e) => setEndorseRecipient(e.target.value)}
                                placeholder="نام گیرنده (لابراتوار / تجهیزاتی)..."
                                className="flex-1 min-w-0 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const targetRec = endorseRecipient.trim();
                                  if (!targetRec) return;
                                  await upsertFinancial({
                                    ...c,
                                    status: 'paid',
                                    endorsedTo: targetRec,
                                    spentDateKey: today,
                                    notes: c.notes
                                      ? `${c.notes} · خرج‌شده به ${targetRec}`
                                      : `خرج‌شده به ${targetRec}`,
                                  });
                                  await syncClearedFinancialToImplant(c, c.amount, c.id);
                                  setEndorseRecipient('');
                                  setEndorsingCheckId(null);
                                }}
                                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                              >
                                ثبت خرج
                              </button>
                            </div>
                          </div>
                        )}
                        {c.kind === 'check' && (() => {
                          const chkLife = resolveCheckLifecycleState(c, today);
                          return (
                            <WorkflowProgressionRail
                              workflowId="checks"
                              compact
                              currentStepIndex={chkLife.stepIndex}
                              allCompleted={chkLife.isSettled}
                              nextActionHint={chkLife.nextActionText}
                            />
                          );
                        })()}
                        {c.status === 'pending' && c.kind === 'guarantee_check' && (
                          <button
                            type="button"
                            onClick={() => {
                              setChkError('');
                              if (!patientCoverage.canReturnGuarantee) {
                                setChkError(
                                  `امکان عودت چک ضمانت نیست: ${formatGuaranteeReturnBlockers(patientCoverage)} هنوز تسویه نشده است.`
                                );
                                return;
                              }
                              void upsertFinancial({ ...c, status: 'returned' });
                            }}
                            className="w-full py-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-200 text-xs font-black flex items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>عودت چک ضمانت پس از تسویه</span>
                          </button>
                        )}
                        {isAdminUser && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAdminEditTarget({ type: 'financial', record: c })}
                              className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                              title="ویرایش کامل مدیر"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>ویرایش چک</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteFinancial(c.id)}
                              className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>حذف چک</span>
                            </button>
                          </div>
                        )}
                      </div>
                    }
                  >
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                      <p>
                        بانک: {c.bankName || '—'}
                        {c.issueDateKey ? ` · صدور: ${formatJalaliDisplay(c.issueDateKey)}` : ''}
                        {c.endorsedTo ? ` · خرج‌شده به: ${c.endorsedTo}` : ''}
                      </p>
                      {c.notes && <p>{c.notes}</p>}
                    </div>
                  </MinaCard>
                );
              })
            )}
          </div>
        )}

        {/* TAB 9: سفته */}
        {activeTab === 'promissory' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">سفته‌ها</span>
                <Badge tone="brand">{toPersianDigits(pPromissory.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddProm}
                onClick={() => setShowAddProm((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-indigo-500 hover:bg-indigo-600 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                aria-label="سفته جدید"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            {showAddProm && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-indigo-600 dark:text-indigo-400">ثبت سفته جدید</h4>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={promNum}
                    onChange={(e) => setPromNum(e.target.value)}
                    placeholder="شماره سفته"
                    className="rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  />
                  <JalaliDatePicker modal value={promDue} onChange={setPromDue} label="سررسید" required />
                </div>
                <TomanAmountInput
                  value={promAmount}
                  onChange={setPromAmount}
                  label="مبلغ سفته (تومان)"
                  placeholder="مبلغ سفته"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={promGuarantor}
                    onChange={(e) => setPromGuarantor(e.target.value)}
                    placeholder="نام ضامن"
                    className="rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  />
                  <input
                    type="tel"
                    value={promGuarantorPhone}
                    onChange={(e) => setPromGuarantorPhone(e.target.value)}
                    placeholder="تلفن ضامن"
                    className="rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (promAmount <= 0) return;
                    await upsertFinancial({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorName: defaultDoctorNameForStaff,
                      toothPalmer: '',
                      kind: 'promissory_note',
                      title: promNotes.trim() || `سفته #${promNum || 'جدید'}`,
                      amount: promAmount,
                      issueDateKey: today,
                      dueDateKey: promDue,
                      status: 'pending',
                      bankName: '',
                      checkNumber: promNum.trim() || `SF-${Date.now().toString().slice(-4)}`,
                      guarantorName: promGuarantor.trim() || undefined,
                      guarantorPhone: promGuarantorPhone.trim() || undefined,
                      reminderDaysBefore: 3,
                      notes: promNotes.trim(),
                    });
                    setShowAddProm(false);
                    setPromAmount(0);
                    setPromNum('');
                    setPromGuarantor('');
                    setPromGuarantorPhone('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  ثبت سفته
                </button>
              </div>
            )}

            {pPromissory.length === 0 ? (
              <EmptyState
                compact
                icon={<FileSpreadsheet className="w-5 h-5" aria-hidden="true" />}
                title="سفته‌ای ثبت نشده است"
                description="برای ثبت سفته ضمانت یا تعهد پرداخت از دکمه + بالا استفاده کنید."
              />
            ) : (
              pPromissory.map((pr) => (
                <MinaCard
                  key={pr.id}
                  moduleId="dossier_promissory"
                  patientId={patient.id}
                  patientName={patient.fullName}
                  patientPhone={patient.phone}
                  fileNumber={patient.fileNumber}
                  recordTitle={`سفته ${pr.checkNumber ? `#${toPersianDigits(pr.checkNumber)}` : ''}`}
                  statusLabel={
                    pr.status === 'paid' ? 'تسویه' : pr.status === 'bounced' ? 'برگشتی' : 'در جریان'
                  }
                  statusTone={
                    pr.status === 'paid' ? 'success' : pr.status === 'bounced' ? 'danger' : 'warning'
                  }
                  doctorName={pr.guarantorName ? `ضامن: ${pr.guarantorName}` : 'حسابداری مطب'}
                  dateLabel="سررسید"
                  dateText={formatJalaliDisplay(pr.dueDateKey)}
                  amountLabel="مبلغ سفته"
                  amountText={formatToman(pr.amount)}
                  amountTone="neutral"
                  balanceLabel="وضعیت"
                  balanceText={pr.status === 'paid' ? 'تسویه شد' : formatToman(pr.amount)}
                  balanceTone={pr.status === 'paid' ? 'success' : 'warning'}
                  accentHex="#4F46E5"
                  collapsible
                  footerActions={
                    <div className="w-full flex flex-wrap items-center justify-between gap-2">
                      {pr.status === 'pending' && (
                        <div className="flex items-center gap-1.5 flex-1">
                          <button
                            type="button"
                            onClick={() => void upsertFinancial({ ...pr, status: 'paid' })}
                            className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                          >
                            تسویه
                          </button>
                          <button
                            type="button"
                            onClick={() => void upsertFinancial({ ...pr, status: 'bounced' })}
                            className="flex-1 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          >
                            برگشت
                          </button>
                        </div>
                      )}
                      {isAdminUser && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setAdminEditTarget({ type: 'financial', record: pr })}
                            className="px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            title="ویرایش کامل مدیر"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>ویرایش</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteFinancial(pr.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>حذف</span>
                          </button>
                        </div>
                      )}
                    </div>
                  }
                >
                  {pr.notes && <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{pr.notes}</p>}
                </MinaCard>
              ))
            )}
          </div>
        )}

        {/* TAB 10: لابراتوار */}
        {activeTab === 'lab' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4.5 h-4.5 text-pink-600 dark:text-pink-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">لابراتوار</span>
                <Badge tone="brand">{toPersianDigits(pLabs.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddLab}
                onClick={() => setShowAddLab((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                aria-label="سفارش لابراتوار"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            {showAddLab && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      نام لابراتوار <span className="text-rose-500 font-black">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      list="minadental-labs-list"
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                      placeholder="نام لابراتوار *"
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 border border-transparent text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                    />
                    <datalist id="minadental-labs-list">
                      {labs.map((lb) => (
                        <option key={lb.id} value={lb.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      نوع کار <span className="text-rose-500 font-black">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      value={labWorkType}
                      onChange={(e) => setLabWorkType(e.target.value)}
                      placeholder="نوع کار *"
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 border border-transparent text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <PalmerToothPicker
                    value={labTooth}
                    onChange={setLabTooth}
                    label="شماره دندان"
                    required
                    accentHex="#EC4899"
                  />
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">رنگ</span>
                    <input
                      type="text"
                      value={labShade}
                      onChange={(e) => setLabShade(e.target.value)}
                      placeholder="رنگ (مثلاً A2)"
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={labMaterial}
                  onChange={(e) => setLabMaterial(e.target.value)}
                  placeholder="جنس / متریال (مثلاً زیرکونیا)"
                  className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <JalaliDatePicker modal value={labDue} onChange={setLabDue} label="موعد تحویل" required />
                  <TomanAmountInput value={labCost} onChange={setLabCost} placeholder="هزینه" label="هزینه لابراتوار" showReadableHint />
                </div>
                <div>
                  <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">یادآوری قبل از تحویل</span>
                  <RadioSelectField
                    title="یادآوری قبل از تحویل"
                    value={String(labReminderDays)}
                    accentHex="#EC4899"
                    stackLevel={2}
                    className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      { value: '0', label: 'روز موعد' },
                      { value: '1', label: '۱ روز قبل' },
                      { value: '2', label: '۲ روز قبل' },
                      { value: '3', label: '۳ روز قبل' },
                    ]}
                    onChange={(val) => setLabReminderDays(Number(val))}
                  />
                </div>
                <DoctorLockField
                  mode="name"
                  value={labDoctorName}
                  onChange={setLabDoctorName}
                  doctors={doctors}
                  label="پزشک سفارش‌دهنده"
                  required
                  compact
                />
                {(!labName.trim() || !labWorkType.trim() || !labTooth.trim() || !labDoctorName.trim()) && (
                  <p role="status" className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-1">
                    برای ثبت سفارش تکمیل کنید:{' '}
                    {[
                      !labName.trim() ? 'نام لابراتوار' : null,
                      !labWorkType.trim() ? 'نوع کار' : null,
                      !labTooth.trim() ? 'شماره دندان' : null,
                      !labDoctorName.trim() ? 'پزشک' : null,
                    ]
                      .filter(Boolean)
                      .join('، ')}
                  </p>
                )}
                <button
                  type="button"
                  disabled={!labName.trim() || !labWorkType.trim() || !labTooth.trim() || !labDoctorName.trim()}
                  onClick={async () => {
                    if (!labName.trim() || !labWorkType.trim() || !labTooth.trim() || !labDoctorName.trim()) {
                      return;
                    }
                    await upsertLabOrder({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      toothPalmer: labTooth,
                      doctorName: labDoctorName,
                      labName: labName.trim(),
                      labType: 'fixed',
                      workType: labWorkType.trim(),
                      material: labMaterial.trim(),
                      shade: labShade.trim(),
                      sendDateKey: today,
                      dueDateKey: labDue,
                      receivedDateKey: '',
                      cost: labCost,
                      stage: 'sent',
                      reminderDaysBefore: labReminderDays,
                      notes: labMaterial.trim(),
                    });
                    setLabName('');
                    setLabWorkType('');
                    setLabMaterial('');
                    setLabTooth('');
                    setLabShade('');
                    setLabCost(0);
                    setShowAddLab(false);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                >
                  ارسال به لابراتوار
                </button>
              </div>
            )}

            {pLabs.length === 0 ? (
              <EmptyState
                compact
                icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
                title="سفارش لابراتواری ثبت نشده است"
                description="برای ثبت سفارش روکش، زیرکونیا یا پروتز از دکمه + بالا استفاده کنید."
              />
            ) : (
              pLabs.map((l) => {
                const labStagesOrder: LabStage[] = ['impression', 'sent', 'try_in', 'received', 'delivered'];
                const stageIdx = Math.max(0, labStagesOrder.indexOf(l.stage));
                const nextStage = labStagesOrder[stageIdx + 1];
                return (
                  <MinaCard
                    key={l.id}
                    moduleId="dossier_lab"
                    patientId={patient.id}
                    patientName={patient.fullName}
                    patientPhone={patient.phone}
                    fileNumber={patient.fileNumber}
                    recordTitle={`${l.workType} · ${l.labName}`}
                    toothPalmer={l.toothPalmer}
                    statusLabel={LAB_STAGE_LABELS[l.stage]}
                    statusTone={l.stage === 'delivered' ? 'success' : l.stage === 'received' ? 'info' : 'warning'}
                    doctorName={l.doctorName}
                    dateLabel="موعد تحویل"
                    dateText={formatJalaliDisplay(l.dueDateKey)}
                    amountLabel="هزینه لابراتوار"
                    amountText={l.cost > 0 ? formatToman(l.cost) : '—'}
                    amountTone="neutral"
                    balanceLabel="رنگ / متریال"
                    balanceText={[l.shade, l.material].filter(Boolean).join(' · ') || '—'}
                    balanceTone="info"
                    accentHex="#EC4899"
                    collapsible
                    footerActions={
                      <div className="w-full flex items-center justify-between gap-2">
                        {nextStage ? (
                          <button
                            type="button"
                            onClick={() =>
                              void upsertLabOrder({
                                ...l,
                                stage: nextStage,
                                receivedDateKey:
                                  nextStage === 'received' || nextStage === 'delivered'
                                    ? l.receivedDateKey || today
                                    : l.receivedDateKey,
                              })
                            }
                            className="flex-1 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
                          >
                            مرحله بعد: {LAB_STAGE_LABELS[nextStage]}
                          </button>
                        ) : (
                          <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400">تحویل به بیمار تکمیل شد</span>
                        )}
                        {isAdminUser && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setAdminEditTarget({ type: 'labOrder', record: l })}
                              className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                              title="ویرایش کامل مدیر"
                              aria-label="ویرایش مدیر"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteLabOrder(l.id)}
                              className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                              title="حذف (قفل رمز مدیر)"
                              aria-label="حذف سفارش لابراتوار"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    }
                  >
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                        تاریخ ارسال: {formatJalaliDisplay(l.sendDateKey)}
                      </p>
                      <div className="grid grid-cols-5 gap-1">
                        {labStagesOrder.map((st, sIdx) => (
                          <div key={st} className="space-y-1 text-center">
                            <div
                              className={`h-1.5 rounded-full ${
                                sIdx <= stageIdx ? 'bg-pink-500' : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            />
                            <span
                              className={`block text-[11px] font-bold truncate ${
                                sIdx === stageIdx ? 'text-pink-700 dark:text-pink-400 font-black' : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {LAB_STAGE_LABELS[st]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </MinaCard>
                );
              })
            )}
          </div>
        )}

        {/* TAB 11: ایمپلنت */}
        {activeTab === 'implant' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4.5 h-4.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">ایمپلنت</span>
                <Badge tone="info">{toPersianDigits(pImplants.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddImp}
                onClick={() => setShowAddImp((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-cyan-500 hover:bg-cyan-600 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                aria-label="ایمپلنت جدید"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            {showAddImp && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black text-cyan-700 dark:text-cyan-400">ثبت ایمپلنت جدید (با بارکد و چک‌لیست تیک‌دار)</h4>
                  <button
                    type="button"
                    onClick={() => setImpScannerTarget('form')}
                    className="px-2.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>اسکن زنده بارکد</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {getAllImplantBrandPresets(reminderPrefs.customImplantBrands).map((preset) => (
                    <button
                      key={preset.brand}
                      type="button"
                      aria-pressed={impBrand === preset.brand}
                      onClick={() => {
                        setImpBrand(preset.brand);
                        setImpSize(preset.defaultSize);
                        setImpBarcode(preset.defaultBarcode);
                        setImpRefCode(preset.defaultRefCode);
                        setImpLotNumber(preset.defaultLotNumber);
                        setImpCost(preset.defaultSurgeryPatientFee);
                        setImpFixtureOwnerCost(preset.defaultFixtureOwnerCost);
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black shrink-0 border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        impBrand === preset.brand
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60'
                      }`}
                    >
                      {preset.brand}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 block">
                    انتخاب یک یا چند دندان برای کاشت همزمان ایمپلنت *
                  </label>
                  <PalmerMultiToothPicker
                    primaryTooth={impTooth}
                    extraTeeth={impExtraUnits.map((u) => u.toothPalmer)}
                    onToggleTooth={(code) => {
                      if (!impTooth) {
                        setImpTooth(code);
                        return;
                      }
                      if (impTooth === code) {
                        if (impExtraUnits.length > 0) {
                          const [nextPrimary, ...rest] = impExtraUnits;
                          setImpTooth(nextPrimary.toothPalmer);
                          setImpExtraUnits(rest);
                        } else {
                          setImpTooth('');
                        }
                        return;
                      }
                      const exists = impExtraUnits.find((u) => u.toothPalmer === code);
                      if (exists) {
                        setImpExtraUnits((prev) => prev.filter((u) => u.toothPalmer !== code));
                      } else {
                        setImpExtraUnits((prev) => [
                          ...prev,
                          {
                            id: `ex-${Date.now()}-${secureRandomToken(8)}`,
                            toothPalmer: code,
                            brand: impBrand.trim() || 'ایمپلنت',
                            implantSize: impSize.trim(),
                            fixtureOwnerCost: impFixtureOwnerCost || 0,
                            surgeryFee: impCost || 0,
                          },
                        ]);
                      }
                    }}
                    accentHex="#06B6D4"
                  />
                  {impExtraUnits.length > 0 && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-cyan-50/80 dark:bg-cyan-950/40 border border-cyan-200/80 dark:border-cyan-800">
                        <button
                          type="button"
                          aria-pressed={impMultiMode === 'unified'}
                          onClick={() => setImpMultiMode('unified')}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                            impMultiMode === 'unified'
                              ? 'bg-cyan-600 text-white shadow-xs'
                              : 'text-cyan-900 dark:text-cyan-200'
                          }`}
                        >
                          یک پرونده چندواحدی ({toPersianDigits(impExtraUnits.length + 1)} دندان)
                        </button>
                        <button
                          type="button"
                          aria-pressed={impMultiMode === 'separate'}
                          onClick={() => setImpMultiMode('separate')}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                            impMultiMode === 'separate'
                              ? 'bg-cyan-600 text-white shadow-xs'
                              : 'text-cyan-900 dark:text-cyan-200'
                          }`}
                        >
                          پرونده مجزا برای هر دندان
                        </button>
                      </div>

                      <div className="rounded-2xl bg-cyan-50/50 dark:bg-cyan-950/30 border border-cyan-200/70 dark:border-cyan-800 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-cyan-950 dark:text-cyan-200">
                            تنظیم اختصاصی هر ایمپلنت همزمان ({toPersianDigits(impExtraUnits.length)} دندان اضافه)
                          </span>
                          <span className="text-[11px] font-bold text-cyan-700 dark:text-cyan-400">
                            برند، سایز، قیمت دستی و بارکد جداگانه
                          </span>
                        </div>
                        <div className="space-y-2">
                          {impExtraUnits.map((unit) => (
                            <div
                              key={unit.id}
                              className="rounded-xl bg-white dark:bg-slate-800/80 border border-cyan-200/80 dark:border-cyan-800/70 p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <PalmerBadge code={unit.toothPalmer} accentHex="#06B6D4" size="xs" />
                                  {unit.fixtureBarcode && (
                                    <span
                                      dir="ltr"
                                      className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded-md truncate max-w-[130px]"
                                    >
                                      {unit.fixtureBarcode}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setImpScannerTarget(`extra:${unit.id}`)}
                                    className="px-2 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                                  >
                                    <Camera className="w-3 h-3" aria-hidden="true" />
                                    <span>اسکن بارکد</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setImpExtraUnits((prev) => prev.filter((x) => x.id !== unit.id))
                                    }
                                    className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                    aria-label="حذف دندان"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="text"
                                  value={unit.brand}
                                  onChange={(e) =>
                                    setImpExtraUnits((prev) =>
                                      prev.map((x) =>
                                        x.id === unit.id ? { ...x, brand: e.target.value } : x
                                      )
                                    )
                                  }
                                  placeholder="برند ایمپلنت"
                                  className="rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                                />
                                <input
                                  type="text"
                                  value={unit.implantSize || ''}
                                  onChange={(e) =>
                                    setImpExtraUnits((prev) =>
                                      prev.map((x) =>
                                        x.id === unit.id ? { ...x, implantSize: e.target.value } : x
                                      )
                                    )
                                  }
                                  placeholder="سایز (4.0×10mm)"
                                  className="rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                                />
                              </div>
                              <TomanAmountInput
                                value={unit.surgeryFee ?? impCost}
                                onChange={(val) =>
                                  setImpExtraUnits((prev) =>
                                    prev.map((x) =>
                                      x.id === unit.id ? { ...x, surgeryFee: val } : x
                                    )
                                  )
                                }
                                label={`تعرفه دستی دندان ${unit.toothPalmer}`}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  <DoctorLockField
                    mode="id"
                    value={impDoctorId}
                    onChange={setImpDoctorId}
                    doctors={doctors}
                    label="جراح کاشت فیکسچر"
                    required
                    compact
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      برند ایمپلنت <span className="text-rose-500 font-black">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      value={impBrand}
                      onChange={(e) => setImpBrand(e.target.value)}
                      placeholder="برند ایمپلنت (مثلاً Biotem / AnyOne)"
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 border border-transparent text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">سایز</span>
                    <input
                      type="text"
                      value={impSize}
                      onChange={(e) => setImpSize(e.target.value)}
                      placeholder="سایز (4.0×10mm)"
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    value={impBarcode}
                    onChange={(e) => setImpBarcode(e.target.value)}
                    placeholder="بارکد EAN/GS1"
                    className="rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-[11px] font-mono font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={impRefCode}
                    onChange={(e) => setImpRefCode(e.target.value)}
                    placeholder="REF"
                    className="rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-[11px] font-mono font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={impLotNumber}
                    onChange={(e) => setImpLotNumber(e.target.value)}
                    placeholder="LOT"
                    className="rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-[11px] font-mono font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TomanAmountInput
                    value={impCost}
                    onChange={setImpCost}
                    placeholder="تعرفه بیمار فیکسچر"
                    label="تعرفه جراحی فیکسچر (بیمار)"
                    showReadableHint
                  />
                  <TomanAmountInput
                    value={impFixtureOwnerCost}
                    onChange={setImpFixtureOwnerCost}
                    placeholder="هزینه خرید فیکسچر"
                    label="هزینه خرید فیکسچر (فقط با مطب)"
                    showReadableHint
                  />
                </div>

                {/* تیک‌دار جراحی‌های مکمل با قیمت دستی و انتخاب پزشک مجزا */}
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                      امکانات و جراحی‌های مکمل (با تیک فعال کنید، قیمت و پزشک مجزا وارد کنید)
                    </span>
                    <span className="text-[11px] font-extrabold text-cyan-700 dark:text-cyan-400">فقط فیکسچر با مطب است</span>
                  </div>
                  <div className="space-y-1.5">
                    {IMPLANT_ADJUNCT_PRESETS.map((preset) => {
                      const activeItem = impAdjunctItems.find((it) => it.id === `adj-${preset.id}`);
                      const isChecked = Boolean(activeItem);
                      return (
                        <div
                          key={preset.id}
                          className={`rounded-xl border p-2 transition ${
                            isChecked
                              ? 'bg-cyan-50/70 dark:bg-cyan-950/40 border-cyan-300 dark:border-cyan-700'
                              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700/80'
                          }`}
                        >
                          <label className="flex items-center justify-between gap-2 cursor-pointer">
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  const surgeon = doctors.find((d) => d.id === impDoctorId) || doctors[0];
                                  if (e.target.checked) {
                                    setImpAdjunctItems((prev) => [
                                      ...prev,
                                      {
                                        id: `adj-${preset.id}`,
                                        category: preset.category,
                                        title: preset.title,
                                        doctorName: surgeon?.name || 'دکتر مهدی امیری',
                                        patientFee: preset.defaultPatientFee,
                                        materialOwnerCost: 0,
                                        dateKey: impSurgeryDate,
                                        done: true,
                                      },
                                    ]);
                                  } else {
                                    setImpAdjunctItems((prev) =>
                                      prev.filter((it) => it.id !== `adj-${preset.id}`)
                                    );
                                  }
                                }}
                                className="w-4 h-4 rounded accent-cyan-600 shrink-0"
                              />
                              <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                                {preset.shortTitle}
                              </span>
                            </div>
                            <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {formatToman(activeItem ? activeItem.patientFee : preset.defaultPatientFee)}
                            </span>
                          </label>
                          {isChecked && activeItem && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2 pt-2 border-t border-cyan-200/70 dark:border-cyan-800">
                              <TomanAmountInput
                                value={activeItem.patientFee}
                                onChange={(val) =>
                                  setImpAdjunctItems((prev) =>
                                    prev.map((it) =>
                                      it.id === activeItem.id ? { ...it, patientFee: val } : it
                                    )
                                  )
                                }
                                label="مبلغ بیمار (دستی)"
                              />
                              <div>
                                <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                  پزشک انجام‌دهنده این مرحله
                                </span>
                                <RadioSelectField
                                  title="پزشک انجام‌دهنده این مرحله"
                                  value={activeItem.doctorName}
                                  accentHex="#06B6D4"
                                  stackLevel={2}
                                  className="w-full rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                                  options={doctors.map((d) => ({
                                    value: d.name,
                                    label: d.name,
                                  }))}
                                  onChange={(val) =>
                                    setImpAdjunctItems((prev) =>
                                      prev.map((it) =>
                                        it.id === activeItem.id
                                          ? { ...it, doctorName: val }
                                          : it
                                      )
                                    )
                                  }
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker
                    modal
                    value={impSurgeryDate}
                    onChange={(d) => {
                      setImpSurgeryDate(d);
                      setImpHealingDate(addDaysToJalaliKey(d, 75));
                      setImpImpressionDate(addDaysToJalaliKey(d, 90));
                      setImpLabOrderDate(addDaysToJalaliKey(d, 95));
                      setImpDeliveryDate(addDaysToJalaliKey(d, 105));
                    }}
                    label="تاریخ جراحی"
                  />
                  <JalaliDatePicker modal value={impHealingDate} onChange={setImpHealingDate} label="تاریخ هیلینگ" />
                  <JalaliDatePicker modal value={impImpressionDate} onChange={setImpImpressionDate} label="تاریخ قالب‌گیری" />
                  <JalaliDatePicker modal value={impLabOrderDate} onChange={setImpLabOrderDate} label="سفارش لابراتوار" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker modal value={impDeliveryDate} onChange={setImpDeliveryDate} label="موعد تحویل روکش" />
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">یادآوری مراحل</span>
                    <RadioSelectField
                      title="یادآوری مراحل ایمپلنت"
                      value={String(impReminderDays)}
                      accentHex="#06B6D4"
                      stackLevel={2}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      options={[1, 3, 5, 7].map((d) => ({
                        value: String(d),
                        label: `${toPersianDigits(d)} روز قبل`,
                      }))}
                      onChange={(val) => setImpReminderDays(Number(val))}
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={impNotes}
                  onChange={(e) => setImpNotes(e.target.value)}
                  placeholder="یادداشت جراحی / پودر استخوان / نوع اباتمنت..."
                  className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                />
                {(!impTooth.trim() || !impBrand.trim() || !impDoctorId) && (
                  <p role="status" className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-1">
                    برای ثبت ایمپلنت تکمیل کنید:{' '}
                    {[
                      !impTooth.trim() ? 'شماره دندان' : null,
                      !impBrand.trim() ? 'برند ایمپلنت' : null,
                      !impDoctorId ? 'پزشک جراح' : null,
                    ]
                      .filter(Boolean)
                      .join('، ')}
                  </p>
                )}
                <button
                  type="button"
                  disabled={!impTooth.trim() || !impBrand.trim() || !impDoctorId}
                  onClick={async () => {
                    const surgeon = doctors.find((d) => d.id === impDoctorId);
                    if (!impTooth.trim() || !impBrand.trim() || !surgeon) return;
                    const surgeonName = surgeon.name;
                    const unitCount = 1 + impExtraUnits.length;
                    const hasBarcode = Boolean(impBarcode.trim());
                    const matchedInv = hasBarcode
                      ? inventory.find(
                          (inv) =>
                            inv.barcode &&
                            inv.barcode.replace(/\s+/g, '') === impBarcode.replace(/\s+/g, '')
                        ) ||
                        inventory.find(
                          (inv) =>
                            inv.brand &&
                            inv.brand.toLowerCase().includes(impBrand.trim().toLowerCase())
                        )
                      : undefined;
                    const matchedInvId =
                      matchedInv && matchedInv.quantity > 0 ? matchedInv.id : undefined;

                    const allUnitsSpec: Array<{
                      toothPalmer: string;
                      brand: string;
                      implantSize: string;
                      fixtureBarcode?: string;
                      fixtureRefCode?: string;
                      fixtureLotNumber?: string;
                      fixtureCost: number;
                      surgeryFee: number;
                    }> = [
                      {
                        toothPalmer: impTooth.trim(),
                        brand: impBrand.trim(),
                        implantSize: impSize.trim(),
                        fixtureBarcode: impBarcode.trim() || undefined,
                        fixtureRefCode: impRefCode.trim() || undefined,
                        fixtureLotNumber: impLotNumber.trim() || undefined,
                        fixtureCost: impFixtureOwnerCost,
                        surgeryFee: impCost,
                      },
                      ...impExtraUnits.map((u) => ({
                        toothPalmer: u.toothPalmer,
                        brand: (u.brand || impBrand).trim(),
                        implantSize: (u.implantSize ?? impSize).trim(),
                        fixtureBarcode: u.fixtureBarcode || undefined,
                        fixtureRefCode: u.fixtureRefCode || undefined,
                        fixtureLotNumber: u.fixtureLotNumber || undefined,
                        fixtureCost: u.fixtureOwnerCost ?? impFixtureOwnerCost,
                        surgeryFee: u.surgeryFee ?? impCost,
                      })),
                    ];

                    if (impMultiMode === 'separate' && unitCount > 1) {
                      for (let i = 0; i < allUnitsSpec.length; i += 1) {
                        const spec = allUnitsSpec[i];
                        const unitHasBarcode = Boolean(spec.fixtureBarcode);
                        const fixtureRow: ImplantSurgeryItem = {
                          id: `fix-${Date.now()}-${i}`,
                          category: 'fixture_surgery',
                          title: `جراحی کاشت فیکسچر ${spec.brand}${spec.implantSize ? ` (${spec.implantSize})` : ''}`,
                          doctorName: surgeonName,
                          patientFee: spec.surgeryFee,
                          materialOwnerCost: spec.fixtureCost,
                          dateKey: impSurgeryDate,
                          done: true,
                        };
                        // Attach shared adjuncts strictly to the first tooth to prevent double billing
                        const unitItems = i === 0 ? [fixtureRow, ...impAdjunctItems] : [fixtureRow];
                        const unitTotal = unitItems.reduce((s, r) => s + (r.patientFee || 0), 0);
                        await upsertImplant(
                          {
                            patientId: patient.id,
                            patientName: patient.fullName,
                            toothPalmer: spec.toothPalmer,
                            doctorName: surgeonName,
                            brand: spec.brand,
                            implantSize: spec.implantSize,
                            fixtureBarcode: spec.fixtureBarcode,
                            fixtureRefCode: spec.fixtureRefCode,
                            fixtureLotNumber: spec.fixtureLotNumber,
                            barcodeCheckedOut: unitHasBarcode,
                            barcodeCheckedOutAt: unitHasBarcode ? today : undefined,
                            barcodeCheckedOutBy: unitHasBarcode ? activeStaff.name : undefined,
                            linkedInventoryId: i === 0 ? matchedInvId : undefined,
                            fixtureCost: spec.fixtureCost,
                            surgeryItems: unitItems,
                            surgeryDateKey: impSurgeryDate,
                            sutureRemovalDateKey: addDaysToJalaliKey(impSurgeryDate, 8),
                            healingDateKey: impHealingDate,
                            impressionDateKey: impImpressionDate,
                            labOrderDateKey: impLabOrderDate,
                            deliveryDateKey: impDeliveryDate,
                            totalCost: unitTotal,
                            paidAmount: 0,
                            stage: 'surgery',
                            reminderDaysBefore: impReminderDays,
                            notes: impNotes.trim(),
                          },
                          { skipConfirmation: i > 0 }
                        );
                      }
                    } else {
                      const fixtureRows: ImplantSurgeryItem[] = allUnitsSpec.map((spec, idx) => ({
                        id: `fix-${Date.now()}-${idx}`,
                        category: 'fixture_surgery',
                        title: `کاشت فیکسچر ${spec.brand} (${spec.toothPalmer})${spec.implantSize ? ` · ${spec.implantSize}` : ''}`,
                        doctorName: surgeonName,
                        patientFee: spec.surgeryFee,
                        materialOwnerCost: spec.fixtureCost,
                        dateKey: impSurgeryDate,
                        done: true,
                      }));
                      const allItems = [...fixtureRows, ...impAdjunctItems];
                      const combinedTotalCost = allItems.reduce((s, r) => s + (r.patientFee || 0), 0);
                      const combinedFixtureCost = allUnitsSpec.reduce((s, u) => s + (u.fixtureCost || 0), 0);
                      await upsertImplant({
                        patientId: patient.id,
                        patientName: patient.fullName,
                        toothPalmer: impTooth.trim(),
                        extraUnits: impExtraUnits.length > 0 ? impExtraUnits : undefined,
                        doctorName: surgeonName,
                        brand: impBrand.trim(),
                        implantSize: impSize.trim(),
                        fixtureBarcode: impBarcode.trim() || undefined,
                        fixtureRefCode: impRefCode.trim() || undefined,
                        fixtureLotNumber: impLotNumber.trim() || undefined,
                        barcodeCheckedOut: hasBarcode,
                        barcodeCheckedOutAt: hasBarcode ? today : undefined,
                        barcodeCheckedOutBy: hasBarcode ? activeStaff.name : undefined,
                        linkedInventoryId: matchedInvId,
                        fixtureCost: combinedFixtureCost,
                        surgeryItems: allItems,
                        surgeryDateKey: impSurgeryDate,
                        sutureRemovalDateKey: addDaysToJalaliKey(impSurgeryDate, 8),
                        healingDateKey: impHealingDate,
                        impressionDateKey: impImpressionDate,
                        labOrderDateKey: impLabOrderDate,
                        deliveryDateKey: impDeliveryDate,
                        totalCost: combinedTotalCost,
                        paidAmount: 0,
                        stage: 'surgery',
                        reminderDaysBefore: impReminderDays,
                        notes: impNotes.trim(),
                      });
                    }
                    // Deduct fixtures from inventory strictly AFTER save succeeds
                    if (matchedInv && matchedInv.quantity > 0) {
                      try {
                        await upsertInventory(
                          {
                            ...matchedInv,
                            quantity: Math.max(0, matchedInv.quantity - unitCount),
                            barcode: matchedInv.barcode || impBarcode.trim(),
                            refCode: matchedInv.refCode || impRefCode.trim(),
                            lotNumber: matchedInv.lotNumber || impLotNumber.trim(),
                          },
                          { skipConfirmation: true }
                        );
                      } catch {
                        // non-blocking inventory sync
                      }
                    }
                    setShowAddImp(false);
                    setImpTooth('');
                    setImpExtraUnits([]);
                    setImpBrand('');
                    setImpSize('');
                    setImpBarcode('');
                    setImpRefCode('');
                    setImpLotNumber('');
                    setImpCost(0);
                    setImpFixtureOwnerCost(0);
                    setImpNotes('');
                    setImpAdjunctItems([]);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                >
                  {impExtraUnits.length > 0
                    ? `ثبت همزمان ${toPersianDigits(impExtraUnits.length + 1)} ایمپلنت و یادآور مراحل`
                    : 'ثبت ایمپلنت و یادآور مراحل'}
                </button>
              </div>
            )}

            {pImplants.length === 0 ? (
              <EmptyState
                compact
                icon={<Stethoscope className="w-5 h-5" aria-hidden="true" />}
                title="ایمپلنتی ثبت نشده است"
                description="برای ثبت پرونده کاشت ایمپلنت، بارکد فیکسچر و جراحی‌های مکمل از دکمه + بالا استفاده کنید."
              />
            ) : (
              pImplants.map((im) => {
                const idx = Math.max(
                  0,
                  IMPLANT_7_STAGES.findIndex((s) => s.id === im.stage)
                );
                const nextStage = IMPLANT_7_STAGES[idx + 1];
                const itemsSum = (im.surgeryItems || []).reduce(
                  (s, r) => s + Math.max(0, Number(r.patientFee || 0)),
                  0
                );
                const totalFee = Math.max(im.totalCost || 0, itemsSum);
                const paidAmt = Math.max(0, Number(im.paidAmount || 0));
                const remainAmt = Math.max(0, totalFee - paidAmt);
                const allImplantTeeth = [
                  im.toothPalmer,
                  ...(im.extraUnits || []).map((u) => u.toothPalmer),
                ]
                  .filter(Boolean)
                  .join('، ');
                const unitCount = 1 + (im.extraUnits?.length || 0);
                return (
                  <MinaCard
                    key={im.id}
                    moduleId="dossier_implant"
                    patientId={patient.id}
                    patientName={patient.fullName}
                    patientPhone={patient.phone}
                    fileNumber={patient.fileNumber}
                    recordTitle={
                      unitCount > 1
                        ? `${im.brand} (${toPersianDigits(unitCount)} واحد همزمان)`
                        : `${im.brand}${im.implantSize ? ` (${im.implantSize})` : ''}`
                    }
                    toothPalmer={allImplantTeeth}
                    statusLabel={IMPLANT_7_STAGES[idx]?.label || 'ایمپلنت'}
                    statusTone={im.stage === 'delivered' ? 'success' : im.stage === 'planned' ? 'warning' : 'info'}
                    doctorName={im.doctorName}
                    dateLabel="تاریخ جراحی"
                    dateText={formatJalaliDisplay(im.surgeryDateKey)}
                    amountLabel="مبلغ / پرداختی"
                    amountText={
                      paidAmt > 0 ? `${formatToman(paidAmt)} / ${formatToman(totalFee)}` : formatToman(totalFee)
                    }
                    amountTone="neutral"
                    balanceLabel="مانده پرونده"
                    balanceText={remainAmt > 0 ? formatToman(remainAmt) : 'تسویه'}
                    balanceTone={remainAmt > 0 ? 'danger' : 'success'}
                    accentHex="#06B6D4"
                    collapsible
                    footerActions={
                      <div className="w-full flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setImpScannerTarget(im.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 hover:bg-cyan-100 dark:hover:bg-cyan-900/70 text-cyan-800 dark:text-cyan-200 text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                          >
                            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{im.barcodeCheckedOut ? 'بارکد مجدد' : 'اسکن بارکد خروجی'}</span>
                          </button>
                          {nextStage && (
                            <button
                              type="button"
                              onClick={() => void upsertImplant({ ...im, stage: nextStage.id })}
                              className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                            >
                              مرحله بعد: {nextStage.label}
                            </button>
                          )}
                        </div>
                        {isAdminUser && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setAdminEditTarget({ type: 'implant', record: im })}
                              className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                              title="ویرایش کامل مدیر"
                              aria-label="ویرایش مدیر"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteImplant(im.id)}
                              className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                              title="حذف (قفل رمز مدیر)"
                              aria-label="حذف پرونده ایمپلنت"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    }
                  >
                    <div className="space-y-2.5">
                      {/* Fixed, orderly, color-coded implant timeline dates */}
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                        <div className="rounded-xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800 px-2.5 py-1.5 flex items-center justify-between gap-1">
                          <span className="font-bold text-blue-700 dark:text-blue-300">جراحی</span>
                          <span className="font-black text-blue-950 dark:text-blue-100">{formatJalaliDisplay(im.surgeryDateKey)}</span>
                        </div>
                        <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 px-2.5 py-1.5 flex items-center justify-between gap-1">
                          <span className="font-bold text-amber-700 dark:text-amber-300">هیلینگ</span>
                          <span className="font-black text-amber-950 dark:text-amber-100">{formatJalaliDisplay(im.healingDateKey)}</span>
                        </div>
                        <div className="rounded-xl bg-violet-50/90 dark:bg-violet-950/50 border border-violet-200/80 dark:border-violet-800 px-2.5 py-1.5 flex items-center justify-between gap-1">
                          <span className="font-bold text-violet-700 dark:text-violet-300">قالب‌گیری</span>
                          <span className="font-black text-violet-950 dark:text-violet-100">{formatJalaliDisplay(im.impressionDateKey)}</span>
                        </div>
                        <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800 px-2.5 py-1.5 flex items-center justify-between gap-1">
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">تحویل روکش</span>
                          <span className="font-black text-emerald-950 dark:text-emerald-100">{formatJalaliDisplay(im.deliveryDateKey)}</span>
                        </div>
                      </div>

                      {im.fixtureBarcode && (
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            dir="ltr"
                            className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-mono font-bold inline-flex items-center gap-1"
                          >
                            <Barcode className="w-3 h-3 text-cyan-400" aria-hidden="true" />
                            {im.fixtureBarcode}
                          </span>
                          {im.barcodeCheckedOut && (
                            <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                              خروجی انبار ثبت شد ✓
                            </span>
                          )}
                        </div>
                      )}
                      {im.extraUnits && im.extraUnits.length > 0 && (
                        <div className="rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800 p-2 space-y-1.5">
                          <span className="text-[11px] font-black text-indigo-900 dark:text-indigo-200 block">
                            فیکسچرهای همزمان در این پرونده:
                          </span>
                          {im.extraUnits.map((ex) => (
                            <div
                              key={ex.id}
                              className="rounded-lg bg-white dark:bg-slate-800/80 border border-indigo-100 dark:border-indigo-800/70 px-2 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <PalmerBadge code={ex.toothPalmer} accentHex="#4F46E5" size="xs" />
                                <div className="min-w-0">
                                  <span className="block font-black text-slate-900 dark:text-slate-100 truncate">
                                    {ex.brand}
                                    {ex.implantSize ? ` (${ex.implantSize})` : ''}
                                  </span>
                                  {(ex.doctorName || ex.surgeryDateKey) && (
                                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                                      {[ex.doctorName, ex.surgeryDateKey ? formatJalaliDisplay(ex.surgeryDateKey) : '']
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {ex.fixtureBarcode && (
                                <span dir="ltr" className="font-mono text-[11px] text-indigo-900 dark:text-indigo-200 shrink-0">
                                  {ex.fixtureBarcode}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {im.surgeryItems && im.surgeryItems.length > 0 && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-black text-slate-500 dark:text-slate-400">
                            <span>ریز مراحل (کارکرد پزشک فقط از کار انجام‌شده)</span>
                            <span className="text-cyan-700 dark:text-cyan-400">فقط فیکسچر با مطب</span>
                          </div>
                          {im.surgeryItems.map((sItem) => {
                            const isDone = sItem.done !== false;
                            return (
                              <div
                                key={sItem.id}
                                className="flex items-center justify-between gap-2 text-[11px] font-bold bg-white dark:bg-slate-900 rounded-lg px-2 py-1 border border-slate-100 dark:border-slate-700/80"
                              >
                                <div className="min-w-0 truncate">
                                  <span className="font-black text-slate-800 dark:text-slate-100">{sItem.title}</span>
                                  <span className="text-slate-500 dark:text-slate-400"> · {sItem.doctorName}</span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="tabular-nums font-black text-slate-700 dark:text-slate-200">
                                    {formatToman(sItem.patientFee)}
                                  </span>
                                  <button
                                    type="button"
                                    aria-pressed={isDone}
                                    onClick={() => {
                                      const nextItems = (im.surgeryItems || []).map((it) =>
                                        it.id === sItem.id ? { ...it, done: !(it.done !== false) } : it
                                      );
                                      void upsertImplant({ ...im, surgeryItems: nextItems });
                                    }}
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                                      isDone
                                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                                    }`}
                                  >
                                    {isDone ? 'انجام شد ✓' : 'در انتظار'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] tabular-nums">
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5">
                          <span className="block text-slate-400 dark:text-slate-500 font-bold">جراحی</span>
                          <span className="font-black text-slate-800 dark:text-slate-100">{formatJalaliDisplay(im.surgeryDateKey)}</span>
                        </div>
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5">
                          <span className="block text-slate-400 dark:text-slate-500 font-bold">هیلینگ</span>
                          <span className="font-black text-slate-800 dark:text-slate-100">{formatJalaliDisplay(im.healingDateKey)}</span>
                        </div>
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5">
                          <span className="block text-slate-400 dark:text-slate-500 font-bold">قالب‌گیری</span>
                          <span className="font-black text-slate-800 dark:text-slate-100">{formatJalaliDisplay(im.impressionDateKey)}</span>
                        </div>
                        <div className="rounded-xl bg-cyan-50 dark:bg-cyan-950/50 px-2 py-1.5">
                          <span className="block text-cyan-700 dark:text-cyan-300 font-bold">تحویل</span>
                          <span className="font-black text-cyan-900 dark:text-cyan-100">{formatJalaliDisplay(im.deliveryDateKey)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {IMPLANT_7_STAGES.map((st, sIdx) => (
                          <div key={st.id} className="flex-1 flex flex-col items-center gap-1">
                            <div
                              className={`h-2 w-full rounded-full ${
                                sIdx <= idx ? 'bg-cyan-500' : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                      {im.notes && <p className="text-[11px] text-slate-600 dark:text-slate-300">{im.notes}</p>}
                    </div>
                  </MinaCard>
                );
              })
            )}
          </div>
        )}

        {/* TAB 12: پیامک‌ها */}
        {activeTab === 'messages' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquareText className="w-4.5 h-4.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">تاریخچه پیامک‌های بیمار</span>
                <Badge tone="warning">{toPersianDigits(pMessages.length)}</Badge>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSmsTarget({
                    patientId: patient.id,
                    patientName: patient.fullName,
                    patientPhone: patient.phone,
                    fileNumber: patient.fileNumber,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                ارسال پیامک
              </button>
            </div>

            {pMessages.length === 0 ? (
              <EmptyState
                compact
                icon={<MessageSquareText className="w-5 h-5" aria-hidden="true" />}
                title="پیامکی برای این بیمار ثبت نشده است"
                description="برای ارسال پیامک یادآوری نوبت، پیگیری درمان یا صورتحساب دکمه ارسال پیامک بالا را بزنید."
              />
            ) : (
              pMessages.map((m) => (
                <MinaCard
                  key={m.id}
                  moduleId="dossier_messages"
                  patientId={patient.id}
                  patientName={patient.fullName}
                  patientPhone={patient.phone}
                  fileNumber={patient.fileNumber}
                  recordTitle={m.title}
                  statusLabel={
                    m.status === 'sent'
                      ? 'ارسال‌شده'
                      : m.status === 'scheduled'
                      ? 'زمان‌بندی'
                      : 'پیش‌نویس'
                  }
                  statusTone={m.status === 'sent' ? 'success' : m.status === 'scheduled' ? 'warning' : 'neutral'}
                  doctorName={activeStaff.name}
                  dateLabel="تاریخ ارسال"
                  dateText={`${formatJalaliDisplay(m.sentDateKey)}${m.sentTime ? ` · ${toPersianDigits(m.sentTime)}` : ''}`}
                  amountLabel="کانال"
                  amountText="پیامک کلینیک"
                  amountTone="neutral"
                  balanceLabel="وضعیت"
                  balanceText={m.status === 'sent' ? 'تحویل‌شده' : 'صف ارسال'}
                  balanceTone={m.status === 'sent' ? 'success' : 'warning'}
                  accentHex="#F97316"
                  collapsible
                  footerActions={
                    isAdminUser ? (
                      <div className="w-full flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => setAdminEditTarget({ type: 'message', record: m })}
                          className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>ویرایش مدیر</span>
                        </button>
                      </div>
                    ) : undefined
                  }
                >
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{m.body}</p>
                </MinaCard>
              ))
            )}
          </div>
        )}

        {/* TAB 13: یادآوری */}
        {activeTab === 'reminders' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">یادآوری‌ها</span>
                <Badge tone="danger">{toPersianDigits(pCustomRems.length + pAutoRems.length)}</Badge>
              </div>
              <button
                type="button"
                aria-expanded={showAddRem}
                onClick={() => setShowAddRem((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                aria-label="یادآوری جدید"
              >
                <Plus className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            {showAddRem && (
              <div className="rounded-[22px] bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-sm">
                <div>
                  <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    عنوان یادآوری <span className="text-rose-500 font-black">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={remTitle}
                    onChange={(e) => setRemTitle(e.target.value)}
                    placeholder="عنوان یادآوری *"
                    className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 border border-transparent text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker
                    modal
                    disablePast
                    value={remDate}
                    onChange={setRemDate}
                    label="تاریخ یادآوری"
                    required
                    onAfterSelect={() => {
                      advanceToNextRequiredStep(
                        [
                          { id: 'date', isFilled: true },
                          {
                            id: 'time',
                            isFilled: Boolean(remTime),
                            onActivate: () => setRemTimeModalOpen(true),
                          },
                        ],
                        'date',
                        160
                      );
                    }}
                  />
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">ساعت</span>
                    <button
                      type="button"
                      onClick={() => setRemTimeModalOpen(true)}
                      className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 px-3 py-2.5 text-xs font-black text-slate-800 dark:text-slate-100 flex items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      <span className="tabular-nums">{formatPersianTime12(remTime)}</span>
                      <Clock className="w-4 h-4 text-rose-500" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <RadioSelectField
                  title="اولویت یادآوری"
                  value={remPriority}
                  accentHex="#E11D48"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'high', label: 'فوری' },
                    { value: 'medium', label: 'متوسط' },
                    { value: 'low', label: 'عادی' },
                  ]}
                  onChange={(val) => setRemPriority(val as 'high' | 'medium' | 'low')}
                />
                <input
                  type="text"
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  placeholder="شرح..."
                  className="w-full rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!remTitle.trim()) return;
                    await upsertCustomReminder({
                      title: remTitle.trim(),
                      notes: remNotes.trim(),
                      patientId: patient.id,
                      patientName: patient.fullName,
                      dueDateKey: remDate,
                      time: remTime,
                      category: 'appointment',
                      priority: remPriority,
                      done: false,
                    });
                    setShowAddRem(false);
                    setRemTitle('');
                    setRemNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  ذخیره
                </button>
              </div>
            )}

            {pCustomRems.map((cr) => {
              const priLabel =
                cr.priority === 'high' ? 'فوری' : cr.priority === 'low' ? 'عادی' : 'متوسط';
              return (
                <MinaCard
                  key={cr.id}
                  moduleId="dossier_reminders"
                  patientId={patient.id}
                  patientName={patient.fullName}
                  patientPhone={patient.phone}
                  fileNumber={patient.fileNumber}
                  recordTitle={cr.title}
                  statusLabel={cr.done ? 'انجام شد' : priLabel}
                  statusTone={cr.done ? 'success' : cr.priority === 'high' ? 'danger' : 'warning'}
                  doctorName={activeStaff.name}
                  dateLabel="موعد یادآوری"
                  dateText={`${formatJalaliDisplay(cr.dueDateKey)}${cr.time ? ` · ${formatPersianTime12(cr.time)}` : ''}`}
                  amountLabel="اولویت"
                  amountText={priLabel}
                  amountTone="neutral"
                  balanceLabel="وضعیت"
                  balanceText={cr.done ? 'تکمیل‌شده' : 'در انتظار'}
                  balanceTone={cr.done ? 'success' : 'warning'}
                  accentHex="#E11D48"
                  collapsible
                  footerActions={
                    <div className="w-full flex items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-pressed={cr.done}
                        onClick={() => void toggleCustomReminderDone(cr.id)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-200 text-[11px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        {cr.done ? 'انجام شد ✓' : 'علامت انجام'}
                      </button>
                      {isAdminUser && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setAdminEditTarget({ type: 'reminder', record: cr })}
                            className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            title="ویرایش کامل مدیر"
                            aria-label="ویرایش مدیر"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteCustomReminder(cr.id)}
                            className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                            title="حذف (قفل رمز مدیر)"
                            aria-label="حذف یادآوری"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  }
                >
                  {cr.notes && <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{cr.notes}</p>}
                </MinaCard>
              );
            })}

            {pAutoRems.map((n) => (
              <MinaCard
                key={n.id}
                moduleId="dossier_reminders"
                patientId={patient.id}
                patientName={patient.fullName}
                patientPhone={patient.phone}
                fileNumber={patient.fileNumber}
                recordTitle={n.title}
                statusLabel={
                  n.daysLeft < 0
                    ? `${toPersianDigits(Math.abs(n.daysLeft))} روز گذشته`
                    : n.daysLeft === 0
                    ? 'امروز'
                    : `${toPersianDigits(n.daysLeft)} روز مانده`
                }
                statusTone={n.urgency === 'urgent' ? 'danger' : n.urgency === 'soon' ? 'warning' : 'info'}
                doctorName={activeStaff.name}
                dateLabel="سررسید خودکار"
                dateText={formatJalaliDisplay(n.dueDateKey)}
                amountLabel="بخش"
                amountText={n.subtitle || 'یادآور هوشمند'}
                amountTone="neutral"
                balanceLabel="فوریت"
                balanceText={n.urgency === 'urgent' ? 'فوری' : n.urgency === 'soon' ? 'نزدیک' : 'عادی'}
                balanceTone={n.urgency === 'urgent' ? 'danger' : n.urgency === 'soon' ? 'warning' : 'info'}
                accentHex="#E11D48"
              />
            ))}

            {pCustomRems.length === 0 && pAutoRems.length === 0 && (
              <EmptyState
                compact
                icon={<Bell className="w-5 h-5" aria-hidden="true" />}
                title="یادآوری ثبت نشده است"
                description="یادآورهای خودکار مراحل ایمپلنت، اقساط، چک‌ها و یادآوری‌های دستی اینجا نمایش داده می‌شوند."
              />
            )}
          </div>
        )}
      </GlassBottomSheet>

      <IOSWheelPickerModal
        open={serviceWheelOpen}
        onClose={() => setServiceWheelOpen(false)}
        title="انتخاب خدمت درمانی"
        accentHex="#8B5CF6"
        searchable
        options={services.map((s) => ({
          value: s.id,
          label: s.title,
          subtitle: s.category,
          badge: formatToman(s.price),
          category: s.category,
        }))}
        value={trtServiceId}
        onChange={(id) => {
          setTrtServiceId(id);
          const srv = services.find((s) => s.id === id);
          if (srv) {
            setTrtTitle(srv.title);
            if (canEditLockedPrices) {
              setTrtPrice(srv.price);
              setTrtLabCost(srv.defaultLabCost);
            }
          }
          if (id) {
            advanceToNextRequiredStep(
              [
                { id: 'service', isFilled: true },
                {
                  id: 'doctor',
                  isFilled: Boolean(trtDoctorId),
                  onActivate: () => setDoctorWheelOpen(true),
                },
              ],
              'service',
              190
            );
          }
        }}
      />

      <IOSWheelPickerModal
        open={doctorWheelOpen}
        onClose={() => setDoctorWheelOpen(false)}
        title="انتخاب پزشک معالج"
        accentHex="#8B5CF6"
        options={doctors.map((d) => ({
          value: d.id,
          label: d.name,
        }))}
        value={trtDoctorId}
        onChange={setTrtDoctorId}
      />

      <ClockTimePickerModal
        open={remTimeModalOpen}
        onClose={() => setRemTimeModalOpen(false)}
        value={remTime}
        onChange={setRemTime}
      />

      {/* Post-Op Care Protocol & 24h Follow-Up Sheet */}
      {(() => {
        const activeProto = postOpModal
          ? POST_OP_PROTOCOLS.find((pr) => pr.id === postOpModal.protocolId) || POST_OP_PROTOCOLS[0]
          : null;
        return (
          <GlassBottomSheet
            open={Boolean(postOpModal && activeProto)}
            onClose={() => setPostOpModal(null)}
            title={activeProto?.title || 'پروتکل مراقبت پس از درمان'}
            subtitle={
              postOpModal
                ? `${patient.fullName} · ${postOpModal.treatment.title}${
                    postOpModal.treatment.toothPalmer
                      ? ` (${formatPalmerUnicode(postOpModal.treatment.toothPalmer)})`
                      : ''
                  }`
                : undefined
            }
            accentHex="#0D9488"
            icon={<HeartPulse className="w-5 h-5" />}
            footer={
              postOpModal && activeProto ? (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const msg = buildPostOpMessage({
                        protocol: activeProto,
                        patientName: patient.fullName,
                        toothPalmer: postOpModal.treatment.toothPalmer,
                        clinicName: reminderPrefs.letterhead?.clinicTitle || clinicName,
                        clinicPhone: reminderPrefs.letterhead?.phone,
                      });
                      setPostOpModal(null);
                      setSmsTarget({
                        patientId: patient.id,
                        patientName: patient.fullName,
                        patientPhone: patient.phone,
                        fileNumber: patient.fileNumber,
                        preferredContext: 'followup',
                        customTitle: activeProto.title,
                        customMessage: msg,
                      });
                    }}
                    className="py-2.5 rounded-2xl bg-teal-600 text-white text-xs font-black flex items-center justify-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>پیامک / واتساپ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const slip: PrintSlipData = {
                        kind: 'prescription',
                        title: activeProto.title,
                        slipNumber: `CARE-${patient.fileNumber}`,
                        dateKey: today,
                        patientName: patient.fullName,
                        patientPhone: patient.phone,
                        patientNationalId: patient.nationalId,
                        fileNumber: patient.fileNumber,
                        doctorName: postOpModal.treatment.doctorName,
                        rows: [
                          ...activeProto.instructions.map((ins, i) => ({
                            label: `توصیه ${toPersianDigits(i + 1)}`,
                            value: ins,
                          })),
                          ...activeProto.warningSigns.map((w, i) => ({
                            label: `علامت هشدار ${toPersianDigits(i + 1)}`,
                            value: w,
                            highlight: 'danger' as const,
                          })),
                        ],
                        notes:
                          'در صورت بروز هر یک از علائم هشدار بالا، لطفاً در اسرع وقت با مطب تماس حاصل فرمایید.',
                      };
                      setPostOpModal(null);
                      setPrintSlip(slip);
                    }}
                    className="py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-black flex items-center justify-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ برگه</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      triggerHaptic('success');
                      await upsertCustomReminder({
                        title: `تماس حال‌پرسی ۲۴ ساعته: ${postOpModal.treatment.title}`,
                        notes: `بیمار: ${patient.fullName} · ${activeProto.shortLabel} · پیگیری درد، خونریزی و مصرف دارو`,
                        patientId: patient.id,
                        patientName: patient.fullName,
                        dueDateKey: addDaysToJalaliKey(today, 1),
                        time: '10:00',
                        category: 'appointment',
                        priority: 'high',
                        done: false,
                      });
                      setPostOpSavedMsg('یادآور تماس حال‌پرسی برای فردا ساعت ۱۰:۰۰ ثبت شد.');
                    }}
                    className="py-2.5 rounded-2xl bg-amber-500 text-white text-xs font-black flex items-center justify-center gap-1"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>یادآور ۲۴ ساعته</span>
                  </button>
                </div>
              ) : undefined
            }
          >
            {postOpModal && activeProto && (
              <div className="space-y-3">
                {/* Unified iOS 27 Protocol Switcher Chips */}
                <IOS27ChipBar
                  size="sm"
                  layoutNamespace="post-op-protocols"
                  activeId={activeProto.id}
                  onSelect={(id) =>
                    setPostOpModal({ ...postOpModal, protocolId: id as PostOpProtocolId })
                  }
                  items={POST_OP_PROTOCOLS.map((pr, idx) => {
                    const colors = ['#0891B2', '#E11D48', '#7C3AED', '#DB2777', '#059669', '#D97706'];
                    return {
                      id: pr.id,
                      label: pr.shortLabel,
                      count: pr.instructions.length,
                      icon: <HeartPulse className="w-3.5 h-3.5" />,
                      color: colors[idx % colors.length],
                    };
                  })}
                />

                {postOpSavedMsg && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-black text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{postOpSavedMsg}</span>
                  </div>
                )}

                <div className="rounded-[20px] bg-white p-3.5 space-y-2 shadow-xs">
                  <h4 className="text-xs font-black text-teal-800">دستورالعمل‌های مراقبتی بیمار</h4>
                  <ol className="space-y-2">
                    {activeProto.instructions.map((ins, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs font-bold text-slate-800 leading-relaxed"
                      >
                        <span className="w-5 h-5 rounded-full bg-teal-50 text-teal-700 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                          {toPersianDigits(i + 1)}
                        </span>
                        <span>{ins}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="rounded-[20px] bg-rose-50 border border-rose-200 p-3.5 space-y-1.5">
                  <h4 className="text-xs font-black text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    علائم هشدار (نیاز به تماس فوری با مطب)
                  </h4>
                  <ul className="space-y-1">
                    {activeProto.warningSigns.map((w, i) => (
                      <li key={i} className="text-xs font-bold text-rose-900">
                        • {w}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </GlassBottomSheet>
        );
      })()}

      {impScannerTarget !== null && (
        <Suspense fallback={null}>
          <LiveBarcodeScannerModal
            open
            onClose={() => setImpScannerTarget(null)}
            title={
              impScannerTarget === 'form'
                ? 'اسکن زنده بارکد جعبه فیکسچر ایمپلنت'
                : 'اسکن بارکد و ثبت خروجی فیکسچر بعد از کاشت'
            }
            subtitle="اسکن بارکد جعبه یا ورود کد"
            onDetected={(res: ScannedImplantBarcodeResult) => {
              const target = impScannerTarget;
              setImpScannerTarget(null);
              if (target === 'form') {
                setImpBarcode(res.barcode);
                if (res.refCode) setImpRefCode(res.refCode);
                if (res.lotNumber) setImpLotNumber(res.lotNumber);
                if (res.brand) setImpBrand(res.brand);
                if (res.size) setImpSize(res.size);
                if (res.matchedPreset?.defaultSurgeryPatientFee) {
                  setImpCost(res.matchedPreset.defaultSurgeryPatientFee);
                }
                if (res.matchedPreset?.defaultFixtureOwnerCost) {
                  setImpFixtureOwnerCost(res.matchedPreset.defaultFixtureOwnerCost);
                }
                return;
              }
              if (target.startsWith('extra:')) {
                const unitId = target.slice('extra:'.length);
                setImpExtraUnits((prev) =>
                  prev.map((u) =>
                    u.id === unitId
                      ? {
                          ...u,
                          fixtureBarcode: res.barcode,
                          fixtureRefCode: res.refCode || u.fixtureRefCode,
                          fixtureLotNumber: res.lotNumber || u.fixtureLotNumber,
                          brand: res.brand || u.brand,
                          implantSize: res.size || u.implantSize,
                          fixtureOwnerCost:
                            res.matchedPreset?.defaultFixtureOwnerCost ?? u.fixtureOwnerCost,
                          surgeryFee:
                            res.matchedPreset?.defaultSurgeryPatientFee ?? u.surgeryFee,
                        }
                      : u
                  )
                );
                return;
              }
              const targetImp = pImplants.find((x) => x.id === target);
              if (targetImp) {
                const matchedInv =
                  inventory.find(
                    (inv) =>
                      inv.barcode &&
                      inv.barcode.replace(/\s+/g, '') === res.barcode.replace(/\s+/g, '')
                  ) ||
                  inventory.find(
                    (inv) =>
                      inv.brand &&
                      inv.brand
                        .toLowerCase()
                        .includes((res.brand || targetImp.brand || '').toLowerCase())
                  );
                void (async () => {
                  await upsertImplant({
                    ...targetImp,
                    fixtureBarcode: res.barcode,
                    fixtureRefCode: res.refCode || targetImp.fixtureRefCode,
                    fixtureLotNumber: res.lotNumber || targetImp.fixtureLotNumber,
                    brand: res.brand || targetImp.brand,
                    implantSize: res.size || targetImp.implantSize,
                    barcodeCheckedOut: true,
                    barcodeCheckedOutAt: `${today} ${new Date().toTimeString().slice(0, 5)}`,
                    barcodeCheckedOutBy: activeStaff.name,
                    linkedInventoryId: matchedInv?.id || targetImp.linkedInventoryId,
                  });
                  if (!targetImp.barcodeCheckedOut && matchedInv && matchedInv.quantity > 0) {
                    await upsertInventory(
                      {
                        ...matchedInv,
                        quantity: Math.max(0, matchedInv.quantity - 1),
                        barcode: matchedInv.barcode || res.barcode,
                        refCode: matchedInv.refCode || res.refCode,
                        lotNumber: matchedInv.lotNumber || res.lotNumber,
                      },
                      { skipConfirmation: true }
                    );
                  }
                })();
              }
            }}
          />
        </Suspense>
      )}

      <FullMouthVisitPlannerSheet
        open={visitPlannerOpen}
        onClose={() => setVisitPlannerOpen(false)}
        initialPatient={patient}
        stackLevel={1}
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
          onClose();
          onNavigate?.('implant');
        }}
      />

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <AdminRecordEditSheet
        target={adminEditTarget}
        onClose={() => setAdminEditTarget(null)}
        stackLevel={2}
      />
    </>
  );
};
