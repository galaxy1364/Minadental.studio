import assert from 'node:assert/strict';
import path from 'node:path';
import {
  MIGRATIONS_DIR,
  UP_MIGRATIONS,
  DOWN_MIGRATIONS,
  applyAllDownMigrations,
  applyAllUpMigrations,
  dropDatabase,
  ensureLocalPostgresRunning,
  getSeed,
  recreateDatabase,
  runPsqlFile,
  runPsqlSql,
  writeArtifact,
} from './pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const dbName = `md_p3_db001_${seed}`;
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);

  const psqlChunks: string[] = [];
  const redProofLines: string[] = [];

  try {
    // RED PROOF: verify that before migrations run, querying patients fails with relation does not exist (42P01)
    const redAttempt = runPsqlSql(dbName, 'SELECT count(*) FROM patients;', true);
    assert.notEqual(redAttempt.status, 0, 'Red proof: unmigrated DB must reject SELECT FROM patients');
    assert.match(redAttempt.stderr, /relation "patients" does not exist/i);
    redProofLines.push('[RED_PROOF T-DB-001-A] Unmigrated empty DB rejected SELECT FROM patients as expected:');
    redProofLines.push(redAttempt.stderr.trim());

    // 1. Apply ALL migrations from zero
    const upLog1 = applyAllUpMigrations(dbName);
    psqlChunks.push('=== PHASE 1: APPLY ALL UP MIGRATIONS FROM ZERO ===\n' + upLog1);

    const verifyUp1 = runPsqlSql(
      dbName,
      `SELECT count(*) AS table_count FROM pg_tables WHERE schemaname = 'public';
SELECT version FROM schema_migrations ORDER BY version;
SELECT count(*) AS tables_without_rls
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);
SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype = 'x' ORDER BY conname;`
    );
    psqlChunks.push('=== VERIFY AFTER UP #1 ===\n' + verifyUp1.stdout);

    const tblCountRes = runPsqlSql(dbName, "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';");
    const tblCount = Number(tblCountRes.stdout.match(/\b(\d+)\b/)?.[1] || '0');
    assert.equal(tblCount, 23, `Expected 23 public tables after UP migrations, got ${tblCount}`);

    const noRlsRes = runPsqlSql(
      dbName,
      "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);"
    );
    const noRlsCount = Number(noRlsRes.stdout.match(/\b(\d+)\b/)?.[1] || '-1');
    assert.equal(noRlsCount, 0, `Expected 0 tables without forced RLS, got ${noRlsCount}`);

    const gistCountRes = runPsqlSql(
      dbName,
      "SELECT count(*) FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype = 'x';"
    );
    const gistCount = Number(gistCountRes.stdout.match(/\b(\d+)\b/)?.[1] || '0');
    assert.equal(gistCount, 3, `Expected 3 GiST EXCLUDE constraints, got ${gistCount}`);

    // RED PROOF 2: applying 0002 twice without rollback must fail cleanly on duplicate constraint (proving ON_ERROR_STOP catches broken migrations)
    const redDupMigration = runPsqlFile(dbName, path.join(MIGRATIONS_DIR, UP_MIGRATIONS[1]), true);
    assert.notEqual(redDupMigration.status, 0, 'Red proof: re-applying non-idempotent constraint DDL must fail cleanly');
    redProofLines.push('[RED_PROOF T-DB-001-B] Duplicate constraint DDL caught by psql ON_ERROR_STOP:');
    redProofLines.push(redDupMigration.stderr.trim());

    // 2. Full Rollback from 0004 down to 0001
    const downLog = applyAllDownMigrations(dbName);
    psqlChunks.push('=== PHASE 2: FULL ROLLBACK (DOWN MIGRATIONS) ===\n' + downLog);

    const verifyDown = runPsqlSql(
      dbName,
      `SELECT count(*) AS remaining_tables FROM pg_tables WHERE schemaname = 'public';
SELECT count(*) AS remaining_policies FROM pg_policies WHERE schemaname = 'public';
SELECT count(*) AS remaining_triggers FROM information_schema.triggers WHERE trigger_schema = 'public';
SELECT count(*) AS remaining_custom_functions FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND (p.proname LIKE 'fn_%' OR p.proname LIKE 'md_%');`
    );
    psqlChunks.push('=== VERIFY AFTER FULL ROLLBACK ===\n' + verifyDown.stdout);

    const remTables = Number(
      runPsqlSql(dbName, "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';").stdout.match(/\b(\d+)\b/)?.[1] || '-1'
    );
    const remPolicies = Number(
      runPsqlSql(dbName, "SELECT count(*) FROM pg_policies WHERE schemaname = 'public';").stdout.match(/\b(\d+)\b/)?.[1] || '-1'
    );
    const remTriggers = Number(
      runPsqlSql(dbName, "SELECT count(*) FROM information_schema.triggers WHERE trigger_schema = 'public';").stdout.match(
        /\b(\d+)\b/
      )?.[1] || '-1'
    );
    const remFns = Number(
      runPsqlSql(
        dbName,
        "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND (p.proname LIKE 'fn_%' OR p.proname LIKE 'md_%');"
      ).stdout.match(/\b(\d+)\b/)?.[1] || '-1'
    );

    assert.equal(remTables, 0, `Rollback left ${remTables} tables behind`);
    assert.equal(remPolicies, 0, `Rollback left ${remPolicies} RLS policies behind`);
    assert.equal(remTriggers, 0, `Rollback left ${remTriggers} triggers behind`);
    assert.equal(remFns, 0, `Rollback left ${remFns} custom functions behind`);

    // 3. Re-apply ALL UP migrations from clean rolled-back DB to prove repeatability
    const upLog2 = applyAllUpMigrations(dbName);
    psqlChunks.push('=== PHASE 3: RE-APPLY ALL UP MIGRATIONS AFTER FULL ROLLBACK ===\n' + upLog2);

    const tblCount2 = Number(
      runPsqlSql(dbName, "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';").stdout.match(/\b(\d+)\b/)?.[1] || '0'
    );
    assert.equal(tblCount2, 23, `Expected 23 tables after second UP pass, got ${tblCount2}`);

    const migVersions = runPsqlSql(
      dbName,
      "SET LOCAL ROLE md_role_admin; SELECT string_agg(version, ',' ORDER BY version) FROM schema_migrations;"
    );
    assert.match(migVersions.stdout, /0001,0002,0003,0004/);
    psqlChunks.push('=== VERIFY MIGRATION VERSIONS AS md_role_admin ===\n' + migVersions.stdout);

    writeArtifact('psql_output.txt', psqlChunks.join('\n\n') + '\n');
    writeArtifact('red_proof.log', redProofLines.join('\n') + '\n');

    console.log(
      `T-DB-001 PASS_CANDIDATE: ${UP_MIGRATIONS.length} UP migrations -> ${DOWN_MIGRATIONS.length} DOWN full rollback (0 leftover objects) -> clean re-apply (23 tables, 0 without RLS, 3 GiST EXCLUDE constraints, seed=${seed})`
    );
  } finally {
    dropDatabase(dbName);
  }
}

main().catch((err) => {
  console.error('T-DB-001 FAILED:', err);
  process.exit(1);
});
