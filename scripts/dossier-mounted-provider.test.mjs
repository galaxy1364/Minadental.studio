import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.MD_C2A_MOUNTED_ISOLATED,'1');
const engine=process.env.MD_BROWSER;
assert.ok(['chromium','webkit'].includes(engine));
const entry=`
import React,{useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {ClinicProvider,useClinic} from './src/context/ClinicContext.tsx';
import * as storage from './src/utils/clinicIndexedDb.ts';
import {makeClinicCacheScope} from './src/lib/clinicCacheScope.mjs';
const actor='fixture-mounted-actor';
const staff={id:'fixture-mounted-staff',name:'Synthetic staff',email:'fixture@example.invalid',role:new URLSearchParams(location.search).has('admin')?'admin':'secretary',active:true,permissions:['patients_view']};
const scope=makeClinicCacheScope(actor,staff);
const phrase='synthetic-mounted-vault-only';
let root,ctx,captured,requests=new Map();
function Probe(){const value=useClinic();useLayoutEffect(()=>{ctx=value;});return React.createElement('div',{id:'probe','data-ready':String(value.authReady&&!!value.firebaseUser)},value.patients.map(p=>p.id).join(','));}
async function relock(){storage.activateClinicCacheScope(actor,scope);await storage.unlockClinicVault(scope,phrase,!(await storage.hasClinicVaultHeader(scope)));}
function mount(){root=createRoot(document.getElementById('app'));flushSync(()=>root.render(React.createElement(ClinicProvider,{actorUid:actor,cacheScope:scope,authorizedStaff:staff},React.createElement(Probe))));}
function unmount(){flushSync(()=>root.unmount());ctx=null;}
function start(key,patient,old=false){const fn=old?captured:ctx.hydratePatientDossier;requests.set(key,fn(patient));}
async function queuePatient(id,method='UPSERT'){
  await storage.idbEnqueueOutbox({id:'patient:'+id,method,entityType:'patient',entityId:id,payload:method==='DELETE'?null:{id,fullName:'Unsynced local name'},createdAt:Date.now()},actor,scope);
}
async function blockPatient(id){
  const row=(await storage.idbReadOutbox()).find(r=>r.id==='patient:'+id);
  if(!row||!await storage.idbBlockOutboxItem(row,'forbidden'))throw Error('FIXTURE_BLOCK_FAILED');
}
async function seedLegacyUnassigned(){
  await storage.idbReadOutboxStatus();
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('minadental_idb_v3');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction('sync_outbox','readwrite');tx.objectStore('sync_outbox').put({id:'fixture-unassigned',method:'DELETE',entityType:'patient',entityId:'p-unassigned',createdAt:1});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
async function createLocalPatient(){
  return ctx.upsertPatient({fileNumber:'fixture-local',fullName:'Unsynced local name',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:''},{skipConfirmation:true});
}
async function abortQueueTransaction(id){
  const original=IDBObjectStore.prototype.put;let armed=false;
  IDBObjectStore.prototype.put=function(...args){
    const req=original.apply(this,args);
    if(this.name==='encrypted_outbox_v1'&&!armed){armed=true;const tx=this.transaction;req.addEventListener('success',()=>tx.abort(),{once:true});}
    return req;
  };
  try{await queuePatient(id);return {armed,rejected:false};}
  catch(e){return {armed,rejected:true,error:String(e)};}
  finally{IDBObjectStore.prototype.put=original;}
}
globalThis.fixture={relock,mount,unmount,start,isAdmin:()=>ctx.isAdminUser,setupDeletePassword:()=>ctx.setAdminDeletePassword('fixture-only-pass'),passwordConfigured:()=>ctx.hasDeletePassword,startArchive:(key,id)=>{requests.set(key,ctx.deletePatient(id));},archivedIds:()=>ctx.archivedPatients.map(p=>p.id),queueSnapshot:()=>storage.idbReadOutboxSnapshot(),removeExact:row=>storage.idbRemoveOutboxItem(row),blockExact:row=>storage.idbBlockOutboxItem(row,'forbidden'),abortQueueTransaction,startCreate:key=>{requests.set(key,createLocalPatient());},queuePatient,blockPatient,createLocalPatient,seedLegacyUnassigned,queueStatus:()=>storage.idbReadOutboxStatus(),queueRows:()=>storage.idbReadOutbox(),ackFixtureRow:async id=>{const row=(await storage.idbReadOutbox()).find(r=>r.id==='patient:'+id);if(!row||!await storage.idbRemoveOutboxItem(row))throw Error('FIXTURE_ACK_FAILED');},patientName:id=>ctx.patients.find(p=>p.id===id)?.fullName,ready:()=>Boolean(ctx?.authReady&&ctx?.firebaseUser),capture:()=>{captured=ctx.hydratePatientDossier;},result:key=>requests.get(key),patientIds:()=>ctx.patients.map(p=>p.id)};
`;
const identity=`
export const auth={currentUser:{uid:'fixture-mounted-actor',email:'fixture@example.invalid',emailVerified:true,displayName:'Synthetic staff'}};
export const db=null,CLINIC_ID='fixture-only',OWNER_EMAIL='owner@example.invalid',HAS_FIRESTORE_DB=false,SCOPES=[];
export const OperationType={WRITE:'write',READ:'read',GET:'get',LIST:'list',UPDATE:'update',DELETE:'delete',CREATE:'create'};
export const getCurrentClinicActorUid=()=>auth.currentUser?.uid??null;
export const getCurrentFirebaseAuthUser=()=>auth.currentUser??null;
export const getFirebaseIdToken=async()=> 'fixture-only-token';
export const getDriveAccessToken=()=>null;
export const getStaffPasswordSessionUser=()=>null;
export const getStaffLogoutWarning=()=> '';
export const loadFirestoreRuntime=async()=>null;
export const restoreStaffPasswordSession=async()=>null;
export const subscribeFirebaseAuthState=cb=>{cb(auth.currentUser??null);return()=>{};};
export const subscribeStaffPasswordSession=cb=>{cb(null);return()=>{};};
export const testConnection=async()=>true;
export const handleFirestoreError=e=>{throw e;};
export const signInWithGoogleClinic=async()=>{throw Error('FIXTURE_ONLY');};
export const signInWithStaffCredentials=signInWithGoogleClinic,signOutClinic=signInWithGoogleClinic;
`;
const bundled=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"','import.meta.env':'{}'},plugins:[{name:'isolated-identity',setup(b){
  b.onResolve({filter:/^\.\.\/firebase$/},()=>({path:'identity',namespace:'fixture-id'}));
  b.onResolve({filter:/^firebase\/auth$/},args=>args.importer.endsWith('ClinicContext.tsx')?{path:'auth',namespace:'fixture-id'}:undefined);
  b.onLoad({filter:/.*/,namespace:'fixture-id'},args=>({loader:'js',contents:args.path==='identity'?identity:'export const onAuthStateChanged=(auth,cb)=>{cb(auth.currentUser);return()=>{};};'}));
}}]});
const js=bundled.outputFiles[0].text;
const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.url==='/'||req.url==='/?admin=1'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><div id="app"></div><script type="module" src="/fixture.js"></script>');}
  else if(req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(js);}
  else res.writeHead(404).end();
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
const browser=await ({chromium,webkit})[engine].launch({headless:true});
const counts={attachmentsCount:7,consentsCount:3};
const dossier=id=>({patient:{id,fileNumber:id,fullName:'Synthetic patient',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:'fixture-mounted-actor'},appointments:[],treatments:[],financials:[],labOrders:[],implants:[],messages:[],...counts});
async function fixture(run,{admin=false,deleteStatus=200}={}){
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage(),pending=[],errors=[],writes=[],deletes=[],security=[];
 let holdWrites=false;
 page.setDefaultTimeout(8000);
 page.setDefaultNavigationTimeout(8000);
 page.on('pageerror',e=>{errors.push(String(e));console.log('MD-MOUNTED pageerror',String(e));});
 page.on('console',msg=>{if(msg.type()==='error')console.log('MD-MOUNTED console-error',msg.text().slice(0,500));});
 const step=async(label,fn,ms=8000)=>{
   console.log('MD-MOUNTED start',label);let timer;
   try{const value=await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('FIXTURE_STEP_TIMEOUT '+label+'; page errors: '+errors.join('; '))),ms);})]);console.log('MD-MOUNTED done',label);return value;}
   finally{clearTimeout(timer);}
 };
 const evaluate=(fn,arg)=>step('evaluate',()=>page.evaluate(fn,arg));
 await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin){await route.abort();return;}
   if(url.pathname==='/'||url.pathname==='/fixture.js'){await route.continue();return;}
   const match=/^\/api\/sql\/patients\/([^/]+)\/dossier$/.exec(url.pathname);
   if(match){const id=decodeURIComponent(match[1]);const authorization=route.request().headers().authorization;await new Promise(resolve=>pending.push({id,authorization,release:resolve}));await route.fulfill({status:200,json:dossier(id)});return;}
   if(holdWrites&&url.pathname==='/api/sql/entity'&&route.request().method()==='POST'){
     const body=route.request().postDataJSON();
     if(body.entityType==='patient'){
       await new Promise(resolve=>writes.push({body,release:resolve}));
       await route.fulfill({status:200,json:{ok:true,revision:'fixture-online-ack',serverTime:'2026-01-01T00:00:00.000Z'}});return;
     }
   }
   if(admin&&url.pathname.startsWith('/api/sql/security/')&&route.request().method()==='POST'){
     const action=url.pathname.split('/').pop();security.push(action);
     if(action==='unlock') {assert.equal(route.request().postDataJSON().password,'fixture-only-pass');await route.fulfill({status:200,json:{ok:true,unlockToken:'fixture-only-unlock',expiresAtMs:Date.now()+60000}});return;}
     if(action==='set-password'||action==='lock'){await route.fulfill({status:200,json:{ok:true}});return;}
   }
   if(admin&&url.pathname==='/api/sql/backups/export-full'&&route.request().method()==='GET'){await route.fulfill({status:200,json:{ok:true,summary:'fixture full backup',payloadJson:JSON.stringify({clinicName:'Fixture Clinic',reminderPrefs:{},patients:[dossier('p-archive').patient],staff:[],services:[],labs:[],appointments:[],treatments:[],labOrders:[],implants:[],financials:[],inventory:[],messages:[],customReminders:[],archivedPatientsRaw:[],patientAttachmentsRaw:[],patientConsentsRaw:[],ledgerEntriesRaw:[],taxInvoicesRaw:[],patientIntakesRaw:[],smsOptOutsRaw:[],dsarRequestsRaw:[],storageObjectsRaw:[],auditHashChainRaw:[]})}});return;}
   if(admin&&url.pathname==='/api/sql/backups'&&route.request().method()==='POST'){await route.fulfill({status:200,json:{ok:true,revision:'fixture-backup'}});return;}
   if(admin&&url.pathname.startsWith('/api/sql/entity/patient/')&&route.request().method()==='DELETE'){
     const id=decodeURIComponent(url.pathname.split('/').pop());const headers=route.request().headers();
     await new Promise(resolve=>deletes.push({id,headers,release:resolve}));
     await route.fulfill({status:deleteStatus,json:deleteStatus===200?{ok:true,revision:'fixture-archive-ack',serverTime:'2026-01-01T00:00:00.000Z'}:{error:'fixture forbidden'}});return;
   }
   // All unrelated requests remain isolated; no production services or real identity.
   await route.fulfill({status:503,json:{error:'fixture unrelated endpoint unavailable'}});
 });
 const wait=async n=>{const deadline=Date.now()+10000;while(pending.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(pending.length,n,'expected actual dossier fetch count');assert.equal(pending[n-1].authorization,'Bearer fixture-only-token');};
 try{
  await step('navigation',()=>page.goto(origin+(admin?'/?admin=1':''),{waitUntil:'domcontentloaded'}));
  await step('bundle ready',()=>page.waitForFunction(()=>!!globalThis.fixture));
  await step('vault unlock',()=>page.evaluate(()=>globalThis.fixture.relock()),12000);
  await step('provider mount',()=>page.evaluate(()=>globalThis.fixture.mount()));
  await step('provider auth ready',()=>page.locator('#probe[data-ready="true"]').waitFor({state:'attached'}));
  assert.equal(await evaluate(()=>globalThis.fixture.ready()),true,'actual provider auth context must be ready');

 // A conservative interim gate must refuse fresh dossier claims while local
 // mutations are unresolved; targeted per-record reconciliation is separate.
 async function settleOrRespond(key, startCount=0){
   const outcome=await Promise.race([evaluate(k=>fixture.result(k),key).then(value=>({value})),(async()=>{const deadline=Date.now()+5000;while(pending.length===startCount&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));return {network:pending.length>startCount};})()]);
   if(outcome.network){await wait(startCount+1);pending[startCount].release();return evaluate(k=>fixture.result(k),key);}
   return outcome.value;
 }
  await run({page,pending,wait,evaluate,settleOrRespond,context,writes,deletes,security,holdOnlineWrites:()=>{holdWrites=true;}});
  assert.deepEqual(errors,[],'unexpected browser runtime errors');
 }finally{pending.forEach(x=>x.release());writes.forEach(x=>x.release());deletes.forEach(x=>x.release());await step('context close',()=>context.close());}
}
test('MD-TST-017B-C07-C2A-013 response after provider unmount is invalid even with same grant',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate})=>{
 await evaluate(()=>fixture.start('old','p-old'));await wait(1);
 await evaluate(()=>fixture.unmount());pending[0].release();
 assert.equal(await evaluate(()=>fixture.result('old')),null);
}));
test('MD-TST-017B-C07-C2A-014 retained callback after remount cannot start request',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate})=>{
 await evaluate(()=>{fixture.capture();fixture.unmount();fixture.mount();});
 await page.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
 assert.equal(await evaluate(()=>globalThis.fixture.ready()),true,'remounted provider auth context must be ready');
 await evaluate(()=>fixture.start('stale','p-stale',true));
 // A valid negative control must settle without a request; respond if the old callback did fetch.
 const outcome=await Promise.race([evaluate(()=>fixture.result('stale')).then(value=>({value})),(async()=>{const deadline=Date.now()+5000;while(!pending.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));return {network:pending.length};})()]);
 if(outcome.network){await wait(1);pending[0].release();assert.equal(await evaluate(()=>fixture.result('stale')),null);}
 else assert.deepEqual(outcome,{value:null});
 assert.equal(pending.length,0,'unmounted callback must not start transport');
}));
test('MD-TST-017B-C07-C2A-015 actual vault ABA rejects delayed response',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate})=>{
 await evaluate(()=>fixture.start('old','p-aba'));await wait(1);
 await evaluate(()=>fixture.relock());pending[0].release();
 assert.equal(await evaluate(()=>fixture.result('old')),null);
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
}));
test('MD-TST-017B-C07-C2A-016 latest response commits actual provider state',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate})=>{
 await evaluate(()=>fixture.start('old','p-latest'));await wait(1);
 await evaluate(()=>fixture.start('new','p-latest'));await wait(2);
 pending[1].release();assert.deepEqual(await evaluate(()=>fixture.result('new')),counts);
 await page.waitForFunction(()=>fixture.patientIds().includes('p-latest'));
 pending[0].release();assert.equal(await evaluate(()=>fixture.result('old')),null);
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),['p-latest']);
}));
test('MD-TST-017B-C07-C2B-OUTBOX-001 local patient edit remains intact while queued write is unresolved',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 const patient=await evaluate(()=>fixture.createLocalPatient());
 await page.waitForFunction(id=>fixture.patientName(id)==='Unsynced local name',patient.id);
 const before=await evaluate(()=>fixture.queueRows());
 assert.ok(before.some(row=>row.id==='patient:'+patient.id&&row.payload.fullName==='Unsynced local name'),'real encrypted pending patient write required');
 await evaluate(id=>fixture.start('pending',id),patient.id);
 const result=await settleOrRespond('pending');
 // Force a React commit before checking the local row.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const name=await evaluate(id=>fixture.patientName(id),patient.id);
 const remaining=await evaluate(()=>fixture.queueRows());
 assert.ok(remaining.some(row=>row.id==='patient:'+patient.id&&row.revision===before.find(b=>b.id===row.id)?.revision),'queue row must not be erased or changed');
 assert.deepEqual({result,name},{result:null,name:'Unsynced local name'});
}));
test('MD-TST-017B-C07-C2B-OUTBOX-002 queued mutation during dossier fetch invalidates response',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate})=>{
 await evaluate(()=>fixture.start('old','p-race'));await wait(1);
 await evaluate(()=>fixture.queuePatient('p-race'));pending[0].release();
 const result=await evaluate(()=>fixture.result('old'));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const rows=await evaluate(()=>fixture.queueRows());assert.ok(rows.some(row=>row.id==='patient:p-race'));
 assert.deepEqual({result,ids:await evaluate(()=>fixture.patientIds())},{result:null,ids:[]});
}));
test('MD-TST-017B-C07-C2B-OUTBOX-003 blocked deletion cannot be hidden by replayable-only queue scan',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 await evaluate(async()=>{await fixture.queuePatient('p-blocked','DELETE');await fixture.blockPatient('p-blocked');});
 assert.deepEqual(await evaluate(()=>fixture.queueRows()),[]);
 assert.equal((await evaluate(()=>fixture.queueStatus())).blocked,1);
 await evaluate(()=>fixture.start('blocked','p-blocked'));
 const result=await settleOrRespond('blocked');
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal((await evaluate(()=>fixture.queueStatus())).blocked,1);
 assert.deepEqual({result,ids:await evaluate(()=>fixture.patientIds())},{result:null,ids:[]});
}));
test('MD-TST-017B-C07-C2B-OUTBOX-004 clean queue permits fresh hydration after simulated acknowledgement',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate,settleOrRespond})=>{
 await evaluate(()=>fixture.queuePatient('p-recovered'));
 await evaluate(()=>fixture.start('blocked','p-recovered'));
 assert.equal(await settleOrRespond('blocked'),null);
 assert.equal(pending.length,0,'unresolved queue must prevent request');
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
 await evaluate(()=>fixture.ackFixtureRow('p-recovered'));
 assert.deepEqual(await evaluate(()=>fixture.queueStatus()),{pending:0,blocked:0,unassigned:0});
 await evaluate(()=>fixture.start('fresh','p-recovered'));await wait(1);
 pending[0].release();assert.deepEqual(await evaluate(()=>fixture.result('fresh')),counts);
 await page.waitForFunction(()=>fixture.patientIds().includes('p-recovered'));
}));
test('MD-TST-017B-C07-C2B-OUTBOX-005 legacy unassigned queue blocks fresh claims without deleting legacy record',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 await evaluate(()=>fixture.seedLegacyUnassigned());
 assert.deepEqual(await evaluate(()=>fixture.queueRows()),[]);
 assert.deepEqual(await evaluate(()=>fixture.queueStatus()),{pending:0,blocked:0,unassigned:1});
 await evaluate(()=>fixture.start('unassigned','p-unassigned'));
 assert.equal(await settleOrRespond('unassigned'),null);
 assert.equal(pending.length,0,'legacy unassigned row must prevent transport');
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
 assert.equal((await evaluate(()=>fixture.queueStatus())).unassigned,1);
}));
test('MD-TST-017B-C07-C2B-RACE-001 unresolved online patient upsert must not be overwritten by dossier response',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond,writes,holdOnlineWrites})=>{
 holdOnlineWrites();
 await evaluate(()=>fixture.startCreate('online'));
 const deadline=Date.now()+8000;while(!writes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(writes.length,1,'actual online patient mutation must reach held transport');
 const id=writes[0].body.record.id;
 await page.waitForFunction(id=>fixture.patientName(id)==='Unsynced local name',id);
 assert.deepEqual(await evaluate(()=>fixture.queueStatus()),{pending:0,blocked:0,unassigned:0});
 await evaluate(id=>fixture.start('during-write',id),id);
 const result=await settleOrRespond('during-write');
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const name=await evaluate(id=>fixture.patientName(id),id);
 writes[0].release();await evaluate(()=>fixture.result('online'));
 assert.deepEqual({result,name},{result:null,name:'Unsynced local name'});
}));
test('MD-TST-017B-C07-C2B-RACE-002 other tab enqueue and acknowledgement ABA invalidates delayed dossier',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate,context})=>{
 const other=await context.newPage();
 try{
   await other.goto(origin,{waitUntil:'domcontentloaded'});
   await other.waitForFunction(()=>!!globalThis.fixture);
   await other.evaluate(()=>fixture.relock());
   await evaluate(()=>fixture.start('old','p-cross-tab'));await wait(1);
   await other.evaluate(()=>fixture.queuePatient('p-cross-tab'));
   assert.equal((await evaluate(()=>fixture.queueStatus())).pending,1,'shared encrypted queue across distinct pages');
   await other.evaluate(()=>fixture.ackFixtureRow('p-cross-tab'));
   assert.deepEqual(await evaluate(()=>fixture.queueStatus()),{pending:0,blocked:0,unassigned:0});
   pending[0].release();const result=await evaluate(()=>fixture.result('old'));
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.deepEqual({result,ids:await evaluate(()=>fixture.patientIds())},{result:null,ids:[]});
   // A fresh request after the acknowledged mutation must recover normally.
   await evaluate(()=>fixture.start('fresh','p-cross-tab'));await wait(2);
   pending[1].release();assert.deepEqual(await evaluate(()=>fixture.result('fresh')),counts);
   await page.waitForFunction(()=>fixture.patientIds().includes('p-cross-tab'));
 }finally{await other.close();}
}));
test('MD-TST-017B-C07-C2B-RACE-004 marker tracks committed queue revisions and stale CAS is inert',{timeout:60000},()=>fixture(async({evaluate})=>{
 const empty=await evaluate(()=>fixture.queueSnapshot());
 assert.deepEqual(empty,{pending:0,blocked:0,unassigned:0,generation:null});
 await evaluate(()=>fixture.queuePatient('p-marker'));
 const first=await evaluate(()=>fixture.queueSnapshot());
 const old=(await evaluate(()=>fixture.queueRows()))[0];
 assert.equal(first.pending,1);assert.equal(typeof first.generation,'string');
 await evaluate(()=>fixture.queuePatient('p-marker'));
 const second=await evaluate(()=>fixture.queueSnapshot());
 const current=(await evaluate(()=>fixture.queueRows()))[0];
 assert.equal(second.pending,1);assert.notEqual(second.generation,first.generation);assert.notEqual(current.revision,old.revision);
 assert.equal(await evaluate(row=>fixture.removeExact(row),old),false);
 assert.equal(await evaluate(row=>fixture.blockExact(row),old),false);
 assert.deepEqual(await evaluate(()=>fixture.queueSnapshot()),second);
 assert.deepEqual(await evaluate(()=>fixture.queueRows()),[current]);
 assert.equal(await evaluate(row=>fixture.removeExact(row),current),true);
 const removed=await evaluate(()=>fixture.queueSnapshot());
 assert.equal(removed.pending,0);assert.notEqual(removed.generation,second.generation);
 await evaluate(()=>fixture.queuePatient('p-marker-block','DELETE'));
 const beforeBlock=await evaluate(()=>fixture.queueSnapshot());
 await evaluate(()=>fixture.blockPatient('p-marker-block'));
 const blocked=await evaluate(()=>fixture.queueSnapshot());
 assert.equal(blocked.pending,0);assert.equal(blocked.blocked,1);assert.notEqual(blocked.generation,beforeBlock.generation);
}));
test('MD-TST-017B-C07-C2B-RACE-005 actual IndexedDB transaction abort rolls back queue and marker together',{timeout:60000},()=>fixture(async({evaluate})=>{
 await evaluate(()=>fixture.queuePatient('p-existing'));
 const before=await evaluate(()=>fixture.queueSnapshot());
 const rows=await evaluate(()=>fixture.queueRows());
 assert.equal(before.pending,1);assert.equal(typeof before.generation,'string');
 const failure=await evaluate(()=>fixture.abortQueueTransaction('p-aborted'));
 assert.equal(failure.armed,true,'actual encrypted outbox put reached');
 assert.equal(failure.rejected,true,'transaction abort must reject write');
 assert.deepEqual(await evaluate(()=>fixture.queueSnapshot()),before);
 assert.deepEqual(await evaluate(()=>fixture.queueRows()),rows);
 await evaluate(()=>fixture.queuePatient('p-recovered-write'));
 const recovered=await evaluate(()=>fixture.queueSnapshot());
 assert.equal(recovered.pending,2);assert.notEqual(recovered.generation,before.generation);
}));
async function prepareArchive({page,pending,wait,evaluate},id){
 assert.equal(await evaluate(()=>fixture.isAdmin()),true);
 assert.equal((await evaluate(()=>fixture.setupDeletePassword())).ok,true);
 await page.waitForFunction(()=>fixture.passwordConfigured());
 await evaluate(id=>fixture.start('seed',id),id);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(id=>fixture.patientIds().includes(id),id);
 await evaluate(id=>fixture.startArchive('archive',id),id);
 await page.getByRole('button',{name:'مرحله ۱: پیش‌نمایش صحیح است (ادامه)',exact:true}).click();
 const final=page.getByRole('button',{name:'مرحله ۲: تأیید نهایی و انتقال به بایگانی',exact:true});
 await final.waitFor();assert.equal(await final.isDisabled(),true);
 await page.getByPlaceholder('رمز قفل حذف مدیر...',{exact:true}).fill('fixture-only-pass');
 await page.getByRole('button',{name:'باز کردن قفل',exact:true}).click();
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('مرحله ۲: تأیید نهایی و انتقال به بایگانی')&&!b.disabled));
 return final;
}
for(const status of [200,403]){
 test('MD-TST-017B-C07-C2B-DELETE-'+(status===200?'009 actual confirmation and delayed archive acknowledgement':'010 server refusal preserves patient after actual confirmation'),{timeout:60000},()=>fixture(async f=>{
 const {page,pending,evaluate,deletes,security}=f,id='p-archive';
 const final=await prepareArchive(f,id);
 assert.equal(deletes.length,0);assert.ok(security.includes('unlock'));
 await final.click();
 const deadline=Date.now()+10000;while(!deletes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(deletes.length,1);assert.equal(deletes[0].id,id);assert.equal(deletes[0].headers['x-minadental-delete-unlock'],'fixture-only-unlock');
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 await evaluate(id=>fixture.start('during-archive',id),id);
 assert.equal(await f.settleOrRespond('during-archive',1),null);
 deletes[0].release();await evaluate(()=>fixture.result('archive'));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.ok(security.includes('lock'));
 if(status===200){
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[id]);
   await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).waitFor();
 }else{
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
   assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 }
 },{admin:true,deleteStatus:status}));
}
test('MD-B02-001-T01 sync getAll failure blocks hydration, counts fault, preserves state, and recovers',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate,settleOrRespond})=>{
 const local=await evaluate(()=>fixture.createLocalPatient());
 await page.waitForFunction(id=>fixture.patientName(id)==='Unsynced local name',local.id);
 await evaluate(id=>fixture.ackFixtureRow(id),local.id);
 const beforeRows=await evaluate(()=>fixture.queueRows());
 const beforeIds=await evaluate(()=>fixture.patientIds());
 await page.evaluate(()=>{
   globalThis.__mdB02Faults=0;
   const orig=IDBObjectStore.prototype.getAll;
   IDBObjectStore.prototype.getAll=function(...args){
     if(this.name==='sync_outbox'){globalThis.__mdB02Faults++;throw new DOMException('Synthetic sync read failure','InvalidStateError');}
     return orig.apply(this,args);
   };
   globalThis.__restoreMdB02=()=>{IDBObjectStore.prototype.getAll=orig;};
 });
 try{
   await evaluate(()=>fixture.start('legacy-sync-fail','p-legacy-t01'));
   const result=await settleOrRespond('legacy-sync-fail',0);
   assert.ok((await evaluate(()=>globalThis.__mdB02Faults))>=1,'expected sync_outbox fault injection to fire');
   assert.equal(result,null,'unknown legacy storage state must fail closed');
   assert.equal(pending.length,0,'must not issue dossier network fetch on unknown legacy state');
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),beforeIds);
   assert.equal(await evaluate(id=>fixture.patientName(id),local.id),'Unsynced local name');
   assert.deepEqual(await evaluate(()=>fixture.queueRows()),beforeRows);
 }finally{
   await page.evaluate(()=>globalThis.__restoreMdB02?.());
 }
 // T14/T15/T17: Once fault is removed, verified empty queue permits legitimate hydration.
 await evaluate(()=>fixture.start('legacy-recovered-t01','p-legacy-t01'));
 await wait(1);
 pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('legacy-recovered-t01')),counts);
 await page.waitForFunction(()=>fixture.patientIds().includes('p-legacy-t01'));
}));
test('MD-B02-001-T03 actual sync_outbox transaction abort blocks hydration',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 await page.evaluate(()=>{
   globalThis.__mdB02AbortFaults=0;
   const orig=IDBObjectStore.prototype.getAll;
   IDBObjectStore.prototype.getAll=function(...args){
     const req=orig.apply(this,args);
     if(this.name==='sync_outbox'&&globalThis.__mdB02AbortFaults===0){
       globalThis.__mdB02AbortFaults++;
       this.transaction.abort();
     }
     return req;
   };
   globalThis.__restoreMdB02Abort=()=>{IDBObjectStore.prototype.getAll=orig;};
 });
 try{
   await evaluate(()=>fixture.start('legacy-abort-fail','p-legacy-t03'));
   const result=await settleOrRespond('legacy-abort-fail',0);
   assert.ok((await evaluate(()=>globalThis.__mdB02AbortFaults))>=1,'expected abort fault to fire');
   assert.equal(result,null);
   assert.equal(pending.length,0);
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
 }finally{
   await page.evaluate(()=>globalThis.__restoreMdB02Abort?.());
 }
}));
test('MD-B02-001-T04 legacy DB open failure blocks hydration',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 await page.evaluate(()=>{
   globalThis.__mdB02OpenFaults=0;
   const orig=IDBFactory.prototype.open;
   IDBFactory.prototype.open=function(name,...rest){
     if(name==='minadental_idb_v3'){
       globalThis.__mdB02OpenFaults++;
       throw new DOMException('Synthetic open failure','UnknownError');
     }
     return orig.call(this,name,...rest);
   };
   globalThis.__restoreMdB02Open=()=>{IDBFactory.prototype.open=orig;};
 });
 try{
   await evaluate(()=>fixture.start('legacy-open-fail','p-legacy-t04'));
   const result=await settleOrRespond('legacy-open-fail',0);
   assert.ok((await evaluate(()=>globalThis.__mdB02OpenFaults))>=1,'expected open fault to fire');
   assert.equal(result,null);
   assert.equal(pending.length,0);
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
 }finally{
   await page.evaluate(()=>globalThis.__restoreMdB02Open?.());
 }
}));
test('MD-B02-001-T05 storage failure after network response blocks dossier commit',{timeout:60000},()=>fixture(async({page,pending,wait,evaluate})=>{
 await evaluate(()=>fixture.start('post-fetch-fail','p-legacy-t05'));
 await wait(1);
 await page.evaluate(()=>{
   globalThis.__mdB02PostFaults=0;
   const orig=IDBObjectStore.prototype.getAll;
   IDBObjectStore.prototype.getAll=function(...args){
     if(this.name==='sync_outbox'){globalThis.__mdB02PostFaults++;throw new DOMException('Post-fetch read failure','InvalidStateError');}
     return orig.apply(this,args);
   };
   globalThis.__restoreMdB02Post=()=>{IDBObjectStore.prototype.getAll=orig;};
 });
 try{
   pending[0].release();
   const result=await evaluate(()=>fixture.result('post-fetch-fail'));
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.ok((await evaluate(()=>globalThis.__mdB02PostFaults))>=1,'expected post-fetch fault to fire');
   assert.equal(result,null,'post-fetch unknown storage state must reject dossier commit');
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
 }finally{
   await page.evaluate(()=>globalThis.__restoreMdB02Post?.());
 }
}));
test('MD-B02-001-T07-T08 pending and blocked queue revisions preserved across storage failure',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 await evaluate(()=>fixture.queuePatient('p-t07-pending'));
 await evaluate(async()=>{await fixture.queuePatient('p-t08-blocked','DELETE');await fixture.blockPatient('p-t08-blocked');});
 const beforeRows=await evaluate(()=>fixture.queueRows());
 const beforeSnap=await evaluate(()=>fixture.queueSnapshot());
 assert.equal(beforeSnap.pending,1);
 assert.equal(beforeSnap.blocked,1);
 await page.evaluate(()=>{
   globalThis.__mdB02QFaults=0;
   const orig=IDBObjectStore.prototype.getAll;
   IDBObjectStore.prototype.getAll=function(...args){
     if(this.name==='sync_outbox'){globalThis.__mdB02QFaults++;throw new DOMException('Synthetic queue check failure','InvalidStateError');}
     return orig.apply(this,args);
   };
   globalThis.__restoreMdB02Q=()=>{IDBObjectStore.prototype.getAll=orig;};
 });
 try{
   await evaluate(()=>fixture.start('q-fail','p-t07-pending'));
   assert.equal(await settleOrRespond('q-fail',0),null);
   assert.equal(pending.length,0);
   assert.ok((await evaluate(()=>globalThis.__mdB02QFaults))>=1);
 }finally{
   await page.evaluate(()=>globalThis.__restoreMdB02Q?.());
 }
 assert.deepEqual(await evaluate(()=>fixture.queueRows()),beforeRows);
 assert.deepEqual(await evaluate(()=>fixture.queueSnapshot()),beforeSnap);
}));
test('MD-B02-001-T09 malformed legacy record blocks hydration without deleting record',{timeout:60000},()=>fixture(async({page,pending,evaluate,settleOrRespond})=>{
 await evaluate(()=>fixture.queueStatus());
 await evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('minadental_idb_v3');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   try{
     await new Promise((resolve,reject)=>{
       const tx=db.transaction('sync_outbox','readwrite');
       tx.objectStore('sync_outbox').put({id:'malformed-no-owner',corrupt:true});
       tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
     });
   }finally{db.close();}
 });
 assert.deepEqual(await evaluate(()=>fixture.queueStatus()),{pending:0,blocked:0,unassigned:1});
 await evaluate(()=>fixture.start('malformed','p-malformed'));
 assert.equal(await settleOrRespond('malformed',0),null);
 assert.equal(pending.length,0);
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[]);
 assert.deepEqual(await evaluate(()=>fixture.queueStatus()),{pending:0,blocked:0,unassigned:1});
}));
test.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
