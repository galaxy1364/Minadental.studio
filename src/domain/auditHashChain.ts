/**
 * MinaDental — Tamper-Evident Cryptographic Hash Chain Utilities
 * Pure SHA-256 chain computation and integrity verifier for immutable clinic audit logs.
 */

import crypto from 'crypto';

export const AUDIT_CHAIN_GENESIS_HASH = '0'.repeat(64);

export interface AuditChainLinkInput {
  clinicId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  payloadSha256: string;
  prevHash: string;
  createdAtIso: string;
}

export interface AuditChainStoredLink extends AuditChainLinkInput {
  seq: number;
  entryHash: string;
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

/**
 * Computes a deterministic SHA-256 fingerprint of a canonical JSON payload (sorted keys).
 */
export function hashAuditPayload(payload: unknown): string {
  const canonical = canonicalJsonStringify(payload);
  return sha256Hex(canonical);
}

function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
    .join(',')}}`;
}

export function computeAuditEntryHash(input: AuditChainLinkInput): string {
  const preimage = [
    input.prevHash || AUDIT_CHAIN_GENESIS_HASH,
    input.clinicId,
    input.actorUid,
    input.actorEmail.toLowerCase(),
    input.action,
    input.entityType,
    input.entityId,
    input.payloadSha256,
    input.createdAtIso,
  ].join('|');
  return sha256Hex(preimage);
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
  reason?: string;
}

/**
 * Verifies an ordered sequence (oldest -> newest) of hash-chained audit links.
 * Detects any inserted, deleted, reordered, or modified audit entry down to a single bit.
 */
export function verifyAuditChainLinks(links: AuditChainStoredLink[]): AuditChainVerificationResult {
  let expectedPrev = AUDIT_CHAIN_GENESIS_HASH;
  for (let i = 0; i < links.length; i += 1) {
    const link = links[i];
    if (link.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSeq: link.seq,
        reason: `PREV_HASH_MISMATCH at seq=${link.seq}`,
      };
    }
    const recomputed = computeAuditEntryHash(link);
    if (recomputed !== link.entryHash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSeq: link.seq,
        reason: `ENTRY_HASH_MISMATCH at seq=${link.seq}`,
      };
    }
    expectedPrev = link.entryHash;
  }
  return { valid: true, checkedCount: links.length };
}
