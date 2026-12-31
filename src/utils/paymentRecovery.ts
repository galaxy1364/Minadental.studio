// Only random request keys and hashed scope IDs. Never store patient or payment payloads.
export async function paymentScope(actor:string, patient:string, plan:string):Promise<string> {
  if (!actor || !patient || !plan) throw Error('شناسهٔ کاربر یا برنامه اقساط مشخص نیست.');
  const bytes=new TextEncoder().encode(JSON.stringify([actor,patient,plan]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

// Compare and swap in one IndexedDB transaction. Wait for commit before sending any POST.
export function paymentKey(scope:string, change?:{expected:string|null,next:string|null}):Promise<string|null>{
  return new Promise((resolve,reject)=>{
    const failed=()=>reject(Error('ذخیره یا بازیابی شناسهٔ پرداخت ممکن نیست. فرم را دوباره باز کنید.'));
    const open=indexedDB.open('md_payment_recovery_v1',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('pending');
    open.onerror=failed;
    open.onsuccess=()=>{
      const db=open.result;
      try{
        const tx=db.transaction('pending',change?'readwrite':'readonly',{durability:'strict'});
        let value:string|null=null;
        tx.oncomplete=()=>resolve(value);
        tx.onabort=failed;
        const store=tx.objectStore('pending');
        const read=store.get(scope);
        read.onsuccess=()=>{
          value=read.result??null;
          if(value!==null && (typeof value!=='string'||!value)){tx.abort();return}
          if(!change)return;
          if(value!==change.expected){tx.abort();return}
          value=change.next;
          if(value===null)store.delete(scope);
          else store.put(value,scope);
        };
      }catch{failed()}finally{db.close()}
    };
  });
}
