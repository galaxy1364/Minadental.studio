import { FinancialCheckStage, FinancialItem } from '../types/clinic';

const META_MARKER = '\n[MINADENTAL_FIN_META]:';

interface FinancialPackedMeta {
  issueDateKey?: string;
  paymentMethod?: FinancialItem['paymentMethod'];
  checkStage?: FinancialCheckStage;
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
}

export function packFinancialNotesForSql(f: Partial<FinancialItem>): string {
  const cleanNotes = stripMetaFromNotes(String(f.notes ?? ''));
  const meta: FinancialPackedMeta = {};
  if (f.issueDateKey) meta.issueDateKey = f.issueDateKey;
  if (f.paymentMethod) meta.paymentMethod = f.paymentMethod;
  if (f.checkStage) meta.checkStage = f.checkStage;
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

  if (Object.keys(meta).length === 0) return cleanNotes;
  return `${cleanNotes}${META_MARKER}${JSON.stringify(meta)}`;
}

export function stripMetaFromNotes(rawNotes: string): string {
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return rawNotes;
  return rawNotes.slice(0, idx).trimEnd();
}

export function unpackFinancialItem<T extends Partial<FinancialItem> & { notes?: string }>(row: T): T {
  const rawNotes = String(row.notes ?? '');
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return row;

  const cleanNotes = rawNotes.slice(0, idx).trimEnd();
  let parsed: FinancialPackedMeta = {};
  try {
    parsed = JSON.parse(rawNotes.slice(idx + META_MARKER.length)) as FinancialPackedMeta;
  } catch {
    return { ...row, notes: cleanNotes };
  }

  return {
    ...row,
    issueDateKey: row.issueDateKey ?? parsed.issueDateKey,
    paymentMethod: row.paymentMethod ?? parsed.paymentMethod,
    checkStage: row.checkStage ?? parsed.checkStage,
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
    notes: cleanNotes,
  };
}
