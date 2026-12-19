import { pool } from './index.ts';

const SECURITY_CLINIC_ID = process.env.CLINIC_ID || 'minadental_main';
const SECURITY_ACTOR_UID = 'system:security-state';

const ENTITY_JTI = 'sec_rev_jti';
const ENTITY_STAFF = 'sec_rev_staff';
const ENTITY_DELETE_UNLOCK = 'sec_rev_delete_unlock';
const ENTITY_OTP = 'sec_otp';

const KEY_PREFIX_JTI = 'sec:jti:';
const KEY_PREFIX_STAFF = 'sec:staff:';
const KEY_PREFIX_DELETE_UNLOCK = 'sec:delete_unlock:';
const KEY_PREFIX_OTP = 'sec:otp:';

/**
 * Persists durable staff token revocations, delete-unlock revocations, and OTP challenges
 * inside the existing least-privilege `idempotency_keys` table using strictly namespaced
 * `sec:*` keys so runtime servers need zero DDL (`CREATE TABLE`) privileges.
 */
export async function ensureSecurityStateTablesSql(): Promise<void> {
  // No-op: reuses existing indexed `idempotency_keys` table provisioned by migrations.
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function persistRevokedStaffJtiSql(jti: string, expiresAtMs: number): Promise<void> {
  if (!jti || !Number.isFinite(expiresAtMs)) return;
  const nowMs = Date.now();
  const safeExpMs = Math.trunc(expiresAtMs);
  const payload = JSON.stringify({ cutoffMs: nowMs, expiresAtMs: safeExpMs });
  await pool.query(
    `INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, status_code, response_json, expires_at, created_at)
     VALUES ($1, $2, $3, $4, 200, $5, $6, NOW())
     ON CONFLICT (scope_key) DO UPDATE SET
       response_json = EXCLUDED.response_json,
       expires_at = GREATEST(idempotency_keys.expires_at, EXCLUDED.expires_at)`,
    [
      `${KEY_PREFIX_JTI}${jti}`,
      SECURITY_CLINIC_ID,
      SECURITY_ACTOR_UID,
      ENTITY_JTI,
      payload,
      new Date(safeExpMs),
    ]
  );
  await pool.query(
    `DELETE FROM idempotency_keys WHERE entity_type IN ($1, $2, $3) AND expires_at <= NOW()`,
    [ENTITY_JTI, ENTITY_STAFF, ENTITY_DELETE_UNLOCK]
  );
}

export async function persistRevokedStaffBeforeSql(
  staffId: string,
  cutoffMs: number
): Promise<void> {
  if (!staffId || !Number.isFinite(cutoffMs)) return;
  const safeCutoffMs = Math.trunc(cutoffMs);
  // Retain staff cutoff for 24h past cutoff (covers max 12h session TTL with safety margin)
  const expiresAtMs = safeCutoffMs + 24 * 60 * 60 * 1000;
  const scopeKey = `${KEY_PREFIX_STAFF}${staffId}`;
  const existing = await pool.query<{ response_json: string }>(
    `SELECT response_json FROM idempotency_keys WHERE scope_key = $1 LIMIT 1`,
    [scopeKey]
  );
  const prevCutoff = Number(parseJsonObject(existing.rows[0]?.response_json || '{}').cutoffMs || 0);
  const effectiveCutoff = Math.max(prevCutoff, safeCutoffMs);
  const payload = JSON.stringify({ cutoffMs: effectiveCutoff, expiresAtMs });
  await pool.query(
    `INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, status_code, response_json, expires_at, created_at)
     VALUES ($1, $2, $3, $4, 200, $5, $6, NOW())
     ON CONFLICT (scope_key) DO UPDATE SET
       response_json = EXCLUDED.response_json,
       expires_at = GREATEST(idempotency_keys.expires_at, EXCLUDED.expires_at)`,
    [scopeKey, SECURITY_CLINIC_ID, SECURITY_ACTOR_UID, ENTITY_STAFF, payload, new Date(expiresAtMs)]
  );
}

export async function persistDeleteUnlockRevokedSql(uid: string, cutoffMs: number): Promise<void> {
  if (!uid || !Number.isFinite(cutoffMs)) return;
  const safeCutoffMs = Math.trunc(cutoffMs);
  // Delete unlock tokens expire in 10 min; retain cutoff for 1h
  const expiresAtMs = safeCutoffMs + 60 * 60 * 1000;
  const scopeKey = `${KEY_PREFIX_DELETE_UNLOCK}${uid}`;
  const existing = await pool.query<{ response_json: string }>(
    `SELECT response_json FROM idempotency_keys WHERE scope_key = $1 LIMIT 1`,
    [scopeKey]
  );
  const prevCutoff = Number(parseJsonObject(existing.rows[0]?.response_json || '{}').cutoffMs || 0);
  const effectiveCutoff = Math.max(prevCutoff, safeCutoffMs);
  const payload = JSON.stringify({ cutoffMs: effectiveCutoff, expiresAtMs });
  await pool.query(
    `INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, status_code, response_json, expires_at, created_at)
     VALUES ($1, $2, $3, $4, 200, $5, $6, NOW())
     ON CONFLICT (scope_key) DO UPDATE SET
       response_json = EXCLUDED.response_json,
       expires_at = GREATEST(idempotency_keys.expires_at, EXCLUDED.expires_at)`,
    [
      scopeKey,
      SECURITY_CLINIC_ID,
      SECURITY_ACTOR_UID,
      ENTITY_DELETE_UNLOCK,
      payload,
      new Date(expiresAtMs),
    ]
  );
}

export async function loadActiveSecurityRevocationsSql(): Promise<{
  jtis: Array<{ jti: string; expiresAtMs: number }>;
  staffCutoffs: Array<{ staffId: string; cutoffMs: number }>;
  deleteUnlockCutoffs: Array<{ uid: string; cutoffMs: number }>;
}> {
  const nowMs = Date.now();
  await pool.query(
    `DELETE FROM idempotency_keys WHERE entity_type IN ($1, $2, $3) AND expires_at <= NOW()`,
    [ENTITY_JTI, ENTITY_STAFF, ENTITY_DELETE_UNLOCK]
  );
  const res = await pool.query<{
    scope_key: string;
    entity_type: string;
    response_json: string;
    expires_at: Date;
  }>(
    `SELECT scope_key, entity_type, response_json, expires_at
     FROM idempotency_keys
     WHERE entity_type IN ($1, $2, $3) AND expires_at > NOW()`,
    [ENTITY_JTI, ENTITY_STAFF, ENTITY_DELETE_UNLOCK]
  );
  const jtis: Array<{ jti: string; expiresAtMs: number }> = [];
  const staffCutoffs: Array<{ staffId: string; cutoffMs: number }> = [];
  const deleteUnlockCutoffs: Array<{ uid: string; cutoffMs: number }> = [];
  for (const row of res.rows) {
    const parsed = parseJsonObject(row.response_json);
    const expiresAtMs = Number(parsed.expiresAtMs || (row.expires_at instanceof Date ? row.expires_at.getTime() : 0));
    const cutoffMs = Number(parsed.cutoffMs || 0);
    if (row.entity_type === ENTITY_JTI && row.scope_key.startsWith(KEY_PREFIX_JTI) && expiresAtMs > nowMs) {
      jtis.push({
        jti: row.scope_key.slice(KEY_PREFIX_JTI.length),
        expiresAtMs,
      });
    } else if (
      row.entity_type === ENTITY_STAFF &&
      row.scope_key.startsWith(KEY_PREFIX_STAFF) &&
      Number.isFinite(cutoffMs) &&
      cutoffMs > 0
    ) {
      staffCutoffs.push({
        staffId: row.scope_key.slice(KEY_PREFIX_STAFF.length),
        cutoffMs,
      });
    } else if (
      row.entity_type === ENTITY_DELETE_UNLOCK &&
      row.scope_key.startsWith(KEY_PREFIX_DELETE_UNLOCK) &&
      Number.isFinite(cutoffMs) &&
      cutoffMs > 0
    ) {
      deleteUnlockCutoffs.push({
        uid: row.scope_key.slice(KEY_PREFIX_DELETE_UNLOCK.length),
        cutoffMs,
      });
    }
  }
  return { jtis, staffCutoffs, deleteUnlockCutoffs };
}

export async function deleteSecurityRevocationKeySql(scopeKey: string): Promise<void> {
  if (!scopeKey) return;
  const fullKey = scopeKey.startsWith('sec:') ? scopeKey : `sec:${scopeKey}`;
  await pool.query(`DELETE FROM idempotency_keys WHERE scope_key = $1`, [fullKey]);
}

export async function upsertOtpChallengeSql(params: {
  phoneDigest: string;
  codeHash: string;
  expiresAtMs: number;
}): Promise<void> {
  const safeExpMs = Math.trunc(params.expiresAtMs);
  const payload = JSON.stringify({ codeHash: params.codeHash, expiresAtMs: safeExpMs });
  await pool.query(
    `INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, status_code, response_json, expires_at, created_at)
     VALUES ($1, $2, $3, $4, 200, $5, $6, NOW())
     ON CONFLICT (scope_key) DO UPDATE SET
       response_json = EXCLUDED.response_json,
       expires_at = EXCLUDED.expires_at`,
    [
      `${KEY_PREFIX_OTP}${params.phoneDigest}`,
      SECURITY_CLINIC_ID,
      SECURITY_ACTOR_UID,
      ENTITY_OTP,
      payload,
      new Date(safeExpMs),
    ]
  );
  await pool.query(`DELETE FROM idempotency_keys WHERE entity_type = $1 AND expires_at <= NOW()`, [
    ENTITY_OTP,
  ]);
}

export async function getOtpChallengeSql(
  phoneDigest: string
): Promise<{ codeHash: string; expiresAtMs: number } | null> {
  const res = await pool.query<{ response_json: string; expires_at: Date }>(
    `SELECT response_json, expires_at FROM idempotency_keys WHERE scope_key = $1 AND entity_type = $2 LIMIT 1`,
    [`${KEY_PREFIX_OTP}${phoneDigest}`, ENTITY_OTP]
  );
  const row = res.rows[0];
  if (!row) return null;
  const parsed = parseJsonObject(row.response_json);
  const codeHash = typeof parsed.codeHash === 'string' ? parsed.codeHash : '';
  const expiresAtMs = Number(
    parsed.expiresAtMs || (row.expires_at instanceof Date ? row.expires_at.getTime() : 0)
  );
  if (!codeHash || !Number.isFinite(expiresAtMs)) return null;
  return { codeHash, expiresAtMs };
}

export async function deleteOtpChallengeSql(phoneDigest: string): Promise<void> {
  await pool.query(`DELETE FROM idempotency_keys WHERE scope_key = $1 AND entity_type = $2`, [
    `${KEY_PREFIX_OTP}${phoneDigest}`,
    ENTITY_OTP,
  ]);
}
