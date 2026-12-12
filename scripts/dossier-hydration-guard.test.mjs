import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

// Execute the actual provider callback, not a copy of its implementation.
// Inject React/state/transport dependencies; this is NOT a mounted provider/browser E2E.
const source=readFileSync(new URL('../src/context/ClinicContext.tsx',import.meta.url),'utf8');
const start=source.indexOf('  const hydratePatientDossier = useCallback(');
const end=source.indexOf('  const hasPermission = useCallback(',start);
assert.ok(start>=0&&end>start,'provider callback anchors missing');
const body=stripTypeScriptTypes('function build(){\n'+source.slice(start,end)+'\nreturn hydratePatientDossier;\n}',{mode:'strip'});
function fixture(){
  let online=true,actor='fixture-actor',scope='fixture-scope',calls=0,clock=100000,google={emailVerified:true},staff={id:'fixture-staff'},vault=true;
  const changes=[],revision={current:'r1'},at={current:new Map()},counts={current:new Map()},generation={current:new Map()};
  const dossierRenderKey={},dossierLifetimeRef={current:{key:dossierRenderKey}};
  const localSnapshotLoadRef={current:Promise.resolve(true)};
  const response=()=>({patient:{id:'p1'},appointments:[],treatments:[],financials:[],labOrders:[],implants:[],messages:[],attachmentsCount:7,consentsCount:3});
  let fetcher=async()=>response();
  const dossierQueueEpochRef={current:0},dossierQueueWritesRef={current:0};
  let readStatus=async()=>({pending:0,blocked:0,unassigned:0});
  const applied=[],queued=[];let deferUpdates=false;
  const setter=name=>fn=>{changes.push(name);const apply=()=>{const prev=[];if(typeof fn==='function'&&fn(prev)!==prev)applied.push(name);};if(deferUpdates)queued.push(apply);else apply();};
  const deps={useCallback:fn=>fn,dossierRenderKey,dossierLifetimeRef,localSnapshotLoadRef,firebaseUser:google,actorUid:actor,cacheScope:scope,auth:{get currentUser(){return google;}},getCurrentClinicActorUid:()=>actor,getClinicCacheScope:()=>scope,getStaffPasswordSessionUser:()=>staff,captureClinicVaultGuard:()=>()=>vault,navigator:{get onLine(){return online;}},Date:{now:()=>clock},hydratedDossierAtRef:at,hydratedDossierCountsRef:counts,hydratedDossierGenerationRef:generation,lastSqlRevisionRef:revision,dossierQueueEpochRef,dossierQueueWritesRef,idbReadOutboxSnapshot:async()=>({generation:null,...await readStatus()}),fetchPatientDossierSql:async(...args)=>{calls++;return fetcher(...args);},mergeById:(a,b)=>[...a,...b],unpackPatientItem:x=>x,unpackFinancialItem:x=>x,setPatients:setter('patients'),setAppointments:setter('appointments'),setTreatments:setter('treatments'),setFinancials:setter('financials'),setLabOrders:setter('labOrders'),setImplants:setter('implants'),setMessages:setter('messages')};
  const hydrate=new Function(...Object.keys(deps),body+'\nreturn build();')(...Object.values(deps));
  return {hydrate,response,changes,revision,localSnapshotLoadRef,get calls(){return calls;},offline:()=>{online=false;},advance:n=>{clock+=n;},fetch:fn=>{fetcher=fn;},changeScope:()=>{scope='other-scope';},changeActor:()=>{actor='other-actor';},loseVault:()=>{vault=false;},applied,defer:()=>{deferUpdates=true;},flush:()=>{queued.splice(0).forEach(fn=>fn());},generation,dossierLifetimeRef,dossierQueueEpochRef,dossierQueueWritesRef,readStatus:fn=>{readStatus=fn;}};
}
const expected={attachmentsCount:7,consentsCount:3};
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};}
// The new queue read is asynchronous; explicitly observe transport entry before
// mutating scope/revision or issuing a competing request. No assertion removed.
async function enteredFetch(f){for(let i=0;i<20&&f.calls===0;i++)await Promise.resolve();assert.equal(f.calls,1,'initial transport must have started');}
test('MD-TST-017B-C07-C2A-001 offline must not return cached counts as current',async()=>{
  const f=fixture();assert.deepEqual(await f.hydrate('p1'),expected);
  f.offline();assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,1);
});
test('MD-TST-017B-C07-C2A-002 failed request must not suppress immediate successful retry',async()=>{
  const f=fixture();f.fetch(async()=>{throw Error('synthetic transport loss');});
  assert.equal(await f.hydrate('p1'),null);f.fetch(async()=>f.response());
  assert.deepEqual(await f.hydrate('p1'),expected);assert.equal(f.calls,2);
});
test('MD-TST-017B-C07-C2A-003 wrong patient response must never mutate shared state',async()=>{
  const f=fixture();f.fetch(async()=>({...f.response(),patient:{id:'p2'}}));
  assert.equal(await f.hydrate('p1'),null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-004 revision changed during fetch rejects old response',async()=>{
  const f=fixture(),d=deferred();f.fetch(()=>d.promise);
  const pending=f.hydrate('p1');await enteredFetch(f);assert.equal(f.calls,1);f.revision.current='r2';d.resolve(f.response());
  assert.equal(await pending,null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-005 permission scope changed during fetch rejects old response',async()=>{
  const f=fixture(),d=deferred();f.fetch(()=>d.promise);
  const pending=f.hydrate('p1');await enteredFetch(f);assert.equal(f.calls,1);f.changeScope();d.resolve(f.response());
  assert.equal(await pending,null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-006 failed refresh must not return formerly successful counts',async()=>{
  const f=fixture();assert.deepEqual(await f.hydrate('p1'),expected);f.advance(13000);
  f.fetch(async()=>{throw Error('synthetic transport loss');});
  assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,2);
});

test('MD-TST-017B-C07-C2A-007 newest request wins for the same patient',async()=>{
  const f=fixture(),d=deferred();f.fetch(()=>d.promise);const old=f.hydrate('p1');await enteredFetch(f);
  f.fetch(async()=>({...f.response(),attachmentsCount:8}));assert.deepEqual(await f.hydrate('p1'),{attachmentsCount:8,consentsCount:3});
  d.resolve(f.response());assert.equal(await old,null);assert.deepEqual(f.applied,['patients']);assert.equal(f.calls,2);
});
test('MD-TST-017B-C07-C2A-008 foreign scoped row rejects whole response',async()=>{
  const f=fixture();f.fetch(async()=>({...f.response(),financials:[{id:'f1',patientId:'p2'}]}));
  assert.equal(await f.hydrate('p1'),null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-009 deferred state updater rechecks revision',async()=>{
  const f=fixture();f.defer();assert.deepEqual(await f.hydrate('p1'),expected);
  f.revision.current='r2';f.flush();assert.deepEqual(f.applied,[]);
});
test('MD-TST-017B-C07-C2A-010 zero counts remain valid and new request fetches again',async()=>{
  const f=fixture();f.fetch(async()=>({...f.response(),attachmentsCount:0,consentsCount:0}));
  assert.deepEqual(await f.hydrate('p1'),{attachmentsCount:0,consentsCount:0});
  assert.deepEqual(await f.hydrate('p1'),{attachmentsCount:0,consentsCount:0});assert.equal(f.calls,2);
});
test('MD-TST-017B-C07-C2A-011 lost vault blocks response',async()=>{
  const f=fixture(),d=deferred();f.fetch(()=>d.promise);const pending=f.hydrate('p1');await enteredFetch(f);
  f.loseVault();d.resolve(f.response());assert.equal(await pending,null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-012 request generations stay bounded',async()=>{
  const f=fixture();f.offline();for(let i=0;i<300;i++)assert.equal(await f.hydrate('patient-'+i),null);
  assert.ok(f.generation.current.size<=128);assert.equal(f.calls,0);
});

// Supplemental extracted-callback controls for the committed lifetime dependency.
test('MD-TST-017B-C07-C2A-017 invalidated lifetime blocks deferred state application',async()=>{
  const f=fixture();f.defer();assert.deepEqual(await f.hydrate('p1'),expected);
  f.dossierLifetimeRef.current=null;f.flush();assert.deepEqual(f.applied,[]);
  assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,1);
});
test('MD-TST-017B-C07-C2A-018 changed committed render key blocks retained callback before transport',async()=>{
  const f=fixture();f.dossierLifetimeRef.current={key:{}};
  assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,0);assert.deepEqual(f.changes,[]);
});

test('MD-TST-017B-C07-C2B-OUTBOX-006 provider queue epoch invalidates deferred state and empty-queue ABA',async()=>{
 const f=fixture(),d=deferred();f.fetch(()=>d.promise);const old=f.hydrate('p1');await enteredFetch(f);
 f.dossierQueueEpochRef.current+=2;d.resolve(f.response());
 assert.equal(await old,null);assert.deepEqual(f.changes,[]);
 f.fetch(async()=>f.response());f.defer();assert.deepEqual(await f.hydrate('p1'),expected);
 f.dossierQueueEpochRef.current++;f.flush();assert.deepEqual(f.applied,[]);
});
test('MD-TST-017B-C07-C2B-OUTBOX-007 queue read failure must fail closed before and after transport',async()=>{
 const f=fixture();f.readStatus(async()=>{throw Error('synthetic queue read failure');});
 assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,0);assert.deepEqual(f.changes,[]);
 let reads=0;f.readStatus(async()=>{if(++reads===2)throw Error('synthetic post-fetch read failure');return {pending:0,blocked:0,unassigned:0};});
 assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,1);assert.deepEqual(f.changes,[]);
});

