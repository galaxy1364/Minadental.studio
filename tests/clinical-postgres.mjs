// Only on a disposable runner with a fresh PostgreSQL service.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const env=process.env;
const local=env.MD_LOCAL_PG==='temporary';
if(!local) assert.equal(env.GITHUB_ACTIONS,'true');
assert.equal(env.MD_DISPOSABLE_QA,'yes');
assert.equal(env.SQL_HOST,'127.0.0.1');
assert.equal(env.SQL_PORT,local?'55447':'5432');
assert.equal(env.SQL_USER,'postgres');
assert.equal(env.SQL_PASSWORD,'qa_only');
assert.ok(['md_qa','md_qa_restore'].includes(env.SQL_DB_NAME));
const file=join(env.RUNNER_TEMP,'md-finance.json');
const {pool,databaseTransport}=await import('../src/db/index.ts');
// No network access or real credentials in the transport checks.
assert.equal(databaseTransport({SQL_HOST:'127.0.0.1',SQL_SSL:'false'}).ssl,false);
const remote = 'aws-1-us-west-2.pooler.supabase.com';
assert.equal(databaseTransport({SQL_HOST:remote,SQL_SSL:'false'}).ssl.rejectUnauthorized,true);
for (const mode of ['require','disable','verify-full','no-verify']) {
  const cfg=databaseTransport({SQL_HOST:'localhost',DATABASE_URL:'postgres://test:fake%40pw@'+remote+':5432/postgres?sslmode='+mode+'&ssl=false&application_name=qa'});
  const url=new URL(cfg.connectionString);
  assert.equal(cfg.ssl.rejectUnauthorized,true);
  assert.equal(cfg.isSupabasePooler,true);
  assert.equal(url.searchParams.has('sslmode'),false);
  assert.equal(url.searchParams.has('ssl'),false);
  assert.equal(url.searchParams.get('application_name'),'qa');
  assert.equal(url.password,'fake%40pw');
}
assert.throws(()=>databaseTransport({SQL_HOST:remote,SQL_CA_FILE:'/nonexistent/minadental-test.pem'}),/ENOENT/);
assert.throws(()=>databaseTransport({DATABASE_URL:'postgres://localhost/db?host=example.invalid'}),/single host/);
console.log('Verified PostgreSQL transport configuration');

const {CLINIC_ID,upsertEntitySql,exportFullClinicSnapshotSql:snapshot,restoreSnapshotSql}=await import('../src/db/clinicRepo.ts');
const {hasRestoreCollections}=await import('../src/domain/restoreShape.ts');
const actor={actorUid:'qa',actorEmail:'qa@example.invalid',ctx:{isOwner:true,staff:{role:'admin',permissions:[]}}};
const save=record=>upsertEntitySql({...actor,entityType:'financial',record});
const due={id:'i1',kind:'installment',patientId:'p1',patientName:'آزمون',toothPalmer:'UR 6',
  title:'قسط',status:'pending',amount:8000000,dueDateKey:'1405-10-07',notes:'',installmentPlanId:'plan'};
const pay=id=>save({...due,kind:'payment',id,status:'paid',installmentPlanId:undefined,
  collectionRequest:{id:due.id,paidCount:0,amount:due.amount,dueDateKey:due.dueDateKey}});
