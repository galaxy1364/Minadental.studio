import {chromium} from 'playwright';
import {preview} from 'vite';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'md24-'));
const script=(await build({entryPoints:['src/utils/paymentRecovery.ts'],bundle:true,format:'iife',globalName:'md',write:false})).outputFiles[0].text;
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4173,strictPort:true}});
let ctx;
const missing=new Set();
const url='http://127.0.0.1:4173/';
async function start(offline){
  ctx=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,offline});
  const page=await ctx.newPage();
  page.on('requestfailed',req=>{
    const location=new URL(req.url());
    const path=location.pathname.startsWith('/api/')?'/api/[redacted]':location.pathname;
    console.log('MD25 failed request',req.resourceType(),location.origin,path,req.failure()?.errorText);
    if(['document','script','stylesheet','font'].includes(req.resourceType()) && location.origin===new URL(url).origin) missing.add(path);
  });
  const response=await page.goto(url);
  assert.ok(response.ok());
  if(offline)assert.ok(response.fromServiceWorker());
  await page.waitForFunction(()=>document.querySelector('#root')?.innerText.trim().length>4);
  await page.addScriptTag({content:script});
  return page;
}
try{
  const first=await start(false);
  first.on('console',msg=>{if(msg.type()==='error')console.log('PWA error',msg.text().slice(0,130))});
  await first.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
  const info=await first.evaluate(async()=>[navigator.serviceWorker.controller.scriptURL,await caches.keys()]);
  console.log('MD24 worker',info);
  assert.equal(info[0],url+'sw.js');
  const guide=first.getByRole('button',{name:'بستن راهنما'});
  const phone=first.getByRole('dialog',{name:'اتصال خودکار به گوشی'});
  await guide.waitFor({timeout:12000});
  await first.evaluate(()=>window.dispatchEvent(new Event('minadental:open-phone-setup')));
  await first.waitForTimeout(1200);
  assert.equal(await first.locator('[aria-modal=true]').count(),1);
  assert.equal(await phone.count(),0);
  await guide.click();
  await phone.waitFor({timeout:10000});
  assert.equal(await first.locator('[aria-modal=true]').count(),1);
  console.log('MD26 onboarding and queued phone setup displayed one at a time');
  const key=await first.evaluate(async()=>{
    const scope=await md.paymentScope('staff-a','p','plan');
    const attempts=await Promise.allSettled(['key-a','key-b'].map(next=>md.paymentKey(scope,{expected:null,next})));
    if(attempts.filter(x=>x.status==='fulfilled').length!==1)throw Error('duplicate reservation');
    return md.paymentKey(scope);
  });
  assert.ok(key);
  await ctx.setOffline(true);
  assert.ok((await first.reload()).fromServiceWorker());
  await first.waitForFunction(()=>document.querySelector('#root')?.innerText.trim().length>4);
  console.log('MD24 controlled offline reload passed');
  await ctx.close();
  const reopened=await start(true);
  assert.deepEqual(await reopened.evaluate(async()=>{
    const scope=await md.paymentScope('staff-a','p','plan');
    const saved=await md.paymentKey(scope);
    const other=await md.paymentKey(await md.paymentScope('staff-b','p','plan'));
    await md.paymentKey(scope,{expected:saved,next:null});
    return [navigator.onLine,saved,other,await md.paymentKey(scope)];
  }),[false,key,null,null]);
  assert.deepEqual([...missing],[],'missing required same-origin web assets');
  console.log('MD24 full Chromium restart, offline shell, persistent payment key, concurrent reservation and actor isolation passed');
}finally{
  await ctx?.close();
  await server.close();
  await rm(dir,{recursive:true,force:true});
}
