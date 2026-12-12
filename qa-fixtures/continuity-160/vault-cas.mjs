// Candidate for the existing clinic_kv store. No migration or production write.
import {seq,validatePage} from './change-feed-page.mjs';
import {makeCheckpointCodec} from './vault-checkpoint.mjs';
import {sealVaultRecord,openVaultRecord} from './clinicVault.mjs';
const codec=makeCheckpointCodec({sealVaultRecord,openVaultRecord});
const fields=['actor','scope','epoch','revision','after','upper'];
const bytesEqual=(a,b)=>a instanceof Uint8Array&&b instanceof Uint8Array&&a.length===b.length&&a.every((v,i)=>v===b[i]);
export function sameCheckpoint(a,b){
  if(a===undefined||b===undefined)return a===b;
  return !!a&&!!b&&fields.every(k=>a[k]===b[k])&&a.encrypted?.format==='minadental-vault'&&b.encrypted?.format==='minadental-vault'&&a.encrypted.version===1&&b.encrypted.version===1&&bytesEqual(a.encrypted.iv,b.encrypted.iv)&&bytesEqual(a.encrypted.cipher,b.encrypted.cipher);
}
function current(guard){if(guard()!==true)throw Error('STALE_SESSION')}
// floor is a trusted externally established minimum for this actor/scope/epoch.
// A server head alone is NOT a rollback floor. No trusted authority is implemented here.
export function checkAuthority(meta,authority){
  if(!authority||fields.slice(0,3).some(k=>meta[k]!==authority[k]))throw Error('AUTHORITY_SCOPE_MISMATCH');
  const floor=seq(authority.floor),head=seq(authority.head),after=seq(meta.after);
  if(floor>head||after<floor||after>head||(meta.upper!==null&&seq(meta.upper)>head))throw Error('CHECKPOINT_OUTSIDE_AUTHORITY');
}
export async function prepareAdvance({key,prior,expected,authority,result,projection,isCurrent}){
  current(isCurrent);
  prior=structuredClone(prior);expected=structuredClone(expected);authority=structuredClone(authority);result=structuredClone(result);projection=structuredClone(projection);
  const opened=await codec.open({key,record:prior,actor:expected.actor,scope:expected.scope,isCurrent});
  if(fields.some(k=>opened.metadata[k]!==expected[k]))throw Error('STALE_CHECKPOINT');
  checkAuthority(opened.metadata,authority);
  const after=seq(expected.after),next=seq(result.next),upper=seq(result.upper);
  if(next<=after||next>upper||typeof result.complete!=='boolean'||result.complete!==(next===upper)||(expected.upper!==null&&result.upper!==expected.upper))throw Error('INVALID_ADVANCE');
  const metadata={...opened.metadata,revision:crypto.randomUUID(),after:result.next,upper:result.complete?null:result.upper};
  checkAuthority({...metadata,upper:result.upper},authority);
  const sealed=await codec.seal({key,metadata,projection,isCurrent});
  current(isCurrent);
  return {prior,next:sealed};
}
// Actual IndexedDB API. Cryptography must finish BEFORE this transaction begins.
// No async await inside callbacks. Compare all bytes, not just a revision token.
export function commitVaultCAS(db,{storeName='clinic_kv',recordKey,prior,next,isCurrent}){
  current(isCurrent);
  if(prior===undefined||!sameCheckpoint(prior,prior)||!sameCheckpoint(next,next))throw Error('INVALID_CAS_RECORD');
  const before=structuredClone(prior),replacement=structuredClone(next);
  if(fields.slice(0,3).some(k=>before[k]!==replacement[k])||before.revision===replacement.revision||seq(replacement.after)<=seq(before.after))throw Error('INVALID_CAS_ADVANCE');
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,'readwrite',{durability:'strict'});
    const store=tx.objectStore(storeName);let failure;
    const abort=reason=>{failure=Error(reason);try{tx.abort()}catch{}};
    tx.onabort=()=>reject(failure||tx.error||Error('CAS_ABORTED'));
    tx.onerror=()=>{failure=tx.error||Error('CAS_FAILED')};
    tx.oncomplete=()=>{try{current(isCurrent);resolve(true)}catch(e){reject(e)}};
    const read=store.get(recordKey);
    read.onsuccess=()=>{try{
      current(isCurrent);
      if(!sameCheckpoint(read.result,before))return abort('CAS_CONFLICT');
      const write=store.put(replacement,recordKey);
      write.onsuccess=()=>{try{current(isCurrent)}catch{abort('STALE_SESSION')}};
    }catch(e){abort(e.message)}};
  });
}

// Intended application entry: the actual caller must capture its VaultGrant guard,
// derive projection from authorized server payload and provide independent authority.
export async function advanceVaultPage(db,{recordKey,storeName,key,prior,expected,authority,page,projection,isCurrent}){
  current(isCurrent);
  page=structuredClone(page);expected=structuredClone(expected);authority=structuredClone(authority);
  if(page.after!==expected.after||page.upper!==expected.upper||page.head!==authority.head)throw Error('PAGE_AUTHORITY_MISMATCH');
  const result=validatePage(page);
  const prepared=await prepareAdvance({key,prior,expected,authority,result,projection,isCurrent});
  return commitVaultCAS(db,{recordKey,storeName,...prepared,isCurrent});
}
