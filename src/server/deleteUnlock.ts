import crypto from 'crypto';

const DELETE_LOCK_SECRET =
  process.env.DELETE_LOCK_SECRET || crypto.randomBytes(32).toString('hex');
const DELETE_UNLOCK_TTL_MS = 10 * 60 * 1000;

// Domain-separated HMAC key for OTP hashing (never shares raw key bytes with delete-unlock tokens)
const OTP_HMAC_KEY = crypto
  .createHash('sha256')
  .update(`otp-challenge:${DELETE_LOCK_SECRET}`, 'utf8')
  .digest();

const revokedDeleteUnlockBeforeMs = new Map<string, number>();

export function issueDeleteUnlockToken(uid: string): { unlockToken: string; expiresAtMs: number } {
  const issuedAtMs = Date.now();
  const expiresAtMs = issuedAtMs + DELETE_UNLOCK_TTL_MS;
  const payloadB64 = Buffer.from(JSON.stringify({ uid, iat: issuedAtMs, exp: expiresAtMs })).toString(
    'base64url'
  );
  const sig = crypto.createHmac('sha256', DELETE_LOCK_SECRET).update(payloadB64).digest('base64url');
  return { unlockToken: `${payloadB64}.${sig}`, expiresAtMs };
}

export function verifyDeleteUnlockToken(token: string, expectedUid: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', DELETE_LOCK_SECRET)
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      iat?: number;
      exp?: number;
    };
    if (parsed.uid !== expectedUid) return false;
    if (!parsed.exp || Date.now() > parsed.exp) return false;
    const revokedBefore = revokedDeleteUnlockBeforeMs.get(expectedUid) ?? 0;
    if (!parsed.iat || parsed.iat <= revokedBefore) return false;
    return true;
  } catch {
    return false;
  }
}

export function revokeDeleteUnlockForUid(uid: string, cutoffMs: number = Date.now()): number {
  const prev = revokedDeleteUnlockBeforeMs.get(uid) ?? 0;
  const effective = Math.max(prev, cutoffMs);
  revokedDeleteUnlockBeforeMs.set(uid, effective);
  return effective;
}

export function hydrateDeleteUnlockCutoffs(
  entries: Array<{ uid: string; cutoffMs: number }>
): void {
  for (const item of entries) {
    if (item.uid && Number.isFinite(item.cutoffMs)) {
      revokeDeleteUnlockForUid(item.uid, item.cutoffMs);
    }
  }
}

export function computeOtpChallengeHash(phoneDigest: string, otpCode: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_KEY)
    .update(`${phoneDigest}:${otpCode}`)
    .digest('hex');
}

export function verifyOtpChallengeHash(
  phoneDigest: string,
  candidateCode: string,
  expectedHash: string
): boolean {
  const candidateHash = computeOtpChallengeHash(phoneDigest, candidateCode);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
