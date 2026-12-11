import { randomUUID } from 'node:crypto';
export function newStaffSessionId() { return randomUUID(); }
export function validStaffSessionId(id) {
  return typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
}
export function sessionNotRevoked(claims, revokedId, nowSec) {
  return Boolean(validStaffSessionId(claims?.sessionId) && Number.isSafeInteger(claims.exp) && claims.exp > nowSec && revokedId == null);
}
export function streamGrantStamp(uid, ctx) {
  const staff = ctx?.staff;
  if (!uid || !staff || staff.active !== true || !staff.id || !staff.email || typeof staff.role !== 'string' || !Array.isArray(staff.permissions) || staff.permissions.some(p=>typeof p !== 'string')) return null;
  return JSON.stringify([uid, staff.id, staff.email.trim().toLowerCase(),staff.role,ctx.isOwner === true,[...new Set(staff.permissions)].sort()]);
}
export function streamGrantUnchanged(expected, uid, ctx) {
  return Boolean(expected && expected === streamGrantStamp(uid,ctx));
}
