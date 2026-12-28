import type { FinancialItem } from '../types/clinic';

export type PlanRequest = {
  patientId: string; planId: string; sourceId: string; amount: number;
  method: 'pos' | 'cash' | 'transfer'; expected: string; operationId: string;
};

export function planState(rows: FinancialItem[]) {
  return JSON.stringify([...rows].sort((a,b) => a.id.localeCompare(b.id, 'en')).map(f =>
    [f.id, f.patientId, f.installmentPlanId, f.dueDateKey, f.amount, f.status, f.installmentReceived ?? 0,
      f.doctorName, f.toothPalmer, f.implantCaseId, f.guaranteeCheckId, f.linkedTreatmentId]));
}

export function allocate(input: FinancialItem[], sourceId: string, amount: number) {
  const first = input.find(f => f.id === sourceId);
  if (!first?.patientId || !first.installmentPlanId || first.status !== 'pending' ||
      !Number.isSafeInteger(amount) || amount <= 0 || amount > 2147483647 ||
      new Set(input.map(f => f.id)).size !== input.length) throw Error('INVALID_PLAN');
  for (const f of input) {
    const received = f.installmentReceived ?? 0;
    if (!f.id || f.patientId !== first.patientId || f.installmentPlanId !== first.installmentPlanId ||
        f.implantCaseId !== first.implantCaseId || f.kind !== 'installment' || f.installmentTotalCount !== input.length ||
        !['pending','paid'].includes(f.status) || f.sayadiStatus === 'replaced' || f.replacedByCheckId ||
        !Number.isSafeInteger(f.amount) || f.amount <= 0 || !Number.isSafeInteger(received) ||
        received < 0 || (f.status === 'pending' ? received >= f.amount :
          f.installmentReceived !== undefined && received !== f.amount)) throw Error('INVALID_PLAN');
  }
  const rows = [...input].sort((a,b) => a.dueDateKey.localeCompare(b.dueDateKey) || a.id.localeCompare(b.id,'en'));
  let left = amount;
  const allocations: {sourceId: string; amount: number}[] = [];
  for (let i = rows.indexOf(first); i < rows.length && left; i++) {
    const f = rows[i];
    if (f.status === 'paid') continue;
    const before = f.installmentReceived ?? 0;
    const take = Math.min(left, f.amount - before);
    const done = before + take === f.amount;
    rows[i] = {...f, installmentReceived: before + take, installmentPaidCount: done ? 1 : 0,
      status: done ? 'paid' : 'pending'};
    allocations.push({sourceId: f.id, amount: take});
    left -= take;
  }
  if (left) throw Error('EXCESS_RECEIPT');
  return {rows, allocations};
}
