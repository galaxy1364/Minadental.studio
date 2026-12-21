import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import {createServer} from 'node:http';
import {runStandaloneSettlement} from '../src/lib/standaloneSettlementFlow.mjs';
import {recoverStandaloneSettlement} from '../src/lib/standaloneSettlementRecovery.mjs';

// No production credentials, no remote hosts, no reused databases.
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'CI-only fixture suite');
assert.equal(process.env.MINADENTAL_ISOLATED_DB_TEST, '1');
assert.equal(process.env.SQL_HOST, '127.0.0.1');
assert.equal(process.env.SQL_USER, 'fixture_user');
assert.equal(process.env.SQL_DB_NAME, 'minadental_test_security');
assert.equal(process.env.SQL_PASSWORD, 'fixture-only-postgres-password');
assert.ok(!process.env.PGHOST && !process.env.PGSERVICE && !process.env.DATABASE_URL);
const { pool } = await import('../src/db/index.ts');
const repo = await import('../src/db/clinicRepo.ts');
const { verifyStaffSessionToken } = await import('../src/lib/staffSession.ts');
const clinic = 'minadental_main';
const adminEmail = 'admin@fixture.invalid', doctorEmail = 'doctor@fixture.invalid';
const adminPassword = randomBytes(18).toString('hex'), doctorPassword = randomBytes(18).toString('hex');
const adminId = 'synthetic-admin', doctorId = 'synthetic-doctor';
let child;
let childExit;
const base = 'http://127.0.0.1:39147';
const headers = token => ({Authorization:'Bearer '+token,'Content-Type':'application/json'});
async function request(path, {token, method='GET', body}={}) {
  return fetch(base+path,{method,headers:token?headers(token):{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
}
async function login(email,password,status=200) {
  const r=await request('/api/auth/staff-login',{method:'POST',body:{identifier:email,password}});
  assert.equal(r.status,status);
  const data=await r.json();
  if(status!==200)return null;
  assert.equal(data.ok,true); assert.equal(typeof data.token,'string');
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.ok(!Object.hasOwn(data.staff,'credentialVersion'));
  return data.token;
}
async function revision(token,status=200) {
  const r=await request('/api/sql/revision',{token});
  assert.equal(r.status,status);
  await r.text();
}
async function openStream(token) {
  const abort = new AbortController();
  const timer = setTimeout(()=>abort.abort(),35000);
  try {
    const r=await fetch(base+'/api/sql/events',{headers:headers(token),signal:abort.signal});
    assert.equal(r.status,200); assert.match(r.headers.get('content-type'),/text\/event-stream/);
    const reader=r.body.getReader(), decoder=new TextDecoder();
    let buffer='';
    while (!buffer.includes('\n\n')) {
      const chunk=await reader.read(); assert.equal(chunk.done,false);
      buffer+=decoder.decode(chunk.value,{stream:true});
    }
    const first=JSON.parse(buffer.split('\n\n')[0].slice(6));
    assert.equal(first.type,'connected');assert.ok(!Object.hasOwn(first,'actorEmail'));
    return {reader,close:()=>{clearTimeout(timer);abort.abort();}};
  } catch(e) {clearTimeout(timer);abort.abort();throw e;}
}
async function expectStreamClosed(stream) {
  // Heartbeats already queued may arrive before the close; require a clean EOF.
  try { for (;;) { const r=await stream.reader.read(); if(r.done)return; } }
  finally {stream.close();}
}
async function getPrefs() {
  const r=await pool.query('SELECT reminder_prefs_json FROM clinics WHERE clinic_id=$1',[clinic]);
  return JSON.parse(r.rows[0].reminder_prefs_json);
}
async function resetPassword(staffId,newPassword,ctx) {
  return repo.setStaffPasswordSql({staffId,newPassword,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
}
test('isolated PostgreSQL + production staff HTTP lifecycle', {timeout:180000}, async t=>{
  try {
    const check=await pool.query('SELECT current_database() db, current_user usr, inet_server_addr()::text addr');
    assert.equal(check.rows[0].db,'minadental_test_security');
    assert.equal(check.rows[0].usr,'fixture_user');
    const empty=await pool.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'");
    assert.equal(empty.rows[0].n,0,'Refuse a non-empty DB; never reset an existing clinic');
    await pool.query(await readFile(new URL('./fixtures/security-integration-schema.sql',import.meta.url),'utf8'));
    const migration=await readFile(new URL('../src/db/migrations/014_revoked_staff_sessions.sql',import.meta.url),'utf8');
    await pool.query(migration);await pool.query(migration);
    const receiptMigration=await readFile(new URL('../src/db/migrations/015_financial_operation_receipts.sql',import.meta.url),'utf8');
    await pool.query(receiptMigration);await pool.query(receiptMigration);
    const cancellationMigration=await readFile(new URL('../src/db/migrations/016_financial_operation_cancellations.sql',import.meta.url),'utf8');
    await pool.query(cancellationMigration);await pool.query(cancellationMigration);
    const kindMigration=await readFile(new URL('../src/db/migrations/017_financial_operation_kind.sql',import.meta.url),'utf8');
    await pool.query(kindMigration);await pool.query(kindMigration);
    const settlementMigration=await readFile(new URL('../src/db/migrations/018_financial_installment_settlements.sql',import.meta.url),'utf8');
    await pool.query(settlementMigration);await pool.query(settlementMigration);
    const identityMigration=await readFile(new URL('../src/db/migrations/019_settlement_operation_identity.sql',import.meta.url),'utf8');
    await pool.query(identityMigration);await pool.query(identityMigration);
    const archiveMigration=await readFile(new URL('../src/db/migrations/020_patient_archive_receipts.sql',import.meta.url),'utf8');
    await pool.query(archiveMigration);await pool.query(archiveMigration);
    const archiveVersionMigration=await readFile(new URL('../src/db/migrations/021_patient_archive_version.sql',import.meta.url),'utf8');
    await pool.query(archiveVersionMigration);await pool.query(archiveVersionMigration);
    await t.test('reviewed migration applied twice; expected revocation columns exist',async()=>{
      const rows=await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name='revoked_staff_sessions' ORDER BY column_name");
      assert.deepEqual(rows.rows.map(x=>x.column_name),['expires_at','revoked_at','session_id','staff_id']);
    });
    await pool.query('INSERT INTO clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) VALUES($1,$2,$3,$4)',[clinic,'Synthetic test clinic',adminEmail,JSON.stringify({securityLock:{strictAdminOnlyEdit:true}})]);
    for(const [id,email,role] of [[adminId,adminEmail,'admin'],[doctorId,doctorEmail,'doctor']]){
      await pool.query('INSERT INTO staff_members(id,clinic_id,name,email,role,share_model,permissions_json) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,clinic,id,email,role,'percent',JSON.stringify(['patients_view'])]);
    }
    const ctx=await repo.assertClinicStaffAccess(adminEmail);
    assert.equal(ctx.staff.role,'admin');
    await resetPassword(adminId,adminPassword,ctx);
    await resetPassword(doctorId,doctorPassword,ctx);
    // Child sees only fixture credentials and no external-provider secrets.
    const childEnv={PATH:process.env.PATH,HOME:process.env.HOME,SQL_HOST:'127.0.0.1',SQL_USER:'fixture_user',SQL_PASSWORD:'fixture-only-postgres-password',SQL_DB_NAME:'minadental_test_security',NODE_ENV:'production',PORT:'39147',STAFF_SESSION_SECRET:process.env.STAFF_SESSION_SECRET,GEMINI_API_KEY:'synthetic-unused-key'};
    child=spawn(process.execPath,['--import','tsx','server.ts'],{env:childEnv,stdio:['ignore','ignore','pipe']});
    childExit=once(child,'exit');
    let ready=false;
    for(let i=0;i<60;i++){
      if(child.exitCode!==null)break;
      try{const r=await fetch(base+'/api/health',{signal:AbortSignal.timeout(500)});if(r.ok){ready=true;break;}}catch{}
      await delay(250);
    }
    assert.ok(ready,'Production server did not start');
    const admin=await login(adminEmail,adminPassword);
    const a=await login(doctorEmail,doctorPassword),b=await login(doctorEmail,doctorPassword);
    const ca=verifyStaffSessionToken(a),cb=verifyStaffSessionToken(b);
    assert.ok(ca&&cb);assert.notEqual(ca.sessionId,cb.sessionId);
    await t.test('real HTTP login and two independent doctor sessions',async()=>{
      await revision(a);await revision(b);await login(doctorEmail,'invalid-fixture-password',401);
      const r=await request('/api/auth/staff-password',{token:b,method:'POST',body:{staffId:adminId,newPassword:'unauthorized-change'}});
      assert.equal(r.status,403);await r.text();
    });
    await t.test('logout persists revocation, closes active SSE, leaves second session valid',async()=>{
      const stream=await openStream(a);
      try{
        for(let i=0;i<2;i++){const r=await request('/api/auth/staff-logout',{token:a,method:'POST'});assert.equal(r.status,200);await r.text();}
        await expectStreamClosed(stream);
        await revision(a,401);await revision(b);
        const row=await pool.query('SELECT staff_id FROM revoked_staff_sessions WHERE session_id=$1',[ca.sessionId]);
        assert.equal(row.rowCount,1);assert.equal(row.rows[0].staff_id,doctorId);
        assert.equal(await repo.isStaffSessionCurrentSql(ca),false);
        assert.equal(await repo.isStaffSessionCurrentSql(cb),true);
      }finally{stream.close();}
    });
    const newPassword=randomBytes(18).toString('hex');
    await t.test('real concurrent catalog update and password reset preserve both changes',async()=>{
      const before=await getPrefs();
      await Promise.all([
        resetPassword(doctorId,newPassword,ctx),
        repo.updateClinicCatalogsSql({reminderPrefs:{integrationMarker:'catalog-kept',staffCredentials:{[doctorId]:before.staffCredentials[doctorId]}},actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx})
      ]);
      const prefs=await getPrefs();assert.equal(prefs.integrationMarker,'catalog-kept');
      assert.notEqual(prefs.staffCredentials[doctorId].saltHex,before.staffCredentials[doctorId].saltHex);
      assert.deepEqual(prefs.staffCredentials[adminId],before.staffCredentials[adminId]);
      await revision(b,401);await revision(admin);
      await login(doctorEmail,doctorPassword,401);
    });
    const current=await login(doctorEmail,newPassword);
    await t.test('server rejects guarantee return, reclassification and reduction without changing stored row',async()=>{
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,'fixture','Synthetic patient')",['fixture-patient',clinic]);
      await pool.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key,status,check_number) VALUES('fixture-guarantee',$1,'fixture-patient','Synthetic patient','guarantee_check','Synthetic guarantee',120000,'1405/09/18','pending','fixture-check')",[clinic]);
      const g={id:'fixture-guarantee',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'guarantee_check',title:'Synthetic guarantee',amount:120000,dueDateKey:'1405/09/18',status:'pending',checkNumber:'fixture-check'};
      const before=(await pool.query("SELECT * FROM financial_items WHERE id='fixture-guarantee'")).rows[0];
      for(const record of [{...g,status:'returned'},{...g,kind:'check'},{...g,amount:1},{...g,patientId:'wrong-patient'},{...g,sayadiStatus:'replaced'}]){
        const r=await request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record}});
        assert.equal(r.status,409);assert.equal((await r.json()).code,'CONFLICT_GUARANTEE_REVIEW_REQUIRED');
      }
      await assert.rejects(repo.deleteEntitySql({entityType:'financial',id:g.id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_GUARANTEE_REVIEW_REQUIRED/);
      assert.deepEqual((await pool.query("SELECT * FROM financial_items WHERE id='fixture-guarantee'")).rows[0],before);
    });

    await t.test('integrity audit is admin only and cannot authorize release',async()=>{
      const endpoint='/api/sql/financials/integrity-audit';
      for(const token of [undefined,current]){
        const r=await request(endpoint,{token});
        assert.equal(r.status,token?403:401);
        const body=await r.json();assert.ok(!Object.hasOwn(body,'sources'));
      }
      const doctorCtx=await repo.assertClinicStaffAccess(doctorEmail);
      await assert.rejects(repo.getFinancialIntegrityAuditSql(doctorCtx),/FORBIDDEN_PERMISSION/);
      const r=await request(endpoint,{token:admin});
      assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
      const body=await r.json();
      assert.equal(body.releaseAuthorized,false);
      assert.equal(body.sources.length,3);
      assert.ok(body.sources.every(x=>x.unlinked===0&&x.orphan===0&&x.wrong_clinic===0));
      assert.equal(body.sources.find(x=>x.source==='treatments').total,0);
    });
    await t.test('full SQL snapshot classifies financial and clinical ownership beyond UI pagination without changing rows',async()=>{
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name,archived_at) VALUES ('audit-archived',$1,'same','Synthetic patient',now()),('audit-other','other-clinic','same','Synthetic patient',null)",[clinic]);
      const rows=[
        ['audit-empty','','payment',10,'paid'],
        ['audit-space','   ','check',10,'pending'],
        ['audit-malformed',' fixture-patient','check',10,'pending'],
        ['audit-orphan','audit-missing','installment',10,'pending'],
        ['audit-arch','audit-archived','payment',10,'paid'],
        ['audit-cross','audit-other','check',10,'pending'],
        ['audit-expense','','expense',10,'paid'],
        ['audit-value','fixture-patient','unknown',0,'unknown']
      ];
      for(const [id,pid,kind,amount,status] of rows){
        await pool.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key,status) VALUES($1,$2,$3,'Synthetic patient',$4,'Synthetic audit',$5,'1405/09/18',$6)",[id,clinic,pid,kind,amount,status]);
      }
      await pool.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key,status) SELECT 'audit-page-'||n,$1,'fixture-patient','Synthetic patient','payment','Synthetic page',1,'1405/09/18','paid' FROM generate_series(1,305) n",[clinic]);
      await pool.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key,status) VALUES('audit-foreign-row','other-clinic','','Synthetic outside','payment','Synthetic outside',0,'1405/09/18','paid')");
      await pool.query("INSERT INTO treatments VALUES ('audit-t1',$1,'fixture-patient'),('audit-t2',$1,'audit-missing'),('audit-t3',$1,''),('audit-t4','other-clinic','')",[clinic]);
      await pool.query("INSERT INTO implant_cases VALUES ('audit-i1',$1,'audit-other'),('audit-i2',$1,'audit-archived')",[clinic]);
      const snapshot=async()=> (await pool.query("SELECT md5(COALESCE(string_agg(to_jsonb(f)::text,',' ORDER BY id),'')) AS hash FROM financial_items f")).rows[0].hash;
      const before=await snapshot();
      const r=await request('/api/sql/financials/integrity-audit',{token:admin});
      assert.equal(r.status,200);
      const body=await r.json();
      assert.equal(body.releaseAuthorized,false);
      assert.deepEqual(body.sources,[
        {source:'financials',total:314,unlinked:2,malformed:1,orphan:1,archived:1,wrong_clinic:1,invalid_financial_value:1},
        {source:'implants',total:2,unlinked:0,malformed:0,orphan:0,archived:1,wrong_clinic:1,invalid_financial_value:0},
        {source:'treatments',total:3,unlinked:1,malformed:0,orphan:1,archived:0,wrong_clinic:0,invalid_financial_value:0}
      ]);
      assert.doesNotMatch(JSON.stringify(body),/fixture-patient|Synthetic patient|audit-other/);
      assert.equal(await snapshot(),before);
    });

    await t.test('ordinary financial writes reject invalid owners and preserve canonical patient name',async()=>{
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES('finance-other-patient',$1,'other','Synthetic second patient')",[clinic]);
      const payment={id:'finance-owner-test',patientId:'fixture-patient',patientName:'Untrusted display name',kind:'payment',title:'Synthetic payment',amount:100,dueDateKey:'1405/09/18',status:'paid'};
      const save=record=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record}});
      for(const patientId of ['', ' fixture-patient','audit-missing','audit-other','audit-archived',42]){
        const res=await save({...payment,patientId});assert.equal(res.status,400);assert.equal((await res.json()).code,'INVALID_FINANCIAL_PATIENT');
      }
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id='finance-owner-test'")).rows[0].n,0);
      const ok=await save(payment);assert.equal(ok.status,200);await ok.text();
      const get=async()=> (await pool.query("SELECT * FROM financial_items WHERE id='finance-owner-test'")).rows[0];
      const before=await get();assert.equal(before.patient_id,'fixture-patient');assert.equal(before.patient_name,'Synthetic patient');
      const change=await save({...payment,patientId:'finance-other-patient'});assert.equal(change.status,409);assert.equal((await change.json()).code,'CONFLICT_FINANCIAL_OWNER');
      assert.deepEqual(await get(),before);
      const noPermission=await request('/api/sql/entity',{method:'POST',token:current,body:{entityType:'financial',record:{...payment,id:'finance-denied'}}});assert.equal(noPermission.status,403);await noPermission.text();
    });
    await t.test('linked treatment and guarantee references must belong to the same patient and clinic',async()=>{
      await pool.query("INSERT INTO treatments VALUES ('finance-other-treatment',$1,'finance-other-patient')",[clinic]);
      const p={id:'finance-ref-test',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'installment',title:'Synthetic installment',amount:100,dueDateKey:'1405/09/18',status:'pending'};
      const save=record=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record}});
      for(const record of [
        {...p,linkedTreatmentId:'finance-other-treatment'},
        {...p,linkedTreatmentId:'audit-t4'},
        {...p,linkedTreatmentId:'missing-treatment'},
        {...p,guaranteeCheckId:'finance-owner-test'},
        {...p,guaranteeCheckId:'audit-foreign-row'},
        {...p,guaranteeCheckId:p.id},
        {...p,guaranteeCheckId:' fixture-guarantee'}
      ]){
        const res=await save(record);assert.equal(res.status,400);assert.equal((await res.json()).code,'INVALID_FINANCIAL_REFERENCE');
      }
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id='finance-ref-test'")).rows[0].n,0);
      const res=await save({...p,linkedTreatmentId:'audit-t1',guaranteeCheckId:'fixture-guarantee'});assert.equal(res.status,200);await res.text();
      const saved=(await pool.query("SELECT notes FROM financial_items WHERE id='finance-ref-test'")).rows[0].notes;
      assert.match(saved,/"linkedTreatmentId":"audit-t1"/);assert.match(saved,/"guaranteeCheckId":"fixture-guarantee"/);
    });
    await t.test('clinic expense and zero-amount shift close retain their ownerless workflow',async()=>{
      const record={id:'finance-shift-test',patientId:'',patientName:'Synthetic staff',kind:'expense',subType:'shift_close',title:'Synthetic shift close',amount:0,dueDateKey:'1405/09/18',status:'paid'};
      const res=await request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record}});
      assert.equal(res.status,200);await res.text();
      const row=(await pool.query("SELECT patient_id,patient_name,amount FROM financial_items WHERE id='finance-shift-test'")).rows[0];
      assert.deepEqual(row,{patient_id:'',patient_name:'Synthetic staff',amount:0});
    });

    await t.test('financial metadata round trips through SQL and HTTP, with valid lab and purchase links',async()=>{
      await pool.query("INSERT INTO lab_orders VALUES ('meta-lab',$1,'fixture-patient'),('meta-lab-other',$1,'finance-other-patient'),('meta-lab-cross','other-clinic','fixture-patient')",[clinic]);
      const prefs=await getPrefs();
      await pool.query('UPDATE clinics SET reminder_prefs_json=$1 WHERE clinic_id=$2',[JSON.stringify({...prefs,purchaseOrders:[{id:'meta-po',supplierName:'Synthetic vendor'}]}),clinic]);
      const save=record=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record}});
      const p={id:'meta-lab-fin',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic lab',amount:100,dueDateKey:'1405/09/18',status:'paid',linkedLabOrderId:'meta-lab',notes:'Synthetic note'};
      for(const linkedLabOrderId of ['meta-lab-other','meta-lab-cross','missing-lab']){
        const res=await save({...p,linkedLabOrderId});assert.equal(res.status,400);assert.equal((await res.json()).code,'INVALID_FINANCIAL_REFERENCE');
      }
      const expense={id:'meta-po-fin',patientId:'',patientName:'Synthetic vendor',kind:'expense',title:'Synthetic purchase',amount:200,dueDateKey:'1405/09/18',status:'paid',linkedPurchaseOrderId:'meta-po',vendorName:'Synthetic vendor',notes:'Synthetic purchase note'};
      const bad=await save({...expense,linkedPurchaseOrderId:'missing-po'});assert.equal(bad.status,400);await bad.text();
      for(const record of [p,expense]){const res=await save(record);assert.equal(res.status,200);await res.text();}
      const search=await request('/api/sql/financials/search?q=Synthetic%20purchase',{token:admin});assert.equal(search.status,200);
      const restored=(await search.json()).financials.find(x=>x.id===expense.id);
      assert.equal(restored.linkedPurchaseOrderId,'meta-po');assert.equal(restored.vendorName,'Synthetic vendor');assert.equal(restored.notes,'Synthetic purchase note');
      const searchLab=await request('/api/sql/financials/search?q=Synthetic%20lab',{token:admin});assert.equal(searchLab.status,200);
      assert.equal((await searchLab.json()).financials.find(x=>x.id===p.id).linkedLabOrderId,'meta-lab');
      const before=(await pool.query("SELECT * FROM financial_items WHERE id='meta-po-fin'")).rows[0];
      const omit=await save({...expense,linkedPurchaseOrderId:undefined});assert.equal(omit.status,409);assert.equal((await omit.json()).code,'CONFLICT_FINANCIAL_METADATA_REVIEW');
      assert.deepEqual((await pool.query("SELECT * FROM financial_items WHERE id='meta-po-fin'")).rows[0],before);
      await pool.query('UPDATE clinics SET reminder_prefs_json=$1 WHERE clinic_id=$2',[JSON.stringify(prefs),clinic]);
    });
    await t.test('malformed stored metadata and injected note markers cannot be silently overwritten or deleted',async()=>{
      const record={id:'meta-corrupt',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic corrupt',amount:100,dueDateKey:'1405/09/18',status:'paid',notes:'Plain note'};
      const save=record=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record}});
      const injected=await save({...record,notes:'Plain note\n[MINADENTAL_FIN_META]:{}'});assert.equal(injected.status,400);assert.equal((await injected.json()).code,'INVALID_FINANCIAL_METADATA');
      const ok=await save(record);assert.equal(ok.status,200);await ok.text();
      for(const corrupt of ['{broken','null','[]','{"guaranteeCheckId":42}']){
        await pool.query("UPDATE financial_items SET notes=$1 WHERE id='meta-corrupt'",['Plain note\n[MINADENTAL_FIN_META]:'+corrupt]);
        const before=(await pool.query("SELECT * FROM financial_items WHERE id='meta-corrupt'")).rows[0];
        const res=await save(record);assert.equal(res.status,409);assert.equal((await res.json()).code,'CONFLICT_FINANCIAL_METADATA_REVIEW');
        await assert.rejects(repo.deleteEntitySql({entityType:'financial',id:record.id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_FINANCIAL_METADATA_REVIEW/);
        assert.deepEqual((await pool.query("SELECT * FROM financial_items WHERE id='meta-corrupt'")).rows[0],before);
      }
    });

    await t.test('keyed financial upserts commit once across concurrent requests, and receipt is actor scoped',async()=>{
      const operationId=randomUUID();
      const p={id:'operation-payment',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic keyed payment',amount:123,dueDateKey:'1405/09/18',status:'paid'};
      const save=(record,token=admin,key=operationId)=>request('/api/sql/entity',{method:'POST',token,body:{entityType:'financial',record,operationId:key}});
      const responses=await Promise.all([save(p),save(Object.fromEntries(Object.entries(p).reverse()))]);
      const results=[];
      for(const res of responses){assert.equal(res.status,200);results.push(await res.json());}
      assert.deepEqual(results.map(x=>x.replayed).sort(),[false,true]);
      assert.ok(results.every(x=>x.operationId===operationId));
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[p.id])).rows[0].n,1);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='financial' AND entity_id=$1 AND action='UPSERT'",[p.id])).rows[0].n,1);
      const changed=await save({...p,amount:124});assert.equal(changed.status,409);assert.equal((await changed.json()).code,'CONFLICT_FINANCIAL_OPERATION_REUSE');
      const invalid=await save({...p,id:'bad-operation'},admin,'invalid');assert.equal(invalid.status,400);await invalid.text();
      const endpoint='/api/sql/financials/operations/'+operationId;
      const receipt=await request(endpoint,{token:admin});assert.equal(receipt.status,200);assert.equal(receipt.headers.get('cache-control'),'no-store');
      const data=await receipt.json();assert.equal(data.status,'committed');assert.equal(data.entityId,p.id);assert.ok(!Object.hasOwn(data,'requestHash'));
      const denied=await request(endpoint,{token:current});assert.equal(denied.status,403);await denied.text();
      const unknown=await request('/api/sql/financials/operations/'+randomUUID(),{token:admin});assert.equal(unknown.status,404);assert.deepEqual(await unknown.json(),{status:'unknown'});
      assert.equal((await pool.query("SELECT amount FROM financial_items WHERE id=$1",[p.id])).rows[0].amount,123);
    });
    await t.test('financial receipt rolls back with failed audit and a later same-key request can commit',async()=>{
      const operationId=randomUUID();
      const p={id:'operation-rollback',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic rollback',amount:50,dueDateKey:'1405/09/18',status:'paid'};
      const save=()=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record:p,operationId}});
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_reject_financial_operation CHECK (entity_id <> 'operation-rollback') NOT VALID");
      try {const response=await save();assert.equal(response.status,500);await response.text();}
      finally {await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_reject_financial_operation');}
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[p.id])).rows[0].n,0);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_operation_receipts WHERE operation_id=$1",[operationId])).rows[0].n,0);
      const ok=await save();assert.equal(ok.status,200);assert.equal((await ok.json()).replayed,false);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_operation_receipts WHERE operation_id=$1",[operationId])).rows[0].n,1);
    });

    await t.test('financial review uses current SQL row, audits explicit confirmation, rejects stale or missing records',async()=>{
      const operationId=randomUUID();
      const p={id:'review-finance',patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic review',amount:75,dueDateKey:'1405/09/18',status:'paid'};
      const saved=await request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record:p,operationId}});
      assert.equal(saved.status,200);await saved.text();
      const endpoint='/api/sql/financials/operations/'+operationId+'/review';
      const preview=async()=>{const res=await request(endpoint,{token:admin});assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');return res.json();};
      const count=async()=> (await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='financial_operation' AND entity_id=$1 AND action='REVIEW_FINANCIAL_OPERATION'",[operationId])).rows[0].n;
      const before=await preview();assert.equal(before.reviewed,false);assert.equal(before.record.amount,75);assert.equal(await count(),0);
      const denied=await request(endpoint,{token:current});assert.equal(denied.status,403);await denied.text();
      const unknown=await request('/api/sql/financials/operations/'+randomUUID()+'/review',{token:admin});assert.equal(unknown.status,404);await unknown.text();
      await pool.query("UPDATE financial_items SET amount=76 WHERE id=$1",[p.id]);
      const confirm=reviewToken=>request(endpoint,{token:admin,method:'POST',body:{reviewToken}});
      const stale=await confirm(before.reviewToken);assert.equal(stale.status,409);assert.equal((await stale.json()).code,'CONFLICT_FINANCIAL_REVIEW_CHANGED');assert.equal(await count(),0);
      const fresh=await preview();assert.equal(fresh.record.amount,76);
      const rowBefore=(await pool.query("SELECT * FROM financial_items WHERE id=$1",[p.id])).rows[0];
      const ok=await confirm(fresh.reviewToken);assert.equal(ok.status,200);const result=await ok.json();assert.equal(result.reviewed,true);assert.equal(result.record.amount,76);assert.equal(result.operationId,operationId);assert.equal(await count(),1);
      assert.deepEqual((await pool.query("SELECT * FROM financial_items WHERE id=$1",[p.id])).rows[0],rowBefore);
      await pool.query("DELETE FROM financial_items WHERE id=$1",[p.id]);
      const missing=await confirm(fresh.reviewToken);assert.equal(missing.status,409);assert.equal((await missing.json()).code,'CONFLICT_FINANCIAL_REVIEW_MISSING');assert.equal(await count(),1);
    });

    await t.test('unknown financial cancellation is explicit admin-only, durable, idempotent and blocks late submission',async()=>{
      const operationId=randomUUID(), entityId='cancelled-finance';
      const endpoint='/api/sql/financials/operations/'+operationId+'/cancel-uncommitted';
      const cancel=(token=admin,body={entityId,confirm:true})=>request(endpoint,{token,method:'POST',body});
      const p={id:entityId,patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic late payment',amount:10,dueDateKey:'1405/09/18',status:'paid'};
      const save=()=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record:p,operationId}});
      const denied=await cancel(current);assert.equal(denied.status,403);await denied.text();
      const unconfirmed=await cancel(admin,{entityId});assert.equal(unconfirmed.status,400);await unconfirmed.text();
      const first=await cancel();assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'no-store');const result=await first.json();assert.equal(result.status,'cancelled');assert.equal(result.operationId,operationId);
      const again=await cancel();assert.equal(again.status,200);assert.deepEqual(await again.json(),result);
      const changed=await cancel(admin,{entityId:'different',confirm:true});assert.equal(changed.status,409);await changed.text();
      const late=await save();assert.equal(late.status,409);assert.equal((await late.json()).code,'CONFLICT_FINANCIAL_OPERATION_CANCELLED');
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[entityId])).rows[0].n,0);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_id=$1 AND action='CANCEL_UNCOMMITTED_FINANCIAL_OPERATION'",[operationId])).rows[0].n,1);
      const committedKey=randomUUID(), committedId='committed-cannot-cancel';
      const committed=await request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record:{...p,id:committedId},operationId:committedKey}});assert.equal(committed.status,200);await committed.text();
      const conflict=await request('/api/sql/financials/operations/'+committedKey+'/cancel-uncommitted',{token:admin,method:'POST',body:{entityId:committedId,confirm:true}});assert.equal(conflict.status,409);await conflict.text();
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[committedId])).rows[0].n,1);
    });
    await t.test('concurrent cancellation and keyed submission have exactly one winning terminal outcome',async()=>{
      const operationId=randomUUID(), entityId='race-cancel-finance';
      const p={id:entityId,patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic race',amount:15,dueDateKey:'1405/09/18',status:'paid'};
      const [a,b]=await Promise.all([
        request('/api/sql/financials/operations/'+operationId+'/cancel-uncommitted',{token:admin,method:'POST',body:{entityId,confirm:true}}),
        request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record:p,operationId}})
      ]);
      assert.deepEqual([a.status,b.status].sort(),[200,409]);await a.text();await b.text();
      const count=async(table)=> (await pool.query('SELECT count(*)::int n FROM '+table+' WHERE operation_id=$1',[operationId])).rows[0].n;
      const cancellation=await count('financial_operation_cancellations'), receipt=await count('financial_operation_receipts');
      assert.equal(cancellation+receipt,1);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[entityId])).rows[0].n,receipt);
    });

    const fixtureDeletePassword=randomBytes(18).toString('hex');
    const archiveHttpPassword=randomBytes(18).toString('hex');
    await t.test('keyed financial deletion requires unlock, preserves one receipt and never deletes recreated row on replay',async()=>{
      const entityId='keyed-delete-finance', operationId=randomUUID(), upsertKey=randomUUID();
      const p={id:entityId,patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic delete',amount:20,dueDateKey:'1405/09/18',status:'paid'};
      const save=key=>request('/api/sql/entity',{method:'POST',token:admin,body:{entityType:'financial',record:p,operationId:key}});
      const saved=await save(upsertKey);assert.equal(saved.status,200);await saved.text();
      const password=fixtureDeletePassword;
      const set=await request('/api/sql/security/set-password',{method:'POST',token:admin,body:{newPassword:password}});assert.equal(set.status,200);await set.text();
      const endpoint=base+'/api/sql/entity/financial/'+entityId;
      const remove=(key,unlockToken,token=admin)=>fetch(endpoint,{method:'DELETE',headers:{...headers(token),'X-MinaDental-Operation-Id':key,...(unlockToken?{'X-MinaDental-Delete-Unlock':unlockToken}:{})},signal:AbortSignal.timeout(10000)});
      const locked=await remove(operationId);assert.equal(locked.status,423);await locked.text();
      const unlocked=await request('/api/sql/security/unlock',{method:'POST',token:admin,body:{password}});assert.equal(unlocked.status,200);const {unlockToken}=await unlocked.json();assert.ok(unlockToken);
      const denied=await remove(operationId,unlockToken,current);assert.equal(denied.status,403);await denied.text();
      const wrongKind=await remove(upsertKey,unlockToken);assert.equal(wrongKind.status,409);await wrongKind.text();
      const results=await Promise.all([remove(operationId,unlockToken),remove(operationId,unlockToken)]);
      const ack=[];for(const res of results){assert.equal(res.status,200);ack.push(await res.json());}
      assert.deepEqual(ack.map(x=>x.replayed).sort(),[false,true]);assert.ok(ack.every(x=>x.operationKind==='delete'&&x.operationId===operationId));
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[entityId])).rows[0].n,0);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='financial' AND entity_id=$1 AND action='DELETE'",[entityId])).rows[0].n,1);
      const status=await request('/api/sql/financials/operations/'+operationId,{token:admin});assert.equal(status.status,200);assert.equal((await status.json()).operationKind,'delete');
      const reviewEndpoint='/api/sql/financials/operations/'+operationId+'/review';
      const review=await request(reviewEndpoint,{token:admin});assert.equal(review.status,200);const preview=await review.json();assert.equal(preview.operationKind,'delete');assert.equal(preview.record,null);
      const confirmed=await request(reviewEndpoint,{method:'POST',token:admin,body:{reviewToken:preview.reviewToken}});assert.equal(confirmed.status,200);assert.equal((await confirmed.json()).reviewed,true);
      const recreate=await save(randomUUID());assert.equal(recreate.status,200);await recreate.text();
      const replay=await remove(operationId,unlockToken);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
      const conflict=await request(reviewEndpoint,{method:'POST',token:admin,body:{reviewToken:preview.reviewToken}});assert.equal(conflict.status,409);await conflict.text();
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[entityId])).rows[0].n,1);
    });
    await t.test('failed keyed delete rolls back receipt, audit and row; cancelled key cannot delete',async()=>{
      const entityId='delete-rollback-finance',operationId=randomUUID(),cancelKey=randomUUID();
      const p={id:entityId,patientId:'fixture-patient',patientName:'Synthetic patient',kind:'payment',title:'Synthetic rollback delete',amount:30,dueDateKey:'1405/09/18',status:'paid'};
      await repo.upsertEntitySql({entityType:'financial',record:p,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const remove=key=>repo.deleteEntitySql({entityType:'financial',id:entityId,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId:key});
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_reject_delete CHECK (action <> 'DELETE' OR entity_id <> 'delete-rollback-finance') NOT VALID");
      try {await assert.rejects(remove(operationId));}finally{await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_reject_delete');}
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[entityId])).rows[0].n,1);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_operation_receipts WHERE operation_id=$1",[operationId])).rows[0].n,0);
      await repo.cancelUncommittedFinancialOperationSql({operationId:cancelKey,entityId,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      await assert.rejects(remove(cancelKey),/CONFLICT_FINANCIAL_OPERATION_CANCELLED/);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE id=$1",[entityId])).rows[0].n,1);
      const done=await remove(operationId);assert.equal(done.operationKind,'delete');assert.equal(done.replayed,false);
    });


    await t.test('MD-TST-017B-C07-C2B-DELETE-025 concurrent independent patient archive requests must commit only once',async()=>{
      const id='archive-duplicate-fixture';
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic archive patient']);
      const expectedPatientVersion=(await pool.query('SELECT archive_version::text AS version FROM patients WHERE id=$1',[id])).rows[0].version;
      const remove=()=>repo.deleteEntitySql({entityType:'patient',id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId:randomUUID(),expectedPatientVersion});
      const results=await Promise.allSettled([remove(),remove()]);
      assert.equal(results.filter(x=>x.status==='fulfilled').length,1,'only one independent archive may commit');
      const rejected=results.find(x=>x.status==='rejected');assert.match(String(rejected.reason),/CONFLICT_PATIENT_ALREADY_ARCHIVED/);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n,1);
      assert.ok((await pool.query('SELECT archived_at FROM patients WHERE id=$1',[id])).rows[0].archived_at);
    });
    await t.test('MD-TST-017B-C07-C2B-DELETE-026 missing patient must not emit a successful archive or audit',async()=>{
      const id='archive-nonexistent-fixture';
      assert.equal((await pool.query('SELECT count(*)::int n FROM patients WHERE id=$1',[id])).rows[0].n,0);
      await assert.rejects(repo.deleteEntitySql({entityType:'patient',id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId:randomUUID(),expectedPatientVersion:randomUUID()}),/CONFLICT_PATIENT_DELETE_MISSING/);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n,0);
    });

    await t.test('MD-TST-017B-C07-C2B-DELETE-027 HTTP archive conflicts and audit rollback preserve patient state',async()=>{
      const id='archive-http-rollback-fixture',missing='archive-http-missing-fixture';
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic archive HTTP']);
      const password=archiveHttpPassword;
      const set=await request('/api/sql/security/set-password',{method:'POST',token:admin,body:{newPassword:password,currentPassword:fixtureDeletePassword}});assert.equal(set.status,200);await set.text();
      const unlocked=await request('/api/sql/security/unlock',{method:'POST',token:admin,body:{password}});assert.equal(unlocked.status,200);const {unlockToken}=await unlocked.json();assert.ok(unlockToken);
      const expectedPatientVersion=(await pool.query('SELECT archive_version::text AS version FROM patients WHERE id=$1',[id])).rows[0].version;
      const remove=(target,token=admin,unlock=true)=>fetch(base+'/api/sql/entity/patient/'+target,{method:'DELETE',headers:{...headers(token),...(unlock?{'X-MinaDental-Delete-Unlock':unlockToken}:{}),'X-MinaDental-Operation-Id':randomUUID(),'X-MinaDental-Patient-Version':expectedPatientVersion},signal:AbortSignal.timeout(10000)});
      const auditCount=async target=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[target])).rows[0].n;
      const state=async()=>(await pool.query('SELECT archived_at,updated_at FROM patients WHERE id=$1',[id])).rows[0];
      const before=await state();
      const locked=await remove(id,admin,false);assert.equal(locked.status,423);await locked.text();
      const denied=await remove(id,current);assert.equal(denied.status,403);await denied.text();
      assert.deepEqual(await state(),before);assert.equal(await auditCount(id),0);
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_reject_archive CHECK (action <> 'ARCHIVE_PATIENT' OR entity_id <> 'archive-http-rollback-fixture') NOT VALID");
      try {const failed=await remove(id);assert.equal(failed.status,500);await failed.text();}
      finally {await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_reject_archive');}
      assert.deepEqual(await state(),before);assert.equal(await auditCount(id),0);
      const done=await remove(id);assert.equal(done.status,200);assert.equal((await done.json()).ok,true);
      const archived=await state();assert.ok(archived.archived_at);assert.equal(await auditCount(id),1);
      const duplicate=await remove(id);assert.equal(duplicate.status,409);assert.equal((await duplicate.json()).code,'CONFLICT_PATIENT_ALREADY_ARCHIVED');
      assert.deepEqual(await state(),archived);assert.equal(await auditCount(id),1);
      const absent=await remove(missing);assert.equal(absent.status,409);assert.equal((await absent.json()).code,'CONFLICT_PATIENT_DELETE_MISSING');assert.equal(await auditCount(missing),0);
    });

    await t.test('MD-TST-017B-C07-C2B-DELETE-028 keyed archive receipt is historical and cannot archive a restored patient on replay',async()=>{
      const id='archive-receipt-fixture',other='archive-receipt-other-fixture',operationId=randomUUID();
      for(const target of [id,other]) await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[target,clinic,target,'Synthetic receipt patient']);
      const expectedPatientVersion=(await pool.query('SELECT archive_version::text AS version FROM patients WHERE id=$1',[id])).rows[0].version;
      const remove=target=>repo.deleteEntitySql({entityType:'patient',id:target,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId,expectedPatientVersion});
      const state=async target=>(await pool.query('SELECT archived_at,updated_at FROM patients WHERE id=$1',[target])).rows[0];
      const auditCount=async target=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[target])).rows[0].n;
      const results=await Promise.all([remove(id),remove(id)]);
      for(const result of results){assert.equal(result.operationId,operationId);assert.equal(result.operationKind,'patient-archive');}
      assert.deepEqual(results.map(x=>x.replayed).sort(),[false,true]);
      assert.ok((await state(id)).archived_at);assert.equal(await auditCount(id),1);
      await repo.restoreArchivedPatientSql({id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const restored=await state(id);assert.equal(restored.archived_at,null);
      const replay=await remove(id);assert.equal(replay.operationId,operationId);assert.equal(replay.operationKind,'patient-archive');assert.equal(replay.replayed,true);
      assert.deepEqual(await state(id),restored);assert.equal(await auditCount(id),1);
      const otherBefore=await state(other);
      await assert.rejects(remove(other),/CONFLICT_PATIENT_ARCHIVE_OPERATION_REUSE/);
      assert.deepEqual(await state(other),otherBefore);assert.equal(await auditCount(other),0);
    });

    await t.test('MD-TST-017B-C07-C2B-DELETE-029 archive receipt rollback and actor/clinic binding',async()=>{
      const id='archive-receipt-rollback-fixture',operationId=randomUUID(),foreignKey=randomUUID();
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic receipt rollback']);
      const expectedPatientVersion=(await pool.query('SELECT archive_version::text AS version FROM patients WHERE id=$1',[id])).rows[0].version;
      const remove=(key=operationId,actorUid='staff:'+adminId)=>repo.deleteEntitySql({entityType:'patient',id,actorUid,actorEmail:adminEmail,ctx,operationId:key,expectedPatientVersion});
      const receiptCount=async key=>(await pool.query('SELECT count(*)::int n FROM patient_archive_receipts WHERE operation_id=$1',[key])).rows[0].n;
      const state=async()=>(await pool.query('SELECT archived_at,updated_at FROM patients WHERE id=$1',[id])).rows[0];
      const audits=async()=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n;
      const before=await state();
      await assert.rejects(remove('not-a-uuid'),/INVALID_PATIENT_ARCHIVE_OPERATION_ID/);
      await pool.query('INSERT INTO patient_archive_receipts(operation_id,clinic_id,actor_uid,patient_id) VALUES($1,$2,$3,$4)',[foreignKey,'synthetic-other-clinic','staff:'+adminId,id]);
      await assert.rejects(remove(foreignKey),/CONFLICT_PATIENT_ARCHIVE_OPERATION_REUSE/);
      await pool.query("ALTER TABLE patient_archive_receipts ADD CONSTRAINT fixture_reject_archive_receipt CHECK (patient_id <> 'archive-receipt-rollback-fixture') NOT VALID");
      try {await assert.rejects(remove());}finally{await pool.query('ALTER TABLE patient_archive_receipts DROP CONSTRAINT fixture_reject_archive_receipt');}
      assert.deepEqual(await state(),before);assert.equal(await audits(),0);assert.equal(await receiptCount(operationId),0);
      const done=await remove();assert.equal(done.replayed,false);assert.equal(await receiptCount(operationId),1);assert.equal(await audits(),1);
      const archived=await state();
      await assert.rejects(remove(operationId,'staff:synthetic-other-admin'),/CONFLICT_PATIENT_ARCHIVE_OPERATION_REUSE/);
      assert.deepEqual(await state(),archived);assert.equal(await audits(),1);assert.equal(await receiptCount(operationId),1);
    });

    await t.test('MD-TST-017B-C07-C2B-DELETE-034 authenticated receipt observation separates historical commit from current patient state',async()=>{
      const id='archive-observe-fixture',other='archive-observe-other',operationId=randomUUID(),foreignKey=randomUUID(),foreignClinicKey=randomUUID();
      for(const target of [id,other]) await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[target,clinic,target,'Synthetic observation patient']);
      const endpoint=(target,key)=>'/api/sql/patients/'+encodeURIComponent(target)+'/archive-receipt?operationId='+encodeURIComponent(key);
      const read=(target=id,key=operationId,token=admin)=>request(endpoint(target,key),{token});
      const unknown=async(target,key)=>{const r=await read(target,key);assert.equal(r.status,404);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{status:'unknown'});};
      const denied=await read(id,operationId,current);assert.equal(denied.status,403);await denied.text();
      const unauth=await request(endpoint(id,operationId));assert.equal(unauth.status,401);await unauth.text();
      const malformed=await read(id,'invalid');assert.equal(malformed.status,400);await malformed.text();
      await unknown(id,operationId);
      const expectedPatientVersion=(await pool.query('SELECT archive_version::text AS version FROM patients WHERE id=$1',[id])).rows[0].version;
      await repo.deleteEntitySql({entityType:'patient',id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId,expectedPatientVersion});
      const first=await read();assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'no-store');
      const archived=await first.json();assert.equal(archived.status,'committed');assert.equal(archived.receipt.operationId,operationId);assert.equal(archived.receipt.patientId,id);assert.equal(archived.receipt.operationKind,'patient-archive');
      assert.equal(archived.current.state,'archived');assert.ok(archived.current.archivedAt);assert.ok(archived.current.updatedAt);assert.ok(archived.receipt.committedAt);
      await unknown(other,operationId);
      await pool.query('INSERT INTO patient_archive_receipts(operation_id,clinic_id,actor_uid,patient_id) VALUES($1,$2,$3,$4),($5,$6,$7,$4)',[foreignKey,clinic,'staff:synthetic-other-admin',id,foreignClinicKey,'synthetic-other-clinic','staff:'+adminId]);
      await unknown(id,foreignKey);await unknown(id,foreignClinicKey);
      await repo.restoreArchivedPatientSql({id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const state=async()=> (await pool.query('SELECT archived_at,updated_at FROM patients WHERE id=$1',[id])).rows[0];
      const before=await state();const r=await read();assert.equal(r.status,200);const restored=await r.json();assert.deepEqual(restored.receipt,archived.receipt);assert.equal(restored.current.state,'active');assert.equal(restored.current.archivedAt,null);
      assert.deepEqual(await state(),before);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n,1);
      // Simulate a missing row only in the disposable synthetic database.
      await pool.query('DELETE FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic]);
      const missing=await read();assert.equal(missing.status,200);const absent=await missing.json();assert.deepEqual(absent.receipt,archived.receipt);assert.deepEqual(absent.current,{state:'missing',archivedAt:null,updatedAt:null});
      assert.equal((await pool.query('SELECT count(*)::int n FROM patients WHERE id=$1',[id])).rows[0].n,0);
    });

    await t.test('MD-TST-017B-C07-C2B-DELETE-039 delayed first archive request cannot cross restored record version',async()=>{
      const id='archive-version-delayed-fixture',firstKey=randomUUID(),delayedKey=randomUUID();
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic delayed archive']);
      const state=async()=>(await pool.query('SELECT archive_version::text AS version,archived_at,updated_at FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic])).rows[0];
      const count=async()=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n;
      const receipts=async key=>(await pool.query('SELECT count(*)::int n FROM patient_archive_receipts WHERE operation_id=$1',[key])).rows[0].n;
      const remove=(key,expectedPatientVersion)=>repo.deleteEntitySql({entityType:'patient',id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId:key,expectedPatientVersion});
      const original=await state();
      assert.match(original.version,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      await remove(firstKey,original.version);
      assert.notEqual((await state()).version,original.version);
      await repo.restoreArchivedPatientSql({id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const restored=await state();assert.equal(restored.archived_at,null);assert.notEqual(restored.version,original.version);
      assert.equal(await receipts(delayedKey),0);
      await assert.rejects(remove(delayedKey,original.version),/CONFLICT_PATIENT_ARCHIVE_VERSION_CHANGED/);
      assert.deepEqual(await state(),restored);assert.equal(await count(),1);assert.equal(await receipts(delayedKey),0);
      const fresh=await remove(randomUUID(),restored.version);assert.equal(fresh.replayed,false);assert.equal(await count(),2);
    });


    for(const scenario of [
      {number:'041',label:'legacy request without operation key and version',key:false,code:'INVALID_PATIENT_ARCHIVE_OPERATION_ID'},
      {number:'042',label:'new operation key without confirmed patient version',key:true,code:'INVALID_PATIENT_ARCHIVE_VERSION'},
    ]){
      await t.test('MD-TST-017B-C07-C2B-DELETE-'+scenario.number+' refuses '+scenario.label+' without changing patient, audit or receipt',async()=>{
        const id='archive-required-'+scenario.number,operationId=randomUUID();
        await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic required archive']);
        const snapshot=async()=>({
          patient:(await pool.query('SELECT archive_version::text AS version,archived_at,updated_at FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic])).rows[0],
          audits:(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n,
          receipts:(await pool.query('SELECT count(*)::int n FROM patient_archive_receipts WHERE patient_id=$1 AND clinic_id=$2',[id,clinic])).rows[0].n,
        });
        const before=await snapshot();assert.equal(before.patient.archived_at,null);assert.equal(before.audits,0);assert.equal(before.receipts,0);
        const unlocked=await request('/api/sql/security/unlock',{method:'POST',token:admin,body:{password:archiveHttpPassword}});assert.equal(unlocked.status,200);const {unlockToken}=await unlocked.json();assert.ok(unlockToken);
        const response=await fetch(base+'/api/sql/entity/patient/'+id,{method:'DELETE',headers:{...headers(admin),'X-MinaDental-Delete-Unlock':unlockToken,...(scenario.key?{'X-MinaDental-Operation-Id':operationId}:{})},signal:AbortSignal.timeout(10000)});
        const body=await response.json(),after=await snapshot();
        assert.deepEqual({status:response.status,code:body.code,data:after},{status:400,code:scenario.code,data:before});
      });
    }
    await t.test('MD-TST-017B-C07-C2B-DELETE-043 historical unversioned receipt remains readable without mutating a current synthetic patient',async()=>{
      const id='archive-historical-unversioned-fixture',operationId=randomUUID();
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic historical receipt']);
      await pool.query('INSERT INTO patient_archive_receipts(operation_id,clinic_id,actor_uid,patient_id) VALUES($1,$2,$3,$4)',[operationId,clinic,'staff:'+adminId,id]);
      const state=async()=>(await pool.query('SELECT archive_version::text AS version,archived_at,updated_at FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic])).rows[0];
      const before=await state();assert.equal(before.archived_at,null);
      const observation=await request('/api/sql/patients/'+id+'/archive-receipt?operationId='+operationId,{token:admin});assert.equal(observation.status,200);assert.equal(observation.headers.get('cache-control'),'no-store');
      const historical=await observation.json();assert.equal(historical.status,'committed');assert.equal(historical.receipt.operationId,operationId);assert.equal(historical.current.state,'active');
      const unlocked=await request('/api/sql/security/unlock',{method:'POST',token:admin,body:{password:archiveHttpPassword}});assert.equal(unlocked.status,200);const {unlockToken}=await unlocked.json();assert.ok(unlockToken);
      const replay=await fetch(base+'/api/sql/entity/patient/'+id,{method:'DELETE',headers:{...headers(admin),'X-MinaDental-Delete-Unlock':unlockToken,'X-MinaDental-Operation-Id':operationId},signal:AbortSignal.timeout(10000)});
      assert.equal(replay.status,200);const receipt=await replay.json();assert.equal(receipt.operationId,operationId);assert.equal(receipt.operationKind,'patient-archive');assert.equal(receipt.replayed,true);
      assert.deepEqual(await state(),before);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n,0);
      assert.deepEqual((await pool.query('SELECT expected_patient_version FROM patient_archive_receipts WHERE operation_id=$1',[operationId])).rows,[{expected_patient_version:null}]);
    });


    await t.test('MD-TST-017B-C07-C2B-DELETE-040 versioned receipt identity and recreated patient reject stale requests over HTTP',async()=>{
      const id='archive-version-recreated-fixture',key=randomUUID(),delayedKey=randomUUID();
      const insert=()=>pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic recreated patient']);
      await insert();
      const state=async()=>(await pool.query('SELECT archive_version::text AS version,archived_at,updated_at FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic])).rows[0];
      const audits=async()=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE entity_type='patient' AND entity_id=$1 AND action='ARCHIVE_PATIENT'",[id])).rows[0].n;
      const receipts=async operationId=>(await pool.query('SELECT expected_patient_version::text AS version FROM patient_archive_receipts WHERE operation_id=$1',[operationId])).rows;
      const unlocked=await request('/api/sql/security/unlock',{method:'POST',token:admin,body:{password:archiveHttpPassword}});assert.equal(unlocked.status,200);const {unlockToken}=await unlocked.json();assert.ok(unlockToken);
      const remove=(operationId,version)=>fetch(base+'/api/sql/entity/patient/'+id,{method:'DELETE',headers:{...headers(admin),'X-MinaDental-Delete-Unlock':unlockToken,'X-MinaDental-Operation-Id':operationId,'X-MinaDental-Patient-Version':version},signal:AbortSignal.timeout(10000)});
      const expectCode=async(response,status,code)=>{assert.equal(response.status,status);assert.equal((await response.json()).code,code);};
      const original=await state();
      await expectCode(await remove(key,'invalid'),400,'INVALID_PATIENT_ARCHIVE_VERSION');
      assert.deepEqual(await state(),original);assert.equal(await audits(),0);
      const first=await remove(key,original.version);assert.equal(first.status,200);assert.equal((await first.json()).replayed,false);assert.deepEqual(await receipts(key),[{version:original.version}]);
      await pool.query('DELETE FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic]);
      await insert();const recreated=await state();assert.notEqual(recreated.version,original.version);
      const replay=await remove(key,original.version);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
      await expectCode(await remove(key,recreated.version),409,'CONFLICT_PATIENT_ARCHIVE_OPERATION_REUSE');
      await expectCode(await remove(delayedKey,original.version),409,'CONFLICT_PATIENT_ARCHIVE_VERSION_CHANGED');
      assert.deepEqual(await state(),recreated);assert.equal(await audits(),1);assert.deepEqual(await receipts(delayedKey),[]);
      const fresh=await remove(randomUUID(),recreated.version);assert.equal(fresh.status,200);assert.equal((await fresh.json()).replayed,false);assert.equal(await audits(),2);
    });

    await t.test('standalone installment settlement is atomic and duplicate-safe across concurrent requests',async()=>{
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES('settle-patient',$1,'settle-fixture','Synthetic settlement patient')",[clinic]);
      const p={id:'settle-source',patientId:'settle-patient',patientName:'Synthetic',kind:'installment',title:'Synthetic installment',amount:120,dueDateKey:'1405-09-18',status:'pending'};
      await repo.upsertEntitySql({entityType:'financial',record:p,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      // Older generic clients must not mark the installment as paid independently.
      for (const change of [{status:'paid'},{installmentPaidCount:1},{kind:'payment'}]) {
        await assert.rejects(repo.upsertEntitySql({entityType:'financial',record:{...p,...change},actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_INSTALLMENT_ATOMIC_REQUIRED/);
      }
      assert.equal((await pool.query('SELECT status FROM financial_items WHERE id=$1',[p.id])).rows[0].status,'pending');
      const endpoint='/api/sql/financials/installments/'+p.id+'/settle-standalone';
      const operationId=randomUUID();
      const body={operationId,expectedPatientId:p.patientId,expectedAmount:p.amount,expectedDueDateKey:p.dueDateKey,confirm:true};
      const submit=(payload=body,token=admin)=>request(endpoint,{token,method:'POST',body:payload});
      const denied=await submit(body,current);assert.equal(denied.status,403);await denied.text();
      const unkeyed=await submit({...body,operationId:undefined});assert.equal(unkeyed.status,400);await unkeyed.text();
      const invalidDate = await submit({...body, expectedDueDateKey:'1405/09/18'});
      assert.equal(invalidDate.status, 400);
      assert.equal((await invalidDate.json()).code, 'INVALID_INSTALLMENT_SETTLEMENT');
      const stale = await submit({...body, expectedAmount:121});
      assert.equal(stale.status, 409);
      assert.equal((await stale.json()).code, 'CONFLICT_INSTALLMENT_STALE');
      const results=await Promise.all([submit(),submit()]);
      assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
      const ok=await results.find(x=>x.status===200).json();await results.find(x=>x.status===409).text();
      assert.equal(ok.operationId,operationId);
      assert.equal(ok.source.status,'paid');assert.equal(ok.payment.amount,120);assert.equal(ok.payment.patientId,p.patientId);
      assert.equal(ok.source.installmentPaidCount,1);assert.equal(ok.payment.kind,'payment');
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_installment_settlements WHERE source_id=$1",[p.id])).rows[0].n,1);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE patient_id=$1 AND kind='payment'",[p.patientId])).rows[0].n,1);
      const receiptUrl = '/api/sql/financials/installments/'+p.id+'/settlement-receipt?operationId='+operationId;
      const otherKey=randomUUID();
      const other=await submit({...body,operationId:otherKey});assert.equal(other.status,409);await other.text();
      const wrongReceipt=await request('/api/sql/financials/installments/'+p.id+'/settlement-receipt?operationId='+otherKey,{token:admin});assert.equal(wrongReceipt.status,404);await wrongReceipt.text();
      assert.equal(await repo.getStandaloneInstallmentReceiptSql(p.id,operationId,'different-actor',ctx),null);
      const genericStatus=await request('/api/sql/financials/operations/'+operationId,{token:admin});assert.equal(genericStatus.status,404);await genericStatus.text();
      await assert.rejects(repo.cancelUncommittedFinancialOperationSql({operationId,entityId:p.id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_FINANCIAL_CANCELLATION_UNAVAILABLE/);
      await assert.rejects(repo.upsertEntitySql({entityType:'financial',record:p,operationId,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_FINANCIAL_OPERATION_REUSE/);
      const storedOp=await pool.query('SELECT operation_kind,entity_id FROM financial_operation_receipts WHERE operation_id=$1',[operationId]);assert.deepEqual(storedOp.rows,[{operation_kind:'installment-settlement',entity_id:p.id}]);
      const forbidden = await request(receiptUrl, {token:current});
      assert.equal(forbidden.status, 403);
      await forbidden.text();
      const firstRead = await request(receiptUrl, {token:admin});
      assert.equal(firstRead.status, 200);
      assert.equal(firstRead.headers.get('cache-control'), 'no-store');
      const committed = await firstRead.json();
      assert.equal(committed.status, 'committed');
      const stored = await pool.query('SELECT created_at FROM financial_installment_settlements WHERE source_id=$1', [p.id]);
      assert.deepEqual(committed.receipt, {
        operationId,
        sourceId: p.id,
        paymentId: ok.payment.id,
        amount: p.amount,
        settledDateKey: ok.payment.dueDateKey,
        committedAt: stored.rows[0].created_at.toISOString(),
      });
      const secondRead = await request(receiptUrl, {token:admin});
      assert.equal(secondRead.status, 200);
      assert.deepEqual(await secondRead.json(), committed);
      for(const row of [ok.source,ok.payment]){
        await assert.rejects(repo.upsertEntitySql({entityType:'financial',record:{...row,amount:999},actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_FINANCIAL_SETTLEMENT_IMMUTABLE/);
        await assert.rejects(repo.deleteEntitySql({entityType:'financial',id:row.id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx}),/CONFLICT_FINANCIAL_SETTLEMENT_IMMUTABLE/);
      }
    });
    await t.test('keyed settlement review verifies live pair, rejects stale or wrong identity and audits confirmation once',async()=>{
      const sourceId='settle-source';
      const stored=(await pool.query('SELECT operation_id,payment_id FROM financial_installment_settlements WHERE source_id=$1',[sourceId])).rows[0];
      const operationId=stored.operation_id,paymentId=stored.payment_id;
      const url='/api/sql/financials/installments/'+sourceId+'/settlement-review';
      const preview=()=>request(url+'?operationId='+operationId,{token:admin});
      const confirm=(reviewToken,extra={})=>request(url,{token:admin,method:'POST',body:{operationId,reviewToken,confirm:true,...extra}});
      const countAudit=async()=>Number((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='REVIEW_STANDALONE_SETTLEMENT' AND entity_id LIKE $1",[operationId+':%'])).rows[0].n);
      const wrong=await request(url+'?operationId='+randomUUID(),{token:admin});assert.equal(wrong.status,404);await wrong.text();
      const denied=await request(url+'?operationId='+operationId,{token:current});assert.equal(denied.status,403);await denied.text();
      assert.equal(await repo.reviewStandaloneSettlementSql({sourceId,operationId,actorUid:'different-actor',actorEmail:adminEmail,ctx}),null);
      const first=await preview();assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'no-store');
      const view=await first.json();assert.equal(view.reviewed,false);assert.equal(view.operationId,operationId);assert.equal(view.payment.id,paymentId);assert.equal(view.source.id,sourceId);assert.equal(await countAudit(),0);
      const unconfirmed=await confirm(view.reviewToken,{confirm:false});assert.equal(unconfirmed.status,400);await unconfirmed.text();
      const invalid=await confirm('f'.repeat(64));assert.equal(invalid.status,409);await invalid.text();
      await pool.query('UPDATE financial_items SET amount=amount+1 WHERE id=$1',[paymentId]);
      try{const bad=await preview();assert.equal(bad.status,409);await bad.text();}
      finally{await pool.query('UPDATE financial_items SET amount=amount-1 WHERE id=$1',[paymentId]);}
      await pool.query("UPDATE financial_items SET title=title || ' changed' WHERE id=$1",[paymentId]);
      const stale=await confirm(view.reviewToken);assert.equal(stale.status,409);await stale.text();
      const second=await preview();assert.equal(second.status,200);const fresh=await second.json();assert.notEqual(fresh.reviewToken,view.reviewToken);
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_reject_settlement_review CHECK (action <> 'REVIEW_STANDALONE_SETTLEMENT') NOT VALID");
      try{const bad=await confirm(fresh.reviewToken);assert.equal(bad.status,503);await bad.text();assert.equal(await countAudit(),0);}
      finally{await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_reject_settlement_review');}
      const before=(await pool.query('SELECT id,status,amount,title,updated_at FROM financial_items WHERE id=ANY($1::text[]) ORDER BY id',[[sourceId,paymentId]])).rows;
      const results=await Promise.all([confirm(fresh.reviewToken),confirm(fresh.reviewToken)]);
      for(const r of results){assert.equal(r.status,200);const v=await r.json();assert.equal(v.reviewed,true);assert.equal(v.reviewToken,fresh.reviewToken);}
      assert.equal(await countAudit(),1);
      assert.deepEqual((await pool.query('SELECT id,status,amount,title,updated_at FROM financial_items WHERE id=ANY($1::text[]) ORDER BY id',[[sourceId,paymentId]])).rows,before);
    });
    await t.test('MD-TST-017B-C06-001 real HTTP response loss after commit and review; exact recovery without duplicate payment',async()=>{
      const sourceId='settle-lost-http',patientId='lost-http-patient',key=randomUUID();
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,'lost-http-fixture','Synthetic lost HTTP patient')",[patientId,clinic]);
      const item={id:sourceId,patientId,patientName:'Synthetic',kind:'installment',title:'Synthetic lost response',amount:137,dueDateKey:'1405-09-18',status:'pending'};
      await repo.upsertEntitySql({entityType:'financial',record:item,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const settlePath='/api/sql/financials/installments/'+sourceId+'/settle-standalone';
      const reviewPath='/api/sql/financials/installments/'+sourceId+'/settlement-review';
      const accepted=[],errors=[];
      // Strict loopback fixture. Only the two exact POST paths are forwarded.
      // Fully read real upstream response before dropping the downstream connection.
      const proxy=createServer(async(req,res)=>{
        try{
          if(req.method!=='POST'||![settlePath,reviewPath].includes(req.url)){res.writeHead(404).end();return;}
          const chunks=[];for await(const chunk of req)chunks.push(chunk);
          const upstream=await fetch(base+req.url,{method:'POST',headers:headers(admin),body:Buffer.concat(chunks),signal:AbortSignal.timeout(10000)});
          await upstream.arrayBuffer();accepted.push({path:req.url,status:upstream.status});
          res.destroy();
        }catch(e){errors.push(String(e));res.destroy();}
      });
      await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(0,'127.0.0.1',resolve);});
      const proxyBase='http://127.0.0.1:'+proxy.address().port;
      const drop=(path,body)=>fetch(proxyBase+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
      let marker=null,projected=0,closed=0,submits=0;
      const close=async id=>{assert.equal(marker?.operationId,id);marker=null;closed++;};
      const run=()=>runStandaloneSettlement({item,flags:{isAdmin:true,online:true,hasImplant:false,confirmed:true},isCurrent:()=>true,
        readPending:async()=>marker,reserve:async(id,kind)=>marker={phase:'pending',entityId:id,operationKind:kind,operationId:key},
        submit:async(id,body)=>{assert.equal(id,sourceId);submits++;return drop(settlePath,body);},
        lookup:async()=>{throw Error('unexpected receipt lookup after lost response');},close,onVerified:()=>{projected++;}});
      const countPayments=async()=>Number((await pool.query("SELECT count(*)::int n FROM financial_items WHERE patient_id=$1 AND kind='payment'",[patientId])).rows[0].n);
      const countReview=async()=>Number((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='REVIEW_STANDALONE_SETTLEMENT' AND entity_id LIKE $1",[key+':%'])).rows[0].n);
      const recover=lost=>recoverStandaloneSettlement({isCurrent:()=>true,readPending:async()=>marker,close,
        ask:async shown=>{assert.equal(shown.patientId,patientId);assert.equal(shown.amount,137);return true;},
        review:async(id,op,reviewToken)=>{
          assert.equal(id,sourceId);assert.equal(op,key);
          if(reviewToken!==undefined&&lost)return drop(reviewPath,{operationId:op,reviewToken,confirm:true});
          const response=reviewToken===undefined?await request(reviewPath+'?operationId='+op,{token:admin}):await request(reviewPath,{token:admin,method:'POST',body:{operationId:op,reviewToken,confirm:true}});
          assert.equal(response.status,200);return response.json();
        }});
      try{
        await assert.rejects(run(),/fetch failed|socket|terminated/i);
        assert.deepEqual(accepted,[{path:settlePath,status:200}]);assert.deepEqual(errors,[]);
        assert.equal(marker.operationId,key);assert.equal(closed,0);assert.equal(projected,0);
        assert.equal(await countPayments(),1);
        assert.equal((await pool.query('SELECT status FROM financial_items WHERE id=$1',[sourceId])).rows[0].status,'paid');
        assert.equal((await pool.query('SELECT operation_id FROM financial_installment_settlements WHERE source_id=$1',[sourceId])).rows[0].operation_id,key);
        await assert.rejects(run(),/FINANCIAL_INTENT_REVIEW_REQUIRED/);assert.equal(submits,1);
        await assert.rejects(recover(true),/fetch failed|socket|terminated/i);
        assert.deepEqual(accepted,[{path:settlePath,status:200},{path:reviewPath,status:200}]);assert.deepEqual(errors,[]);
        assert.equal(marker.operationId,key);assert.equal(closed,0);assert.equal(await countReview(),1);
        assert.deepEqual(await recover(false),{status:'reviewed'});
        assert.equal(marker,null);assert.equal(closed,1);assert.equal(projected,0);assert.equal(submits,1);
        assert.equal(await countPayments(),1);assert.equal(await countReview(),1);
        assert.deepEqual(await recover(false),{status:'no-pending'});
      }finally{proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));}
    });
    if(process.env.MD_C07_BRIDGE==='1')await t.test('MD-TST-017B-C07-A-001 actual browser modal, encrypted storage, authenticated API and PostgreSQL recovery bridge',async()=>{
      const {runC07Bridge}=await import('./c07-browser-api-db.candidate.mjs');
      await runC07Bridge({base,pool,repo,clinic,ctx,adminId,adminEmail,adminPassword});
    });
    await t.test('standalone installment rejects dependencies and locked period, rolls back both rows on audit failure',async()=>{
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES('rollback-patient',$1,'rollback-fixture','Synthetic rollback patient')",[clinic]);
      const p={id:'settle-rollback',patientId:'rollback-patient',patientName:'Synthetic',kind:'installment',title:'Synthetic rollback',amount:50,dueDateKey:'1405-09-18',status:'pending'};
      const save=record=>repo.upsertEntitySql({entityType:'financial',record,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const operationId=randomUUID();
      const settle=(id=p.id)=>request('/api/sql/financials/installments/'+id+'/settle-standalone',{token:admin,method:'POST',body:{operationId,expectedPatientId:p.patientId,expectedAmount:p.amount,expectedDueDateKey:p.dueDateKey,confirm:true}});
      const dependentId = 'settle-with-plan';
      await save({...p, id:dependentId, installmentPlanId:'fixture-plan'});
      const dependent = await settle(dependentId);
      assert.equal(dependent.status, 409);
      assert.equal((await dependent.json()).code, 'CONFLICT_INSTALLMENT_DEPENDENCIES');
      await save(p);
      const oldPrefs=(await pool.query('SELECT reminder_prefs_json FROM clinics WHERE clinic_id=$1',[clinic])).rows[0].reminder_prefs_json;
      await pool.query('UPDATE clinics SET reminder_prefs_json=$1 WHERE clinic_id=$2',[JSON.stringify({...JSON.parse(oldPrefs||'{}'),lockedFinanceMonths:[p.dueDateKey.slice(0,7)]}),clinic]);
      try{const locked=await settle();assert.equal(locked.status,409);assert.equal((await locked.json()).code,'CONFLICT_FINANCE_PERIOD_LOCKED');}
      finally{await pool.query('UPDATE clinics SET reminder_prefs_json=$1 WHERE clinic_id=$2',[oldPrefs,clinic]);}
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_reject_settlement CHECK (action <> 'SETTLE_STANDALONE_INSTALLMENT' OR entity_id <> 'settle-rollback') NOT VALID");
      try{const failed=await settle();assert.equal(failed.status,503);await failed.text();}
      finally{await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_reject_settlement');}
      assert.equal((await pool.query("SELECT status FROM financial_items WHERE id=$1",[p.id])).rows[0].status,'pending');
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_installment_settlements WHERE source_id=$1",[p.id])).rows[0].n,0);
      assert.equal((await pool.query("SELECT count(*)::int n FROM financial_items WHERE patient_id=$1 AND kind='payment'",[p.patientId])).rows[0].n,0);
      assert.equal((await pool.query('SELECT count(*)::int n FROM financial_operation_receipts WHERE operation_id=$1',[operationId])).rows[0].n,0);
      const missing = await request('/api/sql/financials/installments/'+p.id+'/settlement-receipt?operationId='+operationId, {token:admin});
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await missing.json(), {status:'unknown'});
      const ok=await settle();assert.equal(ok.status,200);await ok.text();
    });
    await t.test('SQL audit failure rolls back password update instead of partial commit',async()=>{
      const before=await getPrefs();
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_reject_staff_password CHECK (action <> 'staff_password_set') NOT VALID");
      try {await assert.rejects(resetPassword(doctorId,randomBytes(18).toString('hex'),ctx));}
      finally {await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_reject_staff_password');}
      assert.deepEqual(await getPrefs(),before);
      await revision(current);
    });
    await t.test('MD-TST-017B-C07-B-001 dossier reports exact row-limit truncation without exposing restricted financial coverage',async()=>{
      await pool.query(await readFile(new URL('./fixtures/dossier-coverage-fixture.sql',import.meta.url),'utf8'));
      const patientId='synthetic-dossier-coverage', otherId='synthetic-dossier-other';
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$3,'coverage-a','Synthetic A'),($2,$3,'coverage-b','Synthetic B')",[patientId,otherId,clinic]);
      const path='/api/sql/patients/'+patientId+'/dossier';
      const fetchDossier=async token=>{const res=await request(path,{token});assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');return res.json();};
      const empty=await fetchDossier(admin);
      assert.deepEqual(empty.balanceInputTruncation,{treatments:false,financials:false,implants:false});
      assert.deepEqual([empty.treatments.length,empty.financials.length,empty.implants.length],[0,0,0]);
      const seed=async (id,tag,t,f,i)=>{
        await pool.query("INSERT INTO treatments(id,clinic_id,patient_id,patient_name,doctor_name,title,date_key) SELECT $3||'-t-'||n,$1,$2,'Synthetic','Synthetic','Coverage','1405-09-18' FROM generate_series(1,$4::int) n",[clinic,id,tag,t]);
        await pool.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key) SELECT $3||'-f-'||n,$1,$2,'Synthetic','installment','Coverage',1,'1405-09-18' FROM generate_series(1,$4::int) n",[clinic,id,tag,f]);
        await pool.query("INSERT INTO implant_cases(id,clinic_id,patient_id,patient_name,doctor_name,brand,surgery_date_key,healing_date_key,impression_date_key,lab_order_date_key,delivery_date_key) SELECT $3||'-i-'||n,$1,$2,'Synthetic','Synthetic','Synthetic','1405-09-18','1405-09-18','1405-09-18','1405-09-18','1405-09-18' FROM generate_series(1,$4::int) n",[clinic,id,tag,i]);
      };
      await seed(patientId,'coverage-exact',300,300,100);await seed(otherId,'coverage-other',1,1,1);
      const exact=await fetchDossier(admin);
      assert.deepEqual(exact.balanceInputTruncation,{treatments:false,financials:false,implants:false});
      assert.deepEqual([exact.treatments.length,exact.financials.length,exact.implants.length],[300,300,100]);
      await seed(patientId,'coverage-extra',1,1,1);
      const overflow=await fetchDossier(admin);
      assert.deepEqual(overflow.balanceInputTruncation,{treatments:true,financials:true,implants:true});
      assert.deepEqual([overflow.treatments.length,overflow.financials.length,overflow.implants.length],[300,300,100]);
      for(const rows of [overflow.treatments,overflow.financials,overflow.implants])assert.ok(rows.every(row=>row.patientId===patientId));
      const again=await fetchDossier(admin);
      for(const k of ['treatments','financials','implants'])assert.deepEqual(again[k].map(x=>x.id),overflow[k].map(x=>x.id));
      const denied=await fetchDossier(current);assert.equal(denied.balanceInputTruncation,null);assert.deepEqual(denied.financials,[]);
      const unknown=await request('/api/sql/patients/no-such-coverage-patient/dossier',{token:admin});assert.equal(unknown.status,404);await unknown.text();
    });
    await t.test('MD-TST-017B-C07-C2B-DELETE-045 patient dossier HTTP returns the exact server row generation and rotates it on edit',async()=>{
      const id='archive-projection-fixture';
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$3,$4)',[id,clinic,id,'Synthetic projection']);
      const expected=async()=>(await pool.query('SELECT archive_version::text AS version FROM patients WHERE id=$1 AND clinic_id=$2',[id,clinic])).rows[0].version;
      const read=async()=>{const response=await request('/api/sql/patients/'+id+'/dossier',{token:admin});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const result=await response.json();assert.equal(result.patient.id,id);return result.patient.archiveVersion;};
      const original=await expected();assert.equal(await read(),original);
      await pool.query('UPDATE patients SET full_name=$1 WHERE id=$2 AND clinic_id=$3',['Synthetic revised projection',id,clinic]);
      const revised=await expected();assert.notEqual(revised,original);assert.equal(await read(),revised);
    });

    await t.test('MD-TST-017B-C07-C1-001 admin dossier exposes exact snapshot coverage without claiming monetary authority',async()=>{
      // C07-B has already created the synthetic tables and seeded overflow + isolated patient.
      const patientId='synthetic-dossier-coverage', otherId='synthetic-dossier-other';
      const get=async (id,token)=>{const response=await request('/api/sql/patients/'+id+'/dossier',{token});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');return response.json();};
      const before=await get(patientId,admin);
      assert.deepEqual(before.balanceInputSnapshot,{
        scope:'sql-patient-inputs-repeatable-read-v1',
        counts:{treatments:301,financials:301,implants:101},
        monetaryAuthority:false
      });
      assert.deepEqual([before.treatments.length,before.financials.length,before.implants.length],[300,300,100]);
      const other=await get(otherId,admin);
      assert.deepEqual(other.balanceInputSnapshot,{
        scope:'sql-patient-inputs-repeatable-read-v1',
        counts:{treatments:1,financials:1,implants:1},
        monetaryAuthority:false
      });
      const restricted=await get(patientId,current);
      assert.equal(restricted.balanceInputSnapshot,null);
      assert.deepEqual(restricted.financials,[]);
    });
    await t.test('MD-TST-017B-C07-C1-002 exact count beyond lookahead and consistent snapshot under concurrent writer',async()=>{
      const patientId='synthetic-dossier-coverage', otherId='synthetic-dossier-other';
      const get=async id=>{const res=await request('/api/sql/patients/'+id+'/dossier',{token:admin});assert.equal(res.status,200);return res.json();};
      await pool.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key) VALUES('coverage-more-f-1',$1,$2,'Synthetic','installment','Coverage',1,'1405-09-18'),('coverage-more-f-2',$1,$2,'Synthetic','installment','Coverage',1,'1405-09-18')",[clinic,patientId]);
      const large=await get(patientId);
      assert.equal(large.balanceInputSnapshot.counts.financials,303);
      assert.equal(large.financials.length,300);
      const before=await get(otherId);
      assert.equal(before.balanceInputSnapshot.counts.financials,1);
      assert.equal(before.treatments[0].id,'coverage-other-t-1');
      const writer=await pool.connect();
      let pending;
      try {
        await writer.query('BEGIN');
        const {rows:[owner]}=await writer.query('SELECT pg_backend_pid() AS pid');
        await writer.query('LOCK TABLE appointments IN ACCESS EXCLUSIVE MODE');
        // API must have selected the patient before reaching the blocked appointment read.
        pending=get(otherId).then(value=>({value}),error=>({error}));
        let blocked=false;
        for(let attempt=0;attempt<100;attempt++){
          const {rows:[row]}=await pool.query("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%appointments%' AND $1::int=ANY(pg_blocking_pids(pid))) AS blocked",[owner.pid]);
          if(row.blocked){blocked=true;break;}
          await delay(30);
        }
        assert.equal(blocked,true,'dossier did not reach the controlled concurrent-write barrier');
        await writer.query("UPDATE treatments SET final_price=final_price+12345 WHERE id='coverage-other-t-1' AND clinic_id=$1 AND patient_id=$2",[clinic,otherId]);
        await writer.query("INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key) VALUES('coverage-concurrent-f',$1,$2,'Synthetic','installment','Concurrent',42,'1405-09-18')",[clinic,otherId]);
        await writer.query('COMMIT');
        const result=await pending;
        if(result.error)throw result.error;
        const during=result.value;
        assert.deepEqual(during.balanceInputSnapshot,before.balanceInputSnapshot);
        assert.deepEqual(during.treatments,before.treatments);
        assert.deepEqual(during.financials,before.financials);
        const after=await get(otherId);
        assert.equal(after.balanceInputSnapshot.counts.financials,2);
        assert.equal(after.treatments[0].finalPrice,before.treatments[0].finalPrice+12345);
        assert.ok(after.financials.some(row=>row.id==='coverage-concurrent-f'&&row.amount===42));
      } finally {
        try{await writer.query('ROLLBACK');}finally{writer.release();}
        if(pending)await pending;
      }
    });
    await t.test('MD-TST-017B-C07-C2B-MSG-001 shared phone is not canonical dossier message ownership',async()=>{
      // Legacy clinic_messages has no patient_id. No patient dossier may expose
      // these rows solely through a matching phone, even for the admin.
      const a='c2b-msg-patient-a',b='c2b-msg-patient-b',phone='00000000001',message='c2b-legacy-message';
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name,phone) VALUES($1,$3,'msg-a','Synthetic A',$4),($2,$3,'msg-b','Synthetic B',$4)",[a,b,clinic,phone]);
      await pool.query("INSERT INTO clinic_messages(id,clinic_id,target_name,target_phone,category,title,body,sent_date_key,status) VALUES($1,$2,'Synthetic B',$3,'sms','Synthetic fixture','Synthetic content','1405-09-18','sent')",[message,clinic,phone]);
      const observed=[];
      for(const [role,token] of [['admin',admin],['staff',current]])for(const id of [a,b]){
        const response=await request('/api/sql/patients/'+id+'/dossier',{token});
        assert.equal(response.status,200);
        assert.equal(response.headers.get('cache-control'),'no-store');
        const result=await response.json();
        assert.equal(result.patient.id,id);
        assert.ok(Array.isArray(result.messages));
        observed.push({role,id,ids:result.messages.map(m=>m.id)});
      }
      const stillStored=await pool.query("SELECT id FROM clinic_messages WHERE clinic_id=$1 AND id=$2",[clinic,message]);
      assert.deepEqual(stillStored.rows,[{id:message}],'legacy record must remain preserved');
      assert.deepEqual(observed,[{role:'admin',id:a,ids:[]},{role:'admin',id:b,ids:[]},{role:'staff',id:a,ids:[]},{role:'staff',id:b,ids:[]}]);
    });
    await t.test('MD-TST-017B-C07-C1-PERF-001 bounded indexed dossier workload and transaction cleanup',async()=>{
      assert.equal(clinic,'minadental_main');
      await pool.query(await readFile(new URL('./fixtures/dossier-performance-fixture.sql',import.meta.url),'utf8'));
      const expected={scope:'sql-patient-inputs-repeatable-read-v1',counts:{treatments:2000,financials:2000,implants:500},monetaryAuthority:false};
      const one=async()=>{
        const started=performance.now();
        const res=await request('/api/sql/patients/perf-p-0/dossier',{token:admin});
        assert.equal(res.status,200);
        assert.equal(res.headers.get('cache-control'),'no-store');
        const data=await res.json();
        assert.deepEqual(data.balanceInputSnapshot,expected);
        assert.deepEqual([data.treatments.length,data.financials.length,data.implants.length],[300,300,100]);
        assert.deepEqual(data.balanceInputTruncation,{treatments:true,financials:true,implants:true});
        for(const rows of [data.treatments,data.financials,data.implants])assert.ok(rows.every(row=>row.patientId==='perf-p-0'));
        return performance.now()-started;
      };
      await one();await one();
      const elapsed=[];
      for(let batch=0;batch<6;batch++)elapsed.push(...await Promise.all(Array.from({length:4},()=>one())));
      elapsed.sort((a,b)=>a-b);
      const p95=elapsed[Math.ceil(elapsed.length*0.95)-1],max=elapsed.at(-1);
      const {rows:[connections]}=await pool.query("SELECT count(*) FILTER (WHERE state='idle in transaction')::int AS idle_tx, count(*) FILTER (WHERE backend_type='client backend')::int AS clients FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()");
      console.log('MD-EVD-017B-C07-C1-PERF-001 '+JSON.stringify({requests:elapsed.length,concurrency:4,targetRows:4500,backgroundRows:22000,p95Ms:Math.round(p95*100)/100,maxMs:Math.round(max*100)/100,idleTransactions:connections.idle_tx,otherClientConnections:connections.clients}));
      assert.equal(elapsed.length,24);
      assert.ok(p95<=2000,'provisional isolated workload p95 budget 2000 ms');
      assert.ok(max<=5000,'provisional isolated workload max budget 5000 ms');
      assert.equal(connections.idle_tx,0,'completed requests must not leave idle transactions');
    });

    // Synthetic patient-only backup restore: use the actual saved checkpoint and production HTTP.
    const snapshotPatient=(id,fullName,archiveVersion)=>({id,fileNumber:id,fullName,phone:'',secondaryPhone:'',nationalId:'',birthYear:'',medicalAlerts:'',notes:'',createdByUid:'staff:'+adminId,archiveVersion});
    const checkpoint=id=>({id,label:'Synthetic pre-restore checkpoint',jalaliDateKey:'1405/09/27',jalaliTime:'12:00',createdBy:'Synthetic admin',summary:'Synthetic patient-only restore',payloadJson:JSON.stringify({clinicName:'Synthetic test clinic',patients:[]})});
    const restore=(patients,preRestoreBackup)=>request('/api/sql/restore',{token:admin,method:'POST',body:{payload:{clinicName:'Synthetic test clinic',reminderPrefs:{},patients},preRestoreBackup}});
    const saveCheckpoint=async backup=>{const res=await request('/api/sql/backups',{token:admin,method:'POST',body:backup});assert.equal(res.status,200);assert.equal((await res.json()).ok,true);};
    const patientState=async id=>(await pool.query('SELECT clinic_id,full_name,archive_version::text AS version,archived_at,updated_at FROM patients WHERE id=$1',[id])).rows[0];
    const restoreAudits=async id=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='RESTORE_SNAPSHOT' AND entity_type='backup' AND entity_id=$1",[id])).rows[0].n;
    const checkpointState=async id=>(await pool.query('SELECT * FROM clinic_backups WHERE id=$1',[id])).rows;
    await t.test('MD-TST-017B-C07-C2B-DELETE-049 saved checkpoint can restore patient and rotates generation without replaying historical archive',async()=>{
      const id='restore-checkpoint-fixture',backup=checkpoint('restore-checkpoint-049'),key=randomUUID();
      await pool.query('INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$1,$3)',[id,clinic,'Synthetic pre-restore patient']);
      const original=await patientState(id);
      const remove=(operationId,expectedPatientVersion)=>repo.deleteEntitySql({entityType:'patient',id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId,expectedPatientVersion});
      await remove(key,original.version);
      const archived=await patientState(id);assert.ok(archived.archived_at);
      await saveCheckpoint(backup);const saved=await checkpointState(backup.id);assert.equal(saved.length,1);
      const response=await restore([snapshotPatient(id,'Synthetic restored patient',original.version)],backup);
      const body=await response.json();assert.equal(response.status,200,JSON.stringify({status:response.status,body}));
      assert.equal(body.ok,true);const restored=await patientState(id);
      assert.equal(restored.archived_at,null);assert.equal(restored.full_name,'Synthetic restored patient');
      assert.notEqual(restored.version,original.version);assert.notEqual(restored.version,archived.version);
      assert.deepEqual(await checkpointState(backup.id),saved);assert.equal(await restoreAudits(backup.id),1);
      const replay=await remove(key,original.version);assert.equal(replay.replayed,true);
      await assert.rejects(remove(randomUUID(),original.version),/CONFLICT_PATIENT_ARCHIVE_VERSION_CHANGED/);
      assert.deepEqual(await patientState(id),restored);
      assert.equal((await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='ARCHIVE_PATIENT' AND entity_id=$1",[id])).rows[0].n,1);
    });
    await t.test('MD-TST-017B-C07-C2B-DELETE-050 snapshot collision with another clinic rolls back patient changes checkpoint and restore audit',async()=>{
      const own='restore-collision-own-050',foreign='restore-collision-foreign-050',backup=checkpoint('restore-checkpoint-050');
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$3,$1,'Synthetic own'),($2,'fixture-other-clinic',$2,'Synthetic other')",[own,foreign,clinic]);
      const before={own:await patientState(own),foreign:await patientState(foreign),checkpoint:await checkpointState(backup.id),audit:await restoreAudits(backup.id)};
      const response=await restore([snapshotPatient(own,'Synthetic should roll back',before.own.version),snapshotPatient(foreign,'Synthetic unauthorized replacement',before.foreign.version)],backup);
      const body=await response.json();
      const after={own:await patientState(own),foreign:await patientState(foreign),checkpoint:await checkpointState(backup.id),audit:await restoreAudits(backup.id)};
      assert.deepEqual({status:response.status,code:body.code,state:after},{status:409,code:'CONFLICT_RESTORE_PATIENT_CLINIC',state:before});
    });
    await t.test('MD-TST-017B-C07-C2B-DELETE-051 concurrent reuse of already-saved checkpoint is single-use and immutable',async()=>{
      const id='restore-concurrent-051',backup=checkpoint('restore-checkpoint-051');
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$1,'Synthetic original')",[id,clinic]);const before=await patientState(id);
      await saveCheckpoint(backup);const saved=await checkpointState(backup.id);
      const result=await Promise.all([restore([snapshotPatient(id,'Synthetic concurrent A',before.version)],backup),restore([snapshotPatient(id,'Synthetic concurrent B',before.version)],backup)]);
      const responses=await Promise.all(result.map(async r=>({status:r.status,body:await r.json()})));
      assert.deepEqual(responses.map(r=>r.status).sort(),[200,409],JSON.stringify(responses));
      assert.equal(responses.find(r=>r.status===409).body.code,'CONFLICT_RESTORE_CHECKPOINT_USED');
      const winner=responses[0].status===200?'Synthetic concurrent A':'Synthetic concurrent B';
      const after=await patientState(id);assert.equal(after.full_name,winner);assert.notEqual(after.version,before.version);
      assert.deepEqual(await checkpointState(backup.id),saved);assert.equal(await restoreAudits(backup.id),1);
      const repeat=await restore([snapshotPatient(id,'Synthetic replay must not write',before.version)],backup);
      assert.equal(repeat.status,409);assert.equal((await repeat.json()).code,'CONFLICT_RESTORE_CHECKPOINT_USED');assert.deepEqual(await patientState(id),after);
    });
    await t.test('MD-TST-017B-C07-C2B-DELETE-053 mismatched pre-existing checkpoint fails without mutation',async()=>{
      const id='restore-mismatch-053',backup=checkpoint('restore-checkpoint-053');
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$1,'Synthetic original')",[id,clinic]);const before=await patientState(id);
      await saveCheckpoint(backup);const saved=await checkpointState(backup.id);
      const response=await restore([snapshotPatient(id,'Synthetic must not write',before.version)],{...backup,payloadJson:'{"patients":[{"id":"mismatch"}]}'});
      const body=await response.json();assert.equal(response.status,409);assert.equal(body.code,'CONFLICT_RESTORE_CHECKPOINT_MISMATCH');
      assert.deepEqual(await patientState(id),before);assert.deepEqual(await checkpointState(backup.id),saved);assert.equal(await restoreAudits(backup.id),0);
    });


    // 073: Synthetic ownership fixture. All dynamic SQL identifiers come only from the fixed descriptors below.
    await pool.query(await readFile(new URL('./fixtures/restore-ownership-fixture.sql',import.meta.url),'utf8'));
    const foreignClinic='fixture-other-restore-clinic',ownPatient='restore-073-own-patient',foreignPatient='restore-073-other-patient',foreignStaff='restore-073-other-staff';
    await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$3,$1,'Synthetic own patient'),($2,$4,$2,'Synthetic foreign patient')",[ownPatient,foreignPatient,clinic,foreignClinic]);
    await pool.query("INSERT INTO staff_members(id,clinic_id,name,email,role,share_model) VALUES($1,$2,'Synthetic foreign staff','restore-other@fixture.invalid','doctor','percent')",[foreignStaff,foreignClinic]);
    const entities=[
      {key:'appointments',table:'appointments',label:'appointment',linked:true,marker:'reason',required:{patient_id:ownPatient}},
      {key:'treatments',table:'treatments',label:'treatment',linked:true,marker:'title',required:{patient_id:ownPatient}},
      {key:'labOrders',table:'lab_orders',label:'lab order',linked:true,marker:'work_type',required:{patient_id:ownPatient}},
      {key:'implants',table:'implant_cases',label:'implant',linked:true,marker:'brand',required:{patient_id:ownPatient}},
      {key:'financials',table:'financial_items',label:'financial',linked:true,marker:'title',required:{patient_id:ownPatient,patient_name:'Synthetic patient',kind:'installment',title:'Synthetic old',due_date_key:'1405/09/27'}},
      {key:'inventory',table:'inventory_items',label:'inventory',linked:false,marker:'name',required:{name:'Synthetic old',category:'Synthetic category'}},
      {key:'messages',table:'clinic_messages',label:'message',linked:false,marker:'title',required:{}},
      {key:'customReminders',table:'reminders',label:'reminder',linked:true,marker:'title',required:{title:'Synthetic old',due_date_key:'1405/09/27',patient_id:ownPatient}},
    ];
    const entityRow=async(d,id)=>(await pool.query('SELECT * FROM '+d.table+' WHERE id=$1',[id])).rows;
    const seedEntity=async(d,id,owner,patientId=ownPatient)=>{
      const values={id,clinic_id:owner,...d.required,[d.marker]:'Synthetic old'};
      if(d.linked)values.patient_id=patientId;
      const cols=Object.keys(values);
      await pool.query('INSERT INTO '+d.table+'('+cols.join(',')+') VALUES('+cols.map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(values));
    };
    const restoreRecord=(d,id,patientId=ownPatient,change='Synthetic restored')=>({
      id,patientId,patientName:'Synthetic patient',patientPhone:'',doctorName:'Synthetic doctor',doctorId:'',title:change,name:change,reason:change,workType:change,brand:change,category:'Synthetic category',kind:'installment',dateKey:'1405/09/27',dueDateKey:'1405/09/27',sendDateKey:'1405/09/27',sentDateKey:'1405/09/27',time:'10:00',amount:17,quantity:3,basePrice:17,finalPrice:17,notes:'Synthetic fixture',assignedToStaffId:'',targetName:'Synthetic recipient',body:'Synthetic message'
    });
    const restorePayload=(payload,backup)=>request('/api/sql/restore',{token:admin,method:'POST',body:{payload:{clinicName:'Synthetic ownership restore',reminderPrefs:{},...payload},preRestoreBackup:backup}});
    const clinicStamp=async()=>(await pool.query('SELECT updated_at FROM clinics WHERE clinic_id=$1',[clinic])).rows[0];
    const assertRestoreConflict=async({d,id,payload,backup,expected})=>{
      const before={patient:await patientState(ownPatient),foreignPatient:await patientState(foreignPatient),row:await entityRow(d,id),checkpoint:await checkpointState(backup.id),audit:await restoreAudits(backup.id),clinic:await clinicStamp()};
      const response=await restorePayload({patients:[snapshotPatient(ownPatient,'Synthetic preceding write must roll back',before.patient.version)],...payload},backup);
      const body=await response.json();
      const after={patient:await patientState(ownPatient),foreignPatient:await patientState(foreignPatient),row:await entityRow(d,id),checkpoint:await checkpointState(backup.id),audit:await restoreAudits(backup.id),clinic:await clinicStamp()};
      assert.deepEqual({status:response.status,code:body.code,state:after},{status:409,code:expected,state:before});
    };
    for(const [index,d] of entities.entries()){
      const number=String(index+1).padStart(3,'0');
      await t.test('MD-TST-017B-C07-C2B-RESTORE-'+number+' '+d.label+' foreign row collision aborts checkpoint and prior patient write',async()=>{
        const id='restore-073-foreign-row-'+number,backup=checkpoint('restore-073-checkpoint-'+number);
        await seedEntity(d,id,foreignClinic,foreignPatient);
        await assertRestoreConflict({d,id,payload:{[d.key]:[restoreRecord(d,id)]},backup,expected:'CONFLICT_RESTORE_ENTITY_CLINIC'});
      });
    }
    for(const [index,d] of entities.filter(x=>x.linked).entries()){
      const number=String(index+9).padStart(3,'0');
      await t.test('MD-TST-017B-C07-C2B-RESTORE-'+number+' '+d.label+' rejects foreign patient reference in a new row',async()=>{
        const id='restore-073-foreign-reference-'+number,backup=checkpoint('restore-073-checkpoint-'+number);
        await assertRestoreConflict({d,id,payload:{[d.key]:[restoreRecord(d,id,foreignPatient)]},backup,expected:'CONFLICT_RESTORE_PATIENT_REFERENCE'});
      });
    }
    await t.test('MD-TST-017B-C07-C2B-RESTORE-015 legacy reminder in preference snapshot cannot bind a foreign patient',async()=>{
      const d=entities.find(x=>x.key==='customReminders'),id='restore-073-legacy-reminder',backup=checkpoint('restore-073-checkpoint-015');
      await assertRestoreConflict({d,id,payload:{reminderPrefs:{customReminders:[restoreRecord(d,id,foreignPatient)]}},backup,expected:'CONFLICT_RESTORE_PATIENT_REFERENCE'});
    });
    for(const [number,key,field] of [['016','treatments','doctorId'],['017','customReminders','assignedToStaffId']]){
      await t.test('MD-TST-017B-C07-C2B-RESTORE-'+number+' '+key+' cannot reference staff from a different clinic',async()=>{
        const d=entities.find(x=>x.key===key),id='restore-073-foreign-staff-'+number,backup=checkpoint('restore-073-checkpoint-'+number);
        await assertRestoreConflict({d,id,payload:{[key]:[{...restoreRecord(d,id),[field]:foreignStaff}]},backup,expected:'CONFLICT_RESTORE_STAFF_REFERENCE'});
      });
    }
    await t.test('MD-TST-017B-C07-C2B-RESTORE-018 missing nonempty patient reference fails closed',async()=>{
      const d=entities.find(x=>x.key==='financials'),id='restore-073-missing-patient',backup=checkpoint('restore-073-checkpoint-018');
      await assertRestoreConflict({d,id,payload:{financials:[restoreRecord(d,id,'restore-073-never-present')]},backup,expected:'CONFLICT_RESTORE_PATIENT_REFERENCE'});
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-019 same-clinic mixed restore inserts and updates eight entity types including a patient created in the snapshot',async()=>{
      const newPatient='restore-073-created-patient',backup=checkpoint('restore-073-checkpoint-019');
      const payload={patients:[snapshotPatient(newPatient,'Synthetic new patient',undefined)],reminderPrefs:{}};
      for(const d of entities){
        const updateId='restore-073-own-update-'+d.key,newId='restore-073-own-new-'+d.key;
        await seedEntity(d,updateId,clinic);
        payload[d.key]=[restoreRecord(d,updateId,ownPatient),restoreRecord(d,newId,newPatient)];
        if(d.key==='treatments')payload[d.key][0].doctorId=adminId;
        if(d.key==='customReminders')payload[d.key][0].assignedToStaffId=adminId;
      }
      payload.financials.push({...restoreRecord(entities.find(x=>x.key==='financials'),'restore-073-unlinked-expense',''),kind:'expense'});
      payload.reminderPrefs.customReminders=[restoreRecord(entities.find(x=>x.key==='customReminders'),'restore-073-legacy-own-reminder','')];
      const response=await restorePayload(payload,backup);const body=await response.json();assert.equal(response.status,200,JSON.stringify({status:response.status,body}));assert.equal(body.ok,true);
      assert.equal((await patientState(newPatient)).clinic_id,clinic);
      for(const d of entities)for(const [prefix,patientId] of [['update',ownPatient],['new',newPatient]]){
        const [row]=await entityRow(d,'restore-073-own-'+prefix+'-'+d.key);
        assert.equal(row.clinic_id,clinic);assert.equal(row[d.marker],'Synthetic restored');if(d.linked)assert.equal(row.patient_id,patientId);
      }
      assert.equal((await entityRow(entities[4],'restore-073-unlinked-expense'))[0].patient_id,'');
      assert.equal((await entityRow(entities[7],'restore-073-legacy-own-reminder'))[0].patient_id,'');
      assert.equal((await checkpointState(backup.id)).length,1);assert.equal(await restoreAudits(backup.id),1);
    });
    const backupAuditCount=async id=>(await pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='BACKUP' AND entity_type='backup' AND entity_id=$1",[id])).rows[0].n;
    const postBackup=backup=>request('/api/sql/backups',{token:admin,method:'POST',body:backup});
    await t.test('MD-TST-017B-C07-C2B-RESTORE-020 backup save refuses foreign checkpoint ID without changing metadata or audit',async()=>{
      const original=checkpoint('restore-073-backup-foreign');
      await pool.query('INSERT INTO clinic_backups(id,clinic_id,label,jalali_date_key,jalali_time,created_by,summary,drive_file_id,payload_json) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[original.id,foreignClinic,original.label,original.jalaliDateKey,original.jalaliTime,original.createdBy,original.summary,'synthetic-original-drive',original.payloadJson]);
      const before={row:await checkpointState(original.id),audit:await backupAuditCount(original.id)};
      const response=await postBackup({...original,summary:'Synthetic forbidden change',driveFileId:'synthetic-foreign-drive'});const body=await response.json();
      assert.deepEqual({status:response.status,code:body.code,row:await checkpointState(original.id),audit:await backupAuditCount(original.id)},{status:409,code:'CONFLICT_BACKUP_CHECKPOINT',...before});
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-021 backup save refuses same-clinic immutable payload mismatch without metadata overwrite',async()=>{
      const original=checkpoint('restore-073-backup-mismatch');await saveCheckpoint(original);
      const before={row:await checkpointState(original.id),audit:await backupAuditCount(original.id)};
      const response=await postBackup({...original,payloadJson:'{"patients":[{"id":"mismatch"}]}',summary:'Synthetic forbidden change',driveFileId:'synthetic-mismatch-drive'});const body=await response.json();
      assert.deepEqual({status:response.status,code:body.code,row:await checkpointState(original.id),audit:await backupAuditCount(original.id)},{status:409,code:'CONFLICT_BACKUP_CHECKPOINT',...before});
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-022 backup metadata update rolls back if its audit insert fails',async()=>{
      const original=checkpoint('restore-073-backup-audit');await saveCheckpoint(original);
      const before={row:await checkpointState(original.id),audit:await backupAuditCount(original.id)};
      await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fixture_073_backup_audit_failure CHECK (action <> 'BACKUP' OR entity_id <> 'restore-073-backup-audit') NOT VALID");
      let response;try{response=await postBackup({...original,summary:'Synthetic should roll back',driveFileId:'synthetic-rollback-drive'});await response.json();}
      finally{await pool.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_073_backup_audit_failure');}
      assert.deepEqual({status:response.status,row:await checkpointState(original.id),audit:await backupAuditCount(original.id)},{status:500,...before});
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-023 backup save allows exact same-clinic snapshot metadata update with audit',async()=>{
      const original=checkpoint('restore-073-backup-exact');await saveCheckpoint(original);
      const [before]=await checkpointState(original.id);const audit=await backupAuditCount(original.id);
      const response=await postBackup({...original,summary:'Synthetic revised summary',driveFileId:'synthetic-exact-drive'});assert.equal(response.status,200);assert.equal((await response.json()).ok,true);
      const [after]=await checkpointState(original.id);
      assert.deepEqual(after,{...before,summary:'Synthetic revised summary',drive_file_id:'synthetic-exact-drive'});assert.equal(await backupAuditCount(original.id),audit+1);
    });


    // 074: independent synthetic restore probes; runtime stays exactly at the engineering baseline.
    // A rejected import must leave the complete tested financial/clinical rows, receipt/link,
    // prior patient write, checkpoint and audit state unchanged.
    const financialState074=async(ids,operationId,backup)=>({
      rows:(await pool.query('SELECT * FROM financial_items WHERE id=ANY($1::text[]) ORDER BY id',[ids])).rows,
      receipt:operationId?(await pool.query('SELECT * FROM financial_operation_receipts WHERE operation_id=$1',[operationId])).rows:[],
      link:operationId?(await pool.query('SELECT * FROM financial_installment_settlements WHERE operation_id=$1',[operationId])).rows:[],
      patient:await patientState(ownPatient),clinic:await clinicStamp(),
      backup:await checkpointState(backup.id),audit:await restoreAudits(backup.id),
    });
    const assertFinanceRestoreRejected074=async({number,records,ids,operationId,code})=>{
      const backup=checkpoint('restore-074-checkpoint-'+number);
      const before=await financialState074(ids,operationId,backup);
      const response=await restorePayload({patients:[snapshotPatient(ownPatient,'Synthetic preceding write must roll back',before.patient.version)],financials:records},backup);
      const body=await response.json();
      const after=await financialState074(ids,operationId,backup);
      assert.deepEqual({status:response.status,code:body.code,state:after},{status:409,code,state:before});
    };
    const makeSettlement074=async(number)=>{
      const patientId='restore-074-settle-patient-'+number,sourceId='restore-074-settle-source-'+number,operationId=randomUUID();
      await pool.query("INSERT INTO patients(id,clinic_id,file_number,full_name) VALUES($1,$2,$1,'Synthetic settlement patient')",[patientId,clinic]);
      const source={id:sourceId,patientId,patientName:'Synthetic settlement patient',kind:'installment',title:'Synthetic installment',amount:120,dueDateKey:'1405-09-18',status:'pending'};
      await repo.upsertEntitySql({entityType:'financial',record:source,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const response=await request('/api/sql/financials/installments/'+sourceId+'/settle-standalone',{token:admin,method:'POST',body:{operationId,expectedPatientId:patientId,expectedAmount:120,expectedDueDateKey:source.dueDateKey,confirm:true}});
      const committed=await response.json();
      assert.equal(response.status,200,JSON.stringify({status:response.status,code:committed.code}));
      assert.equal(committed.source.status,'paid');assert.equal(committed.payment.kind,'payment');
      return {source,committed,operationId,ids:[sourceId,committed.payment.id]};
    };
    await t.test('MD-TST-017B-C07-C2B-RESTORE-024 stale pre-settlement snapshot cannot reopen a committed installment',async()=>{
      const {source,operationId,ids}=await makeSettlement074('024');
      await assertFinanceRestoreRejected074({number:'024',records:[source],operationId,ids,code:'CONFLICT_RESTORE_FINANCIAL_SETTLEMENT'});
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-025 restore cannot rewrite the receipt-bound payment amount',async()=>{
      const {committed,operationId,ids}=await makeSettlement074('025');
      await assertFinanceRestoreRejected074({number:'025',records:[{...committed.payment,amount:1}],operationId,ids,code:'CONFLICT_RESTORE_FINANCIAL_SETTLEMENT'});
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-026 restore cannot manufacture a reserved settlement payment identity',async()=>{
      const id='settlement-restore-074-synthetic-reserved';
      await assertFinanceRestoreRejected074({number:'026',records:[{id,patientId:ownPatient,kind:'payment',title:'Synthetic forged receipt payment',amount:120,dueDateKey:'1405-09-18',status:'paid'}],ids:[id],code:'CONFLICT_RESTORE_FINANCIAL_SETTLEMENT'});
    });
    for(const [number,change,description] of [['027',{status:'returned'},'return'],['028',{amount:1},'reduce']]){
      await t.test('MD-TST-017B-C07-C2B-RESTORE-'+number+' restore cannot '+description+' a held guarantee',async()=>{
        const id='restore-074-guarantee-'+number;
        const guarantee={id,patientId:ownPatient,patientName:'Synthetic patient',kind:'guarantee_check',title:'Synthetic held guarantee',amount:120000,dueDateKey:'1405/09/18',status:'pending',checkNumber:'synthetic-'+number};
        await repo.upsertEntitySql({entityType:'financial',record:guarantee,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
        await assertFinanceRestoreRejected074({number,records:[{...guarantee,...change}],ids:[id],code:'CONFLICT_RESTORE_GUARANTEE_REVIEW_REQUIRED'});
      });
    }
    await t.test('MD-TST-017B-C07-C2B-RESTORE-029 restore cannot silently remove a clinical treatment link',async()=>{
      const id='restore-074-linked-financial',treatmentId='restore-074-linked-treatment';
      await pool.query("INSERT INTO treatments(id,clinic_id,patient_id,title) VALUES($1,$2,$3,'Synthetic treatment')",[treatmentId,clinic,ownPatient]);
      const record={id,patientId:ownPatient,patientName:'Synthetic patient',kind:'installment',title:'Synthetic linked installment',amount:100,dueDateKey:'1405/09/18',status:'pending',linkedTreatmentId:treatmentId};
      await repo.upsertEntitySql({entityType:'financial',record,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const {linkedTreatmentId,...stale}=record;
      await assertFinanceRestoreRejected074({number:'029',records:[stale],ids:[id],code:'CONFLICT_RESTORE_FINANCIAL_METADATA_REVIEW'});
      assert.equal((await pool.query('SELECT patient_id FROM treatments WHERE id=$1',[treatmentId])).rows[0].patient_id,ownPatient);
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-030 restore cannot attach a financial item to a clinical treatment of another patient',async()=>{
      const id='restore-074-cross-patient-financial',treatmentId='restore-074-cross-patient-treatment';
      await pool.query("INSERT INTO treatments(id,clinic_id,patient_id,title) VALUES($1,$2,$3,'Synthetic other patient treatment')",[treatmentId,clinic,'restore-073-created-patient']);
      await assertFinanceRestoreRejected074({number:'030',records:[{id,patientId:ownPatient,kind:'installment',title:'Synthetic wrong link',amount:100,dueDateKey:'1405/09/18',status:'pending',linkedTreatmentId:treatmentId}],ids:[id],code:'CONFLICT_RESTORE_FINANCIAL_REFERENCE'});
    });


    await t.test('MD-TST-017B-C07-C2B-RESTORE-031 same-patient treatment link and safe held guarantee can be restored atomically',async()=>{
      const treatmentId='restore-074-own-treatment',financialId='restore-074-own-linked',guaranteeId='restore-074-own-guarantee';
      const guarantee={id:guaranteeId,patientId:ownPatient,patientName:'Synthetic patient',kind:'guarantee_check',title:'Synthetic original guarantee',amount:120000,dueDateKey:'1405/09/18',status:'pending',checkNumber:'synthetic-031'};
      await repo.upsertEntitySql({entityType:'financial',record:guarantee,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      const backup=checkpoint('restore-074-checkpoint-031');
      const response=await restorePayload({treatments:[{id:treatmentId,patientId:ownPatient,title:'Synthetic restored treatment'}],
        financials:[{id:financialId,patientId:ownPatient,kind:'installment',title:'Synthetic linked item',amount:100,dueDateKey:'1405/09/18',status:'pending',linkedTreatmentId:treatmentId},{...guarantee,title:'Synthetic updated description'}]},backup);
      const body=await response.json();assert.equal(response.status,200,JSON.stringify({status:response.status,code:body.code}));assert.equal(body.ok,true);
      assert.equal((await pool.query('SELECT patient_id FROM treatments WHERE id=$1',[treatmentId])).rows[0].patient_id,ownPatient);
      const [financial]=(await pool.query('SELECT patient_id,notes FROM financial_items WHERE id=$1',[financialId])).rows;
      assert.equal(financial.patient_id,ownPatient);assert.match(financial.notes,/"linkedTreatmentId":"restore-074-own-treatment"/);
      const [held]=(await pool.query('SELECT amount,status,patient_id,check_number,title FROM financial_items WHERE id=$1',[guaranteeId])).rows;
      assert.deepEqual(held,{amount:120000,status:'pending',patient_id:ownPatient,check_number:'synthetic-031',title:'Synthetic updated description'});
      assert.equal((await checkpointState(backup.id)).length,1);assert.equal(await restoreAudits(backup.id),1);
    });


    // 075: financial operation history, owner, installment and period authority.
    const record075=(number,extra={})=>({id:'restore-075-finance-'+number,patientId:ownPatient,patientName:'Synthetic patient',kind:'payment',title:'Synthetic restore finance',amount:100,dueDateKey:'1405-09-18',status:'paid',...extra});
    const save075=(record,operationId)=>repo.upsertEntitySql({entityType:'financial',record,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId});
    const state075=async(id,backup)=>({
      rows:(await pool.query('SELECT * FROM financial_items WHERE id=$1',[id])).rows,
      receipts:(await pool.query('SELECT * FROM financial_operation_receipts WHERE entity_id=$1 ORDER BY operation_id',[id])).rows,
      cancellations:(await pool.query('SELECT * FROM financial_operation_cancellations WHERE entity_id=$1 ORDER BY operation_id',[id])).rows,
      patient:await patientState(ownPatient),clinic:(await pool.query('SELECT * FROM clinics WHERE clinic_id=$1',[clinic])).rows,
      backup:await checkpointState(backup.id),audit:await restoreAudits(backup.id),
    });
    const reject075=async(number,record,code,prefs={})=>{
      const backup=checkpoint('restore-075-checkpoint-'+number),before=await state075(record.id,backup);
      const res=await restorePayload({patients:[snapshotPatient(ownPatient,'Synthetic preceding write must roll back',before.patient.version)],financials:[record],reminderPrefs:prefs},backup);
      const body=await res.json(),after=await state075(record.id,backup);
      assert.deepEqual({status:res.status,code:body.code,state:after},{status:409,code,state:before});
    };
    await t.test('MD-TST-017B-C07-C2B-RESTORE-032 committed ordinary receipt cannot be rewritten by restore',async()=>{
      const p=record075('032'),key=randomUUID();await save075(p,key);
      assert.equal((await pool.query('SELECT operation_kind FROM financial_operation_receipts WHERE operation_id=$1',[key])).rows[0].operation_kind,'upsert');
      await reject075('032',{...p,amount:1},'CONFLICT_RESTORE_FINANCIAL_RECEIPT');
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-033 deleted financial identity cannot be resurrected through backup restore',async()=>{
      const p=record075('033'),key=randomUUID();await save075(p);
      const result=await repo.deleteEntitySql({entityType:'financial',id:p.id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx,operationId:key});
      assert.equal(result.operationKind,'delete');assert.equal(result.replayed,false);
      await reject075('033',p,'CONFLICT_RESTORE_FINANCIAL_RECEIPT');
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-034 cancelled unknown financial identity requires reconciliation before restore',async()=>{
      const p=record075('034'),key=randomUUID();
      const result=await repo.cancelUncommittedFinancialOperationSql({operationId:key,entityId:p.id,actorUid:'staff:'+adminId,actorEmail:adminEmail,ctx});
      assert.equal(result.status,'cancelled');
      await reject075('034',p,'CONFLICT_RESTORE_FINANCIAL_CANCELLATION');
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-035 existing financial cannot move to a different same-clinic patient',async()=>{
      const p=record075('035');await save075(p);
      await reject075('035',{...p,patientId:'restore-073-created-patient'},'CONFLICT_RESTORE_FINANCIAL_OWNER');
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-036 patient-bearing financial cannot be imported with blank patient identity',async()=>{
      const p=record075('036',{patientId:''});
      await reject075('036',p,'CONFLICT_RESTORE_FINANCIAL_OWNER');
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-037 absent installment cannot become paid via generic restore',async()=>{
      const p=record075('037',{kind:'installment',status:'paid'});
      await reject075('037',p,'CONFLICT_RESTORE_INSTALLMENT_ATOMIC_REQUIRED');
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-038 existing pending installment paid steps cannot advance via restore',async()=>{
      const p=record075('038',{kind:'installment',status:'pending',installmentTotalCount:2,installmentPaidCount:0});await save075(p);
      await reject075('038',{...p,installmentPaidCount:1},'CONFLICT_RESTORE_INSTALLMENT_ATOMIC_REQUIRED');
    });
    const withFinancePeriod075=async(run)=>{
      const prior=(await pool.query('SELECT reminder_prefs_json FROM clinics WHERE clinic_id=$1',[clinic])).rows[0].reminder_prefs_json;
      await pool.query('UPDATE clinics SET reminder_prefs_json=$1 WHERE clinic_id=$2',[JSON.stringify({...JSON.parse(prior||'{}'),lockedFinanceMonths:['1405/09']}),clinic]);
      try{await run();}finally{await pool.query('UPDATE clinics SET reminder_prefs_json=$1 WHERE clinic_id=$2',[prior,clinic]);}
    };
    await t.test('MD-TST-017B-C07-C2B-RESTORE-039 old locked financial period cannot be escaped by moving due date and omitting lock',async()=>{
      const p=record075('039');await save075(p);
      await withFinancePeriod075(()=>reject075('039',{...p,dueDateKey:'1405-10-18',amount:1},'CONFLICT_RESTORE_FINANCIAL_PERIOD'));
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-040 unlocked financial restore succeeds while current month lock survives incoming empty list',async()=>{
      const p=record075('040',{dueDateKey:'1405-10-18'});await save075(p);
      await withFinancePeriod075(async()=>{
        const backup=checkpoint('restore-075-checkpoint-040');
        const response=await restorePayload({financials:[{...p,title:'Synthetic permitted description'}],reminderPrefs:{lockedFinanceMonths:[]}},backup);
        const body=await response.json();assert.equal(response.status,200,JSON.stringify({status:response.status,code:body.code}));
        const [row]=(await pool.query('SELECT title,amount,patient_id FROM financial_items WHERE id=$1',[p.id])).rows;
        assert.deepEqual(row,{title:'Synthetic permitted description',amount:100,patient_id:ownPatient});
        const prefs=JSON.parse((await pool.query('SELECT reminder_prefs_json FROM clinics WHERE clinic_id=$1',[clinic])).rows[0].reminder_prefs_json);
        assert.deepEqual(prefs.lockedFinanceMonths,['1405/09']);
        assert.equal((await checkpointState(backup.id)).length,1);assert.equal(await restoreAudits(backup.id),1);
      });
    });
    await t.test('MD-TST-017B-C07-C2B-RESTORE-041 new financial with locked issue month cannot import into unlocked due month',async()=>{
      const p=record075('041',{dueDateKey:'1405-10-18',issueDateKey:'1405-09-20'});
      await withFinancePeriod075(()=>reject075('041',p,'CONFLICT_RESTORE_FINANCIAL_PERIOD',{lockedFinanceMonths:[]}));
    });

    await t.test('permission change closes SSE on heartbeat; disabled account rejected',async()=>{
      const stream=await openStream(current);
      try{
        await pool.query('UPDATE staff_members SET permissions_json=$1 WHERE id=$2',[JSON.stringify(['patients_view','finance_view']),doctorId]);
        await expectStreamClosed(stream);
        await pool.query('UPDATE staff_members SET active=false WHERE id=$1',[doctorId]);
        await revision(current,401);await login(doctorEmail,newPassword,403);
      }finally{stream.close();}
    });
  }finally{
    if(child&&child.exitCode===null){child.kill('SIGTERM');await Promise.race([childExit,delay(3000)]);if(child.exitCode===null)child.kill('SIGKILL');}
    await pool.end();
  }
});
