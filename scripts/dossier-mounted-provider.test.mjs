import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

assert.ok(process.env.GITHUB_ACTIONS==='true'||process.env.MD_LOCAL_INTEGRATION_TEST==='1','Explicit isolated local or CI test required');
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
let actor='fixture-mounted-actor';
let staff={id:'fixture-mounted-staff',name:'Synthetic staff',email:'fixture@example.invalid',role:new URLSearchParams(location.search).has('admin')?'admin':'secretary',active:true,permissions:globalThis.md173Permissionless?[]:['patients_write']};
let scope=makeClinicCacheScope(actor,staff);
const phrase='synthetic-mounted-vault-only';
let root,ctx,captured,requests=new Map();
function Probe(){const value=useClinic();useLayoutEffect(()=>{ctx=value;const trace=globalThis.md175Trace;if(trace&&trace.state.length<30)trace.state.push({status:value.localSnapshotStatus,cloud:value.cloudSynced,ids:value.patients.map(p=>p.id)});});return React.createElement('div',{id:'probe','data-ready':String(value.authReady&&!!value.firebaseUser)},value.patients.map(p=>p.id).join(','));}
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
async function switchActor(){unmount();actor='fixture-second-actor';staff={...staff,id:'fixture-second-staff',email:'second@example.invalid'};scope=makeClinicCacheScope(actor,staff);globalThis.fixtureSetActor(actor);await relock();mount();}
// Negative fixtures seed an authenticated queue directly, without a UI mutation.
async function seedRecoveryPatient(id){
 const payload={id,fileNumber:id,fullName:'Synthetic pending patient',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:actor};
 await storage.idbEnqueueOutbox({id:'patient:'+id,method:'UPSERT',entityType:'patient',entityId:id,payload,createdAt:Date.now()},actor,scope);
}
function setRecoveryInactive(){staff={...staff,active:false};}
const md167Versions=new Map();
async function captureVersion(key){md167Versions.set(key,await storage.idbReadSnapshotWithVersion());}
async function writeVersion(key,clinicName){const entry=md167Versions.get(key);return (await storage.idbWriteSnapshotFromVersion({...entry.snapshot,clinicName},entry.version,scope,()=>true)).kind;}
globalThis.fixture={seedRecoveryPatient,setRecoveryInactive,localStatus:()=>ctx?.localSnapshotStatus,scope:()=>scope,readSnapshot:()=>storage.idbReadSnapshot(),captureVersion,writeVersion,snapshotAlert:()=>ctx?.securityAlertMessage,switchActor,relock,mount,unmount,start,armDeleteAbort,deleteAbortResult:()=>{restoreDeletePut?.();return deleteAbortArmed;},rawDeleteRows,reserveDelete:id=>storage.reservePatientDelete(id),rejectDelete:(id,op)=>storage.rejectPatientDelete(id,op),isAdmin:()=>ctx.isAdminUser,setupDeletePassword:()=>ctx.setAdminDeletePassword('fixture-only-pass'),passwordConfigured:()=>ctx.hasDeletePassword,startArchive:(key,id)=>{requests.set(key,ctx.deletePatient(id));},archivedIds:()=>ctx.archivedPatients.map(p=>p.id),queueSnapshot:()=>storage.idbReadOutboxSnapshot(),removeExact:row=>storage.idbRemoveOutboxItem(row),blockExact:row=>storage.idbBlockOutboxItem(row,'forbidden'),abortQueueTransaction,startCreate:key=>{requests.set(key,createLocalPatient());},queuePatient,blockPatient,createLocalPatient,seedLegacyUnassigned,queueStatus:()=>storage.idbReadOutboxStatus(),queueRows:()=>storage.idbReadOutbox(),ackFixtureRow:async id=>{const row=(await storage.idbReadOutbox()).find(r=>r.id==='patient:'+id);if(!row||!await storage.idbRemoveOutboxItem(row))throw Error('FIXTURE_ACK_FAILED');},patientName:id=>ctx.patients.find(p=>p.id===id)?.fullName,ready:()=>Boolean(ctx?.authReady&&ctx?.firebaseUser),capture:()=>{captured=ctx.hydratePatientDossier;},result:key=>requests.get(key),patientIds:()=>ctx.patients.map(p=>p.id)};
`;
const identity=`
export const auth={currentUser:{uid:'fixture-mounted-actor',email:'fixture@example.invalid',emailVerified:true,displayName:'Synthetic staff'}};
export const db=null,CLINIC_ID='fixture-only',OWNER_EMAIL='owner@example.invalid',HAS_FIRESTORE_DB=false,SCOPES=[];
export const OperationType={WRITE:'write',READ:'read',GET:'get',LIST:'list',UPDATE:'update',DELETE:'delete',CREATE:'create'};
export const getCurrentClinicActorUid=()=>auth.currentUser?.uid??null;
globalThis.fixtureSetActor=uid=>{auth.currentUser={...auth.currentUser,uid,email:'second@example.invalid'};};
export const getFirebaseIdToken=async()=>auth.currentUser?.uid==='fixture-second-actor'?'fixture-second-token':'fixture-only-token';
export const getDriveAccessToken=()=>null;
export const getStaffPasswordSessionUser=()=>null;
export const getStaffLogoutWarning=()=> '';
export const subscribeStaffPasswordSession=cb=>{cb(null);return()=>{};};
export const testConnection=async()=>true;
export const handleFirestoreError=e=>{throw e;};
export const signInWithGoogleClinic=async()=>{throw Error('FIXTURE_ONLY');};
export const signInWithStaffCredentials=signInWithGoogleClinic;
export const signOutClinic=async()=>{globalThis.fixtureSignOutCalls=(globalThis.fixtureSignOutCalls??0)+1;};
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
async function fixture(run,{admin=false,deleteStatus=200,malformedDeleteAck=false,holdRevision=false,disablePeriodicPoll=false,revisionSuccess=false,revisionForbidden=false,syntheticStream=false,permissionless=false}={}){
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage(),pending=[],errors=[],writes=[],deletes=[],security=[],revisions=[];
 await context.addInitScript(value=>{globalThis.md173Permissionless=value;},permissionless);
 await context.addInitScript(()=>{globalThis.md175Trace={state:[],reads:[]};const original=SubtleCrypto.prototype.decrypt;SubtleCrypto.prototype.decrypt=async function(...args){const result=await original.apply(this,args);try{const key=JSON.parse(new TextDecoder().decode(args[0]?.additionalData)).at(-1);if(key==='snapshot_v3'&&globalThis.md175Trace.reads.length<30){const value=JSON.parse(new TextDecoder().decode(result));globalThis.md175Trace.reads.push(value.patients?.map(p=>p.id)??[]);}}catch{}return result;};});
 await page.addInitScript(()=>{
   const Native=window.BroadcastChannel;
   globalThis.md166PauseBroadcast=false;globalThis.md166HeldBroadcasts=0;
   window.BroadcastChannel=class extends Native {
     constructor(name){super(name);this.addEventListener('message',ev=>{
       if(globalThis.md166PauseBroadcast&&ev.data?.type==='idb_updated'){
         globalThis.md166HeldBroadcasts++;ev.stopImmediatePropagation();
       }
     },true);}
   };
 });
 await context.addInitScript(()=>{
   globalThis.md167Commits=0;globalThis.md167SnapshotAborts=0;
   const originalAbort=IDBTransaction.prototype.abort;
   IDBTransaction.prototype.abort=function(){
     const snapshotTx=this.mode==='readwrite'&&this.objectStoreNames.contains('clinic_kv');
     const result=originalAbort.call(this);
     if(snapshotTx)globalThis.md167SnapshotAborts++;
     return result;
   };
   const original=BroadcastChannel.prototype.postMessage;
   BroadcastChannel.prototype.postMessage=function(message){
     const result=original.call(this,message);
     if(message?.type==='idb_updated')globalThis.md167Commits++;
     return result;
   };
 });
 if(disablePeriodicPoll)await context.addInitScript(()=>{const original=window.setInterval;window.setInterval=function(fn,delay,...args){if(delay===4000)return original.call(this,()=>{},delay);return original.call(this,fn,delay,...args);};});
 if(syntheticStream)await page.addInitScript(()=>{
   const original=window.fetch;
   globalThis.fixtureStreamReads=0;
   window.fetch=function(input,init){
     if(new URL(typeof input==='string'?input:input.url,location.href).pathname!=='/api/sql/events')return original.call(this,input,init);
     const stream=new ReadableStream({pull(controller){
       globalThis.fixtureStreamReads++;
       if(!globalThis.fixtureEmitStale)globalThis.fixtureEmitStale=()=>{controller.enqueue(new TextEncoder().encode('data: {"revision":"fixture-stale-stream"}\n\n'));controller.close();};
     }});
     return Promise.resolve(new Response(stream,{status:200}));
   };
 });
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
   if(admin&&url.pathname==='/api/sql/backups'&&route.request().method()==='POST'){await route.fulfill({status:200,json:{ok:true,revision:'fixture-backup'}});return;}
   if(admin&&url.pathname.startsWith('/api/sql/entity/patient/')&&route.request().method()==='DELETE'){
     const id=decodeURIComponent(url.pathname.split('/').pop());const headers=route.request().headers();
     await new Promise(resolve=>deletes.push({id,headers,release:resolve}));
     await route.fulfill({status:deleteStatus,json:deleteStatus===200?{ok:!malformedDeleteAck,revision:'fixture-archive-ack',serverTime:'2026-01-01T00:00:00.000Z'}:{error:'fixture refusal'}});return;
   }
   if(holdRevision&&url.pathname==='/api/sql/revision'){
     await new Promise(resolve=>revisions.push({release:resolve,authorization:route.request().headers().authorization}));
     await route.fulfill(revisionForbidden?{status:403,json:{error:'fixture forbidden'}}:revisionSuccess?{status:200,json:{revision:'fixture-stale-revision'}}:{status:503,json:{error:'fixture revision refusal'}});return;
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
  await run({page,pending,wait,evaluate,settleOrRespond,context,writes,deletes,security,revisions,holdOnlineWrites:()=>{holdWrites=true;}});
  assert.deepEqual(errors,[],'unexpected browser runtime errors');
 }finally{revisions.forEach(x=>x.release());pending.forEach(x=>x.release());writes.forEach(x=>x.release());deletes.forEach(x=>x.release());await step('context close',()=>context.close());}
}
test('MD-TST-017B-C07-SSE-015 stale stream frame must not queue polling after restoration',{timeout:60000},()=>fixture(async({page,evaluate,revisions})=>{
 const waitCount=async n=>{const deadline=Date.now()+12000;while(revisions.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(revisions.length,n);};
 await evaluate(()=>{window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));});
 await waitCount(1);
 assert.equal(await evaluate(()=>globalThis.fixtureStreamReads>0),true,'positive control: stream read pending');
 await evaluate(()=>globalThis.fixtureEmitStale());
 await new Promise(r=>setTimeout(r,300));
 revisions[0].release();
 await new Promise(r=>setTimeout(r,1500));
 assert.equal(revisions.length,1,'stale stream must not queue another revision');
},{holdRevision:true,disablePeriodicPoll:true,syntheticStream:true}));
test('MD-TST-017B-C07-SSE-017 stale forbidden response must not sign out current session',{timeout:60000},()=>fixture(async({evaluate,revisions})=>{
 const waitCount=async n=>{const deadline=Date.now()+12000;while(revisions.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(revisions.length,n);};
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 await waitCount(1);
 await evaluate(()=>{window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));});
 revisions[0].release();
 await waitCount(2);
 assert.equal(await evaluate(()=>globalThis.fixtureSignOutCalls??0),0,'stale forbidden must not sign out');
 revisions[1].release();
 const deadline=Date.now()+12000;
 while(Date.now()<deadline&&!(await evaluate(()=>globalThis.fixtureSignOutCalls??0)))await new Promise(r=>setTimeout(r,20));
 assert.equal(await evaluate(()=>globalThis.fixtureSignOutCalls??0),1,'current forbidden must sign out exactly once');
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
},{holdRevision:true,disablePeriodicPoll:true,revisionForbidden:true}));
test('MD-TST-017B-C07-SSE-018 unmount invalidates held forbidden revision',{timeout:60000},()=>fixture(async({evaluate,revisions})=>{
 const deadline=Date.now()+12000;
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 while(revisions.length<1&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(revisions.length,1,'positive control: held revision');
 await evaluate(()=>globalThis.fixture.unmount());
 revisions[0].release();
 await new Promise(r=>setTimeout(r,1500));
 assert.equal(await evaluate(()=>globalThis.fixtureSignOutCalls??0),0,'unmounted provider must not sign out');
 assert.equal(revisions.length,1,'unmounted provider must not retry');
},{holdRevision:true,disablePeriodicPoll:true,revisionForbidden:true}));
test('MD-TST-017B-C07-SSE-019 offline polling is suppressed and online recovery resumes authenticated revision',{timeout:60000},()=>fixture(async({context,evaluate,revisions})=>{
 await context.setOffline(true);
 assert.equal(await evaluate(()=>navigator.onLine),false,'browser must report offline');
 await evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new Event('focus'));});
 await new Promise(r=>setTimeout(r,1200));
 assert.equal(revisions.length,0,'offline must not start revision polling');
 await context.setOffline(false);
 assert.equal(await evaluate(()=>navigator.onLine),true,'browser must report online');
 const deadline=Date.now()+12000;
 while(revisions.length<1&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(revisions.length,1,'online recovery must start authenticated revision');
 assert.equal(revisions[0].authorization,'Bearer fixture-only-token');
 await evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new Event('focus'));});
 await new Promise(r=>setTimeout(r,400));
 assert.equal(revisions.length,1,'recovery must not overlap revision requests');
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 revisions[0].release();
},{holdRevision:true,disablePeriodicPoll:true}));
test('MD-TST-017B-C07-SSE-020 old actor forbidden response must not affect replacement session',{timeout:60000},()=>fixture(async({page,evaluate,revisions})=>{
 const waitCount=async n=>{const deadline=Date.now()+12000;while(revisions.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(revisions.length,n);};
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 await waitCount(1);
 assert.equal(revisions[0].authorization,'Bearer fixture-only-token');
 await evaluate(()=>globalThis.fixture.switchActor());
 await page.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 await waitCount(2);
 assert.equal(revisions[1].authorization,'Bearer fixture-second-token','replacement actor uses distinct identity');
 revisions[0].release();
 await new Promise(r=>setTimeout(r,1200));
 assert.equal(await evaluate(()=>globalThis.fixtureSignOutCalls??0),0,'old actor response must not sign out replacement');
 assert.equal(await evaluate(()=>globalThis.fixture.ready()),true);
 revisions[1].release();
 const deadline=Date.now()+12000;
 while(Date.now()<deadline&&!(await evaluate(()=>globalThis.fixtureSignOutCalls??0)))await new Promise(r=>setTimeout(r,20));
 assert.equal(await evaluate(()=>globalThis.fixtureSignOutCalls??0),1,'current actor denial must invoke sign-out');
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
},{holdRevision:true,disablePeriodicPoll:true,revisionForbidden:true}));
test('MD-TST-017B-C07-SSE-016 stale revision must not trigger bootstrap after restoration',{timeout:60000},()=>fixture(async({page,evaluate,revisions})=>{
 const waitCount=async n=>{const deadline=Date.now()+12000;while(revisions.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(revisions.length,n);};
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 await waitCount(1);
 const boot=[];
 page.on('request',req=>{if(new URL(req.url()).pathname==='/api/sql/bootstrap')boot.push(req.url());});
 await evaluate(()=>{window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));});
 revisions[0].release();
 await waitCount(2);
 assert.equal(boot.length,0,'stale revision must not initiate bootstrap');
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 revisions[1].release();
},{holdRevision:true,disablePeriodicPoll:true,revisionSuccess:true}));
test('MD-TST-017B-C07-SSE-014 no queued trigger means no revision rerun with periodic polling disabled',{timeout:60000},()=>fixture(async({evaluate,revisions})=>{
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 const deadline=Date.now()+12000;
 while(!revisions.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(revisions.length,1,'positive control: initial request observed');
 revisions[0].release();
 await new Promise(r=>setTimeout(r,8500));
 assert.equal(revisions.length,1,'no unsolicited rerun without a queued trigger');
},{holdRevision:true,disablePeriodicPoll:true}));
test('MD-TST-017B-C07-SSE-013 queued trigger reruns without periodic polling',{timeout:60000},()=>fixture(async({evaluate,revisions})=>{
 const waitCount=async n=>{const deadline=Date.now()+12000;while(revisions.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(revisions.length,n);};
 await evaluate(()=>window.dispatchEvent(new Event('focus')));
 await waitCount(1);
 await evaluate(()=>{for(let i=0;i<10;i++)window.dispatchEvent(new Event('focus'));});
 await new Promise(r=>setTimeout(r,300));
 assert.equal(revisions.length,1);
 revisions[0].release();
 await waitCount(2);
 assert.equal(revisions[1].authorization,'Bearer fixture-only-token');
 await new Promise(r=>setTimeout(r,500));
 assert.equal(revisions.length,2);
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 revisions[1].release();
},{holdRevision:true,disablePeriodicPoll:true}));
test('MD-TST-017B-C07-SSE-012 pending polling recovers after revision failure',{timeout:60000},()=>fixture(async({evaluate,revisions})=>{
 const waitCount=async n=>{const deadline=Date.now()+12000;while(revisions.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(revisions.length,n);};
 await waitCount(1);
 await evaluate(()=>{for(let i=0;i<10;i++)window.dispatchEvent(new Event('focus'));});
 await new Promise(r=>setTimeout(r,500));
 assert.equal(revisions.length,1,'first request remains single flight');
 revisions[0].release();
 await waitCount(2);
 assert.equal(revisions[1].authorization,'Bearer fixture-only-token');
 await new Promise(r=>setTimeout(r,4500));
 assert.equal(revisions.length,2,'recovery request remains single flight');
},{holdRevision:true}));
test('MD-TST-017B-C07-SSE-011 revision requests must not overlap',{timeout:60000},()=>fixture(async({page,evaluate,revisions})=>{
 const deadline=Date.now()+12000;
 while(!revisions.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));
 assert.equal(revisions.length,1,'positive control: first revision request held');
 assert.equal(revisions[0].authorization,'Bearer fixture-only-token');
 await evaluate(()=>{for(let i=0;i<10;i++)window.dispatchEvent(new Event('focus'));});
 await new Promise(r=>setTimeout(r,4500));
 assert.equal(revisions.length,1,'no overlapping revision requests while first response held');
},{holdRevision:true}));
test('MD-TST-017B-C07-SSE-010 revision polling resumes after page restoration',{timeout:60000},()=>fixture(async({page,evaluate})=>{
 const revision=()=>page.waitForEvent('request',{predicate:req=>new URL(req.url()).pathname==='/api/sql/revision',timeout:12000});
 await revision();
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await new Promise(resolve=>setTimeout(resolve,500));
 const requests=[];
 page.on('request',req=>{if(new URL(req.url()).pathname==='/api/sql/revision')requests.push(req);});
 await new Promise(resolve=>setTimeout(resolve,8500));
 assert.equal(requests.length,0,'no revision requests during suspension');
 const restored=revision();
 await evaluate(()=>window.dispatchEvent(new Event('pageshow')));
 await restored;
 await revision();
 assert.ok(requests.length>=2,'restoration and subsequent polling observed');
}));
test('MD-TST-017B-C07-SSE-004 suspended page must not start periodic revision polling',{timeout:60000},()=>fixture(async({page,evaluate})=>{
 const revisions=[];
 page.on('request',req=>{if(new URL(req.url()).pathname==='/api/sql/revision')revisions.push(req.url());});
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await new Promise(resolve=>setTimeout(resolve,500));
 const before=revisions.length;
 await new Promise(resolve=>setTimeout(resolve,8500));
 assert.equal(revisions.length,before,'periodic revision polling must stop during suspension');
}));
test('MD-TST-017B-C07-SSE-003 repeated online events must not create concurrent SSE requests',{timeout:60000},()=>fixture(async({page,evaluate})=>{
 const requests=[];
 page.on('request',req=>{if(new URL(req.url()).pathname==='/api/sql/events')requests.push(req);});
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await new Promise(resolve=>setTimeout(resolve,100));
 const resumed=page.waitForEvent('request',{predicate:req=>new URL(req.url()).pathname==='/api/sql/events',timeout:12000});
 await evaluate(()=>{window.dispatchEvent(new Event('pageshow'));for(let i=0;i<20;i++)window.dispatchEvent(new Event('online'));});
 await resumed;
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 const count=requests.length;
 await new Promise(resolve=>setTimeout(resolve,3500));
 assert.equal(requests.length,count,'no additional requests while suspended');
 assert.equal(count,1,'one request for a burst of restoration events');
 assert.equal(requests[0].headers().authorization,'Bearer fixture-only-token');
}));
test('MD-TST-017B-C07-SSE-001 page suspension stops retries and restoration resumes authenticated stream',{timeout:60000},()=>fixture(async({page,evaluate})=>{
 const events=[];
 page.on('request',req=>{if(new URL(req.url()).pathname==='/api/sql/events')events.push(req.headers().authorization);});
 // Observe a retry after the fixture's isolated 503 response.
 await page.waitForEvent('request',{predicate:req=>new URL(req.url()).pathname==='/api/sql/events',timeout:12000});
 await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 const suspendedCount=events.length;
 await new Promise(resolve=>setTimeout(resolve,3500));
 assert.equal(events.length,suspendedCount,'no SSE retry while document suspended');
 const resumed=page.waitForEvent('request',{predicate:req=>new URL(req.url()).pathname==='/api/sql/events',timeout:12000});
 await evaluate(()=>window.dispatchEvent(new Event('pageshow')));
 await resumed;
 assert.ok(events.length>suspendedCount,'SSE resumes after restoration');
 assert.ok(events.every(token=>token==='Bearer fixture-only-token'),'every observed SSE request is authenticated');
 await evaluate(()=>fixture.unmount());
 const unmountedCount=events.length;
 await new Promise(resolve=>setTimeout(resolve,3500));
 assert.equal(events.length,unmountedCount,'no SSE retry after provider unmount');
}));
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

// Candidate RED test: actual ClinicProvider, actual encrypted IndexedDB, two tabs.
// Synthetic identity/transport only; hold a browser event and debounce callback.
test('MD-SYNC-036 mounted stale captured snapshot cannot erase newer durable patient',{timeout:90000},()=>fixture(async({page,context,evaluate,wait,pending})=>{
 const seed='p-sync036-seed', old='p-sync036-old', fresh='p-sync036-fresh';
 await evaluate(id=>fixture.start('seed',id),seed);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),seed,{timeout:15000});
 const other=await context.newPage();
 try{
  await other.goto(origin,{waitUntil:'domcontentloaded'});await other.waitForFunction(()=>!!globalThis.fixture);
  assert.equal(await other.evaluate(()=>fixture.scope()),await evaluate(()=>fixture.scope()),'both tabs must address the exact same authorized scope');
  await other.evaluate(()=>fixture.relock());await other.evaluate(()=>fixture.mount());
  await other.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
  try {
    await other.waitForFunction(()=>fixture.localStatus()==='ready'||fixture.localStatus()==='failed');
    assert.equal(await other.evaluate(()=>fixture.localStatus()),'ready','primary hydration must succeed');
    await other.waitForFunction(id=>fixture.patientIds().includes(id),seed);
  } catch(error) {
    console.log('MD174_HYDRATION_DIAGNOSTIC',JSON.stringify({
      source:await evaluate(async()=>({scope:fixture.scope(),status:fixture.localStatus(),commits:globalThis.md167Commits,ids:fixture.patientIds(),disk:(await fixture.readSnapshot())?.patients.map(p=>p.id)})),
      target:await other.evaluate(async()=>({scope:fixture.scope(),status:fixture.localStatus(),ids:fixture.patientIds(),disk:await fixture.readSnapshot().then(s=>s?.patients.map(p=>p.id),e=>String(e)),alert:fixture.snapshotAlert(),trace:globalThis.md175Trace}))
    }));
    throw error;
  }
  await evaluate(()=>{
   globalThis.md166PauseBroadcast=true;
   const originalSet=window.setTimeout.bind(window), originalClear=window.clearTimeout.bind(window);
   const held=new Map();
   globalThis.md166Timers={held,release:()=>{
    window.setTimeout=originalSet;window.clearTimeout=originalClear;
    const callbacks=[...held.values()];for(const id of held.keys())originalClear(id);held.clear();
    for(const callback of callbacks)callback();return callbacks.length;
   }};
   window.setTimeout=function(fn,delay,...args){
    if(delay!==400||typeof fn!=='function')return originalSet(fn,delay,...args);
    const id=originalSet(()=>{},60000);held.set(id,()=>fn(...args));return id;
   };
   window.clearTimeout=function(id){held.delete(id);return originalClear(id);};
  });
  await evaluate(id=>fixture.start('old',id),old);await wait(2);pending[1].release();
  assert.deepEqual(await evaluate(()=>fixture.result('old')),counts);
  await page.waitForFunction(id=>fixture.patientIds().includes(id)&&globalThis.md166Timers.held.size>0,old);
  await other.evaluate(id=>fixture.start('fresh',id),fresh);await wait(3);pending[2].release();
  assert.deepEqual(await other.evaluate(()=>fixture.result('fresh')),counts);
  await other.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),fresh,{timeout:15000});
  await page.waitForFunction(()=>globalThis.md166HeldBroadcasts>0);
  assert.equal(await evaluate(id=>fixture.patientIds().includes(id),fresh),false,'positive control: stale tab has not received fresh state');
  const abortsBefore=await evaluate(()=>globalThis.md167SnapshotAborts);
  assert.ok(await evaluate(()=>globalThis.md166Timers.release())>0,'positive control: captured provider persistence released');
  // GREEN must observe the actual provider conflict, not rely on elapsed time.
  await page.waitForFunction(n=>globalThis.md167SnapshotAborts>n,abortsBefore,{timeout:15000});
  await page.waitForFunction(()=>fixture.snapshotAlert()?.startsWith('تعارض نسخه محلی'),undefined,{timeout:15000});
  assert.ok(await evaluate(id=>fixture.patientIds().includes(id),old),'local stale-tab change remains in memory for reconciliation');
  const ids=(await other.evaluate(()=>fixture.readSnapshot())).patients.map(p=>p.id);
  assert.ok(ids.includes(fresh),'MD_EXPECTED_SYNC036_STALE_SNAPSHOT_OVERWRITE');
  assert.ok(ids.includes(seed),'seed patient must survive');
 }finally{
  await evaluate(()=>{globalThis.md166Timers?.release();globalThis.md166PauseBroadcast=false;}).catch(()=>{});
  await other.close();
 }
},{disablePeriodicPoll:true}));

