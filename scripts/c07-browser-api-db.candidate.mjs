import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

export async function runC07Bridge({base,pool,repo,clinic,ctx,adminId,adminEmail,adminPassword}) {
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.MINADENTAL_ISOLATED_DB_TEST,'1');
  assert.equal(process.env.MD_C07_BRIDGE,'1');
  assert.equal(base,'http://127.0.0.1:39147');
  const engine=process.env.MD_BROWSER;
  assert.ok(['chromium','webkit'].includes(engine));
  const sourceId='c07-bridge-source',patientId='c07-bridge-patient';
  const item={id:sourceId,patientId,patientName:'Synthetic C07',kind:'installment',title:'Synthetic bridge',amount:173,dueDateKey:'1405-09-18',status:'pending'};
  await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,'c07-bridge-fixture','Synthetic C07')",[patientId,clinic]);
  await repo.upsertEntitySql({entityType:'financial',record:item,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
  const entry=`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {TwoStepConfirmModal} from './src/components/TwoStepConfirmModal.tsx';
    import * as storage from './src/utils/clinicIndexedDb.ts';
    import {makeClinicCacheScope} from './src/lib/clinicCacheScope.mjs';
    import {runStandaloneSettlement} from './src/lib/standaloneSettlementFlow.mjs';
    import {recoverStandaloneSettlement} from './src/lib/standaloneSettlementRecovery.mjs';
    import {submitStandaloneSettlement,lookupStandaloneSettlement,reviewStandaloneSettlement} from './src/utils/sqlSyncClient.ts';
    import {setIdentity} from 'c07-identity';
    let scope,actor,root=createRoot(document.getElementById('modal')),sequence=0,projections=0,submits=0,reviewPosts=0;
    const phrase='synthetic-C07-vault-only';
    const render=pending=>root.render(React.createElement(TwoStepConfirmModal,{pending,committedNotice:null,onDismissNotice:()=>{}}));
    function ask(title,fields){return new Promise(resolve=>{
      const finish=ok=>{render(null);resolve(ok);};
      render({id:String(++sequence),kind:'update',moduleLabel:'مالی، چک و اقساط',actionTitle:title,summaryText:'Synthetic C07',fields,isAdminUser:true,onConfirmFinal:()=>finish(true),onCancel:()=>finish(false)});
    });}
    async function login(identifier,password,adminId){
      const r=await fetch('/api/auth/staff-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier,password})});
      if(!r.ok)throw Error('C07 fixture login rejected');
      const data=await r.json();if(!data.ok||typeof data.token!=='string'||data.staff?.id!==adminId||data.staff?.role!=='admin')throw Error('C07 fixture identity mismatch');
      actor='staff:'+adminId;setIdentity(actor,data.token);
      scope=makeClinicCacheScope(actor,{id:adminId,role:'admin',active:true,permissions:['patients_view']});
      storage.activateClinicCacheScope(actor,scope);
      await storage.unlockClinicVault(scope,phrase,!(await storage.hasClinicVaultHeader(scope)));
    }
    async function raw(){
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(scope);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      try{return await new Promise((resolve,reject)=>{const t=db.transaction('encrypted_financial_intent_v1','readonly');const q=t.objectStore('encrypted_financial_intent_v1').getAll();t.oncomplete=()=>resolve(q.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}finally{db.close();}
    }
    async function settle(item){
      const isCurrent=storage.captureClinicVaultGuard(scope);
      if(await storage.readPendingFinancialIntent())throw Error('FINANCIAL_INTENT_REVIEW_REQUIRED');
      const confirmed=await ask('ثبت وصول قسط مستقل',[{label:'مبلغ',afterValue:String(item.amount)}]);
      if(!confirmed)return {status:'cancelled'};
      return runStandaloneSettlement({item,flags:{isAdmin:true,online:navigator.onLine,hasImplant:false,confirmed},isCurrent,readPending:storage.readPendingFinancialIntent,reserve:storage.beginFinancialIntent,submit:(id,body)=>{submits++;return submitStandaloneSettlement(id,body,isCurrent);},lookup:(id,key)=>lookupStandaloneSettlement(id,key,isCurrent),close:storage.closeFinancialIntent,onVerified:()=>{projections++;}});
    }
    async function recover(){const isCurrent=storage.captureClinicVaultGuard(scope);return recoverStandaloneSettlement({isCurrent,readPending:storage.readPendingFinancialIntent,close:storage.closeFinancialIntent,review:(id,key,token)=>{if(token!==undefined)reviewPosts++;return reviewStandaloneSettlement(id,key,isCurrent,token);},ask:shown=>ask('تطبیق وصول ثبت‌شده',[{label:'بیمار',afterValue:shown.patientName||shown.patientId},{label:'مبلغ',afterValue:String(shown.amount)}])});}
    globalThis.c07={login,settle,recover,raw,marker:storage.readPendingFinancialIntent,projections:()=>projections,submits:()=>submits,reviewPosts:()=>reviewPosts};
  `;
  const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',plugins:[{name:'c07-fixture-identity',setup(b){
    b.onResolve({filter:/^(\.\.\/firebase|c07-identity)$/},()=>({path:'identity',namespace:'c07-id'}));
    b.onLoad({filter:/.*/,namespace:'c07-id'},()=>({loader:'js',contents:"let a=null,t=null;export const setIdentity=(actor,token)=>{a=actor;t=token};export const getCurrentClinicActorUid=()=>a;export const getFirebaseIdToken=async()=>t;"}));
  }}]});
  const js=bundle.outputFiles[0].text;
  const prefix='/api/sql/financials/installments/'+sourceId;
  const drops=[],calls=[],errors=[];let dropPath=prefix+'/settle-standalone';
  const proxy=createServer(async(req,res)=>{
    try{
      res.setHeader('Cache-Control','no-store');
      if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="modal"></div><script src="/fixture.js"></script>');return;}
      if(req.method==='GET'&&req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(js);return;}
      const u=new URL(req.url,'http://127.0.0.1');
      const allowed=(req.method==='POST'&&u.pathname==='/api/auth/staff-login')||(req.method==='POST'&&[prefix+'/settle-standalone',prefix+'/settlement-review'].includes(u.pathname))||(req.method==='GET'&&[prefix+'/settlement-review',prefix+'/settlement-receipt'].includes(u.pathname));
      if(!allowed){res.writeHead(404).end();return;}
      const chunks=[];for await(const c of req)chunks.push(c);
      const headers={'Content-Type':'application/json'};if(req.headers.authorization)headers.Authorization=req.headers.authorization;
      const upstream=await fetch(base+u.pathname+u.search,{method:req.method,headers,body:req.method==='POST'?Buffer.concat(chunks):undefined,signal:AbortSignal.timeout(10000)});
      const payload=Buffer.from(await upstream.arrayBuffer());
      if(u.pathname!=='/api/auth/staff-login')calls.push({method:req.method,path:u.pathname,status:upstream.status,body:req.method==='POST'?JSON.parse(Buffer.concat(chunks).toString('utf8')):null,code:upstream.status===409?JSON.parse(payload.toString('utf8')).code:null});
      if(req.method==='POST'&&u.pathname===dropPath){if(!drops.includes(u.pathname)){assert.equal(upstream.status,200);drops.push(u.pathname);}res.destroy();return;}
      res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')||'application/json'}).end(payload);
    }catch(e){errors.push(String(e));res.destroy();}
  });
  let browser,context;
  const posts=path=>calls.filter(x=>x.method==='POST'&&x.path===path);
  const verifySettleTransport=key=>{const a=posts(prefix+'/settle-standalone');assert.ok(a.length>=1);assert.equal(a[0].status,200);for(const [i,x] of a.entries()){assert.deepEqual(x.body,{expectedPatientId:patientId,expectedAmount:173,expectedDueDateKey:item.dueDateKey,confirm:true,operationId:key});if(i){assert.equal(x.status,409);assert.equal(x.code,'CONFLICT_INSTALLMENT_ALREADY_SETTLED');}}return a.length;};
  const verifyReviewTransport=key=>{const a=posts(prefix+'/settlement-review');assert.ok(a.length>=1);for(const x of a){assert.equal(x.status,200);assert.equal(x.body.operationId,key);assert.equal(x.body.confirm,true);assert.match(x.body.reviewToken,/^[a-f0-9]{64}$/);assert.deepEqual(x.body,a[0].body);}return a.length;};
  const countPayments=async()=>Number((await pool.query("SELECT count(*)::int n FROM financial_items WHERE patient_id=$1 AND kind='payment'",[patientId])).rows[0].n);
  const countReview=async key=>Number((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='REVIEW_STANDALONE_SETTLEMENT' AND entity_id LIKE $1",[key+':%'])).rows[0].n);
  try{
    await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(0,'127.0.0.1',resolve);});
    const origin='http://127.0.0.1:'+proxy.address().port;
    browser=await ({chromium,webkit})[engine].launch({headless:true});
    context=await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    const load=async reload=>{if(reload)await page.reload();else await page.goto(origin);await page.waitForFunction(()=>!!globalThis.c07);await page.evaluate(args=>c07.login(...args),[adminEmail,adminPassword,adminId]);};
    const start=kind=>page.evaluate(({kind,item})=>Promise.resolve().then(()=>kind==='settle'?c07.settle(item):c07.recover()).then(value=>({ok:true,value}),error=>({ok:false,message:String(error)})),{kind,item});
    const confirm=async()=>{const first=page.getByRole('button',{name:/مرحله ۱: پیش‌نمایش صحیح است/});const final=page.getByRole('button',{name:/مرحله ۲: تأیید نهایی/});await first.waitFor();assert.equal(await final.count(),0);const n=calls.filter(x=>x.method==='POST').length;await first.click();await final.waitFor();assert.equal(calls.filter(x=>x.method==='POST').length,n);await final.click();};
    await load(false);
    const first=start('settle');await confirm();const lost=await first;assert.equal(lost.ok,false);assert.deepEqual(drops,[prefix+'/settle-standalone']);assert.deepEqual(errors,[]);
    const marker=await page.evaluate(()=>c07.marker());assert.equal(marker.entityId,sourceId);assert.equal(marker.operationKind,'installment-settlement');assert.equal(await countPayments(),1);assert.equal(await page.evaluate(()=>c07.projections()),0);assert.equal(await page.evaluate(()=>c07.submits()),1);const settleNetworkCount=verifySettleTransport(marker.operationId);
    const rows=await page.evaluate(()=>c07.raw());assert.equal(rows.length,1);const raw=JSON.stringify(rows);assert.ok(!raw.includes(marker.operationId));assert.ok(!raw.includes(sourceId));
    await load(true);assert.deepEqual(await page.evaluate(()=>c07.marker()),marker);
    const blocked=await start('settle');assert.equal(blocked.ok,false);assert.match(blocked.message,/FINANCIAL_INTENT_REVIEW_REQUIRED/);assert.equal(await page.evaluate(()=>c07.submits()),0);assert.equal(verifySettleTransport(marker.operationId),settleNetworkCount);
    dropPath=prefix+'/settlement-review';const review=start('recover');await confirm();assert.equal((await review).ok,false);assert.deepEqual(drops,[prefix+'/settle-standalone',prefix+'/settlement-review']);assert.equal(await countReview(marker.operationId),1);assert.deepEqual(await page.evaluate(()=>c07.marker()),marker);assert.equal(await page.evaluate(()=>c07.reviewPosts()),1);const reviewNetworkCount=verifyReviewTransport(marker.operationId);
    await load(true);assert.deepEqual(await page.evaluate(()=>c07.marker()),marker);
    dropPath=null;const retry=start('recover');await confirm();assert.deepEqual(await retry,{ok:true,value:{status:'reviewed'}});assert.equal(await page.evaluate(()=>c07.marker()),null);
    assert.equal(await countPayments(),1);assert.equal(await countReview(marker.operationId),1);assert.equal(verifySettleTransport(marker.operationId),settleNetworkCount);assert.equal(await page.evaluate(()=>c07.submits()),0);assert.equal(await page.evaluate(()=>c07.reviewPosts()),1);const finalReviewCount=verifyReviewTransport(marker.operationId);assert.ok(finalReviewCount>reviewNetworkCount);assert.equal(await page.evaluate(()=>c07.projections()),0);assert.deepEqual(errors,[]);console.log('C07 transport evidence',JSON.stringify({engine,settlementApplicationSubmits:1,settleNetworkCount,reviewNetworkCount,finalReviewCount,payments:await countPayments(),reviewAudits:await countReview(marker.operationId)}));
    const ledger=await pool.query("SELECT kind,status,amount FROM financial_items WHERE patient_id=$1 ORDER BY kind",[patientId]);
    assert.deepEqual(ledger.rows.map(x=>({kind:x.kind,status:x.status,amount:Number(x.amount)})),[{kind:'installment',status:'paid',amount:173},{kind:'payment',status:'paid',amount:173}]);
    assert.deepEqual(await start('recover'),{ok:true,value:{status:'no-pending'}});
  }finally{try{await context?.close();await browser?.close();}finally{proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));}}
}
