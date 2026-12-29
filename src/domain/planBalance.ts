import { isValidJalaliKey } from '../utils/jalali.ts';
import type { FinancialItem } from '../types/clinic';

// Supply the full current clinic dataset, never a single page or a date filter.
export function planBalance(all: readonly FinancialItem[], patient: string, plan: string) {
  if (!patient.trim() || !plan.trim()) throw Error('MISSING_SCOPE');
  const scoped = all.filter((x) => x.installmentPlanId === plan);
  const ids = new Set<string>();
  const rows: FinancialItem[] = [];
  let credit = 0n;
  for (const x of scoped) {
    if (x.patientId !== patient || !x.id?.trim() || ids.has(x.id)) throw Error('PLAN_CONFLICT');
    ids.add(x.id);
    if (!Number.isSafeInteger(x.amount) || x.amount <= 0) throw Error('INVALID_AMOUNT');
    if (x.kind === 'installment' && x.status === 'pending' && !x.installmentPaidCount && !x.sayadiStatus) {
      if (
        !isValidJalaliKey(x.dueDateKey) ||
        !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x.dueDateKey || '')
      ) {
        throw Error('BAD_DATE');
      }
      rows.push(x);
    } else if (x.kind === 'payment' && (!x.subType || x.subType === 'standard')) {
      if (x.status === 'paid') credit += BigInt(x.amount);
      else throw Error('REVIEW_REQUIRED');
    } else {
      throw Error('REVIEW_REQUIRED');
    }
  }
  rows.sort((a, b) => a.dueDateKey!.localeCompare(b.dueDateKey!));
  if (
    !rows.length ||
    rows.some((x, i) => x.installmentTotalCount !== rows.length || (i && x.dueDateKey === rows[i - 1].dueDateKey))
  ) {
    throw Error('INCOMPLETE_OR_AMBIGUOUS');
  }
  const remaining = rows.map((x) => {
    const due = BigInt(x.amount);
    const applied = credit < due ? credit : due;
    credit -= applied;
    return { id: x.id, left: Number(due - applied) };
  });
  const outstanding = remaining.reduce((s, x) => s + BigInt(x.left), 0n);
  if (credit > BigInt(Number.MAX_SAFE_INTEGER) || outstanding > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw Error('OVERFLOW');
  }
  return { remaining, outstanding: Number(outstanding), credit: Number(credit), unit: 'TOMAN' as const };
}
