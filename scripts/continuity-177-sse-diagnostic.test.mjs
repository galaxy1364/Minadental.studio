import assert from 'node:assert/strict';
import {test, after} from 'node:test';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import {Script} from 'node:vm';
import {chromium,webkit} from 'playwright';

// QA only. Extract the exact existing provider SSE block; no production edits.
assert.equal(process.env.MD176_ISOLATED,'1');
const engine=process.env.MD_BROWSER;
assert.ok(['chromium','webkit'].includes(engine));
const source=readFileSync('src/context/ClinicContext.tsx');
const blob=createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
assert.equal(blob,'92b31ae528d218240df7295945148ced5f82374b');
const raw=source.toString('utf8');
const begin='    // Real-time Server-Sent Events stream across Manager, Secretary, and Doctor devices';
const end='    const intervalId = window.setInterval';
const start=raw.indexOf(begin), stop=raw.indexOf(end,start);
assert.ok(start>=0&&stop>start&&raw.indexOf(begin,start+1)===-1);
const block=raw.slice(start,stop);
const js=stripTypeScriptTypes(`
let cancelled=false, pageSuspended=false, lifecycleGeneration=0;
let sseAbort: AbortController|null=null, sseRetryTimer:number|null=null, sseBackoffMs=1500;
const lastSqlRevisionRef={current:'initial'};
const getFirebaseIdToken=async()=> 'fixture-only-token';
const pollSync=async()=>{ globalThis.md176.polls++; };
${block}
${raw.slice(raw.indexOf('    const onPageHide = () => {',stop),raw.indexOf("    window.addEventListener('pagehide', onPageHide);",stop))}
window.addEventListener('pagehide',onPageHide);
window.addEventListener('pageshow',onPageShow);
globalThis.md176.stop=()=>{cancelled=true;sseAbort?.abort();if(sseRetryTimer!==null)window.clearTimeout(sseRetryTimer);window.removeEventListener('pagehide',onPageHide);window.removeEventListener('pageshow',onPageShow);};
`,{mode:'strip'});
// Fail before launching a browser if the extracted code is not valid JavaScript.
new Script(js,{filename:'extracted-provider-sse.js'});
console.log('MD177 PREFLIGHT exact source blob and executable SSE block verified',blob);
const browser=await ({chromium,webkit})[engine].launch({headless:true});
const active=new Set(), records=[];
const server=createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/') {res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end('<!doctype html><title>Isolated SSE diagnostic</title>');return;}
  if(url.pathname!=='/api/sql/events'){res.writeHead(404).end();return;}
  const record={auth:req.headers.authorization,mode:mode,closed:false};records.push(record);active.add(res);
  res.on('close',()=>{record.closed=true;active.delete(res);});
  if(mode==='pending')return;
  if(mode==='native503'){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"synthetic refusal"}');return;}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});res.flushHeaders();
  res.write('data: {"revision":"synthetic-initial"}\n\n');
});
let mode='stream';
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin=`http://127.0.0.1:${server.address().port}`;
after(async()=>{for(const res of active)res.destroy();await browser.close();await new Promise(r=>server.close(r));});
const wait=async(fn,label)=>{const end=Date.now()+8000;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,20));}assert.fail('positive control not observed: '+label);};
async function run(transport,action){
  mode=transport; const offset=records.length;
  const context=await browser.newContext({serviceWorkers:'block'});
  const trace=[],errors=[];const page=await context.newPage();let requests=0, routeHits=0;
  page.on('pageerror',e=>{errors.push(String(e));trace.push(['pageerror',String(e),e.stack??'']);});
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/sql/events'){requests++;trace.push(['request',requests,Boolean(r.headers().authorization)]);}});
  page.on('requestfailed',r=>{if(new URL(r.url()).pathname==='/api/sql/events')trace.push(['requestfailed',r.failure()?.errorText]);});
  page.on('response',r=>{if(new URL(r.url()).pathname==='/api/sql/events')trace.push(['response',r.status()]);});
  if(transport==='routed503')await context.route('**/*',async route=>{if(new URL(route.request().url()).pathname==='/api/sql/events'){routeHits++;await route.fulfill({status:503,json:{error:'fixture unrelated endpoint unavailable'}});}else await route.continue();});
  await context.addInitScript(()=>{
    globalThis.md176={polls:0,stop:null};
    window.addEventListener('unhandledrejection',ev=>console.log('MD176 UNHANDLED',String(ev.reason),ev.reason?.stack??''));
    window.addEventListener('pagehide',ev=>console.log('MD176 PAGEHIDE',ev.persisted));
  });
  page.on('console',msg=>{if(msg.text().startsWith('MD176 '))trace.push(['console',msg.text()]);});
  try{
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.addScriptTag({content:js});
    await wait(()=>transport==='routed503'?routeHits>0:records.length>offset,'actual SSE request');
    if(transport==='stream')await page.waitForFunction(()=>globalThis.md176.polls>0);
    if(transport==='native503'||transport==='routed503')await wait(()=>trace.some(e=>e[0]==='response'&&e[1]===503),'503 response received');
    if(action==='reload'){
      const beforeReload=requests;
      await page.reload({waitUntil:'domcontentloaded'});
      if(transport!=='routed503')await wait(()=>records[offset]?.closed,'old HTTP connection closed on reload');
      const beforeNewScript=requests;
      assert.ok(beforeNewScript>=beforeReload);
      await page.addScriptTag({content:js});
      await wait(()=>requests>beforeNewScript,'authenticated request in replacement document');
      if(transport==='stream')await page.waitForFunction(()=>globalThis.md176.polls>0);
    }else if(action==='suspend'){
      await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
      await wait(()=>records[offset]?.closed,'old HTTP connection closed');
      const before=requests;
      await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
      await wait(()=>requests>before,'restored SSE');
      await page.waitForFunction(()=>globalThis.md176.polls>1);
    }else if(action==='stop'){
      await page.evaluate(()=>globalThis.md176.stop());
      await wait(()=>records[offset]?.closed,'cancelled connection closed');
      const before=requests;await new Promise(r=>setTimeout(r,1800));assert.equal(requests,before,'no reconnect after stop');
    }
    if(transport!=='routed503')assert.ok(records.slice(offset).every(r=>r.auth==='Bearer fixture-only-token'));
    assert.ok(trace.filter(e=>e[0]==='request').every(e=>e[2]===true),'all observed SSE requests carry authorization');
  }finally{
    await context.close();
    console.log('MD176 TRACE',JSON.stringify({engine,transport,action,trace,errors,records:records.slice(offset)}));
    assert.deepEqual(errors,[],'unexpected browser runtime errors');
    assert.equal(trace.some(e=>e[0]==='console'&&e[1].startsWith('MD176 UNHANDLED')),false,'unexpected unhandled rejection');
  }
}
for(const [transport,action] of [['routed503','reload'],['native503','reload'],['pending','reload'],['stream','reload'],['stream','suspend'],['pending','stop'],['stream','stop']]){
 test(`MD-TST-176-SSE ${transport} ${action}`,{timeout:45000},()=>run(transport,action));
}
