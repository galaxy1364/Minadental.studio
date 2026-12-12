// Run in a disposable local PostgreSQL instance only. Copy this directory under
// the checkout so Node resolves the existing pg dependency. Never use production.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isIP} from 'node:net';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

assert.equal(process.env.MD_SYNC_FIXTURE_ONLY, '1');
assert.equal(process.env.SQL_HOST, '127.0.0.1');
assert.equal(process.env.SQL_DB_NAME, 'minadental_test_sync_feed');
assert.equal(process.env.SQL_USER, 'fixture_user');
assert.equal(process.env.SQL_PASSWORD, 'fixture-only-postgres-password');
for (const k of ['DATABASE_URL','PGHOST','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGSSLMODE']) assert.ok(!process.env[k], `Unexpected ${k}`);
const expectedServerIp=process.env.MD_SYNC_FIXTURE_SERVER_IP||'127.0.0.1';
assert.equal(isIP(expectedServerIp),4,'Expected server IPv4 required');
const {Client} = await import('pg');
const port=Number(process.env.MD_SYNC_FIXTURE_PORT||5432);
assert.ok(Number.isInteger(port)&&port>0&&port<=65535);
const connect=async()=>{const c=new Client({host:'127.0.0.1',port,database:'minadental_test_sync_feed',user:'fixture_user',password:'fixture-only-postgres-password',ssl:false,connectionTimeoutMillis:5000,statement_timeout:8000,query_timeout:10000});await c.connect();return c;};
const q=(c,sql,values=[])=>c.query(sql,values);
const count=async(c,clinic)=>(await q(c,'SELECT count(*)::int n FROM md_sync_candidate.change_log WHERE clinic_id=$1',[clinic])).rows[0].n;
const seqs=async(c,clinic)=>(await q(c,'SELECT seq::text FROM md_sync_candidate.change_log WHERE clinic_id=$1 ORDER BY seq',[clinic])).rows.map(x=>x.seq);
const write=(c,id,clinic)=>q(c,'INSERT INTO md_sync_candidate.fixture_entity VALUES($1,$2,false,$1)',[id,clinic]);
const settle=p=>p.then(value=>({value}),error=>({error}));
async function blocked(observer,pid,blocker){
 for(let i=0;i<100;i++){const r=await q(observer,'SELECT $2::int = ANY(pg_blocking_pids($1::int)) AS blocked',[pid,blocker]);if(r.rows[0].blocked)return;await delay(25);}
 assert.fail(`PID ${pid} did not block on ${blocker}`);
}
async function rollback(c){await q(c,'ROLLBACK').catch(()=>{});}

