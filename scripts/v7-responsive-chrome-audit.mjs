// Disposable PostgreSQL only. Real Google Chrome 158 responsive RTL audit across 320..1440px (V7-UX-021).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

const env = process.env;
assert.equal(env.MD_DISPOSABLE_QA, 'yes');
assert.equal(env.SQL_DB_NAME, 'md_qa_ui');

const { chromium } = await import('playwright');
const { pool } = await import('../src/db/index.ts');
const { CLINIC_ID, setStaffPasswordSql } = await import('../src/db/clinicRepo.ts');
const { createClinicApiApp } = await import('../server.ts');

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

let server, browser;
try {
  await pool.query('TRUNCATE TABLE clinics, staff_members, patients CASCADE');
  await pool.query(
    "insert into clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) values($1,'QA-V7','owner@example.invalid',$2)",
    [CLINIC_ID, JSON.stringify({ securityLock: { strictAdminOnlyEdit: false } })]
  );
  const password = randomUUID();
  await pool.query(
    "insert into staff_members(id,clinic_id,name,email,role,share_model,permissions_json) values('admin-v7',$1,'مدیر تست','admin@example.invalid','admin','owner_full',$2)",
    [CLINIC_ID, JSON.stringify(['patients_write', 'appointments_write', 'treatments_write', 'finance_manage'])]
  );
  await setStaffPasswordSql({
    staffId: 'admin-v7',
    newPassword: password,
    actorUid: 'qa',
    actorEmail: 'owner@example.invalid',
    ctx: { isOwner: true, staff: { role: 'admin' } },
  });

  const app = await createClinicApiApp();
  app.use((await import('express')).default.static('dist'));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;

  browser = await chromium.launch({ executablePath: env.CHROME_PATH || '/usr/bin/google-chrome' });
  const results = [];

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.route('**/*', (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()));
    await page.route(url + '/qa-login', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>QA</title>' })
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
      { identifier: 'admin@example.invalid', password }
    );
    assert.equal(loginStatus, 200, `Login failed at ${vp.width}x${vp.height}`);

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.getByText('مرحله بعد', { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);

    const metrics = await page.evaluate(() => ({
      dir: document.documentElement.dir || getComputedStyle(document.documentElement).direction,
      lang: document.documentElement.lang,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      bodyTextLen: (document.body.innerText || '').trim().length,
    }));

    assert.equal(metrics.dir, 'rtl', `RTL missing at ${vp.width}x${vp.height}`);
    assert.equal(metrics.overflowPx, 0, `Horizontal overflow (${metrics.overflowPx}px) at ${vp.width}x${vp.height}`);
    assert.ok(metrics.bodyTextLen > 20, `Empty body at ${vp.width}x${vp.height}`);
    assert.equal(pageErrors.length, 0, `Uncaught pageerror at ${vp.width}x${vp.height}: ${pageErrors.join('; ')}`);

    results.push({ viewport: `${vp.width}x${vp.height}`, ...metrics, pageErrors: 0, status: 'PASS' });
    await ctx.close();
  }

  console.log('V7-UX-021 7-VIEWPORT CHROME 158 AUDIT:', JSON.stringify(results));
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  await pool.end();
}
