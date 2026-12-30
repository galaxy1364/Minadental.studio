import assert from 'node:assert/strict';
import {completeHistory} from '../src/utils/offlineHistory.ts';
const counts={appointments:3000,treatments:5000,financials:5000,labOrders:3000,implants:3000};
const full={},boot={};
for (const [name,limit] of Object.entries(counts)) {
  full[name]=Array.from({length:limit+7},(_,i)=>({id:name+i,patientId:'p1800',amount:i}));
  boot[name]=full[name].slice(0,limit);
}
const get=async(section,before)=>{
  const start=before?Number(before.slice(section.length))+1:0;
  const items=full[section].slice(start,start+400);
  return {section,items,staffId:'qa',next:start+400<full[section].length?items.at(-1).id:null};
};
const ok=()=>true;
const read=(fn,verify=ok)=>completeHistory(boot,'qa',ok,fn,verify);
assert.deepEqual(await read(get),full);
await assert.rejects(read(async(k,c)=>({...await get(k,c),staffId:'changed'})),/INVALID/);
await assert.rejects(read(get,()=>false),/CHANGED/);
await assert.rejects(read(async(k,c)=>({...await get(k,c),next:null})),/INCOMPLETE/);
await assert.rejects(read(k=>get(k,null)),/INVALID_ROW/);
await assert.rejects(read(async(k,c)=>{if(c)throw Error('offline');return get(k,c)}),/offline/);
await assert.rejects(read(async(k,c)=>({...await get(k,c),next:'invalid'})),/CURSOR/);
assert.equal(boot.financials.length,5000);
let calls=0;
const denied={...boot,financials:[]};
const safe=await completeHistory(denied,'qa',ok,async(k,c)=>{if(k==='financials')calls++;return get(k,c)},ok);
assert.equal(calls,0);
assert.deepEqual(safe.financials,[]);
console.log('History staging passed: 19035 rows, interruption, revision, scope, completeness, duplicate and finance checks');
