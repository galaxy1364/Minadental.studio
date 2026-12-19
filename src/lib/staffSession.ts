import crypto from 'crypto';

interface ActiveSessionKeyState {
  kid: string;
  version: number;
  secret: Buffer;
  rotatedAtIso: string;
}

function deriveSecretBuffer(rawSecret?: string): Buffer {
  const candidate = String(rawSecret ?? process.env.STAFF_SESSION_SECRET ?? '').trim();
  if (candidate.length >= 16) {
    return crypto.createHash('sha256').update(candidate, 'utf8').digest();
  }
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[auth] STAFF_SESSION_SECRET is missing or shorter than 16 characters; using ephemeral in-memory key. Set STAFF_SESSION_SECRET in environment variables to preserve sessions across restarts.'
    );
  }
  return crypto.randomBytes(32);
}

let activeKeyState: ActiveSessionKeyState = {
  kid: 'mdk-v1',
  version: 1,
  secret: deriveSecretBuffer(),
  rotatedAtIso: new Date().toISOString(),
};

const TOKEN_PREFIX = 'mdstaff.';
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

// Bounded server-side revocation tables (cleared automatically after expiry)
const revokedJtis = new Map<string, number>(); // jti -> expiresAtMs
const revokedStaffBeforeMs = new Map<string, number>(); // staffId -> cutoffMs

export interface StaffSessionClaims {
  uid: string;
  email: string;
  staffId: string;
  name: string;
  role: string;
  jti: string;
  kid: string;
  iat: number;
  iatMs: number;
  exp: number;
}

function pruneRevokedJtis(nowMs: number): void {
  if (revokedJtis.size < 2000) return;
  // Never evict still-unexpired revoked tokens; only drop entries past their expiration timestamp
  for (const [jti, expMs] of revokedJtis.entries()) {
    if (nowMs >= expMs) revokedJtis.delete(jti);
  }
}

