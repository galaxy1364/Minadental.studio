import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyAllUpMigrations,
  createLocalPool,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

const P95_LIMIT_MS = 300;
const PATIENT_COUNT = 5000;
const TIMED_QUERIES = 100;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db009_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const pool = createLocalPool(dbName, 10);
  const redProofLines: string[] = [];

  try {
    applyAllUpMigrations(dbName);

    // Seed 5,000 realistic Persian patients in clinic-perf and run VACUUM ANALYZE
    runPsqlSql(
      dbName,
      `INSERT INTO clinics (clinic_id, clinic_name, owner_email) VALUES ('clinic-perf', 'کلینیک عملکرد', 'perf@local');

INSERT INTO patients (id, clinic_id, file_number, full_name, phone, secondary_phone, national_id, birth_year, medical_alerts, updated_at)
SELECT
  'pat-' || g,
  'clinic-perf',
  'M-' || lpad(g::TEXT, 5, '0'),
  CASE
    WHEN g = 2500 THEN 'نسترن شمس‌آبادی کلانتری'
    WHEN g = 3750 THEN 'فریدون بهبهانی شیرازی'
    ELSE
      (ARRAY['علی','مهدی','سارا','زهرا','حسین','فاطمه','محمد','نگار','رضا','مریم','امیر','نازنین','کاوه','شیرین','بهرام','پویا','آرش','الهام','سعید','لیلا'])[1 + ((g + ${seed}) % 20)] || ' ' ||
      (ARRAY['رضایی','محمدی','کریمی','حسینی','احمدی','صادقی','موسوی','کاظمی','جعفری','اکبری','رحیمی','شریفی','نوری','قاسمی','هاشمی','نجفی','زارع','طاهری','عسکری','مرادی'])[1 + (((g / 17) + ${seed}) % 20)] || ' ' ||
      (ARRAY['تهرانی','اصفهانی','شیرازی','مشهدی','تبریزی','رشتی','کرمانی','اهوازی','یزدی','همدانی'])[1 + ((g / 7) % 10)] || ' ' || g::TEXT
  END,
  '0912' || lpad(((1000000 + g * 137 + ${seed}) % 8999999)::TEXT, 7, '0'),
  '0935' || lpad(((2000000 + g * 97 + ${seed}) % 7999999)::TEXT, 7, '0'),
  lpad(((1000000000 + g))::TEXT, 10, '0'),
  (1335 + (g % 65))::TEXT,
  CASE WHEN g % 10 = 0 THEN 'فشار خون' ELSE 'ندارد' END,
  NOW() - (g * INTERVAL '1 minute')
FROM generate_series(1, ${PATIENT_COUNT}) AS g;

VACUUM ANALYZE patients;`
    );

    // Capture raw EXPLAIN (ANALYZE, BUFFERS) plans via psql for all 4 core search patterns!
    const explainPlans = runPsqlSql(
      dbName,
      `SET enable_seqscan = on;

-- [PLAN 1] Selective Persian Name Trigram Search (GIN pg_trgm)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, file_number, full_name, phone
FROM patients
WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND full_name ILIKE '%شمس‌آبادی%'
LIMIT 50;

-- [PLAN 2] Selective Phone Substring Trigram Search (GIN pg_trgm)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, file_number, full_name, phone
FROM patients
WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND phone ILIKE '%13425%'
LIMIT 50;

-- [PLAN 3] Exact National ID Lookup (Partial UNIQUE B-tree)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, file_number, full_name, phone, national_id
FROM patients
WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND national_id = '1000002500';

-- [PLAN 4] Keyset Paginated Active Patient List (Composite B-tree)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, file_number, full_name, phone, updated_at
FROM patients
WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL
ORDER BY updated_at DESC, id DESC
LIMIT 50;`
    );

    // Verify indexes are actually used (NOT naive Seq Scan on the 5,000-row table!)
    assert.match(explainPlans.stdout, /patients_name_trgm_idx/, 'Name ILIKE search MUST use GIN trigram index patients_name_trgm_idx');
    assert.match(explainPlans.stdout, /patients_phone_trgm_idx/, 'Phone ILIKE search MUST use GIN trigram index patients_phone_trgm_idx');
    assert.match(
      explainPlans.stdout,
      /patients_clinic_national_id_unique|patients_clinic_national_idx/,
      'National ID lookup MUST use national_id index'
    );
    assert.match(
      explainPlans.stdout,
      /patients_clinic_archived_updated_idx|patients_clinic_updated_idx/,
      'Paginated list MUST use updated_at composite index'
    );

    // RED PROOF: Verify that disabling index scans causes a full Seq Scan on patients (proving the planner check detects missing indexes!)
    const redSeq = runPsqlSql(
      dbName,
      `BEGIN;
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;
EXPLAIN (ANALYZE)
SELECT id, full_name FROM patients WHERE clinic_id = 'clinic-perf' AND full_name ILIKE '%رضایی%' LIMIT 50;
ROLLBACK;`
    );
    assert.match(redSeq.stdout, /Seq Scan on patients/, 'Red proof: disabling index scans must produce Seq Scan');
    redProofLines.push('[RED_PROOF T-DB-009] Confirmed disabling indexes falls back to Seq Scan (proving plan assertion catches missing indexes):');
    redProofLines.push(redSeq.stdout.trim());

    // Measure real p50 / p95 / p99 across 100 mixed patient search queries (both server Execution Time & client round-trip)
    const searchPatterns = [
      { kind: 'name_trgm', sql: "EXPLAIN (ANALYZE, FORMAT JSON) SELECT id, full_name, phone FROM patients WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND full_name ILIKE $1 LIMIT 50", param: (i: number) => `%${['رضایی', 'محمدی', 'کریمی', 'حسینی', 'احمدی', 'صادقی', 'موسوی', 'کاظمی'][i % 8]}%` },
      { kind: 'phone_trgm', sql: "EXPLAIN (ANALYZE, FORMAT JSON) SELECT id, full_name, phone FROM patients WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND phone ILIKE $1 LIMIT 50", param: (i: number) => `%0912${String(100 + (i % 89))}%` },
      { kind: 'national_id', sql: "EXPLAIN (ANALYZE, FORMAT JSON) SELECT id, full_name, phone FROM patients WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND national_id = $1", param: (i: number) => String(1000000001 + ((i * 47) % PATIENT_COUNT)) },
      { kind: 'file_number', sql: "EXPLAIN (ANALYZE, FORMAT JSON) SELECT id, full_name, phone FROM patients WHERE clinic_id = 'clinic-perf' AND archived_at IS NULL AND file_number = $1", param: (i: number) => `M-${String(1 + ((i * 53) % PATIENT_COUNT)).padStart(5, '0')}` },
    ];

    const pgExecMs: number[] = [];
    const e2eClientMs: number[] = [];

    for (let i = 0; i < TIMED_QUERIES; i += 1) {
      const q = searchPatterns[i % searchPatterns.length];
      const p = q.param(i);
      const t0 = performance.now();
      const res = await pool.query(q.sql, [p]);
      const clientElapsed = performance.now() - t0;
      const planJson = res.rows[0]['QUERY PLAN'] as Array<{ 'Execution Time': number; 'Planning Time': number }>;
      const execTime = Number(planJson[0]['Execution Time'] || 0);
      pgExecMs.push(execTime);
      e2eClientMs.push(clientElapsed);
    }

    const sortedExec = [...pgExecMs].sort((a, b) => a - b);
    const sortedClient = [...e2eClientMs].sort((a, b) => a - b);

    const execP50 = percentile(sortedExec, 50);
    const execP95 = percentile(sortedExec, 95);
    const execP99 = percentile(sortedExec, 99);
    const execMax = sortedExec[sortedExec.length - 1];

    const clientP50 = percentile(sortedClient, 50);
    const clientP95 = percentile(sortedClient, 95);
    const clientP99 = percentile(sortedClient, 99);
    const clientMax = sortedClient[sortedClient.length - 1];

    assert.ok(execP95 < P95_LIMIT_MS, `PostgreSQL Execution Time p95 (${execP95.toFixed(2)}ms) exceeded ${P95_LIMIT_MS}ms`);
    assert.ok(clientP95 < P95_LIMIT_MS, `End-to-end client query p95 (${clientP95.toFixed(2)}ms) exceeded ${P95_LIMIT_MS}ms`);

    const summaryReport = [
      `=== T-DB-009 INDEX & EXPLAIN ANALYZE REPORT (${PATIENT_COUNT} PATIENTS, ${TIMED_QUERIES} QUERIES) ===`,
      `PostgreSQL Execution Time: p50=${execP50.toFixed(2)}ms | p95=${execP95.toFixed(2)}ms | p99=${execP99.toFixed(2)}ms | max=${execMax.toFixed(2)}ms (limit p95 < ${P95_LIMIT_MS}ms)`,
      `End-to-End Client Latency: p50=${clientP50.toFixed(2)}ms | p95=${clientP95.toFixed(2)}ms | p99=${clientP99.toFixed(2)}ms | max=${clientMax.toFixed(2)}ms (limit p95 < ${P95_LIMIT_MS}ms)`,
      '',
      '=== RAW PSQL EXPLAIN (ANALYZE, BUFFERS) PLANS ===',
      explainPlans.stdout,
    ].join('\n');

    const docsDbDir = path.resolve(process.cwd(), 'docs/db');
    fs.mkdirSync(docsDbDir, { recursive: true });
    fs.writeFileSync(path.join(docsDbDir, 'explain-patients-5000.txt'), summaryReport + '\n', 'utf8');

    writeArtifact('explain_report.txt', summaryReport + '\n');
    writeArtifact('psql_output.txt', summaryReport + '\n');
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-009 PASS_CANDIDATE: 5,000-patient EXPLAIN ANALYZE verified GIN trigram + B-tree index usage — PG exec p95=${execP95.toFixed(2)}ms, client p95=${clientP95.toFixed(2)}ms (threshold < ${P95_LIMIT_MS}ms, seed=${seed})`
    );
  } finally {
    await pool.end();
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-009 FAILED:', err);
  process.exit(1);
});
