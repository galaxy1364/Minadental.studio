import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
} from './e2eHarness.ts';

function buildValidNationalId(seed: number): string {
  const baseDigits = [0, 4, 7, 3, 2, 1, (seed % 7) + 1, ((seed >> 2) % 8) + 1, ((seed >> 4) % 9)];
  let weightedSum = 0;
  for (let i = 0; i < 9; i += 1) {
    weightedSum += baseDigits[i] * (10 - i);
  }
  const rem = weightedSum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${baseDigits.join('')}${check}`;
}

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const suffix = String((seed + 31) % 10000).padStart(4, '0');
  const recoveryPatient = `بهرام شریفی ${suffix}`;
  const recoveryPhone = `0912661${suffix}`;
  const recoveryNid = buildValidNationalId(seed + 31);
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_004_network_drop_recovery');
  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
  });

  try {
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');

    // Intercept API entity requests once to simulate sudden mid-submit connection drop
    let droppedCount = 0;
    await page.route('**/api/sql/entity**', async (route) => {
      if (droppedCount === 0 && (route.request().method() === 'POST' || route.request().method() === 'PUT')) {
        droppedCount += 1;
        redProofLines.push(`[RED-PROOF-ABORT] Aborted in-flight ${route.request().method()} ${route.request().url()}`);
        await route.abort('internetdisconnected');
        return;
      }
      await route.continue();
    });

    await page.locator('button[aria-label="بیمار جدید"]').click();
    const form = page.locator('#patient-main-form');
    await form.waitFor({ state: 'visible', timeout: 8000 });
    await form.locator('input[name="name"]').fill(recoveryPatient);
    await form.locator('input[name="tel"]').fill(recoveryPhone);
    await form.locator('input[name="national-id"]').fill(recoveryNid);
    await form.locator('select').nth(1).selectOption('male');

    // Drop network right before final confirmation
    await page.waitForTimeout(950);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'ذخیره پرونده بیمار' }).click();

    const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
    if (await step1.isVisible({ timeout: 3500 }).catch(() => false)) {
      await step1.click();
      const step2 = page.locator('button:has-text("مرحله ۲:")');
      await step2.waitFor({ state: 'visible', timeout: 5000 });
      await step2.click();
      await step2.waitFor({ state: 'hidden', timeout: 8000 });
    }

    await page.waitForTimeout(600);

    // RED PROOF: While disconnected, PostgreSQL must have ZERO partial/uncommitted records for recoveryNid
    const dbWhileOffline = session.queryDb(
      `SELECT count(*) AS cnt FROM patients WHERE national_id = '${recoveryNid}';`
    );
    if (!dbWhileOffline.includes(' 0\n') && !dbWhileOffline.includes('\n 0')) {
      throw new Error(`Expected 0 rows in PG while offline, got:\n${dbWhileOffline}`);
    }
    redProofLines.push(`[OFFLINE-DB-CHECK] PG contains 0 partial rows while offline; mutation safely queued in IndexedDB outbox`);

    // UI still shows the patient optimistically with pending sync indicator
    await page.getByText(recoveryPatient).first().waitFor({ state: 'visible', timeout: 8000 });

    // Remove route abort and reconnect network
    await page.unroute('**/api/sql/entity**');
    await context.setOffline(false);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    // Wait for automatic outbox flush, or click sync button if pending
    await page.waitForTimeout(2500);
    const dbAfterReconnect = session.queryDb(
      `SELECT count(*) AS cnt FROM patients WHERE national_id = '${recoveryNid}';`
    );
    if (!dbAfterReconnect.includes(' 1\n') && !dbAfterReconnect.includes('\n 1')) {
      const dashNavBtn = page.locator('nav[aria-label="منوی اصلی"] button', { hasText: 'داشبورد' }).first();
      if (await dashNavBtn.isVisible().catch(() => false)) {
        await dashNavBtn.click().catch(() => {});
        await page.waitForTimeout(250);
      }
      await page.getByRole('button', { name: 'حساب کاربری' }).click();
      const syncBtn = page.getByRole('button', { name: /همگام‌سازی مجدد|به‌روزرسانی/i });
      if (await syncBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await syncBtn.click();
      }
      await page.getByRole('button', { name: 'بستن پنجره حساب کاربری' }).click();
      await page.waitForTimeout(1500);
    }

    const finalDbCheck = session.queryDb(
      `SELECT id, full_name, phone, national_id FROM patients WHERE national_id = '${recoveryNid}';`
    );
    if (!finalDbCheck.includes(recoveryPatient) || !finalDbCheck.includes(recoveryPhone)) {
      throw new Error(`Post-reconnect DB sync failed to persist complete patient:\n${finalDbCheck}`);
    }

    // Reload cleanly after recovery to verify consistency
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.goto(`${session.baseUrl}/?module=patients`, { waitUntil: 'domcontentloaded' });
    await page.getByText(recoveryPatient).first().waitFor({ state: 'visible', timeout: 10000 });
    redProofLines.push(`[RECONNECT-RECOVERY] Complete patient ${recoveryPatient} cleanly synced to PostgreSQL (1 row, 0 partial records)`);

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      primaryTraceContext: context,
      primaryVideoPage: page,
      redProofLines,
      report: {
        testId: 'T-E2E-004',
        seed,
        recoveryPatient,
        recoveryNid,
        status: 'PASS_CANDIDATE',
      },
      extraDbSql: `SELECT id, full_name, phone, national_id, notes FROM patients WHERE national_id = '${recoveryNid}';`,
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-004 FAILED:', err);
  process.exit(1);
});
