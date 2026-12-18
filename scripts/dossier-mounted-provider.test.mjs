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
let deleteAbortArmed=false, restoreDeletePut=null;
function armDeleteAbort(){
 const original=IDBObjectStore.prototype.put;
 restoreDeletePut=()=>{IDBObjectStore.prototype.put=original;restoreDeletePut=null;};
 IDBObjectStore.prototype.put=function(...args){
  const req=original.apply(this,args);
  if(this.name==='encrypted_patient_delete_v1'&&!deleteAbortArmed){
   deleteAbortArmed=true;const tx=this.transaction;req.addEventListener('success',()=>tx.abort(),{once:true});
  }return req;
 };
}
async function rawDeleteRows(corrupt=false){
 const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(scope);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
 try{
  const rows=await new Promise((resolve,reject)=>{const tx=db.transaction('encrypted_patient_delete_v1','readonly');const req=tx.objectStore('encrypted_patient_delete_v1').getAll();tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});
  if(corrupt){await new Promise((resolve,reject)=>{const tx=db.transaction('encrypted_patient_delete_v1','readwrite');const row=rows[0];row.encrypted.cipher[0]^=1;tx.objectStore('encrypted_patient_delete_v1').put(row);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}
  return rows.map(row=>({keys:Object.keys(row).sort(),id:row.id,format:row.encrypted.format,cipherLength:row.encrypted.cipher.length,serialized:JSON.stringify(row)}));
 }finally{db.close();}
}
globalThis.fixture={startRestore:(key,payload)=>{requests.set(key,ctx.restoreFromBackupPayload(payload));},cachedPatientVersion:async id=>(await storage.idbReadSnapshot())?.patients?.find(p=>p.id===id)?.archiveVersion??null,relock,mount,unmount,start,reviewArchive:id=>ctx.reviewPatientArchive(id),startSync:key=>{requests.set(key,ctx.syncNow());},reviewMessage:()=>ctx.securityAlertMessage,armDeleteAbort,deleteAbortResult:()=>{restoreDeletePut?.();return deleteAbortArmed;},rawDeleteRows,reserveDelete:id=>storage.reservePatientDelete(id),rejectDelete:(id,op)=>storage.rejectPatientDelete(id,op),isAdmin:()=>ctx.isAdminUser,setupDeletePassword:()=>ctx.setAdminDeletePassword('fixture-only-pass'),passwordConfigured:()=>ctx.hasDeletePassword,startArchive:(key,id)=>{requests.set(key,ctx.deletePatient(id));},archivedIds:()=>ctx.archivedPatients.map(p=>p.id),queueSnapshot:()=>storage.idbReadOutboxSnapshot(),removeExact:row=>storage.idbRemoveOutboxItem(row),blockExact:row=>storage.idbBlockOutboxItem(row,'forbidden'),abortQueueTransaction,startCreate:key=>{requests.set(key,createLocalPatient());},queuePatient,blockPatient,createLocalPatient,seedLegacyUnassigned,queueStatus:()=>storage.idbReadOutboxStatus(),queueRows:()=>storage.idbReadOutbox(),ackFixtureRow:async id=>{const row=(await storage.idbReadOutbox()).find(r=>r.id==='patient:'+id);if(!row||!await storage.idbRemoveOutboxItem(row))throw Error('FIXTURE_ACK_FAILED');},patientName:id=>ctx.patients.find(p=>p.id===id)?.fullName,patientArchiveVersion:id=>ctx.patients.find(p=>p.id===id)?.archiveVersion,heldArchiveOperation:id=>storage.readHeldPatientDeleteOperation(id),ready:()=>Boolean(ctx?.authReady&&ctx?.firebaseUser),capture:()=>{captured=ctx.hydratePatientDossier;},result:key=>requests.get(key),patientIds:()=>ctx.patients.map(p=>p.id)};
`;
const identity=`
export const auth={currentUser:{uid:'fixture-mounted-actor',email:'fixture@example.invalid',emailVerified:true,displayName:'Synthetic staff'}};
export const db=null,CLINIC_ID='fixture-only',OWNER_EMAIL='owner@example.invalid',HAS_FIRESTORE_DB=false,SCOPES=[];
export const OperationType={WRITE:'write',READ:'read',GET:'get',LIST:'list',UPDATE:'update',DELETE:'delete',CREATE:'create'};
export const getCurrentClinicActorUid=()=>auth.currentUser?.uid??null;
export const getFirebaseIdToken=async()=> 'fixture-only-token';
export const getDriveAccessToken=()=>null;
export const getStaffPasswordSessionUser=()=>null;
export const getStaffLogoutWarning=()=> '';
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
const fixtureArchiveVersion='3a28fbc2-2b27-4afc-8c3a-5bc9994ece01';
const fixtureRevisedArchiveVersion='8ae1be93-e185-4e21-ba03-75f1129b61e8';
const dossier=(id,archiveVersion=fixtureArchiveVersion)=>({patient:{id,archiveVersion,fileNumber:id,fullName:'Synthetic patient',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:'fixture-mounted-actor'},appointments:[],treatments:[],financials:[],labOrders:[],implants:[],messages:[],...counts});
async function fixture(run,{admin=false,deleteStatus=200,malformedDeleteAck=false,archiveReceipt='matching',reviewMode='active',restoreStatus=200}={}){
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage(),pending=[],errors=[],writes=[],deletes=[],security=[],reviews=[],restores=[];
 let holdWrites=false, currentArchiveVersion=fixtureArchiveVersion;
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
   if(match){const id=decodeURIComponent(match[1]);const authorization=route.request().headers().authorization;await new Promise(resolve=>pending.push({id,authorization,release:resolve}));await route.fulfill({status:200,json:dossier(id,currentArchiveVersion)});return;}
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
   if(admin&&url.pathname==='/api/sql/restore'&&route.request().method()==='POST'){
     const body=route.request().postDataJSON();await new Promise(resolve=>restores.push({body,release:resolve}));
     await route.fulfill({status:restoreStatus,json:restoreStatus===200?{ok:true,revision:'fixture-restore-ack'}:{error:'fixture restore unavailable'}});return;
   }
   if(admin&&url.pathname==='/api/sql/backups'&&route.request().method()==='POST'){await route.fulfill({status:200,json:{ok:true,revision:'fixture-backup'}});return;}
   if(admin&&url.pathname.startsWith('/api/sql/entity/patient/')&&route.request().method()==='DELETE'){
     const id=decodeURIComponent(url.pathname.split('/').pop());const headers=route.request().headers();
     await new Promise(resolve=>deletes.push({id,headers,release:resolve}));
     const receipt=archiveReceipt==='missing'?{}:{operationId:archiveReceipt==='wrong-key'?'00000000-0000-4000-8000-000000000000':headers['x-minadental-operation-id'],operationKind:'patient-archive',replayed:archiveReceipt==='historical'};
     await route.fulfill({status:deleteStatus,json:deleteStatus===200?{ok:!malformedDeleteAck,revision:'fixture-archive-ack',serverTime:'2026-01-01T00:00:00.000Z',...receipt}:{error:'fixture refusal'}});return;
   }
   const review=/^\/api\/sql\/patients\/([^/]+)\/archive-receipt$/.exec(url.pathname);
   if(review&&route.request().method()==='GET'){
     const id=decodeURIComponent(review[1]),key=url.searchParams.get('operationId');
     reviews.push({id,key,headers:route.request().headers()});
     if(reviewMode==='unknown'){await route.fulfill({status:404,json:{status:'unknown'}});return;}
     const stamp='2026-01-01T00:00:00.000Z';
     await route.fulfill({status:200,json:{status:'committed',receipt:{operationId:reviewMode==='wrong-key'?'wrong':key,patientId:id,operationKind:'patient-archive',committedAt:stamp},current:{state:reviewMode==='archived'?'archived':'active',archivedAt:reviewMode==='archived'?stamp:null,updatedAt:stamp}}});return;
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
  await run({page,pending,wait,evaluate,settleOrRespond,context,writes,deletes,security,reviews,restores,holdOnlineWrites:()=>{holdWrites=true;},setArchiveVersion:version=>{currentArchiveVersion=version;}});
  assert.deepEqual(errors,[],'unexpected browser runtime errors');
 }finally{pending.forEach(x=>x.release());writes.forEach(x=>x.release());deletes.forEach(x=>x.release());restores.forEach(x=>x.release());await step('context close',()=>context.close());}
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

for(const scenario of [{id:'017',status:503,malformed:false,label:'ambiguous HTTP outcome'},{id:'018',status:200,malformed:true,label:'malformed acknowledgement'}]){
 test('MD-TST-017B-C07-C2B-DELETE-'+scenario.id+' mounted repeated confirmation after '+scenario.label+' does not resend',{timeout:60000},()=>fixture(async f=>{
 const {page,evaluate,deletes}=f,id='p-retry';
 const first=await prepareArchive(f,id);
 await first.click();
 const deadline=Date.now()+8000;while(!deletes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(deletes.length,1);deletes[0].release();await evaluate(()=>fixture.result('archive'));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 await evaluate(id=>fixture.startArchive('retry',id),id);
 await page.getByRole('button',{name:'مرحله ۱: پیش‌نمایش صحیح است (ادامه)',exact:true}).click();
 const final=page.getByRole('button',{name:'مرحله ۲: تأیید نهایی و انتقال به بایگانی',exact:true});
 await page.getByPlaceholder('رمز قفل حذف مدیر...',{exact:true}).fill('fixture-only-pass');
 await page.getByRole('button',{name:'باز کردن قفل',exact:true}).click();
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('مرحله ۲: تأیید نهایی و انتقال به بایگانی')&&!b.disabled));
 await final.click();
 const outcome=await Promise.race([evaluate(()=>fixture.result('retry')).then(()=> 'settled'),(async()=>{const end=Date.now()+5000;while(deletes.length===1&&Date.now()<end)await new Promise(r=>setTimeout(r,20));return deletes.length>1?'duplicate':'timeout';})()]);
 if(outcome==='duplicate'){deletes[1].release();await evaluate(()=>fixture.result('retry'));}
 assert.equal(outcome,'settled','retry must settle without another request');assert.equal(deletes.length,1);
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 },{admin:true,deleteStatus:scenario.status,malformedDeleteAck:scenario.malformed}));
}


test('MD-TST-017B-C07-C2B-DELETE-019 ambiguous delete must remain blocked after full page reload',{timeout:90000},()=>fixture(async f=>{
 const {page,evaluate,deletes,pending,wait}=f,id='p-reload-retry';
 const first=await prepareArchive(f,id);
 await first.click();
 const deadline=Date.now()+8000;while(!deletes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(deletes.length,1);deletes[0].release();await evaluate(()=>fixture.result('archive'));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);
 // New document and JS heap, same browser context and real encrypted IndexedDB.
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!globalThis.fixture);
 await evaluate(()=>fixture.relock());await evaluate(()=>fixture.mount());
 await page.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
 assert.equal(await evaluate(()=>fixture.isAdmin()),true);
 assert.equal((await evaluate(()=>fixture.setupDeletePassword())).ok,true);
 await page.waitForFunction(()=>fixture.passwordConfigured());
 // Rehydrate the still-active fixture patient as it appears from the server.
 await evaluate(id=>fixture.start('seed-after-reload',id),id);
 await wait(2);pending[1].release();assert.deepEqual(await evaluate(()=>fixture.result('seed-after-reload')),counts);
 await page.waitForFunction(id=>fixture.patientIds().includes(id),id);
 await evaluate(id=>fixture.startArchive('retry-after-reload',id),id);
 await page.getByRole('button',{name:'مرحله ۱: پیش‌نمایش صحیح است (ادامه)',exact:true}).click();
 const final=page.getByRole('button',{name:'مرحله ۲: تأیید نهایی و انتقال به بایگانی',exact:true});
 await page.getByPlaceholder('رمز قفل حذف مدیر...',{exact:true}).fill('fixture-only-pass');
 await page.getByRole('button',{name:'باز کردن قفل',exact:true}).click();
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('مرحله ۲: تأیید نهایی و انتقال به بایگانی')&&!b.disabled));
 await final.click();
 const outcome=await Promise.race([evaluate(()=>fixture.result('retry-after-reload')).then(()=> 'settled'),(async()=>{const end=Date.now()+5000;while(deletes.length===1&&Date.now()<end)await new Promise(r=>setTimeout(r,20));return deletes.length>1?'duplicate':'timeout';})()]);
 if(outcome==='duplicate'){deletes[1].release();await evaluate(()=>fixture.result('retry-after-reload'));}
 assert.equal(deletes.length,1,'ambiguous patient deletion must not resend after document reload');
 assert.equal(outcome,'settled');
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 },{admin:true,deleteStatus:503}));


