// Real Playwright UI E2E for MD-RC05-C variable installment collection.
// Uses actual compiled SPA (dist/), real Express API, staff cookie login, and disposable PostgreSQL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';

const env = process.env;
assert.equal(env.MD_DISPOSABLE_QA, 'yes');
assert.equal(env.SQL_HOST, '127.0.0.1');
assert.equal(env.SQL_DB_NAME, 'md_qa_varpay_ui');
assert.equal(env.SQL_PASSWORD, 'qa_only');
assert.equal(env.MINADENTAL_NO_AUTO_START, '1');

const browserName = env.MD_UI_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const playwright = await import('playwright');
const browserType = playwright[browserName];

const { pool } = await import('../src/db/index.ts');
const { CLINIC_ID, setStaffPasswordSql, upsertEntitySql } = await import('../src/db/clinicRepo.ts');
const { createClinicApiApp } = await import('../server.ts');

const ownerActor = {
  actorUid: 'qa-owner',
  actorEmail: 'owner@example.invalid',
  ctx: { isOwner: true, staff: { role: 'admin', permissions: [] } },
};

const artifactDir = env.MD_UI_ARTIFACT_DIR || join(process.cwd(), 'artifacts', 'varpay-ui');
mkdirSync(artifactDir, { recursive: true });