// Positive control: the candidate must not merely suppress all actual persistence.
test('MD-SYNC-036-POS mounted sequential writes remain durable after remount',{timeout:60000},()=>fixture(async({page,evaluate,wait,pending})=>{
 const a='p-sync036-positive-a',b='p-sync036-positive-b';
 await evaluate(id=>fixture.start('a',id),a);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('a')),counts);
 await page.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),a,{timeout:15000});
 // The provider must finish the versioned write, including the index phase.
 await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
 const first=await evaluate(()=>globalThis.md167Commits);
 await evaluate(id=>fixture.start('b',id),b);await wait(2);pending[1].release();
 assert.deepEqual(await evaluate(()=>fixture.result('b')),counts);
 await page.waitForFunction(n=>globalThis.md167Commits>n,first,{timeout:15000});
 assert.ok((await evaluate(()=>globalThis.md167Commits))>first);
 const ids=(await evaluate(()=>fixture.readSnapshot())).patients.map(p=>p.id);
 assert.ok(ids.includes(a)&&ids.includes(b),'both actual provider writes durable');
 await evaluate(()=>{fixture.unmount();fixture.mount();});
 await page.waitForFunction(ids=>ids.every(id=>fixture.patientIds().includes(id)),[a,b]);
},{disablePeriodicPoll:true}));

