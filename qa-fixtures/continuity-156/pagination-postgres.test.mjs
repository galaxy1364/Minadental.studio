import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {isIP} from 'node:net';
import {validatePage} from './change-feed-page.mjs';
assert.equal(process.env.MD_SYNC_FIXTURE_ONLY,'1');
assert.equal(process.env.SQL_HOST,'127.0.0.1');
assert.equal(process.env.SQL_USER,'fixture_user');
assert.equal(process.env.SQL_DB_NAME,'minadental_test_sync_feed');
assert.equal(process.env.SQL_PASSWORD,'fixture-only-postgres-password');
for(const k of ['DATABASE_URL','PGHOST','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGSSLMODE'])assert.ok(!process.env[k]);
const ip=process.env.MD_SYNC_FIXTURE_SERVER_IP;assert.equal(isIP(ip),4);
const port=Number(process.env.MD_SYNC_FIXTURE_PORT);assert.ok(Number.isInteger(port)&&port>0&&port<=65535);
const {Client}=await import('pg');
const q=(c,s,p=[])=>c.query(s,p);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
const connect=async()=>{let c=new Client({host:'127.0.0.1',port,user:'fixture_user',database:'minadental_test_sync_feed',password:'fixture-only-postgres-password',ssl:false,statement_timeout:8000,connectionTimeoutMillis:5000});await c.connect();return c};
test('SSE-026G PostgreSQL paging fixture',{timeout:60000},async t=>{
 const clients=[];
 try{
 const r=await connect();clients.push(r);const w=await connect();clients.push(w);
 const ident=(await q(r,`SELECT current_database() db,current_user usr,host(inet_server_addr()) ip,current_setting('server_version') version,(SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg_%') custom,(SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')) objects`)).rows[0];
 assert.deepEqual([ident.db,ident.usr,ident.ip,ident.custom,ident.objects],['minadental_test_sync_feed','fixture_user',ip,0,0]);assert.match(ident.version,/^16\./);console.log('PostgreSQL:',ident.version);
 await q(r,await file('./sse026b-ledger-candidate.sql'));const sql=await file('./read-page-fixture.sql');
 const append=(c,clinic,id,op='invalidate')=>q(c,`SELECT md_sync_candidate.append_change($1,'patient',$2,$3)`,[clinic,id,op]);
 const page=async(clinic,after='0',upper=null,limit=300)=>{let v=(await q(r,sql,[clinic,after,upper,limit])).rows[0];return {raw:v,result:validatePage({...v,after,upper,limit})}};
 await t.test('empty clinic returns zero cursor',async()=>{assert.deepEqual((await page('empty')).result,{upper:'0',next:'0',complete:true})});
 await t.test('301 changes and new commit during paging',async()=>{await q(w,"SELECT md_sync_candidate.append_change('bulk','patient','f-'||i::text,'invalidate') FROM generate_series(1,301) i");let p=await page('bulk');assert.equal(p.raw.rows.length,300);assert.equal(p.result.upper,'301');await append(w,'bulk','new');let n=await page('bulk',p.result.next,p.result.upper);assert.equal(n.raw.head,'302');assert.equal(n.raw.rows[0].entityId,'f-301');assert.equal(n.result.next,'301');assert.equal(n.result.complete,true);assert.equal((await page('bulk','301')).raw.rows[0].entityId,'new')});
 await t.test('uncommitted rows and clock invisible until commit',async()=>{await q(w,'BEGIN');try{await append(w,'visibility','v');assert.equal((await page('visibility')).result.next,'0');await q(w,'COMMIT');assert.equal((await page('visibility')).result.next,'1')}finally{await q(w,'ROLLBACK')}});
 await t.test('rollback leaves no page gap',async()=>{await q(w,'BEGIN');try{await append(w,'rollback','discard');await q(w,'ROLLBACK')}finally{await q(w,'ROLLBACK')}await append(w,'rollback','keep');let p=await page('rollback');assert.equal(p.result.next,'1');assert.equal(p.raw.rows[0].entityId,'keep')});
 await t.test('clinic isolation and delete marker',async()=>{await append(w,'clinic-a','a');await append(w,'clinic-b','b','delete');let p=await page('clinic-b');assert.deepEqual(p.raw.rows,[{seq:'1',entityType:'patient',entityId:'b',operation:'delete'}]);assert.equal((await page('clinic-a')).raw.rows[0].entityId,'a')});
 await t.test('bigint exact decimal strings beyond JS safe integer',async()=>{await q(w,"INSERT INTO md_sync_candidate.clinic_clock VALUES('large',9007199254740992)");await append(w,'large','a');await append(w,'large','b');let p=await page('large','9007199254740992');assert.deepEqual(p.raw.rows.map(x=>x.seq),['9007199254740993','9007199254740994']);assert.equal(p.result.next,'9007199254740994')});
 await t.test('missing ledger row fails closed',async()=>{await append(w,'gap','a');await append(w,'gap','b');await q(w,"DELETE FROM md_sync_candidate.change_log WHERE clinic_id='gap' AND seq=1");await assert.rejects(page('gap'),/CHANGE_FEED_GAP/)});
 await t.test('cursor past head and invalid fixed upper rejected',async()=>{await assert.rejects(page('clinic-a','2'),/CURSOR_OUT_OF_RANGE/);await assert.rejects(page('clinic-a','0','2'),/CURSOR_OUT_OF_RANGE/)});
 }finally{await Promise.allSettled(clients.map(c=>c.end()))}
});
