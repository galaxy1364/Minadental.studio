// Bounded in-memory authorization lease. Offline use never renews authorization.
export const CLINIC_LEASE_MS = 15 * 60 * 1000;
export const CLINIC_RECHECK_MS = 60 * 1000;
export function isLeaseFresh(verifiedAt, now) {
  return Number.isFinite(verifiedAt) && Number.isFinite(now) && now >= verifiedAt && now - verifiedAt < CLINIC_LEASE_MS;
}
export function canRenewLease(grant, actorUid, scope, now) {
  return Boolean(grant && actorUid && scope && grant.actorUid === actorUid && grant.scope === scope && isLeaseFresh(grant.verifiedAt, now));
}
export function evaluateLeaseCheck(grant, actorUid, nextScope, now, outcome) {
  if (!grant || grant.actorUid !== actorUid || !isLeaseFresh(grant.verifiedAt, now)) return 'lock';
  if (outcome === 'denied') return 'lock';
  if (outcome === 'unavailable') return 'retain';
  return outcome === 'verified' && nextScope && nextScope === grant.scope ? 'renew' : 'lock';
}
