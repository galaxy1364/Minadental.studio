import type { FinancialItem, InstallmentAllocationEntry } from '../types/clinic';
import { isValidJalaliKey } from '../utils/jalali.ts';

export type VariablePaymentMethod = 'cash' | 'pos' | 'card_to_card' | 'transfer';

export interface VariableCollectionRequest {
  clinicId?: string;
  patientId: string;
  planId: string;
  amount: number;
  currencyUnit: 'TOMAN';
  paymentMethod: VariablePaymentMethod;
  paidDateKey: string;
  notes?: string;
  receiptId?: string;
  expectedPlanRevision?: string;
  idempotencyKey: string;
}

export interface VariableAllocationPreviewItem {
  installmentId: string;
  title: string;
  dueDateKey: string;
  scheduledAmount: number;
  previouslyPaid: number;
  remainingBefore: number;
  appliedAmount: number;
  remainingAfter: number;
  statusAfter: 'pending' | 'paid';
}

export interface VariableAllocationResult {
  unit: 'TOMAN';
  principalTotal: number;
  outstandingBefore: number;
  appliedTotal: number;
  excessCredit: number;
  outstandingAfter: number;
  allocations: VariableAllocationPreviewItem[];
  allPaidAfter: boolean;
}

const VALID_METHODS = new Set<string>(['cash', 'pos', 'card_to_card', 'transfer']);

/** Convert Persian/Arabic digits to ASCII and strip grouping commas/spaces. */
export function normalizeCurrencyDigits(raw: string): string {
  return String(raw ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,٬،_\s\u200c]/g, '');
}

