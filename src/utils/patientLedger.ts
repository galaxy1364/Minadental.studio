import { FinancialItem, ImplantCase, Treatment } from '../types/clinic';
import { formatTreatmentInvoiceDetail } from './treatmentInvoiceDetail';

export interface PatientLedgerEntry {
  id: string;
  dateKey: string;
  orderRank: number;
  kind: 'treatment' | 'payment' | 'check_cleared';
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

/**
 * Computes an exact running clinical + financial ledger for a patient:
 * - Treatments in status 'planned' (طرح درمان پیشنهادی / پیش‌فاکتور) do NOT charge active debt until started/completed.
 * - For active treatments ('in_progress' | 'completed'), patient debit = max(0, finalPrice - insuranceShare).
 * - Standalone receipts & cleared checks reduce the running balance at their date.
 */
export function buildPatientRunningLedger(params: {
  treatments: Treatment[];
  financials: FinancialItem[];
  implants?: ImplantCase[];
  fallbackDateKey: string;
}): PatientLedgerResult {
  const { treatments, financials, implants = [], fallbackDateKey } = params;

  type RawEvent = Omit<PatientLedgerEntry, 'runningBalance'>;
  const rawEvents: RawEvent[] = [];

  let totalInsuranceShare = 0;
  let plannedEstimateTotal = 0;
  let plannedCount = 0;

  treatments.forEach((t, idx) => {
    const grossFee = Math.max(0, t.finalPrice || 0);
    const insShare = Math.min(grossFee, Math.max(0, t.insuranceShare || 0));

    if (t.status === 'planned') {
      plannedCount += 1;
      plannedEstimateTotal += Math.max(0, grossFee - insShare);
      return;
    }

    totalInsuranceShare += insShare;
    const patientFee = Math.max(0, grossFee - insShare);
    const paidOnVisit = Math.max(0, t.paidAmount || 0);

    const formatted = formatTreatmentInvoiceDetail(t);

    rawEvents.push({
      id: `led-trt-${t.id}`,
      dateKey: t.dateKey || fallbackDateKey,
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

  const standaloneImplants = implants.filter(
    (im) =>
      !treatments.some(
        (t) =>
          t.toothPalmer === im.toothPalmer &&
          (String(t.title || '').includes('ایمپلنت') || String(t.serviceId || '').includes('imp'))
      )
  );
  const linkedImplantFinIds = new Set<string>();

  standaloneImplants.forEach((im, idx) => {
    const itemsFee = (im.surgeryItems || []).reduce(
      (s, it) => s + Math.max(0, Number(it.patientFee || 0)),
      0
    );
    const impTotal = Math.max(im.totalCost || 0, itemsFee);
    if (im.stage === 'planned') {
      plannedCount += 1;
      plannedEstimateTotal += impTotal;
      return;
    }
    const sessionsPaid = (im.sessionPayments || []).reduce((s, sp) => {
      if (sp.linkedFinancialId) linkedImplantFinIds.add(sp.linkedFinancialId);
      return s + Math.max(0, Number(sp.amount || 0));
    }, 0);
    const impPaid = Math.max(im.paidAmount || 0, sessionsPaid);

    rawEvents.push({
      id: `led-imp-${im.id}`,
      dateKey: im.surgeryDateKey || fallbackDateKey,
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
      f.subType === 'insurance_settlement'
    ) {
      return;
    }
    if (f.subType === 'refund' && f.status === 'paid') {
      rawEvents.push({
        id: `led-ref-${f.id}`,
        dateKey: f.dueDateKey || f.issueDateKey || fallbackDateKey,
        orderRank: 250 + idx,
        kind: 'payment',
        toothPalmer: f.toothPalmer || '',
        title: f.title || 'استرداد وجه به بیمار',
        doctorName: f.doctorName || 'صندوق',
        notes: f.refundReason || 'عودت وجه',
        debit: Math.max(0, f.amount || 0),
        credit: 0,
      });
      return;
    }
    if (f.kind === 'payment' && f.status === 'paid') {
      rawEvents.push({
        id: `led-pay-${f.id}`,
        dateKey: f.dueDateKey || f.issueDateKey || fallbackDateKey,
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
        credit: Math.max(0, f.amount || 0),
      });
    } else if (f.kind === 'check' && f.status === 'paid') {
      rawEvents.push({
        id: `led-chk-${f.id}`,
        dateKey: f.spentDateKey || f.dueDateKey || fallbackDateKey,
        orderRank: 300 + idx,
        kind: 'check_cleared',
        toothPalmer: f.toothPalmer || '',
        title: `وصول چک ${f.checkNumber ? `#${f.checkNumber}` : f.title}`,
        doctorName: f.doctorName || 'صندوق',
        notes: f.endorsedTo ? `خرج‌شده به ${f.endorsedTo}` : f.bankName ? `بانک ${f.bankName}` : undefined,
        debit: 0,
        credit: Math.max(0, f.amount || 0),
      });
    }
  });

  rawEvents.sort((a, b) => {
    const cmp = a.dateKey.localeCompare(b.dateKey);
    if (cmp !== 0) return cmp;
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

