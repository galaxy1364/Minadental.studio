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

test('SSE-026C real PostgreSQL concurrency fixture', {timeout:90000},async t=>{
 const clients=[];
 try {
 const a=await connect();clients.push(a);const b=await connect();clients.push(b);const o=await connect();clients.push(o);
 const ident=(await q(o,`SELECT current_database() db,current_user usr,host(inet_server_addr()) ip,
 (SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg_%') custom,
 (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')) objects`)).rows[0];
 assert.equal(ident.db,'minadental_test_sync_feed');assert.equal(ident.usr,'fixture_user');assert.equal(ident.ip,expectedServerIp);assert.equal(ident.custom,0);assert.equal(ident.objects,0);
 console.log('PostgreSQL:',(await q(o,'SHOW server_version')).rows[0].server_version);
 await o.query(await readFile(new URL('./sse026b-ledger-candidate.sql',import.meta.url),'utf8'));
 await o.query(await readFile(new URL('./sse026b-postgres-fixture.sql',import.meta.url),'utf8'));
 await q(o,`CREATE TABLE md_sync_candidate.fixture_entity(id text PRIMARY KEY,clinic_id text NOT NULL,archived boolean NOT NULL DEFAULT false,marker text NOT NULL)`);
 await q(o,`CREATE TRIGGER fixture_capture AFTER INSERT OR UPDATE OR DELETE ON md_sync_candidate.fixture_entity FOR EACH ROW EXECUTE FUNCTION md_sync_candidate.capture_row('patient')`);
 await t.test('uncommitted entity and ledger hidden; commit exposes both',async()=>{
  await q(a,'BEGIN');try{await write(a,'vis-a','vis');assert.equal(await count(o,'vis'),0);assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='vis-a'")).rows[0].n,0);await q(a,'COMMIT');assert.deepEqual(await seqs(o,'vis'),['1']);assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='vis-a'")).rows[0].n,1);}finally{await rollback(a);}
 });
 await t.test('same clinic second writer blocks; different clinic commits concurrently',async()=>{
  await q(a,'BEGIN');await q(b,'BEGIN');let pending;
  try{await write(a,'ord-a','ord');pending=settle(write(b,'ord-b','ord'));await blocked(o,b.processID,a.processID);await write(o,'ind-a','ind');assert.deepEqual(await seqs(o,'ind'),['1']);assert.equal(await count(o,'ord'),0);await q(a,'COMMIT');const result=await pending;assert.ifError(result.error);assert.deepEqual(await seqs(o,'ord'),['1']);await q(b,'COMMIT');assert.deepEqual(await seqs(o,'ord'),['1','2']);}finally{await rollback(a);if(pending)await pending;await rollback(b);}
 });
 await t.test('rollback releases waiting writer without sequence gap',async()=>{
  await q(a,'BEGIN');await q(b,'BEGIN');let pending;
  try{await write(a,'rb-a','rb');pending=settle(write(b,'rb-b','rb'));await blocked(o,b.processID,a.processID);await q(a,'ROLLBACK');assert.ifError((await pending).error);await q(b,'COMMIT');assert.deepEqual(await seqs(o,'rb'),['1']);assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='rb-a'")).rows[0].n,0);}finally{await rollback(a);if(pending)await pending;await rollback(b);}
 });
 await t.test('savepoint and rollback leave no orphan ledger entry',async()=>{
  await q(a,'BEGIN');try{await write(a,'sp-a','sp');await q(a,'SAVEPOINT discarded');await write(a,'sp-b','sp');await q(a,'ROLLBACK TO SAVEPOINT discarded');await q(a,'COMMIT');assert.deepEqual(await seqs(o,'sp'),['1']);}finally{await rollback(a);}
 });
 await t.test('late ledger lock can deadlock with existing entity row lock: reproduce hazard',async()=>{
  await write(o,'dead-a','dead');await write(o,'dead-b','dead');await q(a,'BEGIN');await q(b,'BEGIN');let pa,pb;
  try{await q(a,"SELECT id FROM md_sync_candidate.fixture_entity WHERE id='dead-a' FOR UPDATE");await q(b,"SELECT id FROM md_sync_candidate.fixture_entity WHERE id='dead-b' FOR UPDATE");await q(a,"UPDATE md_sync_candidate.fixture_entity SET marker='a' WHERE id='dead-a'");pb=settle(q(b,"UPDATE md_sync_candidate.fixture_entity SET marker='b' WHERE id='dead-b'"));await blocked(o,b.processID,a.processID);pa=settle(q(a,"UPDATE md_sync_candidate.fixture_entity SET marker='a2' WHERE id='dead-b'"));const first=await Promise.race([pa.then(r=>({c:a,r})),pb.then(r=>({c:b,r}))]);assert.equal(first.r.error?.code,'40P01','expect actual deadlock detection, not timeout');await rollback(first.c);const other=first.c===a?await pb:await pa;assert.ifError(other.error);}finally{await Promise.all([rollback(a),rollback(b)]);if(pa)await pa;if(pb)await pb;}
  assert.deepEqual(await seqs(o,'dead'),['1','2']);
 });
 await t.test('financial-like receipt and ledger both roll back on duplicate operation',async()=>{
  await q(o,'CREATE TABLE md_sync_candidate.fixture_receipt(operation_id text PRIMARY KEY, entity_id text NOT NULL)');
  await q(a,'BEGIN');try{await write(a,'fin-a','fin');await q(a,"INSERT INTO md_sync_candidate.fixture_receipt VALUES('op-1','fin-a')");await q(a,'COMMIT');}finally{await rollback(a);}
  await q(b,'BEGIN');try{await write(b,'fin-b','fin');await assert.rejects(q(b,"INSERT INTO md_sync_candidate.fixture_receipt VALUES('op-1','fin-b')"),{code:'23505'});}finally{await rollback(b);}
  assert.deepEqual(await seqs(o,'fin'),['1']);assert.equal((await q(o,'SELECT count(*)::int n FROM md_sync_candidate.fixture_receipt')).rows[0].n,1);assert.equal((await q(o,"SELECT count(*)::int n FROM md_sync_candidate.fixture_entity WHERE id='fin-b'")).rows[0].n,0);
 });
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
});
