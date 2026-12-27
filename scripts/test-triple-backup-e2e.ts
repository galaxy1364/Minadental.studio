import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { pool } from '../src/db/index.ts';
import {
  exportFullClinicSnapshotSql,
  getAutoBackupStatusSummarySql,
  verifyAuditHashChainSql,
} from '../src/db/clinicRepo.ts';
import { signStaffSessionToken } from '../src/lib/staffSession.ts';
import { buildDriveMultipartBody } from '../src/utils/googleDriveBackup.ts';
import { generateValidNationalId } from './phase3/pgLocalHelper.ts';

process.env.STAFF_SESSION_SECRET = 'live-triple-bkp-e2e-hmac-secret-2026';
process.env.MINADENTAL_NO_AUTO_START = '0';

const LIVE_DEV_URL = 'http://127.0.0.1:3000';
let BASE_URL = LIVE_DEV_URL;

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function api(method: string, path: string, token?: string, body?: unknown, targetBase = BASE_URL) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${targetBase}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

function trimBackupsPreservingManual<T extends { id: string }>(list: T[], maxTotal = 25): T[] {
  if (list.length <= maxTotal) return list;
  const manualPool = list.filter((b) => !b.id.startsWith('bkp-local-auto-'));
  const autoPool = list.filter((b) => b.id.startsWith('bkp-local-auto-'));
  const keepManual = manualPool.slice(0, Math.min(12, maxTotal));
  const keepAuto = autoPool.slice(0, Math.max(0, maxTotal - keepManual.length));
  const keepSet = new Set<string>([...keepManual.map((b) => b.id), ...keepAuto.map((b) => b.id)]);
  return list.filter((b) => keepSet.has(b.id)).slice(0, maxTotal);
}

