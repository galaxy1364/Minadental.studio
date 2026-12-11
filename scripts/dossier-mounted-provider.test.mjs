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
const staff={id:'fixture-mounted-staff',name:'Synthetic staff',email:'fixture@example.invalid',role:'secretary',active:true,permissions:['patients_view']};
const scope=makeClinicCacheScope(actor,staff);
const phrase='synthetic-mounted-vault-only';
let root,ctx,captured,requests=new Map();
function Probe(){const value=useClinic();useLayoutEffect(()=>{ctx=value;});return React.createElement('div',{id:'probe','data-ready':String(value.authReady&&!!value.firebaseUser)},value.patients.map(p=>p.id).join(','));}
async function relock(){storage.activateClinicCacheScope(actor,scope);await storage.unlockClinicVault(scope,phrase,!(await storage.hasClinicVaultHeader(scope)));}
function mount(){root=createRoot(document.getElementById('app'));flushSync(()=>root.render(React.createElement(ClinicProvider,{actorUid:actor,cacheScope:scope,authorizedStaff:staff},React.createElement(Probe))));}
function unmount(){flushSync(()=>root.unmount());ctx=null;}
function start(key,patient,old=false){const fn=old?captured:ctx.hydratePatientDossier;requests.set(key,fn(patient));}
globalThis.fixture={relock,mount,unmount,start,capture:()=>{captured=ctx.hydratePatientDossier;},result:key=>requests.get(key),patientIds:()=>ctx.patients.map(p=>p.id)};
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
const bundled=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"','import.meta.env':'{}'},plugins:[{name:'isolated-identity',setup(b){
  b.onResolve({filter:/^\.\.\/firebase$/},()=>({path:'identity',namespace:'fixture-id'}));
  b.onResolve({filter:/^firebase\/auth$/},args=>args.importer.endsWith('ClinicContext.tsx')?{path:'auth',namespace:'fixture-id'}:undefined);
  b.onLoad({filter:/.*/,namespace:'fixture-id'},args=>({loader:'js',contents:args.path==='identity'?identity:'export const onAuthStateChanged=(auth,cb)=>{cb(auth.currentUser);return()=>{};};'}));
}}]});
const js=bundled.outputFiles[0].text;
const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><div id="app"></div><script src="/fixture.js"></script>');}
  else if(req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(js);}
  else res.writeHead(404).end();
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
const browser=await ({chromium,webkit})[engine].launch({headless:true});
const counts={attachmentsCount:7,consentsCount:3};
const dossier=id=>({patient:{id,fileNumber:id,fullName:'Synthetic patient',phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:'fixture-mounted-actor'},appointments:[],treatments:[],financials:[],labOrders:[],implants:[],messages:[],...counts});
async function fixture(run){
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage(),pending=[],errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin){await route.abort();return;}
   if(url.pathname==='/'||url.pathname==='/fixture.js'){await route.continue();return;}
   const match=/^\/api\/sql\/patients\/([^/]+)\/dossier$/.exec(url.pathname);
   if(match){const id=decodeURIComponent(match[1]);const authorization=route.request().headers().authorization;await new Promise(resolve=>pending.push({id,authorization,release:resolve}));await route.fulfill({status:200,json:dossier(id)});return;}
   // All unrelated requests remain isolated; no production services or real identity.
   await route.fulfill({status:503,json:{error:'fixture unrelated endpoint unavailable'}});
 });
 const wait=async n=>{const deadline=Date.now()+10000;while(pending.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(pending.length,n,'expected actual dossier fetch count');assert.equal(pending[n-1].authorization,'Bearer fixture-only-token');};
 try{
  await page.goto(origin);await page.waitForFunction(()=>!!globalThis.fixture);
  await page.evaluate(async()=>{await fixture.relock();fixture.mount();});
  await page.locator('#probe[data-ready="true"]').waitFor();
  await run({page,pending,wait});
  assert.deepEqual(errors,[],'unexpected browser runtime errors');
 }finally{pending.forEach(x=>x.release());await context.close();}
}
test('MD-TST-017B-C07-C2A-013 response after provider unmount is invalid even with same grant',{timeout:30000},()=>fixture(async({page,pending,wait})=>{
 await page.evaluate(()=>fixture.start('old','p-old'));await wait(1);
 await page.evaluate(()=>fixture.unmount());pending[0].release();
 assert.equal(await page.evaluate(()=>fixture.result('old')),null);
}));
test('MD-TST-017B-C07-C2A-014 retained callback after remount cannot start request',{timeout:30000},()=>fixture(async({page,pending,wait})=>{
 await page.evaluate(()=>{fixture.capture();fixture.unmount();fixture.mount();});
 await page.locator('#probe[data-ready="true"]').waitFor();
 await page.evaluate(()=>fixture.start('stale','p-stale',true));
 // A valid negative control must settle without a request; respond if the old callback did fetch.
 const outcome=await Promise.race([page.evaluate(()=>fixture.result('stale')).then(value=>({value})),(async()=>{const deadline=Date.now()+5000;while(!pending.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));return {network:pending.length};})()]);
 if(outcome.network){await wait(1);pending[0].release();assert.equal(await page.evaluate(()=>fixture.result('stale')),null);}
 else assert.deepEqual(outcome,{value:null});
 assert.equal(pending.length,0,'unmounted callback must not start transport');
}));
test('MD-TST-017B-C07-C2A-015 actual vault ABA rejects delayed response',{timeout:30000},()=>fixture(async({page,pending,wait})=>{
 await page.evaluate(()=>fixture.start('old','p-aba'));await wait(1);
 await page.evaluate(()=>fixture.relock());pending[0].release();
 assert.equal(await page.evaluate(()=>fixture.result('old')),null);
 assert.deepEqual(await page.evaluate(()=>fixture.patientIds()),[]);
}));
test('MD-TST-017B-C07-C2A-016 latest response commits actual provider state',{timeout:30000},()=>fixture(async({page,pending,wait})=>{
 await page.evaluate(()=>fixture.start('old','p-latest'));await wait(1);
 await page.evaluate(()=>fixture.start('new','p-latest'));await wait(2);
 pending[1].release();assert.deepEqual(await page.evaluate(()=>fixture.result('new')),counts);
 await page.waitForFunction(()=>fixture.patientIds().includes('p-latest'));
 pending[0].release();assert.equal(await page.evaluate(()=>fixture.result('old')),null);
 assert.deepEqual(await page.evaluate(()=>fixture.patientIds()),['p-latest']);
}));
test.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
