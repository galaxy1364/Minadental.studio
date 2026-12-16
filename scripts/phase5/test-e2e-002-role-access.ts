import {
  ADMIN_EMAIL,
  DOCTOR_EMAIL,
  SECRETARY_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  logoutFromUi,
  openAppAndLogin,
} from './e2eHarness.ts';

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_002_role_access');
  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
  });

  try {
    // RED PROOF: Unauthenticated API call to privileged restore endpoint returns 401
    const anonRes = await fetch(`${session.baseUrl}/api/sql/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: {} }),
    });
    if (anonRes.status !== 401) {
      throw new Error(`Expected 401 for unauthenticated /api/sql/restore, got ${anonRes.status}`);
    }
    redProofLines.push(`[RED-PROOF-UNAUTH] POST /api/sql/restore without session returned ${anonRes.status}`);

    // 1. Admin Role: Full access across clinical, finance, and settings modules
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=settings');
    if (await page.locator('[data-testid="module-forbidden-403"]').isVisible().catch(() => false)) {
      throw new Error('Admin unexpectedly received 403 on settings module');
    }
    for (const mod of ['finance', 'treatments', 'patients', 'appointments'] as const) {
      await page.goto(`${session.baseUrl}/?module=${mod}`, { waitUntil: 'domcontentloaded' });
      await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(300);
      if (await page.locator('[data-testid="module-forbidden-403"]').isVisible().catch(() => false)) {
        throw new Error(`Admin unexpectedly received 403 on ${mod}`);
      }
    }
    redProofLines.push('[ROLE-ADMIN] Verified full authorized access across settings, finance, treatments, patients, appointments');
    await logoutFromUi(page);

    // 2. Doctor Role: Clinical allowed, Finance/Settings forbidden (UI 403 + API 403)
    await openAppAndLogin(page, session.baseUrl, DOCTOR_EMAIL, STAFF_PASSWORDS.doctor, '?module=dashboard');
    const bottomDock = page.locator('nav[aria-label="منوی اصلی"]');
    if (await bottomDock.getByRole('button', { name: 'مالی' }).isVisible().catch(() => false)) {
      throw new Error('Doctor dock should not expose Finance navigation item');
    }
    for (const allowedMod of ['treatments', 'appointments', 'patients'] as const) {
      await page.goto(`${session.baseUrl}/?module=${allowedMod}`, { waitUntil: 'domcontentloaded' });
      await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(300);
      if (await page.locator('[data-testid="module-forbidden-403"]').isVisible().catch(() => false)) {
        throw new Error(`Doctor denied access to clinical module ${allowedMod}`);
      }
    }
    for (const deniedMod of ['finance', 'settings'] as const) {
      await page.goto(`${session.baseUrl}/?module=${deniedMod}`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-testid="module-forbidden-403"]').waitFor({ state: 'visible', timeout: 10000 });
      const text = await page.locator('[data-testid="module-forbidden-403"]').innerText();
      if (!text.includes('۴۰۳')) {
        throw new Error(`Expected 403 banner text on ${deniedMod}, got: ${text}`);
      }
    }
    const doctorRestoreStatus = await page.evaluate(async () => {
      const r = await fetch('/api/sql/restore', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: {} }),
      });
      return r.status;
    });
    if (doctorRestoreStatus !== 403) {
      throw new Error(`Expected 403 when Doctor calls /api/sql/restore, got ${doctorRestoreStatus}`);
    }
    redProofLines.push('[ROLE-DOCTOR] Verified clinical access allowed, finance/settings UI 403 + API 403 enforced');
    await logoutFromUi(page);

    // 3. Secretary Role: Reception/Finance allowed, Clinical/Lab/Implant/Settings forbidden (403)
    await openAppAndLogin(page, session.baseUrl, SECRETARY_EMAIL, STAFF_PASSWORDS.secretary, '?module=dashboard');
    await bottomDock.getByRole('button', { name: 'مالی' }).waitFor({ state: 'visible', timeout: 6000 });
    for (const allowedMod of ['finance', 'appointments', 'patients'] as const) {
      await page.goto(`${session.baseUrl}/?module=${allowedMod}`, { waitUntil: 'domcontentloaded' });
      await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(300);
      if (await page.locator('[data-testid="module-forbidden-403"]').isVisible().catch(() => false)) {
        throw new Error(`Secretary denied access to permitted module ${allowedMod}`);
      }
    }
    for (const deniedMod of ['treatments', 'lab', 'implant', 'settings'] as const) {
      await page.goto(`${session.baseUrl}/?module=${deniedMod}`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-testid="module-forbidden-403"]').waitFor({ state: 'visible', timeout: 10000 });
    }
    const secDeleteStatus = await page.evaluate(async () => {
      const r = await fetch('/api/sql/entity/patient/pat-1', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      return r.status;
    });
    if (secDeleteStatus !== 403) {
      throw new Error(`Expected 403 when Secretary attempts DELETE /api/sql/entity/patient/pat-1, got ${secDeleteStatus}`);
    }
    redProofLines.push('[ROLE-SECRETARY] Verified finance/appointments/patients allowed, treatments/lab/implant/settings 403 + DELETE API 403 enforced');

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      primaryTraceContext: context,
      primaryVideoPage: page,
      redProofLines,
      report: {
        testId: 'T-E2E-002',
        seed,
        rolesTested: ['admin', 'doctor', 'secretary'],
        status: 'PASS_CANDIDATE',
      },
      extraDbSql: `SELECT id, role, email, active FROM staff_members ORDER BY id;`,
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-002 FAILED:', err);
  process.exit(1);
});