test('MD-SYNC-036-ABA version capability from previous vault grant cannot write after relock',{timeout:60000},()=>fixture(async({page,evaluate,wait,pending})=>{
 const id='p-sync036-version-aba';
 await evaluate(id=>fixture.start('seed',id),id);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
 const before=await evaluate(()=>fixture.readSnapshot());
 assert.ok(before.patients.some(p=>p.id===id));
 await evaluate(()=>{fixture.unmount();});
 await evaluate(()=>fixture.captureVersion('old'));
 await evaluate(()=>fixture.relock());
 assert.equal(await evaluate(()=>fixture.writeVersion('old','stale-grant-name')),'unavailable');
 assert.deepEqual(await evaluate(()=>fixture.readSnapshot()),before);
 await evaluate(()=>fixture.captureVersion('new'));
 assert.equal(await evaluate(()=>fixture.writeVersion('new','current-grant-name')),'committed');
 const next=await evaluate(()=>fixture.readSnapshot());
 assert.equal(next.clinicName,'current-grant-name');assert.deepEqual(next.patients,before.patients);
},{disablePeriodicPoll:true}));

// CONTINUITY 169: real mounted provider and encrypted IndexedDB. Synthetic identity/HTTP only.
// A committed outbox row is NOT proof that the corresponding clinical row is visible after recovery.
for (const mode of ['reload','close-reopen']) {
 test(`MD-SYNC-036-R ${mode} recovers queued patient after snapshot conflict`,{timeout:90000},()=>fixture(async({page,context,evaluate,wait,pending})=>{
  const seed='p-sync036-recovery-seed',fresh='p-sync036-recovery-fresh';
  await evaluate(id=>fixture.start('seed',id),seed);await wait(1);pending[0].release();
  assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
  await page.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),seed,{timeout:15000});
  await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
  const other=await context.newPage();let recovered=null;
  try {
   await other.goto(origin,{waitUntil:'domcontentloaded'});await other.waitForFunction(()=>!!globalThis.fixture);
   await other.evaluate(()=>fixture.relock());await other.evaluate(()=>fixture.mount());
   await other.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
   await other.waitForFunction(id=>fixture.patientIds().includes(id),seed);
   await evaluate(()=>{globalThis.md166PauseBroadcast=true;});
   await other.evaluate(id=>fixture.start('fresh',id),fresh);await wait(2);pending[1].release();
   assert.deepEqual(await other.evaluate(()=>fixture.result('fresh')),counts);
   await other.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),fresh,{timeout:15000});
   await other.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
   await page.waitForFunction(()=>globalThis.md166HeldBroadcasts>0);
   assert.equal(await evaluate(id=>fixture.patientIds().includes(id),fresh),false,'positive control: stale provider');
   await context.setOffline(true);
   assert.equal(await evaluate(()=>navigator.onLine),false,'actual browser offline');
   const beforeAbort=await evaluate(()=>globalThis.md167SnapshotAborts);
   const local=await evaluate(()=>fixture.createLocalPatient());
   await page.waitForFunction(id=>fixture.patientIds().includes(id),local.id);
   const before=(await evaluate(()=>fixture.queueRows())).find(row=>row.id==='patient:'+local.id);
   assert.ok(before&&before.payload.fullName===local.fullName&&before.revision,'positive control: actual durable encrypted outbox row');
   await page.waitForFunction(n=>globalThis.md167SnapshotAborts>n,beforeAbort,{timeout:15000});
   await page.waitForFunction(()=>fixture.snapshotAlert()?.startsWith('تعارض نسخه محلی'),undefined,{timeout:15000});
   const disk=await other.evaluate(()=>fixture.readSnapshot());
   assert.ok(disk.patients.some(p=>p.id===fresh)&&disk.patients.some(p=>p.id===seed),'newer durable snapshot preserved');
   assert.equal(disk.patients.some(p=>p.id===local.id),false,'positive control: local patient absent from primary snapshot');
   // Close the provider before reconnecting; no actual server can acknowledge the queue.
   await other.close();
   if(mode==='close-reopen') {await page.close();await context.setOffline(false);recovered=await context.newPage();await recovered.goto(origin,{waitUntil:'domcontentloaded'});}
   else {await evaluate(()=>fixture.unmount());await context.setOffline(false);await page.reload({waitUntil:'domcontentloaded'});recovered=page;}
   await recovered.waitForFunction(()=>!!globalThis.fixture);
   await context.setOffline(true);
   assert.equal(await recovered.evaluate(()=>navigator.onLine),false,'recovery runs without server');
   await recovered.evaluate(()=>fixture.relock());await recovered.evaluate(()=>fixture.mount());
   await recovered.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
   await recovered.waitForFunction(ids=>ids.every(id=>fixture.patientIds().includes(id)),[seed,fresh]);
   const after=(await recovered.evaluate(()=>fixture.queueRows())).find(row=>row.id==='patient:'+local.id);
   assert.deepEqual(after,before,'queued clinical data and exact queue generation must survive recovery');
   const visible=await recovered.waitForFunction(id=>fixture.patientIds().includes(id),local.id,{timeout:5000}).then(()=>true,err=>{if(err.name!=='TimeoutError')throw err;return false;});
   assert.equal(visible,true,'MD_EXPECTED_SYNC036_QUEUED_PATIENT_NOT_REHYDRATED');
   assert.equal(await recovered.evaluate(id=>fixture.patientName(id),local.id),local.fullName);
  }finally{await recovered?.close().catch(()=>{});await other.close().catch(()=>{});await context.setOffline(false);}
 },{disablePeriodicPoll:true}));
}

