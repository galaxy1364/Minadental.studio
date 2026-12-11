import { createVaultHeader, unlockVaultHeader, sealVaultRecord, openVaultRecord } from './clinicVault.mjs';
const FORMAT = 'minadental-legacy-recovery';
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_FILE_CHARS = 100 * 1024 * 1024;
const enc = new TextEncoder();
const allowedSources = new Set(['legacy-v2','legacy-v3','current-legacy-index','legacy-localStorage']);
const allowedStores = new Set(['clinic_kv','patients_idx','phone_directory','call_log','sync_outbox','localStorage']);
function toBase64(bytes) {
  let s = '';
  for (let i=0;i<bytes.length;i+=8192) s += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
function fromBase64(s, max) {
  if (typeof s !== 'string' || s.length > Math.ceil(max/3)*4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('RECOVERY_INVALID_BYTES');
  const raw=atob(s);
  if(raw.length>max) throw new Error('RECOVERY_TOO_LARGE');
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
function packEnvelope(e) { return {...e, iv:toBase64(e.iv),cipher:toBase64(e.cipher)}; }
function unpackEnvelope(e,max=MAX_BYTES+16) {
  if(e?.format!=='minadental-vault'||e.version!==1) throw new Error('RECOVERY_INVALID_ENVELOPE');
  return {format:e.format,version:e.version,iv:fromBase64(e.iv,12),cipher:fromBase64(e.cipher,max)};
}
function validateEntries(entries) {
  if(!Array.isArray(entries)) throw new Error('RECOVERY_INVALID_ENTRIES');
  for(const entry of entries) {
    if(!entry||!allowedSources.has(entry.source)||!allowedStores.has(entry.store)||!Array.isArray(entry.rows)) throw new Error('RECOVERY_INVALID_SOURCE');
    for(const row of entry.rows) if(!row||!Object.hasOwn(row,'key')||!Object.hasOwn(row,'value')) throw new Error('RECOVERY_INVALID_ROW');
  }
  return entries;
}
export function summarizeRecovery(entries) {
  return validateEntries(entries).map(({source,store,rows})=>({source,store,count:rows.length}));
}
export async function createRecoveryArchive(passphrase,entries) {
  if(typeof passphrase!=='string'||Array.from(passphrase).length<16) throw new Error('RECOVERY_PASSPHRASE_TOO_SHORT');
  const payload={version:1,createdAt:new Date().toISOString(),entries:validateEntries(entries)};
  if(enc.encode(JSON.stringify(payload)).length>MAX_BYTES) throw new Error('RECOVERY_TOO_LARGE');
  const archiveId=globalThis.crypto.randomUUID();
  const scope=FORMAT+':'+archiveId;
  const {header,key}=await createVaultHeader(passphrase,scope);
  const sealed=await sealVaultRecord(key,scope,'archive',payload);
  return JSON.stringify({format:FORMAT,version:1,archiveId,header:{version:header.version,iterations:header.iterations,salt:toBase64(header.salt),verifier:packEnvelope(header.verifier)},sealed:packEnvelope(sealed)});
}
export async function decodeRecoveryArchive(passphrase,serialized) {
  if(typeof serialized!=='string'||serialized.length>MAX_FILE_CHARS) throw new Error('RECOVERY_TOO_LARGE');
  const archive=JSON.parse(serialized);
  if(archive?.format!==FORMAT||archive.version!==1||typeof archive.archiveId!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(archive.archiveId)) throw new Error('RECOVERY_INVALID_FORMAT');
  const scope=FORMAT+':'+archive.archiveId;
  const key=await unlockVaultHeader(passphrase,scope,{version:archive.header?.version,iterations:archive.header?.iterations,salt:fromBase64(archive.header?.salt,16),verifier:unpackEnvelope(archive.header?.verifier,256)});
  const payload=await openVaultRecord(key,scope,'archive',unpackEnvelope(archive.sealed));
  if(payload?.version!==1||typeof payload.createdAt!=='string') throw new Error('RECOVERY_INVALID_PAYLOAD');
  validateEntries(payload.entries);
  return payload;
}
export async function inspectRecoveryArchive(passphrase,serialized) {
  const payload=await decodeRecoveryArchive(passphrase,serialized);
  return {createdAt:payload.createdAt,summary:summarizeRecovery(payload.entries)};
}