const rows=async sql=>(await pool.query(sql)).rows;
const state=async()=>({
  items:await rows('select id,patient_id,amount,status,kind,notes,archived_at::text,deleted_by_uid,delete_reason from financial_items order by id'),
  ledger:await rows('select transaction_id,financial_item_id,account_code,debit_rial,credit_rial from ledger_entries order by id')
});
try {
  assert.deepEqual(await rows('select current_database() as name'),[{name:env.SQL_DB_NAME}]);
  assert.equal((await rows("select indexname from pg_indexes where schemaname='public' and indexname like '%_trgm_idx'")).length,7);
  assert.deepEqual(await rows('select clinic_id from clinics'),[]);
  assert.deepEqual(await state(),{items:[],ledger:[]});
  await pool.query("insert into clinics(clinic_id,clinic_name,owner_email) values($1,'QA','qa@example.invalid')",[CLINIC_ID]);
  if(env.SQL_DB_NAME==='md_qa'){
    const people=[1,2].map(n=>({id:'p'+n,fullName:'آزمون بیمار '+n,phone:'0900000000'+n,fileNumber:String(1050+n)}));
    for(const record of people) await upsertEntitySql({...actor,entityType:'patient',record});
    const book=(person,time)=>upsertEntitySql({...actor,entityType:'appointment',record:{
      id:'apt-'+person.id,patientId:person.id,patientName:person.fullName,patientPhone:person.phone,
      dateKey:due.dueDateKey,time,doctorName:'پزشک آزمون',unitName:'یونیت اول',durationMin:45,status:'scheduled'}});
    const bookings=await Promise.allSettled(people.map(person=>book(person,'09:00')));
    assert.equal(bookings.filter(x=>x.status==='fulfilled').length,1);
    const loser=bookings.findIndex(x=>x.status==='rejected');
    assert.match(String(bookings[loser].reason),/CONFLICT_(DOCTOR|UNIT)_OVERLAP/);
    await book(people[loser],'09:45');
    console.log('two patients, competing booking and adjacent booking passed');
    await save({...due,patientName:people[0].fullName});
    const start=await state();
    assert.equal(start.items.length,1);
    assert.equal(start.items[0].status,'pending');
    await pool.query(`create sequence qa_fault;
      create function qa_fail() returns trigger language plpgsql as $$
      begin perform nextval('qa_fault'); raise exception 'qa injected fault'; end; $$;
      create trigger qa_block before insert on ledger_entries for each row execute function qa_fail()`);
    await assert.rejects(()=>pay('fault'));
    assert.equal((await rows('select is_called from qa_fault'))[0].is_called,true);
    assert.deepEqual(await state(),start);
    await pool.query('drop trigger qa_block on ledger_entries');
    const results=await Promise.allSettled([pay('r1'),pay('r2')]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const committed=await state();
    assert.equal(committed.items.length,2);
    assert.ok(committed.items.every(x=>x.status==='paid'&&x.amount===due.amount));
    assert.equal(committed.ledger.length,2);
    assert.ok(committed.ledger.every(x=>x.financial_item_id===committed.items[1].id));
    for(const col of ['debit_rial','credit_rial'])
      assert.equal(committed.ledger.reduce((n,x)=>n+Number(x[col]),0),due.amount);
    await assert.rejects(()=>pay('retry'));
    assert.deepEqual(await state(),committed);
    await save({...due,id:'old',installmentPlanId:'old-plan'});
    await pool.query("update financial_items set archived_at='2026-12-28 06:00:00',deleted_by_uid='qa',delete_reason='duplicate' where id='old'");
    const expected=await state();
    const payload=await snapshot();
    assert.ok(hasRestoreCollections(payload));
    assert.equal(payload.patients.length,2);
    assert.equal(payload.appointments.length,2);
    writeFileSync(file,JSON.stringify({payload,expected}),{flag:'wx',mode:0o600});
  } else {
    const {payload,expected}=JSON.parse(readFileSync(file,'utf8'));
    const preRestoreBackup={id:'qa-checkpoint',label:'qa',jalaliDateKey:due.dueDateKey,
      jalaliTime:'09:00',summary:'QA',createdBy:'qa',payloadJson:JSON.stringify(await snapshot())};
    const broken=structuredClone(payload);
    broken.ledgerEntriesRaw.pop();
    await assert.rejects(()=>restoreSnapshotSql({...actor,payload:broken,preRestoreBackup}),
      err=>err.cause?.message==='UNBALANCED_RESTORE_LEDGER');
    assert.deepEqual(await state(),{items:[],ledger:[]});
    assert.equal((await snapshot()).patients.length,0);
    console.log('unbalanced restore rolled back before import');
    await restoreSnapshotSql({...actor,payload,preRestoreBackup});
    const restored=await snapshot();
    const links=data=>data.appointments.map(a=>[a.id,a.patientId,a.dateKey,a.time,a.durationMin,
      data.patients.find(p=>p.id===a.patientId)?.fileNumber]).sort();
    assert.deepEqual(links(restored),links(payload));
    assert.equal(restored.patients.length,2);
    console.log('patient and booking links restored');
    assert.deepEqual(await state(),expected);
    await restoreSnapshotSql({...actor,payload,preRestoreBackup});
    assert.deepEqual(await state(),expected);
    for (const mode of ['conflict','duplicate','invalid','amount']) {
      const bad=structuredClone(payload);
      bad.financials[0].amount=123;
      const first=bad.ledgerEntriesRaw[0];
      if(mode==='conflict') first.description='different';
      if(mode==='duplicate') bad.ledgerEntriesRaw.push(first);
      if(mode==='invalid') delete first.id;
      if(mode==='amount') delete first.debitRial;
      await assert.rejects(()=>restoreSnapshotSql({...actor,payload:bad,preRestoreBackup}),
        err=>err.cause?.message===(mode==='conflict'?'RESTORE_LEDGER_CONFLICT':'INVALID_RESTORE_LEDGER_ROW'));
      assert.deepEqual(await state(),expected);
    }
    console.log('repeat restore and rollback on ledger conflict, duplicate or missing ID passed');
    await save({...due,id:'i2',installmentPlanId:'plan2'});
    await save({...due,id:'r3',kind:'payment',status:'paid',installmentPlanId:undefined,
      collectionRequest:{id:'i2',paidCount:0,amount:due.amount,dueDateKey:due.dueDateKey}});
    assert.equal((await state()).ledger.length,4);
    for(let n=0;n<20;n++){
      const id='multi'+n;
      await save({...due,id,installmentPlanId:id});
      const collect=suffix=>save({...due,id:id+suffix,kind:'payment',status:'paid',installmentPlanId:undefined,
        collectionRequest:{id,paidCount:0,amount:due.amount,dueDateKey:due.dueDateKey}});
      const [race,view]=await Promise.all([Promise.allSettled([collect('a'),collect('b')]),snapshot()]);
      assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
      const paid=view.financials.find(x=>x.id===id).status==='paid';
      const matches=x=>x===id+'a'||x===id+'b';
      assert.equal(view.financials.filter(x=>matches(x.id)).length,paid?1:0);
      assert.equal(view.ledgerEntriesRaw.filter(x=>matches(x.financialItemId)).length,paid?2:0);
    }
    const final=await state();
    assert.equal(final.ledger.length,44);
    assert.equal(final.items.filter(x=>x.kind==='payment').length,22);
    console.log('20 concurrent payment races with snapshots passed');
  }
  console.log('Passed',env.SQL_DB_NAME);
} finally {await pool.end()}
