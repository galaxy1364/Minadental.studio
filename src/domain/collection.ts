import type { FinancialItem } from '../types/clinic.ts';

export interface CollectionRequest {
  id: string;
  paidCount: number;
  dueDateKey: string;
  amount: number;
  allocatedAmount?: number;
}

/** A plan row represents one due item. Legacy aggregated rows carry several steps. */
export function installmentStep(item: FinancialItem) {
  const paid = item.installmentPaidCount ?? 0;
  const total = item.installmentPlanId ? 1 : item.installmentTotalCount ?? 1;
  if (item.kind !== 'installment' || item.status !== 'pending' || !item.patientId ||
      !Number.isSafeInteger(item.amount) || item.amount < 1 ||
      !Number.isSafeInteger(total) || total < 1 || total > 120 ||
      !Number.isSafeInteger(paid) || paid < 0 || paid >= total) {
    throw new Error('INVALID_FINANCIAL_DATA:وضعیت قسط را بررسی کنید.');
  }
  if (item.installmentPlanId) {
    const allocated = item.installmentAllocatedAmount ?? 0;
    if (!Number.isSafeInteger(allocated) || allocated < 0 || allocated >= item.amount) {
      throw new Error('INVALID_FINANCIAL_DATA:مبلغ تخصیص‌یافته قسط با مانده سازگار نیست.');
    }
    const remainingDue = item.amount - allocated;
    return { paid, total: 1, allocated, amount: remainingDue, remaining: 0, last: true };
  }
  const each = item.installmentAmountEach ?? Math.floor(item.amount / total);
  const before = item.amount - paid * each;
  const last = paid + 1 === total;
  const amount = last ? before : each;
  if (!Number.isSafeInteger(each) || each <= 0 || !Number.isSafeInteger(before) ||
      amount <= 0 || (!last && amount >= before)) {
    throw new Error('INVALID_FINANCIAL_DATA:ماندهٔ قرارداد با مبلغ قسط سازگار نیست.');
  }
  return { paid, total, allocated: paid * each, amount, remaining: before - amount, last };
}

export function applyCollection(item: FinancialItem, receipt: FinancialItem, request: CollectionRequest): FinancialItem {
  const step = installmentStep(item);
  if (item.installmentPlanId && request.allocatedAmount !== undefined && request.allocatedAmount !== step.allocated) {
    throw new Error('INVALID_FINANCIAL_DATA:مانده قسط تغییر کرده است؛ لطفاً صفحه را تازه‌سازی کنید.');
  }
  if (!request || request.id !== item.id || step.paid !== request.paidCount ||
      item.dueDateKey !== request.dueDateKey || item.amount !== request.amount ||
      receipt.kind !== 'payment' || receipt.status !== 'paid' || !receipt.id ||
      receipt.patientId !== item.patientId || receipt.toothPalmer !== item.toothPalmer ||
      receipt.amount !== step.amount || (receipt.subType && receipt.subType !== 'standard')) {
    throw new Error('INVALID_FINANCIAL_DATA:قسط تغییر کرده یا مبلغ و پرونده با رسید تطابق ندارد.');
  }
  return {
    ...item,
    ...(item.installmentPlanId ? { installmentAllocatedAmount: item.amount } : {}),
    installmentPaidCount: step.paid + 1,
    status: step.last ? 'paid' : 'pending',
    lastInstallmentReceiptId: receipt.id,
  };
}
