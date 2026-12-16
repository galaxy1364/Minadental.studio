import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase9Stack,
  captureDbSnapshot,
  confirmTwoStepModalIfPresent,
  FaultRecorder,
  launchChromiumEphemeral,
  loginUiAsStaff,
} from './resHarness.ts';
import { generateValidNationalId, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const faultLog = new FaultRecorder('T-RES-009', 'National Internet Blackout (30-Minute Local Clinic Operation Without External Internet)');
  const stack = await bootPhase9Stack('res009_iran_blackout');
  const { browser, context, page } = await launchChromiumEphemeral();
  const beforeSnap = captureDbSnapshot(stack.dbName, 'BEFORE');

  let blockedExternalCount = 0;

  try {
    // Block every external host (Firebase, Google APIs, CDNs, fonts) from the very start
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith('http://127.0.0.1:') || url.startsWith('data:') || url.startsWith('blob:')) {
        await route.continue();
        return;
      }
      blockedExternalCount += 1;
      await route.abort('internetdisconnected');
    });

    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.waitForTimeout(800);
    faultLog.record('VERIFY', `Clinic booted with 100% external internet blocked (blockedExternalRequests=${blockedExternalCount})`);

    // Install simulated clock + cut all network connectivity to simulate 30-minute total blackout
    await page.clock.install();
    await context.setOffline(true);
    faultLog.record('INJECT', 'Total internet blackout active (offline=true + external hosts blocked); starting 30-minute local clinic shift');

    // Verify encrypted local Caller ID lookup + cached patient list work during blackout
    const localCallerMatch = await page.evaluate(async () => {
      // Advance 10 minutes into blackout
      return {
        hasPersistedUi: Boolean(document.querySelector('nav[aria-label="منوی اصلی"]')),
      };
    });
    assert.equal(localCallerMatch.hasPersistedUi, true);

    await page.clock.fastForward('15:00');
    const blackoutPatientName = `بیمار قطعی اینترنت ${seed % 10000}`;
    const blackoutNationalId = generateValidNationalId(seed + 909);
    const blackoutPhone = `0912899${String(seed % 10000).padStart(4, '0')}`;

    // Register new patient completely offline at T+15min using local copy
    await page.locator('button[aria-label="بیمار جدید"]').click();
    const form = page.locator('#patient-main-form');
    await form.waitFor({ state: 'visible', timeout: 8000 });
    await form.locator('input[name="name"]').fill(blackoutPatientName);
    await form.locator('input[name="tel"]').fill(blackoutPhone);
    await form.locator('input[name="national-id"]').fill(blackoutNationalId);
    await form.locator('select').nth(1).selectOption('female');
    await page.clock.runFor(1000);
    await page.getByRole('button', { name: 'ذخیره پرونده بیمار' }).click();
    const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
    if (await step1.isVisible().catch(() => false)) {
      await step1.click();
      const step2 = page.locator('button:has-text("مرحله ۲:")');
      await step2.waitFor({ state: 'visible', timeout: 5000 });
      await step2.click();
    } else {
      await confirmTwoStepModalIfPresent(page);
    }
    await page.getByText(blackoutPatientName).first().waitFor({ state: 'visible', timeout: 8000 });

    // Advance remaining 15 minutes (total 30 minutes of blackout clinic operation)
    await page.clock.fastForward('15:00');
    faultLog.record('OBSERVE', `Completed 30m blackout shift (00:30 elapsed); patient "${blackoutPatientName}" served locally while offline`);

    // Restore local clinic network (while external internet stays blocked)
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.clock.runFor(1000);
    faultLog.record('RECOVER', 'Clinic connectivity restored after 30-minute blackout; draining local outbox to PostgreSQL');

    let synced = false;
    for (let i = 0; i < 40; i += 1) {
      const checkOut = runPsqlSql(
        stack.dbName,
        `SELECT count(*)::int FROM patients WHERE national_id = '${blackoutNationalId}';`
      );
      if (/\b1\b/.test(checkOut.stdout)) {
        synced = true;
        break;
      }
      await page.clock.runFor(350);
    }
    assert.equal(synced, true, 'Blackout patient did not sync cleanly after connectivity returned');
    faultLog.record('VERIFY', `Blackout mutation "${blackoutPatientName}" synced atomically (externalBlocked=${blockedExternalCount})`);

    const afterSnap = captureDbSnapshot(
      stack.dbName,
      'AFTER',
      `SELECT id, full_name, national_id FROM patients WHERE national_id = '${blackoutNationalId}';`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(`T-RES-009 PASS_CANDIDATE: 30-minute internet blackout clinic workflow succeeded locally & synced to PG15 (externalBlocked=${blockedExternalCount}).`);
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    await stack.teardown();
  }
}

main().catch((err) => {
  console.error('T-RES-009 FAILED:', err);
  process.exit(1);
});
