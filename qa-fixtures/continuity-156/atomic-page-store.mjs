// Isolated candidate; never install into the production vault without review.
// A caller supplies a newly sealed full projection. AAD must bind the scope and revision.
import {validatePage} from './change-feed-page.mjs';
export function commitPage(db,{key,expected,page,sealed,isCurrent}) {
  const next=validatePage(page);
  if(page.after!==expected.after || page.upper!==expected.upper || !isCurrent()) return Promise.reject(Error('STALE_REQUEST'));
  if(!(sealed instanceof ArrayBuffer)||sealed.byteLength<28) return Promise.reject(Error('INVALID_SEALED_PROJECTION'));
  return new Promise((resolve,reject)=>{
    let failure;
    const tx=db.transaction(['state'],'readwrite',{durability:'strict'});
    const store=tx.objectStore('state');
    const abort=reason=>{failure=Error(reason);try{tx.abort()}catch{}};
    tx.onabort=()=>reject(failure||tx.error||Error('ABORTED'));
    tx.oncomplete=()=>resolve(next);
    const read=store.get(key);
    read.onsuccess=()=>{
      const prior=read.result;
      if(!isCurrent() || !prior || ['actor','scope','epoch','after','upper','revision'].some(k=>prior[k]!==expected[k])) return abort('STALE_CHECKPOINT');
      const put=store.put({...prior,after:next.next,upper:next.complete?null:next.upper,revision:crypto.randomUUID(),sealed},key);
      put.onsuccess=()=>{if(!isCurrent())abort('STALE_SESSION')};
    };
  });
}
