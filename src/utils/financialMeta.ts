import {
  ClinicExpenseCategory,
  FinancialCheckStage,
  FinancialItem,
  FinancialSubType,
  SayadiCheckStatus,
} from '../types/clinic';

const META_MARKER = '\n[MINADENTAL_FIN_META]:';

interface FinancialPackedMeta {
  subType?: FinancialSubType;
  issueDateKey?: string;
  paymentMethod?: FinancialItem['paymentMethod'];
  bankAccountId?: string;
  bankAccountName?: string;
  checkStage?: FinancialCheckStage;
  sayadiId?: string;
  sayadiStatus?: SayadiCheckStatus;
  depositedBank?: string;
  bounceReason?: string;
  replacedByCheckId?: string;
  isOnAccount?: boolean;
  endorsedTo?: string;
  spentDateKey?: string;
  backedTotalAmount?: number;
  guaranteeCheckId?: string;
  guarantorName?: string;
  guarantorPhone?: string;
  installmentTotalCount?: number;
  installmentPaidCount?: number;
  installmentAmountEach?: number;
  installmentPlanId?: string;
  expenseCategory?: ClinicExpenseCategory;
  isRecurringExpense?: boolean;
  recurringDay?: number;
  staffMemberId?: string;
  payrollMonthKey?: string;
  refundReason?: string;
  linkedTreatmentId?: string;
  linkedLabOrderId?: string;
  linkedPurchaseOrderId?: string;
  vendorName?: string;
  shiftName?: string;
  shiftHandoverTo?: string;
  shiftPosTotal?: number;
  shiftTransferTotal?: number;
  shiftCashTotal?: number;
  shiftCheckTotal?: number;
  shiftRefundTotal?: number;
  shiftExpenseCashTotal?: number;
  shiftExpectedCash?: number;
  shiftCountedCash?: number;
  shiftVariance?: number;
  receiptPhotoDataUrl?: string;
}

export function packFinancialNotesForSql(f: Partial<FinancialItem>): string {
  const cleanNotes = stripMetaFromNotes(String(f.notes ?? ''));
  const meta: FinancialPackedMeta = {};
  if (f.subType && f.subType !== 'standard') meta.subType = f.subType;
  if (f.issueDateKey) meta.issueDateKey = f.issueDateKey;
  if (f.paymentMethod) meta.paymentMethod = f.paymentMethod;
  if (f.bankAccountId) meta.bankAccountId = f.bankAccountId;
  if (f.bankAccountName) meta.bankAccountName = f.bankAccountName;
  if (f.checkStage) meta.checkStage = f.checkStage;
  if (f.sayadiId) meta.sayadiId = f.sayadiId;
  if (f.sayadiStatus) meta.sayadiStatus = f.sayadiStatus;
  if (f.depositedBank) meta.depositedBank = f.depositedBank;
  if (f.bounceReason) meta.bounceReason = f.bounceReason;
  if (f.replacedByCheckId) meta.replacedByCheckId = f.replacedByCheckId;
  if (f.isOnAccount) meta.isOnAccount = true;
  if (f.endorsedTo) meta.endorsedTo = f.endorsedTo;
  if (f.spentDateKey) meta.spentDateKey = f.spentDateKey;
  if (typeof f.backedTotalAmount === 'number' && f.backedTotalAmount > 0) {
    meta.backedTotalAmount = f.backedTotalAmount;
  }
  if (f.guaranteeCheckId) meta.guaranteeCheckId = f.guaranteeCheckId;
  if (f.guarantorName) meta.guarantorName = f.guarantorName;
  if (f.guarantorPhone) meta.guarantorPhone = f.guarantorPhone;
  if (typeof f.installmentTotalCount === 'number') {
    meta.installmentTotalCount = f.installmentTotalCount;
  }
  if (typeof f.installmentPaidCount === 'number') {
    meta.installmentPaidCount = f.installmentPaidCount;
  }
  if (typeof f.installmentAmountEach === 'number') {
    meta.installmentAmountEach = f.installmentAmountEach;
  }
  if (f.installmentPlanId) meta.installmentPlanId = f.installmentPlanId;
  if (f.expenseCategory) meta.expenseCategory = f.expenseCategory;
  if (f.isRecurringExpense) meta.isRecurringExpense = true;
  if (typeof f.recurringDay === 'number') meta.recurringDay = f.recurringDay;
  if (f.staffMemberId) meta.staffMemberId = f.staffMemberId;
  if (f.payrollMonthKey) meta.payrollMonthKey = f.payrollMonthKey;
  if (f.refundReason) meta.refundReason = f.refundReason;
  if (f.linkedTreatmentId) meta.linkedTreatmentId = f.linkedTreatmentId;
  if (f.linkedLabOrderId) meta.linkedLabOrderId = f.linkedLabOrderId;
  if (f.linkedPurchaseOrderId) meta.linkedPurchaseOrderId = f.linkedPurchaseOrderId;
  if (f.vendorName) meta.vendorName = f.vendorName;
  if (f.shiftName) meta.shiftName = f.shiftName;
  if (f.shiftHandoverTo) meta.shiftHandoverTo = f.shiftHandoverTo;
  if (typeof f.shiftPosTotal === 'number') meta.shiftPosTotal = f.shiftPosTotal;
  if (typeof f.shiftTransferTotal === 'number') meta.shiftTransferTotal = f.shiftTransferTotal;
  if (typeof f.shiftCashTotal === 'number') meta.shiftCashTotal = f.shiftCashTotal;
  if (typeof f.shiftCheckTotal === 'number') meta.shiftCheckTotal = f.shiftCheckTotal;
  if (typeof f.shiftRefundTotal === 'number') meta.shiftRefundTotal = f.shiftRefundTotal;
  if (typeof f.shiftExpenseCashTotal === 'number') meta.shiftExpenseCashTotal = f.shiftExpenseCashTotal;
  if (typeof f.shiftExpectedCash === 'number') meta.shiftExpectedCash = f.shiftExpectedCash;
  if (typeof f.shiftCountedCash === 'number') meta.shiftCountedCash = f.shiftCountedCash;
  if (typeof f.shiftVariance === 'number') meta.shiftVariance = f.shiftVariance;
  if (f.receiptPhotoDataUrl) meta.receiptPhotoDataUrl = f.receiptPhotoDataUrl;

  if (Object.keys(meta).length === 0) return cleanNotes;
  return `${cleanNotes}${META_MARKER}${JSON.stringify(meta)}`;
}

