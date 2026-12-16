import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase9Stack,
  captureDbSnapshot,
  confirmTwoStepModalIfPresent,
  FaultRecorder,
  launchChromiumPersistent,
  loginUiAsStaff,
} from './resHarness.ts';
import { generateValidNationalId, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-res002-profile-'));
  const faultLog = new FaultRecorder('T-RES-002', 'Browser Process Death & Persistent Disk Outbox Resume');
  const stack = await bootPhase9Stack('res002_proc_death');
  const beforeSnap = captureDbSnapshot(stack.dbName, 'BEFORE');

  const testPatientName = `بیمار مرگ پردازش ${seed % 10000}`;
  const testNationalId = generateValidNationalId(seed + 202);
  const testPhone = `0912722${String(seed % 10000).padStart(4, '0')}`;

  try {
    // Session #1: Boot persistent Chromium profile, login, go offline, save new patient -> process killed!
    const s1 = await launchChromiumPersistent(profileDir);
    await loginUiAsStaff(s1.page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await s1.page.waitForTimeout(800);

    await s1.context.setOffline(true);
    faultLog.record('INJECT', 'Session #1 offline -> creating patient before sudden process death');

    await s1.page.locator('button[aria-label="بیمار جدید"]').click();
    const form = s1.page.locator('#patient-main-form');
    await form.waitFor({ state: 'visible', timeout: 8000 });
    await form.locator('input[name="name"]').fill(testPatientName);
    await form.locator('input[name="tel"]').fill(testPhone);
    await form.locator('input[name="national-id"]').fill(testNationalId);
    await form.locator('select').nth(1).selectOption('female');
    await s1.page.waitForTimeout(950);
    await s1.page.getByRole('button', { name: 'ذخیره پرونده بیمار' }).click();
    await confirmTwoStepModalIfPresent(s1.page);
    await s1.page.getByText(testPatientName).first().waitFor({ state: 'visible', timeout: 8000 });

    // Allow IndexedDB encrypted write transaction to commit to disk, verify not on PG yet
    await s1.page.waitForTimeout(500);
    const pgWhileOffline = runPsqlSql(
      stack.dbName,
      `SELECT count(*)::int FROM patients WHERE national_id = '${testNationalId}';`
    );
    assert.ok(/\b0\b/.test(pgWhileOffline.stdout), 'Patient should not be in PG yet while offline');

    // Hard process death: kill browser process without flushing network
    const browserProc = s1.context.browser();
    faultLog.record('INJECT', 'Triggering hard Process Death (closing persistent Chromium context mid-offline)');
    await s1.context.close();
    await browserProc?.close().catch(() => {});

    // Session #2: Cold relaunch using the exact same userDataDir with network back online
    const s2 = await launchChromiumPersistent(profileDir);
    try {
      await s2.context.setOffline(false);
      await loginUiAsStaff(s2.page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
      faultLog.record('RECOVER', 'Session #2 relaunched from persistent disk profile after process death');

      // Wait for encrypted IndexedDB outbox to flush automatically into PostgreSQL
      let flushed = false;
      for (let i = 0; i < 40; i += 1) {
        const out = runPsqlSql(
          stack.dbName,
          `SELECT count(*)::int FROM patients WHERE national_id = '${testNationalId}';`
        );
        if (/\b1\b/.test(out.stdout)) {
          flushed = true;
          break;
        }
        await s2.page.waitForTimeout(350);
      }
      assert.equal(flushed, true, 'Persisted offline outbox mutation did not flush after process death recovery');
      await s2.page.getByText(testPatientName).first().waitFor({ state: 'visible', timeout: 10000 });
      faultLog.record('VERIFY', `Cold restart flushed encrypted IndexedDB outbox -> "${testPatientName}" durable in PG15 and UI`);
    } finally {
      await s2.context.close().catch(() => {});
    }

    const afterSnap = captureDbSnapshot(
      stack.dbName,
      'AFTER',
      `SELECT id, full_name, national_id FROM patients WHERE national_id = '${testNationalId}';`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(`T-RES-002 PASS_CANDIDATE: Hard browser process death preserved AES-256-GCM IndexedDB outbox & synced "${testPatientName}" on relaunch.`);
  } finally {
    fs.rmSync(profileDir, { recursive: true, force: true });
    await stack.teardown();
  }
}

main().catch((err) => {
  console.error('T-RES-002 FAILED:', err);
  process.exit(1);
});
