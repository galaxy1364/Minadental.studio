import assert from 'node:assert/strict';
import {
  idbLookupCallerByPhone,
  idbReadSnapshot,
  idbRemoteWipeAll,
  idbWriteSnapshot,
  isEncryptedLocalEnvelope,
} from '../../src/utils/clinicIndexedDb.ts';
import type { ClinicSnapshotPayload } from '../../src/types/clinic.ts';
import { runPsqlSql } from '../phase3/pgLocalHelper.ts';
import { bootPhase7SecHarness } from './secHarness.ts';

/**
 * Lightweight in-memory IndexedDB shim so we can exercise the exact production
 * `src/utils/clinicIndexedDb.ts` module in Node.js AND simulate raw rooted-device
 * filesystem/IndexedDB extraction directly on the raw stored store maps!
 */
function installInspectableIndexedDbShim() {
  const rawStores = new Map<string, Map<string, unknown>>();
  const storeKeyPaths = new Map<string, string | undefined>();

  function makeReq<T>(val?: T) {
    const req: {
      result: T | undefined;
      error: Error | null;
      onsuccess: ((ev?: unknown) => void) | null;
      onerror: ((ev?: unknown) => void) | null;
      onupgradeneeded: ((ev?: unknown) => void) | null;
    } = {
      result: val,
      error: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    };
    return req;
  }

  function createObjectStoreHandle(name: string) {
    if (!rawStores.has(name)) rawStores.set(name, new Map());
    const map = rawStores.get(name)!;
    const keyPath = storeKeyPaths.get(name);
    return {
      createIndex: () => ({}),
      put(value: unknown, explicitKey?: string) {
        const k =
          explicitKey !== undefined
            ? String(explicitKey)
            : keyPath && value && typeof value === 'object'
              ? String((value as Record<string, unknown>)[keyPath])
              : String(map.size);
        map.set(k, value);
        const r = makeReq(k);
        queueMicrotask(() => r.onsuccess?.());
        return r;
      },
      get(key: string) {
        const r = makeReq(map.get(String(key)));
        queueMicrotask(() => r.onsuccess?.());
        return r;
      },
      getAll() {
        const r = makeReq(Array.from(map.values()));
        queueMicrotask(() => r.onsuccess?.());
        return r;
      },
      delete(key: string) {
        map.delete(String(key));
        const r = makeReq(undefined);
        queueMicrotask(() => r.onsuccess?.());
        return r;
      },
      clear() {
        map.clear();
        const r = makeReq(undefined);
        queueMicrotask(() => r.onsuccess?.());
        return r;
      },
      count() {
        const r = makeReq(map.size);
        queueMicrotask(() => r.onsuccess?.());
        return r;
      },
    };
  }

  const dbObj = {
    objectStoreNames: {
      contains: (n: string) => rawStores.has(n),
    },
    createObjectStore: (n: string, opts?: { keyPath?: string }) => {
      if (!rawStores.has(n)) rawStores.set(n, new Map());
      storeKeyPaths.set(n, opts?.keyPath);
      return createObjectStoreHandle(n);
    },
    transaction: (_names: string | string[]) => {
      const tx: {
        objectStore: (n: string) => ReturnType<typeof createObjectStoreHandle>;
        oncomplete: (() => void) | null;
        onerror: (() => void) | null;
      } = {
        objectStore: (n: string) => createObjectStoreHandle(n),
        oncomplete: null,
        onerror: null,
      };
      setTimeout(() => tx.oncomplete?.(), 0);
      return tx;
    },
    close: () => {},
  };

  (globalThis as unknown as { indexedDB: unknown }).indexedDB = {
    open: (_name: string, _version?: number) => {
      const req = makeReq(dbObj);
      queueMicrotask(() => {
        if (rawStores.size === 0) {
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
    deleteDatabase: () => makeReq(undefined),
  };

  return { rawStores };
}

async function main() {
  const { rawStores } = installInspectableIndexedDbShim();
  const h = await bootPhase7SecHarness('009_local_enc_wipe');

  try {
    // 1. Write sensitive clinical snapshot through real clinicIndexedDb.ts
    const sensitivePatient = {
      id: 'pat_local_enc_1',
      fileNumber: '7744',
      fullName: 'امیرحسین مرادی محرمانه',
      phone: '09123456789',
      nationalId: '0012345678',
      birthYear: '1368',
      medicalAlerts: 'حساسیت شدید به پنی‌سیلین و لیدوکائین',
      notes: 'سابقه ایمپلنت فک پایین راست',
      updatedAt: new Date().toISOString(),
    };

    const snapshot = {
      clinicName: 'کلینیک دندانپزشکی مینادنتال',
      patients: [sensitivePatient],
      appointments: [],
      treatments: [],
      labOrders: [],
      implants: [],
      financials: [],
      inventory: [],
      messages: [],
      reminders: [],
      staff: [],
      services: [],
      labs: [],
      nextFileNumber: 7745,
    } as unknown as ClinicSnapshotPayload;

    await idbWriteSnapshot(snapshot);

    // 2. Simulate ROOTED DEVICE raw file/IndexedDB extraction: dump every raw store except CryptoKey
    const rawDumpParts: string[] = [];
    let encryptedEnvelopeCount = 0;
    for (const [storeName, storeMap] of rawStores.entries()) {
      if (storeName === 'crypto_keys') continue;
      for (const [k, v] of storeMap.entries()) {
        if (isEncryptedLocalEnvelope(v)) {
          encryptedEnvelopeCount += 1;
        }
        rawDumpParts.push(`${storeName}[${k}]=${JSON.stringify(v)}`);
      }
    }
    const rawExtractedDisk = rawDumpParts.join('\n');

    // CRITICAL ASSERTION: Zero plaintext PII in raw extracted device storage!
    const forbiddenPlaintexts = [
      'امیرحسین مرادی محرمانه',
      '09123456789',
      '9123456789',
      '0012345678',
      'پنی‌سیلین',
      'لیدوکائین',
    ];
    for (const pii of forbiddenPlaintexts) {
      assert.ok(
        !rawExtractedDisk.includes(pii),
        `ROOT EXTRACTION LEAK: Found plaintext PII "${pii}" in local IndexedDB!`
      );
    }
    assert.ok(encryptedEnvelopeCount >= 3, `Expected >=3 AES-256-GCM envelopes (snapshot+patient+phoneDir), got ${encryptedEnvelopeCount}`);

    // 3. Prove authorized client transparently decrypts snapshot & resolves Caller ID
    const readBack = await idbReadSnapshot();
    assert.ok(readBack, 'Authorized client must decrypt snapshot');
    assert.equal(readBack.patients[0]?.fullName, sensitivePatient.fullName);
    const callerHits = await idbLookupCallerByPhone('09123456789');
    assert.equal(callerHits.length, 1, 'Encrypted phone_directory must resolve Caller ID');
    assert.equal(callerHits[0]?.fullName, sensitivePatient.fullName);

    h.recordPoc({
      title: 'Rooted Device Extraction Audit (Local IndexedDB AES-256-GCM)',
      request: 'EXTRACT raw IndexedDB stores (clinic_kv, patients_idx, phone_directory)',
      response: `encryptedEnvelopes=${encryptedEnvelopeCount}; plaintextPiiLeaks=0; authorizedDecrypt=PASS; callerIdLookup=PASS`,
      verdict: 'PASS',
      details: `Raw extracted sample: ${rawDumpParts[0]?.slice(0, 180)}...`,
    });

    // 4. Remote Wipe Drill via live Express + PG15:
    // Verify secretary currently has active session -> Admin issues remote wipe -> Secretary immediately gets 401 -> Client executes idbRemoteWipeAll()
    const beforeWipe = await h.pocHttpCall({
      title: 'Remote Wipe Pre-Check: Secretary session valid before remote wipe (200)',
      method: 'GET',
      path: '/api/security/wipe-status',
      token: h.tokens.secretary,
      expectedStatus: 200,
    });
    assert.equal(beforeWipe.status, 200);
    assert.equal((beforeWipe.json as { wipeRequired?: boolean })?.wipeRequired, false);

    // Non-admin cannot issue remote wipe
    const nonAdminWipe = await h.pocHttpCall({
      title: 'Remote Wipe RBAC: Secretary cannot issue remote wipe (403)',
      method: 'POST',
      path: '/api/security/remote-wipe',
      token: h.tokens.secretary,
      body: { scope: 'staff', targetStaffId: 'st_doctor', reason: 'unauthorized' },
      expectedStatus: 403,
    });
    assert.equal(nonAdminWipe.status, 403);

    // Admin issues remote wipe for st_secretary
    const adminWipe = await h.pocHttpCall({
      title: 'Remote Wipe Command: Admin revokes & wipes st_secretary device (200)',
      method: 'POST',
      path: '/api/security/remote-wipe',
      token: h.tokens.admin,
      body: { scope: 'staff', targetStaffId: 'st_secretary', reason: 'lost_tablet_drill' },
      expectedStatus: 200,
    });
    assert.equal(adminWipe.status, 200);

    // Existing secretary token is IMMEDIATELY invalidated (401)
    const afterWipeRevoked = await h.pocHttpCall({
      title: 'Remote Wipe Proof: Existing st_secretary token immediately invalidated (401)',
      method: 'GET',
      path: '/api/sql/revision',
      token: h.tokens.secretary,
      expectedStatus: 401,
    });
    assert.equal(afterWipeRevoked.status, 401);

    // Audit log recorded REMOTE_WIPE_ISSUED in PostgreSQL
    const auditOut = runPsqlSql(
      h.dbName,
      "SELECT action, entity_type, entity_id FROM audit_logs WHERE action = 'REMOTE_WIPE_ISSUED';"
    );
    assert.ok(auditOut.stdout.includes('REMOTE_WIPE_ISSUED') && auditOut.stdout.includes('staff:st_secretary'));

    // Client executes cryptographic & storage wipe (`idbRemoteWipeAll`)
    const wipeResult = await idbRemoteWipeAll();
    assert.equal(wipeResult.keyDestroyed, true);
    assert.ok(wipeResult.wipedStores.includes('clinic_kv') && wipeResult.wipedStores.includes('crypto_keys'));
    const postWipeRead = await idbReadSnapshot();
    assert.equal(postWipeRead, null, 'Local snapshot must be null after remote wipe');

    h.recordPoc({
      title: 'Client Cryptographic & Storage Remote Wipe Execution',
      request: 'EXEC idbRemoteWipeAll() -> idbReadSnapshot()',
      response: `keyDestroyed=${wipeResult.keyDestroyed}; wipedStores=[${wipeResult.wipedStores.join(',')}]; postWipeSnapshot=null`,
      verdict: 'PASS',
    });

    h.flushPocArtifact('T-SEC-009', 'Encrypted Local Cache (AES-256-GCM) & Server-Triggered Remote Wipe');
    console.log(`T-SEC-009 PASS_CANDIDATE: Zero plaintext PII in rooted local storage extraction (${encryptedEnvelopeCount} AES-256-GCM envelopes) + server remote-wipe & cryptographic erasure verified.`);
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-009 FAILED:', err);
  process.exit(1);
});
