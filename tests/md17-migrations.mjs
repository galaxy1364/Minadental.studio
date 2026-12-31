// Run only on an empty, disposable local database created for clinical-api.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pool } from '../src/db/index.ts';
import { mappedColumns, readinessQuery, releaseColumns } from '../src/db/readiness.ts';
const env = process.env;
assert.equal(env.MD_DISPOSABLE_QA, 'yes');
assert.equal(env.SQL_HOST, '127.0.0.1');
assert.equal(env.SQL_DB_NAME, 'md_qa_api');
assert.equal(env.SQL_PASSWORD, 'qa_only');
assert.equal(env.SQL_PORT, env.MD_LOCAL_PG === 'temporary' ? '55447' : '5432');
assert.ok(!env.DATABASE_URL);
const files = [
  "src/db/migrations/014_revoked_staff_sessions.sql",
  "src/db/migrations/015_financial_operation_receipts.sql",
  "src/db/migrations/016_financial_operation_cancellations.sql",
  "src/db/migrations/017_financial_operation_kind.sql",
  "src/db/migrations/018_financial_installment_settlements.sql",
  "src/db/migrations/019_settlement_operation_identity.sql"
];
const conn = await pool.connect();
try {
  const {rows:[info]} = await conn.query(`select current_database() as db,
    inet_client_addr()::text as client,
    exists(select from clinics) or exists(select from patients) or exists(select from staff_members) as populated`);
  assert.equal(info.db,'md_qa_api');
  assert.ok(info.client);
  assert.equal(info.populated,false);
  const ready = async columns => (await conn.query(readinessQuery,[columns])).rows[0].ready;
  assert.equal(await ready(mappedColumns), true);
  assert.equal(await ready(releaseColumns), false, 'Requires a fresh Drizzle-only test database');
  for (const file of files) await conn.query(readFileSync(file,'utf8'));
  assert.equal(await ready(releaseColumns), true);
  assert.equal(await ready([...releaseColumns,'patients.md_missing_column']), false);
  assert.equal(await ready([...releaseColumns,'md_missing_table.id']), false);
  console.log('MD17 release schema verified', releaseColumns.length, 'column checks');
} finally {
  conn.release(true);
  await pool.end();
}

