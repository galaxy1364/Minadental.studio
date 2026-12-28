import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Edit3,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import { AdminEditTarget, AdminRecordEditSheet } from './AdminRecordEditSheet';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { WorkflowProgressionRail } from './WorkflowProgressionRail';
import { resolveInsuranceClaimStepIndex } from '../config/clinicWorkflowHierarchy';
import { GlassBottomSheet } from './GlassBottomSheet';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PaginatedCardList } from './PaginatedCardList';
import { PalmerBadge } from './PalmerBadge';
import { PersianTimeSelect } from './PersianTimeSelect';
import { PrintSlipData } from './PrintSlipModal';
import { RadioSelectField } from './RadioListPickerModal';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  useSectionViewMode,
  ViewModeToggle,
} from './MonthlyViewPrimitives';
import { TomanAmountInput } from './TomanAmountInput';
import {
  buildSmartPatientOptions,
  getRecordColorTag,
  isDuplicateSubmission,
  RECORD_COLOR_TAGS,
  RecordColorTagId,
  recordSubmissionFingerprint,
  setRecordColorTag,
  useColorTagsVersion,
} from '../utils/smartWorkflowTracker';
import { useClinic } from '../context/ClinicContext';
import {
  ClinicExpenseCategory,
  FinancialItem,
  InventoryPurchaseOrder,
  LabOrder,
  StaffAttendanceLog,
  StaffMember,
  Treatment,
} from '../types/clinic';
import {
  computeClinicPnLReport,
  computeDailyCashRegister,
  downloadFinanceCsvExcel,
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  SAYADI_STATUS_LABELS,
} from '../utils/financeEngine';
import { triggerHaptic } from '../utils/haptics';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import {
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  formatPersianNumber,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';

export type ExtendedFinanceTab =
  | 'cash_register'
  | 'expenses_payroll'
  | 'ap_vendors'
  | 'insurance'
  | 'wallets_refunds'
  | 'pnl_report';

interface FinanceExtendedTabsProps {
  activeTab: ExtendedFinanceTab;
  searchQuery: string;
  canManageFinance: boolean;
  isAdminUser: boolean;
  onFeedback: (msg: string) => void;
  onErrorFeedback?: (msg: string) => void;
  onPrintSlip: (slip: PrintSlipData) => void;
}

const CLAIM_STATUS_LABELS: Record<NonNullable<Treatment['insuranceClaimStatus']>, string> = {
  none: 'آزاد',
  pending: 'در انتظار ارسال',
  submitted: 'ارسال‌شده',
  settled: 'تسویه‌شده',
  rejected: 'ردشده',
};

const QUARTERS = [
  { id: 1, label: 'فصل ۱ (بهار)' },
  { id: 2, label: 'فصل ۲ (تابستان)' },
  { id: 3, label: 'فصل ۳ (پاییز)' },
  { id: 4, label: 'فصل ۴ (زمستان)' },
];

function shortToman(val: number): string {
  return `${formatPersianNumber(val)} ت`;
}

export const FinanceExtendedTabs: React.FC<FinanceExtendedTabsProps> = ({
  activeTab,
  searchQuery,
  canManageFinance,
  isAdminUser,
  onFeedback,
  onErrorFeedback,
  onPrintSlip,
}) => {
  const {
    patients,
    treatments,
    implants,
    labOrders,
    financials,
    staff,
    activeStaff,
    reminderPrefs,
    upsertFinancial,
    deleteFinancial,
    upsertTreatment,
    saveStaffAttendanceLog,
    getPatientDebtInfo,
  } = useClinic();

  const today = getTodayJalaliKey();
  const todayJalali = useMemo(() => parseJalaliKey(today), [today]);
  const [adminEditTarget, setAdminEditTarget] = useState<AdminEditTarget | null>(null);
  const deleteLockRef = useRef(false);
  const reportError = onErrorFeedback ?? onFeedback;

  const handleDeleteFinancialRecord = async (id: string, label: string) => {
    if (deleteLockRef.current) return;
    deleteLockRef.current = true;
    try {
      await deleteFinancial(id);
      triggerHaptic('success');
      onFeedback(`${label} حذف شد.`);
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      reportError(`حذف ${label} انجام نشد؛ دسترسی یا قفل رمز مدیر را بررسی کنید.`);
    } finally {
      deleteLockRef.current = false;
    }
  };

  /* ==================== 1. CASH REGISTER & SHIFT STATE ==================== */
  const [regDateKey, setRegDateKey] = useState(today);
  const [shiftSheetOpen, setShiftSheetOpen] = useState(false);
  const [shiftName, setShiftName] = useState('شیفت کل روز');
  const [shiftHandoverTo, setShiftHandoverTo] = useState(
    staff.find((s) => s.role === 'admin')?.name || 'مدیر مطب'
  );
  const [shiftCountedCash, setShiftCountedCash] = useState(0);
  const [shiftNotes, setShiftNotes] = useState('');

  const registerSummary = useMemo(
    () =>
      computeDailyCashRegister({
        dateKey: regDateKey,
        treatments,
        implants,
        financials,
      }),
    [regDateKey, treatments, implants, financials]
  );

  const openShiftCloseSheet = () => {
    setShiftCountedCash(registerSummary.expectedCashInDrawer);
    setShiftNotes('');
    setShiftSheetOpen(true);
  };

  const shiftLockRef = useRef(false);
  const expenseLockRef = useRef(false);
  const payrollLockRef = useRef(false);
  const claimLockRef = useRef(false);
  const walletLockRef = useRef(false);

  const handleSaveShiftClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFinance || shiftLockRef.current) return;
    shiftLockRef.current = true;
    try {
      const variance = shiftCountedCash - registerSummary.expectedCashInDrawer;
      const rec = await upsertFinancial(
        {
          patientId: '',
          patientName: activeStaff?.name || 'منشی',
          doctorName: shiftHandoverTo.trim() || 'مدیر مطب',
          toothPalmer: '',
          kind: 'expense',
          subType: 'shift_close',
          title: `تحویل صندوق ${shiftName}`,
          amount: 0,
          issueDateKey: regDateKey,
          dueDateKey: regDateKey,
          status: 'paid',
          bankName: '',
          checkNumber: '',
          shiftName,
          shiftHandoverTo: shiftHandoverTo.trim() || 'مدیر مطب',
          shiftPosTotal: registerSummary.posTotal,
          shiftTransferTotal: registerSummary.transferTotal,
          shiftCashTotal: registerSummary.cashTotal,
          shiftCheckTotal: registerSummary.checkTotal,
          shiftRefundTotal: registerSummary.refundsTotal,
          shiftExpenseCashTotal: registerSummary.cashExpensesTotal,
          shiftExpectedCash: registerSummary.expectedCashInDrawer,
          shiftCountedCash,
          shiftVariance: variance,
          reminderDaysBefore: 0,
          notes: shiftNotes.trim(),
        }
      );
      setShiftSheetOpen(false);
      triggerHaptic('success');
      onFeedback(`تحویل صندوق ${shiftName} (${formatJalaliDisplay(regDateKey)}) ثبت شد.`);
      printShiftZReport(rec);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت تحویل شیفت انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      shiftLockRef.current = false;
    }
  };

  const printShiftZReport = (item?: FinancialItem) => {
    const pos = item?.shiftPosTotal ?? registerSummary.posTotal;
    const transfer = item?.shiftTransferTotal ?? registerSummary.transferTotal;
    const cash = item?.shiftCashTotal ?? registerSummary.cashTotal;
    const check = item?.shiftCheckTotal ?? registerSummary.checkTotal;
    const refund = item?.shiftRefundTotal ?? registerSummary.refundsTotal;
    const expCash = item?.shiftExpenseCashTotal ?? registerSummary.cashExpensesTotal;
    const expected = item?.shiftExpectedCash ?? registerSummary.expectedCashInDrawer;
    const counted = item?.shiftCountedCash ?? expected;
    const variance = item?.shiftVariance ?? 0;
    const totalIn = pos + transfer + cash + check;

    onPrintSlip({
      kind: 'receipt',
      title: `گزارش تحویل صندوق · ${item?.shiftName || 'روزانه'}`,
      slipNumber: `ZR-${(item?.id || regDateKey).slice(-5).toUpperCase()}`,
      dateKey: item?.dueDateKey || regDateKey,
      patientName: item?.patientName || activeStaff?.name || 'صندوق مطب',
      doctorName: item?.shiftHandoverTo || 'مدیر مطب',
      rows: [
        { label: 'کارتخوان', value: formatToman(pos), highlight: 'primary' },
        { label: 'کارت‌به‌کارت', value: formatToman(transfer) },
        { label: 'دریافتی نقدی', value: formatToman(cash), highlight: 'success' },
        { label: 'چک پاس‌شده', value: formatToman(check) },
        { label: 'استرداد وجه', value: formatToman(refund), highlight: refund > 0 ? 'danger' : undefined },
        { label: 'هزینه نقدی', value: formatToman(expCash), highlight: expCash > 0 ? 'danger' : undefined },
        { label: 'نقدی مورد انتظار', value: formatToman(expected) },
        { label: 'نقدی شمارش‌شده', value: formatToman(counted), highlight: 'success' },
        {
          label: 'اختلاف صندوق',
          value: variance === 0 ? 'تراز ✓' : `${variance > 0 ? '+' : ''}${formatToman(variance)}`,
          highlight: variance === 0 ? 'success' : 'danger',
        },
      ],
      totalAmount: totalIn,
      paidAmount: counted,
      balanceAmount: Math.max(0, totalIn - refund - expCash),
      notes: item?.notes || undefined,
    });
  };

  /* ==================== 2. EXPENSES & PAYROLL STATE ==================== */
  const [expSection, setExpSection] = useState<'expenses' | 'payroll'>('expenses');
  const [expCategoryFilter, setExpCategoryFilter] = useState<string>('all');
  const [expColorFilter, setExpColorFilter] = useState<RecordColorTagId>('none');
  const colorTagsVersion = useColorTagsVersion();
  const [payrollYear, setPayrollYear] = useState(todayJalali.jy);
  const [payrollMonth, setPayrollMonth] = useState(todayJalali.jm);
  const payrollMonthKey = `${payrollYear}/${String(payrollMonth).padStart(2, '0')}`;

  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ClinicExpenseCategory | ''>('');
  const [expAmount, setExpAmount] = useState(0);
  const [expMethod, setExpMethod] = useState<'pos' | 'transfer' | 'cash' | ''>('');
  const [expDueDate, setExpDueDate] = useState(today);
  const [expStatus, setExpStatus] = useState<'paid' | 'pending'>('paid');
  const [expRecurring, setExpRecurring] = useState(false);
  const [expNotes, setExpNotes] = useState('');
  const [expColorTag, setExpColorTag] = useState<RecordColorTagId>('none');
  const [expViewMode, setExpViewMode] = useSectionViewMode('expenses', 'monthly');
  const [collapsedExpMonths, setCollapsedExpMonths] = useState<Record<string, boolean>>({});
  const [expandedExpId, setExpandedExpId] = useState<string | null>(null);

  const [payrollTarget, setPayrollTarget] = useState<StaffMember | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'transfer' | 'pos' | 'cash' | ''>('');
  const [payNote, setPayNote] = useState('');

  // Staff Attendance Logging State
  const [attModalStaff, setAttModalStaff] = useState<StaffMember | null>(null);
  const [attDateKey, setAttDateKey] = useState(today);
  const [attClockIn, setAttClockIn] = useState('09:00');
  const [attClockOut, setAttClockOut] = useState('18:00');
  const [attLateMinutes, setAttLateMinutes] = useState(0);
  const [attOvertimeMinutes, setAttOvertimeMinutes] = useState(0);
  const [attStatus, setAttStatus] = useState<StaffAttendanceLog['status']>('present');

  // Accounts Payable Vendor Settlement State
  const bankAccounts = reminderPrefs.bankAccounts ?? [];
  const [apFilterKind, setApFilterKind] = useState<'all' | 'lab' | 'supplier'>('all');
  const [apExpandedVendors, setApExpandedVendors] = useState<Record<string, boolean>>({});
  const [apSettleTarget, setApSettleTarget] = useState<{
    vendorName: string;
    vendorType: 'lab' | 'supplier';
    balanceDue: number;
  } | null>(null);
  const [apSettleAmount, setApSettleAmount] = useState(0);
  const [apSettleMethod, setApSettleMethod] = useState<'transfer' | 'pos' | 'cash' | ''>('');
  const [apSettleDateKey, setApSettleDateKey] = useState(today);
  const [apSettleBankAccountId, setApSettleBankAccountId] = useState('');
  const [apSettleNotes, setApSettleNotes] = useState('');

  const attendanceLogs = useMemo(
    () => reminderPrefs.staffAttendance ?? [],
    [reminderPrefs.staffAttendance]
  );

  const vendorPayables = useMemo(() => {
    const map = new Map<
      string,
      {
        vendorName: string;
        vendorType: 'lab' | 'supplier';
        totalBilled: number;
        totalSettled: number;
        orderCount: number;
        unpaidOrders: number;
        orders: LabOrder[];
        purchaseOrders: InventoryPurchaseOrder[];
        payments: FinancialItem[];
      }
    >();

    const ensure = (name: string, kind: 'lab' | 'supplier') => {
      const key = `${kind}:${name.trim()}`;
      let cur = map.get(key);
      if (!cur) {
        cur = {
          vendorName: name.trim(),
          vendorType: kind,
          totalBilled: 0,
          totalSettled: 0,
          orderCount: 0,
          unpaidOrders: 0,
          orders: [],
          purchaseOrders: [],
          payments: [],
        };
        map.set(key, cur);
      }
      return cur;
    };

    for (const lo of labOrders) {
      if (!lo.labName?.trim() || (lo.cost || 0) <= 0) continue;
      const entry = ensure(lo.labName, 'lab');
      entry.totalBilled += lo.cost || 0;
      entry.orderCount += 1;
      entry.orders.push(lo);
      if (lo.paymentStatus === 'paid') {
        entry.totalSettled += lo.cost || 0;
      } else {
        entry.unpaidOrders += 1;
      }
    }

    for (const po of reminderPrefs.purchaseOrders ?? []) {
      const sName = po.supplierName?.trim() || po.supplier?.trim() || '';
      if (!sName || (po.totalAmount || 0) <= 0) continue;
      const entry = ensure(sName, 'supplier');
      entry.totalBilled += po.totalAmount || 0;
      entry.orderCount += 1;
      entry.purchaseOrders.push(po);
      if (po.status !== 'received') entry.unpaidOrders += 1;
    }

    for (const f of financials) {
      if (f.kind !== 'expense' && f.kind !== 'check') continue;
      if (f.subType === 'pos_transfer' || f.subType === 'shift_close') continue;
      if (f.kind === 'check' && !f.endorsedTo) continue;
      const vName = (f.vendorName || f.endorsedTo || '').trim();
      if (!vName) continue;
      const labMatch = map.get(`lab:${vName}`);
      const supMatch = map.get(`supplier:${vName}`);
      const target = labMatch || supMatch;
      if (target) {
        target.payments.push(f);
        if (!f.linkedLabOrderId) {
          target.totalSettled += f.amount || 0;
        }
      }
    }

    const q = normalizePersianSearch(searchQuery);
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        orders: [...r.orders].sort((a, b) =>
          (b.sendDateKey || b.dueDateKey || '').localeCompare(a.sendDateKey || a.dueDateKey || '')
        ),
        purchaseOrders: [...r.purchaseOrders].sort((a, b) =>
          (b.createdDateKey || '').localeCompare(a.createdDateKey || '')
        ),
        payments: [...r.payments].sort((a, b) =>
          (b.spentDateKey || b.dueDateKey || b.issueDateKey || '').localeCompare(
            a.spentDateKey || a.dueDateKey || a.issueDateKey || ''
          )
        ),
        balanceDue: Math.max(0, r.totalBilled - r.totalSettled),
      }))
      .filter((r) => {
        if (apFilterKind !== 'all' && r.vendorType !== apFilterKind) return false;
        if (q && !matchesPersianSearch(r.vendorName, q)) return false;
        return true;
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [labOrders, reminderPrefs.purchaseOrders, financials, apFilterKind, searchQuery]);

  const printVendorStatementSlip = (row: (typeof vendorPayables)[number]) => {
    const paymentRows = row.payments.slice(0, 12).map((pf) => ({
      label: `پرداخت ${formatJalaliDisplay(pf.spentDateKey || pf.dueDateKey || pf.issueDateKey || '')} · ${
        pf.kind === 'check'
          ? `خرج چک ${pf.checkNumber || ''}`
          : PAYMENT_METHOD_LABELS[pf.paymentMethod || 'transfer']
      }${pf.bankAccountName ? ` (${pf.bankAccountName})` : ''}`,
      value: formatToman(pf.amount),
      highlight: 'success' as const,
    }));

    const orderRows = row.orders.slice(0, 10).map((lo) => ({
      label: `${formatJalaliDisplay(lo.sendDateKey || lo.dueDateKey)} · ${lo.patientName} (${lo.workType})`,
      value: `${formatToman(lo.cost)} · ${lo.paymentStatus === 'paid' ? 'تسویه' : 'بدهکار'}`,
    }));

    const poRows = row.purchaseOrders.slice(0, 10).map((po) => ({
      label: `${formatJalaliDisplay(po.createdDateKey)} · فاکتور ${po.orderNumber}`,
      value: formatToman(po.totalAmount),
    }));

    onPrintSlip({
      kind: 'receipt',
      title: `صورت‌حساب و ریز پرداخت با تاریخ · ${row.vendorName}`,
      slipNumber: `AP-${today.replace(/-/g, '').slice(-6)}`,
      dateKey: today,
      patientName: row.vendorName,
      doctorName: row.vendorType === 'lab' ? 'لابراتوار پروتز' : 'فروشنده تجهیزات',
      rows: [
        { label: 'جمع کل صورتحساب‌ها', value: formatToman(row.totalBilled) },
        { label: 'جمع پرداخت و چک‌های خرج‌شده', value: formatToman(row.totalSettled), highlight: 'success' },
        {
          label: 'مانده بدهی فعلی مطب',
          value: formatToman(row.balanceDue),
          highlight: row.balanceDue > 0 ? 'danger' : 'success',
        },
        ...orderRows,
        ...poRows,
        ...paymentRows,
      ],
      totalAmount: row.totalBilled,
      paidAmount: row.totalSettled,
      balanceAmount: row.balanceDue,
      notes: `تعداد سفارش: ${toPersianDigits(row.orderCount)} | تعداد پرداخت ثبت‌شده: ${toPersianDigits(
        row.payments.length
      )}`,
    });
  };

  const clinicExpensesList = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return financials
      .filter((f) => {
        if (f.kind !== 'expense') return false;
        if (f.subType === 'shift_close' || f.subType === 'refund' || f.subType === 'pos_transfer') {
          return false;
        }
        if (expCategoryFilter !== 'all' && (f.expenseCategory || 'other') !== expCategoryFilter) {
          return false;
        }
        if (expColorFilter !== 'none' && getRecordColorTag(f.id) !== expColorFilter) {
          return false;
        }
        if (!q) return true;
        return (
          matchesPersianSearch(f.title, q) ||
          matchesPersianSearch(f.patientName, q) ||
          matchesPersianSearch(f.notes, q)
        );
      })
      .sort((a, b) => b.dueDateKey.localeCompare(a.dueDateKey));
  }, [financials, expCategoryFilter, expColorFilter, colorTagsVersion, searchQuery]);

  const salariedStaffRows = useMemo(() => {
    const monthPrefix = `${payrollYear}-${String(payrollMonth).padStart(2, '0')}`;
    const altPrefix = payrollMonthKey;
    return staff
      .filter((s) => s.active && (s.role === 'secretary' || s.role === 'assistant'))
      .map((member) => {
        const baseSalary = Math.max(0, member.monthlySalary || 0);
        const memberLogs = attendanceLogs.filter(
          (l) =>
            l.staffId === member.id &&
            (l.dateKey.startsWith(monthPrefix) || l.dateKey.startsWith(altPrefix))
        );
        const totalLateMin = memberLogs.reduce((s, l) => s + (l.lateMinutes || 0), 0);
        const totalOvertimeMin = memberLogs.reduce((s, l) => s + (l.overtimeMinutes || 0), 0);
        const hourlyRate = baseSalary > 0 ? baseSalary / (26 * 8) : 0;
        const attendanceAdj = Math.round(((totalOvertimeMin * 1.4 - totalLateMin) / 60) * hourlyRate);
        const netSalary = Math.max(0, baseSalary + attendanceAdj);

        const payments = financials.filter(
          (f) =>
            f.kind === 'expense' &&
            (f.subType === 'payroll' || f.expenseCategory === 'payroll') &&
            (f.staffMemberId === member.id || f.patientName.trim() === member.name.trim()) &&
            (f.payrollMonthKey === payrollMonthKey ||
              (f.dueDateKey || '').startsWith(payrollMonthKey))
        );
        const paid = payments.reduce((s, f) => s + Math.max(0, f.amount || 0), 0);
        return {
          member,
          baseSalary,
          totalLateMin,
          totalOvertimeMin,
          attendanceAdj,
          netSalary,
          paid,
          remaining: Math.max(0, netSalary - paid),
          payments,
        };
      });
  }, [staff, financials, payrollMonthKey, attendanceLogs, payrollYear, payrollMonth]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFinance || expenseLockRef.current || !expTitle.trim() || expAmount <= 0 || !expCategory || !expMethod) return;
    const expFpKey = `expense|${expCategory}|${expAmount}|${expDueDate}|${expTitle.trim()}`;
    if (isDuplicateSubmission('expense', expFpKey, 90_000)) {
      onFeedback('این هزینه همین لحظه ثبت شده است (جلوگیری از ثبت تکراری).');
      return;
    }
    expenseLockRef.current = true;
    try {
      const savedExp = await upsertFinancial({
        patientId: '',
        patientName: EXPENSE_CATEGORY_LABELS[expCategory],
        doctorName: '',
        toothPalmer: '',
        kind: 'expense',
        subType: expCategory === 'payroll' ? 'payroll' : expCategory === 'lab' ? 'lab_payment' : 'standard',
        expenseCategory: expCategory,
        isRecurringExpense: expRecurring,
        recurringDay: expRecurring ? parseJalaliKey(expDueDate).jd : undefined,
        title: expTitle.trim(),
        amount: expAmount,
        issueDateKey: today,
        dueDateKey: expDueDate,
        status: expStatus,
        paymentMethod: expMethod,
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: expRecurring ? 3 : 0,
        notes: expNotes.trim(),
      });
      recordSubmissionFingerprint('expense', expFpKey);
      if (expColorTag !== 'none') {
        setRecordColorTag(savedExp.id, expColorTag);
      }
      setExpModalOpen(false);
      setExpTitle('');
      setExpCategory('');
      setExpMethod('');
      setExpAmount(0);
      setExpNotes('');
      setExpColorTag('none');
      triggerHaptic('success');
      onFeedback('هزینه مطب ثبت شد.');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت هزینه مطب انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      expenseLockRef.current = false;
    }
  };

  const handleMarkExpensePaid = async (f: FinancialItem) => {
    if (!canManageFinance) return;
    await upsertFinancial({ ...f, status: 'paid', spentDateKey: today });
    if (f.isRecurringExpense) {
      const nextDue = addJalaliMonths(f.dueDateKey, 1);
      await upsertFinancial(
        {
          ...f,
          id: undefined,
          dueDateKey: nextDue,
          issueDateKey: today,
          status: 'pending',
          spentDateKey: undefined,
        },
        { skipConfirmation: true }
      );
      onFeedback(`${f.title} پرداخت شد و سررسید ماه بعد (${formatJalaliDisplay(nextDue)}) ثبت شد.`);
    } else {
      onFeedback(`${f.title} پرداخت شد.`);
    }
    triggerHaptic('success');
  };

  const handleSavePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFinance || payrollLockRef.current || !payrollTarget || payAmount <= 0 || !payMethod) return;
    payrollLockRef.current = true;
    try {
      const monthTitle = `${PERSIAN_MONTHS[(payrollMonth - 1) % 12]} ${toPersianDigits(payrollYear)}`;
      const rec = await upsertFinancial({
        patientId: '',
        patientName: payrollTarget.name,
        doctorName: '',
        toothPalmer: '',
        kind: 'expense',
        subType: 'payroll',
        expenseCategory: 'payroll',
        staffMemberId: payrollTarget.id,
        payrollMonthKey,
        title: `حقوق ${monthTitle} · ${payrollTarget.name}`,
        amount: payAmount,
        issueDateKey: today,
        dueDateKey: today,
        status: 'paid',
        paymentMethod: payMethod,
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 0,
        notes: payNote.trim(),
      });
      setPayrollTarget(null);
      setPayMethod('');
      triggerHaptic('success');
      onFeedback(`فیش حقوق ${payrollTarget.name} ثبت شد.`);
      onPrintSlip({
        kind: 'receipt',
        title: `فیش حقوق ${monthTitle}`,
        slipNumber: `PR-${rec.id.slice(-5).toUpperCase()}`,
        dateKey: today,
        patientName: payrollTarget.name,
        patientPhone: payrollTarget.phone,
        doctorName: 'مدیریت کلینیک مینادنتال',
        rows: [
          { label: 'سمت', value: payrollTarget.role === 'secretary' ? 'منشی' : 'دستیار' },
          { label: 'دوره حقوق', value: monthTitle, highlight: 'primary' },
          { label: 'روش پرداخت', value: PAYMENT_METHOD_LABELS[payMethod] },
          { label: 'مبلغ پرداختی', value: formatToman(payAmount), highlight: 'success' },
        ],
        totalAmount: payrollTarget.monthlySalary || payAmount,
        paidAmount: payAmount,
        balanceAmount: Math.max(0, (payrollTarget.monthlySalary || payAmount) - payAmount),
        notes: payNote.trim() || undefined,
      });
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت فیش حقوق انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      payrollLockRef.current = false;
    }
  };

  /* ==================== 3. INSURANCE CLAIMS STATE ==================== */
  const [insStatusFilter, setInsStatusFilter] = useState<string>('all');
  const [insCompanyFilter, setInsCompanyFilter] = useState<string>('all');
  const [settlingClaimTrt, setSettlingClaimTrt] = useState<Treatment | null>(null);
  const [claimPaidAmt, setClaimPaidAmt] = useState(0);
  const [claimDeductionAmt, setClaimDeductionAmt] = useState(0);
  const [claimBatchCode, setClaimBatchCode] = useState('');
  const [claimNextStatus, setClaimNextStatus] =
    useState<NonNullable<Treatment['insuranceClaimStatus']>>('settled');
  const [claimDateKey, setClaimDateKey] = useState(today);
  const [claimRecordReceipt, setClaimRecordReceipt] = useState(true);

  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const insuredTreatments = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return treatments
      .filter((t) => t.status !== 'planned' && (t.insuranceShare || 0) > 0)
      .map((t) => {
        const pat = patientMap.get(t.patientId);
        const insurer =
          pat?.insuranceDetail?.supplementaryInsurer ||
          pat?.insuranceDetail?.baseInsurer ||
          pat?.insurance ||
          'بیمه تکمیلی';
        const status: NonNullable<Treatment['insuranceClaimStatus']> =
          t.insuranceClaimStatus && t.insuranceClaimStatus !== 'none'
            ? t.insuranceClaimStatus
            : 'pending';
        const share = Math.max(0, t.insuranceShare || 0);
        const paid =
          status === 'settled'
            ? Math.max(0, t.insurancePaidAmount ?? Math.max(0, share - (t.insuranceDeduction || 0)))
            : Math.max(0, t.insurancePaidAmount || 0);
        const deduction = Math.max(0, t.insuranceDeduction || 0);
        const remaining = status === 'rejected' ? 0 : Math.max(0, share - paid - deduction);
        return { trt: t, pat, insurer, status, share, paid, deduction, remaining };
      })
      .filter((row) => {
        if (insStatusFilter !== 'all' && row.status !== insStatusFilter) return false;
        if (insCompanyFilter !== 'all' && row.insurer !== insCompanyFilter) return false;
        if (!q) return true;
        return (
          matchesPersianSearch(row.trt.patientName, q) ||
          matchesPersianSearch(row.trt.title, q) ||
          matchesPersianSearch(row.insurer, q) ||
          matchesPersianSearch(row.trt.insuranceBatchCode, q)
        );
      })
      .sort((a, b) => b.trt.dateKey.localeCompare(a.trt.dateKey));
  }, [treatments, patientMap, insStatusFilter, insCompanyFilter, searchQuery]);

  const insurerCompanies = useMemo(
    () => Array.from(new Set(insuredTreatments.map((r) => r.insurer))),
    [insuredTreatments]
  );

  const insuranceTotals = useMemo(() => {
    const totalShare = insuredTreatments.reduce((s, r) => s + r.share, 0);
    const totalPaid = insuredTreatments.reduce((s, r) => s + r.paid, 0);
    const totalDeduction = insuredTreatments.reduce((s, r) => s + r.deduction, 0);
    const totalRemaining = insuredTreatments.reduce((s, r) => s + r.remaining, 0);
    return { totalShare, totalPaid, totalDeduction, totalRemaining };
  }, [insuredTreatments]);

  const handlePrintInsuranceCertificate = (row: (typeof insuredTreatments)[number]) => {
    const mcCode = reminderPrefs.letterhead?.medicalCouncilCode?.trim();
    const discountAmt = Math.max(0, Number(row.trt.discount) || 0);
    const totalFee = Math.max(
      0,
      (Number(row.trt.finalPrice) || 0) + discountAmt,
      (Number(row.trt.basePrice) || 0) + Math.max(0, Number(row.trt.labCost) || 0)
    );
    const patientShare = Math.max(0, totalFee - discountAmt - row.share);
    onPrintSlip({
      kind: 'official_invoice',
      title: `گواهی هزینه درمان جهت ارائه به ${row.insurer}`,
      slipNumber: `INS-${row.trt.id.slice(-5).toUpperCase()}`,
      trackingCode: row.trt.insuranceBatchCode || undefined,
      dateKey: row.trt.dateKey || today,
      patientName: row.trt.patientName,
      patientPhone: row.pat?.phone,
      patientNationalId: row.pat?.nationalId,
      fileNumber: row.pat?.fileNumber,
      insuranceName: row.insurer,
      doctorName: mcCode
        ? `${row.trt.doctorName} (نظام پزشکی: ${toPersianDigits(mcCode)})`
        : row.trt.doctorName,
      rows: [
        {
          label: row.trt.title,
          detail: `تاریخ انجام: ${formatJalaliDisplay(row.trt.dateKey || today)}${
            row.trt.insuranceBatchCode ? ` · کد لیست/معرفی‌نامه: ${row.trt.insuranceBatchCode}` : ''
          }`,
          toothPalmer: row.trt.toothPalmer,
          value: formatToman(totalFee),
          highlight: 'primary',
        },
        ...(discountAmt > 0
          ? [{ label: 'تخفیف مطب', value: formatToman(discountAmt) }]
          : []),
        {
          label: `سهم تعهد بیمه (${row.insurer})`,
          value: formatToman(row.share),
          highlight: 'success',
        },
        {
          label: 'فرانشیز و سهم پرداختی بیمار',
          value: formatToman(patientShare),
        },
      ],
      totalAmount: totalFee,
      discountTotal: discountAmt > 0 ? discountAmt : undefined,
      insuranceShareTotal: row.share,
      patientShareTotal: patientShare,
      paidAmount: row.paid > 0 ? row.paid : undefined,
      balanceAmount: row.remaining > 0 ? row.remaining : undefined,
      notes:
        'گواهی می‌شود درمان فوق برای بیمار نامبرده در این مرکز انجام شده است. ارائه این صورتحساب با مهر و امضای پزشک جهت دریافت خسارت از بیمه تکمیلی معتبر می‌باشد.',
    });
  };

  const handlePrintInsuranceBatchList = () => {
    if (insuredTreatments.length === 0) return;
    const companyTitle =
      insCompanyFilter !== 'all' ? insCompanyFilter : 'کلیه شرکت‌های بیمه تکمیلی';
    const mcCode = reminderPrefs.letterhead?.medicalCouncilCode?.trim();
    onPrintSlip({
      kind: 'official_invoice',
      title: `صورت‌خلاصه لیست ارسال بیمه (${companyTitle})`,
      slipNumber: `BATCH-${today.replace(/-/g, '')}`,
      dateKey: today,
      patientName: `${toPersianDigits(insuredTreatments.length)} پرونده بیمه‌ای`,
      insuranceName: companyTitle,
      doctorName: mcCode ? `کد نظام پزشکی مطب: ${toPersianDigits(mcCode)}` : undefined,
      rows: insuredTreatments.slice(0, 40).map((r, idx) => ({
        label: `${toPersianDigits(idx + 1)}. ${r.trt.patientName} — ${r.trt.title}`,
        detail: `${r.insurer} · ${formatJalaliDisplay(r.trt.dateKey)}${
          r.pat?.nationalId ? ` · کدملی ${toPersianDigits(r.pat.nationalId)}` : ''
        } · ${CLAIM_STATUS_LABELS[r.status]}`,
        toothPalmer: r.trt.toothPalmer,
        value: formatToman(r.share),
      })),
      totalAmount: insuranceTotals.totalShare,
      insuranceShareTotal: insuranceTotals.totalShare,
      paidAmount: insuranceTotals.totalPaid,
      balanceAmount: insuranceTotals.totalRemaining,
      notes:
        insuredTreatments.length > 40
          ? `تعداد ${toPersianDigits(40)} ردیف اول نمایش داده شده است. برای لیست کامل از خروجی اکسل استفاده کنید.`
          : 'لیست رسمی پرونده‌های درمانی دارای سهم بیمه جهت ارسال و تسویه با شرکت بیمه.',
    });
  };

  const handleSaveInsuranceClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFinance || claimLockRef.current || !settlingClaimTrt) return;
    const shareLimit = Math.max(0, settlingClaimTrt.insuranceShare || 0);
    if (claimPaidAmt < 0 || claimDeductionAmt < 0) {
      reportError('مبالغ واریزی و کسورات بیمه نمی‌توانند منفی باشند.');
      return;
    }
    if (shareLimit > 0 && claimPaidAmt + claimDeductionAmt > shareLimit) {
      reportError(
        `جمع واریزی و کسورات (${shortToman(claimPaidAmt + claimDeductionAmt)}) نباید از سهم کل بیمه (${shortToman(shareLimit)}) بیشتر باشد.`
      );
      return;
    }
    claimLockRef.current = true;
    try {
      const prevPaid = Math.max(0, settlingClaimTrt.insurancePaidAmount || 0);
      const deltaPaid = Math.max(0, claimPaidAmt - prevPaid);

      await upsertTreatment({
        ...settlingClaimTrt,
        insuranceClaimStatus: claimNextStatus,
        insurancePaidAmount: claimPaidAmt,
        insuranceDeduction: claimDeductionAmt,
        insuranceBatchCode: claimBatchCode.trim() || undefined,
        insuranceSettledDateKey: claimNextStatus === 'settled' ? claimDateKey : undefined,
      });

      if (claimRecordReceipt && deltaPaid > 0) {
        await upsertFinancial(
          {
            patientId: settlingClaimTrt.patientId,
            patientName: settlingClaimTrt.patientName,
            doctorName: settlingClaimTrt.doctorName,
            toothPalmer: settlingClaimTrt.toothPalmer,
            kind: 'payment',
            subType: 'insurance_settlement',
            linkedTreatmentId: settlingClaimTrt.id,
            title: `واریزی بیمه · ${settlingClaimTrt.title}`,
            amount: deltaPaid,
            issueDateKey: claimDateKey,
            dueDateKey: claimDateKey,
            status: 'paid',
            paymentMethod: 'transfer',
            bankName: '',
            checkNumber: claimBatchCode.trim(),
            reminderDaysBefore: 0,
            notes: claimDeductionAmt > 0 ? `کسورات: ${formatToman(claimDeductionAmt)}` : '',
          },
          { skipConfirmation: true }
        );
      }

      setSettlingClaimTrt(null);
      triggerHaptic('success');
      onFeedback('وضعیت مطالبه بیمه ثبت شد.');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت وضعیت مطالبه بیمه انجام نشد.');
      }
    } finally {
      claimLockRef.current = false;
    }
  };

  /* ==================== 4. WALLETS & REFUNDS STATE ==================== */
  const [walletActionMode, setWalletActionMode] = useState<null | 'deposit' | 'refund'>(null);
  const [walletPatientId, setWalletPatientId] = useState('');
  const [walletAmount, setWalletAmount] = useState(0);
  const [walletMethod, setWalletMethod] = useState<'pos' | 'transfer' | 'cash' | ''>('');
  const [walletReason, setWalletReason] = useState('');

  const selectedWalletPatientInfo = useMemo(() => {
    if (!walletPatientId) return null;
    const pat = patientMap.get(walletPatientId);
    if (!pat) return null;
    return {
      patient: pat,
      info: getPatientDebtInfo(pat.id, pat.fullName, pat.phone),
    };
  }, [walletPatientId, patientMap, getPatientDebtInfo]);

  const walletRows = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return patients
      .map((p) => {
        const info = getPatientDebtInfo(p.id, p.fullName, p.phone);
        return { patient: p, info };
      })
      .filter((r) => {
        if (r.info.creditBalance <= 0) return false;
        if (!q) return true;
        return (
          matchesPersianSearch(r.patient.fullName, q) ||
          matchesPersianSearch(r.patient.phone, q) ||
          matchesPersianSearch(r.patient.fileNumber, q)
        );
      })
      .sort((a, b) => b.info.creditBalance - a.info.creditBalance);
  }, [patients, getPatientDebtInfo, searchQuery]);

  const refundAndCreditHistory = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return financials
      .filter(
        (f) =>
          f.subType === 'refund' ||
          f.subType === 'credit_deposit' ||
          f.subType === 'credit_usage'
      )
      .filter((f) => {
        if (!q) return true;
        return (
          matchesPersianSearch(f.patientName, q) ||
          matchesPersianSearch(f.title, q)
        );
      })
      .sort((a, b) => b.dueDateKey.localeCompare(a.dueDateKey));
  }, [financials, searchQuery]);

  const totalPatientCredits = useMemo(
    () => walletRows.reduce((s, r) => s + r.info.creditBalance, 0),
    [walletRows]
  );
  const totalRefundsHistory = useMemo(
    () =>
      financials
        .filter((f) => f.subType === 'refund' && f.status === 'paid')
        .reduce((s, f) => s + Math.max(0, f.amount || 0), 0),
    [financials]
  );

  const handleSaveWalletAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFinance || walletLockRef.current || !walletActionMode || !walletPatientId || walletAmount <= 0 || !walletMethod) return;
    const pat = patientMap.get(walletPatientId);
    if (!pat) return;

    walletLockRef.current = true;
    try {
      if (walletActionMode === 'deposit') {
        await upsertFinancial({
          patientId: pat.id,
          patientName: pat.fullName,
          doctorName: '',
          toothPalmer: '',
          kind: 'payment',
          subType: 'credit_deposit',
          title: walletReason.trim() || 'شارژ بستانکاری بیمار',
          amount: walletAmount,
          issueDateKey: today,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: walletMethod,
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: '',
        });
        onFeedback(`بستانکاری ${pat.fullName} به مبلغ ${shortToman(walletAmount)} ثبت شد.`);
      } else {
        const rec = await upsertFinancial({
          patientId: pat.id,
          patientName: pat.fullName,
          doctorName: '',
          toothPalmer: '',
          kind: 'expense',
          subType: 'refund',
          refundReason: walletReason.trim() || 'عودت وجه به بیمار',
          title: `استرداد وجه · ${pat.fullName}`,
          amount: walletAmount,
          issueDateKey: today,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: walletMethod,
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: walletReason.trim(),
        });
        onFeedback(`استرداد وجه ${pat.fullName} ثبت شد.`);
        onPrintSlip({
          kind: 'receipt',
          title: 'رسید استرداد وجه به بیمار',
          slipNumber: `RF-${rec.id.slice(-5).toUpperCase()}`,
          dateKey: today,
          patientName: pat.fullName,
          patientPhone: pat.phone,
          fileNumber: pat.fileNumber,
          doctorName: 'مدیریت کلینیک مینادنتال',
          rows: [
            { label: 'نوع سند', value: 'استرداد وجه', highlight: 'danger' },
            { label: 'روش عودت', value: PAYMENT_METHOD_LABELS[walletMethod] },
            { label: 'علت استرداد', value: walletReason.trim() || 'لغو / اضافه‌پرداختی' },
          ],
          totalAmount: walletAmount,
          paidAmount: walletAmount,
          balanceAmount: 0,
        });
      }

      setWalletActionMode(null);
      setWalletPatientId('');
      setWalletMethod('');
      setWalletAmount(0);
      setWalletReason('');
      triggerHaptic('success');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ثبت تراکنش کیف پول انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      walletLockRef.current = false;
    }
  };

  /* ==================== 5. P&L & EXCEL EXPORT STATE ==================== */
  const [pnlMode, setPnlMode] = useState<'month' | 'quarter' | 'year'>('month');
  const [pnlYear, setPnlYear] = useState(todayJalali.jy);
  const [pnlMonth, setPnlMonth] = useState(todayJalali.jm);
  const [pnlQuarter, setPnlQuarter] = useState(Math.ceil(todayJalali.jm / 3));
  const [exportDataset, setExportDataset] = useState<
    'pnl' | 'transactions' | 'checks' | 'expenses' | 'insurance'
  >('pnl');

  const pnlPeriodLabel =
    pnlMode === 'month'
      ? `${PERSIAN_MONTHS[(pnlMonth - 1) % 12]} ${toPersianDigits(pnlYear)}`
      : pnlMode === 'quarter'
      ? `${QUARTERS[pnlQuarter - 1]?.label || ''} ${toPersianDigits(pnlYear)}`
      : `سال ${toPersianDigits(pnlYear)}`;

  const pnlReport = useMemo(
    () =>
      computeClinicPnLReport({
        periodMode: pnlMode,
        jy: pnlYear,
        jm: pnlMonth,
        jq: pnlQuarter,
        periodLabel: pnlPeriodLabel,
        treatments,
        implants,
        labOrders,
        financials,
        staff,
      }),
    [pnlMode, pnlYear, pnlMonth, pnlQuarter, pnlPeriodLabel, treatments, implants, labOrders, financials, staff]
  );

  const handleExportExcel = () => {
    triggerHaptic('selection');
    if (exportDataset === 'pnl') {
      downloadFinanceCsvExcel(
        `minadental-pnl-${pnlYear}-${pnlMode}`,
        ['سرفصل', 'دوره', 'مبلغ (تومان)'],
        [
          ['درآمد درمان و ایمپلنت', pnlPeriodLabel, pnlReport.treatmentAndImplantCash],
          ['دریافتی و چک پاس‌شده', pnlPeriodLabel, pnlReport.receiptsAndChecksCash],
          ['واریزی بیمه', pnlPeriodLabel, pnlReport.insuranceCollected],
          ['جمع درآمد کل', pnlPeriodLabel, pnlReport.totalRevenue],
          ['سهم پزشکان همکار', pnlPeriodLabel, pnlReport.associateDoctorShares],
          ['هزینه لابراتوار', pnlPeriodLabel, pnlReport.labCosts],
          ['هزینه فیکسچر مطب', pnlPeriodLabel, pnlReport.ownerFixtureCosts],
          ['مواد و سایر درمان', pnlPeriodLabel, pnlReport.materialsAndOtherCosts],
          ['حقوق پرسنل', pnlPeriodLabel, pnlReport.payrollExpenses],
          ['هزینه‌های جاری مطب', pnlPeriodLabel, pnlReport.totalOperatingExpenses],
          ['استرداد وجه', pnlPeriodLabel, pnlReport.refundsTotal],
          ['سود / زیان خالص مطب', pnlPeriodLabel, pnlReport.netProfit],
        ]
      );
    } else if (exportDataset === 'transactions') {
      downloadFinanceCsvExcel(
        `minadental-transactions-${today.replace(/\//g, '-')}`,
        ['تاریخ', 'نوع', 'عنوان', 'طرف حساب', 'روش پرداخت', 'وضعیت', 'مبلغ (تومان)'],
        financials
          .filter((f) => f.subType !== 'shift_close')
          .map((f) => [
            f.dueDateKey,
            f.kind,
            f.title,
            f.patientName,
            f.paymentMethod ? PAYMENT_METHOD_LABELS[f.paymentMethod] : '—',
            f.status,
            f.amount,
          ])
      );
    } else if (exportDataset === 'checks') {
      downloadFinanceCsvExcel(
        `minadental-checks-sayadi-${today.replace(/\//g, '-')}`,
        ['سررسید', 'بیمار', 'شماره چک', 'شناسه صیادی', 'وضعیت صیاد', 'بانک', 'وضعیت', 'مبلغ (تومان)'],
        financials
          .filter((f) => f.kind === 'check' || f.kind === 'guarantee_check')
          .map((f) => [
            f.dueDateKey,
            f.patientName,
            f.checkNumber,
            f.sayadiId || '—',
            f.sayadiStatus ? SAYADI_STATUS_LABELS[f.sayadiStatus] : 'ثبت‌نشده',
            f.bankName,
            f.status,
            f.amount,
          ])
      );
    } else if (exportDataset === 'expenses') {
      downloadFinanceCsvExcel(
        `minadental-expenses-payroll-${today.replace(/\//g, '-')}`,
        ['تاریخ', 'دسته', 'عنوان', 'دریافت‌کننده', 'روش پرداخت', 'وضعیت', 'مبلغ (تومان)'],
        clinicExpensesList.map((f) => [
          f.dueDateKey,
          EXPENSE_CATEGORY_LABELS[f.expenseCategory || 'other'],
          f.title,
          f.patientName,
          f.paymentMethod ? PAYMENT_METHOD_LABELS[f.paymentMethod] : '—',
          f.status,
          f.amount,
        ])
      );
    } else {
      downloadFinanceCsvExcel(
        `minadental-insurance-${today.replace(/\//g, '-')}`,
        ['تاریخ', 'بیمار', 'درمان', 'بیمه', 'کد لیست', 'وضعیت', 'سهم بیمه', 'وصولی', 'کسورات', 'مانده'],
        insuredTreatments.map((r) => [
          r.trt.dateKey,
          r.trt.patientName,
          r.trt.title,
          r.insurer,
          r.trt.insuranceBatchCode || '—',
          CLAIM_STATUS_LABELS[r.status],
          r.share,
          r.paid,
          r.deduction,
          r.remaining,
        ])
      );
    }
    onFeedback('فایل اکسل (CSV) دانلود شد.');
  };

  const handlePrintPnL = () => {
    onPrintSlip({
      kind: 'receipt',
      title: `گزارش سود و زیان · ${pnlPeriodLabel}`,
      slipNumber: `PL-${pnlYear}`,
      dateKey: today,
      patientName: 'کلینیک دندانپزشکی مینادنتال',
      doctorName: 'گزارش مالی رسمی',
      rows: [
        { label: 'درآمد درمان و ایمپلنت', value: formatToman(pnlReport.treatmentAndImplantCash), highlight: 'primary' },
        { label: 'دریافتی و چک پاس‌شده', value: formatToman(pnlReport.receiptsAndChecksCash), highlight: 'success' },
        { label: 'واریزی بیمه', value: formatToman(pnlReport.insuranceCollected), highlight: 'success' },
        { label: 'سهم پزشکان همکار', value: formatToman(pnlReport.associateDoctorShares) },
        { label: 'هزینه لابراتوار', value: formatToman(pnlReport.labCosts) },
        { label: 'هزینه فیکسچر مطب', value: formatToman(pnlReport.ownerFixtureCosts) },
        { label: 'حقوق پرسنل', value: formatToman(pnlReport.payrollExpenses) },
        { label: 'هزینه‌های جاری مطب', value: formatToman(pnlReport.totalOperatingExpenses), highlight: 'danger' },
        { label: 'استرداد وجه', value: formatToman(pnlReport.refundsTotal), highlight: 'danger' },
      ],
      totalAmount: pnlReport.totalRevenue,
      paidAmount: Math.max(0, pnlReport.netProfit),
      balanceAmount: pnlReport.totalCosts,
    });
  };

  return (
    <>
      {/* ==================== TAB 1: DAILY CASH REGISTER & SHIFT HANDOVER ==================== */}
      {activeTab === 'cash_register' && (
        <div className="space-y-3">
          <WorkflowProgressionRail
            workflowId="cash_closing"
            compact
            nextActionHint="ابتدا جمع کارتخوان و نقدی روز را ببینید، سپس دکمه سبز «تحویل شیفت» را بزنید تا صندوق با تراز بسته شود."
          />
          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1 min-w-0">
                <JalaliDatePicker value={regDateKey} onChange={setRegDateKey} compact modal />
              </div>
              <button
                type="button"
                onClick={() => printShiftZReport()}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center gap-1.5 shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ</span>
              </button>
              {canManageFinance && (
                <button
                  type="button"
                  onClick={openShiftCloseSheet}
                  className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>تحویل شیفت</span>
                </button>
              )}
            </div>

            {/* Fixed-Position Vertical Colored Register Summary */}
            <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-1.5 text-xs font-bold tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">کارتخوان</span>
                <strong className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(registerSummary.posTotal)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">کارت‌به‌کارت</span>
                <strong className="font-black text-violet-600 dark:text-violet-300">{shortToman(registerSummary.transferTotal)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">دریافتی نقدی</span>
                <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(registerSummary.cashTotal)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">چک پاس‌شده</span>
                <strong className="font-black text-amber-600 dark:text-amber-300">{shortToman(registerSummary.checkTotal)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">استرداد وجه</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(registerSummary.refundsTotal)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">هزینه نقدی</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(registerSummary.cashExpensesTotal)}</strong>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-white/10">
                <span className="text-slate-700 dark:text-slate-200 font-black">موجودی نقد صندوق</span>
                <strong className="text-sm font-black text-emerald-700 dark:text-emerald-400">
                  {shortToman(registerSummary.expectedCashInDrawer)}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-700 dark:text-slate-200 font-black">خالص روز</span>
                <strong
                  className={`text-sm font-black ${
                    registerSummary.netDayCashflow >= 0 ? 'text-cyan-700 dark:text-cyan-300' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {shortToman(registerSummary.netDayCashflow)}
                </strong>
              </div>
            </div>
          </div>

          {/* Day Entries */}
          {registerSummary.entries.length > 0 && (
            <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2">
              <h4 className="text-xs font-black text-slate-800 dark:text-slate-100">
                گردش صندوق ({toPersianDigits(registerSummary.entries.length)})
              </h4>
              <div className="space-y-1.5">
                {registerSummary.entries.map((ent) => (
                  <div
                    key={ent.id}
                    className="rounded-xl bg-slate-50/90 dark:bg-white/5 border border-slate-100 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          ent.direction === 'in'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {ent.direction === 'in' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="font-black text-slate-900 dark:text-slate-100 truncate">{ent.partyName}</p>
                        <p className="text-[10.5px] font-bold text-slate-400 dark:text-slate-400 truncate">
                          {ent.title} · {ent.method === 'check' ? 'چک' : PAYMENT_METHOD_LABELS[ent.method]}
                        </p>
                      </div>
                    </div>
                    <strong
                      className={`font-black tabular-nums shrink-0 ${
                        ent.direction === 'in' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {ent.direction === 'in' ? '+' : '-'}
                      {shortToman(ent.amount)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Shift Handover History */}
          {registerSummary.shiftClosings.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 px-1">سوابق تحویل شیفت</h4>
              {registerSummary.shiftClosings.slice(0, 15).map((sh) => {
                const variance = sh.shiftVariance ?? 0;
                return (
                  <div
                    key={sh.id}
                    className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                          {sh.shiftName || sh.title} · {formatJalaliDisplay(sh.dueDateKey)}
                        </p>
                        <p className="text-[10.5px] font-bold text-slate-400 dark:text-slate-400 truncate">
                          تحویل‌دهنده: {sh.patientName} · تحویل‌گیرنده: {sh.shiftHandoverTo || sh.doctorName}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                          variance === 0
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {variance === 0 ? 'تراز ✓' : `${variance > 0 ? '+' : ''}${shortToman(variance)}`}
                      </span>
                    </div>
                    <div className="space-y-1 text-[11px] font-bold tabular-nums pt-1.5 border-t border-slate-100 dark:border-white/10">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">نقدی شمارش‌شده</span>
                        <strong className="font-black text-emerald-600 dark:text-emerald-400">
                          {shortToman(sh.shiftCountedCash || 0)}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">کارتخوان + کارت‌به‌کارت</span>
                        <strong className="font-black text-cyan-700 dark:text-cyan-300">
                          {shortToman((sh.shiftPosTotal || 0) + (sh.shiftTransferTotal || 0))}
                        </strong>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => printShiftZReport(sh)}
                        className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ Z-Report</span>
                      </button>
                      {isAdminUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAdminEditTarget({ type: 'financial', record: sh })}
                            className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center justify-center"
                            aria-label="ویرایش کامل تحویل شیفت (مدیر)"
                            title="ویرایش کامل تحویل شیفت (مدیر)"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFinancialRecord(sh.id, 'گزارش تحویل شیفت')}
                            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300 hover:text-rose-600 flex items-center justify-center"
                            aria-label="حذف گزارش تحویل شیفت"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CLINIC EXPENSES & STAFF PAYROLL ==================== */}
      {activeTab === 'expenses_payroll' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <RadioSelectField
                title="بخش هزینه‌ها و حقوق"
                stackLevel={1}
                value={expSection}
                onChange={(val) => setExpSection(val as 'expenses' | 'payroll')}
                options={[
                  { value: 'expenses', label: 'هزینه‌های مطب' },
                  { value: 'payroll', label: 'حقوق پرسنل' },
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              />

              {expSection === 'expenses' ? (
                <RadioSelectField
                  title="دسته‌بندی هزینه"
                  stackLevel={1}
                  searchable
                  value={expCategoryFilter}
                  onChange={setExpCategoryFilter}
                  options={[
                    { value: 'all', label: 'همه دسته‌ها' },
                    ...(Object.keys(EXPENSE_CATEGORY_LABELS) as ClinicExpenseCategory[]).map((cat) => ({
                      value: cat,
                      label: EXPENSE_CATEGORY_LABELS[cat],
                    })),
                  ]}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              ) : (
                <RadioSelectField
                  title="انتخاب ماه حقوق"
                  stackLevel={1}
                  searchable
                  value={String(payrollMonth)}
                  onChange={(val) => setPayrollMonth(Number(val))}
                  options={PERSIAN_MONTHS.map((m, idx) => ({
                    value: String(idx + 1),
                    label: `${m} ${toPersianDigits(payrollYear)}`,
                  }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              )}
            </div>

            {expSection === 'expenses' ? (
              <>
                <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-1 text-xs font-bold tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">پرداخت‌شده</span>
                    <div className="flex items-center gap-2">
                      <strong className="font-black text-rose-600 dark:text-rose-400">
                        {shortToman(
                          clinicExpensesList
                            .filter((f) => f.status === 'paid')
                            .reduce((s, f) => s + f.amount, 0)
                        )}
                      </strong>
                      <ViewModeToggle mode={expViewMode} onChange={setExpViewMode} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">در انتظار پرداخت</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1" role="group" aria-label="فیلتر تگ رنگی هزینه">
                        {RECORD_COLOR_TAGS.filter((t) => t.id !== 'none').map((t) => {
                          const active = expColorFilter === t.id;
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
                              onClick={() => setExpColorFilter(active ? 'none' : t.id)}
                              className={`w-3.5 h-3.5 rounded-full transition shrink-0 ${dotCls} ${
                                active
                                  ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 scale-110'
                                  : 'opacity-65 hover:opacity-100'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <strong className="font-black text-amber-600 dark:text-amber-300 whitespace-nowrap">
                        {shortToman(
                          clinicExpensesList
                            .filter((f) => f.status === 'pending')
                            .reduce((s, f) => s + f.amount, 0)
                        )}
                      </strong>
                    </div>
                  </div>
                </div>
                {canManageFinance && (
                  <button
                    type="button"
                    onClick={() => setExpModalOpen(true)}
                    className="w-full min-h-[44px] py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>ثبت هزینه جدید</span>
                  </button>
                )}
              </>
            ) : (
              <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-1 text-xs font-bold tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">کل حقوق ماه</span>
                  <strong className="font-black text-cyan-700 dark:text-cyan-300">
                    {shortToman(salariedStaffRows.reduce((s, r) => s + r.baseSalary, 0))}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">پرداخت‌شده</span>
                  <strong className="font-black text-emerald-600 dark:text-emerald-400">
                    {shortToman(salariedStaffRows.reduce((s, r) => s + r.paid, 0))}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">مانده حقوق</span>
                  <strong className="font-black text-rose-600 dark:text-rose-400">
                    {shortToman(salariedStaffRows.reduce((s, r) => s + r.remaining, 0))}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {expSection === 'expenses' ? (
            expViewMode === 'monthly' && clinicExpensesList.length > 0 ? (
              <div className="space-y-2">
                {groupItemsByJalaliMonth(
                  clinicExpensesList,
                  (f) => f.dueDateKey || f.issueDateKey,
                  (f) => f.amount
                ).map((group) => {
                  const collapsed = Boolean(collapsedExpMonths[group.ymKey]);
                  return (
                    <div key={group.ymKey} className="space-y-1.5">
                      <MonthlyGroupHeader
                        label={group.label}
                        count={group.items.length}
                        countUnit="فقره"
                        totalAmount={group.totalAmount}
                        showTotal
                        totalTone="rose"
                        collapsed={collapsed}
                        onToggle={() =>
                          setCollapsedExpMonths((prev) => ({
                            ...prev,
                            [group.ymKey]: !prev[group.ymKey],
                          }))
                        }
                      />
                      {!collapsed && (
                        <div className="space-y-1.5">
                          {group.items.map((f) => {
                            const tid = getRecordColorTag(f.id);
                            const hex = tid !== 'none' ? RECORD_COLOR_TAGS.find((t) => t.id === tid)?.hex : undefined;
                            const isExp = expandedExpId === f.id;
                            return (
                              <MonthlyCompactRow
                                key={f.id}
                                tone={f.status === 'paid' ? 'emerald' : 'amber'}
                                customDotHex={hex}
                                title={f.title}
                                subtitle={`${EXPENSE_CATEGORY_LABELS[f.expenseCategory || 'other']} · ${formatJalaliDisplay(f.dueDateKey)}${f.isRecurringExpense ? ' · ثابت' : ''}`}
                                metric={shortToman(f.amount)}
                                metricTone="rose"
                                badgeText={f.status === 'paid' ? 'پرداخت‌شده' : 'در انتظار'}
                                badgeTone={f.status === 'paid' ? 'emerald' : 'amber'}
                                expanded={isExp}
                                onClick={() => setExpandedExpId(isExp ? null : f.id)}
                              >
                                {canManageFinance && f.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleMarkExpensePaid(f)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-black"
                                  >
                                    پرداخت شد
                                  </button>
                                )}
                                {isAdminUser && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setAdminEditTarget({ type: 'financial', record: f })}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10.5px] font-black"
                                    >
                                      ویرایش
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteFinancialRecord(f.id, 'هزینه ثابت')}
                                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-[10.5px] font-black"
                                    >
                                      حذف
                                    </button>
                                  </>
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
              items={clinicExpensesList}
              pageSize={25}
              emptyState={
                <div className="rounded-[24px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                    <Receipt className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                      {expColorFilter !== 'none'
                        ? 'هزینه‌ای با این تگ رنگی یافت نشد'
                        : 'هنوز هزینه‌ای ثبت نشده است'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {expColorFilter !== 'none' && (
                      <button
                        type="button"
                        onClick={() => setExpColorFilter('none')}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                      >
                        پاک کردن فیلتر رنگ
                      </button>
                    )}
                    {canManageFinance && (
                      <button
                        type="button"
                        onClick={() => setExpModalOpen(true)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>ثبت هزینه جدید</span>
                      </button>
                    )}
                  </div>
                </div>
              }
              renderItem={(f) => (
                <div
                  key={f.id}
                  className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                        {(() => {
                          const tid = getRecordColorTag(f.id);
                          const hex = RECORD_COLOR_TAGS.find((t) => t.id === tid)?.hex;
                          return tid !== 'none' && hex ? (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                          ) : null;
                        })()}
                        <span className="truncate">{f.title}</span>
                      </h4>
                      <p className="text-[10.5px] font-bold text-slate-400 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                        {EXPENSE_CATEGORY_LABELS[f.expenseCategory || 'other']} ·{' '}
                        {formatJalaliDisplay(f.dueDateKey)}
                        {f.isRecurringExpense ? ' · ثابت ماهانه' : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                        f.status === 'paid'
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {f.status === 'paid' ? 'پرداخت‌شده' : 'در انتظار'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/10">
                    <strong className="text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums">
                      {shortToman(f.amount)}
                    </strong>
                    <div className="flex items-center gap-1.5">
                      {canManageFinance && f.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleMarkExpensePaid(f)}
                          className="min-h-[36px] px-2.5 rounded-xl bg-emerald-600 text-white text-[11px] font-black"
                        >
                          پرداخت شد
                        </button>
                      )}
                      {isAdminUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => setAdminEditTarget({ type: 'financial', record: f })}
                            className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center justify-center"
                            aria-label="ویرایش کامل هزینه (مدیر)"
                            title="ویرایش کامل هزینه (مدیر)"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFinancialRecord(f.id, 'ردیف هزینه مطب')}
                            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300 hover:text-rose-600 flex items-center justify-center"
                            aria-label="حذف هزینه مطب"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            />
            )
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-end px-1">
                <RadioSelectField
                  title="سال حقوق"
                  stackLevel={1}
                  value={String(payrollYear)}
                  onChange={(val) => setPayrollYear(Number(val))}
                  options={[todayJalali.jy - 1, todayJalali.jy, todayJalali.jy + 1].map((y) => ({
                    value: String(y),
                    label: `سال ${toPersianDigits(y)}`,
                  }))}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              {salariedStaffRows.length === 0 ? (
                <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-400">
                  پرسنل حقوق‌بگیر ثبت نشده است.
                </div>
              ) : (
                salariedStaffRows.map((row) => (
                  <div
                    key={row.member.id}
                    className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                          {row.member.name}
                        </h4>
                        <p className="text-[11px] font-bold text-slate-400 dark:text-slate-400">
                          {row.member.role === 'secretary' ? 'منشی' : 'دستیار'} ·{' '}
                          {toPersianDigits(row.member.phone)}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-black ${
                          row.remaining === 0 && row.baseSalary > 0
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {row.remaining === 0 && row.baseSalary > 0 ? 'تسویه ماه ✓' : 'در انتظار'}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs font-bold tabular-nums pt-1.5 border-t border-slate-100 dark:border-white/10">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">حقوق پایه</span>
                        <strong className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(row.baseSalary)}</strong>
                      </div>
                      {(row.totalLateMin > 0 || row.totalOvertimeMin > 0) && (
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">
                            تأخیر {toPersianDigits(row.totalLateMin)} دقیقه / اضافه‌کاری {toPersianDigits(row.totalOvertimeMin)} دقیقه
                          </span>
                          <strong
                            className={`font-black ${
                              row.attendanceAdj >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {row.attendanceAdj >= 0 ? '+' : ''}
                            {shortToman(row.attendanceAdj)}
                          </strong>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">خالص قابل پرداخت</span>
                        <strong className="font-black text-slate-900 dark:text-slate-100">{shortToman(row.netSalary)}</strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">پرداخت‌شده</span>
                        <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(row.paid)}</strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">مانده</span>
                        <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(row.remaining)}</strong>
                      </div>
                    </div>

                    {row.payments.length > 0 && (
                      <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-white/10">
                        <span className="block text-[10px] font-black text-slate-500 dark:text-slate-400">
                          فیش‌های پرداخت‌شده این ماه ({toPersianDigits(row.payments.length)})
                        </span>
                        {row.payments.map((pf) => (
                          <div
                            key={pf.id}
                            className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-slate-700 dark:text-slate-200 truncate block">{pf.title}</span>
                              <span className="text-[10px] font-bold text-slate-400">
                                {formatJalaliDisplay(pf.dueDateKey)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <strong className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(pf.amount)}</strong>
                              {isAdminUser && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setAdminEditTarget({ type: 'financial', record: pf })}
                                    className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center justify-center"
                                    aria-label="ویرایش فیش حقوق (مدیر)"
                                    title="ویرایش فیش حقوق (مدیر)"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteFinancialRecord(pf.id, 'فیش حقوق')}
                                    className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300 hover:text-rose-600 flex items-center justify-center"
                                    aria-label="حذف فیش حقوق"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {canManageFinance && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAttModalStaff(row.member);
                            setAttDateKey(today);
                            setAttClockIn('09:00');
                            setAttClockOut('18:00');
                            setAttLateMinutes(0);
                            setAttOvertimeMinutes(0);
                            setAttStatus('present');
                          }}
                          className="min-h-[42px] py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-100 text-xs font-black flex items-center justify-center gap-1"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>حضور و غیاب</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayrollTarget(row.member);
                            setPayAmount(row.remaining > 0 ? row.remaining : row.netSalary);
                            setPayNote('');
                          }}
                          className="min-h-[42px] py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                        >
                          <Briefcase className="w-3.5 h-3.5" />
                          <span>ثبت فیش حقوق</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2B: ACCOUNTS PAYABLE (LABS & SUPPLIERS) ==================== */}
      {activeTab === 'ap_vendors' && (
        <div className="space-y-3">
          <WorkflowProgressionRail workflowId="lab_settlement" compact />

          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                    دفتر حساب و پرداخت لابراتوارها و فروشندگان
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    جمع مانده بستانکاری طرف‌حساب‌ها:{' '}
                    {shortToman(vendorPayables.reduce((s, r) => s + r.balanceDue, 0))}
                  </span>
                </div>
              </div>
              <RadioSelectField
                title="فیلتر طرف‌حساب‌ها"
                stackLevel={1}
                value={apFilterKind}
                onChange={(val) => setApFilterKind(val as 'all' | 'lab' | 'supplier')}
                options={[
                  { value: 'all', label: 'همه طرف‌حساب‌ها' },
                  { value: 'lab', label: 'لابراتوارها' },
                  { value: 'supplier', label: 'تأمین‌کنندگان انبار' },
                ]}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {vendorPayables.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-400">
              بدهی فعال لابراتوار یا تأمین‌کننده‌ای یافت نشد.
            </div>
          ) : (
            vendorPayables.map((row) => {
              const rowKey = `${row.vendorType}:${row.vendorName}`;
              const isExpanded = Boolean(apExpandedVendors[rowKey]);
              const totalHistoryCount =
                row.orders.length + row.purchaseOrders.length + row.payments.length;

              return (
                <div
                  key={rowKey}
                  className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">{row.vendorName}</h4>
                      <p className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {row.vendorType === 'lab' ? 'لابراتوار پروتز' : 'فروشنده مواد و تجهیزات'} ·{' '}
                        {toPersianDigits(row.orderCount)} سفارش
                        {row.unpaidOrders > 0
                          ? ` (${toPersianDigits(row.unpaidOrders)} تسویه‌نشده)`
                          : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-black shrink-0 ${
                        row.balanceDue === 0
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {row.balanceDue === 0 ? 'تسویه کامل' : 'بدهکار'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-white/5 rounded-xl p-2.5 text-[11px] font-bold tabular-nums border border-slate-100 dark:border-white/10">
                    <div>
                      <span className="text-slate-400 dark:text-slate-400 block">کل صورتحساب</span>
                      <span className="font-black text-slate-800 dark:text-slate-100">{shortToman(row.totalBilled)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-400 block">پرداخت / چک</span>
                      <span className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(row.totalSettled)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-400 block">مانده بدهی مطب</span>
                      <span className="font-black text-rose-600 dark:text-rose-400">{shortToman(row.balanceDue)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canManageFinance && row.balanceDue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setApSettleTarget({
                            vendorName: row.vendorName,
                            vendorType: row.vendorType,
                            balanceDue: row.balanceDue,
                          });
                          setApSettleAmount(row.balanceDue);
                          setApSettleMethod('');
                          setApSettleDateKey(today);
                          setApSettleBankAccountId('');
                          setApSettleNotes('');
                        }}
                        className="flex-1 min-w-[160px] min-h-[44px] py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black whitespace-nowrap"
                      >
                        ثبت پرداخت / تسویه بدهی
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setApExpandedVendors((prev) => ({
                          ...prev,
                          [rowKey]: !prev[rowKey],
                        }))
                      }
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-black inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>ریز با تاریخ ({toPersianDigits(totalHistoryCount)})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => printVendorStatementSlip(row)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 text-xs font-black inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>صورت‌حساب</span>
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="pt-2.5 border-t border-slate-100 dark:border-white/10 space-y-2.5">
                      {row.payments.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="block text-[10.5px] font-black text-emerald-700 dark:text-emerald-400">
                            تاریخچه پرداخت‌ها و چک‌های خرج‌شده ({toPersianDigits(row.payments.length)})
                          </span>
                          {row.payments.map((pf) => {
                            const payDate = pf.spentDateKey || pf.dueDateKey || pf.issueDateKey || '';
                            return (
                              <div
                                key={pf.id}
                                className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                              >
                                <div className="min-w-0">
                                  <span className="font-black text-slate-800 dark:text-slate-100 block truncate">
                                    {pf.title}
                                  </span>
                                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block truncate">
                                    {formatJalaliDisplay(payDate)} ·{' '}
                                    {pf.kind === 'check'
                                      ? `خرج چک ${pf.checkNumber || ''}`
                                      : PAYMENT_METHOD_LABELS[pf.paymentMethod || 'transfer']}
                                    {pf.bankAccountName ? ` · ${pf.bankAccountName}` : ''}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <strong className="font-black text-emerald-700 dark:text-emerald-400">
                                    {shortToman(pf.amount)}
                                  </strong>
                                  {isAdminUser && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAdminEditTarget({ type: 'financial', record: pf })
                                        }
                                        className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/60 flex items-center justify-center"
                                        aria-label="ویرایش پرداخت (مدیر)"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteFinancialRecord(pf.id, 'سند پرداخت')}
                                        className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-rose-600 border border-slate-200 dark:border-white/10 flex items-center justify-center"
                                        aria-label="حذف پرداخت"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {row.orders.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="block text-[10.5px] font-black text-slate-600 dark:text-slate-300">
                            سفارش‌های ثبت‌شده با تاریخ ({toPersianDigits(row.orders.length)})
                          </span>
                          {row.orders.map((lo) => (
                            <div
                              key={lo.id}
                              className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-slate-800 dark:text-slate-100 block truncate">
                                  {lo.patientName} · {lo.workType}
                                </span>
                                <span className="text-[10px] font-bold text-slate-400">
                                  ارسال: {formatJalaliDisplay(lo.sendDateKey || lo.dueDateKey)}
                                  {lo.paidDateKey
                                    ? ` · پرداخت: ${formatJalaliDisplay(lo.paidDateKey)}`
                                    : ''}
                                </span>
                              </div>
                              <div className="text-left shrink-0">
                                <strong className="font-black text-slate-900 dark:text-slate-100 block">
                                  {shortToman(lo.cost)}
                                </strong>
                                <span
                                  className={`text-[10px] font-black ${
                                    lo.paymentStatus === 'paid'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {lo.paymentStatus === 'paid' ? 'تسویه‌شده' : 'بدهکار'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {row.purchaseOrders.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="block text-[10.5px] font-black text-slate-600 dark:text-slate-300">
                            فاکتورهای خرید ({toPersianDigits(row.purchaseOrders.length)})
                          </span>
                          {row.purchaseOrders.map((po) => (
                            <div
                              key={po.id}
                              className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-slate-800 dark:text-slate-100 block truncate">
                                  سفارش {po.orderNumber}
                                </span>
                                <span className="text-[10px] font-bold text-slate-400">
                                  تاریخ: {formatJalaliDisplay(po.createdDateKey)}
                                </span>
                              </div>
                              <strong className="font-black text-slate-900 dark:text-slate-100 shrink-0">
                                {shortToman(po.totalAmount)}
                              </strong>
                            </div>
                          ))}
                        </div>
                      )}

                      {totalHistoryCount === 0 && (
                        <p className="text-[11px] font-bold text-slate-400 text-center py-2">
                          تراکنشی ثبت نشده است.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ==================== TAB 3: INSURANCE CLAIMS & DEDUCTIONS ==================== */}
      {activeTab === 'insurance' && (
        <div className="space-y-3">
          <WorkflowProgressionRail
            workflowId="insurance"
            compact
            currentStepIndex={
              insStatusFilter === 'submitted'
                ? 2
                : insStatusFilter === 'settled' || insStatusFilter === 'rejected'
                ? 3
                : insStatusFilter === 'pending'
                ? 1
                : 0
            }
            stepCounts={{
              register: insuredTreatments.length,
              invoice: insuredTreatments.filter((r) => r.status === 'pending').length,
              submitted: insuredTreatments.filter((r) => r.status === 'submitted').length,
              settled: insuredTreatments.filter((r) => r.status === 'settled').length,
            }}
          />

          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <RadioSelectField
                title="وضعیت مطالبه بیمه"
                stackLevel={1}
                value={insStatusFilter}
                onChange={setInsStatusFilter}
                options={[
                  { value: 'all', label: 'همه وضعیت‌ها' },
                  { value: 'pending', label: 'در انتظار ارسال' },
                  { value: 'submitted', label: 'ارسال‌شده' },
                  { value: 'settled', label: 'تسویه‌شده' },
                  { value: 'rejected', label: 'ردشده' },
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <RadioSelectField
                title="انتخاب بیمه"
                stackLevel={1}
                searchable
                value={insCompanyFilter}
                onChange={setInsCompanyFilter}
                options={[
                  { value: 'all', label: 'همه بیمه‌ها' },
                  ...insurerCompanies.map((c) => ({ value: c, label: c })),
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-1 text-xs font-bold tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">کل سهم بیمه</span>
                <strong className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(insuranceTotals.totalShare)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">وصول‌شده از بیمه</span>
                <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(insuranceTotals.totalPaid)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">کسورات بیمه</span>
                <strong className="font-black text-amber-600 dark:text-amber-300">{shortToman(insuranceTotals.totalDeduction)}</strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-white/10">
                <span className="text-slate-700 dark:text-slate-200 font-black">مانده مطالبه</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(insuranceTotals.totalRemaining)}</strong>
              </div>
            </div>

            {insuredTreatments.length > 0 && (
              <button
                type="button"
                onClick={handlePrintInsuranceBatchList}
                className="w-full min-h-[42px] py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800/60 text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ لیست رسمی ارسال به بیمه ({toPersianDigits(insuredTreatments.length)} پرونده)</span>
              </button>
            )}
          </div>

          {insuredTreatments.length === 0 ? (
            <div className="rounded-[24px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                پرونده بیمه‌ای برای پیگیری یافت نشد
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                درمان‌هایی که دارای سهم بیمه پایه یا تکمیلی باشند به صورت خودکار در این لیست نمایش داده می‌شوند.
              </p>
            </div>
          ) : (
            <PaginatedCardList
              items={insuredTreatments}
              pageSize={25}
              renderItem={(row) => (
                <div
                  key={row.trt.id}
                  className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PalmerBadge code={row.trt.toothPalmer} accentHex="#0284C7" size="xs" />
                      <div className="min-w-0">
                        <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                          {row.trt.patientName}
                        </h4>
                        <p className="text-[10.5px] font-bold text-slate-400 dark:text-slate-400 truncate">
                          {row.trt.title} · {row.insurer}
                          {row.trt.insuranceBatchCode ? ` · کد ${row.trt.insuranceBatchCode}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                        row.status === 'settled'
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : row.status === 'submitted'
                          ? 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300'
                          : row.status === 'rejected'
                          ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {CLAIM_STATUS_LABELS[row.status]}
                    </span>
                  </div>

                  <div className="space-y-1 text-[11px] font-bold tabular-nums pt-1.5 border-t border-slate-100 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">سهم بیمه</span>
                      <strong className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(row.share)}</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">وصول‌شده</span>
                      <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(row.paid)}</strong>
                    </div>
                    {row.deduction > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400">کسورات</span>
                        <strong className="font-black text-amber-600 dark:text-amber-300">{shortToman(row.deduction)}</strong>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">مانده</span>
                      <strong className={`font-black ${row.remaining > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {row.remaining > 0 ? shortToman(row.remaining) : 'تسویه'}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handlePrintInsuranceCertificate(row)}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 text-slate-800 dark:text-slate-100 text-[11px] font-black flex items-center gap-1 shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>گواهی بیمه</span>
                    </button>
                    {canManageFinance && row.status === 'pending' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await upsertTreatment({
                            ...row.trt,
                            insuranceClaimStatus: 'submitted',
                          });
                          onFeedback(`پرونده ${row.trt.patientName} به بیمه ارسال شد.`);
                        }}
                        className="flex-1 min-h-[40px] py-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 text-[11px] font-black"
                      >
                        ارسال به بیمه
                      </button>
                    )}
                    {canManageFinance && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettlingClaimTrt(row.trt);
                          setClaimPaidAmt(row.paid > 0 ? row.paid : row.share);
                          setClaimDeductionAmt(row.deduction);
                          setClaimBatchCode(row.trt.insuranceBatchCode || '');
                          setClaimNextStatus(row.status === 'rejected' ? 'rejected' : 'settled');
                          setClaimDateKey(today);
                          setClaimRecordReceipt(true);
                        }}
                        className="flex-1 min-h-[40px] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black"
                      >
                        ثبت واریزی / کسورات
                      </button>
                    )}
                  </div>
                </div>
              )}
            />
          )}
        </div>
      )}

      {/* ==================== TAB 4: PATIENT WALLETS & REFUNDS ==================== */}
      {activeTab === 'wallets_refunds' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="space-y-1 text-xs font-bold tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">کل بستانکاری بیماران</span>
                <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(totalPatientCredits)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">جمع استرداد وجه</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(totalRefundsHistory)}</strong>
              </div>
            </div>
            {canManageFinance && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setWalletPatientId('');
                    setWalletMethod('');
                    setWalletAmount(0);
                    setWalletReason('');
                    setWalletActionMode('deposit');
                  }}
                  className="min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>شارژ بستانکاری</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWalletPatientId('');
                    setWalletMethod('');
                    setWalletAmount(0);
                    setWalletReason('');
                    setWalletActionMode('refund');
                  }}
                  className="min-h-[44px] py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>استرداد وجه</span>
                </button>
              </div>
            )}
          </div>

          {walletRows.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 px-1">بیماران بستانکار</h4>
              {walletRows.map((row) => (
                <div
                  key={row.patient.id}
                  className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-emerald-200/80 dark:border-emerald-800/50 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                        {row.patient.fullName}
                      </h4>
                      <p className="text-[10.5px] font-bold text-slate-400 tabular-nums">
                        {toPersianDigits(row.patient.phone)}
                      </p>
                    </div>
                    <strong className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {shortToman(row.info.creditBalance)}
                    </strong>
                  </div>
                  {canManageFinance && (
                    <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setWalletPatientId(row.patient.id);
                          setWalletAmount(row.info.creditBalance);
                          setWalletReason('استرداد اضافه‌پرداختی');
                          setWalletActionMode('refund');
                        }}
                        className="flex-1 min-h-[40px] py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-[11px] font-black"
                      >
                        استرداد وجه
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWalletPatientId(row.patient.id);
                          setWalletAmount(0);
                          setWalletReason('');
                          setWalletActionMode('deposit');
                        }}
                        className="flex-1 min-h-[40px] py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-black"
                      >
                        افزایش اعتبار
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {refundAndCreditHistory.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 px-1">گردش اعتبار و استرداد</h4>
              {refundAndCreditHistory.map((f) => (
                <div
                  key={f.id}
                  className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-black text-slate-900 dark:text-slate-100 truncate">{f.patientName}</p>
                    <p className="text-[10.5px] font-bold text-slate-400 truncate">
                      {f.title} · {formatJalaliDisplay(f.dueDateKey)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <strong
                      className={`font-black tabular-nums ${
                        f.subType === 'refund' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {f.subType === 'refund' ? '-' : '+'}
                      {shortToman(f.amount)}
                    </strong>
                    {isAdminUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => setAdminEditTarget({ type: 'financial', record: f })}
                          className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center justify-center"
                          aria-label="ویرایش کامل سند (مدیر)"
                          title="ویرایش کامل سند (مدیر)"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFinancialRecord(f.id, 'تراکنش کیف پول')}
                          className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300 hover:text-rose-600 flex items-center justify-center"
                          aria-label="حذف تراکنش کیف پول"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 5: P&L REPORT & EXCEL EXPORT ==================== */}
      {activeTab === 'pnl_report' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <RadioSelectField
                title="دوره گزارش سود و زیان"
                stackLevel={1}
                value={pnlMode}
                onChange={(val) => setPnlMode(val as 'month' | 'quarter' | 'year')}
                options={[
                  { value: 'month', label: 'ماهانه' },
                  { value: 'quarter', label: 'فصلی' },
                  { value: 'year', label: 'سالانه' },
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              />
              <RadioSelectField
                title="سال گزارش"
                stackLevel={1}
                value={String(pnlYear)}
                onChange={(val) => setPnlYear(Number(val))}
                options={[todayJalali.jy - 1, todayJalali.jy, todayJalali.jy + 1].map((y) => ({
                  value: String(y),
                  label: toPersianDigits(y),
                }))}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
              />
              {pnlMode === 'month' ? (
                <RadioSelectField
                  title="ماه گزارش"
                  stackLevel={1}
                  searchable
                  value={String(pnlMonth)}
                  onChange={(val) => setPnlMonth(Number(val))}
                  options={PERSIAN_MONTHS.map((m, idx) => ({
                    value: String(idx + 1),
                    label: m,
                  }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              ) : pnlMode === 'quarter' ? (
                <RadioSelectField
                  title="فصل گزارش"
                  stackLevel={1}
                  value={String(pnlQuarter)}
                  onChange={(val) => setPnlQuarter(Number(val))}
                  options={QUARTERS.map((q) => ({
                    value: String(q.id),
                    label: q.label,
                  }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              ) : (
                <div className="rounded-xl bg-slate-100 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 text-center">
                  ۱۲ ماه
                </div>
              )}
            </div>

            {/* Vertical Colored P&L Waterfall */}
            <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-1.5 text-xs font-bold tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">درآمد درمان و ایمپلنت</span>
                <strong className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(pnlReport.treatmentAndImplantCash)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">دریافتی و چک پاس‌شده</span>
                <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(pnlReport.receiptsAndChecksCash)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">واریزی بیمه</span>
                <strong className="font-black text-emerald-600 dark:text-emerald-400">{shortToman(pnlReport.insuranceCollected)}</strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-white/10">
                <span className="text-slate-800 dark:text-slate-100 font-black">جمع درآمد کل</span>
                <strong className="text-sm font-black text-emerald-700 dark:text-emerald-400">{shortToman(pnlReport.totalRevenue)}</strong>
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-white/10">
                <span className="text-slate-500 dark:text-slate-400">سهم پزشکان همکار</span>
                <strong className="font-black text-violet-600 dark:text-violet-300">{shortToman(pnlReport.associateDoctorShares)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">هزینه لابراتوار</span>
                <strong className="font-black text-pink-600 dark:text-pink-400">{shortToman(pnlReport.labCosts)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">هزینه فیکسچر مطب</span>
                <strong className="font-black text-amber-600 dark:text-amber-300">{shortToman(pnlReport.ownerFixtureCosts)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">مواد و سایر درمان</span>
                <strong className="font-black text-amber-600 dark:text-amber-300">{shortToman(pnlReport.materialsAndOtherCosts)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">حقوق پرسنل</span>
                <strong className="font-black text-indigo-600 dark:text-indigo-300">{shortToman(pnlReport.payrollExpenses)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">هزینه‌های جاری مطب</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(pnlReport.totalOperatingExpenses)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">استرداد وجه</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">{shortToman(pnlReport.refundsTotal)}</strong>
              </div>

              <div className="flex items-center justify-between pt-2 border-t-2 border-slate-200 dark:border-white/15">
                <span className="text-slate-900 dark:text-slate-100 font-black">سود / زیان خالص مطب</span>
                <strong
                  className={`text-base font-black ${
                    pnlReport.netProfit >= 0 ? 'text-cyan-700 dark:text-cyan-300' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {shortToman(pnlReport.netProfit)}
                </strong>
              </div>
            </div>
          </div>

          {/* Excel / Print Export Card */}
          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <RadioSelectField
                title="مجموعه خروجی اکسل"
                stackLevel={1}
                value={exportDataset}
                onChange={(val) =>
                  setExportDataset(
                    val as 'pnl' | 'transactions' | 'checks' | 'expenses' | 'insurance'
                  )
                }
                options={[
                  { value: 'pnl', label: 'گزارش سود و زیان' },
                  { value: 'transactions', label: 'دفتر کل تراکنش‌ها' },
                  { value: 'checks', label: 'دفتر چک‌های صیادی' },
                  { value: 'expenses', label: 'هزینه‌ها و حقوق پرسنل' },
                  { value: 'insurance', label: 'دفتر مطالبات بیمه' },
                ]}
                className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleExportExcel}
                className="min-h-[42px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>اکسل</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handlePrintPnL}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ رسمی سود و زیان</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SHIFT HANDOVER ==================== */}
      <GlassBottomSheet
        open={shiftSheetOpen}
        onClose={() => setShiftSheetOpen(false)}
        confirmOnClose={Boolean(shiftNotes.trim())}
        title="تحویل شیفت و بستن صندوق"
        subtitle={formatJalaliDisplay(regDateKey)}
        accentHex="#059669"
        icon={<Receipt className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!shiftHandoverTo.trim() && (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>نام تحویل‌گیرنده شیفت را وارد کنید.</span>
              </div>
            )}
            <button
              type="submit"
              form="shift-close-form"
              disabled={!shiftHandoverTo.trim()}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md"
            >
              ثبت تحویل شیفت
            </button>
          </div>
        }
      >
        <form id="shift-close-form" onSubmit={handleSaveShiftClose} className="space-y-3">
          <ClinicalStepHeader
            step={1}
            title="انتخاب شیفت و نام تحویل‌گیرنده"
            tone="green"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                شیفت <span className="text-rose-600">*</span>
              </label>
              <RadioSelectField
                title="انتخاب شیفت"
                stackLevel={2}
                value={shiftName}
                onChange={setShiftName}
                options={[
                  { value: 'شیفت صبح', label: 'شیفت صبح' },
                  { value: 'شیفت عصر', label: 'شیفت عصر' },
                  { value: 'شیفت کل روز', label: 'شیفت کل روز' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تحویل به <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={shiftHandoverTo}
                onChange={(e) => setShiftHandoverTo(e.target.value)}
                placeholder="نام تحویل‌گیرنده..."
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <ClinicalStepHeader
            step={2}
            title="مطابقت و شمارش موجودی نقد صندوق"
            hint="تراز خودکار"
            tone="green"
          />
          <div className="rounded-2xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 p-3 space-y-1.5 text-xs font-bold tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">نقدی مورد انتظار</span>
              <strong className="font-black text-cyan-700 dark:text-cyan-300">
                {shortToman(registerSummary.expectedCashInDrawer)}
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">اختلاف (کسری / اضافی)</span>
              <strong
                className={`font-black ${
                  shiftCountedCash - registerSummary.expectedCashInDrawer === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {shiftCountedCash - registerSummary.expectedCashInDrawer === 0
                  ? 'تراز ✓'
                  : `${shiftCountedCash - registerSummary.expectedCashInDrawer > 0 ? '+' : ''}${shortToman(
                      shiftCountedCash - registerSummary.expectedCashInDrawer
                    )}`}
              </strong>
            </div>
            {shiftCountedCash !== registerSummary.expectedCashInDrawer && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShiftCountedCash(Math.max(0, registerSummary.expectedCashInDrawer));
                }}
                className="w-full min-h-[38px] mt-1 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-700/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-black transition"
              >
                تنظیم دقیق روی مبلغ مورد انتظار ({shortToman(Math.max(0, registerSummary.expectedCashInDrawer))})
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              نقدی شمارش‌شده (تومان) <span className="text-rose-600">*</span>
            </label>
            <TomanAmountInput
              value={shiftCountedCash}
              onChange={setShiftCountedCash}
              inputClassName="rounded-2xl py-2.5 text-sm bg-white dark:bg-white/5"
            />
          </div>

          <ClinicalStepHeader
            step={3}
            title="یادداشت تحویل شیفت (اختیاری)"
            tone="green"
          />
          <input
            type="text"
            value={shiftNotes}
            onChange={(e) => setShiftNotes(e.target.value)}
            placeholder="توضیحات تحویل شیفت..."
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
          />
        </form>
      </GlassBottomSheet>

      {/* ==================== MODAL: NEW CLINIC EXPENSE ==================== */}
      <GlassBottomSheet
        open={expModalOpen}
        onClose={() => setExpModalOpen(false)}
        confirmOnClose={Boolean(expTitle.trim() || expAmount > 0 || expNotes.trim())}
        title="ثبت هزینه مطب"
        accentHex="#E11D48"
        icon={<BarChart3 className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {(!expTitle.trim() || expAmount <= 0 || !expCategory || !expMethod) && (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  برای ذخیره تکمیل کنید:{' '}
                  {[
                    !expCategory ? 'دسته‌بندی' : null,
                    !expTitle.trim() ? 'عنوان هزینه' : null,
                    expAmount <= 0 ? 'مبلغ' : null,
                    !expMethod ? 'روش پرداخت' : null,
                  ]
                    .filter(Boolean)
                    .join('، ')}
                </span>
              </div>
            )}
            <button
              type="submit"
              form="clinic-expense-form"
              disabled={!expTitle.trim() || expAmount <= 0 || !expCategory || !expMethod}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md"
            >
              ذخیره هزینه
            </button>
          </div>
        }
      >
        <form id="clinic-expense-form" onSubmit={handleSaveExpense} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                دسته‌بندی <span className="text-rose-600">*</span>
              </label>
              <RadioSelectField
                title="دسته‌بندی هزینه"
                stackLevel={2}
                searchable
                placeholder="— انتخاب دسته‌بندی —"
                value={expCategory}
                onChange={(val) => setExpCategory(val as ClinicExpenseCategory | '')}
                options={[
                  { value: '', label: '— انتخاب دسته‌بندی —' },
                  ...(Object.keys(EXPENSE_CATEGORY_LABELS) as ClinicExpenseCategory[]).map((cat) => ({
                    value: cat,
                    label: EXPENSE_CATEGORY_LABELS[cat],
                  })),
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">وضعیت</label>
              <RadioSelectField
                title="وضعیت هزینه"
                stackLevel={2}
                value={expStatus}
                onChange={(val) => setExpStatus(val as 'paid' | 'pending')}
                options={[
                  { value: 'paid', label: 'پرداخت‌شده' },
                  { value: 'pending', label: 'در انتظار پرداخت' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              عنوان هزینه <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="عنوان..."
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                مبلغ (تومان) <span className="text-rose-600">*</span>
              </label>
              <TomanAmountInput
                value={expAmount}
                onChange={setExpAmount}
                inputClassName="rounded-2xl py-2.5 text-xs bg-white dark:bg-white/5"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                روش پرداخت <span className="text-rose-600">*</span>
              </label>
              <RadioSelectField
                title="روش پرداخت هزینه"
                stackLevel={2}
                placeholder="— انتخاب روش —"
                value={expMethod}
                onChange={(val) => setExpMethod(val as 'pos' | 'transfer' | 'cash' | '')}
                options={[
                  { value: '', label: '— انتخاب روش —' },
                  { value: 'transfer', label: 'کارت‌به‌کارت' },
                  { value: 'pos', label: 'کارتخوان' },
                  { value: 'cash', label: 'نقدی' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <JalaliDatePicker label="تاریخ / سررسید" value={expDueDate} onChange={setExpDueDate} modal />

          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={expRecurring}
              onChange={(e) => setExpRecurring(e.target.checked)}
              className="rounded accent-rose-600"
            />
            <span>هزینه ثابت ماهانه (یادآوری خودکار)</span>
          </label>

          {/* Iranian Visual Color Tag Dots */}
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 px-3 py-2">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">تگ رنگی</span>
            <div className="flex items-center gap-2">
              {RECORD_COLOR_TAGS.map((tag) => {
                const selected = expColorTag === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-label={tag.label}
                    onClick={() => {
                      triggerHaptic('selection');
                      setExpColorTag(tag.id);
                    }}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition ${
                      tag.id === 'none' ? 'border-2 border-slate-300 dark:border-white/20 bg-white dark:bg-slate-800' : ''
                    } ${selected ? 'ring-2 ring-offset-2 ring-slate-700 dark:ring-slate-200 scale-110' : ''}`}
                    style={tag.id !== 'none' ? { backgroundColor: tag.hex } : undefined}
                  >
                    {tag.id === 'none' && <span className="text-[10px] font-black text-slate-400">×</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            value={expNotes}
            onChange={(e) => setExpNotes(e.target.value)}
            placeholder="یادداشت..."
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
          />
        </form>
      </GlassBottomSheet>

      {/* ==================== MODAL: STAFF PAYROLL SLIP ==================== */}
      <GlassBottomSheet
        open={Boolean(payrollTarget)}
        onClose={() => setPayrollTarget(null)}
        confirmOnClose={Boolean(payAmount > 0 || payNote.trim())}
        title="ثبت فیش حقوق پرسنل"
        subtitle={payrollTarget?.name || ''}
        accentHex="#7C3AED"
        icon={<Briefcase className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {(payAmount <= 0 || !payMethod) && (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  برای ثبت فیش تکمیل کنید:{' '}
                  {[
                    payAmount <= 0 ? 'مبلغ پرداختی' : null,
                    !payMethod ? 'روش پرداخت' : null,
                  ]
                    .filter(Boolean)
                    .join('، ')}
                </span>
              </div>
            )}
            <button
              type="submit"
              form="staff-payroll-form"
              disabled={payAmount <= 0 || !payMethod}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md"
            >
              ثبت و چاپ فیش حقوق
            </button>
          </div>
        }
      >
        <form id="staff-payroll-form" onSubmit={handleSavePayroll} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              مبلغ پرداختی (تومان) <span className="text-rose-600">*</span>
            </label>
            <TomanAmountInput
              value={payAmount}
              onChange={setPayAmount}
              inputClassName="rounded-2xl py-2.5 text-sm bg-white dark:bg-white/5"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              روش پرداخت <span className="text-rose-600">*</span>
            </label>
            <RadioSelectField
              title="روش پرداخت حقوق"
              stackLevel={2}
              placeholder="— انتخاب روش پرداخت —"
              value={payMethod}
              onChange={(val) => setPayMethod(val as 'transfer' | 'pos' | 'cash' | '')}
              options={[
                { value: '', label: '— انتخاب روش پرداخت —' },
                { value: 'transfer', label: 'کارت‌به‌کارت / پایا' },
                { value: 'pos', label: 'کارتخوان' },
                { value: 'cash', label: 'نقدی' },
              ]}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
          <input
            type="text"
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="شماره پیگیری یا توضیحات..."
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
          />
        </form>
      </GlassBottomSheet>

      {/* ==================== MODAL: INSURANCE CLAIM SETTLEMENT ==================== */}
      {(() => {
        const shareLimit = settlingClaimTrt?.insuranceShare || 0;
        const isClaimExceeded = Boolean(
          settlingClaimTrt &&
            (claimPaidAmt < 0 || claimDeductionAmt < 0 || claimPaidAmt + claimDeductionAmt > shareLimit)
        );
        return (
          <GlassBottomSheet
            open={Boolean(settlingClaimTrt)}
            onClose={() => setSettlingClaimTrt(null)}
            confirmOnClose={Boolean(claimPaidAmt > 0 || claimBatchCode.trim())}
            title="ثبت واریزی و کسورات بیمه"
            subtitle={settlingClaimTrt ? `${settlingClaimTrt.patientName} · ${settlingClaimTrt.title}` : ''}
            accentHex="#0284C7"
            icon={<ShieldCheck className="w-5 h-5" />}
            footer={
              <div className="space-y-1.5 w-full">
                {isClaimExceeded && (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>جمع مبلغ واریزی و کسورات نمی‌تواند از سهم کل بیمه ({shortToman(shareLimit)}) بیشتر باشد.</span>
                  </div>
                )}
                <button
                  type="submit"
                  form="insurance-claim-form"
                  disabled={isClaimExceeded}
                  className="w-full min-h-[44px] py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md"
                >
                  ذخیره مطالبه
                </button>
              </div>
            }
          >
            <form id="insurance-claim-form" onSubmit={handleSaveInsuranceClaim} className="space-y-3">
              {settlingClaimTrt && (
                <>
                  <WorkflowProgressionRail
                    workflowId="insurance"
                    compact
                    currentStepIndex={resolveInsuranceClaimStepIndex(claimNextStatus)}
                  />
                  <div className="rounded-2xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 p-3 space-y-1 text-xs font-bold tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">سهم کل بیمه</span>
                      <strong className="font-black text-cyan-700 dark:text-cyan-300">
                        {shortToman(shareLimit)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">مانده</span>
                      <strong className="font-black text-rose-600 dark:text-rose-400">
                        {shortToman(Math.max(0, shareLimit - claimPaidAmt - claimDeductionAmt))}
                      </strong>
                    </div>
                  </div>
                </>
              )}

              <ClinicalStepHeader
                step={1}
                title="وضعیت پرونده و کد لیست ارسال بیمه"
                hint="سند / معرفی‌نامه"
                tone="blue"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    وضعیت مطالبه <span className="text-rose-600">*</span>
                  </label>
                  <RadioSelectField
                    title="وضعیت مطالبه بیمه"
                    stackLevel={2}
                    value={claimNextStatus}
                    onChange={(val) =>
                      setClaimNextStatus(
                        val as NonNullable<Treatment['insuranceClaimStatus']>
                      )
                    }
                    options={[
                      { value: 'pending', label: 'در انتظار ارسال' },
                      { value: 'submitted', label: 'ارسال‌شده' },
                      { value: 'settled', label: 'تسویه‌شده' },
                      { value: 'rejected', label: 'ردشده' },
                    ]}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">کد لیست / سند</label>
                  <input
                    type="text"
                    value={claimBatchCode}
                    onChange={(e) => setClaimBatchCode(e.target.value)}
                    placeholder="کد..."
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <ClinicalStepHeader
                step={2}
                title="مبلغ واریزی، کسورات و تاریخ تسویه"
                hint="ثبت در صندوق"
                tone="emerald"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    مبلغ واریزی بیمه <span className="text-rose-600">*</span>
                  </label>
                  <TomanAmountInput
                    value={claimPaidAmt}
                    onChange={(v) => {
                      setClaimPaidAmt(v);
                      if (settlingClaimTrt) {
                        const share = settlingClaimTrt.insuranceShare || 0;
                        setClaimDeductionAmt(Math.max(0, share - v));
                      }
                    }}
                    inputClassName="rounded-2xl py-2.5 text-xs bg-white dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">کسورات بیمه</label>
                  <TomanAmountInput
                    value={claimDeductionAmt}
                    onChange={setClaimDeductionAmt}
                    inputClassName="rounded-2xl py-2.5 text-xs bg-white dark:bg-white/5"
                  />
                </div>
              </div>

              <JalaliDatePicker label="تاریخ واریز *" value={claimDateKey} onChange={setClaimDateKey} modal />

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={claimRecordReceipt}
                  onChange={(e) => setClaimRecordReceipt(e.target.checked)}
                  className="rounded accent-sky-600"
                />
                <span>ثبت خودکار واریزی در صندوق و درآمد</span>
              </label>
            </form>
          </GlassBottomSheet>
        );
      })()}

      {/* ==================== MODAL: WALLET DEPOSIT / REFUND ==================== */}
      <GlassBottomSheet
        open={walletActionMode !== null}
        onClose={() => setWalletActionMode(null)}
        confirmOnClose={Boolean(walletAmount > 0 || walletReason.trim())}
        title={walletActionMode === 'refund' ? 'استرداد وجه به بیمار' : 'شارژ بستانکاری بیمار'}
        accentHex={walletActionMode === 'refund' ? '#E11D48' : '#059669'}
        icon={<Wallet className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {(!walletPatientId || walletAmount <= 0 || !walletMethod) && (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  برای ثبت تکمیل کنید:{' '}
                  {[
                    !walletPatientId ? 'بیمار' : null,
                    walletAmount <= 0 ? 'مبلغ' : null,
                    !walletMethod ? 'روش پرداخت' : null,
                  ]
                    .filter(Boolean)
                    .join('، ')}
                </span>
              </div>
            )}
            <button
              type="submit"
              form="wallet-action-form"
              disabled={!walletPatientId || walletAmount <= 0 || !walletMethod}
              className={`w-full min-h-[44px] py-3 rounded-2xl text-white text-sm font-black shadow-md disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 ${
                walletActionMode === 'refund'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {walletActionMode === 'refund' ? 'ثبت استرداد و چاپ رسید' : 'ثبت بستانکاری'}
            </button>
          </div>
        }
      >
        <form id="wallet-action-form" onSubmit={handleSaveWalletAction} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              بیمار <span className="text-rose-600">*</span>
            </label>
            <RadioSelectField
              title="انتخاب بیمار"
              stackLevel={2}
              searchable
              searchPlaceholder="جستجوی نام بیمار..."
              placeholder="— انتخاب بیمار —"
              value={walletPatientId}
              onChange={setWalletPatientId}
              options={buildSmartPatientOptions(patients, {
                emptyLabel: '— انتخاب بیمار —',
              })}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          {selectedWalletPatientInfo && (
            <div className="rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 p-3 flex items-center justify-between gap-2 text-xs tabular-nums">
              <div>
                <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">بستانکاری فعلی</span>
                <strong className="font-black text-emerald-700 dark:text-emerald-400">
                  {shortToman(selectedWalletPatientInfo.info.creditBalance)}
                </strong>
              </div>
              <div className="text-left">
                <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">بدهی فعلی</span>
                <strong className="font-black text-rose-600 dark:text-rose-400">
                  {shortToman(selectedWalletPatientInfo.info.totalDebt)}
                </strong>
              </div>
            </div>
          )}

          {walletActionMode === 'refund' &&
            selectedWalletPatientInfo &&
            walletAmount > selectedWalletPatientInfo.info.creditBalance && (
              <div className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>مبلغ استرداد از مانده بستانکاری فعلی بیمار بیشتر است.</span>
              </div>
            )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  مبلغ (تومان) <span className="text-rose-600">*</span>
                </label>
                {walletActionMode === 'refund' &&
                  (selectedWalletPatientInfo?.info.creditBalance ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setWalletAmount(selectedWalletPatientInfo?.info.creditBalance ?? 0)
                      }
                      className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/40 hover:bg-emerald-200 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-black"
                    >
                      کل بستانکاری
                    </button>
                  )}
              </div>
              <TomanAmountInput
                value={walletAmount}
                onChange={setWalletAmount}
                inputClassName="rounded-2xl py-2.5 text-xs bg-white dark:bg-white/5"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                روش <span className="text-rose-600">*</span>
              </label>
              <RadioSelectField
                title="روش پرداخت"
                stackLevel={2}
                placeholder="— انتخاب روش —"
                value={walletMethod}
                onChange={(val) => setWalletMethod(val as 'pos' | 'transfer' | 'cash' | '')}
                options={[
                  { value: '', label: '— انتخاب روش —' },
                  { value: 'transfer', label: 'کارت‌به‌کارت' },
                  { value: 'pos', label: 'کارتخوان' },
                  { value: 'cash', label: 'نقدی' },
                ]}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <input
            type="text"
            value={walletReason}
            onChange={(e) => setWalletReason(e.target.value)}
            placeholder={walletActionMode === 'refund' ? 'علت استرداد...' : 'شرح بستانکاری...'}
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
          />
        </form>
      </GlassBottomSheet>

      {/* Staff Attendance Modal */}
      <GlassBottomSheet
        open={Boolean(attModalStaff)}
        onClose={() => setAttModalStaff(null)}
        confirmOnClose={Boolean(attModalStaff)}
        title="ثبت حضور و غیاب و اضافه‌کاری"
        subtitle={attModalStaff?.name}
        accentHex="#0284C7"
        icon={<Clock className="w-5 h-5" />}
      >
        {attModalStaff && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveStaffAttendanceLog({
                staffId: attModalStaff.id,
                staffName: attModalStaff.name,
                dateKey: attDateKey,
                clockIn: attClockIn,
                clockOut: attClockOut,
                lateMinutes: Math.max(0, attLateMinutes),
                overtimeMinutes: Math.max(0, attOvertimeMinutes),
                status: attStatus,
              });
              setAttModalStaff(null);
              onFeedback(`ساعت کاری ${attModalStaff.name} ثبت شد و در حقوق محاسبه گردید.`);
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">تاریخ</label>
                <JalaliDatePicker value={attDateKey} onChange={setAttDateKey} />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">وضعیت</label>
                <RadioSelectField
                  title="وضعیت حضور"
                  stackLevel={2}
                  value={attStatus}
                  onChange={(val) => setAttStatus(val as StaffAttendanceLog['status'])}
                  options={[
                    { value: 'present', label: 'حاضر' },
                    { value: 'late', label: 'با تأخیر' },
                    { value: 'leave', label: 'مرخصی' },
                    { value: 'absent', label: 'غیبت' },
                  ]}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 font-black text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">ساعت ورود</label>
                <PersianTimeSelect
                  value={attClockIn}
                  onChange={setAttClockIn}
                  startHour={6}
                  endHour={23}
                  stepMinutes={15}
                  allowEmpty
                  emptyLabel="—"
                  ariaLabel="ساعت ورود پرسنل"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 font-black text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">ساعت خروج</label>
                <PersianTimeSelect
                  value={attClockOut}
                  onChange={setAttClockOut}
                  startHour={6}
                  endHour={23}
                  stepMinutes={15}
                  allowEmpty
                  emptyLabel="—"
                  ariaLabel="ساعت خروج پرسنل"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 font-black text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">تأخیر (دقیقه)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={toPersianDigits(attLateMinutes)}
                  onChange={(e) => {
                    const parsed = Number(toEnglishDigits(e.target.value).replace(/\D/g, ''));
                    setAttLateMinutes(Math.min(600, Math.max(0, parsed || 0)));
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 font-black text-center text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">اضافه‌کاری (دقیقه)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={toPersianDigits(attOvertimeMinutes)}
                  onChange={(e) => {
                    const parsed = Number(toEnglishDigits(e.target.value).replace(/\D/g, ''));
                    setAttOvertimeMinutes(Math.min(600, Math.max(0, parsed || 0)));
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 font-black text-center text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black shadow-md"
            >
              ثبت حضور و به‌روزرسانی حقوق
            </button>
          </form>
        )}
      </GlassBottomSheet>

      {/* Accounts Payable Vendor Settlement Modal */}
      <GlassBottomSheet
        open={Boolean(apSettleTarget)}
        onClose={() => setApSettleTarget(null)}
        confirmOnClose={Boolean(apSettleAmount > 0)}
        title="تسویه حساب طرف‌حساب"
        subtitle={apSettleTarget?.vendorName}
        accentHex="#D97706"
        icon={<Building2 className="w-5 h-5" />}
      >
        {apSettleTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (apSettleAmount <= 0 || !apSettleMethod) return;
              const chosenAcc = bankAccounts.find((a) => a.id === apSettleBankAccountId);
              const dateUse = apSettleDateKey || today;
              await upsertFinancial({
                patientId: '',
                patientName: apSettleTarget.vendorName,
                vendorName: apSettleTarget.vendorName,
                doctorName: '',
                toothPalmer: '',
                kind: 'expense',
                subType: apSettleTarget.vendorType === 'lab' ? 'lab_payment' : 'standard',
                expenseCategory: apSettleTarget.vendorType === 'lab' ? 'lab' : 'materials',
                title: `تسویه حساب ${apSettleTarget.vendorName}`,
                amount: apSettleAmount,
                issueDateKey: dateUse,
                dueDateKey: dateUse,
                status: 'paid',
                paymentMethod: apSettleMethod,
                bankAccountId: apSettleMethod !== 'cash' && chosenAcc ? chosenAcc.id : undefined,
                bankAccountName: apSettleMethod !== 'cash' && chosenAcc ? chosenAcc.label : undefined,
                bankName: chosenAcc?.bankName || '',
                checkNumber: '',
                reminderDaysBefore: 0,
                notes: apSettleNotes.trim(),
              });
              setApSettleTarget(null);
              setApSettleMethod('');
              setApSettleBankAccountId('');
              triggerHaptic('success');
              onFeedback(
                `پرداخت به ${apSettleTarget.vendorName} در تاریخ ${formatJalaliDisplay(
                  dateUse
                )} ثبت و از بدهی کسر شد.`
              );
            }}
            className="space-y-3"
          >
            <WorkflowProgressionRail workflowId="lab_settlement" compact currentStepIndex={2} />
            <ClinicalStepHeader step={1} title="مبلغ، روش پرداخت و تاریخ" tone="pink" />

            {apSettleAmount > apSettleTarget.balanceDue && (
              <div className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>مبلغ واردشده از مانده بدهی فعلی این طرف‌حساب ({shortToman(apSettleTarget.balanceDue)}) بیشتر است.</span>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  مبلغ پرداختی (تومان) <span className="text-rose-600">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setApSettleAmount(Math.round(apSettleTarget.balanceDue / 2))
                    }
                    className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-[10px] font-black"
                  >
                    ۵۰٪ مانده
                  </button>
                  <button
                    type="button"
                    onClick={() => setApSettleAmount(apSettleTarget.balanceDue)}
                    className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/40 hover:bg-amber-200 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[10px] font-black"
                  >
                    کل مانده ({shortToman(apSettleTarget.balanceDue)})
                  </button>
                </div>
              </div>
              <TomanAmountInput
                value={apSettleAmount}
                onChange={setApSettleAmount}
                inputClassName="rounded-2xl py-2.5 text-xs bg-white dark:bg-white/5"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  روش پرداخت <span className="text-rose-600">*</span>
                </label>
                <RadioSelectField
                  title="روش پرداخت تسویه"
                  stackLevel={2}
                  placeholder="— انتخاب روش پرداخت —"
                  value={apSettleMethod}
                  onChange={(val) => setApSettleMethod(val as 'transfer' | 'pos' | 'cash' | '')}
                  options={[
                    { value: '', label: '— انتخاب روش پرداخت —' },
                    { value: 'transfer', label: 'کارت‌به‌کارت / پایا' },
                    { value: 'pos', label: 'کارتخوان / پوز مطب' },
                    { value: 'cash', label: 'نقدی از صندوق' },
                  ]}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  تاریخ پرداخت <span className="text-rose-600">*</span>
                </label>
                <JalaliDatePicker value={apSettleDateKey} onChange={setApSettleDateKey} />
              </div>
            </div>

            {bankAccounts.length > 0 && apSettleMethod !== 'cash' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  برداشت از حساب یا پوز مطب (اختیاری)
                </label>
                <RadioSelectField
                  title="انتخاب حساب / پوز پرداخت‌کننده"
                  stackLevel={2}
                  value={apSettleBankAccountId}
                  onChange={setApSettleBankAccountId}
                  options={[
                    { value: '', label: '— بدون کسر از حساب مشخص —' },
                    ...bankAccounts.map((acc) => ({
                      value: acc.id,
                      label: `${acc.label} (${acc.bankName})`,
                    })),
                  ]}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <input
              type="text"
              value={apSettleNotes}
              onChange={(e) => setApSettleNotes(e.target.value)}
              placeholder="شماره فاکتور، کد پیگیری یا یادداشت..."
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
            {(apSettleAmount <= 0 || !apSettleMethod) && (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  برای ثبت پرداخت تکمیل کنید:{' '}
                  {[
                    apSettleAmount <= 0 ? 'مبلغ' : null,
                    !apSettleMethod ? 'روش پرداخت' : null,
                  ]
                    .filter(Boolean)
                    .join('، ')}
                </span>
              </div>
            )}
            <button
              type="submit"
              disabled={apSettleAmount <= 0 || !apSettleMethod}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-xs font-black shadow-md"
            >
              ثبت پرداخت و کاهش مانده بدهکار
            </button>
          </form>
        )}
      </GlassBottomSheet>

      <AdminRecordEditSheet
        target={adminEditTarget}
        onClose={() => setAdminEditTarget(null)}
        onSaved={(msg) => onFeedback(msg)}
        stackLevel={1}
      />
    </>
  );
};
