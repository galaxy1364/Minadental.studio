import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverStandaloneSettlement} from '../src/lib/standaloneSettlementRecovery.mjs';
const key='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
const sourceId='fixture-source', paymentId='settlement-'+'a'.repeat(64), reviewToken='b'.repeat(64), date='1405-09-18';
function fixture(){
  let current=true,marker={phase:'pending',operationKind:'installment-settlement',operationId:key,entityId:sourceId},events=[];
  const v={status:'committed',reviewed:false,operationId:key,sourceId,reviewToken,source:{id:sourceId,patientId:'fixture-patient',patientName:'Synthetic',kind:'installment',status:'paid',installmentPaidCount:1,installmentTotalCount:1,amount:120,dueDateKey:date},payment:{id:paymentId,patientId:'fixture-patient',kind:'payment',status:'paid',amount:120,paymentMethod:'card',issueDateKey:date,dueDateKey:date},receipt:{operationId:key,sourceId,paymentId,amount:120,settledDateKey:date,committedAt:'2026-12-11T00:00:00Z'}};
  const opts={isCurrent:()=>current,readPending:async()=>marker,review:async(s,k,t)=>{events.push(t?'confirm':'preview');assert.equal(s,sourceId);assert.equal(k,key);if(t)assert.equal(t,reviewToken);return structuredClone({...v,reviewed:!!t});},ask:async(shown)=>{events.push('ask');assert.equal(shown.amount,120);assert.ok(Object.isFrozen(shown));return true;},close:async k=>{assert.equal(k,key);events.push('close');marker=null;}};
  return {opts,v,events,marker:()=>marker,replace:m=>{marker=m;},lose:()=>{current=false;}};
}
const run=f=>recoverStandaloneSettlement(f.opts);
function held(f){assert.ok(f.marker());assert.ok(!f.events.includes('close'));}
test('C04-001 explicit review, exact confirm and close only',async()=>{const f=fixture();assert.deepEqual(await run(f),{status:'reviewed'});assert.deepEqual(f.events,['preview','ask','confirm','close']);assert.equal(f.marker(),null);});
test('C04-002 no pending is read only',async()=>{const f=fixture();f.replace(null);assert.deepEqual(await run(f),{status:'no-pending'});assert.deepEqual(f.events,[]);});
test('C04-003 cancel preserves hold',async()=>{const f=fixture();f.opts.ask=async()=>false;assert.deepEqual(await run(f),{status:'cancelled'});held(f);assert.deepEqual(f.events,['preview']);});
test('C04-004 other kind rejected before network',async()=>{const f=fixture();f.replace({...f.marker(),operationKind:'delete'});await assert.rejects(run(f),/INTENT_UNVERIFIED/);held(f);assert.deepEqual(f.events,[]);});
test('C04-005 missing receipt key holds',async()=>{const f=fixture();delete f.v.receipt.operationId;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('C04-006 wrong patient holds',async()=>{const f=fixture();f.v.payment.patientId='other';await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('C04-007 inconsistent amount holds',async()=>{const f=fixture();f.v.payment.amount++;await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('C04-008 marker replacement while dialog open holds new marker',async()=>{const f=fixture();f.opts.ask=async()=>{f.replace({...f.marker(),operationId:other});return true;};await assert.rejects(run(f),/INTENT_UNVERIFIED/);held(f);assert.deepEqual(f.events,['preview']);});
test('C04-009 session lost while dialog open holds',async()=>{const f=fixture();f.opts.ask=async()=>{f.lose();return true;};await assert.rejects(run(f),/SESSION_CHANGED/);held(f);});
test('C04-010 lost confirm response holds',async()=>{const f=fixture();const old=f.opts.review;f.opts.review=async(...a)=>{if(a[2])throw Error('network');return old(...a);};await assert.rejects(run(f),/network/);held(f);});
test('C04-011 mismatched confirmed token holds',async()=>{const f=fixture();const old=f.opts.review;f.opts.review=async(...a)=>{const r=await old(...a);if(a[2])r.reviewToken='c'.repeat(64);return r;};await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('C04-012 altered confirmed snapshot holds',async()=>{const f=fixture();const old=f.opts.review;f.opts.review=async(...a)=>{const r=await old(...a);if(a[2])r.source.patientName='changed';return r;};await assert.rejects(run(f),/EVIDENCE_UNVERIFIED/);held(f);});
test('C04-013 session lost after confirm holds',async()=>{const f=fixture();const old=f.opts.review;f.opts.review=async(...a)=>{const r=await old(...a);if(a[2])f.lose();return r;};await assert.rejects(run(f),/SESSION_CHANGED/);held(f);});
test('C04-014 storage close fails without success',async()=>{const f=fixture();f.opts.close=async()=>{throw Error('quota');};await assert.rejects(run(f),/quota/);held(f);});
test('C04-015 marker replacement after confirm holds',async()=>{const f=fixture();const old=f.opts.review;f.opts.review=async(...a)=>{const r=await old(...a);if(a[2])f.replace({...f.marker(),operationId:other});return r;};await assert.rejects(run(f),/INTENT_UNVERIFIED/);held(f);});