test('MD-TST-017B-C07-C2B-RACE-003 changed durable marker rejects clean post-fetch queue',async()=>{
 const f=fixture();let reads=0;f.readStatus(async()=>({pending:0,blocked:0,unassigned:0,generation:++reads===1?null:'changed-marker'}));
 assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,1);assert.deepEqual(f.changes,[]);
 f.readStatus(async()=>({pending:0,blocked:0,unassigned:0,generation:'changed-marker'}));
 assert.deepEqual(await f.hydrate('p1'),expected);assert.equal(f.calls,2);
});

// CONTINUITY 175: explicit local-read precondition, not a bypass in production.
test('MD-HYDRATION-175 extracted callback waits for pending local read',async()=>{
 const f=fixture(),gate=deferred();f.localSnapshotLoadRef.current=gate.promise;
 const pending=f.hydrate('p1');for(let i=0;i<20;i++)await Promise.resolve();
 assert.equal(f.calls,0);gate.resolve(true);assert.deepEqual(await pending,expected);assert.equal(f.calls,1);
});
test('MD-HYDRATION-175 extracted callback rejects failed local read',async()=>{
 const f=fixture();f.localSnapshotLoadRef.current=Promise.resolve(false);
 assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,0);assert.deepEqual(f.changes,[]);
});
test('MD-HYDRATION-175 extracted callback rejects replacement load generation',async()=>{
 const f=fixture(),gate=deferred();f.localSnapshotLoadRef.current=gate.promise;
 const pending=f.hydrate('p1');f.localSnapshotLoadRef.current=Promise.resolve(true);gate.resolve(true);
 assert.equal(await pending,null);assert.equal(f.calls,0);assert.deepEqual(f.changes,[]);
});
test('MD-HYDRATION-175 extracted callback rejects revoked vault during local read',async()=>{
 const f=fixture(),gate=deferred();f.localSnapshotLoadRef.current=gate.promise;
 const pending=f.hydrate('p1');f.loseVault();gate.resolve(true);
 assert.equal(await pending,null);assert.equal(f.calls,0);assert.deepEqual(f.changes,[]);
});

 // Execute exact deletion callbacks with injected confirmation, state and transport.
 // This is an extracted-callback test, not a real admin login or UI confirmation E2E.