// SYNC-037: this scenario exercises cached server dossiers, not a claim of lost server data.
test('MD-SYNC-037-R overlapping provider saves preserve latest captured snapshot',{timeout:90000},()=>fixture(async({page,evaluate,wait,pending})=>{
 const seed='p-sync037-seed',a='p-sync037-first',b='p-sync037-second';
 await evaluate(id=>fixture.start('seed',id),seed);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),seed,{timeout:15000});
 await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
 const commits=await evaluate(()=>globalThis.md167Commits),aborts=await evaluate(()=>globalThis.md167SnapshotAborts);
 await evaluate(()=>{
   const origEncrypt=SubtleCrypto.prototype.encrypt,origSet=window.setTimeout;
   let releaseFirst,releaseLater;
   const first=new Promise(r=>{releaseFirst=r;}),later=new Promise(r=>{releaseLater=r;});
   const state=globalThis.md169Overlap={entered:0,timers:0,releaseFirst,releaseLater,restore:()=>{
     SubtleCrypto.prototype.encrypt=origEncrypt;window.setTimeout=origSet;releaseFirst();releaseLater();
   }};
   SubtleCrypto.prototype.encrypt=async function(...args){
     const aad=args[0]?.additionalData;
     let recordKey;try{if(aad)recordKey=JSON.parse(new TextDecoder().decode(aad)).at(-1);}catch{/* unrelated crypto */}
     if(recordKey==='snapshot_v3'){
       state.entered++;
       await (state.entered===1?first:later);
     }
     return origEncrypt.apply(this,args);
   };
   window.setTimeout=function(fn,delay,...args){
     if(delay===400&&typeof fn==='function')return origSet.call(window,(...inner)=>{state.timers++;return fn(...inner);},delay,...args);
     return origSet.call(window,fn,delay,...args);
   };
 });
 try{
   await evaluate(id=>fixture.start('a',id),a);await wait(2);pending[1].release();assert.deepEqual(await evaluate(()=>fixture.result('a')),counts);
   await page.waitForFunction(()=>globalThis.md169Overlap.entered===1,undefined,{timeout:15000});
   const firstTimers=await evaluate(()=>globalThis.md169Overlap.timers);
   await evaluate(id=>fixture.start('b',id),b);await wait(3);pending[2].release();assert.deepEqual(await evaluate(()=>fixture.result('b')),counts);
   await page.waitForFunction(ids=>ids.every(id=>fixture.patientIds().includes(id)),[a,b]);
   // Allow either the existing overlapping implementation or a future serialized writer.
   await page.waitForFunction(n=>globalThis.md169Overlap.timers>n,firstTimers,{timeout:15000});
   await evaluate(()=>globalThis.md169Overlap.releaseFirst());
   await page.waitForFunction(n=>globalThis.md167Commits>n,commits,{timeout:15000});
   const intermediate=await evaluate(()=>fixture.readSnapshot());
   assert.ok(intermediate.patients.some(p=>p.id===a),'first actual snapshot committed');
   await evaluate(()=>globalThis.md169Overlap.releaseLater());
   await page.waitForFunction(async ({id,aborts})=>globalThis.md167SnapshotAborts>aborts||(await fixture.readSnapshot())?.patients.some(p=>p.id===id),{id:b,aborts},{timeout:15000});
   const disk=await evaluate(()=>fixture.readSnapshot());
   assert.ok(disk.patients.some(p=>p.id===seed)&&disk.patients.some(p=>p.id===a));
   assert.ok(disk.patients.some(p=>p.id===b),'MD_EXPECTED_SYNC037_OVERLAPPING_SAVE_NOT_DURABLE');
 }finally{await evaluate(()=>globalThis.md169Overlap.restore()).catch(()=>{});}
},{disablePeriodicPoll:true}));

