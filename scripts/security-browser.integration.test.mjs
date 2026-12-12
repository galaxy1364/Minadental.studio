import test, {before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import path from 'node:path';

assert.ok(process.env.GITHUB_ACTIONS==='true'||process.env.MD_LOCAL_INTEGRATION_TEST==='1','Explicit isolated local or CI test required');
assert.equal(process.env.MINADENTAL_ISOLATED_BROWSER_TEST,'1');
const engine=process.env.MD_BROWSER;
assert.ok(['chromium','webkit'].includes(engine));
let server,browser,origin;
const entry=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {PatientDetailSheet} from './src/components/PatientDetailSheet.tsx';
import {FinancialOperationReviewPanel} from './src/components/FinancialOperationReviewPanel.tsx';
import {FinancialCancellationPanel} from './src/components/FinancialCancellationPanel.tsx';
import {PatientsAndTreatmentsModule} from './src/modules/PatientsAndTreatmentsModule.tsx';
import * as storage from './src/utils/clinicIndexedDb.ts';
import {recoverStandaloneSettlement} from './src/lib/standaloneSettlementRecovery.mjs';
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
// Actual React component and real vault. Only identity and ClinicContext's data/remote-write boundary are fixtures.
const patientA={id:'ui-fixture-a',fullName:'بیمار آزمایشی الف',fileNumber:'101',phone:'',nationalId:'',birthYear:'1370',medicalAlerts:'ندارد',notes:'',createdByUid:actor};
const patientB={...patientA,id:'ui-fixture-b',fullName:'بیمار آزمایشی ب',fileNumber:'102'};
const doctor={id:'synthetic-doctor',name:'پزشک آزمایشی',email:'doctor@fixture.invalid',active:true,role:'doctor',permissions:['treatments_write']};
let canWrite=true, pendingWrite=null, holdWrite=false, writeCalls=[], reminderCalls=0, inventoryCalls=0, markerBeforeWrite=[];
const asyncNoop=async()=>{};
const clinic={
 patients:[patientA,patientB],archivedPatients:[],appointments:[],treatments:[],financials:[],labOrders:[],implants:[],inventory:[],messages:[],notifications:[],customReminders:[],staff:[doctor],activeStaff:doctor,labs:[],
 totalCloudPatients:2,loadingMorePatients:false,treatmentsHasMore:false,loadingMoreTreatments:false,loadMorePatientsCloud:asyncNoop,searchPatientsCloud:asyncNoop,loadMoreTreatmentsCloud:asyncNoop,searchTreatmentsCloud:asyncNoop,restoreArchivedPatient:asyncNoop,upsertAppointment:asyncNoop,getPatientDebtInfo:()=>({totalDebt:0,totalCost:0,totalPaid:0}),
 services:[{id:'synthetic-service',title:'خدمت آزمایشی',price:100000,defaultLabCost:0,category:'ترمیم'}],
 clinicName:'کلینیک آزمایشی',reminderPrefs:{},canEditLockedPrices:true,isAdminUser:true,defaultDoctorIdForStaff:doctor.id,defaultDoctorNameForStaff:doctor.name,strictAdminOnlyEdit:false,firebaseUser:null,isDoctorLockedAccount:false,
 hasPermission:permission=>permission!=='treatments_write'||canWrite,
 hydratePatientDossier:async()=>({attachmentsCount:0,consentsCount:0}),
 upsertTreatment:async(payload)=>{
  writeCalls.push(payload);
  const records=await storage.listTreatmentCheckpoints();markerBeforeWrite.push(records.some(d=>d.phase==='submission_started'&&d.fields.patientId===payload.patientId&&d.fields.notes===payload.notes));
  if(holdWrite)await new Promise(resolve=>{pendingWrite=resolve;});
  return {...payload,id:'synthetic-treatment-result'};
 },
 consumeInventoryForTreatment:async()=>{inventoryCalls++;},upsertCustomReminder:async()=>{reminderCalls++;},
 deleteTreatment:asyncNoop,upsertFinancial:asyncNoop,deleteFinancial:asyncNoop,upsertLabOrder:asyncNoop,deleteLabOrder:asyncNoop,upsertImplant:asyncNoop,deleteImplant:asyncNoop,upsertInventory:asyncNoop,deleteCustomReminder:asyncNoop,toggleCustomReminderDone:asyncNoop,upsertPatient:asyncNoop,deletePatient:asyncNoop,upsertMessage:asyncNoop
};
globalThis.__fixtureClinic=clinic;
let root, visiblePatient=null;
function renderDetail(id='a',permission=true){
 canWrite=permission;visiblePatient=id==='a'?patientA:id==='b'?patientB:null;
 if(!root){const element=document.createElement('main');document.body.appendChild(element);root=createRoot(element);}
 root.render(React.createElement(PatientDetailSheet,{patient:visiblePatient,initialTab:'treatments',onClose:()=>renderDetail(null,canWrite),onEditPatient:()=>{},onNavigate:()=>{}}));
}
function renderStandalone(permission=true){
 canWrite=permission;
 if(!root){const element=document.createElement('main');document.body.appendChild(element);root=createRoot(element);}
 root.render(React.createElement(PatientsAndTreatmentsModule,{mode:'treatments',onBack:()=>{},onNavigate:()=>{}}));
}
let reviewMode='ok', reviewCalls=0, reviewResolve=null;
function renderReview(mode='ok'){
 reviewMode=mode;reviewCalls=0;
 if(!root){const element=document.createElement('main');document.body.appendChild(element);root=createRoot(element);}
 root.render(React.createElement(FinancialOperationReviewPanel,{
  preview:async()=>{if(reviewMode==='unknown')throw Error('unknown');
   return {operationId:'fixture-key',entityId:'fixture-fin',operationKind:reviewMode==='deleted'?'delete':'upsert',reviewed:false,status:'committed',reviewToken:'fixture-token',record:reviewMode==='deleted'?null:{id:'fixture-fin',patientName:'بیمار آزمایشی مالی',title:'سند آزمایشی',amount:750,status:'paid'}};},
  confirm:async()=>{reviewCalls++;if(reviewMode==='stale')throw Error('changed');if(reviewMode==='hold')await new Promise(r=>{reviewResolve=r;});}
 }));
}
let cancelCalls=0, cancelResolve=null;
function renderCancellation(mode='ok'){
 cancelCalls=0;
 if(!root){const element=document.createElement('main');document.body.appendChild(element);root=createRoot(element);}
 root.render(React.createElement(FinancialCancellationPanel,{
  preview:async()=>{if(mode==='unavailable')throw Error('unknown');return {operationId:'fixture-cancel-key',entityId:'fixture-fin'};},
  confirm:async()=>{cancelCalls++;if(mode==='conflict')throw Error('already committed');if(mode==='hold')await new Promise(r=>{cancelResolve=r;});}
 }));
}
let failDraftWrites=false,failSettlementWrites=false;
let recoveryEvents=[],resumeAsk=null;
async function runSettlementRecovery(mode='ok'){
 recoveryEvents=[];
 const guard=storage.captureClinicVaultGuard(scope);
 return recoverStandaloneSettlement({isCurrent:guard,readPending:storage.readPendingFinancialIntent,close:storage.closeFinancialIntent,
  review:async(sourceId,key,token)=>{
   recoveryEvents.push(token?'confirm':'preview');
   if(token&&mode==='lost')throw Error('fixture response lost');
   const date='1405-09-18',amount=120,paymentId='settlement-'+'a'.repeat(64),patientId='synthetic-patient';
   return {status:'committed',reviewed:!!token,operationId:key,sourceId,reviewToken:'b'.repeat(64),
    source:{id:sourceId,patientId,patientName:'Synthetic',kind:'installment',status:'paid',installmentPaidCount:1,installmentTotalCount:1,amount,dueDateKey:date},
    payment:{id:paymentId,patientId,kind:'payment',status:'paid',amount,paymentMethod:'card',issueDateKey:date,dueDateKey:date},
    receipt:{operationId:key,sourceId,paymentId,amount,settledDateKey:date,committedAt:'2026-12-11T00:00:00Z'}};
  },ask:async(shown)=>{recoveryEvents.push('ask');if(shown.amount!==120)throw Error('unexpected preview');
    if(mode==='hold')await new Promise(r=>{resumeAsk=r;});return mode!=='cancel';}
 });
}
const originalPut=IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put=function(...args){
 if(failDraftWrites&&this.name==='encrypted_treatment_drafts_v1'){this.transaction.abort();return;}
 if(failSettlementWrites&&this.name==='encrypted_financial_intent_v1'){this.transaction.abort();return;}
 return originalPut.apply(this,args);
};
globalThis.fixture={storage,unlock,setActor,scope,scopeFor,actor,other,fields,mutation,rawRows,tamper,renderDetail,renderStandalone,renderReview,renderCancellation,runSettlementRecovery,recoveryEvents:()=>recoveryEvents.slice(),askWaiting:()=>!!resumeAsk,resumeAsk:()=>{resumeAsk?.();resumeAsk=null;},failSettlementWrites:v=>{failSettlementWrites=v;},cancelCalls:()=>cancelCalls,finishCancellation:()=>{cancelResolve?.();cancelResolve=null;},reviewCalls:()=>reviewCalls,finishReview:()=>{reviewResolve?.();reviewResolve=null;},
 seedIdentityCollision:()=>{
  patientA.phone='09120000000';patientB.phone=patientA.phone;patientB.fullName=patientA.fullName;
  const row={doctorId:doctor.id,doctorName:doctor.name,patientName:patientA.fullName,patientPhone:patientA.phone,serviceId:'synthetic-service',dateKey:'1405/09/18',toothPalmer:'UR 6',basePrice:100000,finalPrice:100000,paidAmount:0,labCost:0,discount:0,status:'completed',priceLocked:true,notes:''};
  clinic.treatments=[{...row,id:'identity-a',patientId:patientA.id,title:'fixture own treatment A'},{...row,id:'identity-b',patientId:patientB.id,title:'fixture foreign treatment B'},{...row,id:'identity-legacy',patientId:'',title:'fixture unlinked legacy treatment'}];
 },
 failWrites:v=>{failDraftWrites=v;},holdWrite:v=>{holdWrite=v;},finishWrite:()=>{pendingWrite?.();pendingWrite=null;},
 writeState:()=>({calls:writeCalls,markerBeforeWrite,reminderCalls,inventoryCalls,pending:!!pendingWrite})};
`;
before(async()=>{
 const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',plugins:[{name:'fixture-identity-only',setup(build){
  // Replace only the identity source in this disposable test bundle. No production auth bypass.
  build.onResolve({filter:/^(\.\.\/firebase|fixture-identity)$/},args=>({path:'actor',namespace:'fixture-identity'}));
  build.onLoad({filter:/.*/,namespace:'fixture-identity'},()=>({contents:"let actor=null;export const setActor=x=>{actor=x};export const getCurrentClinicActorUid=()=>actor;export const getFirebaseIdToken=async()=>null;",loader:'js'}));
  build.onResolve({filter:/^\.\.\/context\/ClinicContext$/},()=>({path:'clinic',namespace:'fixture-clinic'}));
  build.onLoad({filter:/.*/,namespace:'fixture-clinic'},()=>({contents:'export const useClinic=()=>globalThis.__fixtureClinic;',loader:'js'}));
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

async function inlineForm(page,permission=true){
  await page.evaluate(async p=>{await fixture.unlock();fixture.renderDetail('a',p);},permission);
  const add=page.getByRole('button',{name:'درمان جدید',exact:true});
  await add.waitFor({state:'visible'});
  return add;
}
const noteInput=page=>page.getByPlaceholder('یادداشت درمان...');
const saveButton=page=>page.getByRole('button',{name:'ذخیره درمان',exact:true});
const storedStatus=page=>page.getByText('پیش‌نویس رمزگذاری‌شده در دستگاه محفوظ است.',{exact:true});
async function openInline(page){
  const add=await inlineForm(page);await add.click();await noteInput(page).waitFor({state:'visible'});return add;
}
async function uiIsolated(run){
 return isolated(async(page,context)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await run(page,context);assert.deepEqual(errors,[],'No uncaught React/browser errors');
 });
}
test('actual PatientDetailSheet edit and normal close persist draft, including patient-null rerender',{timeout:60000},async()=>uiIsolated(async page=>{
 await openInline(page);await noteInput(page).fill('آخرین یادداشت آزمایشی');
 await storedStatus(page).waitFor({state:'visible'});
 await page.getByRole('button',{name:'بستن',exact:true}).click();
 await page.getByRole('dialog',{name:'بیمار آزمایشی الف',exact:true}).waitFor({state:'hidden'});
 const result=await page.evaluate(async()=>({drafts:await fixture.storage.listTreatmentCheckpoints(),writes:fixture.writeState()}));
 assert.equal(result.drafts.length,1);assert.equal(result.drafts[0].fields.patientId,'ui-fixture-a');assert.equal(result.drafts[0].fields.notes,'آخرین یادداشت آزمایشی');assert.equal(result.drafts[0].phase,'editing');assert.equal(result.writes.calls.length,0);
 await page.evaluate(()=>fixture.renderDetail('b'));
 await page.getByRole('dialog',{name:'بیمار آزمایشی ب',exact:true}).waitFor({state:'visible'});
}));
test('actual inline form refuses close on failed IndexedDB commit then permits retry',{timeout:60000},async()=>uiIsolated(async page=>{
 const add=await openInline(page);await noteInput(page).fill('checkpoint retry');await storedStatus(page).waitFor({state:'visible'});
 await page.evaluate(()=>fixture.failWrites(true));await add.click();
 await page.getByText('پیش‌نویس ذخیره نشد؛ فرم را باز نگه دارید و دوباره تلاش کنید.',{exact:true}).waitFor({state:'visible'});
 assert.equal(await noteInput(page).inputValue(),'checkpoint retry');assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
 await page.evaluate(()=>fixture.failWrites(false));await add.click();await noteInput(page).waitFor({state:'hidden'});
 const drafts=await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints());assert.equal(drafts[0].fields.notes,'checkpoint retry');
}));
test('actual inline form blocks clinical callback on failed pre-submit checkpoint and permits safe retry',{timeout:60000},async()=>uiIsolated(async page=>{
 await openInline(page);await noteInput(page).fill('submit retry');await storedStatus(page).waitFor({state:'visible'});
 await page.evaluate(()=>fixture.failWrites(true));await saveButton(page).click();
 await page.getByText('ثبت امن پیش‌نویس تأیید نشد؛ درمان ارسال نشد. دوباره تلاش کنید.',{exact:true}).waitFor({state:'visible'});
 assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
 await page.evaluate(()=>{fixture.failWrites(false);fixture.holdWrite(true);});await saveButton(page).click();
 await page.waitForFunction(()=>fixture.writeState().pending);
 assert.equal(await saveButton(page).isDisabled(),true);
 await page.getByRole('button',{name:'بستن',exact:true}).click();
 assert.equal(await noteInput(page).isVisible(),true);
 const during=await page.evaluate(()=>fixture.writeState());assert.equal(during.calls.length,1);assert.deepEqual(during.markerBeforeWrite,[true]);
 await page.evaluate(()=>fixture.finishWrite());
 await page.getByRole('button',{name:'بستن و بررسی وضعیت ثبت',exact:true}).waitFor({state:'visible'});
 await page.getByRole('button',{name:'بستن و بررسی وضعیت ثبت',exact:true}).click();
 await noteInput(page).waitFor({state:'hidden'});
 assert.equal((await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()))[0].phase,'submission_started');
}));
test('actual patient change preserves committed old draft without attributing it to new patient',{timeout:60000},async()=>uiIsolated(async page=>{
 await openInline(page);await noteInput(page).fill('patient-a-only');await storedStatus(page).waitFor({state:'visible'});
 await page.evaluate(()=>fixture.renderDetail('b'));
 await page.getByRole('dialog',{name:'بیمار آزمایشی ب',exact:true}).waitFor({state:'visible'});
 await noteInput(page).waitFor({state:'hidden'});
 await page.getByRole('button',{name:'درمان جدید',exact:true}).click();await noteInput(page).fill('patient-b-only');await storedStatus(page).waitFor({state:'visible'});
 const drafts=await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints());
 assert.deepEqual(drafts.map(d=>[d.fields.patientId,d.fields.notes]).sort(),[['ui-fixture-a','patient-a-only'],['ui-fixture-b','patient-b-only']]);
 assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
}));
test('actual patient-detail treatment entry cannot open without treatment write permission',{timeout:60000},async()=>uiIsolated(async page=>{
 const add=await inlineForm(page,false);assert.equal(await add.isDisabled(),true);
 assert.equal(await noteInput(page).count(),0);
 assert.deepEqual(await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()),[]);
 assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
}));

async function standalone(page,permission=true,handoff=null){
 await page.evaluate(async({permission,handoff})=>{await fixture.unlock();if(handoff)sessionStorage.setItem('minadental_focus_patient_treatment',JSON.stringify(handoff));fixture.renderStandalone(permission);},{permission,handoff});
 await page.getByRole('button',{name:'جستجو',exact:true}).waitFor({state:'visible'});
 // The search field is collapsed by default; readiness must not require opening it.
}
const standaloneDialog=page=>page.getByRole('dialog',{name:'درمان جدید',exact:true});
const standaloneTitle=page=>standaloneDialog(page).getByPlaceholder('نام خدمت...');
const standaloneSave=page=>standaloneDialog(page).getByRole('button',{name:'ذخیره درمان',exact:true});
async function openStandalone(page){await standalone(page);await page.getByRole('button',{name:'درمان جدید',exact:true}).click();await standaloneTitle(page).waitFor({state:'visible'});}
test('actual standalone treatment form checkpoints latest title on close',{timeout:60000},async()=>uiIsolated(async page=>{
 await openStandalone(page);await standaloneTitle(page).fill('standalone checkpoint');
 await storedStatus(page).waitFor({state:'visible'});
 await standaloneDialog(page).getByRole('button',{name:'بستن',exact:true}).click();await standaloneDialog(page).waitFor({state:'hidden'});
 const drafts=await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints());assert.equal(drafts.length,1);assert.equal(drafts[0].fields.source,'standalone');assert.equal(drafts[0].fields.patientId,'ui-fixture-a');assert.equal(drafts[0].fields.title,'standalone checkpoint');assert.equal(drafts[0].phase,'editing');assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
}));
test('actual standalone close failure retains form and permits retry',{timeout:60000},async()=>uiIsolated(async page=>{
 await openStandalone(page);await standaloneTitle(page).fill('standalone close retry');await storedStatus(page).waitFor({state:'visible'});
 await page.evaluate(()=>fixture.failWrites(true));await standaloneDialog(page).getByRole('button',{name:'بستن',exact:true}).click();
 await page.getByText('پیش‌نویس ذخیره نشد یا تغییر کرد؛ فرم را باز نگه دارید و دوباره تلاش کنید.',{exact:true}).waitFor({state:'visible'});
 assert.equal(await standaloneTitle(page).inputValue(),'standalone close retry');
 await page.evaluate(()=>fixture.failWrites(false));await standaloneDialog(page).getByRole('button',{name:'بستن',exact:true}).click();await standaloneDialog(page).waitFor({state:'hidden'});
 assert.equal((await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()))[0].fields.title,'standalone close retry');
}));
test('actual standalone submit checkpoint failure and safe retry; busy close denied',{timeout:60000},async()=>uiIsolated(async page=>{
 await openStandalone(page);await standaloneTitle(page).fill('standalone submit retry');await storedStatus(page).waitFor({state:'visible'});
 await page.evaluate(()=>fixture.failWrites(true));await standaloneSave(page).click();
 await page.getByText('ارسال درمان متوقف شد؛ ثبت امن پیش‌نویس تأیید نشد. می‌توانید دوباره تلاش کنید.',{exact:true}).waitFor({state:'visible'});
 assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
 await page.evaluate(()=>{fixture.failWrites(false);fixture.holdWrite(true);});await standaloneSave(page).click();
 await page.waitForFunction(()=>fixture.writeState().pending);assert.equal(await standaloneSave(page).isDisabled(),true);
 await standaloneDialog(page).getByRole('button',{name:'بستن',exact:true}).click();assert.equal(await standaloneTitle(page).isVisible(),true);
 const during=await page.evaluate(()=>fixture.writeState());assert.equal(during.calls.length,1);assert.deepEqual(during.markerBeforeWrite,[true]);
 await page.evaluate(()=>fixture.finishWrite());await standaloneDialog(page).waitFor({state:'hidden'});
 assert.equal((await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()))[0].phase,'submission_started');
}));
test('actual standalone appointment handoff rejects a mismatched patient id even with a matching name',{timeout:60000},async()=>uiIsolated(async page=>{
 await standalone(page,true,{patientId:'not-present',patientName:'بیمار آزمایشی الف',reason:'invalid handoff'});
 await page.getByText('بیمار درخواست نوبت‌دهی با شناسه معتبر پیدا نشد؛ پرونده را انتخاب کنید.',{exact:true}).waitFor({state:'visible'});
 assert.equal(await standaloneDialog(page).count(),0);assert.deepEqual(await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints()),[]);
}));
test('actual standalone valid patient handoff starts a fresh draft for exact id',{timeout:60000},async()=>uiIsolated(async page=>{
 await standalone(page,true,{patientId:'ui-fixture-b',patientName:'بیمار آزمایشی الف',reason:'valid exact identity',toothPalmer:'UL 6'});
 await standaloneTitle(page).waitFor({state:'visible'});assert.equal(await standaloneTitle(page).inputValue(),'valid exact identity');await storedStatus(page).waitFor({state:'visible'});
 const drafts=await page.evaluate(()=>fixture.storage.listTreatmentCheckpoints());assert.equal(drafts.length,1);assert.equal(drafts[0].fields.patientId,'ui-fixture-b');assert.equal(drafts[0].fields.tooth,'UL 6');assert.equal(drafts[0].fields.notes,'');assert.equal(drafts[0].fields.linkedAppointmentId,null);
}));

test('actual patient dossier excludes same-name/shared-phone foreign and unlinked treatments',{timeout:60000},async()=>uiIsolated(async page=>{
 await page.evaluate(async()=>{await fixture.unlock();fixture.seedIdentityCollision();fixture.renderDetail('a');});
 const dialog=page.getByRole('dialog',{name:'بیمار آزمایشی الف',exact:true});
 await dialog.getByText('fixture own treatment A',{exact:true}).waitFor({state:'visible'});
 assert.equal(await dialog.getByText('fixture foreign treatment B',{exact:true}).count(),0);
 assert.equal(await dialog.getByText('fixture unlinked legacy treatment',{exact:true}).count(),0);
 await dialog.getByText('سوابق بدون شناسه معتبر از این پرونده جدا شده‌اند.',{exact:false}).waitFor({state:'visible'});
 assert.equal((await page.evaluate(()=>fixture.writeState())).calls.length,0);
}));

test('financial intent is encrypted and survives reload; exact close required',{timeout:60000},async()=>isolated(async page=>{
 const initial=await page.evaluate(async()=>{
  const f=fixture;await f.unlock();const intent=await f.storage.beginFinancialIntent('synthetic-finance-entity');
  const raw=JSON.stringify(await f.rawRows(f.scope,'encrypted_financial_intent_v1'));
  return {intent,raw};
 });
 assert.ok(!initial.raw.includes('synthetic-finance-entity'));assert.ok(!initial.raw.includes(initial.intent.operationId));
 await page.reload();await page.waitForFunction(()=>!!fixture);
 await assert.rejects(page.evaluate(()=>fixture.storage.readPendingFinancialIntent()));
 await page.evaluate(()=>fixture.unlock());
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),initial.intent);
 await assert.rejects(page.evaluate(()=>fixture.storage.beginFinancialIntent('another-finance-entity')));
 await assert.rejects(page.evaluate(()=>fixture.storage.closeFinancialIntent(crypto.randomUUID())));
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),initial.intent);
 await page.evaluate(id=>fixture.storage.closeFinancialIntent(id),initial.intent.operationId);
 assert.equal(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),null);
}));
test('two real tabs cannot both reserve a financial intent in the same scope',{timeout:60000},async()=>isolated(async(page,context)=>{
 await page.evaluate(()=>fixture.unlock());
 const second=await context.newPage();await second.goto(origin);await second.waitForFunction(()=>!!fixture);await second.evaluate(()=>fixture.unlock());
 const results=await Promise.allSettled([page.evaluate(()=>fixture.storage.beginFinancialIntent('tab-one')),second.evaluate(()=>fixture.storage.beginFinancialIntent('tab-two'))]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.filter(x=>x.status==='rejected').length,1);
 const pending=results.find(x=>x.status==='fulfilled').value;
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),pending);
 assert.deepEqual(await second.evaluate(()=>fixture.storage.readPendingFinancialIntent()),pending);
 await second.evaluate(()=>fixture.unlock(fixture.other));
 assert.equal(await second.evaluate(()=>fixture.storage.readPendingFinancialIntent()),null);
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),pending);
}));

test('actual finance review panel requires explicit confirmation and suppresses repeated clicks while busy',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(()=>fixture.renderReview('hold'));
 await page.getByRole('button',{name:'بررسی عملیات مالی معلق'}).click();
 const confirm=page.getByRole('button',{name:'ثبت بازبینی و رفع قفل این عملیات'});
 await confirm.waitFor();assert.equal(await confirm.isDisabled(),true);
 await page.getByRole('checkbox').check();await confirm.click();
 assert.equal(await confirm.isDisabled(),true);assert.equal(await page.evaluate(()=>fixture.reviewCalls()),1);
 await page.evaluate(()=>fixture.finishReview());
 await page.getByRole('status').filter({hasText:'هیچ پرداخت جدیدی انجام نشد'}).waitFor();
 assert.equal(await confirm.count(),0);assert.equal(await page.evaluate(()=>fixture.reviewCalls()),1);
}));
test('actual finance review panel holds unknown and stale outcomes; no success or stale confirmation',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(()=>fixture.renderReview('unknown'));
 await page.getByRole('button',{name:'بررسی عملیات مالی معلق'}).click();
 await page.getByRole('status').filter({hasText:'وضعیت عملیات قابل تأیید نیست'}).waitFor();
 assert.equal(await page.getByRole('checkbox').count(),0);
 await page.evaluate(()=>fixture.renderReview('stale'));
 await page.getByRole('button',{name:'بررسی عملیات مالی معلق'}).click();
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'ثبت بازبینی و رفع قفل این عملیات'}).click();
 await page.getByRole('status').filter({hasText:'بازبینی تکمیل نشد'}).waitFor();
 assert.equal(await page.getByRole('checkbox').count(),0);
 assert.equal(await page.evaluate(()=>fixture.reviewCalls()),1);
}));

test('actual cancellation panel requires explicit acknowledgement and waits for server barrier',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(()=>fixture.renderCancellation('hold'));
 await page.getByRole('button',{name:'بررسی امکان مسدودسازی درخواست معلق'}).click();
 const confirm=page.getByRole('button',{name:'تأیید مسدودسازی همین شناسه'});
 await confirm.waitFor();assert.equal(await confirm.isDisabled(),true);
 await page.getByRole('checkbox').check();await confirm.click();
 assert.equal(await confirm.isDisabled(),true);assert.equal(await page.evaluate(()=>fixture.cancelCalls()),1);
 await page.evaluate(()=>fixture.finishCancellation());
 await page.getByRole('status').filter({hasText:'مسدودسازی شناسه تأیید شد'}).waitFor();
 assert.equal(await confirm.count(),0);assert.equal(await page.evaluate(()=>fixture.cancelCalls()),1);
}));
test('actual cancellation panel does not imply success on unavailable or committed conflict',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(()=>fixture.renderCancellation('unavailable'));
 await page.getByRole('button',{name:'بررسی امکان مسدودسازی درخواست معلق'}).click();
 await page.getByRole('status').filter({hasText:'مسدودسازی در دسترس نیست'}).waitFor();
 assert.equal(await page.getByRole('checkbox').count(),0);
 await page.evaluate(()=>fixture.renderCancellation('conflict'));
 await page.getByRole('button',{name:'بررسی امکان مسدودسازی درخواست معلق'}).click();
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'تأیید مسدودسازی همین شناسه'}).click();
 await page.getByRole('status').filter({hasText:'مسدودسازی تأیید نشد'}).waitFor();
 assert.equal(await page.getByRole('checkbox').count(),0);
 assert.equal(await page.evaluate(()=>fixture.cancelCalls()),1);
}));

test('actual review panel displays historical deletion without a second destructive action',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(()=>fixture.renderReview('deleted'));
 await page.getByRole('button',{name:'بررسی عملیات مالی معلق'}).click();
 await page.getByText('رسید حذف قبلی یافت شد',{exact:false}).waitFor();
 const confirm=page.getByRole('button',{name:'ثبت بازبینی و رفع قفل این عملیات'});
 assert.equal(await confirm.isDisabled(),true);
 await page.getByRole('checkbox').check();await confirm.click();
 await page.getByRole('status').filter({hasText:'هیچ پرداخت جدیدی انجام نشد'}).waitFor();
 assert.equal(await page.evaluate(()=>fixture.reviewCalls()),1);
}));
test('encrypted deletion intent retains exact kind and key across reload',{timeout:60000},async()=>isolated(async page=>{
 await page.evaluate(()=>fixture.unlock());
 const intent=await page.evaluate(()=>fixture.storage.beginFinancialIntent('fixture-delete','delete'));
 assert.equal(intent.operationKind,'delete');
 await page.reload();await page.waitForFunction(()=>!!fixture);await page.evaluate(()=>fixture.unlock());
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),intent);
 await assert.rejects(page.evaluate(()=>fixture.storage.beginFinancialIntent('fixture-new','upsert')));
 await page.evaluate(id=>fixture.storage.closeFinancialIntent(id),intent.operationId);
 assert.equal(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),null);
}));

// C05: production recovery helper + actual encrypted IndexedDB; synthetic server review boundary.
test('MD-TST-017B-C05-001 settlement recovery survives reload and closes exact encrypted marker',{timeout:60000},async()=>isolated(async page=>{
 const marker=await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.beginFinancialIntent('fixture-settlement','installment-settlement');});
 const raw=await page.evaluate(async()=>JSON.stringify(await fixture.rawRows(fixture.scope,'encrypted_financial_intent_v1')));
 assert.ok(!raw.includes(marker.operationId));assert.ok(!raw.includes(marker.entityId));
 await page.reload();await page.waitForFunction(()=>!!fixture);await page.evaluate(()=>fixture.unlock());
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),marker);
 assert.deepEqual(await page.evaluate(()=>fixture.runSettlementRecovery()),{status:'reviewed'});
 assert.deepEqual(await page.evaluate(()=>fixture.recoveryEvents()),['preview','ask','confirm']);
 assert.equal(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),null);
}));
test('MD-TST-017B-C05-002 cancelled review and lost simulated confirm response retain marker across reload',{timeout:60000},async()=>isolated(async page=>{
 const marker=await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.beginFinancialIntent('fixture-lost','installment-settlement');});
 assert.deepEqual(await page.evaluate(()=>fixture.runSettlementRecovery('cancel')),{status:'cancelled'});
 assert.deepEqual(await page.evaluate(()=>fixture.recoveryEvents()),['preview','ask']);
 await assert.rejects(page.evaluate(()=>fixture.runSettlementRecovery('lost')),/fixture response lost/);
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),marker);
 await page.reload();await page.waitForFunction(()=>!!fixture);await page.evaluate(()=>fixture.unlock());
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),marker);
 assert.deepEqual(await page.evaluate(()=>fixture.runSettlementRecovery()),{status:'reviewed'});
}));
test('MD-TST-017B-C05-003 two real tabs cannot clear replacement marker after old review',{timeout:60000},async()=>isolated(async(page,context)=>{
 await page.evaluate(async()=>{await fixture.unlock();await fixture.storage.beginFinancialIntent('fixture-old','installment-settlement');});
 const first=page.evaluate(()=>fixture.runSettlementRecovery('hold')).then(v=>({ok:true,v}),e=>({ok:false,message:String(e)}));
 await page.waitForFunction(()=>fixture.askWaiting());
 const second=await context.newPage();await second.goto(origin);await second.waitForFunction(()=>!!fixture);await second.evaluate(()=>fixture.unlock());
 assert.deepEqual(await second.evaluate(()=>fixture.runSettlementRecovery()),{status:'reviewed'});
 const replacement=await second.evaluate(()=>fixture.storage.beginFinancialIntent('fixture-replacement','installment-settlement'));
 await page.evaluate(()=>fixture.resumeAsk());
 const outcome=await first;assert.equal(outcome.ok,false);assert.match(outcome.message,/SETTLEMENT_INTENT_UNVERIFIED/);
 assert.deepEqual(await page.evaluate(()=>fixture.recoveryEvents()),['preview','ask']);
 assert.deepEqual(await second.evaluate(()=>fixture.storage.readPendingFinancialIntent()),replacement);
}));
test('MD-TST-017B-C05-004 real IndexedDB transaction abort preserves pending settlement',{timeout:60000},async()=>isolated(async page=>{
 const marker=await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.beginFinancialIntent('fixture-abort','installment-settlement');});
 await page.evaluate(()=>fixture.failSettlementWrites(true));
 try{await assert.rejects(page.evaluate(()=>fixture.runSettlementRecovery()));}
 finally{await page.evaluate(()=>fixture.failSettlementWrites(false));}
 assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),marker);
 assert.deepEqual(await page.evaluate(()=>fixture.runSettlementRecovery()),{status:'reviewed'});
}));
test('MD-TST-017B-C05-005 switching real vault scope while review open preserves original intent',{timeout:60000},async()=>isolated(async page=>{
 const marker=await page.evaluate(async()=>{await fixture.unlock();return fixture.storage.beginFinancialIntent('fixture-session','installment-settlement');});
 const first=page.evaluate(()=>fixture.runSettlementRecovery('hold')).then(v=>({ok:true,v}),e=>({ok:false,message:String(e)}));
 await page.waitForFunction(()=>fixture.askWaiting());
 await page.evaluate(()=>fixture.unlock(fixture.other));await page.evaluate(()=>fixture.resumeAsk());
 const result=await first;assert.equal(result.ok,false);assert.match(result.message,/FINANCIAL_SESSION_CHANGED/);
 assert.equal(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),null);
 await page.evaluate(()=>fixture.unlock());assert.deepEqual(await page.evaluate(()=>fixture.storage.readPendingFinancialIntent()),marker);
}));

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