function extractDelete(name,next,deps){
 const a=source.indexOf('  const '+name+' = useCallback(');
 const b=source.indexOf('  const '+next+' = useCallback(',a);
 assert.ok(a>=0&&b>a);
 const code=stripTypeScriptTypes('function build(){\n'+source.slice(a,b)+'\nreturn '+name+';\n}',{mode:'strip'});
 return new Function(...Object.keys(deps),code+'\nreturn build();')(...Object.values(deps));
}
function deletionFixture({online=true,confirmed=true}={}){
 const f=fixture();
 const original={id:'p1',fullName:'Synthetic patient',fileNumber:'p1',phone:''};
 let patients=[original],archived=[],total=1,locks=0,alerts=[],calls=0,notices=[],confirmOptions,valid=true;
 const google={emailVerified:true};
 let transport=async()=>({ok:true,revision:'r2',serverTime:'2026-01-01'});
 class SqlDeleteLockedError extends Error{}
 class SqlForbiddenError extends Error{}
 const held=new Map();let reservationFails=false;
 const deps={useCallback:fn=>fn,isAdminUser:true,actorUid:'actor',cacheScope:'scope',patientDeleteBarrierRef:{current:new Set()},
 dossierLifetimeRef:f.dossierLifetimeRef,captureClinicVaultGuard:()=>()=>valid,getCurrentClinicActorUid:()=> 'actor',getClinicCacheScope:()=> 'scope',getStaffPasswordSessionUser:()=>null,auth:{currentUser:google},
 reservePatientDelete:async id=>{if(reservationFails||held.has(id))throw Error('FIXTURE_RESERVATION_BLOCK');const key='op:'+id;held.set(id,key);return key;},rejectPatientDelete:async(id,key)=>{if(held.get(id)!==key)throw Error('FIXTURE_CONFLICT');held.delete(id);},showSecurityAlert:x=>alerts.push(x),ENTITY_TYPE_MAP:{patients:'patient'},firebaseUser:google,navigator:{onLine:online},enqueueActorOutbox:async()=>{throw Error('UNEXPECTED_QUEUE');},refreshOutboxCount:async()=>{},setHasPendingCloudWrites:()=>{},deleteSqlEntity:async(...args)=>{calls++;return transport(...args);},lastSqlRevisionRef:f.revision,lastSqlSyncTimeRef:{current:null},SqlDeleteLockedError,SqlForbiddenError,db:null,dossierQueueEpochRef:f.dossierQueueEpochRef,dossierQueueWritesRef:f.dossierQueueWritesRef};
 const deleteDocCloud=extractDelete('deleteDocCloud','upsertPatient',deps);
 const deletePatient=extractDelete('deletePatient','upsertAppointment',{...deps,patients,deleteDocCloud,totalCloudPatients:total,requestTwoStepConfirmation:async opts=>{confirmOptions=opts;return confirmed;},assertCanDelete:()=>true,actorUid:'actor',cacheScope:'scope',dossierLifetimeRef:f.dossierLifetimeRef,captureClinicVaultGuard:()=>()=>valid,getCurrentClinicActorUid:()=> 'actor',getClinicCacheScope:()=> 'scope',getStaffPasswordSessionUser:()=>null,auth:{currentUser:google},showCommittedNotice:(...args)=>notices.push(args),lockDeleteNow:async()=>{locks++;},toPersianDigits:x=>x,createBackupRef:{current:async()=>{}},setArchivedPatients:fn=>{archived=fn(archived);},setPatients:fn=>{patients=fn(patients);},setTotalCloudPatients:fn=>{total=fn(total);}});
 return {f,original,deleteDocCloud,deletePatient,forbid:()=>{transport=async()=>{throw new SqlForbiddenError('fixture forbidden');};},fail:()=>{transport=async()=>{throw Error('fixture transport failure');};},transport:fn=>{transport=fn;},get calls(){return calls;},state:()=>({patients,archived,total}),get locks(){return locks;},alerts,notices,get confirmOptions(){return confirmOptions;},invalidate:()=>{valid=false;},failReservation:()=>{reservationFails=true;}};
}
test('MD-TST-017B-C07-C2B-DELETE-001 rejected patient deletion must preserve active dossier and count',async()=>{
 const x=deletionFixture();x.forbid();await x.deletePatient('p1');
 assert.equal(x.calls,1);assert.equal(x.locks,1);
 assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});
});
test('MD-TST-017B-C07-C2B-DELETE-002 unknown online deletion outcome must not report success',async()=>{
 const x=deletionFixture();x.fail();
 assert.equal(await x.deleteDocCloud('patients','p1'),false);assert.equal(x.calls,1);
});
test('MD-TST-017B-C07-C2B-DELETE-003 in-flight online delete invalidates stale dossier response',async()=>{
 const x=deletionFixture(),d=deferred();x.transport(()=>d.promise);
 const deletion=x.deleteDocCloud('patients','p1');for(let i=0;i<20&&!x.calls;i++)await Promise.resolve();assert.equal(x.calls,1);
 const result=await x.f.hydrate('p1');
 d.resolve({ok:true,revision:'r2',serverTime:'2026-01-01'});
 assert.equal(await deletion,true);
 assert.equal(result,null);assert.deepEqual(x.f.changes,[]);
});