export function stripMetaFromNotes(rawNotes: string): string {
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return rawNotes;
  return rawNotes.slice(0, idx).trimEnd();
}


const protectedLinks = ['linkedTreatmentId', 'guaranteeCheckId', 'linkedLabOrderId', 'linkedPurchaseOrderId', 'replacedByCheckId'] as const;

function parseFinancialPackedMeta(rawNotes: string): FinancialPackedMeta {
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return {};
  try {
    const value: unknown = JSON.parse(rawNotes.slice(idx + META_MARKER.length));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('shape');
    const meta = value as Record<string, unknown>;
    for (const key of [...protectedLinks, 'vendorName', 'sayadiId', 'sayadiStatus'] as const) {
      const field = meta[key];
      if (field !== undefined && (typeof field !== 'string' || (key !== 'vendorName' && field !== field.trim()))) throw Error('field');
    }
    return value as FinancialPackedMeta;
  } catch {
    throw Error('CONFLICT_FINANCIAL_METADATA_REVIEW');
  }
}

/** Mutation-only hold: never silently erase a corrupt or previously linked financial record. */
export function assertFinancialMetadataMutationAllowed(previous: Partial<FinancialItem> | null, next: Partial<FinancialItem> | null) {
  if (next && String(next.notes ?? '').includes(META_MARKER)) throw Error('INVALID_FINANCIAL_METADATA');
  if (next) {
    // Preserve the established reference-validation API contract for malformed IDs.
    for (const key of protectedLinks) {
      const field = next[key];
      if (field !== undefined && (typeof field !== 'string' || field !== field.trim())) throw Error('INVALID_FINANCIAL_REFERENCE');
    }
    if (next.vendorName !== undefined && typeof next.vendorName !== 'string') throw Error('INVALID_FINANCIAL_METADATA');
  }
  if (!previous) return;
  const meta = parseFinancialPackedMeta(String(previous.notes ?? ''));
  if (!next) return;
  for (const key of protectedLinks) {
    const stored = meta[key] ?? previous[key];
    if (stored && next[key] !== stored) throw Error('CONFLICT_FINANCIAL_METADATA_REVIEW');
  }
  if ((meta.vendorName ?? previous.vendorName) && !next.vendorName) throw Error('CONFLICT_FINANCIAL_METADATA_REVIEW');
}

