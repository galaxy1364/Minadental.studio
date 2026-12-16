import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ADMIN_EMAIL,
  captureDbSnapshot,
  FaultRecorder,
  launchChromiumPersistent,
  loginUiAsStaff,
  mintPhase9StaffToken,
  PHASE9_STAFF_SECRET,
  SECRETARY_EMAIL,
  seedBaselineClinicDatabase,
  spawnRealServerProcess,
  STAFF_PASSWORDS,
} from './resHarness.ts';
import { dropDatabase, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const dbName = `phase9_res010_wipe_${seed}_${Date.now().toString(36)}`;
  await seedBaselineClinicDatabase(dbName);
  const phoneProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-lost-phone-'));
  const faultLog = new FaultRecorder('T-RES-010', 'Lost Phone Incident: Server Token Revocation + Automatic Cryptographic Client Wipe');
  const beforeSnap = captureDbSnapshot(dbName, 'BEFORE');

  // Ensure staff passwords are set in DB before booting standalone server
  process.env.SQL_DB_NAME = dbName;
  process.env.SQL_HOST = '127.0.0.1';
  process.env.SQL_PORT = '5433';
  process.env.SQL_USER = 'postgres';
  process.env.SQL_PASSWORD = '';
  process.env.MINADENTAL_NO_AUTO_START = '1';
  process.env.STAFF_SESSION_SECRET = PHASE9_STAFF_SECRET;

  const { assertClinicStaffAccess, setStaffPasswordSql } = await import('../../src/db/clinicRepo.ts');
  const { pool } = await import('../../src/db/index.ts');
  const adminCtx = await assertClinicStaffAccess(ADMIN_EMAIL);
  await setStaffPasswordSql({
    staffId: 'st-admin',
    newPassword: STAFF_PASSWORDS.admin,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });
  await setStaffPasswordSql({
    staffId: 'st-sec-1',
    newPassword: STAFF_PASSWORDS.secretary,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });
  await pool.end().catch(() => {});

  const adminToken = await mintPhase9StaffToken({
    staffId: 'st-admin',
    email: ADMIN_EMAIL,
    name: 'دکتر مهدی امیری',
    role: 'admin',
  });
  const lostPhoneApiToken = await mintPhase9StaffToken({
    staffId: 'st-sec-1',
    email: SECRETARY_EMAIL,
    name: 'خانم زهرا رضایی (منشی)',
    role: 'secretary',
  });

  let srv1 = await spawnRealServerProcess({ dbName, secret: PHASE9_STAFF_SECRET });
  let srv2: Awaited<ReturnType<typeof spawnRealServerProcess>> | null = null;

  try {
    // 1. Secretary ("Lost Phone") logs in via real Chromium persistent profile -> populates AES-256-GCM IndexedDB cache
    const lostPhone = await launchChromiumPersistent(phoneProfileDir);
    try {
      await loginUiAsStaff(lostPhone.page, srv1.baseUrl, SECRETARY_EMAIL, STAFF_PASSWORDS.secretary, '?module=patients');
      await lostPhone.page.waitForTimeout(1200);

      // Verify local encrypted IndexedDB actually contains cached snapshot + patients + AES crypto key before loss
      const preWipeCounts = await lostPhone.page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('minadental_idb_v3', 4);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const countStore = (name: string) =>
          new Promise<number>((resolve) => {
            const tx = db.transaction(name, 'readonly');
            const req = tx.objectStore(name).count();
            req.onsuccess = () => resolve(req.result || 0);
          });
        const stats = {
          patients: await countStore('patients_idx'),
          snapshot: await countStore('clinic_kv'),
          keys: await countStore('crypto_keys'),
        };
        db.close();
        return stats;
      });
      assert.ok(preWipeCounts.patients >= 2 && preWipeCounts.keys >= 1, `Expected cached encrypted local data on phone before loss, got ${JSON.stringify(preWipeCounts)}`);
      faultLog.record('VERIFY', `Lost Phone populated encrypted IDB (patients=${preWipeCounts.patients}, snapshot=${preWipeCounts.snapshot}, keys=${preWipeCounts.keys})`);

      // 2. Admin reports phone stolen -> triggers POST /api/security/remote-wipe for st-sec-1
      const wipeRes = await fetch(`${srv1.baseUrl}/api/security/remote-wipe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          scope: 'staff',
          targetStaffId: 'st-sec-1',
          reason: 'lost_reception_phone_t_res_010',
        }),
      });
      assert.equal(wipeRes.status, 200);
      faultLog.record('INJECT', 'Admin issued POST /api/security/remote-wipe for target staff:st-sec-1');

      // Wait for SSE / poll to trigger automatic client wipe + sign-out on Lost Phone
      await lostPhone.page.waitForFunction(
        async () => {
          try {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const req = indexedDB.open('minadental_idb_v3', 4);
              req.onsuccess = () => resolve(req.result);
              req.onerror = () => reject(req.error);
            });
            const cnt = await new Promise<number>((resolve) => {
              const tx = db.transaction(['patients_idx', 'crypto_keys'], 'readonly');
              const r1 = tx.objectStore('patients_idx').count();
              const r2 = tx.objectStore('crypto_keys').count();
              tx.oncomplete = () => resolve((r1.result || 0) + (r2.result || 0));
              tx.onerror = () => resolve(999);
            });
            db.close();
            return cnt === 0;
          } catch {
            return false;
          }
        },
        null,
        { timeout: 15000, polling: 250 }
      );
      faultLog.record('OBSERVE', 'Lost Phone UI automatically executed idbRemoteWipeAll() and signed out after remote wipe');

      // Verify IndexedDB stores & device AES-256-GCM key are wiped to 0 on Lost Phone
      const postWipeCounts = await lostPhone.page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('minadental_idb_v3', 4);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const countStore = (name: string) =>
          new Promise<number>((resolve) => {
            const tx = db.transaction(name, 'readonly');
            const req = tx.objectStore(name).count();
            req.onsuccess = () => resolve(req.result || 0);
          });
        const stats = {
          patients: await countStore('patients_idx'),
          snapshot: await countStore('clinic_kv'),
          phoneDir: await countStore('phone_directory'),
          outbox: await countStore('sync_outbox'),
          keys: await countStore('crypto_keys'),
        };
        db.close();
        return stats;
      });
      assert.equal(postWipeCounts.patients, 0);
      assert.equal(postWipeCounts.snapshot, 0);
      assert.equal(postWipeCounts.phoneDir, 0);
      assert.equal(postWipeCounts.outbox, 0);
      assert.equal(postWipeCounts.keys, 0);
      faultLog.record('VERIFY', `Lost Phone IndexedDB & AES-256-GCM key destroyed (${JSON.stringify(postWipeCounts)})`);
    } finally {
      await lostPhone.context.close().catch(() => {});
    }

    // 3. Restart Express completely into Server #2 and verify persisted revocation STILL rejects stolen token with 401
    const port = srv1.port;
    await srv1.stopGracefully();
    srv2 = await spawnRealServerProcess({ dbName, port, secret: PHASE9_STAFF_SECRET });

    const stolenCheck = await fetch(`${srv2.baseUrl}/api/sql/revision`, {
      headers: { Authorization: `Bearer ${lostPhoneApiToken}` },
    });
    assert.equal(stolenCheck.status, 401, `Pre-wipe stolen token must remain revoked (401) across Express restart, got ${stolenCheck.status}`);
    const stolenJson = (await stolenCheck.json()) as { code?: string };
    assert.equal(stolenJson.code, 'SESSION_REVOKED_WIPE_REQUIRED');

    const auditOut = runPsqlSql(
      dbName,
      `SELECT action, entity_id FROM audit_logs WHERE action = 'REMOTE_WIPE_ISSUED' AND entity_id = 'staff:st-sec-1';`
    );
    assert.ok(auditOut.stdout.includes('REMOTE_WIPE_ISSUED'), 'REMOTE_WIPE_ISSUED audit entry missing');
    faultLog.record('VERIFY', 'Express restarted into fresh Server #2 -> stolen token still rejected with 401 SESSION_REVOKED_WIPE_REQUIRED');

    const afterSnap = captureDbSnapshot(
      dbName,
      'AFTER',
      `SELECT id, action, entity_id FROM audit_logs WHERE action = 'REMOTE_WIPE_ISSUED';`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log('T-RES-010 PASS_CANDIDATE: Lost phone revoked across restarts (401) and IndexedDB/AES-256-GCM cache wiped to zero.');
  } finally {
    await srv1.stopGracefully().catch(() => {});
    if (srv2) await srv2.stopGracefully().catch(() => {});
    fs.rmSync(phoneProfileDir, { recursive: true, force: true });
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-RES-010 FAILED:', err);
  process.exit(1);
});
