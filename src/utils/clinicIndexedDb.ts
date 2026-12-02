import { ClinicBackup, ClinicSnapshotPayload } from '../types/clinic';

const DB_NAME = 'minadental_idb_v2';
const DB_VERSION = 1;
const STORE_NAME = 'clinic_kv';
const SNAPSHOT_KEY = 'snapshot_v2';
const BACKUPS_KEY = 'backups_v2';

function openClinicDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function idbReadSnapshot(): Promise<ClinicSnapshotPayload | null> {
  try {
    const db = await openClinicDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve((req.result as ClinicSnapshotPayload) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function idbWriteSnapshot(payload: ClinicSnapshotPayload): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload, SNAPSHOT_KEY);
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
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(BACKUPS_KEY);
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
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(backups.slice(0, 25), BACKUPS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
