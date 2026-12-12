import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSnapshotPersistenceQueue} from '../src/lib/snapshotPersistenceQueue.ts';
import {recoverPendingPatients,canRecoverPendingPatient} from '../src/lib/pendingPatientRecovery.ts';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const setup=()=>{let current=true;const calls=[],results=[];const q=createSnapshotPersistenceQueue({initialVersion:'v0',isCurrent:()=>current,write:(payload,version)=>{const gate=deferred();calls.push({payload,version,gate});return gate.promise;},onResult:r=>results.push(r)});return {q,calls,results,invalidate:()=>{current=false;}};};
test('SYNC-037 serializes overlapping saves using only its own successful version',async()=>{const {q,calls,results}=setup();q.offer({n:1});q.offer({n:2});assert.equal(calls.length,1);calls[0].gate.resolve({kind:'committed',version:'v1'});await tick();assert.deepEqual(calls.map(({payload,version})=>({payload,version})),[{payload:{n:1},version:'v0'},{payload:{n:2},version:'v1'}]);calls[1].gate.resolve({kind:'committed',version:'v2'});await tick();assert.equal(results.length,2);});
test('coalesces pending payloads without mutating the in-flight input',async()=>{const {q,calls}=setup();const a={n:1};q.offer(a);a.n=99;q.offer({n:2});const b={n:3};q.offer(b);b.n=100;assert.equal(calls[0].payload.n,1);calls[0].gate.resolve({kind:'committed',version:'v1'});await tick();assert.equal(calls.length,2);assert.equal(calls[1].payload.n,3);calls[1].gate.resolve({kind:'unchanged',version:'v1'});await tick();});
test('external conflict never rebases or retries pending payload',async()=>{const {q,calls,results}=setup();q.offer({n:1});q.offer({n:2});calls[0].gate.resolve({kind:'conflict'});await tick();assert.equal(calls.length,1);assert.deepEqual(results,[{kind:'conflict'}]);assert.equal(q.offer({n:3}),false);});
test('ambiguous storage result stops later writes',async()=>{const {q,calls,results}=setup();q.offer({n:1});q.offer({n:2});calls[0].gate.resolve({kind:'unavailable'});await tick();assert.equal(calls.length,1);assert.deepEqual(results,[{kind:'unavailable'}]);assert.equal(q.offer({n:3}),false);});
test('unmount or actor change invalidates in-flight completion and pending payload',async()=>{const {q,calls,results,invalidate}=setup();q.offer({n:1});q.offer({n:2});invalidate();calls[0].gate.resolve({kind:'committed',version:'v1'});await tick();assert.equal(calls.length,1);assert.deepEqual(results,[]);assert.equal(q.offer({n:3}),false);});
test('explicit stop invalidates completion even with same vault grant',async()=>{const {q,calls,results}=setup();q.offer({n:1});q.stop();calls[0].gate.resolve({kind:'committed',version:'v1'});await tick();assert.deepEqual(results,[]);assert.equal(q.offer({n:2}),false);});
test('write rejection is fail closed',async()=>{let count=0;const result=[];const q=createSnapshotPersistenceQueue({initialVersion:'v0',isCurrent:()=>true,write:async()=>{count++;throw Error('fixture aborted');},onResult:r=>result.push(r)});q.offer({});await tick();assert.equal(count,1);assert.deepEqual(result,[{kind:'unavailable'}]);assert.equal(q.offer({}),false);});
test('unchanged result allows a following legitimate write',async()=>{const {q,calls}=setup();q.offer({n:1});q.offer({n:2});calls[0].gate.resolve({kind:'unchanged',version:'v0'});await tick();assert.equal(calls[1].version,'v0');calls[1].gate.resolve({kind:'committed',version:'v1'});await tick();});
const actor='fixture-actor',scope='fixture-vault';
const patient=(id,extra={})=>({id,fileNumber:id,fullName:'Synthetic patient '+id,phone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:actor,...extra});
const row=(id,extra={})=>({id:'patient:'+id,method:'UPSERT',entityType:'patient',entityId:id,payload:patient(id),ownerUid:actor,vaultScope:scope,revision:'fixture-revision',...extra});
const recover=(base,rows,permission=true)=>recoverPendingPatients(base,rows,actor,scope,permission);
test('SYNC-036 reconstructs a missing pending patient without changing primary records or queue',()=>{const base=[patient('fresh')],rows=[row('offline')];const before=structuredClone(rows);const r=recover(base,rows);assert.deepEqual(r.patients.map(p=>p.id),['fresh','offline']);assert.deepEqual(r.recoveredIds,['offline']);assert.equal(r.reviewCount,0);assert.deepEqual(rows,before);assert.equal(base.length,1);r.patients[1].notes='changed';assert.equal(rows[0].payload.notes,'');});
test('same ID with divergent local values cannot overwrite newer durable patient',()=>{const base=[patient('same',{notes:'newer'})];const r=recover(base,[row('same')]);assert.deepEqual(r.patients,base);assert.equal(r.reviewCount,1);assert.deepEqual(r.recoveredIds,[]);});
test('already identical row is idempotent',()=>{const r=recover([patient('same')],[row('same')]);assert.equal(r.patients.length,1);assert.equal(r.reviewCount,0);});
for(const [name,extra] of [['blocked',{blockedReason:'forbidden'}],['foreign actor',{ownerUid:'other'}],['foreign vault',{vaultScope:'other'}],['delete',{method:'DELETE'}],['malformed',{payload:{id:'p'}}],['mismatched id',{payload:patient('other')}],['missing revision',{revision:''}],['foreign creator',{payload:patient('p',{createdByUid:'other'})}],['archived',{payload:patient('p',{archivedAt:'2026-01-01'})}],['wrong logical id',{id:'patient:other'}]])test('rejects '+name,()=>{const r=recover([],[row('p',extra)]);assert.deepEqual(r.patients,[]);assert.equal(r.reviewCount,1);});
test('duplicate patient mutation is held for review',()=>{const r=recover([],[row('p'),row('p',{method:'DELETE'})]);assert.deepEqual(r.patients,[]);assert.equal(r.reviewCount,2);});
test('denied recovery permission means no recovery',()=>{assert.deepEqual(recover([],[row('p')],false).patients,[]);});
test('financial record is never turned into patient',()=>{assert.deepEqual(recover([],[row('p',{entityType:'financial'})]).patients,[]);});