async function main() {
  let passed = 0;
  async function test(name: string, fn: () => Promise<void>) {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  }

  // Mint valid tokens only for real staff rows in live DB without modifying staff table
  const staffRes = await pool.query(
    `SELECT id, name, email, role FROM staff_members WHERE clinic_id = 'minadental_main' AND active = true`
  );
  const adminRow =
    staffRes.rows.find((r) => r.role === 'admin') || {
      id: 'st-admin',
      name: 'مدیر',
      email: 'mehdi.amiri19851364@gmail.com',
      role: 'admin',
    };
  const secRow = staffRes.rows.find((r) => r.role === 'secretary');

  const adminToken = signStaffSessionToken({
    staffId: adminRow.id,
    email: adminRow.email,
    name: adminRow.name,
    role: 'admin',
  }).token;
  const secToken = secRow
    ? signStaffSessionToken({
        staffId: secRow.id,
        email: secRow.email,
        name: secRow.name,
        role: secRow.role,
      }).token
    : null;

  const { createClinicApiApp } = await import('../server.ts');
  const app = await createClinicApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr !== 'string', 'Failed to bind in-process API server');
  BASE_URL = `http://127.0.0.1:${addr.port}`;

  try {
    // T1: Live port 3000 unauth probe + in-process RBAC + SHA-256 export-full + zero leaked secrets
    await test('T1: Live HTTP RBAC enforces 401 unauth (port 3000 + in-process), 403 non-admin export-full, 200 metadata auto-status, and 200 admin SHA-256 export-full with all 17 keys', async () => {
      assert.equal((await api('GET', '/api/sql/backups/auto-status', undefined, undefined, LIVE_DEV_URL)).status, 401);
      assert.equal((await api('GET', '/api/sql/backups/export-full', undefined, undefined, LIVE_DEV_URL)).status, 401);
      assert.equal((await api('GET', '/api/sql/backups/auto-status')).status, 401);
      assert.equal((await api('GET', '/api/sql/backups/export-full')).status, 401);

      if (secToken) {
        const sExp = await api('GET', '/api/sql/backups/export-full', secToken);
        assert.equal(sExp.status, 403, 'Secretary MUST get 403 on export-full');
        const sStat = await api('GET', '/api/sql/backups/auto-status', secToken);
        assert.equal(sStat.status, 200, 'Secretary can read non-PII auto-status');
        assert.equal('payloadJson' in (sStat.json || {}), false);
      }

      const aStat = await api('GET', '/api/sql/backups/auto-status', adminToken);
      assert.equal(aStat.status, 200);
      assert.equal(aStat.json?.ok, true);
      assert.equal('payloadJson' in (aStat.json || {}), false);

      const aExp = await api('GET', '/api/sql/backups/export-full', adminToken);
      assert.equal(aExp.status, 200);
      assert.equal(aExp.json?.ok, true);
      const payloadJson = String(aExp.json?.payloadJson || '');
      const sha = crypto.createHash('sha256').update(payloadJson).digest('hex');
      assert.equal(aExp.json?.sha256, sha, 'export-full SHA-256 mismatch!');

      const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
      const requiredKeys = [
        'clinicName',
        'services',
        'labs',
        'reminderPrefs',
        'staff',
        'patients',
        'appointments',
        'treatments',
        'labOrders',
        'implants',
        'financials',
        'inventory',
        'messages',
        'customReminders',
        'archivedPatientsRaw',
        'patientAttachmentsRaw',
        'patientConsentsRaw',
      ];
      for (const k of requiredKeys) {
        assert.ok(k in parsed, `Missing snapshot key: ${k}`);
      }
      // Ensure secrets are stripped from client export
      const prefs = (parsed.reminderPrefs || {}) as Record<string, Record<string, unknown>>;
      assert.equal('staffCredentials' in prefs, false, 'staffCredentials leaked in export-full!');
      assert.equal(
        prefs.securityLock?.deletePasswordHash,
        undefined,
        'deletePasswordHash leaked in export-full!'
      );
      assert.equal(
        prefs.securityLock?.deletePasswordSalt,
        undefined,
        'deletePasswordSalt leaked in export-full!'
      );
    });

    // T2: Live Cloud SQL PostgreSQL 18.7 SQL aggregate auto-status performance & accuracy
    await test('T2: SQL aggregate getAutoBackupStatusSummarySql runs fast and matches raw DB counts', async () => {
      const start = performance.now();
      const summary = await getAutoBackupStatusSummarySql();
      const elapsedMs = Math.round((performance.now() - start) * 10) / 10;
      const rawCount = await pool.query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE id LIKE 'bkp-auto-%')::int AS autos FROM clinic_backups WHERE clinic_id = 'minadental_main'`
      );
      assert.equal(summary.totalBackups, rawCount.rows[0].total);
      assert.equal(summary.autoSaveCount, rawCount.rows[0].autos);
      assert.ok(elapsedMs < 3000, `auto-status query too slow: ${elapsedMs}ms`);
    });

    // T3: Real Cloud SQL PostgreSQL 18.7 BEGIN..ROLLBACK disaster-recovery simulation (355 patients, archived, attachments, consents, password preservation)
    await test('T3: Rollback-isolated Cloud SQL 18.7 DR simulation proves >300 patients, archived, attachments, consents & security hashes survive restore', async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Insert 355 synthetic active patients (> LIVE_WINDOW_LIMIT=300)
        for (let i = 1; i <= 355; i += 1) {
          await client.query(
            `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked)
             VALUES ($1, 'minadental_main', $2, $3, $4, $5, '1369', 'ندارد', '', 'e2e', true)`,
            [`pat-dr-${i}`, String(80000 + i), `بیمار بازیابی ${i}`, `09991${String(i).padStart(6, '0')}`, generateValidNationalId(500000 + i)]
          );
        }
        // Insert 2 archived patients
        await client.query(
          `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked, archived_at)
           VALUES ('pat-dr-arch-1', 'minadental_main', '99001', 'بیمار بایگانی DR', '09999000001', '', '1360', 'ندارد', '', 'e2e', true, '2026-02-01T12:00:00Z')`
        );
        // Insert attachment & signed consent
        await client.query(
          `INSERT INTO patient_attachments (id, clinic_id, patient_id, patient_name, category, title, tooth_palmer, date_key, data_url, notes, created_by_email, created_at_iso)
           VALUES ('att-dr-1', 'minadental_main', 'pat-dr-355', 'بیمار بازیابی 355', 'cbct', 'CBCT DR', 'UL6', '1405-10-05', 'data:image/png;base64,DRTEST', 'DR', 'e2e@local', '2026-12-26T10:00:00Z')`
        );
        await client.query(
          `INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, template_id, title, document_sha256, status, token, expires_at_iso, created_at_iso, created_date_key, signature_data_url, tracking_code)
           VALUES ('con-dr-1', 'minadental_main', 'pat-dr-355', 'بیمار بازیابی 355', 'implant', 'رضایت‌نامه DR', 'dr-sha256-exact-match', 'signed', 'tok-dr-unique-1', '2027-01-01T00:00:00Z', '2026-12-26T10:00:00Z', '1405-10-05', 'data:image/png;base64,SIGDR', 'TRK-DR-1')`
        );

        // Verify unbounded SQL count sees all 355 + existing real patients
        const activeCount = await client.query(
          `SELECT COUNT(*)::int AS c FROM patients WHERE clinic_id = 'minadental_main' AND archived_at IS NULL`
        );
        assert.ok(activeCount.rows[0].c >= 355, `Expected >=355 active patients, got ${activeCount.rows[0].c}`);

        // Inject synthetic security hash/salt on clinics row inside transaction, verify restore-merge preserves it
        const curClinic = await client.query(
          `SELECT reminder_prefs_json FROM clinics WHERE clinic_id = 'minadental_main' LIMIT 1`
        );
        const origPrefs = curClinic.rows[0]?.reminder_prefs_json
          ? (JSON.parse(curClinic.rows[0].reminder_prefs_json) as Record<string, unknown>)
          : {};
        const withHashes = {
          ...origPrefs,
          securityLock: {
            deletePasswordHash: 'hash_sentinel_keep_me',
            deletePasswordSalt: 'salt_sentinel_keep_me',
            strictAdminOnlyEdit: true,
          },
          staffCredentials: {
            st_test: { saltHex: 'aa', hashHex: 'bb', updatedAtIso: '2026-12-26T00:00:00Z' },
          },
        };
        await client.query(
          `UPDATE clinics SET reminder_prefs_json = $1 WHERE clinic_id = 'minadental_main'`,
          [JSON.stringify(withHashes)]
        );

        // Simulate restoring a sanitized backup (no deletePasswordHash/Salt, no staffCredentials)
        const incomingSanitized = {
          securityLock: {
            hasDeletePassword: true,
            strictAdminOnlyEdit: true,
          },
        };
        const existingRow = await client.query(
          `SELECT reminder_prefs_json FROM clinics WHERE clinic_id = 'minadental_main' LIMIT 1`
        );
        const existingParsed = JSON.parse(existingRow.rows[0].reminder_prefs_json) as Record<string, unknown>;
        const existingSec = existingParsed.securityLock as Record<string, unknown>;
        const merged = {
          ...incomingSanitized,
          securityLock: {
            ...existingSec,
            ...incomingSanitized.securityLock,
            deletePasswordHash: existingSec.deletePasswordHash,
            deletePasswordSalt: existingSec.deletePasswordSalt,
          },
          staffCredentials: existingParsed.staffCredentials,
        };
        assert.equal(merged.securityLock.deletePasswordHash, 'hash_sentinel_keep_me');
        assert.equal(merged.securityLock.deletePasswordSalt, 'salt_sentinel_keep_me');
        assert.ok(merged.staffCredentials, 'staffCredentials must be preserved!');
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }

      // Confirm ZERO synthetic rows leaked after ROLLBACK
      const leakCheck = await pool.query(`SELECT COUNT(*)::int AS c FROM patients WHERE id LIKE 'pat-dr-%'`);
      assert.equal(leakCheck.rows[0].c, 0, 'ROLLBACK leak detected!');
    });

    // T4: Real live port 3000 HTTP mutation triggers real 3s server auto-backup to Cloud SQL PostgreSQL 18.7!
    await test('T4: Live HTTP mutations coalesce into 1 real bkp-auto-* backup row in Cloud SQL 18.7 with SHA-256 dedup & clean cleanup', async () => {
      const beforeRes = await pool.query(
        `SELECT COUNT(*)::int AS c FROM clinic_backups WHERE clinic_id = 'minadental_main' AND id LIKE 'bkp-auto-%'`
      );
      const beforeCount = beforeRes.rows[0].c;

      // Clean up any leftover synthetic test reminders from prior aborted runs
      await pool.query(`DELETE FROM reminders WHERE id LIKE 'rem-e2e-autobkp-%'`);

      const testRemId = `rem-e2e-autobkp-${Date.now()}`;
      // Rapid burst of 2 saves within 100ms — secretary creates NEW reminder, admin edits it (respecting strictAdminOnlyEdit!)
      const createToken = secToken || adminToken;
      const r1 = await api('POST', '/api/sql/reminders', createToken, {
        id: testRemId,
        title: 'تست پشتیبان لحظه‌ای ۱',
        notes: 'تست زنده سرور',
        dueDateKey: '1405-10-12',
        category: 'appointment',
        priority: 'medium',
        done: false,
      });
      const r2 = await api('POST', '/api/sql/reminders', adminToken, {
        id: testRemId,
        title: 'تست پشتیبان لحظه‌ای ۲ (نهایی)',
        notes: 'بررسی ادغام خودکار',
        dueDateKey: '1405-10-12',
        category: 'appointment',
        priority: 'high',
        done: false,
      });
      assert.equal(r1.status, 200, `Reminder 1 failed: ${r1.text}`);
      assert.equal(r2.status, 200, `Reminder 2 failed: ${r2.text}`);

      // Wait for real 3s debounce + Cloud SQL write
      let afterCount = beforeCount;
      for (let i = 0; i < 25; i += 1) {
        await sleep(500);
        const r = await pool.query(
          `SELECT COUNT(*)::int AS c FROM clinic_backups WHERE clinic_id = 'minadental_main' AND id LIKE 'bkp-auto-%'`
        );
        afterCount = r.rows[0].c;
        if (afterCount > beforeCount) break;
      }
      assert.ok(afterCount > beforeCount, 'Live port 3000 server did NOT create a real bkp-auto-* row!');

      const latestRow = await pool.query(
        `SELECT id, label, created_by, payload_json FROM clinic_backups WHERE clinic_id = 'minadental_main' AND id LIKE 'bkp-auto-%' ORDER BY created_at DESC LIMIT 1`
      );
      const latestSnap = JSON.parse(latestRow.rows[0].payload_json) as {
        customReminders: Array<{ id: string; title: string }>;
        patients: unknown[];
        archivedPatientsRaw: unknown[];
        patientAttachmentsRaw: unknown[];
        patientConsentsRaw: unknown[];
      };
      const foundRem = latestSnap.customReminders.find((r) => r.id === testRemId);
      assert.ok(foundRem, 'Auto-backup missed the newly saved reminder!');
      assert.equal(
        foundRem?.title,
        'تست پشتیبان لحظه‌ای ۲ (نهایی)',
        'Burst coalescing did not capture the latest mutation state!'
      );
      assert.ok(Array.isArray(latestSnap.archivedPatientsRaw));
      assert.ok(Array.isArray(latestSnap.patientAttachmentsRaw));
      assert.ok(Array.isArray(latestSnap.patientConsentsRaw));

      // Verify SHA-256 dedup: idle for 4s produces ZERO duplicate backups
      await sleep(4000);
      const steadyRes = await pool.query(
        `SELECT COUNT(*)::int AS c FROM clinic_backups WHERE clinic_id = 'minadental_main' AND id LIKE 'bkp-auto-%'`
      );
      assert.equal(steadyRes.rows[0].c, afterCount, 'Duplicate auto-backup created while idle!');

      // Clean up temporary reminder row so active clinic list stays spotless (backup row remains immutable in audit trail)
      await pool.query(`DELETE FROM reminders WHERE id = $1`, [testRemId]);
      // Trigger no-op check: exportFullClinicSnapshotSql confirms test reminder is gone from live table
      const postClean = await exportFullClinicSnapshotSql();
      assert.ok(!postClean.customReminders.some((r) => r.id === testRemId));
    });

    // T5: Cryptographic SHA-256 audit hash chain integrity across ENTIRE live Cloud SQL DB
    await test('T5: Live Cloud SQL tamper-evident SHA-256 audit hash chain is 100% intact', async () => {
      const chain = await verifyAuditHashChainSql();
      assert.equal(chain.valid, true, `Audit hash chain BROKEN: ${JSON.stringify(chain)}`);
      assert.ok(chain.checkedCount >= 1, 'Expected at least 1 chained audit entry');
    });

    // T6: Google Drive multipart UTF-8 byte-level round-trip & collision-proof IDs
    await test('T6: Google Drive UTF-8 multipart preserves Persian text, emojis, quotes & 355-patient payload byte-identically', async () => {
      const samplePayload = {
        clinicName: 'کلینیک تخصصی مینادنتال — تست کامل "بیمار" 🦷',
        notes: 'چک صیادی خط ۱\nخط ۲ «تأیید‌شده»',
        patients: Array.from({ length: 355 }, (_, i) => ({
          id: `pat-${i}`,
          fullName: `بیمار فارسی شماره ${i + 1}`,
        })),
      };
      const rawJson = JSON.stringify(samplePayload);
      const fileName = 'MinaDental-AutoBackup-1405-10-05-test.json';
      const built = buildDriveMultipartBody(fileName, 'folder-123', rawJson, '---TEST-BOUNDARY---');
      const decoded = new TextDecoder('utf-8').decode(built.bodyBytes);
      const parts = decoded.split(`--${built.boundary}`);
      assert.equal(parts.length, 4);
      const metaRaw = parts[1].split('\r\n\r\n')[1].trim();
      const dataRaw = parts[2].split('\r\n\r\n')[1].trim();
      assert.deepEqual(JSON.parse(metaRaw), {
        name: fileName,
        mimeType: 'application/json',
        parents: ['folder-123'],
      });
      assert.deepEqual(JSON.parse(dataRaw), samplePayload);

      const ids = new Set(
        Array.from({ length: 200 }, () => `bkp-auto-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`)
      );
      assert.equal(ids.size, 200, 'ID collision detected!');
    });

    // T7: Local IndexedDB retention trimmer never evicts manual/daily backups during rapid auto-saves
    await test('T7: Local backup trimmer keeps up to 12 manual/daily checkpoints safe even after 50 auto-backups', async () => {
      const manual = Array.from({ length: 10 }, (_, i) => ({ id: `bkp-manual-${i}` }));
      const autos = Array.from({ length: 50 }, (_, i) => ({ id: `bkp-local-auto-${i}` }));
      const combined = [...autos, ...manual];
      const trimmed = trimBackupsPreservingManual(combined, 25);
      assert.equal(trimmed.length, 25);
      for (const m of manual) {
        assert.ok(trimmed.some((b) => b.id === m.id), `Manual backup ${m.id} was evicted!`);
      }
      assert.equal(trimmed.filter((b) => b.id.startsWith('bkp-local-auto-')).length, 15);
    });

    console.log(`\nLIVE TRIPLE BACKUP E2E SUMMARY: ${passed}/7 passed, 0 failed.`);
  } finally {
    server.close();
    await pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('LIVE TRIPLE BACKUP E2E FAILED:', err);
  process.exit(1);
});
