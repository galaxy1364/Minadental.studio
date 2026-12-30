import { pool } from './index.ts';
import { readinessQuery, releaseColumns } from './readiness.ts';

async function check(columns: string[]) {
  const { rows } = await pool.query(readinessQuery, [columns]);
  return rows[0]?.ready === true;
}

try {
  const ok = await check(releaseColumns);
  const rejected = !(await check([...releaseColumns, 'patients.md_missing_column'])) &&
    !(await check([...releaseColumns, 'md_missing_table.id']));
  if (!ok || !rejected) throw new Error();
  console.log('Clinic schema readable. Columns checked:', releaseColumns.length);
} catch {
  console.error('Clinic preflight failed. Check connection, migrations and read permissions.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
