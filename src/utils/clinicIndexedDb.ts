import { ClinicBackup, ClinicSnapshotPayload, Patient } from '../types/clinic';

const LEGACY_DB_NAME = 'minadental_idb_v2';
const DB_NAME = 'minadental_idb_v3';
const DB_VERSION = 4;
const SNAPSHOT_STORE = 'clinic_kv';
const PATIENTS_STORE = 'patients_idx';
const PHONE_DIR_STORE = 'phone_directory';
const CALL_LOG_STORE = 'call_log';
const OUTBOX_STORE = 'sync_outbox';
const CONFLICTS_STORE = 'sync_conflicts';
const KEY_STORE = 'crypto_keys';
const DEVICE_KEY_ID = 'aes256gcm_local_key_v1';
const SNAPSHOT_KEY = 'snapshot_v3';
const BACKUPS_KEY = 'backups_v3';

export interface EncryptedLocalEnvelope {
  __enc: 'AES-256-GCM';
  v: 1;
  iv: string;
  ct: string;
}

export interface OutboxMutation {
  id: string;
  idempotencyKey?: string;
  method:
    | 'UPSERT'
    | 'DELETE'
    | 'CATALOGS'
    | 'INVENTORY_OPS'
    | 'EXTENDED_OPS'
    | 'ATTACHMENT_CREATE'
    | 'CONSENT_CREATE';
  entityType?: string;
  entityId?: string;
  expectedUpdatedAt?: string;
  payload: unknown;
  createdAt: number;
  ownerUid?: string | null;
  blockedReason?: 'forbidden' | 'delete_locked' | 'invalid';
  blockedAt?: number;
}

export interface SyncConflictItem {
  id: string;
  entityType: string;
  entityId: string;
  title: string;
  localPayload: Record<string, unknown>;
  serverPayload?: Record<string, unknown>;
  localExpectedUpdatedAt?: string;
  serverUpdatedAt?: string;
  conflictCode: string;
  message: string;
  createdAt: number;
}

export interface LocalCallerEntry {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  secondaryPhone?: string;
  familyRelation?: string;
  medicalAlerts?: string;
  updatedAt: number;
}

export interface LocalPhoneBucket {
  phoneKey: string;
  entries: LocalCallerEntry[];
  updatedAt: number;
}

export interface LocalCallLogItem {
  id: string;
  phone: string;
  phoneKey: string;
  direction: 'incoming' | 'outgoing';
  state: 'missed' | 'answered' | 'ended';
  durationSec: number;
  matchedPatientId?: string;
  matchedPatientName?: string;
  matchedFileNumber?: string;
  appointmentRequested?: boolean;
  timestamp: number;
}

export interface LocalStorageStats {
  supported: boolean;
  persisted: boolean;
  cachedPatients: number;
  cachedPhoneKeys: number;
  callLogsCount: number;
  pendingOutbox: number;
  blockedOutbox?: number;
  usageMb: number;
  quotaMb: number;
  encryptedAtRest?: boolean;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

let vaultLifetime = {};
export function captureClinicVaultGuard(scope: string) {
  if (!scope) throw Error('NO_CLINIC_SCOPE');
  const lifetime = vaultLifetime;
  const key = cachedDeviceKey;
  return () => lifetime === vaultLifetime && (!key || cachedDeviceKey === key);
}
let cachedDeviceKey: CryptoKey | null = null;

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function isEncryptedLocalEnvelope(val: unknown): val is EncryptedLocalEnvelope {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    obj.__enc === 'AES-256-GCM' &&
    obj.v === 1 &&
    typeof obj.iv === 'string' &&
    typeof obj.ct === 'string'
  );
}

