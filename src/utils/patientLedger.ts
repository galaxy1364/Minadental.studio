import { FinancialItem, Treatment } from '../types/clinic';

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
  fallbackDateKey: string;
}): PatientLedgerResult {
  const { treatments, financials, fallbackDateKey } = params;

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

    const insNote = insShare > 0 ? `سهم بیمه: ${insShare.toLocaleString('en-US')} ت` : '';
    const combinedNotes = [t.notes, insNote].filter(Boolean).join(' · ');

    rawEvents.push({
      id: `led-trt-${t.id}`,
      dateKey: t.dateKey || fallbackDateKey,
      orderRank: 100 + idx,
      kind: 'treatment',
      toothPalmer: t.toothPalmer || '',
      title: t.diagnosis ? `${t.title} (${t.diagnosis})` : t.title,
      doctorName: t.doctorName || 'پزشک معالج',
      notes: combinedNotes || undefined,
      debit: patientFee,
      credit: paidOnVisit,
    });
  });

  financials.forEach((f, idx) => {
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
