import { getCurrentClinicActorUid } from '../firebase';
import { fetchSqlRevision, previewRecoveryPatientIdentities } from './sqlSyncClient';
import { getClinicCacheScope, isClinicVaultUnlocked } from './clinicIndexedDb';
import { createRecoveryArchive, inspectRecoveryArchive, decodeRecoveryArchive } from '../lib/legacyRecoveryArchive.mjs';
import { normalizeRecoveryCandidates, summarizeRecoveryPlan } from '../lib/recoveryPatientPlan.mjs';

type RecoverySource = 'legacy-v2' | 'legacy-v3' | 'current-legacy-index' | 'legacy-localStorage';
type RecoveryEntry = { source: RecoverySource; store: string; rows: Array<{ key: IDBValidKey; value: unknown }> };
const OLD_STORES = ['clinic_kv','patients_idx','phone_directory','call_log','sync_outbox'];
const LOCAL_KEYS = ['minadental_clinic_state_v1','minadental_backups_v1','minadental_archived_patients_v1'];
async function authorizeOwner() {
  const actor = getCurrentClinicActorUid();
  const scope = getClinicCacheScope();
  if (!actor || !scope || !isClinicVaultUnlocked(scope)) throw new Error('RECOVERY_SESSION_REQUIRED');
  const revision = await fetchSqlRevision();
  if (revision.isOwner !== true || getCurrentClinicActorUid() !== actor || getClinicCacheScope() !== scope || !isClinicVaultUnlocked(scope)) throw new Error('RECOVERY_OWNER_REQUIRED');
  return {actor,scope};
}
async function recheckOwner(expected: {actor:string;scope:string}) {
  const current = await authorizeOwner();
  if (current.actor !== expected.actor || current.scope !== expected.scope) throw new Error('RECOVERY_SESSION_CHANGED');
}
// Open only an existing DB, without version changes or creating a new database.
function openExistingDb(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open(name);
    let absent=false;
    req.onupgradeneeded = () => { absent=true; req.transaction?.abort(); };
    req.onerror = () => absent ? resolve(null) : reject(req.error ?? new Error('RECOVERY_DB_READ_FAILED'));
    req.onblocked = () => reject(new Error('RECOVERY_DB_BLOCKED'));
    req.onsuccess = () => { const db=req.result;db.onversionchange=()=>db.close();resolve(db); };
  });
}
async function readStores(name:string,source:RecoverySource,allowed:string[]):Promise<RecoveryEntry[]> {
  const db=await openExistingDb(name);
  if(!db) return [];
  try {
    const stores=allowed.filter(n=>db.objectStoreNames.contains(n));
    if(!stores.length)return [];
    return await new Promise<RecoveryEntry[]>((resolve,reject)=>{
      const tx=db.transaction(stores,'readonly');
      const requests=stores.map(store=>{const s=tx.objectStore(store);return {store,keys:s.getAllKeys(),values:s.getAll()};});
      tx.oncomplete=()=>{
        try {
          const entries=requests.map(({store,keys,values})=>{
            if(keys.result.length!==values.result.length)throw new Error('RECOVERY_INCONSISTENT_READ');
            return {source,store,rows:keys.result.map((key,i)=>({key,value:values.result[i]}))};
          });
          resolve(entries.filter(e=>e.rows.length>0));
        } catch(e){reject(e);}
      };
      tx.onerror=()=>reject(tx.error??new Error('RECOVERY_READ_FAILED'));
      tx.onabort=()=>reject(tx.error??new Error('RECOVERY_READ_ABORTED'));
    });
  } finally {db.close();}
}
// Refuse unsupported structured-clone values instead of silently losing binary or Date data.
function assertJsonCompatible(value:unknown,seen=new WeakSet<object>()):void {
  if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='undefined')return;
  if(typeof value==='number'){if(!Number.isFinite(value))throw new Error('RECOVERY_NON_JSON_DATA');return;}
  if(typeof value!=='object')throw new Error('RECOVERY_NON_JSON_DATA');
  if(seen.has(value))throw new Error('RECOVERY_CIRCULAR_DATA');
  const proto=Object.getPrototypeOf(value);
  if(!Array.isArray(value)&&proto!==Object.prototype&&proto!==null)throw new Error('RECOVERY_NON_JSON_DATA');
  seen.add(value);
  for(const child of Object.values(value))assertJsonCompatible(child,seen);
  seen.delete(value);
}
export async function exportLegacyRecovery(passphrase:string) {
  const grant=await authorizeOwner();
  const entries:RecoveryEntry[]=[];
  entries.push(...await readStores('minadental_idb_v2','legacy-v2',OLD_STORES));
  entries.push(...await readStores('minadental_idb_v3','legacy-v3',OLD_STORES));
  entries.push(...await readStores(grant.scope,'current-legacy-index',['patients_idx','phone_directory','call_log','sync_outbox']));
  const localRows=LOCAL_KEYS.flatMap(key=>{const value=localStorage.getItem(key);return value===null?[]:[{key,value}];});
  if(localRows.length)entries.push({source:'legacy-localStorage',store:'localStorage',rows:localRows});
  assertJsonCompatible(entries);
  if(!entries.length)throw new Error('RECOVERY_NO_LEGACY_DATA');
  await recheckOwner(grant);
  const encrypted=await createRecoveryArchive(passphrase,entries);
  // Verify the exact portable archive before offering it to the owner.
  const verified=await inspectRecoveryArchive(passphrase,encrypted);
  await recheckOwner(grant);
  return {encrypted,summary:verified.summary as Array<{source:string;store:string;count:number}>};
}
export async function verifyLegacyRecovery(passphrase:string,file:File) {
  const grant=await authorizeOwner();
  if(file.size>100*1024*1024)throw new Error('RECOVERY_TOO_LARGE');
  const result=await inspectRecoveryArchive(passphrase,await file.text());
  await recheckOwner(grant);
  return result as {createdAt:string;summary:Array<{source:string;store:string;count:number}>};
}

export type RecoveryPlanSummary = {total:number;duplicateOccurrences:number;archiveConflicts:number;sameIdentity:number;serverConflicts:number;archived:number;noExactMatch:number;invalid:number;excluded:number};
export async function previewLegacyRecovery(passphrase:string,file:File):Promise<RecoveryPlanSummary> {
  const grant=await authorizeOwner();
  if(file.size>100*1024*1024)throw Error('RECOVERY_TOO_LARGE');
  const archive=await decodeRecoveryArchive(passphrase,await file.text());
  const normalized=normalizeRecoveryCandidates(archive.entries);
  const candidates=normalized.candidates as Array<{id:string;fileNumber:string;nationalId:string}>;
  const comparisons:Array<{status:string;matches:number}>=[];
  for(let i=0;i<candidates.length;i+=100){
    await recheckOwner(grant);
    // Only three identifiers leave the device; no notes or clinical data are uploaded.
    const identities=candidates.slice(i,i+100).map(({id,fileNumber,nationalId})=>({id,fileNumber,nationalId}));
    const result=await previewRecoveryPatientIdentities(identities);
    if(!Array.isArray(result.comparisons)||result.comparisons.length!==identities.length)throw Error('RECOVERY_INCOMPLETE_COMPARISON');
    comparisons.push(...result.comparisons);
  }
  await recheckOwner(grant);
  return summarizeRecoveryPlan(normalized,comparisons) as RecoveryPlanSummary;
}
