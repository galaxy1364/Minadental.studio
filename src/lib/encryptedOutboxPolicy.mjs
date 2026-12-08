import { privateIndexToken, sealVaultRecord, openVaultRecord } from './clinicVault.mjs';
import { isOwnedRecord, prepareOutboxRecord, replayableOutbox } from './offlineOutboxPolicy.mjs';
const methods = new Set(['UPSERT','DELETE','CATALOGS','INVENTORY_OPS','EXTENDED_OPS','ATTACHMENT_CREATE','CONSENT_CREATE']);
export async function outboxToken(grant, logicalId) {
  return privateIndexToken(grant.indexKey, grant.scope, 'offline-outbox', logicalId);
}
export function legacyRecoveryCount(rows, actor) {
  return rows.filter(r => !r?.ownerUid || r.ownerUid === actor).length;
}
export async function encodeQueuedRow(grant, actor, item, revision, prior) {
  if (!actor || !item?.id || !methods.has(item.method)) throw new Error('OUTBOX_INVALID');
  if (prior && (!isOwnedRecord(prior, actor) || prior.logicalId !== item.id)) throw new Error('OUTBOX_OWNER_MISMATCH');
  const record = prepareOutboxRecord(item, actor, revision, prior);
  const id = await outboxToken(grant, item.id);
  return encodeExistingQueuedRow(grant, id, record);
}
export async function encodeExistingQueuedRow(grant, id, record) {
  return { id, revision: record.revision, encrypted: await sealVaultRecord(grant.key, grant.scope, 'outbox:' + id + ':' + record.revision, record) };
}
export async function decodeQueuedRow(grant, actor, row) {
  if (!row || typeof row.id !== 'string' || typeof row.revision !== 'string') throw new Error('OUTBOX_INVALID_ROW');
  const decoded = await openVaultRecord(grant.key, grant.scope, 'outbox:' + row.id + ':' + row.revision, row.encrypted);
  if (!isOwnedRecord(decoded, actor) || decoded.revision !== row.revision || !methods.has(decoded.method) || await outboxToken(grant, decoded.logicalId) !== row.id) throw new Error('OUTBOX_INVALID_RECORD');
  return decoded;
}
export async function replayEncryptedRows(grant, actor, rows) {
  const decoded = await Promise.all(rows.map(row => decodeQueuedRow(grant, actor, row)));
  return replayableOutbox(decoded, actor).map(record => ({ ...record, vaultScope: grant.scope }));
}
