import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { findChromiumExecutablePath } from '../phase9/resHarness.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function main() {
  const h = await bootPhase10Harness('006_rtl_pdf_excel');

  try {
    const patId = `exp_pat_${h.seed}`;
    await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_PAT_EXPORT',
      body: {
        entityType: 'patient',
        record: {
          id: patId,
          fileNumber: '7600',
          fullName: 'فاطمه مرادی',
          phone: '09126003344',
          nationalId: generateValidNationalId(h.seed + 601),
        },
      },
    });

    await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_FIN_EXPORT',
      body: {
        entityType: 'financial',
        record: {
          id: `exp_fin_${h.seed}`,
          patientId: patId,
          patientName: 'فاطمه مرادی',
          kind: 'payment',
          title: 'پرداخت ایمپلنت و روکش',
          amount: 14500000,
          dueDateKey: '1405-09-18',
          status: 'paid',
        },
      },
    });

    // 1. Excel CSV Export with UTF-8 BOM + Persian Numerals
    const csvRes = await fetch(`${h.baseUrl}/api/sql/exports/financial-report?format=csv`, {
      headers: { Authorization: `Bearer ${h.tokens.admin}` },
    });
    assert.equal(csvRes.status, 200);
    const csvBytes = Buffer.from(await csvRes.arrayBuffer());
    assert.equal(csvBytes[0], 0xef);
    assert.equal(csvBytes[1], 0xbb);
    assert.equal(csvBytes[2], 0xbf, 'Excel CSV must start with UTF-8 BOM');
    const csvText = csvBytes.toString('utf8');
    assert.ok(csvText.includes('فاطمه مرادی'), 'CSV must preserve Persian text');
    assert.ok(csvText.includes('۱۴,۵۰۰,۰۰۰'), 'CSV must convert amounts to Persian digits');
    assert.ok(csvText.includes('۱۴۰۵-۰۹-۱۸'), 'CSV must convert dates to Persian digits');
    assert.ok(!csvText.includes('\uFFFD'), 'CSV must have zero UTF-8 replacement mojibake');

    // 2. HTML Report + Real Chromium PDF Rendering (RTL + Persian Numerals)
    const htmlRes = await fetch(`${h.baseUrl}/api/sql/exports/financial-report?format=html`, {
      headers: { Authorization: `Bearer ${h.tokens.admin}` },
    });
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes('dir="rtl"') && htmlText.includes('lang="fa"'));
    assert.ok(htmlText.includes('۱۴,۵۰۰,۰۰۰'));

    const exe = findChromiumExecutablePath();
    const browser = await chromium.launch({
      headless: true,
      ...(exe ? { executablePath: exe } : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    let pdfByteSize = 0;
    let computedDirection = '';
    try {
      const page = await browser.newPage();
      await page.setContent(htmlText, { waitUntil: 'domcontentloaded' });
      computedDirection = await page.evaluate(() => getComputedStyle(document.body).direction);
      assert.equal(computedDirection, 'rtl', 'Rendered PDF HTML direction must be RTL');
      const tmpPdf = path.join(os.tmpdir(), `minadental-rtl-export-${h.seed}.pdf`);
      const pdfBuf = await page.pdf({ path: tmpPdf, format: 'A4', printBackground: true });
      pdfByteSize = pdfBuf.length;
      assert.ok(pdfByteSize > 5000, `Generated PDF too small (${pdfByteSize} bytes)`);
      assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-', 'Output must be genuine PDF binary');
      fs.rmSync(tmpPdf, { force: true });
    } finally {
      await browser.close();
    }

    writeReconciliationArtifact('T-DAT-006', [
      `EXCEL_CSV_UTF8_BOM=true`,
      `EXCEL_CSV_BYTES=${csvBytes.length}`,
      `EXCEL_CSV_PERSIAN_DIGITS_VERIFIED=۱۴,۵۰۰,۰۰۰ | ۱۴۰۵-۰۹-۱۸`,
      `PDF_BINARY_HEADER=%PDF-`,
      `PDF_BYTE_SIZE=${pdfByteSize}`,
      `PDF_COMPUTED_DIRECTION=${computedDirection}`,
      `ZERO_MOJIBAKE=true`,
      `RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DAT-006 | CSV_BYTES=${csvBytes.length} (BOM+FA) | PDF_BYTES=${pdfByteSize} (dir=${computedDirection})`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-006 FAILED:', err);
  process.exit(1);
});
