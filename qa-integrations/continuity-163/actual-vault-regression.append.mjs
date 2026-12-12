
// CONTINUITY 162: production storage API, real browser IndexedDB and real AES-GCM.
// Identity only is the existing synthetic harness boundary. No replacement storage implementation.
// INTEGRATED-VAULT-001: deterministic read/seal/write interleaving across two tabs.
test('INTEGRATED-VAULT-001 actual snapshot writer rejects concurrent overwrite',{timeout:60000},async()=>isolated(async(page,context)=>{
  await page.evaluate(async()=>{await fixture.unlock();if(!await fixture.storage.idbWriteSnapshot({patients:[],marker:'initial'}))throw Error('seed failed');});
  const second=await context.newPage();await second.goto(origin);await second.waitForFunction(()=>!!globalThis.fixture);await second.evaluate(()=>fixture.unlock());
  await page.evaluate(()=>{
    const original=SubtleCrypto.prototype.encrypt;
    let release;
    const gate=new Promise(r=>{release=r;});
    globalThis.__mdRace={entered:false,release,restore:()=>{SubtleCrypto.prototype.encrypt=original;}};
    SubtleCrypto.prototype.encrypt=async function(...args){globalThis.__mdRace.entered=true;await gate;return original.apply(this,args);};
    globalThis.__mdRace.pending=fixture.storage.idbWriteSnapshot({patients:[],marker:'stale-tab'});
  });
  try{
    await page.waitForFunction(()=>globalThis.__mdRace.entered,{},{timeout:10000});
    assert.equal(await second.evaluate(()=>fixture.storage.idbWriteSnapshot({patients:[],marker:'fresh-tab'})),true);
  }finally{await page.evaluate(()=>{globalThis.__mdRace.restore();globalThis.__mdRace.release();});}
  assert.equal(await page.evaluate(()=>globalThis.__mdRace.pending),false,'MD_EXPECTED_STALE_WRITE_ACCEPTED');
  assert.equal((await second.evaluate(()=>fixture.storage.idbReadSnapshot())).marker,'fresh-tab');
  await page.reload();await page.waitForFunction(()=>!!globalThis.fixture);await page.evaluate(()=>fixture.unlock());
  assert.equal((await page.evaluate(()=>fixture.storage.idbReadSnapshot())).marker,'fresh-tab');
}));

// INTEGRATED-VAULT-002: revoke the actual vault grant during successful IDB put event.
test('INTEGRATED-VAULT-002 actual snapshot write aborts when grant is revoked before commit',{timeout:60000},async()=>isolated(async page=>{
  const result=await page.evaluate(async()=>{
    await fixture.unlock();if(!await fixture.storage.idbWriteSnapshot({patients:[],marker:'before'}))throw Error('seed failed');
    const original=IDBObjectStore.prototype.put;let injected=false;
    IDBObjectStore.prototype.put=function(...args){
      const req=original.apply(this,args);
      if(this.name==='clinic_kv'&&args[1]==='snapshot_v3')req.addEventListener('success',()=>{injected=true;fixture.storage.clearClinicCacheScope(fixture.scope);},{once:true});
      return req;
    };
    let accepted;
    try{accepted=await fixture.storage.idbWriteSnapshot({patients:[],marker:'revoked'});}finally{IDBObjectStore.prototype.put=original;}
    await fixture.unlock();return {injected,accepted,marker:(await fixture.storage.idbReadSnapshot()).marker};
  });
  assert.deepEqual(result,{injected:true,accepted:false,marker:'before'},'MD_EXPECTED_REVOKED_WRITE_ACCEPTED');
}));

// INTEGRATED-VAULT-003: normal path remains durable after closing and opening a new tab.
test('INTEGRATED-VAULT-003 actual snapshot writer remains readable after reload',{timeout:60000},async()=>isolated(async page=>{
  assert.equal(await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.idbWriteSnapshot({patients:[],marker:'durable'});}),true);
  await page.reload();await page.waitForFunction(()=>!!globalThis.fixture);
  await page.evaluate(()=>fixture.unlock());
  assert.equal((await page.evaluate(()=>fixture.storage.idbReadSnapshot())).marker,'durable');
}));