export async function generateLocalAesGcmKey(): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto unavailable');
  }
  return subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function getOrCreateDeviceCryptoKey(db?: IDBDatabase): Promise<CryptoKey> {
  if (cachedDeviceKey) return cachedDeviceKey;
  const subtle = getSubtleCrypto();
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto unavailable');
  }
  const epoch=vaultLifetime;
  const database=db ?? await openClinicDb();
  const fresh=await generateLocalAesGcmKey();
  // Select or create in one transaction so two new tabs cannot overwrite the winning key.
  const key=await new Promise<CryptoKey>((resolve,reject)=>{
    const tx=database.transaction(KEY_STORE,'readwrite');
    const store=tx.objectStore(KEY_STORE);
    const req=store.get(DEVICE_KEY_ID);
    req.onsuccess=()=>{if(req.result===undefined) store.add(fresh,DEVICE_KEY_ID);};
    tx.oncomplete=()=>resolve(req.result ?? fresh);
    tx.onabort=()=>reject(tx.error);
  });
  if (epoch!==vaultLifetime) throw Error('DEVICE_KEY_EXPIRED');
  cachedDeviceKey=key;
  return key;
}

export async function encryptLocalRecordAesGcm<T>(
  value: T,
  explicitKey?: CryptoKey
): Promise<EncryptedLocalEnvelope> {
  const subtle = getSubtleCrypto();
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto unavailable');
  }
  const key = explicitKey || (await getOrCreateDeviceCryptoKey());
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    __enc: 'AES-256-GCM',
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptLocalRecordAesGcm<T>(
  raw: unknown,
  explicitKey?: CryptoKey
): Promise<T | null> {
  if (!isEncryptedLocalEnvelope(raw)) {
    return (raw as T) ?? null;
  }
  const subtle = getSubtleCrypto();
  if (!subtle) return null;
  try {
    const key = explicitKey || (await getOrCreateDeviceCryptoKey());
    const iv = base64ToBytes(raw.iv);
    const ct = base64ToBytes(raw.ct);
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
  } catch {
    return null;
  }
}

export async function hashPhoneKeyForLocalIndex(normalizedSuffix: string): Promise<string> {
  const subtle = getSubtleCrypto();
  if (!subtle) return `ph_${normalizedSuffix}`;
  const digest = await subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`minadental_phone_idx:${normalizedSuffix}`)
  );
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `ph_${hex.slice(0, 32)}`;
}

export function normalizePhoneSuffixKey(raw: string): string {
  const ascii = String(raw || '')
    .split('')
    .map((ch) => {
      const pIdx = PERSIAN_DIGITS.indexOf(ch);
      if (pIdx >= 0) return String(pIdx);
      const aIdx = ARABIC_DIGITS.indexOf(ch);
      if (aIdx >= 0) return String(aIdx);
      return ch;
    })
    .join('')
    .replace(/\D/g, '');
  if (!ascii) return '';
  // Normalize +98912..., 0098912..., 98912..., 0912... -> 912xxxxxxx (10-digit suffix)
  if (ascii.length >= 10) return ascii.slice(-10);
  return ascii;
}

