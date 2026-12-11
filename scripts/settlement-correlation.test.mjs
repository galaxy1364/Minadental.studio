import test from 'node:test';
import assert from 'node:assert/strict';
import {runStandaloneSettlement} from '../src/lib/standaloneSettlementFlow.mjs';
const key='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const item={id:'source',patientId:'patient',amount:120,kind:'installment',status:'pending',dueDateKey:'1405-09-18'};
const flags={isAdmin:true,online:true,hasImplant:false,confirmed:true};
const paymentId='settlement-'+'a'.repeat(64);
const time='2026-12-11T10:00:00Z';
function fixture(){
  let marker=null, current=true;const events=[];
  const ack={ok:true,operationId:key,revision:'r1',serverTime:time,source:{...item,status:'paid',installmentPaidCount:1,installmentTotalCount:1},payment:{id:paymentId,patientId:item.patientId,kind:'payment',status:'paid',amount:120,paymentMethod:'card',issueDateKey:'1405-09-19',dueDateKey:'1405-09-19'}};
  const receipt={status:'committed',receipt:{operationId:key,sourceId:item.id,paymentId,amount:120,settledDateKey:'1405-09-19',committedAt:time}};
  let returned;
  const flow={item,flags,isCurrent:()=>current,readPending:async()=>marker,reserve:async()=>{marker={phase:'pending',entityId:item.id,operationKind:'installment-settlement',operationId:key};return returned={...marker};},submit:async(id,request)=>{events.push(['submit',id,request]);return ack;},lookup:async(id,operationId)=>{events.push(['lookup',id,operationId]);return receipt;},close:async(id)=>{events.push(['close',id]);assert.equal(id,marker.operationId);marker=null;},onVerified:()=>events.push(['project'])};
  return {flow,ack,receipt,events,marker:()=>marker,returned:()=>returned,loseSession:()=>{current=false;}};
}
const run=f=>runStandaloneSettlement(f.flow);
function held(f){assert.ok(f.marker());assert.ok(!f.events.some(e=>e[0]==='close'||e[0]==='project'));}
test('017B-C01 exact durable key sent to POST and lookup',async()=>{const f=fixture();await run(f);assert.equal(f.events[0][2].operationId,key);assert.ok(Object.isFrozen(f.events[0][2]));assert.deepEqual(f.events[1],['lookup',item.id,key]);assert.deepEqual(f.events.slice(2),[['close',key],['project']]);assert.equal(f.marker(),null);});
test('017B-C02 missing acknowledgement key holds',async()=>{const f=fixture();delete f.ack.operationId;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('017B-C03 mismatched acknowledgement key holds',async()=>{const f=fixture();f.ack.operationId=other;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('017B-C04 legacy receipt without key holds',async()=>{const f=fixture();delete f.receipt.receipt.operationId;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('017B-C05 other intent receipt holds',async()=>{const f=fixture();f.receipt.receipt.operationId=other;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('017B-C06 both server keys matching each other but not local holds',async()=>{const f=fixture();f.ack.operationId=other;f.receipt.receipt.operationId=other;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('017B-C07 lost acknowledgement retains marker and blocks retry',async()=>{const f=fixture();f.flow.submit=async()=>{f.events.push(['submit']);throw Error('network');};await assert.rejects(run(f),/network/);held(f);await assert.rejects(run(f),/REVIEW_REQUIRED/);assert.equal(f.events.length,1);});
test('017B-C08 same key but amount mismatch holds',async()=>{const f=fixture();f.receipt.receipt.amount++;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('017B-C09 changed session after lookup holds',async()=>{const f=fixture();const old=f.flow.lookup;f.flow.lookup=async(...args)=>{const r=await old(...args);f.loseSession();return r;};await assert.rejects(run(f),/SESSION_CHANGED/);held(f);});
test('017B-C10 operation key cannot retarget during asynchronous POST',async()=>{const f=fixture();const old=f.flow.submit;f.flow.submit=async(...args)=>{const ack=await old(...args);f.returned().operationId=other;return ack;};await run(f);assert.deepEqual(f.events[1],['lookup',item.id,key]);assert.deepEqual(f.events[2],['close',key]);});
