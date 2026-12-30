/** Never use names or shared phones as a clinical or financial foreign key. */
export function ownsRecord(patientId?: string, recordId?: string): boolean {
  return !!patientId?.trim() && patientId === recordId;
}

export function resolveImplant<T extends {patientId?: string; toothPalmer?: string}>(
  rows: readonly T[], item: {patientId?: string; toothPalmer?: string; title: string}
): T | undefined {
  if (!item.title.includes('ایمپلنت')) return;
  const tooth = item.toothPalmer?.trim();
  const candidates = rows.filter(row => ownsRecord(item.patientId, row.patientId) &&
    !!tooth && row.toothPalmer?.trim() === tooth);
  if (candidates.length !== 1) throw new ImplantAllocationError();
  return candidates[0];
}

export class ImplantAllocationError extends Error {
  constructor() {
    super('وضعیت سند مالی را بررسی کنید. تخصیص به ایمپلنت تأیید نشد. دریافت را تکرار نکنید.');
  }
}
