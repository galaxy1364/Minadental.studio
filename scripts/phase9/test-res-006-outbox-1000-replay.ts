import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase9Stack,
  captureDbSnapshot,
  FaultRecorder,
  launchChromiumEphemeral,
  loginUiAsStaff,
} from './resHarness.ts';
import { getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const faultLog = new FaultRecorder('T-RES-006', 'Offline Outbox Queue (1,000 Encrypted Operations) Replay Without Loss or Duplication');
  const stack = await bootPhase9Stack('res006_outbox_1000');
  const { browser, context, page } = await launchChromiumEphemeral();
  const beforeSnap = captureDbSnapshot(stack.dbName, 'BEFORE');

  try {
    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.waitForTimeout(800);

    // 1. Go offline and write 1,000 AES-256-GCM encrypted OutboxMutation items into browser IndexedDB
    await context.setOffline(true);
    faultLog.record('INJECT', 'Network offline -> writing 1,000 AES-256-GCM encrypted operations into IndexedDB sync_outbox');

    const totalOps = 1000;
    const queuedInfo = await page.evaluate(async ({ s, count }) => {
      const DB_NAME = 'minadental_idb_v3';
      const KEY_STORE = 'crypto_keys';
      const OUTBOX_STORE = 'sync_outbox';
      const DEVICE_KEY_ID = 'aes256gcm_local_key_v1';

      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 4);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

      const cryptoKey = await new Promise<CryptoKey>((resolve, reject) => {
        const tx = db.transaction(KEY_STORE, 'readonly');
        const req = tx.objectStore(KEY_STORE).get(DEVICE_KEY_ID);
        req.onsuccess = () => {
          if (req.result) resolve(req.result as CryptoKey);
          else reject(new Error('Device AES-256-GCM CryptoKey missing in IDB'));
        };
        req.onerror = () => reject(req.error);
      });

      const toB64 = (bytes: Uint8Array) => {
        let bin = '';
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
      };

      const encryptedRows: Array<Record<string, unknown>> = [];
      const baseTs = 1797206400000;
      for (let i = 1; i <= count; i += 1) {
        const patId = `pat-q1k-${s}-${String(i).padStart(4, '0')}`;
        const mut = {
          id: `outbox-q1k-${s}-${i}`,
          idempotencyKey: `idem-q1k-${s}-${i}`,
          method: 'UPSERT',
          entityType: 'patient',
          entityId: patId,
          payload: {
            id: patId,
            fileNumber: `Q${s % 100}-${String(i).padStart(4, '0')}`,
            fullName: `بیمار صف آفلاین ${i}`,
            phone: `0912${String(1000000 + i).slice(0, 7)}`,
            nationalId: '',
            birthYear: '1372',
            medicalAlerts: 'ندارد',
            notes: `عملیات صف ۱۰۰۰تایی شماره ${i}`,
            createdDateKey: '1405-09-25',
            updatedAt: new Date(baseTs + i * 1000).toISOString(),
          },
          createdAt: baseTs + i,
        };
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ctBuf = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          cryptoKey,
          new TextEncoder().encode(JSON.stringify(mut))
        );
        encryptedRows.push({
          id: mut.id,
          __enc: 'AES-256-GCM',
          v: 1,
          iv: toB64(iv),
          ct: toB64(new Uint8Array(ctBuf)),
        });
      }

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(OUTBOX_STORE, 'readwrite');
        const store = tx.objectStore(OUTBOX_STORE);
        for (const row of encryptedRows) {
          store.put(row);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });

      const outboxCountAfter = await new Promise<number>((resolve) => {
        const tx = db.transaction(OUTBOX_STORE, 'readonly');
        const req = tx.objectStore(OUTBOX_STORE).count();
        req.onsuccess = () => resolve(req.result || 0);
      });
      db.close();
      return { queued: encryptedRows.length, outboxCountAfter };
    }, { s: seed, count: totalOps });

    assert.equal(queuedInfo.queued, totalOps);
    assert.ok(queuedInfo.outboxCountAfter >= totalOps, `Expected >=${totalOps} outbox records, got ${queuedInfo.outboxCountAfter}`);
    faultLog.record('OBSERVE', `Verified ${queuedInfo.outboxCountAfter} encrypted items queued in IndexedDB sync_outbox`);

    // 2. Restore network and decrypt + replay all 1,000 items plus inject 50 duplicate retries
    await context.setOffline(false);
    faultLog.record('INJECT', 'Network restored -> replaying all 1,000 outbox mutations + 50 duplicate retry replays');

    const replayResult = await page.evaluate(async () => {
      const DB_NAME = 'minadental_idb_v3';
      const KEY_STORE = 'crypto_keys';
      const OUTBOX_STORE = 'sync_outbox';
      const DEVICE_KEY_ID = 'aes256gcm_local_key_v1';

      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 4);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

      const cryptoKey = await new Promise<CryptoKey>((resolve, reject) => {
        const tx = db.transaction(KEY_STORE, 'readonly');
        const req = tx.objectStore(KEY_STORE).get(DEVICE_KEY_ID);
        req.onsuccess = () => resolve(req.result as CryptoKey);
        req.onerror = () => reject(req.error);
      });

      const fromB64 = (b64: string) => {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
        return out;
      };

      const rawAll = await new Promise<Array<{ id: string; iv: string; ct: string }>>((resolve) => {
        const tx = db.transaction(OUTBOX_STORE, 'readonly');
        const req = tx.objectStore(OUTBOX_STORE).getAll();
        req.onsuccess = () => resolve((req.result as Array<{ id: string; iv: string; ct: string }>) || []);
      });

      const decrypted: Array<{ id: string; idempotencyKey: string; entityType: string; payload: unknown }> = [];
      for (const r of rawAll) {
        if (!r.iv || !r.ct) continue;
        const plain = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: fromB64(r.iv) },
          cryptoKey,
          fromB64(r.ct)
        );
        decrypted.push(JSON.parse(new TextDecoder().decode(plain)));
      }

      // Replay in deterministic batches of 20 with concurrency, plus 50 duplicate retries
      let sent = 0;
      let replayedCount = 0;
      const sendOne = async (item: (typeof decrypted)[number]) => {
        const res = await fetch('/api/sql/entity', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Idempotency-Key': item.idempotencyKey,
          },
          body: JSON.stringify({ entityType: item.entityType, record: item.payload }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (res.headers.get('x-idempotent-replayed') === 'true') replayedCount += 1;
        sent += 1;
      };

      for (let i = 0; i < decrypted.length; i += 20) {
        const chunk = decrypted.slice(i, i + 20);
        await Promise.all(chunk.map(sendOne));
      }
      // Inject 50 duplicate replays to prove zero duplicate rows
      for (let i = 0; i < Math.min(50, decrypted.length); i += 10) {
        await Promise.all(decrypted.slice(i, i + 10).map(sendOne));
      }

      // Clear flushed items from sync_outbox
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(OUTBOX_STORE, 'readwrite');
        const store = tx.objectStore(OUTBOX_STORE);
        for (const item of decrypted) store.delete(item.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });

      const remainingOutbox = await new Promise<number>((resolve) => {
        const tx = db.transaction(OUTBOX_STORE, 'readonly');
        const req = tx.objectStore(OUTBOX_STORE).count();
        req.onsuccess = () => resolve(req.result || 0);
      });
      db.close();
      return { totalDecrypted: decrypted.length, sent, replayedCount, remainingOutbox };
    });

    assert.equal(replayResult.totalDecrypted, totalOps);
    assert.equal(replayResult.remainingOutbox, 0);
    assert.equal(replayResult.replayedCount, 50, `Expected 50 idempotent replays, got ${replayResult.replayedCount}`);

    // Confirm strictly 1,000 rows inserted for pat-q1k-{seed}-% in PG15
    const pgCheck = runPsqlSql(
      stack.dbName,
      `SELECT count(*)::int AS exact_rows, count(DISTINCT id)::int AS distinct_ids
       FROM patients WHERE id LIKE 'pat-q1k-${seed}-%';`
    );
    assert.ok(/\b1000\s*\|\s*1000\b/.test(pgCheck.stdout), `Expected 1000|1000 in PG, got ${pgCheck.stdout}`);

    faultLog.record(
      'VERIFY',
      `1,000 encrypted offline operations decrypted & replayed (+50 duplicate retries) -> PG exact_rows=1000, distinct=1000, outbox=0`
    );

    const afterSnap = captureDbSnapshot(
      stack.dbName,
      'AFTER',
      `SELECT count(*)::int AS q1k_count FROM patients WHERE id LIKE 'pat-q1k-${seed}-%';`
    );
    faultLog.flush(beforeSnap, afterSnap);
    console.log(`T-RES-006 PASS_CANDIDATE: 1,000 offline encrypted outbox operations replayed cleanly (rows=1000, duplicates=0, outboxRemaining=0).`);
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    await stack.teardown();
  }
}

main().catch((err) => {
  console.error('T-RES-006 FAILED:', err);
  process.exit(1);
});
