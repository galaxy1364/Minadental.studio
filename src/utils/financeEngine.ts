import { normalizePersianTextPure } from '../domain/clinicRules';
import {
  ClinicBankAccount,
  ClinicExpenseCategory,
  FinanceAuditAction,
  FinancialItem,
  ImplantCase,
  LabOrder,
  Patient,
  SayadiCheckStatus,
  ServiceCatalogItem,
  StaffMember,
  Treatment,
} from '../types/clinic';
import {
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
  DoctorLabLedgerSummary,
  ImplantItemShareRow,
} from './implantShareCalc';
import { getInstallmentRemainingAmount } from './guaranteeValidation';
import { normalizeToothPalmerKey } from './implantDomain';
import { diffJalaliDays, formatPersianNumber, parseJalaliKey, toPersianDigits } from './jalali';

function safeNonNegMoney(raw: number | undefined | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const EXPENSE_CATEGORY_LABELS: Record<ClinicExpenseCategory, string> = {
  rent: 'اجاره و شارژ',
  materials: 'خرید مواد و انبار',
  payroll: 'حقوق پرسنل',
  lab: 'لابراتوار',
  utilities: 'قبوض و اینترنت',
  equipment: 'تعمیرات و تجهیزات',
  tax_insurance: 'مالیات و بیمه',
  other: 'سایر هزینه‌ها',
};

export const SAYADI_STATUS_LABELS: Record<SayadiCheckStatus, string> = {
  unregistered: 'ثبت‌نشده در صیاد',
  registered: 'ثبت در صیاد',
  confirmed: 'تأیید صیادی',
  deposited: 'واگذار به بانک',
  cleared: 'پاس‌شده',
  bounced: 'برگشتی / واخواست',
  replaced: 'جایگزین‌شده',
};

export const PAYMENT_METHOD_LABELS: Record<NonNullable<FinancialItem['paymentMethod']>, string> = {
  pos: 'کارتخوان',
  transfer: 'کارت‌به‌کارت',
  cash: 'نقدی',
  card: 'کارت بانکی',
};

export function isImplantCoveredByTreatment(
  im: ImplantCase,
  treatments: Treatment[]
): boolean {
  return treatments.some(
    (t) =>
      Boolean(im.patientId && t.patientId === im.patientId) &&
      t.toothPalmer === im.toothPalmer &&
      (String(t.title || '').includes('ایمپلنت') || String(t.serviceId || '').includes('imp'))
  );
}

export function getStandaloneActiveImplants(
  implants: ImplantCase[],
  treatments: Treatment[]
): ImplantCase[] {
  const byIdTooth = new Set<string>();
  for (const t of treatments) {
    if (String(t.title || '').includes('ایمپلنت') || String(t.serviceId || '').includes('imp')) {
      if (t.patientId) byIdTooth.add(`${t.patientId}::${t.toothPalmer}`);
    }
  }
  return implants.filter((im) => {
    if (im.stage === 'planned') return false;
    if (im.patientId && byIdTooth.has(`${im.patientId}::${im.toothPalmer}`)) return false;
    return true;
  });
}

export function collectLinkedImplantFinancialIds(implants: ImplantCase[]): Set<string> {
  const ids = new Set<string>();
  implants.forEach((im) => {
    (im.sessionPayments || []).forEach((sp) => {
      if (sp.linkedFinancialId) ids.add(sp.linkedFinancialId);
    });
  });
  return ids;
}

export function getImplantTotalFee(im: ImplantCase): number {
  const itemsFee = Array.isArray(im.surgeryItems)
    ? im.surgeryItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0)
    : 0;
  return Math.max(im.totalCost || 0, itemsFee);
}

export function getImplantTotalPaid(im: ImplantCase): number {
  const sessionsPaid = Array.isArray(im.sessionPayments)
    ? im.sessionPayments.reduce((s, sp) => s + Math.max(0, Number(sp.amount || 0)), 0)
    : 0;
  return Math.max(im.paidAmount || 0, sessionsPaid);
}

/**
 * Canonical Realized Cash Receipt Guard:
 * Strictly excludes non-cash ledger movements (credit_usage, shift_close, adjustment_credit,
 * adjustment_debit, refund) so clinic cash-in-hand can NEVER be inflated.
 */
export function isRealizedCashPayment(f: FinancialItem): boolean {
  return (
    f.kind === 'payment' &&
    f.status === 'paid' &&
    f.subType !== 'credit_usage' &&
    f.subType !== 'shift_close' &&
    f.subType !== 'adjustment_credit' &&
    f.subType !== 'adjustment_debit' &&
    f.subType !== 'refund' &&
    f.subType !== 'pos_transfer'
  );
}

/**
 * Canonical Realized Cleared Check Guard:
 * Strictly requires kind === 'check', status === 'paid', and excludes bounced/replaced Sayadi checks.
 * Collateral guarantee checks (`guarantee_check`) are NEVER counted as realized cash.
 */
export function isRealizedClearedCheck(f: FinancialItem): boolean {
  return (
    f.kind === 'check' &&
    f.status === 'paid' &&
    f.sayadiStatus !== 'bounced' &&
    f.sayadiStatus !== 'replaced'
  );
}

export interface ClinicCashflowSummary {
  treatmentCollected: number;
  implantSessionCollected: number;
  receiptCollected: number;
  clearedChecksCollected: number;
  totalCollected: number;
  todayCollected: number;
  totalLabCosts: number;
  ownerFixtureCosts: number;
  clinicManualExpenses: number;
  totalPayrollExpenses: number;
  totalRefunds: number;
  totalExpenses: number;
  netBalance: number;
  pendingChecksTotal: number;
  pendingInstallmentsTotal: number;
  pendingPromissoryTotal: number;
  pendingCashInstrumentsTotal: number;
  heldGuaranteesTotal: number;
  bouncedTotal: number;
  totalPatientDebt: number;
  totalInsuranceReceivable: number;
  totalInsuranceCollected: number;
  totalInsuranceDeductions: number;
}

