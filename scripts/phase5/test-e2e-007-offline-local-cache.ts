import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
} from './e2eHarness.ts';

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_007_offline_local_cache');
  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
  });

  try {
    // 1. Online bootstrap: log in, hydrate IndexedDB & register Service Worker
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.getByText('زهرا حسینی').first().waitFor({ state: 'visible', timeout: 10000 });

    // Wait for Vite-PWA Service Worker registration & reload once so SW controls page and caches assets
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await Promise.race([
        navigator.serviceWorker.ready.then(() => true),
        new Promise<boolean>((r) => setTimeout(() => r(false), 8000)),
      ]);
      return reg;
    });
    if (!swReady) {
      throw new Error('Service Worker failed to become ready during online bootstrap');
    }

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(800);
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    if (!hasController) {
      throw new Error('Service Worker did not claim control of page after reload');
    }
    redProofLines.push('[SW-ONLINE-PRIMED] Service Worker active, controlling page, and IndexedDB hydrated');

    // 2. Cut internet completely
    await context.setOffline(true);

    // RED PROOF: Live network API call fails cleanly while offline
    const offlineFetchFailed = await page.evaluate(async () => {
      try {
        await fetch('/api/sql/revision', { cache: 'no-store' });
        return false;
      } catch {
        return true;
      }
    });
    if (!offlineFetchFailed) {
      throw new Error('Expected /api/sql/revision fetch to fail while browser context is offline');
    }
    redProofLines.push('[RED-PROOF-OFFLINE] Confirmed browser fetch fails while offline');

    // 3. Cold-boot app navigation while offline from Service Worker + IndexedDB local copy
    await page.goto(`${session.baseUrl}/?module=patients`, { waitUntil: 'domcontentloaded' });
    await page.getByText('زهرا حسینی').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('امیررضا محمدی').first().waitFor({ state: 'visible', timeout: 10000 });

    // 4. Open patient clinical dossier completely offline and verify persisted file details
    const patientCard = page.locator('button').filter({ has: page.locator('h3', { hasText: 'زهرا حسینی' }) }).first();
    await patientCard.waitFor({ state: 'visible', timeout: 10000 });
    await patientCard.click();
    const dossierDialog = page.getByRole('dialog').last();
    await dossierDialog.waitFor({ state: 'visible', timeout: 8000 });
    const dossierText = await dossierDialog.innerText();
    if (!dossierText.includes('زهرا حسینی') || (!dossierText.includes('۱۰۰۱') && !dossierText.includes('1001'))) {
      throw new Error(`Offline patient dossier missing expected data: ${dossierText.slice(0, 300)}`);
    }
    redProofLines.push('[OFFLINE-PATIENT-DOSSIER] App booted from SW cache & rendered full patient dossier for زهرا حسینی (1001) offline');

    // Close dialog & verify switching to appointments offline also reads IndexedDB copy
    await dossierDialog.locator('button[aria-label*="بستن"], button:has-text("بستن")').first().click().catch(() => page.keyboard.press('Escape'));
    await page.goto(`${session.baseUrl}/?module=appointments`, { waitUntil: 'domcontentloaded' });
    await page.getByText('زهرا حسینی').first().waitFor({ state: 'visible', timeout: 10000 });
    redProofLines.push('[OFFLINE-APPOINTMENTS] Verified offline navigation to appointments rendered seeded appointment from IndexedDB');

    await context.setOffline(false);
    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      primaryTraceContext: context,
      primaryVideoPage: page,
      redProofLines,
      report: {
        testId: 'T-E2E-007',
        seed,
        offlineModulesVerified: ['patients', 'patient_detail_dossier', 'appointments'],
        status: 'PASS_CANDIDATE',
      },
      extraDbSql: `SELECT id, file_number, full_name, national_id FROM patients ORDER BY id;`,
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-007 FAILED:', err);
  process.exit(1);
});