function toCallerEntry(p: Patient): LocalCallerEntry {
  return {
    id: p.id,
    fileNumber: p.fileNumber,
    fullName: p.fullName,
    phone: p.phone,
    secondaryPhone: p.secondaryPhone,
    familyRelation: p.familyRelation,
    medicalAlerts: p.medicalAlerts,
    updatedAt: Date.now(),
  };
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
      if (!db.objectStoreNames.contains(PHONE_DIR_STORE)) {
        db.createObjectStore(PHONE_DIR_STORE, { keyPath: 'phoneKey' });
      }
      if (!db.objectStoreNames.contains(CALL_LOG_STORE)) {
        const cStore = db.createObjectStore(CALL_LOG_STORE, { keyPath: 'id' });
        cStore.createIndex('by_time', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CONFLICTS_STORE)) {
        db.createObjectStore(CONFLICTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE);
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

async function prepareEncryptedPhoneBuckets(
  db: IDBDatabase,
  key: CryptoKey,
  pList: Patient[]
): Promise<Array<{ phoneKey: string } & EncryptedLocalEnvelope>> {
  const buckets = new Map<string, Map<string, LocalCallerEntry>>();
  for (const p of pList) {
    const entry = toCallerEntry(p);
    const keys = [
      normalizePhoneSuffixKey(p.phone),
      normalizePhoneSuffixKey(p.secondaryPhone || ''),
    ].filter((k) => k.length >= 7);
    for (const rawKey of keys) {
      const hashedKey = await hashPhoneKeyForLocalIndex(rawKey);
      let byId = buckets.get(hashedKey);
      if (!byId) {
        byId = new Map();
        buckets.set(hashedKey, byId);
      }
      byId.set(entry.id, entry);
    }
  }

  const out: Array<{ phoneKey: string } & EncryptedLocalEnvelope> = [];
  for (const [hashedKey, byId] of buckets.entries()) {
    const existingRaw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(PHONE_DIR_STORE, 'readonly');
      const req = tx.objectStore(PHONE_DIR_STORE).get(hashedKey);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    const existing = existingRaw
      ? await decryptLocalRecordAesGcm<LocalPhoneBucket>(existingRaw, key)
      : null;
    const merged = new Map<string, LocalCallerEntry>();
    for (const e of existing?.entries ?? []) {
      merged.set(e.id, e);
    }
    byId.forEach((e, id) => merged.set(id, e));
    const bucket: LocalPhoneBucket = {
      phoneKey: hashedKey,
      entries: Array.from(merged.values()),
      updatedAt: Date.now(),
    };
    const enc = await encryptLocalRecordAesGcm(bucket, key);
    out.push({ phoneKey: hashedKey, ...enc });
  }
  return out;
}

export async function idbReadSnapshot(): Promise<ClinicSnapshotPayload | null> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (raw) {
      const decrypted = await decryptLocalRecordAesGcm<ClinicSnapshotPayload>(raw, key);
      if (decrypted) return decrypted;
    }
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
    const key = await getOrCreateDeviceCryptoKey(db);
    const encSnapshot = await encryptLocalRecordAesGcm(payload, key);
    const slice = payload.patients.slice(0, 1500);
    const encPatients = await Promise.all(
      slice.map(async (p) => {
        const enc = await encryptLocalRecordAesGcm(p, key);
        return { id: p.id, ...enc };
      })
    );
    const encPhoneBuckets = await prepareEncryptedPhoneBuckets(db, key, slice);

    await new Promise<void>((resolve) => {
      const tx = db.transaction([SNAPSHOT_STORE, PATIENTS_STORE, PHONE_DIR_STORE], 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(encSnapshot, SNAPSHOT_KEY);
      const pStore = tx.objectStore(PATIENTS_STORE);
      for (const encP of encPatients) {
        pStore.put(encP);
      }
      const dirStore = tx.objectStore(PHONE_DIR_STORE);
      for (const b of encPhoneBuckets) {
        dirStore.put(b);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IndexedDB errors gracefully
  }
}

/**
 * Incrementally caches patients fetched via cloud search, pagination, or dossier hydration
 * into the device's AES-256-GCM encrypted local IndexedDB store.
 */
export async function idbUpsertPatientsLocalCache(list: Patient[]): Promise<void> {
  if (!list.length) return;
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const encPatients = await Promise.all(
      list.map(async (p) => {
        const enc = await encryptLocalRecordAesGcm(p, key);
        return { id: p.id, ...enc };
      })
    );
    const encPhoneBuckets = await prepareEncryptedPhoneBuckets(db, key, list);
    await new Promise<void>((resolve) => {
      const tx = db.transaction([PATIENTS_STORE, PHONE_DIR_STORE], 'readwrite');
      const pStore = tx.objectStore(PATIENTS_STORE);
      for (const encP of encPatients) {
        pStore.put(encP);
      }
      const dirStore = tx.objectStore(PHONE_DIR_STORE);
      for (const b of encPhoneBuckets) {
        dirStore.put(b);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

/**
 * Removes a patient record from the device's local IndexedDB cache when an optimistic
 * creation is rejected by the server (conflict / forbidden).
 */
export async function idbRemovePatientLocalCache(patientId: string): Promise<void> {
  if (!patientId) return;
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([PATIENTS_STORE], 'readwrite');
      tx.objectStore(PATIENTS_STORE).delete(patientId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

/**
 * Sub-millisecond O(1) Caller ID lookup from the encrypted local device IndexedDB `phone_directory`.
 */
export async function idbLookupCallerByPhone(rawPhone: string): Promise<LocalCallerEntry[]> {
  const normKey = normalizePhoneSuffixKey(rawPhone);
  if (normKey.length < 7) return [];
  try {
    const db = await openClinicDb();
    const cryptoKey = await getOrCreateDeviceCryptoKey(db);
    const hashedKey = await hashPhoneKeyForLocalIndex(normKey);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(PHONE_DIR_STORE, 'readonly');
      const req = tx.objectStore(PHONE_DIR_STORE).get(hashedKey);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (raw) {
      const decrypted = await decryptLocalRecordAesGcm<LocalPhoneBucket>(raw, cryptoKey);
      return decrypted?.entries ?? [];
    }
    // Fallback for any pre-encryption legacy key
    const legacyRaw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(PHONE_DIR_STORE, 'readonly');
      const req = tx.objectStore(PHONE_DIR_STORE).get(normKey);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    const legacyDecrypted = legacyRaw
      ? await decryptLocalRecordAesGcm<LocalPhoneBucket>(legacyRaw, cryptoKey)
      : null;
    return legacyDecrypted?.entries ?? [];
  } catch {
    return [];
  }
}

export async function idbAppendCallLog(item: LocalCallLogItem): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(item, key);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readwrite');
      tx.objectStore(CALL_LOG_STORE).put({ id: item.id, timestamp: item.timestamp, ...enc });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbReadCallLogs(limit = 40): Promise<LocalCallLogItem[]> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const rawItems = await new Promise<unknown[]>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readonly');
      const req = tx.objectStore(CALL_LOG_STORE).getAll();
      req.onsuccess = () => resolve((req.result as unknown[]) ?? []);
      req.onerror = () => resolve([]);
    });
    const decrypted = await Promise.all(
      rawItems.map((r) => decryptLocalRecordAesGcm<LocalCallLogItem>(r, key))
    );
    return decrypted
      .filter((x): x is LocalCallLogItem => Boolean(x))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function idbClearCallLogs(): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readwrite');
      tx.objectStore(CALL_LOG_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function requestPersistentLocalStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getLocalCacheStats(): Promise<LocalStorageStats> {
  const empty: LocalStorageStats = {
    supported: typeof indexedDB !== 'undefined',
    persisted: false,
    cachedPatients: 0,
    cachedPhoneKeys: 0,
    callLogsCount: 0,
    pendingOutbox: 0,
    blockedOutbox: 0,
    usageMb: 0,
    quotaMb: 0,
    encryptedAtRest: Boolean(getSubtleCrypto()),
  };
  if (typeof indexedDB === 'undefined') return empty;
  try {
    const [db, persisted, est, outboxStatus] = await Promise.all([
      openClinicDb(),
      navigator.storage?.persisted?.().catch(() => false) ?? Promise.resolve(false),
      navigator.storage?.estimate?.().catch(() => ({ usage: 0, quota: 0 })) ??
        Promise.resolve({ usage: 0, quota: 0 }),
      idbReadOutboxStatus(),
    ]);
    const counts = await new Promise<{
      patients: number;
      phones: number;
      calls: number;
    }>((resolve) => {
      const tx = db.transaction([PATIENTS_STORE, PHONE_DIR_STORE, CALL_LOG_STORE], 'readonly');
      const rP = tx.objectStore(PATIENTS_STORE).count();
      const rPh = tx.objectStore(PHONE_DIR_STORE).count();
      const rC = tx.objectStore(CALL_LOG_STORE).count();
      tx.oncomplete = () =>
        resolve({
          patients: rP.result || 0,
          phones: rPh.result || 0,
          calls: rC.result || 0,
        });
      tx.onerror = () => resolve({ patients: 0, phones: 0, calls: 0 });
    });
    return {
      supported: true,
      persisted: Boolean(persisted),
      cachedPatients: counts.patients,
      cachedPhoneKeys: counts.phones,
      callLogsCount: counts.calls,
      pendingOutbox: outboxStatus.pending,
      blockedOutbox: outboxStatus.blocked,
      usageMb: Math.round(((est.usage || 0) / (1024 * 1024)) * 100) / 100,
      quotaMb: Math.round(((est.quota || 0) / (1024 * 1024)) * 10) / 10,
      encryptedAtRest: true,
    };
  } catch {
    return empty;
  }
}

export async function idbReadBackups(): Promise<ClinicBackup[] | null> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(BACKUPS_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (!raw) return null;
    return await decryptLocalRecordAesGcm<ClinicBackup[]>(raw, key);
  } catch {
    return null;
  }
}

export async function idbWriteBackups(backups: ClinicBackup[]): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(backups.slice(0, 30), key);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(enc, BACKUPS_KEY);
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
    const key = await getOrCreateDeviceCryptoKey(db);
    const enriched: OutboxMutation = {
      ...item,
      idempotencyKey: item.idempotencyKey || `outbox-${item.id}-${item.createdAt}`,
    };
    const enc = await encryptLocalRecordAesGcm(enriched, key);
    await new Promise<void>((resolve,reject) => {
      const tx = db.transaction([OUTBOX_STORE,SNAPSHOT_STORE], 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(crypto.randomUUID(), 'queue-generation');
      tx.objectStore(OUTBOX_STORE).put({ id: enriched.id, ...enc });
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error("OUTBOX_ABORT"));
    });
  } catch (error) {
    throw error;
  }
}

export async function idbEnqueueOutboxBatch(items: OutboxMutation[]): Promise<number> {
  if (!items.length) return 0;
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const encryptedEntries: Array<{ id: string } & EncryptedLocalEnvelope> = [];
    const chunkSize = 100;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const encChunk = await Promise.all(
        chunk.map(async (item) => {
          const enriched: OutboxMutation = {
            ...item,
            idempotencyKey: item.idempotencyKey || `outbox-${item.id}-${item.createdAt}`,
          };
          const enc = await encryptLocalRecordAesGcm(enriched, key);
          return { id: enriched.id, ...enc };
        })
      );
      encryptedEntries.push(...encChunk);
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([OUTBOX_STORE,SNAPSHOT_STORE], 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(crypto.randomUUID(), 'queue-generation');
      const store = tx.objectStore(OUTBOX_STORE);
      for (const entry of encryptedEntries) {
        store.put(entry);
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Outbox batch enqueue failed'));
    });
    return encryptedEntries.length;
  } catch {
    return 0;
  }
}

export async function idbReadOutbox(): Promise<OutboxMutation[]> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const rawItems = await new Promise<unknown[]>((resolve) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      const req = tx.objectStore(OUTBOX_STORE).getAll();
      req.onsuccess = () => resolve((req.result as unknown[]) ?? []);
      req.onerror = () => resolve([]);
    });
    const decrypted = await Promise.all(
      rawItems.map((r) => decryptLocalRecordAesGcm<OutboxMutation>(r, key))
    );
    return decrypted.filter((x): x is OutboxMutation => Boolean(x));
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

export function summarizeOutboxItems(items: OutboxMutation[]): {
  pending: number;
  blocked: number;
  unassigned: number;
} {
  let pending = 0;
  let blocked = 0;
  let unassigned = 0;
  for (const item of items) {
    if (item.blockedReason) {
      blocked += 1;
    } else if (item.ownerUid === null) {
      unassigned += 1;
    } else {
      pending += 1;
    }
  }
  return { pending, blocked, unassigned };
}

export async function idbReadOutboxSnapshot(): Promise<{
  pending: number;
  blocked: number;
  unassigned: number;
  generation: string | null;
}> {
  const db = await openClinicDb();
  const key = await getOrCreateDeviceCryptoKey(db);
  const snapshot = await new Promise<{items:unknown[];generation:string|null}>((resolve,reject)=>{
    const tx = db.transaction([OUTBOX_STORE,SNAPSHOT_STORE],'readonly');
    const rows = tx.objectStore(OUTBOX_STORE).getAll();
    const stamp = tx.objectStore(SNAPSHOT_STORE).get('queue-generation');
    tx.oncomplete = () => resolve({items:rows.result,generation:stamp.result ?? null});
    tx.onabort = () => reject(tx.error ?? Error('QUEUE_READ_FAILED'));
  });
  const entries = await Promise.all(snapshot.items.map(r=>decryptLocalRecordAesGcm<OutboxMutation>(r,key)));
  const valid = entries.filter((x):x is OutboxMutation=>Boolean(x));
  if (valid.length !== entries.length) throw Error('QUEUE_UNREADABLE');
  return {...summarizeOutboxItems(valid),generation:snapshot.generation};
}

export async function idbReadOutboxStatus(): Promise<{
  pending: number;
  blocked: number;
  unassigned: number;
}> {
  const { pending, blocked, unassigned } = await idbReadOutboxSnapshot();
  return { pending, blocked, unassigned };
}

export async function idbBlockOutboxItem(
  item: OutboxMutation,
  reason: 'forbidden' | 'delete_locked' | 'invalid'
): Promise<boolean> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const blockedEntry: OutboxMutation = {
      ...item,
      idempotencyKey: item.idempotencyKey || `outbox-${item.id}-${item.createdAt}`,
      blockedReason: reason,
      blockedAt: Date.now(),
    };
    const enc = await encryptLocalRecordAesGcm(blockedEntry, key);
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.objectStore(OUTBOX_STORE).put({ id: blockedEntry.id, ...enc });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function idbUpsertConflict(item: SyncConflictItem): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(item, key);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CONFLICTS_STORE, 'readwrite');
      tx.objectStore(CONFLICTS_STORE).put({ id: item.id, ...enc });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbReadConflicts(): Promise<SyncConflictItem[]> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const rawItems = await new Promise<unknown[]>((resolve) => {
      const tx = db.transaction(CONFLICTS_STORE, 'readonly');
      const req = tx.objectStore(CONFLICTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as unknown[]) ?? []);
      req.onerror = () => resolve([]);
    });
    const decrypted = await Promise.all(
      rawItems.map((r) => decryptLocalRecordAesGcm<SyncConflictItem>(r, key))
    );
    return decrypted
      .filter((x): x is SyncConflictItem => Boolean(x))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function idbRemoveConflict(id: string): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CONFLICTS_STORE, 'readwrite');
      tx.objectStore(CONFLICTS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbReadPatientAttachmentsLocal(
  patientId: string
): Promise<import('../types/clinic').PatientAttachment[]> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(`att_${patientId}`);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (!raw) return [];
    const decrypted = await decryptLocalRecordAesGcm<
      import('../types/clinic').PatientAttachment[]
    >(raw, key);
    return decrypted ?? [];
  } catch {
    return [];
  }
}

