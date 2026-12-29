// Disposable PostgreSQL only. Real application routes, staff cookies and browser IndexedDB.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {once} from 'node:events';
const env=process.env;
assert.equal(env.MD_DISPOSABLE_QA,'yes');
assert.equal(env.SQL_HOST,'127.0.0.1');
assert.equal(env.SQL_DB_NAME,'md_qa_ui');
assert.equal(env.SQL_PORT,env.MD_LOCAL_PG==='temporary'?'55447':'5432');
assert.equal(env.SQL_PASSWORD,'qa_only');
assert.equal(env.MINADENTAL_NO_AUTO_START,'1');
const {chromium}=await import(env.MD_PACKAGED_CHROME?'playwright-core':'playwright');
const opts={};
if(env.MD_PACKAGED_CHROME){
  const {default:c}=await import('@sparticuz/chromium');
  opts.args=c.args.filter(x=>x!=='--single-process');opts.executablePath=await c.executablePath();
} else if (env.CHROME_PATH) {
  opts.executablePath=env.CHROME_PATH;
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
  for(const [role,permissions] of [['secretary',['patients_write','appointments_write']],['doctor',['patients_write','treatments_write']],['accountant',['finance_manage']]]){
    await pool.query("insert into staff_members(id,clinic_id,name,email,role,share_model,permissions_json) values($1,$2,$1,$3,$1,'percent',$4)",
      [role,CLINIC_ID,role+'@example.invalid',JSON.stringify(permissions)]);
    await setStaffPasswordSql({staffId:role,newPassword:password,actorUid:'qa',actorEmail:'owner@example.invalid',ctx:{isOwner:true,staff:{role:'admin'}}});
  }
  const app=await createClinicApiApp();
  app.use((await import('express')).default.static('dist'));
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
  async function session(role){
    const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    const page=await ctx.newPage();
    await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
    await page.route(url+'/qa-client',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>QA</title>'}));
    await page.goto(url+'/qa-client');
    await page.route(url+'/qa-db.js',route=>route.fulfill({contentType:'text/javascript',body:code}));
    const status=await page.evaluate(async data=>(await fetch('/api/auth/staff-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,{identifier:role+'@example.invalid',password});
    assert.equal(status,200,role+' login '+status);
    return page;
  }
  const page=await session('secretary');
  page.setDefaultTimeout(22000);
  const click=t=>page.getByText(t,{exact:true}).last().click();
  async function dismiss(){
    await page.getByText('مرحله بعد',{exact:true}).first().waitFor();
    for(let i=0;i<2;i++)await click('مرحله بعد');
    await click('فهمیدم، دیگر نمایش نده');
  }
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await dismiss();await click('بیماران');await dismiss();await click('ثبت بیمار جدید');
  await page.getByPlaceholder('نام کامل',{exact:true}).fill('آزمون ثبت مینا');
  await page.getByPlaceholder('۰۹۱۲...').fill('۰۹۰۰۰۰۰۰۰۰۱');
  const field=page.locator('input[name="national-id"]');
  await field.fill('۰۰۱۲۳۴۵۶۷۹x');
  await page.getByText('کد ملی فقط باید شامل رقم باشد.',{exact:true}).waitFor();
  assert.equal((await pool.query('select 1 from patients')).rowCount,0);
  await field.fill('۰۰۱-۲۳۴۵۶۷-۹');
  await click('— انتخاب جنسیت —');await click('خانم');
  const fail=env.MD_UI_DROP==='1';
  if(fail)await page.route('**/api/sql/entity',r=>r.abort('failed'));
  await click('ذخیره پرونده بیمار');
  await page.getByRole('button',{name:/مرحله ۱: پیش/}).click();
  await page.getByRole('button',{name:/مرحله ۲: تأیید/}).click();
  await page.getByText(fail?/پرونده روی دستگاه ذخیره شد و در صف/:/پرونده آزمون ثبت مینا .*ذخیره شد/).first().waitFor();
  const patients=async()=>(await pool.query('select national_id,phone from patients')).rows;
  if(fail){
    assert.equal(await page.evaluate(()=>navigator.onLine),true);
    assert.deepEqual(await patients(),[]);
    assert.equal(await page.evaluate(async()=>{window.idbQA=await import('/qa-db.js');return (await window.idbQA.idbReadOutbox(true)).filter(x=>x.entityType==='patient').length}),1);
    const ack=page.waitForResponse(r=>r.url()===url+'/api/sql/entity' && r.request().method()==='POST',{timeout:35000});
    await page.unroute('**/api/sql/entity');
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    const response=await ack;
    console.log('replay HTTP',response.status());
    assert.equal(response.status(),200);
    assert.equal((await response.json()).ok,true);
    await page.waitForFunction(async()=>!(await window.idbQA.idbReadOutbox(true)).some(x=>x.entityType==='patient'),null,{timeout:35000});
  }
  assert.deepEqual(await patients(),[{national_id:'0012345679',phone:'09000000001'}]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('ثبت نوبت برای بیمار');
  await page.getByText('نوبت جدید',{exact:true}).last().waitFor();
  const form=page.locator('[role=dialog]').filter({hasText:'پذیرش و انتخاب بیمار'}).last();
  await form.waitFor();
  assert.match(await form.innerText(),/آزمون ثبت مینا/);
  console.log('M02 full form, valid ID, PostgreSQL readback and M01 handoff passed',fail?'after interrupted request':'online');
}finally{await browser?.close();server?.closeAllConnections();server?.close();await pool.end()}