// Inactive staff cannot receive a normal cache scope. The second case deliberately
// supplies inactive props to an already-issued vault to test defense in depth,
// not an assertion that production would issue that grant.
for(const mode of ['no-permission','inactive']){
 test(`MD-QA-PERMISSION-173 ${mode} cannot materialize a pending patient`,{timeout:60000},()=>fixture(async({page,context,evaluate,wait,pending})=>{
  const seed='p-perm173-seed',local='p-perm173-pending';
  await evaluate(id=>fixture.start('seed',id),seed);await wait(1);pending[0].release();
  assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
  await page.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),seed,{timeout:15000});
  await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
  await evaluate(()=>fixture.unmount());
  await evaluate(id=>fixture.seedRecoveryPatient(id),local);
  const before=(await evaluate(()=>fixture.queueRows())).find(r=>r.entityId===local);
  assert.ok(before&&before.revision,'positive control: authenticated pending row');
  await context.setOffline(true);
  assert.equal(await evaluate(()=>navigator.onLine),false);
  if(mode==='inactive')await evaluate(()=>fixture.setRecoveryInactive());
  await evaluate(()=>fixture.mount());
  await page.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
  await page.waitForFunction(id=>fixture.patientIds().includes(id),seed,{timeout:15000});
  // A complete hydration is observed before testing absence; allow the 400ms
  // persistence debounce to run without any network acknowledgment.
  await page.waitForTimeout(1000);
  assert.equal(await evaluate(id=>fixture.patientIds().includes(id),local),false,'unauthorized recovery must not enter React state');
  assert.equal((await evaluate(()=>fixture.readSnapshot())).patients.some(p=>p.id===local),false,'unauthorized recovery must not enter durable snapshot');
  assert.deepEqual((await evaluate(()=>fixture.queueRows())).find(r=>r.entityId===local),before,'queue remains intact for authorized review');
 },{disablePeriodicPoll:true,permissionless:mode==='no-permission'}));
}