test('MD-TST-017B-C07-C2B-DELETE-021 actual encrypted reservation CAS across tabs and exact rejection release',{timeout:60000},()=>fixture(async({context,page,evaluate})=>{
 const other=await context.newPage();
 try {
  await other.goto(origin,{waitUntil:'domcontentloaded'});await other.waitForFunction(()=>!!globalThis.fixture);await other.evaluate(()=>fixture.relock());
  const id='p-durable-cross-tab';
  const results=await Promise.all([evaluate(id=>fixture.reserveDelete(id).then(op=>({ok:true,op}),()=>({ok:false})),id),other.evaluate(id=>fixture.reserveDelete(id).then(op=>({ok:true,op}),()=>({ok:false})),id)]);
  assert.equal(results.filter(x=>x.ok).length,1,'exactly one durable reservation wins');
  const op=results.find(x=>x.ok).op;
  assert.equal(await evaluate(({id,op})=>fixture.rejectDelete(id,op+'wrong').then(()=>true,()=>false),{id,op}),false);
  assert.equal(await other.evaluate(id=>fixture.reserveDelete(id).then(()=>true,()=>false),id),false);
  await evaluate(({id,op})=>fixture.rejectDelete(id,op),{id,op});
  const next=await other.evaluate(id=>fixture.reserveDelete(id),id);assert.notEqual(next,op);
 }finally{await other.close();}
}));

