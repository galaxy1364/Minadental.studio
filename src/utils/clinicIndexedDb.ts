import { ClinicBackup, ClinicSnapshotPayload } from '../types/clinic';

const LEGACY_DB_NAME = 'minadental_idb_v2';
const DB_NAME = 'minadental_idb_v3';
const DB_VERSION = 1;
const SNAPSHOT_STORE = 'clinic_kv';
const PATIENTS_STORE = 'patients_idx';
const OUTBOX_STORE = 'sync_outbox';
const SNAPSHOT_KEY = 'snapshot_v3';
const BACKUPS_KEY = 'backups_v3';

export interface OutboxMutation {
  id: string;
  method: 'UPSERT' | 'DELETE' | 'CATALOGS';
  entityType?: string;
  entityId?: string;
  payload: unknown;
  createdAt: number;
}

function openClinicDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE);
      }
      if (!db.objectStoreNames.contains(PATIENTS_STORE)) {
        const pStore = db.createObjectStore(PATIENTS_STORE, { keyPath: 'id' });
        pStore.createIndex('by_file', 'fileNumber', { unique: false });
        pStore.createIndex('by_phone', 'phone', { unique: false });
      }
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

async function readLegacyV2Snapshot(): Promise<ClinicSnapshotPayload | null> {
  try {
    return await new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(LEGACY_DB_NAME, 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('clinic_kv')) {
          db.close();
          return resolve(null);
        }
        const tx = db.transaction('clinic_kv', 'readonly');
        const getReq = tx.objectStore('clinic_kv').get('snapshot_v2');
        getReq.onsuccess = () => {
          db.close();
          resolve((getReq.result as ClinicSnapshotPayload) ?? null);
        };
        getReq.onerror = () => {
          db.close();
          resolve(null);
        };
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function idbReadSnapshot(): Promise<ClinicSnapshotPayload | null> {
  try {
    const db = await openClinicDb();
    const v3 = await new Promise<ClinicSnapshotPayload | null>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve((req.result as ClinicSnapshotPayload) ?? null);
      req.onerror = () => resolve(null);
    });
    if (v3) return v3;
    const legacy = await readLegacyV2Snapshot();
    if (legacy) {
      await idbWriteSnapshot(legacy);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export async function idbWriteSnapshot(payload: ClinicSnapshotPayload): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([SNAPSHOT_STORE, PATIENTS_STORE], 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(payload, SNAPSHOT_KEY);
      const pStore = tx.objectStore(PATIENTS_STORE);
      for (const p of payload.patients.slice(0, 1000)) {
        pStore.put(p);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IndexedDB errors gracefully
  }
}

export async function idbReadBackups(): Promise<ClinicBackup[] | null> {
  try {
    const db = await openClinicDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(BACKUPS_KEY);
      req.onsuccess = () => resolve((req.result as ClinicBackup[]) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function idbWriteBackups(backups: ClinicBackup[]): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(backups.slice(0, 30), BACKUPS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbEnqueueOutbox(item: OutboxMutation): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.objectStore(OUTBOX_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbReadOutbox(): Promise<OutboxMutation[]> {
  try {
    const db = await openClinicDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      const req = tx.objectStore(OUTBOX_STORE).getAll();
      req.onsuccess = () => resolve((req.result as OutboxMutation[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function idbRemoveOutboxItem(id: string): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.objectStore(OUTBOX_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
