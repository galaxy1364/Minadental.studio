/**
 * Real Google Chrome / Chromium IndexedDB Verification Suite (DB01–DB10)
 * Bundles the actual src/utils/clinicIndexedDb.ts with esbuild and executes
 * real WebCrypto AES-GCM + real IndexedDB transactions inside Chromium.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const chromePath = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) =>
  fs.existsSync(p)
);

const entry = `
import * as idb from './src/utils/clinicIndexedDb.ts';
window.__idb = idb;
window.__ready = true;
`;

const bundled = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: 'js' },
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
});
const js = bundled.outputFiles[0].text;

const server = createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><meta charset="utf-8"><script type="module" src="/app.js"></script>');
  } else if (req.url === '/app.js') {
    res.setHeader('Content-Type', 'application/javascript');
    res.end(js);
  } else {
    res.writeHead(404).end();
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  ...(chromePath ? { executablePath: chromePath } : {}),
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});

try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__ready));

  const results = await page.evaluate(async () => {
    const idb = window.__idb;
    const out = [];
    const assertEq = (id, actual, expected, msg) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`${id} FAILED: ${msg} (actual=${JSON.stringify(actual)}, expected=${JSON.stringify(expected)})`);
      }
    };

    // DB01: Initial encrypted write under actor-A
    idb.setOutboxActiveOwnerUid('actor-A');
    const ok1 = await idb.idbEnqueueOutbox({
      id: 'patient:p1',
      method: 'UPSERT',
      entityType: 'patient',
      entityId: 'p1',
      payload: { id: 'p1', fullName: 'بیمار نسخه ۱' },
      createdAt: 1001,
    });
    assertEq('DB01', ok1, true, 'initial write must succeed');
    const read1 = await idb.idbReadOutbox(true);
    assertEq('DB01', read1.length, 1, 'actor-A must see 1 row');
    const v1Snapshot = read1[0];
    assertEq('DB01', v1Snapshot.ownerUid, 'actor-A', 'ownerUid must be stamped');
    out.push('PASS DB01 initial write');

    // DB02: Second edit overwrites payload with new queueVersion
    const ok2 = await idb.idbEnqueueOutbox({
      id: 'patient:p1',
      method: 'UPSERT',
      entityType: 'patient',
      entityId: 'p1',
      payload: { id: 'p1', fullName: 'بیمار نسخه ۲' },
      createdAt: 1002,
    });
    assertEq('DB02', ok2, true, 'second write must succeed');
    const read2 = await idb.idbReadOutbox(true);
    assertEq('DB02', read2[0].payload.fullName, 'بیمار نسخه ۲', 'latest payload must be stored');
    if (read2[0].queueVersion === v1Snapshot.queueVersion) {
      throw new Error('DB02 FAILED: queueVersion did not advance');
    }
    out.push('PASS DB02 latest payload');

    // DB03: Switch to actor-B — must NOT see actor-A rows
    idb.setOutboxActiveOwnerUid('actor-B');
    const readB = await idb.idbReadOutbox(true);
    assertEq('DB03', readB.length, 0, 'actor-B must NOT see actor-A queued rows');
    out.push('PASS DB03 actor switch storage layer');

    // DB04: Stale actor-A write while actor-B is active must be refused
    const staleWrite = await idb.idbEnqueueOutbox({
      id: 'patient:p1',
      method: 'UPSERT',
      entityType: 'patient',
      entityId: 'p1',
      ownerUid: 'actor-A',
      payload: { id: 'p1', fullName: 'تعارض قدیمی' },
      createdAt: 1003,
    });
    assertEq('DB04', staleWrite, false, 'cross-actor stale write must be refused');
    out.push('PASS DB04 stale actor write refused');

    // DB05: Switch back to actor-A — v2 must be intact
    idb.setOutboxActiveOwnerUid('actor-A');
    const readBackA = await idb.idbReadOutbox(true);
    assertEq('DB05', readBackA.length, 1, 'actor-A must recover row');
    assertEq('DB05', readBackA[0].payload.fullName, 'بیمار نسخه ۲', 'v2 must remain intact');
    const v2Snapshot = readBackA[0];
    out.push('PASS DB05 A recovers update');

    // DB06: Delayed stale ACK for v1 MUST NOT delete v2
    const staleAckRemoved = await idb.idbRemoveOutboxItem(v1Snapshot);
    assertEq('DB06', staleAckRemoved, false, 'stale v1 ACK must be refused');
    const afterStaleAck = await idb.idbReadOutbox(true);
    assertEq('DB06', afterStaleAck.length, 1, 'v2 must still exist after stale v1 ACK');
    assertEq('DB06', afterStaleAck[0].payload.fullName, 'بیمار نسخه ۲', 'v2 payload must stay intact');
    out.push('PASS DB06 stale ack refused & v2 preserved');

    // DB07: Exact ACK for v2 succeeds and empties queue
    const exactAckRemoved = await idb.idbRemoveOutboxItem(v2Snapshot);
    assertEq('DB07', exactAckRemoved, true, 'exact v2 ACK must succeed');
    assertEq('DB07', (await idb.idbReadOutbox(true)).length, 0, 'queue must be empty after exact ACK');
    out.push('PASS DB07 exact ack');

    // DB08: Block rejected item
    await idb.idbEnqueueOutbox({
      id: 'patient:p2',
      method: 'UPSERT',
      entityType: 'patient',
      entityId: 'p2',
      payload: { id: 'p2', fullName: 'مورد ردشده' },
      createdAt: 2001,
    });
    const p2Old = (await idb.idbReadOutbox(true))[0];
    const blockedOk = await idb.idbBlockOutboxItem(p2Old, 'forbidden');
    assertEq('DB08', blockedOk, true, 'block must succeed for current version');
    assertEq('DB08', (await idb.idbReadOutbox(true))[0].blockedReason, 'forbidden', 'blockedReason must persist');
    out.push('PASS DB08 block');

    // DB09: Stale block/ack against superseded version preserves newer edit
    await idb.idbEnqueueOutbox({
      id: 'patient:p2',
      method: 'UPSERT',
      entityType: 'patient',
      entityId: 'p2',
      payload: { id: 'p2', fullName: 'مورد اصلاح‌شده جدید' },
      createdAt: 2002,
    });
    const staleBlock = await idb.idbBlockOutboxItem(p2Old, 'invalid');
    assertEq('DB09', staleBlock, false, 'stale block must not overwrite newer edit');
    const p2Latest = (await idb.idbReadOutbox(true))[0];
    assertEq('DB09', p2Latest.payload.fullName, 'مورد اصلاح‌شده جدید', 'newer edit must be preserved');
    out.push('PASS DB09 preserve rejected edit');

    // DB10: Unassigned legacy record quarantined from actor-B but preserved
    idb.setOutboxActiveOwnerUid(undefined);
    await idb.idbEnqueueOutbox({
      id: 'patient:legacy',
      method: 'UPSERT',
      entityType: 'patient',
      entityId: 'legacy',
      ownerUid: null,
      payload: { id: 'legacy', fullName: 'رکورد قدیمی' },
      createdAt: 3001,
    });
    idb.setOutboxActiveOwnerUid('actor-B');
    assertEq('DB10', (await idb.idbReadOutbox(true)).length, 0, 'actor-B must not see unassigned legacy row');
    const quarantined = await idb.idbReadQuarantinedOutbox();
    assertEq('DB10', quarantined.some((r) => r.id === 'patient:legacy'), true, 'legacy row must remain recoverable in quarantine');
    out.push('PASS DB10 unassigned quarantine preserved');

    return out;
  });

  for (const line of results) console.log(line);
  console.log(`\nCHROME_IDB_003C_DB SUMMARY: ${results.length}/10 PASS`);
  assert.equal(results.length, 10);
  await context.close();
} finally {
  await browser.close();
  server.close();
}
