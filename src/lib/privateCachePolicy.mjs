// Only compare storage revisions; no plaintext is used as an index token.
export function privateRowRevision(row) {
  return row === undefined ? null : typeof row?.revision === 'string' ? row.revision : 'invalid';
}
export function mergeByStableId(previous, incoming) {
  const map = new Map((previous || []).map(x => [x.id, x]));
  for (const x of incoming || []) map.set(x.id, x);
  return [...map.values()];
}
export function phoneBucketAfterUpdate(previous, incoming, phoneKey, getKeys) {
  const entries = mergeByStableId(previous, incoming);
  return entries.filter(entry => getKeys(entry).includes(phoneKey));
}
export function isPrivateRow(row) {
  return Boolean(row && typeof row.id === 'string' && typeof row.revision === 'string' && row.encrypted?.format === 'minadental-vault');
}
