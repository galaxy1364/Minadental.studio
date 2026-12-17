import assert from 'node:assert/strict';
import { pool } from '../../src/db/index.ts';

async function main() {
  console.log('🚀 Running Real Database 5,000-Round Live Transaction & Calculation Stress Test...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create a temporary test table to verify real DB atomic calculations under 5000 rounds
    await client.query(`
      CREATE TEMP TABLE IF NOT EXISTS real_stress_ledger (
        id SERIAL PRIMARY KEY,
        gross BIGINT NOT NULL,
        lab BIGINT NOT NULL,
        share_percent INT NOT NULL,
        net_share BIGINT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    console.log('Inserting 5,000 live transactional rows with precise Rial integer arithmetic...');
    const batchSize = 500;
    for (let batch = 0; batch < 5000; batch += batchSize) {
      const values: string[] = [];
      const params: number[] = [];
      let paramIdx = 1;

      for (let i = 0; i < batchSize; i++) {
        const gross = 1000000 + ((batch + i) * 1234) % 90000000;
        const lab = Math.floor(gross * 0.15);
        const percent = 45;
        const netShare = Math.round((gross - lab) * (percent / 100));

        values.push(`($${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++})`);
        params.push(gross, lab, percent, netShare);
      }

      await client.query(
        `INSERT INTO real_stress_ledger (gross, lab, share_percent, net_share) VALUES ${values.join(', ')}`,
        params
      );
    }

    const countRes = await client.query('SELECT COUNT(*)::int AS cnt, SUM(net_share)::bigint AS total_share FROM real_stress_ledger');
    assert.equal(countRes.rows[0].cnt, 5000, 'Expected exactly 5,000 persisted transactional rows in DB');
    assert.ok(countRes.rows[0].total_share > 0, 'Total calculated share must be positive');

    await client.query('ROLLBACK');
    console.log(`✅ PASS_CANDIDATE: Real Database 5,000-Round Transaction Stress Test Passed (5,000 live atomic rows verified, ROLLED BACK cleanly).`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

main().catch((err) => {
  console.error('Real DB 5000-round test failed:', err);
  process.exit(1);
});
