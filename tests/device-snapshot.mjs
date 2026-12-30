import './offline-history.mjs';
import './patient-directory.mjs';
import './app-cache-policy.mjs';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
for (const engine of [chromium,webkit]) {
console.log(engine.name());
const browser=await engine.launch();
try {
const ctx=await browser.newContext();
const page=await ctx.newPage();
const code=stripTypeScriptTypes(readFileSync(process.argv[2]||'src/utils/clinicIndexedDb.ts','utf8'));
await ctx.route('https://test.invalid/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<html></html>'});
  if(path==='/src/utils/db.js')return route.fulfill({contentType:'text/javascript',body:code});
  if(/^\/src\/lib\/[a-zA-Z]+\.mjs$/.test(path))return route.fulfill({contentType:'text/javascript',body:readFileSync('.'+path,'utf8')});
  return route.abort();
});
async function open(){
  await page.goto('https://test.invalid/');
  await page.evaluate(async()=>{window.db=await import('/src/utils/db.js')});
}
await open();
const stats=await page.evaluate(async()=>{
  const patients=Array.from({length:1801},(_,i)=>({id:'p'+i,fileNumber:i,fullName:'SYNTHETIC-'+i,phone:String(9000000000+i),secondaryPhone:i<2?'9888888888':''}));
  const history=(kind,count)=>Array.from({length:count},(_,i)=>({
    id:kind+i,patientId:'p1800',kind,amount:i,updatedAtIso:'2026-12-30T12:00:00Z'
  }));
  window.payload={clinicName:'offline',patients,
    appointments:history('appointment',3007),treatments:history('treatment',5007),
    financials:history('installment',5007),implants:history('implant',3007),labOrders:history('labOrder',3007)
  };
  const orig=IDBDatabase.prototype.transaction;let reads=0;
  IDBDatabase.prototype.transaction=function(...args){if(args[0]==='phone_directory'&&args[1]==='readonly')reads++;return orig.apply(this,args)};
  const start=performance.now();
  const ok=await db.idbWriteSnapshot(payload);
  const elapsed=performance.now()-start;
  IDBDatabase.prototype.transaction=orig;
  return {ok,reads,elapsed,backup:await db.idbWriteBackups([{id:'backup1',data:payload}])};
});
console.log(stats);assert(stats.ok&&stats.backup);
await page.reload();
await page.evaluate(async()=>{window.db=await import("/src/utils/db.js")});
await ctx.setOffline(true);
const restored=await page.evaluate(async()=>{
  window.payload=await db.idbReadSnapshot();
  return [payload.patients.length,(await db.idbReadBackups())[0].data.patients.length,(await db.idbLookupCallerByPhone('۹۸۸۸۸۸۸۸۸۸')).length];
});
assert.deepEqual(restored,[1801,1801,2]);
assert.deepEqual(await page.evaluate(()=>[payload.appointments.at(-1).id,payload.treatments.at(-1).id,
  payload.financials.at(-1).amount,payload.implants.at(-1).id,payload.labOrders.at(-1).id]),
  ['appointment3006','treatment5006',5006,'implant3006','labOrder3006']);
console.log('OFFLINE_HISTORY_19035');
const ordered=await page.evaluate(async()=>{
  const result=await Promise.all([db.idbWriteSnapshot({...payload,clinicName:'first'}),db.idbWriteSnapshot({...payload,patients:[payload.patients[0]],clinicName:'second'})]);
  return [...result,(await db.idbReadSnapshot()).clinicName,(await db.idbLookupCallerByPhone('9888888888')).length];
});
console.log({restored,ordered});assert.deepEqual(ordered,[true,true,'second',2]);
assert.equal(stats.reads,29);
assert.deepEqual(await page.evaluate(async()=>(await db.idbLookupCallerByPhone('9000001800')).map(p=>p.id)),['p1800']);
const recovered=await page.evaluate(async()=>{
  const [copy]=await db.idbReadBackups();
  if(!await db.idbWriteSnapshot(copy.data)) return false;
  return JSON.stringify(await db.idbReadSnapshot())===JSON.stringify(copy.data);
});
assert.equal(recovered,true);
console.log('OFFLINE_SNAPSHOT_RESTORED');
} finally {await browser.close()}

}
