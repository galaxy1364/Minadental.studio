import test from 'node:test';
import assert from 'node:assert/strict';
import {runStandaloneSettlement,assertGenericFinancialIntent} from '../src/lib/standaloneSettlementFlow.mjs';
const item={id:'fixture-source',patientId:'fixture-patient',amount:120,kind:'installment',status:'pending',dueDateKey:'1405-09-18'};
const flags={isAdmin:true,online:true,hasImplant:false,confirmed:true};
const pid='settlement-'+'a'.repeat(64);
const ack={ok:true,operationId:'00000000-0000-4000-8000-000000000001',revision:'r1',serverTime:'2026-12-10T11:53:00Z',source:{...item,status:'paid',installmentPaidCount:1,installmentTotalCount:1},payment:{id:pid,patientId:item.patientId,kind:'payment',status:'paid',amount:120,paymentMethod:'card',issueDateKey:'1405-09-19',dueDateKey:'1405-09-19'}};
const receipt={status:'committed',receipt:{operationId:'00000000-0000-4000-8000-000000000001',sourceId:item.id,paymentId:pid,amount:120,settledDateKey:'1405-09-19',committedAt:'2026-12-10T11:53:00Z'}};
function fixture(overrides={}) {
  const events=[]; let current=true,marker=null;
  const flow={item,flags,isCurrent:()=>current,readPending:async()=>{events.push('read');return marker;},reserve:async(id,kind)=>{events.push('reserve');if(marker)throw Error('CAS');return marker={phase:'pending',entityId:id,operationKind:kind,operationId:'00000000-0000-4000-8000-000000000001'};},submit:async()=>{events.push('submit');return ack;},lookup:async()=>{events.push('lookup');return receipt;},close:async(id)=>{assert.equal(id,marker.operationId);events.push('close');marker=null;},onVerified:()=>events.push('project'),...overrides};
  return {flow,events,marker:()=>marker,loseSession:()=>{current=false;}};
}
test('success requires reserve, POST, independent receipt, exact close, then projection',async()=>{const f=fixture();await runStandaloneSettlement(f.flow);assert.deepEqual(f.events,['read','reserve','submit','lookup','close','project']);assert.equal(f.marker(),null);});
for(const [name,flag] of Object.entries({offline:{online:false},nonadmin:{isAdmin:false},unconfirmed:{confirmed:false},implant:{hasImplant:true}}))test('no mutation when '+name,async()=>{const f=fixture({flags:{...flags,...flag}});await assert.rejects(runStandaloneSettlement(f.flow));assert.deepEqual(f.events,[]);});
test('pre-existing marker blocks POST',async()=>{const f=fixture();await f.flow.reserve('old','upsert');await assert.rejects(runStandaloneSettlement(f.flow),/REVIEW_REQUIRED/);assert.deepEqual(f.events,['reserve','read']);});
test('reserve failure prevents network write',async()=>{const f=fixture({reserve:async()=>{throw Error('quota');}});await assert.rejects(runStandaloneSettlement(f.flow),/quota/);assert.deepEqual(f.events,['read']);});
test('unknown POST keeps marker and never retries',async()=>{const f=fixture({submit:async()=>{throw Error('network');}});await assert.rejects(runStandaloneSettlement(f.flow),/network/);assert.ok(f.marker());await assert.rejects(runStandaloneSettlement(f.flow),/REVIEW_REQUIRED/);assert.ok(!f.events.includes('close'));});
test('404 lookup keeps marker',async()=>{const f=fixture({lookup:async()=>{throw Error('404');}});await assert.rejects(runStandaloneSettlement(f.flow),/404/);assert.ok(f.marker());assert.ok(!f.events.includes('project'));});
test('mismatched receipt keeps marker',async()=>{const f=fixture({lookup:async()=>({...receipt,receipt:{...receipt.receipt,amount:121}})});await assert.rejects(runStandaloneSettlement(f.flow),/EVIDENCE_UNVERIFIED/);assert.ok(f.marker());});
test('storage close failure does not project success',async()=>{const f=fixture({close:async()=>{throw Error('quota');}});await assert.rejects(runStandaloneSettlement(f.flow),/quota/);assert.ok(f.marker());assert.ok(!f.events.includes('project'));});
test('session change before reserve blocks mutation',async()=>{const f=fixture();const read=f.flow.readPending;f.flow.readPending=async()=>{await read();f.loseSession();return null;};await assert.rejects(runStandaloneSettlement(f.flow),/SESSION_CHANGED/);assert.deepEqual(f.events,['read']);});
test('session change after POST holds marker and blocks lookup',async()=>{const f=fixture();const submit=f.flow.submit;f.flow.submit=async()=>{const a=await submit();f.loseSession();return a;};await assert.rejects(runStandaloneSettlement(f.flow),/SESSION_CHANGED/);assert.ok(f.marker());assert.ok(!f.events.includes('lookup'));});
test('session change after receipt prevents marker release',async()=>{const f=fixture();const lookup=f.flow.lookup;f.flow.lookup=async()=>{const r=await lookup();f.loseSession();return r;};await assert.rejects(runStandaloneSettlement(f.flow),/SESSION_CHANGED/);assert.ok(f.marker());});
test('settlement intent cannot use generic cancellation or review',()=>assert.throws(()=>assertGenericFinancialIntent({operationKind:'installment-settlement'}),/SETTLEMENT_REVIEW_REQUIRED/));
test('prior marker kinds remain compatible',()=>{for(const kind of ['upsert','delete',undefined])assert.doesNotThrow(()=>assertGenericFinancialIntent({operationKind:kind}));});

test('input identity cannot change while asynchronous marker is reserved',async()=>{
  const mutable={...item};const f=fixture({item:mutable});const reserve=f.flow.reserve;
  f.flow.reserve=async(...args)=>{const marker=await reserve(...args);mutable.id='other';mutable.patientId='other';mutable.amount=999;return marker;};
  f.flow.submit=async(id,request)=>{assert.equal(id,item.id);assert.equal(request.expectedPatientId,item.patientId);assert.equal(request.expectedAmount,item.amount);assert.ok(Object.isFrozen(request));return ack;};
  f.flow.lookup=async(id)=>{assert.equal(id,item.id);return receipt;};
  await runStandaloneSettlement(f.flow);assert.equal(f.marker(),null);assert.ok(f.events.includes('project'));
});
test('invalid durable operation UUID cannot send request',async()=>{
  const f=fixture();const reserve=f.flow.reserve;
  f.flow.reserve=async(...args)=>({...await reserve(...args),operationId:'not-a-uuid'});
  await assert.rejects(runStandaloneSettlement(f.flow),/INTENT_UNVERIFIED/);assert.ok(f.marker());assert.ok(!f.events.includes('submit'));
});
test('session replacement during reserve prevents POST even when actor is unchanged',async()=>{
  const f=fixture();const reserve=f.flow.reserve;f.flow.reserve=async(...args)=>{const m=await reserve(...args);f.loseSession();return m;};
  await assert.rejects(runStandaloneSettlement(f.flow),/SESSION_CHANGED/);assert.ok(f.marker());assert.ok(!f.events.includes('submit'));
});
test('two concurrent submissions share a single reservation and send at most once',async()=>{
  const f=fixture();let sent=0;const submit=f.flow.submit;f.flow.submit=async(...args)=>{sent++;return submit(...args);};
  const result=await Promise.allSettled([runStandaloneSettlement(f.flow),runStandaloneSettlement(f.flow)]);
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);assert.equal(sent,1);
});