async function confirmArchiveAgain(page,start,id){
 await start(id=>fixture.startArchive('second-archive',id),id);
 await page.getByRole('button',{name:'مرحله ۱: پیش‌نمایش صحیح است (ادامه)',exact:true}).click();
 const final=page.getByRole('button',{name:'مرحله ۲: تأیید نهایی و انتقال به بایگانی',exact:true});
 await page.getByPlaceholder('رمز قفل حذف مدیر...',{exact:true}).fill('fixture-only-pass');
 await page.getByRole('button',{name:'باز کردن قفل',exact:true}).click();
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('مرحله ۲: تأیید نهایی و انتقال به بایگانی')&&!b.disabled));
 await final.click();
}
async function expectNoDelete(f,key,base,read=f.evaluate){
 const outcome=await Promise.race([read(k=>fixture.result(k),key).then(()=> 'settled'),(async()=>{const end=Date.now()+5000;while(f.deletes.length===base&&Date.now()<end)await new Promise(r=>setTimeout(r,20));return f.deletes.length>base?'unexpected-transport':'timeout';})()]);
 if(outcome==='unexpected-transport'){f.deletes.slice(base).forEach(d=>d.release());await read(k=>fixture.result(k),key);}
 assert.equal(outcome,'settled');assert.equal(f.deletes.length,base);
}
test('MD-TST-017B-C07-C2B-DELETE-022 actual reservation transaction abort blocks archive transport',{timeout:60000},()=>fixture(async f=>{
 const {page,evaluate}=f,id='p-abort-reservation';
 const final=await prepareArchive(f,id);
 await evaluate(()=>fixture.armDeleteAbort());
 await final.click();
 await expectNoDelete(f,'archive',0);
 assert.equal(await evaluate(()=>fixture.deleteAbortResult()),true,'actual reservation write reached and aborted');
 assert.deepEqual(await evaluate(()=>fixture.rawDeleteRows()),[]);
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 // A new confirmation after a definitively aborted local write is allowed.
 await confirmArchiveAgain(page,evaluate,id);
 const end=Date.now()+8000;while(!f.deletes.length&&Date.now()<end)await new Promise(r=>setTimeout(r,20));
 assert.equal(f.deletes.length,1);f.deletes[0].release();await evaluate(()=>fixture.result('second-archive'));
 await page.waitForFunction(id=>fixture.archivedIds().includes(id),id);
 },{admin:true}));