// QA-PERMISSION-173: these inputs exercise the same guard used by ClinicProvider.
for(const [name,staff,allowed] of [
 ['active admin',{active:true,role:'admin',permissions:[]},true],
 ['active doctor with write',{active:true,role:'doctor',permissions:['patients_write']},true],
 ['active secretary with write',{active:true,role:'secretary',permissions:['patients_write']},true],
 ['active assistant with write',{active:true,role:'assistant',permissions:['patients_write']},true],
 ['active secretary without write',{active:true,role:'secretary',permissions:[]},false],
 ['obsolete fixture permission',{active:true,role:'secretary',permissions:['patients_view']},false],
 ['unrelated finance permission',{active:true,role:'doctor',permissions:['finance_view']},false],
 ['inactive admin',{active:false,role:'admin',permissions:['patients_write']},false],
 ['inactive secretary',{active:false,role:'secretary',permissions:['patients_write']},false],
 ['unknown role',{active:true,role:'unknown',permissions:['patients_write']},false],
 ['malformed permissions',{active:true,role:'assistant',permissions:null},false],
 ['email alias is not an admin grant',{active:true,role:'secretary',permissions:[],email:'owner@example.invalid'},false],
])test('QA-PERMISSION-173 '+name,()=>{
 const permit=canRecoverPendingPatient(staff);
 assert.equal(permit,allowed);
 assert.deepEqual(recover([],[row('p')],permit).recoveredIds,allowed?['p']:[]);
});
