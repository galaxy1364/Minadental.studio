import {
  ClinicExpenseCategory,
  FinancialItem,
  ImplantCase,
  LabOrder,
  SayadiCheckStatus,
  StaffMember,
  Treatment,
} from '../types/clinic';
import {
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
  DoctorLabLedgerSummary,
  ImplantItemShareRow,
} from './implantShareCalc';
import { parseJalaliKey } from './jalali';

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