test('MD-TST-017B-C07-C2B-DELETE-004 archive only after valid acknowledgement and deferred notice',async()=>{
 const x=deletionFixture(),d=deferred();x.transport(()=>d.promise);
 const action=x.deletePatient('p1');for(let i=0;i<20&&!x.calls;i++)await Promise.resolve();
 assert.equal(x.calls,1);assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});
 assert.equal(x.confirmOptions.deferCommittedNotice,true);assert.equal(x.confirmOptions.resolveOnCancel,true);assert.deepEqual(x.notices,[]);
 d.resolve({ok:true,revision:'r2',serverTime:'2026-01-01'});await action;
 const state=x.state();assert.deepEqual(state.patients,[]);assert.equal(state.total,0);assert.equal(state.archived.length,1);assert.equal(state.archived[0].id,'p1');assert.equal(x.notices.length,1);assert.equal(x.locks,1);
});
test('MD-TST-017B-C07-C2B-DELETE-005 malformed acknowledgement preserves patient and emits no success',async()=>{
 const x=deletionFixture();x.transport(async()=>({ok:false,revision:'r2',serverTime:'2026-01-01'}));await x.deletePatient('p1');
 assert.equal(x.calls,1);assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});assert.deepEqual(x.notices,[]);assert.ok(x.alerts.length);assert.equal(x.locks,1);
});
test('MD-TST-017B-C07-C2B-DELETE-006 offline patient archive refused without queue or state change',async()=>{
 const x=deletionFixture({online:false});await x.deletePatient('p1');
 assert.equal(await x.deleteDocCloud('patients','p1'),false);
 assert.equal(x.calls,0);assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});assert.deepEqual(x.notices,[]);
});
test('MD-TST-017B-C07-C2B-DELETE-007 cancelled confirmation never sends delete or shows success',async()=>{
 const x=deletionFixture({confirmed:false});await x.deletePatient('p1');
 assert.equal(x.calls,0);assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});assert.deepEqual(x.notices,[]);assert.equal(x.locks,1);
});
test('MD-TST-017B-C07-C2B-DELETE-008 old vault response cannot archive into changed session',async()=>{
 const x=deletionFixture(),d=deferred();x.transport(()=>d.promise);
 const action=x.deletePatient('p1');for(let i=0;i<20&&!x.calls;i++)await Promise.resolve();assert.equal(x.calls,1);
 x.invalidate();d.resolve({ok:true,revision:'r2',serverTime:'2026-01-01'});await action;
 assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});assert.deepEqual(x.notices,[]);assert.equal(x.locks,0);
});

 
// Follow-up RED: no retry after ambiguous or malformed acknowledgement, and no concurrent duplicate.
// Extracted callbacks with synthetic transport only; durable reload and server receipts require separate coverage.
test('MD-TST-017B-C07-C2B-DELETE-011 unknown outcome blocks another request for the same patient',async()=>{
 const x=deletionFixture();x.fail();
 assert.equal(await x.deleteDocCloud('patients','p1'),false);
 x.transport(async()=>({ok:true,revision:'r3',serverTime:'2026-01-01'}));
 const retried=await x.deleteDocCloud('patients','p1');
 assert.equal(x.calls,1,'ambiguous first request must not be sent again');
 assert.equal(retried,false);
});
test('MD-TST-017B-C07-C2B-DELETE-012 malformed acknowledgement blocks retry for the same patient',async()=>{
 const x=deletionFixture();x.transport(async()=>({ok:false,revision:'r2',serverTime:'2026-01-01'}));
 assert.equal(await x.deleteDocCloud('patients','p1'),false);
 x.transport(async()=>({ok:true,revision:'r3',serverTime:'2026-01-01'}));
 const retried=await x.deleteDocCloud('patients','p1');
 assert.equal(x.calls,1,'malformed acknowledgement must leave an unresolved deletion');
 assert.equal(retried,false);
});
test('MD-TST-017B-C07-C2B-DELETE-013 concurrent requests for same patient must send once',async()=>{
 const x=deletionFixture(),d=deferred();x.transport(()=>d.promise);
 const first=x.deleteDocCloud('patients','p1');
 const second=x.deleteDocCloud('patients','p1');
 d.resolve({ok:true,revision:'r2',serverTime:'2026-01-01'});
 const results=await Promise.all([first,second]);
 assert.equal(x.calls,1,'parallel same-target deletion must not duplicate transport');
 assert.deepEqual(results,[true,false]);
});

