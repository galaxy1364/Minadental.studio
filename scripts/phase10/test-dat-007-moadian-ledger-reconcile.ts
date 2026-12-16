import assert from 'node:assert/strict';
import http from 'node:http';
import type { MoadianLedgerReconciliationDto, TaxInvoiceRecordDto } from '../../src/db/clinicRepo.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function startMoadianSandbox() {
  const received: string[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => {
      raw += String(c);
    });
    req.on('end', () => {
      let taxId = 'UNKNOWN';
      try {
        const parsed = JSON.parse(raw) as { header?: { taxid?: string } };
        taxId = parsed.header?.taxid || 'UNKNOWN';
      } catch {
        // ignore
      }
      received.push(taxId);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.statusCode = 200;
      res.end(JSON.stringify({ uid: `MOADIAN-DAT7-${received.length}`, taxId, status: 'ACCEPTED' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Moadian sandbox bind failed');
  return {
    url: `http://127.0.0.1:${addr.port}/moadian`,
    received,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function main() {
  const h = await bootPhase10Harness('007_moadian_ledger');
  const moadian = await startMoadianSandbox();
  const offset = (h.seed % 37) * 10000;

  try {
    const nid1 = generateValidNationalId(h.seed + 701);
    const nid2 = generateValidNationalId(h.seed + 702);
    const pat1 = `moad_pat1_${h.seed}`;
    const pat2 = `moad_pat2_${h.seed}`;

    for (const [id, nid, idx] of [
      [pat1, nid1, 1],
      [pat2, nid2, 2],
    ] as const) {
      const p = await h.httpCall({
        method: 'POST',
        path: '/api/sql/entity',
        token: h.tokens.admin,
        label: `PAT_${idx}`,
        body: {
          entityType: 'patient',
          record: {
            id,
            fileNumber: String(7700 + idx),
            fullName: `بیمار مودیان ${idx}`,
            phone: `0912888000${idx}`,
            nationalId: nid,
          },
        },
      });
      assert.equal(p.status, 200);
    }

    // 1. Post Treatment 1 (final 13,500,000 + offset) & Treatment 2 (8,000,000 -> later cancelled)
    const trt1Id = `moad_trt1_${h.seed}`;
    const trt2Id = `moad_trt2_${h.seed}`;
    const t1Amt = 15000000 + offset;
    const t1Disc = 1500000;
    const t1CorrectedGross = 14000000 + offset;
    const t1CorrectedDisc = 1000000; // net = 13,000,000 + offset

    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: h.tokens.admin,
          label: 'TRT1_CREATE',
          body: {
            entityType: 'treatment',
            record: {
              id: trt1Id,
              patientId: pat1,
              patientName: 'بیمار مودیان ۱',
              doctorId: 'st_doctor',
              doctorName: 'دکتر سارا کریمی',
              title: 'عصب‌کشی تخصصی',
              basePrice: t1Amt,
              discount: t1Disc,
              finalPrice: t1Amt - t1Disc,
              dateKey: '1405-09-15',
              status: 'completed',
            },
          },
        })
      ).status,
      200
    );

    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: h.tokens.admin,
          label: 'TRT2_CREATE',
          body: {
            entityType: 'treatment',
            record: {
              id: trt2Id,
              patientId: pat2,
              patientName: 'بیمار مودیان ۲',
              doctorId: 'st_doctor',
              doctorName: 'دکتر سارا کریمی',
              title: 'جرم‌گیری و بروساژ',
              basePrice: 8000000,
              discount: 0,
              finalPrice: 8000000,
              dateKey: '1405-09-15',
              status: 'completed',
            },
          },
        })
      ).status,
      200
    );

    // Issue corresponding Moadian Tax Invoices
    const inv1Res = await h.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices',
      token: h.tokens.admin,
      label: 'INV1_ORIG',
      body: {
        patientId: pat1,
        buyerName: 'بیمار مودیان ۱',
        buyerNationalId: nid1,
        invoiceType: 1,
        serviceCode: '2330001001001',
        serviceTitle: 'عصب‌کشی تخصصی',
        grossRial: String(t1Amt),
        discountRial: String(t1Disc),
      },
    });
    assert.equal(inv1Res.status, 201);
    const inv1 = (inv1Res.json as { invoice: TaxInvoiceRecordDto }).invoice;

    const inv2Res = await h.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices',
      token: h.tokens.admin,
      label: 'INV2_ORIG',
      body: {
        patientId: pat2,
        buyerName: 'بیمار مودیان ۲',
        buyerNationalId: nid2,
        invoiceType: 1,
        serviceCode: '2330001001001',
        serviceTitle: 'جرم‌گیری و بروساژ',
        grossRial: '8000000',
        discountRial: '0',
      },
    });
    assert.equal(inv2Res.status, 201);
    const inv2 = (inv2Res.json as { invoice: TaxInvoiceRecordDto }).invoice;

    // Update Treatment 1 price (correction) & cancel Treatment 2 -> ledger reverses accordingly
    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: h.tokens.admin,
          label: 'TRT1_CORRECT',
          body: {
            entityType: 'treatment',
            record: {
              id: trt1Id,
              patientId: pat1,
              patientName: 'بیمار مودیان ۱',
              doctorId: 'st_doctor',
              doctorName: 'دکتر سارا کریمی',
              title: 'عصب‌کشی تخصصی',
              basePrice: t1CorrectedGross,
              discount: t1CorrectedDisc,
              finalPrice: t1CorrectedGross - t1CorrectedDisc,
              dateKey: '1405-09-15',
              status: 'completed',
            },
          },
        })
      ).status,
      200
    );

    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: '/api/sql/entity',
          token: h.tokens.admin,
          label: 'TRT2_CANCEL',
          body: {
            entityType: 'treatment',
            record: {
              id: trt2Id,
              patientId: pat2,
              patientName: 'بیمار مودیان ۲',
              doctorId: 'st_doctor',
              doctorName: 'دکتر سارا کریمی',
              title: 'جرم‌گیری و بروساژ',
              basePrice: 8000000,
              discount: 0,
              finalPrice: 8000000,
              dateKey: '1405-09-15',
              status: 'cancelled',
            },
          },
        })
      ).status,
      200
    );

    // Issue matching Moadian Correction (subject=2) & Cancellation (subject=3)
    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: `/api/sql/tax-invoices/${inv1.id}/correct`,
          token: h.tokens.admin,
          label: 'INV1_CORRECT',
          body: {
            grossRial: String(t1CorrectedGross),
            discountRial: String(t1CorrectedDisc),
          },
        })
      ).status,
      201
    );
    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: `/api/sql/tax-invoices/${inv2.id}/cancel`,
          token: h.tokens.admin,
          label: 'INV2_CANCEL',
          body: {},
        })
      ).status,
      201
    );

    // Dispatch all 4 queued tax invoices to sandbox
    const dispRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices/queue/dispatch',
      token: h.tokens.admin,
      label: 'DISPATCH_MOADIAN',
      body: { endpointUrl: moadian.url },
    });
    assert.equal(dispRes.status, 200);
    assert.equal((dispRes.json as { accepted: number }).accepted, 4);

    // Reconcile accepted Moadian net total with double-entry ledger clinical revenue (4010)
    const recRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/reconciliation/moadian',
      token: h.tokens.admin,
      label: 'MOADIAN_RECONCILE',
    });
    assert.equal(recRes.status, 200);
    const report = (recRes.json as { ok: boolean; report: MoadianLedgerReconciliationDto }).report;
    assert.equal(report.exactZeroDiff, true, `Expected 0 IRR diff, got ${report.diffRial}`);
    assert.equal(report.diffRial, '0');
    assert.equal(report.moadianAcceptedNetTotalRial, String(t1CorrectedGross - t1CorrectedDisc));
    assert.equal(report.ledgerRevenue4010Rial, String(t1CorrectedGross - t1CorrectedDisc));

    // Red proof: Create & accept an unlinked Moadian invoice -> diff MUST be detected!
    assert.equal(
      (
        await h.httpCall({
          method: 'POST',
          path: '/api/sql/tax-invoices',
          token: h.tokens.admin,
          label: 'RED_UNLINKED_INV',
          body: {
            patientId: pat1,
            buyerName: 'بیمار بدون دفتر کل',
            buyerNationalId: nid1,
            invoiceType: 1,
            serviceCode: '2330001001001',
            serviceTitle: 'فاکتور بدون ثبت درمان',
            grossRial: '1000000',
            discountRial: '0',
          },
        })
      ).status,
      201
    );
    await h.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices/queue/dispatch',
      token: h.tokens.admin,
      label: 'DISPATCH_RED',
      body: { endpointUrl: moadian.url },
    });
    const redRec = await h.httpCall({
      method: 'GET',
      path: '/api/sql/reconciliation/moadian',
      token: h.tokens.admin,
      label: 'RED_MOADIAN_RECONCILE',
    });
    const redReport = (redRec.json as { report: MoadianLedgerReconciliationDto }).report;
    assert.equal(redReport.exactZeroDiff, false);
    assert.equal(redReport.diffRial, '1000000');

    writeReconciliationArtifact('T-DAT-007', [
      `ACCEPTED_INVOICE_ROWS=${report.acceptedInvoiceRowsCount} | ACCEPTED_CHAINS=${report.acceptedChainsCount}`,
      `MOADIAN_ACCEPTED_NET_TOTAL=${report.moadianAcceptedNetTotalRial} IRR`,
      `LEDGER_CLINICAL_REVENUE_4010=${report.ledgerRevenue4010Rial} IRR`,
      `DIFFERENCE_RIAL=${report.diffRial} IRR`,
      `RED_PROOF_UNLINKED_INVOICE=+1000000 IRR -> detected diffRial=${redReport.diffRial} IRR (exactZeroDiff=${redReport.exactZeroDiff})`,
      `RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DAT-007 | MOADIAN=${report.moadianAcceptedNetTotalRial} IRR | LEDGER_4010=${report.ledgerRevenue4010Rial} IRR | DIFF=${report.diffRial} IRR`
    );
  } finally {
    await moadian.close();
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-007 FAILED:', err);
  process.exit(1);
});