function toBase64Url(buf: Buffer | string): string {
  const raw = typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf;
  return raw
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(str: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) {
    throw new Error('INVALID_BASE64URL');
  }
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export function getActiveSessionKeyMeta(): { kid: string; version: number; rotatedAtIso: string } {
  return {
    kid: activeKeyState.kid,
    version: activeKeyState.version,
    rotatedAtIso: activeKeyState.rotatedAtIso,
  };
}

/**
 * Rotates the HMAC-SHA256 signing key in-place (e.g. after a leaked-secret incident).
 * Immediately invalidates ALL tokens signed with the previous key!
 */
export function rotateStaffSessionSecret(newSecret?: string): {
  previousKid: string;
  kid: string;
  version: number;
  rotatedAtIso: string;
} {
  const previousKid = activeKeyState.kid;
  const nextVersion = activeKeyState.version + 1;
  const nextSecret =
    newSecret && newSecret.trim().length >= 16
      ? crypto.createHash('sha256').update(newSecret.trim(), 'utf8').digest()
      : crypto.randomBytes(32);

  // Guarantee rotated secret is strictly distinct from the previous secret
  if (
    nextSecret.length === activeKeyState.secret.length &&
    crypto.timingSafeEqual(nextSecret, activeKeyState.secret)
  ) {
    throw new Error('ROTATION_SECRET_MUST_BE_DISTINCT');
  }

  activeKeyState = {
    kid: `mdk-v${nextVersion}`,
    version: nextVersion,
    secret: nextSecret,
    rotatedAtIso: new Date().toISOString(),
  };

  return {
    previousKid,
    kid: activeKeyState.kid,
    version: activeKeyState.version,
    rotatedAtIso: activeKeyState.rotatedAtIso,
  };
}

export function isStaffSessionToken(token: string): boolean {
  return typeof token === 'string' && token.startsWith(TOKEN_PREFIX);
}

export function signStaffSessionToken(params: {
  staffId: string;
  email: string;
  name: string;
  role: string;
  ttlSec?: number;
}): { token: string; expiresAtIso: string; claims: StaffSessionClaims } {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const ttl = typeof params.ttlSec === 'number' ? params.ttlSec : SESSION_TTL_SEC;
  const claims: StaffSessionClaims = {
    uid: `staff:${params.staffId}`,
    email: params.email.trim().toLowerCase(),
    staffId: params.staffId,
    name: params.name,
    role: params.role,
    jti: crypto.randomBytes(16).toString('hex'),
    kid: activeKeyState.kid,
    iat: nowSec,
    iatMs: nowMs,
    exp: nowSec + ttl,
  };
  const payloadB64 = toBase64Url(JSON.stringify(claims));
  const sig = crypto.createHmac('sha256', activeKeyState.secret).update(payloadB64).digest();
  const sigB64 = toBase64Url(sig);
  return {
    token: `${TOKEN_PREFIX}${payloadB64}.${sigB64}`,
    expiresAtIso: new Date(claims.exp * 1000).toISOString(),
    claims,
  };
}

export function isStaffSessionRevoked(claims: StaffSessionClaims): boolean {
  const nowMs = Date.now();
  if (claims.jti) {
    const expMs = revokedJtis.get(claims.jti);
    if (expMs !== undefined) {
      if (nowMs < expMs) return true;
      revokedJtis.delete(claims.jti);
    }
  }
  const staffCutoff = revokedStaffBeforeMs.get(claims.staffId);
  if (staffCutoff !== undefined) {
    const issuedMs = typeof claims.iatMs === 'number' ? claims.iatMs : claims.iat * 1000;
    if (issuedMs <= staffCutoff) {
      return true;
    }
  }
  return false;
}

export function revokeStaffSessionToken(token: string): {
  revoked: boolean;
  jti?: string;
  staffId?: string;
  expiresAtMs?: number;
} {
  const claims = verifyStaffSessionToken(token);
  if (!claims) return { revoked: false };
  const nowMs = Date.now();
  pruneRevokedJtis(nowMs);
  const expMs = Math.max(nowMs + 60_000, claims.exp * 1000 + 60_000);
  revokedJtis.set(claims.jti, expMs);
  return { revoked: true, jti: claims.jti, staffId: claims.staffId, expiresAtMs: expMs };
}

export function revokeAllSessionsForStaff(staffId: string, cutoffMsOverride?: number): number {
  const cutoffMs =
    typeof cutoffMsOverride === 'number' && Number.isFinite(cutoffMsOverride)
      ? cutoffMsOverride
      : Date.now();
  const prev = revokedStaffBeforeMs.get(staffId) ?? 0;
  const effective = Math.max(prev, cutoffMs);
  revokedStaffBeforeMs.set(staffId, effective);
  return effective;
}

export function hydrateStaffRevocations(entries: {
  jtis?: Array<{ jti: string; expiresAtMs: number }>;
  staffCutoffs?: Array<{ staffId: string; cutoffMs: number }>;
}): void {
  const nowMs = Date.now();
  for (const item of entries.jtis ?? []) {
    if (item.jti && item.expiresAtMs > nowMs) {
      const prev = revokedJtis.get(item.jti) ?? 0;
      if (item.expiresAtMs > prev) {
        revokedJtis.set(item.jti, item.expiresAtMs);
      }
    }
  }
  for (const item of entries.staffCutoffs ?? []) {
    if (item.staffId && Number.isFinite(item.cutoffMs)) {
      const prev = revokedStaffBeforeMs.get(item.staffId) ?? 0;
      if (item.cutoffMs > prev) {
        revokedStaffBeforeMs.set(item.staffId, item.cutoffMs);
      }
    }
  }
  pruneRevokedJtis(nowMs);
}

export function isStaffSessionTokenRevoked(token: string): boolean {
  if (!isStaffSessionToken(token)) return false;
  const segments = token.slice(TOKEN_PREFIX.length).split('.');
  if (segments.length !== 2) return false;
  try {
    const parsed = JSON.parse(fromBase64Url(segments[0]).toString('utf8')) as Partial<StaffSessionClaims>;
    if (!parsed?.staffId || typeof parsed.iat !== 'number') return false;
    return isStaffSessionRevoked({
      uid: parsed.uid || `staff:${parsed.staffId}`,
      email: parsed.email || '',
      staffId: parsed.staffId,
      name: parsed.name || '',
      role: parsed.role || '',
      jti: parsed.jti || '',
      kid: parsed.kid || activeKeyState.kid,
      iat: parsed.iat,
      iatMs: typeof parsed.iatMs === 'number' ? parsed.iatMs : parsed.iat * 1000,
      exp: typeof parsed.exp === 'number' ? parsed.exp : 0,
    });
  } catch {
    return false;
  }
}

export function verifyStaffSessionToken(token: string): StaffSessionClaims | null {
  if (!isStaffSessionToken(token)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  // Strictly require exactly 2 segments: payloadB64.sigB64 (rejects 3-part alg:none JWTs & empty signatures)
  const segments = body.split('.');
  if (segments.length !== 2) return null;
  const [payloadB64, sigB64] = segments;
  if (!payloadB64 || !sigB64 || sigB64.length < 32) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', activeKeyState.secret)
      .update(payloadB64)
      .digest();
    const providedSig = fromBase64Url(sigB64);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const parsed = JSON.parse(fromBase64Url(payloadB64).toString('utf8')) as Partial<StaffSessionClaims> & {
      alg?: string;
    };
    // Explicitly reject any JWT-style alg:none header/payload smuggling
    if (typeof parsed.alg === 'string' && parsed.alg.toLowerCase() === 'none') {
      return null;
    }
    if (
      !parsed?.uid ||
      !parsed?.email ||
      !parsed?.staffId ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    // Enforce key version match when present (blocks rotated/leaked keys)
    if (parsed.kid && parsed.kid !== activeKeyState.kid) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) return null;

    const claims: StaffSessionClaims = {
      uid: parsed.uid,
      email: parsed.email,
      staffId: parsed.staffId,
      name: parsed.name || '',
      role: parsed.role || '',
      jti: parsed.jti || '',
      kid: parsed.kid || activeKeyState.kid,
      iat: parsed.iat,
      iatMs: typeof parsed.iatMs === 'number' ? parsed.iatMs : parsed.iat * 1000,
      exp: parsed.exp,
    };

    if (isStaffSessionRevoked(claims)) {
      return null;
    }

    return claims;
  } catch {
    return null;
  }
}
