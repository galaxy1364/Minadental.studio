import { installmentStep } from '../domain/collection';
import { getInstallmentPaidAmount, getPlanRowRemaining } from '../domain/variableCollection';
import { resolveImplant, ImplantAllocationError } from '../domain/clinicalIdentity';
import { DirectFlow } from './DirectFlow';
import { VariableInstallmentModal } from '../components/VariableInstallmentModal';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellPlus,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  Loader2,
  Edit3,
  FileCheck2,
  Image as ImageIcon,
  Lock,
  MessageSquareText,
  Plus,
  Printer,
  QrCode,
  Repeat,
  RotateCcw,
  ScrollText,
  Send,
  Trash2,
  UserCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdvancedFinanceTab,
  FinanceAdvancedTabs,
} from '../components/FinanceAdvancedTabs';
import {
  ExtendedFinanceTab,
  FinanceExtendedTabs,
} from '../components/FinanceExtendedTabs';
import { PosTransfersTab } from '../components/PosTransfersTab';
import {
  ClinicComplianceTab,
  ReminderFollowupLogModal,
} from '../components/RemindersComplianceAndTestPanel';
import { ClinicAutoPilotPanel } from '../components/ClinicAutoPilotPanel';
import { FinanceOverviewPanel } from './finance/FinanceOverviewPanel';
import { FinanceDebtorsPanel } from './finance/FinanceDebtorsPanel';
import { DoctorSettlementPanel } from './finance/DoctorSettlementPanel';
import { RemindersListPanel } from './finance/RemindersListPanel';
import {
  RemindersArchivePanel,
  ReminderSettingsPanel,
} from './finance/RemindersArchiveAndSettingsPanel';
import { CheckLifecycleSheets } from './finance/CheckLifecycleSheets';
import { ReminderActionSheets } from './finance/ReminderActionSheets';
import { OperationTrustBadge } from '../components/common/OperationTrustBadge';
import { useOperationTrust } from '../hooks/useOperationTrust';
import { compressImageFile } from '../utils/imageCompress';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { PersianTimeSelect } from '../components/PersianTimeSelect';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { formatTreatmentInvoiceDetail } from '../utils/treatmentInvoiceDetail';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { ClinicalStepHeader } from '../components/ClinicalStepHeader';
import { WorkflowProgressionRail } from '../components/WorkflowProgressionRail';
import {
  resolveCheckLifecycleState,
  resolveInstallmentStepIndex,
} from '../config/clinicWorkflowHierarchy';
import { DoctorLockField } from '../components/DoctorLockField';
import {
  buildSmartPatientOptions,
  getRecentSmartWorks,
  getRecordColorTag,
  isDuplicateSubmission,
  RECORD_COLOR_TAGS,
  RecordColorTagId,
  recordSubmissionFingerprint,
  setRecordColorTag,
  useColorTagsVersion,
} from '../utils/smartWorkflowTracker';
import {
  getActiveClinicalContextForPatient,
  getLatestActiveClinicalContext,
} from '../utils/clinicalContextMemory';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  useSectionViewMode,
  ViewModeToggle,
} from '../components/MonthlyViewPrimitives';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { MinaCard } from '../components/UnifiedRecordCard';
import { AdminEditTarget, AdminRecordEditSheet } from '../components/AdminRecordEditSheet';
import { RadioSelectField } from '../components/RadioListPickerModal';
import { PatientFinancialHistoryDirectory } from '../components/PatientFinancialHistoryPanel';
import { useClinic } from '../context/ClinicContext';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import { MODULE_THEMES } from '../theme/moduleThemes';
import {
  ClinicExpenseCategory,
  ClinicNotification,
  CustomReminder,
  FinancialCheckStage,
  FinancialItem,
  ImplantCase,
  ModuleId,
  ReminderRecurrence,
  SayadiCheckStatus,
  ShareModel,
  Treatment,
} from '../types/clinic';
import { getSavedToothMood } from '../utils/clinicMood';
import {
  computeClinicCashflowSummary,
  computeDoctorSharesReport,
  computeRealMonthlyWeeklyStats,
  DoctorShareReportRow,
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  SAYADI_STATUS_LABELS,
} from '../utils/financeEngine';
import { buildTelHref, isValidSayadiIdFormat, normalizeSayadiId } from '../utils/iranValidation';
import {
  getNotificationPermissionState,
  isGlobalRemindersEnabled,
  requestGlobalNotificationPermission,
  sendTestGlobalNotification,
  setGlobalRemindersEnabled,
} from '../utils/globalReminders';
import {
  evaluatePatientGuaranteeCoverage,
  formatGuaranteeReturnBlockers,
  getInstallmentRemainingAmount,
  maxWorkCeilingForGuarantee,
  requiredGuaranteeForAmount,
  validateNewCommitmentAgainstGuarantee,
} from '../utils/guaranteeValidation';
import { triggerHaptic } from '../utils/haptics';
import {
  buildSmsHref,
  buildWhatsAppHref,
} from '../utils/iosCapabilities';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getJalaliMonthDays,
  getTodayJalaliKey,
  parseJalaliKey,
  formatPersianNumber,
  PERSIAN_MONTHS,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';
import { chargePosTerminalApi } from '../utils/sqlSyncClient';

interface FinanceAndRemindersModuleProps {
  mode: 'finance' | 'reminders';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
}

const FIN_KIND_LABELS: Record<FinancialItem['kind'], string> = {
  installment: 'قسط ماهانه بیمار',
  check: 'چک پاس‌شدنی',
  guarantee_check: 'چک ضمانت (۱۲۰٪)',
  promissory_note: 'سفته',
  payment: 'پرداخت بیمار',
  expense: 'هزینه مطب',
};

const FIN_STATUS_LABELS: Record<FinancialItem['status'], string> = {
  pending: 'در جریان',
  paid: 'تسویه شد',
  bounced: 'برگشتی',
  returned: 'عودت داده شد',
};

const CHECK_STAGE_LABELS: Record<FinancialCheckStage, string> = {
  before_work: 'قبل از کار',
  during_work: 'حین کار',
  on_account: 'علی‌الحساب',
  settlement: 'تسویه نهایی',
};

const SHARE_MODEL_LABELS: Record<ShareModel, string> = {
  net_half: '(کارکرد − لابراتوار) ÷ ۲',
  fixed: 'دستمزد ثابت هر درمان',
  percent: 'درصدی اختصاصی',
  owner_full: 'مدیر کل مطب',
};

const REM_CATEGORY_LABELS: Record<CustomReminder['category'], string> = {
  appointment: 'نوبت',
  check: 'چک',
  installment: 'قسط',
  lab: 'لابراتوار',
  implant: 'ایمپلنت',
  inventory: 'انبار',
};

function shortToman(val: number): string {
  return `${formatPersianNumber(val)} ت`;
}

