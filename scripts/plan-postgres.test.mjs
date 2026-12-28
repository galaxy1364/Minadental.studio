import {once} from 'node:events';
import {randomUUID,randomBytes} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {pool} from '../src/db/index.ts';
import {receivePlanSql,CLINIC_ID,getDailyCashboxZReportSql,getPatientDossierSql} from '../src/db/clinicRepo.ts';
import {planState} from '../src/domain/planReceipts.ts';
import {packFinancialNotesForSql,unpackFinancialItem} from '../src/utils/financialMeta.ts';

test('MD-049 PostgreSQL: rollback, replay, concurrent stale writer, partial and advance', async () => {
  assert.equal(process.env.SQL_HOST,'127.0.0.1');
  assert.equal(process.env.SQL_DB_NAME,'minadental_test_049');
  assert.equal(process.env.SQL_USER,'fixture_user');
  assert.ok(!process.env.DATABASE_URL);
  const sql=async (query,args=[]) => (await pool.query(query,args)).rows;
  try {
    assert.deepEqual(await sql("select tablename from pg_tables where schemaname='public'"),[]);
    await sql("create extension if not exists pg_trgm");
    await sql(execFileSync('./node_modules/.bin/drizzle-kit',['export','--dialect','postgresql','--schema','./src/db/schema.ts'],{encoding:'utf8'}));
    for (const migration of ['015_financial_operation_receipts','016_financial_operation_cancellations','017_financial_operation_kind'])
      await sql(readFileSync('src/db/migrations/'+migration+'.sql','utf8'));
    await sql("insert into clinics(clinic_id,clinic_name,owner_email) values($1,'QA','qa@fixture.invalid')",[CLINIC_ID]);
    await sql("insert into patients(id,clinic_id,file_number,full_name,phone) values('p',$1,'049','آزمون','000')",[CLINIC_ID]);
    await sql("insert into implant_cases(id,clinic_id,patient_id,patient_name,tooth_palmer,doctor_name,brand,surgery_date_key,healing_date_key,impression_date_key,lab_order_date_key,delivery_date_key) values('im049',$1,'p','آزمون','UR6','D','QA','1405-01-01','','','','')",[CLINIC_ID]);
    const rows=Array.from({length:6},(_,i)=>({id:'r'+i,patientId:'p',doctorName:'D',toothPalmer:'UR6',implantCaseId:'im049',kind:'installment',
      amount:1000000,dueDateKey:'1405-0'+(i+1)+'-01',status:'pending',installmentPlanId:'plan',installmentTotalCount:6}));
    for(const f of rows) await sql("insert into financial_items(id,clinic_id,patient_id,patient_name,doctor_name,tooth_palmer,kind,title,amount,due_date_key,notes) values($1,$2,'p','آزمون','D','UR6','installment','قسط',1000000,$3,$4)",[f.id,CLINIC_ID,f.dueDateKey,packFinancialNotesForSql(f)]);
    const q={patientId:'p',planId:'plan',sourceId:'r0',expected:planState(rows),method:'cash',amount:400000,operationId:'fixture_operation_01'};
    const post=(args,role='admin')=>receivePlanSql(args,{staff:{role}},'test','qa@fixture.invalid');
    await assert.rejects(post(q,'doctor'),/FORBIDDEN/);
    await sql("alter table ledger_entries add constraint fail_write check (false)");
    await assert.rejects(post(q),/ledger_entries/);
    assert.equal((await sql('select * from financial_items')).length,6);
    assert.equal(unpackFinancialItem((await sql("select notes from financial_items where id='r0'"))[0]).installmentReceived,undefined);
    await sql('alter table ledger_entries drop constraint fail_write');
    const [a,b]=await Promise.all([post(q),post(q)]);
    assert.equal(a.receipt.id,b.receipt.id);
    const next={...q,amount:1800000,expected:planState(a.rows)};
    const settled=await Promise.allSettled(['02','03'].map(n=>post({...next,operationId:'fixture_operation_'+n})));
    assert.equal(settled.filter(r=>r.status==='fulfilled').length,1);
    assert.match(settled.find(r=>r.status==='rejected').reason.message,/CONFLICT_PLAN/);
    const read=await sql("select * from financial_items where kind='installment' order by id");
    assert.deepEqual(read.map(f=>unpackFinancialItem(f).installmentReceived??0),[1000000,1000000,200000,0,0,0]);
    assert.deepEqual(read.map(f=>f.status),['paid','paid','pending','pending','pending','pending']);
    assert.equal((await sql('select * from audit_hash_chain')).length,2);
    assert.deepEqual(await sql('select sum(debit_rial)::int d,sum(credit_rial)::int c from ledger_entries'),[{d:2200000,c:2200000}]);
    assert.equal((await sql("select * from financial_items where kind='payment'")).length,2);
    const report=await getDailyCashboxZReportSql();
    assert.equal(report.financialPaidRial,'2200000');
    assert.equal(report.financialPendingRial,'3800000');
    process.env.MINADENTAL_NO_AUTO_START='1';
    process.env.STAFF_SESSION_SECRET=randomBytes(32).toString('hex');
    const {createClinicApiApp}=await import('../server.ts');
    const {signStaffSessionToken}=await import('../src/lib/staffSession.ts');
    const app=await createClinicApiApp();
    await sql("insert into staff_members(id,clinic_id,name,email,role,share_model) values('qa',$1,'QA','qa@fixture.invalid','admin','fixed')",[CLINIC_ID]);
    const token=signStaffSessionToken({staffId:'qa',email:'qa@fixture.invalid',name:'QA',role:'admin'}).token;
    const server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    const origin='http://127.0.0.1:'+server.address().port;
    const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
    let browser;
    try {
      const save=async(entityType,record)=>{
        const res=await fetch(origin+'/api/sql/entity',{method:'POST',headers,body:JSON.stringify({entityType,record})});
        assert.equal(res.status,200,entityType+' '+await res.text());
      };
      const common={patientId:'p',patientName:'آزمون',doctorName:'پزشک آزمون',toothPalmer:'UR6',dateKey:'1406-02-10'};
      await save('appointment',{...common,id:'apt049',patientPhone:'09000000001',time:'10:00',unitName:'یونیت ۱',reason:'معاینه',status:'scheduled'});
      await save('treatment',{...common,id:'trt049',title:'روکش',doctorId:'qa',basePrice:6000000,finalPrice:6000000,paidAmount:0,status:'completed'});
      await save('labOrder',{...common,id:'lab049',labName:'آزمایشی',workType:'روکش',sendDateKey:common.dateKey,dueDateKey:'1406-02-15',stage:'sent'});
      await save('reminder',{...common,id:'rem049',title:'پیگیری لابراتوار',category:'lab',dueDateKey:'1406-02-15'});
      const check={...common,id:'chk049',kind:'check',title:'چک آزمایشی',amount:100000,status:'pending',issueDateKey:common.dateKey,dueDateKey:'1406-02-19',bankName:'آزمایشی',checkNumber:'000001',sayadiId:'1234567890123456'};
      const sendCheck=(key,record)=>fetch(origin+'/api/sql/entity',{method:'POST',headers:{...headers,
        'X-MinaDental-Operation-Id':key,'X-Idempotency-Key':key},body:JSON.stringify({entityType:'financial',record})});
      const op=randomUUID();
      const ack=await (await sendCheck(op,check)).json();
      assert.equal(ack.operationId,op);
      assert.equal(ack.operationKind,'upsert');
      assert.equal(ack.replayed,false);
      assert.equal((await sendCheck(op,check)).status,409);
      assert.equal((await sendCheck(randomUUID(),{...check,id:'dup049'})).status,409);
      const route=origin+'/api/sql/financials/operations/';
      const preview=await (await fetch(route+op+'/review',{headers})).json();
      assert.equal(preview.record.id,check.id);
      const confirm=await fetch(route+op+'/review',{headers,method:'POST',body:JSON.stringify({reviewToken:preview.reviewToken})});
      assert.equal((await confirm.json()).reviewed,true);
      const cancel=key=>fetch(route+key+'/cancel-uncommitted',{headers,method:'POST',body:JSON.stringify({entityId:'late',confirm:true})});
      assert.equal((await cancel(op)).status,409);
      const late=randomUUID();
      assert.equal((await cancel(late)).status,200);
      assert.equal((await sendCheck(late,{...check,id:'late',sayadiId:'1234567890123457'})).status,409);
      assert.equal((await sql("select * from financial_items where kind='check'")).length,1);
      const conflict=await fetch(origin+'/api/sql/entity',{headers,method:'POST',body:JSON.stringify({entityType:'appointment',
        record:{...common,id:'aptConflict',patientPhone:'09000000001',time:'10:10',unitName:'یونیت ۱',status:'scheduled'}})});
      assert.equal(conflict.status,409);
      const dossier=await getPatientDossierSql('p');
      for(const [list,id] of [['appointments','apt049'],['treatments','trt049'],['labOrders','lab049'],['financials','chk049']])
        assert.ok(dossier[list].some(f=>f.id===id && f.patientId==='p'),list);
      assert.equal((await sql("select patient_id from reminders where id='rem049'"))[0].patient_id,'p');
      assert.equal(dossier.implants[0].paidAmount,2200000);
      assert.equal(dossier.implants[0].sessionPayments.length,2);
      const items=dossier.financials.filter(f=>f.kind==='installment');
      const js=execFileSync('./node_modules/.bin/esbuild',['--bundle','--loader=tsx','--define:process.env.NODE_ENV="production"'],{
        encoding:'utf8',maxBuffer:8000000,input:`
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {PlanReceiptSheet} from './src/components/PlanReceiptSheet';
          import {financialIntents} from './src/utils/clinicIndexedDb';
          window.intents=financialIntents('fixture-only');
          const items=${JSON.stringify(items)};
          createRoot(document.getElementById('root')).render(<PlanReceiptSheet source={items.find(f=>f.id==='r2')}
            items={items} initialMethod="pos" onClose={()=>document.body.dataset.done='yes'}
            onSave={async q=>{const r=await fetch('/api/sql/plan-receipts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q)});
            if(!r.ok)throw Error('HTTP');}}/>);`});
      app.get('/fonts/:file', (req,res)=>res.sendFile(req.params.file,{root:'public/fonts'}));
      app.get('/qa049.js',(_,res)=>res.type('application/javascript').send(js));
      app.get('/qa049',(_,res)=>res.send('<html lang="fa" dir="rtl"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fonts/vazirmatn.css"><div id="root"></div></html>'));
      browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
      for(const width of [320,1024,390]){
        const page=await browser.newPage({viewport:{width,height:844}});
        page.setDefaultTimeout(7000);
        page.on('pageerror',e=>console.error(e.message));
        await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?
          route.continue({headers:{...route.request().headers(),authorization:headers.Authorization}}):route.abort());
        await page.goto(origin+'/qa049');
        if(width===1024) await page.locator('html').evaluate(el=>el.classList.add('dark'));
        await page.addStyleTag({path:'dist/assets/'+readdirSync('dist/assets').find(f=>f.endsWith('.css'))});
        await page.addScriptTag({url:origin+'/qa049.js'});
        if(width===390){
          const operation=await page.evaluate(async()=>{
            const attempts=await Promise.allSettled([1,2].map(()=>window.intents.beginFinancialIntent('row','upsert')));
            return attempts.filter(r=>r.status==='fulfilled').map(r=>r.value.operationId);
          });
          assert.equal(operation.length,1);
          await page.reload();
          await page.addStyleTag({path:'dist/assets/'+readdirSync('dist/assets').find(f=>f.endsWith('.css'))});
          await page.addScriptTag({url:origin+'/qa049.js'});
          assert.equal(await page.evaluate(async()=>(await window.intents.readPendingFinancialIntent()).operationId),operation[0]);
          await page.evaluate(id=>window.intents.closeFinancialIntent(id),operation[0]);
          assert.equal(await page.evaluate(()=>window.intents.readPendingFinancialIntent()),null);
        }
        const input=page.getByRole('textbox');
        await input.fill('۴۰۰۰۰۰۰');
        assert.ok(await page.getByText('بررسی پرداخت').isDisabled());
        await input.fill('۸۰۰٬۰۰۰');
        await page.getByText('انتقال بانکی').click();
        if(process.env.MD_QA_SCREENSHOTS && width===390) await page.screenshot({path:process.env.MD_QA_SCREENSHOTS+'/input-390.png',animations:'disabled'});
        await page.getByText('بررسی پرداخت').click();
        const confirm=page.getByText('تأیید و ثبت رسید');
        await confirm.waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(process.env.MD_QA_SCREENSHOTS) await page.screenshot({path:process.env.MD_QA_SCREENSHOTS+'/receipt-'+width+'.png',animations:'disabled'});
        if(width===390) {
          const response=page.waitForResponse(r=>r.url().endsWith('/plan-receipts'));
          await confirm.click();
          assert.equal((await response).status(),200);
          await page.locator('body[data-done=yes]').waitFor();
        }
        await page.close();
      }
      const fresh=await getPatientDossierSql('p');
      const persisted=fresh.financials.filter(f=>f.kind==='installment');
      const locked={...q,sourceId:'r3',operationId:randomUUID(),expected:planState(persisted)};
      await sql(`update clinics set reminder_prefs_json='{"lockedFinanceMonths":["1405-04"]}'`);
      await assert.rejects(post(locked),/LOCKED_PLAN/);
      await assert.rejects(post({...locked,patientId:'other'}),/INVALID_PATIENT/);
      assert.equal((await sql("select * from financial_items where kind='payment'")).length,3);

      assert.equal(fresh.implants[0].paidAmount,3000000);
      assert.equal(fresh.implants[0].sessionPayments.length,3);
      assert.equal(fresh.financials.find(f=>f.id==='r2').status,'paid');
      assert.equal(fresh.financials.filter(f=>f.kind==='payment' && f.paymentMethod==='transfer').length,1);
    } finally {await browser?.close();server.closeAllConnections();server.close();}
  } finally {await pool.end();}
});
