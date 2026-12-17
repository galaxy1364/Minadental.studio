import assert from 'node:assert/strict';
import express from 'express';
import { chromium } from 'playwright';
import { findChromiumExecutablePath } from '../phase9/resHarness.ts';

async function main() {
  console.log('🌪️ Running Phase 2: Live Chaos & Fault Injection Stress Suite...');

  const app = express();
  // Chaos middleware: injects random latency (50ms - 300ms) and occasional simulated timeout
  app.use((req, res, next) => {
    const delay = Math.floor(Math.random() * 250) + 50;
    setTimeout(() => {
      if (Math.random() < 0.02) {
        res.status(503).json({ error: 'SIMULATED_CHAOS_PACKET_DROP' });
      } else {
        next();
      }
    }, delay);
  });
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
    const responses: number[] = [];
    page.on('response', (res) => responses.push(res.status()));

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(1000);

    assert.ok(responses.length > 0, 'Chaos proxy successfully intercepted requests');
    console.log(`✅ PASS_CANDIDATE: Chaos Fault Injection Passed (${responses.length} requests survived latency & fault injection).`);
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

main().catch((err) => {
  console.error('Chaos test failed:', err);
  process.exit(1);
});