// Actual IndexedDB: hold a primary snapshot read using an independent crypto gate,
// then prove a dossier is not fetched until local hydration has completed.
test('MD-HYDRATION-174 dossier waits for local snapshot hydration',{timeout:60000},()=>fixture(async({page,evaluate,wait,pending})=>{
 const seed='p-hydration174-seed', next='p-hydration174-next';
 await evaluate(id=>fixture.start('seed',id),seed);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
 await evaluate(()=>{
   fixture.unmount();
   const original=SubtleCrypto.prototype.decrypt;
   let release;const gate=new Promise(r=>{release=r;});
   globalThis.md174Read={entered:0,release:()=>{SubtleCrypto.prototype.decrypt=original;release();}};
   SubtleCrypto.prototype.decrypt=async function(...args){
     let k;try{k=JSON.parse(new TextDecoder().decode(args[0]?.additionalData)).at(-1);}catch{}
     if(k==='snapshot_v3'){globalThis.md174Read.entered++;await gate;}
     return original.apply(this,args);
   };
   fixture.mount();
 });
 try{
  await page.locator('#probe[data-ready="true"]').waitFor({state:'attached'});
  await page.waitForFunction(()=>globalThis.md174Read.entered>0);
  assert.equal(await evaluate(()=>fixture.localStatus()),'loading');
  await evaluate(id=>fixture.start('next',id),next);
  await page.waitForTimeout(200);
  assert.equal(pending.length,1,'no dossier fetch during actual delayed snapshot decryption');
  await evaluate(()=>globalThis.md174Read.release());await wait(2);pending[1].release();
  assert.deepEqual(await evaluate(()=>fixture.result('next')),counts);
  await page.waitForFunction(ids=>ids.every(id=>fixture.patientIds().includes(id)),[seed,next]);
  await page.waitForFunction(async ids=>ids.every(id=>(fixture.patientIds()).includes(id))&&(await fixture.readSnapshot())?.patients.some(p=>p.id===ids[1]),[seed,next],{timeout:15000});
 }finally{await evaluate(()=>globalThis.md174Read.release()).catch(()=>{});}
},{disablePeriodicPoll:true}));

