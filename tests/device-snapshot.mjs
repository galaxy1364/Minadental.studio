import './offline-history.mjs';
import './patient-directory.mjs';
import './app-cache-policy.mjs';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
for (const engine of [chromium,webkit]) {
console.log(engine.name());
const browser=await engine.launch();
try {
const ctx=await browser.newContext();
const page=await ctx.newPage();
const code=stripTypeScriptTypes(readFileSync(process.argv[2]||'src/utils/clinicIndexedDb.ts','utf8'));
const driveCode=stripTypeScriptTypes(readFileSync('src/utils/googleDriveBackup.ts','utf8'));
const serve=route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/drive.js')return route.fulfill({contentType:'text/javascript',body:driveCode});
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<html></html>'});
  if(path==='/src/utils/db.js')return route.fulfill({contentType:'text/javascript',body:code});
  if(/^\/src\/lib\/[a-zA-Z]+\.mjs$/.test(path))return route.fulfill({contentType:'text/javascript',body:readFileSync('.'+path,'utf8')});
  return route.abort();
};
await ctx.route("https://test.invalid/**",serve);
async function open(){
  await page.goto('https://test.invalid/');
  await page.evaluate(async()=>{window.db=await import('/src/utils/db.js')});
}
await open();
const stats=await page.evaluate(async()=>{
  const patients=Array.from({length:1801},(_,i)=>({id:'p'+i,fileNumber:i,fullName:'SYNTHETIC-'+i,phone:String(9000000000+i),secondaryPhone:i<2?'9888888888':''}));
  const history=(kind,count)=>Array.from({length:count},(_,i)=>({
    id:kind+i,patientId:'p1800',kind,amount:i,updatedAtIso:'2026-12-30T12:00:00Z'
  }));
  window.payload={clinicName:'offline',patients,
    appointments:history('appointment',3007),treatments:history('treatment',5007),
    financials:history('installment',5007),implants:history('implant',3007),labOrders:history('labOrder',3007)
  };
  const orig=IDBDatabase.prototype.transaction;let reads=0;
  IDBDatabase.prototype.transaction=function(...args){if(args[0]==='phone_directory'&&args[1]==='readonly')reads++;return orig.apply(this,args)};
  const start=performance.now();
  const ok=await db.idbWriteSnapshot(payload);
  const elapsed=performance.now()-start;
  IDBDatabase.prototype.transaction=orig;
  return {ok,reads,elapsed,backup:await db.idbWriteBackups([{id:'backup1',data:payload}])};
});
console.log(stats);assert(stats.ok&&stats.backup);
await page.reload();
await page.evaluate(async()=>{window.db=await import("/src/utils/db.js")});
await ctx.setOffline(true);
const restored=await page.evaluate(async()=>{
  window.payload=await db.idbReadSnapshot();
  return [payload.patients.length,(await db.idbReadBackups())[0].data.patients.length,(await db.idbLookupCallerByPhone('۹۸۸۸۸۸۸۸۸۸')).length];
});
assert.deepEqual(restored,[1801,1801,2]);
assert.deepEqual(await page.evaluate(()=>[payload.appointments.at(-1).id,payload.treatments.at(-1).id,
  payload.financials.at(-1).amount,payload.implants.at(-1).id,payload.labOrders.at(-1).id]),
  ['appointment3006','treatment5006',5006,'implant3006','labOrder3006']);
console.log('OFFLINE_HISTORY_19035');
const ordered=await page.evaluate(async()=>{
  const result=await Promise.all([db.idbWriteSnapshot({...payload,clinicName:'first'}),db.idbWriteSnapshot({...payload,patients:[payload.patients[0]],clinicName:'second'})]);
  return [...result,(await db.idbReadSnapshot()).clinicName,(await db.idbLookupCallerByPhone('9888888888')).length];
});
console.log({restored,ordered});assert.deepEqual(ordered,[true,true,'second',2]);
assert.equal(stats.reads,29);
assert.deepEqual(await page.evaluate(async()=>(await db.idbLookupCallerByPhone('9000001800')).map(p=>p.id)),['p1800']);
const recovered=await page.evaluate(async()=>{
  const [copy]=await db.idbReadBackups();
  if(!await db.idbWriteSnapshot(copy.data)) return false;
  return JSON.stringify(await db.idbReadSnapshot())===JSON.stringify(copy.data);
});
assert.equal(recovered,true);
console.log('OFFLINE_SNAPSHOT_RESTORED');
await ctx.setOffline(false);
const portable=await page.evaluate(async()=>{
  const drive=await import('/drive.js');
  db.setDeviceCacheActor('owner-a');
  if(await db.idbReadSnapshot() || await db.idbReadBackups()) throw Error('LEGACY_LEAK');
  const first={...payload,clinicName:'owner-a-clinic'};
  if(!await db.idbWriteSnapshot(first) || !await db.idbWriteBackups([{id:'a',data:first}])) throw Error('SAVE');
  await db.idbAppendCallLog({id:'c',timestamp:1});
  db.setDeviceCacheActor('owner-b');
  if(await db.idbReadSnapshot() || await db.idbReadBackups() ||
    (await db.idbLookupCallerByPhone('9000001800')).length || (await db.idbReadCallLogs()).length) throw Error('CROSS_ACTOR');
  if(await db.idbWriteSnapshot(first,'owner-a')) throw Error('STALE_WRITE');
  await db.idbClearCallLogs();
  db.setDeviceCacheActor(null);
  if(await db.idbReadSnapshot() || await db.idbWriteSnapshot(first)) throw Error('LOGOUT');
  db.setDeviceCacheActor('owner-a');
  if((await db.idbReadCallLogs()).length!==1) throw Error('OTHER_LOG_REMOVED');
  for(const fault of ['quota','abort']){
    const put=IDBObjectStore.prototype.put;
    let hit=false;
    IDBObjectStore.prototype.put=function(...args){
      if(this.name==='patients_idx' && !hit){
        hit=true;
        if(fault==='quota')throw new DOMException('fixture','QuotaExceededError');
        this.transaction.abort();
        throw new DOMException('fixture','AbortError');
      }
      return put.apply(this,args);
    };
    let wrote;
    try { wrote=await db.idbWriteSnapshot({...first,clinicName:'failed',patients:first.patients.slice(0,1)}); }
    finally { IDBObjectStore.prototype.put=put; }
    if(!hit || wrote || (await db.idbReadSnapshot()).clinicName!==first.clinicName) throw Error('PARTIAL_'+fault);
  }
  const [copy]=await db.idbReadBackups();
  const password=crypto.randomUUID();
  const archive=await drive.encryptBackupPayloadForCloud(JSON.stringify(copy.data),password);
  if(!drive.isEncryptedCloudBackupEnvelope(archive)||archive.includes(first.clinicName)) throw Error('NOT_ENCRYPTED');
  return {archive,password};
});
const clean=await browser.newContext();
await clean.route('https://test.invalid/**',serve);
const target=await clean.newPage();
await target.goto('https://test.invalid/');
const result=await target.evaluate(async({archive,password})=>{
  const db=await import('/src/utils/db.js');
  const drive=await import('/drive.js');
  db.setDeviceCacheActor('owner-a');
  if(await db.idbReadSnapshot()) throw Error('NOT_EMPTY');
  let rejected=false;
  try {await drive.decryptBackupPayloadFromCloud(archive,'wrong-test-password');} catch {rejected=true;}
  if(!rejected || await db.idbReadSnapshot()) throw Error('INVALID_KEY_ACCEPTED');
  const plain=await drive.decryptBackupPayloadFromCloud(archive,password);
  if(!await db.idbWriteSnapshot(JSON.parse(plain))) throw Error('RESTORE_FAILED');
  const saved=await db.idbReadSnapshot();
  return [JSON.stringify(saved)===plain,saved.patients.length,saved.financials.length];
},portable);
assert.deepEqual(result,[true,1801,5007]);
await clean.close();
console.log('MD14 actor separation, quota, abort, wrong password, fresh device recovery passed');

// Verify real IndexedDB isolation across a rapid logout/login using the same UID.
await page.evaluate(async () => {
  const scope = 'minadental_cache_v4:backup-session';
  const login = () => db.activateClinicCacheScope('session-a', scope);
  login();
  if (!await db.idbWriteBackups([{id:'safe'}])) throw Error('BASE_BACKUP');
  const read = db.idbReadBackups();
  const write = db.idbWriteBackups([{id:'stale'}]);
  db.clearClinicCacheScope(scope);
  login();
  if ((await read) !== null || (await write) !== false) throw Error('SESSION_CROSSED');
  if ((await db.idbReadBackups())?.[0]?.id !== 'safe') throw Error('OVERWRITTEN');
  const now = Date.now;
  try {
    Date.now = () => now() + 16 * 60 * 1000;
    if (await db.idbReadBackups() || await db.idbWriteBackups([{id:'expired'}])) throw Error('EXPIRED');
  } finally { Date.now = now; }
  login();
  if ((await db.idbReadBackups())?.[0]?.id !== 'safe') throw Error('EXPIRED_WRITE');
  db.clearClinicCacheScope(scope);
});
console.log('MD15 same-UID login and expired lease passed on IndexedDB');

// Stop Chromium's renderer after the snapshot put, before the patient index commits.
if (engine === chromium) {
  const isolated = await browser.newContext();
  try {
    await isolated.route('https://test.invalid/**', serve);
    const writer = await isolated.newPage();
    await writer.goto('https://test.invalid/');
    assert.equal(await writer.evaluate(async () => {
      window.db = await import('/src/utils/db.js');
      db.setDeviceCacheActor('crash-test');
      return db.idbWriteSnapshot({clinicName:'committed',patients:[{id:'old',phone:'9000000011'}]});
    }), true);
    const queue = await writer.evaluate(async () => {
      db.activateClinicCacheScope('crash-test', 'minadental_cache_v4:queue');
      const item = { id:'probe', createdAt:1, method:'POST', payload:{}, ownerUid:'crash-test' };
      const put = IDBObjectStore.prototype.put;
      let count = 0;
      IDBObjectStore.prototype.put = function(...args) {
        if (this.name === 'sync_outbox' && ++count === 2) throw new DOMException('fixture','QuotaExceededError');
        return put.apply(this,args);
      };
      let written;
      try {
        written = await db.idbEnqueueOutboxBatch([item, {...item,id:'probe2'}]);
      } finally { IDBObjectStore.prototype.put = put; }
      const stored = await new Promise((resolve,reject) => {
        const req = indexedDB.open('minadental_idb_v3');
        req.onsuccess = () => {
          const read = req.result.transaction('sync_outbox').objectStore('sync_outbox').count();
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(read.error);
          req.result.close();
        };
        req.onerror = () => reject(req.error);
      });
      if (await db.idbEnqueueOutboxBatch([{...item,ownerUid:'other'}])) throw Error('CROSS_OWNER');
      if (!await db.idbEnqueueOutbox({...item,id:'valid-single'})) throw Error('SINGLE_FAILED');
      if (await db.idbEnqueueOutboxBatch([{...item,id:'valid-batch'}]) !== 1) throw Error('BATCH_FAILED');
      const pendingBatch = db.idbEnqueueOutboxBatch([item]);
      const pendingSingle = db.idbEnqueueOutbox(item);
      db.clearClinicCacheScope();
      if (await pendingBatch || await pendingSingle) throw Error("STALE_QUEUE_WRITE");
      const single = await db.idbEnqueueOutbox(item);
      const batch = await db.idbEnqueueOutboxBatch([item]);
      return {count, written, stored, single, batch};
    });
    assert.deepEqual(queue, {count:2, written:0, stored:0, single:false, batch:0});
    const session = await isolated.newCDPSession(writer);
    const pending = writer.waitForEvent('console', {predicate: msg => msg.text() === 'MD14_TX_PENDING', timeout: 10000});
    const interrupted = writer.evaluate(async () => {
      db.setDeviceCacheActor('crash-test');
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function interruptPatientPut(...args) {
        if (this.name === 'patients_idx') {
          const keepOpen = () => { this.get('__probe__').onsuccess = keepOpen; };
          keepOpen();
          console.log('MD14_TX_PENDING');
        }
        return put.apply(this, args);
      };
      return db.idbWriteSnapshot({clinicName:'partial',patients:[{id:'new',phone:'9000000022'}]});
    }).then(() => 'finished', () => 'interrupted');
    const status = await Promise.race([pending.then(() => 'pending'), interrupted]);
    assert.equal(status, 'pending');
    const crashed = writer.waitForEvent('crash', {timeout:10000});
    void session.send('Page.crash').catch(() => {});
    await crashed;
    await writer.close();
    const reader = await isolated.newPage();
    await reader.goto('https://test.invalid/');
    const state = await reader.evaluate(async () => {
      const db = await import('/src/utils/db.js');
      db.setDeviceCacheActor('crash-test');
      return [await db.idbReadSnapshot(), (await db.idbLookupCallerByPhone('9000000011')).map(p=>p.id),
        await db.idbLookupCallerByPhone('9000000022')];
    });
    assert.deepEqual(state, [{clinicName:'committed',patients:[{id:'old',phone:'9000000011'}]},['old'],[]]);
    console.log('MD14 renderer crash: committed snapshot and caller index preserved');
  } finally { await isolated.close(); }
}
} finally {await browser.close()}

}
