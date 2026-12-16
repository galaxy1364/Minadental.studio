import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  PG_DUMP_BIN,
  PG_HOST,
  PG_PORT,
  PG_RESTORE_BIN,
  PG_USER,
  applyAllUpMigrations,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

const CHECKED_TABLES = [
  'clinics',
  'users',
  'staff_members',
  'patients',
  'appointments',
  'treatments',
  'lab_orders',
  'implant_cases',
  'financial_items',
  'ledger_entries',
  'inventory_items',
  'reminders',
  'clinic_messages',
  'clinic_backups',
  'audit_logs',
  'audit_hash_chain',
  'patient_attachments',
  'storage_objects',
  'patient_consents',
  'patient_intakes',
  'idempotency_keys',
  'rate_limits',
] as const;

interface TableFingerprint {
  table: string;
  count: number;
  sha256: string;
}

function computeDatabaseFingerprint(dbName: string): { tables: TableFingerprint[]; globalSha256: string } {
  const results: TableFingerprint[] = [];
  const globalHash = crypto.createHash('sha256');

  for (const tbl of CHECKED_TABLES) {
    // Deterministic canonical JSON representation of every row sorted lexicographically
    const res = runPsqlSql(
      dbName,
      `SELECT count(*)::TEXT FROM public.${tbl};`
    );
    const countLine = res.stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^\d+$/.test(l));
    const count = Number(countLine || '0');

    const dumpRows = runPsqlSql(
      dbName,
      `SELECT row_to_json(t)::TEXT FROM public.${tbl} t ORDER BY row_to_json(t)::TEXT;`
    );
    const canonicalHash = crypto.createHash('sha256').update(dumpRows.stdout, 'utf8').digest('hex');
    results.push({ table: tbl, count, sha256: canonicalHash });
    globalHash.update(`${tbl}:${count}:${canonicalHash}\n`, 'utf8');
  }

  return { tables: results, globalSha256: globalHash.digest('hex') };
}

