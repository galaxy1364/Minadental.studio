import { FinancialItem, ImplantCase, Treatment } from '../types/clinic';
import { getInstallmentRemainingAmount } from './guaranteeValidation';
import { partitionStandaloneImplants } from './implantDomain';
import { getJalaliKeyInTehran } from './jalali';
import { formatTreatmentInvoiceDetail } from './treatmentInvoiceDetail';

export interface PatientLedgerEntry {
  id: string;
  dateKey: string;
  occurredAtIso?: string;
  orderRank: number;
  kind: 'treatment' | 'payment' | 'check_cleared' | 'adjustment' | 'refund';
  toothPalmer: string;
  title: string;
  doctorName: string;
  notes?: string;
  /** Patient-payable fee added to patient's debit at this event (after excluding insurance share & planned proposals) */
  debit: number;
  /** Cash / card / transfer / cleared check / on-visit payment received at this event */
  credit: number;
  /** Exact patient balance immediately AFTER this transaction: >0 = بدهکار, <0 = بستانکار */
  runningBalance: number;
}

export interface PatientLedgerResult {
  /** Chronological oldest -> newest (best for audit verification) */
  chronological: PatientLedgerEntry[];
  /** Newest -> oldest (for quick card review) */
  newestFirst: PatientLedgerEntry[];
  totalCharges: number;
  totalInsuranceShare: number;
  totalPayments: number;
  finalBalance: number;
  plannedEstimateTotal: number;
  plannedCount: number;
}

export interface PatientDebtAsOfResult {
  asOfDateKey: string;
  totalCharges: number;
  totalPayments: number;
  /** Signed running balance (>0 بدهکار، <0 بستانکار) */
  balance: number;
  /** Non-negative receivable debt owed by patient on asOfDateKey */
  debtDue: number;
  /** Non-negative advance credit surplus held by patient on asOfDateKey */
  creditSurplus: number;
  /** Sum of unpaid installments whose dueDateKey <= asOfDateKey */
  overdueInstallmentsTotal: number;
  entryCount: number;
}

