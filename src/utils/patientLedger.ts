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
  /** Treatment charge added to patient's debit at this event */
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
  totalPayments: number;
  finalBalance: number;
}

/**
 * Computes an exact running clinical + financial ledger for a patient:
 * - Every treatment logs its fee (`debit`), any payment made at the same session (`credit`), and the exact running balance immediately after that treatment.
 * - Every subsequent standalone payment receipt (`kind === 'payment' && status === 'paid'`) or cleared spendable check (`kind === 'check' && status === 'paid'`) reduces the running balance at its date.
 * - Subsequent treatments immediately recalculate and show the updated running balance right after them.
 */
export function buildPatientRunningLedger(params: {
  treatments: Treatment[];
  financials: FinancialItem[];
  fallbackDateKey: string;
}): PatientLedgerResult {
  const { treatments, financials, fallbackDateKey } = params;

  type RawEvent = Omit<PatientLedgerEntry, 'runningBalance'>;
  const rawEvents: RawEvent[] = [];

  treatments.forEach((t, idx) => {
    const fee = Math.max(0, t.finalPrice || 0);
    const paidOnVisit = Math.max(0, t.paidAmount || 0);
    rawEvents.push({
      id: `led-trt-${t.id}`,
      dateKey: t.dateKey || fallbackDateKey,
      orderRank: 100 + idx,
      kind: 'treatment',
      toothPalmer: t.toothPalmer || '',
      title: t.diagnosis ? `${t.title} (${t.diagnosis})` : t.title,
      doctorName: t.doctorName || 'پزشک معالج',
      notes: t.notes || undefined,
      debit: fee,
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
    totalPayments,
    finalBalance: running,
  };
}
