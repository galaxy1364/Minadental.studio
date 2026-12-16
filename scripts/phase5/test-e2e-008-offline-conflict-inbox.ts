import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
} from './e2eHarness.ts';
import type { Page } from 'playwright';

async function confirmStepModalIfOpen(page: Page): Promise<boolean> {
  const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
  try {
    await step1.waitFor({ state: 'visible', timeout: 3500 });
    await step1.click();
    const step2 = page.locator('button:has-text("مرحله ۲:")');
    await step2.waitFor({ state: 'visible', timeout: 5000 });
    await step2.click();
    await step2.waitFor({ state: 'hidden', timeout: 8000 });
    return true;
  } catch {
    return false;
  }
}

async function editSeededAppointmentNotes(page: Page, nextNotes: string): Promise<void> {
  const cardBtn = page.locator('div.fixed.inset-0 button', { hasText: 'معاینه و ترمیم اولیه' }).first();
  await cardBtn.waitFor({ state: 'visible', timeout: 10000 });
  await cardBtn.scrollIntoViewIfNeeded();
  await cardBtn.click();
  await page.getByRole('button', { name: 'ویرایش' }).first().click();

  const editDialog = page.getByRole('dialog', { name: 'ویرایش نوبت' });
  await editDialog.waitFor({ state: 'visible', timeout: 8000 });
  await editDialog.getByPlaceholder('یادداشت...').fill(nextNotes);
  await page.waitForTimeout(950);
  await editDialog.getByRole('button', { name: 'ذخیره ویرایش' }).click();
  await confirmStepModalIfOpen(page);
  await editDialog.waitFor({ state: 'hidden', timeout: 8000 });
}

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const suffix = String(seed % 10000).padStart(4, '0');
  const deviceBNote = `ویرایش آنلاین دستگاه دوم (${suffix})`;
  const deviceANote = `تغییر آفلاین دستگاه اول (${suffix})`;
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_008_offline_conflict_inbox');

  const deviceA = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
    recordVideo: true,
    saveTrace: true,
  });

  // Share one Chromium binary with a second fully isolated BrowserContext (separate cookies/IndexedDB/offline state)
  const deviceB = await session.createRecordedSession({
    engine: 'chromium',
    existingBrowser: deviceA.browser,
    viewport: { width: 1280, height: 840 },
    recordVideo: false,
    saveTrace: false,
  });

  let observed409 = false;
  deviceA.page.on('response', (res) => {
    if (res.url().includes('/api/sql/entity') && res.status() === 409) {
      observed409 = true;
      redProofLines.push(`[RED-PROOF-409] Device A received HTTP 409 Conflict on ${res.url()}`);
    }
  });

  try {
    // 1. Both Device A and Device B log into the same clinic & hydrate apt-1
    await openAppAndLogin(deviceA.page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=appointments');
    await openAppAndLogin(deviceB.page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=appointments');
    await deviceA.page.getByText('زهرا حسینی').first().waitFor({ state: 'visible', timeout: 10000 });
    await deviceB.page.getByText('زهرا حسینی').first().waitFor({ state: 'visible', timeout: 10000 });

    // 2. Device A goes offline with stale updated_at snapshot of apt-1
    await deviceA.context.setOffline(true);

    // 3. Device B (online) edits apt-1 first and persists newer updated_at in PostgreSQL
    await editSeededAppointmentNotes(deviceB.page, deviceBNote);
    await deviceB.page.waitForTimeout(700);
    const pgMid = session.queryDb(`SELECT id, notes, updated_at FROM appointments WHERE id = 'apt-1';`);
    if (!pgMid.includes(deviceBNote)) {
      throw new Error(`Device B edit did not persist to PostgreSQL before Device A edit:\n${pgMid}`);
    }
    redProofLines.push(`[STEP-1-DEVICE-B] Online Device B updated apt-1 notes to "${deviceBNote}"`);

    // 4. Device A (offline) edits the SAME apt-1 concurrently -> queued in local IndexedDB outbox
    await editSeededAppointmentNotes(deviceA.page, deviceANote);
    redProofLines.push(`[STEP-2-DEVICE-A-OFFLINE] Offline Device A queued conflicting edit "${deviceANote}"`);

    // 5. Device A reconnects -> server rejects stale update with 409 -> Conflict Inbox Banner opens
    await deviceA.context.setOffline(false);
    await deviceA.page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    const banner = deviceA.page.locator('[data-testid="conflict-inbox-banner"]');
    await banner.waitFor({ state: 'visible', timeout: 12000 });
    if (!observed409) {
      throw new Error('Expected HTTP 409 Conflict from /api/sql/entity during stale outbox flush');
    }

    // 6. Open Conflict Inbox modal & verify both local offline version and server version are presented
    await banner.getByRole('button', { name: 'بررسی و حل تعارض' }).click();
    const conflictDialog = deviceA.page.getByRole('dialog', { name: 'صندوق تعارض همگام‌سازی' });
    await conflictDialog.waitFor({ state: 'visible', timeout: 8000 });

    const conflictItem = conflictDialog.locator('[data-testid="conflict-item-apt-1"]');
    await conflictItem.waitFor({ state: 'visible', timeout: 6000 });
    const conflictText = await conflictItem.innerText();
    if (!conflictText.includes(deviceANote) || !conflictText.includes(deviceBNote)) {
      throw new Error(
        `Conflict Inbox missing side-by-side payloads.\nExpected both "${deviceANote}" and "${deviceBNote}", got:\n${conflictText}`
      );
    }
    redProofLines.push('[STEP-3-CONFLICT-INBOX] Conflict Inbox clearly displayed both Device A and Device B payloads');

    // 7. Resolve conflict cleanly via "اعمال نسخه من (جایگزینی)" and verify DB + reload
    await conflictItem.getByRole('button', { name: 'اعمال نسخه من (جایگزینی)' }).click();
    await banner.waitFor({ state: 'hidden', timeout: 10000 });
    await deviceA.page.waitForTimeout(700);

    await deviceA.page.reload({ waitUntil: 'domcontentloaded' });
    await deviceA.page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    const pgFinal = session.queryDb(`SELECT id, notes, updated_at FROM appointments WHERE id = 'apt-1';`);
    if (!pgFinal.includes(deviceANote)) {
      throw new Error(`Expected resolved apt-1 note "${deviceANote}" in PostgreSQL, got:\n${pgFinal}`);
    }
    redProofLines.push(`[STEP-4-RESOLVED] Resolved conflict in DB cleanly; final apt-1 note = "${deviceANote}"`);

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [
        { browser: deviceA.browser, context: deviceA.context },
        { browser: deviceB.browser, context: deviceB.context },
      ],
      primaryTraceContext: deviceA.context,
      primaryVideoPage: deviceA.page,
      redProofLines,
      report: {
        testId: 'T-E2E-008',
        seed,
        observed409,
        deviceBNote,
        deviceANote,
        status: 'PASS_CANDIDATE',
      },
      extraDbSql: `SELECT id, patient_name, time, notes, updated_at FROM appointments WHERE id = 'apt-1';`,
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-008 FAILED:', err);
  process.exit(1);
});