test('MD-TST-017B-C07-C2B-DELETE-014 explicit forbidden rejection permits a fresh authorized request',async()=>{
 const x=deletionFixture();x.forbid();
 assert.equal(await x.deleteDocCloud('patients','p1'),false);
 x.transport(async()=>({ok:true,revision:'r3',serverTime:'2026-01-01'}));
 assert.equal(await x.deleteDocCloud('patients','p1'),true);assert.equal(x.calls,2);
});
test('MD-TST-017B-C07-C2B-DELETE-015 ambiguous target does not block a different patient',async()=>{
 const x=deletionFixture();x.fail();
 assert.equal(await x.deleteDocCloud('patients','p1'),false);
 x.transport(async()=>({ok:true,revision:'r3',serverTime:'2026-01-01'}));
 assert.equal(await x.deleteDocCloud('patients','p2'),true);assert.equal(x.calls,2);
});
test('MD-TST-017B-C07-C2B-DELETE-016 acknowledged target remains guarded against stale repeat',async()=>{
 const x=deletionFixture();
 assert.equal(await x.deleteDocCloud('patients','p1'),true);
 assert.equal(await x.deleteDocCloud('patients','p1'),false);assert.equal(x.calls,1);
});

test('MD-TST-017B-C07-C2B-DELETE-020 storage reservation failure blocks transport and preserves patient',async()=>{
 const x=deletionFixture();x.failReservation();await x.deletePatient('p1');
 assert.equal(x.calls,0);assert.deepEqual(x.state(),{patients:[x.original],archived:[],total:1});assert.deepEqual(x.notices,[]);assert.ok(x.alerts.length);
});
