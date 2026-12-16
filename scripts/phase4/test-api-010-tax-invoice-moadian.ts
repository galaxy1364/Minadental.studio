import assert from 'node:assert/strict';
import http from 'node:http';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';
import type { TaxInvoiceRecordDto } from '../../src/db/clinicRepo.ts';

async function startMoadianSandbox() {
  let failNextBatch = true;
  const receivedTaxIds: string[] = [];

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => {
      raw += String(c);
    });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (failNextBatch) {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: 'Moadian sandbox maintenance window' }));
        return;
      }
      let taxId = 'UNKNOWN';
      try {
        const parsed = JSON.parse(raw) as { header?: { taxid?: string } };
        taxId = parsed.header?.taxid || 'UNKNOWN';
      } catch {
        // fallback
      }
      receivedTaxIds.push(taxId);
      res.statusCode = 200;
      res.end(JSON.stringify({ uid: `MOADIAN-REF-${receivedTaxIds.length}`, taxId, status: 'ACCEPTED' }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to start Moadian sandbox');
  return {
    endpointUrl: `http://127.0.0.1:${addr.port}/moadian/v1/submit`,
    setFailMode: (v: boolean) => {
      failNextBatch = v;
    },
    receivedTaxIds,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_010_tax_invoice');
  const moadian = await startMoadianSandbox();

  try {
    const validBuyerNid = generateValidNationalId(seed + 1010);

    // 1. Red Proofs: Invalid Moadian fields MUST be rejected with 400
    const badNidRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices',
      token: harness.tokens.admin,
      label: 'RED_BAD_NATIONAL_ID',
      body: {
        buyerName: 'بیمار خطا',
        buyerNationalId: '1111111111',
        invoiceType: 1,
        serviceCode: '2330001001001',
        serviceTitle: 'عصب‌کشی',
        grossRial: '5000000',
      },
    });
    assert.equal(badNidRes.status, 400, 'Invalid nationalId must return 400');

    const badServiceCodeRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices',
      token: harness.tokens.admin,
      label: 'RED_BAD_SERVICE_CODE',
      body: {
        buyerName: 'بیمار خطا',
        buyerNationalId: validBuyerNid,
        invoiceType: 1,
        serviceCode: '12345',
        serviceTitle: 'عصب‌کشی',
        grossRial: '5000000',
      },
    });
    assert.equal(badServiceCodeRes.status, 400, 'Non-13-digit serviceCode must return 400');

    const badDiscountRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices',
      token: harness.tokens.admin,
      label: 'RED_DISCOUNT_EXCEEDS_GROSS',
      body: {
        buyerName: 'بیمار خطا',
        buyerNationalId: validBuyerNid,
        invoiceType: 1,
        serviceCode: '2330001001001',
        serviceTitle: 'عصب‌کشی',
        grossRial: '5000000',
        discountRial: '6000000',
      },
    });
    assert.equal(badDiscountRes.status, 400, 'Discount > gross must return 400');

    // 2. Create Original Moadian Type-1 Tax Invoice (subject = 1)
    const createRes = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices',
      token: harness.tokens.admin,
      headers: { 'Idempotency-Key': `tax-orig-${seed}` },
      label: 'CREATE_ORIGINAL_TAX_INVOICE',
      body: {
        patientId: `pat_tax_${seed}`,
        buyerName: 'رضا کریمی',
        buyerNationalId: validBuyerNid,
        invoiceType: 1,
        serviceCode: '2330001001001',
        serviceTitle: 'درمان ریشه تخصصی و ترمیم',
        grossRial: '15000000',
        discountRial: '1500000',
        vatRatePct: 0,
      },
    });
    assert.equal(createRes.status, 201, `Create original tax invoice failed: ${createRes.bodyText}`);
    const orig = (createRes.json as { ok: boolean; invoice: TaxInvoiceRecordDto }).invoice;

    // Verify exact Moadian field mapping
    assert.match(orig.taxId, /^[A-Z0-9]{22}$/, 'taxId must be exactly 22 alphanumeric chars');
    assert.equal(orig.subject, 1);
    assert.equal(orig.invoiceType, 1);
    assert.equal(orig.grossRial, '15000000');
    assert.equal(orig.discountRial, '1500000');
    assert.equal(orig.netRial, '13500000');
    assert.equal(orig.vatRial, '0');
    assert.equal(orig.totalBillRial, '13500000');
    assert.equal(orig.queueStatus, 'queued');

    const wire = orig.wirePayload as {
      header: Record<string, unknown>;
      body: Array<Record<string, unknown>>;
    };
    assert.equal(wire.header.taxid, orig.taxId);
    assert.equal(wire.header.inty, 1);
    assert.equal(wire.header.ins, 1);
    assert.equal(wire.header.irtaxid, null);
    assert.equal(wire.header.tinb, validBuyerNid);
    assert.equal(wire.header.tprdis, '15000000');
    assert.equal(wire.header.tdis, '1500000');
    assert.equal(wire.header.tadis, '13500000');
    assert.equal(wire.header.tvam, '0');
    assert.equal(wire.header.tbill, '13500000');
    assert.equal(wire.body[0].sstid, '2330001001001');
    assert.equal(wire.body[0].mu, '164');
    assert.equal(wire.body[0].vra, 0);

    // 3. Issue Correction Tax Invoice (subject = 2, referencing orig.taxId via irtaxid)
    const correctRes = await harness.httpCall({
      method: 'POST',
      path: `/api/sql/tax-invoices/${orig.id}/correct`,
      token: harness.tokens.admin,
      label: 'CREATE_CORRECTION_TAX_INVOICE',
      body: {
        grossRial: '14000000',
        discountRial: '1000000',
        serviceTitle: 'درمان ریشه تخصصی (اصلاحیه)',
      },
    });
    assert.equal(correctRes.status, 201, `Correction failed: ${correctRes.bodyText}`);
    const corr = (correctRes.json as { ok: boolean; invoice: TaxInvoiceRecordDto }).invoice;
    assert.equal(corr.subject, 2);
    assert.equal(corr.referenceTaxId, orig.taxId);
    assert.equal(corr.totalBillRial, '13000000');
    assert.equal((corr.wirePayload.header as Record<string, unknown>).irtaxid, orig.taxId);

    // 4. Issue Cancellation Tax Invoice (subject = 3, referencing orig.taxId via irtaxid)
    const cancelRes = await harness.httpCall({
      method: 'POST',
      path: `/api/sql/tax-invoices/${orig.id}/cancel`,
      token: harness.tokens.admin,
      label: 'CREATE_CANCELLATION_TAX_INVOICE',
      body: {},
    });
    assert.equal(cancelRes.status, 201, `Cancellation failed: ${cancelRes.bodyText}`);
    const canc = (cancelRes.json as { ok: boolean; invoice: TaxInvoiceRecordDto }).invoice;
    assert.equal(canc.subject, 3);
    assert.equal(canc.referenceTaxId, orig.taxId);
    assert.equal(canc.totalBillRial, '0');
    assert.equal((canc.wirePayload.header as Record<string, unknown>).ins, 3);
    assert.equal((canc.wirePayload.header as Record<string, unknown>).irtaxid, orig.taxId);

    // 5. Red Proof: Re-correcting or Double-Cancelling an already cancelled invoice MUST return 409
    const doubleCancel = await harness.httpCall({
      method: 'POST',
      path: `/api/sql/tax-invoices/${orig.id}/cancel`,
      token: harness.tokens.admin,
      label: 'RED_DOUBLE_CANCEL_409',
      body: {},
    });
    assert.equal(doubleCancel.status, 409, 'Double cancellation must return 409');

    const editAfterCancel = await harness.httpCall({
      method: 'POST',
      path: `/api/sql/tax-invoices/${orig.id}/correct`,
      token: harness.tokens.admin,
      label: 'RED_CORRECT_AFTER_CANCEL_409',
      body: { grossRial: '10000000' },
    });
    assert.equal(editAfterCancel.status, 409, 'Correction after cancellation must return 409');

    // 6. Persistent Outbound Submission Queue Lifecycle:
    // Pass 1: Moadian sandbox returns 503 -> all 3 move to retry_scheduled with retryCount=1
    moadian.setFailMode(true);
    const dispatch1 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices/queue/dispatch',
      token: harness.tokens.admin,
      label: 'QUEUE_DISPATCH_1_RETRY_SCHEDULED',
      body: { endpointUrl: moadian.endpointUrl, maxRetriesPerItem: 0 },
    });
    assert.equal(dispatch1.status, 200);
    const d1 = dispatch1.json as { processed: number; accepted: number; retryScheduled: number };
    assert.equal(d1.processed, 3);
    assert.equal(d1.accepted, 0);
    assert.equal(d1.retryScheduled, 3);

    // Pass 2: Moadian sandbox recovers (200 OK) -> all 3 move to accepted with moadianRefUid
    moadian.setFailMode(false);
    const dispatch2 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices/queue/dispatch',
      token: harness.tokens.admin,
      label: 'QUEUE_DISPATCH_2_ACCEPTED',
      body: { endpointUrl: moadian.endpointUrl, maxRetriesPerItem: 0 },
    });
    assert.equal(dispatch2.status, 200);
    const d2 = dispatch2.json as { processed: number; accepted: number; retryScheduled: number; items: TaxInvoiceRecordDto[] };
    assert.equal(d2.processed, 3);
    assert.equal(d2.accepted, 3);
    assert.equal(d2.retryScheduled, 0);
    for (const item of d2.items) {
      assert.equal(item.queueStatus, 'accepted');
      assert.match(item.moadianRefUid, /^MOADIAN-REF-\d+$/);
    }

    // Pass 3: Re-running queue dispatch MUST process 0 items (accepted invoices never re-sent!)
    const dispatch3 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices/queue/dispatch',
      token: harness.tokens.admin,
      label: 'QUEUE_DISPATCH_3_IDEMPOTENT_EMPTY',
      body: { endpointUrl: moadian.endpointUrl },
    });
    assert.equal(dispatch3.status, 200);
    assert.equal((dispatch3.json as { processed: number }).processed, 0);
    assert.equal(moadian.receivedTaxIds.length, 3);

    // Verify DB state via psql
    const dbCheck = runPsqlSql(
      harness.dbName,
      `SELECT subject, queue_status, retry_count, moadian_ref_uid, total_bill_rial FROM tax_invoices ORDER BY subject;`
    );
    assert.ok(dbCheck.stdout.includes('accepted'), 'All tax_invoices must be persisted as accepted');

    harness.writeRedProof([
      `[RED-PROOF T-API-010] Invalid nationalId -> 400, bad 13-digit serviceCode -> 400, discount>gross -> 400.`,
      `[RED-PROOF T-API-010] Double cancellation -> 409, correction after cancellation -> 409.`,
      `[GREEN-PROOF T-API-010] Queue persisted queued -> retry_scheduled (503) -> accepted (200) -> 0 duplicate dispatches.`,
    ]);
    harness.flushTranscript('T-API-010 Moadian Tax Invoice Field Mapping, Correction/Cancellation & Outbound Queue');
    harness.dumpDbAfter(
      `SELECT id, tax_id, reference_tax_id, subject, total_bill_rial, queue_status, retry_count, moadian_ref_uid FROM tax_invoices ORDER BY created_at;`
    );

    console.log(
      `PASS_CANDIDATE T-API-010 | ORIGINAL=${orig.taxId} | CORRECTION=${corr.taxId} | CANCELLATION=${canc.taxId} | QUEUE_ACCEPTED=3/3 | DUPLICATE_SENDS=0`
    );
  } finally {
    await moadian.close();
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-010 FAILED:', err);
  process.exit(1);
});
