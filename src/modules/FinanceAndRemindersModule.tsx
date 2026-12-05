import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellPlus,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  FileCheck2,
  FlaskConical,
  Lock,
  Package,
  Plus,
  Printer,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { DoctorLockField } from '../components/DoctorLockField';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { CustomReminder, FinancialCheckStage, FinancialItem, ModuleId, ShareModel } from '../types/clinic';
import { getSavedToothMood } from '../utils/clinicMood';
import {
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
} from '../utils/implantShareCalc';
import {
  getNotificationPermissionState,
  isGlobalRemindersEnabled,
  requestGlobalNotificationPermission,
  sendTestGlobalNotification,
  setGlobalRemindersEnabled,
} from '../utils/globalReminders';
import {
  evaluatePatientGuaranteeCoverage,
  maxWorkCeilingForGuarantee,
  requiredGuaranteeForAmount,
  validateNewCommitmentAgainstGuarantee,
} from '../utils/guaranteeValidation';
import { triggerHaptic } from '../utils/haptics';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/jalali';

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
  return `${toPersianDigits(Math.round(val).toLocaleString('en-US'))} ت`;
}

export const FinanceAndRemindersModule: React.FC<FinanceAndRemindersModuleProps> = ({
  mode,
  onBack,
  onNavigate,
}) => {
  const {
    patients,
    treatments,
    labOrders,
    implants,
    financials,
    staff,
    reminderPrefs,
    notifications,
    hiddenRemindersCount,
    dismissReminder,
    snoozeReminder,
    restoreDismissedReminders,
    upsertCustomReminder,
    deleteCustomReminder,
    toggleCustomReminderDone,
    upsertFinancial,
    deleteFinancial,
    upsertStaff,
    updateClinicCatalogs,
    hasPermission,
    canEditLockedPrices,
    isAdminUser,
    defaultDoctorNameForStaff,
  } = useClinic();

  const doctors = useMemo(
    () => staff.filter((s) => s.role === 'admin' || s.role === 'doctor'),
    [staff]
  );

  const canManageFinance = hasPermission('finance_manage');
  const canViewShares = hasPermission('doctor_shares_view');
  const [fixedFeeDrafts, setFixedFeeDrafts] = useState<Record<string, number>>({});
  const [expandedDocLabInShares, setExpandedDocLabInShares] = useState<Record<string, boolean>>({});

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();
  const todayJalali = useMemo(() => parseJalaliKey(today), [today]);

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'finance' ? 'overview' : 'all_rem'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [overviewFilter, setOverviewFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [expandedDebtors, setExpandedDebtors] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [globalRemOn, setGlobalRemOn] = useState<boolean>(() => isGlobalRemindersEnabled());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermissionState());

  // Jalali Month selector for Doctor Performance tab
  const [perfYear, setPerfYear] = useState<number>(todayJalali.jy);
  const [perfMonth, setPerfMonth] = useState<number>(todayJalali.jm);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('all');

  // New Financial Entry Sheet State
  const [finModalOpen, setFinModalOpen] = useState(false);
  const [finPatientId, setFinPatientId] = useState(patients[0]?.id ?? '');
  const [finDoctorName, setFinDoctorName] = useState(defaultDoctorNameForStaff);
  const [finKind, setFinKind] = useState<FinancialItem['kind']>('installment');
  const [finTitle, setFinTitle] = useState('قسط درمان');
  const [finAmount, setFinAmount] = useState(3000000);
  const [finDownPayment, setFinDownPayment] = useState(0);
  const [finBackedTotal, setFinBackedTotal] = useState(0);
  const [finCheckStage, setFinCheckStage] = useState<FinancialCheckStage>('before_work');
  const [finIsOnAccount, setFinIsOnAccount] = useState(false);
  const [finRequireGuaranteeCheck, setFinRequireGuaranteeCheck] = useState(false);
  const [finFormError, setFinFormError] = useState('');
  const [finDueDate, setFinDueDate] = useState(addDaysToJalaliKey(today, 7));
  const [finBank, setFinBank] = useState('ملت');
  const [finCheckNo, setFinCheckNo] = useState('');
  const [finGuarantorName, setFinGuarantorName] = useState('');
  const [finGuarantorPhone, setFinGuarantorPhone] = useState('');
  const [finInstTotal, setFinInstTotal] = useState(4);
  const [finTooth, setFinTooth] = useState('UR 1');
  const [finRemDays, setFinRemDays] = useState(reminderPrefs.checkDaysBefore);

  // Spendable Check Endorse (خرج کردن چک) Sheet + Installment Plan Expand State
  const [endorsingCheck, setEndorsingCheck] = useState<FinancialItem | null>(null);
  const [endorseRecipient, setEndorseRecipient] = useState('لابراتوار');
  const [expandedPlans, setExpandedPlans] = useState<Record<string, boolean>>({});

  // New Custom Reminder Sheet State
  const [remModalOpen, setRemModalOpen] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remDesc, setRemDesc] = useState('');
  const [remPatientId, setRemPatientId] = useState('');
  const [remDateKey, setRemDateKey] = useState(today);
  const [remTime, setRemTime] = useState('09:00');
  const [remCategory, setRemCategory] = useState<CustomReminder['category']>('appointment');
  const [remPriority, setRemPriority] = useState<CustomReminder['priority']>('medium');

  useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_module');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        patientName?: string;
        targetModule?: string;
        chip?: string;
      };
      if (!payload.targetModule || payload.targetModule === mode) {
        sessionStorage.removeItem('minadental_focus_patient_module');
        if (payload.patientName) setSearchQuery(payload.patientName);
        if (payload.chip && mode === 'finance') setActiveChip(payload.chip);
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode]);

  const todayRemCount = notifications.filter((n) => n.daysLeft === 0).length;
  const overdueRemCount = notifications.filter((n) => n.daysLeft < 0).length;
  const urgentRemCount = notifications.filter((n) => n.urgency === 'urgent').length;

  const totalDebtorsCount = useMemo(
    () =>
      patients.filter((p) => {
        const pTrts = treatments.filter((t) => t.patientId === p.id);
        const pImps = implants.filter(
          (im) =>
            im.patientId === p.id &&
            !pTrts.some((t) => t.toothPalmer === im.toothPalmer && t.title.includes('ایمپلنت'))
        );
        const trtTotal = pTrts.reduce((s, t) => s + t.finalPrice, 0);
        const trtPaid = pTrts.reduce((s, t) => s + t.paidAmount, 0);
        const impRem = pImps.reduce(
          (s, im) => s + computeImplantCaseEconomics(im, staff).remainingPatientBalance,
          0
        );
        return Math.max(0, trtTotal - trtPaid) + impRem > 0;
      }).length,
    [patients, treatments, implants, staff]
  );
  const activeDoctorsCount = staff.filter((s) => s.role === 'admin' || s.role === 'doctor').length;

  const chips: ModuleChip[] =
    mode === 'finance'
      ? [
          { id: 'overview', label: 'تراکنش‌ها', count: financials.length },
          {
            id: 'installments',
            label: 'اقساط',
            count: financials.filter((f) => f.kind === 'installment').length,
          },
          {
            id: 'checks',
            label: 'چک پاس‌شدنی',
            count: financials.filter((f) => f.kind === 'check').length,
          },
          {
            id: 'guarantee',
            label: 'چک ضمانت',
            count: financials.filter((f) => f.kind === 'guarantee_check').length,
          },
          {
            id: 'promissory',
            label: 'سفته',
            count: financials.filter((f) => f.kind === 'promissory_note').length,
          },
          { id: 'debtors', label: 'بدهکاران', count: totalDebtorsCount },
          ...(canViewShares ? [{ id: 'shares', label: 'کارکرد پزشک', count: activeDoctorsCount }] : []),
        ]
      : [
          { id: 'all_rem', label: 'همه', count: notifications.length },
          { id: 'today_rem', label: 'امروز', count: todayRemCount },
          { id: 'overdue_rem', label: 'گذشته', count: overdueRemCount },
          {
            id: 'pending_rem',
            label: 'در انتظار',
            count: notifications.filter((n) => n.daysLeft > 0).length,
          },
          {
            id: 'fin_rem',
            label: 'چک و اقساط',
            count: notifications.filter((n) => n.category === 'check' || n.category === 'installment')
              .length,
          },
          {
            id: 'clin_rem',
            label: 'درمانی',
            count: notifications.filter(
              (n) =>
                n.category === 'appointment' ||
                n.category === 'lab' ||
                n.category === 'implant'
            ).length,
          },
          { id: 'rem_settings', label: 'تنظیمات' },
        ];

  const totalCollected =
    treatments.reduce((s, t) => s + t.paidAmount, 0) +
    financials
      .filter((f) => f.kind === 'payment' && f.status === 'paid')
      .reduce((s, f) => s + f.amount, 0);
  const totalLabCosts = treatments.reduce((s, t) => s + t.labCost, 0);
  const totalExpenses =
    totalLabCosts +
    financials.filter((f) => f.kind === 'expense').reduce((s, f) => s + f.amount, 0);
  const netBalance = totalCollected - totalExpenses;

  const currentMonthLabel = `${PERSIAN_MONTHS[(todayJalali.jm - 1) % 12] ?? 'مهر'} ${toPersianDigits(todayJalali.jy)}`;
  const perfMonthLabel = `${PERSIAN_MONTHS[(perfMonth - 1) % 12] ?? 'اسفند'} ${toPersianDigits(perfYear)}`;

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

  const monthlyWeeklyStats = useMemo(() => {
    const weeks = [0, 0, 0, 0];
    let monthTotal = 0;

    for (const t of treatments) {
      const p = parseJalaliKey(t.dateKey);
      if (p.jy === todayJalali.jy && p.jm === todayJalali.jm) {
        const wIdx = Math.min(3, Math.floor((p.jd - 1) / 7));
        const val = t.paidAmount > 0 ? t.paidAmount : t.finalPrice;
        weeks[wIdx] += val;
        monthTotal += val;
      }
    }
    for (const f of financials) {
      if (f.status !== 'paid' || f.kind === 'expense') continue;
      const p = parseJalaliKey(f.dueDateKey);
      if (p.jy === todayJalali.jy && p.jm === todayJalali.jm) {
        const wIdx = Math.min(3, Math.floor((p.jd - 1) / 7));
        weeks[wIdx] += f.amount;
        monthTotal += f.amount;
      }
    }
    if (monthTotal === 0 && totalCollected > 0) {
      monthTotal = totalCollected;
      weeks[0] = Math.round(totalCollected * 0.2);
      weeks[1] = Math.round(totalCollected * 0.24);
      weeks[2] = Math.round(totalCollected * 0.26);
      weeks[3] = Math.max(0, totalCollected - weeks[0] - weeks[1] - weeks[2]);
    }
    const maxVal = Math.max(1, ...weeks);
    return {
      monthTotal,
      bars: [
        { label: 'هفته ۱', amount: weeks[0], pct: Math.max(18, Math.round((weeks[0] / maxVal) * 100)) },
        { label: 'هفته ۲', amount: weeks[1], pct: Math.max(18, Math.round((weeks[1] / maxVal) * 100)) },
        { label: 'هفته ۳', amount: weeks[2], pct: Math.max(18, Math.round((weeks[2] / maxVal) * 100)) },
        { label: 'هفته ۴', amount: weeks[3], pct: Math.max(18, Math.round((weeks[3] / maxVal) * 100)) },
      ],
    };
  }, [treatments, financials, todayJalali, totalCollected]);

  const openFinancialReceipt = (f: FinancialItem) => {
    const pat = patients.find((p) => p.id === f.patientId);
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
        { label: 'بابت', value: f.title },
        {
          label: 'وضعیت',
          value: FIN_STATUS_LABELS[f.status],
          highlight: f.status === 'paid' ? 'success' : 'danger',
        },
        ...(f.bankName ? [{ label: 'بانک', value: f.bankName }] : []),
        ...(f.checkNumber ? [{ label: 'شماره سند', value: toPersianDigits(f.checkNumber) }] : []),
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
    const q = searchQuery.trim().toLowerCase();
    return patients
      .map((p) => {
        const pTrts = treatments.filter((t) => t.patientId === p.id);
        const pImps = implants.filter(
          (im) =>
            im.patientId === p.id &&
            !pTrts.some((t) => t.toothPalmer === im.toothPalmer && t.title.includes('ایمپلنت'))
        );
        const trtTotal = pTrts.reduce((s, t) => s + t.finalPrice, 0);
        const trtPaid = pTrts.reduce((s, t) => s + t.paidAmount, 0);
        const impTotal = pImps.reduce(
          (s, im) => s + computeImplantCaseEconomics(im, staff).totalPatientFee,
          0
        );
        const impPaid = pImps.reduce(
          (s, im) => s + computeImplantCaseEconomics(im, staff).totalPaidByPatient,
          0
        );
        const total = trtTotal + impTotal;
        const paid = trtPaid + impPaid;
        const remaining = Math.max(0, total - paid);
        return { patient: p, treatments: pTrts, implants: pImps, total, paid, remaining };
      })
      .filter((d) => {
        if (d.remaining <= 0) return false;
        if (!q) return true;
        return (
          d.patient.fullName.toLowerCase().includes(q) ||
          d.patient.phone.includes(q) ||
          d.patient.fileNumber.toLowerCase().includes(q)
        );
      });
  }, [patients, treatments, implants, staff, searchQuery]);

  const perDoctorLabLedger = useMemo(
    () => computePerDoctorLabLedger(labOrders, implants, treatments, staff),
    [labOrders, implants, treatments, staff]
  );

  const doctorShares = useMemo(() => {
    const docs = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
    const allImplantEconomics = implants.map((im) => ({
      im,
      econ: computeImplantCaseEconomics(im, staff),
    }));

    return docs.map((doc) => {
      const allDocTrts = treatments.filter(
        (t) => t.doctorId === doc.id || t.doctorName === doc.name
      );
      const monthTrts = allDocTrts.filter((t) => {
        const p = parseJalaliKey(t.dateKey);
        return p.jy === perfYear && p.jm === perfMonth;
      });
      const activeTrts = monthTrts.length > 0 ? monthTrts : allDocTrts;

      // CRITICAL RULE: Doctor share is calculated STRICTLY from performed/completed work (status === 'completed')
      // and is 100% independent of patient paidAmount, checks, installments, or debt to the clinic!
      const completedTrts = activeTrts.filter((t) => t.status === 'completed');
      const inProgressTrts = activeTrts.filter((t) => t.status !== 'completed');

      const trtGross = completedTrts.reduce((s, t) => s + t.finalPrice, 0);
      const inProgressGross = inProgressTrts.reduce((s, t) => s + t.finalPrice, 0);
      const trtLab = completedTrts.reduce((s, t) => s + t.labCost, 0);
      const materials = completedTrts.reduce((s, t) => s + (t.materialCost ?? 0), 0);
      const other = completedTrts.reduce((s, t) => s + (t.otherCost ?? 0), 0);
      const discount = completedTrts.reduce((s, t) => s + t.discount, 0);

      // Patient debt on this doctor's completed treatments (clinic collects this; does NOT affect doctor share!)
      const patientDebtToClinicOnDocWorks = completedTrts.reduce(
        (s, t) => s + Math.max(0, t.finalPrice - t.paidAmount),
        0
      );

      // Per-Doctor Lab Ledger entry (explicit lab orders + implant lab works)
      const docLabRow = perDoctorLabLedger.find((r) => r.doctorName === doc.name);
      const standaloneLabCost = docLabRow ? docLabRow.totalLabSettlementCost : 0;
      const lab = Math.max(trtLab, standaloneLabCost);
      const trtNet = Math.max(0, trtGross - lab - materials - other);

      let trtDoctorShare = 0;
      if (doc.shareModel === 'owner_full') {
        trtDoctorShare = Math.round(trtNet);
      } else if (doc.shareModel === 'net_half') {
        trtDoctorShare = Math.round(trtNet / 2);
      } else if (doc.shareModel === 'fixed') {
        trtDoctorShare = Math.round(completedTrts.length * doc.fixedSurgeryFee);
      } else if (doc.shareModel === 'percent') {
        trtDoctorShare = Math.round((trtNet * doc.sharePercent) / 100);
      }

      // Multi-doctor Implant stage rows assigned to this doctor
      // Remember:
      // 1) ONLY Fixture cost is borne by the Clinic Owner (دکتر مهدی امیری) and NOT deducted from surgeon's share base!
      // 2) ONLY performed items (row.isPerformed) count toward earned doctor share!
      const docImplantItems = allImplantEconomics.flatMap(({ im, econ }) =>
        econ.itemRows
          .filter((r) => r.item.doctorName === doc.name)
          .map((r) => ({
            caseId: im.id,
            patientName: im.patientName,
            toothPalmer: im.toothPalmer,
            brand: im.brand,
            row: r,
          }))
      );

      const performedImplantItems = docImplantItems.filter((x) => x.row.isPerformed);
      const pendingImplantItems = docImplantItems.filter((x) => !x.row.isPerformed);

      const implantGross = performedImplantItems.reduce((s, x) => s + x.row.patientFee, 0);
      const pendingImplantGross = pendingImplantItems.reduce((s, x) => s + x.row.patientFee, 0);
      const implantLab = performedImplantItems.reduce((s, x) => s + x.row.labCost, 0);
      const implantDoctorShare = performedImplantItems.reduce((s, x) => s + x.row.doctorShare, 0);

      // If this doctor is the Clinic Owner (owner_full), they pay the fixture costs across all implants
      // and also receive the owner net share from associate doctors' performed implant stages
      const isOwnerDoc = doc.shareModel === 'owner_full' || doc.role === 'admin';
      const ownerFixtureCostBorne = isOwnerDoc
        ? allImplantEconomics.reduce((s, x) => s + x.econ.totalFixtureOwnerCost, 0)
        : 0;
      const ownerShareFromAssociateImplants = isOwnerDoc
        ? allImplantEconomics.reduce(
            (s, { econ }) =>
              s +
              econ.itemRows
                .filter((r) => r.isPerformed && r.item.doctorName !== doc.name)
                .reduce((sub, r) => sub + r.ownerNetShare, 0),
            0
          )
        : 0;

      const completedCount = completedTrts.length + performedImplantItems.length;
      const inProgressCount = inProgressTrts.length + pendingImplantItems.length;

      const gross = trtGross + implantGross;
      const pendingGross = inProgressGross + pendingImplantGross;
      const net = Math.max(0, trtNet + implantGross - implantLab - ownerFixtureCostBorne);
      const doctorShare = Math.max(
        0,
        trtDoctorShare +
          implantDoctorShare +
          ownerShareFromAssociateImplants -
          (isOwnerDoc ? performedImplantItems.reduce((s, x) => s + x.row.fixtureOwnerCost, 0) : 0)
      );

      return {
        doc,
        count: activeTrts.length + docImplantItems.length,
        completedCount,
        inProgressCount,
        gross,
        pendingGross,
        patientDebtToClinicOnDocWorks,
        lab,
        materials,
        other,
        discount,
        net,
        doctorShare,
        implantGross,
        implantDoctorShare,
        ownerFixtureCostBorne,
        ownerShareFromAssociateImplants,
        docImplantItems,
        docLabRow,
      };
    });
  }, [staff, treatments, implants, perDoctorLabLedger, perfYear, perfMonth]);

  const activePerfSummary = useMemo(() => {
    const list =
      selectedDoctorId === 'all'
        ? doctorShares
        : doctorShares.filter((x) => x.doc.id === selectedDoctorId);
    return {
      totalShare: Math.round(list.reduce((s, x) => s + x.doctorShare, 0)),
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
    const q = searchQuery.trim().toLowerCase();
    return financials.filter((f) => {
      if (overviewFilter === 'income' && f.kind === 'expense') return false;
      if (overviewFilter === 'expense' && f.kind !== 'expense') return false;
      if (!q) return true;
      return (
        f.patientName.toLowerCase().includes(q) ||
        f.title.toLowerCase().includes(q) ||
        f.checkNumber.includes(q) ||
        f.bankName.toLowerCase().includes(q)
      );
    });
  }, [financials, overviewFilter, searchQuery]);

  const filteredFinancials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return financials.filter((f) => {
      if (activeChip === 'installments' && f.kind !== 'installment') return false;
      if (activeChip === 'checks' && f.kind !== 'check') return false;
      if (activeChip === 'guarantee' && f.kind !== 'guarantee_check') return false;
      if (activeChip === 'promissory' && f.kind !== 'promissory_note') return false;
      if (!q) return true;
      return (
        f.patientName.toLowerCase().includes(q) ||
        f.title.toLowerCase().includes(q) ||
        f.checkNumber.includes(q) ||
        f.bankName.toLowerCase().includes(q) ||
        (f.guarantorName && f.guarantorName.toLowerCase().includes(q))
      );
    });
  }, [financials, activeChip, searchQuery]);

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
      remaining: pendingItems.reduce((s, f) => s + f.amount, 0),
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
    });
  }, [selectedFinPatient, financials, treatments]);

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

  const liveFinValidationError = useMemo(() => {
    if (finKind !== 'expense' && !finPatientId) {
      return 'انتخاب بیمار الزامی است.';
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
    if (finKind === 'promissory_note' && (!finCheckNo.trim() || !finGuarantorName.trim())) {
      return 'برای ثبت سفته، وارد کردن شماره سفته و نام ضامن الزامی است.';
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
    finTitle,
    finBank,
    finCheckNo,
    finGuarantorName,
    selectedPatientCoverage,
    finBackedTotal,
    finAmount,
    netInstallmentPrincipal,
    finRequireGuaranteeCheck,
    finIsOnAccount,
  ]);

  const groupedInstallmentPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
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
      const paidAmount = sorted.filter((x) => x.status === 'paid').reduce((s, x) => s + x.amount, 0);
      const remainingAmount = Math.max(0, totalAmount - paidAmount);
      const paidSteps = sorted.filter((x) => x.status === 'paid').length;
      const nextDueItem = sorted.find((x) => x.status !== 'paid') ?? null;
      const hasOverdue = sorted.some((x) => x.status !== 'paid' && x.dueDateKey < today);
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
      const totalSteps = f.installmentTotalCount ?? 1;
      const paidSteps = f.status === 'paid' ? totalSteps : f.installmentPaidCount ?? 0;
      const paidAmount = Math.round((paidSteps / Math.max(1, totalSteps)) * f.amount);
      groups.push({
        id: f.id,
        isPlanGroup: false,
        items: [f],
        primary: f,
        totalAmount: f.amount,
        paidAmount,
        remainingAmount: Math.max(0, f.amount - paidAmount),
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
          g.primary.patientName.toLowerCase().includes(q) ||
          g.primary.title.toLowerCase().includes(q)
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

  const openNewFinancialSheet = (presetKind?: FinancialItem['kind']) => {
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
    setFinKind(k);
    setFinTitle(
      k === 'installment'
        ? 'طرح اقساط ماهانه'
        : k === 'check'
        ? 'چک پاس‌شدنی'
        : k === 'guarantee_check'
        ? 'چک ضمانت ۱۲۰٪'
        : FIN_KIND_LABELS[k]
    );
    setFinFormError('');
    setFinDownPayment(0);
    setFinIsOnAccount(false);
    setFinCheckStage('before_work');
    const pat = patients.find((p) => p.id === finPatientId) ?? patients[0];
    if (pat) {
      const cov = evaluatePatientGuaranteeCoverage({
        patientId: pat.id,
        patientName: pat.fullName,
        financials,
        treatments,
      });
      if (k === 'guarantee_check') {
        const base = cov.activeCommitment > 0 ? cov.activeCommitment : 10000000;
        setFinBackedTotal(base);
        setFinAmount(requiredGuaranteeForAmount(base));
      } else if (k === 'installment' && cov.unpaidTreatmentDebt > 0) {
        setFinAmount(cov.unpaidTreatmentDebt);
        setFinRequireGuaranteeCheck(cov.heldGuaranteeTotal > 0);
      }
    }
    setFinModalOpen(true);
  };

  const handleSaveFinancial = async (e: React.FormEvent) => {
    e.preventDefault();
    setFinFormError('');
    const pat = patients.find((p) => p.id === finPatientId) ?? patients[0];
    if (!pat && finKind !== 'expense') return;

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

      const planId = `plan_${Date.now().toString(36)}`;
      const totalMonths = autoMonthlySchedule.length;
      const baseTitle = finTitle.trim() || 'قسط درمان';

      if (finDownPayment > 0 && pat) {
        await upsertFinancial(
          {
            patientId: pat.id,
            patientName: pat.fullName,
            doctorName: finDoctorName || defaultDoctorNameForStaff,
            toothPalmer: finTooth,
            kind: 'payment',
            title: `پیش‌پرداخت / علی‌الحساب: ${baseTitle}`,
            amount: finDownPayment,
            issueDateKey: today,
            dueDateKey: today,
            status: 'paid',
            paymentMethod: 'card',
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
            doctorName: finDoctorName || defaultDoctorNameForStaff,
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
          { skipConfirmation: i > 0 }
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

    await upsertFinancial({
      patientId: finKind === 'expense' ? '' : pat?.id ?? '',
      patientName: finKind === 'expense' ? 'هزینه مطب' : pat?.fullName ?? '',
      doctorName: finKind === 'expense' ? defaultDoctorNameForStaff : (finDoctorName || defaultDoctorNameForStaff),
      toothPalmer: finKind === 'expense' ? 'مطب' : finTooth,
      kind: finKind,
      title: finTitle.trim() || FIN_KIND_LABELS[finKind],
      amount: finAmount,
      issueDateKey: today,
      dueDateKey: finDueDate,
      status: finKind === 'payment' || finKind === 'expense' ? 'paid' : 'pending',
      bankName: finKind === 'check' || finKind === 'guarantee_check' ? finBank : '',
      checkNumber:
        finKind === 'check' || finKind === 'guarantee_check' || finKind === 'promissory_note'
          ? finCheckNo
          : '',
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
      reminderDaysBefore: finRemDays,
      notes: '',
    });
    setFinModalOpen(false);
    setFeedback(`${FIN_KIND_LABELS[finKind]} ثبت شد.`);
    setFinGuarantorName('');
    setFinGuarantorPhone('');
    setFinIsOnAccount(false);
  };

  const handlePayOneInstallment = async (f: FinancialItem) => {
    if (f.installmentPlanId) {
      await upsertFinancial({
        ...f,
        installmentPaidCount: 1,
        status: 'paid',
      });
      await upsertFinancial(
        {
          patientId: f.patientId,
          patientName: f.patientName,
          doctorName: f.doctorName || defaultDoctorNameForStaff,
          toothPalmer: f.toothPalmer || '',
          kind: 'payment',
          title: `پرداخت ${f.title}`,
          amount: f.amount,
          issueDateKey: today,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: 'card',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: `وصول قسط سررسید ${formatJalaliDisplay(f.dueDateKey)}`,
        },
        { skipConfirmation: true }
      );
      setFeedback(`${f.title} برای ${f.patientName} تسویه و در درآمد ثبت شد.`);
      return;
    }

    const totalCount = f.installmentTotalCount ?? 1;
    const paidCount = f.installmentPaidCount ?? 0;
    const nextPaid = Math.min(totalCount, paidCount + 1);
    const isCompleted = nextPaid >= totalCount;
    await upsertFinancial({
      ...f,
      installmentTotalCount: totalCount,
      installmentPaidCount: nextPaid,
      status: isCompleted ? 'paid' : 'pending',
    });
    setFeedback(
      isCompleted
        ? `تمام اقساط ${f.patientName} تسویه شد.`
        : `قسط ${toPersianDigits(nextPaid)} از ${toPersianDigits(totalCount)} برای ${f.patientName} ثبت شد.`
    );
  };

  const handleConfirmSpendCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!endorsingCheck || !endorseRecipient.trim()) return;
    await upsertFinancial({
      ...endorsingCheck,
      status: 'paid',
      endorsedTo: endorseRecipient.trim(),
      spentDateKey: today,
      notes: endorsingCheck.notes
        ? `${endorsingCheck.notes} · خرج‌شده به ${endorseRecipient.trim()}`
        : `خرج‌شده به ${endorseRecipient.trim()}`,
    });
    setFeedback(`چک ${endorsingCheck.patientName} به «${endorseRecipient.trim()}» خرج و ثبت شد.`);
    setEndorsingCheck(null);
  };

  const handleReturnGuaranteeCheck = async (f: FinancialItem) => {
    const cov = evaluatePatientGuaranteeCoverage({
      patientId: f.patientId,
      patientName: f.patientName,
      financials,
      treatments,
    });
    if (!cov.canReturnGuarantee) {
      setFeedback(
        `امکان عودت نیست: ${f.patientName} هنوز بدهی/قسط تسویه‌نشده دارد و چک ضمانت باید نزد مطب بماند.`
      );
      return;
    }
    await upsertFinancial({ ...f, status: 'returned' });
    setFeedback(`چک ضمانت ${f.patientName} پس از تسویه کامل عودت داده شد.`);
  };

  const handleSaveCustomReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    const pat = patients.find((p) => p.id === remPatientId);
    await upsertCustomReminder({
      title: remTitle.trim(),
      notes: remDesc.trim() || undefined,
      patientId: pat?.id,
      patientName: pat?.fullName,
      dueDateKey: remDateKey,
      time: remTime,
      category: remCategory,
      priority: remPriority,
      done: false,
    });
    setRemTitle('');
    setRemDesc('');
    setRemPatientId('');
    setRemModalOpen(false);
    setFeedback('یادآوری جدید ثبت شد.');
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
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setRemModalOpen(true);
            }}
            className="w-10 h-10 rounded-full bg-red-500 text-white flex items-center justify-center shadow-sm hover:bg-red-600 active:scale-95 transition"
            aria-label="یادآوری جدید"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* ==================== FINANCE OVERVIEW (MATCHING 001508) ==================== */}
      {mode === 'finance' && activeChip === 'overview' && (
        <div className="space-y-3">
          {/* Top 2 KPI Cards: Total Income / Total Expense */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span>درآمد کل</span>
              </div>
              <p className="text-base sm:text-lg font-black text-emerald-600 tabular-nums mt-1.5">
                {shortToman(totalCollected)}
              </p>
            </div>
            <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                <TrendingDown className="w-4 h-4 text-rose-600" />
                <span>هزینه کل</span>
              </div>
              <p className="text-base sm:text-lg font-black text-rose-600 tabular-nums mt-1.5">
                {shortToman(totalExpenses)}
              </p>
            </div>
          </div>

          {/* Net Profit / Loss Card + 4-Week Jalali Bar Chart */}
          <div
            className={`rounded-[24px] bg-white/95 border border-slate-200/80 border-t-4 p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3 ${
              netBalance >= 0 ? 'border-t-emerald-500' : 'border-t-rose-500'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-slate-500">سود / زیان خالص</span>
                <p
                  className={`text-xl font-black tabular-nums mt-0.5 ${
                    netBalance >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {shortToman(netBalance)}
                </p>
              </div>
              <div className="text-left text-[11px] font-black tabular-nums space-y-0.5">
                <span className="block text-slate-400">{currentMonthLabel}</span>
                <span className="block text-emerald-600">+{toPersianDigits(monthlyWeeklyStats.monthTotal.toLocaleString('en-US'))}</span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2.5 items-end h-16 pt-2 border-t border-slate-100">
              {monthlyWeeklyStats.bars.map((bar) => (
                <div key={bar.label} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className="w-4 rounded-t-lg bg-emerald-500/85 transition-all"
                      style={{ height: `${bar.pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 whitespace-nowrap">
                    {bar.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Transactions Filter & Add Card */}
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900">تراکنش‌ها</h3>
              {canManageFinance && (
                <button
                  type="button"
                  onClick={() => openNewFinancialSheet('payment')}
                  className="w-9 h-9 rounded-full bg-green-600 text-white flex items-center justify-center shadow-xs"
                  aria-label="تراکنش جدید"
                >
                  <Plus className="w-4.5 h-4.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'income', label: 'درآمد' },
                  { id: 'expense', label: 'هزینه' },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setOverviewFilter(flt.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-black transition ${
                    overviewFilter === flt.id
                      ? 'bg-green-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Transaction List */}
          <PaginatedCardList
            items={filteredOverviewFinancials}
            pageSize={30}
            renderItem={(f) => {
              const isExpense = f.kind === 'expense';
              return (
                <div
                  key={f.id}
                  className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] px-3 py-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isExpense ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
                      }`}
                    >
                      {isExpense ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words min-w-0 flex-1">
                          {f.patientName && f.patientName !== 'هزینه مطب' ? f.patientName : f.title}
                        </h4>
                        <span
                          className={`text-[12.5px] font-black tabular-nums whitespace-nowrap shrink-0 leading-tight ${
                            isExpense ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {isExpense ? '−' : '+'}
                          {toPersianDigits(f.amount.toLocaleString('en-US'))}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5 text-[10.5px] font-bold leading-tight">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-slate-400 tabular-nums min-w-0">
                          {f.patientName && f.patientName !== 'هزینه مطب' && (
                            <span className="text-slate-600 break-words">{f.title} ·</span>
                          )}
                          <span>{formatJalaliDisplay(f.dueDateKey)}</span>
                          <span className="px-1.5 py-0 rounded-full bg-slate-100 text-slate-600 text-[9.5px]">
                            {FIN_KIND_LABELS[f.kind]}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openFinancialReceipt(f)}
                          className="text-[10.5px] font-black text-slate-500 hover:text-slate-800 flex items-center gap-0.5 shrink-0"
                        >
                          <Printer className="w-3 h-3" />
                          <span>قبض</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }}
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
              className={`rounded-[24px] bg-white/95 border border-slate-200/80 border-t-4 p-4 flex items-center justify-between gap-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)] ${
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
                <span className="text-xs font-bold text-slate-500">
                  {activeChip === 'installments'
                    ? 'باقیمانده اقساط فعال'
                    : activeChip === 'promissory'
                    ? 'سفته‌های در جریان'
                    : activeChip === 'guarantee'
                    ? 'چک‌های ضمانت نزد مطب (۱۲۰٪)'
                    : 'چک‌های پاس‌شدنی در جریان'}
                </span>
                <p
                  className={`text-xl font-black tabular-nums mt-0.5 ${
                    activeChip === 'installments'
                      ? 'text-emerald-600'
                      : activeChip === 'promissory'
                      ? 'text-violet-600'
                      : activeChip === 'guarantee'
                      ? 'text-indigo-600'
                      : 'text-amber-600'
                  }`}
                >
                  {shortToman(activeKindSummary.remaining)}
                </p>
                {activeChip === 'guarantee' && activeKindSummary.remaining > 0 && (
                  <p className="text-[11px] font-extrabold text-indigo-700 mt-0.5 tabular-nums">
                    سقف پوشش کار/اقساط: {shortToman(maxWorkCeilingForGuarantee(activeKindSummary.remaining))}
                  </p>
                )}
              </div>
              <div className="text-left text-[11px] font-bold space-y-1 tabular-nums">
                <span className="block text-slate-500">
                  تعداد: {toPersianDigits(activeKindSummary.count)}
                </span>
                {activeKindSummary.overdueCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-600 font-black">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {toPersianDigits(activeKindSummary.overdueCount)} سررسید گذشته
                  </span>
                )}
              </div>
            </div>

            {/* Section Header + Circular + */}
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black text-slate-700">
                {activeChip === 'installments'
                  ? 'طرح‌های اقساطی ماهانه'
                  : activeChip === 'promissory'
                  ? 'سفته‌های دریافتی'
                  : activeChip === 'guarantee'
                  ? 'چک‌های ضمانت (نگهداری تا پایان اقساط)'
                  : 'چک‌های پاس‌شدنی و قابل خرج'}
              </span>
              {canManageFinance && (
                <button
                  type="button"
                  onClick={() => openNewFinancialSheet()}
                  className={`w-9 h-9 rounded-full text-white flex items-center justify-center shadow-xs ${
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
              <PaginatedCardList
                items={groupedInstallmentPlans}
                pageSize={30}
                renderItem={(grp) => {
                  const f = grp.primary;
                  const pct = Math.min(100, Math.round((grp.paidSteps / Math.max(1, grp.totalSteps)) * 100));
                  const cov = evaluatePatientGuaranteeCoverage({
                    patientId: f.patientId,
                    patientName: f.patientName,
                    financials,
                    treatments,
                  });
                  const isCompleted = grp.remainingAmount <= 0 || grp.paidSteps >= grp.totalSteps;
                  const isExpanded = expandedPlans[grp.id] ?? false;
                  const nextInst = grp.nextDueItem;

                  return (
                    <div
                      key={grp.id}
                      className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] px-3 py-2.5 space-y-1.5"
                    >
                      {/* COMPACT HEADER: Full Name + Title + Badges (Right) | Status + Print + Delete (Left) */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                            {f.patientName}
                          </h4>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10.5px] font-bold text-slate-500 leading-tight">
                            <span className="break-words">{f.title}</span>
                            {f.toothPalmer && f.toothPalmer !== 'مطب' && (
                              <PalmerBadge code={f.toothPalmer} accentHex={theme.primaryHex} size="xs" />
                            )}
                            {grp.isPlanGroup && (
                              <span className="px-1.5 py-0 rounded-full bg-emerald-50 text-emerald-700 text-[9.5px] font-black">
                                {toPersianDigits(grp.totalSteps)} ماهه
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black whitespace-nowrap ${
                              isCompleted
                                ? 'bg-emerald-100 text-emerald-700'
                                : grp.hasOverdue
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isCompleted ? 'تسویه' : grp.hasOverdue ? 'معوق' : 'فعال'}
                          </span>
                          <button
                            type="button"
                            onClick={() => openFinancialReceipt(nextInst ?? f)}
                            className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 shrink-0"
                            title="چاپ قبض"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canManageFinance && isAdminUser && (
                            <button
                              type="button"
                              onClick={() => void deleteFinancial((nextInst ?? f).id)}
                              className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center shrink-0"
                              aria-label="حذف"
                              title="حذف (قفل رمز مدیر)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 120% Guarantee Ceiling Warning on Patient Plan */}
                      {cov.isExceeded && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>
                            هشدار سقف چک ضمانت: بدهی ({shortToman(cov.activeCommitment)}) از سقف پوشش ({shortToman(cov.maxCoveredPrincipal)}) بیشتر است!
                          </span>
                        </div>
                      )}

                      {/* Progress Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                          <span className="text-slate-500">
                            پرداخت‌شده: {toPersianDigits(grp.paidAmount.toLocaleString('en-US'))} /{' '}
                            {toPersianDigits(grp.totalAmount.toLocaleString('en-US'))}
                          </span>
                          <span className="text-emerald-600 font-black">{toPersianDigits(pct)}٪</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 tabular-nums">
                          <span>
                            {toPersianDigits(grp.paidSteps)} / {toPersianDigits(grp.totalSteps)} قسط
                          </span>
                          {nextInst && (
                            <span className={nextInst.dueDateKey < today ? 'text-rose-600 font-black' : ''}>
                              قسط بعدی: {formatJalaliDisplay(nextInst.dueDateKey)} ({shortToman(nextInst.amount)})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Monthly Breakdown Expandable List for Auto-Generated Plans */}
                      {grp.isPlanGroup && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPlans((prev) => ({ ...prev, [grp.id]: !isExpanded }))
                            }
                            className="w-full py-1.5 px-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-[11px] font-black text-slate-700 flex items-center justify-between"
                          >
                            <span>جدول سررسید ماهانه ({toPersianDigits(grp.items.length)} قسط)</span>
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2">
                              {grp.items.map((step, sIdx) => {
                                const stepDone = step.status === 'paid';
                                const stepOverdue = !stepDone && step.dueDateKey < today;
                                return (
                                  <div
                                    key={step.id}
                                    className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-black text-slate-800 block">
                                        قسط {toPersianDigits(sIdx + 1)} · {formatJalaliDisplay(step.dueDateKey)}
                                      </span>
                                      <span className="font-bold text-slate-500 tabular-nums">
                                        {shortToman(step.amount)}
                                      </span>
                                    </div>
                                    {stepDone ? (
                                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 font-black">
                                        پرداخت شد
                                      </span>
                                    ) : (
                                      <div className="flex items-center gap-1.5">
                                        {stepOverdue && (
                                          <span className="px-1.5 py-0.5 rounded-lg bg-rose-100 text-rose-700 font-black">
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
                                            className="px-2.5 py-1 rounded-lg bg-green-600 text-white font-black"
                                          >
                                            پرداخت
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
                      )}

                      {/* Primary Next Installment Pay Button */}
                      <div className="flex items-center gap-2">
                        {canManageFinance && nextInst && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('success');
                              void handlePayOneInstallment(nextInst);
                            }}
                            className="flex-1 py-2.5 rounded-2xl bg-green-600 hover:bg-green-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              ثبت پرداخت قسط (
                              {shortToman(
                                grp.isPlanGroup
                                  ? nextInst.amount
                                  : nextInst.installmentAmountEach ??
                                      Math.round(nextInst.amount / Math.max(1, grp.totalSteps))
                              )}
                              )
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
            ) : (
              <PaginatedCardList
                items={filteredFinancials}
                pageSize={30}
                renderItem={(f) => {
                  const isGuarantee = f.kind === 'guarantee_check';
                  const isCheck = f.kind === 'check';
                  const cov = isGuarantee
                    ? evaluatePatientGuaranteeCoverage({
                        patientId: f.patientId,
                        patientName: f.patientName,
                        financials,
                        treatments,
                      })
                    : null;

                  const stBadgeCls =
                    f.status === 'paid'
                      ? f.endorsedTo
                        ? 'bg-teal-100 text-teal-800'
                        : 'bg-emerald-100 text-emerald-700'
                      : f.status === 'returned'
                      ? 'bg-sky-100 text-sky-700'
                      : f.status === 'bounced'
                      ? 'bg-rose-100 text-rose-700'
                      : isGuarantee
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-amber-100 text-amber-800';

                  const statusText =
                    isCheck && f.status === 'paid'
                      ? f.endorsedTo
                        ? `خرج‌شده به ${f.endorsedTo}`
                        : 'پاس‌شده'
                      : isGuarantee && f.status === 'pending'
                      ? 'نزد مطب تا پایان اقساط'
                      : FIN_STATUS_LABELS[f.status];

                  return (
                    <div
                      key={f.id}
                      className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5"
                    >
                      {/* Header Row */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 ${
                              f.kind === 'promissory_note'
                                ? 'bg-violet-50 text-violet-600'
                                : isGuarantee
                                ? 'bg-indigo-50 text-indigo-600'
                                : 'bg-amber-50 text-amber-600'
                            }`}
                          >
                            {f.kind === 'promissory_note' ? (
                              <ScrollText className="w-5 h-5" />
                            ) : isGuarantee ? (
                              <ShieldCheck className="w-5 h-5" />
                            ) : (
                              <FileCheck2 className="w-5 h-5" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                              {f.patientName}
                            </h4>
                            <p className="text-[10.5px] font-bold text-slate-400 leading-tight break-words mt-0.5 tabular-nums">
                              {f.checkNumber ? `#${toPersianDigits(f.checkNumber)} · ` : ''}
                              {f.bankName ? `بانک ${f.bankName} · ` : ''}
                              سررسید {formatJalaliDisplay(f.dueDateKey)}
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              <span className={`px-1.5 py-0 rounded-full text-[9.5px] font-black whitespace-nowrap ${stBadgeCls}`}>
                                {statusText}
                              </span>
                              {f.toothPalmer && f.toothPalmer !== 'مطب' && (
                                <PalmerBadge code={f.toothPalmer} accentHex={theme.primaryHex} size="xs" />
                              )}
                              {f.checkStage && (
                                <span className="px-1.5 py-0 rounded-full bg-slate-100 text-slate-700 text-[9.5px] font-extrabold">
                                  {CHECK_STAGE_LABELS[f.checkStage]}
                                </span>
                              )}
                              {f.isOnAccount && f.checkStage !== 'on_account' && (
                                <span className="px-1.5 py-0 rounded-full bg-sky-50 text-sky-700 text-[9.5px] font-black">
                                  علی‌الحساب
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openFinancialReceipt(f)}
                            className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200"
                            title="چاپ قبض"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canManageFinance && isAdminUser && (
                            <button
                              type="button"
                              onClick={() => void deleteFinancial(f.id)}
                              className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center"
                              aria-label="حذف"
                              title="حذف (قفل رمز مدیر)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 120% Guarantee Coverage Metrics & Alerts */}
                      {isGuarantee && cov && (
                        <div className="space-y-1.5">
                          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-2 flex items-center justify-between text-[11px] tabular-nums">
                            <span className="font-bold text-indigo-900">
                              سقف مجاز کار / اقساط (ضمانت ÷ ۱٫۲):
                            </span>
                            <strong className="font-black text-indigo-700">
                              {shortToman(maxWorkCeilingForGuarantee(f.amount))}
                            </strong>
                          </div>

                          {f.status === 'pending' && cov.isExceeded && (
                            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800 flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                              <span>
                                خطای سقف ضمانت: مبلغ کار/بدهی بیمار ({shortToman(cov.activeCommitment)}) از سقف پوشش ۱۲۰٪ بیشتر است! کسری ضمانت: {shortToman(cov.shortfallGuarantee)}
                              </span>
                            </div>
                          )}

                          {f.status === 'pending' && cov.canReturnGuarantee && (
                            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-black text-emerald-800 flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>اقساط و بدهی بیمار کامل تسویه شد — چک ضمانت آماده عودت است</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Guarantor Info for Promissory Note */}
                      {f.kind === 'promissory_note' && f.guarantorName && (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                          <UserCheck className="w-3.5 h-3.5 text-violet-500" />
                          <span>
                            ضامن: {f.guarantorName}
                            {f.guarantorPhone ? ` (${toPersianDigits(f.guarantorPhone)})` : ''}
                          </span>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canManageFinance && f.status === 'pending' && !isGuarantee && (
                            <>
                              <button
                                type="button"
                                onClick={() => void upsertFinancial({ ...f, status: 'paid' })}
                                className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-black flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isCheck ? 'پاس شد' : 'تسویه'}
                              </button>
                              {isCheck && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEndorseRecipient('لابراتوار');
                                    setEndorsingCheck(f);
                                  }}
                                  className="px-2.5 py-1.5 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-black flex items-center gap-1"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                  خرج کردن
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void upsertFinancial({ ...f, status: 'bounced' })}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                برگشت
                              </button>
                            </>
                          )}

                          {canManageFinance && f.status === 'pending' && isGuarantee && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleReturnGuaranteeCheck(f)}
                                className={`px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                                  cov?.canReturnGuarantee
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-slate-100 text-slate-500 border-slate-200'
                                }`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                عودت به بیمار
                              </button>
                              <button
                                type="button"
                                onClick={() => void upsertFinancial({ ...f, status: 'bounced' })}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                برگشت
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => openFinancialReceipt(f)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Printer className="w-3 h-3" />
                            چاپ قبض
                          </button>
                        </div>

                        <span
                          className={`text-sm font-black tabular-nums ${
                            f.kind === 'promissory_note'
                              ? 'text-violet-600'
                              : isGuarantee
                              ? 'text-indigo-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {shortToman(f.amount)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
            )}
          </div>
        )}

      {/* ==================== DEBTORS ==================== */}
      {mode === 'finance' && activeChip === 'debtors' && (
        <PaginatedCardList
          items={debtors}
          pageSize={30}
          renderItem={(d) => {
            const isOpen = expandedDebtors[d.patient.id] ?? false;
            return (
              <div
                key={d.patient.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedDebtors((p) => ({ ...p, [d.patient.id]: !isOpen }))
                  }
                  className="w-full px-3 py-2.5 text-right space-y-0.5"
                >
                  {/* COMPACT LINE 1: Full Name (Right) | Remaining Debt + Chevron (Left) */}
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words min-w-0 flex-1">
                      {d.patient.fullName}
                    </h4>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[12.5px] font-black text-rose-600 tabular-nums whitespace-nowrap leading-tight">
                        {shortToman(d.remaining)}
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
                  {/* COMPACT LINE 2: Phone & Treatments + Implants Count */}
                  <p className="text-[10.5px] font-bold text-slate-400 tabular-nums leading-tight break-words">
                    {toPersianDigits(d.patient.phone)} · {toPersianDigits(d.treatments.length)} درمان
                    {d.implants.length > 0 ? ` · ${toPersianDigits(d.implants.length)} پرونده ایمپلنت` : ''}
                  </p>
                </button>
                {isOpen && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 space-y-2 bg-slate-50/50">
                    {d.treatments.map((t) => {
                      const tRem = Math.max(0, t.finalPrice - t.paidAmount);
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl bg-white p-2.5 border border-slate-200/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <PalmerBadge code={t.toothPalmer} accentHex="#E11D48" size="xs" />
                            <div className="min-w-0 flex-1">
                              <p className="font-black text-slate-800 leading-snug break-words">{t.title}</p>
                              <p className="text-[10.5px] font-bold text-slate-400 mt-0.5 leading-snug break-words">
                                {formatJalaliDisplay(t.dateKey)} · {t.doctorName}
                              </p>
                            </div>
                          </div>
                          <span className={`font-black tabular-nums shrink-0 ${tRem > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {tRem > 0 ? shortToman(tRem) : 'تسویه'}
                          </span>
                        </div>
                      );
                    })}
                    {d.implants.map((im) => {
                      const econ = computeImplantCaseEconomics(im, staff);
                      const imRem = econ.remainingPatientBalance;
                      return (
                        <div
                          key={im.id}
                          className="rounded-xl bg-cyan-50/50 p-2.5 border border-cyan-200/80 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                            <div className="min-w-0 flex-1">
                              <p className="font-black text-slate-800 leading-snug break-words">
                                پرونده ایمپلنت {im.brand} ({im.implantSize || 'استاندارد'})
                              </p>
                              <p className="text-[10.5px] font-bold text-slate-400 mt-0.5 leading-snug break-words">
                                {formatJalaliDisplay(im.surgeryDateKey)} · {im.doctorName} · دریافتی:{' '}
                                {shortToman(econ.totalPaidByPatient)} از {shortToman(econ.totalPatientFee)}
                              </p>
                            </div>
                          </div>
                          <span className={`font-black tabular-nums shrink-0 ${imRem > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {imRem > 0 ? shortToman(imRem) : 'تسویه'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* ==================== DOCTOR PERFORMANCE & SHARES (MATCHING 001534 + 100% JALALI) ==================== */}
      {mode === 'finance' && activeChip === 'shares' && canViewShares && (
        <div className="space-y-3">
          {/* Jalali Month Picker & Doctor Filter */}
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftPerfMonth(-1)}
                className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center"
                aria-label="ماه قبل"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs sm:text-sm font-black text-slate-900 min-w-[92px] text-center tabular-nums">
                {perfMonthLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftPerfMonth(1)}
                className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center"
                aria-label="ماه بعد"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black text-slate-800"
            >
              <option value="all">همه پزشکان</option>
              {doctorShares.map(({ doc }) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name}
                </option>
              ))}
            </select>
          </div>

          {/* Core Rule Banner: Performed-Work-Only Doctor Share + Complete Separation from Patient Checks/Installments/Debt */}
          <div className="rounded-[20px] bg-gradient-to-l from-emerald-50 via-white to-amber-50 border border-emerald-200/80 p-3 space-y-1">
            <h4 className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                قانون قطعی محاسبه کارکرد پزشک: فقط از روی کار انجام‌شده (۱۰۰٪ جدا از چک، اقساط و بدهی بیمار به مطب)
              </span>
            </h4>
            <p className="text-[10.5px] font-bold text-slate-600 leading-relaxed">
              سهم هر پزشک منحصراً بر اساس درمان‌ها و مراحل ایمپلنتی که <strong>انجام و تکمیل شده‌اند</strong> محاسبه می‌شود و هیچ ارتباطی با نحوه پرداخت بیمار (چک، اقساط یا مانده بدهی بیمار به مطب) ندارد؛ طرف حساب مالی بیمار، مطب است و در ایمپلنت نیز <strong>فقط هزینه فیکسچر با مطب (دکتر مهدی امیری)</strong> است.
            </p>
          </div>

          {/* Purple Gradient Doctor Earnings Hero Card */}
          <div className="rounded-[24px] bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-700 p-4 text-white shadow-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold text-violet-100">
                  دستمزد قطعی پزشک (فقط کارهای انجام‌شده این ماه)
                </span>
                <p className="text-2xl font-black tabular-nums mt-0.5">
                  {toPersianDigits(activePerfSummary.totalShare.toLocaleString('en-US'))}
                </p>
                <span className="text-[11px] font-bold text-violet-200">
                  تومان · مستقل از چک و اقساط بیماران نزد مطب
                </span>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
                <Stethoscope className="w-5.5 h-5.5 text-white" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-center tabular-nums">
              <div>
                <span className="text-[10.5px] text-violet-200 block">کل موارد ثبت‌شده</span>
                <strong className="text-sm font-black">{toPersianDigits(activePerfSummary.count)}</strong>
              </div>
              <div>
                <span className="text-[10.5px] text-emerald-200 block">انجام‌شده (مبنای سهم)</span>
                <strong className="text-sm font-black text-emerald-100">
                  {toPersianDigits(activePerfSummary.completedCount)}
                </strong>
              </div>
              <div>
                <span className="text-[10.5px] text-violet-200 block">در حال انجام (آتی)</span>
                <strong className="text-sm font-black">{toPersianDigits(activePerfSummary.inProgressCount)}</strong>
              </div>
            </div>
          </div>

          {/* Itemized Monthly Breakdown Card */}
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-2.5 text-xs">
            <span className="block font-black text-slate-800">
              تفکیک کارکرد انجام‌شده پزشکان، لابراتوار و فیکسچر مطب
            </span>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-violet-700">
                <Stethoscope className="w-3.5 h-3.5" />
                دستمزد و سهم خالص پزشکان (از کارهای انجام‌شده)
              </span>
              <span className="font-black text-violet-700 tabular-nums">{shortToman(activePerfSummary.totalShare)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-pink-600">
                <FlaskConical className="w-3.5 h-3.5" />
                هزینه ساخت لابراتوار (تسویه با لب)
              </span>
              <span className="font-black text-pink-600 tabular-nums">{shortToman(activePerfSummary.totalLab)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-amber-700">
                <ShieldCheck className="w-3.5 h-3.5" />
                فقط هزینه خرید فیکسچر ایمپلنت (با مطب / دکتر مهدی امیری)
              </span>
              <span className="font-black text-amber-700 tabular-nums">{shortToman(activePerfSummary.totalFixtureOwner)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-orange-600">
                <Package className="w-3.5 h-3.5" />
                مواد مصرفی
              </span>
              <span className="font-black text-orange-600 tabular-nums">{shortToman(activePerfSummary.totalMaterials)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-slate-600">
                <Wallet className="w-3.5 h-3.5" />
                سایر
              </span>
              <span className="font-black text-slate-700 tabular-nums">{shortToman(activePerfSummary.totalOther)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-emerald-600">
                <TrendingUp className="w-3.5 h-3.5" />
                تخفیف
              </span>
              <span className="font-black text-emerald-600 tabular-nums">−{shortToman(activePerfSummary.totalDiscount)}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 font-black">
              <span className="text-slate-900">جمع کل کارکرد انجام‌شده (مبنای سهم)</span>
              <span className="text-slate-900 tabular-nums">{shortToman(activePerfSummary.totalGross)}</span>
            </div>
            {activePerfSummary.totalPendingGross > 0 && (
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>درمان‌ها و مراحل آتی (انجام‌نشده — خارج از سهم فعلی)</span>
                <span className="tabular-nums">{shortToman(activePerfSummary.totalPendingGross)}</span>
              </div>
            )}
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-bold text-slate-600 tabular-nums">
              <span>
                بدهی/چک/اقساط بیماران به مطب بابت این درمان‌ها (طرف حساب: مطب):
              </span>
              <span className="font-black text-rose-600">
                {shortToman(activePerfSummary.totalPatientDebtToClinic)} (بی‌تاثیر بر سهم پزشک ✓)
              </span>
            </div>
          </div>

          {/* Per-Doctor Share Cards (With Expandable Per-Doctor Lab Cost Ledger & Implant Stage Shares) */}
          {doctorShares
            .filter((x) => selectedDoctorId === 'all' || x.doc.id === selectedDoctorId)
            .map(
              ({
                doc,
                completedCount,
                inProgressCount,
                gross,
                pendingGross,
                patientDebtToClinicOnDocWorks,
                lab,
                net,
                doctorShare,
                implantDoctorShare,
                ownerFixtureCostBorne,
                ownerShareFromAssociateImplants,
                docImplantItems,
                docLabRow,
              }) => {
                const isDocLabOpen = expandedDocLabInShares[doc.id] ?? false;
                const labRowCount =
                  (docLabRow?.orders.length || 0) + (docLabRow?.implantLabItems.length || 0);

                return (
                  <div
                    key={doc.id}
                    className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="text-sm font-black text-slate-900">{doc.name}</h4>
                          {doc.shareModel === 'owner_full' && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[9.5px] font-black">
                              مالک کلینیک (فقط هزینه فیکسچر با مطب)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-bold text-violet-600">
                          {SHARE_MODEL_LABELS[doc.shareModel]}
                        </p>
                      </div>
                      <div className="text-left tabular-nums">
                        <span className="block text-[10px] font-bold text-slate-400">
                          سهم قطعی (کار انجام‌شده)
                        </span>
                        <span className="text-sm font-black text-emerald-600">{shortToman(doctorShare)}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums bg-slate-50 p-2.5 rounded-xl">
                      <div>
                        <span className="text-slate-400 block">انجام‌شده / آتی</span>
                        <strong className="font-black text-slate-800">
                          {toPersianDigits(completedCount)} انجام‌شده
                          {inProgressCount > 0 ? ` (${toPersianDigits(inProgressCount)} آتی)` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block">کارکرد انجام‌شده</span>
                        <strong className="font-black text-slate-800">{shortToman(gross)}</strong>
                      </div>
                      <div>
                        <span className="text-pink-600 font-bold block">هزینه لب این پزشک</span>
                        <strong className="font-black text-pink-700">{shortToman(lab)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block">خالص پس از کسورات</span>
                        <strong className="font-black text-slate-800">{shortToman(net)}</strong>
                      </div>
                    </div>

                    {/* Separation Note for Patient Debt/Checks/Installments vs Doctor Performed Work */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70 px-2.5 py-1.5 text-[10px] font-bold text-emerald-900 tabular-nums">
                      <span>
                        ✓ سهم پزشک فقط از روی {toPersianDigits(completedCount)} کار انجام‌شده محاسبه شده است
                        {pendingGross > 0 ? ` (کارهای آتی انجام‌نشده: ${shortToman(pendingGross)})` : ''}
                      </span>
                      <span className="text-slate-600">
                        {patientDebtToClinicOnDocWorks > 0
                          ? `مانده چک/اقساط بیمار نزد مطب: ${shortToman(patientDebtToClinicOnDocWorks)} (مجزا از سهم پزشک)`
                          : 'تسویه بیمار با مطب کامل'}
                      </span>
                    </div>

                    {/* Implant & Owner Fixture Rule Highlights */}
                    {(implantDoctorShare > 0 || ownerFixtureCostBorne > 0 || ownerShareFromAssociateImplants > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums">
                        {implantDoctorShare > 0 && (
                          <span className="px-2 py-1 rounded-lg bg-cyan-50 text-cyan-800 border border-cyan-200 font-black">
                            سهم از مراحل انجام‌شده ایمپلنت: {shortToman(implantDoctorShare)}
                          </span>
                        )}
                        {ownerFixtureCostBorne > 0 && (
                          <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-black">
                            کسر هزینه خرید فیکسچر (فقط با مطب): −{shortToman(ownerFixtureCostBorne)}
                          </span>
                        )}
                        {ownerShareFromAssociateImplants > 0 && (
                          <span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-black">
                            سهم مطب از ایمپلنت سایر پزشکان: +{shortToman(ownerShareFromAssociateImplants)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Expandable Per-Doctor Lab Cost & Implant Audit Button */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDocLabInShares((p) => ({ ...p, [doc.id]: !isDocLabOpen }))
                        }
                        className="px-3 py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 text-pink-800 border border-pink-200 text-[11px] font-black flex items-center gap-1.5 transition"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>
                          لیست و چک کردن هزینه لابراتوار و ایمپلنت پزشک ({toPersianDigits(labRowCount)} لب ·{' '}
                          {toPersianDigits(docImplantItems.length)} ایمپلنت)
                        </span>
                        {isDocLabOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {docLabRow && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums">
                          <span className="text-amber-700 font-black">
                            اثر لب بر سهم پزشک: −{shortToman(docLabRow.doctorShareDeductionImpact)}
                          </span>
                          <span className="text-slate-300">|</span>
                          <span className="text-indigo-700 font-black">
                            اثر لب بر سهم مالک: −{shortToman(docLabRow.ownerShareDeductionImpact)}
                          </span>
                        </div>
                      )}
                    </div>

                    {isDocLabOpen && (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2 text-[10.5px]">
                        {/* 1) Doctor's Lab Orders List */}
                        <div className="space-y-1">
                          <span className="block font-black text-pink-800">
                            ۱. ریز کارهای لابراتواری این پزشک (تفکیک هزینه تسویه لب از تعرفه بیمار)
                          </span>
                          {(!docLabRow ||
                            (docLabRow.orders.length === 0 && docLabRow.implantLabItems.length === 0)) ? (
                            <p className="text-slate-400 font-bold">
                              سفارش لابراتواری جداگانه‌ای برای این پزشک ثبت نشده است.
                            </p>
                          ) : (
                            <>
                              {docLabRow.orders.map((ord) => (
                                <div
                                  key={ord.id}
                                  className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-black text-slate-900">{ord.patientName}</span>
                                    <span className="font-bold text-slate-600">({ord.workType})</span>
                                    <PalmerBadge code={ord.toothPalmer} accentHex="#EC4899" size="xs" />
                                    <span className="text-[9.5px] font-bold text-slate-400">
                                      {ord.labName} · {formatJalaliDisplay(ord.sendDateKey)}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded bg-pink-50 text-pink-700 font-black">
                                      هزینه لب: {shortToman(ord.cost)}
                                    </span>
                                    {ord.patientCharge ? (
                                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-black">
                                        تعرفه بیمار: {shortToman(ord.patientCharge)}
                                      </span>
                                    ) : null}
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                                        ord.paymentStatus === 'paid'
                                          ? 'bg-emerald-50 text-emerald-700'
                                          : 'bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      {ord.paymentStatus === 'paid' ? 'تسویه با لب ✓' : 'بدهکار به لب'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                              {docLabRow.implantLabItems.map((il, idx) => (
                                <div
                                  key={`${il.caseId}-${idx}`}
                                  className="rounded-xl bg-white border border-cyan-200/80 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="px-1.5 py-0.5 rounded bg-cyan-600 text-white text-[9px] font-black">
                                      روکش ایمپلنت
                                    </span>
                                    <span className="font-black text-slate-900">{il.patientName}</span>
                                    <span className="font-bold text-slate-600">{il.title}</span>
                                    <PalmerBadge code={il.toothPalmer} accentHex="#0891B2" size="xs" />
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded bg-pink-50 text-pink-700 font-black">
                                      هزینه لب: {shortToman(il.labCost)}
                                    </span>
                                    {il.patientFee > 0 && (
                                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-black">
                                        تعرفه بیمار: {shortToman(il.patientFee)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </>
                          )}
                        </div>

                        {/* 2) Doctor's Implant Surgeries & Stages List */}
                        {docImplantItems.length > 0 && (
                          <div className="space-y-1 pt-1.5 border-t border-slate-200/70">
                            <span className="block font-black text-cyan-800">
                              ۲. ریز مراحل ایمپلنت انجام‌شده توسط این پزشک (فیکسچر با مالک است و کسر نشده)
                            </span>
                            {docImplantItems.map((impItem) => (
                              <div
                                key={impItem.row.item.id}
                                className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-black text-slate-900">{impItem.patientName}</span>
                                  <span className="font-bold text-slate-700">— {impItem.row.item.title}</span>
                                  <PalmerBadge code={impItem.toothPalmer} accentHex="#06B6D4" size="xs" />
                                  <span className="text-[9.5px] font-bold text-slate-400">
                                    {formatJalaliDisplay(impItem.row.item.dateKey)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                    تعرفه: {shortToman(impItem.row.patientFee)}
                                  </span>
                                  {impItem.row.fixtureOwnerCost > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-black">
                                      فیکسچر مالک: {shortToman(impItem.row.fixtureOwnerCost)}
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-black">
                                    سهم پزشک: {shortToman(impItem.row.doctorShare)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {(isAdminUser || canEditLockedPrices) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={doc.shareModel}
                          onChange={(e) =>
                            void upsertStaff({ ...doc, shareModel: e.target.value as ShareModel })
                          }
                          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold bg-white"
                        >
                          <option value="net_half">تقسیم به دو (کارکرد − لب ÷ ۲)</option>
                          <option value="fixed">دستمزد ثابت هر درمان</option>
                          <option value="percent">درصدی اختصاصی</option>
                          <option value="owner_full">مدیر کل مطب</option>
                        </select>
                        {doc.shareModel === 'percent' && (
                          <input
                            key={`pct-${doc.id}-${doc.sharePercent}`}
                            type="number"
                            min={0}
                            max={100}
                            defaultValue={doc.sharePercent}
                            onBlur={(e) => {
                              const v = Number(e.target.value);
                              if (!Number.isNaN(v) && v !== doc.sharePercent) {
                                void upsertStaff({ ...doc, sharePercent: v });
                              }
                            }}
                            placeholder="درصد سهم"
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs tabular-nums bg-white"
                          />
                        )}
                        {doc.shareModel === 'fixed' && (
                          <TomanAmountInput
                            value={fixedFeeDrafts[doc.id] ?? doc.fixedSurgeryFee}
                            onChange={(amount) =>
                              setFixedFeeDrafts((prev) => ({ ...prev, [doc.id]: amount }))
                            }
                            onBlur={(amount) => {
                              if (amount !== doc.fixedSurgeryFee) {
                                void upsertStaff({ ...doc, fixedSurgeryFee: amount });
                              }
                            }}
                            placeholder="مبلغ ثابت"
                            inputClassName="rounded-xl py-2 text-xs"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              }
            )}
        </div>
      )}

      {/* ==================== REMINDERS MODULE (MATCHING 001542) ==================== */}
      {mode === 'reminders' && activeChip !== 'rem_settings' && (
        <div className="space-y-3">
          {/* 3 Crisp KPI Cards: Today / Overdue / Urgent */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setActiveChip('today_rem')}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)] active:scale-97 transition"
            >
              <div className="w-7 h-7 mx-auto rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-1">
                <Calendar className="w-3.5 h-3.5" />
              </div>
              <span className="block text-lg font-black text-amber-600 tabular-nums">
                {toPersianDigits(todayRemCount)}
              </span>
              <span className="block text-[11px] font-bold text-slate-500">امروز</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveChip('overdue_rem')}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)] active:scale-97 transition"
            >
              <div className="w-7 h-7 mx-auto rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-1">
                <AlertTriangle className="w-3.5 h-3.5" />
              </div>
              <span className="block text-lg font-black text-rose-600 tabular-nums">
                {toPersianDigits(overdueRemCount)}
              </span>
              <span className="block text-[11px] font-bold text-slate-500">گذشته</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveChip('all_rem')}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)] active:scale-97 transition"
            >
              <div className="w-7 h-7 mx-auto rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mb-1">
                <Bell className="w-3.5 h-3.5" />
              </div>
              <span className="block text-lg font-black text-orange-600 tabular-nums">
                {toPersianDigits(urgentRemCount)}
              </span>
              <span className="block text-[11px] font-bold text-slate-500">فوری</span>
            </button>
          </div>

          <PaginatedCardList
            items={notifications.filter((n) => {
              if (activeChip === 'today_rem' && n.daysLeft !== 0) return false;
              if (activeChip === 'overdue_rem' && n.daysLeft >= 0) return false;
              if (activeChip === 'pending_rem' && n.daysLeft <= 0) return false;
              if (activeChip === 'fin_rem' && n.category !== 'check' && n.category !== 'installment') {
                return false;
              }
              if (
                activeChip === 'clin_rem' &&
                n.category !== 'appointment' &&
                n.category !== 'lab' &&
                n.category !== 'implant'
              ) {
                return false;
              }
              const q = searchQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                n.title.toLowerCase().includes(q) ||
                n.subtitle.toLowerCase().includes(q) ||
                (n.patientName && n.patientName.toLowerCase().includes(q)) ||
                (n.patientPhone && n.patientPhone.includes(q)) ||
                (n.doctorName && n.doctorName.toLowerCase().includes(q)) ||
                (n.toothPalmer && n.toothPalmer.toLowerCase().includes(q)) ||
                n.dueDateKey.includes(q)
              );
            })}
            pageSize={30}
            renderItem={(n) => {
              const badgeMeta =
                n.urgency === 'urgent'
                  ? { label: 'فوری', cls: 'bg-rose-100 text-rose-700', iconBg: 'bg-rose-50 text-rose-600' }
                  : n.urgency === 'soon'
                  ? { label: 'مهم', cls: 'bg-amber-100 text-amber-800', iconBg: 'bg-amber-50 text-amber-600' }
                  : { label: 'در انتظار', cls: 'bg-sky-100 text-sky-700', iconBg: 'bg-sky-50 text-sky-600' };

              return (
                <div
                  key={n.id}
                  className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] px-3 py-2.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${badgeMeta.iconBg}`}
                      >
                        <Bell className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-[13px] font-black text-slate-900 leading-tight break-words">
                          {n.title}
                        </h4>
                        {n.subtitle && (
                          <p className="text-[11px] font-bold text-slate-500 leading-tight break-words mt-0.5">
                            {n.subtitle}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] font-bold text-slate-400 mt-1 tabular-nums leading-tight">
                          {n.patientName && (
                            <span className="font-black text-slate-700">{n.patientName}</span>
                          )}
                          <span className="flex items-center gap-0.5">
                            <Calendar className="w-3 h-3 shrink-0" />
                            {formatJalaliDisplay(n.dueDateKey)}
                          </span>
                          {n.time && (
                            <span className="flex items-center gap-0.5">
                              <Clock className="w-3 h-3 shrink-0" />
                              {toPersianDigits(n.time)}
                            </span>
                          )}
                          {n.toothPalmer && (
                            <PalmerBadge code={n.toothPalmer} accentHex="#EF4444" size="xs" />
                          )}
                        </div>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black whitespace-nowrap shrink-0 ${badgeMeta.cls}`}>
                      {badgeMeta.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={async () => {
                        triggerHaptic('success');
                        if (n.isCustom && n.customReminderId) {
                          await toggleCustomReminderDone(n.customReminderId);
                        } else {
                          await dismissReminder(n.id);
                        }
                        setFeedback(`یادآور «${n.title}» انجام شد.`);
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-black flex items-center justify-center gap-1 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      انجام شد
                    </button>

                    {!n.isCustom && (
                      <button
                        type="button"
                        onClick={async () => {
                          await snoozeReminder(n.id, 1);
                          setFeedback(`یادآور «${n.title}» به فردا موکول شد.`);
                        }}
                        className="py-2 px-3.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-black flex items-center gap-1 hover:bg-slate-200"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        تعویق
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (n.patientId || n.patientName) {
                          const initialTab = n.id.startsWith('not-debt-')
                            ? 'payments'
                            : n.id.startsWith('not-recall-')
                            ? 'info'
                            : n.isCustom
                            ? 'reminders'
                            : 'info';
                          sessionStorage.setItem(
                            'minadental_focus_patient_module',
                            JSON.stringify({
                              patientId: n.patientId,
                              patientName: n.patientName,
                              targetModule: n.targetModule,
                              openDossier: n.targetModule === 'patients',
                              initialTab,
                            })
                          );
                        }
                        onNavigate(n.targetModule);
                      }}
                      className="py-2 px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"
                    >
                      {n.targetModule === 'patients' ? 'پرونده' : 'بخش'}
                    </button>

                    {n.isCustom && n.customReminderId && isAdminUser && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCustomReminder(n.customReminderId!);
                          setFeedback('یادآوری حذف شد.');
                        }}
                        className="py-2 px-3 rounded-xl bg-slate-100 text-rose-600 text-xs font-bold hover:bg-rose-50 flex items-center gap-1"
                        title="حذف (قفل رمز مدیر)"
                      >
                        <Lock className="w-3 h-3" />
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}

      {/* ==================== REMINDER SETTINGS ==================== */}
      {mode === 'reminders' && activeChip === 'rem_settings' && (
        <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-3.5">
          <h3 className="text-sm font-black text-slate-900">تنظیمات یادآور (روز قبل)</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {[
              { key: 'checkDaysBefore', label: 'چک‌ها' },
              { key: 'installmentDaysBefore', label: 'اقساط' },
              { key: 'appointmentDaysBefore', label: 'نوبت‌ها' },
              { key: 'labDaysBefore', label: 'لابراتوار' },
              { key: 'implantDaysBefore', label: 'ایمپلنت' },
            ].map((item) => (
              <div key={item.key} className="rounded-2xl bg-slate-50 p-3 border border-slate-200/80">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{item.label}</label>
                <input
                  key={`${item.key}-${reminderPrefs[item.key as keyof typeof reminderPrefs]}`}
                  type="number"
                  min={0}
                  max={60}
                  defaultValue={reminderPrefs[item.key as keyof typeof reminderPrefs] as number}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    const cur = reminderPrefs[item.key as keyof typeof reminderPrefs] as number;
                    if (!Number.isNaN(v) && v !== cur) {
                      void updateClinicCatalogs({
                        reminderPrefs: {
                          ...reminderPrefs,
                          [item.key]: v,
                        },
                      });
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums bg-white"
                />
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-800">اعلان گوشی</span>
              <button
                type="button"
                role="switch"
                aria-checked={globalRemOn && notifPerm === 'granted'}
                onClick={async () => {
                  if (notifPerm !== 'granted') {
                    const perm = await requestGlobalNotificationPermission();
                    setNotifPerm(perm);
                    if (perm === 'granted') {
                      setGlobalRemOn(true);
                      setFeedback('اعلان گوشی فعال شد.');
                    } else {
                      setFeedback('مجوز اعلان مسدود است.');
                    }
                    return;
                  }
                  const next = !globalRemOn;
                  setGlobalRemOn(next);
                  setGlobalRemindersEnabled(next);
                }}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  globalRemOn && notifPerm === 'granted' ? 'bg-red-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    globalRemOn && notifPerm === 'granted' ? 'left-0.5' : 'left-[22px]'
                  }`}
                />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await sendTestGlobalNotification(getSavedToothMood());
                  setNotifPerm(getNotificationPermissionState());
                  setGlobalRemOn(isGlobalRemindersEnabled());
                  setFeedback(ok ? 'اعلان تست ارسال شد.' : 'ابتدا مجوز اعلان را تایید کنید.');
                }}
                className="px-3.5 py-2 rounded-xl bg-red-500 text-white text-xs font-black"
              >
                تست اعلان
              </button>
              {hiddenRemindersCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await restoreDismissedReminders();
                    setFeedback('یادآوری‌ها بازگردانی شدند.');
                  }}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  بازگردانی ({toPersianDigits(hiddenRemindersCount)})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== NEW FINANCIAL ENTRY SHEET ==================== */}
      <GlassBottomSheet
        open={finModalOpen}
        onClose={() => setFinModalOpen(false)}
        title="ثبت سند مالی جدید"
        accentHex="#16A34A"
        icon={<CreditCard className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveFinancial} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نوع سند</label>
              <select
                value={finKind}
                onChange={(e) => {
                  const k = e.target.value as FinancialItem['kind'];
                  setFinKind(k);
                  setFinFormError('');
                  setFinTitle(
                    k === 'installment'
                      ? 'طرح اقساط ماهانه'
                      : k === 'check'
                      ? 'چک پاس‌شدنی'
                      : k === 'guarantee_check'
                      ? 'چک ضمانت ۱۲۰٪'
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
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                <option value="installment">قسط ماهانه (اتوماتیک)</option>
                <option value="check">چک پاس‌شدنی (قابل خرج)</option>
                <option value="guarantee_check">چک ضمانت (۱۲۰٪ · نزد مطب)</option>
                <option value="promissory_note">سفته</option>
                <option value="payment">دریافتی نقدی / کارتخوان</option>
                <option value="expense">هزینه مطب</option>
              </select>
            </div>
            {finKind !== 'expense' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  بیمار <span className="text-rose-600">*</span>
                </label>
                <select
                  value={finPatientId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setFinPatientId(nextId);
                    setFinFormError('');
                    const nextPat = patients.find((x) => x.id === nextId);
                    if (nextPat) {
                      const cov = evaluatePatientGuaranteeCoverage({
                        patientId: nextPat.id,
                        patientName: nextPat.fullName,
                        financials,
                        treatments,
                      });
                      if (finKind === 'guarantee_check' && cov.activeCommitment > 0) {
                        setFinBackedTotal(cov.activeCommitment);
                        setFinAmount(requiredGuaranteeForAmount(cov.activeCommitment));
                      } else if (cov.unpaidTreatmentDebt > 0) {
                        setFinAmount(cov.unpaidTreatmentDebt);
                      }
                    }
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.fileNumber})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {finKind !== 'expense' && (
            <DoctorLockField
              mode="name"
              value={finDoctorName}
              onChange={setFinDoctorName}
              doctors={doctors}
              label="پزشک مرتبط با ثبت مالی / بیعانه"
              overrideLabel="تغییر پزشک (بیعانه قبل / درمان تکمیل‌شده / تحویل)"
            />
          )}

          <div className="flex flex-wrap gap-1.5">
            {['عصب‌کشی', 'ترمیم', 'پست و کور', 'روکش Z', 'روکش E', 'جراحی ایمپلنت'].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setFinTitle(`${FIN_KIND_LABELS[finKind]} ${tag}`)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold ${
                  finTitle.includes(tag)
                    ? 'bg-green-600 text-white'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          {/* 120% Guarantee Check Calculator (when creating Guarantee Check) */}
          {finKind === 'guarantee_check' && (
            <div className="rounded-2xl bg-indigo-50/80 border border-indigo-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-indigo-950">
                  محاسبه ۱۲۰٪ چک ضمانت (نزد مطب تا پایان اقساط)
                </span>
                <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                  مبلغ کل برآورد اولیه کار / اقساط (تومان)
                </label>
                <TomanAmountInput
                  value={finBackedTotal}
                  onChange={(val) => {
                    setFinBackedTotal(val);
                    if (val > 0) setFinAmount(requiredGuaranteeForAmount(val));
                  }}
                  inputClassName="rounded-xl py-2 text-sm bg-white"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800 tabular-nums">
                <span>حداقل چک ضمانت الزامی (۱۲۰٪):</span>
                <strong className="font-black text-indigo-950">
                  {formatToman(requiredGuaranteeForAmount(finBackedTotal))}
                </strong>
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800 tabular-nums">
                <span>سقف مجاز کار با چک واردشده:</span>
                <strong className="font-black text-emerald-700">
                  {formatToman(maxWorkCeilingForGuarantee(finAmount))}
                </strong>
              </div>
            </div>
          )}

          {/* Stage & On-Account options for Spendable & Guarantee Checks */}
          {(finKind === 'check' || finKind === 'guarantee_check') && (
            <div className="rounded-2xl bg-white border border-slate-200 p-2.5 space-y-2">
              <span className="block text-[11px] font-bold text-slate-600">زمان و نوع دریافت</span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'before_work', label: 'قبل از کار' },
                    { id: 'during_work', label: 'حین کار' },
                    ...(finKind === 'check'
                      ? [
                          { id: 'on_account', label: 'علی‌الحساب' },
                          { id: 'settlement', label: 'تسویه' },
                        ]
                      : []),
                  ] as { id: FinancialCheckStage; label: string }[]
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setFinCheckStage(st.id);
                      if (st.id === 'on_account') setFinIsOnAccount(true);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition ${
                      finCheckStage === st.id
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              {finKind === 'check' && (
                <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={finIsOnAccount || finCheckStage === 'on_account'}
                    onChange={(e) => setFinIsOnAccount(e.target.checked)}
                    className="rounded accent-amber-600"
                  />
                  <span>دریافت به صورت علی‌الحساب (چک پاس‌شدنی و قابل خرج)</span>
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                عنوان <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={finTitle}
                onChange={(e) => setFinTitle(e.target.value)}
                className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm font-bold ${
                  !finTitle.trim() ? 'border-rose-300' : 'border-slate-200'
                }`}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1 gap-1">
                <label className="text-xs font-bold text-slate-600">
                  {finKind === 'installment'
                    ? 'مبلغ کل اقساط'
                    : finKind === 'guarantee_check'
                    ? 'مبلغ چک ضمانت'
                    : 'مبلغ (تومان)'}{' '}
                  <span className="text-rose-600">*</span>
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
                      className="text-[10px] font-black text-emerald-700 hover:underline whitespace-nowrap"
                    >
                      پرکردن مانده
                    </button>
                  )}
              </div>
              <TomanAmountInput
                value={finAmount}
                onChange={(v) => {
                  setFinAmount(v);
                  setFinFormError('');
                }}
                inputClassName={`rounded-2xl py-2.5 text-sm bg-white ${
                  finAmount <= 0 ? 'border-rose-300' : ''
                }`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {finKind === 'installment' ? 'تاریخ اولین قسط' : 'سررسید'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <JalaliDatePicker value={finDueDate} onChange={setFinDueDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادآوری (روز قبل)</label>
              <input
                type="number"
                value={finRemDays}
                onChange={(e) => setFinRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          {finKind !== 'expense' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">دندان (پالمر)</label>
              <PalmerToothPicker
                value={finTooth}
                onChange={setFinTooth}
                label=""
                accentHex="#16A34A"
              />
            </div>
          )}

          {finKind === 'installment' && (
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-emerald-950">تقسیط خودکار ماهانه</span>
                <span className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                  {toPersianDigits(autoMonthlySchedule.length)} ماه متوالی
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[2, 3, 4, 6, 9, 12].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setFinInstTotal(m)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-black transition ${
                      finInstTotal === m
                        ? 'bg-green-600 text-white'
                        : 'bg-white text-slate-700 border border-emerald-200'
                    }`}
                  >
                    {toPersianDigits(m)} ماهه
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">تعداد ماه</label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={finInstTotal}
                    onChange={(e) => setFinInstTotal(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    پیش‌پرداخت نقدی (اختیاری)
                  </label>
                  <TomanAmountInput
                    value={finDownPayment}
                    onChange={setFinDownPayment}
                    inputClassName="rounded-xl py-2 text-xs bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-700">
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
                  <span>الزام چک ضمانت ۱۲۰٪</span>
                </label>
              </div>

              {selectedPatientCoverage && (
                <div className="rounded-xl bg-white/90 border border-slate-200 px-2.5 py-2 text-[11px] space-y-0.5 tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">چک ضمانت نزد مطب:</span>
                    <strong className="text-indigo-700">
                      {formatToman(selectedPatientCoverage.heldGuaranteeTotal)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">سقف پوشش ۱۲۰٪:</span>
                    <strong className="text-slate-900">
                      {formatToman(selectedPatientCoverage.maxCoveredPrincipal)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">ضمانت مورد نیاز (۱۲۰٪ کل):</span>
                    <strong className="text-amber-700">
                      {formatToman(
                        requiredGuaranteeForAmount(
                          Math.max(
                            selectedPatientCoverage.unpaidTreatmentDebt + netInstallmentPrincipal,
                            selectedPatientCoverage.openInstallmentTotal + netInstallmentPrincipal
                          )
                        )
                      )}
                    </strong>
                  </div>
                </div>
              )}

              {autoMonthlySchedule.length > 0 && (
                <div className="rounded-xl bg-white border border-emerald-200/80 p-2 max-h-32 overflow-y-auto space-y-1 text-[11px] tabular-nums">
                  {autoMonthlySchedule.map((row) => (
                    <div key={row.index} className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">
                        قسط {toPersianDigits(row.index)} · {formatJalaliDisplay(row.dueDateKey)}
                      </span>
                      <span className="font-black text-emerald-700">{shortToman(row.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {(finKind === 'check' || finKind === 'guarantee_check') && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  نام بانک <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={finBank}
                  onChange={(e) => setFinBank(e.target.value)}
                  placeholder="نام بانک (مثلاً ملت، ملی)"
                  className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm ${
                    !finBank.trim() ? 'border-rose-300' : 'border-slate-200'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  شماره چک / صیاد <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={finCheckNo}
                  onChange={(e) => setFinCheckNo(e.target.value)}
                  placeholder="شناسه ۱۶ رقمی صیاد / شماره چک"
                  className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm tabular-nums ${
                    !finCheckNo.trim() ? 'border-rose-300' : 'border-slate-200'
                  }`}
                />
              </div>
            </div>
          )}

          {finKind === 'promissory_note' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  شماره سفته <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={finCheckNo}
                  onChange={(e) => setFinCheckNo(e.target.value)}
                  placeholder="شماره سفته"
                  className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm tabular-nums ${
                    !finCheckNo.trim() ? 'border-rose-300' : 'border-slate-200'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  نام ضامن <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={finGuarantorName}
                  onChange={(e) => setFinGuarantorName(e.target.value)}
                  placeholder="نام ضامن"
                  className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm ${
                    !finGuarantorName.trim() ? 'border-rose-300' : 'border-slate-200'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">تلفن ضامن</label>
                <input
                  type="tel"
                  value={finGuarantorPhone}
                  onChange={(e) => setFinGuarantorPhone(e.target.value)}
                  placeholder="تلفن ضامن"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          {(finFormError || liveFinValidationError) && (
            <div className="rounded-2xl bg-rose-50 border border-rose-300 px-3 py-2.5 text-xs font-black text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{finFormError || liveFinValidationError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={Boolean(liveFinValidationError)}
            className="w-full py-3 rounded-2xl bg-green-600 hover:bg-green-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
          >
            {finKind === 'installment'
              ? `ثبت خودکار ${toPersianDigits(autoMonthlySchedule.length)} قسط ماهانه`
              : 'ذخیره سند'}
          </button>
        </form>
      </GlassBottomSheet>

      {/* ==================== ENDORSE / SPEND CHECK SHEET ==================== */}
      <GlassBottomSheet
        open={Boolean(endorsingCheck)}
        onClose={() => setEndorsingCheck(null)}
        title="خرج کردن چک پاس‌شدنی"
        subtitle={
          endorsingCheck
            ? `${endorsingCheck.patientName} · ${formatToman(endorsingCheck.amount)}`
            : ''
        }
        accentHex="#0D9488"
        icon={<ArrowUpRight className="w-5 h-5" />}
      >
        <form onSubmit={handleConfirmSpendCheck} className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {['لابراتوار', 'تامین تجهیزات دندانپزشکی', 'پزشک همکار', 'اجاره / هزینه مطب'].map(
              (preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEndorseRecipient(preset)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border ${
                    endorseRecipient === preset
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {preset}
                </button>
              )
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              خرج‌شده در وجه / تحویل به
            </label>
            <input
              type="text"
              required
              value={endorseRecipient}
              onChange={(e) => setEndorseRecipient(e.target.value)}
              placeholder="نام شخص یا مرکز..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-black shadow-md"
          >
            تایید و ثبت خرج چک
          </button>
        </form>
      </GlassBottomSheet>

      {/* ==================== NEW CUSTOM REMINDER SHEET (MATCHING 001549) ==================== */}
      <GlassBottomSheet
        open={remModalOpen}
        onClose={() => setRemModalOpen(false)}
        title="یادآوری جدید"
        accentHex="#EF4444"
        icon={<BellPlus className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveCustomReminder} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">عنوان</label>
            <input
              type="text"
              required
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="عنوان یادآوری"
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">شرح</label>
            <textarea
              rows={2}
              value={remDesc}
              onChange={(e) => setRemDesc(e.target.value)}
              placeholder="شرح..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">بیمار (اختیاری)</label>
            <select
              value={remPatientId}
              onChange={(e) => setRemPatientId(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="">بدون بیمار</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ</label>
              <JalaliDatePicker value={remDateKey} onChange={setRemDateKey} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">ساعت</label>
              <input
                type="time"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">بخش</label>
              <select
                value={remCategory}
                onChange={(e) => setRemCategory(e.target.value as CustomReminder['category'])}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {(Object.keys(REM_CATEGORY_LABELS) as CustomReminder['category'][]).map((k) => (
                  <option key={k} value={k}>
                    {REM_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">اولویت</label>
              <select
                value={remPriority}
                onChange={(e) => setRemPriority(e.target.value as CustomReminder['priority'])}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                <option value="low">عادی</option>
                <option value="medium">متوسط</option>
                <option value="high">فوری</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-red-500 text-white text-sm font-black hover:bg-red-600 shadow-md"
          >
            ذخیره
          </button>
        </form>
      </GlassBottomSheet>

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </ModulePageShell>
  );
};