test('SSE-026D PostgreSQL early writer gate fixture', {timeout:90000},async t=>{
 const clients=[];
 try {
 const a=await connect();clients.push(a);const b=await connect();clients.push(b);const o=await connect();clients.push(o);
 const ident=(await q(o,`SELECT current_database() db,current_user usr,host(inet_server_addr()) ip,
 (SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg_%') custom,
 (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')) objects`)).rows[0];
 assert.equal(ident.db,'minadental_test_sync_feed');assert.equal(ident.usr,'fixture_user');assert.equal(ident.ip,expectedServerIp);assert.equal(ident.custom,0);assert.equal(ident.objects,0);
 console.log('PostgreSQL:',(await q(o,'SHOW server_version')).rows[0].server_version);
 await o.query(await readFile(new URL('./sse026b-ledger-candidate.sql',import.meta.url),'utf8'));
 await o.query(await readFile(new URL('./sse026d-early-lock-candidate.sql',import.meta.url),'utf8'));
 await q(o,`CREATE TABLE md_sync_candidate.fixture_entity(id text PRIMARY KEY,clinic_id text NOT NULL,archived boolean NOT NULL DEFAULT false,marker text NOT NULL)`);
 await q(o,`CREATE TRIGGER fixture_capture AFTER INSERT OR UPDATE OR DELETE ON md_sync_candidate.fixture_entity FOR EACH ROW EXECUTE FUNCTION md_sync_candidate.capture_row('patient')`);
 const gate=(c,clinic)=>q(c,'SELECT md_sync_candidate.lock_clinic_writer($1)',[clinic]);
 const begin=async(c,clinic)=>{await q(c,'BEGIN');await gate(c,clinic);};
 const seed=async(id,clinic)=>{await begin(o,clinic);try{await write(o,id,clinic);await q(o,'COMMIT');}finally{await rollback(o);}};
 await t.test('missing gate rejects change and no orphan entity or ledger remains',async()=>{
  await assert.rejects(write(a,'ungated','gate-a'),/CLINIC_WRITER_GATE_REQUIRED/);
  assert.equal(await count(o,'gate-a'),0);
  assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='ungated'")).rows[0].n,0);
 });
 await t.test('wrong clinic gate cannot authorize fixture write',async()=>{
  await begin(a,'wrong-a');try{await assert.rejects(write(a,'wrong','wrong-b'),/CLINIC_WRITER_GATE_REQUIRED/);}finally{await rollback(a);}
  assert.equal(await count(o,'wrong-b'),0);
 });
 await t.test('transaction gate expires after commit and rollback',async()=>{
  await begin(a,'expire');await write(a,'exp-1','expire');await q(a,'COMMIT');
  await assert.rejects(write(a,'exp-2','expire'),/CLINIC_WRITER_GATE_REQUIRED/);
  await begin(a,'expire');await q(a,'ROLLBACK');
  await assert.rejects(write(a,'exp-3','expire'),/CLINIC_WRITER_GATE_REQUIRED/);
  assert.deepEqual(await seqs(o,'expire'),['1']);
 });
 await t.test('same clinic writer waits at gate before row lock; other clinic proceeds',async()=>{
  await seed('lock-a','order');await seed('lock-b','order');
  await begin(a,'order');await q(b,'BEGIN');let pending;
  try{await q(a,"SELECT id FROM md_sync_candidate.fixture_entity WHERE id='lock-a' FOR UPDATE");
   pending=settle(gate(b,'order'));await blocked(o,b.processID,a.processID);
   // A can still acquire B's would-be row: B is stopped at the first gate.
   await q(a,"UPDATE md_sync_candidate.fixture_entity SET marker='changed-a' WHERE id IN ('lock-a','lock-b')");
   await seed('lock-other','independent');assert.deepEqual(await seqs(o,'independent'),['1']);
   await q(a,'COMMIT');assert.ifError((await pending).error);
   await q(b,"UPDATE md_sync_candidate.fixture_entity SET marker='changed-b' WHERE id='lock-b'");await q(b,'COMMIT');
   assert.deepEqual(await seqs(o,'order'),['1','2','3','4','5']);
  }finally{await rollback(a);if(pending)await pending;await rollback(b);}
 });
 await t.test('rollback releases gate and preserves atomic ledger sequence',async()=>{
  await begin(a,'rollback');await q(b,'BEGIN');let pending;
  try{await write(a,'roll-a','rollback');pending=settle(gate(b,'rollback'));await blocked(o,b.processID,a.processID);
   await q(a,'ROLLBACK');assert.ifError((await pending).error);await write(b,'roll-b','rollback');await q(b,'COMMIT');
   assert.deepEqual(await seqs(o,'rollback'),['1']);
   assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='roll-a'")).rows[0].n,0);
  }finally{await rollback(a);if(pending)await pending;await rollback(b);}
 });
 await t.test('duplicate receipt rolls back entity and ledger with early gate',async()=>{
  await q(o,'CREATE TABLE md_sync_candidate.fixture_receipt(operation_id text PRIMARY KEY, entity_id text NOT NULL)');
  await begin(a,'receipt');try{await write(a,'rec-a','receipt');await q(a,"INSERT INTO md_sync_candidate.fixture_receipt VALUES('same','rec-a')");await q(a,'COMMIT');}finally{await rollback(a);}
  await begin(b,'receipt');try{await write(b,'rec-b','receipt');await assert.rejects(q(b,"INSERT INTO md_sync_candidate.fixture_receipt VALUES('same','rec-b')"),{code:'23505'});}finally{await rollback(b);}
  assert.deepEqual(await seqs(o,'receipt'),['1']);
  assert.equal((await q(o,'SELECT count(*)::int n FROM md_sync_candidate.fixture_receipt')).rows[0].n,1);
  assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='rec-b'")).rows[0].n,0);
 });
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
});
