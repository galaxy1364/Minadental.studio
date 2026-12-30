import { readPatientDirectory } from '../src/utils/patientDirectory.ts';
import assert from 'node:assert/strict';
const all = Array.from({length:1801},(_,i)=>({id:'p'+i}));
const page = async cursor => {
  const start = cursor ? Number(cursor.id.slice(1))+1 : 0;
  const patients = all.slice(start,start+300);
  const hasMore = start+patients.length < all.length;
  return {patients,hasMore,nextCursor:hasMore?{id:patients.at(-1).id,updatedAtIso:'2026-12-30T00:00:00.000123Z'}:null};
};
const ok=()=>true;
assert.deepEqual(await readPatientDirectory(page,ok,1801,ok),all);
await assert.rejects(readPatientDirectory(page,ok,1802,ok),/INCOMPLETE/);
await assert.rejects(readPatientDirectory(page,ok,1801,()=>false),/CHANGED/);
await assert.rejects(readPatientDirectory(()=>page(null),ok,1801,ok),/DUPLICATE/);
await assert.rejects(readPatientDirectory(async()=>({...await page(null),nextCursor:null}),ok,1801,ok),/CURSOR/);
await assert.rejects(readPatientDirectory(async c=>{if(c)throw Error('offline');return page(c)},ok,1801,ok),/offline/);
let owner=true;
await assert.rejects(readPatientDirectory(async c=>{owner=false;return page(c)},()=>owner,1801,ok),/CANCELLED/);
console.log('Directory pagination, completeness, connection loss and actor change passed');