test('MD-HYDRATION-174 corrupt backup does not block valid primary snapshot or overwrite backup',{timeout:60000},()=>fixture(async({page,evaluate,wait,pending})=>{
 const id='p-hydration174-backup';
 await evaluate(id=>fixture.start('seed',id),id);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
 const bad=await evaluate(async()=>{
   fixture.unmount();
   const db=await new Promise((resolve,reject)=>{const q=indexedDB.open(fixture.scope());q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
   const bad={format:'minadental-vault',version:999,fixture:'corrupt-backup'};
   try{await new Promise((resolve,reject)=>{const tx=db.transaction('clinic_kv','readwrite');tx.objectStore('clinic_kv').put(bad,'backups_v3');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});}finally{db.close();}
   return bad;
 });
 await evaluate(()=>fixture.mount());
 await page.waitForFunction(()=>fixture.localStatus()==='ready',undefined,{timeout:15000});
 assert.ok(await evaluate(id=>fixture.patientIds().includes(id),id),'valid primary clinical snapshot recovered');
 await page.waitForTimeout(800);
 const retained=await evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open(fixture.scope());q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction('clinic_kv','readonly');const q=tx.objectStore('clinic_kv').get('backups_v3');tx.oncomplete=()=>resolve(q.result);tx.onabort=()=>reject(tx.error);});}finally{db.close();}
 });
 assert.deepEqual(retained,bad,'unreadable backup retained byte-for-byte logically');
},{disablePeriodicPoll:true}));

