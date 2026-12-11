import {buildStandaloneSettlementRequest,verifyStandaloneSettlementEvidence} from './standaloneSettlementPolicy.mjs';

// A durable marker is deliberately not released after any uncertain server response.
// This helper never retries, cancels, or projects a payment on an unverified response.
export async function runStandaloneSettlement({item,flags,isCurrent,readPending,reserve,submit,lookup,close,onVerified}) {
  // Capture identity once; asynchronous callbacks must never retarget this request.
  const sourceId = item?.id;
  const request = Object.freeze(buildStandaloneSettlementRequest(item, flags));
  const assertCurrent = () => { if (!isCurrent()) throw Error('FINANCIAL_SESSION_CHANGED'); };
  assertCurrent();
  if (await readPending()) throw Error('FINANCIAL_INTENT_REVIEW_REQUIRED');
  assertCurrent();
  const intent = await reserve(sourceId, 'installment-settlement');
  assertCurrent();
  if (!intent || intent.phase !== 'pending' || intent.entityId !== sourceId || intent.operationKind !== 'installment-settlement' || typeof intent.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(intent.operationId)) throw Error('SETTLEMENT_INTENT_UNVERIFIED');
  // Pin the validated local key; require the server to prove the same operation.
  const operationId = intent.operationId;
  const correlatedRequest = Object.freeze({...request, operationId});
  const ack = await submit(sourceId, correlatedRequest);
  assertCurrent();
  const receipt = await lookup(sourceId, operationId);
  assertCurrent();
  if (ack?.operationId !== operationId || receipt?.receipt?.operationId !== operationId ||
      !verifyStandaloneSettlementEvidence(sourceId, correlatedRequest, ack, receipt)) throw Error('SETTLEMENT_EVIDENCE_UNVERIFIED');
  await close(operationId);
  assertCurrent();
  onVerified(ack);
  return ack;
}

// A settlement marker is not a keyed upsert/delete; their cancellation/review endpoints
// cannot establish whether a settlement committed or prevent a late settlement request.
export function assertGenericFinancialIntent(intent) {
  if (intent?.operationKind === 'installment-settlement') throw Error('SETTLEMENT_REVIEW_REQUIRED');
}