let server, browser;
try {
  assert.equal((await pool.query('select 1 from clinics')).rowCount, 0);
  await pool.query(
    "insert into clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) values($1,'QA VarPay UI','owner@example.invalid',$2)",
    [CLINIC_ID, JSON.stringify({ securityLock: { strictAdminOnlyEdit: false } })]
  );
  const password = randomUUID();
  await pool.query(
    "insert into staff_members(id,clinic_id,name,email,role,share_model,share_percent,permissions_json) values('acct-ui',$1,'حسابدار آزمون','acct-ui@example.invalid','accountant','percent',0,'[\"finance_manage\",\"patients_write\"]')",
    [CLINIC_ID]
  );
  await setStaffPasswordSql({
    staffId: 'acct-ui',
    newPassword: password,
    actorUid: 'qa-owner',
    actorEmail: 'owner@example.invalid',
    ctx: ownerActor.ctx,
  });

  // Seed patient and 6 x 8M = 48M installment plan (60M treatment - 12M deposit)
  const p = { id: 'ui-vp-p1', fullName: 'بیمار تست اقساط متغیر', phone: '09000000801', fileNumber: '5001' };
  await upsertEntitySql({ ...ownerActor, entityType: 'patient', record: p });
  const planId = 'plan-ui-60m';
  const dates = ['1405-10-15', '1405-11-15', '1405-12-15', '1406-01-15', '1406-02-15', '1406-03-15'];
  for (let i = 0; i < dates.length; i++) {
    await upsertEntitySql({
      ...ownerActor,
      entityType: 'financial',
      record: {
        id: `ui-vp-inst-${i + 1}`,
        patientId: p.id,
        patientName: p.fullName,
        doctorName: 'دکتر آزمون',
        toothPalmer: 'UR 6',
        kind: 'installment',
        title: `قسط ${i + 1}`,
        amount: 8_000_000,
        dueDateKey: dates[i],
        status: 'pending',
        installmentPlanId: planId,
        installmentTotalCount: 6,
        installmentPaidCount: 0,
        reminderDaysBefore: 3,
        notes: '',
      },
    });
  }

  const app = await createClinicApiApp();
  app.use((await import('express')).default.static('dist'));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;

  const launchOpts = browserName === 'chromium' && env.CHROME_PATH ? { executablePath: env.CHROME_PATH } : {};
  browser = await browserType.launch(launchOpts);

  async function openAuthenticatedContext() {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
    await page.route('**/*', (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()));
    await page.route(url + '/qa-login', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>QA Login</title>' })
    );
    await page.goto(url + '/qa-login');
    const loginStatus = await page.evaluate(
      async (data) =>
        (
          await fetch('/api/auth/staff-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
        ).status,
      { identifier: 'acct-ui@example.invalid', password }
    );
    assert.equal(loginStatus, 200, `login failed: ${loginStatus}`);
    return { ctx, page };
  }

  async function dismissTourIfPresent(page) {
    const nextBtn = page.getByText('مرحله بعد', { exact: true }).first();
    try {
      await nextBtn.waitFor({ state: 'visible', timeout: 4000 });
      for (let i = 0; i < 4; i++) {
        if (await nextBtn.isVisible().catch(() => false)) {
          await nextBtn.click();
          await page.waitForTimeout(150);
        }
      }
      const doneBtn = page.getByText('فهمیدم، دیگر نمایش نده', { exact: true }).first();
      await doneBtn.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
      if (await doneBtn.isVisible().catch(() => false)) {
        await doneBtn.click();
      }
    } catch {
      // Tour dialog did not appear
    }
  }

  async function openInstallmentsTab(page) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await dismissTourIfPresent(page);
    const finNav = page.getByRole('button', { name: /مالی/ }).first();
    await finNav.click();
    await dismissTourIfPresent(page);
    await page.getByText('اقساط', { exact: true }).first().click();
    // Ensure card view is active so plan totals and دریافت مبلغ دلخواه button are visible
    const cardsBtn = page.getByRole('button', { name: 'کارتی', exact: true }).first();
    if (await cardsBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await cardsBtn.click();
    }
    await page.getByText(p.fullName).last().waitFor();
  }

  const { ctx: ctx1, page: page1 } = await openAuthenticatedContext();
  await ctx1.tracing.start({ screenshots: true, snapshots: true });

  try {
    await openInstallmentsTab(page1);
    await page1.screenshot({ path: join(artifactDir, `${browserName}-installments-tab.png`), fullPage: false });

    // Expand plan card if button isn't visible yet
    const varBtn = page1.getByRole('button', { name: 'دریافت مبلغ دلخواه' }).last();
    if (!(await varBtn.isVisible({ timeout: 2500 }).catch(() => false))) {
      await page1.getByText(p.fullName).last().click();
    }
    await varBtn.click();

    const modal = page1.locator('[data-testid="variable-installment-modal"]');
    await modal.waitFor();

    // Wait for authoritative server state (submit button becomes enabled)
    const submitBtn = modal.getByRole('button', { name: 'ثبت دریافت' });
    await submitBtn.waitFor({ state: 'visible' });
    await page1.waitForFunction(
      () => {
        const btn = Array.from(document.querySelectorAll('[data-testid="variable-installment-modal"] button')).find(
          (b) => b.textContent?.includes('ثبت دریافت')
        );
        return Boolean(btn && !btn.hasAttribute('disabled'));
      },
      null,
      { timeout: 15000 }
    );

    // Enter Persian digits ۵۰۰۰۰۰۰
    const amountInput = modal.locator('#var-pay-amount');
    // Exercise the form handler independently of the disabled submit button.
    let collectionPosts = 0;
    page1.on('request', req => {
      if (req.method() === 'POST' && req.url().includes('/api/sql/collect-installment-plan')) collectionPosts++;
    });
    await amountInput.fill('۵۰۰۰۰۰۰۰');
    const consent = modal.getByRole('checkbox');
    await consent.waitFor();
    assert.equal(await submitBtn.isDisabled(), true);
    await modal.locator('form').evaluate(form => form.requestSubmit());
    await modal.getByText('ابتدا تخصیص مبلغ و اعتبار مازاد را بررسی و تأیید کنید.').waitFor();
    assert.equal(collectionPosts, 0);
    await consent.check();
    assert.equal(await submitBtn.isEnabled(), true);
    await amountInput.fill('۵۱۰۰۰۰۰۰');
    assert.equal(await consent.isChecked(), false);
    assert.equal(await submitBtn.isDisabled(), true);
    await amountInput.fill('۵۰۰۰۰۰۰');
    console.log('Excess payment requires fresh approval and cannot be submitted unchecked');

    // T17: variable collections require connectivity. No silent replay on reconnect.
    await ctx1.setOffline(true);
    try {
      await page1.waitForFunction(() => !navigator.onLine, null, { timeout: 10000 });
      await submitBtn.click();
      await modal.getByText(/اتصال اینترنت و تأیید سرور الزامی است/).waitFor();
      assert.equal(collectionPosts, 0);
    } finally {
      await ctx1.setOffline(false);
    }
    await page1.waitForFunction(() => navigator.onLine, null, { timeout: 10000 });
    assert.equal(collectionPosts, 0);
    console.log('T17 offline variable payment blocked, reconnect requires explicit submit');

    // Verify preview shows allocation and remaining 43,000,000
    await modal.getByText('پیش‌نمایش تخصیص پرداخت').waitFor();
    const modalTextBefore = await modal.innerText();
    assert.ok(modalTextBefore.includes('۴۳,۰۰۰,۰۰۰') || modalTextBefore.includes('۴۳٬۰۰۰٬۰۰۰'), `Expected 43M in preview, got:\n${modalTextBefore}`);

    // T01: double click submit — only 1 receipt may be created
    const varPayRespPromise = page1.waitForResponse(
      (r) => r.url().includes('/api/sql/collect-installment-plan') && r.request().method() === 'POST'
    );
    await submitBtn.dblclick();
    const varPayResp = await varPayRespPromise;
    assert.equal(varPayResp.status(), 200);
    assert.equal(collectionPosts, 1);
    const varPayJson = await varPayResp.json();
    assert.equal(varPayJson.outstandingAfter, 43_000_000);
    assert.equal(varPayJson.excessCredit, 0);

    await modal.getByText('دریافت با موفقیت ثبت شد').waitFor();
    await page1.screenshot({ path: join(artifactDir, `${browserName}-after-5m.png`), fullPage: false });
    await modal.getByRole('button', { name: 'بستن' }).click();

    // M06: Reload browser and reopen patient installment plan
    await openInstallmentsTab(page1);
    const bodyAfter5M = await page1.locator('body').innerText();
    assert.ok(bodyAfter5M.includes('۵٬۰۰۰٬۰۰۰'), `UI must show 5,000,000 paid after reload, got:\n${bodyAfter5M.slice(0, 800)}`);
    assert.ok(bodyAfter5M.includes('۴۳٬۰۰۰٬۰۰۰'), `UI (including top KPI banner) must show 43,000,000 remaining after reload`);
    // Expand collapsed plan card after reload
    const ordBtn = page1.getByRole('button', { name: /پرداخت قسط \(۳٬۰۰۰٬۰۰۰/ }).first();
    if (!(await ordBtn.isVisible({ timeout: 2500 }).catch(() => false))) {
      await page1.getByText(p.fullName).last().click();
    }
    await ordBtn.waitFor();
    await page1.screenshot({ path: join(artifactDir, `${browserName}-reloaded-43m.png`), fullPage: false });
    const ordRespPromise = page1.waitForResponse(
      (r) => r.url().includes('/api/sql/collect-installment') && r.request().method() === 'POST'
    );
    await ordBtn.click();
    // Handle 2-step confirmation modal cleanly (waitFor waits, isVisible does not)
    const step1 = page1.getByRole('button', { name: /مرحله ۱: پیش/ });
    try {
      await step1.waitFor({ state: 'visible', timeout: 8000 });
      await step1.click();
      await page1.getByRole('button', { name: /مرحله ۲: تأیید/ }).click();
    } catch {
      // No modal shown
    }
    const ordResp = await ordRespPromise;
    assert.equal(ordResp.status(), 200);

    // M07: Open a second independent browser context, login, and verify 40M remaining + 8M next due
    const { ctx: ctx2, page: page2 } = await openAuthenticatedContext();
    try {
      await openInstallmentsTab(page2);
      const bodySecondDevice = await page2.locator('body').innerText();
      assert.ok(bodySecondDevice.includes('۴۰٬۰۰۰٬۰۰۰'), 'Second browser session must show 40,000,000 remaining');
      assert.ok(bodySecondDevice.includes('۱/۶') || bodySecondDevice.includes('۱ از ۶'), 'Second browser session must show 1 of 6 settled');
      await page2.screenshot({ path: join(artifactDir, `${browserName}-second-device-40m.png`), fullPage: false });

      // Both signed-in browser contexts edit the same version of a disposable patient.
      const patient = {...p,id:'qa-edit-race',phone:'09000000802',fileNumber:'5002'};
      const seed = await upsertEntitySql({...ownerActor,entityType:'patient',record:patient});
      const edit = (page, name, version) => page.evaluate(async payload => {
        const response = await fetch('/api/sql/entity', {
          method:'POST', headers:{'Content-Type':'application/json','X-Idempotency-Key':payload.key},
          body:JSON.stringify(payload.body)
        });
        return {status:response.status,body:await response.json()};
      }, {key:randomUUID(),body:{entityType:'patient',record:{...patient,fullName:name},expectedUpdatedAt:version}});
      const names = ['ویرایش آزمایشی اول','ویرایش آزمایشی دوم'];
      const writes = await Promise.all([edit(page1,names[0],seed.entityUpdatedAtIso),edit(page2,names[1],seed.entityUpdatedAtIso)]);
      assert.deepEqual(writes.map(x=>x.status).sort(),[200,409]);
      const winner = writes.findIndex(x=>x.status===200);
      const saved = writes[winner].body;
      assert.equal(writes[1-winner].body.code,'CONFLICT_STALE_VERSION');
      assert.notEqual(saved.entityUpdatedAtIso,seed.entityUpdatedAtIso);
      assert.equal((await edit(page2,'ویرایش بدون نسخه',undefined)).status,409);
      assert.equal((await pool.query('select full_name from patients where id=$1',[patient.id])).rows[0].full_name,names[winner]);
      assert.equal((await edit(page2,'ویرایش هماهنگ شده',saved.entityUpdatedAtIso)).status,200);
      console.log('MD13 two sessions: single winner, stale and unversioned writes rejected, fresh retry accepted');
    } finally {
      await ctx2.close();
    }

    // Independent PostgreSQL reconciliation
    const receipts = (await pool.query("select id, amount, status from financial_items where kind='payment' order by amount desc")).rows;
    assert.equal(receipts.length, 2, `Expected exactly 2 receipts, got ${receipts.length}`);
    assert.deepEqual(receipts.map((r) => Number(r.amount)), [5_000_000, 3_000_000]);
    const ledger = (await pool.query('select debit_rial::text, credit_rial::text from ledger_entries')).rows;
    let dr = 0n, cr = 0n;
    for (const r of ledger) {
      dr += BigInt(r.debit_rial);
      cr += BigInt(r.credit_rial);
    }
    assert.equal(dr, cr);
    assert.equal(dr, 8_000_000n);

    console.log(`UI_${browserName.toUpperCase()}=PASS receipts=[5M,3M] remaining=40M next=8M ledger_balanced=8M`);
  } catch (err) {
    await ctx1.tracing.stop({ path: join(artifactDir, `${browserName}-failure-trace.zip`) });
    throw err;
  } finally {
    await ctx1.close();
  }
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  await pool.end();
}
