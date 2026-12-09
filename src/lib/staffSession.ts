import crypto from 'crypto';
import { validStaffClaims } from './staffCredentialPolicy.mjs';
import { newStaffSessionId } from './staffRevocationPolicy.mjs';

// Uses STAFF_SESSION_SECRET from process.env when configured, falling back to an ephemeral 32-byte key in memory.
const SESSION_SECRET: Buffer = (() => {
  const envSecret = String(process.env.STAFF_SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return crypto.randomBytes(32);
})();

const TOKEN_PREFIX = 'mdstaff.';
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

export interface StaffSessionClaims {
  uid: string;
  email: string;
  staffId: string;
  name: string;
  role: string;
  credentialVersion: string;
  sessionId: string;
  iat: number;
  exp: number;
}

function toBase64Url(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export function isStaffSessionToken(token: string): boolean {
  return typeof token === 'string' && token.startsWith(TOKEN_PREFIX);
}

export function signStaffSessionToken(params: {
  staffId: string;
  email: string;
  name: string;
  role: string;
  credentialVersion: string;
}): { token: string; expiresAtIso: string; claims: StaffSessionClaims } {
  const nowSec = Math.floor(Date.now() / 1000);
  const claims: StaffSessionClaims = {
    uid: `staff:${params.staffId}`,
    email: params.email.trim().toLowerCase(),
    staffId: params.staffId,
    name: params.name,
    role: params.role,
    credentialVersion: params.credentialVersion,
    sessionId: newStaffSessionId(),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  if (!validStaffClaims(claims, nowSec, SESSION_TTL_SEC)) throw new Error('STAFF_SESSION_INVALID_CLAIMS');
  const payloadB64 = toBase64Url(JSON.stringify(claims));
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
  const sigB64 = toBase64Url(sig);
  return {
    token: `${TOKEN_PREFIX}${payloadB64}.${sigB64}`,
    expiresAtIso: new Date(claims.exp * 1000).toISOString(),
    claims,
  };
}

export function verifyStaffSessionToken(token: string): StaffSessionClaims | null {
  if (!isStaffSessionToken(token) || token.length > 8192) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest();
    const providedSig = fromBase64Url(sigB64);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const parsed = JSON.parse(fromBase64Url(payloadB64).toString('utf8')) as StaffSessionClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!validStaffClaims(parsed, nowSec, SESSION_TTL_SEC)) return null;
    return parsed;
  } catch {
    return null;
  }
}
