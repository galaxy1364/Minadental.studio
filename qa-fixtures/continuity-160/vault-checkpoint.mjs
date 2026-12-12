// Candidate adapter. Inject the existing production sealVaultRecord/openVaultRecord.
// No caller-provided ciphertext is accepted. AAD authenticates checkpoint metadata.
import {seq} from './change-feed-page.mjs';
const fields=['actor','scope','epoch','revision','after','upper'];
function validate(m){
  if(!m || !['actor','scope','epoch','revision'].every(k=>typeof m[k]==='string'&&m[k].length>0&&m[k].length<=512))throw Error('INVALID_METADATA');
  const after=seq(m.after);
  if(m.upper!==null&&seq(m.upper)<after)throw Error('INVALID_METADATA');
  return Object.fromEntries(fields.map(k=>[k,m[k]]));
}
const recordKey=m=>JSON.stringify(['sync-checkpoint-v1',m.actor,m.epoch,m.revision,m.after,m.upper]);
function guard(isCurrent){if(isCurrent()!==true)throw Error('STALE_SESSION')}
export function makeCheckpointCodec({sealVaultRecord,openVaultRecord}) {
  return Object.freeze({
    async seal({key,metadata,projection,isCurrent}){
      guard(isCurrent);const m=validate(metadata);
      const encrypted=await sealVaultRecord(key,m.scope,recordKey(m),projection);
      guard(isCurrent);return {...m,encrypted};
    },
    async open({key,record,actor,scope,isCurrent}){
      guard(isCurrent);const m=validate(record);
      if(m.actor!==actor||m.scope!==scope)throw Error('WRONG_SCOPE');
      const projection=await openVaultRecord(key,m.scope,recordKey(m),record.encrypted);
      guard(isCurrent);return {metadata:m,projection};
    }
  });
}