/** Normalize Jalali date input (Persian/Arabic/ASCII digits, slash or hyphen) to YYYY-MM-DD. */
export function normalizeJalaliDateKey(raw: string): string {
  return String(raw ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .trim()
    .replace(/\//g, '-');
}

/** Fail-closed parser for clinic lockedFinanceMonths configuration. */
export function parseLockedFinanceMonths(prefsJson: string | null | undefined): string[] {
  if (!prefsJson || !prefsJson.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(prefsJson);
  } catch {
    throw new Error('INVALID_FINANCIAL_DATA:پیکربندی قفل دورهٔ مالی نامعتبر است.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_FINANCIAL_DATA:پیکربندی قفل دورهٔ مالی نامعتبر است.');
  }
  const locked = (parsed as Record<string, unknown>).lockedFinanceMonths;
  if (locked === undefined) return [];
  if (!Array.isArray(locked) || !locked.every((m) => typeof m === 'string')) {
    throw new Error('INVALID_FINANCIAL_DATA:پیکربندی قفل دورهٔ مالی نامعتبر است.');
  }
  return locked;
}

/** Strict positive safe-integer TOMAN parser (rejects decimals, negatives, zero, overflow). */
export function parseVariableAmountToman(raw: string): number {
  const normalized = normalizeCurrencyDigits(raw);
  if (!/^\d+$/.test(normalized)) {
    throw new Error('INVALID_AMOUNT:مبلغ دریافتی باید عدد صحیح مثبت باشد.');
  }
  const big = BigInt(normalized);
  if (big <= 0n || big > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('INVALID_AMOUNT:مبلغ دریافتی باید بزرگ‌تر از صفر و در محدوده مجاز باشد.');
  }
  return Number(big);
}

/** Derive already-paid TOMAN for one installment row strictly from stored state. */
export function getInstallmentPaidAmount(item: Pick<FinancialItem, 'amount' | 'status' | 'installmentAllocatedAmount'>): number {
  const scheduled = BigInt(Number.isSafeInteger(item.amount) && item.amount > 0 ? item.amount : 0);
  if (item.status === 'paid') return Number(scheduled);
  if (
    typeof item.installmentAllocatedAmount === 'number' &&
    Number.isSafeInteger(item.installmentAllocatedAmount) &&
    item.installmentAllocatedAmount >= 0
  ) {
    const alloc = BigInt(item.installmentAllocatedAmount);
    return Number(alloc > scheduled ? scheduled : alloc);
  }
  return 0;
}

/** Authoritative remaining TOMAN for one installment row (handles partial allocations). */
export function getPlanRowRemaining(
  row: Pick<FinancialItem, 'amount' | 'status' | 'installmentAllocatedAmount'>
): number {
  const scheduled = Number.isSafeInteger(row.amount) && row.amount > 0 ? row.amount : 0;
  return Math.max(0, scheduled - getInstallmentPaidAmount(row));
}

/** Sort installment rows deterministically: oldest dueDateKey first, then id ASC. */
export function sortPlanInstallments<T extends Pick<FinancialItem, 'id' | 'dueDateKey'>>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const cmpDate = String(a.dueDateKey || '').localeCompare(String(b.dueDateKey || ''));
    if (cmpDate !== 0) return cmpDate;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/** Compute FIFO variable payment allocation across a plan's installments using BigInt only. */
export function computeVariablePlanAllocation(
  planInstallments: readonly FinancialItem[],
  paymentAmountToman: number
): VariableAllocationResult {
  if (!Number.isSafeInteger(paymentAmountToman) || paymentAmountToman <= 0) {
    throw new Error('INVALID_AMOUNT:مبلغ دریافتی باید عدد صحیح مثبت باشد.');
  }
  if (!planInstallments.length) {
    throw new Error('INVALID_PLAN:برنامه اقساط معتبر یافت نشد.');
  }

  const ordered = sortPlanInstallments(planInstallments);
  let remainingPayment = BigInt(paymentAmountToman);
  let principalTotal = 0n;
  let outstandingBefore = 0n;
  let appliedTotal = 0n;
  let outstandingAfter = 0n;

  const allocations: VariableAllocationPreviewItem[] = [];

  for (const row of ordered) {
    if (!Number.isSafeInteger(row.amount) || row.amount <= 0) {
      throw new Error('INVALID_PLAN:مبلغ یکی از اقساط نامعتبر است.');
    }
    const scheduled = BigInt(row.amount);
    const prevPaid = BigInt(getInstallmentPaidAmount(row));
    const remBefore = scheduled > prevPaid ? scheduled - prevPaid : 0n;
    principalTotal += scheduled;
    outstandingBefore += remBefore;

    const applied = remBefore > 0n && remainingPayment > 0n
      ? (remainingPayment < remBefore ? remainingPayment : remBefore)
      : 0n;

    remainingPayment -= applied;
    appliedTotal += applied;
    const remAfter = remBefore - applied;
    outstandingAfter += remAfter;

    if (applied > 0n || remBefore > 0n) {
      allocations.push({
        installmentId: row.id,
        title: row.title || `قسط ${row.dueDateKey}`,
        dueDateKey: row.dueDateKey,
        scheduledAmount: Number(scheduled),
        previouslyPaid: Number(prevPaid),
        remainingBefore: Number(remBefore),
        appliedAmount: Number(applied),
        remainingAfter: Number(remAfter),
        statusAfter: remAfter === 0n ? 'paid' : 'pending',
      });
    }
  }

  if (
    principalTotal > BigInt(Number.MAX_SAFE_INTEGER) ||
    outstandingBefore > BigInt(Number.MAX_SAFE_INTEGER) ||
    appliedTotal > BigInt(Number.MAX_SAFE_INTEGER) ||
    outstandingAfter > BigInt(Number.MAX_SAFE_INTEGER) ||
    remainingPayment > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new Error('INVALID_AMOUNT:مجموع مبالغ خارج از محدوده عدد صحیح امن است.');
  }

  return {
    unit: 'TOMAN',
    principalTotal: Number(principalTotal),
    outstandingBefore: Number(outstandingBefore),
    appliedTotal: Number(appliedTotal),
    excessCredit: Number(remainingPayment),
    outstandingAfter: Number(outstandingAfter),
    allocations,
    allPaidAfter: outstandingAfter === 0n,
  };
}

/** Validate client/server request payload for variable installment plan collection. */
export function validateVariableCollectionRequest(
  raw: Partial<VariableCollectionRequest> | null | undefined
): VariableCollectionRequest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('INVALID_REQUEST:درخواست دریافت نامعتبر است.');
  }
  const patientId = String(raw.patientId ?? '').trim();
  const planId = String(raw.planId ?? '').trim();
  const idempotencyKey = String(raw.idempotencyKey ?? '').trim();
  const paidDateKey = normalizeJalaliDateKey(String(raw.paidDateKey ?? ''));
  const paymentMethod = String(raw.paymentMethod ?? '').trim();
  const currencyUnit = String(raw.currencyUnit ?? '').trim();
  const amount = raw.amount;

  if (!patientId) throw new Error('INVALID_PATIENT:شناسه بیمار الزامی است.');
  if (!planId) throw new Error('INVALID_PLAN:شناسه برنامه اقساط الزامی است.');
  if (!idempotencyKey || idempotencyKey.length > 160) {
    throw new Error('INVALID_IDEMPOTENCY_KEY:شناسه یکتای عملیات پرداخت الزامی است.');
  }
  if (currencyUnit !== 'TOMAN') {
    throw new Error('INVALID_CURRENCY_UNIT:واحد پولی فقط TOMAN مجاز است.');
  }
  if (!VALID_METHODS.has(paymentMethod)) {
    throw new Error('INVALID_PAYMENT_METHOD:روش پرداخت نامعتبر است.');
  }
  if (!isValidJalaliKey(paidDateKey)) {
    throw new Error('INVALID_DATE:تاریخ دریافت نامعتبر است.');
  }
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('INVALID_AMOUNT:مبلغ دریافتی باید عدد صحیح مثبت باشد.');
  }

  return {
    clinicId: typeof raw.clinicId === 'string' ? raw.clinicId.trim() : undefined,
    patientId,
    planId,
    amount,
    currencyUnit: 'TOMAN',
    paymentMethod: paymentMethod as VariablePaymentMethod,
    paidDateKey,
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 500) : '',
    receiptId: typeof raw.receiptId === 'string' && raw.receiptId.trim() ? raw.receiptId.trim() : undefined,
    expectedPlanRevision:
      typeof raw.expectedPlanRevision === 'string' && raw.expectedPlanRevision.trim()
        ? raw.expectedPlanRevision.trim()
        : undefined,
    idempotencyKey,
  };
}

/** Convert preview allocations into compact persisted entries stored on the receipt. */
export function toPersistedAllocations(
  allocations: readonly VariableAllocationPreviewItem[]
): InstallmentAllocationEntry[] {
  return allocations
    .filter((a) => a.appliedAmount > 0)
    .map((a) => ({
      installmentId: a.installmentId,
      dueDateKey: a.dueDateKey,
      appliedAmount: a.appliedAmount,
      remainingAfter: a.remainingAfter,
      statusAfter: a.statusAfter,
    }));
}
