import { createHash, timingSafeEqual } from 'node:crypto';
import { validStaffSessionId } from './staffRevocationPolicy.mjs';
// Every password update generates a new salt. Never put the password hash or raw salt in a token.
export function staffCredentialVersion(credential) {
  if (!credential || !/^[a-f0-9]{32}$/i.test(credential.saltHex ?? '') || !/^[a-f0-9]{128}$/i.test(credential.hashHex ?? '') || typeof credential.updatedAtIso !== 'string' || !Number.isFinite(Date.parse(credential.updatedAtIso))) return null;
  return createHash('sha256').update(JSON.stringify(['minadental-staff-credential-v1',credential.saltHex,credential.updatedAtIso])).digest('hex');
}
export function staffCredentialCurrent(credential, version) {
  const actual = staffCredentialVersion(credential);
  return Boolean(actual && typeof version === 'string' && /^[a-f0-9]{64}$/.test(version) && timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(version,'hex')));
}
export function validStaffClaims(claims, nowSec, ttlSec) {
  return Boolean(claims && validStaffSessionId(claims.sessionId) && typeof claims.staffId === 'string' && claims.staffId.length > 0 && claims.uid === 'staff:'+claims.staffId && typeof claims.email === 'string' && claims.email.length > 0 && claims.email === claims.email.trim().toLowerCase() && typeof claims.name === 'string' && typeof claims.role === 'string' && typeof claims.credentialVersion === 'string' && /^[a-f0-9]{64}$/.test(claims.credentialVersion) && Number.isSafeInteger(claims.iat) && Number.isSafeInteger(claims.exp) && claims.iat <= nowSec && claims.exp > nowSec && claims.exp-claims.iat === ttlSec);
}
export function activeStaffCredentialMatches(staff, credential, claims) {
  return Boolean(staff && staff.active === true && staff.id === claims.staffId && claims.uid === 'staff:'+staff.id && typeof staff.email === 'string' && staff.email.trim().toLowerCase() === claims.email && staffCredentialCurrent(credential,claims.credentialVersion));
}