export const FinanceAndRemindersModule: React.FC<FinanceAndRemindersModuleProps> = ({
  mode,
  onBack,
  onNavigate,
}) => {
  const {
    patients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    staff,
    activeStaff,
    reminderPrefs,
    notifications,
    customReminders,
    hiddenRemindersCount,
    dismissReminder,
    snoozeReminder,
    restoreDismissedReminders,
    upsertCustomReminder,
    deleteCustomReminder,
    toggleCustomReminderDone,
    financialsHasMore,
    loadingMoreFinancials,
    loadMoreFinancialsCloud,
    searchFinancialsCloud,
    upsertFinancial,
    deleteFinancial,
    upsertImplant,
    upsertLabOrder,
    upsertStaff,
    updateClinicCatalogs,
    getPatientDebtInfo,
    hasPermission,
    canEditLockedPrices,
    isAdminUser,
    defaultDoctorNameForStaff,
    requestTwoStepConfirmation,
    syncNow,
  } = useClinic();

  const isDoctorRole = activeStaff.role === 'doctor';
  const doctors = useMemo(
    () => staff.filter((s) => s.role === 'admin' || s.role === 'doctor'),
    [staff]
  );

  const canManageFinance = hasPermission('finance_manage');
  const canViewShares = hasPermission('doctor_shares_view');
  const [fixedFeeDrafts, setFixedFeeDrafts] = useState<Record<string, number>>({});
  const [expandedDocLabInShares, setExpandedDocLabInShares] = useState<Record<string, boolean>>({});
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();
  const todayJalali = useMemo(() => parseJalaliKey(today), [today]);

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'finance' ? 'overview' : 'all_rem'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [overviewFilter, setOverviewFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [checkStatusFilter, setCheckStatusFilter] = useState<
    'all' | 'pending' | 'cleared' | 'bounced' | 'endorsed' | 'returned'
  >('all');
  const [checkColorFilter, setCheckColorFilter] = useState<RecordColorTagId>('none');
  const colorTagsVersion = useColorTagsVersion();
  const [checkViewMode, setCheckViewMode] = useState<'monthly' | 'cards'>('monthly');
  const [overviewViewMode, setOverviewViewMode] = useSectionViewMode('fin_overview', 'monthly');
  const [remViewMode, setRemViewMode] = useSectionViewMode('reminders', 'monthly');
  const [collapsedCheckMonths, setCollapsedCheckMonths] = useState<Record<string, boolean>>({});
  const [finColorTag, setFinColorTag] = useState<RecordColorTagId>('none');
  const [expandedCheckRowId, setExpandedCheckRowId] = useState<string | null>(null);
  const [expandedDebtors, setExpandedDebtors] = useState<Record<string, boolean>>({});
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
  const finRowActionLockRef = useRef<string | null>(null);
  const guaranteeReturnLockRef = useRef(false);
  const labMonthSettleLockRef = useRef(false);
  const batchDocSettleLockRef = useRef(false);
  const [adminEditTarget, setAdminEditTarget] = useState<AdminEditTarget | null>(null);
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [globalRemOn, setGlobalRemOn] = useState<boolean>(() => isGlobalRemindersEnabled());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermissionState());

  // Jalali Period & Month selector for Doctor Performance tab
  const [perfScope, setPerfScope] = useState<'all' | 'month'>('month');
  const [perfYear, setPerfYear] = useState<number>(todayJalali.jy);
  const [perfMonth, setPerfMonth] = useState<number>(todayJalali.jm);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('all');

  // Doctor Payout Settlement Sheet State
  const [settlingDocRow, setSettlingDocRow] = useState<DoctorShareReportRow | null>(null);
  const [settleAmount, setSettleAmount] = useState<number>(0);
  const [settleMethod, setSettleMethod] = useState<'transfer' | 'pos' | 'cash' | ''>('');
  const [settleDateKey, setSettleDateKey] = useState<string>(today);
  const [settleBankAccountId, setSettleBankAccountId] = useState<string>('');
  const [settleNote, setSettleNote] = useState<string>('');
  const [batchSettlingDocs, setBatchSettlingDocs] = useState<boolean>(false);
  const [settlingLabMonth, setSettlingLabMonth] = useState<boolean>(false);

  // New Financial Entry Sheet State (All selectors start unselected by default to prevent accidental submission)
  const [finModalOpen, setFinModalOpen] = useState(false);
  const [finPatientId, setFinPatientId] = useState('');
  const [finDoctorName, setFinDoctorName] = useState(isDoctorRole ? defaultDoctorNameForStaff : '');
  const [finKind, setFinKind] = useState<FinancialItem['kind']>('payment');
  const [finTitle, setFinTitle] = useState('');
  const [finAmount, setFinAmount] = useState(0);
  const [finDownPayment, setFinDownPayment] = useState(0);
  const [finBackedTotal, setFinBackedTotal] = useState(0);
  const [finCheckStage, setFinCheckStage] = useState<FinancialCheckStage>('before_work');
  const [finIsOnAccount, setFinIsOnAccount] = useState(false);
  const [finRequireGuaranteeCheck, setFinRequireGuaranteeCheck] = useState(false);
  const [finFormError, setFinFormError] = useState('');
  const finTrust = useOperationTrust('IDLE');
  const remTrust = useOperationTrust('IDLE');
  const [finDueDate, setFinDueDate] = useState(addDaysToJalaliKey(today, 7));
  const [finBank, setFinBank] = useState('');
  const [finCheckNo, setFinCheckNo] = useState('');
  const [finGuarantorName, setFinGuarantorName] = useState('');
  const [finGuarantorPhone, setFinGuarantorPhone] = useState('');
  const [finInstTotal, setFinInstTotal] = useState(4);
  const [finTooth, setFinTooth] = useState('');
  const [finRemDays, setFinRemDays] = useState(reminderPrefs.checkDaysBefore);
  const [finPaymentMethod, setFinPaymentMethod] = useState<'pos' | 'transfer' | 'cash' | ''>('');
  const [finBankAccountId, setFinBankAccountId] = useState('');
  const [posSending, setPosSending] = useState(false);
  const [posBridgeStatus, setPosBridgeStatus] = useState('');
  const [finExpenseCategory, setFinExpenseCategory] = useState<ClinicExpenseCategory | ''>('');
  const bankAccounts = reminderPrefs.bankAccounts ?? [];
  const [finSayadiId, setFinSayadiId] = useState('');
  const [finSayadiStatus, setFinSayadiStatus] = useState<SayadiCheckStatus>('unregistered');
  const [replacingCheckId, setReplacingCheckId] = useState<string | null>(null);

  // Split Payment & Receipt Photo Attachment State
  const [finSplitMode, setFinSplitMode] = useState<'single' | 'split'>('single');
  const [splitPosAmount, setSplitPosAmount] = useState<number>(0);
  const [splitPosAccountId, setSplitPosAccountId] = useState<string>('');
  const [splitTransferAmount, setSplitTransferAmount] = useState<number>(0);
  const [splitTransferAccountId, setSplitTransferAccountId] = useState<string>('');
  const [splitCashAmount, setSplitCashAmount] = useState<number>(0);
  const [splitCheckAmount, setSplitCheckAmount] = useState<number>(0);
  const [splitCheckDue, setSplitCheckDue] = useState<string>(addDaysToJalaliKey(today, 30));
  const [splitCheckBank, setSplitCheckBank] = useState<string>('');
  const [splitCheckNo, setSplitCheckNo] = useState<string>('');
  const [splitCheckSayadiId, setSplitCheckSayadiId] = useState<string>('');
  const [isSavingFin, setIsSavingFin] = useState<boolean>(false);
  const [finReceiptPhoto, setFinReceiptPhoto] = useState<string>('');
  const [finReceiptBusy, setFinReceiptBusy] = useState<boolean>(false);
  const [photoPreviewModal, setPhotoPreviewModal] = useState<{ title: string; url: string } | null>(
    null
  );
  useEffect(() => {
    if (!photoPreviewModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPhotoPreviewModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photoPreviewModal]);
  const [followupTarget, setFollowupTarget] = useState<ClinicNotification | null>(null);
  const [statementLabName, setStatementLabName] = useState<string>('');

  // Sayadi Check Lifecycle Sheet State
  const [sayadiTargetCheck, setSayadiTargetCheck] = useState<FinancialItem | null>(null);
  const [sayadiEditId, setSayadiEditId] = useState('');
  const [sayadiEditStatus, setSayadiEditStatus] = useState<SayadiCheckStatus>('unregistered');
  const [sayadiEditBank, setSayadiEditBank] = useState('');
  const [sayadiEditBounceReason, setSayadiEditBounceReason] = useState('');

  // Spendable Check Endorse (خرج کردن چک) Sheet + Installment Plan Expand State
  const [endorsingCheck, setEndorsingCheck] = useState<FinancialItem | null>(null);
  const [variablePayTarget, setVariablePayTarget] = useState<{
    planId: string;
    patientId: string;
    patientName: string;
    focusedInstallment: FinancialItem;
    planInstallments: FinancialItem[];
  } | null>(null);
  const [endorseRecipient, setEndorseRecipient] = useState('');
  const [endorseLabOrderId, setEndorseLabOrderId] = useState<string>('');
  const [expandedPlans, setExpandedPlans] = useState<Record<string, boolean>>({});
  const [instPayMethod, setInstPayMethod] = useState<'pos' | 'transfer' | 'cash'>('pos');

  // New Custom Reminder Sheet State (starts unselected)
  const [remModalOpen, setRemModalOpen] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remDesc, setRemDesc] = useState('');
  const [remPatientId, setRemPatientId] = useState('');
  const [remDateKey, setRemDateKey] = useState(today);
  const [remTime, setRemTime] = useState('09:00');
  const [remCategory, setRemCategory] = useState<CustomReminder['category'] | ''>('');
  const [remPriority, setRemPriority] = useState<CustomReminder['priority'] | ''>('');
  const [remRecurrence, setRemRecurrence] = useState<ReminderRecurrence>('none');
  const [remAssignedStaffId, setRemAssignedStaffId] = useState<string>('');

  // Smart Snooze & Batch Tomorrow Reminders State
  const [snoozeTarget, setSnoozeTarget] = useState<ClinicNotification | null>(null);
  const [snoozeCustomDate, setSnoozeCustomDate] = useState<string>(addDaysToJalaliKey(today, 2));
  const [batchTomorrowOpen, setBatchTomorrowOpen] = useState(false);
  const [batchSentIds, setBatchSentIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_module');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        patientId?: string;
        patientName?: string;
        targetModule?: string;
        chip?: string;
        autoOpenNew?: boolean;
        toothPalmer?: string;
        doctorName?: string;
        treatmentTitle?: string;
        remainingAmount?: number;
      };
      if (!payload.targetModule || payload.targetModule === mode) {
        sessionStorage.removeItem('minadental_focus_patient_module');
        if (payload.patientName) setSearchQuery(payload.patientName);
        if (payload.chip) setActiveChip(payload.chip);
        if (mode === 'finance' && payload.autoOpenNew) {
          const matchedPat = patients.find(
            (p) =>
              (payload.patientId && p.id === payload.patientId) ||
              (payload.patientName && p.fullName.trim() === payload.patientName.trim())
          );
          if (matchedPat) {
            setFinPatientId(matchedPat.id);
            const patTrts = treatments
              .filter(
                (t) =>
                  t.patientId === matchedPat.id ||
                  t.patientName.trim() === matchedPat.fullName.trim()
              )
              .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
            const latestTrt = patTrts[0];
            const resolvedTooth = payload.toothPalmer || latestTrt?.toothPalmer || '';
            if (resolvedTooth) setFinTooth(resolvedTooth);
            const resolvedDoc =
              payload.doctorName ||
              latestTrt?.doctorName ||
              (isDoctorRole ? defaultDoctorNameForStaff : '');
            if (resolvedDoc) setFinDoctorName(resolvedDoc);
            const resolvedTitle =
              payload.treatmentTitle ||
              (latestTrt ? formatTreatmentInvoiceDetail(latestTrt).fullTitle : '');
            if (resolvedTitle) {
              setFinTitle(`پرداخت بابت ${resolvedTitle}`);
            }
            const debtAmt =
              typeof payload.remainingAmount === 'number' && payload.remainingAmount > 0
                ? payload.remainingAmount
                : getPatientDebtInfo(matchedPat.id, matchedPat.fullName, matchedPat.phone)
                    .totalDebt;
            if (debtAmt > 0) setFinAmount(debtAmt);
          } else {
            if (payload.toothPalmer) setFinTooth(payload.toothPalmer);
            if (payload.doctorName) setFinDoctorName(payload.doctorName);
            if (payload.treatmentTitle) setFinTitle(`پرداخت بابت ${payload.treatmentTitle}`);
            if (payload.remainingAmount && payload.remainingAmount > 0) {
              setFinAmount(payload.remainingAmount);
            }
          }
          setFinKind('payment');
          setFinFormError('');
          setFinModalOpen(true);
        }
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode, patients, treatments, isDoctorRole, defaultDoctorNameForStaff, getPatientDebtInfo]);

  const notificationCounts = useMemo(() => {
    let todayRemCount = 0;
    let overdueRemCount = 0;
    let urgentRemCount = 0;
    let myAssignedCount = 0;
    let finRemCount = 0;
    let clinRemCount = 0;
    let invRemCount = 0;
    for (const n of notifications) {
      if (n.daysLeft === 0) todayRemCount += 1;
      if (n.daysLeft < 0) overdueRemCount += 1;
      if (n.urgency === 'urgent') urgentRemCount += 1;
      if (
        (n.assignedToStaffId && n.assignedToStaffId === activeStaff?.id) ||
        (n.assignedToName && activeStaff?.name && n.assignedToName === activeStaff.name)
      ) {
        myAssignedCount += 1;
      }
      if (n.category === 'check' || n.category === 'installment') finRemCount += 1;
      if (n.category === 'appointment' || n.category === 'lab' || n.category === 'implant') {
        clinRemCount += 1;
      }
      if (n.category === 'inventory') invRemCount += 1;
    }
    return {
      todayRemCount,
      overdueRemCount,
      urgentRemCount,
      myAssignedCount,
      finRemCount,
      clinRemCount,
      invRemCount,
    };
  }, [notifications, activeStaff]);
  const {
    todayRemCount,
    overdueRemCount,
    urgentRemCount,
    myAssignedCount,
    finRemCount,
    clinRemCount,
    invRemCount,
  } = notificationCounts;

  const tomorrowKey = useMemo(() => addDaysToJalaliKey(today, 1), [today]);
  const tomorrowAppointments = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.dateKey === tomorrowKey &&
            a.status !== 'cancelled' &&
            a.status !== 'completed' &&
            a.status !== 'no_show' &&
            a.status !== 'waitlist'
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, tomorrowKey]
  );
  const completedCustomReminders = useMemo(
    () =>
      customReminders
        .filter((r) => r.done)
        .sort((a, b) => (b.completedAtKey || b.dueDateKey).localeCompare(a.completedAtKey || a.dueDateKey)),
    [customReminders]
  );

  const patientMetricsAndMap = useMemo(() => {
    let debtorsCount = 0;
    let walletCount = 0;
    const byId = new Map<string, (typeof patients)[number]>();
    const byName = new Map<string, (typeof patients)[number]>();
    for (const p of patients) {
      byId.set(p.id, p);
      if (p.fullName) byName.set(p.fullName.trim(), p);
      const info = getPatientDebtInfo(p.id, p.fullName, p.phone);
      if (info.totalDebt > 0) debtorsCount += 1;
      if (info.creditBalance > 0) walletCount += 1;
    }
    return { debtorsCount, walletCount, byId, byName };
  }, [patients, getPatientDebtInfo]);
  const totalDebtorsCount = patientMetricsAndMap.debtorsCount;
  const walletPatientsCount = patientMetricsAndMap.walletCount;

  const finCounts = useMemo(() => {
    let visible = 0;
    let expensesPayroll = 0;
    let installments = 0;
    let checks = 0;
    let guarantee = 0;
    let promissory = 0;
    for (const f of financials) {
      if (f.subType !== 'shift_close' && f.subType !== 'pos_transfer') visible += 1;
      if (
        f.kind === 'expense' &&
        f.subType !== 'shift_close' &&
        f.subType !== 'refund' &&
        f.subType !== 'credit_usage' &&
        f.subType !== 'pos_transfer'
      ) {
        expensesPayroll += 1;
      }
      if (f.kind === 'installment') installments += 1;
      else if (f.kind === 'check') checks += 1;
      else if (f.kind === 'guarantee_check') guarantee += 1;
      else if (f.kind === 'promissory_note') promissory += 1;
    }
    return { visible, expensesPayroll, installments, checks, guarantee, promissory };
  }, [financials]);
  const visibleFinancialsCount = finCounts.visible;
  const expensesPayrollCount = finCounts.expensesPayroll;

  const openInsuranceClaimsCount = useMemo(
    () =>
      treatments.filter(
        (t) =>
          t.status !== 'planned' &&
          (t.insuranceShare || 0) > 0 &&
          t.insuranceClaimStatus !== 'settled' &&
          t.insuranceClaimStatus !== 'rejected'
      ).length,
    [treatments]
  );
  const activeDoctorsCount = staff.filter((s) => s.role === 'admin' || s.role === 'doctor').length;

  const chips: ModuleChip[] =
    mode === 'finance'
      ? [
          { id: 'overview', label: 'تراکنش‌ها', count: visibleFinancialsCount },
          { id: 'patient_ledger', label: 'سابقه مالی', count: patients.length },
          { id: 'cash_register', label: 'صندوق' },
          { id: 'pos_transfers', label: 'پوز و جابجایی' },
          { id: 'bank_accounts', label: 'حساب‌ها', count: bankAccounts.length },
          { id: 'installments', label: 'اقساط', count: finCounts.installments },
          { id: 'checks', label: 'چک‌ها', count: finCounts.checks },
          { id: 'guarantee', label: 'ضمانت', count: finCounts.guarantee },
          { id: 'promissory', label: 'سفته', count: finCounts.promissory },
          { id: 'debtors', label: 'بدهکاران', count: totalDebtorsCount },
          { id: 'aging', label: 'سررسیدها', count: totalDebtorsCount },
          { id: 'wallets_refunds', label: 'کیف پول', count: walletPatientsCount },
          { id: 'expenses_payroll', label: 'هزینه‌ها', count: expensesPayrollCount },
          { id: 'ap_vendors', label: 'بدهی‌ها' },
          { id: 'insurance', label: 'بیمه', count: openInsuranceClaimsCount },
          ...(canViewShares ? [{ id: 'shares', label: 'کارکرد', count: activeDoctorsCount }] : []),
          ...(canViewShares || isAdminUser ? [{ id: 'profitability', label: 'سودآوری' }] : []),
          ...(canViewShares || isAdminUser ? [{ id: 'pnl_report', label: 'تراز' }] : []),
          ...(canViewShares || isAdminUser ? [{ id: 'tax_report', label: 'مالیات' }] : []),
          ...(isAdminUser
            ? [
                {
                  id: 'audit',
                  label: 'حسابرسی',
                  count: (reminderPrefs.financeAuditLogs ?? []).length,
                },
              ]
            : []),
        ]
      : [
          { id: 'all_rem', label: 'همه', count: notifications.length },
          { id: 'autopilot', label: 'خودکار' },
          { id: 'today_rem', label: 'امروز', count: todayRemCount },
          { id: 'overdue_rem', label: 'گذشته', count: overdueRemCount },
          { id: 'urgent_rem', label: 'فوری', count: urgentRemCount },
          { id: 'my_rem', label: 'کارها', count: myAssignedCount },
          { id: 'fin_rem', label: 'مالی', count: finRemCount },
          { id: 'clin_rem', label: 'درمانی', count: clinRemCount },
          { id: 'inv_rem', label: 'انبار', count: invRemCount },
          {
            id: 'compliance',
            label: 'مجوزها',
            count: (reminderPrefs.complianceItems ?? []).length,
          },
          {
            id: 'done_rem',
            label: 'انجام‌شده',
            count: completedCustomReminders.length,
          },
          { id: 'rem_settings', label: 'تنظیمات' },
        ];

  useEffect(() => {
    if (mode !== 'finance') return;
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const t = window.setTimeout(() => {
      void searchFinancialsCloud(q);
    }, 280);
    return () => window.clearTimeout(t);
  }, [mode, searchQuery, searchFinancialsCloud]);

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
  const totalCollected = cashflow.totalCollected;
  const totalLabCosts = cashflow.totalLabCosts;
  const totalExpenses = cashflow.totalExpenses;
  const netBalance = cashflow.netBalance;

  const currentMonthLabel = `${PERSIAN_MONTHS[(todayJalali.jm - 1) % 12] ?? 'مهر'} ${toPersianDigits(todayJalali.jy)}`;
  const perfMonthLabel = `${PERSIAN_MONTHS[(perfMonth - 1) % 12] ?? 'اسفند'} ${toPersianDigits(perfYear)}`;
  const perfMonthDays = getJalaliMonthDays(perfYear, perfMonth);
  const perfRangeText =
    perfScope === 'month'
      ? `از ۱ تا ${toPersianDigits(perfMonthDays)} ${perfMonthLabel}`
      : 'کل دوره';

  const shiftPerfMonth = (delta: number) => {
    let m = perfMonth + delta;
    let y = perfYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setPerfMonth(m);
    setPerfYear(y);
  };

  const monthlyWeeklyStats = useMemo(
    () =>
      computeRealMonthlyWeeklyStats({
        treatments,
        implants,
        financials,
        jy: todayJalali.jy,
        jm: todayJalali.jm,
      }),
    [treatments, implants, financials, todayJalali]
  );

  const openFinancialReceipt = (f: FinancialItem) => {
    const pat = patients.find((p) => p.id === f.patientId);
    const matchedTrt = treatments.find(
      (t) =>
        (t.patientId === f.patientId || t.patientName.trim() === f.patientName.trim()) &&
        ((f.toothPalmer && t.toothPalmer === f.toothPalmer) || t.dateKey === f.dueDateKey)
    );
    const trtDetail = matchedTrt ? formatTreatmentInvoiceDetail(matchedTrt) : null;
    setPrintSlip({
      kind: 'receipt',
      title: 'قبض مالی مطب',
      slipNumber: `FN-${f.id.slice(-5).toUpperCase()}`,
      dateKey: f.dueDateKey,
      patientName: f.patientName,
      patientPhone: pat?.phone,
      fileNumber: pat?.fileNumber,
      doctorName: f.doctorName,
      rows: [
        { label: 'نوع سند', value: FIN_KIND_LABELS[f.kind], highlight: 'primary' },
        {
          label: 'بابت',
          value: trtDetail ? `${f.title} (${trtDetail.fullTitle})` : f.title,
          detail: trtDetail?.detailSubtitle,
          toothPalmer: f.toothPalmer || matchedTrt?.toothPalmer || undefined,
        },
        {
          label: 'وضعیت',
          value: FIN_STATUS_LABELS[f.status],
          highlight: f.status === 'paid' ? 'success' : 'danger',
        },
        ...(f.bankAccountName ? [{ label: 'حساب و کارتخوان', value: f.bankAccountName }] : []),
        ...(f.bankName ? [{ label: 'بانک', value: f.bankName }] : []),
        ...(f.checkNumber ? [{ label: 'شماره سند', value: toPersianDigits(f.checkNumber) }] : []),
        ...(f.sayadiId ? [{ label: 'شناسه صیادی', value: toPersianDigits(f.sayadiId) }] : []),
        ...(f.sayadiStatus
          ? [{ label: 'وضعیت صیاد', value: SAYADI_STATUS_LABELS[f.sayadiStatus] }]
          : []),
        ...(f.paymentMethod
          ? [{ label: 'روش پرداخت', value: PAYMENT_METHOD_LABELS[f.paymentMethod] }]
          : []),
        ...(f.expenseCategory
          ? [{ label: 'دسته‌بندی هزینه', value: EXPENSE_CATEGORY_LABELS[f.expenseCategory] }]
          : []),
        ...(f.guarantorName ? [{ label: 'ضامن', value: f.guarantorName }] : []),
        { label: 'سررسید', value: formatJalaliDisplay(f.dueDateKey) },
      ],
      totalAmount: f.amount,
      paidAmount: f.status === 'paid' ? f.amount : 0,
      balanceAmount: f.status === 'paid' ? 0 : f.amount,
      notes: f.notes || undefined,
    });
  };

  const debtors = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    // Pre-group once in O(T + I + F) instead of scanning full clinic arrays per patient
    const allTrtsByPat = new Map<string, Treatment[]>();
    for (const t of treatments) {
      const k = t.patientId || t.patientName.trim();
      if (!k) continue;
      let arr = allTrtsByPat.get(k);
      if (!arr) {
        arr = [];
        allTrtsByPat.set(k, arr);
      }
      arr.push(t);
    }
    const allImpsByPat = new Map<string, ImplantCase[]>();
    for (const im of implants) {
      const k = im.patientId || im.patientName.trim();
      if (!k) continue;
      let arr = allImpsByPat.get(k);
      if (!arr) {
        arr = [];
        allImpsByPat.set(k, arr);
      }
      arr.push(im);
    }
    const allFinsByPat = new Map<string, FinancialItem[]>();
    for (const f of financials) {
      const k = f.patientId || f.patientName.trim();
      if (!k) continue;
      let arr = allFinsByPat.get(k);
      if (!arr) {
        arr = [];
        allFinsByPat.set(k, arr);
      }
      arr.push(f);
    }

    const result = [];
    for (const p of patients) {
      const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
      if (debtInfo.totalDebt <= 0) continue;
      if (q) {
        const matchedQ =
          matchesPersianSearch(p.fullName, q) ||
          matchesPersianSearch(p.phone, q) ||
          matchesPersianSearch(p.fileNumber, q);
        if (!matchedQ) continue;
      }
      const pAllTrts = allTrtsByPat.get(p.id) ?? allTrtsByPat.get(p.fullName.trim()) ?? [];
      const pAllImps = allImpsByPat.get(p.id) ?? allImpsByPat.get(p.fullName.trim()) ?? [];
      const pAllFins = allFinsByPat.get(p.id) ?? allFinsByPat.get(p.fullName.trim()) ?? [];
      const pTrts = pAllTrts.filter((t) => t.status !== 'planned');
      const pImps = pAllImps.filter(
        (im) =>
          im.stage !== 'planned' &&
          !pTrts.some(
            (t) =>
              t.toothPalmer === im.toothPalmer &&
              (t.title.includes('ایمپلنت') || t.serviceId.includes('imp'))
          )
      );
      const coverage = evaluatePatientGuaranteeCoverage({
        patientId: p.id,
        patientName: p.fullName,
        financials: pAllFins,
        treatments: pAllTrts,
        implants: pAllImps,
      });
      result.push({
        patient: p,
        treatments: pTrts,
        implants: pImps,
        debtInfo,
        coverage,
        total: debtInfo.totalCost,
        paid: debtInfo.totalPaid,
        remaining: debtInfo.totalDebt,
      });
    }
    return result.sort((a, b) => b.remaining - a.remaining);
  }, [patients, treatments, implants, financials, getPatientDebtInfo, searchQuery]);

  const doctorShares = useMemo(
    () =>
      computeDoctorSharesReport({
        staff,
        treatments,
        implants,
        labOrders,
        financials,
        scope: perfScope,
        perfYear,
        perfMonth,
      }),
    [staff, treatments, implants, labOrders, financials, perfScope, perfYear, perfMonth]
  );

  const activePerfSummary = useMemo(() => {
    const list =
      selectedDoctorId === 'all'
        ? doctorShares
        : doctorShares.filter((x) => x.doc.id === selectedDoctorId);
    return {
      totalShare: Math.round(list.reduce((s, x) => s + x.doctorShare, 0)),
      totalPaidOut: Math.round(list.reduce((s, x) => s + x.doctorPaidOut, 0)),
      totalRemainingPayable: Math.round(
        list.reduce((s, x) => s + x.remainingPayableToDoctor, 0)
      ),
      totalGross: Math.round(list.reduce((s, x) => s + x.gross, 0)),
      totalPendingGross: Math.round(list.reduce((s, x) => s + x.pendingGross, 0)),
      totalPatientDebtToClinic: Math.round(
        list.reduce((s, x) => s + x.patientDebtToClinicOnDocWorks, 0)
      ),
      totalLab: Math.round(list.reduce((s, x) => s + x.lab, 0)),
      totalMaterials: Math.round(list.reduce((s, x) => s + x.materials, 0)),
      totalFixtureOwner: Math.round(list.reduce((s, x) => s + x.ownerFixtureCostBorne, 0)),
      totalOther: Math.round(list.reduce((s, x) => s + x.other, 0)),
      totalDiscount: Math.round(list.reduce((s, x) => s + x.discount, 0)),
      count: list.reduce((s, x) => s + x.count, 0),
      completedCount: list.reduce((s, x) => s + x.completedCount, 0),
      inProgressCount: list.reduce((s, x) => s + x.inProgressCount, 0),
    };
  }, [doctorShares, selectedDoctorId]);

  const filteredOverviewFinancials = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return financials.filter((f) => {
      if (f.subType === 'shift_close' || f.subType === 'pos_transfer') return false;
      if (overviewFilter === 'income' && f.kind === 'expense') return false;
      if (overviewFilter === 'expense' && f.kind !== 'expense') return false;
      if (!q) return true;
      return (
        matchesPersianSearch(f.patientName, q) ||
        matchesPersianSearch(f.title, q) ||
        matchesPersianSearch(f.checkNumber, q) ||
        matchesPersianSearch(f.sayadiId, q) ||
        matchesPersianSearch(f.bankName, q)
      );
    });
  }, [financials, overviewFilter, searchQuery]);

  const filteredFinancials = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return financials.filter((f) => {
      if (activeChip === 'installments' && f.kind !== 'installment') return false;
      if (activeChip === 'checks') {
        if (f.kind !== 'check') return false;
        if (checkStatusFilter === 'pending' && f.status !== 'pending') return false;
        if (checkStatusFilter === 'cleared' && !(f.status === 'paid' && !f.endorsedTo)) return false;
        if (checkStatusFilter === 'bounced' && f.status !== 'bounced') return false;
        if (checkStatusFilter === 'endorsed' && !f.endorsedTo) return false;
        if (checkStatusFilter === 'returned' && f.status !== 'returned') return false;
        if (checkColorFilter !== 'none' && getRecordColorTag(f.id) !== checkColorFilter) return false;
      }
      if (activeChip === 'guarantee' && f.kind !== 'guarantee_check') return false;
      if (activeChip === 'promissory' && f.kind !== 'promissory_note') return false;
      if (!q) return true;
      return (
        matchesPersianSearch(f.patientName, q) ||
        matchesPersianSearch(f.title, q) ||
        matchesPersianSearch(f.checkNumber, q) ||
        matchesPersianSearch(f.sayadiId, q) ||
        matchesPersianSearch(f.bankName, q) ||
        matchesPersianSearch(f.guarantorName, q)
      );
    });
  }, [financials, activeChip, checkStatusFilter, checkColorFilter, colorTagsVersion, searchQuery]);

  const groupedChecksByMonth = useMemo(() => {
    if (activeChip !== 'checks') return [];
    const map = new Map<
      string,
      { key: string; label: string; totalAmount: number; items: FinancialItem[] }
    >();
    const sorted = [...filteredFinancials].sort((a, b) =>
      (b.dueDateKey || '').localeCompare(a.dueDateKey || '')
    );
    for (const item of sorted) {
      const parsed = parseJalaliKey(item.dueDateKey || today);
      const key = `${parsed.jy}/${String(parsed.jm).padStart(2, '0')}`;
      const label = `${toPersianDigits(parsed.jy)} ${PERSIAN_MONTHS[parsed.jm - 1] || ''}`;
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { key, label, totalAmount: 0, items: [] };
        map.set(key, bucket);
      }
      bucket.items.push(item);
      if (item.status !== 'returned') {
        bucket.totalAmount += item.amount || 0;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [activeChip, filteredFinancials, today]);

  const activeKindSummary = useMemo(() => {
    const targetKind: FinancialItem['kind'] =
      activeChip === 'installments'
        ? 'installment'
        : activeChip === 'checks'
        ? 'check'
        : activeChip === 'guarantee'
        ? 'guarantee_check'
        : 'promissory_note';
    const pendingItems = financials.filter((f) => f.kind === targetKind && f.status === 'pending');
    const overdueCount = pendingItems.filter((f) => f.dueDateKey < today).length;
    return {
      count: pendingItems.length,
      overdueCount,
      remaining: pendingItems.reduce(
        (s, f) => s + (targetKind === 'installment' ? getInstallmentRemainingAmount(f) : f.amount),
        0
      ),
    };
  }, [financials, activeChip, today]);

  const selectedFinPatient = useMemo(
    () => patients.find((p) => p.id === finPatientId) ?? patients[0],
    [patients, finPatientId]
  );

  const selectedPatientCoverage = useMemo(() => {
    if (!selectedFinPatient) return null;
    return evaluatePatientGuaranteeCoverage({
      patientId: selectedFinPatient.id,
      patientName: selectedFinPatient.fullName,
      financials,
      treatments,
      implants,
    });
  }, [selectedFinPatient, financials, treatments, implants]);

  const netInstallmentPrincipal = useMemo(
    () => Math.max(0, finAmount - finDownPayment),
    [finAmount, finDownPayment]
  );

  const autoMonthlySchedule = useMemo(() => {
    if (finKind !== 'installment') return [];
    const months = Math.max(1, Math.min(48, Math.round(finInstTotal || 1)));
    const net = netInstallmentPrincipal;
    const baseEach = Math.floor(net / months);
    const remainder = net - baseEach * months;
    return Array.from({ length: months }).map((_, idx) => ({
      index: idx + 1,
      dueDateKey: addJalaliMonths(finDueDate, idx),
      amount: idx === 0 ? baseEach + remainder : baseEach,
    }));
  }, [finKind, finInstTotal, netInstallmentPrincipal, finDueDate]);

  const splitPaymentTotal = useMemo(
    () => splitPosAmount + splitTransferAmount + splitCashAmount + splitCheckAmount,
    [splitPosAmount, splitTransferAmount, splitCashAmount, splitCheckAmount]
  );

  const liveFinValidationError = useMemo(() => {
    const isSplitPayment = finKind === 'payment' && finSplitMode === 'split';
    if (finKind !== 'expense' && !finPatientId) {
      return 'انتخاب بیمار الزامی است.';
    }
    if (finKind !== 'expense' && !finDoctorName.trim()) {
      return 'انتخاب پزشک معالج الزامی است.';
    }
    if (isSplitPayment) {
      if (splitPaymentTotal <= 0) {
        return 'در پرداخت ترکیبی، مبلغ حداقل یکی از روش‌ها باید بیشتر از صفر باشد.';
      }
      if (splitCheckAmount > 0 && (!splitCheckBank.trim() || !splitCheckNo.trim())) {
        return 'برای بخش چک در پرداخت ترکیبی، نام بانک و شماره چک الزامی است.';
      }
      const cleanSplitSayadi = normalizeSayadiId(splitCheckSayadiId);
      if (cleanSplitSayadi.length > 0 && !isValidSayadiIdFormat(cleanSplitSayadi)) {
        return 'شناسه صیادی چک ترکیبی باید دقیقاً ۱۶ رقم معتبر باشد.';
      }
      return '';
    }
    if (!finTitle.trim()) {
      return 'وارد کردن عنوان سند الزامی است.';
    }
    if (finAmount <= 0) {
      return 'مبلغ سند باید بیشتر از صفر باشد.';
    }
    if ((finKind === 'check' || finKind === 'guarantee_check') && (!finBank.trim() || !finCheckNo.trim())) {
      return 'برای ثبت چک، وارد کردن نام بانک و شماره چک / صیاد الزامی است.';
    }
    if (
      (finKind === 'check' || finKind === 'guarantee_check') &&
      normalizeSayadiId(finSayadiId).length > 0 &&
      !isValidSayadiIdFormat(finSayadiId)
    ) {
      return 'شناسه صیادی در صورت ورود باید دقیقاً ۱۶ رقم معتبر باشد.';
    }
    if (finKind === 'promissory_note' && (!finCheckNo.trim() || !finGuarantorName.trim())) {
      return 'برای ثبت سفته، وارد کردن شماره سفته و نام ضامن الزامی است.';
    }
    if (finKind === 'expense' && !finExpenseCategory) {
      return 'انتخاب دسته‌بندی هزینه الزامی است.';
    }
    if (
      (finKind === 'payment' || finKind === 'expense') &&
      finSplitMode !== 'split' &&
      !finPaymentMethod
    ) {
      return 'انتخاب روش پرداخت الزامی است.';
    }
    if (
      finKind === 'payment' &&
      finSplitMode !== 'split' &&
      !replacingCheckId &&
      finPatientId &&
      finAmount > 0
    ) {
      const normTitle = normalizePersianSearch(finTitle.trim());
      const dupPay = financials.find(
        (f) =>
          f.kind === 'payment' &&
          f.status !== 'returned' &&
          f.status !== 'bounced' &&
          f.patientId === finPatientId &&
          f.amount === finAmount &&
          (f.dueDateKey || f.issueDateKey) === finDueDate &&
          ((finPaymentMethod && f.paymentMethod === finPaymentMethod) ||
            (Boolean(normTitle) && normalizePersianSearch(f.title || '') === normTitle))
      );
      if (dupPay) {
        const who = dupPay.recordedByName || dupPay.doctorName || 'یکی از پرسنل';
        return `این پرداخت قبلاً توسط «${who}» ثبت شده است (جلوگیری از ثبت تکراری).`;
      }
    }
    if (finKind === 'expense' || !selectedPatientCoverage) return '';
    if (finKind === 'guarantee_check') {
      if (finBackedTotal > 0) {
        const minReq = requiredGuaranteeForAmount(finBackedTotal);
        if (finAmount < minReq) {
          return `مبلغ چک ضمانت باید حداقل ۱۲۰٪ کل مبلغ کار (${formatToman(minReq)}) باشد.`;
        }
      }
      return '';
    }
    if (finKind === 'installment') {
      if (netInstallmentPrincipal <= 0) {
        return 'مانده خالص تقسیط (پس از کسر پیش‌پرداخت) باید بیشتر از صفر باشد؛ برای تسویه کامل سند را روی «دریافتی» بگذارید.';
      }
      const checkRes = validateNewCommitmentAgainstGuarantee({
        coverage: selectedPatientCoverage,
        addedDebtOrInstallment: netInstallmentPrincipal,
        requireGuarantee: finRequireGuaranteeCheck || finIsOnAccount,
      });
      return checkRes.ok ? '' : checkRes.error;
    }
    if (finKind === 'check' && finIsOnAccount && selectedPatientCoverage.heldGuaranteeTotal > 0) {
      if (selectedPatientCoverage.isExceeded) {
        return `هشدار ضمانت: مانده بدهی فعلی بیمار (${formatToman(selectedPatientCoverage.activeCommitment)}) از سقف چک ضمانت (${formatToman(selectedPatientCoverage.maxCoveredPrincipal)}) بیشتر است.`;
      }
    }
    return '';
  }, [
    finKind,
    finPatientId,
    finDoctorName,
    finTitle,
    finBank,
    finCheckNo,
    finSayadiId,
    finGuarantorName,
    finExpenseCategory,
    selectedPatientCoverage,
    finBackedTotal,
    finAmount,
    netInstallmentPrincipal,
    finRequireGuaranteeCheck,
    finIsOnAccount,
    finPaymentMethod,
    finSplitMode,
    splitPaymentTotal,
    splitCheckAmount,
    splitCheckBank,
    splitCheckNo,
    splitCheckSayadiId,
    finDueDate,
    financials,
    replacingCheckId,
  ]);

  const groupedInstallmentPlans = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    const allInst = financials.filter((f) => f.kind === 'installment');
    const byPlan = new Map<string, FinancialItem[]>();
    const standalone: FinancialItem[] = [];

    allInst.forEach((f) => {
      if (f.installmentPlanId) {
        const arr = byPlan.get(f.installmentPlanId) || [];
        arr.push(f);
        byPlan.set(f.installmentPlanId, arr);
      } else {
        standalone.push(f);
      }
    });

    type InstallmentPlanGroup = {
      id: string;
      isPlanGroup: boolean;
      items: FinancialItem[];
      primary: FinancialItem;
      totalAmount: number;
      paidAmount: number;
      remainingAmount: number;
      paidSteps: number;
      totalSteps: number;
      nextDueItem: FinancialItem | null;
      hasOverdue: boolean;
    };

    const groups: InstallmentPlanGroup[] = [];

    byPlan.forEach((items, planId) => {
      const sorted = [...items].sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey));
      const primary = sorted[0];
      const totalAmount = sorted.reduce((s, x) => s + x.amount, 0);
      const paidAmount = sorted.reduce((s, x) => s + getInstallmentPaidAmount(x), 0);
      const remainingAmount = sorted.reduce((s, x) => s + getPlanRowRemaining(x), 0);
      const paidSteps = sorted.filter((x) => getPlanRowRemaining(x) === 0).length;
      const nextDueItem = sorted.find((x) => getPlanRowRemaining(x) > 0) ?? null;
      const hasOverdue = sorted.some((x) => getPlanRowRemaining(x) > 0 && x.dueDateKey < today);
      groups.push({
        id: planId,
        isPlanGroup: true,
        items: sorted,
        primary,
        totalAmount,
        paidAmount,
        remainingAmount,
        paidSteps,
        totalSteps: sorted.length,
        nextDueItem,
        hasOverdue,
      });
    });

    standalone.forEach((f) => {
      const totalSteps = Math.max(1, f.installmentTotalCount ?? 1);
      const paidSteps = f.status === 'paid' ? totalSteps : f.installmentPaidCount ?? 0;
      const remainingAmount = getInstallmentRemainingAmount(f);
      const contractTotal =
        f.installmentAmountEach && f.installmentAmountEach > 0 && totalSteps > 1
          ? Math.max(f.amount, f.installmentAmountEach * totalSteps)
          : f.amount;
      const paidAmount = Math.max(0, contractTotal - remainingAmount);
      groups.push({
        id: f.id,
        isPlanGroup: false,
        items: [f],
        primary: f,
        totalAmount: contractTotal,
        paidAmount,
        remainingAmount,
        paidSteps,
        totalSteps,
        nextDueItem: f.status === 'paid' ? null : f,
        hasOverdue: f.status !== 'paid' && f.dueDateKey < today,
      });
    });

    return groups
      .filter((g) => {
        if (!q) return true;
        return (
          matchesPersianSearch(g.primary.patientName, q) ||
          matchesPersianSearch(g.primary.title, q)
        );
      })
      .sort((a, b) => {
        const aDone = a.remainingAmount <= 0 ? 1 : 0;
        const bDone = b.remainingAmount <= 0 ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return (a.nextDueItem?.dueDateKey || a.primary.dueDateKey).localeCompare(
          b.nextDueItem?.dueDateKey || b.primary.dueDateKey
        );
      });
  }, [financials, searchQuery, today]);

  const openNewFinancialSheet = (
    presetKind?: FinancialItem['kind'],
    presetPatientId?: string,
    presetAmount?: number
  ) => {
    const k: FinancialItem['kind'] =
      presetKind ??
      (activeChip === 'installments'
        ? 'installment'
        : activeChip === 'checks'
        ? 'check'
        : activeChip === 'guarantee'
        ? 'guarantee_check'
        : activeChip === 'promissory'
        ? 'promissory_note'
        : 'payment');
    const latestCtx = !presetPatientId && k !== 'expense' ? getLatestActiveClinicalContext() : null;
    const validLatestPatient =
      latestCtx?.patientId &&
      (latestCtx.dateKey === today || (latestCtx.remainingAmount ?? 0) > 0)
        ? patients.find((p) => p.id === latestCtx.patientId)
        : undefined;
    const resolvedPatientId = presetPatientId || validLatestPatient?.id || '';
    const pat = resolvedPatientId ? patients.find((p) => p.id === resolvedPatientId) : undefined;
    const patCtx = pat ? getActiveClinicalContextForPatient(pat.id, pat.fullName) : null;

    setFinPatientId(resolvedPatientId);
    setFinDoctorName(
      patCtx?.doctorName || (isDoctorRole ? defaultDoctorNameForStaff : '')
    );
    setFinKind(k);
    setFinTitle(
      patCtx?.treatmentTitle && k === 'payment'
        ? `پرداخت بابت ${patCtx.treatmentTitle}`
        : presetPatientId && k === 'payment'
        ? 'تسویه / پرداخت بدهی بیمار'
        : ''
    );
    setFinAmount(typeof presetAmount === 'number' && presetAmount > 0 ? presetAmount : 0);
    setFinBackedTotal(0);
    setFinBank('');
    setFinCheckNo('');
    setFinTooth(patCtx?.toothPalmer || '');
    setFinFormError('');
    setFinDownPayment(0);
    setFinIsOnAccount(false);
    setFinCheckStage('before_work');
    setFinPaymentMethod('');
    setFinBankAccountId('');
    setFinExpenseCategory('');
    setFinSayadiId('');
    setFinSayadiStatus('unregistered');
    setFinSplitMode('single');
    setSplitPosAmount(0);
    setSplitTransferAmount(0);
    setSplitCashAmount(0);
    setSplitCheckAmount(0);
    setSplitCheckBank('');
    setSplitCheckNo('');
    setReplacingCheckId(null);
    if (pat) {
      const cov = evaluatePatientGuaranteeCoverage({
        patientId: pat.id,
        patientName: pat.fullName,
        financials,
        treatments,
        implants,
      });
      if (typeof presetAmount === 'number' && presetAmount > 0) {
        if (k === 'guarantee_check') {
          setFinBackedTotal(presetAmount);
          setFinAmount(requiredGuaranteeForAmount(presetAmount));
        } else {
          setFinAmount(presetAmount);
          if (k === 'installment') setFinRequireGuaranteeCheck(cov.heldGuaranteeTotal > 0);
        }
      } else if (k === 'guarantee_check' && cov.activeCommitment > 0) {
        setFinBackedTotal(cov.activeCommitment);
        setFinAmount(requiredGuaranteeForAmount(cov.activeCommitment));
      } else if ((k === 'installment' || k === 'payment') && cov.unpaidTreatmentDebt > 0) {
        setFinAmount(cov.unpaidTreatmentDebt);
        if (k === 'installment') setFinRequireGuaranteeCheck(cov.heldGuaranteeTotal > 0);
      } else if (k === 'payment' && patCtx?.remainingAmount && patCtx.remainingAmount > 0) {
        setFinAmount(patCtx.remainingAmount);
      }
    }
    setFinModalOpen(true);
  };

  const openSayadiSheet = (f: FinancialItem) => {
    setSayadiTargetCheck(f);
    setSayadiEditId(f.sayadiId || '');
    setSayadiEditStatus(
      f.sayadiStatus ||
        (f.status === 'paid'
          ? 'cleared'
          : f.status === 'bounced'
          ? 'bounced'
          : 'unregistered')
    );
    setSayadiEditBank(f.depositedBank || f.bankName || '');
    setSayadiEditBounceReason(f.bounceReason || '');
  };

  const sayadiSaveLockRef = useRef(false);

  const handleSaveSayadiLifecycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sayadiTargetCheck || sayadiSaveLockRef.current) return;
    const cleanSayadi = normalizeSayadiId(sayadiEditId);
    if (cleanSayadi.length > 0 && !isValidSayadiIdFormat(cleanSayadi)) {
      setErrorFeedback('شناسه صیادی باید دقیقاً ۱۶ رقم معتبر باشد.');
      return;
    }
    if (
      cleanSayadi.length > 0 &&
      financials.some(
        (f) =>
          f.id !== sayadiTargetCheck.id &&
          (f.kind === 'check' || f.kind === 'guarantee_check') &&
          f.status !== 'returned' &&
          f.sayadiStatus !== 'replaced' &&
          normalizeSayadiId(f.sayadiId || '') === cleanSayadi
      )
    ) {
      setErrorFeedback('این شناسه صیادی قبلاً برای چک فعال دیگری ثبت شده است.');
      return;
    }
    const nextStatus: FinancialItem['status'] =
      sayadiEditStatus === 'cleared'
        ? 'paid'
        : sayadiEditStatus === 'bounced'
        ? 'bounced'
        : sayadiEditStatus === 'replaced'
        ? 'returned'
        : 'pending';
    const wasPaid = sayadiTargetCheck.status === 'paid';
    sayadiSaveLockRef.current = true;
    try {
      await upsertFinancial({
        ...sayadiTargetCheck,
        status: nextStatus,
        sayadiId: cleanSayadi || undefined,
        sayadiStatus: sayadiEditStatus,
        depositedBank: sayadiEditStatus === 'deposited' ? sayadiEditBank.trim() || undefined : sayadiTargetCheck.depositedBank,
        bounceReason: sayadiEditStatus === 'bounced' ? sayadiEditBounceReason.trim() || undefined : undefined,
      });
      if (!wasPaid && nextStatus === 'paid') {
        await syncClearedFinancialToImplant(sayadiTargetCheck, sayadiTargetCheck.amount);
      }
      setFeedback(`وضعیت صیادی چک ${sayadiTargetCheck.patientName} به‌روزرسانی شد.`);
      setSayadiTargetCheck(null);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback(err instanceof ImplantAllocationError ? err.message : 'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.');
      }
    } finally {
      sayadiSaveLockRef.current = false;
    }
  };

  const openReplaceCheckSheet = (oldCheck: FinancialItem) => {
    setSayadiTargetCheck(null);
    setFinPatientId(oldCheck.patientId || '');
    setFinDoctorName(oldCheck.doctorName || (isDoctorRole ? defaultDoctorNameForStaff : ''));
    setFinKind(oldCheck.kind === 'guarantee_check' ? 'guarantee_check' : 'check');
    setFinTitle(`جایگزین ${oldCheck.title}`);
    setFinAmount(oldCheck.amount);
    setFinBank(oldCheck.bankName || '');
    setFinCheckNo('');
    setFinSayadiId('');
    setFinSayadiStatus('registered');
    setFinDueDate(addDaysToJalaliKey(today, 14));
    setFinCheckStage(oldCheck.checkStage || 'during_work');
    setFinFormError('');
    setReplacingCheckId(oldCheck.id);
    setFinModalOpen(true);
  };

  const finSubmitLockRef = useRef(false);
  const installmentPayLockRef = useRef(false);
  const spendCheckLockRef = useRef(false);
  const docPayoutLockRef = useRef(false);
  const remSubmitLockRef = useRef(false);

  const handleSaveFinancial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (finSubmitLockRef.current) return;
    setFinFormError('');
    finTrust.markValidating();
    const pat = patients.find((p) => p.id === finPatientId);
    if (finKind !== 'expense' && !pat) {
      const msg = 'انتخاب بیمار الزامی است.';
      finTrust.markValidationError(msg);
      setFinFormError(msg);
      return;
    }
    if (finKind !== 'expense' && !finDoctorName.trim()) {
      const msg = 'انتخاب پزشک معالج الزامی است.';
      finTrust.markValidationError(msg);
      setFinFormError(msg);
      return;
    }

    // Split Payment (پرداخت ترکیبی: کارتخوان + کارت‌به‌کارت + نقدی + چک)
    if (finKind === 'payment' && finSplitMode === 'split') {
      const legs: Array<{
        kind: 'payment' | 'check';
        method?: 'pos' | 'transfer' | 'cash';
        accountId?: string;
        amount: number;
        label: string;
        dueDateKey: string;
        bankName?: string;
        checkNumber?: string;
        sayadiId?: string;
      }> = [];
      if (splitPosAmount > 0) {
        legs.push({
          kind: 'payment',
          method: 'pos',
          accountId: splitPosAccountId || undefined,
          amount: splitPosAmount,
          label: 'کارتخوان',
          dueDateKey: finDueDate,
        });
      }
      if (splitTransferAmount > 0) {
        legs.push({
          kind: 'payment',
          method: 'transfer',
          accountId: splitTransferAccountId || undefined,
          amount: splitTransferAmount,
          label: 'کارت‌به‌کارت',
          dueDateKey: finDueDate,
        });
      }
      if (splitCashAmount > 0) {
        legs.push({
          kind: 'payment',
          method: 'cash',
          amount: splitCashAmount,
          label: 'نقدی',
          dueDateKey: finDueDate,
        });
      }
      if (splitCheckAmount > 0) {
        if (!splitCheckBank.trim() || !splitCheckNo.trim()) {
          setFinFormError('برای بخش چک در پرداخت ترکیبی، نام بانک و شماره چک الزامی است.');
          return;
        }
        const cleanSplitSayadi = normalizeSayadiId(splitCheckSayadiId);
        if (cleanSplitSayadi.length > 0 && !isValidSayadiIdFormat(cleanSplitSayadi)) {
          setFinFormError('شناسه صیادی چک ترکیبی باید دقیقاً ۱۶ رقم معتبر (و غیرتکراری) باشد.');
          return;
        }
        if (
          cleanSplitSayadi.length > 0 &&
          financials.some(
            (f) =>
              (f.kind === 'check' || f.kind === 'guarantee_check') &&
              f.status !== 'returned' &&
              f.sayadiStatus !== 'replaced' &&
              normalizeSayadiId(f.sayadiId || '') === cleanSplitSayadi
          )
        ) {
          setFinFormError('این شناسه صیادی قبلاً در سیستم ثبت شده است.');
          return;
        }
        legs.push({
          kind: 'check',
          amount: splitCheckAmount,
          label: 'چک',
          dueDateKey: splitCheckDue,
          bankName: splitCheckBank.trim(),
          checkNumber: splitCheckNo.trim(),
          sayadiId: cleanSplitSayadi || undefined,
        });
      }
      if (legs.length === 0) {
        setFinFormError('در پرداخت ترکیبی حداقل یک بخش باید مبلغ بیشتر از صفر داشته باشد.');
        return;
      }
      const baseTitle = finTitle.trim() || 'پرداخت ترکیبی بیمار';
      const splitTotal = legs.reduce((s, l) => s + l.amount, 0);
      const splitFpKey = `split|${pat?.id || ''}|${splitTotal}|${finDueDate}|${baseTitle}|${legs
        .map((l) => `${l.kind}:${l.method || ''}:${l.amount}:${l.checkNumber || ''}`)
        .join(',')}`;
      if (isDuplicateSubmission('financial', splitFpKey, 90_000)) {
        setFinFormError('این پرداخت ترکیبی همین لحظه ثبت شده است (جلوگیری از ثبت تکراری).');
        return;
      }
      const dupCheckLeg = legs.find(
        (leg) =>
          leg.kind === 'check' &&
          leg.checkNumber &&
          financials.some(
            (f) =>
              (f.kind === 'check' || f.kind === 'guarantee_check') &&
              f.status !== 'returned' &&
              f.sayadiStatus !== 'replaced' &&
              String(f.checkNumber || '').trim() === leg.checkNumber?.trim() &&
              String(f.bankName || '').trim() === String(leg.bankName || '').trim()
          )
      );
      if (dupCheckLeg) {
        setFinFormError(
          `چک شماره ${toPersianDigits(dupCheckLeg.checkNumber || '')} در بانک «${dupCheckLeg.bankName || ''}» قبلاً ثبت شده است.`
        );
        return;
      }
      finSubmitLockRef.current = true;
      setIsSavingFin(true);
      const createdLegIds: string[] = [];
      try {
        await requestTwoStepConfirmation({
          kind: 'create',
          moduleLabel: 'مالی و پرداخت ترکیبی',
          actionTitle: `تأیید ثبت پرداخت ترکیبی (${toPersianDigits(legs.length)} ردیف)`,
          summaryText: `بیمار: ${pat?.fullName} · جمع کل: ${formatToman(splitTotal)}`,
          fields: [
            { label: 'نام بیمار', afterValue: pat?.fullName ?? '—' },
            { label: 'پزشک معالج', afterValue: finDoctorName },
            { label: 'عنوان پرداخت', afterValue: baseTitle },
            ...legs.map((leg, idx) => ({
              label: `ردیف ${toPersianDigits(idx + 1)} (${leg.label})`,
              afterValue: `${formatToman(leg.amount)}${leg.checkNumber ? ` · چک ${leg.checkNumber}` : ''}`,
              isChanged: true,
            })),
            { label: 'جمع کل پرداخت ترکیبی', afterValue: formatToman(splitTotal), isChanged: true },
          ],
        });
        for (let i = 0; i < legs.length; i += 1) {
          const leg = legs[i];
          const savedLeg = await upsertFinancial(
            {
              patientId: pat?.id ?? '',
              patientName: pat?.fullName ?? '',
              doctorName: finDoctorName,
              toothPalmer: finTooth,
              kind: leg.kind,
              title: `${baseTitle} (${leg.label})`,
              amount: leg.amount,
              issueDateKey: today,
              dueDateKey: leg.dueDateKey,
              status: leg.kind === 'payment' ? 'paid' : 'pending',
              paymentMethod: leg.method,
              bankAccountId: leg.accountId,
              bankAccountName: leg.accountId
                ? bankAccounts.find((b) => b.id === leg.accountId)?.label
                : undefined,
              bankName: leg.bankName || '',
              checkNumber: leg.checkNumber || '',
              sayadiId: leg.sayadiId,
              sayadiStatus:
                leg.kind === 'check'
                  ? leg.sayadiId
                    ? 'registered'
                    : 'unregistered'
                  : undefined,
              receiptPhotoDataUrl: i === 0 && finReceiptPhoto ? finReceiptPhoto : undefined,
              reminderDaysBefore: leg.kind === 'check' ? finRemDays : 0,
              notes: 'پرداخت ترکیبی (Split)',
            },
            { skipConfirmation: true }
          );
          createdLegIds.push(savedLeg.id);
        }
        recordSubmissionFingerprint('financial', splitFpKey);
        setFinModalOpen(false);
        setSplitPosAmount(0);
        setSplitTransferAmount(0);
        setSplitCashAmount(0);
        setSplitCheckAmount(0);
        setSplitCheckNo('');
        setSplitCheckSayadiId('');
        setFinReceiptPhoto('');
        setFinSplitMode('single');
        setFeedback(`پرداخت ترکیبی (${toPersianDigits(legs.length)} ردیف) برای ${pat?.fullName} ثبت شد.`);
      } catch (err) {
        if (err instanceof Error && err.message === 'CANCELLED') return;
        for (const rollbackId of createdLegIds) {
          try {
            await deleteFinancial(rollbackId);
          } catch {
            // Best-effort rollback for partial split legs
          }
        }
        setFinFormError(
          createdLegIds.length > 0
            ? 'یکی از ردیف‌های پرداخت ترکیبی ثبت نشد و ردیف‌های قبلی برگردانده شدند. لطفاً دوباره تلاش کنید.'
            : 'ثبت پرداخت ترکیبی تکمیل نشد. لطفاً دوباره تلاش کنید.'
        );
      } finally {
        finSubmitLockRef.current = false;
        setIsSavingFin(false);
      }
      return;
    }

    if ((finKind === 'payment' || finKind === 'expense') && !finPaymentMethod) {
      setFinFormError('انتخاب روش پرداخت الزامی است.');
      return;
    }
    if (finKind === 'expense' && !finExpenseCategory) {
      setFinFormError('انتخاب دسته‌بندی هزینه الزامی است.');
      return;
    }
    if (finAmount <= 0) {
      setFinFormError('مبلغ سند باید بیشتر از صفر باشد.');
      return;
    }
    if (!finTitle.trim()) {
      setFinFormError('وارد کردن عنوان سند الزامی است.');
      return;
    }
    if ((finKind === 'check' || finKind === 'guarantee_check') && (!finBank.trim() || !finCheckNo.trim())) {
      setFinFormError('برای ثبت چک، وارد کردن نام بانک و شماره چک / صیاد الزامی است.');
      return;
    }
    if (finKind === 'promissory_note' && (!finCheckNo.trim() || !finGuarantorName.trim())) {
      setFinFormError('برای ثبت سفته، وارد کردن شماره سفته و نام ضامن الزامی است.');
      return;
    }
    if (finKind === 'payment' && !replacingCheckId && pat && finAmount > 0) {
      const normTitle = normalizePersianSearch(finTitle.trim());
      const dupPay = financials.find(
        (f) =>
          f.kind === 'payment' &&
          f.status !== 'returned' &&
          f.status !== 'bounced' &&
          f.patientId === pat.id &&
          f.amount === finAmount &&
          (f.dueDateKey || f.issueDateKey) === finDueDate &&
          ((finPaymentMethod && f.paymentMethod === finPaymentMethod) ||
            (Boolean(normTitle) && normalizePersianSearch(f.title || '') === normTitle))
      );
      if (dupPay) {
        const who = dupPay.recordedByName || dupPay.doctorName || 'یکی از پرسنل';
        setFinFormError(
          `این پرداخت قبلاً توسط «${who}» در همین تاریخ ثبت شده است (جلوگیری از ثبت و مبلغ تکراری).`
        );
        return;
      }
    }
    const fpKey = `${finKind}|${pat?.id || finPatientId || 'clinic'}|${finAmount}|${finDueDate}|${finTitle.trim()}`;
    if (!replacingCheckId && isDuplicateSubmission('financial', fpKey, 90_000)) {
      setFinFormError('این سند همین لحظه ثبت شده است (جلوگیری از ثبت تکراری).');
      return;
    }

    if (finKind === 'guarantee_check' && finBackedTotal > 0) {
      const minRequired = requiredGuaranteeForAmount(finBackedTotal);
      if (finAmount < minRequired) {
        setFinFormError(
          `خطای چک ضمانت: مبلغ چک ضمانت باید حداقل ۱۲۰٪ مبلغ برآورد اولیه (${formatToman(minRequired)}) باشد.`
        );
        return;
      }
    }

    if (finKind === 'installment') {
      if (netInstallmentPrincipal <= 0) {
        setFinFormError('مبلغ خالص تقسیط (پس از کسر پیش‌پرداخت) باید بیشتر از صفر باشد.');
        return;
      }
      if (selectedPatientCoverage) {
        const checkRes = validateNewCommitmentAgainstGuarantee({
          coverage: selectedPatientCoverage,
          addedDebtOrInstallment: netInstallmentPrincipal,
          requireGuarantee: finRequireGuaranteeCheck || finIsOnAccount,
        });
        if (!checkRes.ok) {
          setFinFormError(checkRes.error);
          return;
        }
      }

      const planId = securePrefixedId('plan', 8);
      const totalMonths = autoMonthlySchedule.length;
      const baseTitle = finTitle.trim() || 'قسط درمان';

      await requestTwoStepConfirmation({
        kind: 'create',
        moduleLabel: 'مالی و اقساط ماهانه',
        actionTitle: `تأیید نهایی طرح اقساط ${toPersianDigits(totalMonths)} ماهه`,
        summaryText: `بیمار: ${pat?.fullName} · مبلغ کل: ${formatToman(finAmount)}${finDownPayment > 0 ? ` · پیش‌پرداخت: ${formatToman(finDownPayment)}` : ''}`,
        fields: [
          { label: 'نام بیمار', afterValue: pat?.fullName ?? '—' },
          { label: 'پزشک معالج', afterValue: finDoctorName },
          { label: 'عنوان طرح', afterValue: baseTitle },
          { label: 'مبلغ کل قرارداد', afterValue: formatToman(finAmount), isChanged: true },
          ...(finDownPayment > 0
            ? [{ label: 'پیش‌پرداخت نقدی/کارتی', afterValue: formatToman(finDownPayment), isChanged: true }]
            : []),
          { label: 'مانده تقسیط‌شده', afterValue: formatToman(netInstallmentPrincipal) },
          {
            label: 'تعداد و مبلغ هر قسط',
            afterValue: `${toPersianDigits(totalMonths)} قسط · حدود ${formatToman(autoMonthlySchedule[0]?.amount ?? 0)}`,
            isChanged: true,
          },
          { label: 'تاریخ شروع اقساط', afterValue: formatJalaliDisplay(finDueDate) },
        ],
      });

      if (finDownPayment > 0 && pat) {
        await upsertFinancial(
          {
            patientId: pat.id,
            patientName: pat.fullName,
            doctorName: finDoctorName,
            toothPalmer: finTooth,
            kind: 'payment',
            title: `پیش‌پرداخت / علی‌الحساب: ${baseTitle}`,
            amount: finDownPayment,
            issueDateKey: today,
            dueDateKey: today,
            status: 'paid',
            paymentMethod: 'pos',
            bankName: '',
            checkNumber: '',
            isOnAccount: finIsOnAccount || undefined,
            reminderDaysBefore: 0,
            notes: `پیش‌پرداخت طرح ${toPersianDigits(totalMonths)} ماهه`,
          },
          { skipConfirmation: true }
        );
      }

      const activeGuaranteeId = selectedPatientCoverage?.heldGuarantees[0]?.id;
      for (let i = 0; i < autoMonthlySchedule.length; i += 1) {
        const item = autoMonthlySchedule[i];
        await upsertFinancial(
          {
            patientId: pat?.id ?? '',
            patientName: pat?.fullName ?? '',
            doctorName: finDoctorName,
            toothPalmer: finTooth,
            kind: 'installment',
            title: `${baseTitle} — قسط ${toPersianDigits(item.index)} از ${toPersianDigits(totalMonths)}`,
            amount: item.amount,
            issueDateKey: today,
            dueDateKey: item.dueDateKey,
            status: 'pending',
            bankName: '',
            checkNumber: '',
            isOnAccount: finIsOnAccount || undefined,
            guaranteeCheckId: activeGuaranteeId,
            installmentPlanId: planId,
            installmentTotalCount: totalMonths,
            installmentPaidCount: 0,
            installmentAmountEach: item.amount,
            reminderDaysBefore: finRemDays,
            notes: finIsOnAccount ? 'تقسیط علی‌الحساب ماهانه' : 'تقسیط خودکار ماهانه',
          },
          { skipConfirmation: true }
        );
      }

      setFinModalOpen(false);
      setFeedback(
        `${toPersianDigits(totalMonths)} قسط ماهانه به صورت خودکار برای ${pat?.fullName} ثبت شد.`
      );
      setFinDownPayment(0);
      setFinIsOnAccount(false);
      return;
    }

    const cleanSayadi = normalizeSayadiId(finSayadiId);
    if (
      (finKind === 'check' || finKind === 'guarantee_check') &&
      cleanSayadi.length > 0 &&
      !isValidSayadiIdFormat(cleanSayadi)
    ) {
      setFinFormError('شناسه صیادی در صورت ثبت باید دقیقاً ۱۶ رقم معتبر باشد.');
      return;
    }
    if (
      (finKind === 'check' || finKind === 'guarantee_check') &&
      cleanSayadi.length > 0 &&
      financials.some(
        (f) =>
          f.id !== replacingCheckId &&
          (f.kind === 'check' || f.kind === 'guarantee_check') &&
          f.status !== 'returned' &&
          f.sayadiStatus !== 'replaced' &&
          normalizeSayadiId(f.sayadiId || '') === cleanSayadi
      )
    ) {
      setFinFormError('این شناسه صیادی قبلاً برای چک فعال دیگری ثبت شده است.');
      return;
    }
    if (
      (finKind === 'check' || finKind === 'guarantee_check') &&
      finCheckNo.trim() &&
      finBank.trim() &&
      financials.some(
        (f) =>
          f.id !== replacingCheckId &&
          (f.kind === 'check' || f.kind === 'guarantee_check') &&
          f.status !== 'returned' &&
          f.sayadiStatus !== 'replaced' &&
          String(f.checkNumber || '').trim() === finCheckNo.trim() &&
          String(f.bankName || '').trim() === finBank.trim()
      )
    ) {
      setFinFormError('چک دیگری با همین شماره چک و نام بانک قبلاً در سیستم ثبت شده است.');
      return;
    }
    finSubmitLockRef.current = true;
    setIsSavingFin(true);
    finTrust.markSubmitting();
    try {
      const saved = await upsertFinancial({
        patientId: finKind === 'expense' ? '' : pat?.id ?? '',
        patientName: finKind === 'expense' ? 'هزینه مطب' : pat?.fullName ?? '',
        doctorName: finKind === 'expense' ? defaultDoctorNameForStaff : finDoctorName,
        toothPalmer: finKind === 'expense' ? 'مطب' : finTooth,
        kind: finKind,
        title: finTitle.trim() || FIN_KIND_LABELS[finKind],
        amount: finAmount,
        issueDateKey: today,
        dueDateKey: finDueDate,
        status: finKind === 'payment' || finKind === 'expense' ? 'paid' : 'pending',
        paymentMethod:
          (finKind === 'payment' || finKind === 'expense') && finPaymentMethod
            ? finPaymentMethod
            : undefined,
        bankAccountId:
          (finKind === 'payment' || finKind === 'expense') && finBankAccountId
            ? finBankAccountId
            : undefined,
        bankAccountName:
          (finKind === 'payment' || finKind === 'expense') && finBankAccountId
            ? bankAccounts.find((b) => b.id === finBankAccountId)?.label
            : undefined,
        expenseCategory: finKind === 'expense' && finExpenseCategory ? finExpenseCategory : undefined,
        bankName: finKind === 'check' || finKind === 'guarantee_check' ? finBank : '',
        checkNumber:
          finKind === 'check' || finKind === 'guarantee_check' || finKind === 'promissory_note'
            ? finCheckNo
            : '',
        sayadiId:
          (finKind === 'check' || finKind === 'guarantee_check') && cleanSayadi
            ? cleanSayadi
            : undefined,
        sayadiStatus:
          finKind === 'check' || finKind === 'guarantee_check' ? finSayadiStatus : undefined,
        checkStage:
          finKind === 'check' || finKind === 'guarantee_check' ? finCheckStage : undefined,
        isOnAccount:
          finKind === 'check' && (finIsOnAccount || finCheckStage === 'on_account')
            ? true
            : undefined,
        backedTotalAmount:
          finKind === 'guarantee_check' && finBackedTotal > 0 ? finBackedTotal : undefined,
        guarantorName: finKind === 'promissory_note' ? finGuarantorName.trim() : undefined,
        guarantorPhone: finKind === 'promissory_note' ? finGuarantorPhone.trim() : undefined,
        receiptPhotoDataUrl: finReceiptPhoto || undefined,
        reminderDaysBefore: finRemDays,
        notes: replacingCheckId ? 'چک جایگزین' : '',
      });
      if (replacingCheckId) {
        const oldCheck = financials.find((x) => x.id === replacingCheckId);
        if (oldCheck) {
          await upsertFinancial(
            {
              ...oldCheck,
              status: 'returned',
              sayadiStatus: 'replaced',
              replacedByCheckId: saved.id,
            },
            { skipConfirmation: true }
          );
        }
        setReplacingCheckId(null);
        setFinModalOpen(false);
        setFeedback('چک جایگزین ثبت و چک قبلی جایگزین شد.');
      } else {
        setFinModalOpen(false);
        setFeedback(`${FIN_KIND_LABELS[finKind]} ثبت شد.`);
      }
      finTrust.markCommitted(false);
      if (finColorTag !== 'none') {
        setRecordColorTag(saved.id, finColorTag);
      }
      setFinGuarantorName('');
      setFinGuarantorPhone('');
      setFinSayadiId('');
      setFinSayadiStatus('unregistered');
      setFinIsOnAccount(false);
      setFinReceiptPhoto('');
      setFinColorTag('none');
    } catch (err) {
      const mapped = finTrust.markError(err, 'ثبت سند مالی تکمیل نشد. لطفاً دوباره تلاش کنید.');
      if (mapped.state === 'CANCELLED') return;
      setFinFormError(mapped.message);
    } finally {
      finSubmitLockRef.current = false;
      setIsSavingFin(false);
    }
  };

  // Two-way sync: when a Check or Installment linked to a patient's Implant Case is cleared in the Finance module,
  // automatically record the payment in the ImplantCase's sessionPayments and paidAmount with exact linkedFinancialId deduplication!
  const syncClearedFinancialToImplant = async (
    f: FinancialItem,
    clearedAmount: number,
    linkedFinancialIdOverride?: string,
    method = f.paymentMethod
  ) => {
    if (clearedAmount <= 0 || (f.kind !== 'check' && f.kind !== 'installment')) return;
    const matchedImp = resolveImplant(implants, f);
    if (!matchedImp) return;
    const linkId = linkedFinancialIdOverride || f.id;
    const alreadySynced = (matchedImp.sessionPayments || []).some(
      (sp) => sp.linkedFinancialId === linkId || sp.linkedFinancialId === f.id
    );
    if (alreadySynced) return;

    const newSessionPay = {
      id: securePrefixedId('pay-fin', 8),
      stageTag: matchedImp.stage,
      sessionTitle: `وصول ${f.kind === 'check' ? 'چک صیادی' : 'قسط'}: ${f.title}`,
      amount: clearedAmount,
      dateKey: today,
      paymentMethod: method,
      doctorName: f.doctorName || matchedImp.doctorName,
      linkedFinancialId: linkId,
      note: f.checkNumber ? `شماره سند: ${f.checkNumber}` : 'تسویه‌شده از ماژول مالی',
    };
    const nextPayments = [...(matchedImp.sessionPayments || []), newSessionPay];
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
      throw new ImplantAllocationError();
    }
  };

  const handlePayOneInstallment = async (
    f: FinancialItem,
    methodOverride?: 'pos' | 'transfer' | 'cash'
  ) => {
    if (installmentPayLockRef.current) return;
    if (f.status === 'paid') {
      setErrorFeedback('این قسط قبلاً تسویه شده است.');
      return;
    }
    const payMethod = methodOverride || instPayMethod || 'pos';
    installmentPayLockRef.current = true;
    try {
      if (f.installmentPlanId) {
        const dueRemaining = installmentStep(f).amount;
        const createdPay = await upsertFinancial(
          {
            patientId: f.patientId,
            patientName: f.patientName,
            doctorName: f.doctorName || defaultDoctorNameForStaff,
            toothPalmer: f.toothPalmer || '',
            kind: 'payment',
            title: `پرداخت ${f.title}`,
            amount: dueRemaining,
            issueDateKey: today,
            dueDateKey: today,
            status: 'paid',
            paymentMethod: payMethod,
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes: `وصول قسط سررسید ${formatJalaliDisplay(f.dueDateKey)} (${PAYMENT_METHOD_LABELS[payMethod]})`,
          },
          { collect: f }
        );
        await syncClearedFinancialToImplant(f, dueRemaining, createdPay.id, createdPay.paymentMethod);
        setFeedback('درخواست ثبت قسط انجام شد. وضعیت همگام‌سازی سند را بررسی کنید.');
        return;
      }

      const totalCount = Math.max(1, f.installmentTotalCount ?? 1);
      const paidCount = Math.min(totalCount, f.installmentPaidCount ?? 0);
      const nextPaid = paidCount + 1;
      const stepAmount = installmentStep(f).amount;
      const createdPay = await upsertFinancial(
        {
          patientId: f.patientId,
          patientName: f.patientName,
          doctorName: f.doctorName || defaultDoctorNameForStaff,
          toothPalmer: f.toothPalmer || '',
          kind: 'payment',
          title: `پرداخت قسط ${toPersianDigits(nextPaid)} از ${toPersianDigits(totalCount)} (${f.title})`,
          amount: stepAmount,
          issueDateKey: today,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: payMethod,
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: `وصول قسط ${f.title} (${PAYMENT_METHOD_LABELS[payMethod]})`,
        },
        { collect: f }
      );
      await syncClearedFinancialToImplant(f, stepAmount, createdPay.id, createdPay.paymentMethod);
      setFeedback('درخواست ثبت قسط انجام شد. وضعیت همگام‌سازی سند را بررسی کنید.');
    } catch (err) {
      if (err instanceof Error && err.message === 'COLLECTION_PENDING') {
        setErrorFeedback('درخواست در صف است. برای تأیید وصول منتظر همگام‌سازی بمانید.');
      } else if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback(err instanceof ImplantAllocationError ? err.message : 'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.');
      }
    } finally {
      installmentPayLockRef.current = false;
    }
  };

  const handleConfirmSpendCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (spendCheckLockRef.current) return;
    if (!endorsingCheck || !endorseRecipient.trim()) {
      setErrorFeedback('لطفاً نام گیرنده یا لابراتوار مقصد چک را وارد کنید.');
      return;
    }
    if (
      endorsingCheck.status === 'bounced' ||
      endorsingCheck.status === 'returned' ||
      endorsingCheck.status === 'paid' ||
      Boolean(endorsingCheck.endorsedTo)
    ) {
      setErrorFeedback('این چک به‌دلیل وضعیت فعلی (برگشتی، عودت‌داده‌شده، وصول‌شده یا خرج‌شده) قابل خرج‌کرد نیست.');
      return;
    }
    spendCheckLockRef.current = true;
    try {
      const linkedLab = endorseLabOrderId
        ? labOrders.find((l) => l.id === endorseLabOrderId)
        : undefined;
      const finalRecipient = linkedLab
        ? `لابراتوار ${linkedLab.labName} (${linkedLab.patientName})`
        : endorseRecipient.trim();

      await upsertFinancial({
        ...endorsingCheck,
        status: 'paid',
        endorsedTo: finalRecipient,
        spentDateKey: today,
        notes: endorsingCheck.notes
          ? `${endorsingCheck.notes} · خرج‌شده به ${finalRecipient}`
          : `خرج‌شده به ${finalRecipient}`,
      });
      if (linkedLab) {
        try {
          await upsertLabOrder(
            {
              ...linkedLab,
              paymentStatus: 'paid',
              linkedFinancialId: endorsingCheck.id,
            },
            { skipConfirmation: true }
          );
        } catch {
          setErrorFeedback('چک خرج شد ولی همگام‌سازی وضعیت پرداخت لابراتوار انجام نشد.');
        }
      }
      await syncClearedFinancialToImplant(endorsingCheck, endorsingCheck.amount, endorsingCheck.id);
      setFeedback(
        linkedLab
          ? `چک ${endorsingCheck.patientName} به «${finalRecipient}» خرج شد و تسویه لابراتوار نیز ثبت گردید.`
          : `چک ${endorsingCheck.patientName} به «${finalRecipient}» خرج و با پرونده بیمار همگام‌سازی شد.`
      );
      setEndorsingCheck(null);
      setEndorseLabOrderId('');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback(err instanceof ImplantAllocationError ? err.message : 'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.');
      }
    } finally {
      spendCheckLockRef.current = false;
    }
  };

  const computeTreatmentDoctorShare = (
    doc: DoctorShareReportRow['doc'],
    t: Treatment
  ): number => {
    const netBase = Math.max(
      0,
      Math.round(
        (t.finalPrice || 0) -
          (t.labCost || 0) -
          (t.materialCost || 0) -
          (t.otherCost || 0)
      )
    );
    if (doc.shareModel === 'owner_full') return netBase;
    if (doc.shareModel === 'net_half') return Math.round(netBase / 2);
    if (doc.shareModel === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(doc.sharePercent) || 0));
      return Math.round((netBase * pct) / 100);
    }
    return Math.max(0, Math.round(Number(doc.fixedSurgeryFee) || 0));
  };

  const openDoctorSettlementSlip = (row: DoctorShareReportRow) => {
    const docTrts = row.docCompletedTreatments;
    const performedImplants = row.docImplantItems.filter((x) => x.row.isPerformed);
    const docPayouts = row.docPayouts;

    const workRows = [
      ...docTrts.map((t, idx) => {
        const formatted = formatTreatmentInvoiceDetail(t);
        const fp = Math.max(0, t.finalPrice || 0);
        const paid = Math.max(0, t.paidAmount || 0);
        const lc = Math.max(0, t.labCost || 0);
        return {
          rowNum: idx + 1,
          dateLabel: formatJalaliDisplay(t.dateKey),
          patientName: t.patientName,
          toothPalmer: t.toothPalmer || undefined,
          workTitle: formatted.fullTitle,
          detail: formatted.detailSubtitle,
          feeAmount: fp,
          paidAmount: paid,
          labCost: lc,
          doctorShare: computeTreatmentDoctorShare(row.doc, t),
        };
      }),
      ...performedImplants.map((im, idx) => ({
        rowNum: docTrts.length + idx + 1,
        dateLabel: formatJalaliDisplay(im.row.dateKey || ''),
        patientName: im.patientName,
        toothPalmer: im.toothPalmer || undefined,
        workTitle: `ایمپلنت ${im.brand} — ${im.row.item.title}`,
        detail:
          im.row.fixtureOwnerCost > 0
            ? `هزینه فیکسچر (با مطب): ${formatToman(im.row.fixtureOwnerCost)}`
            : undefined,
        feeAmount: Math.max(0, im.row.patientFee || 0),
        paidAmount: Math.max(0, im.row.patientFee || 0),
        labCost: Math.max(0, im.row.labCost || 0),
        doctorShare: Math.max(0, im.row.doctorShare || 0),
      })),
    ];

    const payoutRows = docPayouts.map((po, idx) => ({
      rowNum: idx + 1,
      dateLabel: formatJalaliDisplay(po.dueDateKey || po.issueDateKey || ''),
      methodLabel: PAYMENT_METHOD_LABELS[po.paymentMethod || 'transfer'],
      reference: [po.bankAccountName, po.notes].filter(Boolean).join(' · ') || po.title,
      amount: Math.max(0, po.amount || 0),
    }));

    const settlementStatus: 'settled' | 'partial' | 'unsettled' =
      row.doctorShare > 0 && row.remainingPayableToDoctor === 0
        ? 'settled'
        : row.doctorPaidOut > 0
        ? 'partial'
        : row.doctorShare === 0
        ? 'settled'
        : 'unsettled';

    setPrintSlip({
      kind: 'doctor_statement',
      title: `صورت‌حساب کارکرد و تسویه پزشک (${perfScope === 'month' ? perfMonthLabel : 'کل دوره'})`,
      slipNumber: `DR-${row.doc.id.slice(-4).toUpperCase()}-${today.replace(/\//g, '')}`,
      dateKey: today,
      periodRangeText: perfRangeText,
      settlementStatus,
      calculationFormula: row.calculationFormula,
      patientName: row.doc.name,
      doctorName: row.doc.name,
      workRows,
      payoutRows,
      rows: [
        { label: 'مدل سهم‌بندی', value: SHARE_MODEL_LABELS[row.doc.shareModel] },
        { label: 'تعداد کار انجام‌شده', value: `${toPersianDigits(row.completedCount)} مورد` },
        { label: 'جمع کل کارکرد انجام‌شده', value: formatToman(row.gross) },
        { label: 'کسر هزینه لابراتوار', value: formatToman(row.lab) },
        ...(row.materials > 0
          ? [{ label: 'کسر مواد مصرفی', value: formatToman(row.materials) }]
          : []),
        ...(row.other > 0 ? [{ label: 'کسر سایر هزینه‌ها', value: formatToman(row.other) }] : []),
        ...(row.ownerFixtureCostBorne > 0
          ? [{ label: 'هزینه فیکسچر ایمپلنت (۱۰۰٪ با مطب)', value: formatToman(row.ownerFixtureCostBorne) }]
          : []),
        {
          label: 'سهم نهایی پزشک (مستقل از بدهی/چک بیمار)',
          value: formatToman(row.doctorShare),
          highlight: 'success',
        },
        { label: 'جمع مبالغ واریزشده در این ماه', value: formatToman(row.doctorPaidOut) },
      ],
      totalAmount: row.doctorShare,
      labCostTotal: row.lab,
      netBaseTotal: row.net,
      paidAmount: row.doctorPaidOut,
      balanceAmount: row.remainingPayableToDoctor,
      notes:
        'سهم پزشک منحصراً بر اساس کارهای انجام‌شده از اول تا پایان ماه محاسبه شده و مستقل از بدهی، چک یا اقساط بیماران است.',
    });
  };

  const uniqueLabNames = useMemo(
    () =>
      Array.from(
        new Set(labOrders.map((l) => l.labName?.trim()).filter((x): x is string => Boolean(x)))
      ),
    [labOrders]
  );

  const getLabPeriodStats = (labNameInput: string) => {
    const targetLab = labNameInput || uniqueLabNames[0] || '';
    const orders = labOrders
      .filter((l) => {
        if ((l.labName || '').trim() !== targetLab) return false;
        if (perfScope === 'all') return true;
        const p = parseJalaliKey(l.sendDateKey || l.dueDateKey);
        return p.jy === perfYear && p.jm === perfMonth;
      })
      .sort((a, b) => (a.sendDateKey || '').localeCompare(b.sendDateKey || ''));
    const totalCost = orders.reduce((s, l) => s + Math.max(0, l.cost || 0), 0);
    const paidCost = orders
      .filter((l) => l.paymentStatus === 'paid')
      .reduce((s, l) => s + Math.max(0, l.cost || 0), 0);
    const unpaidOrders = orders.filter((l) => l.paymentStatus !== 'paid' && (l.cost || 0) > 0);
    const unpaidCost = unpaidOrders.reduce((s, l) => s + Math.max(0, l.cost || 0), 0);
    return { targetLab, orders, totalCost, paidCost, unpaidOrders, unpaidCost };
  };

  const handleSettleLabMonth = async (labNameInput: string) => {
    const stats = getLabPeriodStats(labNameInput);
    if (!stats.targetLab || stats.unpaidOrders.length === 0 || settlingLabMonth || labMonthSettleLockRef.current) return;
    const periodLabel = perfScope === 'month' ? perfMonthLabel : 'کل دوره';
    const monthKey =
      perfScope === 'month'
        ? `${perfYear}-${String(perfMonth).padStart(2, '0')}`
        : undefined;
    labMonthSettleLockRef.current = true;
    setSettlingLabMonth(true);
    try {
      await requestTwoStepConfirmation({
        kind: 'create',
        moduleLabel: 'تسویه ماهانه لابراتوار',
        actionTitle: `تسویه «${stats.targetLab}» (${periodLabel})`,
        summaryText: `${toPersianDigits(stats.unpaidOrders.length)} سفارش پرداخت‌نشده · جمع قابل پرداخت: ${formatToman(stats.unpaidCost)}`,
        fields: stats.unpaidOrders.slice(0, 8).map((o) => ({
          label: `${o.patientName} — ${o.workType}`,
          afterValue: formatToman(o.cost || 0),
          isChanged: true,
        })),
      });
      await upsertFinancial(
        {
          patientId: '',
          patientName: `لابراتوار ${stats.targetLab}`,
          doctorName: '',
          toothPalmer: 'لابراتوار',
          kind: 'expense',
          subType: 'lab_payment',
          expenseCategory: 'lab',
          payrollMonthKey: monthKey,
          title: `تسویه ماهانه لابراتوار ${stats.targetLab} (${periodLabel})`,
          amount: stats.unpaidCost,
          issueDateKey: today,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: 'transfer',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: `تسویه ${toPersianDigits(stats.unpaidOrders.length)} سفارش (${perfRangeText})`,
        },
        { skipConfirmation: true }
      );
      for (const ord of stats.unpaidOrders) {
        await upsertLabOrder(
          {
            ...ord,
            paymentStatus: 'paid',
            paidDateKey: today,
          },
          { skipConfirmation: true }
        );
      }
      triggerHaptic('success');
      setFeedback(
        `حساب لابراتوار «${stats.targetLab}» (${periodLabel}) به مبلغ ${shortToman(stats.unpaidCost)} تسویه کامل شد.`
      );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('تسویه ماهانه لابراتوار تکمیل نشد.');
      }
    } finally {
      labMonthSettleLockRef.current = false;
      setSettlingLabMonth(false);
    }
  };

  const openLabMonthlyStatement = (labNameInput: string) => {
    const { targetLab, orders, totalCost, paidCost, unpaidCost } = getLabPeriodStats(labNameInput);
    if (!targetLab) {
      setErrorFeedback('سفارش لابراتواری برای صدور صورت‌حساب ثبت نشده است.');
      return;
    }

    const workRows = orders.map((l, idx) => ({
      rowNum: idx + 1,
      dateLabel: formatJalaliDisplay(l.sendDateKey || l.dueDateKey),
      patientName: l.patientName,
      toothPalmer: l.toothPalmer || undefined,
      workTitle: `${l.workType}${l.shade ? ` (${l.shade})` : ''}`,
      doctorName: l.doctorName,
      feeAmount: Math.max(0, l.cost || 0),
      paidAmount: l.paymentStatus === 'paid' ? Math.max(0, l.cost || 0) : 0,
      labCost: Math.max(0, l.cost || 0),
      isPaid: l.paymentStatus === 'paid',
      statusLabel: l.paymentStatus === 'paid' ? 'تسویه شد' : 'پرداخت‌نشده',
    }));

    const settlementStatus: 'settled' | 'partial' | 'unsettled' =
      totalCost === 0 || unpaidCost === 0
        ? 'settled'
        : paidCost > 0
        ? 'partial'
        : 'unsettled';

    setPrintSlip({
      kind: 'lab_statement',
      title: `صورت‌حساب تسویه لابراتوار (${perfScope === 'month' ? perfMonthLabel : 'کل دوره'})`,
      slipNumber: `LAB-${today.replace(/\//g, '')}`,
      dateKey: today,
      periodRangeText: perfRangeText,
      settlementStatus,
      patientName: `لابراتوار ${targetLab}`,
      workRows,
      rows: [
        { label: 'نام لابراتوار', value: targetLab },
        { label: 'تعداد سفارش‌ها', value: `${toPersianDigits(orders.length)} سفارش` },
        { label: 'جمع کل هزینه لابراتوار', value: formatToman(totalCost) },
        { label: 'تسویه‌شده', value: formatToman(paidCost), highlight: 'success' },
        {
          label: 'مانده قابل پرداخت به لابراتوار',
          value: formatToman(unpaidCost),
          highlight: unpaidCost > 0 ? 'danger' : 'success',
        },
      ],
      totalAmount: totalCost,
      paidAmount: paidCost,
      balanceAmount: unpaidCost,
    });
  };

  const handleConfirmDoctorPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (docPayoutLockRef.current) return;
    if (!settlingDocRow || settleAmount <= 0 || !Number.isInteger(settleAmount) || !settleMethod) {
      setErrorFeedback(
        !settleMethod
          ? 'لطفاً روش پرداخت تسویه پزشک را انتخاب کنید.'
          : 'مبلغ تسویه باید عدد صحیح و بزرگ‌تر از صفر باشد.'
      );
      return;
    }
    docPayoutLockRef.current = true;
    try {
      const periodLabel = perfScope === 'month' ? perfMonthLabel : 'کل دوره';
      const monthKey =
        perfScope === 'month'
          ? `${perfYear}-${String(perfMonth).padStart(2, '0')}`
          : undefined;
      const chosenAcc = bankAccounts.find((a) => a.id === settleBankAccountId);
      const chosenDate = settleDateKey || today;
      await upsertFinancial({
        patientId: '',
        patientName: `تسویه ${settlingDocRow.doc.name}`,
        doctorName: settlingDocRow.doc.name,
        toothPalmer: 'مطب',
        kind: 'expense',
        subType: 'doctor_payout',
        expenseCategory: 'payroll',
        staffMemberId: settlingDocRow.doc.id,
        payrollMonthKey: monthKey,
        title: `تسویه پزشک — ${settlingDocRow.doc.name} (${periodLabel})`,
        amount: settleAmount,
        issueDateKey: chosenDate,
        dueDateKey: chosenDate,
        status: 'paid',
        paymentMethod: settleMethod,
        bankAccountId: chosenAcc?.id,
        bankAccountName: chosenAcc?.label,
        bankName: chosenAcc?.bankName || '',
        checkNumber: '',
        reminderDaysBefore: 0,
        notes: settleNote.trim() || `پرداخت سهم کارکرد انجام‌شده (${periodLabel})`,
      });
      triggerHaptic('success');
      setFeedback(
        `مبلغ ${shortToman(settleAmount)} بابت تسویه حساب ${settlingDocRow.doc.name} (${periodLabel}) در تاریخ ${formatJalaliDisplay(chosenDate)} ثبت شد.`
      );
      setSettlingDocRow(null);
      setSettleAmount(0);
      setSettleMethod('');
      setSettleNote('');
      setSettleBankAccountId('');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت تسویه پزشک تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      docPayoutLockRef.current = false;
    }
  };

  const handleBatchMonthEndDoctorSettlement = async (rowsToSettle: DoctorShareReportRow[]) => {
    const actionable = rowsToSettle.filter(
      (r) => r.remainingPayableToDoctor > 0 && r.doc.shareModel !== 'owner_full'
    );
    if (actionable.length === 0 || batchSettlingDocs || batchDocSettleLockRef.current) return;
    const periodLabel = perfScope === 'month' ? perfMonthLabel : 'کل دوره';
    const monthKey =
      perfScope === 'month'
        ? `${perfYear}-${String(perfMonth).padStart(2, '0')}`
        : undefined;
    const totalBatch = actionable.reduce((s, r) => s + r.remainingPayableToDoctor, 0);
    batchDocSettleLockRef.current = true;
    setBatchSettlingDocs(true);
    try {
      await requestTwoStepConfirmation({
        kind: 'create',
        moduleLabel: 'تسویه ماهانه پزشکان سر هر ماه',
        actionTitle: `تأیید تسویه پایان ماه (${periodLabel})`,
        summaryText: `${toPersianDigits(actionable.length)} پزشک همکار · جمع قابل پرداخت: ${formatToman(totalBatch)}`,
        fields: actionable.map((r) => ({
          label: r.doc.name,
          afterValue: formatToman(r.remainingPayableToDoctor),
          isChanged: true,
        })),
      });
      for (const r of actionable) {
        await upsertFinancial(
          {
            patientId: '',
            patientName: `تسویه ${r.doc.name}`,
            doctorName: r.doc.name,
            toothPalmer: 'مطب',
            kind: 'expense',
            subType: 'doctor_payout',
            expenseCategory: 'payroll',
            staffMemberId: r.doc.id,
            payrollMonthKey: monthKey,
            title: `تسویه پایان ماه پزشک — ${r.doc.name} (${periodLabel})`,
            amount: r.remainingPayableToDoctor,
            issueDateKey: today,
            dueDateKey: today,
            status: 'paid',
            paymentMethod: 'transfer',
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes: `تسویه کامل پایان ماه (${periodLabel})`,
          },
          { skipConfirmation: true }
        );
      }
      triggerHaptic('success');
      setFeedback(
        `تسویه پایان ماه ${toPersianDigits(actionable.length)} پزشک (${formatToman(totalBatch)}) با موفقیت ثبت شد.`
      );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت تسویه گروهی پایان ماه تکمیل نشد.');
      }
    } finally {
      batchDocSettleLockRef.current = false;
      setBatchSettlingDocs(false);
    }
  };

  const handleReturnGuaranteeCheck = async (f: FinancialItem) => {
    if (guaranteeReturnLockRef.current) return;
    const cov = evaluatePatientGuaranteeCoverage({
      patientId: f.patientId,
      patientName: f.patientName,
      financials,
      treatments,
      implants,
    });
    if (!cov.canReturnGuarantee) {
      setErrorFeedback(
        `امکان عودت چک ضمانت ${f.patientName} نیست (${formatGuaranteeReturnBlockers(cov)}) و چک باید نزد مطب بماند.`
      );
      return;
    }
    guaranteeReturnLockRef.current = true;
    try {
      await upsertFinancial({ ...f, status: 'returned' });
      setFeedback(`چک ضمانت ${f.patientName} پس از تسویه کامل عودت داده شد.`);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ثبت عودت چک ضمانت تکمیل نشد؛ لطفاً دوباره تلاش کنید.');
      }
    } finally {
      guaranteeReturnLockRef.current = false;
    }
  };

  const handleSaveCustomReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (remSubmitLockRef.current) return;
    remTrust.markValidating();
    if (!remTitle.trim() || !remCategory || !remPriority) {
      remTrust.markValidationError('لطفاً عنوان، بخش و اولویت یادآوری را انتخاب کنید.');
      setErrorFeedback('لطفاً عنوان، بخش و اولویت یادآوری را انتخاب کنید.');
      return;
    }
    const remFpKey = `${remTitle.trim()}|${remPatientId || 'clinic'}|${remDateKey}|${remTime}`;
    if (isDuplicateSubmission('reminder', remFpKey, 90_000)) {
      remTrust.markValidationError('این یادآوری همین لحظه ثبت شده است.');
      setErrorFeedback('این یادآوری همین لحظه ثبت شده است.');
      return;
    }
    remSubmitLockRef.current = true;
    remTrust.markSubmitting();
    try {
      const pat = patients.find((p) => p.id === remPatientId);
      const assigned = staff.find((s) => s.id === remAssignedStaffId);
      await upsertCustomReminder({
        title: remTitle.trim(),
        notes: remDesc.trim() || undefined,
        patientId: pat?.id,
        patientName: pat?.fullName,
        dueDateKey: remDateKey,
        time: remTime,
        category: remCategory,
        priority: remPriority,
        recurrence: remRecurrence !== 'none' ? remRecurrence : undefined,
        assignedToStaffId: assigned?.id,
        assignedToName: assigned?.name,
        done: false,
      });
      recordSubmissionFingerprint('reminder', remFpKey);
      remTrust.markCommitted(false, 'یادآوری جدید ثبت شد.');
      setRemTitle('');
      setRemDesc('');
      setRemPatientId('');
      setRemCategory('');
      setRemPriority('');
      setRemRecurrence('none');
      setRemAssignedStaffId('');
      setRemModalOpen(false);
      setFeedback('یادآوری جدید ثبت شد.');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        remTrust.markError(err);
      } else {
        remTrust.markError(err, 'ثبت یادآوری تکمیل نشد. لطفاً دوباره تلاش کنید.');
        setErrorFeedback('ثبت یادآوری تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      remSubmitLockRef.current = false;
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
        mode === 'finance'
          ? 'جستجو در نام بیمار، چک، سفته یا عنوان...'
          : 'جستجو یادآوری...'
      }
      onBack={onBack}
      headerAction={
        mode === 'finance' && canManageFinance ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              openNewFinancialSheet();
            }}
            className="w-10 h-10 rounded-full bg-green-600 text-white flex items-center justify-center shadow-sm hover:bg-green-700 active:scale-95 transition"
            aria-label="ثبت سند مالی"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : mode === 'reminders' ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <ViewModeToggle mode={remViewMode} onChange={setRemViewMode} />
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setRemModalOpen(true);
              }}
              className="w-9 h-9 rounded-full bg-red-500 text-white flex items-center justify-center shadow-sm hover:bg-red-600 active:scale-95 transition"
              aria-label="یادآوری جدید"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        ) : undefined
      }
    >
      {feedback && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`mb-2.5 rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center justify-between ${
            feedbackTone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => {
              setFeedbackRaw('');
              setFeedbackTone('success');
            }}
            className="underline"
          >
            بستن
          </button>
        </div>
      )}

      {mode === 'finance' &&
        activeChip === 'cash_register' &&
        (canManageFinance || isAdminUser) &&
        import.meta.env.VITE_MD_DIRECT_RECEIPTS === 'enabled' && (
          <DirectFlow key={today} day={today} />
        )}
      {/* ==================== EXTENDED FINANCE TABS ==================== */}
      {mode === 'finance' &&
        (activeChip === 'cash_register' ||
          activeChip === 'expenses_payroll' ||
          activeChip === 'ap_vendors' ||
          activeChip === 'insurance' ||
          activeChip === 'wallets_refunds' ||
          activeChip === 'pnl_report') && (
          <FinanceExtendedTabs
            activeTab={activeChip as ExtendedFinanceTab}
            searchQuery={searchQuery}
            canManageFinance={canManageFinance}
            isAdminUser={isAdminUser}
            onFeedback={setFeedback}
            onErrorFeedback={setErrorFeedback}
            onPrintSlip={setPrintSlip}
          />
        )}

      {/* ==================== DEDICATED POS & OWNER TRANSFERS LEDGER ==================== */}
      {mode === 'finance' && activeChip === 'pos_transfers' && (
        <PosTransfersTab
          searchQuery={searchQuery}
          canManageFinance={canManageFinance}
          isAdminUser={isAdminUser}
          onFeedback={setFeedback}
          onErrorFeedback={setErrorFeedback}
          onPrintSlip={setPrintSlip}
        />
      )}

      {/* ==================== ADVANCED FINANCE TABS (POS/BANKS, AGING, PROFITABILITY, AUDIT, TAX) ==================== */}
      {mode === 'finance' &&
        (activeChip === 'bank_accounts' ||
          activeChip === 'aging' ||
          activeChip === 'profitability' ||
          activeChip === 'audit' ||
          activeChip === 'tax_report') && (
          <FinanceAdvancedTabs
            activeTab={activeChip as AdvancedFinanceTab}
            searchQuery={searchQuery}
            canManageFinance={canManageFinance}
            isAdminUser={isAdminUser}
            onFeedback={setFeedback}
            onPrintSlip={setPrintSlip}
          />
        )}

      {/* ==================== FINANCE OVERVIEW ==================== */}
      {mode === 'finance' && activeChip === 'overview' && (
        <div className="space-y-3">
          <WorkflowProgressionRail
            workflowId="payments"
            compact
            nextActionHint="برای ثبت دریافتی جدید دکمه ثبت دریافتی را بزنید؛ مانده بدهی بیمار خودکار نمایش داده می‌شود."
          />
          <FinanceOverviewPanel
            currentMonthLabel={currentMonthLabel}
            monthlyWeeklyStats={monthlyWeeklyStats}
            totalCollected={totalCollected}
            totalExpenses={totalExpenses}
            netBalance={netBalance}
            cashflow={cashflow}
            canManageFinance={canManageFinance}
            isAdminUser={isAdminUser}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            overviewFilter={overviewFilter}
            setOverviewFilter={setOverviewFilter}
            overviewViewMode={overviewViewMode}
            setOverviewViewMode={setOverviewViewMode}
            filteredOverviewFinancials={filteredOverviewFinancials}
            collapsedCheckMonths={collapsedCheckMonths}
            setCollapsedCheckMonths={setCollapsedCheckMonths}
            financialsHasMore={financialsHasMore}
            loadingMoreFinancials={loadingMoreFinancials}
            onLoadMoreCloud={loadMoreFinancialsCloud}
            onOpenNewFinancialSheet={(kind) => openNewFinancialSheet(kind)}
            onEditFinancial={(record) => setAdminEditTarget({ type: 'financial', record })}
            onDeleteFinancial={(id) => deleteFinancial(id)}
            onPrintReceipt={openFinancialReceipt}
            onOpenPhotoPreview={(title, url) => setPhotoPreviewModal({ title, url })}
            onOpenSmartSms={(target) => setSmsTarget(target)}
            finKindLabels={FIN_KIND_LABELS}
            finStatusLabels={FIN_STATUS_LABELS}
            shortToman={shortToman}
          />
        </div>
      )}

      {/* ==================== INSTALLMENTS / CHECKS / GUARANTEE / PROMISSORY NOTES ==================== */}
      {mode === 'finance' &&
        (activeChip === 'installments' ||
          activeChip === 'checks' ||
          activeChip === 'guarantee' ||
          activeChip === 'promissory') && (
          <div className="space-y-3">
            {/* Hero Summary Banner */}
            <div
              className={`rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 border-t-4 p-4 flex items-center justify-between gap-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)] ${
                activeChip === 'installments'
                  ? 'border-t-emerald-500'
                  : activeChip === 'promissory'
                  ? 'border-t-violet-500'
                  : activeChip === 'guarantee'
                  ? 'border-t-indigo-500'
                  : 'border-t-amber-500'
              }`}
            >
              <div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {activeChip === 'installments'
                    ? 'مانده اقساط'
                    : activeChip === 'promissory'
                    ? 'سفته‌های فعال'
                    : activeChip === 'guarantee'
                    ? 'چک ضمانت'
                    : 'چک‌های فعال'}
                </span>
                <p
                  className={`text-xl font-black tabular-nums mt-0.5 ${
                    activeChip === 'installments'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : activeChip === 'promissory'
                      ? 'text-violet-600 dark:text-violet-400'
                      : activeChip === 'guarantee'
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {shortToman(activeKindSummary.remaining)}
                </p>
                {activeChip === 'guarantee' && activeKindSummary.remaining > 0 && (
                  <p className="text-[11px] font-extrabold text-cyan-700 dark:text-cyan-400 mt-0.5 tabular-nums">
                    سقف پوشش: {shortToman(maxWorkCeilingForGuarantee(activeKindSummary.remaining))}
                  </p>
                )}
              </div>
              <div className="text-left text-[11px] font-bold space-y-1 tabular-nums">
                <span className="block text-slate-500 dark:text-slate-400">
                  تعداد: {toPersianDigits(activeKindSummary.count)}
                </span>
                {activeKindSummary.overdueCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-black">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {toPersianDigits(activeKindSummary.overdueCount)} معوق
                  </span>
                )}
              </div>
            </div>

            {/* Locked Workflow Progression Rail for Checks & Installments */}
            {activeChip === 'checks' && (
              <WorkflowProgressionRail
                workflowId="checks"
                nextActionHint="روی هر چک بزنید: ۱) شناسه صیاد را ثبت کنید، ۲) در سررسید «پاس شد» بزنید یا قبل از سررسید به لابراتوار/تجهیزات «خرج چک» کنید."
              />
            )}
            {activeChip === 'installments' && (
              <WorkflowProgressionRail
                workflowId="installments"
                nextActionHint="روی هر طرح اقساط فقط دکمه سبز «پرداخت قسط» را بزنید تا قسط بعدی به‌ترتیب تسویه شود."
              />
            )}

            {/* Iranian Check Status Quick-Filter Strip (Compact Single-Row) */}
            {activeChip === 'checks' && (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
                  {(
                    [
                      { id: 'all', label: 'همه' },
                      { id: 'pending', label: 'در انتظار' },
                      { id: 'cleared', label: 'پاس‌شده' },
                      { id: 'bounced', label: 'برگشتی' },
                      { id: 'endorsed', label: 'خرج‌شده' },
                      { id: 'returned', label: 'ابطال / عودت' },
                    ] as const
                  ).map((tab) => {
                    const active = checkStatusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCheckStatusFilter(tab.id)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-2xs'
                            : 'bg-white dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <span className="shrink-0 text-[11px] font-black text-slate-500 tabular-nums whitespace-nowrap">
                  {toPersianDigits(filteredFinancials.length)} فقره
                </span>
              </div>
            )}

            {/* Section Header + Monthly/Card Switch + Circular + */}
            <div className="flex items-center justify-between gap-2 px-1 flex-wrap">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="text-xs font-black text-slate-700 dark:text-slate-200 whitespace-nowrap">
                  {activeChip === 'installments'
                    ? 'اقساط'
                    : activeChip === 'promissory'
                    ? 'سفته‌ها'
                    : activeChip === 'guarantee'
                    ? 'چک‌های ضمانت'
                    : 'چک‌ها'}
                </span>
                {(activeChip === 'checks' ||
                  activeChip === 'guarantee' ||
                  activeChip === 'promissory' ||
                  activeChip === 'installments') && (
                  <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-white/10 p-0.5 text-[11px] font-black">
                    <button
                      type="button"
                      onClick={() => setCheckViewMode('monthly')}
                      className={`px-2 py-1 rounded-lg transition ${
                        checkViewMode === 'monthly'
                          ? 'bg-white dark:bg-[#2C2C2E] text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      ماهانه
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckViewMode('cards')}
                      className={`px-2 py-1 rounded-lg transition ${
                        checkViewMode === 'cards'
                          ? 'bg-white dark:bg-[#2C2C2E] text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      کارتی
                    </button>
                  </div>
                )}
                {activeChip === 'installments' && canManageFinance && (
                  <div
                    className="inline-flex items-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 p-0.5 text-[11px] font-black"
                    role="group"
                    aria-label="روش پرداخت اقساط"
                  >
                    {(
                      [
                        { id: 'pos', label: 'کارتخوان' },
                        { id: 'transfer', label: 'کارت‌به‌کارت' },
                        { id: 'cash', label: 'نقدی' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setInstPayMethod(m.id);
                        }}
                        className={`px-2 py-1 rounded-lg transition whitespace-nowrap ${
                          instPayMethod === m.id
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
                {activeChip === 'checks' && (
                  <div className="flex items-center gap-1 shrink-0" role="group" aria-label="فیلتر تگ رنگی چک">
                    {RECORD_COLOR_TAGS.filter((t) => t.id !== 'none').map((t) => {
                      const active = checkColorFilter === t.id;
                      const dotCls =
                        t.id === 'rose'
                          ? 'bg-rose-400'
                          : t.id === 'amber'
                          ? 'bg-amber-400'
                          : t.id === 'yellow'
                          ? 'bg-yellow-300'
                          : t.id === 'lime'
                          ? 'bg-lime-300'
                          : t.id === 'blue'
                          ? 'bg-blue-400'
                          : 'bg-violet-400';
                      return (
                        <button
                          key={t.id}
                          type="button"
                          title={`فیلتر رنگ ${t.label}`}
                          aria-label={`فیلتر رنگ ${t.label}`}
                          aria-pressed={active}
                          onClick={() => setCheckColorFilter(active ? 'none' : t.id)}
                          className={`w-4 h-4 rounded-full transition shrink-0 ${dotCls} ${
                            active
                              ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 scale-110'
                              : 'opacity-65 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
              {canManageFinance && (
                <button
                  type="button"
                  onClick={() => openNewFinancialSheet()}
                  className={`w-10 h-10 rounded-full text-white flex items-center justify-center shadow-xs ${
                    activeChip === 'installments'
                      ? 'bg-green-600'
                      : activeChip === 'promissory'
                      ? 'bg-violet-600'
                      : activeChip === 'guarantee'
                      ? 'bg-indigo-600'
                      : 'bg-amber-500'
                  }`}
                  aria-label="ثبت مورد جدید"
                >
                  <Plus className="w-4.5 h-4.5" />
                </button>
              )}
            </div>

            {activeChip === 'installments' ? (
              checkViewMode === 'monthly' && groupedInstallmentPlans.length > 0 ? (
                <div className="space-y-2">
                  {groupItemsByJalaliMonth(
                    groupedInstallmentPlans,
                    (p) => p.nextDueItem?.dueDateKey || p.items[0]?.dueDateKey,
                    (p) => p.remainingAmount
                  ).map((group) => {
                    const gKey = `inst-${group.ymKey}`;
                    const collapsed = Boolean(collapsedCheckMonths[gKey]);
                    return (
                      <div key={gKey} className="space-y-1.5">
                        <MonthlyGroupHeader
                          label={group.label}
                          count={group.items.length}
                          countUnit="طرح"
                          totalAmount={group.totalAmount}
                          showTotal
                          totalTone="emerald"
                          collapsed={collapsed}
                          onToggle={() =>
                            setCollapsedCheckMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                          }
                        />
                        {!collapsed && (
                          <div className="space-y-1.5">
                            {group.items.map((plan) => {
                              const done = plan.remainingAmount <= 0;
                              const isExp = expandedCheckRowId === plan.id;
                              return (
                                <MonthlyCompactRow
                                  key={plan.id}
                                  tone={done ? 'emerald' : 'amber'}
                                  title={plan.primary.patientName}
                                  subtitle={`${plan.primary.title} · سررسید بعدی ${plan.nextDueItem ? formatJalaliDisplay(plan.nextDueItem.dueDateKey) : '—'}`}
                                  metric={done ? 'تسویه' : shortToman(plan.remainingAmount)}
                                  metricTone={done ? 'emerald' : 'rose'}
                                  badgeText={done ? 'تکمیل' : 'در حال پرداخت'}
                                  badgeTone={done ? 'emerald' : 'amber'}
                                  expanded={isExp}
                                  onClick={() => setExpandedCheckRowId(isExp ? null : plan.id)}
                                >
                                  {canManageFinance && plan.nextDueItem && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic('success');
                                        void handlePayOneInstallment(plan.nextDueItem!);
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-black"
                                    >
                                      ثبت پرداخت قسط بعدی
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setCheckViewMode('cards')}
                                    className="px-2.5 py-1 rounded-lg bg-slate-200/80 text-slate-700 text-[11px] font-black"
                                  >
                                    مشاهده همه اقساط
                                  </button>
                                </MonthlyCompactRow>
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
                items={groupedInstallmentPlans}
                pageSize={30}
                emptyState={
                  <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-300 flex items-center justify-center mx-auto">
                      <Repeat className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                        {searchQuery.trim()
                          ? 'طرح اقساطی با این جستجو یافت نشد'
                          : 'هنوز طرح اقساطی ثبت نشده است'}
                      </p>
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        با ثبت طرح اقساط، سررسید ماهانه و یادآور پیامکی بیمار خودکار زمان‌بندی می‌شود.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {searchQuery.trim() && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                        >
                          پاک کردن جستجو
                        </button>
                      )}
                      {canManageFinance && (
                        <button
                          type="button"
                          onClick={() => openNewFinancialSheet('installment')}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>ثبت طرح اقساط</span>
                        </button>
                      )}
                    </div>
                  </div>
                }
                renderItem={(grp) => {
                  const f = grp.primary;
                  const pct = Math.min(100, Math.round((grp.paidSteps / Math.max(1, grp.totalSteps)) * 100));
                  const cov = evaluatePatientGuaranteeCoverage({
                    patientId: f.patientId,
                    patientName: f.patientName,
                    financials,
                    treatments,
                    implants,
                  });
                  const isCompleted = grp.remainingAmount <= 0 || grp.paidSteps >= grp.totalSteps;
                  const isExpanded = expandedPlans[grp.id] ?? false;
                  const nextInst = grp.nextDueItem;
                  const cleanInstTitle =
                    f.toothPalmer && f.toothPalmer !== 'مطب'
                      ? f.title.replace(/\s*[┘└┐┌][۰-۹0-9A-Ea-e]+/g, '').trim() || f.title
                      : f.title;
                  const instRecordTitle = grp.isPlanGroup
                    ? `${cleanInstTitle} (${toPersianDigits(grp.paidSteps)}/${toPersianDigits(grp.totalSteps)} قسط)`
                    : cleanInstTitle;

                  return (
                    <MinaCard
                      key={grp.id}
                      moduleId="installments"
                      patientId={f.patientId}
                      patientName={f.patientName}
                      recordTitle={instRecordTitle}
                      toothPalmer={f.toothPalmer && f.toothPalmer !== 'مطب' ? f.toothPalmer : undefined}
                      statusLabel={isCompleted ? 'تسویه' : grp.hasOverdue ? 'معوق' : 'فعال'}
                      statusTone={isCompleted ? 'success' : grp.hasOverdue ? 'danger' : 'warning'}
                      doctorName={f.doctorName || 'مطب'}
                      dateLabel={nextInst ? 'سررسید بعد' : 'سررسید'}
                      dateText={formatJalaliDisplay((nextInst ?? f).dueDateKey)}
                      amountLabel="پرداختی"
                      amountText={grp.paidAmount > 0 ? shortToman(grp.paidAmount) : '۰ تومان'}
                      amountTone={grp.paidAmount > 0 ? 'success' : 'neutral'}
                      balanceLabel="مانده"
                      balanceText={grp.remainingAmount > 0 ? shortToman(grp.remainingAmount) : 'تسویه'}
                      balanceTone={grp.remainingAmount > 0 ? 'danger' : 'success'}
                      accentHex="#10B981"
                      smsContextHint="installment"
                      onOpenSmartSms={(target) => setSmsTarget(target)}
                      collapsible
                      expanded={isExpanded}
                      onToggleExpand={() =>
                        setExpandedPlans((prev) => ({ ...prev, [grp.id]: !isExpanded }))
                      }
                      footerActions={
                        <div className="flex flex-wrap items-center gap-1.5 w-full">
                          {canManageFinance && nextInst && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('success');
                                void handlePayOneInstallment(nextInst);
                              }}
                              className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs transition"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span className="truncate">
                                پرداخت قسط (
                                {shortToman(
                                  grp.isPlanGroup
                                    ? Math.max(0, nextInst.amount - (nextInst.installmentAllocatedAmount ?? 0))
                                    : nextInst.installmentAmountEach ??
                                        Math.round(nextInst.amount / Math.max(1, grp.totalSteps))
                                )}
                                )
                              </span>
                            </button>
                          )}
                          {canManageFinance && nextInst && grp.isPlanGroup && nextInst.installmentPlanId && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                const planId = nextInst.installmentPlanId!;
                                setVariablePayTarget({
                                  planId,
                                  patientId: nextInst.patientId,
                                  patientName: nextInst.patientName,
                                  focusedInstallment: nextInst,
                                  planInstallments: financials.filter(
                                    (x) =>
                                      x.kind === 'installment' &&
                                      x.installmentPlanId === planId
                                  ),
                                });
                              }}
                              className="min-h-[38px] px-3 rounded-xl border border-emerald-600/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 text-xs font-black flex items-center justify-center gap-1.5 transition"
                            >
                              <span>دریافت مبلغ دلخواه</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openFinancialReceipt(nextInst ?? f)}
                            className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-black flex items-center gap-1"
                            title="چاپ قبض"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>چاپ</span>
                          </button>
                          {canManageFinance && isAdminUser && (
                            <>
                              <button
                                type="button"
                                onClick={() => setAdminEditTarget({ type: 'financial', record: nextInst ?? f })}
                                className="w-[38px] h-[38px] rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 flex items-center justify-center shrink-0"
                                aria-label="ویرایش مدیر"
                                title="ویرایش کامل مدیر"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteFinancial((nextInst ?? f).id).catch((err) => {
                                    if (err instanceof Error && err.message === 'CANCELLED') return;
                                    setErrorFeedback('حذف سند مالی انجام نشد؛ قفل رمز مدیر یا دسترسی را بررسی کنید.');
                                  });
                                }}
                                className="w-[38px] h-[38px] rounded-xl bg-white border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center shrink-0"
                                aria-label="حذف"
                                title="حذف (قفل رمز مدیر)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      }
                    >
                      <div className="space-y-2.5">
                        <WorkflowProgressionRail
                          workflowId="installments"
                          compact
                          currentStepIndex={resolveInstallmentStepIndex({
                            paidSteps: grp.paidSteps,
                            totalSteps: grp.totalSteps,
                            hasGuarantee: cov.heldGuaranteeTotal > 0,
                          })}
                          allCompleted={isCompleted}
                          nextActionHint={
                            isCompleted
                              ? 'تمام اقساط این طرح تسویه شد (در صورت وجود چک ضمانت، قابل عودت است)'
                              : nextInst
                              ? `قدم بعد: پرداخت قسط ${toPersianDigits(grp.paidSteps + 1)} از ${toPersianDigits(grp.totalSteps)} (${shortToman(grp.isPlanGroup ? getPlanRowRemaining(nextInst) : installmentStep(nextInst).amount)})`
                              : undefined
                          }
                        />
                        {cov.isExceeded && (
                          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            <span>
                              هشدار سقف چک ضمانت: بدهی ({shortToman(cov.activeCommitment)}) از سقف پوشش ({shortToman(cov.maxCoveredPrincipal)}) بیشتر است.
                            </span>
                          </div>
                        )}

                        {/* Plan Totals & Progress */}
                        <div className="rounded-xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-2.5 space-y-1.5 text-[11px] font-bold tabular-nums">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 dark:text-slate-400">مبلغ کل طرح</span>
                            <span className="font-black text-slate-900 dark:text-slate-100">{shortToman(grp.totalAmount)}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 dark:text-slate-400">
                              دریافتی ({toPersianDigits(grp.paidSteps)} از {toPersianDigits(grp.totalSteps)} قسط)
                            </span>
                            <span className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(grp.paidAmount)}</span>
                          </div>
                          {nextInst && (
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 dark:text-slate-400">قسط بعدی · {formatJalaliDisplay(nextInst.dueDateKey)}</span>
                              <span className={`font-black ${nextInst.dueDateKey < today ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                {shortToman(grp.isPlanGroup ? getPlanRowRemaining(nextInst) : installmentStep(nextInst).amount)}
                              </span>
                            </div>
                          )}
                          <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden pt-0">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {/* Monthly Breakdown List for Auto-Generated Plans */}
                        {grp.isPlanGroup && (
                          <div className="space-y-1.5">
                            {grp.items.map((step, sIdx) => {
                              const stepPaidAmt = getInstallmentPaidAmount(step);
                              const stepRemAmt = getPlanRowRemaining(step);
                              const stepDone = stepRemAmt === 0;
                              const stepPartial = !stepDone && stepPaidAmt > 0;
                              const stepOverdue = !stepDone && step.dueDateKey < today;
                              return (
                                <div
                                  key={step.id}
                                  className="rounded-xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-black text-slate-800 dark:text-slate-100 block truncate">
                                      قسط {toPersianDigits(sIdx + 1)} · {formatJalaliDisplay(step.dueDateKey)}
                                    </span>
                                    <span className="font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                      {stepPartial
                                        ? `${shortToman(step.amount)} (پرداخت‌شده: ${shortToman(stepPaidAmt)} · مانده: ${shortToman(stepRemAmt)})`
                                        : shortToman(step.amount)}
                                    </span>
                                  </div>
                                  {stepDone ? (
                                    <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black shrink-0">
                                      پرداخت شد
                                    </span>
                                  ) : (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {stepOverdue && (
                                        <span className="px-1.5 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-black">
                                          معوق
                                        </span>
                                      )}
                                      {canManageFinance && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            triggerHaptic('success');
                                            void handlePayOneInstallment(step);
                                          }}
                                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black"
                                        >
                                          پرداخت ({PAYMENT_METHOD_LABELS[instPayMethod]})
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </MinaCard>
                  );
                }}
              />
              )
            ) : activeChip === 'checks' && checkViewMode === 'monthly' ? (
              groupedChecksByMonth.length === 0 ? (
                <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                    <FileCheck2 className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {searchQuery.trim() || checkStatusFilter !== 'all'
                      ? 'چکی با این فیلتر یافت نشد'
                      : 'هنوز چکی ثبت نشده است'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {(searchQuery.trim() || checkStatusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setCheckStatusFilter('all');
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-black"
                      >
                        نمایش همه
                      </button>
                    )}
                    {canManageFinance && (
                      <button
                        type="button"
                        onClick={() => openNewFinancialSheet('check')}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-black flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>ثبت چک</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-slate-200/80 dark:border-white/10 overflow-hidden divide-y divide-slate-200/80 dark:divide-white/10">
                  {groupedChecksByMonth.map((group) => {
                    const isCollapsed = Boolean(collapsedCheckMonths[group.key]);
                    return (
                      <div key={group.key}>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedCheckMonths((prev) => ({
                              ...prev,
                              [group.key]: !prev[group.key],
                            }))
                          }
                          className="w-full px-3.5 py-2.5 bg-slate-50/90 dark:bg-white/5 flex items-center justify-between gap-2 text-right hover:bg-slate-100/80 transition"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isCollapsed ? (
                              <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                            )}
                            <span className="text-xs font-black text-slate-800 dark:text-slate-100 tabular-nums whitespace-nowrap">
                              {group.label}
                            </span>
                            <span className="text-[11px] font-bold text-slate-400 tabular-nums whitespace-nowrap">
                              · {toPersianDigits(group.items.length)} فقره
                            </span>
                          </div>
                          <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                            {shortToman(group.totalAmount)}
                          </span>
                        </button>
                        {!isCollapsed && (
                          <div className="divide-y divide-slate-100 dark:divide-white/5">
                            {group.items.map((f) => {
                              const tagId = getRecordColorTag(f.id);
                              const tagHex = RECORD_COLOR_TAGS.find((t) => t.id === tagId)?.hex;
                              const isExpanded = expandedCheckRowId === f.id;
                              const statusLabel =
                                f.status === 'paid'
                                  ? f.endorsedTo
                                    ? 'خرج‌شده'
                                    : 'پاس‌شده'
                                  : FIN_STATUS_LABELS[f.status];
                              const statusColor =
                                f.status === 'paid'
                                  ? 'text-emerald-600'
                                  : f.status === 'bounced'
                                  ? 'text-rose-600'
                                  : f.status === 'returned'
                                  ? 'text-slate-500'
                                  : 'text-amber-600';
                              return (
                                <div key={f.id} className="bg-white dark:bg-[#1C1C1E]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCheckRowId((prev) => (prev === f.id ? null : f.id))
                                    }
                                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-right active:bg-slate-50 transition"
                                  >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        {tagId !== 'none' && tagHex && (
                                          <span
                                            className="w-2 h-2 rounded-full shrink-0"
                                            style={{ backgroundColor: tagHex }}
                                          />
                                        )}
                                        <span className="text-[11px] font-black text-emerald-700 shrink-0">
                                          دریافتی
                                        </span>
                                        <span className="text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                                          {formatJalaliDisplay(f.dueDateKey)}
                                        </span>
                                        {f.bankName && (
                                          <span className="text-[11px] font-bold text-slate-500 truncate">
                                            · {f.bankName}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5 min-w-0 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                        <span className="truncate">
                                          از {f.patientName}
                                          {f.endorsedTo ? ` ← خرج به ${f.endorsedTo}` : ''}
                                        </span>
                                        {f.checkNumber && (
                                          <span className="text-slate-400 tabular-nums shrink-0">
                                            #{toPersianDigits(f.checkNumber)}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="text-left shrink-0 space-y-0.5">
                                      <div className={`text-[11px] font-black ${statusColor}`}>
                                        {statusLabel}
                                      </div>
                                      <div className="text-xs font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                                        {shortToman(f.amount)}
                                      </div>
                                    </div>
                                  </button>
                                  {isExpanded && (() => {
                                    const chkLife = resolveCheckLifecycleState(f, today);
                                    return (
                                    <div className="px-3.5 pb-3 space-y-2 bg-slate-50/70 dark:bg-white/5 pt-2.5 border-t border-slate-100 dark:border-white/5">
                                      <WorkflowProgressionRail
                                        workflowId="checks"
                                        compact
                                        currentStepIndex={chkLife.stepIndex}
                                        allCompleted={chkLife.isSettled}
                                        nextActionHint={chkLife.nextActionText}
                                      />
                                      {canManageFinance && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => openSayadiSheet(f)}
                                            className="h-8 px-2.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-black flex items-center gap-1"
                                          >
                                            <QrCode className="w-3.5 h-3.5" />
                                            <span>صیاد</span>
                                          </button>
                                          {f.status === 'pending' && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={async () => {
                                                  if (finRowActionLockRef.current === f.id) return;
                                                  finRowActionLockRef.current = f.id;
                                                  try {
                                                    await upsertFinancial({
                                                      ...f,
                                                      status: 'paid',
                                                      sayadiStatus: 'cleared',
                                                    });
                                                    await syncClearedFinancialToImplant(f, f.amount);
                                                    setFeedback(`${f.title} (${shortToman(f.amount)}) وصول شد.`);
                                                  } catch (err) {
                                                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                                      setErrorFeedback(err instanceof ImplantAllocationError ? err.message : 'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.');
                                                    }
                                                  } finally {
                                                    if (finRowActionLockRef.current === f.id) {
                                                      finRowActionLockRef.current = null;
                                                    }
                                                  }
                                                }}
                                                className="h-8 px-2.5 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1"
                                              >
                                                <CheckCircle2 className="w-3.5 h-3.5" />
                                                <span>پاس شد</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEndorseRecipient('لابراتوار');
                                                  setEndorsingCheck(f);
                                                }}
                                                className="h-8 px-2.5 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-black"
                                              >
                                                خرج چک
                                              </button>
                                              <button
                                                type="button"
                                                onClick={async () => {
                                                  if (finRowActionLockRef.current === f.id) return;
                                                  finRowActionLockRef.current = f.id;
                                                  try {
                                                    await upsertFinancial({
                                                      ...f,
                                                      status: 'bounced',
                                                      sayadiStatus: 'bounced',
                                                    });
                                                    setErrorFeedback(`چک ${f.patientName} به‌عنوان برگشتی ثبت شد.`);
                                                  } catch (err) {
                                                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                                      setErrorFeedback('ثبت برگشت چک انجام نشد.');
                                                    }
                                                  } finally {
                                                    if (finRowActionLockRef.current === f.id) {
                                                      finRowActionLockRef.current = null;
                                                    }
                                                  }
                                                }}
                                                className="h-8 px-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black flex items-center gap-1"
                                              >
                                                <XCircle className="w-3.5 h-3.5" />
                                                <span>برگشت</span>
                                              </button>
                                            </>
                                          )}
                                          {f.status === 'bounced' && (
                                            <button
                                              type="button"
                                              onClick={() => openReplaceCheckSheet(f)}
                                              className="h-8 px-2.5 rounded-xl bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-black"
                                            >
                                              جایگزینی
                                            </button>
                                          )}
                                          {canManageFinance &&
                                            f.kind !== 'guarantee_check' &&
                                            !f.endorsedTo &&
                                            (f.status === 'paid' || f.status === 'bounced') && (
                                              <button
                                                type="button"
                                                onClick={async () => {
                                                  if (finRowActionLockRef.current === f.id) return;
                                                  finRowActionLockRef.current = f.id;
                                                  try {
                                                    await upsertFinancial({
                                                      ...f,
                                                      status: 'pending',
                                                      sayadiStatus: 'registered',
                                                    });
                                                    triggerHaptic('success');
                                                    setFeedback(`چک ${f.patientName} به وضعیت «در جریان» بازگردانی شد.`);
                                                  } catch (err) {
                                                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                                      setErrorFeedback('بازگردانی وضعیت چک به «در جریان» انجام نشد.');
                                                    }
                                                  } finally {
                                                    if (finRowActionLockRef.current === f.id) {
                                                      finRowActionLockRef.current = null;
                                                    }
                                                  }
                                                }}
                                                className="h-8 px-2.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-black flex items-center gap-1"
                                              >
                                                <RotateCcw className="w-3 h-3" />
                                                <span>برگشت به در جریان</span>
                                              </button>
                                            )}
                                          {isAdminUser && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setAdminEditTarget({ type: 'financial', record: f })
                                              }
                                              className="h-8 px-2.5 rounded-xl bg-white text-slate-700 border border-slate-200 text-[11px] font-black mr-auto"
                                            >
                                              ویرایش
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    );
                                  })()}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : (activeChip === 'guarantee' || activeChip === 'promissory') &&
              checkViewMode === 'monthly' &&
              filteredFinancials.length > 0 ? (
              <div className="space-y-2">
                {groupItemsByJalaliMonth(
                  filteredFinancials,
                  (f) => f.dueDateKey || f.issueDateKey,
                  (f) => f.amount
                ).map((group) => {
                  const gKey = `${activeChip}-${group.ymKey}`;
                  const collapsed = Boolean(collapsedCheckMonths[gKey]);
                  return (
                    <div key={gKey} className="space-y-1.5">
                      <MonthlyGroupHeader
                        label={group.label}
                        count={group.items.length}
                        countUnit="فقره"
                        totalAmount={group.totalAmount}
                        showTotal
                        totalTone={activeChip === 'promissory' ? 'violet' : 'indigo'}
                        collapsed={collapsed}
                        onToggle={() =>
                          setCollapsedCheckMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                        }
                      />
                      {!collapsed && (
                        <div className="space-y-1.5">
                          {group.items.map((f) => {
                            const tid = getRecordColorTag(f.id);
                            const hex =
                              tid !== 'none'
                                ? RECORD_COLOR_TAGS.find((t) => t.id === tid)?.hex
                                : undefined;
                            const isExp = expandedCheckRowId === f.id;
                            const tone =
                              f.status === 'paid'
                                ? 'emerald'
                                : f.status === 'bounced'
                                ? 'rose'
                                : f.status === 'returned'
                                ? 'cyan'
                                : activeChip === 'promissory'
                                ? 'violet'
                                : 'indigo';
                            return (
                              <MonthlyCompactRow
                                key={f.id}
                                tone={tone}
                                customDotHex={hex}
                                title={f.patientName || f.title}
                                subtitle={`${f.bankName ? `بانک ${f.bankName}` : f.title} · سررسید ${formatJalaliDisplay(f.dueDateKey)}`}
                                metric={shortToman(f.amount)}
                                metricTone={tone}
                                badgeText={
                                  f.kind === 'guarantee_check' && f.status === 'pending'
                                    ? 'نزد مطب'
                                    : FIN_STATUS_LABELS[f.status]
                                }
                                badgeTone={tone}
                                expanded={isExp}
                                onClick={() => setExpandedCheckRowId(isExp ? null : f.id)}
                              >
                                {isAdminUser && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAdminEditTarget({ type: 'financial', record: f })
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-black"
                                  >
                                    ویرایش کامل
                                  </button>
                                )}
                              </MonthlyCompactRow>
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
                items={filteredFinancials}
                pageSize={30}
                emptyState={
                  <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                      <FileCheck2 className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                        {searchQuery.trim()
                          ? 'سندی با این مشخصات یافت نشد'
                          : activeChip === 'guarantee'
                          ? 'هنوز چک ضمانتی ثبت نشده است'
                          : activeChip === 'promissory'
                          ? 'هنوز سفته‌ای ثبت نشده است'
                          : 'هنوز چک صیادی ثبت نشده است'}
                      </p>
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        اسناد دریافتی با سررسید شمسی و شناسه صیادی در این بخش پیگیری می‌شوند.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {checkColorFilter !== 'none' && activeChip === 'checks' && (
                        <button
                          type="button"
                          onClick={() => setCheckColorFilter('none')}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                        >
                          پاک کردن فیلتر رنگ
                        </button>
                      )}
                      {searchQuery.trim() && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                        >
                          پاک کردن جستجو
                        </button>
                      )}
                      {canManageFinance && (
                        <button
                          type="button"
                          onClick={() => openNewFinancialSheet()}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>ثبت سند جدید</span>
                        </button>
                      )}
                    </div>
                  </div>
                }
                renderItem={(f) => {
                  const isGuarantee = f.kind === 'guarantee_check';
                  const isCheck = f.kind === 'check';
                  const cov = isGuarantee
                    ? evaluatePatientGuaranteeCoverage({
                        patientId: f.patientId,
                        patientName: f.patientName,
                        financials,
                        treatments,
                        implants,
                      })
                    : null;

                  const statusText =
                    isCheck && f.status === 'paid'
                      ? f.endorsedTo
                        ? 'خرج‌شده'
                        : 'پاس‌شده'
                      : isGuarantee && f.status === 'pending'
                      ? 'نزد مطب'
                      : FIN_STATUS_LABELS[f.status];

                  const statusTone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' =
                    f.status === 'paid'
                      ? 'success'
                      : f.status === 'bounced'
                      ? 'danger'
                      : f.status === 'returned'
                      ? 'info'
                      : isGuarantee
                      ? 'info'
                      : 'warning';

                  const docSummaryTitle = [
                    f.bankName ? `بانک ${f.bankName}` : f.title,
                    f.checkNumber ? `#${toPersianDigits(f.checkNumber)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  const cardAccent =
                    f.kind === 'promissory_note'
                      ? '#7C3AED'
                      : isGuarantee
                      ? '#4F46E5'
                      : '#D97706';

                  return (
                    <MinaCard
                      key={f.id}
                      moduleId={f.kind}
                      patientId={f.patientId}
                      patientName={f.patientName}
                      recordTitle={docSummaryTitle}
                      toothPalmer={f.toothPalmer && f.toothPalmer !== 'مطب' ? f.toothPalmer : undefined}
                      statusLabel={statusText}
                      statusTone={statusTone}
                      doctorName={f.doctorName || 'مطب'}
                      dateLabel="سررسید"
                      dateText={formatJalaliDisplay(f.dueDateKey)}
                      amountLabel="مبلغ سند"
                      amountText={shortToman(f.amount)}
                      amountTone={
                        f.status === 'paid'
                          ? 'success'
                          : f.status === 'bounced'
                          ? 'danger'
                          : 'warning'
                      }
                      balanceLabel={isGuarantee ? 'سقف پوشش' : isCheck ? 'صیاد' : 'وضعیت'}
                      balanceText={
                        isGuarantee
                          ? shortToman(maxWorkCeilingForGuarantee(f.amount))
                          : isCheck
                          ? SAYADI_STATUS_LABELS[f.sayadiStatus || 'unregistered']
                          : statusText
                      }
                      balanceTone={
                        isGuarantee && cov?.isExceeded
                          ? 'danger'
                          : f.status === 'paid' || f.sayadiStatus === 'cleared' || f.sayadiStatus === 'confirmed'
                          ? 'success'
                          : f.status === 'bounced' || f.sayadiStatus === 'bounced'
                          ? 'danger'
                          : 'info'
                      }
                      accentHex={cardAccent}
                      smsContextHint="check"
                      onOpenSmartSms={(target) => setSmsTarget(target)}
                      collapsible
                      footerActions={
                        <div className="flex flex-wrap items-center gap-1.5 w-full justify-between">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {canManageFinance && (isCheck || isGuarantee) && (
                              <button
                                type="button"
                                onClick={() => openSayadiSheet(f)}
                                className="h-8.5 px-2.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-black flex items-center gap-1 whitespace-nowrap"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>صیاد</span>
                              </button>
                            )}

                            {canManageFinance && isCheck && f.status === 'bounced' && (
                              <button
                                type="button"
                                onClick={() => openReplaceCheckSheet(f)}
                                className="h-8.5 px-2.5 rounded-xl bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-black whitespace-nowrap"
                              >
                                جایگزینی
                              </button>
                            )}

                            {canManageFinance &&
                              !isGuarantee &&
                              !f.endorsedTo &&
                              (isCheck || f.kind === 'promissory_note') &&
                              (f.status === 'paid' || f.status === 'bounced') && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (finRowActionLockRef.current === f.id) return;
                                    finRowActionLockRef.current = f.id;
                                    try {
                                      await upsertFinancial({
                                        ...f,
                                        status: 'pending',
                                        sayadiStatus: isCheck ? 'registered' : f.sayadiStatus,
                                      });
                                      triggerHaptic('success');
                                      setFeedback(`${f.title} به وضعیت «در جریان» بازگردانی شد.`);
                                    } catch (err) {
                                      if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                        setErrorFeedback('بازگردانی وضعیت سند به «در جریان» انجام نشد.');
                                      }
                                    } finally {
                                      if (finRowActionLockRef.current === f.id) {
                                        finRowActionLockRef.current = null;
                                      }
                                    }
                                  }}
                                  className="h-8.5 px-2.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-black flex items-center gap-1 whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>برگشت به در جریان</span>
                                </button>
                              )}

                            {canManageFinance && f.status === 'pending' && !isGuarantee && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (finRowActionLockRef.current === f.id) return;
                                    finRowActionLockRef.current = f.id;
                                    try {
                                      await upsertFinancial({
                                        ...f,
                                        status: 'paid',
                                        sayadiStatus: isCheck ? 'cleared' : f.sayadiStatus,
                                      });
                                      await syncClearedFinancialToImplant(f, f.amount);
                                      setFeedback(`${f.title} (${shortToman(f.amount)}) وصول شد.`);
                                    } catch (err) {
                                      if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                        setErrorFeedback(err instanceof ImplantAllocationError ? err.message : 'ثبت کامل تأیید نشد. پیش از تکرار، وضعیت سند و دریافت را بررسی کنید.');
                                      }
                                    } finally {
                                      if (finRowActionLockRef.current === f.id) {
                                        finRowActionLockRef.current = null;
                                      }
                                    }
                                  }}
                                  className="h-8.5 px-3 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1 whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isCheck ? 'پاس شد' : 'تسویه'}</span>
                                </button>
                                {isCheck && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEndorseRecipient('لابراتوار');
                                      setEndorsingCheck(f);
                                    }}
                                    className="h-8.5 px-2.5 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-black whitespace-nowrap"
                                  >
                                    خرج چک
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (finRowActionLockRef.current === f.id) return;
                                    finRowActionLockRef.current = f.id;
                                    try {
                                      await upsertFinancial({
                                        ...f,
                                        status: 'bounced',
                                        sayadiStatus: isCheck ? 'bounced' : f.sayadiStatus,
                                      });
                                      setErrorFeedback(`${f.title} به‌عنوان برگشتی ثبت شد.`);
                                    } catch (err) {
                                      if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                        setErrorFeedback('ثبت برگشت انجام نشد.');
                                      }
                                    } finally {
                                      if (finRowActionLockRef.current === f.id) {
                                        finRowActionLockRef.current = null;
                                      }
                                    }
                                  }}
                                  className="h-8.5 px-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black flex items-center gap-1 whitespace-nowrap"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>برگشت</span>
                                </button>
                              </>
                            )}

                            {canManageFinance && f.status === 'pending' && isGuarantee && (
                              <button
                                type="button"
                                onClick={() => void handleReturnGuaranteeCheck(f)}
                                className={`h-8.5 px-3 rounded-xl border text-[11px] font-black flex items-center gap-1 whitespace-nowrap ${
                                  cov?.canReturnGuarantee
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>عودت چک ضمانت</span>
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {f.receiptPhotoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPhotoPreviewModal({
                                    title: `${f.title} (${f.patientName})`,
                                    url: f.receiptPhotoDataUrl!,
                                  })
                                }
                                className="w-8.5 h-8.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0"
                                title="مشاهده عکس فیش / چک"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openFinancialReceipt(f)}
                              className="w-8.5 h-8.5 rounded-xl bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0"
                              title="چاپ قبض"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {canManageFinance && isAdminUser && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setAdminEditTarget({ type: 'financial', record: f })}
                                  className="w-8.5 h-8.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 flex items-center justify-center shrink-0"
                                  aria-label="ویرایش مدیر"
                                  title="ویرایش کامل مدیر"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void deleteFinancial(f.id).catch((err) => {
                                      if (err instanceof Error && err.message === 'CANCELLED') return;
                                      setErrorFeedback('حذف سند مالی انجام نشد؛ قفل رمز مدیر یا دسترسی را بررسی کنید.');
                                    });
                                  }}
                                  className="w-8.5 h-8.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center shrink-0"
                                  aria-label="حذف"
                                  title="حذف (قفل رمز مدیر)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      }
                    >
                      <div className="space-y-2 text-[11px] font-bold">
                        {isCheck && (() => {
                          const chkLife = resolveCheckLifecycleState(f, today);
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
                        {f.kind === 'promissory_note' && f.guarantorName && (
                          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <UserCheck className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                            <span className="truncate">
                              ضامن: {f.guarantorName}
                              {f.guarantorPhone ? ` (${toPersianDigits(f.guarantorPhone)})` : ''}
                            </span>
                          </div>
                        )}

                        {(isCheck || isGuarantee) && (
                          <div className="rounded-xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-3 py-2 space-y-1 tabular-nums">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">شناسه صیادی</span>
                              <strong className="text-slate-900 dark:text-slate-100">
                                {f.sayadiId ? toPersianDigits(f.sayadiId) : 'ثبت‌نشده'}
                              </strong>
                            </div>
                            {f.endorsedTo && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 dark:text-slate-400">خرج‌شده به</span>
                                <strong className="text-teal-700 dark:text-teal-300">
                                  {f.endorsedTo}
                                  {f.spentDateKey ? ` (${formatJalaliDisplay(f.spentDateKey)})` : ''}
                                </strong>
                              </div>
                            )}
                            {f.depositedBank && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 dark:text-slate-400">واگذاری بانکی</span>
                                <strong className="text-slate-800 dark:text-slate-200">{f.depositedBank}</strong>
                              </div>
                            )}
                            {f.bounceReason && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 dark:text-slate-400">علت برگشت</span>
                                <strong className="text-rose-600 dark:text-rose-400">{f.bounceReason}</strong>
                              </div>
                            )}
                          </div>
                        )}

                        {isGuarantee && cov && (
                          <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/70 px-3 py-2 flex items-center justify-between gap-2 tabular-nums">
                            <span className="text-slate-600 dark:text-slate-300">
                              سقف پوشش ضمانت: <strong className="text-indigo-800 dark:text-indigo-300">{shortToman(maxWorkCeilingForGuarantee(f.amount))}</strong>
                            </span>
                            {f.status === 'pending' && cov.isExceeded ? (
                              <span className="text-rose-600 dark:text-rose-400 font-black">
                                کسری: {shortToman(cov.shortfallGuarantee)}
                              </span>
                            ) : f.status === 'pending' && cov.canReturnGuarantee ? (
                              <span className="text-emerald-700 dark:text-emerald-300 font-black">آماده عودت</span>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </MinaCard>
                  );
                }}
              />
            )}
          </div>
        )}

      {/* ==================== PATIENT FINANCIAL HISTORY LEDGER ==================== */}
      {mode === 'finance' && activeChip === 'patient_ledger' && (
        <PatientFinancialHistoryDirectory
          patients={patients}
          treatments={treatments}
          financials={financials}
          implants={implants}
          todayKey={today}
          externalSearchQuery={searchQuery}
          onPrintSlip={(slip) => setPrintSlip(slip)}
        />
      )}

      {/* ==================== DEBTORS ==================== */}
      {mode === 'finance' && activeChip === 'debtors' && (
        <FinanceDebtorsPanel
          debtors={debtors}
          expandedDebtors={expandedDebtors}
          setExpandedDebtors={setExpandedDebtors}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          today={today}
          staff={staff}
          canManageFinance={canManageFinance}
          onOpenNewFinancialSheet={(kind, patientId, defaultAmount) =>
            openNewFinancialSheet(kind, patientId, defaultAmount)
          }
          onOpenSmartSms={(target) => setSmsTarget(target)}
          onNavigate={onNavigate}
          shortToman={shortToman}
        />
      )}

      {/* ==================== DOCTOR PERFORMANCE & MONTHLY END-OF-MONTH SETTLEMENT ==================== */}
      {mode === 'finance' && activeChip === 'shares' && canViewShares && (
        <div className="space-y-3">
          <WorkflowProgressionRail
            workflowId="doctor_settlement"
            compact
            currentStepIndex={
              activePerfSummary.totalRemainingPayable === 0 && activePerfSummary.totalShare > 0
                ? 3
                : activePerfSummary.totalPaidOut > 0
                ? 2
                : 1
            }
            nextActionHint={
              perfScope === 'month'
                ? `گزارش سررسید ماه ${perfMonthLabel} آماده تسویه سر ماه پزشکان است.`
                : 'برای تسویه دقیق سر هر ماه، حالت «ماهانه شمسی» را انتخاب کنید.'
            }
          />
          <DoctorSettlementPanel
            doctorShares={doctorShares}
            activePerfSummary={activePerfSummary}
            selectedDoctorId={selectedDoctorId}
            setSelectedDoctorId={setSelectedDoctorId}
            perfScope={perfScope}
            setPerfScope={setPerfScope}
            perfMonthLabel={perfMonthLabel}
            perfRangeText={perfRangeText}
            shiftPerfMonth={shiftPerfMonth}
            batchSettlingDocs={batchSettlingDocs}
            onBatchMonthEndSettlement={handleBatchMonthEndDoctorSettlement}
            canManageFinance={canManageFinance}
            isAdminUser={isAdminUser}
            canEditLockedPrices={canEditLockedPrices}
            expandedDocLabInShares={expandedDocLabInShares}
            setExpandedDocLabInShares={setExpandedDocLabInShares}
            fixedFeeDrafts={fixedFeeDrafts}
            setFixedFeeDrafts={setFixedFeeDrafts}
            shareModelLabels={SHARE_MODEL_LABELS}
            onOpenSettleModal={(row) => {
              setSettlingDocRow(row);
              setSettleAmount(row.remainingPayableToDoctor);
              setSettleMethod('');
              setSettleDateKey(today);
              setSettleBankAccountId('');
              setSettleNote('');
            }}
            onPrintDoctorSlip={openDoctorSettlementSlip}
            onEditFinancial={(record) => setAdminEditTarget({ type: 'financial', record })}
            onDeleteFinancial={(id) => deleteFinancial(id)}
            onUpsertStaff={upsertStaff}
            computeTreatmentDoctorShare={computeTreatmentDoctorShare}
            uniqueLabNames={uniqueLabNames}
            statementLabName={statementLabName}
            setStatementLabName={setStatementLabName}
            getLabPeriodStats={getLabPeriodStats}
            settlingLabMonth={settlingLabMonth}
            onSettleLabMonth={handleSettleLabMonth}
            onOpenLabMonthlyStatement={openLabMonthlyStatement}
            shortToman={shortToman}
          />
        </div>
      )}

      {/* ==================== 360-DEGREE CLINIC AUTO-PILOT ENGINE TAB ==================== */}
      {mode === 'reminders' && activeChip === 'autopilot' && (
        <ClinicAutoPilotPanel
          onFeedback={setFeedback}
          onOpenSms={setSmsTarget}
        />
      )}

      {/* ==================== CLINIC COMPLIANCE TAB (LICENSES, INSURANCE, EQUIPMENT SERVICE) ==================== */}
      {mode === 'reminders' && activeChip === 'compliance' && (
        <ClinicComplianceTab
          searchQuery={searchQuery}
          isAdminUser={isAdminUser}
          onFeedback={setFeedback}
        />
      )}

      {/* ==================== REMINDERS MODULE ==================== */}
      {mode === 'reminders' &&
        activeChip !== 'rem_settings' &&
        activeChip !== 'done_rem' &&
        activeChip !== 'compliance' &&
        activeChip !== 'autopilot' && (
          <div className="space-y-3">
            <WorkflowProgressionRail
              workflowId="recall"
              compact
              currentStepIndex={
                tomorrowAppointments.length > 0 ? 1 : notifications.length > 0 ? 0 : 3
              }
              stepCounts={{
                identify: notifications.length,
                contact: tomorrowAppointments.length,
                outcome: Object.keys(reminderPrefs.reminderFollowups ?? {}).length,
              }}
            />
            <RemindersListPanel
              activeChip={activeChip}
              setActiveChip={setActiveChip}
              searchQuery={searchQuery}
              notifications={notifications}
              reminderPrefs={reminderPrefs}
              todayRemCount={todayRemCount}
              overdueRemCount={overdueRemCount}
              urgentRemCount={urgentRemCount}
              tomorrowAppointmentsCount={tomorrowAppointments.length}
              onOpenBatchTomorrow={() => setBatchTomorrowOpen(true)}
              remViewMode={remViewMode}
              setRemViewMode={setRemViewMode}
              collapsedCheckMonths={collapsedCheckMonths}
              setCollapsedCheckMonths={setCollapsedCheckMonths}
              activeStaff={activeStaff}
              patientById={patientMetricsAndMap.byId}
              patientByName={patientMetricsAndMap.byName}
              implants={implants}
              customReminders={customReminders}
              isAdminUser={isAdminUser}
              today={today}
              onToggleCustomReminderDone={toggleCustomReminderDone}
              onUpsertImplant={upsertImplant}
              onDismissReminder={dismissReminder}
              onDeleteCustomReminder={deleteCustomReminder}
              onOpenNewReminder={() => setRemModalOpen(true)}
              onOpenSmartSms={(target) => setSmsTarget(target)}
              onOpenFollowup={(n) => setFollowupTarget(n)}
              onOpenSnooze={(n, defaultDateKey) => {
                setSnoozeTarget(n);
                setSnoozeCustomDate(defaultDateKey);
              }}
              onEditCustomReminder={(record) =>
                setAdminEditTarget({ type: 'reminder', record })
              }
              onNavigate={onNavigate}
              onFeedback={setFeedback}
              onErrorFeedback={setErrorFeedback}
            />
          </div>
        )}

      {/* ==================== COMPLETED REMINDERS ARCHIVE ==================== */}
      {mode === 'reminders' && activeChip === 'done_rem' && (
        <RemindersArchivePanel
          hiddenRemindersCount={hiddenRemindersCount}
          completedCustomReminders={completedCustomReminders}
          onRestoreDismissed={restoreDismissedReminders}
          onToggleCustomReminderDone={toggleCustomReminderDone}
          onFeedback={setFeedback}
          onErrorFeedback={setErrorFeedback}
        />
      )}

      {/* ==================== REMINDER SETTINGS ==================== */}
      {mode === 'reminders' && activeChip === 'rem_settings' && (
        <ReminderSettingsPanel
          reminderPrefs={reminderPrefs}
          hiddenRemindersCount={hiddenRemindersCount}
          onUpdatePrefs={(next) => updateClinicCatalogs({ reminderPrefs: next })}
          onRestoreDismissed={restoreDismissedReminders}
          onFeedback={setFeedback}
          onErrorFeedback={setErrorFeedback}
        />
      )}

      {/* ==================== NEW FINANCIAL ENTRY SHEET ==================== */}
      <GlassBottomSheet
        open={finModalOpen}
        onClose={() => setFinModalOpen(false)}
        confirmOnClose={Boolean(
          finTitle.trim() ||
            finAmount > 0 ||
            splitPosAmount > 0 ||
            splitTransferAmount > 0 ||
            splitCashAmount > 0 ||
            splitCheckAmount > 0 ||
            finCheckNo.trim()
        )}
        title={
          finKind === 'installment'
            ? 'طرح اقساطی جدید'
            : finKind === 'check'
            ? 'چک جدید'
            : finKind === 'guarantee_check'
            ? 'چک ضمانت جدید'
            : finKind === 'promissory_note'
            ? 'سفته جدید'
            : finKind === 'expense'
            ? 'ثبت هزینه'
            : 'دریافتی جدید'
        }
        accentHex="#16A34A"
        icon={<CreditCard className="w-5 h-5" />}
        footer={
          <button
            type="submit"
            form="fin-entry-form"
            disabled={Boolean(liveFinValidationError) || isSavingFin}
            className="w-full py-3 rounded-2xl bg-green-600 hover:bg-green-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-2"
          >
            {isSavingFin && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {isSavingFin
                ? 'در حال ذخیره...'
                : finKind === 'installment'
                ? 'ثبت طرح اقساطی'
                : finKind === 'check' || finKind === 'guarantee_check'
                ? 'ثبت چک'
                : finKind === 'promissory_note'
                ? 'ثبت سفته'
                : 'ذخیره'}
            </span>
          </button>
        }
      >
        <form id="fin-entry-form" onSubmit={handleSaveFinancial} className="space-y-3 pb-6">
          {/* Smart Latest-Case / Latest-Work One-Tap Suggestion */}
          {finKind !== 'expense' && !finPatientId && (() => {
            const latest = getRecentSmartWorks(3).find((w) => w.patientId && w.patientName);
            if (!latest?.patientId) return null;
            return (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setFinPatientId(latest.patientId!);
                  if (latest.toothPalmer) setFinTooth(latest.toothPalmer);
                  if (latest.title && !finTitle.trim()) {
                    setFinTitle(`پرداخت بابت ${latest.title}`);
                  }
                  const pat = patients.find((p) => p.id === latest.patientId);
                  if (pat) {
                    const cov = evaluatePatientGuaranteeCoverage({
                      patientId: pat.id,
                      patientName: pat.fullName,
                      financials,
                      treatments,
                      implants,
                    });
                    if (cov.unpaidTreatmentDebt > 0) setFinAmount(cov.unpaidTreatmentDebt);
                  }
                }}
                className="w-full rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 px-3 py-2 flex items-center justify-between gap-2 text-right transition active:scale-[0.99]"
              >
                <span className="text-[11px] font-black text-emerald-900 dark:text-emerald-200 truncate">
                  پیشنهاد هوشمند: {latest.patientName} · {latest.title}
                </span>
                <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 shrink-0">
                  انتخاب سریع
                </span>
              </button>
            );
          })()}

          {/* Step 1: Document Kind & Patient Selection */}
          <ClinicalStepHeader
            step={1}
            title={finKind === 'expense' ? 'نوع سند و دسته‌بندی هزینه' : 'نوع سند مالی و انتخاب بیمار'}
            tone="green"
          />

          {/* Kind & Patient */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                نوع سند <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="نوع سند مالی"
                stackLevel={2}
                value={finKind}
                onChange={(val) => {
                  const k = val as FinancialItem['kind'];
                  setFinKind(k);
                  setFinFormError('');
                  setFinTitle(
                    k === 'installment'
                      ? 'طرح اقساط'
                      : k === 'check'
                      ? 'چک'
                      : k === 'guarantee_check'
                      ? 'چک ضمانت'
                      : FIN_KIND_LABELS[k]
                  );
                  if (k === 'guarantee_check' && selectedPatientCoverage) {
                    const base =
                      selectedPatientCoverage.activeCommitment > 0
                        ? selectedPatientCoverage.activeCommitment
                        : 10000000;
                    setFinBackedTotal(base);
                    setFinAmount(requiredGuaranteeForAmount(base));
                  }
                }}
                options={[
                  { value: 'installment', label: 'اقساط' },
                  { value: 'check', label: 'چک' },
                  { value: 'guarantee_check', label: 'چک ضمانت ۱۲۰٪' },
                  { value: 'promissory_note', label: 'سفته' },
                  { value: 'payment', label: 'دریافتی' },
                  { value: 'expense', label: 'هزینه' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            {finKind !== 'expense' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  بیمار <span className="text-rose-500 font-black">*</span>
                </label>
                <RadioSelectField
                  title="انتخاب بیمار"
                  stackLevel={2}
                  searchable
                  searchPlaceholder="جستجوی نام بیمار..."
                  placeholder="— انتخاب بیمار —"
                  value={finPatientId}
                  onChange={(nextId) => {
                    setFinPatientId(nextId);
                    setFinFormError('');
                    const nextPat = patients.find((x) => x.id === nextId);
                    if (nextPat) {
                      const cov = evaluatePatientGuaranteeCoverage({
                        patientId: nextPat.id,
                        patientName: nextPat.fullName,
                        financials,
                        treatments,
                        implants,
                      });
                      if (finKind === 'guarantee_check' && cov.activeCommitment > 0) {
                        setFinBackedTotal(cov.activeCommitment);
                        setFinAmount(requiredGuaranteeForAmount(cov.activeCommitment));
                      } else if (cov.unpaidTreatmentDebt > 0) {
                        setFinAmount(cov.unpaidTreatmentDebt);
                      }
                      const patCtx = getActiveClinicalContextForPatient(nextPat.id, nextPat.fullName);
                      const patTrts = treatments
                        .filter(
                          (t) =>
                            t.patientId === nextPat.id ||
                            t.patientName.trim() === nextPat.fullName.trim()
                        )
                        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
                      const latestTrt = patTrts[0];
                      const nextTooth = patCtx?.toothPalmer || latestTrt?.toothPalmer;
                      if (nextTooth) setFinTooth(nextTooth);
                      if (!finTitle.trim()) {
                        if (latestTrt) {
                          const det = formatTreatmentInvoiceDetail(latestTrt);
                          setFinTitle(`پرداخت بابت ${det.fullTitle}`);
                        } else if (patCtx?.treatmentTitle) {
                          setFinTitle(`پرداخت بابت ${patCtx.treatmentTitle}`);
                        }
                      }
                      if (!finDoctorName.trim() && (patCtx?.doctorName || latestTrt?.doctorName)) {
                        setFinDoctorName(patCtx?.doctorName || latestTrt?.doctorName || '');
                      }
                      if (cov.unpaidTreatmentDebt <= 0 && patCtx?.remainingAmount && patCtx.remainingAmount > 0) {
                        setFinAmount(patCtx.remainingAmount);
                      }
                    }
                  }}
                  options={buildSmartPatientOptions(patients, {
                    emptyLabel: '— انتخاب بیمار —',
                  })}
                  className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                    finFormError && !finPatientId ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                  }`}
                />
              </div>
            )}
          </div>

          {/* Live Iranian Cashier Balance Summary Strip (Total Work | Paid | Debt/Credit + 1-Tap Fill) */}
          {finKind !== 'expense' && finPatientId && (() => {
            const pObj = patients.find((x) => x.id === finPatientId);
            if (!pObj) return null;
            const debtSummary = getPatientDebtInfo(pObj.id, pObj.fullName, pObj.phone);
            const enteredPay =
              finKind === 'payment' && finSplitMode === 'split' ? splitPaymentTotal : finAmount;
            const isOverpay = finKind === 'payment' && enteredPay > debtSummary.totalDebt;
            const overpayExtra = Math.max(0, enteredPay - debtSummary.totalDebt);
            return (
              <div className="rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/90 dark:border-white/10 p-2.5 space-y-2">
                <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                  <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-100 dark:border-white/10 px-2 py-1.5">
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">کل کارکرد</span>
                    <span className="block text-[11px] font-black text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                      {shortToman(debtSummary.totalCost)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-100 dark:border-white/10 px-2 py-1.5">
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">پرداخت‌شده</span>
                    <span className="block text-[11px] font-black text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
                      {shortToman(debtSummary.totalPaid)}
                    </span>
                  </div>
                  <div
                    className={`rounded-xl border px-2 py-1.5 ${
                      debtSummary.totalDebt > 0
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70'
                        : debtSummary.creditBalance > 0
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70'
                        : 'bg-white dark:bg-white/5 border-slate-100 dark:border-white/10'
                    }`}
                  >
                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {debtSummary.creditBalance > 0 ? 'اعتبار کیف‌پول' : 'مانده بدهی'}
                    </span>
                    <span
                      className={`block text-[11px] font-black mt-0.5 truncate ${
                        debtSummary.totalDebt > 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : debtSummary.creditBalance > 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {debtSummary.totalDebt > 0
                        ? shortToman(debtSummary.totalDebt)
                        : debtSummary.creditBalance > 0
                        ? shortToman(debtSummary.creditBalance)
                        : 'تسویه ✓'}
                    </span>
                  </div>
                </div>
                {debtSummary.totalDebt > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      if (finKind === 'guarantee_check') {
                        setFinBackedTotal(debtSummary.totalDebt);
                        setFinAmount(requiredGuaranteeForAmount(debtSummary.totalDebt));
                      } else {
                        setFinAmount(debtSummary.totalDebt);
                      }
                      if (!finTitle.trim()) {
                        setFinTitle(`تسویه مانده حساب ${pObj.fullName}`);
                      }
                    }}
                    className="w-full min-h-[38px] py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition active:scale-[0.99] tabular-nums"
                  >
                    {finKind === 'guarantee_check'
                      ? `تنظیم ضمانت ۱۲۰٪ مانده (${formatToman(requiredGuaranteeForAmount(debtSummary.totalDebt))})`
                      : `پر کردن خودکار کل مانده بدهی (${formatToman(debtSummary.totalDebt)})`}
                  </button>
                )}
                {isOverpay && overpayExtra > 0 && (
                  <p className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 px-2.5 py-1.5 text-[11px] font-black text-sky-800 dark:text-sky-300 tabular-nums">
                    توجه: {shortToman(overpayExtra)} مازاد بدهی فعلی است و به‌عنوان بستانکاری (علی‌الحساب/کیف پول) بیمار ذخیره می‌شود.
                  </p>
                )}
              </div>
            );
          })()}

          {/* Auto-linked Tooth Palmer & Patient Treatment Quick Selector */}
          {finKind !== 'expense' && finPatientId && (() => {
            const patObj = patients.find((x) => x.id === finPatientId);
            const patTrts = treatments
              .filter(
                (t) =>
                  t.patientId === finPatientId ||
                  (patObj && t.patientName.trim() === patObj.fullName.trim())
              )
              .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
              .slice(0, 6);
            return (
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                    درمان مرتبط
                  </span>
                  {finTooth && <PalmerBadge code={finTooth} size="sm" />}
                </div>
                {patTrts.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {patTrts.map((t) => {
                      const det = formatTreatmentInvoiceDetail(t);
                      const isSel = finTooth === t.toothPalmer && finTitle.includes(t.title);
                      const insShare = Math.min(t.finalPrice || 0, t.insuranceShare || 0);
                      const rem = Math.max(0, (t.finalPrice || 0) - insShare - (t.paidAmount || 0));
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            if (t.toothPalmer) setFinTooth(t.toothPalmer);
                            setFinTitle(`پرداخت بابت ${det.fullTitle}`);
                            if (t.doctorName) setFinDoctorName(t.doctorName);
                            if (rem > 0) setFinAmount(rem);
                          }}
                          className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold transition ${
                            isSel
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-emerald-200 dark:border-emerald-700 hover:bg-emerald-100/60 dark:hover:bg-emerald-950/50'
                          }`}
                        >
                          {t.toothPalmer ? `${formatPalmerUnicode(t.toothPalmer)} · ` : ''}
                          {det.fullTitle}
                          {rem > 0 ? ` (${formatToman(rem)})` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
                <PalmerToothPicker
                  value={finTooth}
                  onChange={setFinTooth}
                  label="دندان (پالمر)"
                  accentHex="#10B981"
                />
              </div>
            );
          })()}

          {replacingCheckId && (
            <div className="rounded-2xl bg-violet-50 border border-violet-200 px-3 py-2 text-[11px] font-black text-violet-700 flex items-center justify-between">
              <span>حالت جایگزینی چک فعال است</span>
              <button
                type="button"
                onClick={() => setReplacingCheckId(null)}
                className="underline"
              >
                لغو
              </button>
            </div>
          )}

          {/* Step 2: Payment Method / Check / Expense Details */}
          <ClinicalStepHeader
            step={2}
            title={
              finKind === 'payment'
                ? 'روش پرداخت و حساب / کارتخوان'
                : finKind === 'check' || finKind === 'guarantee_check'
                ? 'مشخصات چک و شناسه صیادی'
                : finKind === 'installment'
                ? 'تنظیمات اقساط و ضمانت'
                : finKind === 'promissory_note'
                ? 'مشخصات سفته و ضامن'
                : 'دسته‌بندی و روش پرداخت هزینه'
            }
            tone="green"
          />

          {/* Payment Method (Single or Split Payment) + POS/Bank Account Picker */}
          {finKind === 'payment' && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حالت پرداخت</label>
                <RadioSelectField
                  title="حالت پرداخت"
                  stackLevel={2}
                  value={finSplitMode}
                  onChange={(val) => setFinSplitMode(val as 'single' | 'split')}
                  options={[
                    { value: 'single', label: 'پرداخت تک‌روشی' },
                    { value: 'split', label: 'پرداخت ترکیبی (Split: کارتخوان + واریز + نقد + چک)' },
                  ]}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />
              </div>

              {finSplitMode === 'single' ? (
                <div className={bankAccounts.length > 0 ? 'grid grid-cols-2 gap-2.5' : ''}>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      روش پرداخت <span className="text-rose-500 font-black">*</span>
                    </label>
                    <RadioSelectField
                      title="روش پرداخت"
                      stackLevel={2}
                      placeholder="— انتخاب روش پرداخت —"
                      value={finPaymentMethod}
                      onChange={(val) => {
                        setFinPaymentMethod(val as 'pos' | 'transfer' | 'cash' | '');
                        setFinFormError('');
                      }}
                      options={[
                        { value: '', label: '— انتخاب روش پرداخت —' },
                        { value: 'pos', label: 'کارتخوان (پوز)' },
                        { value: 'transfer', label: 'موبایل / اینترنتی (کارت‌به‌کارت)' },
                        { value: 'cash', label: 'نقدی' },
                      ]}
                      className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                        finFormError && !finPaymentMethod ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                      }`}
                    />
                  </div>
                  {bankAccounts.length > 0 && (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">حساب و کارتخوان</label>
                      <RadioSelectField
                        title="حساب و کارتخوان"
                        stackLevel={2}
                        placeholder="انتخاب حساب و کارتخوان..."
                        value={finBankAccountId}
                        onChange={setFinBankAccountId}
                        options={[
                          { value: '', label: 'انتخاب حساب و کارتخوان...' },
                          ...bankAccounts.map((acc) => ({
                            value: acc.id,
                            label: `${acc.label} (${acc.bankName})`,
                          })),
                        ]}
                        className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                  {finPaymentMethod === 'pos' && finAmount > 0 && (
                    <div className="col-span-full space-y-1.5">
                      <p className="text-[11px] font-bold text-sky-700 bg-sky-50/80 border border-sky-200/80 rounded-xl px-2.5 py-1.5">
                        این مبلغ به‌صورت خودکار در بخش «پوز و جابجایی» ثبت می‌شود.
                      </p>
                      <button
                        type="button"
                        disabled={posSending}
                        onClick={async () => {
                          setPosSending(true);
                          setPosBridgeStatus('');
                          try {
                            const selectedAcc = bankAccounts.find((b) => b.id === finBankAccountId);
                            const pat = patients.find((p) => p.id === finPatientId);
                            const res = await chargePosTerminalApi({
                              amountToman: finAmount,
                              terminalId: selectedAcc?.terminalId,
                              patientName: pat?.fullName,
                            });
                            setPosBridgeStatus(
                              res.connected === false
                                ? `ثبت دستی — ${res.message || 'کارتخوان متصل نیست'} · کد مرجع: ${res.referenceId}`
                                : `${res.message || 'مبلغ به کارتخوان ارسال شد'} · کد مرجع: ${res.referenceId}`
                            );
                          } catch (err) {
                            setPosBridgeStatus(
                              err instanceof Error ? err.message : 'خطا در اتصال به کارتخوان'
                            );
                          } finally {
                            setPosSending(false);
                          }
                        }}
                        className="w-full py-2 rounded-xl bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100 text-[11px] font-black flex items-center justify-center gap-1.5"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>
                          {posSending
                            ? 'در حال ارسال به کارتخوان...'
                            : `ارسال مبلغ (${formatToman(finAmount)}) به دستگاه کارتخوان`}
                        </span>
                      </button>
                      {posBridgeStatus && (
                        <p
                          className={`text-[11px] font-bold rounded-xl px-2.5 py-1.5 border ${
                            posBridgeStatus.startsWith('ثبت دستی')
                              ? 'text-amber-800 bg-amber-50 border-amber-200'
                              : posBridgeStatus.includes('خطا')
                              ? 'text-rose-700 bg-rose-50 border-rose-200'
                              : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          }`}
                        >
                          {posBridgeStatus}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/60 p-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">مبلغ کارتخوان</label>
                      <TomanAmountInput
                        value={splitPosAmount}
                        onChange={setSplitPosAmount}
                        placeholder="۰"
                        inputClassName="rounded-xl py-2 text-xs bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">مبلغ کارت‌به‌کارت</label>
                      <TomanAmountInput
                        value={splitTransferAmount}
                        onChange={setSplitTransferAmount}
                        placeholder="۰"
                        inputClassName="rounded-xl py-2 text-xs bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">مبلغ نقدی</label>
                      <TomanAmountInput
                        value={splitCashAmount}
                        onChange={setSplitCashAmount}
                        placeholder="۰"
                        inputClassName="rounded-xl py-2 text-xs bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">مبلغ چک (اختیاری)</label>
                      <TomanAmountInput
                        value={splitCheckAmount}
                        onChange={setSplitCheckAmount}
                        placeholder="۰"
                        inputClassName="rounded-xl py-2 text-xs bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                  {bankAccounts.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      <RadioSelectField
                        title="انتخاب کارتخوان"
                        stackLevel={2}
                        placeholder="انتخاب کارتخوان..."
                        value={splitPosAccountId}
                        onChange={setSplitPosAccountId}
                        options={[
                          { value: '', label: 'انتخاب کارتخوان...' },
                          ...bankAccounts.map((acc) => ({ value: acc.id, label: acc.label })),
                        ]}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                      />
                      <RadioSelectField
                        title="حساب واریز"
                        stackLevel={2}
                        placeholder="حساب واریز..."
                        value={splitTransferAccountId}
                        onChange={setSplitTransferAccountId}
                        options={[
                          { value: '', label: 'حساب واریز...' },
                          ...bankAccounts.map((acc) => ({ value: acc.id, label: acc.label })),
                        ]}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                  {splitCheckAmount > 0 && (
                    <div className="space-y-2 pt-2 border-t border-sky-200/70 dark:border-sky-800/60">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={splitCheckBank}
                          onChange={(e) => setSplitCheckBank(e.target.value)}
                          placeholder="نام بانک چک *"
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          value={splitCheckNo ? toPersianDigits(splitCheckNo) : ''}
                          onChange={(e) => setSplitCheckNo(toEnglishDigits(e.target.value))}
                          dir={splitCheckNo ? 'ltr' : 'rtl'}
                          placeholder="شماره چک *"
                          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold tabular-nums text-right"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">شناسه ۱۶ رقمی صیادی</span>
                            <span
                              className={`text-[11px] font-bold tabular-nums ${
                                splitCheckSayadiId && isValidSayadiIdFormat(splitCheckSayadiId)
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : splitCheckSayadiId
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {toPersianDigits(normalizeSayadiId(splitCheckSayadiId).length)}/۱۶
                            </span>
                          </div>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={16}
                            value={splitCheckSayadiId ? toPersianDigits(splitCheckSayadiId) : ''}
                            onChange={(e) => setSplitCheckSayadiId(normalizeSayadiId(e.target.value))}
                            dir={splitCheckSayadiId ? 'ltr' : 'rtl'}
                            placeholder="شناسه صیادی (اختیاری)"
                            className={`w-full rounded-xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold tabular-nums text-right ${
                              splitCheckSayadiId && !isValidSayadiIdFormat(splitCheckSayadiId)
                                ? 'border-rose-400'
                                : splitCheckSayadiId && isValidSayadiIdFormat(splitCheckSayadiId)
                                ? 'border-emerald-400'
                                : 'border-slate-200 dark:border-white/10'
                            }`}
                          />
                        </div>
                        <JalaliDatePicker label="تاریخ سررسید" value={splitCheckDue} onChange={setSplitCheckDue} />
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1.5 border-t border-sky-200 dark:border-sky-800/60 text-xs tabular-nums">
                    <span className="font-black text-slate-700 dark:text-slate-200">جمع پرداخت ترکیبی</span>
                    <span className="font-black text-emerald-700 dark:text-emerald-400">
                      {shortToman(splitPaymentTotal)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {finKind === 'expense' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    دسته‌بندی هزینه <span className="text-rose-500 font-black">*</span>
                  </label>
                  <RadioSelectField
                    title="دسته‌بندی هزینه"
                    stackLevel={2}
                    searchable
                    placeholder="— انتخاب دسته‌بندی —"
                    value={finExpenseCategory}
                    onChange={(val) => {
                      setFinExpenseCategory(val as ClinicExpenseCategory | '');
                      setFinFormError('');
                    }}
                    options={[
                      { value: '', label: '— انتخاب دسته‌بندی —' },
                      ...(Object.keys(EXPENSE_CATEGORY_LABELS) as ClinicExpenseCategory[]).map((cat) => ({
                        value: cat,
                        label: EXPENSE_CATEGORY_LABELS[cat],
                      })),
                    ]}
                    className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                      finFormError && !finExpenseCategory ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    روش پرداخت <span className="text-rose-500 font-black">*</span>
                  </label>
                  <RadioSelectField
                    title="روش پرداخت هزینه"
                    stackLevel={2}
                    placeholder="— انتخاب روش پرداخت —"
                    value={finPaymentMethod}
                    onChange={(val) => {
                      setFinPaymentMethod(val as 'pos' | 'transfer' | 'cash' | '');
                      setFinFormError('');
                    }}
                    options={[
                      { value: '', label: '— انتخاب روش پرداخت —' },
                      { value: 'pos', label: 'کارتخوان' },
                      { value: 'transfer', label: 'کارت‌به‌کارت' },
                      { value: 'cash', label: 'نقدی' },
                    ]}
                    className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                      finFormError && !finPaymentMethod ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
              </div>
              {bankAccounts.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">از حساب / کارتخوان</label>
                  <RadioSelectField
                    title="انتخاب حساب / کارتخوان"
                    stackLevel={2}
                    placeholder="انتخاب حساب..."
                    value={finBankAccountId}
                    onChange={setFinBankAccountId}
                    options={[
                      { value: '', label: 'انتخاب حساب...' },
                      ...bankAccounts.map((acc) => ({
                        value: acc.id,
                        label: `${acc.label} (${acc.bankName})`,
                      })),
                    ]}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          )}

          {/* Check Number / Bank + Sayadi 16-Digit ID / Status */}
          {(finKind === 'check' || finKind === 'guarantee_check') && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    شماره چک <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={finCheckNo ? toPersianDigits(finCheckNo) : ''}
                    onChange={(e) => setFinCheckNo(toEnglishDigits(e.target.value))}
                    dir={finCheckNo ? 'ltr' : 'rtl'}
                    placeholder="شماره چک"
                    className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold text-right tabular-nums ${
                      finFormError && !finCheckNo.trim() ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    نام بانک <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={finBank}
                    onChange={(e) => setFinBank(e.target.value)}
                    placeholder="نام بانک"
                    className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold ${
                      finFormError && !finBank.trim() ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">شناسه صیادی</label>
                    <span
                      className={`text-[11px] font-black tabular-nums ${
                        finSayadiId && isValidSayadiIdFormat(finSayadiId)
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : finSayadiId
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-sky-700 dark:text-sky-400'
                      }`}
                    >
                      {toPersianDigits(normalizeSayadiId(finSayadiId).length)}/۱۶
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={16}
                    value={finSayadiId ? toPersianDigits(normalizeSayadiId(finSayadiId)) : ''}
                    onChange={(e) => setFinSayadiId(normalizeSayadiId(e.target.value))}
                    dir={finSayadiId ? 'ltr' : 'rtl'}
                    placeholder="۱۶ رقم صیاد"
                    className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold text-right tabular-nums ${
                      finSayadiId && !isValidSayadiIdFormat(finSayadiId)
                        ? 'border-rose-400'
                        : finSayadiId && isValidSayadiIdFormat(finSayadiId)
                        ? 'border-emerald-400'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">وضعیت صیاد</label>
                  <RadioSelectField
                    title="وضعیت صیاد"
                    stackLevel={2}
                    value={finSayadiStatus}
                    onChange={(val) => setFinSayadiStatus(val as SayadiCheckStatus)}
                    options={[
                      { value: 'unregistered', label: 'ثبت‌نشده' },
                      { value: 'registered', label: 'ثبت در صیاد' },
                      { value: 'confirmed', label: 'تأیید صیادی' },
                      { value: 'deposited', label: 'واگذار به بانک' },
                    ]}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              {(() => {
                const cleanSayadi = normalizeSayadiId(finSayadiId);
                const cleanNo = finCheckNo.trim();
                const cleanBank = finBank.trim().toLowerCase();
                const dupSayadi =
                  cleanSayadi.length === 16
                    ? financials.find(
                        (f) =>
                          f.id !== replacingCheckId &&
                          f.status !== 'returned' &&
                          normalizeSayadiId(f.sayadiId || '') === cleanSayadi
                      )
                    : undefined;
                const dupCheck =
                  !dupSayadi && cleanNo && cleanBank
                    ? financials.find(
                        (f) =>
                          f.id !== replacingCheckId &&
                          (f.kind === 'check' || f.kind === 'guarantee_check') &&
                          f.status !== 'returned' &&
                          (f.checkNumber || '').trim() === cleanNo &&
                          (f.bankName || '').trim().toLowerCase() === cleanBank
                      )
                    : undefined;
                const dup = dupSayadi || dupCheck;
                if (!dup) return null;
                return (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      تکراری: این {dupSayadi ? 'شناسه صیادی' : 'شماره چک'} قبلاً برای «{dup.patientName}» ثبت شده است.
                    </span>
                  </div>
                );
              })()}
              {/* Iranian Visual Color Tag Dots (matching reference UX) */}
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 px-3 py-2">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">تگ رنگی</span>
                <div className="flex items-center gap-2">
                  {RECORD_COLOR_TAGS.map((tag) => {
                    const selected = finColorTag === tag.id;
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-label={tag.label}
                        onClick={() => {
                          triggerHaptic('selection');
                          setFinColorTag(tag.id);
                        }}
                        className={`w-6 h-6 rounded-full flex items-center justify-center transition ${
                          tag.id === 'none'
                            ? 'border-2 border-slate-300 dark:border-white/30 bg-white dark:bg-white/10'
                            : ''
                        } ${selected ? 'ring-2 ring-offset-2 ring-slate-700 dark:ring-white scale-110' : ''}`}
                        style={tag.id !== 'none' ? { backgroundColor: tag.hex } : undefined}
                      >
                        {tag.id === 'none' && <X className="w-3 h-3 text-slate-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {finKind === 'promissory_note' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  شماره سفته <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={finCheckNo ? toPersianDigits(finCheckNo) : ''}
                  onChange={(e) => setFinCheckNo(toEnglishDigits(e.target.value))}
                  dir={finCheckNo ? 'ltr' : 'rtl'}
                  placeholder="شماره سفته"
                  className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold text-right tabular-nums ${
                    finFormError && !finCheckNo.trim() ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  نام ضامن <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={finGuarantorName}
                  onChange={(e) => setFinGuarantorName(e.target.value)}
                  placeholder="نام ضامن"
                  className={`w-full rounded-2xl border bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold ${
                    finFormError && !finGuarantorName.trim() ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                  }`}
                />
              </div>
            </div>
          )}

          {/* Step 3: Amount, Title, Due Date & Receipt Attachment */}
          <div className="space-y-2">
            <ClinicalStepHeader
              step={3}
              title="مبلغ سند، شرح و تاریخ سررسید"
              tone="green"
            />
            {!(finKind === 'payment' && finSplitMode === 'split') ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      مبلغ (تومان) <span className="text-rose-500 font-black">*</span>
                    </label>
                    {finKind !== 'expense' &&
                      selectedPatientCoverage &&
                      selectedPatientCoverage.unpaidTreatmentDebt > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (finKind === 'guarantee_check') {
                              setFinBackedTotal(selectedPatientCoverage.unpaidTreatmentDebt);
                              setFinAmount(
                                requiredGuaranteeForAmount(selectedPatientCoverage.unpaidTreatmentDebt)
                              );
                            } else {
                              setFinAmount(selectedPatientCoverage.unpaidTreatmentDebt);
                            }
                          }}
                          className="text-[11px] font-black text-emerald-700 dark:text-emerald-400"
                        >
                          مانده
                        </button>
                      )}
                  </div>
                  <TomanAmountInput
                    value={finAmount}
                    onChange={(v) => {
                      setFinAmount(v);
                      setFinFormError('');
                    }}
                    inputClassName={`rounded-2xl py-2.5 text-sm bg-slate-50 dark:bg-white/5 ${
                      finFormError && finAmount <= 0 ? 'border-rose-400' : ''
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    عنوان <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={finTitle}
                    onChange={(e) => setFinTitle(e.target.value)}
                    placeholder="مثلاً پرداخت بابت روکش"
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  عنوان پرداخت ترکیبی
                </label>
                <input
                  type="text"
                  value={finTitle}
                  onChange={(e) => setFinTitle(e.target.value)}
                  placeholder="مثلاً پرداخت ترکیبی بابت درمان"
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold"
                />
              </div>
            )}
          </div>

          {/* Guarantee 120% Compact Calculator */}
          {finKind === 'guarantee_check' && (
            <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 px-3 py-2 flex items-center justify-between text-[11px] font-bold text-indigo-900 dark:text-indigo-200 tabular-nums">
              <span>سقف پوشش ۱۲۰٪:</span>
              <strong className="font-black text-indigo-700 dark:text-indigo-300">
                {shortToman(maxWorkCeilingForGuarantee(finAmount))}
              </strong>
            </div>
          )}

          {/* Installments Settings */}
          {finKind === 'installment' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    تعداد اقساط <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={toPersianDigits(finInstTotal)}
                    onChange={(e) => {
                      const parsed = Number(toEnglishDigits(e.target.value).replace(/\D/g, ''));
                      setFinInstTotal(Math.min(48, Math.max(1, parsed || 1)));
                    }}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">پیش‌پرداخت</label>
                  <TomanAmountInput
                    value={finDownPayment}
                    onChange={setFinDownPayment}
                    inputClassName="rounded-2xl py-2.5 text-xs bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              {finAmount > 0 && finDownPayment >= finAmount && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-[11px] font-black text-amber-800 dark:text-amber-300">
                  پیش‌پرداخت باید کمتر از مبلغ کل طرح اقساطی باشد تا قسط ماهانه محاسبه شود.
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finIsOnAccount}
                      onChange={(e) => setFinIsOnAccount(e.target.checked)}
                      className="rounded accent-green-600"
                    />
                    <span>علی‌الحساب</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finRequireGuaranteeCheck}
                      onChange={(e) => setFinRequireGuaranteeCheck(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    <span>ضمانت ۱۲۰٪</span>
                  </label>
                </div>
                {autoMonthlySchedule.length > 0 && (
                  <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    ماهانه: {shortToman(autoMonthlySchedule[0].amount)}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Dates & Reminder / Guarantor Phone */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                {finKind === 'installment' ? 'تاریخ شروع' : 'تاریخ سررسید'}{' '}
                <span className="text-rose-500 font-black">*</span>
              </label>
              <JalaliDatePicker value={finDueDate} onChange={setFinDueDate} required />
            </div>
            {finKind === 'promissory_note' ? (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تلفن ضامن</label>
                <input
                  type="tel"
                  value={finGuarantorPhone}
                  onChange={(e) => setFinGuarantorPhone(e.target.value)}
                  placeholder="تلفن ضامن"
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">یادآوری (روز قبل)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={toPersianDigits(finRemDays)}
                  onChange={(e) => {
                    const parsed = Number(toEnglishDigits(e.target.value).replace(/\D/g, ''));
                    setFinRemDays(Math.min(90, Math.max(0, Number.isFinite(parsed) ? parsed : 0)));
                  }}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black tabular-nums"
                />
              </div>
            )}
          </div>

          {/* Doctor & Check Stage (Compact) */}
          {finKind !== 'expense' && (
            <DoctorLockField
              mode="name"
              value={finDoctorName}
              onChange={setFinDoctorName}
              doctors={doctors}
              label="پزشک معالج (قابل تغییر)"
              defaultUnlocked
              allowOverrideCheckbox
              overrideLabel="تغییر نام پزشک (در صورت انجام کار توسط پزشک دیگر)"
            />
          )}

          {(finKind === 'check' || finKind === 'guarantee_check') && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">مرحله چک</label>
              <RadioSelectField
                title="مرحله چک"
                stackLevel={2}
                value={finCheckStage}
                onChange={(val) => {
                  const v = val as FinancialCheckStage;
                  setFinCheckStage(v);
                  if (v === 'on_account') setFinIsOnAccount(true);
                }}
                options={[
                  { value: 'before_work', label: 'قبل کار' },
                  { value: 'during_work', label: 'حین کار' },
                  ...(finKind === 'check'
                    ? [
                        { value: 'on_account', label: 'علی‌الحساب' },
                        { value: 'settlement', label: 'تسویه' },
                      ]
                    : []),
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {/* Receipt / Check / Invoice Photo Attachment */}
          <div className="rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">پیوست عکس فیش / چک / فاکتور</span>
              <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-sky-700 dark:text-sky-300 text-[11px] font-black flex items-center gap-1 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>{finReceiptBusy ? 'در حال فشرده‌سازی...' : finReceiptPhoto ? 'تعویض عکس' : 'انتخاب / دوربین'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setFinReceiptBusy(true);
                    try {
                      const compressed = await compressImageFile(file, {
                        maxDimension: 680,
                        quality: 0.6,
                      });
                      setFinReceiptPhoto(compressed.dataUrl);
                    } catch {
                      setFinFormError('خواندن تصویر با خطا مواجه شد.');
                    } finally {
                      setFinReceiptBusy(false);
                    }
                  }}
                />
              </label>
            </div>
            {finReceiptPhoto && (
              <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-xl p-1.5 border border-slate-200 dark:border-white/10">
                <img
                  src={finReceiptPhoto}
                  alt="پیوست فیش"
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-white/10"
                />
                <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 flex-1">تصویر پیوست شد ✓</span>
                <button
                  type="button"
                  onClick={() => setFinReceiptPhoto('')}
                  className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400"
                  aria-label="حذف عکس"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {finTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={finTrust.state} detail={finTrust.detail || undefined} />
          )}
          {finFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-300 flex items-center gap-1.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{finFormError}</span>
            </div>
          )}
          {!finFormError && liveFinValidationError && (
            <div
              className={`rounded-2xl px-3 py-2 text-xs font-black flex items-center gap-1.5 border ${
                liveFinValidationError.includes('تکراری')
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800/70 text-rose-800 dark:text-rose-200'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{liveFinValidationError}</span>
            </div>
          )}

        </form>
      </GlassBottomSheet>

      <CheckLifecycleSheets
        sayadiTargetCheck={sayadiTargetCheck}
        onCloseSayadi={() => setSayadiTargetCheck(null)}
        sayadiEditId={sayadiEditId}
        setSayadiEditId={setSayadiEditId}
        sayadiEditStatus={sayadiEditStatus}
        setSayadiEditStatus={setSayadiEditStatus}
        sayadiEditBank={sayadiEditBank}
        setSayadiEditBank={setSayadiEditBank}
        sayadiEditBounceReason={sayadiEditBounceReason}
        setSayadiEditBounceReason={setSayadiEditBounceReason}
        onSaveSayadiLifecycle={handleSaveSayadiLifecycle}
        onOpenReplaceCheck={openReplaceCheckSheet}
        endorsingCheck={endorsingCheck}
        onCloseEndorse={() => setEndorsingCheck(null)}
        endorseRecipient={endorseRecipient}
        setEndorseRecipient={setEndorseRecipient}
        endorseLabOrderId={endorseLabOrderId}
        setEndorseLabOrderId={setEndorseLabOrderId}
        labOrders={labOrders}
        onConfirmSpendCheck={handleConfirmSpendCheck}
        shortToman={shortToman}
      />

      {/* ==================== DOCTOR PAYOUT SETTLEMENT SHEET ==================== */}
      <GlassBottomSheet
        open={Boolean(settlingDocRow)}
        onClose={() => setSettlingDocRow(null)}
        confirmOnClose={Boolean(settlingDocRow)}
        title="ثبت تسویه ماهانه پزشک"
        subtitle={
          settlingDocRow
            ? `${settlingDocRow.doc.name} · ${perfScope === 'month' ? perfMonthLabel : 'کل دوره'} · مانده: ${formatToman(settlingDocRow.remainingPayableToDoctor)}`
            : ''
        }
        accentHex="#7C3AED"
        icon={<Wallet className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {(settleAmount <= 0 || !settleMethod) && (
              <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 text-center">
                الزامی: {[settleAmount <= 0 ? 'مبلغ تسویه' : null, !settleMethod ? 'روش پرداخت' : null].filter(Boolean).join('، ')}
              </p>
            )}
            <button
              type="submit"
              form="fin-doc-settle-form"
              disabled={settleAmount <= 0 || !settleMethod}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition"
            >
              ثبت تسویه ماهانه پزشک
            </button>
          </div>
        }
      >
        <form id="fin-doc-settle-form" onSubmit={handleConfirmDoctorPayout} className="space-y-3">
          <WorkflowProgressionRail
            workflowId="doctor_settlement"
            compact
            currentStepIndex={2}
          />
          <ClinicalStepHeader
            step={1}
            title="بررسی سهم کارکرد انجام‌شده و مانده پزشک"
            tone="violet"
          />
          {settlingDocRow && (
            <div className="rounded-2xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 p-3 text-xs space-y-1 tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-600 dark:text-slate-300">سهم کل کارکرد انجام‌شده:</span>
                <strong className="font-black text-slate-900 dark:text-slate-100">
                  {formatToman(settlingDocRow.doctorShare)}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-600 dark:text-slate-300">پرداخت‌شده قبلی:</span>
                <strong className="font-black text-emerald-700 dark:text-emerald-400">
                  {formatToman(settlingDocRow.doctorPaidOut)}
                </strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-violet-200 dark:border-violet-800/70">
                <span className="font-black text-violet-900 dark:text-violet-200">مانده قابل تسویه:</span>
                <strong className="font-black text-violet-700 dark:text-violet-300">
                  {formatToman(settlingDocRow.remainingPayableToDoctor)}
                </strong>
              </div>
            </div>
          )}

          {settlingDocRow &&
            settlingDocRow.remainingPayableToDoctor >= 0 &&
            settleAmount > settlingDocRow.remainingPayableToDoctor && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-[11px] font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  مبلغ انتخابی ({shortToman(settleAmount)}) از مانده فعلی پزشک ({shortToman(settlingDocRow.remainingPayableToDoctor)}) بیشتر است و مابه‌التفاوت به‌عنوان پیش‌پرداخت/علی‌الحساب ثبت می‌شود.
                </span>
              </div>
            )}

          <ClinicalStepHeader
            step={2}
            title="مبلغ پرداختی، تاریخ و روش تسویه"
            tone="violet"
          />
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                مبلغ پرداختی به پزشک (تومان) <span className="text-rose-500 font-black">*</span>
              </label>
              {settlingDocRow && settlingDocRow.remainingPayableToDoctor > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSettleAmount(Math.round(settlingDocRow.remainingPayableToDoctor / 2))}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[11px] font-black"
                  >
                    ۵۰٪
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettleAmount(settlingDocRow.remainingPayableToDoctor)}
                    className="px-2 py-0.5 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 text-[11px] font-black"
                  >
                    کل مانده
                  </button>
                </div>
              )}
            </div>
            <TomanAmountInput
              value={settleAmount}
              onChange={setSettleAmount}
              inputClassName="rounded-2xl py-2.5 text-sm bg-white dark:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                روش پرداخت <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="روش پرداخت تسویه پزشک"
                stackLevel={2}
                placeholder="— انتخاب روش پرداخت —"
                value={settleMethod}
                onChange={(val) => setSettleMethod(val as 'transfer' | 'pos' | 'cash' | '')}
                options={[
                  { value: '', label: '— انتخاب روش پرداخت —' },
                  { value: 'transfer', label: 'کارت‌به‌کارت / پایا' },
                  { value: 'pos', label: 'کارتخوان / پوز' },
                  { value: 'cash', label: 'نقدی از صندوق' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تاریخ پرداخت</label>
              <JalaliDatePicker value={settleDateKey} onChange={setSettleDateKey} />
            </div>
          </div>

          {bankAccounts.length > 0 && settleMethod !== 'cash' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                حساب یا پوز مبدأ پرداخت (اختیاری)
              </label>
              <RadioSelectField
                title="انتخاب حساب / پوز پرداخت‌کننده"
                stackLevel={2}
                value={settleBankAccountId}
                onChange={setSettleBankAccountId}
                options={[
                  { value: '', label: '— بدون کسر از حساب مشخص —' },
                  ...bankAccounts.map((acc) => ({
                    value: acc.id,
                    label: `${acc.label} (${acc.bankName})`,
                  })),
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          <ClinicalStepHeader
            step={3}
            title="شماره پیگیری بانکی یا یادداشت (اختیاری)"
            tone="violet"
          />
          <div>
            <input
              type="text"
              value={settleNote}
              onChange={(e) => setSettleNote(e.target.value)}
              placeholder="شماره پیگیری پایا / کارت‌به‌کارت..."
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm font-bold"
            />
          </div>

        </form>
      </GlassBottomSheet>

      <ReminderActionSheets
        remModalOpen={remModalOpen}
        onCloseRemModal={() => setRemModalOpen(false)}
        remTitle={remTitle}
        setRemTitle={setRemTitle}
        remDesc={remDesc}
        setRemDesc={setRemDesc}
        remPatientId={remPatientId}
        setRemPatientId={setRemPatientId}
        remDateKey={remDateKey}
        setRemDateKey={setRemDateKey}
        remTime={remTime}
        setRemTime={setRemTime}
        remCategory={remCategory}
        setRemCategory={setRemCategory}
        remPriority={remPriority}
        setRemPriority={setRemPriority}
        remRecurrence={remRecurrence}
        setRemRecurrence={setRemRecurrence}
        remAssignedStaffId={remAssignedStaffId}
        setRemAssignedStaffId={setRemAssignedStaffId}
        remCategoryLabels={REM_CATEGORY_LABELS}
        onSaveCustomReminder={handleSaveCustomReminder}
        remTrustState={remTrust.state}
        remTrustDetail={remTrust.detail}
        snoozeTarget={snoozeTarget}
        onCloseSnooze={() => setSnoozeTarget(null)}
        snoozeCustomDate={snoozeCustomDate}
        setSnoozeCustomDate={setSnoozeCustomDate}
        onSnoozeReminder={snoozeReminder}
        batchTomorrowOpen={batchTomorrowOpen}
        onCloseBatchTomorrow={() => setBatchTomorrowOpen(false)}
        tomorrowKey={tomorrowKey}
        tomorrowAppointments={tomorrowAppointments}
        batchSentIds={batchSentIds}
        setBatchSentIds={setBatchSentIds}
        patients={patients}
        staff={staff}
        onFeedback={setFeedback}
        onErrorFeedback={setErrorFeedback}
        photoPreviewModal={photoPreviewModal}
        onClosePhotoPreview={() => setPhotoPreviewModal(null)}
      />

      <ReminderFollowupLogModal
        target={followupTarget}
        onClose={() => setFollowupTarget(null)}
        onFeedback={setFeedback}
      />

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <AdminRecordEditSheet
        target={adminEditTarget}
        onClose={() => setAdminEditTarget(null)}
        onSaved={(msg) => setFeedback(msg)}
        stackLevel={1}
      />
      {variablePayTarget && (
        <VariableInstallmentModal
          planId={variablePayTarget.planId}
          patientId={variablePayTarget.patientId}
          patientName={variablePayTarget.patientName}
          focusedInstallment={variablePayTarget.focusedInstallment}
          planInstallments={variablePayTarget.planInstallments}
          onClose={() => setVariablePayTarget(null)}
          onCommitted={async (res) => {
            setFeedback(`دریافت متغیر با رسید ${res.receiptId} ثبت شد.`);
            await syncNow();
          }}
        />
      )}
    </ModulePageShell>
  );
};