function safeNonNegAmount(raw: number | undefined | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function resolveEffectiveDateKey(explicitDateKey: string | undefined, occurredAtIso: string | undefined, fallbackDateKey: string): string {
  if (occurredAtIso) {
    const parsed = new Date(occurredAtIso);
    if (!Number.isNaN(parsed.getTime())) {
      return getJalaliKeyInTehran(parsed);
    }
  }
  const cleanExplicit = typeof explicitDateKey === 'string' ? explicitDateKey.trim() : '';
  return cleanExplicit || fallbackDateKey;
}

/**
 * Computes an exact running clinical + financial ledger for a patient:
 * - Treatments in status 'planned' (طرح درمان پیشنهادی / پیش‌فاکتور) do NOT charge active debt until started/completed.
 * - For active treatments ('in_progress' | 'completed'), patient debit = max(0, finalPrice - insuranceShare).
 * - Standalone receipts, cleared checks, refunds, and ledger adjustments update the running balance at their effective date.
 * - Optional `asOfDateKey` / `asOfTimestampIso` computes exact point-in-time historical balance (inclusive of Tehran midnight 23:59:59+03:30).
 */
export function buildPatientRunningLedger(params: {
  treatments: Treatment[];
  financials: FinancialItem[];
  implants?: ImplantCase[];
  fallbackDateKey: string;
  asOfDateKey?: string;
  asOfTimestampIso?: string | Date;
}): PatientLedgerResult {
  const {
    treatments,
    financials,
    implants = [],
    fallbackDateKey,
    asOfDateKey: explicitAsOfDateKey,
    asOfTimestampIso,
  } = params;

  const cutoffInstantMs =
    asOfTimestampIso !== undefined
      ? (asOfTimestampIso instanceof Date ? asOfTimestampIso : new Date(asOfTimestampIso)).getTime()
      : null;
  if (cutoffInstantMs !== null && Number.isNaN(cutoffInstantMs)) {
    throw new RangeError('Invalid asOfTimestampIso passed to buildPatientRunningLedger');
  }
  const effectiveAsOfDateKey =
    explicitAsOfDateKey ??
    (cutoffInstantMs !== null ? getJalaliKeyInTehran(cutoffInstantMs) : undefined);

  const isOnOrBeforeCutoff = (dateKey: string, occurredAtIso?: string): boolean => {
    if (cutoffInstantMs !== null && occurredAtIso) {
      const evMs = new Date(occurredAtIso).getTime();
      if (!Number.isNaN(evMs)) {
        return evMs <= cutoffInstantMs;
      }
    }
    if (effectiveAsOfDateKey) {
      return dateKey.localeCompare(effectiveAsOfDateKey) <= 0;
    }
    return true;
  };

  type RawEvent = Omit<PatientLedgerEntry, 'runningBalance'>;
  const rawEvents: RawEvent[] = [];

  let totalInsuranceShare = 0;
  let plannedEstimateTotal = 0;
  let plannedCount = 0;

  treatments.forEach((t, idx) => {
    const grossFee = safeNonNegAmount(t.finalPrice);
    const insShare = Math.min(grossFee, safeNonNegAmount(t.insuranceShare));
    const trtDateKey = (typeof t.dateKey === 'string' && t.dateKey.trim()) || fallbackDateKey;

    if (!isOnOrBeforeCutoff(trtDateKey)) {
      return;
    }

    if (t.status === 'planned') {
      plannedCount += 1;
      plannedEstimateTotal += Math.max(0, grossFee - insShare);
      return;
    }

    totalInsuranceShare += insShare;
    const patientFee = Math.max(0, grossFee - insShare);
    const paidOnVisit = safeNonNegAmount(t.paidAmount);

    const formatted = formatTreatmentInvoiceDetail(t);

    rawEvents.push({
      id: `led-trt-${t.id}`,
      dateKey: trtDateKey,
      orderRank: 100 + idx,
      kind: 'treatment',
      toothPalmer: t.toothPalmer || '',
      title: formatted.fullTitle,
      doctorName: t.doctorName || 'پزشک معالج',
      notes: formatted.detailSubtitle || undefined,
      debit: patientFee,
      credit: paidOnVisit,
    });
  });

  // Collect linked implant financial IDs across ALL implants so linked receipts are never double-counted
  const linkedImplantFinIds = new Set<string>();
  for (const im of implants) {
    for (const sp of im.sessionPayments || []) {
      if (sp.linkedFinancialId) linkedImplantFinIds.add(sp.linkedFinancialId);
    }
  }

  // 1-to-1 matching strictly against active (non-planned) implant treatments with normalized Palmer keys
  const { standaloneImplants, matchedImplantByTreatmentId } = partitionStandaloneImplants(
    implants,
    treatments
  );

  // If a matched active implant treatment carries a higher itemized total or paid sum than the treatment row,
  // fold the delta onto that treatment event so ledger balance aligns with ClinicContext.
  for (const [trtId, im] of matchedImplantByTreatmentId.entries()) {
    const ev = rawEvents.find((e) => e.id === `led-trt-${trtId}`);
    if (!ev) continue;
    const itemsFee = (im.surgeryItems || []).reduce(
      (s, it) => s + safeNonNegAmount(it.patientFee),
      0
    );
    const impTotal = Math.max(safeNonNegAmount(im.totalCost), itemsFee);
    const sessionsPaid = (im.sessionPayments || []).reduce(
      (s, sp) => s + safeNonNegAmount(sp.amount),
      0
    );
    const impPaid = Math.max(safeNonNegAmount(im.paidAmount), sessionsPaid);
    if (impTotal > ev.debit) ev.debit = impTotal;
    if (impPaid > ev.credit) ev.credit = impPaid;
  }

  standaloneImplants.forEach((im, idx) => {
    const itemsFee = (im.surgeryItems || []).reduce(
      (s, it) => s + safeNonNegAmount(it.patientFee),
      0
    );
    const impTotal = Math.max(safeNonNegAmount(im.totalCost), itemsFee);
    const impDateKey =
      (typeof im.surgeryDateKey === 'string' && im.surgeryDateKey.trim()) || fallbackDateKey;

    if (!isOnOrBeforeCutoff(impDateKey)) {
      return;
    }

    if (im.stage === 'planned') {
      plannedCount += 1;
      plannedEstimateTotal += impTotal;
      return;
    }
    const sessionsPaid = (im.sessionPayments || []).reduce(
      (s, sp) => s + safeNonNegAmount(sp.amount),
      0
    );
    const impPaid = Math.max(safeNonNegAmount(im.paidAmount), sessionsPaid);

    rawEvents.push({
      id: `led-imp-${im.id}`,
      dateKey: impDateKey,
      orderRank: 150 + idx,
      kind: 'treatment',
      toothPalmer: im.toothPalmer || '',
      title: `ایمپلنت ${im.brand}${im.implantSize ? ` (${im.implantSize})` : ''}`,
      doctorName: im.doctorName || 'پزشک جراح',
      notes: im.fixtureBarcode ? `بارکد فیکسچر: ${im.fixtureBarcode}` : im.notes || undefined,
      debit: impTotal,
      credit: impPaid,
    });
  });

  financials.forEach((f, idx) => {
    if (linkedImplantFinIds.has(f.id)) return;
    if (
      f.subType === 'shift_close' ||
      f.subType === 'credit_usage' ||
      f.subType === 'insurance_settlement' ||
      f.subType === 'pos_transfer'
    ) {
      return;
    }
    if (f.subType === 'refund' && f.status === 'paid') {
      const dateKey = resolveEffectiveDateKey(
        f.dueDateKey || f.issueDateKey,
        f.occurredAtIso,
        fallbackDateKey
      );
      if (!isOnOrBeforeCutoff(dateKey, f.occurredAtIso)) return;
      rawEvents.push({
        id: `led-ref-${f.id}`,
        dateKey,
        occurredAtIso: f.occurredAtIso,
        orderRank: 250 + idx,
        kind: 'refund',
        toothPalmer: f.toothPalmer || '',
        title: f.title || 'استرداد وجه به بیمار',
        doctorName: f.doctorName || 'صندوق',
        notes: f.refundReason || 'عودت وجه',
        debit: safeNonNegAmount(f.amount),
        credit: 0,
      });
      return;
    }
    if (f.subType === 'adjustment_debit' && f.status === 'paid') {
      const dateKey = resolveEffectiveDateKey(
        f.dueDateKey || f.issueDateKey,
        f.occurredAtIso,
        fallbackDateKey
      );
      if (!isOnOrBeforeCutoff(dateKey, f.occurredAtIso)) return;
      rawEvents.push({
        id: `led-adj-d-${f.id}`,
        dateKey,
        occurredAtIso: f.occurredAtIso,
        orderRank: 240 + idx,
        kind: 'adjustment',
        toothPalmer: f.toothPalmer || '',
        title: f.title || 'تعدیل بدهکار دفتر کل',
        doctorName: f.doctorName || 'حسابداری',
        notes: f.notes || 'تعدیل بدهکار',
        debit: safeNonNegAmount(f.amount),
        credit: 0,
      });
      return;
    }
    if (f.subType === 'adjustment_credit' && f.status === 'paid') {
      const dateKey = resolveEffectiveDateKey(
        f.dueDateKey || f.issueDateKey,
        f.occurredAtIso,
        fallbackDateKey
      );
      if (!isOnOrBeforeCutoff(dateKey, f.occurredAtIso)) return;
      rawEvents.push({
        id: `led-adj-c-${f.id}`,
        dateKey,
        occurredAtIso: f.occurredAtIso,
        orderRank: 245 + idx,
        kind: 'adjustment',
        toothPalmer: f.toothPalmer || '',
        title: f.title || 'تعدیل بستانکار دفتر کل',
        doctorName: f.doctorName || 'حسابداری',
        notes: f.notes || 'تعدیل بستانکار',
        debit: 0,
        credit: safeNonNegAmount(f.amount),
      });
      return;
    }
    if (f.kind === 'payment' && f.status === 'paid') {
      const dateKey = resolveEffectiveDateKey(
        f.dueDateKey || f.issueDateKey,
        f.occurredAtIso,
        fallbackDateKey
      );
      if (!isOnOrBeforeCutoff(dateKey, f.occurredAtIso)) return;
      rawEvents.push({
        id: `led-pay-${f.id}`,
        dateKey,
        occurredAtIso: f.occurredAtIso,
        orderRank: 200 + idx,
        kind: 'payment',
        toothPalmer: f.toothPalmer || '',
        title: f.title || 'پرداخت بیمار',
        doctorName: f.doctorName || 'پذیرش / صندوق',
        notes:
          f.paymentMethod === 'cash'
            ? 'پرداخت نقدی'
            : f.paymentMethod === 'transfer'
            ? 'کارت‌به‌کارت'
            : 'کارتخوان',
        debit: 0,
        credit: safeNonNegAmount(f.amount),
      });
    } else if (
      f.kind === 'check' &&
      f.status === 'paid' &&
      f.sayadiStatus !== 'bounced' &&
      f.sayadiStatus !== 'replaced'
    ) {
      const dateKey = resolveEffectiveDateKey(
        f.spentDateKey || f.dueDateKey,
        f.occurredAtIso,
        fallbackDateKey
      );
      if (!isOnOrBeforeCutoff(dateKey, f.occurredAtIso)) return;
      rawEvents.push({
        id: `led-chk-${f.id}`,
        dateKey,
        occurredAtIso: f.occurredAtIso,
        orderRank: 300 + idx,
        kind: 'check_cleared',
        toothPalmer: f.toothPalmer || '',
        title: `وصول چک ${f.checkNumber ? `#${f.checkNumber}` : f.title}`,
        doctorName: f.doctorName || 'صندوق',
        notes: f.endorsedTo ? `خرج‌شده به ${f.endorsedTo}` : f.bankName ? `بانک ${f.bankName}` : undefined,
        debit: 0,
        credit: safeNonNegAmount(f.amount),
      });
    }
  });

  rawEvents.sort((a, b) => {
    const cmp = a.dateKey.localeCompare(b.dateKey);
    if (cmp !== 0) return cmp;
    if (a.occurredAtIso && b.occurredAtIso) {
      const tCmp = a.occurredAtIso.localeCompare(b.occurredAtIso);
      if (tCmp !== 0) return tCmp;
    }
    return a.orderRank - b.orderRank;
  });

  let running = 0;
  let totalCharges = 0;
  let totalPayments = 0;

  const chronological: PatientLedgerEntry[] = rawEvents.map((ev) => {
    totalCharges += ev.debit;
    totalPayments += ev.credit;
    running += ev.debit - ev.credit;
    return {
      ...ev,
      runningBalance: running,
    };
  });

  return {
    chronological,
    newestFirst: [...chronological].reverse(),
    totalCharges,
    totalInsuranceShare,
    totalPayments,
    finalBalance: running,
    plannedEstimateTotal,
    plannedCount,
  };
}

/**
 * Computes exact patient debt as-of a Jalali date (or exact Asia/Tehran instant),
 * accounting for backdated/late payments, ledger adjustments, refunds, and overdue installments.
 */
export function computePatientDebtAsOfDate(params: {
  treatments: Treatment[];
  financials: FinancialItem[];
  implants?: ImplantCase[];
  asOfDateKey?: string;
  asOfTimestampIso?: string | Date;
  fallbackDateKey?: string;
}): PatientDebtAsOfResult {
  const resolvedAsOfKey =
    params.asOfDateKey ??
    (params.asOfTimestampIso !== undefined
      ? getJalaliKeyInTehran(params.asOfTimestampIso)
      : params.fallbackDateKey || getJalaliKeyInTehran(new Date()));

  const ledger = buildPatientRunningLedger({
    treatments: params.treatments,
    financials: params.financials,
    implants: params.implants,
    fallbackDateKey: params.fallbackDateKey || resolvedAsOfKey,
    asOfDateKey: params.asOfDateKey,
    asOfTimestampIso: params.asOfTimestampIso,
  });

  const overdueInstallmentsTotal = params.financials
    .filter(
      (f) =>
        f.kind === 'installment' &&
        (f.status === 'pending' || f.status === 'bounced') &&
        f.sayadiStatus !== 'replaced' &&
        (f.dueDateKey || '').localeCompare(resolvedAsOfKey) <= 0
    )
    .reduce((sum, f) => sum + getInstallmentRemainingAmount(f), 0);

  return {
    asOfDateKey: resolvedAsOfKey,
    totalCharges: ledger.totalCharges,
    totalPayments: ledger.totalPayments,
    balance: ledger.finalBalance,
    debtDue: Math.max(0, ledger.finalBalance),
    creditSurplus: Math.max(0, -ledger.finalBalance),
    overdueInstallmentsTotal,
    entryCount: ledger.chronological.length,
  };
}

export interface PatientDailyLedgerGroup {
  dateKey: string;
  entries: PatientLedgerEntry[];
  teeth: string[];
  workSummary: string[];
  dayCharges: number;
  dayPaid: number;
  endOfDayBalance: number;
}

/**
 * Groups chronological patient ledger entries by Jalali date so each day clearly shows:
 * - which teeth & procedures were performed on that date
 * - total charges and total payments made on that exact date
 * - exact remaining patient balance at the end of that date
 */
export function groupPatientLedgerByDate(
  chronological: PatientLedgerEntry[]
): PatientDailyLedgerGroup[] {
  const byDate = new Map<string, PatientDailyLedgerGroup>();
  for (const entry of chronological) {
    let group = byDate.get(entry.dateKey);
    if (!group) {
      group = {
        dateKey: entry.dateKey,
        entries: [],
        teeth: [],
        workSummary: [],
        dayCharges: 0,
        dayPaid: 0,
        endOfDayBalance: entry.runningBalance,
      };
      byDate.set(entry.dateKey, group);
    }
    group.entries.push(entry);
    if (entry.toothPalmer && !group.teeth.includes(entry.toothPalmer)) {
      group.teeth.push(entry.toothPalmer);
    }
    if (entry.title && !group.workSummary.includes(entry.title)) {
      group.workSummary.push(entry.title);
    }
    group.dayCharges += entry.debit;
    group.dayPaid += entry.credit;
    group.endOfDayBalance = entry.runningBalance;
  }
  return Array.from(byDate.values());
}

