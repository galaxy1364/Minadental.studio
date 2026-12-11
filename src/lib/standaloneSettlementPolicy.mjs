// Candidate for 016Z: pure client-side preflight and evidence validation.
// This is not authorization, durable intent storage, or a substitute for SQL constraints.
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 200 && value === value.trim();
const amount = value => Number.isSafeInteger(value) && value > 0;
const dateKey = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const paymentId = value => typeof value === 'string' && /^settlement-[a-f0-9]{64}$/.test(value);

export function buildStandaloneSettlementRequest(item, { isAdmin, online, hasImplant, confirmed } = {}) {
  if (isAdmin !== true || online !== true || confirmed !== true || hasImplant !== false) throw Error('SETTLEMENT_PREFLIGHT_BLOCKED');
  if (!item || !id(item.id) || !id(item.patientId) || !amount(item.amount) || !dateKey(item.dueDateKey) || item.kind !== 'installment' || item.status !== 'pending') throw Error('SETTLEMENT_SOURCE_INVALID');
  if (item.installmentPlanId || item.guaranteeCheckId || item.linkedTreatmentId || item.linkedLabOrderId || item.linkedPurchaseOrderId || item.isOnAccount || item.replacedByCheckId || item.sayadiId || (item.subType && item.subType !== 'standard') || (item.installmentTotalCount ?? 1) !== 1 || (item.installmentPaidCount ?? 0) !== 0 || (item.installmentAmountEach !== undefined && item.installmentAmountEach !== item.amount)) throw Error('SETTLEMENT_DEPENDENCIES');
  return {expectedPatientId:item.patientId, expectedAmount:item.amount, expectedDueDateKey:item.dueDateKey, confirm:true};
}

// A successful POST alone is not enough. Require an independent matching historical receipt.
// This validates the exact operation, not the current ledger balance or reconciliation status.
export function verifyStandaloneSettlementEvidence(sourceId, expected, ack, lookup) {
  const s = ack?.source, p = ack?.payment, r = lookup?.receipt;
  if (!id(sourceId) || !expected || !id(expected.expectedPatientId) || !amount(expected.expectedAmount) || !dateKey(expected.expectedDueDateKey) || expected.confirm !== true || ack?.ok !== true || typeof ack.revision !== 'string' || !ack.revision.trim() || !timestamp(ack.serverTime) || lookup?.status !== 'committed' || !s || !p || !r) return false;
  return s.id === sourceId && s.patientId === expected.expectedPatientId && s.kind === 'installment' && s.status === 'paid' && s.amount === expected.expectedAmount && s.dueDateKey === expected.expectedDueDateKey && s.installmentPaidCount === 1 && s.installmentTotalCount === 1 && paymentId(p.id) && p.id !== sourceId && p.patientId === expected.expectedPatientId && p.kind === 'payment' && p.status === 'paid' && p.amount === expected.expectedAmount && p.paymentMethod === 'card' && dateKey(p.issueDateKey) && p.dueDateKey === p.issueDateKey && r.sourceId === sourceId && r.paymentId === p.id && r.amount === expected.expectedAmount && r.settledDateKey === p.issueDateKey && timestamp(r.committedAt);
}
