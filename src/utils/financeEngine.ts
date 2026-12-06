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
import { diffJalaliDays, parseJalaliKey } from './jalali';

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
  confirmed: 'تایید صیادی',
  deposited: 'واگذار به بانک',
  cleared: 'پاس‌شده',
  bounced: 'برگشتی / واخواست',
  replaced: 'جایگزین‌شده',
};

export const PAYMENT_METHOD_LABELS: Record<NonNullable<FinancialItem['paymentMethod']>, string> = {
  pos: 'کارتخوان (POS)',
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
      (t.patientId === im.patientId ||
        (Boolean(im.patientName?.trim()) &&
          t.patientName.trim() === im.patientName.trim())) &&
      t.toothPalmer === im.toothPalmer &&
      (t.title.includes('ایمپلنت') || t.serviceId.includes('imp'))
  );
}

export function getStandaloneActiveImplants(
  implants: ImplantCase[],
  treatments: Treatment[]
): ImplantCase[] {
  return implants.filter(
    (im) => im.stage !== 'planned' && !isImplantCoveredByTreatment(im, treatments)
  );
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
    .filter(
      (f) =>
        f.kind === 'payment' &&
        f.status === 'paid' &&
        f.subType !== 'credit_usage' &&
        f.subType !== 'shift_close' &&
        !linkedImplantFinIds.has(f.id)
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);
  const clearedChecksCollected = financials
    .filter(
      (f) => f.kind === 'check' && f.status === 'paid' && !linkedImplantFinIds.has(f.id)
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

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
        f.kind === 'payment' &&
        f.status === 'paid' &&
        f.subType !== 'credit_usage' &&
        f.subType !== 'shift_close' &&
        !linkedImplantFinIds.has(f.id) &&
        (f.dueDateKey === todayKey || f.issueDateKey === todayKey)
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const todayClearedCheckCollected = financials
    .filter(
      (f) =>
        f.kind === 'check' &&
        f.status === 'paid' &&
        !linkedImplantFinIds.has(f.id) &&
        (f.spentDateKey || f.dueDateKey) === todayKey
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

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
      f.status !== 'returned'
  );
  const expenseFinIds = new Set(realExpenses.map((f) => f.id));

  const totalPayrollExpenses = realExpenses
    .filter((f) => f.subType === 'payroll' || f.expenseCategory === 'payroll')
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const clinicManualExpenses = realExpenses.reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  // Lab orders not already booked as an expense record in financials
  const unbookedLabOrdersCost = labOrders
    .filter((l) => !l.linkedFinancialId || !expenseFinIds.has(l.linkedFinancialId))
    .reduce((s, l) => s + Math.max(0, l.cost || 0), 0);

  // Treatment labCost not already represented in labOrders
  const extraTreatmentLabCost = activeTreatments
    .filter(
      (t) =>
        (t.labCost || 0) > 0 &&
        !labOrders.some(
          (l) =>
            l.linkedTreatmentId === t.id ||
            (l.patientId === t.patientId &&
              l.toothPalmer === t.toothPalmer &&
              Math.abs((l.cost || 0) - (t.labCost || 0)) < 1000)
        )
    )
    .reduce((s, t) => s + Math.max(0, t.labCost || 0), 0);

  // Performed implant labCost not already in labOrders
  const extraImplantLabCost = implants
    .filter((im) => im.stage !== 'planned')
    .reduce((s, im) => {
      const econ = computeImplantCaseEconomics(im, staff);
      const performedLab = econ.itemRows
        .filter((r) => r.isPerformed && r.labCost > 0)
        .reduce((sub, r) => {
          const inLabOrders = labOrders.some(
            (l) =>
              l.patientId === im.patientId &&
              l.toothPalmer === im.toothPalmer &&
              Math.abs((l.cost || 0) - r.labCost) < 1000
          );
          return sub + (inLabOrders ? 0 : r.labCost);
        }, 0);
      return s + performedLab;
    }, 0);

  const totalLabCosts =
    unbookedLabOrdersCost + extraTreatmentLabCost + extraImplantLabCost;

  // Owner fixture costs (فقط هزینه فیکسچر با مطب است)
  const ownerFixtureCosts = implants
    .filter((im) => im.stage !== 'planned')
    .reduce(
      (s, im) =>
        s +
        computeImplantCaseEconomics(im, staff)
          .itemRows.filter((r) => r.isPerformed)
          .reduce((sub, r) => sub + r.fixtureOwnerCost, 0),
      0
    );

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
      (f) => f.kind === 'installment' && (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);
  const pendingPromissoryTotal = financials
    .filter(
      (f) =>
        f.kind === 'promissory_note' && (f.status === 'pending' || f.status === 'bounced')
    )
    .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);
  const pendingCashInstrumentsTotal =
    pendingChecksTotal + pendingInstallmentsTotal + pendingPromissoryTotal;

  const heldGuaranteesTotal = financials
    .filter((f) => f.kind === 'guarantee_check' && f.status === 'pending')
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

  // 6. Total active patient debt (net of insurance share, receipts, cleared checks, refunds)
  const totalActiveCharges =
    activeTreatments.reduce((s, t) => {
      const gross = Math.max(0, t.finalPrice || 0);
      const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
      return s + Math.max(0, gross - ins);
    }, 0) + standaloneImplants.reduce((s, im) => s + getImplantTotalFee(im), 0);

  const totalPatientDebt = Math.max(0, totalActiveCharges - Math.max(0, totalCollected - totalRefunds));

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

  financials.forEach((f) => {
    if (linkedImplantFinIds.has(f.id)) return;
    if (f.kind === 'payment' && f.status === 'paid') {
      addIfInMonth(f.dueDateKey || f.issueDateKey, Math.max(0, f.amount || 0));
    } else if (f.kind === 'check' && f.status === 'paid') {
      addIfInMonth(f.spentDateKey || f.dueDateKey, Math.max(0, f.amount || 0));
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
  docLabRow?: DoctorLabLedgerSummary;
}

export function isDoctorPayoutExpense(f: FinancialItem, docName: string): boolean {
  if (f.kind !== 'expense') return false;
  const docMatch =
    (f.doctorName && f.doctorName.trim() === docName.trim()) ||
    f.title.includes(docName.trim());
  if (!docMatch) return false;
  return (
    f.title.includes('تسویه پزشک') ||
    f.title.includes('پرداخت سهم پزشک') ||
    f.title.includes('حق‌الزحمه پزشک')
  );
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
  const perDoctorLabLedger = computePerDoctorLabLedger(
    periodLabOrders,
    implants,
    treatments.filter((t) => inPeriod(t.dateKey)),
    staff
  );

  const allImplantEconomics = implants.map((im) => ({
    im,
    econ: computeImplantCaseEconomics(im, staff),
  }));

  return docs.map((doc) => {
    const docNameTrim = doc.name.trim();
    const isOwnerDoc = doc.shareModel === 'owner_full' || doc.role === 'admin';

    const docTrts = treatments.filter(
      (t) =>
        (t.doctorId === doc.id || t.doctorName.trim() === docNameTrim) &&
        inPeriod(t.dateKey)
    );

    const completedTrts = docTrts.filter((t) => t.status === 'completed');
    const inProgressTrts = docTrts.filter((t) => t.status !== 'completed');

    const trtGross = completedTrts.reduce((s, t) => s + Math.max(0, t.finalPrice || 0), 0);
    const inProgressGross = inProgressTrts.reduce(
      (s, t) => s + Math.max(0, t.finalPrice || 0),
      0
    );
    const trtLabDirect = completedTrts.reduce(
      (s, t) => s + Math.max(0, t.labCost || 0),
      0
    );
    const materials = completedTrts.reduce(
      (s, t) => s + Math.max(0, t.materialCost ?? 0),
      0
    );
    const other = completedTrts.reduce((s, t) => s + Math.max(0, t.otherCost ?? 0), 0);
    const discount = completedTrts.reduce((s, t) => s + Math.max(0, t.discount || 0), 0);

    // Extra non-implant labOrders for this doctor not already inside completedTrts.labCost
    const docLabRow = perDoctorLabLedger.find((r) => r.doctorName === docNameTrim);
    const extraNonImplantLabOrders = periodLabOrders
      .filter((l) => {
        if ((l.doctorName || '').trim() !== docNameTrim) return false;
        // Skip orders already counted in completedTrts.labCost
        const coveredByTrt = completedTrts.some(
          (t) =>
            t.id === l.linkedTreatmentId ||
            (t.patientId === l.patientId &&
              t.toothPalmer === l.toothPalmer &&
              t.labCost > 0)
        );
        if (coveredByTrt) return false;
        // Skip orders already counted as implant prosthetic labCost inside implant itemRows
        const coveredByImplant = implants.some(
          (im) =>
            im.patientId === l.patientId &&
            im.toothPalmer === l.toothPalmer &&
            (l.workType.includes('ایمپلنت') ||
              (im.surgeryItems || []).some(
                (it) => Math.abs((it.labCost || 0) - (l.cost || 0)) < 1000
              ))
        );
        if (coveredByImplant) return false;
        return true;
      })
      .reduce((s, l) => s + Math.max(0, l.cost || 0), 0);

    const trtLabTotal = trtLabDirect + extraNonImplantLabOrders;
    const trtNet = Math.max(0, trtGross - trtLabTotal - materials - other);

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

    // Multi-doctor Implant stage rows assigned to this doctor in period
    const docImplantItems: DoctorImplantStageEntry[] = allImplantEconomics.flatMap(
      ({ im, econ }) =>
        econ.itemRows
          .filter(
            (r) =>
              r.item.doctorName.trim() === docNameTrim &&
              inPeriod(r.dateKey || im.surgeryDateKey)
          )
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

    const implantGross = performedImplantItems.reduce(
      (s, x) => s + x.row.patientFee,
      0
    );
    const pendingImplantGross = pendingImplantItems.reduce(
      (s, x) => s + x.row.patientFee,
      0
    );
    const implantLab = performedImplantItems.reduce((s, x) => s + x.row.labCost, 0);
    // Note: computeSingleImplantItemShare ALREADY deducts fixtureOwnerCost ONCE for owner_full/admin
    // and NEVER deducts fixtureOwnerCost for associate doctors.
    const implantDoctorShare = performedImplantItems.reduce(
      (s, x) => s + x.row.doctorShare,
      0
    );

    // Clinic Owner bears fixture costs across all performed implant surgeries in period
    // and receives ownerNetShare (already net of associate share + lab + fixture cost!) from associates' stages
    const ownerFixtureCostBorne = isOwnerDoc
      ? allImplantEconomics.reduce(
          (s, { im, econ }) =>
            s +
            econ.itemRows
              .filter((r) => r.isPerformed && inPeriod(r.dateKey || im.surgeryDateKey))
              .reduce((sub, r) => sub + r.fixtureOwnerCost, 0),
          0
        )
      : 0;

    const ownerShareFromAssociateImplants = isOwnerDoc
      ? allImplantEconomics.reduce(
          (s, { im, econ }) =>
            s +
            econ.itemRows
              .filter(
                (r) =>
                  r.isPerformed &&
                  r.item.doctorName.trim() !== docNameTrim &&
                  inPeriod(r.dateKey || im.surgeryDateKey)
              )
              .reduce((sub, r) => sub + r.ownerNetShare, 0),
          0
        )
      : 0;

    // Informational only: how much patient debt remains on this doctor's completed works (clinic owns this debt)
    const patientDebtToClinicOnDocWorks = completedTrts.reduce((s, t) => {
      const ins = Math.min(t.finalPrice, Math.max(0, t.insuranceShare || 0));
      return s + Math.max(0, Math.max(0, t.finalPrice - ins) - (t.paidAmount || 0));
    }, 0);

    const completedCount = completedTrts.length + performedImplantItems.length;
    const inProgressCount = inProgressTrts.length + pendingImplantItems.length;

    const totalLabForDoctor = trtLabTotal + implantLab;
    const gross = trtGross + implantGross;
    const pendingGross = inProgressGross + pendingImplantGross;

    // Net base for display:
    // For associates: gross - lab - materials - other (fixture cost is NEVER deducted from associates!)
    // For owner: gross - lab - materials - other - ownerOwnFixtureCost
    const ownerOwnFixtureCost = isOwnerDoc
      ? performedImplantItems.reduce((s, x) => s + x.row.fixtureOwnerCost, 0)
      : 0;
    const net = Math.max(
      0,
      gross - totalLabForDoctor - materials - other - ownerOwnFixtureCost
    );

    // Exact doctorShare (NO double fixture deduction!)
    const doctorShare = Math.max(
      0,
      Math.round(trtDoctorShare + implantDoctorShare + ownerShareFromAssociateImplants)
    );

    // Payouts already disbursed to this doctor in period
    const doctorPaidOut = financials
      .filter(
        (f) =>
          isDoctorPayoutExpense(f, docNameTrim) &&
          inPeriod(f.dueDateKey || f.issueDateKey)
      )
      .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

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

  // 1. Direct treatment payments on dateKey
  activeTreatments
    .filter((t) => t.dateKey === dateKey && (t.paidAmount || 0) > 0)
    .forEach((t) => {
      const amt = Math.max(0, t.paidAmount || 0);
      posTotal += amt;
      entries.push({
        id: `reg-trt-${t.id}`,
        direction: 'in',
        title: t.title,
        partyName: t.patientName,
        method: 'pos',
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
    if (f.subType === 'shift_close') return;
    if (linkedImplantFinIds.has(f.id)) return;
    const fDate = f.spentDateKey || f.dueDateKey || f.issueDateKey;
    if (fDate !== dateKey) return;

    if (f.kind === 'payment' && f.status === 'paid' && f.subType !== 'credit_usage') {
      const amt = Math.max(0, f.amount || 0);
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
    } else if (f.kind === 'check' && f.status === 'paid') {
      const amt = Math.max(0, f.amount || 0);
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
          f.kind === 'payment' &&
          f.status === 'paid' &&
          f.subType !== 'credit_usage' &&
          f.subType !== 'shift_close' &&
          f.subType !== 'insurance_settlement' &&
          !linkedImplantFinIds.has(f.id) &&
          inRange(f.dueDateKey || f.issueDateKey)
      )
      .reduce((s, f) => s + Math.max(0, f.amount || 0), 0) +
    financials
      .filter(
        (f) =>
          f.kind === 'check' &&
          f.status === 'paid' &&
          !linkedImplantFinIds.has(f.id) &&
          inRange(f.spentDateKey || f.dueDateKey)
      )
      .reduce((s, f) => s + Math.max(0, f.amount || 0), 0);

  const totalRevenue = treatmentAndImplantCash + receiptsAndChecksCash + insuranceCollected;

  // Associate doctor shares accrued in period
  const monthsToSum =
    periodMode === 'month'
      ? [jm]
      : periodMode === 'quarter'
      ? [(jq - 1) * 3 + 1, (jq - 1) * 3 + 2, (jq - 1) * 3 + 3]
      : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const associateDoctorShares = monthsToSum.reduce((total, m) => {
    const rows = computeDoctorSharesReport({
      staff,
      treatments,
      implants,
      labOrders,
      financials,
      scope: 'month',
      perfYear: jy,
      perfMonth: m,
    });
    return (
      total +
      rows
        .filter((r) => r.doc.role !== 'admin' && r.doc.shareModel !== 'owner_full')
        .reduce((s, r) => s + r.doctorShare, 0)
    );
  }, 0);

  const periodExpenses = financials.filter(
    (f) =>
      f.kind === 'expense' &&
      f.subType !== 'shift_close' &&
      f.subType !== 'refund' &&
      f.status !== 'returned' &&
      inRange(f.dueDateKey || f.issueDateKey)
  );
  const expenseIds = new Set(periodExpenses.map((f) => f.id));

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
        !labOrders.some(
          (l) =>
            l.linkedTreatmentId === t.id ||
            (l.patientId === t.patientId && l.toothPalmer === t.toothPalmer)
        )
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
    const s = String(v ?? '').replace(/"/g, '""');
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
  pos: 'دستگاه کارتخوان (POS)',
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

  patients.forEach((p) => {
    const info = getPatientDebtInfo(p.id, p.fullName, p.phone);
    if (info.totalDebt <= 0) return;
    const row = computeSinglePatientAging({
      patient: p,
      treatments,
      implants,
      financials,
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

  const findDoctor = (name: string, id?: string): StaffMember | undefined =>
    staff.find((s) => (id && s.id === id) || s.name.trim() === name.trim());

  const calcDoctorShare = (doc: StaffMember | undefined, revenue: number, labCost: number): number => {
    if (!doc || doc.role === 'admin' || doc.shareModel === 'owner_full') return 0;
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
      const svc = services.find((s) => s.id === t.serviceId || s.title === t.title);
      const linkedLab = labOrders.find(
        (l) =>
          l.linkedTreatmentId === t.id ||
          (l.patientId === t.patientId && l.toothPalmer && l.toothPalmer === t.toothPalmer)
      );
      const revenue = Math.max(0, t.finalPrice || 0);
      const labCost = Math.max(t.labCost || 0, linkedLab?.cost || 0);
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
    if (f.subType === 'shift_close' || f.subType === 'credit_usage') return;
    if (linkedImplantFinIds.has(f.id)) return;
    const dk = f.spentDateKey || f.dueDateKey || f.issueDateKey;
    if (!inQuarter(dk)) return;

    if (f.kind === 'payment' && f.status === 'paid') {
      const amt = Math.max(0, f.amount || 0);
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
    } else if (f.kind === 'check' && f.status === 'paid') {
      const amt = Math.max(0, f.amount || 0);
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



