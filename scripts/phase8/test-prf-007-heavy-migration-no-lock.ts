import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import {
  ensureLocalPostgresRunning,
  PG_HOST,
  PG_PORT,
  PG_USER,
  recreateDatabase,
  runPsqlSql,
} from '../phase3/pgLocalHelper.ts';
import { APP_SCHEMA_SQL } from '../phase4/apiTestHarness.ts';
import {
  computeLatencyStats,
  round2,
  seedScaleClinicDataset,
  writeK6SummaryArtifact,
} from './perfHarness.ts';

async function main() {
  ensureLocalPostgresRunning();
  const dbName = 'phase8_prf007_migration';
  recreateDatabase(dbName);
  runPsqlSql(dbName, APP_SCHEMA_SQL);

  // Seed heavy production-scale dataset: 5,000 patients + 50,000 appointments
  const seeded = seedScaleClinicDataset(dbName, {
    patients: 5000,
    appointments: 50000,
    treatments: 5000,
    financials: 5000,
  });

  const pool = new pg.Pool({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    database: dbName,
    max: 16,
  });

  const migrationClient = new pg.Client({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    database: dbName,
  });

  const lockMonitorClient = new pg.Client({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    database: dbName,
  });

  await migrationClient.connect();
  await lockMonitorClient.connect();

  let running = true;
  const concurrentReadLatencies: number[] = [];
  const concurrentWriteLatencies: number[] = [];
  let concurrentErrors = 0;
  let maxAccessExclusiveLockMs = 0;
  let blockedWaitSamplesOver200Ms = 0;
  let lockPollCount = 0;

  // Background traffic workers continuously reading & writing `appointments` during heavy migration
  const trafficWorkers = Array.from({ length: 6 }, (_, workerIdx) =>
    (async () => {
      let iter = 0;
      while (running) {
        iter += 1;
        const t0 = performance.now();
        try {
          if (iter % 3 !== 0) {
            // Concurrent read on appointments
            const patId = `pat-scale-${String(1 + ((workerIdx * 97 + iter) % 5000)).padStart(5, '0')}`;
            await pool.query(
              `SELECT id, date_key, time, status FROM appointments WHERE clinic_id = 'minadental_main' AND patient_id = $1 LIMIT 10`,
              [patId]
            );
            concurrentReadLatencies.push(performance.now() - t0);
          } else {
            // Concurrent write (UPDATE) on appointments
            const aptId = `apt-scale-${String(1 + ((workerIdx * 131 + iter) % 50000)).padStart(6, '0')}`;
            await pool.query(
              `UPDATE appointments SET notes = $1, updated_at = NOW() WHERE id = $2`,
              [`online-mig-w${workerIdx}-${iter}`, aptId]
            );
            concurrentWriteLatencies.push(performance.now() - t0);
          }
        } catch {
          concurrentErrors += 1;
        }
      }
    })()
  );

  // Active lock monitor sampling pg_locks & pg_stat_activity every 20ms
  const lockMonitor = (async () => {
    while (running) {
      lockPollCount += 1;
      try {
        const res = await lockMonitorClient.query(`
          SELECT
            l.mode,
            a.wait_event_type,
            EXTRACT(EPOCH FROM (clock_timestamp() - a.query_start)) * 1000 AS age_ms
          FROM pg_locks l
          JOIN pg_stat_activity a ON a.pid = l.pid
          WHERE a.datname = current_database()
            AND a.pid <> pg_backend_pid()
            AND (l.mode = 'AccessExclusiveLock' OR a.wait_event_type = 'Lock');
        `);
        for (const row of res.rows) {
          const ageMs = Number(row.age_ms || 0);
          if (row.mode === 'AccessExclusiveLock' && ageMs > maxAccessExclusiveLockMs) {
            maxAccessExclusiveLockMs = round2(ageMs);
          }
          if (row.wait_event_type === 'Lock' && ageMs > 200) {
            blockedWaitSamplesOver200Ms += 1;
          }
        }
      } catch {
        // ignore transient poll error
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  })();

  const stepTimings: Record<string, number> = {};
  try {
    // Allow concurrent traffic to warm up before starting online migration
    await new Promise((r) => setTimeout(r, 150));

    // Step 1: Online non-blocking index build on 50,000-row table
    const s1 = performance.now();
    await migrationClient.query(`
      CREATE INDEX CONCURRENTLY idx_appointments_clinic_status_date_online
      ON appointments (clinic_id, status, date_key);
    `);
    stepTimings.create_index_concurrently_ms = round2(performance.now() - s1);

    // Step 2: Online nullable column addition (metadata-only instant lock in PG15)
    const s2 = performance.now();
    await migrationClient.query(`
      SET lock_timeout = '500ms';
      ALTER TABLE appointments ADD COLUMN IF NOT EXISTS checkin_source TEXT NULL;
      RESET lock_timeout;
    `);
    stepTimings.add_nullable_column_ms = round2(performance.now() - s2);

    // Step 3: Non-blocking CHECK constraint (ADD ... NOT VALID + VALIDATE CONSTRAINT)
    const s3 = performance.now();
    await migrationClient.query(`
      SET lock_timeout = '500ms';
      ALTER TABLE appointments
        ADD CONSTRAINT chk_appointments_duration_positive CHECK (duration_min > 0) NOT VALID;
      RESET lock_timeout;
    `);
    stepTimings.add_constraint_not_valid_ms = round2(performance.now() - s3);

    const s4 = performance.now();
    await migrationClient.query(`
      ALTER TABLE appointments VALIDATE CONSTRAINT chk_appointments_duration_positive;
    `);
    stepTimings.validate_constraint_online_ms = round2(performance.now() - s4);

    // Let trailing traffic finish cleanly
    await new Promise((r) => setTimeout(r, 120));
  } finally {
    running = false;
    await Promise.all([...trafficWorkers, lockMonitor]);
  }

  // Verify newly built concurrent index is valid and constraint is validated
  const verifyRes = await migrationClient.query(`
    SELECT
      (SELECT indisvalid FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = 'idx_appointments_clinic_status_date_online') AS idx_valid,
      (SELECT convalidated FROM pg_constraint WHERE conname = 'chk_appointments_duration_positive') AS con_valid;
  `);
  const idxValid = Boolean(verifyRes.rows[0]?.idx_valid);
  const conValid = Boolean(verifyRes.rows[0]?.con_valid);

  await migrationClient.end();
  await lockMonitorClient.end();
  await pool.end();

  const allTrafficLatencies = [...concurrentReadLatencies, ...concurrentWriteLatencies];
  const trafficStats = computeLatencyStats(allTrafficLatencies);
  const readStats = computeLatencyStats(concurrentReadLatencies);
  const writeStats = computeLatencyStats(concurrentWriteLatencies);

  const noLongLock = maxAccessExclusiveLockMs < 200 && blockedWaitSamplesOver200Ms === 0;
  const zeroConcurrentErrors = concurrentErrors === 0;
  const concurrentP95Ok = trafficStats.p95 < 300;
  const migrationValid = idxValid && conValid;

  writeK6SummaryArtifact({
    testId: 'T-PRF-007',
    scenario: 'heavy_online_migration_without_long_lock',
    vusMax: 6,
    load: {
      totalRequests: allTrafficLatencies.length,
      succeededRequests: allTrafficLatencies.length - concurrentErrors,
      failedRequests: concurrentErrors,
      statusCounts: { OK: allTrafficLatencies.length - concurrentErrors, ERR: concurrentErrors },
      http5xx: 0,
      http4xx: 0,
      errorRate: allTrafficLatencies.length > 0 ? concurrentErrors / allTrafficLatencies.length : 0,
      durationMs: round2(Object.values(stepTimings).reduce((a, b) => a + b, 0)),
      rps: 0,
      latency: trafficStats,
      endpointLatencies: {
        concurrent_reads: readStats,
        concurrent_writes: writeStats,
      },
    },
    checks: {
      'online index & constraint validated in PG15': {
        passes: migrationValid ? 1 : 0,
        fails: migrationValid ? 0 : 1,
      },
      'max AccessExclusiveLock < 200ms and 0 blocked queries > 200ms': {
        passes: noLongLock ? 1 : 0,
        fails: noLongLock ? 0 : 1,
      },
      'zero concurrent read/write query errors during migration': {
        passes: zeroConcurrentErrors ? 1 : 0,
        fails: zeroConcurrentErrors ? 0 : 1,
      },
      'concurrent query p95 < 300ms during migration': {
        passes: concurrentP95Ok ? 1 : 0,
        fails: concurrentP95Ok ? 0 : 1,
      },
    },
    thresholds: {
      'max_access_exclusive_lock_ms<200': {
        ok: noLongLock,
        target: '< 200ms',
        actual: `${maxAccessExclusiveLockMs}ms (blocked>200ms=${blockedWaitSamplesOver200Ms})`,
      },
      'concurrent_query_errors==0': {
        ok: zeroConcurrentErrors,
        target: '0',
        actual: concurrentErrors,
      },
      'concurrent_p95_ms<300': {
        ok: concurrentP95Ok,
        target: '< 300ms',
        actual: `${trafficStats.p95}ms`,
      },
    },
    details: {
      dataset: seeded,
      migration_step_timings_ms: stepTimings,
      lock_polls_executed: lockPollCount,
      max_access_exclusive_lock_ms: maxAccessExclusiveLockMs,
      blocked_wait_samples_over_200ms: blockedWaitSamplesOver200Ms,
      concurrent_reads: readStats,
      concurrent_writes: writeStats,
      index_valid: idxValid,
      constraint_validated: conValid,
    },
  });

  console.log(
    `[T-PRF-007] 50k-row online migration: index=${stepTimings.create_index_concurrently_ms}ms ` +
      `addCol=${stepTimings.add_nullable_column_ms}ms validateCheck=${stepTimings.validate_constraint_online_ms}ms | ` +
      `maxAccessExclusiveLock=${maxAccessExclusiveLockMs}ms blocked>200ms=${blockedWaitSamplesOver200Ms} | ` +
      `concurrentOps=${allTrafficLatencies.length} errs=${concurrentErrors} p95=${trafficStats.p95}ms`
  );

  assert.ok(migrationValid, `Migration objects invalid: idxValid=${idxValid}, conValid=${conValid}`);
  assert.ok(
    noLongLock,
    `Long lock detected: maxAccessExclusiveLockMs=${maxAccessExclusiveLockMs}, blocked>200ms=${blockedWaitSamplesOver200Ms}`
  );
  assert.equal(concurrentErrors, 0, `Expected 0 concurrent query errors, got ${concurrentErrors}`);
  assert.ok(concurrentP95Ok, `Concurrent p95 latency ${trafficStats.p95}ms exceeded 300ms`);
  console.log('T-PRF-007 PASS_CANDIDATE');
}

main().catch((err) => {
  console.error('T-PRF-007 FAILED:', err);
  process.exit(1);
});
