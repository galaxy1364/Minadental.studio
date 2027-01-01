import {widths,headerOK} from './md37-guard.mjs';
import {exerciseReview} from './md36-review.mjs';
// Only imported by the dedicated, network-disabled QA build. No production entry changes.
import {build,preview} from 'vite';
import {chromium} from 'playwright';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
await build({plugins:[{name:'phone-trial',enforce:'pre',transform(code,id){
  if(id.endsWith('/src/App.tsx')){
    assert.ok(code.includes('<DeviceClinic />'));
    return "import {PhoneTrial} from '../tests/md32-phone.jsx';\n"+code.replace('<FirstTimeOnboardingModal activeModule={activeModule} onVisibilityChange={setTourVisible} />','').replace('<PWAInstallAutoModal deferSetup={tourVisible} />','').replace('<DeviceClinic />','<PhoneTrial Shell={MinaDentalShell} />');
  }
  if(id.endsWith('/src/context/ClinicContext.tsx')){
    assert.ok(code.includes('idbHydratedRef.current = true;'));
    return code.replace('idbHydratedRef.current = true;', "idbHydratedRef.current = true; window.dispatchEvent(new Event('md32-hydrated'));");
  }
}}]});
const url='http://127.0.0.1:4173/';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:4173,strictPort:true}});
const dir=await mkdtemp(join(tmpdir(),'md32-'));
let ctx;
try{
  for(const restart of [false,true]){
    ctx=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,viewport:{width:390,height:800},serviceWorkers:'block'});
    await ctx.route('**/*',route=>{
      const u=new URL(route.request().url());
      return u.origin===new URL(url).origin&&!u.pathname.startsWith('/api/')?route.continue():route.abort();
    });
    const page=await ctx.newPage();
    const runtimeErrors=[];
    page.on('pageerror',e=>runtimeErrors.push(e.name));
    page.on('pageerror',e=>console.log('QA page error',e.message.slice(0,180)));
    await page.goto(restart?url+'?module=more':url);
    const status=page.getByTestId('trial-status');
    await status.waitFor({timeout:12000});
    if(!restart) await page.getByTestId('sample').click({timeout:10000});
    const expected=restart?'پروندهٔ تمرینی موجود است':'ذخیره روی گوشی تأیید شد';
    await page.waitForFunction(s=>document.querySelector('[data-testid=trial-status]')?.textContent===s,expected,{timeout:12000})
      .catch(async error=>{console.log('MD32',await status.textContent());throw error});
    if(restart){
      await page.screenshot({path:'md36-start.png'});
      await page.getByTestId('trial-camera').click();
      await page.locator('body > .md-live-scan').waitFor();
      assert.equal(await page.locator('.md-bottom-dock:visible').count(),0);
      await page.getByText('ورود دستی / کاتالوگ',{exact:true}).click();
      await page.getByPlaceholder('(01)08809412014010...').waitFor({timeout:6000});
      await page.getByLabel('بستن اسکنر').click();
      console.log('MD33 scanner portal, hidden dock and manual fallback passed');
    }
    await page.getByRole('button',{name:'ورود به برنامه',exact:true}).first().click();
    await page.waitForTimeout(2500);
    assert.ok((await page.locator('#root').innerText()).length>40);
    if(restart){
      for(const width of [320,360,412]){
        await page.emulateMedia({reducedMotion:width===320?'reduce':'no-preference'});
        await page.evaluate(w=>document.documentElement.style.fontSize=w===320?'125%':'',width);
        await page.setViewportSize({width,height:width===320?560:820});
        await page.waitForTimeout(450);
        await page.screenshot({path:'md36-'+width+'.png'});
        assert.ok(await page.locator('.md-service-tile').count()>0);
        assert.deepEqual(await page.locator('.md-service-tile').evaluateAll(ts=>ts.filter(t=>t.scrollWidth>t.clientWidth+1).map(t=>[t.dataset.module,t.scrollWidth,t.clientWidth])),[]);
      }
      console.log('MD36 directory fits 320, 360 and 412');
      const finder=page.getByRole('searchbox',{name:'جست‌وجوی بخش‌ها'});
      for(const [term,ids] of [['قسط',['finance']],['باركد',['implant','inventory']],['بكاپ',['settings']],['ناموجود۹۹۹',[]]]){
        await finder.fill(term,{timeout:5000});
        await page.waitForFunction(n=>document.querySelectorAll('.md-directory .md-service-tile').length===n,ids.length,{timeout:3000});
        assert.deepEqual(await page.locator('.md-directory .md-service-tile').evaluateAll(ts=>ts.map(t=>t.dataset.module)),ids);
      }
      await page.getByLabel('پاک کردن جست‌وجو',{exact:true}).click();
      await page.locator('.md-directory [data-module=settings]').waitFor({timeout:5000});
      const wasDark=await page.evaluate(()=>document.documentElement.classList.contains('dark'));
      await page.evaluate(()=>document.documentElement.classList.add('dark'));
      await page.waitForTimeout(550);
      await page.screenshot({path:'md36-dark.png'});
      const selected=page.locator('.md-bottom-dock [aria-current=page]:visible').first();
      await selected.waitFor({timeout:4000});
      assert.equal(await selected.locator('span').last().evaluate(t=>getComputedStyle(t).color),'rgb(255, 255, 255)');
      // Measure rendered pixels, since computed white text may be behind an overlay.
      const bounds=await selected.boundingBox();
      const png=await page.screenshot({clip:bounds});
      const ink=await page.evaluate(async data=>{
        const img=new Image();
        img.src='data:image/png;base64,'+data;
        await img.decode();
        const c=document.createElement('canvas');
        c.width=img.width;c.height=img.height;
        const ctx=c.getContext('2d');
        ctx.drawImage(img,0,0);
        const bands=[0,0];
        const rgba=ctx.getImageData(0,0,c.width,c.height).data;
        for(let y=4;y<c.height-3;y++)for(let x=10;x<c.width-10;x++){
          const i=4*(y*c.width+x);
          if(rgba[i]>205&&rgba[i+1]>210&&rgba[i+2]>210)bands[y<c.height*.57?0:1]++;
        }
        return bands;
      },png.toString('base64'));
      console.log('MD36 active icon and label pixels',ink);
      assert.ok(ink[0]>25&&ink[1]>8);
      await page.evaluate(v=>document.documentElement.classList.toggle('dark',v),wasDark);
      await page.locator('.md-directory [data-module=settings]').evaluate(t=>t.scrollIntoView({block:'center',behavior:'instant'}));
      await page.waitForTimeout(500);
      await page.screenshot({path:'md36-end.png'});
      assert.ok(await page.locator('.md-directory [data-module=settings]').evaluate(t=>{
        const dock=document.querySelector('.md-bottom-dock');
        return !dock || !dock.offsetHeight || t.getBoundingClientRect().bottom<=dock.getBoundingClientRect().top;
      }));
      console.log('MD36 search, aliases, empty state and dock clearance verified');
      await page.locator('.md-service-tile').filter({hasText:'تنظیمات'}).last().click();
      await page.getByRole('tab',{name:/پشتیبان/}).first().click({timeout:10000});
      await page.getByTestId('trial-storage').waitFor({timeout:6000});
      assert.equal(await page.getByText('پشتیبان فوری (سرور و دستگاه)').count(),0);
      await page.waitForTimeout(600);
      await page.screenshot({path:'md36-storage.png'});
      assert.equal(await page.getByText('نصب اپ',{exact:true}).count(),0);
      console.log('MD33 trial storage panel passed');
      await page.goto(url+'?module=dashboard');
      await page.getByRole('button',{name:'ورود به برنامه',exact:true}).first().click({timeout:10000});
      await page.locator('.md-actions').waitFor({timeout:10000});
      await page.waitForTimeout(800);
      await page.screenshot({path:'md36-dashboard.png'});
      await page.getByText('ثبت درمان فوری',{exact:true}).first().click({timeout:5000});
      const clinical=page.locator('form[data-md-treatment]:visible').last();
      await clinical.waitFor({timeout:8000});
      await page.waitForTimeout(600);
      assert.equal(await clinical.locator('.md-step').count(),3);
      assert.ok(await clinical.locator('button[type=submit]').isDisabled());
      await page.screenshot({path:'md36-clinical.png'});
      for (const mod of ['appointments','finance','lab']){
        await page.goto(url+'?module='+mod);
        await page.getByRole('button',{name:'ورود به برنامه',exact:true}).first().click({timeout:10000});
        await page.waitForTimeout(1800);
        if(mod==='appointments'){
          await page.getByRole('tab',{name:/تنظیمات/}).first().click({timeout:9000});
          await page.locator('.md-shifts').waitFor({timeout:6000});
          await page.waitForTimeout(600);
          assert.equal(await page.getByLabel('روزهای بعد',{exact:true}).count(),0);
          assert.equal(await page.locator('.md-days').first().locator('[aria-pressed]').count(),7);
          await page.screenshot({path:'md36-shifts.png'});
          const day=page.locator('.md-days button').first();
          const old=await day.getAttribute('aria-pressed');
          await day.click({timeout:5000});
          await page.locator('.md-confirm .md-before').first().waitFor({timeout:6500});
          await page.waitForTimeout(450);
          assert.ok((await page.locator('.md-confirm').innerText()).includes('شیفت'));
          await page.screenshot({path:'md36-review.png'});
          await page.getByRole('button',{name:'انصراف',exact:true}).click({timeout:5000});
          await page.locator('.md-confirm').waitFor({state:'hidden',timeout:5000});
          assert.equal(await day.getAttribute('aria-pressed'),old);
        }else if(mod==='finance'){
          await page.locator('.md-money').waitFor({timeout:8000});
          await page.screenshot({path:'md36-finance.png'});
          const next=page.locator('.md-module-page:has(.md-money) .md-module-head [data-testid="module-next"]:visible');
          const tabs=page.locator('.md-module-head .md-tabs:visible').filter({has:page.locator('[data-testid="module-next"]')});
          assert.equal(await tabs.count(),1);
          assert.equal(await next.count(),1);
          assert.ok(await next.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}));
          console.log('MD34 tabs',await page.locator('.md-tabs button').evaluateAll(bs=>bs.map(b=>[b.dataset.testid,b.getAttribute('aria-label'),b.offsetWidth])));
          assert.equal(await next.getAttribute('aria-label',{timeout:4000}),'تب بعدی');
          const expected=await tabs.locator('[role=tab][aria-selected=true] + [role=tab]').textContent({timeout:4500});
          assert.ok(expected?.trim());
          await next.click({timeout:5000});
          await page.waitForTimeout(650);
          assert.equal(await tabs.locator('[role=tab][aria-selected=true]').textContent({timeout:5000}),expected);
        } else {
          console.log('lab actions',await page.locator('button[aria-label]:visible').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label'))));
          await page.getByLabel('کار لابراتوار جدید',{exact:true}).first().click({timeout:8500});
          await page.locator('#lab-order-main-form').waitFor({timeout:8000});
          await page.waitForTimeout(650);
          await page.screenshot({path:'md36-lab.png'});
          assert.ok(await page.locator('[form="lab-order-main-form"]').isDisabled());
          assert.ok((await page.getByTestId('lab-issues').innerText()).length>4);
        }
        console.log('MD36 validated',mod);
      }
      await exerciseReview(page,url);