export function unpackFinancialItem<T extends Partial<FinancialItem> & { notes?: string }>(row: T): T {
  const rawNotes = String(row.notes ?? '');
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return row;

  const cleanNotes = rawNotes.slice(0, idx).trimEnd();
  let parsed: FinancialPackedMeta = {};
  try {
    parsed = parseFinancialPackedMeta(rawNotes);
  } catch {
    return { ...row, notes: cleanNotes };
  }

  return {
    ...row,
    subType: row.subType ?? parsed.subType,
    issueDateKey: row.issueDateKey ?? parsed.issueDateKey,
    paymentMethod: row.paymentMethod ?? parsed.paymentMethod,
    bankAccountId: row.bankAccountId ?? parsed.bankAccountId,
    bankAccountName: row.bankAccountName ?? parsed.bankAccountName,
    checkStage: row.checkStage ?? parsed.checkStage,
    sayadiId: row.sayadiId ?? parsed.sayadiId,
    sayadiStatus: row.sayadiStatus ?? parsed.sayadiStatus,
    depositedBank: row.depositedBank ?? parsed.depositedBank,
    bounceReason: row.bounceReason ?? parsed.bounceReason,
    replacedByCheckId: row.replacedByCheckId ?? parsed.replacedByCheckId,
    isOnAccount: row.isOnAccount ?? parsed.isOnAccount,
    endorsedTo: row.endorsedTo ?? parsed.endorsedTo,
    spentDateKey: row.spentDateKey ?? parsed.spentDateKey,
    backedTotalAmount: row.backedTotalAmount ?? parsed.backedTotalAmount,
    guaranteeCheckId: row.guaranteeCheckId ?? parsed.guaranteeCheckId,
    guarantorName: row.guarantorName ?? parsed.guarantorName,
    guarantorPhone: row.guarantorPhone ?? parsed.guarantorPhone,
    installmentTotalCount: row.installmentTotalCount ?? parsed.installmentTotalCount,
    installmentPaidCount: row.installmentPaidCount ?? parsed.installmentPaidCount,
    installmentAmountEach: row.installmentAmountEach ?? parsed.installmentAmountEach,
    installmentPlanId: row.installmentPlanId ?? parsed.installmentPlanId,
    expenseCategory: row.expenseCategory ?? parsed.expenseCategory,
    isRecurringExpense: row.isRecurringExpense ?? parsed.isRecurringExpense,
    recurringDay: row.recurringDay ?? parsed.recurringDay,
    staffMemberId: row.staffMemberId ?? parsed.staffMemberId,
    payrollMonthKey: row.payrollMonthKey ?? parsed.payrollMonthKey,
    refundReason: row.refundReason ?? parsed.refundReason,
    linkedTreatmentId: row.linkedTreatmentId ?? parsed.linkedTreatmentId,
    linkedLabOrderId: row.linkedLabOrderId ?? parsed.linkedLabOrderId,
    linkedPurchaseOrderId: row.linkedPurchaseOrderId ?? parsed.linkedPurchaseOrderId,
    vendorName: row.vendorName ?? parsed.vendorName,
    shiftName: row.shiftName ?? parsed.shiftName,
    shiftHandoverTo: row.shiftHandoverTo ?? parsed.shiftHandoverTo,
    shiftPosTotal: row.shiftPosTotal ?? parsed.shiftPosTotal,
    shiftTransferTotal: row.shiftTransferTotal ?? parsed.shiftTransferTotal,
    shiftCashTotal: row.shiftCashTotal ?? parsed.shiftCashTotal,
    shiftCheckTotal: row.shiftCheckTotal ?? parsed.shiftCheckTotal,
    shiftRefundTotal: row.shiftRefundTotal ?? parsed.shiftRefundTotal,
    shiftExpenseCashTotal: row.shiftExpenseCashTotal ?? parsed.shiftExpenseCashTotal,
    shiftExpectedCash: row.shiftExpectedCash ?? parsed.shiftExpectedCash,
    shiftCountedCash: row.shiftCountedCash ?? parsed.shiftCountedCash,
    shiftVariance: row.shiftVariance ?? parsed.shiftVariance,
    receiptPhotoDataUrl: row.receiptPhotoDataUrl ?? parsed.receiptPhotoDataUrl,
    notes: cleanNotes,
  };
}
