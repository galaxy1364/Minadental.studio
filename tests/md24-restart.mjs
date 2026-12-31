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
const url='http://127.0.0.1:4173/';
async function start(offline){
  ctx=await chromium.launchPersistentContext(dir,{headless:true,offline});
  const page=await ctx.newPage();
  const response=await page.goto(url);
  assert.ok(response.ok());
  if(offline)assert.ok(response.fromServiceWorker());
  await page.waitForFunction(()=>document.querySelector('#root')?.innerText.trim().length>4);
  await page.addScriptTag({content:script});
  return page;
}
try{
  const first=await start(false);
  await first.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active);
  const key=await first.evaluate(async()=>{
    const scope=await md.paymentScope('staff-a','p','plan');
    const attempts=await Promise.allSettled(['key-a','key-b'].map(next=>md.paymentKey(scope,{expected:null,next})));
    if(attempts.filter(x=>x.status==='fulfilled').length!==1)throw Error('duplicate reservation');
    return md.paymentKey(scope);
  });
  assert.ok(key);
  await ctx.close();
  const reopened=await start(true);
  assert.deepEqual(await reopened.evaluate(async()=>{
    const scope=await md.paymentScope('staff-a','p','plan');
    const saved=await md.paymentKey(scope);
    const other=await md.paymentKey(await md.paymentScope('staff-b','p','plan'));
    await md.paymentKey(scope,{expected:saved,next:null});
    return [navigator.onLine,saved,other,await md.paymentKey(scope)];
  }),[false,key,null,null]);
  console.log('MD24 full Chromium restart, offline shell, persistent payment key, concurrent reservation and actor isolation passed');
}finally{
  await ctx?.close();
  await server.close();
  await rm(dir,{recursive:true,force:true});
}
