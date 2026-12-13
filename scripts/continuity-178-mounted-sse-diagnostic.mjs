import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

// QA ONLY: copy exact historical mounted-provider test into an isolated temporary
// file. No changes to the original test, production code or error assertion.
assert.equal(process.env.MD178_ISOLATED,'1');
assert.equal(process.env.MD_C2A_MOUNTED_ISOLATED,'1');
const mode=process.env.MD178_MODE;
assert.ok(['routed503','routedHeld503','native503','nativePending','nativeStream'].includes(mode));
const raw=readFileSync('scripts/dossier-mounted-provider.test.mjs');
const blob=createHash('sha1').update(`blob ${raw.length}\0`).update(raw).digest('hex');
assert.equal(blob,'5056d848f4309ccce4153518f9ff06d133fea7e7');
let code=raw.toString('utf8');
const anchors=[];
function addAfter(anchor,addition){assert.equal(code.split(anchor).length,2,'unique anchor: '+anchor);anchors.push(anchor);code=code.replace(anchor,()=>anchor+addition);}
addAfter('const js=bundled.outputFiles[0].text;',String.raw`
const md178Mode=process.env.MD178_MODE;
const md178Native=[];
`);
addAfter("  res.setHeader('Cache-Control','no-store');",String.raw`
  if(req.url==='/api/sql/events'&&md178Mode.startsWith('native')){
    const rec={closed:false,authenticated:req.headers.authorization==='Bearer fixture-only-token',time:Date.now()};
    md178Native.push(rec);
    res.on('close',()=>{rec.closed=true;});
    if(md178Mode==='nativePending')return;
    if(md178Mode==='native503'){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"fixture unrelated endpoint unavailable"}');return;}
    res.writeHead(200,{'Content-Type':'text/event-stream'});res.flushHeaders();
    res.write('data: {"revision":"fixture-md178-revision"}\n\n');return;
  }
`);
addAfter(' const page=await context.newPage(),pending=[],errors=[],writes=[],deletes=[],security=[],revisions=[];',String.raw`
 const md178Trace=[],md178Unhandled=[],md178RouteErrors=[];
 let md178Requests=0,md178Before=0,md178Epoch=0,md178OldEpoch=0,md178Held=null,md178Armed=false,md178Nav=false;
 const md178Start=md178Native.length;
 const md178Log=(kind,detail={})=>md178Trace.push({kind,time:Date.now(),...detail});
 const md178Wait=async(fn,label)=>{const deadline=Date.now()+10000;while(!fn()&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.ok(fn(),'MD178 positive control: '+label);};
 page.on('framenavigated',frame=>{if(frame===page.mainFrame()){md178Epoch++;md178Log('main-frame-navigation',{epoch:md178Epoch});}});
 page.on('request',req=>{
   const path=new URL(req.url()).pathname;
   if(path==='/api/sql/events'){md178Requests++;md178Log('request',{n:md178Requests,epoch:md178Epoch,authenticated:req.headers().authorization==='Bearer fixture-only-token'});}
   if(path==='/'&&md178Armed&&md178Held&&!md178Nav){md178Nav=true;md178Log('navigation-with-held-response');md178Held.release();}
 });
 page.on('response',res=>{if(new URL(res.url()).pathname==='/api/sql/events')md178Log('response',{status:res.status()});});
 page.on('requestfailed',req=>{if(new URL(req.url()).pathname==='/api/sql/events')md178Log('requestfailed',{error:req.failure()?.errorText});});
 page.on('pageerror',err=>md178Log('pageerror',{message:String(err),stack:err.stack??''}));
 page.on('console',msg=>{const value=msg.text();if(value.startsWith('MD178 EVENT ')){md178Log('browser',{value});if(value.startsWith('MD178 EVENT unhandledrejection '))md178Unhandled.push(value);}});
 await context.addInitScript(()=>{
   window.addEventListener('pagehide',ev=>console.log('MD178 EVENT pagehide '+ev.persisted));
   window.addEventListener('pageshow',ev=>console.log('MD178 EVENT pageshow '+ev.persisted));
   window.addEventListener('unhandledrejection',ev=>console.log('MD178 EVENT unhandledrejection '+String(ev.reason)+' '+(ev.reason?.stack??'')));
 });
 const md178BeforeReload=async()=>{
   await md178Wait(()=>md178Requests>0,'authenticated SSE started before reload');
   if(md178Mode==='routedHeld503'){
     md178Armed=true;
     await md178Wait(()=>md178Held!==null,'next SSE response held before navigation');
   }
   if(md178Mode==='nativePending'||md178Mode==='nativeStream'){
     await md178Wait(()=>md178Native.length>md178Start,'native SSE reached server before reload');
     assert.equal(md178Native[md178Start].closed,false,'old native SSE still active before reload');
     if(md178Mode==='nativeStream')await md178Wait(()=>md178Trace.some(r=>r.kind==='response'&&r.status===200),'actual SSE headers received');
   }
   if(md178Mode==='native503'||md178Mode==='routed503')await md178Wait(()=>md178Trace.some(r=>r.kind==='response'&&r.status===503),'actual 503 received before reload');
   md178Before=md178Requests;md178OldEpoch=md178Epoch;
   md178Log('reload-start',{requests:md178Before,epoch:md178OldEpoch,held:md178Held!==null});
 };
 const md178AfterReload=async()=>{
   await md178Wait(()=>md178Trace.some(r=>r.kind==='request'&&r.n>md178Before&&r.epoch>md178OldEpoch),'replacement document requests SSE in new navigation epoch');
   if(md178Mode==='routedHeld503')assert.ok(md178Nav,'held SSE overlapped actual navigation request');
   if(md178Mode.startsWith('native')){
     await md178Wait(()=>md178Native.length>md178Start+1,'replacement document reaches HTTP server');
     await md178Wait(()=>md178Native[md178Start]?.closed,'old native HTTP response closed');
     assert.ok(md178Native.slice(md178Start).every(r=>r.authenticated),'native SSE uses expected fixture actor');
   }
   assert.ok(md178Trace.filter(r=>r.kind==='request').every(r=>r.authenticated),'all SSE requests authenticated');
   md178Log('reload-control-pass');
 };
`);
addAfter("   if(url.pathname==='/'||url.pathname==='/fixture.js'){await route.continue();return;}",String.raw`
   if(url.pathname==='/api/sql/events'){
     if(md178Mode.startsWith('native')){await route.continue();return;}
     if(md178Mode==='routedHeld503'&&md178Armed&&!md178Held){
       await new Promise(resolve=>{md178Held={release:resolve};md178Log('response-held');});
       md178Log('held-response-release');
     }
     try{await route.fulfill({status:503,json:{error:'fixture unrelated endpoint unavailable'}});}
     catch(err){md178RouteErrors.push(String(err));md178Log('route-fulfill-error',{message:String(err)});}
     return;
   }
`);
// Extend the run context; all original assertions and DELETE-019 logic remain.
const runAnchor='  await run({page,pending,wait,evaluate,settleOrRespond,context,writes,deletes,security,revisions,holdOnlineWrites:()=>{holdWrites=true;}});';
assert.equal(code.split(runAnchor).length,2);anchors.push(runAnchor);
code=code.replace(runAnchor,()=>runAnchor.replace('holdOnlineWrites:','md178BeforeReload,md178AfterReload,holdOnlineWrites:'));
const finallyAnchor=" }finally{revisions.forEach(x=>x.release());pending.forEach(x=>x.release());writes.forEach(x=>x.release());deletes.forEach(x=>x.release());await step('context close',()=>context.close());}";
assert.equal(code.split(finallyAnchor).length,2);anchors.push(finallyAnchor);
code=code.replace(finallyAnchor,()=>String.raw`
  assert.deepEqual(md178Unhandled,[],'unexpected unhandled promise rejection');
  assert.deepEqual(md178RouteErrors,[],'fixture transport errors (distinct from browser runtime errors)');
 }finally{
   md178Held?.release();
   try{revisions.forEach(x=>x.release());pending.forEach(x=>x.release());writes.forEach(x=>x.release());deletes.forEach(x=>x.release());await step('context close',()=>context.close());}
   finally{console.log('MD178 MOUNTED TRACE',JSON.stringify({mode:md178Mode,trace:md178Trace,errors,unhandled:md178Unhandled,routeErrors:md178RouteErrors,native:md178Native.slice(md178Start)}));}
 }
`);
addAfter(' // New document and JS heap, same browser context and real encrypted IndexedDB.', '\n await f.md178BeforeReload();');
addAfter(' // Rehydrate the still-active fixture patient as it appears from the server.', '\n await f.md178AfterReload();');
assert.ok(code.includes("assert.deepEqual(errors,[],'unexpected browser runtime errors');"));
assert.ok(code.includes("assert.equal(deletes.length,1,'ambiguous patient deletion must not resend after document reload');"));
const dir=mkdtempSync(resolve('scripts/.md178-'));
try{
  const path=join(dir,'mounted-provider.test.mjs');writeFileSync(path,code);
  console.log('MD178 GENERATED',JSON.stringify({mode,blob,anchors:anchors.length,generatedSha256:createHash('sha256').update(code).digest('hex')}));
  const syntax=spawnSync(process.execPath,['--check',path],{stdio:'inherit'});assert.equal(syntax.status,0,'generated test syntax');
  if(process.argv.includes('--preflight'))process.exitCode=0;
  else{
    const result=spawnSync(process.execPath,['--test','--test-name-pattern=DELETE-019',path],{stdio:'inherit',env:process.env});
    assert.equal(result.error,undefined);process.exitCode=result.status??1;
  }
}finally{rmSync(dir,{recursive:true,force:true});}
