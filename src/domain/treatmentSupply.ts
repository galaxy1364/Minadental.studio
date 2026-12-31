export function planWithdrawal(
  status: string, recorded: boolean, allowed: boolean,
  items: ReadonlyArray<{ inventoryItemId: string; quantityPieces: number }>,
  inventory: ReadonlyArray<{ id: string; quantity: number }>
) {
  if (recorded || !items.length) return { withdraw: false };
  if (status === 'planned') return { error: 'برای پیش‌فاکتور، مواد را حذف کنید یا وضعیت درمان را به در حال انجام تغییر دهید.' };
  if (!allowed) return { error: 'برای برداشت مواد، دسترسی مدیریت انبار لازم است.' };
  const remaining = new Map(inventory.map(i => [i.id, i.quantity]));
  for (const { inventoryItemId: id, quantityPieces: qty } of items) {
    const available = remaining.get(id);
    if (!Number.isSafeInteger(qty) || qty <= 0 || available === undefined ||
        !Number.isFinite(available) || qty > available) {
      return { error: 'تعداد مصرف یا موجودی انبار معتبر نیست. مواد انتخابی را بررسی کنید.' };
    }
    remaining.set(id, available - qty);
  }
  return { withdraw: true };
}

export function matchesTreatmentOrder(
  order: { patientId: string; linkedTreatmentId?: string }, patientId: string,
  treatmentId: string, legacyMatch: boolean
) {
  return order.patientId === patientId &&
    (order.linkedTreatmentId ? order.linkedTreatmentId === treatmentId : legacyMatch);
}
