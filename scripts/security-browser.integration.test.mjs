import test, {before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import path from 'node:path';

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.MINADENTAL_ISOLATED_BROWSER_TEST,'1');
const engine=process.env.MD_BROWSER;
assert.ok(['chromium','webkit'].includes(engine));
let server,browser,origin;
const entry=`
import * as storage from './src/utils/clinicIndexedDb.ts';
import {makeClinicCacheScope} from './src/lib/clinicCacheScope.mjs';
import {setActor} from 'fixture-identity';
const phrase='synthetic-browser-only-passphrase';
const actor='staff:fixture-a', other='staff:fixture-b';
const scopeFor=(uid,permissions=['treatments_write'])=>makeClinicCacheScope(uid,{id:uid,role:'doctor',active:true,permissions});
const scope=scopeFor(actor);
async function unlock(uid=actor,permissions=['treatments_write'],password=phrase){
  setActor(uid);const next=scopeFor(uid,permissions);
  storage.activateClinicCacheScope(uid,next);
  const exists=await storage.hasClinicVaultHeader(next);
  await storage.unlockClinicVault(next,password,!exists);
  return next;
}
const fields={patientId:'synthetic-patient',doctorId:'synthetic-doctor',notes:'یادداشت ساختگی محرمانه',title:'synthetic-treatment'};
const mutation=(payload,id='synthetic-mutation')=>({id,method:'UPSERT',entityType:'patient',entityId:'synthetic-patient',payload,createdAt:Date.now()});
async function rawRows(dbName,store){
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(dbName);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly');const req=tx.objectStore(store).getAll();tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
async function tamper(store){
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(scope);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');const s=tx.objectStore(store);const req=s.getAll();req.onsuccess=()=>{const row=req.result[0];row.encrypted.cipher[0]^=1;s.put(row);};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
globalThis.fixture={storage,unlock,setActor,scope,scopeFor,actor,other,fields,mutation,rawRows,tamper};
`;
before(async()=>{
 const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',plugins:[{name:'fixture-identity-only',setup(build){
  // Replace only the identity source in this disposable test bundle. No production auth bypass.
  build.onResolve({filter:/^(\.\.\/firebase|fixture-identity)$/},args=>({path:'actor',namespace:'fixture-identity'}));
  build.onLoad({filter:/.*/,namespace:'fixture-identity'},()=>({contents:"let actor=null;export const setActor=x=>{actor=x};export const getCurrentClinicActorUid=()=>actor;",loader:'js'}));
 }}]});
 const js=bundle.outputFiles[0].text;
 server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(js);}
  else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><script src="/fixture.js"></script>');}
  else {res.statusCode=404;res.end();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 origin='http://127.0.0.1:'+server.address().port;
 browser=await ({chromium,webkit})[engine].launch({headless:true});
});
after(async()=>{try{await browser?.close();}finally{if(server)await new Promise(r=>server.close(r));}});
async function isolated(run){
 const context=await browser.newContext({serviceWorkers:'block'});
 // No external requests and no Firebase or production API calls.
 await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 try{const page=await context.newPage();await page.goto(origin);await page.waitForFunction(()=>!!globalThis.fixture);await run(page,context);}
 finally{await context.close();}
}
test('real browser ciphertext survives reload and requires vault unlock',{timeout:60000},async()=>isolated(async page=>{
 const initial=await page.evaluate(async()=>{
  const f=fixture;await f.unlock();const w=f.storage.createTreatmentDraftWriter();await w.checkpoint(f.fields);
  const rows=await f.rawRows(f.scope,'encrypted_treatment_drafts_v1');
  return {count:rows.length,raw:JSON.stringify(rows),drafts:await f.storage.listTreatmentCheckpoints()};
 });
 assert.equal(initial.count,1);assert.ok(!initial.raw.includes('synthetic-patient'));assert.ok(!initial.raw.includes('یادداشت ساختگی'));assert.equal(initial.drafts[0].fields.notes,'یادداشت ساختگی محرمانه');
 await page.reload();await page.waitForFunction(()=>!!fixture);
 await assert.rejects(page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()));
 await assert.rejects(page.evaluate(()=>fixture.unlock(fixture.actor,['treatments_write'],'wrong-synthetic-password')));
 const after=await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.listTreatmentCheckpoints();});
 assert.deepEqual(after,initial.drafts);
}));
test('offline real IndexedDB checkpoint and durable submission marker',{timeout:60000},async()=>isolated(async(page,context)=>{
 await page.evaluate(()=>fixture.unlock());
 await context.setOffline(true);
 await page.evaluate(async()=>{const f=fixture,w=f.storage.createTreatmentDraftWriter();await w.checkpoint(f.fields);await w.checkpoint({...f.fields,notes:'offline-latest'},'submission_started');});
 const drafts=await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints());
 assert.equal(drafts.length,1);assert.equal(drafts[0].phase,'submission_started');assert.equal(drafts[0].fields.notes,'offline-latest');
 await context.setOffline(false);await page.reload();await page.waitForFunction(()=>!!fixture);
 const persisted=await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.listTreatmentCheckpoints();});assert.deepEqual(persisted,drafts);
}));
test('actor and permission scope isolation reject old writer and old queue',{timeout:60000},async()=>isolated(async page=>{
 const result=await page.evaluate(async()=>{
  const f=fixture;await f.unlock();const writer=f.storage.createTreatmentDraftWriter();await writer.checkpoint(f.fields);
  await f.storage.idbEnqueueOutbox(f.mutation({notes:'actor-a'}),f.actor,f.scope);
  const old=(await f.storage.idbReadOutbox())[0];
  await f.unlock(f.other);const otherDrafts=await f.storage.listTreatmentCheckpoints();const otherQueue=await f.storage.idbReadOutbox();
  let staleWriter=false,staleAck=false;
  try{await writer.checkpoint(f.fields);}catch{staleWriter=true;}
  try{await f.storage.idbRemoveOutboxItem(old);}catch{staleAck=true;}
  await f.unlock(f.actor,['patients_view']);const changed=await f.storage.listTreatmentCheckpoints();
  await f.unlock();const original=await f.storage.listTreatmentCheckpoints();
  return {otherDrafts,otherQueue,changed,original,staleWriter,staleAck};
 });
 assert.deepEqual(result.otherDrafts,[]);assert.deepEqual(result.otherQueue,[]);assert.deepEqual(result.changed,[]);assert.equal(result.original.length,1);assert.ok(result.staleWriter&&result.staleAck);
}));
test('lease expiry prevents writes; same account unlock recovers committed checkpoint',{timeout:60000},async()=>isolated(async page=>{
 const r=await page.evaluate(async()=>{
  const f=fixture;await f.unlock();const w=f.storage.createTreatmentDraftWriter();await w.checkpoint(f.fields);
  const originalNow=Date.now;Date.now=()=>originalNow()+16*60*1000;
  let locked=false;try{await w.checkpoint({...f.fields,notes:'expired'});}catch{locked=true;}finally{Date.now=originalNow;}
  await f.unlock();return {locked,rows:await f.storage.listTreatmentCheckpoints()};
 });
 assert.equal(r.locked,true);assert.equal(r.rows.length,1);assert.equal(r.rows[0].fields.notes,'یادداشت ساختگی محرمانه');
}));
test('two browser tabs preserve separate drafts and exact outbox revisions',{timeout:60000},async()=>isolated(async(page,context)=>{
 await page.evaluate(()=>fixture.unlock());
 const second=await context.newPage();await second.goto(origin);await second.waitForFunction(()=>!!fixture);await second.evaluate(()=>fixture.unlock());
 await Promise.all([page.evaluate(async()=>{const f=fixture;await f.storage.createTreatmentDraftWriter().checkpoint({...f.fields,notes:'tab-one'});}),second.evaluate(async()=>{const f=fixture;await f.storage.createTreatmentDraftWriter().checkpoint({...f.fields,notes:'tab-two'});})]);
 const drafts=await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints());assert.deepEqual(drafts.map(x=>x.fields.notes).sort(),['tab-one','tab-two']);
 const old=await page.evaluate(async()=>{const f=fixture;await f.storage.idbEnqueueOutbox(f.mutation({name:'before'}),f.actor,f.scope);return (await f.storage.idbReadOutbox())[0];});
 await Promise.all([page.evaluate(async()=>{const f=fixture;await f.storage.idbEnqueueOutbox(f.mutation({notes:'tab-one'}),f.actor,f.scope);}),second.evaluate(async()=>{const f=fixture;await f.storage.idbEnqueueOutbox(f.mutation({phone:'tab-two'}),f.actor,f.scope);})]);
 assert.equal(await page.evaluate(item=>fixture.storage.idbRemoveOutboxItem(item),old),false);
 const current=await second.evaluate(()=>fixture.storage.idbReadOutbox());assert.equal(current.length,1);assert.deepEqual(current[0].payload,{name:'before',notes:'tab-one',phone:'tab-two'});
 assert.equal(await second.evaluate(item=>fixture.storage.idbRemoveOutboxItem(item),current[0]),true);assert.deepEqual(await page.evaluate(()=>fixture.storage.idbReadOutbox()),[]);
}));
test('blocked encrypted outbox retained and not replayed',{timeout:60000},async()=>isolated(async page=>{
 const r=await page.evaluate(async()=>{const f=fixture;await f.unlock();await f.storage.idbEnqueueOutbox(f.mutation({notes:'blocked-fixture'}),f.actor,f.scope);const [row]=await f.storage.idbReadOutbox();const blocked=await f.storage.idbBlockOutboxItem(row,'forbidden');let rejected=false;try{await f.storage.idbEnqueueOutbox(f.mutation({notes:'replacement'}),f.actor,f.scope);}catch{rejected=true;}return {blocked,rejected,replay:await f.storage.idbReadOutbox(),status:await f.storage.idbReadOutboxStatus(),raw:JSON.stringify(await f.rawRows(f.scope,'encrypted_outbox_v1'))};});
 assert.ok(r.blocked&&r.rejected);assert.deepEqual(r.replay,[]);assert.equal(r.status.blocked,1);assert.ok(!r.raw.includes('blocked-fixture'));
}));
test('tampered draft and outbox fail closed instead of being removed',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(async()=>{const f=fixture;await f.unlock();await f.storage.createTreatmentDraftWriter().checkpoint(f.fields);await f.storage.idbEnqueueOutbox(f.mutation({notes:'tamper-fixture'}),f.actor,f.scope);await f.tamper('encrypted_treatment_drafts_v1');await f.tamper('encrypted_outbox_v1');});
 await assert.rejects(page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()));
 await assert.rejects(page.evaluate(()=>fixture.storage.idbReadOutbox()));
 const counts=await page.evaluate(async()=>[(await fixture.rawRows(fixture.scope,'encrypted_treatment_drafts_v1')).length,(await fixture.rawRows(fixture.scope,'encrypted_outbox_v1')).length]);assert.deepEqual(counts,[1,1]);
}));
test('real IndexedDB version upgrade retains legacy rows without automatic replay',{timeout:60000},async()=>isolated(async page=>{
 const result=await page.evaluate(async()=>{
  const f=fixture;
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('minadental_idb_v3',4);req.onupgradeneeded=()=>req.result.createObjectStore('sync_outbox',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('sync_outbox','readwrite');tx.objectStore('sync_outbox').put({id:'legacy-fixture',ownerUid:f.actor,payload:{notes:'legacy-preserved'}});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
  await f.unlock();const replay=await f.storage.idbReadOutbox();const status=await f.storage.idbReadOutboxStatus();const legacy=await f.rawRows('minadental_idb_v3','sync_outbox');return {replay,status,legacy};
 });
 assert.deepEqual(result.replay,[]);assert.equal(result.status.unassigned,1);assert.equal(result.legacy[0].payload.notes,'legacy-preserved');
}));
