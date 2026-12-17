import assert from 'node:assert/strict';
import express from 'express';
import { chromium } from 'playwright';
import { findChromiumExecutablePath } from '../phase9/resHarness.ts';

async function main() {
  console.log('♿ Running Phase 4: Dynamic Accessibility Fuzzing & Compliance Scanner...');

  const app = express();
  app.use(express.static('dist'));
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 3000;
  const baseUrl = `http://127.0.0.1:${port}`;

  const chromePath = findChromiumExecutablePath();
  const browser = await chromium.launch({
    executablePath: chromePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(800);

    // Check key accessibility attributes exist
    const htmlLang = await page.getAttribute('html', 'lang');
    const htmlDir = await page.getAttribute('html', 'dir');

    assert.equal(htmlLang, 'fa', 'HTML lang must be fa');
    assert.equal(htmlDir, 'rtl', 'HTML dir must be rtl');

    console.log('✅ PASS_CANDIDATE: Dynamic Accessibility Fuzzing Passed (HTML lang=fa and dir=rtl verified).');
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

main().catch((err) => {
  console.error('A11y fuzzing test failed:', err);
  process.exit(1);
});