const defects=[];
for(const id of ['inventory','finance','reminders','treatments','patients','lab','implant','calendar','appointments','settings','messages','marketing','ai']){
 await page.goto(url+'?module='+id);
 await page.getByRole('button',{name:'ورود به برنامه',exact:true}).first().click({timeout:10000});
 await page.waitForTimeout(1500);
 for(const width of widths){
  await page.setViewportSize({width,height:820});await page.waitForTimeout(300);
  await page.locator('.md37-top img').first().evaluate(img=>img.decode(),undefined,{timeout:5000});
  await page.screenshot({path:'md37-route-'+id+'-'+width+'.png'});
  const status=await page.evaluate(()=>{
   const h=document.querySelector('.md37-top'),s=h?.querySelector('[aria-label="جستجو"]'),i=h?.querySelector('img');
   const r=s?.getBoundingClientRect();
   return {route:document.documentElement.dataset.mdModule,count:document.querySelectorAll('.md37-top').length,
    x:r?.left,y:r?.top,right:r?.right,bottom:r?.bottom,w:r?.width,h:r?.height,vw:innerWidth,vh:innerHeight,
    hit:r && s.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),
    logo:i?.naturalWidth,src:i?.getAttribute('src'),overflow:h?h.scrollWidth-h.clientWidth:null};
  });
  if(!headerOK(id,status))defects.push({id,width,status});
 }
 if(id==='implant'){
  await page.getByRole('button',{name:'ایمپلنت جدید',exact:true}).first().click({timeout:6000});
  await page.waitForTimeout(700);
  const teeth=page.locator('.md37-teeth button');
  await teeth.first().waitFor({state:'visible',timeout:5000});
  for(const width of widths){
   await page.setViewportSize({width,height:820});
   await page.waitForTimeout(300);
   const chart=await teeth.evaluateAll(bs=>bs.map(b=>{
    const r=b.getBoundingClientRect();
    return {label:b.getAttribute('aria-label'),ok:r.left>=0&&r.right<=innerWidth&&r.width>=44&&r.height>=44};
   }));
   assert.equal(chart.length,32);
   assert.equal(new Set(chart.map(t=>t.label)).size,32);
   assert.ok(chart.every(t=>t.ok&&t.label));
   await page.screenshot({path:'md37-implant-form-'+width+'.png'});
  }
  const tooth=teeth.first();
  assert.equal(await tooth.getAttribute('aria-pressed'),'false');
  await tooth.click();
  assert.equal(await tooth.getAttribute('aria-pressed'),'true');
  await tooth.click();
  assert.equal(await tooth.getAttribute('aria-pressed'),'false');
 }
}
assert.deepEqual(defects,[]);
      console.log('MD36 treatment overpayment, preview, cancellation, confirmation and reload verified');
    }
    console.log('MD32',restart?'sample restored on full Chromium restart':'sample written and encrypted snapshot read back');
    assert.deepEqual(runtimeErrors,[],'Uncaught errors in trial');
    await ctx.close();ctx=null;
  }
}finally{
  await ctx?.close();await server.close();await rm(dir,{recursive:true,force:true});
}
