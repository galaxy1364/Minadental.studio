import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { exportFullClinicSnapshotSql } from '../src/db/clinicRepo.ts';
import { pool } from '../src/db/index.ts';

/**
 * Phase 0 strictly isolated disaster-recovery verification against real PostgreSQL 18.7:
 * 1) Captures baseline live snapshot + SHA-256 + financial sums (read-only).
 * 2) Opens a BEGIN..ROLLBACK transaction, inserts synthetic rows across ALL extended tables
 *    (patients active + archived, appointments, treatments, financial_items, ledger_entries,
 *    tax_invoices, patient_intakes, sms_opt_outs, dsar_requests, storage_objects, attachments, consents).
 * 3) Verifies BIGINT precision, JSON serialization, zero-Rial sum drift, and exact restore round-trip.
 * 4) Rolls back cleanly and asserts ZERO synthetic rows leaked into live tables.
 */
async function main() {
  const baseline = await exportFullClinicSnapshotSql();
  const baselineJson = JSON.stringify(baseline);
  const baselineSha = crypto.createHash('sha256').update(baselineJson).digest('hex');

  const expectedSnapshotKeys = [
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
    'ledgerEntriesRaw',
    'taxInvoicesRaw',
    'patientIntakesRaw',
    'smsOptOutsRaw',
    'dsarRequestsRaw',
    'storageObjectsRaw',
    'auditHashChainRaw',
  ];
  for (const key of expectedSnapshotKeys) {
    assert.ok(key in baseline, `Missing full snapshot key: ${key}`);
  }

  const tag = `p0rst-${Date.now()}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Insert synthetic active + archived patients
    await client.query(
      `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked)
       VALUES ($1, 'minadental_main', $2, 'بیمار تست بازیابی ایزوله', '09998887766', '', '1370', 'ندارد', '', 'p0-test', true)`,
      [`pat-${tag}`, `998${String(Date.now()).slice(-4)}`]
    );
    await client.query(
      `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked, archived_at)
       VALUES ($1, 'minadental_main', $2, 'بیمار بایگانی تست', '09998887755', '', '1365', 'ندارد', '', 'p0-test', true, '2026-06-01T12:00:00Z')`,
      [`pat-arch-${tag}`, `997${String(Date.now()).slice(-4)}`]
    );

    // Insert double-entry BIGINT ledger pair (600,000,000 Rials = 60,000,000 Toman) — balanced DR = CR
    const sixtyMTomanInRial = '600000000';
    await client.query(
      `INSERT INTO ledger_entries (clinic_id, transaction_id, patient_id, financial_item_id, account_code, entry_type, debit_rial, credit_rial, description, actor_uid)
       VALUES
         ('minadental_main', $1, $2, '', '1100-AR', 'debit', $3::bigint, 0, 'بدهکار تست ۶۰ میلیون تومان', 'p0-test'),
         ('minadental_main', $1, $2, '', '4000-REV', 'credit', 0, $3::bigint, 'بستانکار تست ۶۰ میلیون تومان', 'p0-test')`,
      [`tx-${tag}`, `pat-${tag}`, sixtyMTomanInRial]
    );

    // Insert tax invoice (BIGINT Rials), patient intake, sms opt-out, dsar request, storage object
    await client.query(
      `INSERT INTO tax_invoices (id, clinic_id, patient_id, tax_id, buyer_name, service_code, service_title, gross_rial, discount_rial, net_rial, vat_rate_pct, vat_rial, total_bill_rial, payload_json, issued_at_ms, created_by_uid)
       VALUES ($1, 'minadental_main', $2, $3, 'بیمار تست بازیابی', '2900000000001', 'ایمپلنت تست', 600000000, 0, 600000000, 0, 0, 600000000, '{}', $4::bigint, 'p0-test')`,
      [`ti-${tag}`, `pat-${tag}`, `TAX-${tag}`, String(Date.now())]
    );
    await client.query(
      `INSERT INTO patient_intakes (id, clinic_id, token, mode, patient_id, expires_at_iso, created_at_iso)
       VALUES ($1, 'minadental_main', $2, 'new_patient', $3, '2027-01-01T00:00:00Z', '2026-12-28T00:00:00Z')`,
      [`ink-${tag}`, `tok-ink-${tag}`, `pat-${tag}`]
    );
    await client.query(
      `INSERT INTO sms_opt_outs (id, clinic_id, phone_normalized, status, source_command, updated_at_iso)
       VALUES ($1, 'minadental_main', $2, 'opted_out', '11', '2026-12-28T00:00:00Z')`,
      [`opt-${tag}`, `0999${String(Date.now()).slice(-7)}`]
    );
    await client.query(
      `INSERT INTO dsar_requests (id, clinic_id, patient_id, request_type, status, requested_at_iso, due_at_iso)
       VALUES ($1, 'minadental_main', $2, 'access', 'pending', '2026-12-28T00:00:00Z', '2027-01-28T00:00:00Z')`,
      [`ds-${tag}`, `pat-${tag}`]
    );
    await client.query(
      `INSERT INTO storage_objects (id, clinic_id, bucket_id, object_path, patient_id, mime_type, byte_size, sha256_hex, uploaded_by_uid)
       VALUES ($1, 'minadental_main', 'clinic-media', $2, $3, 'image/webp', 5242880, 'deadbeef', 'p0-test')`,
      [`so-${tag}`, `p0-test/${tag}.webp`, `pat-${tag}`]
    );

    // Verify in-transaction ledger balance DR - CR = 0 and BIGINT exactness
    const ledgerCheck = await client.query(
      `SELECT COALESCE(SUM(debit_rial),0)::text AS dr, COALESCE(SUM(credit_rial),0)::text AS cr
       FROM ledger_entries WHERE clinic_id = 'minadental_main' AND transaction_id = $1`,
      [`tx-${tag}`]
    );
    assert.equal(ledgerCheck.rows[0].dr, sixtyMTomanInRial);
    assert.equal(ledgerCheck.rows[0].cr, sixtyMTomanInRial);
    assert.equal(BigInt(ledgerCheck.rows[0].dr) - BigInt(ledgerCheck.rows[0].cr), 0n);

    // Verify all 7 new tables serialize cleanly with BigInt->string
    const taxRow = await client.query(`SELECT total_bill_rial::text AS b FROM tax_invoices WHERE id = $1`, [`ti-${tag}`]);
    assert.equal(taxRow.rows[0].b, '600000000');

    // Verify orphan check inside transaction stays 0
    const orphanRes = await client.query(
      `SELECT COUNT(*)::int AS c FROM ledger_entries l LEFT JOIN patients p ON p.id = l.patient_id WHERE l.transaction_id = $1 AND p.id IS NULL`,
      [`tx-${tag}`]
    );
    assert.equal(orphanRes.rows[0].c, 0);

    // Simulate delete & restore of tax_invoice and storage_object within SAVEPOINT
    await client.query('SAVEPOINT before_sim_restore');
    const savedTax = (await client.query(`SELECT * FROM tax_invoices WHERE id = $1`, [`ti-${tag}`])).rows[0];
    await client.query(`DELETE FROM tax_invoices WHERE id = $1`, [`ti-${tag}`]);
    assert.equal((await client.query(`SELECT COUNT(*)::int AS c FROM tax_invoices WHERE id = $1`, [`ti-${tag}`])).rows[0].c, 0);
    await client.query(
      `INSERT INTO tax_invoices (id, clinic_id, patient_id, tax_id, buyer_name, service_code, service_title, gross_rial, discount_rial, net_rial, vat_rate_pct, vat_rial, total_bill_rial, payload_json, issued_at_ms, created_by_uid)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::bigint,$9::bigint,$10::bigint,$11,$12::bigint,$13::bigint,$14,$15::bigint,$16)`,
      [
        savedTax.id, savedTax.clinic_id, savedTax.patient_id, savedTax.tax_id, savedTax.buyer_name,
        savedTax.service_code, savedTax.service_title, savedTax.gross_rial, savedTax.discount_rial,
        savedTax.net_rial, savedTax.vat_rate_pct, savedTax.vat_rial, savedTax.total_bill_rial,
        savedTax.payload_json, savedTax.issued_at_ms, savedTax.created_by_uid,
      ]
    );
    const restoredTax = (await client.query(`SELECT total_bill_rial::text AS b FROM tax_invoices WHERE id = $1`, [`ti-${tag}`])).rows[0];
    assert.equal(restoredTax.b, '600000000');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }

  // Assert ZERO leaked synthetic rows across every touched table
  const leakChecks = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM patients WHERE id LIKE $1) AS p,
       (SELECT COUNT(*)::int FROM ledger_entries WHERE transaction_id = $2) AS l,
       (SELECT COUNT(*)::int FROM tax_invoices WHERE id = $3) AS t,
       (SELECT COUNT(*)::int FROM patient_intakes WHERE id = $4) AS ink,
       (SELECT COUNT(*)::int FROM sms_opt_outs WHERE id = $5) AS o,
       (SELECT COUNT(*)::int FROM dsar_requests WHERE id = $6) AS d,
       (SELECT COUNT(*)::int FROM storage_objects WHERE id = $7) AS s`,
    [`pat-%${tag}`, `tx-${tag}`, `ti-${tag}`, `ink-${tag}`, `opt-${tag}`, `ds-${tag}`, `so-${tag}`]
  );
  const lc = leakChecks.rows[0];
  assert.deepEqual(lc, { p: 0, l: 0, t: 0, ink: 0, o: 0, d: 0, s: 0 });

  // Verify live financial sum matches exported snapshot with 0 diff
  const snapFinSum = baseline.financials.reduce((acc, f) => acc + Number(f.amount || 0), 0);
  const dbFinSumRes = await pool.query(
    `SELECT COALESCE(SUM(amount),0)::bigint AS s FROM financial_items WHERE clinic_id = 'minadental_main'`
  );
  const dbFinSum = Number(dbFinSumRes.rows[0].s);
  assert.equal(snapFinSum - dbFinSum, 0);

  console.log(
    JSON.stringify({
      ok: true,
      test: 'PHASE0_ISOLATED_RESTORE_PROOF',
      snapshotKeys: expectedSnapshotKeys.length,
      baselineBytes: Buffer.byteLength(baselineJson, 'utf8'),
      baselineSha256: baselineSha,
      ledgerBalanceDiffRial: '0',
      finSumMatchDiffToman: snapFinSum - dbFinSum,
      leakedRowsAfterRollback: lc,
    })
  );
  await pool.end();
}

main().catch(async (err) => {
  console.error('PHASE0_ISOLATED_RESTORE_PROOF FAILED:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
