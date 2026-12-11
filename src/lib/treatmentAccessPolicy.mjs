// Explicit server-side treatment financial visibility. Never trust a client role or doctor name.
const MONEY_FIELDS = ['basePrice', 'discount', 'finalPrice', 'paidAmount', 'labCost', 'insuranceShare', 'insurancePaidAmount', 'insuranceDeduction', 'materialCost', 'otherCost'];
const INSURANCE_FIELDS = ['insuranceClaimStatus', 'insuranceBatchCode', 'insuranceSettledDateKey'];
export function canViewClinicFinance(ctx) {
  return Boolean(ctx?.isOwner || ctx?.staff?.role === 'admin' || (Array.isArray(ctx?.staff?.permissions) && ctx.staff.permissions.some((p) => p === 'finance_view' || p === 'finance_manage')));
}
export function canViewTreatmentFinance(ctx, treatment) {
  return canViewClinicFinance(ctx) || Boolean(ctx?.staff?.role === 'doctor' && ctx.staff.id && treatment?.doctorId === ctx.staff.id);
}
export function projectTreatmentFinance(ctx, treatment) {
  if (canViewTreatmentFinance(ctx, treatment)) return { ...treatment };
  const safe = { ...treatment };
  for (const field of MONEY_FIELDS) if (Object.hasOwn(safe, field)) safe[field] = 0;
  for (const field of INSURANCE_FIELDS) delete safe[field];
  if (Array.isArray(safe.serviceItems)) safe.serviceItems = safe.serviceItems.map((item) => ({ ...item, price: 0 }));
  if (Array.isArray(safe.consumedInventory)) safe.consumedInventory = safe.consumedInventory.map(({ unitCost, ...item }) => item);
  return safe;
}
// An SQL UPSERT can carry a partial edit. Missing fields are not an instruction to erase them.
// Financial fields hidden on read must not be overwritten by redacted client copies on save.
export function mergeTreatmentEdit(incoming, existing, ctx) {
  if (!existing) return { ...incoming };
  const merged = { ...existing, ...incoming, id: existing.id, patientId: existing.patientId, serviceId: existing.serviceId };
  if (!canViewTreatmentFinance(ctx, existing)) {
    // Prevent changing another doctor's assignment to gain financial visibility on a later read.
    merged.doctorId = existing.doctorId;
    merged.doctorName = existing.doctorName;
    for (const field of [...MONEY_FIELDS, ...INSURANCE_FIELDS, 'serviceItems']) merged[field] = existing[field];
    if (Array.isArray(merged.consumedInventory)) {
      const prior = new Map((existing.consumedInventory || []).map((item) => [JSON.stringify([item.itemId, item.lotNumber || '']), item.unitCost]));
      merged.consumedInventory = merged.consumedInventory.map(({ unitCost, ...item }) => ({ ...item, unitCost: prior.get(JSON.stringify([item.itemId, item.lotNumber || ''])) }));
    }
  }
  return merged;
}