// Hold authenticated old snapshot decryption while another tab commits a new generation.
// Initial hydration may re-read before applying, but post-hydration writes still use CAS.
test('MD-HYDRATION-175 startup observes replacement snapshot before applying state',{timeout:90000},()=>fixture(async({page,context,evaluate,wait,pending})=>{
 const seed='p-hydration175-seed',fresh='p-hydration175-fresh';
 await evaluate(id=>fixture.start('seed',id),seed);await wait(1);pending[0].release();
 assert.deepEqual(await evaluate(()=>fixture.result('seed')),counts);
 await page.waitForFunction(async id=>(await fixture.readSnapshot())?.patients.some(p=>p.id===id),seed,{timeout:15000});
 await page.waitForFunction(()=>globalThis.md167Commits>=1,undefined,{timeout:15000});
 const other=await context.newPage();
 try{
  await other.goto(origin,{waitUntil:'domcontentloaded'});await other.waitForFunction(()=>!!globalThis.fixture);
  await other.evaluate(()=>fixture.relock());
  await other.evaluate(()=>{
   const original=SubtleCrypto.prototype.decrypt;
   let release;const gate=new Promise(r=>{release=r;});
   globalThis.md175Hold={entered:0,release:()=>{SubtleCrypto.prototype.decrypt=original;release();}};
   SubtleCrypto.prototype.decrypt=async function(...args){
    const plain=await original.apply(this,args);
    let k;try{k=JSON.parse(new TextDecoder().decode(args[0]?.additionalData)).at(-1);}catch{}
    if(k==='snapshot_v3'&&globalThis.md175Hold.entered===0){globalThis.md175Hold.entered++;await gate;}
    return plain;
   };
   fixture.mount();
  });
  await other.waitForFunction(()=>globalThis.md175Hold.entered===1);
  assert.equal(await other.evaluate(()=>fixture.localStatus()),'loading');
  const commits=await evaluate(()=>globalThis.md167Commits);
  await evaluate(id=>fixture.start('fresh',id),fresh);await wait(2);pending[1].release();
  assert.deepEqual(await evaluate(()=>fixture.result('fresh')),counts);
  await page.waitForFunction(n=>globalThis.md167Commits>n,commits,{timeout:15000});
  assert.ok((await evaluate(()=>fixture.readSnapshot())).patients.some(p=>p.id===fresh));
  await other.evaluate(()=>globalThis.md175Hold.release());
  await other.waitForFunction(()=>fixture.localStatus()==='ready',undefined,{timeout:15000});
  assert.deepEqual((await other.evaluate(()=>fixture.patientIds())).sort(),[seed,fresh].sort());
  assert.deepEqual((await other.evaluate(async()=> (await fixture.readSnapshot()).patients.map(p=>p.id))).sort(),[seed,fresh].sort());
 }finally{await other.evaluate(()=>globalThis.md175Hold?.release()).catch(()=>{});await other.close();}
},{disablePeriodicPoll:true}));

test.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