export function computeClinicCashflowSummary(params: {
  treatments: Treatment[];
  implants: ImplantCase[];
  labOrders: LabOrder[];
  financials: FinancialItem[];
  staff: StaffMember[];
  todayKey: string;
}): ClinicCashflowSummary {
  const { treatments, implants, labOrders, financials, staff, todayKey } = params;

  const activeTreatments = treatments.filter((t) => t.status !== 'planned');
  const standaloneImplants = getStandaloneActiveImplants(implants, treatments);
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(standaloneImplants);

  // 1. Collected cash (strictly deduplicated against linkedImplantFinIds & credit_usage)
  const treatmentCollected = activeTreatments.reduce(
    (s, t) => s + Math.max(0, t.paidAmount || 0),
    0
  );
  const implantSessionCollected = standaloneImplants.reduce(
    (s, im) => s + getImplantTotalPaid(im),
    0
  );
  const receiptCollected = financials
    .filter((f) => isRealizedCashPayment(f) && !linkedImplantFinIds.has(f.id))
    .reduce((s, f) => s + Math.max(0, Math.round(f.amount || 0)), 0);
  const clearedChecksCollected = financials
    .filter((f) => isRealizedClearedCheck(f) && !linkedImplantFinIds.has(f.id))
    .reduce((s, f) => s + Math.max(0, Math.round(f.amount || 0)), 0);

  const totalCollected =
    treatmentCollected +
    implantSessionCollected +
    receiptCollected +
    clearedChecksCollected;

  // 2. Today collected cash (strictly deduplicated)
  const todayTrtCollected = activeTreatments
    .filter((t) => t.dateKey === todayKey)
    .reduce((s, t) => s + Math.max(0, t.paidAmount || 0), 0);

  const todayImplantCollected = standaloneImplants.reduce((s, im) => {
    const sessions = im.sessionPayments || [];
    if (sessions.length > 0) {
      return (
        s +
        sessions
          .filter((sp) => sp.dateKey === todayKey)
          .reduce((acc, sp) => acc + Math.max(0, Number(sp.amount || 0)), 0)
      );
    }
    return s + (im.surgeryDateKey === todayKey ? Math.max(0, im.paidAmount || 0) : 0);
  }, 0);

  const todayReceiptCollected = financials
    .filter(
      (f) =>
        isRealizedCashPayment(f) &&
        !linkedImplantFinIds.has(f.id) &&
        (f.dueDateKey === todayKey || f.issueDateKey === todayKey)
    )
    .reduce((s, f) => s + Math.max(0, Math.round(f.amount || 0)), 0);

  const todayClearedCheckCollected = financials
    .filter(
      (f) =>
        isRealizedClearedCheck(f) &&
        !linkedImplantFinIds.has(f.id) &&
        (f.spentDateKey || f.dueDateKey) === todayKey
    )
    .reduce((s, f) => s + Math.max(0, Math.round(f.amount || 0)), 0);

  const todayRefunds = financials
    .filter(
      (f) =>
        f.subType === 'refund' &&
        f.status === 'paid' &&
        (f.dueDateKey === todayKey || f.issueDateKey === todayKey)
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const todayCollected = Math.max(
    0,
    todayTrtCollected +
      todayImplantCollected +
      todayReceiptCollected +
      todayClearedCheckCollected -
      todayRefunds
  );

  // 3. Expenses (excluding shift_close metadata and separating refunds)
  const totalRefunds = financials
    .filter((f) => f.subType === 'refund' && f.status === 'paid')
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const realExpenses = financials.filter(
    (f) =>
      f.kind === 'expense' &&
      f.subType !== 'shift_close' &&
      f.subType !== 'refund' &&
      f.subType !== 'pos_transfer' &&
      f.status !== 'returned'
  );
  const expenseFinIds = new Set(realExpenses.map((f) => f.id));

  const totalPayrollExpenses = realExpenses
    .filter((f) => f.subType === 'payroll' || f.expenseCategory === 'payroll')
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const clinicManualExpenses = realExpenses.reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  // Indexed lab orders lookup O(L)
  const legacyCosts = new Map<string, number[]>();
  const labOrderTrtIds = new Set<string>();
  const labOrderCostsByPatTooth = new Map<string, number[]>();
  for (const l of labOrders) {
    if (l.linkedTreatmentId) labOrderTrtIds.add(`${l.patientId}::${l.linkedTreatmentId}`);
    const key = `${l.patientId}::${l.toothPalmer}`;
    if (!l.linkedTreatmentId) {
      const values = legacyCosts.get(key) ?? [];
      values.push(l.cost || 0);
      legacyCosts.set(key, values);
    }
    let costs = labOrderCostsByPatTooth.get(key);
    if (!costs) {
      costs = [];
      labOrderCostsByPatTooth.set(key, costs);
    }
    costs.push(l.cost || 0);
  }

  // Lab orders not already booked as an expense record in financials
  const unbookedLabOrdersCost = labOrders
    .filter((l) => !l.linkedFinancialId || !expenseFinIds.has(l.linkedFinancialId))
    .reduce((s, l) => s + Math.max(0, l.cost || 0), 0);

  // Treatment labCost not already represented in labOrders
  let extraTreatmentLabCost = 0;
  for (const t of activeTreatments) {
    if ((t.labCost || 0) <= 0) continue;
    if (labOrderTrtIds.has(`${t.patientId}::${t.id}`)) continue;
    const patCosts = legacyCosts.get(`${t.patientId}::${t.toothPalmer}`);
    const matched = patCosts?.some((c) => Math.abs(c - (t.labCost || 0)) < 1000);
    if (!matched) {
      extraTreatmentLabCost += Math.max(0, t.labCost || 0);
    }
  }

  // Single pass over performed implants for both lab deduplication and owner fixture costs
  let extraImplantLabCost = 0;
  let ownerFixtureCosts = 0;
  for (const im of implants) {
    if (im.stage === 'planned') continue;
    const econ = computeImplantCaseEconomics(im, staff);
    const patCosts = labOrderCostsByPatTooth.get(`${im.patientId}::${im.toothPalmer}`);
    for (const r of econ.itemRows) {
      if (!r.isPerformed) continue;
      ownerFixtureCosts += r.fixtureOwnerCost;
      if (r.labCost > 0) {
        const inLabOrders = patCosts?.some((c) => Math.abs(c - r.labCost) < 1000);
        if (!inLabOrders) extraImplantLabCost += r.labCost;
      }
    }
  }

  const totalLabCosts =
    unbookedLabOrdersCost + extraTreatmentLabCost + extraImplantLabCost;

  const totalExpenses = totalLabCosts + ownerFixtureCosts + clinicManualExpenses + totalRefunds;
  const netBalance = totalCollected - totalExpenses;

  // 4. Open Instruments (strictly separating collateral guarantee checks from cash receivables)
  const pendingChecksTotal = financials
    .filter(
      (f) =>
        f.kind === 'check' &&
        f.sayadiStatus !== 'replaced' &&
        (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);
  const pendingInstallmentsTotal = financials
    .filter(
      (f) =>
        f.kind === 'installment' &&
        f.sayadiStatus !== 'replaced' &&
        (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + getInstallmentRemainingAmount(f), 0);
  const pendingPromissoryTotal = financials
    .filter(
      (f) =>
        f.kind === 'promissory_note' && (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);
  const pendingCashInstrumentsTotal =
    pendingChecksTotal + pendingInstallmentsTotal + pendingPromissoryTotal;

  const heldGuaranteesTotal = financials
    .filter(
      (f) => f.kind === 'guarantee_check' && f.status === 'pending' && f.sayadiStatus !== 'replaced'
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const bouncedTotal = financials
    .filter((f) => f.status === 'bounced' && f.sayadiStatus !== 'replaced')
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  // 5. Insurance receivables & deductions
  const insuredTreatments = activeTreatments.filter((t) => (t.insuranceShare || 0) > 0);
  const totalInsuranceCollected = insuredTreatments.reduce(
    (s, t) =>
      s +
      (t.insuranceClaimStatus === 'settled'
        ? Math.max(0, t.insurancePaidAmount ?? Math.max(0, (t.insuranceShare || 0) - (t.insuranceDeduction || 0)))
        : Math.max(0, t.insurancePaidAmount || 0)),
    0
  );
  const totalInsuranceDeductions = insuredTreatments.reduce(
    (s, t) => s + Math.max(0, t.insuranceDeduction || 0),
    0
  );
  const totalInsuranceReceivable = insuredTreatments
    .filter((t) => t.insuranceClaimStatus !== 'settled' && t.insuranceClaimStatus !== 'rejected')
    .reduce(
      (s, t) =>
        s +
        Math.max(
          0,
          (t.insuranceShare || 0) - (t.insurancePaidAmount || 0) - (t.insuranceDeduction || 0)
        ),
      0
    );

  // 6. Total active patient debt (strictly per-patient so Patient A credit never cancels Patient B debt,
  // insurance_settlement never reduces patient co-pay debt, and bounced/pending non-guarantee instruments are honored)
  const patAccMap = new Map<string, { charges: number; paid: number; finDebt: number }>();
  const touchPat = (pid?: string, pname?: string) => {
    const key = pid || (pname || '').trim() || '__unknown__';
    let acc = patAccMap.get(key);
    if (!acc) {
      acc = { charges: 0, paid: 0, finDebt: 0 };
      patAccMap.set(key, acc);
    }
    return acc;
  };
  for (const t of activeTreatments) {
    const gross = Math.max(0, t.finalPrice || 0);
    const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
    const acc = touchPat(t.patientId, t.patientName);
    acc.charges += Math.max(0, gross - ins);
    acc.paid += Math.max(0, t.paidAmount || 0);
  }
  for (const im of standaloneImplants) {
    const acc = touchPat(im.patientId, im.patientName);
    acc.charges += getImplantTotalFee(im);
    acc.paid += getImplantTotalPaid(im);
  }
  for (const f of financials) {
    const acc = touchPat(f.patientId, f.patientName);
    if (f.subType === 'adjustment_debit' && f.status === 'paid') {
      acc.charges += Math.max(0, Math.round(f.amount || 0));
    } else if (f.subType === 'adjustment_credit' && f.status === 'paid') {
      acc.paid += Math.max(0, Math.round(f.amount || 0));
    } else if (
      isRealizedCashPayment(f) &&
      f.subType !== 'insurance_settlement' &&
      !linkedImplantFinIds.has(f.id)
    ) {
      acc.paid += Math.max(0, Math.round(f.amount || 0));
    } else if (isRealizedClearedCheck(f) && !linkedImplantFinIds.has(f.id)) {
      acc.paid += Math.max(0, Math.round(f.amount || 0));
    } else if (f.subType === 'refund' && f.status === 'paid') {
      acc.paid -= Math.max(0, Math.round(f.amount || 0));
    } else if (
      f.kind !== 'expense' &&
      f.kind !== 'payment' &&
      f.sayadiStatus !== 'replaced' &&
      (f.status === 'pending' || f.status === 'bounced') &&
      (f.kind !== 'guarantee_check' || f.status === 'bounced')
    ) {
      acc.finDebt +=
        f.kind === 'installment'
          ? getInstallmentRemainingAmount(f)
          : Math.max(0, Math.round(f.amount || 0));
    }
  }
  let totalPatientDebt = 0;
  patAccMap.forEach((acc) => {
    const netPatPaid = Math.max(0, acc.paid);
    const trtDebt = Math.max(0, acc.charges - netPatPaid);
    totalPatientDebt += Math.max(trtDebt, acc.finDebt);
  });

  return {
    treatmentCollected,
    implantSessionCollected,
    receiptCollected,
    clearedChecksCollected,
    totalCollected,
    todayCollected,
    totalLabCosts,
    ownerFixtureCosts,
    clinicManualExpenses,
    totalPayrollExpenses,
    totalRefunds,
    totalExpenses,
    netBalance,
    pendingChecksTotal,
    pendingInstallmentsTotal,
    pendingPromissoryTotal,
    pendingCashInstrumentsTotal,
    heldGuaranteesTotal,
    bouncedTotal,
    totalPatientDebt,
    totalInsuranceReceivable,
    totalInsuranceCollected,
    totalInsuranceDeductions,
  };
}

export interface WeeklyBarPoint {
  label: string;
  amount: number;
  pct: number;
}

export function computeRealMonthlyWeeklyStats(params: {
  treatments: Treatment[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  jy: number;
  jm: number;
}): { monthTotal: number; bars: WeeklyBarPoint[] } {
  const { treatments, implants, financials, jy, jm } = params;
  const weeks = [0, 0, 0, 0];
  let monthTotal = 0;

  const addIfInMonth = (dateKey: string | undefined, amount: number) => {
    if (!dateKey || amount <= 0) return;
    const p = parseJalaliKey(dateKey);
    if (p.jy === jy && p.jm === jm) {
      const wIdx = Math.min(3, Math.max(0, Math.floor((p.jd - 1) / 7)));
      weeks[wIdx] += amount;
      monthTotal += amount;
    }
  };

  const standaloneImplants = getStandaloneActiveImplants(implants, treatments);
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(standaloneImplants);

  treatments.forEach((t) => {
    if (t.status === 'planned') return;
    addIfInMonth(t.dateKey, Math.max(0, t.paidAmount || 0));
  });

  standaloneImplants.forEach((im) => {
    const sessions = im.sessionPayments || [];
    if (sessions.length > 0) {
      sessions.forEach((sp) => addIfInMonth(sp.dateKey, Math.max(0, sp.amount || 0)));
    } else if ((im.paidAmount || 0) > 0) {
      addIfInMonth(im.surgeryDateKey, Math.max(0, im.paidAmount || 0));
    }
  });

  const subtractIfInMonth = (dateKey: string | undefined, amount: number) => {
    if (!dateKey || amount <= 0) return;
    const p = parseJalaliKey(dateKey);
    if (p.jy === jy && p.jm === jm) {
      const wIdx = Math.min(3, Math.max(0, Math.floor((p.jd - 1) / 7)));
      weeks[wIdx] = Math.max(0, weeks[wIdx] - amount);
      monthTotal = Math.max(0, monthTotal - amount);
    }
  };

  financials.forEach((f) => {
    if (linkedImplantFinIds.has(f.id)) return;
    if (isRealizedCashPayment(f)) {
      addIfInMonth(f.dueDateKey || f.issueDateKey, Math.max(0, Math.round(f.amount || 0)));
    } else if (isRealizedClearedCheck(f)) {
      addIfInMonth(f.spentDateKey || f.dueDateKey, Math.max(0, Math.round(f.amount || 0)));
    } else if (f.subType === 'refund' && f.status === 'paid') {
      subtractIfInMonth(f.dueDateKey || f.issueDateKey, Math.max(0, Math.round(f.amount || 0)));
    }
  });

  const maxVal = Math.max(1, ...weeks);
  return {
    monthTotal,
    bars: [
      {
        label: 'هفته ۱',
        amount: weeks[0],
        pct: weeks[0] > 0 ? Math.max(16, Math.round((weeks[0] / maxVal) * 100)) : 8,
      },
      {
        label: 'هفته ۲',
        amount: weeks[1],
        pct: weeks[1] > 0 ? Math.max(16, Math.round((weeks[1] / maxVal) * 100)) : 8,
      },
      {
        label: 'هفته ۳',
        amount: weeks[2],
        pct: weeks[2] > 0 ? Math.max(16, Math.round((weeks[2] / maxVal) * 100)) : 8,
      },
      {
        label: 'هفته ۴',
        amount: weeks[3],
        pct: weeks[3] > 0 ? Math.max(16, Math.round((weeks[3] / maxVal) * 100)) : 8,
      },
    ],
  };
}

export interface DoctorImplantStageEntry {
  caseId: string;
  patientName: string;
  toothPalmer: string;
  brand: string;
  row: ImplantItemShareRow;
  /** سهم اختصاصی همین پزشک در صورت چندپزشکی بودن ردیف */
  allocatedDoctorShare?: number;
  allocatedFormulaLabel?: string;
  allocatedRoleLabel?: string;
  isPrimaryAllocation?: boolean;
}

export interface DoctorShareReportRow {
  doc: StaffMember;
  count: number;
  completedCount: number;
  inProgressCount: number;
  gross: number;
  pendingGross: number;
  patientDebtToClinicOnDocWorks: number;
  lab: number;
  materials: number;
  other: number;
  discount: number;
  net: number;
  doctorShare: number;
  doctorPaidOut: number;
  remainingPayableToDoctor: number;
  implantGross: number;
  implantDoctorShare: number;
  ownerFixtureCostBorne: number;
  ownerShareFromAssociateImplants: number;
  docImplantItems: DoctorImplantStageEntry[];
  docCompletedTreatments: Treatment[];
  docPayouts: FinancialItem[];
  calculationFormula: string;
  docLabRow?: DoctorLabLedgerSummary;
}

export function isDoctorPayoutExpense(f: FinancialItem, docName: string): boolean {
  if (f.kind !== 'expense' || f.status === 'returned') return false;
  const normDoc = normalizePersianTextPure(docName);
  if (!normDoc) return false;
  const normFinDoc = normalizePersianTextPure(f.doctorName);
  const normTitle = normalizePersianTextPure(f.title);
  const docMatch = (Boolean(normFinDoc) && normFinDoc === normDoc) || normTitle.includes(normDoc);
  if (!docMatch) return false;
  return (
    f.subType === 'doctor_payout' ||
    normTitle.includes('تسویه پزشک') ||
    normTitle.includes('پرداخت سهم پزشک') ||
    normTitle.includes('حق الزحمه پزشک')
  );
}

/**
 * Matches a doctor payout (or monthly payroll expense) to a Jalali month:
 * Prefers explicit `payrollMonthKey` (e.g. "1405-09") so paying a doctor in early next month
 * for last month's work settles last month accurately.
 */
export function isPayoutInJalaliMonth(
  f: FinancialItem,
  perfYear: number,
  perfMonth: number
): boolean {
  const targetKey = `${perfYear}-${String(perfMonth).padStart(2, '0')}`;
  if (f.payrollMonthKey && /^\d{4}-\d{2}$/.test(f.payrollMonthKey.trim())) {
    return f.payrollMonthKey.trim() === targetKey;
  }
  const dk = f.dueDateKey || f.issueDateKey;
  if (!dk) return false;
  const p = parseJalaliKey(dk);
  return p.jy === perfYear && p.jm === perfMonth;
}

export function buildDoctorShareFormulaText(params: {
  shareModel: StaffMember['shareModel'];
  sharePercent?: number;
  fixedSurgeryFee?: number;
  trtGross: number;
  trtLab: number;
  materials: number;
  other: number;
  trtNet: number;
  completedTrtCount: number;
  trtDoctorShare: number;
  implantDoctorShare?: number;
  ownerShareFromAssociateImplants?: number;
}): string {
  const {
    shareModel,
    sharePercent = 0,
    fixedSurgeryFee = 0,
    trtGross,
    trtLab,
    materials,
    other,
    trtNet,
    completedTrtCount,
    trtDoctorShare,
    implantDoctorShare = 0,
    ownerShareFromAssociateImplants = 0,
  } = params;
  const fmt = (n: number) => formatPersianNumber(Math.round(Math.max(0, n)));
  const parts: string[] = [];

  if (trtGross > 0 || completedTrtCount > 0) {
    const deducts: string[] = [];
    if (trtLab > 0) deducts.push(`لابراتوار ${fmt(trtLab)}`);
    if (materials > 0) deducts.push(`مواد ${fmt(materials)}`);
    if (other > 0) deducts.push(`سایر ${fmt(other)}`);
    const baseExpr =
      deducts.length > 0
        ? `(${fmt(trtGross)} − ${deducts.join(' − ')}) = ${fmt(trtNet)}`
        : `${fmt(trtGross)}`;

    if (shareModel === 'net_half') {
      parts.push(`درمان‌ها: [${baseExpr}] ÷ ۲ = ${fmt(trtDoctorShare)} ت`);
    } else if (shareModel === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(sharePercent) || 0));
      parts.push(`درمان‌ها: [${baseExpr}] × ${toPersianDigits(pct)}٪ = ${fmt(trtDoctorShare)} ت`);
    } else if (shareModel === 'fixed') {
      const safeFixed = Math.max(0, Math.round(Number(fixedSurgeryFee) || 0));
      parts.push(
        `درمان‌ها: ${toPersianDigits(completedTrtCount)} کار × ${fmt(safeFixed)} = ${fmt(trtDoctorShare)} ت`
      );
    } else {
      parts.push(`درمان‌ها (سهم کامل مدیر): ${baseExpr} = ${fmt(trtDoctorShare)} ت`);
    }
  }

  if (implantDoctorShare > 0) {
    parts.push(`سهم مراحل ایمپلنت انجام‌شده: ${fmt(implantDoctorShare)} ت`);
  }
  if (ownerShareFromAssociateImplants > 0) {
    parts.push(`سهم مطب از ایمپلنت همکاران: ${fmt(ownerShareFromAssociateImplants)} ت`);
  }

  return parts.length > 0 ? parts.join(' + ') : 'بدون کار انجام‌شده در این بازه';
}

/**
 * Exact Performed-Work-Only Doctor Share Report:
 * - Strictly based on completed treatments (`status === 'completed'`) & performed implant stages (`done === true`).
 * - 100% independent of patient debt, checks, installments, or clinic collection status.
 * - ONLY fixture purchase cost (`fixture_surgery.materialOwnerCost`) is borne by the clinic owner (Dr. Mehdi Amiri)
 *   and is deducted ONCE (never double-deducted for the owner and NEVER deducted from associate doctors' share base).
 * - Treatment lab costs and implant prosthetic lab costs are strictly deduplicated.
 */
export function computeDoctorSharesReport(params: {
  staff: StaffMember[];
  treatments: Treatment[];
  implants: ImplantCase[];
  labOrders: LabOrder[];
  financials: FinancialItem[];
  scope: 'month' | 'all';
  perfYear: number;
  perfMonth: number;
}): DoctorShareReportRow[] {
  const { staff, treatments, implants, labOrders, financials, scope, perfYear, perfMonth } =
    params;

  const inPeriod = (dateKey?: string): boolean => {
    if (scope === 'all') return true;
    if (!dateKey) return false;
    const p = parseJalaliKey(dateKey);
    return p.jy === perfYear && p.jm === perfMonth;
  };

  const docs = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const periodLabOrders = labOrders.filter((l) => inPeriod(l.sendDateKey || l.dueDateKey));
  const periodTreatmentsAll = treatments.filter((t) => inPeriod(t.dateKey));
  const perDoctorLabLedger = computePerDoctorLabLedger(
    periodLabOrders,
    implants,
    periodTreatmentsAll,
    staff
  );
  const labRowByDocName = new Map<string, DoctorLabLedgerSummary>();
  perDoctorLabLedger.forEach((r) => {
    const key = normalizePersianTextPure(r.doctorName);
    if (key) labRowByDocName.set(key, r);
  });

  // Pre-group treatments by doctor ID and normalized doctor name in O(T)
  const nameCount = new Map<string, number>();
  for (const d of docs) {
    const key = normalizePersianTextPure(d.name);
    if (key) nameCount.set(key, (nameCount.get(key) ?? 0) + 1);
  }
  const trtsByDocId = new Map<string, Treatment[]>();
  const trtsByDocName = new Map<string, Treatment[]>();
  for (const t of periodTreatmentsAll) {
    if (t.doctorId) {
      let arr = trtsByDocId.get(t.doctorId);
      if (!arr) {
        arr = [];
        trtsByDocId.set(t.doctorId, arr);
      }
      arr.push(t);
    }
    const dn = normalizePersianTextPure(t.doctorName);
    if (!t.doctorId && dn && nameCount.get(dn) === 1) {
      let arr = trtsByDocName.get(dn);
      if (!arr) {
        arr = [];
        trtsByDocName.set(dn, arr);
      }
      arr.push(t);
    }
  }

  // Pre-index implants for quick lab-order deduplication O(I) with normalized Palmer tooth keys
  const implantKeysAll = new Set<string>();
  const implantItemPatToothCosts = new Map<string, number[]>();
  const allImplantEconomics = implants.map((im) => {
    const toothKey = normalizeToothPalmerKey(im.toothPalmer);
    if (im.patientId && toothKey) {
      const k = `${im.patientId}::${toothKey}`;
      implantKeysAll.add(k);
      let arr = implantItemPatToothCosts.get(k);
      if (!arr) {
        arr = [];
        implantItemPatToothCosts.set(k, arr);
      }
      (im.surgeryItems || []).forEach((it) => arr!.push(safeNonNegMoney(it.labCost)));
    }
    return {
      im,
      econ: computeImplantCaseEconomics(im, staff),
    };
  });

  // Pre-bucket implant stage entries by normalized doctor name and compute owner aggregate fixture/remainder stats once O(I * items)
  const implantItemsByDoc = new Map<string, DoctorImplantStageEntry[]>();
  let totalPeriodOwnerFixtureCostBorne = 0;
  let totalClinicUnallocatedRemainder = 0;

  for (const { im, econ } of allImplantEconomics) {
    for (const r of econ.itemRows) {
      const itemDk = r.dateKey || im.surgeryDateKey;
      if (!inPeriod(itemDk)) continue;
      if (r.isPerformed) {
        totalPeriodOwnerFixtureCostBorne += safeNonNegMoney(r.fixtureOwnerCost);
        totalClinicUnallocatedRemainder += safeNonNegMoney(r.clinicUnallocatedRemainderAfterFixture);
      }
      const shares = r.doctorShares;
      for (const ds of shares) {
        const dName = normalizePersianTextPure(ds.doctorName);
        if (!dName) continue;
        let arr = implantItemsByDoc.get(dName);
        if (!arr) {
          arr = [];
          implantItemsByDoc.set(dName, arr);
        }
        arr.push({
          caseId: im.id,
          patientName: im.patientName,
          toothPalmer: im.toothPalmer,
          brand: im.brand,
          row: r,
          allocatedDoctorShare: ds.doctorShare,
          allocatedFormulaLabel: ds.formulaLabel,
          allocatedRoleLabel: ds.roleLabel,
          isPrimaryAllocation: ds.isLead,
        });
      }
    }
  }

  // Pre-index period lab orders by normalized doctor name
  const labOrdersByDocName = new Map<string, LabOrder[]>();
  for (const l of periodLabOrders) {
    const dn = normalizePersianTextPure(l.doctorName);
    if (!dn) continue;
    let arr = labOrdersByDocName.get(dn);
    if (!arr) {
      arr = [];
      labOrdersByDocName.set(dn, arr);
    }
    arr.push(l);
  }

  // Pre-sum payouts by period once (prefers payrollMonthKey over payout dateKey)
  const periodPayouts: FinancialItem[] = [];
  for (const f of financials) {
    if (
      f.kind === 'expense' &&
      (scope === 'all' ? true : isPayoutInJalaliMonth(f, perfYear, perfMonth))
    ) {
      periodPayouts.push(f);
    }
  }

  const explicitOwnerDocs = docs.filter((d) => d.shareModel === 'owner_full');
  const equityOwnerDocs =
    explicitOwnerDocs.length > 0
      ? explicitOwnerDocs
      : docs.filter(
          (d) =>
            d.role === 'admin' &&
            d.shareModel !== 'net_half' &&
            d.shareModel !== 'percent' &&
            d.shareModel !== 'fixed'
        );

  return docs.map((doc) => {
    const docNameTrim = doc.name.trim();
    const docNameNorm = normalizePersianTextPure(docNameTrim);
    const ownerIdx = equityOwnerDocs.findIndex((d) => d.id === doc.id);
    const isOwnerDoc = ownerIdx >= 0;
    const ownerCount = equityOwnerDocs.length;

    const byIdList = trtsByDocId.get(doc.id) ?? [];
    const byNameList = trtsByDocName.get(docNameNorm) ?? [];
    let docTrts: Treatment[];
    if (byIdList.length === 0) {
      docTrts = byNameList;
    } else if (byNameList.length === 0) {
      docTrts = byIdList;
    } else {
      const seen = new Set<string>();
      docTrts = [];
      for (const t of byIdList) {
        seen.add(t.id);
        docTrts.push(t);
      }
      for (const t of byNameList) {
        if (!seen.has(t.id)) docTrts.push(t);
      }
    }

    const completedTrts = docTrts.filter((t) => t.status === 'completed');
    const inProgressTrts = docTrts.filter((t) => t.status !== 'completed');

    const completedTrtIds = new Set<string>();
    const completedTrtLabPatTooth = new Set<string>();
    let trtGross = 0;
    let trtLabDirect = 0;
    let materials = 0;
    let other = 0;
    let discount = 0;
    let patientDebtToClinicOnDocWorks = 0;

    for (const t of completedTrts) {
      completedTrtIds.add(t.id);
      const tToothKey = normalizeToothPalmerKey(t.toothPalmer);
      if (safeNonNegMoney(t.labCost) > 0 && t.patientId && tToothKey) {
        completedTrtLabPatTooth.add(`${t.patientId}::${tToothKey}`);
      }
      const fp = safeNonNegMoney(t.finalPrice);
      trtGross += fp;
      trtLabDirect += safeNonNegMoney(t.labCost);
      materials += safeNonNegMoney(t.materialCost);
      other += safeNonNegMoney(t.otherCost);
      discount += safeNonNegMoney(t.discount);
      const ins = Math.min(fp, safeNonNegMoney(t.insuranceShare));
      patientDebtToClinicOnDocWorks += Math.max(0, Math.max(0, fp - ins) - safeNonNegMoney(t.paidAmount));
    }

    const inProgressGross = inProgressTrts.reduce(
      (s, t) => s + safeNonNegMoney(t.finalPrice),
      0
    );

    const docLabRow = labRowByDocName.get(docNameNorm);
    const docPeriodLabs = labOrdersByDocName.get(docNameNorm) ?? [];
    let extraNonImplantLabOrders = 0;
    for (const l of docPeriodLabs) {
      if (l.linkedTreatmentId && completedTrtIds.has(l.linkedTreatmentId)) continue;
      const lToothKey = normalizeToothPalmerKey(l.toothPalmer);
      if (l.patientId && lToothKey && completedTrtLabPatTooth.has(`${l.patientId}::${lToothKey}`)) {
        continue;
      }
      const impKey = `${l.patientId}::${lToothKey}`;
      if (l.patientId && lToothKey && implantKeysAll.has(impKey)) {
        if (normalizePersianTextPure(l.workType).includes('ایمپلنت')) continue;
        const costs = implantItemPatToothCosts.get(impKey);
        if (costs?.some((c) => Math.abs(c - safeNonNegMoney(l.cost)) < 1000)) continue;
      }
      extraNonImplantLabOrders += safeNonNegMoney(l.cost);
    }

    const trtLabTotal = Math.round(trtLabDirect + extraNonImplantLabOrders);
    const trtNet = Math.max(0, Math.round(trtGross - trtLabTotal - materials - other));

    let trtDoctorShare = 0;
    if (doc.shareModel === 'owner_full' || (isOwnerDoc && !doc.shareModel)) {
      trtDoctorShare = trtNet;
    } else if (doc.shareModel === 'net_half') {
      trtDoctorShare = Math.round(trtNet / 2);
    } else if (doc.shareModel === 'fixed') {
      const safeFixed = Math.round(safeNonNegMoney(doc.fixedSurgeryFee));
      trtDoctorShare = Math.round(completedTrts.length * safeFixed);
    } else if (doc.shareModel === 'percent') {
      const safePct = Math.min(100, safeNonNegMoney(doc.sharePercent));
      trtDoctorShare = Math.round((trtNet * safePct) / 100);
    }

    const docImplantItems = implantItemsByDoc.get(docNameNorm) ?? [];
    let performedCount = 0;
    let pendingCount = 0;
    let implantGross = 0;
    let pendingImplantGross = 0;
    let implantLab = 0;
    let implantDoctorShare = 0;
    let ownerOwnFixtureCost = 0;

    for (const x of docImplantItems) {
      const isPrimary = x.isPrimaryAllocation !== false;
      const entryShare =
        typeof x.allocatedDoctorShare === 'number'
          ? safeNonNegMoney(x.allocatedDoctorShare)
          : safeNonNegMoney(x.row.doctorShare);
      if (x.row.isPerformed) {
        performedCount += 1;
        if (isPrimary) {
          implantGross += safeNonNegMoney(x.row.patientFee);
          implantLab += safeNonNegMoney(x.row.labCost);
          if (isOwnerDoc) ownerOwnFixtureCost += safeNonNegMoney(x.row.fixtureOwnerCost);
        }
        implantDoctorShare += entryShare;
      } else {
        pendingCount += 1;
        if (isPrimary) {
          pendingImplantGross += safeNonNegMoney(x.row.patientFee);
        }
      }
    }

    const splitOwnerAmount = (totalAmount: number): number => {
      if (!isOwnerDoc || ownerCount <= 0 || totalAmount <= 0) return 0;
      const base = Math.floor(totalAmount / ownerCount);
      const rem = totalAmount - base * ownerCount;
      return base + (ownerIdx < rem ? 1 : 0);
    };

    const ownerFixtureCostBorne = splitOwnerAmount(totalPeriodOwnerFixtureCostBorne);
    const ownerShareFromAssociateImplants = splitOwnerAmount(totalClinicUnallocatedRemainder);

    const completedCount = completedTrts.length + performedCount;
    const inProgressCount = inProgressTrts.length + pendingCount;

    const totalLabForDoctor = trtLabTotal + implantLab;
    const gross = trtGross + implantGross;
    const pendingGross = inProgressGross + pendingImplantGross;

    const net = Math.max(
      0,
      gross - totalLabForDoctor - materials - other - ownerOwnFixtureCost
    );

    const doctorShare = Math.max(
      0,
      Math.round(trtDoctorShare + implantDoctorShare + ownerShareFromAssociateImplants)
    );

    let doctorPaidOut = 0;
    const docPayouts: FinancialItem[] = [];
    for (const f of periodPayouts) {
      if (isDoctorPayoutExpense(f, docNameTrim)) {
        doctorPaidOut += safeNonNegMoney(f.amount);
        docPayouts.push(f);
      }
    }
    docPayouts.sort((a, b) =>
      (a.dueDateKey || a.issueDateKey || '').localeCompare(b.dueDateKey || b.issueDateKey || '')
    );

    const sortedCompletedTrts = [...completedTrts].sort((a, b) =>
      (a.dateKey || '').localeCompare(b.dateKey || '')
    );

    const calculationFormula = buildDoctorShareFormulaText({
      shareModel: doc.shareModel,
      sharePercent: doc.sharePercent,
      fixedSurgeryFee: doc.fixedSurgeryFee,
      trtGross,
      trtLab: trtLabTotal,
      materials,
      other,
      trtNet,
      completedTrtCount: completedTrts.length,
      trtDoctorShare,
      implantDoctorShare,
      ownerShareFromAssociateImplants,
    });

    const remainingPayableToDoctor = Math.max(0, doctorShare - doctorPaidOut);

    return {
      doc,
      count: docTrts.length + docImplantItems.length,
      completedCount,
      inProgressCount,
      gross,
      pendingGross,
      patientDebtToClinicOnDocWorks,
      lab: totalLabForDoctor,
      materials,
      other,
      discount,
      net,
      doctorShare,
      doctorPaidOut,
      remainingPayableToDoctor,
      implantGross,
      implantDoctorShare,
      ownerFixtureCostBorne,
      ownerShareFromAssociateImplants,
      docImplantItems,
      docCompletedTreatments: sortedCompletedTrts,
      docPayouts,
      calculationFormula,
      docLabRow,
    };
  });
}

/* ==================== DAILY CASH REGISTER & SHIFT HANDOVER ==================== */
export interface DailyRegisterEntry {
  id: string;
  direction: 'in' | 'out';
  title: string;
  partyName: string;
  method: 'pos' | 'transfer' | 'cash' | 'check';
  amount: number;
  tag: string;
}

export interface DailyCashRegisterSummary {
  dateKey: string;
  posTotal: number;
  transferTotal: number;
  cashTotal: number;
  checkTotal: number;
  totalDayInflow: number;
  refundsTotal: number;
  cashRefundsTotal: number;
  cashExpensesTotal: number;
  allExpensesTotal: number;
  expectedCashInDrawer: number;
  netDayCashflow: number;
  entries: DailyRegisterEntry[];
  shiftClosings: FinancialItem[];
}

export function computeDailyCashRegister(params: {
  dateKey: string;
  treatments: Treatment[];
  implants: ImplantCase[];
  financials: FinancialItem[];
}): DailyCashRegisterSummary {
  const { dateKey, treatments, implants, financials } = params;
  const entries: DailyRegisterEntry[] = [];

  const activeTreatments = treatments.filter((t) => t.status !== 'planned');
  const standaloneImplants = getStandaloneActiveImplants(implants, treatments);
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(standaloneImplants);

  let posTotal = 0;
  let transferTotal = 0;
  let cashTotal = 0;
  let checkTotal = 0;
  let refundsTotal = 0;
  let cashRefundsTotal = 0;
  let cashExpensesTotal = 0;
  let allExpensesTotal = 0;

  const normalizeMethod = (m?: FinancialItem['paymentMethod']): 'pos' | 'transfer' | 'cash' => {
    if (m === 'cash') return 'cash';
    if (m === 'transfer') return 'transfer';
    return 'pos';
  };

  // 1. Direct treatment payments on dateKey (routed by explicit paymentMethod)
  activeTreatments
    .filter((t) => t.dateKey === dateKey && (t.paidAmount || 0) > 0)
    .forEach((t) => {
      const amt = Math.max(0, t.paidAmount || 0);
      const method = normalizeMethod(t.paymentMethod);
      if (method === 'cash') cashTotal += amt;
      else if (method === 'transfer') transferTotal += amt;
      else posTotal += amt;
      entries.push({
        id: `reg-trt-${t.id}`,
        direction: 'in',
        title: t.title,
        partyName: t.patientName,
        method,
        amount: amt,
        tag: 'درمان',
      });
    });

  // 2. Standalone implant session payments on dateKey
  standaloneImplants.forEach((im) => {
    const sessions = im.sessionPayments || [];
    if (sessions.length > 0) {
      sessions
        .filter((sp) => sp.dateKey === dateKey && Number(sp.amount || 0) > 0)
        .forEach((sp) => {
          const amt = Math.max(0, Number(sp.amount || 0));
          const method = normalizeMethod(sp.paymentMethod || sp.method);
          if (method === 'cash') cashTotal += amt;
          else if (method === 'transfer') transferTotal += amt;
          else posTotal += amt;
          entries.push({
            id: `reg-imp-${im.id}-${sp.id}`,
            direction: 'in',
            title: sp.sessionTitle || `ایمپلنت ${im.brand}`,
            partyName: im.patientName,
            method,
            amount: amt,
            tag: 'ایمپلنت',
          });
        });
    } else if (im.surgeryDateKey === dateKey && (im.paidAmount || 0) > 0) {
      const amt = Math.max(0, im.paidAmount || 0);
      posTotal += amt;
      entries.push({
        id: `reg-imp-${im.id}`,
        direction: 'in',
        title: `ایمپلنت ${im.brand}`,
        partyName: im.patientName,
        method: 'pos',
        amount: amt,
        tag: 'ایمپلنت',
      });
    }
  });

  // 3. Financial receipts, cleared checks, refunds, expenses on dateKey
  financials.forEach((f) => {
    if (f.subType === 'shift_close' || f.subType === 'pos_transfer') return;
    if (linkedImplantFinIds.has(f.id)) return;
    const fDate = f.spentDateKey || f.dueDateKey || f.issueDateKey;
    if (fDate !== dateKey) return;

    if (isRealizedCashPayment(f)) {
      const amt = Math.max(0, Math.round(f.amount || 0));
      const method = normalizeMethod(f.paymentMethod);
      if (method === 'cash') cashTotal += amt;
      else if (method === 'transfer') transferTotal += amt;
      else posTotal += amt;
      entries.push({
        id: `reg-fin-${f.id}`,
        direction: 'in',
        title: f.title,
        partyName: f.patientName,
        method,
        amount: amt,
        tag:
          f.subType === 'credit_deposit'
            ? 'شارژ بستانکاری'
            : f.subType === 'insurance_settlement'
            ? 'واریزی بیمه'
            : 'دریافتی',
      });
    } else if (isRealizedClearedCheck(f)) {
      const amt = Math.max(0, Math.round(f.amount || 0));
      checkTotal += amt;
      entries.push({
        id: `reg-chk-${f.id}`,
        direction: 'in',
        title: f.title,
        partyName: f.patientName,
        method: 'check',
        amount: amt,
        tag: 'چک پاس‌شده',
      });
    } else if (f.subType === 'refund' && f.status === 'paid') {
      const amt = Math.max(0, f.amount || 0);
      const method = normalizeMethod(f.paymentMethod);
      refundsTotal += amt;
      if (method === 'cash') cashRefundsTotal += amt;
      entries.push({
        id: `reg-ref-${f.id}`,
        direction: 'out',
        title: f.title,
        partyName: f.patientName,
        method,
        amount: amt,
        tag: 'استرداد وجه',
      });
    } else if (f.kind === 'expense' && f.status === 'paid') {
      const amt = Math.max(0, f.amount || 0);
      const method = normalizeMethod(f.paymentMethod);
      allExpensesTotal += amt;
      if (method === 'cash') cashExpensesTotal += amt;
      entries.push({
        id: `reg-exp-${f.id}`,
        direction: 'out',
        title: f.title,
        partyName: f.patientName || 'مطب',
        method,
        amount: amt,
        tag:
          f.subType === 'payroll' || f.expenseCategory === 'payroll'
            ? 'حقوق'
            : 'هزینه مطب',
      });
    }
  });

  const totalDayInflow = posTotal + transferTotal + cashTotal + checkTotal;
  const expectedCashInDrawer = Math.max(0, cashTotal - cashRefundsTotal - cashExpensesTotal);
  const netDayCashflow = totalDayInflow - refundsTotal - allExpensesTotal;

  const shiftClosings = financials
    .filter((f) => f.subType === 'shift_close')
    .sort((a, b) => b.dueDateKey.localeCompare(a.dueDateKey));

  return {
    dateKey,
    posTotal,
    transferTotal,
    cashTotal,
    checkTotal,
    totalDayInflow,
    refundsTotal,
    cashRefundsTotal,
    cashExpensesTotal,
    allExpensesTotal,
    expectedCashInDrawer,
    netDayCashflow,
    entries,
    shiftClosings,
  };
}

/* ==================== MONTHLY / QUARTERLY / YEARLY P&L REPORT ==================== */
export interface ClinicPnLReport {
  periodLabel: string;
  treatmentAndImplantCash: number;
  receiptsAndChecksCash: number;
  insuranceCollected: number;
  totalRevenue: number;
  associateDoctorShares: number;
  labCosts: number;
  ownerFixtureCosts: number;
  materialsAndOtherCosts: number;
  payrollExpenses: number;
  operatingExpensesByCategory: Record<ClinicExpenseCategory, number>;
  totalOperatingExpenses: number;
  refundsTotal: number;
  totalCosts: number;
  netProfit: number;
}

export function computeClinicPnLReport(params: {
  periodMode: 'month' | 'quarter' | 'year';
  jy: number;
  jm: number;
  jq: number;
  periodLabel: string;
  treatments: Treatment[];
  implants: ImplantCase[];
  labOrders: LabOrder[];
  financials: FinancialItem[];
  staff: StaffMember[];
}): ClinicPnLReport {
  const {
    periodMode,
    jy,
    jm,
    jq,
    periodLabel,
    treatments,
    implants,
    labOrders,
    financials,
    staff,
  } = params;

  const inRange = (dateKey?: string): boolean => {
    if (!dateKey) return false;
    const p = parseJalaliKey(dateKey);
    if (p.jy !== jy) return false;
    if (periodMode === 'year') return true;
    if (periodMode === 'month') return p.jm === jm;
    const startM = (jq - 1) * 3 + 1;
    return p.jm >= startM && p.jm <= startM + 2;
  };

  const periodTreatments = treatments.filter((t) => t.status !== 'planned' && inRange(t.dateKey));
  const standaloneImplants = getStandaloneActiveImplants(implants, treatments);
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(standaloneImplants);

  const trtCash = periodTreatments.reduce((s, t) => s + Math.max(0, t.paidAmount || 0), 0);
  const impCash = standaloneImplants.reduce((s, im) => {
    const sessions = im.sessionPayments || [];
    if (sessions.length > 0) {
      return (
        s +
        sessions
          .filter((sp) => inRange(sp.dateKey))
          .reduce((acc, sp) => acc + Math.max(0, Number(sp.amount || 0)), 0)
      );
    }
    return s + (inRange(im.surgeryDateKey) ? Math.max(0, im.paidAmount || 0) : 0);
  }, 0);
  const treatmentAndImplantCash = trtCash + impCash;

  const insuranceCollected = financials
    .filter(
      (f) =>
        f.kind === 'payment' &&
        f.status === 'paid' &&
        f.subType === 'insurance_settlement' &&
        inRange(f.dueDateKey || f.issueDateKey)
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const receiptsAndChecksCash =
    financials
      .filter(
        (f) =>
          isRealizedCashPayment(f) &&
          f.subType !== 'insurance_settlement' &&
          !linkedImplantFinIds.has(f.id) &&
          inRange(f.dueDateKey || f.issueDateKey)
      )
      .reduce((s, f) => s + Math.max(0, Math.round(f.amount || 0)), 0) +
    financials
      .filter(
        (f) =>
          isRealizedClearedCheck(f) &&
          !linkedImplantFinIds.has(f.id) &&
          inRange(f.spentDateKey || f.dueDateKey)
      )
      .reduce((s, f) => s + Math.max(0, Math.round(f.amount || 0)), 0);

  const totalRevenue = treatmentAndImplantCash + receiptsAndChecksCash + insuranceCollected;

  // Associate doctor shares accrued in period (single-pass monthly grouping instead of 12x full scans)
  const monthsToSum =
    periodMode === 'month'
      ? [jm]
      : periodMode === 'quarter'
      ? [(jq - 1) * 3 + 1, (jq - 1) * 3 + 2, (jq - 1) * 3 + 3]
      : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const trtsByM = new Map<number, Treatment[]>();
  const labsByM = new Map<number, LabOrder[]>();
  const finsByM = new Map<number, FinancialItem[]>();
  for (const t of treatments) {
    if (!t.dateKey) continue;
    const p = parseJalaliKey(t.dateKey);
    if (p.jy !== jy) continue;
    let arr = trtsByM.get(p.jm);
    if (!arr) {
      arr = [];
      trtsByM.set(p.jm, arr);
    }
    arr.push(t);
  }
  for (const l of labOrders) {
    const dk = l.sendDateKey || l.dueDateKey;
    if (!dk) continue;
    const p = parseJalaliKey(dk);
    if (p.jy !== jy) continue;
    let arr = labsByM.get(p.jm);
    if (!arr) {
      arr = [];
      labsByM.set(p.jm, arr);
    }
    arr.push(l);
  }
  for (const f of financials) {
    if (f.kind !== 'expense') continue;
    const dk = f.dueDateKey || f.issueDateKey;
    if (!dk) continue;
    const p = parseJalaliKey(dk);
    if (p.jy !== jy) continue;
    let arr = finsByM.get(p.jm);
    if (!arr) {
      arr = [];
      finsByM.set(p.jm, arr);
    }
    arr.push(f);
  }

  const hasExplicitOwnerFullInStaff = staff.some((s) => s.shareModel === 'owner_full');
  const isEquityOwnerRow = (d: StaffMember): boolean => {
    if (d.shareModel === 'owner_full') return true;
    if (d.shareModel === 'net_half' || d.shareModel === 'percent' || d.shareModel === 'fixed') {
      return false;
    }
    return !hasExplicitOwnerFullInStaff && d.role === 'admin';
  };

  const associateDoctorShares = monthsToSum.reduce((total, m) => {
    const rows = computeDoctorSharesReport({
      staff,
      treatments: trtsByM.get(m) ?? [],
      implants,
      labOrders: labsByM.get(m) ?? [],
      financials: finsByM.get(m) ?? [],
      scope: 'month',
      perfYear: jy,
      perfMonth: m,
    });
    return (
      total +
      rows
        .filter((r) => !isEquityOwnerRow(r.doc))
        .reduce((s, r) => s + r.doctorShare, 0)
    );
  }, 0);

  const periodExpenses = financials.filter(
    (f) =>
      f.kind === 'expense' &&
      f.subType !== 'shift_close' &&
      f.subType !== 'refund' &&
      f.subType !== 'pos_transfer' &&
      f.status !== 'returned' &&
      inRange(f.dueDateKey || f.issueDateKey)
  );
  const expenseIds = new Set(periodExpenses.map((f) => f.id));

  const labLinkedTrtIds = new Set<string>();
  const labPatToothKeys = new Set<string>();
  for (const l of labOrders) {
    if (l.linkedTreatmentId) labLinkedTrtIds.add(`${l.patientId}::${l.linkedTreatmentId}`);
    else if (l.patientId && l.toothPalmer) labPatToothKeys.add(`${l.patientId}::${l.toothPalmer}`);
  }

  const unbookedLabOrdersCost = labOrders
    .filter(
      (l) =>
        inRange(l.sendDateKey || l.dueDateKey) &&
        (!l.linkedFinancialId || !expenseIds.has(l.linkedFinancialId))
    )
    .reduce((s, l) => s + Math.max(0, l.cost || 0), 0);

  const bookedLabExpenses = periodExpenses
    .filter((f) => f.subType === 'lab_payment' || f.expenseCategory === 'lab')
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const extraTrtLab = periodTreatments
    .filter(
      (t) =>
        (t.labCost || 0) > 0 &&
        !labLinkedTrtIds.has(`${t.patientId}::${t.id}`) &&
        !labPatToothKeys.has(`${t.patientId}::${t.toothPalmer}`)
    )
    .reduce((s, t) => s + Math.max(0, t.labCost || 0), 0);

  const labCosts = unbookedLabOrdersCost + bookedLabExpenses + extraTrtLab;

  const ownerFixtureCosts = implants
    .filter((im) => im.stage !== 'planned')
    .reduce((s, im) => {
      const econ = computeImplantCaseEconomics(im, staff);
      return (
        s +
        econ.itemRows
          .filter((r) => r.isPerformed && inRange(r.dateKey || im.surgeryDateKey))
          .reduce((sub, r) => sub + r.fixtureOwnerCost, 0)
      );
    }, 0);

  const materialsAndOtherCosts = periodTreatments.reduce(
    (s, t) => s + Math.max(0, t.materialCost || 0) + Math.max(0, t.otherCost || 0),
    0
  );

  const payrollExpenses = periodExpenses
    .filter((f) => f.subType === 'payroll' || f.expenseCategory === 'payroll')
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const operatingExpensesByCategory: Record<ClinicExpenseCategory, number> = {
    rent: 0,
    materials: 0,
    payroll: 0,
    lab: 0,
    utilities: 0,
    equipment: 0,
    tax_insurance: 0,
    other: 0,
  };

  periodExpenses.forEach((f) => {
    if (f.subType === 'payroll' || f.expenseCategory === 'payroll') return;
    if (f.subType === 'lab_payment' || f.expenseCategory === 'lab') return;
    if (f.subType === 'doctor_payout' || f.title.includes('تسویه پزشک') || f.title.includes('پرداخت سهم پزشک')) {
      return;
    }
    const cat: ClinicExpenseCategory = f.expenseCategory || 'other';
    operatingExpensesByCategory[cat] += Math.max(0, f.amount || 0);
  });

  const totalOperatingExpenses = Object.values(operatingExpensesByCategory).reduce(
    (s, v) => s + v,
    0
  );

  const refundsTotal = financials
    .filter(
      (f) =>
        f.subType === 'refund' &&
        f.status === 'paid' &&
        inRange(f.dueDateKey || f.issueDateKey)
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const totalCosts =
    associateDoctorShares +
    labCosts +
    ownerFixtureCosts +
    materialsAndOtherCosts +
    payrollExpenses +
    totalOperatingExpenses +
    refundsTotal;

  return {
    periodLabel,
    treatmentAndImplantCash,
    receiptsAndChecksCash,
    insuranceCollected,
    totalRevenue,
    associateDoctorShares,
    labCosts,
    ownerFixtureCosts,
    materialsAndOtherCosts,
    payrollExpenses,
    operatingExpensesByCategory,
    totalOperatingExpenses,
    refundsTotal,
    totalCosts,
    netProfit: totalRevenue - totalCosts,
  };
}

export function downloadFinanceCsvExcel(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const esc = (v: string | number): string => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      return String(v);
    }
    const raw = String(v ?? '—');
    const leadingNormalized = raw.replace(/^[\s\u200B-\u200F\u202A-\u202E\uFEFF]+/, '');
    const startsWithDangerControl = /^[\t\r\n]/.test(raw);
    const startsWithFormula =
      /^[=@]/.test(leadingNormalized) ||
      (/^[+-]/.test(leadingNormalized) && !/^[+-]?[0-9۰-۹٬,.\s]+$/.test(leadingNormalized));
    const text = startsWithDangerControl || startsWithFormula ? `'${raw}` : raw;
    const s = toPersianDigits(text).replace(/"/g, '""');
    return `"${s}"`;
  };
  const csvBody = [
    headers.map(esc).join(','),
    ...rows.map((r) => r.map(esc).join(',')),
  ].join('\r\n');
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ==================== FINANCE AUDIT LABELS ==================== */
export const FINANCE_AUDIT_ACTION_LABELS: Record<FinanceAuditAction, string> = {
  discount_applied: 'تخفیف درمان',
  refund_issued: 'استرداد وجه',
  payment_edited: 'ویرایش سند مالی',
  payment_deleted: 'حذف سند مالی',
  check_bounced: 'برگشت چک',
  shift_closed: 'تحویل صندوق',
};

export const BANK_ACCOUNT_KIND_LABELS: Record<ClinicBankAccount['kind'], string> = {
  pos: 'دستگاه کارتخوان',
  bank_account: 'حساب بانکی / کارت‌به‌کارت',
  cash_box: 'صندوق نقدی',
};

/* ==================== 1. BANK & POS RECONCILIATION ENGINE ==================== */
export interface BankAccountReconRow {
  accountId: string;
  label: string;
  bankName: string;
  kind: ClinicBankAccount['kind'] | 'unassigned';
  terminalId?: string;
  cardLast4?: string;
  inflow: number;
  outflow: number;
  net: number;
  txCount: number;
}

export function computeBankAccountReconciliation(params: {
  accounts: ClinicBankAccount[];
  financials: FinancialItem[];
  implants: ImplantCase[];
  periodMode: 'day' | 'month' | 'all';
  dateKey: string;
  jy: number;
  jm: number;
}): {
  rows: BankAccountReconRow[];
  totalInflow: number;
  totalOutflow: number;
  totalNet: number;
} {
  const { accounts, financials, implants, periodMode, dateKey, jy, jm } = params;
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(implants);

  const matchesPeriod = (dk?: string): boolean => {
    if (periodMode === 'all') return true;
    if (!dk) return false;
    if (periodMode === 'day') return dk === dateKey;
    const p = parseJalaliKey(dk);
    return p.jy === jy && p.jm === jm;
  };

  const map = new Map<string, BankAccountReconRow>();
  accounts.forEach((acc) => {
    map.set(acc.id, {
      accountId: acc.id,
      label: acc.label,
      bankName: acc.bankName,
      kind: acc.kind,
      terminalId: acc.terminalId,
      cardLast4: acc.cardLast4,
      inflow: 0,
      outflow: 0,
      net: 0,
      txCount: 0,
    });
  });

  const ensureUnassigned = (): BankAccountReconRow => {
    let row = map.get('__unassigned__');
    if (!row) {
      row = {
        accountId: '__unassigned__',
        label: 'بدون تخصیص کارتخوان/حساب',
        bankName: 'عمومی مطب',
        kind: 'unassigned',
        inflow: 0,
        outflow: 0,
        net: 0,
        txCount: 0,
      };
      map.set('__unassigned__', row);
    }
    return row;
  };

  const resolveRow = (f: FinancialItem): BankAccountReconRow => {
    if (f.bankAccountId && map.has(f.bankAccountId)) {
      return map.get(f.bankAccountId)!;
    }
    if (f.bankAccountName) {
      const byName = Array.from(map.values()).find(
        (r) => r.label === f.bankAccountName || r.bankName === f.bankAccountName
      );
      if (byName) return byName;
    }
    if (f.paymentMethod === 'cash') {
      const cashBox = Array.from(map.values()).find((r) => r.kind === 'cash_box');
      if (cashBox) return cashBox;
    }
    return ensureUnassigned();
  };

  financials.forEach((f) => {
    if (f.subType === 'shift_close' || f.subType === 'credit_usage') return;
    const dk = f.spentDateKey || f.dueDateKey || f.issueDateKey;
    if (!matchesPeriod(dk)) return;

    const isInflow =
      ((f.kind === 'payment' && f.status === 'paid') ||
        (f.kind === 'check' && f.status === 'paid')) &&
      !linkedImplantFinIds.has(f.id);
    const isOutflow =
      (f.kind === 'expense' && f.status === 'paid') ||
      (f.subType === 'refund' && f.status === 'paid');

    if (!isInflow && !isOutflow) return;
    const row = resolveRow(f);
    const amt = Math.max(0, Number(f.amount || 0));
    if (isInflow) row.inflow += amt;
    if (isOutflow) row.outflow += amt;
    row.net = row.inflow - row.outflow;
    row.txCount += 1;
  });

  const rows = Array.from(map.values());
  const totalInflow = rows.reduce((s, r) => s + r.inflow, 0);
  const totalOutflow = rows.reduce((s, r) => s + r.outflow, 0);
  return {
    rows,
    totalInflow,
    totalOutflow,
    totalNet: totalInflow - totalOutflow,
  };
}

/* ==================== 2. DEBTORS AGING ENGINE (30 / 60 / 90+ DAYS) ==================== */
export type DebtorAgingBucket = '0_30' | '31_60' | '61_90' | '90_plus';

export interface DebtorAgingRow {
  patientId: string;
  patientName: string;
  patientPhone: string;
  fileNumber: string;
  totalCharges: number;
  totalPaid: number;
  debtAmount: number;
  oldestUnpaidDateKey: string;
  overdueDays: number;
  bucket: DebtorAgingBucket;
  hasBouncedCheck: boolean;
  isHighRisk: boolean;
  pendingInstallmentsCount: number;
}

export interface DebtorsAgingSummary {
  rows: DebtorAgingRow[];
  totalDebt: number;
  bucket0_30Total: number;
  bucket31_60Total: number;
  bucket61_90Total: number;
  bucket90PlusTotal: number;
  bucket0_30Count: number;
  bucket31_60Count: number;
  bucket61_90Count: number;
  bucket90PlusCount: number;
  highRiskCount: number;
}

export function computeSinglePatientAging(params: {
  patient: Patient;
  treatments: Treatment[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  debtAmount: number;
  totalCharges: number;
  totalPaid: number;
  todayKey: string;
}): DebtorAgingRow | null {
  const { patient, treatments, implants, financials, debtAmount, totalCharges, totalPaid, todayKey } =
    params;
  if (debtAmount <= 0) return null;

  const candidateDates: string[] = [];
  treatments
    .filter((t) => t.patientId === patient.id && t.status !== 'planned')
    .forEach((t) => {
      const due = Math.max(0, (t.finalPrice || 0) - (t.insuranceShare || 0));
      if (due > (t.paidAmount || 0) && t.dateKey) {
        candidateDates.push(t.dateKey);
      }
    });

  implants
    .filter((im) => im.patientId === patient.id && im.stage !== 'planned')
    .forEach((im) => {
      if (getImplantTotalFee(im) > getImplantTotalPaid(im) && im.surgeryDateKey) {
        candidateDates.push(im.surgeryDateKey);
      }
    });

  let hasBouncedCheck = false;
  let pendingInstallmentsCount = 0;

  financials
    .filter((f) => f.patientId === patient.id)
    .forEach((f) => {
      if ((f.kind === 'check' || f.kind === 'guarantee_check') && f.status === 'bounced') {
        hasBouncedCheck = true;
        if (f.dueDateKey) candidateDates.push(f.dueDateKey);
      }
      if (f.kind === 'installment' && f.status === 'pending') {
        pendingInstallmentsCount += 1;
        if (f.dueDateKey && f.dueDateKey <= todayKey) {
          candidateDates.push(f.dueDateKey);
        }
      }
    });

  if (candidateDates.length === 0) {
    // Fallback to oldest treatment date of this patient
    const anyDates = treatments
      .filter((t) => t.patientId === patient.id && t.dateKey)
      .map((t) => t.dateKey);
    if (anyDates.length > 0) candidateDates.push(...anyDates);
  }

  candidateDates.sort((a, b) => a.localeCompare(b));
  const oldestUnpaidDateKey = candidateDates[0] || todayKey;
  const overdueDays = Math.max(0, diffJalaliDays(oldestUnpaidDateKey, todayKey));

  const bucket: DebtorAgingBucket =
    overdueDays > 90
      ? '90_plus'
      : overdueDays > 60
      ? '61_90'
      : overdueDays > 30
      ? '31_60'
      : '0_30';

  const isHighRisk = overdueDays > 60 || hasBouncedCheck;

  return {
    patientId: patient.id,
    patientName: patient.fullName,
    patientPhone: patient.phone,
    fileNumber: patient.fileNumber,
    totalCharges,
    totalPaid,
    debtAmount,
    oldestUnpaidDateKey,
    overdueDays,
    bucket,
    hasBouncedCheck,
    isHighRisk,
    pendingInstallmentsCount,
  };
}

export function computeDebtorsAgingReport(params: {
  patients: Patient[];
  treatments: Treatment[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  getPatientDebtInfo: (patientId?: string, patientName?: string, patientPhone?: string) => {
    totalCost: number;
    totalPaid: number;
    totalDebt: number;
  };
  todayKey: string;
}): DebtorsAgingSummary {
  const { patients, treatments, implants, financials, getPatientDebtInfo, todayKey } = params;
  const rows: DebtorAgingRow[] = [];

  // Pre-group by patientId in O(T + I + F) instead of O(P * (T + I + F))
  const trtByPat = new Map<string, Treatment[]>();
  for (const t of treatments) {
    if (!t.patientId) continue;
    let arr = trtByPat.get(t.patientId);
    if (!arr) {
      arr = [];
      trtByPat.set(t.patientId, arr);
    }
    arr.push(t);
  }
  const impByPat = new Map<string, ImplantCase[]>();
  for (const im of implants) {
    if (!im.patientId) continue;
    let arr = impByPat.get(im.patientId);
    if (!arr) {
      arr = [];
      impByPat.set(im.patientId, arr);
    }
    arr.push(im);
  }
  const finByPat = new Map<string, FinancialItem[]>();
  for (const f of financials) {
    if (!f.patientId) continue;
    let arr = finByPat.get(f.patientId);
    if (!arr) {
      arr = [];
      finByPat.set(f.patientId, arr);
    }
    arr.push(f);
  }

  patients.forEach((p) => {
    const info = getPatientDebtInfo(p.id, p.fullName, p.phone);
    if (info.totalDebt <= 0) return;
    const row = computeSinglePatientAging({
      patient: p,
      treatments: trtByPat.get(p.id) ?? [],
      implants: impByPat.get(p.id) ?? [],
      financials: finByPat.get(p.id) ?? [],
      debtAmount: info.totalDebt,
      totalCharges: info.totalCost,
      totalPaid: info.totalPaid,
      todayKey,
    });
    if (row) rows.push(row);
  });

  rows.sort((a, b) => b.overdueDays - a.overdueDays || b.debtAmount - a.debtAmount);

  const summary: DebtorsAgingSummary = {
    rows,
    totalDebt: 0,
    bucket0_30Total: 0,
    bucket31_60Total: 0,
    bucket61_90Total: 0,
    bucket90PlusTotal: 0,
    bucket0_30Count: 0,
    bucket31_60Count: 0,
    bucket61_90Count: 0,
    bucket90PlusCount: 0,
    highRiskCount: 0,
  };

  rows.forEach((r) => {
    summary.totalDebt += r.debtAmount;
    if (r.isHighRisk) summary.highRiskCount += 1;
    if (r.bucket === '0_30') {
      summary.bucket0_30Total += r.debtAmount;
      summary.bucket0_30Count += 1;
    } else if (r.bucket === '31_60') {
      summary.bucket31_60Total += r.debtAmount;
      summary.bucket31_60Count += 1;
    } else if (r.bucket === '61_90') {
      summary.bucket61_90Total += r.debtAmount;
      summary.bucket61_90Count += 1;
    } else {
      summary.bucket90PlusTotal += r.debtAmount;
      summary.bucket90PlusCount += 1;
    }
  });

  return summary;
}

/* ==================== 3. TREATMENT PROFITABILITY / REAL COST ENGINE ==================== */
export interface TreatmentMarginRow {
  id: string;
  kind: 'treatment' | 'implant';
  dateKey: string;
  patientName: string;
  doctorName: string;
  title: string;
  category: string;
  toothPalmer: string;
  revenue: number;
  labCost: number;
  materialCost: number;
  doctorShare: number;
  netProfit: number;
  marginPercent: number;
}

export interface TreatmentMarginCategoryRow {
  category: string;
  count: number;
  revenue: number;
  totalDirectCost: number;
  netProfit: number;
  marginPercent: number;
}

export interface TreatmentProfitabilityReport {
  rows: TreatmentMarginRow[];
  byCategory: TreatmentMarginCategoryRow[];
  totalRevenue: number;
  totalLabCost: number;
  totalMaterialCost: number;
  totalDoctorShare: number;
  totalNetProfit: number;
  avgMarginPercent: number;
}

export function computeTreatmentProfitabilityReport(params: {
  treatments: Treatment[];
  implants: ImplantCase[];
  labOrders: LabOrder[];
  services: ServiceCatalogItem[];
  staff: StaffMember[];
  periodMode: 'month' | 'quarter' | 'year' | 'all';
  jy: number;
  jm: number;
  quarter: number;
}): TreatmentProfitabilityReport {
  const { treatments, implants, labOrders, services, staff, periodMode, jy, jm, quarter } = params;

  const inPeriod = (dk?: string): boolean => {
    if (periodMode === 'all') return true;
    if (!dk) return false;
    const p = parseJalaliKey(dk);
    if (periodMode === 'year') return p.jy === jy;
    if (periodMode === 'quarter') {
      const startM = (quarter - 1) * 3 + 1;
      return p.jy === jy && p.jm >= startM && p.jm <= startM + 2;
    }
    return p.jy === jy && p.jm === jm;
  };

  const staffById = new Map<string, StaffMember>();
  const staffByName = new Map<string, StaffMember>();
  staff.forEach((s) => {
    staffById.set(s.id, s);
    staffByName.set(s.name.trim(), s);
  });
  const svcById = new Map<string, ServiceCatalogItem>();
  const svcByTitle = new Map<string, ServiceCatalogItem>();
  services.forEach((s) => {
    svcById.set(s.id, s);
    svcByTitle.set(s.title, s);
  });
  const labByTrtId = new Map<string, number>();
  const countedLabOrders = new Set<string>();
  const labByPatTooth = new Map<string, LabOrder>();
  labOrders.forEach((l) => {
    if (l.linkedTreatmentId) {
      if (countedLabOrders.has(l.id)) return;
      countedLabOrders.add(l.id);
      const key = `${l.patientId}::${l.linkedTreatmentId}`;
      labByTrtId.set(key, (labByTrtId.get(key) ?? 0) + safeNonNegMoney(l.cost));
      return;
    }
    if (l.patientId && l.toothPalmer && !labByPatTooth.has(`${l.patientId}::${l.toothPalmer}`)) {
      labByPatTooth.set(`${l.patientId}::${l.toothPalmer}`, l);
    }
  });

  const findDoctor = (name: string, id?: string): StaffMember | undefined =>
    (id ? staffById.get(id) : undefined) || staffByName.get(name.trim());

  const hasOwnerFullStaff = staff.some((s) => s.shareModel === 'owner_full');
  const calcDoctorShare = (doc: StaffMember | undefined, revenue: number, labCost: number): number => {
    if (!doc || doc.shareModel === 'owner_full') return 0;
    if (
      !hasOwnerFullStaff &&
      doc.role === 'admin' &&
      doc.shareModel !== 'net_half' &&
      doc.shareModel !== 'percent' &&
      doc.shareModel !== 'fixed'
    ) {
      return 0;
    }
    if (doc.shareModel === 'fixed') return Math.max(0, doc.fixedSurgeryFee || 0);
    if (doc.shareModel === 'percent') {
      return Math.round(Math.max(0, revenue - labCost) * ((doc.sharePercent || 0) / 100));
    }
    return Math.round(Math.max(0, revenue - labCost) * 0.5);
  };

  const rows: TreatmentMarginRow[] = [];

  treatments
    .filter((t) => t.status !== 'planned' && inPeriod(t.dateKey))
    .forEach((t) => {
      const svc = svcById.get(t.serviceId) || svcByTitle.get(t.title);
      const linkedLab =
        labByTrtId.get(`${t.patientId}::${t.id}`) ??
        (t.patientId && t.toothPalmer ? labByPatTooth.get(`${t.patientId}::${t.toothPalmer}`)?.cost : undefined);
      const revenue = Math.max(0, t.finalPrice || 0);
      const labCost = Math.max(t.labCost || 0, linkedLab || 0);
      const materialCost =
        Math.max(0, t.materialCost || 0) +
        Math.max(0, t.otherCost || 0) ||
        Math.max(0, svc?.defaultMaterialCost || 0);
      const doc = findDoctor(t.doctorName, t.doctorId);
      const doctorShare = calcDoctorShare(doc, revenue, labCost);
      const netProfit = revenue - labCost - materialCost - doctorShare;
      const marginPercent = revenue > 0 ? Math.round((netProfit / revenue) * 100) : 0;

      rows.push({
        id: t.id,
        kind: 'treatment',
        dateKey: t.dateKey,
        patientName: t.patientName,
        doctorName: t.doctorName,
        title: t.title,
        category: svc?.category || 'درمان عمومی',
        toothPalmer: t.toothPalmer,
        revenue,
        labCost,
        materialCost,
        doctorShare,
        netProfit,
        marginPercent,
      });
    });

  getStandaloneActiveImplants(implants, treatments)
    .filter((im) => inPeriod(im.surgeryDateKey))
    .forEach((im) => {
      const econ = computeImplantCaseEconomics(im, staff);
      const revenue = econ.totalPatientFee;
      const labCost = econ.totalLabCost;
      const materialCost = econ.totalOwnerFixtureCost;
      const doctorShare = econ.totalDoctorsShare;
      const netProfit = revenue - labCost - materialCost - doctorShare;
      const marginPercent = revenue > 0 ? Math.round((netProfit / revenue) * 100) : 0;

      rows.push({
        id: im.id,
        kind: 'implant',
        dateKey: im.surgeryDateKey,
        patientName: im.patientName,
        doctorName: im.doctorName,
        title: `ایمپلنت ${im.brand}`,
        category: 'ایمپلنت و جراحی',
        toothPalmer: im.toothPalmer,
        revenue,
        labCost,
        materialCost,
        doctorShare,
        netProfit,
        marginPercent,
      });
    });

  rows.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  const catMap = new Map<string, TreatmentMarginCategoryRow>();
  rows.forEach((r) => {
    const existing = catMap.get(r.category) ?? {
      category: r.category,
      count: 0,
      revenue: 0,
      totalDirectCost: 0,
      netProfit: 0,
      marginPercent: 0,
    };
    existing.count += 1;
    existing.revenue += r.revenue;
    existing.totalDirectCost += r.labCost + r.materialCost + r.doctorShare;
    existing.netProfit += r.netProfit;
    existing.marginPercent =
      existing.revenue > 0 ? Math.round((existing.netProfit / existing.revenue) * 100) : 0;
    catMap.set(r.category, existing);
  });

  const byCategory = Array.from(catMap.values()).sort((a, b) => b.netProfit - a.netProfit);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  const totalLabCost = rows.reduce((s, r) => s + r.labCost, 0);
  const totalMaterialCost = rows.reduce((s, r) => s + r.materialCost, 0);
  const totalDoctorShare = rows.reduce((s, r) => s + r.doctorShare, 0);
  const totalNetProfit = rows.reduce((s, r) => s + r.netProfit, 0);

  return {
    rows,
    byCategory,
    totalRevenue,
    totalLabCost,
    totalMaterialCost,
    totalDoctorShare,
    totalNetProfit,
    avgMarginPercent: totalRevenue > 0 ? Math.round((totalNetProfit / totalRevenue) * 100) : 0,
  };
}

/* ==================== QUARTERLY TAX & SEASONAL TRANSACTIONS REPORT ==================== */
export interface QuarterlyTaxReport {
  jy: number;
  quarter: 1 | 2 | 3 | 4;
  quarterLabel: string;
  startMonth: number;
  endMonth: number;
  treatmentsCount: number;
  grossSales: number;
  discountsTotal: number;
  refundsTotal: number;
  netTaxableSales: number;
  posCollected: number;
  transferCollected: number;
  cashCollected: number;
  checkCollected: number;
  insuranceCollected: number;
  deductibleAssociateShares: number;
  deductibleLabCosts: number;
  deductibleMaterialsAndFixtures: number;
  deductiblePayroll: number;
  deductibleRentUtilities: number;
  deductibleEquipmentAndTax: number;
  deductibleOther: number;
  totalDeductibleCosts: number;
  estimatedTaxableIncome: number;
  transactions: Array<{
    dateKey: string;
    type: 'فروش / درمان' | 'دریافتی' | 'هزینه قابل قبول' | 'استرداد';
    partyName: string;
    title: string;
    method: string;
    amount: number;
  }>;
}

const QUARTER_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: 'فصل اول (بهار · فروردین تا خرداد)',
  2: 'فصل دوم (تابستان · تیر تا شهریور)',
  3: 'فصل سوم (پاییز · مهر تا آذر)',
  4: 'فصل چهارم (زمستان · دی تا اسفند)',
};

export function computeQuarterlyTaxReport(params: {
  treatments: Treatment[];
  implants: ImplantCase[];
  labOrders: LabOrder[];
  financials: FinancialItem[];
  staff: StaffMember[];
  jy: number;
  quarter: 1 | 2 | 3 | 4;
}): QuarterlyTaxReport {
  const { treatments, implants, labOrders, financials, staff, jy, quarter } = params;
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;

  const inQuarter = (dk?: string): boolean => {
    if (!dk) return false;
    const p = parseJalaliKey(dk);
    return p.jy === jy && p.jm >= startMonth && p.jm <= endMonth;
  };

  const pnl = computeClinicPnLReport({
    periodMode: 'quarter',
    jy,
    jm: startMonth,
    jq: quarter,
    periodLabel: QUARTER_NAMES[quarter],
    treatments,
    implants,
    labOrders,
    financials,
    staff,
  });

  const periodTreatments = treatments.filter((t) => t.status !== 'planned' && inQuarter(t.dateKey));
  const standaloneImplants = getStandaloneActiveImplants(implants, treatments);
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(standaloneImplants);

  const trtBaseGross = periodTreatments.reduce(
    (s, t) => s + Math.max(t.basePrice || 0, t.finalPrice || 0),
    0
  );
  const discountsTotal = periodTreatments.reduce((s, t) => s + Math.max(0, t.discount || 0), 0);
  const impGross = standaloneImplants
    .filter((im) => inQuarter(im.surgeryDateKey))
    .reduce((s, im) => s + getImplantTotalFee(im), 0);

  const grossSales = Math.max(pnl.totalRevenue + discountsTotal, trtBaseGross + impGross);
  const refundsTotal = pnl.refundsTotal;
  const netTaxableSales = Math.max(0, grossSales - discountsTotal - refundsTotal);

  let posCollected = 0;
  let transferCollected = 0;
  let cashCollected = 0;
  let checkCollected = 0;
  let insuranceCollected = 0;

  const transactions: QuarterlyTaxReport['transactions'] = [];

  periodTreatments.forEach((t) => {
    if ((t.paidAmount || 0) > 0) {
      posCollected += t.paidAmount;
      transactions.push({
        dateKey: t.dateKey,
        type: 'فروش / درمان',
        partyName: t.patientName,
        title: t.title,
        method: 'کارتخوان / صندوق',
        amount: t.paidAmount,
      });
    }
  });

  financials.forEach((f) => {
    if (f.subType === 'shift_close' || f.subType === 'credit_usage' || f.subType === 'pos_transfer') return;
    if (linkedImplantFinIds.has(f.id)) return;
    const dk = f.spentDateKey || f.dueDateKey || f.issueDateKey;
    if (!inQuarter(dk)) return;

    if (isRealizedCashPayment(f)) {
      const amt = Math.max(0, Math.round(f.amount || 0));
      if (f.subType === 'insurance_settlement') insuranceCollected += amt;
      else if (f.paymentMethod === 'cash') cashCollected += amt;
      else if (f.paymentMethod === 'transfer') transferCollected += amt;
      else posCollected += amt;
      transactions.push({
        dateKey: dk || '',
        type: 'دریافتی',
        partyName: f.patientName || 'بیمار',
        title: f.title,
        method:
          f.subType === 'insurance_settlement'
            ? 'واریزی بیمه'
            : PAYMENT_METHOD_LABELS[f.paymentMethod || 'pos'],
        amount: amt,
      });
    } else if (isRealizedClearedCheck(f)) {
      const amt = Math.max(0, Math.round(f.amount || 0));
      checkCollected += amt;
      transactions.push({
        dateKey: dk || '',
        type: 'دریافتی',
        partyName: f.patientName || 'بیمار',
        title: f.title,
        method: 'چک وصول‌شده',
        amount: amt,
      });
    } else if (f.subType === 'refund' && f.status === 'paid') {
      transactions.push({
        dateKey: dk || '',
        type: 'استرداد',
        partyName: f.patientName || 'بیمار',
        title: f.title,
        method: PAYMENT_METHOD_LABELS[f.paymentMethod || 'transfer'],
        amount: -Math.max(0, f.amount || 0),
      });
    } else if (f.kind === 'expense' && f.status !== 'returned') {
      transactions.push({
        dateKey: dk || '',
        type: 'هزینه قابل قبول',
        partyName: f.patientName || 'مطب',
        title: f.title,
        method: EXPENSE_CATEGORY_LABELS[f.expenseCategory || 'other'],
        amount: -Math.max(0, f.amount || 0),
      });
    }
  });

  transactions.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  const op = pnl.operatingExpensesByCategory;
  const deductibleAssociateShares = pnl.associateDoctorShares;
  const deductibleLabCosts = pnl.labCosts;
  const deductibleMaterialsAndFixtures =
    pnl.ownerFixtureCosts + pnl.materialsAndOtherCosts + (op.materials || 0);
  const deductiblePayroll = pnl.payrollExpenses;
  const deductibleRentUtilities = (op.rent || 0) + (op.utilities || 0);
  const deductibleEquipmentAndTax = (op.equipment || 0) + (op.tax_insurance || 0);
  const deductibleOther = op.other || 0;

  const totalDeductibleCosts =
    deductibleAssociateShares +
    deductibleLabCosts +
    deductibleMaterialsAndFixtures +
    deductiblePayroll +
    deductibleRentUtilities +
    deductibleEquipmentAndTax +
    deductibleOther;

  const estimatedTaxableIncome = Math.max(0, netTaxableSales - totalDeductibleCosts);

  return {
    jy,
    quarter,
    quarterLabel: QUARTER_NAMES[quarter],
    startMonth,
    endMonth,
    treatmentsCount: periodTreatments.length,
    grossSales,
    discountsTotal,
    refundsTotal,
    netTaxableSales,
    posCollected,
    transferCollected,
    cashCollected,
    checkCollected,
    insuranceCollected,
    deductibleAssociateShares,
    deductibleLabCosts,
    deductibleMaterialsAndFixtures,
    deductiblePayroll,
    deductibleRentUtilities,
    deductibleEquipmentAndTax,
    deductibleOther,
    totalDeductibleCosts,
    estimatedTaxableIncome,
    transactions,
  };
}

/* ==================== 5. DEDICATED POS & OWNER TRANSFER LEDGER ==================== */
export interface PosLedgerEntry {
  id: string;
  dateKey: string;
  time: string;
  direction: 'in' | 'transfer_out' | 'expense_out';
  posAccountId: string;
  posAccountLabel: string;
  destinationAccount?: string;
  partyName: string;
  title: string;
  refCode?: string;
  notes?: string;
  amount: number;
  runningBalance: number;
  sourceFinancial?: FinancialItem;
}

export interface PosTerminalBalanceSummary {
  accountId: string;
  label: string;
  bankName: string;
  terminalId?: string;
  totalInflow: number;
  totalTransferredOut: number;
  totalDirectExpenses: number;
  remainingBalance: number;
  periodInflow: number;
  periodTransferredOut: number;
  periodDirectExpenses: number;
  txCount: number;
}

export interface PosDestinationSummary {
  destinationAccount: string;
  totalTransferred: number;
  transferCount: number;
  lastDateKey: string;
}

export interface PosLedgerSummary {
  totalPosInflowAllTime: number;
  totalTransferredOutAllTime: number;
  totalDirectExpensesAllTime: number;
  remainingPosBalanceAllTime: number;
  periodPosInflow: number;
  periodTransferredOut: number;
  periodDirectExpenses: number;
  terminals: PosTerminalBalanceSummary[];
  destinations: PosDestinationSummary[];
  knownDestinations: string[];
  entries: PosLedgerEntry[];
}

export function computePosLedgerSummary(params: {
  accounts: ClinicBankAccount[];
  treatments: Treatment[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  accountFilterId: string;
  periodMode: 'day' | 'month' | 'all';
  dateKey: string;
  jy: number;
  jm: number;
}): PosLedgerSummary {
  const {
    accounts,
    treatments,
    implants,
    financials,
    accountFilterId,
    periodMode,
    dateKey,
    jy,
    jm,
  } = params;

  const posAccounts = accounts.filter((a) => a.kind === 'pos');
  const posAccountMap = new Map<string, ClinicBankAccount>(posAccounts.map((a) => [a.id, a]));
  const nonPosAccountIds = new Set(accounts.filter((a) => a.kind !== 'pos').map((a) => a.id));
  const defaultPosAcc = posAccounts[0];
  const FALLBACK_POS_ID = '__default_pos__';

  const matchesPeriod = (dk?: string): boolean => {
    if (periodMode === 'all') return true;
    if (!dk) return false;
    if (periodMode === 'day') return dk === dateKey;
    const p = parseJalaliKey(dk);
    return p.jy === jy && p.jm === jm;
  };

  const resolvePosBucket = (
    bankAccountId?: string,
    bankAccountName?: string
  ): { id: string; label: string; bankName: string; terminalId?: string } => {
    if (bankAccountId && posAccountMap.has(bankAccountId)) {
      const a = posAccountMap.get(bankAccountId)!;
      return { id: a.id, label: a.label, bankName: a.bankName, terminalId: a.terminalId };
    }
    if (bankAccountName) {
      const byName = posAccounts.find(
        (a) => a.label === bankAccountName || a.bankName === bankAccountName
      );
      if (byName) {
        return {
          id: byName.id,
          label: byName.label,
          bankName: byName.bankName,
          terminalId: byName.terminalId,
        };
      }
    }
    if (defaultPosAcc) {
      return {
        id: defaultPosAcc.id,
        label: defaultPosAcc.label,
        bankName: defaultPosAcc.bankName,
        terminalId: defaultPosAcc.terminalId,
      };
    }
    return {
      id: FALLBACK_POS_ID,
      label: 'کارتخوان اصلی مطب',
      bankName: 'پوز مطب',
    };
  };

  const terminalMap = new Map<string, PosTerminalBalanceSummary>();
  posAccounts.forEach((a) => {
    terminalMap.set(a.id, {
      accountId: a.id,
      label: a.label,
      bankName: a.bankName,
      terminalId: a.terminalId,
      totalInflow: 0,
      totalTransferredOut: 0,
      totalDirectExpenses: 0,
      remainingBalance: 0,
      periodInflow: 0,
      periodTransferredOut: 0,
      periodDirectExpenses: 0,
      txCount: 0,
    });
  });

  const ensureTerminalRow = (bucket: {
    id: string;
    label: string;
    bankName: string;
    terminalId?: string;
  }): PosTerminalBalanceSummary => {
    let row = terminalMap.get(bucket.id);
    if (!row) {
      row = {
        accountId: bucket.id,
        label: bucket.label,
        bankName: bucket.bankName,
        terminalId: bucket.terminalId,
        totalInflow: 0,
        totalTransferredOut: 0,
        totalDirectExpenses: 0,
        remainingBalance: 0,
        periodInflow: 0,
        periodTransferredOut: 0,
        periodDirectExpenses: 0,
        txCount: 0,
      };
      terminalMap.set(bucket.id, row);
    }
    return row;
  };

  const rawEvents: Array<Omit<PosLedgerEntry, 'runningBalance'>> = [];

  const activeTreatments = treatments.filter((t) => t.status !== 'planned');
  const standaloneImplants = getStandaloneActiveImplants(implants, treatments);
  const linkedImplantFinIds = collectLinkedImplantFinancialIds(standaloneImplants);

  // 1. Direct Treatment POS payments (only POS/card or legacy unspecified payments)
  activeTreatments.forEach((t) => {
    const amt = Math.max(0, Math.round(t.paidAmount || 0));
    if (amt <= 0) return;
    if (t.paymentMethod && t.paymentMethod !== 'pos' && t.paymentMethod !== 'card') return;
    const bucket = resolvePosBucket();
    rawEvents.push({
      id: `pos-trt-${t.id}`,
      dateKey: t.dateKey || '',
      time: '',
      direction: 'in',
      posAccountId: bucket.id,
      posAccountLabel: bucket.label,
      partyName: t.patientName || 'بیمار',
      title: `دریافت پوز درمان: ${t.title}`,
      amount: amt,
    });
  });

  // 2. Standalone Implant session POS payments
  standaloneImplants.forEach((im) => {
    const sessions = im.sessionPayments || [];
    if (sessions.length > 0) {
      sessions.forEach((sp) => {
        const amt = Math.max(0, Math.round(Number(sp.amount || 0)));
        if (amt <= 0) return;
        const m = sp.paymentMethod || sp.method;
        if (m && m !== 'pos' && m !== 'card') return;
        const bucket = resolvePosBucket();
        rawEvents.push({
          id: `pos-imp-${im.id}-${sp.id}`,
          dateKey: sp.dateKey || im.surgeryDateKey || '',
          time: '',
          direction: 'in',
          posAccountId: bucket.id,
          posAccountLabel: bucket.label,
          partyName: im.patientName || 'بیمار',
          title: `دریافت پوز ایمپلنت: ${sp.sessionTitle || im.brand}`,
          amount: amt,
        });
      });
    } else if ((im.paidAmount || 0) > 0) {
      const bucket = resolvePosBucket();
      rawEvents.push({
        id: `pos-imp-${im.id}`,
        dateKey: im.surgeryDateKey || '',
        time: '',
        direction: 'in',
        posAccountId: bucket.id,
        posAccountLabel: bucket.label,
        partyName: im.patientName || 'بیمار',
        title: `دریافت پوز ایمپلنت ${im.brand}`,
        amount: Math.max(0, Math.round(im.paidAmount || 0)),
      });
    }
  });

  // 3. Financial items (POS inflows, POS-to-owner transfers, and direct POS expenses/refunds)
  financials.forEach((f) => {
    if (f.subType === 'shift_close' || f.subType === 'credit_usage') return;
    if (f.status === 'returned' || f.status === 'bounced' || f.status === 'pending') return;
    const dk = f.spentDateKey || f.dueDateKey || f.issueDateKey || '';
    const amt = Math.max(0, Math.round(f.amount || 0));
    if (amt <= 0) return;

    const isExplicitPosAcc = Boolean(f.bankAccountId && posAccountMap.has(f.bankAccountId));
    const isExplicitOtherAcc = Boolean(f.bankAccountId && nonPosAccountIds.has(f.bankAccountId));

    if (f.subType === 'pos_transfer') {
      const bucket = resolvePosBucket(f.bankAccountId, f.bankAccountName);
      rawEvents.push({
        id: `pos-tr-${f.id}`,
        dateKey: dk,
        time: f.occurredTime || '',
        direction: 'transfer_out',
        posAccountId: bucket.id,
        posAccountLabel: bucket.label,
        destinationAccount: f.transferToAccount || f.endorsedTo || f.bankName || 'حساب دیگر خودم',
        partyName: f.transferToAccount || f.patientName || 'حساب شخصی',
        title: f.title || 'جابجایی از پوز به حساب خودم',
        refCode: f.transferRef || f.checkNumber || undefined,
        notes: f.notes || undefined,
        amount: amt,
        sourceFinancial: f,
      });
      return;
    }

    if (!linkedImplantFinIds.has(f.id) && isRealizedCashPayment(f)) {
      if (isExplicitOtherAcc) return;
      const isPosMethod =
        isExplicitPosAcc ||
        f.paymentMethod === 'pos' ||
        f.paymentMethod === 'card' ||
        (!f.paymentMethod && f.subType !== 'insurance_settlement');
      if (!isPosMethod) return;

      const bucket = resolvePosBucket(f.bankAccountId, f.bankAccountName);
      rawEvents.push({
        id: `pos-in-${f.id}`,
        dateKey: dk,
        time: f.occurredTime || '',
        direction: 'in',
        posAccountId: bucket.id,
        posAccountLabel: bucket.label,
        partyName: f.patientName || 'بیمار',
        title: f.title || 'دریافت با کارتخوان',
        refCode: f.transferRef || undefined,
        notes: f.notes || undefined,
        amount: amt,
        sourceFinancial: f,
      });
      return;
    }

    // Direct expense or refund explicitly paid from POS
    if (
      (f.kind === 'expense' && f.status === 'paid') ||
      (f.subType === 'refund' && f.status === 'paid')
    ) {
      if (isExplicitOtherAcc) return;
      const isPosPay =
        isExplicitPosAcc || f.paymentMethod === 'pos' || f.paymentMethod === 'card';
      if (!isPosPay) return;
      const bucket = resolvePosBucket(f.bankAccountId, f.bankAccountName);
      rawEvents.push({
        id: `pos-exp-${f.id}`,
        dateKey: dk,
        time: f.occurredTime || '',
        direction: 'expense_out',
        posAccountId: bucket.id,
        posAccountLabel: bucket.label,
        partyName: f.vendorName || f.patientName || 'مطب',
        title: f.title || (f.subType === 'refund' ? 'استرداد از پوز' : 'پرداخت مستقیم از پوز'),
        refCode: f.transferRef || undefined,
        notes: f.notes || undefined,
        amount: amt,
        sourceFinancial: f,
      });
    }
  });

  // Sort chronologically (oldest -> newest) so runningBalance is strictly accurate by date/time
  rawEvents.sort((a, b) => {
    const dc = (a.dateKey || '').localeCompare(b.dateKey || '');
    if (dc !== 0) return dc;
    const tc = (a.time || '').localeCompare(b.time || '');
    if (tc !== 0) return tc;
    // Within same date & no time: inflows first, then outflows
    if (a.direction === 'in' && b.direction !== 'in') return -1;
    if (a.direction !== 'in' && b.direction === 'in') return 1;
    return a.id.localeCompare(b.id);
  });

  const destMap = new Map<string, PosDestinationSummary>();
  let totalPosInflowAllTime = 0;
  let totalTransferredOutAllTime = 0;
  let totalDirectExpensesAllTime = 0;
  let periodPosInflow = 0;
  let periodTransferredOut = 0;
  let periodDirectExpenses = 0;
  let running = 0;
  const entriesChronological: PosLedgerEntry[] = [];

  for (const ev of rawEvents) {
    const term = ensureTerminalRow({
      id: ev.posAccountId,
      label: ev.posAccountLabel,
      bankName: posAccountMap.get(ev.posAccountId)?.bankName || 'پوز مطب',
      terminalId: posAccountMap.get(ev.posAccountId)?.terminalId,
    });
    const inPeriod = matchesPeriod(ev.dateKey);

    if (ev.direction === 'in') {
      term.totalInflow += ev.amount;
      if (inPeriod) term.periodInflow += ev.amount;
    } else if (ev.direction === 'transfer_out') {
      term.totalTransferredOut += ev.amount;
      if (inPeriod) term.periodTransferredOut += ev.amount;
    } else {
      term.totalDirectExpenses += ev.amount;
      if (inPeriod) term.periodDirectExpenses += ev.amount;
    }
    term.txCount += 1;

    if (accountFilterId !== 'all' && ev.posAccountId !== accountFilterId) {
      continue;
    }

    if (ev.direction === 'in') {
      running += ev.amount;
      totalPosInflowAllTime += ev.amount;
      if (inPeriod) periodPosInflow += ev.amount;
    } else if (ev.direction === 'transfer_out') {
      running -= ev.amount;
      totalTransferredOutAllTime += ev.amount;
      if (inPeriod) periodTransferredOut += ev.amount;

      if (inPeriod || periodMode === 'all') {
        const destName = (ev.destinationAccount || 'حساب دیگر خودم').trim();
        const prev = destMap.get(destName);
        if (!prev) {
          destMap.set(destName, {
            destinationAccount: destName,
            totalTransferred: ev.amount,
            transferCount: 1,
            lastDateKey: ev.dateKey,
          });
        } else {
          prev.totalTransferred += ev.amount;
          prev.transferCount += 1;
          if (ev.dateKey > prev.lastDateKey) prev.lastDateKey = ev.dateKey;
        }
      }
    } else {
      running -= ev.amount;
      totalDirectExpensesAllTime += ev.amount;
      if (inPeriod) periodDirectExpenses += ev.amount;
    }

    if (inPeriod) {
      entriesChronological.push({
        ...ev,
        runningBalance: running,
      });
    }
  }

  // Known destinations across ALL time for 1-tap quick-select
  const knownDestSet = new Set<string>();
  financials.forEach((f) => {
    if (f.subType === 'pos_transfer' && f.transferToAccount?.trim()) {
      knownDestSet.add(f.transferToAccount.trim());
    }
  });
  accounts
    .filter((a) => a.kind === 'bank_account')
    .forEach((a) => knownDestSet.add(`${a.label} (${a.bankName})`));

  const terminals = Array.from(terminalMap.values()).map((t) => ({
    ...t,
    remainingBalance: t.totalInflow - t.totalTransferredOut - t.totalDirectExpenses,
  }));

  const destinations = Array.from(destMap.values()).sort(
    (a, b) => b.totalTransferred - a.totalTransferred
  );

  // Reverse so newest transactions appear at the top with exact runningBalance preserved
  const entries = entriesChronological.reverse();

  return {
    totalPosInflowAllTime,
    totalTransferredOutAllTime,
    totalDirectExpensesAllTime,
    remainingPosBalanceAllTime:
      totalPosInflowAllTime - totalTransferredOutAllTime - totalDirectExpensesAllTime,
    periodPosInflow,
    periodTransferredOut,
    periodDirectExpenses,
    terminals,
    destinations,
    knownDestinations: Array.from(knownDestSet),
    entries,
  };
}



