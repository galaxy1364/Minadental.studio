import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { findChromiumExecutablePath } from '../phase9/resHarness.ts';

async function main(): Promise<void> {
  const dist = path.resolve('dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw Error('Build required in authorized environment');
  const output = fs.mkdtempSync(path.resolve('post-smoke-'));
  const app = express();
  app.use(express.static(dist));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('Missing test port');
    const browser = await chromium.launch({ executablePath: findChromiumExecutablePath() });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      let errors = 0;
      page.on('pageerror', () => { errors++; });
      const response = await page.goto('http://127.0.0.1:' + addr.port, {waitUntil:'load'});
      if (!response?.ok()) throw Error('Page load failed');
      await page.locator('body').waitFor({state:'visible'});
      const png = await page.screenshot({ path: path.join(output, 'page.png'), fullPage:true });
      if (errors || !png.length) throw Error('Page smoke failed');
      fs.writeFileSync(path.join(output, 'smoke.json'), JSON.stringify({
        scope:'STATIC_PAGE_CAPTURE_ONLY', capture:'OK', release_authorized:false,
        T_POST_001:'NOT_RUN', T_POST_002:'NOT_RUN', T_POST_003:'NOT_RUN', T_POST_004:'NOT_RUN'
      }, null, 2));
      console.log('Static capture only:', output);
    } finally { await browser.close(); }
  } finally { server.close(); }
  throw Error('HOLD: operational evidence and independent review required');
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