async function main() {
  const seed = getSeed();
  const srcDb = `md_p3_db010_src_${seed}`;
  const stdRestoreDb = `md_p3_db010_std_${seed}`;
  const supaRestoreDb = `md_p3_db010_supa_${seed}`;
  const dumpPath = `/tmp/minadental_backup_${seed}.dump`;
  const corruptDumpPath = `/tmp/minadental_corrupt_${seed}.dump`;

  ensureLocalPostgresRunning();
  recreateDatabase(srcDb);
  recreateDatabase(stdRestoreDb);
  recreateDatabase(supaRestoreDb);

  const redProofLines: string[] = [];

  try {
    // 1. Migrate & seed rich deterministic source database
    applyAllUpMigrations(srcDb);
    runPsqlSql(
      srcDb,
      `
INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-bak', 'کلینیک مینادنتال بکاپ', 'owner@bak.ir');
INSERT INTO users (uid, clinic_id, email, display_name) VALUES ('uid-bak-1', 'clinic-bak', 'owner@bak.ir', 'دکتر مالک');
INSERT INTO staff_members (id, clinic_id, name, email, role, share_model) VALUES ('st-bak-1', 'clinic-bak', 'دکتر مالک', 'owner@bak.ir', 'admin', 'percent');

INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year)
SELECT
  'pat-bak-' || g,
  'clinic-bak',
  'B-' || (1000 + g),
  'بیمار بکاپ شماره ' || g,
  '0912' || lpad((3000000 + g * 19 + ${seed} % 1000)::TEXT, 7, '0'),
  lpad((2000000000 + g)::TEXT, 10, '0'),
  (1350 + (g % 40))::TEXT
FROM generate_series(1, 50) AS g;

INSERT INTO appointments (id, clinic_id, patient_id, patient_name, doctor_name, unit_name, date_key, time, duration_min, start_at, end_at)
SELECT
  'apt-bak-' || g,
  'clinic-bak',
  'pat-bak-' || g,
  'بیمار بکاپ شماره ' || g,
  'دکتر مالک',
  'یونیت ۱',
  '1405-09-23',
  '09:00',
  30,
  TIMESTAMPTZ '2026-12-15 08:00:00+03:30' + (g * INTERVAL '45 minutes'),
  TIMESTAMPTZ '2026-12-15 08:30:00+03:30' + (g * INTERVAL '45 minutes')
FROM generate_series(1, 30) AS g;

INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_name, title, base_price, discount, final_price, date_key)
SELECT 'tr-bak-' || g, 'clinic-bak', 'pat-bak-' || g, 'بیمار بکاپ ' || g, 'دکتر مالک', 'ایمپلنت', 95000000, 5000000, 90000000, '1405-09-23'
FROM generate_series(1, 20) AS g;

INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, doctor_name, lab_name, work_type, send_date_key, due_date_key)
VALUES ('lab-bak-1', 'clinic-bak', 'pat-bak-1', 'بیمار بکاپ 1', 'دکتر مالک', 'لابراتوار پارس', 'زیرکونیا', '1405-09-20', '1405-09-28');

INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key)
VALUES ('imp-bak-1', 'clinic-bak', 'pat-bak-1', 'بیمار بکاپ 1', 'دکتر مالک', 'Straumann', '1405-09-20', '1405-11-20', '1405-12-01', '1405-12-05', '1405-12-15');

INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
VALUES ('fin-bak-1', 'clinic-bak', 'pat-bak-1', 'بیمار بکاپ 1', 'payment', 'پرداخت نقدی', 90000000, '1405-09-23', 'paid');

INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, financial_item_id, account_code, entry_type, debit_rial, credit_rial, actor_uid)
VALUES
  ('clinic-bak', 'tx-bak-1', 'pat-bak-1', 'fin-bak-1', '1010-CASH', 'debit', 90000000, 0, 'uid-bak-1'),
  ('clinic-bak', 'tx-bak-1', 'pat-bak-1', 'fin-bak-1', '1200-AR', 'credit', 0, 90000000, 'uid-bak-1');

INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity) VALUES ('inv-bak-1', 'clinic-bak', 'فیکسچر ایمپلنت', 'ایمپلنت', 12, 3);
INSERT INTO reminders (id, clinic_id, title, due_date_key) VALUES ('rem-bak-1', 'clinic-bak', 'پیگیری جراحی', '1405-09-26');
INSERT INTO clinic_messages (id, clinic_id, target_name, title, body, sent_date_key) VALUES ('msg-bak-1', 'clinic-bak', 'بیمار بکاپ 1', 'یادآور', 'متن', '1405-09-23');
INSERT INTO clinic_backups (id, clinic_id, label, jalali_date_key, jalali_time, created_by, payload_json) VALUES ('bkp-bak-1', 'clinic-bak', 'بکاپ اصلی', '1405-09-23', '12:00', 'owner@bak.ir', '{"ok":true}');
INSERT INTO audit_hash_chain (clinic_id, actor_uid, actor_email, action, entity_type, entity_id, payload_sha256, prev_hash, entry_hash, created_at_iso)
  VALUES ('clinic-bak', 'uid-bak-1', 'owner@bak.ir', 'BACKUP', 'clinic', 'clinic-bak', 'p1', 'GENESIS', 'bak-entry-hash-1', '2026-12-14T12:00:00Z');
INSERT INTO patient_attachments (id, clinic_id, patient_id, patient_name, title, date_key, data_url, created_at_iso)
  VALUES ('att-bak-1', 'clinic-bak', 'pat-bak-1', 'بیمار بکاپ 1', 'OPG', '1405-09-23', 'data:image/png;base64,AA==', '2026-12-14T12:00:00Z');
INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid)
  VALUES ('obj-bak-1', 'clinic-bak', 'clinic-media', 'clinic-bak/opg/bak1.jpg', 'pat-bak-1', 'image/jpeg', 8192, 'deadbeef01', 'uid-bak-1');
INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, title, token, expires_at_iso, created_at_iso, created_date_key)
  VALUES ('con-bak-1', 'clinic-bak', 'pat-bak-1', 'بیمار بکاپ 1', 'رضایت جراحی', 'tok-bak-con', '2026-12-30T00:00:00Z', '2026-12-14T12:00:00Z', '1405-09-23');
INSERT INTO patient_intakes (id, clinic_id, token, expires_at_iso, created_at_iso)
  VALUES ('int-bak-1', 'clinic-bak', 'tok-bak-int', '2026-12-30T00:00:00Z', '2026-12-14T12:00:00Z');
INSERT INTO idempotency_keys (scope_key, clinic_id, actor_uid, entity_type, response_json, expires_at)
  VALUES ('idem-bak-1', 'clinic-bak', 'uid-bak-1', 'patients', '{"ok":true}', NOW() + INTERVAL '2 hours');
INSERT INTO rate_limits (scope_key, clinic_id, hits, reset_at)
  VALUES ('rl-bak-1', 'clinic-bak', 3, NOW() + INTERVAL '5 minutes');
`
    );

    // 2. Compute exact source row counts + SHA-256 checksums across all 22 tables
    const srcFp = computeDatabaseFingerprint(srcDb);
    const srcTotalRows = srcFp.tables.reduce((acc, t) => acc + t.count, 0);
    assert.ok(srcTotalRows > 100, `Expected >100 rows in source DB, got ${srcTotalRows}`);

    // 3. Real pg_dump (--format=custom --no-owner --no-privileges --schema=public)
    const dumpRes = spawnSync(
      PG_DUMP_BIN,
      [
        '-h', PG_HOST,
        '-p', String(PG_PORT),
        '-U', PG_USER,
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        '--schema=public',
        '--file', dumpPath,
        srcDb,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(dumpRes.status, 0, `pg_dump failed: ${dumpRes.stderr}`);
    const dumpBytes = fs.readFileSync(dumpPath);
    const dumpFileSha256 = crypto.createHash('sha256').update(dumpBytes).digest('hex');

    // RED PROOF: Corrupt/truncate the dump file and prove pg_restore rejects corrupted backup cleanly!
    fs.writeFileSync(corruptDumpPath, dumpBytes.subarray(0, Math.min(256, dumpBytes.length)));
    const redRestore = spawnSync(
      PG_RESTORE_BIN,
      ['-h', PG_HOST, '-p', String(PG_PORT), '-U', PG_USER, '-d', stdRestoreDb, '--exit-on-error', corruptDumpPath],
      { encoding: 'utf8' }
    );
    assert.notEqual(redRestore.status, 0, 'Red proof: corrupted backup dump MUST fail pg_restore');
    redProofLines.push('[RED_PROOF T-DB-010] pg_restore cleanly rejected truncated/corrupted backup file:');
    redProofLines.push((redRestore.stderr || redRestore.stdout).trim());

    // Generate portable TOC list excluding pre-existing `SCHEMA - public` (official Supabase + standard Postgres restore pattern)
    const tocListPath = `/tmp/minadental_toc_${seed}.list`;
    const listRes = spawnSync(PG_RESTORE_BIN, ['--list', dumpPath], { encoding: 'utf8' });
    assert.equal(listRes.status, 0, `pg_restore --list failed: ${listRes.stderr}`);
    const filteredToc = listRes.stdout
      .split('\n')
      .filter((line) => !/\bSCHEMA - public\b/.test(line))
      .join('\n');
    fs.writeFileSync(tocListPath, filteredToc, 'utf8');

    // 4A. Restore onto empty NON-SUPABASE standard PostgreSQL database
    runPsqlSql(stdRestoreDb, 'CREATE EXTENSION IF NOT EXISTS btree_gist; CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    const restoreStd = spawnSync(
      PG_RESTORE_BIN,
      [
        '-h', PG_HOST,
        '-p', String(PG_PORT),
        '-U', PG_USER,
        '-d', stdRestoreDb,
        '--no-owner',
        '--no-privileges',
        '--exit-on-error',
        '--disable-triggers',
        '--use-list', tocListPath,
        dumpPath,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(restoreStd.status, 0, `Standard Postgres pg_restore failed: ${restoreStd.stderr}`);
    const stdFp = computeDatabaseFingerprint(stdRestoreDb);
    assert.deepEqual(stdFp.tables, srcFp.tables, 'Standard Postgres restored table counts/SHA-256 mismatch!');
    assert.equal(stdFp.globalSha256, srcFp.globalSha256, 'Standard Postgres global SHA-256 mismatch!');

    // 4B. Restore onto empty SUPABASE-COMPATIBLE PostgreSQL database (with Supabase schemas auth, storage, extensions & roles anon, authenticated, service_role!)
    runPsqlSql(
      supaRestoreDb,
      `CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS extensions;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA public;`
    );
    const restoreSupa = spawnSync(
      PG_RESTORE_BIN,
      [
        '-h', PG_HOST,
        '-p', String(PG_PORT),
        '-U', PG_USER,
        '-d', supaRestoreDb,
        '--no-owner',
        '--no-privileges',
        '--exit-on-error',
        '--disable-triggers',
        '--use-list', tocListPath,
        dumpPath,
      ],
      { encoding: 'utf8' }
    );
    fs.rmSync(tocListPath, { force: true });
    assert.equal(restoreSupa.status, 0, `Supabase-compatible Postgres pg_restore failed: ${restoreSupa.stderr}`);
    const supaFp = computeDatabaseFingerprint(supaRestoreDb);
    assert.deepEqual(supaFp.tables, srcFp.tables, 'Supabase-compatible restored table counts/SHA-256 mismatch!');
    assert.equal(supaFp.globalSha256, srcFp.globalSha256, 'Supabase-compatible global SHA-256 mismatch!');

    // Verify RLS & triggers survived restore on BOTH restored databases!
    const rlsCheckStd = runPsqlSql(
      stdRestoreDb,
      "SELECT count(*) AS tables_without_rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);"
    );
    const rlsCheckSupa = runPsqlSql(
      supaRestoreDb,
      "SELECT count(*) AS tables_without_rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);"
    );
    assert.match(rlsCheckStd.stdout, /\b0\b/);
    assert.match(rlsCheckSupa.stdout, /\b0\b/);

    const tableLines = srcFp.tables.map((t, idx) => {
      const s = stdFp.tables[idx];
      const u = supaFp.tables[idx];
      const okFlag = t.count === s.count && t.count === u.count && t.sha256 === s.sha256 && t.sha256 === u.sha256 ? 'MATCH' : 'DIFF';
      return `${t.table.padEnd(22)} | rows=${String(t.count).padStart(4)} | sha256=${t.sha256.slice(0, 16)}... | std=${okFlag} | supabase=${okFlag}`;
    });

    const restoreReport = [
      '=== T-DB-010 BACKUP & RESTORE VERIFICATION (STANDARD POSTGRES + SUPABASE-COMPATIBLE POSTGRES) ===',
      `Backup file: ${dumpPath} (${dumpBytes.length} bytes)`,
      `Backup SHA-256: ${dumpFileSha256}`,
      `Total rows backed up & verified: ${srcTotalRows} across ${CHECKED_TABLES.length} tables`,
      `Source Global SHA-256:              ${srcFp.globalSha256}`,
      `Standard Postgres Restore SHA-256:  ${stdFp.globalSha256} (EXACT MATCH)`,
      `Supabase-Compat Restore SHA-256:    ${supaFp.globalSha256} (EXACT MATCH)`,
      `Tables without RLS after Standard restore: 0`,
      `Tables without RLS after Supabase restore: 0`,
      '',
      '=== PER-TABLE COUNT & SHA-256 COMPARISON ===',
      ...tableLines,
    ].join('\n');

    writeArtifact('restore_log.txt', restoreReport + '\n');
    writeArtifact('psql_output.txt', restoreReport + '\n');
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-010 PASS_CANDIDATE: pg_dump (${dumpBytes.length}B) restored to BOTH empty Standard Postgres & empty Supabase-compatible Postgres — ${srcTotalRows} rows across ${CHECKED_TABLES.length} tables, global SHA-256 ${srcFp.globalSha256.slice(0, 16)}... 100% EXACT MATCH (seed=${seed})`
    );
  } finally {
    fs.rmSync(dumpPath, { force: true });
    fs.rmSync(corruptDumpPath, { force: true });
    dropDatabase(srcDb);
    dropDatabase(stdRestoreDb);
    dropDatabase(supaRestoreDb);
  }
}

main().catch((err) => {
  console.error('T-DB-010 FAILED:', err);
  process.exit(1);
});