export async function idbSavePatientAttachmentsLocal(
  patientId: string,
  list: import('../types/clinic').PatientAttachment[]
): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(list.slice(0, 80), key);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(enc, `att_${patientId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbReadPatientConsentsLocal(
  patientId: string
): Promise<import('../types/clinic').PatientConsent[]> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(`con_${patientId}`);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (!raw) return [];
    const decrypted = await decryptLocalRecordAesGcm<
      import('../types/clinic').PatientConsent[]
    >(raw, key);
    return decrypted ?? [];
  } catch {
    return [];
  }
}

export async function idbSavePatientConsentsLocal(
  patientId: string,
  list: import('../types/clinic').PatientConsent[]
): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(list.slice(0, 60), key);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(enc, `con_${patientId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

/**
 * Cryptographic & storage remote wipe: destroys the device AES-256-GCM key, clears all
 * IndexedDB object stores, deletes legacy DB, and scrubs local clinical storage keys.
 */
export async function idbRemoteWipeAll(): Promise<{
  wipedStores: string[];
  keyDestroyed: boolean;
  wipedAtIso: string;
}> {
  vaultLifetime = {};
  cachedDeviceKey = null;
  const wipedStores: string[] = [];

  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openClinicDb();
      const targetStores = [
        SNAPSHOT_STORE,
        PATIENTS_STORE,
        PHONE_DIR_STORE,
        CALL_LOG_STORE,
        OUTBOX_STORE,
        CONFLICTS_STORE,
        KEY_STORE,
      ].filter((s) => db.objectStoreNames.contains(s));

      await new Promise<void>((resolve) => {
        const tx = db.transaction(targetStores, 'readwrite');
        for (const s of targetStores) {
          tx.objectStore(s).clear();
          wipedStores.push(s);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
      try {
        indexedDB.deleteDatabase(LEGACY_DB_NAME);
      } catch {
        // ignore
      }
    } catch {
      // ignore
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && /minadental|clinic|staff/i.test(k)) {
          keysToDelete.push(k);
        }
      }
      for (const k of keysToDelete) {
        localStorage.removeItem(k);
      }
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
  } catch {
    // ignore
  }

  return {
    wipedStores,
    keyDestroyed: cachedDeviceKey === null,
    wipedAtIso: new Date().toISOString(),
  };
}

type FinancialIntent = { operationKind:'upsert'|'delete'; operationId:string; entityId:string; scope:string };
export function financialIntents(scope:string) {
  const slot='pending-finance:'+scope;
  const readPendingFinancialIntent=async()=>{
    if(!scope) throw Error('FINANCIAL_SESSION_CHANGED');
    const db=await openClinicDb();
    const key=await getOrCreateDeviceCryptoKey(db);
    const row=await new Promise<EncryptedLocalEnvelope|undefined>((resolve,reject)=>{
      const tx=db.transaction(SNAPSHOT_STORE,'readonly');
      const req=tx.objectStore(SNAPSHOT_STORE).get(slot);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
    if(!row) return null;
    const result=await decryptLocalRecordAesGcm<FinancialIntent>(row,key);
    if(!result || result.scope!==scope || !result.entityId || !result.operationId ||
      !['upsert','delete'].includes(result.operationKind)) throw Error('FINANCIAL_INTENT_INVALID');
    return result;
  };
  const beginFinancialIntent=async(entityId:string,operationKind:FinancialIntent['operationKind'])=>{
    if(!scope) throw Error('FINANCIAL_SESSION_CHANGED');
    const db=await openClinicDb();
    const intent={scope,entityId,operationKind,operationId:crypto.randomUUID()};
    const envelope=await encryptLocalRecordAesGcm(intent,await getOrCreateDeviceCryptoKey(db));
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(SNAPSHOT_STORE,'readwrite');
      tx.objectStore(SNAPSHOT_STORE).add({...envelope,operationId:intent.operationId},slot);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    });
    return intent;
  };
  const closeFinancialIntent=async(operationId:string)=>{
    if(!scope || !operationId) throw Error('FINANCIAL_SESSION_CHANGED');
    const db=await openClinicDb();
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(SNAPSHOT_STORE,'readwrite');
      const store=tx.objectStore(SNAPSHOT_STORE);
      const req=store.get(slot);
      req.onsuccess=()=>{
        if(req.result?.operationId!==operationId) return tx.abort();
        store.delete(slot);
      };
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error ?? Error('INTENT_CHANGED'));
    });
  };
  return {beginFinancialIntent,readPendingFinancialIntent,closeFinancialIntent};
}
