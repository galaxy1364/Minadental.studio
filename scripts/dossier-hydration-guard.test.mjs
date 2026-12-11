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
  const response=()=>({patient:{id:'p1'},appointments:[],treatments:[],financials:[],labOrders:[],implants:[],messages:[],attachmentsCount:7,consentsCount:3});
  let fetcher=async()=>response();
  const setter=name=>fn=>{changes.push(name); if(typeof fn==='function')fn([]);};
  const deps={useCallback:fn=>fn,firebaseUser:google,actorUid:actor,cacheScope:scope,auth:{get currentUser(){return google;}},getCurrentClinicActorUid:()=>actor,getClinicCacheScope:()=>scope,getStaffPasswordSessionUser:()=>staff,captureClinicVaultGuard:()=>()=>vault,navigator:{get onLine(){return online;}},Date:{now:()=>clock},hydratedDossierAtRef:at,hydratedDossierCountsRef:counts,hydratedDossierGenerationRef:generation,lastSqlRevisionRef:revision,fetchPatientDossierSql:async(...args)=>{calls++;return fetcher(...args);},mergeById:(a,b)=>[...a,...b],unpackPatientItem:x=>x,unpackFinancialItem:x=>x,setPatients:setter('patients'),setAppointments:setter('appointments'),setTreatments:setter('treatments'),setFinancials:setter('financials'),setLabOrders:setter('labOrders'),setImplants:setter('implants'),setMessages:setter('messages')};
  const hydrate=new Function(...Object.keys(deps),body+'\nreturn build();')(...Object.values(deps));
  return {hydrate,response,changes,revision,get calls(){return calls;},offline:()=>{online=false;},advance:n=>{clock+=n;},fetch:fn=>{fetcher=fn;},changeScope:()=>{scope='other-scope';},changeActor:()=>{actor='other-actor';}};
}
const expected={attachmentsCount:7,consentsCount:3};
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};}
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
  const pending=f.hydrate('p1');assert.equal(f.calls,1);f.revision.current='r2';d.resolve(f.response());
  assert.equal(await pending,null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-005 permission scope changed during fetch rejects old response',async()=>{
  const f=fixture(),d=deferred();f.fetch(()=>d.promise);
  const pending=f.hydrate('p1');assert.equal(f.calls,1);f.changeScope();d.resolve(f.response());
  assert.equal(await pending,null);assert.deepEqual(f.changes,[]);
});
test('MD-TST-017B-C07-C2A-006 failed refresh must not return formerly successful counts',async()=>{
  const f=fixture();assert.deepEqual(await f.hydrate('p1'),expected);f.advance(13000);
  f.fetch(async()=>{throw Error('synthetic transport loss');});
  assert.equal(await f.hydrate('p1'),null);assert.equal(f.calls,2);
});
