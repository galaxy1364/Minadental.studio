// Browser storage and extracted app callbacks. The HTTP endpoint and auth are test doubles.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {createServer} from 'node:http';
const {chromium}=await import(process.env.MD_PACKAGED_CHROME?'playwright-core':'playwright');
const options={};
if(process.env.MD_PACKAGED_CHROME){
  const {default:c}=await import('@sparticuz/chromium');
  options.args=c.args;options.executablePath=await c.executablePath();
}
async function bundleClinicalFixture(fixtureSource){
  const result=await build({
    stdin:{
      contents:fixtureSource,
      resolveDir:resolve('src/utils'),
      sourcefile:'clinical-fixture.ts',
      loader:'ts'
    },
    bundle:true,
    write:false,
    platform:'browser',
    format:'esm',
    target:'es2022',
    sourcemap:'inline',
    logLevel:'silent'
  });
  return result.outputFiles[0].text;
}
const source=readFileSync('src/context/ClinicContext.tsx','utf8');
function part(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i);return source.slice(i,j);
}
const code=await bundleClinicalFixture(readFileSync('src/utils/clinicIndexedDb.ts','utf8')+'\n'+`
const useCallback=f=>f,useRef=current=>({current}),noop=()=>{},showSecurityAlert=msg=>window.alerts.push(msg);
const setPendingOutboxCount=noop,setBlockedOutboxCount=noop,syncChannelRef={current:null};
let syncConflicts=[],firebaseUser;
const getCurrentFirebaseAuthUser=()=>firebaseUser,getStaffPasswordSessionUser=()=>window.staff;
const applySqlBootstrap=noop,fetchSqlBootstrap=async()=>({patients:[{id:'p',updatedAtIso:window.version||'v2'}]});
const setSyncConflicts=rows=>syncConflicts=rows,showCommittedNotice=()=>window.commits++;
const lastSqlRevisionRef={},lastSqlSyncTimeRef={};
class SqlConflictError extends Error {}
class SqlDeleteLockedError extends Error {}
class SqlForbiddenError extends Error {}
class SqlHttpError extends Error {}
async function upsertSqlEntity(type,payload,key,version){
  const r=await fetch('/save',{method:'POST',body:JSON.stringify({type,payload,key,version,actor:firebaseUser.uid})});
  if(r.status===409)throw new SqlConflictError('stale');
  return r.json();
}
`+part('function currentQueueOwner','const LIVE_WINDOW_LIMIT')+
part('function findConflictVersion','function genId(')+
part('const buildConflictRecord = useCallback','const syncNow = useCallback')+
part('const resolveSyncConflict = useCallback','const assertCanEditExisting = useCallback')+`
export {flushOfflineOutboxToSql as flush};
export function login(uid){firebaseUser=uid?{uid,emailVerified:true}:null}
export function queue(name){
  return enqueueOwned(firebaseUser?.uid,{id:'patient:p',entityId:'p',entityType:'patient',method:'UPSERT',
    expectedUpdatedAt:'v1',payload:{id:'p',fullName:name},createdAt:Date.now()});
}
export async function resolve(strategy){
  syncConflicts=await idbReadConflicts();
  return resolveSyncConflict(syncConflicts[0].id,strategy);
}
`);
const requests=[];
let mode='drop';
const server=createServer(async(req,res)=>{
  if(req.url==='/db.js'){res.setHeader('content-type','text/javascript');return res.end(code)}
  if(req.url==='/save'){
    let body='';for await(const chunk of req)body+=chunk;
    requests.push(JSON.parse(body));
    if(mode==='drop')return req.socket.destroy();
    if(mode==='conflict')res.statusCode=409;
    return res.end(JSON.stringify(mode==='ok'?{ok:true,revision:'confirmed'}:{}));
  }
  res.setHeader('content-type','text/html');res.end('<!doctype html><title>QA</title>');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try{
  browser=await chromium.launch(options);
  console.log('Chromium',browser.version());
  const ctx=await browser.newContext();
  const diagnostics=[];
  async function tab(uid){
    const p=await ctx.newPage();
    p.on('console',msg=>{if(msg.type()==='error')diagnostics.push(`[${uid}:console] ${msg.text()}`)});
    p.on('pageerror',err=>diagnostics.push(`[${uid}:pageerror] ${err.message}`));
    p.on('requestfailed',req=>diagnostics.push(`[${uid}:requestfailed] ${req.url()} ${req.failure()?.errorText||''}`));
    await p.goto('http://127.0.0.1:'+server.address().port);
    try{
      await p.evaluate(async id=>{
        window.db=await import('/db.js');window.alerts=[];window.commits=0;db.login(id);
      },uid);
    }catch(err){
      console.error('browser diagnostics:',diagnostics.join('\n'));
      throw err;
    }
    return p;
  }
  let a=await tab('A');const b=await tab('B');
  const list=()=>a.evaluate(()=>db.idbReadOutbox(true));
  const conflicts=()=>a.evaluate(()=>db.idbReadConflicts());
  await ctx.setOffline(true);
  assert.deepEqual(await Promise.all([a.evaluate(()=>db.queue('اول')),b.evaluate(()=>db.queue('دوم'))]),[true,true]);
  await a.evaluate(()=>db.flush());assert.equal(requests.length,0);
  await ctx.setOffline(false);await a.close();a=await tab('A');
  assert.equal((await list()).length,2);
  const old=(await list()).find(x=>x.ownerUid==='A');
  assert.ok(await a.evaluate(()=>db.queue('جدید')));
  assert.equal(await b.evaluate(x=>db.acknowledgeOutboxItem(x),old),false);
  assert.equal(await b.evaluate(x=>db.moveOutboxToConflict(x,{id:'stale'}),old),false);
  assert.equal((await conflicts()).length,0);
  await a.evaluate(async()=>{window.staff={uid:'B'};await db.flush();window.staff=null});
  assert.equal(requests.length,0);
  await a.evaluate(()=>db.flush());assert.equal((await list()).length,2);
  mode='noack';await a.evaluate(()=>db.flush());assert.equal((await list()).length,2);
  mode='ok';await a.evaluate(()=>db.flush());assert.equal((await list()).length,1);
  assert.ok(requests.length>=3&&requests.every(x=>x.actor==='A'&&x.payload.fullName==='جدید'&&x.version==='v1'));
  assert.equal(new Set(requests.map(x=>x.key)).size,1);
  assert.ok(requests[0].key);
  await b.evaluate(()=>db.flush());assert.equal((await list()).length,0);
  assert.equal(requests.at(-1).actor,'B');assert.equal(requests.at(-1).payload.fullName,'دوم');
  console.log('offline reopen, two owners, stale ack/conflict, ambiguous login, lost response and replay passed');
  mode='conflict';
  for(const name of ['الف','ب']){
    await a.evaluate(n=>db.queue(n),name);await a.evaluate(()=>db.flush());
  }
  assert.deepEqual((await conflicts()).map(x=>x.localPayload.fullName).sort(),['الف','ب']);
  await assert.rejects(b.evaluate(()=>db.resolve('keep_local')),/CONFLICT_OWNER_REQUIRED/);
  await a.evaluate(()=>{window.version='v3'});
  await assert.rejects(a.evaluate(()=>db.resolve('keep_server')),/CONFLICT_REVIEW_REQUIRED/);
  mode='noack';
  await assert.rejects(a.evaluate(()=>db.resolve('keep_local')),/UNCONFIRMED_WRITE/);
  assert.equal(await a.evaluate(()=>commits),0);assert.equal((await conflicts()).length,2);
  mode='ok';await a.evaluate(()=>db.resolve('keep_local'));
  assert.equal(requests.at(-1).key,requests.at(-2).key);
  assert.equal(requests.at(-1).version,'v2');
  await a.evaluate(()=>{window.version='v2';return db.resolve('keep_server')});
  assert.equal(await a.evaluate(()=>commits),2);assert.equal((await conflicts()).length,0);
  console.log('two conflict versions, wrong owner, changed version, missing confirmation and both resolutions passed');
  await a.evaluate(()=>db.queue('سوم'));
  await assert.rejects(a.evaluate(async()=>{
    const getAll=IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll=function(){throw Error('QA read fault')};
    try{await db.flush()}finally{IDBObjectStore.prototype.getAll=getAll}
  }),/QUEUE_READ_FAILED/);
  assert.match(await a.evaluate(()=>alerts.at(-1)),/خواندن/);
  assert.equal(await a.evaluate(async()=>{
    const original=IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete=function(...args){
      const req=original.apply(this,args);this.transaction.abort();return req;
    };
    try{return await db.moveOutboxToConflict((await db.idbReadOutbox())[0],{id:'abort'})}
    finally{IDBObjectStore.prototype.delete=original}
  }),false);
  assert.equal((await list()).length,1);assert.equal((await conflicts()).length,0);
  await a.evaluate(()=>db.flush());
  const count=requests.length;
  await b.evaluate(async()=>{
    db.login(null);await db.queue('بدون مالک');db.login('B');
    await db.idbEnqueueOutbox({id:'legacy',method:'UPSERT',entityType:'patient',payload:{},createdAt:1});
    await db.flush();
  });
  assert.equal(requests.length,count);assert.equal((await list()).length,2);
  console.log('storage error, transaction abort, unassigned and legacy isolation passed');
}finally{await browser?.close();server.closeAllConnections();server.close()}
