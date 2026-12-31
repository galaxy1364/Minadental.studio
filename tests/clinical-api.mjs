// Disposable PostgreSQL only. Real application routes, staff cookies and browser IndexedDB.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {once} from 'node:events';
const env=process.env;
assert.equal(env.MD_DISPOSABLE_QA,'yes');
assert.equal(env.SQL_HOST,'127.0.0.1');
assert.equal(env.SQL_DB_NAME,'md_qa_api');
assert.equal(env.SQL_PORT,env.MD_LOCAL_PG==='temporary'?'55447':'5432');
assert.equal(env.SQL_PASSWORD,'qa_only');
assert.equal(env.MINADENTAL_NO_AUTO_START,'1');
const {chromium}=await import(env.MD_PACKAGED_CHROME?'playwright-core':'playwright');
const opts={};
if(env.MD_PACKAGED_CHROME){
  const {default:c}=await import('@sparticuz/chromium');
  opts.args=c.args.filter(x=>x!=='--single-process');opts.executablePath=await c.executablePath();
}
const {pool}=await import('../src/db/index.ts');
const {CLINIC_ID,setStaffPasswordSql}=await import('../src/db/clinicRepo.ts');
const {createClinicApiApp}=await import('../server.ts');
const {isImplantCoveredByTreatment,getStandaloneActiveImplants}=await import('../src/utils/financeEngine.ts');
const im={patientName:'بیمار تست',patientId:'p',toothPalmer:'UR 6',stage:'placed'};
const treatment={...im,patientId:'other',title:'ایمپلنت'};
assert.equal(isImplantCoveredByTreatment(im,[treatment]),false);
assert.equal(getStandaloneActiveImplants([im],[treatment]).length,1);
assert.equal(getStandaloneActiveImplants([im],[{...treatment,patientId:'p'}]).length,0);
let server,browser;
try {
  assert.equal((await pool.query('select 1 from clinics')).rowCount,0);
  await pool.query("insert into clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) values($1,'QA','owner@example.invalid',$2)",
    [CLINIC_ID,JSON.stringify({securityLock:{strictAdminOnlyEdit:false}})]);
  const password=randomUUID();
  for(const [role,permissions] of [['secretary',['patients_write','appointments_write']],['doctor',['patients_write','treatments_write']],['accountant',['finance_manage']],['admin',['patients_write','finance_manage']]]){
    await pool.query("insert into staff_members(id,clinic_id,name,email,role,share_model,permissions_json) values($1,$2,$1,$3,$5,'percent',$4)",
      [role,CLINIC_ID,role+'@example.invalid',JSON.stringify(permissions),role==='accountant'?'assistant':role]);
    await setStaffPasswordSql({staffId:role,newPassword:password,actorUid:'qa',actorEmail:'owner@example.invalid',ctx:{isOwner:true,staff:{role:'admin'}}});
  }
  const app=await createClinicApiApp();
  server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const bundleResult=await build({
    entryPoints:['src/utils/clinicIndexedDb.ts'],
    bundle:true,
    write:false,
    format:'esm',
    platform:'browser',
    target:'es2022',
    sourcemap:'inline',
    logLevel:'silent'
  });
  const code=bundleResult.outputFiles[0].text;
  browser=await chromium.launch(opts);
  const diagnostics=[];
  async function session(role){
    const ctx=await browser.newContext();
    const page=await ctx.newPage();
    page.on('console',msg=>{if(msg.type()==='error')diagnostics.push(`[${role}:console] ${msg.text()}`)});
    page.on('pageerror',err=>diagnostics.push(`[${role}:pageerror] ${err.message}`));
    page.on('requestfailed',req=>diagnostics.push(`[${role}:requestfailed] ${req.url()} ${req.failure()?.errorText||''}`));
    await page.route(url+'/qa-client',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>QA</title>'}));
    await page.goto(url+'/qa-client');
    await page.route(url+'/qa-db.js',route=>route.fulfill({contentType:'text/javascript',body:code}));
    await page.evaluate(async()=>{window.db=await import('/qa-db.js')});
    const status=await page.evaluate(async data=>(await fetch('/api/auth/staff-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,{identifier:role+'@example.invalid',password});
    assert.equal(status,200,role+' login '+status+' '+diagnostics.join('; '));
    return page;
  }
  const [a,b,c,d]=await Promise.all(['secretary','doctor','accountant','admin'].map(session));
  console.log('4 independent browser profiles signed in');
  const write=(page,record,key=randomUUID(),version,entityType='patient')=>page.evaluate(async args=>{
    const r=await fetch('/api/sql/entity',{method:'POST',headers:{'Content-Type':'application/json','X-Idempotency-Key':args.key},
      body:JSON.stringify({entityType:args.entityType,record:args.record,expectedUpdatedAt:args.version})});
    const data=await r.json();
    return {status:r.status,replayed:r.headers.get('X-Idempotent-Replayed'),code:data.code,updated:data.entityUpdatedAtIso,ok:data.ok};
  },{record,key,version,entityType});
  const boot=page=>page.evaluate(async()=>{const r=await fetch('/api/sql/bootstrap');if(!r.ok)throw Error(String(r.status));return r.json()});
  const patient={id:'qa-p',fileNumber:'1051',phone:'09000000001',fullName:'بیمار تست'};
  await a.context().setOffline(true);
  assert.ok(await a.evaluate(payload=>db.idbEnqueueOutbox({id:'qa',method:'UPSERT',entityType:'patient',ownerUid:'staff:secretary',payload,createdAt:Date.now()}),patient));
  assert.equal(await b.evaluate(async()=>(await db.idbReadOutbox(true)).length),0);
  // Discard the page's JS state before reconnecting. The route fixtures only supply the test shell.
  await a.reload();
  await a.evaluate(async()=>{window.db=await import('/qa-db.js')});
  assert.equal(await a.evaluate(()=>navigator.onLine),false);
  await a.context().setOffline(false);
  const row=await a.evaluate(async()=>(await db.idbReadOutbox(true))[0]);
  const first=await write(a,row.payload,row.idempotencyKey);
  assert.equal(first.status,200,JSON.stringify(first));assert.ok(first.updated&&first.ok);
  // Simulate interruption after a successful commit but before the queue acknowledgement.
  await a.reload();
  await a.evaluate(async()=>{window.db=await import('/qa-db.js')});
  const pending=await a.evaluate(()=>db.idbReadOutbox(true));
  assert.equal(pending.length,1);
  assert.equal(pending[0].idempotencyKey,row.idempotencyKey);
  const replay=await write(a,pending[0].payload,pending[0].idempotencyKey);
  assert.equal(replay.replayed,'true');assert.equal(replay.updated,first.updated);
  assert.ok(await a.evaluate(x=>db.acknowledgeOutboxItem(x),row));
  assert.deepEqual(await a.evaluate(()=>db.idbReadOutbox(true)),[]);
  assert.equal((await boot(b)).patients.find(x=>x.id===patient.id).fileNumber,'1051');
  const edit=await write(b,{...patient,fullName:'ویرایش پزشک'},randomUUID(),first.updated);
  assert.equal(edit.status,200,JSON.stringify(edit));
  const stale=await write(a,{...patient,fullName:'ویرایش قبلی'},randomUUID(),first.updated);
  assert.equal(stale.status,409,JSON.stringify(stale));assert.equal(stale.code,'CONFLICT_STALE_VERSION');
  assert.equal((await boot(a)).patients.find(x=>x.id===patient.id).fullName,'ویرایش پزشک');
  console.log('offline record, HTTP replay, cross-profile read and stale version passed');
  const due={id:'qa-due',installmentPlanId:'md23-plan',patientId:patient.id,patientName:patient.fullName,kind:'installment',title:'قسط',amount:8000000,dueDateKey:'1405-10-07',status:'pending'};
  assert.equal((await write(a,due,randomUUID(),undefined,'financial')).status,403);
  assert.equal((await write(c,due,randomUUID(),undefined,'financial')).status,200);
  assert.equal((await boot(a)).financials.length,0);
  assert.equal((await boot(c)).financials.length,1);
  assert.equal((await write(c,{...patient,id:'forbidden',fileNumber:'1052'})).status,403);
  assert.equal((await pool.query('select 1 from patients')).rowCount,1);
  console.log('role permissions, financial visibility and patient count passed');
  // MD22 exercises the HTTP and IndexedDB boundaries directly in four isolated profiles.
  const reloadQueue=async()=>{
    await a.reload();
    await a.evaluate(async()=>{
      window.db=await import('/qa-db.js');
      db.setOutboxActiveOwnerUid('staff:secretary');
    });
  };
  await a.context().setOffline(true);
  const local={...patient,fullName:'اصلاح آفلاین پذیرش'};
  assert.ok(await a.evaluate(({payload,expectedUpdatedAt})=>{
    db.setOutboxActiveOwnerUid('staff:secretary');
    return db.idbEnqueueOutbox({id:'md22',method:'UPSERT',entityType:'patient',
      ownerUid:'staff:secretary',payload,expectedUpdatedAt,createdAt:Date.now()});
  },{payload:local,expectedUpdatedAt:edit.updated}));
  await reloadQueue();
  assert.equal(await a.evaluate(()=>navigator.onLine),false);
  // Simulate a delayed callback after the local session changes, before reconnect.
  const ownership=await a.evaluate(async()=>{
    const [snapshot]=await db.idbReadOutbox(true);
    db.setOutboxActiveOwnerUid('staff:doctor');
    const otherVisible=(await db.idbReadOutbox(true)).length;
    const otherAck=await db.acknowledgeOutboxItem(snapshot);
    db.setOutboxActiveOwnerUid(null);
    const signedOutAck=await db.acknowledgeOutboxItem(snapshot);
    db.setOutboxActiveOwnerUid('staff:secretary');
    const pendingAck=db.acknowledgeOutboxItem(snapshot);
    db.setOutboxActiveOwnerUid(null);
    db.setOutboxActiveOwnerUid('staff:secretary');
    const interruptedAck=await pendingAck;
    const restored=await db.idbReadOutbox(true);
    return {otherVisible,otherAck,signedOutAck,interruptedAck,preserved:restored.length===1 &&
      restored[0].queueVersion===snapshot.queueVersion};
  });
  assert.deepEqual(ownership,{otherVisible:0,otherAck:false,signedOutAck:false,interruptedAck:false,preserved:true});
  console.log('MD22 user switch and signed-out delayed acknowledgement preserved the original mutation');
  const checkDue=data=>assert.deepEqual(data.financials.map(x=>[x.id,Number(x.amount),x.status]),
    [[due.id,due.amount,due.status]]);
  let revision=edit.updated,winner;
  for(let round=0;round<12;round++){
    const candidates=['پزشک','مدیر'].map(role=>({...patient,fullName:role+' '+round}));
    const [doctor,manager,ledger]=await Promise.all([
      write(b,candidates[0],randomUUID(),revision),
      write(d,candidates[1],randomUUID(),revision),boot(c)
    ]);
    checkDue(ledger);
    const results=[doctor,manager];
    assert.deepEqual(results.map(x=>x.status).sort(),[200,409],JSON.stringify(results));
    assert.equal(results.find(x=>x.status===409).code,'CONFLICT_STALE_VERSION');
    const index=results.findIndex(x=>x.status===200);
    winner=candidates[index];
    assert.ok(results[index].updated && results[index].updated!==revision);
    revision=results[index].updated;
    const views=await Promise.all([boot(b),boot(d)]);
    for(const view of views)assert.deepEqual(view.patients.map(x=>x.fullName),[winner.fullName]);
    assert.equal(views[0].financials.length,0);
    checkDue(views[1]);
  }
  console.log('MD22 12 competing doctor/admin write pairs and concurrent finance reads passed');
  await a.context().setOffline(false);
  const queued=await a.evaluate(()=>db.idbReadOutbox(true));
  assert.equal(queued.length,1);
  const mutation=queued[0];
  assert.equal(mutation.expectedUpdatedAt,edit.updated);
  assert.ok(mutation.idempotencyKey);
  const denied=await write(a,mutation.payload,mutation.idempotencyKey,mutation.expectedUpdatedAt);
  assert.equal(denied.status,409);
  assert.equal(denied.code,'CONFLICT_STALE_VERSION');
  const current=(await boot(a)).patients[0];
  assert.equal(current.fullName,winner.fullName);
  const conflict={id:'md22-conflict',ownerUid:mutation.ownerUid,entityType:'patient',entityId:patient.id,
    title:'تداخل',localPayload:mutation.payload,serverPayload:current,localExpectedUpdatedAt:edit.updated,
    serverUpdatedAt:revision,conflictCode:denied.code,message:'تداخل نسخه',createdAt:Date.now()};
  assert.ok(await a.evaluate(([item,entry])=>db.moveOutboxToConflict(item,entry),[mutation,conflict]));
  await reloadQueue();
  assert.deepEqual(await a.evaluate(()=>db.idbReadOutbox(true)),[]);
  assert.deepEqual(await a.evaluate(()=>db.idbReadConflicts()),[conflict]);
  // Simulate an operator explicitly combining the two versions after review.
  const merged={...winner,fullName:winner.fullName+' '+local.fullName};
  const resolution=await write(a,merged,randomUUID(),revision);
  assert.equal(resolution.status,200);
  for(const view of await Promise.all([boot(a),boot(b),boot(d)])){
    assert.deepEqual(view.patients.map(x=>[x.id,x.fullName]),[[patient.id,merged.fullName]]);
  }
  checkDue(await boot(c));
  await a.evaluate(id=>db.idbRemoveConflict(id),conflict.id);
  await reloadQueue();
  assert.deepEqual(await a.evaluate(()=>db.idbReadConflicts()),[]);
  console.log('MD22 offline conflict survived reload and explicit resolution converged with unchanged installment');
  // MD23. Inject a failure after installment updates but before ledger commit.
  const treatment={id:'md23-t',patientId:patient.id,patientName:merged.fullName,doctorId:'doctor',
    doctorName:'پزشک تست',title:'ترمیم',toothPalmer:'UR6',serviceId:'qa-service',basePrice:8000000,
    discount:0,finalPrice:8000000,paidAmount:0,labCost:0,dateKey:'1405-10-07',status:'completed',priceLocked:false,notes:''};
  const pay={patientId:patient.id,planId:due.installmentPlanId,amount:3000000,currencyUnit:'TOMAN',
    paymentMethod:'cash',paidDateKey:'1405-10-07',receiptId:'md23-receipt'};
  const entityPath='/api/sql/entity',payPath='/api/sql/collect-installment-plan';
  const treatmentKey=randomUUID(),paymentKey=randomUUID();
  const post=(page,path,key,body)=>page.evaluate(async({path,key,body})=>{
    try{
      const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',
        'X-Idempotency-Key':key},body:JSON.stringify(body)});
      const data=await response.json();
      return {status:response.status,code:data.code,replay:response.headers.get('X-Idempotent-Replayed'),
        receipt:data.receiptId,before:data.outstandingBefore,after:data.outstandingAfter};
    }catch(error){if(error instanceof TypeError)return {lost:true};throw error}
  },{path,key,body});
  const collect=()=>post(c,payPath,paymentKey,pay);
  const treat=()=>post(b,entityPath,treatmentKey,{entityType:'treatment',record:treatment});
  const ledger=async()=> (await pool.query(
    'select count(*)::int as n,coalesce(sum(debit_rial),0)::int as debit,coalesce(sum(credit_rial),0)::int as credit from ledger_entries where financial_item_id=$1',
    [pay.receiptId])).rows[0];
  await pool.query(`CREATE SEQUENCE md23_hit; CREATE FUNCTION md23_fail() RETURNS trigger LANGUAGE plpgsql AS $fault$
    BEGIN PERFORM nextval('md23_hit'); RAISE EXCEPTION 'MD23_TEST_ROLLBACK'; END; $fault$;
    CREATE TRIGGER md23_fault BEFORE INSERT ON ledger_entries FOR EACH ROW
    WHEN (NEW.financial_item_id='md23-receipt') EXECUTE FUNCTION md23_fail()`);
  try{
    const failed=await collect();
    assert.ok(failed.status>=400,JSON.stringify(failed));
    // Sequence changes survive rollback, proving the ledger trigger actually fired.
    assert.equal((await pool.query('select is_called from md23_hit')).rows[0].is_called,true);
  }finally{
    await pool.query('DROP TRIGGER md23_fault ON ledger_entries; DROP FUNCTION md23_fail(); DROP SEQUENCE md23_hit');
  }
  checkDue(await boot(c));
  assert.deepEqual(await ledger(),{n:0,debit:0,credit:0});
  assert.equal((await pool.query('select 1 from idempotency_keys where scope_key=$1',
    ['varplan:'+CLINIC_ID+':'+paymentKey])).rowCount,0);
  console.log('MD23 failed collection left no receipt, ledger rows or replay marker');
  // Forward the real POST, discard only the successful response, then reload.
  async function loseResponse(page,path,send){
    let accepted;
    await page.route(url+path,async route=>{
      const response=await route.fetch({maxRetries:0});
      accepted=response.status();
      await route.abort('connectionreset');
    },{times:1});
    const lost=await send();
    assert.equal(accepted,200,path+' '+accepted);
    assert.deepEqual(lost,{lost:true});
    await page.reload();
  }
  await Promise.all([loseResponse(b,entityPath,treat),loseResponse(c,payPath,collect)]);
  const recover=(page,key)=>page.evaluate(async({key,plan})=>{
    const r=await fetch('/api/sql/plan-state/'+plan,{headers:{'X-Pending-Payment':key}});
    const data=await r.json();
    return [r.status,data.recoveredReceipt?.receiptId??null,data.outstandingTotal];
  },{key,plan:pay.planId});
  assert.deepEqual(await recover(c,paymentKey),[200,pay.receiptId,5000000]);
  assert.deepEqual(await recover(d,paymentKey),[200,null,5000000]);
  assert.deepEqual(await recover(c,randomUUID()),[200,null,5000000]);
  console.log('MD24 lost-response receipt lookup passed with actor and key isolation');
  const wave=fn=>Promise.all(Array.from({length:6},()=>fn()));
  const [treatmentsRetried,collections,views]=await Promise.all([wave(treat),wave(collect),wave(()=>boot(d))]);
  for(const response of [...treatmentsRetried,...collections]){
    assert.equal(response.status,200,JSON.stringify(response));
    assert.equal(response.replay,'true');
  }
  for(const response of collections){
    assert.deepEqual([response.receipt,response.before,response.after],[pay.receiptId,8000000,5000000]);
  }
  for(const view of [...views,await boot(d)]){
    assert.deepEqual(view.treatments.map(x=>x.id),[treatment.id]);
    assert.equal(view.financials.filter(x=>x.id===pay.receiptId).length,1);
    assert.equal(Number(view.financials.find(x=>x.id===due.id).installmentAllocatedAmount),pay.amount);
  }
  assert.deepEqual(await ledger(),{n:2,debit:pay.amount,credit:pay.amount});
  console.log('MD23 lost both successful responses, 12 replays and 6 concurrent reads passed, one treatment and one receipt, 5000000 remaining');
  // Exercise the real React form and SQL client. Supply only authentication context
  // from the already logged-in finance profile and keep its actual session cookie.
  const ui=await build({
    stdin:{contents:`
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {VariableInstallmentModal} from './src/components/VariableInstallmentModal';
      window.mountPayment=(due)=>createRoot(document.body.appendChild(document.createElement('main'))).render(
        <VariableInstallmentModal planId={due.installmentPlanId} patientId={due.patientId}
          patientName={due.patientName} focusedInstallment={due} planInstallments={[due]}
          onCommitted={()=>{}} onClose={()=>{}}/>);`,loader:'tsx',resolveDir:process.cwd()},
    plugins:[{name:'fixture-identity',setup(api){
      api.onResolve({filter:/\/(ClinicContext|firebase)$/},args=>({path:args.path,namespace:'fixture'}));
      api.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
        export const useClinic=()=>({activeStaff:{id:'accountant'}});
        export const getStaffPasswordSessionUser=()=>({uid:'staff:accountant'});
        export const getFirebaseIdToken=async()=>null;
        export const getCurrentFirebaseAuthUser=()=>null;`}));
    }}],bundle:true,format:'iife',write:false,define:{'process.env.NODE_ENV':'"production"'}
  });
  const mount=async()=>{
    await c.addScriptTag({content:ui.outputFiles[0].text});
    await c.evaluate(row=>window.mountPayment(row),due);
  };
  let posts=0,receipt;
  c.on('request',req=>{if(req.url()===url+payPath&&req.method()==='POST')posts++});
  await c.route(url+payPath,async route=>{
    const response=await route.fetch({maxRetries:0});
    receipt=await response.json();
    await route.abort('connectionreset');
  },{times:1});
  await mount();
  const dropped=c.waitForEvent('requestfailed',{predicate:req=>req.url()===url+payPath,timeout:15000});
  await c.locator('button[type=submit]').click({timeout:12000});
  await dropped;
  assert.ok(receipt?.ok && receipt.receiptId,receipt?.code);
  assert.equal(receipt.outstandingAfter,0);
  await c.reload();
  await mount();
  await c.getByText('رسید پرداخت قبلی بازیابی شد').waitFor({timeout:10000});
  await c.getByText(receipt.receiptId,{exact:true}).waitFor();
  assert.equal(posts,1);
  assert.equal((await boot(d)).financials.filter(x=>x.id===receipt.receiptId).length,1);
  console.log('MD24 React form recovered the lost receipt after reload with exactly one POST');
  const logout=await a.evaluate(async()=>{
    const r=await fetch('/api/auth/staff-logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    return [r.status,(await fetch('/api/sql/bootstrap')).status];
  });
  assert.deepEqual(logout,[200,401]);
  assert.equal((await pool.query("select count(*)::int as n from idempotency_keys where entity_type='sec_rev_jti' and expires_at>now()")).rows[0].n,1);
  assert.equal((await boot(b)).patients.length,1);
  console.log('MD17 offline reload, pre-ack reload, queue drain and isolated logout passed');
  // MD27: anonymous booking clients, then verify the signed-in staff calendar.
  const {getJalaliKeyInTehran,addDaysToJalaliKey}=await import('../src/utils/jalali.ts');
  const today=getJalaliKeyInTehran();
  const day=n=>addDaysToJalaliKey(today,n);
  const config=async(enabled,minutes=30)=>{
    const prefs={publicBooking:{enabled,advanceDays:4,slotDurationMin:minutes,workStartTime:'09:00',workEndTime:'17:00'},
      doctorShifts:[{doctorName:'doctor',weekdays:[0,1,2,3,4,5,6],startTime:'09:00',endTime:'17:00',blockedDates:[day(3)]}],
      intradayBlocks:[{doctorName:'doctor',dateKey:day(1),startTime:'12:00',endTime:'13:00'}]};
    await pool.query('update clinics set reminder_prefs_json=(reminder_prefs_json::jsonb || $1::jsonb)::text where clinic_id=$2',[JSON.stringify(prefs),CLINIC_ID]);
  };
  const bookingURL=url+'/api/booking/public/';
  const slots=async(offset,doctorName='doctor')=>{
    const response=await fetch(bookingURL+'slots?'+new URLSearchParams({dateKey:day(offset),doctorName}));
    assert.equal(response.status,200);
    return (await response.json()).slots;
  };
  const reserve=async(n,time='09:00',offset=1,doctorName='doctor')=>{
    const response=await fetch(bookingURL+'book',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({fullName:['آزمایشی الف','آزمایشی ب','آزمایشی ج','آزمایشی د'][n],
        phone:'0912000000'+n,dateKey:day(offset),doctorName,time,reason:'معاینه'})});
    const result=await response.json();
    return {status:response.status,id:result.booking?.appointmentId,code:result.code};
  };
  await pool.query('update clinics set next_file_number=2000 where clinic_id=$1',[CLINIC_ID]);
  await config(false);
  assert.deepEqual(await slots(1),[]);
  assert.equal((await reserve(0)).status,409);
  await config(true);
  assert.ok((await slots(1)).includes('09:00'));
  const race=await Promise.all([reserve(0),reserve(1)]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409],JSON.stringify(race));
  const win=race.findIndex(r=>r.status===200);
  assert.equal((await reserve(win,'10:00')).code,'BOOKING_PATIENT_SAME_DAY');
  assert.equal((await pool.query('select 1 from patients')).rowCount,2);
  assert.deepEqual((await boot(b)).appointments.map(x=>x.id),[race[win].id]);
  assert.ok(!(await slots(1)).includes('09:00'));
  console.log('MD27 disabled portal, same-slot race, duplicate patient and calendar visibility passed');
  assert.deepEqual(await slots(3),[]);
  assert.ok(!(await slots(1)).includes('12:00'));
  assert.deepEqual(await slots(-1),[],'past day offered');
  assert.deepEqual(await slots(4),[],'outside booking window');
  assert.deepEqual(await slots(1,'unknown-doctor'),[],'unknown clinician offered');
  assert.equal((await reserve(2,'11:00',4)).status,409);
  assert.equal((await reserve(2,'11:00',1,'unknown-doctor')).status,409);
  await config(true,120);
  assert.deepEqual(await slots(2),['09:00','11:00','13:00','15:00']);
  const distinct=await Promise.all([reserve(2,'09:00',2),reserve(3,'11:00',2)]);
  assert.deepEqual(distinct.map(r=>r.status),[200,200]);
  const files=(await pool.query("select file_number from patients where id like 'pat-web-%' order by file_number")).rows;
  assert.deepEqual(files.map(r=>r.file_number),['2001','2002','2003']);
  assert.equal((await boot(b)).appointments.length,3);
  console.log('MD27 booking window, staff list, blocked shifts, 120-minute slots and concurrent file numbering passed');
  // A fresh anonymous browser drives the actual form. Only the HTML shell and
  // unused staff auth imports are fixtures. Booking requests go to Express.
  await config(true);
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tehran',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).format(new Date());
  assert.ok((await slots(0)).every(t=>t>clock),'elapsed time offered');
  const publicUI=await build({
    stdin:{contents:`
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {PublicBookingPortal} from './src/components/PublicBookingPortal';
      createRoot(document.getElementById('root')).render(<PublicBookingPortal/>);
    `,loader:'tsx',resolveDir:process.cwd()},
    plugins:[{name:'guest',setup(api){
      api.onResolve({filter:/\/firebase$/},args=>({path:args.path,namespace:'guest'}));
      api.onLoad({filter:/.*/,namespace:'guest'},()=>({contents:`
        export const getStaffPasswordSessionUser=()=>null;
        export const getFirebaseIdToken=async()=>null;
        export const getCurrentFirebaseAuthUser=()=>null;`}));
    }}],bundle:true,format:'iife',write:false,define:{'process.env.NODE_ENV':'"production"'}
  });
  const guest=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Tehran'});
  guest.setDefaultTimeout(12000);
  await guest.route(url+'/',route=>route.fulfill({contentType:'text/html',body:'<main id="root"></main>'}));
  await guest.goto(url+'/');
  await guest.addScriptTag({content:publicUI.outputFiles[0].text});
  await guest.getByText('doctor',{exact:true}).click();
  const dayButtons=guest.getByText('امروز',{exact:true}).locator('../..').locator(':scope > button');
  assert.equal(await dayButtons.count(),4);
  const slotResponse=guest.waitForResponse(r=>r.url().includes('/booking/public/slots?') &&
    new URL(r.url()).searchParams.get('dateKey')===day(1) && new URL(r.url()).searchParams.get('doctorName')==='doctor');
  await dayButtons.nth(1).click();
  assert.ok((await slotResponse).ok());
  await guest.getByText('۱۴:۰۰',{exact:true}).click();
  await guest.getByPlaceholder('مثلاً: سارا محمدی').fill('بیمار آزمایشی سایت');
  await guest.locator('input[type=tel]').fill('09120000004');
  const bookingResult=guest.waitForResponse(r=>r.url()===bookingURL+'book');
  await guest.locator('button[type=submit]').click();
  const response=await bookingResult;
  assert.equal(response.status(),200);
  const booked=(await response.json()).booking;
  await guest.getByText('نوبت شما با موفقیت ثبت شد',{exact:true}).waitFor();
  const calendar=(await boot(b)).appointments.filter(x=>x.id===booked.appointmentId);
  assert.deepEqual(calendar.map(x=>[x.dateKey,x.time,x.doctorName]),[[day(1),'14:00','doctor']]);
  await guest.close();
  // MD28: staff workflow only. Keep the existing calendar as the baseline.
  const reception=await session('secretary');
  const staffJSON=async(path,body)=>d.evaluate(async({path,body})=>{
    const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
    if(!r.ok)throw Error(path+' '+r.status);
    return r.json();
  },{path,body});
  const scan=async()=>{
    const result=await staffJSON('/api/push/run-now',{});
    assert.equal(result.subscribedDevicesCount,0);
    assert.equal(result.deliveredCount,0);
    return result.evaluatedCount;
  };
  const reminders=async()=> {
    const [widget,digest]=await Promise.all([staffJSON('/api/widget/live'),staffJSON('/api/reminders/digest')]);
    assert.equal(widget.activeAppointmentsCount,digest.counts.appointments);
    return digest.appointments;
  };
  const initial=(await reminders()).length;
  const baseline=await scan();
  const visit={id:'md28',patientId:patient.id,patientName:merged.fullName,patientPhone:patient.phone,
    doctorName:'doctor',unitName:'یونیت یک',dateKey:today,time:'10:00',durationMin:30,
    reason:'ترمیم',status:'scheduled',reminderDaysBefore:1,notes:''};
  const saveVisit=async(record,version)=>{
    const result=await write(reception,record,randomUUID(),version,'appointment');
    assert.equal(result.status,200,JSON.stringify(result));
    assert.ok(result.updated);
    return result.updated;
  };
  const createdVisit=await saveVisit(visit);
  assert.equal(await scan(),baseline+1);
  const moved={...visit,time:'11:00'};
  const postponed=await saveVisit({...visit,dateKey:day(1),reminderDaysBefore:0},createdVisit);
  assert.equal(await scan(),baseline,'tomorrow should not alert with zero days lead');
  const movedVersion=await saveVisit(moved,postponed);
  const staleCancel=await write(d,{...visit,status:'cancelled'},randomUUID(),createdVisit,'appointment');
  assert.equal(staleCancel.status,409);
  assert.equal(staleCancel.code,'CONFLICT_STALE_VERSION');
  assert.deepEqual((await reminders()).filter(x=>x.id===visit.id).map(x=>x.time),['11:00']);
  const cancelled=await saveVisit({...moved,status:'cancelled'},movedVersion);
  assert.equal((await reminders()).length,initial);
  assert.equal(await scan(),baseline);
  await staffJSON('/api/push/sync-digest',{items:[{id:'not-apt-'+visit.id,title:'QA',dueDateKey:today,
    targetModule:'appointments',daysLeft:0,urgency:'urgent'}]});
  const staleCount=await scan();
  await staffJSON('/api/push/sync-digest',{items:[]});
  const waiting=await saveVisit({...moved,status:'waitlist'},cancelled);
  const waitingCount=await scan();
  assert.equal((await reminders()).length,initial);
  const restored=await saveVisit(moved,waiting);
  const missed=await saveVisit({...moved,status:'no_show'},restored);
  const missedCount=(await reminders()).length;
  assert.deepEqual({stale:staleCount-baseline,waiting:waitingCount-baseline,missed:missedCount-initial},
    {stale:0,waiting:0,missed:0});
  console.log('MD28 reschedule, stale cancellation, cancelled digest, waitlist and no-show passed');
  const rescheduled=await saveVisit(moved,missed);
  const arrived=await saveVisit({...moved,status:'arrived'},rescheduled);
  const selected=(await boot(b)).appointments.find(x=>x.id===visit.id);
  assert.equal(selected.status,'arrived');
  const procedure={...treatment,id:'md28-procedure',patientId:selected.patientId,
    patientName:selected.patientName,doctorName:selected.doctorName,dateKey:selected.dateKey,title:selected.reason};
  const procedureKey=randomUUID();
  assert.equal((await write(reception,procedure,randomUUID(),undefined,'treatment')).status,403);
  assert.equal((await write(b,procedure,procedureKey,undefined,'treatment')).status,200);
  assert.equal((await write(b,procedure,procedureKey,undefined,'treatment')).replayed,'true');
  const {syncTreatmentVisit}=await import('../src/domain/treatmentVisit.ts');
  let visitRevision=arrived;
  const saveLinked=async record=>{visitRevision=await saveVisit(record,visitRevision)};
  assert.equal(await syncTreatmentVisit(selected,selected,{...procedure,status:'planned'},true,saveLinked),'unchanged');
  assert.equal(await syncTreatmentVisit(selected,selected,procedure,false,saveLinked),'review');
  assert.equal((await boot(b)).appointments.find(x=>x.id===visit.id).status,'arrived');
  assert.equal(await syncTreatmentVisit(selected,selected,{...procedure,status:'in_progress'},true,saveLinked),'updated');
  const startedVisit=(await boot(b)).appointments.find(x=>x.id===visit.id);
  assert.equal(startedVisit.status,'in_progress');
  assert.equal(await syncTreatmentVisit(selected,startedVisit,procedure,true,saveLinked),'updated');
  console.log('MD29 planned treatment preserved arrival, staff escalation, in-progress and completion passed');
  const finalView=await boot(d);
  assert.deepEqual(finalView.treatments.filter(x=>x.id===procedure.id).map(x=>x.patientId),[visit.patientId]);
  assert.equal(finalView.appointments.find(x=>x.id===visit.id).status,'completed');
  assert.equal((await reminders()).length,initial);
  assert.equal(await scan(),baseline);
  const next=async()=> (await staffJSON('/api/sql/patients/by-phone?phone='+patient.phone)).nextAppointmentByPatientId[patient.id];
  const future={...visit,id:'md28-next',dateKey:day(5),time:'12:00'};
  await saveVisit({...future,id:'md28-later',dateKey:day(8)});
  await saveVisit({...future,id:'md28-queue',dateKey:day(4),status:'waitlist'});
  const nextVersion=await saveVisit(future);
  assert.equal((await next()).dateKey,day(5));
  await saveVisit({...future,status:'cancelled'},nextVersion);
  assert.equal((await next()).dateKey,day(8));
  console.log('MD28 caller lookup selects earliest remaining booked appointment');
  console.log('MD28 reception arrival, doctor treatment, retry, completion and reminder removal passed');

  {
  // MD31: race two operations and inspect persisted state after a late failure.
  const inventoryRecord={id:'md31-a',name:'QA gauze',category:'مواد مصرفی',quantity:5,minQuantity:1,unit:'عدد',supplier:''};
  assert.equal((await write(d,inventoryRecord,randomUUID(),undefined,'inventory')).status,200);
  const line={itemId:inventoryRecord.id,itemName:inventoryRecord.name,unit:'عدد',quantity:3};
  const stocked={...procedure,id:'md31-first',consumedInventory:[line]};
  const stock=(page,record,key=randomUUID())=>post(page,'/api/sql/treatment-stock',key,{entityType:'treatment',record});
  const inspectStock=async()=>{
    const view=await boot(d);
    const rows=(await pool.query('select reminder_prefs_json from clinics where clinic_id=$1',[CLINIC_ID])).rows;
    const prefs=JSON.parse(rows[0].reminder_prefs_json);
    return [view.inventory.find(x=>x.id===inventoryRecord.id).quantity,
      view.treatments.filter(x=>x.id.startsWith('md31-')).length,
      (prefs.inventoryMovements||[]).filter(x=>x.itemId===inventoryRecord.id).length];
  };
  assert.equal((await stock(b,stocked)).status,403);
  assert.equal((await stock(d,{...stocked,status:'planned'})).status,409);
  assert.equal((await stock(d,{...stocked,consumedInventory:[line,{...line,itemId:'md31-z-missing'}]})).status,409);
  assert.deepEqual(await inspectStock(),[5,0,0]);
  const keys=[randomUUID(),randomUUID()];
  const competing=[stocked,{...stocked,id:'md31-second'}];
  const results=await Promise.all(competing.map((rec,i)=>stock(d,rec,keys[i])));
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  const won=results.findIndex(x=>x.status===200);
  assert.equal((await stock(d,competing[won],keys[won])).status,200);
  assert.deepEqual(await inspectStock(),[2,1,1]);
  const current=(await boot(d)).treatments.find(x=>x.id===competing[won].id);
  assert.equal(current.consumedInventory[0].quantity,3);
  const editStock=record=>post(d,'/api/sql/treatment-stock',randomUUID(),{
    entityType:'treatment',record,expectedUpdatedAt:current.updatedAtIso});
  assert.equal((await editStock({...current,consumedInventory:[{...line,quantity:1}]})).status,409);
  assert.equal((await editStock({...current,notes:'QA edit'})).status,200);
  assert.deepEqual(await inspectStock(),[2,1,1]);
  console.log('MD31 permissions, plan, late rollback, concurrent depletion, replay and edit passed');
  }

  await pool.query("update staff_members set active=false where role in ('doctor','admin')");
  const unavailable=await (await fetch(bookingURL+'info')).json();
  assert.equal(unavailable.enabled,false);
  assert.deepEqual(unavailable.doctors,[]);
  assert.deepEqual(await slots(1),[]);
  console.log('MD27 guest mobile form to staff calendar passed for the same appointment ID');
}finally{
  await browser?.close();
  server?.closeAllConnections();server?.close();
  await pool.end();
}
