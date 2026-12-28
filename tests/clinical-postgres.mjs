// Only on a disposable GitHub runner with a fresh PostgreSQL service.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const env=process.env;
assert.equal(env.GITHUB_ACTIONS,'true');
assert.equal(env.MD_DISPOSABLE_QA,'yes');
assert.equal(env.SQL_HOST,'127.0.0.1');
assert.equal(env.SQL_PORT,'5432');
assert.equal(env.SQL_USER,'postgres');
assert.equal(env.SQL_PASSWORD,'qa_only');
assert.ok(['md_qa','md_qa_restore'].includes(env.SQL_DB_NAME));
const file=join(env.RUNNER_TEMP,'md-finance.json');
const {pool}=await import('../src/db/index.ts');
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
  assert.deepEqual(await rows('select clinic_id from clinics'),[]);
  assert.deepEqual(await state(),{items:[],ledger:[]});
  await pool.query("insert into clinics(clinic_id,clinic_name,owner_email) values($1,'QA','qa@example.invalid')",[CLINIC_ID]);
  if(env.SQL_DB_NAME==='md_qa'){
    await save({...due});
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
    writeFileSync(file,JSON.stringify({payload,expected}),{flag:'wx',mode:0o600});
  } else {
    const {payload,expected}=JSON.parse(readFileSync(file,'utf8'));
    const preRestoreBackup={id:'qa-checkpoint',label:'qa',jalaliDateKey:due.dueDateKey,
      jalaliTime:'09:00',summary:'QA',createdBy:'qa',payloadJson:JSON.stringify(await snapshot())};
    await restoreSnapshotSql({...actor,payload,preRestoreBackup});
    assert.deepEqual(await state(),expected);
    await save({...due,id:'i2',installmentPlanId:'plan2'});
    await save({...due,id:'r3',kind:'payment',status:'paid',installmentPlanId:undefined,
      collectionRequest:{id:'i2',paidCount:0,amount:due.amount,dueDateKey:due.dueDateKey}});
    assert.equal((await state()).ledger.length,4);
  }
  console.log('Passed',env.SQL_DB_NAME);
} finally {await pool.end()}
