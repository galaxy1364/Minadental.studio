// Identity-bound storage keys and conditional acknowledgement; never infer ownership of legacy records.
export function outboxStorageKey(ownerUid, logicalId, revision) {
  return 'outbox:v4:' + JSON.stringify([ownerUid || null, logicalId, ownerUid ? null : revision]);
}
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function definedFields(value) {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}
export function prepareOutboxRecord(item, ownerUid, revision, prior) {
  const owner = ownerUid || null;
  const id = outboxStorageKey(owner, item.id, revision);
  let payload = item.payload;
  if (owner && prior?.id === id && prior.ownerUid === owner && prior.logicalId === item.id && prior.method === item.method &&
      ['UPSERT', 'CATALOGS'].includes(item.method) && isObject(prior.payload) && isObject(payload)) {
    payload = { ...prior.payload, ...definedFields(payload) };
  }
  return { ...item, id, logicalId: item.id, ownerUid: owner, revision, payload, blockedReason: undefined };
}
export function isOwnedRecord(record, ownerUid) {
  return Boolean(ownerUid && record?.ownerUid === ownerUid && typeof record.logicalId === 'string' &&
    typeof record.revision === 'string' && record.id === outboxStorageKey(ownerUid, record.logicalId, record.revision));
}
export function outboxStatus(records, ownerUid) {
  const owned = records.filter((r) => isOwnedRecord(r, ownerUid));
  return {
    pending: owned.filter((r) => !r.blockedReason).length,
    blocked: owned.filter((r) => Boolean(r.blockedReason)).length,
    unassigned: records.filter((r) => !r.ownerUid || !isOwnedRecord(r, r.ownerUid)).length,
  };
}
export function replayableOutbox(records, ownerUid) {
  return records.filter((r) => isOwnedRecord(r, ownerUid) && !r.blockedReason)
    .map(({ logicalId, id, ...record }) => ({ ...record, id: logicalId, storageKey: id }));
}
export function matchesOutboxRevision(record, queued) {
  return Boolean(record && queued && isOwnedRecord(record, queued.ownerUid) &&
    record.id === queued.storageKey && record.revision === queued.revision && record.logicalId === queued.id);
}