test('MD-TST-017B-C07-C2B-DELETE-023 corrupt encrypted reservation fails closed without plaintext identity',{timeout:60000},()=>fixture(async f=>{
 const {page,evaluate}=f,id='p-private-reservation-cipher';
 const final=await prepareArchive(f,id);
 const op=await evaluate(id=>fixture.reserveDelete(id),id);
 const rows=await evaluate(()=>fixture.rawDeleteRows());
 assert.equal(rows.length,1);assert.deepEqual(rows[0].keys,['encrypted','id','revision']);assert.match(rows[0].id,/^[0-9a-f]{64}$/);assert.equal(rows[0].format,'minadental-vault');assert.ok(rows[0].cipherLength>16);
 assert.equal(rows[0].serialized.includes(id),false);assert.equal(rows[0].serialized.includes(op),false);
 await evaluate(()=>fixture.rawDeleteRows(true));
 assert.equal(await evaluate(id=>fixture.reserveDelete(id).then(()=>true,()=>false),id),false);
 await final.click();await expectNoDelete(f,'archive',0);
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 assert.equal((await evaluate(()=>fixture.rawDeleteRows())).length,1,'corrupt evidence retained');
 assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 },{admin:true}));
test('MD-TST-017B-C07-C2B-DELETE-024 actual second-tab archive cannot duplicate held network request',{timeout:90000},()=>fixture(async f=>{
 const {page,evaluate,context,wait,pending}=f,id='p-two-tab-archive';
 const first=await prepareArchive(f,id);await first.click();
 const end=Date.now()+8000;while(!f.deletes.length&&Date.now()<end)await new Promise(r=>setTimeout(r,20));
 assert.equal(f.deletes.length,1);
 const other=await context.newPage();const read=(fn,arg)=>other.evaluate(fn,arg);
 try {
  await other.goto(origin+'/?admin=1',{waitUntil:'domcontentloaded'});await other.waitForFunction(()=>!!globalThis.fixture);
  await read(()=>fixture.relock());await read(()=>fixture.mount());await other.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
  assert.equal(await read(()=>fixture.isAdmin()),true);assert.equal((await read(()=>fixture.setupDeletePassword())).ok,true);await other.waitForFunction(()=>fixture.passwordConfigured());
  await read(id=>fixture.start('other-seed',id),id);await wait(2);pending[1].release();assert.deepEqual(await read(()=>fixture.result('other-seed')),counts);
  await other.waitForFunction(id=>fixture.patientIds().includes(id),id);
  await confirmArchiveAgain(other,read,id);await expectNoDelete(f,'second-archive',1,read);
  assert.deepEqual(await read(()=>fixture.patientIds()),[id]);assert.deepEqual(await read(()=>fixture.archivedIds()),[]);
  assert.equal(await other.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
  f.deletes[0].release();await evaluate(()=>fixture.result('archive'));
  assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 }finally{await other.close();}
 },{admin:true,deleteStatus:503}));

test('MD-TST-017B-C07-C2B-DELETE-030 actual archive transport binds encrypted reservation UUID',{timeout:60000},()=>fixture(async f=>{
 const {page,evaluate,deletes}=f,id='p-keyed-archive';
 const final=await prepareArchive(f,id);await final.click();
 const deadline=Date.now()+8000;while(!deletes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(deletes.length,1);deletes[0].release();await evaluate(()=>fixture.result('archive'));
 const key=deletes[0].headers['x-minadental-operation-id'];
 assert.match(key??'',/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 // The reservation remains held, not automatically released by a receipt.
 await evaluate(async id=>{let held=false;try{await fixture.reserveDelete(id);}catch(e){held=String(e).includes('PATIENT_DELETE_REVIEW_REQUIRED');}if(!held)throw Error('EXPECTED_HELD_INTENT');},id);
 await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).waitFor();
 assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[id]);
 },{admin:true}));
for(const [number,mode] of [['031','wrong-key'],['032','historical'],['033','missing']]){
 test('MD-TST-017B-C07-C2B-DELETE-'+number+' refuses '+mode+' archive receipt without local success',{timeout:60000},()=>fixture(async f=>{
 const {page,evaluate,deletes}=f,id='p-receipt-'+mode;
 const final=await prepareArchive(f,id);await final.click();
 const deadline=Date.now()+8000;while(!deletes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(deletes.length,1);deletes[0].release();await evaluate(()=>fixture.result('archive'));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);
 assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
 assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 await evaluate(async id=>{let held=false;try{await fixture.reserveDelete(id);}catch(e){held=String(e).includes('PATIENT_DELETE_REVIEW_REQUIRED');}if(!held)throw Error('EXPECTED_HELD_INTENT');},id);
 },{admin:true,archiveReceipt:mode}));
}
for(const [number,mode,expected] of [['035','active','در زمان استعلام فعال است'],['036','unknown','نبود رسید دلیل عدم ثبت'],['037','wrong-key','استعلام بایگانی تأیید نشد']]){
 test('MD-TST-017B-C07-C2B-DELETE-'+number+' mounted recovery observation '+mode+' preserves exact hold and local state',{timeout:60000},()=>fixture(async f=>{
   const {page,evaluate,reviews,deletes,pending,wait}=f,id='p-observe-'+mode;
   await evaluate(id=>fixture.start('seed-review',id),id);await wait(1);pending[0].release();await evaluate(()=>fixture.result('seed-review'));
   await page.waitForFunction(id=>fixture.patientIds().includes(id),id);
   const key=await evaluate(id=>fixture.reserveDelete(id),id);
   const before=await evaluate(()=>fixture.rawDeleteRows());
   await evaluate(id=>fixture.reviewArchive(id),id);
   assert.equal(reviews.length,1);assert.equal(reviews[0].id,id);assert.equal(reviews[0].key,key);assert.equal(reviews[0].headers.authorization,'Bearer fixture-only-token');
   await page.waitForFunction(expected=>fixture.reviewMessage()?.includes(expected),expected);
   assert.deepEqual(await evaluate(()=>fixture.rawDeleteRows()),before);
   assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);assert.equal(deletes.length,0);
   await evaluate(id=>fixture.reviewArchive(id),id+'-unheld');assert.equal(reviews.length,1);
 },{admin:true,reviewMode:mode}));
}
test('MD-TST-017B-C07-C2B-DELETE-038 nonadmin cannot observe a held archive receipt',{timeout:60000},()=>fixture(async({evaluate,reviews,deletes})=>{
 const id='p-nonadmin-observe';await evaluate(id=>fixture.reserveDelete(id),id);
 await evaluate(id=>fixture.reviewArchive(id),id);assert.equal(reviews.length,0);assert.equal(deletes.length,0);
}));

 test('MD-TST-017B-C07-C2B-DELETE-044 actual confirmation transports the original server-issued patient version and held operation key even after a newer dossier refresh',{timeout:60000},()=>fixture(async f=>{
  const {page,evaluate,deletes,pending,wait,setArchiveVersion}=f,id='p-archive-confirmed-version';
  const final=await prepareArchive(f,id);
  assert.equal(await evaluate(id=>fixture.patientArchiveVersion(id),id),fixtureArchiveVersion);
  assert.equal(deletes.length,0);
  setArchiveVersion(fixtureRevisedArchiveVersion);
  await evaluate(id=>fixture.start('revised-dossier',id),id);await wait(2);pending[1].release();
  assert.deepEqual(await evaluate(()=>fixture.result('revised-dossier')),counts);
  await page.waitForFunction(({id,version})=>fixture.patientArchiveVersion(id)===version,{id,version:fixtureRevisedArchiveVersion});
  await final.click();
  const deadline=Date.now()+10000;while(!deletes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
  assert.equal(deletes.length,1);
  const sent=deletes[0].headers;const held=await evaluate(id=>fixture.heldArchiveOperation(id),id);deletes[0].release();await evaluate(()=>fixture.result('archive'));
  assert.equal(sent['x-minadental-operation-id'],held,'request must preserve exact durable hold key');
  assert.match(sent['x-minadental-operation-id']??'',/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(sent['x-minadental-patient-version'],fixtureArchiveVersion,'must send version shown at confirmation initiation, never newer version');
  assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
  assert.equal(await page.getByText('ثبت شد — بایگانی پرونده بیمار',{exact:true}).count(),0);
 },{admin:true,deleteStatus:409}));

 
 test('MD-TST-017B-C07-C2B-DELETE-046 missing row generation refuses archive before opening confirmation',{timeout:60000},()=>fixture(async f=>{
  const {page,evaluate,pending,wait,deletes,setArchiveVersion}=f,id='p-archive-unversioned';
  setArchiveVersion(null);
  assert.equal((await evaluate(()=>fixture.setupDeletePassword())).ok,true);
  await page.waitForFunction(()=>fixture.passwordConfigured());
  await evaluate(id=>fixture.start('seed-unversioned',id),id);await wait(1);pending[0].release();
  assert.deepEqual(await evaluate(()=>fixture.result('seed-unversioned')),counts);
  await page.waitForFunction(id=>fixture.patientIds().includes(id),id);
  assert.equal(await evaluate(id=>fixture.patientArchiveVersion(id),id),null);
  await evaluate(id=>fixture.startArchive('unversioned',id),id);
  const outcome=await Promise.race([evaluate(()=>fixture.result('unversioned')).then(()=> 'returned'),page.getByRole('button',{name:'مرحله ۱: پیش‌نمایش صحیح است (ادامه)',exact:true}).waitFor({state:'visible'}).then(()=> 'confirmation')]);
  assert.equal(outcome,'returned');assert.equal(deletes.length,0);
  assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);
  assert.equal(await evaluate(()=>fixture.rawDeleteRows()).then(rows=>rows.length),0);
 },{admin:true}));
 test('MD-TST-017B-C07-C2B-DELETE-047 legacy patient DELETE in durable outbox is blocked and retained without HTTP dispatch',{timeout:60000},()=>fixture(async f=>{
  const {page,evaluate,deletes}=f,id='p-legacy-archive-outbox';
  await evaluate(id=>fixture.queuePatient(id,'DELETE'),id);
  await evaluate(()=>fixture.startSync('legacy-archive-sync'));
  const deadline=Date.now()+10000;
  while(Date.now()<deadline&&!deletes.length){
    const snapshot=await evaluate(()=>fixture.queueSnapshot());
    if(snapshot.blocked===1)break;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert.equal(deletes.length,0,'legacy archive must never be dispatched even with an active admin session');
  const snapshot=await evaluate(()=>fixture.queueSnapshot());
  assert.equal(snapshot.blocked,1);assert.equal(snapshot.pending,0);
  await evaluate(()=>fixture.result('legacy-archive-sync'));
  assert.equal(deletes.length,0);
 },{admin:true}));


test('MD-TST-017B-C07-C2B-DELETE-052 imported backup generation and delayed pre-restore dossier cannot authorize archive',{timeout:60000},()=>fixture(async f=>{
  const {page,evaluate,pending,wait,restores,deletes}=f,id='p-restore-generation';
  await evaluate(id=>fixture.start('pre-restore-dossier',id),id);await wait(1);
  const imported={clinicName:'Synthetic restored fixture',reminderPrefs:{},patients:[{id,fileNumber:id,fullName:'Synthetic restored fixture',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:'fixture-mounted-actor',archiveVersion:fixtureArchiveVersion}]};
  await evaluate(payload=>fixture.startRestore('restore',payload),imported);
  const end=Date.now()+10000;while(!restores.length&&Date.now()<end)await new Promise(r=>setTimeout(r,20));
  assert.equal(restores.length,1,'actual restore HTTP must be reached');
  const beforeDecision=await evaluate(id=>fixture.patientIds().includes(id),id);
  pending[0].release();const delayed=await evaluate(()=>fixture.result('pre-restore-dossier'));
  const sentVersion=restores[0].body.payload.patients[0].archiveVersion??null;
  restores[0].release();await evaluate(()=>fixture.result('restore'));
  await page.waitForFunction(id=>fixture.patientIds().includes(id),id);
  const result=await evaluate(async id=>({version:fixture.patientArchiveVersion(id)??null,cached:await fixture.cachedPatientVersion(id),name:fixture.patientName(id)}),id);
  assert.deepEqual({beforeDecision,delayed,sentVersion,result,deletes:deletes.length},{beforeDecision:false,delayed:null,sentVersion:null,result:{version:null,cached:null,name:'Synthetic restored fixture'},deletes:0});
},{admin:true}));


test('MD-TST-017B-C07-C2B-DELETE-054 unsuccessful authenticated restore does not publish imported patient',{timeout:60000},()=>fixture(async f=>{
  const {page,evaluate,pending,wait,restores,deletes}=f,old='p-restore-previous',incoming='p-restore-rejected';
  await evaluate(id=>fixture.start('before-failed-restore',id),old);await wait(1);pending[0].release();assert.deepEqual(await evaluate(()=>fixture.result('before-failed-restore')),counts);
  await page.waitForFunction(id=>fixture.patientIds().includes(id),old);
  const backup={clinicName:'Synthetic rejected fixture',reminderPrefs:{},patients:[{id:incoming,fileNumber:incoming,fullName:'Synthetic rejected fixture',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',archiveVersion:fixtureArchiveVersion}]};
  await evaluate(payload=>fixture.startRestore('failed-restore',payload),backup);
  const end=Date.now()+10000;while(!restores.length&&Date.now()<end)await new Promise(r=>setTimeout(r,20));assert.equal(restores.length,1);
  assert.deepEqual(await evaluate(()=>fixture.patientIds()),[old]);
  const outcome=evaluate(()=>fixture.result('failed-restore').then(()=> 'resolved',()=> 'rejected'));
  restores[0].release();assert.equal(await outcome,'rejected');
  assert.deepEqual(await evaluate(()=>fixture.patientIds()),[old]);assert.equal(deletes.length,0);
  assert.equal(await evaluate(id=>fixture.patientName(id),incoming),undefined);
},{admin:true,restoreStatus:503}));
test('MD-TST-017B-C07-C2B-DELETE-055 confirmation opened before restore cannot dispatch archive during restore',{timeout:60000},()=>fixture(async f=>{
  const {page,evaluate,restores,deletes,security}=f,id='p-restore-old-confirmation';
  const final=await prepareArchive(f,id);
  const backup={clinicName:'Synthetic restore fixture',reminderPrefs:{},patients:[{id,fileNumber:id,fullName:'Synthetic restore fixture',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',archiveVersion:fixtureArchiveVersion}]};
  await evaluate(payload=>fixture.startRestore('restore-during-confirmation',payload),backup);
  const end=Date.now()+10000;while(!restores.length&&Date.now()<end)await new Promise(r=>setTimeout(r,20));assert.equal(restores.length,1);
  await final.click();await expectNoDelete(f,'archive',0);
  assert.equal((await evaluate(()=>fixture.rawDeleteRows())).length,0);assert.ok(security.includes('lock'),'same actor delete unlock must be revoked');
  restores[0].release();await evaluate(()=>fixture.result('restore-during-confirmation'));
  await page.waitForFunction(id=>fixture.patientArchiveVersion(id)===undefined,id);
  assert.deepEqual(await evaluate(()=>fixture.patientIds()),[id]);assert.deepEqual(await evaluate(()=>fixture.archivedIds()),[]);assert.equal(deletes.length,0);
},{admin:true}));

 test.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
