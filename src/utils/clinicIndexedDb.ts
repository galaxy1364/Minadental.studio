import type { ClinicBackup, ClinicSnapshotPayload, Patient } from '../types/clinic';
import { cacheScopeForActor } from '../lib/clinicCacheScope.mjs';
import { isLeaseFresh, canRenewLease } from '../lib/clinicSessionLease.mjs';
import {
  createVaultHeader,
  unlockVaultHeader,
  deriveVaultIndexKey,
} from '../lib/clinicVault.mjs';
import { outboxStatus, replayableOutbox } from '../lib/offlineOutboxPolicy.mjs';
import {
  outboxToken,
  encodeQueuedRow,
  encodeExistingQueuedRow,
  decodeQueuedRow,
  legacyRecoveryCount,
} from '../lib/encryptedOutboxPolicy.mjs';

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

export const LOCAL_CACHE_CAPS = {
  patientsIndexed: Number.POSITIVE_INFINITY, // Subject to device storage quota.
  backupsStored: 30,
  attachmentsPerPatient: 80,
  consentsPerPatient: 60,
} as const;

export interface EncryptedLocalEnvelope {
  __enc: 'AES-256-GCM';
  v: 1;
  iv: string;
  ct: string;
}

export interface OutboxMutation {
  id: string;
  /** Token of the encrypted row read by this flush, never a server revision. */
  queueVersion?: string;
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
  vaultScope?: string;
  revision?: string;
  storageKey?: string;
  blockedReason?: 'forbidden' | 'delete_locked' | 'invalid';
  blockedAt?: number;
  attempts?: number;
  nextRetryAt?: number;
  lastError?: string;
}

export const MAX_OUTBOX_RETRIES = 8;

export interface OutboxRetryDecision {
  action: 'halt_queue' | 'block_invalid' | 'schedule_retry';
  nextAttempts: number;
  nextRetryAt?: number;
  delayMs?: number;
  reason: string;
}

function deterministicJitterMs(seedText: string, maxJitterMs: number): number {
  if (maxJitterMs <= 0) return 0;
  let hash = 0x811c9dc5;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % (maxJitterMs + 1);
}

/**
 * Classifies an outbox flush error deterministically:
 * - Auth / offline / connection-level drops halt the current flush cycle without wasting retries.
 * - Permanent client payload errors (400/404/422) quarantine the single item as `invalid` so the queue never stalls.
 * - Transient HTTP errors (408/429/5xx) schedule exponential backoff + deterministic jitter and allow independent items to continue.
 */
export function computeOutboxRetryDecision(
  item: OutboxMutation,
  errInfo: { status?: number; message?: string },
  nowMs = Date.now(),
  maxRetries = MAX_OUTBOX_RETRIES
): OutboxRetryDecision {
  const msg = String(errInfo.message || 'UNKNOWN_ERROR').slice(0, 240);
  const status = errInfo.status;
  const currentAttempts = Math.max(0, Number(item.attempts || 0));
  const nextAttempts = currentAttempts + 1;

  // Missing session token, 401 auth expiration, or network/timeout errors should halt the queue until connectivity/auth recovers.
  if (
    status === 401 ||
    msg === 'NO_ID_TOKEN' ||
    /failed to fetch|networkerror|load failed|زمان مجاز|timeout|offline/i.test(msg) ||
    status === undefined
  ) {
    return {
      action: 'halt_queue',
      nextAttempts: currentAttempts,
      reason: msg,
    };
  }

  // Permanent payload/route rejection: quarantine this single item so valid queued mutations keep syncing.
  if (status === 400 || status === 404 || status === 405 || status === 413 || status === 415 || status === 422) {
    return {
      action: 'block_invalid',
      nextAttempts,
      reason: msg,
    };
  }

  // Transient server/rate-limit error: exponential backoff with bounded deterministic jitter.
  if (nextAttempts >= maxRetries) {
    return {
      action: 'block_invalid',
      nextAttempts,
      reason: `تعداد تلاش مجاز به پایان رسید: ${msg}`,
    };
  }

  const baseDelayMs = Math.min(5 * 60_000, 1_500 * Math.pow(2, Math.max(0, nextAttempts - 1)));
  const jitterMs = deterministicJitterMs(`${item.id}:${nextAttempts}:${item.createdAt}`, Math.min(3_000, Math.floor(baseDelayMs * 0.25)));
  const delayMs = baseDelayMs + jitterMs;
  return {
    action: 'schedule_retry',
    nextAttempts,
    delayMs,
    nextRetryAt: nowMs + delayMs,
    reason: msg,
  };
}

export interface SyncConflictItem {
  ownerUid?: string | null;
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
  const storage = db ?? await openClinicDb();
  // Generate outside the transaction. Read and initialize in one serialized transaction.
  const candidate = await generateLocalAesGcmKey();
  const selected = await new Promise<CryptoKey>((resolve, reject) => {
    const tx = storage.transaction(KEY_STORE, 'readwrite');
    const keys = tx.objectStore(KEY_STORE);
    const request = keys.get(DEVICE_KEY_ID);
    let key: CryptoKey;
    request.onsuccess = () => {
      key = request.result ?? candidate;
      if (!request.result) keys.add(key, DEVICE_KEY_ID);
    };
    tx.oncomplete = () => resolve(key);
    tx.onabort = tx.onerror = () => reject(new Error('DEVICE_KEY_STORAGE_FAILED'));
  });
  cachedDeviceKey = selected;
  return selected;
}

export async function encryptLocalRecordAesGcm<T>(
  value: T,
  explicitKey?: CryptoKey
): Promise<EncryptedLocalEnvelope> {
  const subtle = getSubtleCrypto();
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto unavailable');
  }
  if (!explicitKey && !cachedDeviceKey) {
    throw new Error('DEVICE_KEY_NOT_INITIALIZED');
  }
  const key = explicitKey || cachedDeviceKey!;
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

// An unassigned pre-upgrade cache is never assigned to the first person to log in.
let deviceSessionRevision = 0;
let deviceActor: string | null | undefined;
export function setDeviceCacheActor(uid: string | null) {
  const next = uid?.trim() || null;
  if (next !== deviceActor) deviceSessionRevision++;
  deviceActor = next;
}
function deviceKey(key: string, actor: string | null | undefined): IDBValidKey {
  if (actor === null || actor !== deviceActor) throw new Error('DEVICE_SESSION_CHANGED');
  return actor === undefined ? key : [actor, key];
}

async function prepareEncryptedPhoneBuckets(
  db: IDBDatabase,
  key: CryptoKey,
  pList: Patient[], actor: typeof deviceActor
): Promise<Array<{ phoneKey: string } & EncryptedLocalEnvelope>> {
  const buckets = new Map<string, Map<string, LocalCallerEntry>>();
  // Bound WebCrypto work on mobile. Preserve order for shared family phone numbers.
  const batchSize = 64;
  for (let start = 0; start < pList.length; start += batchSize) {
    const batch = await Promise.all(pList.slice(start, start + batchSize).map(async p => {
      const keys = [normalizePhoneSuffixKey(p.phone), normalizePhoneSuffixKey(p.secondaryPhone || '')]
        .filter(k => k.length >= 7);
      return { entry: toCallerEntry(p), hashes: await Promise.all(keys.map(hashPhoneKeyForLocalIndex)) };
    }));
    for (const { entry, hashes } of batch) {
      for (const hashedKey of hashes) {
        const byId = buckets.get(hashedKey) ?? new Map<string, LocalCallerEntry>();
        byId.set(entry.id, entry);
        buckets.set(hashedKey, byId);
      }
    }
  }

  const out: Array<{ phoneKey: string } & EncryptedLocalEnvelope> = [];
  const entries = Array.from(buckets.entries());
  for (let start = 0; start < entries.length; start += batchSize) {
    const group = entries.slice(start, start + batchSize);
    // Queue all reads synchronously before yielding, including on Safari.
    const records = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(PHONE_DIR_STORE, 'readonly');
      const store = tx.objectStore(PHONE_DIR_STORE);
      const requests = group.map(([hash]) => store.get(deviceKey(hash, actor)));
      tx.oncomplete = () => resolve(requests.map(request => request.result));
      tx.onabort = tx.onerror = () => reject(new Error('PHONE_DIRECTORY_READ_FAILED'));
    });
    const encrypted = await Promise.all(group.map(async ([phoneKey, byId], index) => {
      const raw = records[index];
      const existing = raw ? await decryptLocalRecordAesGcm<LocalPhoneBucket>(raw, key) : null;
      if (raw && !existing) throw new Error('PHONE_DIRECTORY_DECRYPT_FAILED');
      const merged = new Map<string, LocalCallerEntry>();
      for (const e of existing?.entries ?? []) merged.set(e.id, e);
      byId.forEach((e, id) => merged.set(id, e));
      const bucket: LocalPhoneBucket = { phoneKey, entries: Array.from(merged.values()), updatedAt: Date.now() };
      return { phoneKey, ...await encryptLocalRecordAesGcm(bucket, key) };
    }));
    out.push(...encrypted);
  }
  return out;
}

export async function idbReadSnapshot(actor = deviceActor): Promise<ClinicSnapshotPayload | null> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(deviceKey(SNAPSHOT_KEY, actor));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (raw) {
      const decrypted = await decryptLocalRecordAesGcm<ClinicSnapshotPayload>(raw, key);
      if (decrypted && actor === deviceActor) return decrypted;
    }
    if (actor !== undefined || deviceActor !== undefined) return null;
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

// Keep writes from this page in request order, even when the older snapshot is larger.
let snapshotTail: Promise<boolean> = Promise.resolve(true);
let wipeEpoch = 0;
let snapshotWiping = false;
export async function idbWriteSnapshot(payload: ClinicSnapshotPayload, actor = deviceActor): Promise<boolean> {
  if (snapshotWiping || actor === null || actor !== deviceActor) return false;
  const epoch = wipeEpoch;
  const run = () => epoch === wipeEpoch ? persistClinicSnapshot(payload, epoch, actor) : false;
  snapshotTail = snapshotTail.then(run, run);
  return snapshotTail;
}

async function persistClinicSnapshot(payload: ClinicSnapshotPayload, epoch: number, actor: typeof deviceActor): Promise<boolean> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const encSnapshot = await encryptLocalRecordAesGcm(payload, key);
    // The batch size limits concurrent encryption, never patient coverage.
    const encPatients: Array<{id:string} & EncryptedLocalEnvelope> = [];
    for (let offset = 0; offset < payload.patients.length; offset += 64) {
      if (epoch !== wipeEpoch) return false;
      const batch = payload.patients.slice(offset, offset + 64);
      encPatients.push(...await Promise.all(batch.map(async patient => ({
        id: patient.id, ...await encryptLocalRecordAesGcm(patient, key),
      }))));
    }
    const encPhoneBuckets = await prepareEncryptedPhoneBuckets(db, key, payload.patients, actor);
    if (epoch !== wipeEpoch) return false;

    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([SNAPSHOT_STORE, PATIENTS_STORE, PHONE_DIR_STORE], 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
      try {
        tx.objectStore(SNAPSHOT_STORE).put(encSnapshot, deviceKey(SNAPSHOT_KEY, actor));
        const patients = tx.objectStore(PATIENTS_STORE);
        for (const row of encPatients) patients.put({...row, id: deviceKey(row.id, actor)});
        const phones = tx.objectStore(PHONE_DIR_STORE);
        for (const row of encPhoneBuckets) phones.put({...row, phoneKey: deviceKey(row.phoneKey, actor)});
      } catch {
        // A synchronous put failure does not automatically abort earlier queued writes.
        try { tx.abort(); } catch { resolve(false); }
      }
    });
  } catch {
    return false;
  }
}

/**
 * Incrementally caches patients fetched via cloud search, pagination, or dossier hydration
 * into the device's AES-256-GCM encrypted local IndexedDB store.
 */
export async function idbUpsertPatientsLocalCache(list: Patient[], actor = deviceActor): Promise<void> {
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
    const encPhoneBuckets = await prepareEncryptedPhoneBuckets(db, key, list, actor);
    await new Promise<void>((resolve) => {
      const tx = db.transaction([PATIENTS_STORE, PHONE_DIR_STORE], 'readwrite');
      const pStore = tx.objectStore(PATIENTS_STORE);
      for (const encP of encPatients) {
        pStore.put({...encP, id: deviceKey(encP.id, actor)});
      }
      const dirStore = tx.objectStore(PHONE_DIR_STORE);
      for (const b of encPhoneBuckets) {
        dirStore.put({...b, phoneKey: deviceKey(b.phoneKey, actor)});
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
export async function idbRemovePatientLocalCache(patientId: string, actor = deviceActor): Promise<void> {
  if (!patientId) return;
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([PATIENTS_STORE], 'readwrite');
      tx.objectStore(PATIENTS_STORE).delete(deviceKey(patientId, actor));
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
export async function idbLookupCallerByPhone(rawPhone: string, actor = deviceActor): Promise<LocalCallerEntry[]> {
  const normKey = normalizePhoneSuffixKey(rawPhone);
  if (normKey.length < 7) return [];
  try {
    const db = await openClinicDb();
    const cryptoKey = await getOrCreateDeviceCryptoKey(db);
    const hashedKey = await hashPhoneKeyForLocalIndex(normKey);
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(PHONE_DIR_STORE, 'readonly');
      const req = tx.objectStore(PHONE_DIR_STORE).get(deviceKey(hashedKey, actor));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (raw) {
      const decrypted = await decryptLocalRecordAesGcm<LocalPhoneBucket>(raw, cryptoKey);
      return actor === deviceActor ? decrypted?.entries ?? [] : [];
    }
    if (actor !== undefined || deviceActor !== undefined) return [];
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

export async function idbAppendCallLog(item: LocalCallLogItem, actor = deviceActor): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(item, key);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readwrite');
      tx.objectStore(CALL_LOG_STORE).put({ id: deviceKey(item.id, actor), timestamp: item.timestamp, ...enc });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbReadCallLogs(limit = 40, actor = deviceActor): Promise<LocalCallLogItem[]> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const rawItems = await new Promise<unknown[]>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readonly');
      if (actor === null || actor !== deviceActor) return resolve([]);
      const req = tx.objectStore(CALL_LOG_STORE).getAll(actor === undefined
        ? IDBKeyRange.upperBound([], true) : IDBKeyRange.bound([actor], [actor, []]));
      req.onsuccess = () => resolve((req.result as unknown[]) ?? []);
      req.onerror = () => resolve([]);
    });
    const decrypted = await Promise.all(
      rawItems.map((r) => decryptLocalRecordAesGcm<LocalCallLogItem>(r, key))
    );
    if (actor !== deviceActor) return [];
    return decrypted
      .filter((x): x is LocalCallLogItem => Boolean(x))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function idbClearCallLogs(actor = deviceActor): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readwrite');
      if (actor === null || actor !== deviceActor) return resolve();
      tx.objectStore(CALL_LOG_STORE).delete(actor === undefined
        ? IDBKeyRange.upperBound([], true) : IDBKeyRange.bound([actor], [actor, []]));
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

// A new login can reuse the same UID. Bind pending work to this session,
// including the lease when present, while retaining device-only callers.
function captureBackupSession(actor: typeof deviceActor): () => boolean {
  const revision = deviceSessionRevision;
  const grant = cacheGrant;
  return () =>
    actor !== null && actor === deviceActor && revision === deviceSessionRevision &&
    grant === cacheGrant &&
    (!grant || (grant.actorUid === actor && getClinicCacheScope() === grant.scope));
}

export async function idbReadBackups(actor = deviceActor): Promise<ClinicBackup[] | null> {
  const current = captureBackupSession(actor);
  try {
    if (!current()) return null;
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    if (!current()) return null;
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(deviceKey(BACKUPS_KEY, actor));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (!raw) return null;
    const result = await decryptLocalRecordAesGcm<ClinicBackup[]>(raw, key);
    return current() ? result : null;
  } catch {
    return null;
  }
}

export async function idbWriteBackups(backups: ClinicBackup[], actor = deviceActor): Promise<boolean> {
  const current = captureBackupSession(actor);
  try {
    if (!current()) return false;
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    if (backups.length > LOCAL_CACHE_CAPS.backupsStored) {
      console.warn(
        `[idb] Local backups cap reached (${backups.length} > ${LOCAL_CACHE_CAPS.backupsStored}); oldest local entries trimmed.`
      );
    }
    const enc = await encryptLocalRecordAesGcm(backups.slice(0, LOCAL_CACHE_CAPS.backupsStored), key);
    if (!current()) return false;
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(enc, deviceKey(BACKUPS_KEY, actor));
      tx.oncomplete = () => resolve(current());
      tx.onabort = tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

// Active actor scope for outbox isolation (DB03/DB04/DB05).
// undefined = legacy unscoped callers; null = signed-out; string = active actor UID.
let activeOutboxOwnerUid: string | null | undefined = undefined;

let outboxSessionEpoch = 0;

export function setOutboxActiveOwnerUid(ownerUid: string | null | undefined): void {
  const normalized = ownerUid === undefined ? undefined : ownerUid?.trim() || null;
  if (normalized !== activeOutboxOwnerUid) outboxSessionEpoch++;
  activeOutboxOwnerUid = normalized;
}

export function getOutboxActiveOwnerUid(): string | null | undefined {
  return activeOutboxOwnerUid;
}

function queueEpochKey(owner?: string | null): string {
  return `queueEpoch:${owner ?? '__global__'}`;
}

function nextQueueEpochToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function idbEnqueueOutbox(
  item: OutboxMutation,
  ownerUid?: string | null,
  expectedScope?: string
): Promise<boolean> {
  if (expectedScope !== undefined) {
    return enqueueVaultOutbox(item, ownerUid ?? null, expectedScope);
  }
  const activeGrant = activeUnlockedVaultGrant();
  if (activeGrant) {
    const resolved =
      ownerUid !== undefined
        ? ownerUid
        : item.ownerUid !== undefined
        ? item.ownerUid
        : readCurrentVaultActor() ?? cacheGrant?.actorUid ?? null;
    return enqueueVaultOutbox(item, resolved, activeGrant.scope);
  }
  try {
    if (activeOutboxOwnerUid === null) return false;
    const session = outboxSessionEpoch;
    // Reject stale cross-actor writes when an active actor scope is enforced (DB04)
    if (
      typeof activeOutboxOwnerUid === 'string' &&
      item.ownerUid !== undefined &&
      item.ownerUid !== null &&
      item.ownerUid !== activeOutboxOwnerUid
    ) {
      console.warn('[idb] Blocked cross-actor outbox write:', item.id);
      return false;
    }
    const resolvedOwner =
      item.ownerUid !== undefined
        ? item.ownerUid
        : activeOutboxOwnerUid !== undefined
        ? activeOutboxOwnerUid
        : undefined;
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enriched: OutboxMutation = {
      ...item,
      ...(resolvedOwner !== undefined ? { ownerUid: resolvedOwner } : {}),
      idempotencyKey: item.idempotencyKey || `outbox-${item.id}-${item.createdAt}`,
    };
    const enc = await encryptLocalRecordAesGcm(enriched, key);
    if (session !== outboxSessionEpoch) return false;
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([OUTBOX_STORE, SNAPSHOT_STORE], 'readwrite');
      // Tracks enqueue + acknowledgement even when both queue snapshots are empty (MD-RC02-D17).
      try {
        tx.objectStore(SNAPSHOT_STORE).put(nextQueueEpochToken(), queueEpochKey(resolvedOwner));
        tx.objectStore(OUTBOX_STORE).put({ id: enriched.id, ...enc });
      } catch {
        tx.abort();
        return resolve(false);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => {
        console.warn('[idb] Failed to persist offline outbox item:', tx.error?.message || item.id);
        resolve(false);
      };
      tx.onabort = () => {
        console.warn('[idb] Offline outbox transaction aborted:', tx.error?.message || item.id);
        resolve(false);
      };
    });
  } catch (err) {
    console.warn('[idb] idbEnqueueOutbox error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function idbEnqueueOutboxBatch(items: OutboxMutation[]): Promise<number> {
  if (!items.length || activeOutboxOwnerUid === null) return 0;
  const session = outboxSessionEpoch;
  const owner = activeOutboxOwnerUid;
  if (owner && items.some(item => item.ownerUid != null && item.ownerUid !== owner)) return 0;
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
    if (session !== outboxSessionEpoch) return 0;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Outbox batch aborted'));
      try {
        const store = tx.objectStore(OUTBOX_STORE);
        for (const entry of encryptedEntries) store.put(entry);
      } catch (error) {
        // A synchronous put failure must also roll back earlier queued requests.
        tx.abort();
        reject(error);
      }
    });
    return encryptedEntries.length;
  } catch {
    return 0;
  }
}

async function readAllDecryptedOutboxWithEpoch(
  strict = false,
  ownerForEpoch?: string | null
): Promise<{ items: OutboxMutation[]; epoch: string | null }> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const { rawItems, epoch } = await new Promise<{ rawItems: unknown[]; epoch: string | null }>(
      (resolve, reject) => {
        const tx = db.transaction([OUTBOX_STORE, SNAPSHOT_STORE], 'readonly');
        const marker = tx.objectStore(SNAPSHOT_STORE).get(queueEpochKey(ownerForEpoch));
        const req = tx.objectStore(OUTBOX_STORE).getAll();
        tx.oncomplete = () =>
          resolve({
            rawItems: req.result,
            epoch: typeof marker.result === 'string' ? marker.result : null,
          });
        tx.onabort = tx.onerror = () => reject(new Error('QUEUE_READ_FAILED'));
      }
    );
    const decrypted = await Promise.all(
      rawItems.map(async (raw) => {
        const item = await decryptLocalRecordAesGcm<OutboxMutation>(raw, key);
        if (strict && (!item?.id || !item.method || !isEncryptedLocalEnvelope(raw) ||
            (raw as {id?: string}).id !== item.id)) throw new Error('QUEUE_READ_FAILED');
        if (item && isEncryptedLocalEnvelope(raw)) item.queueVersion = raw.iv;
        return item;
      })
    );
    return { items: decrypted.filter((x): x is OutboxMutation => Boolean(x)), epoch };
  } catch {
    if (strict) throw new Error('QUEUE_READ_FAILED');
    return { items: [], epoch: null };
  }
}

async function readAllDecryptedOutbox(strict = false): Promise<OutboxMutation[]> {
  const { items } = await readAllDecryptedOutboxWithEpoch(strict, activeOutboxOwnerUid);
  return items;
}

export async function idbReadOutbox(
  strict = false,
  ownerUidOverride?: string | null
): Promise<OutboxMutation[]> {
  const activeGrant = activeUnlockedVaultGrant();
  if (activeGrant && ownerUidOverride === undefined) {
    const { actor, records } = await readVaultOutboxWithGeneration(activeGrant);
    return replayableOutbox(records, actor).map((record: Record<string, unknown>) => ({
      ...record,
      vaultScope: activeGrant.scope,
    })) as unknown as OutboxMutation[];
  }
  const valid = await readAllDecryptedOutbox(strict);
  const effectiveOwner =
    ownerUidOverride !== undefined ? ownerUidOverride : activeOutboxOwnerUid;
  if (effectiveOwner === null) {
    // Signed-out scope never exposes any user's queued mutations (DB03)
    return [];
  }
  if (typeof effectiveOwner === 'string') {
    return valid.filter((item) => item.ownerUid === effectiveOwner);
  }
  return valid;
}

/**
 * Returns unassigned/legacy queued mutations quarantined from normal actor sync
 * so zero records are ever silently lost or auto-replayed under a wrong user.
 */
export async function idbReadQuarantinedOutbox(): Promise<OutboxMutation[]> {
  const all = await readAllDecryptedOutbox(false);
  return all.filter((item) => !item.ownerUid);
}

// A delayed acknowledgment, retry or block must not mutate a newer offline edit.
async function changeQueuedVersion(
  item: OutboxMutation, replacement?: EncryptedLocalEnvelope,
  conflict?: EncryptedLocalEnvelope & {id: string}
): Promise<boolean> {
  if (!item.queueVersion || activeOutboxOwnerUid === null) return false;
  // Even a switch away and back invalidates this pending transaction.
  const session = outboxSessionEpoch;
  if (
    typeof activeOutboxOwnerUid === 'string' &&
    item.ownerUid !== undefined &&
    item.ownerUid !== null &&
    item.ownerUid !== activeOutboxOwnerUid
  ) {
    return false;
  }
  try {
    const db = await openClinicDb();
    if (session !== outboxSessionEpoch) return false;
    return await new Promise<boolean>((resolve) => {
      const stores = conflict
        ? [OUTBOX_STORE, CONFLICTS_STORE, SNAPSHOT_STORE]
        : [OUTBOX_STORE, SNAPSHOT_STORE];
      const tx = db.transaction(stores, 'readwrite');
      const store = tx.objectStore(OUTBOX_STORE);
      let changed = false;
      tx.oncomplete = () => resolve(changed);
      tx.onabort = tx.onerror = () => resolve(false);
      const request = store.get(item.id);
      request.onsuccess = () => {
        if (session !== outboxSessionEpoch) return;
        const row = request.result;
        if (!isEncryptedLocalEnvelope(row) || row.iv !== item.queueVersion) return;
        if (conflict) tx.objectStore(CONFLICTS_STORE).add(conflict);
        if (replacement) store.put({id: item.id, ...replacement});
        else store.delete(item.id);
        tx.objectStore(SNAPSHOT_STORE).put(
          nextQueueEpochToken(),
          queueEpochKey(item.ownerUid ?? activeOutboxOwnerUid)
        );
        changed = true;
      };
    });
  } catch {
    return false;
  }
}

export async function moveOutboxToConflict(item: OutboxMutation, conflict: SyncConflictItem): Promise<boolean> {
  try {
    const encrypted = await encryptLocalRecordAesGcm(conflict, await getOrCreateDeviceCryptoKey());
    return await changeQueuedVersion(item, undefined, {id: conflict.id, ...encrypted});
  } catch {
    return false;
  }
}

export function acknowledgeOutboxItem(item: OutboxMutation): Promise<boolean> {
  return changeQueuedVersion(item);
}

/**
 * Removes an outbox entry safely (DB06):
 * - When given an OutboxMutation snapshot, delegates to atomic changeQueuedVersion()
 *   so a delayed ACK for an older edit CANNOT delete a newer edit of the same ID.
 * - When given a bare string ID, checks activeOutboxOwnerUid inside the tx before deleting.
 */
export async function idbRemoveOutboxItem(target: string | OutboxMutation): Promise<boolean> {
  if (typeof target !== 'string') {
    if (target.vaultScope) {
      return updateVaultOutboxCAS(target);
    }
    return changeQueuedVersion(target);
  }
  try {
    const db = await openClinicDb();
    if (activeOutboxOwnerUid !== undefined) {
      const key = await getOrCreateDeviceCryptoKey(db);
      const raw = await new Promise<unknown>((resolve) => {
        const tx = db.transaction(OUTBOX_STORE, 'readonly');
        const req = tx.objectStore(OUTBOX_STORE).get(target);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
      if (!raw) return false;
      const decrypted = await decryptLocalRecordAesGcm<OutboxMutation>(raw, key);
      if (activeOutboxOwnerUid === null) return false;
      if (decrypted && decrypted.ownerUid !== activeOutboxOwnerUid) return false;
      // Bare string delete when active actor is set must NOT delete unversioned conflicts blindly
      return await new Promise<boolean>((resolve) => {
        const tx = db.transaction([OUTBOX_STORE, SNAPSHOT_STORE], 'readwrite');
        let changed = false;
        const req = tx.objectStore(OUTBOX_STORE).get(target);
        req.onsuccess = () => {
          const row = req.result;
          if (!isEncryptedLocalEnvelope(raw) || !isEncryptedLocalEnvelope(row) || row.iv !== raw.iv) return;
          tx.objectStore(OUTBOX_STORE).delete(target);
          tx.objectStore(SNAPSHOT_STORE).put(
            nextQueueEpochToken(),
            queueEpochKey(decrypted?.ownerUid ?? activeOutboxOwnerUid)
          );
          changed = true;
        };
        tx.oncomplete = () => resolve(changed);
        tx.onabort = tx.onerror = () => resolve(false);
      });
    }
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction([OUTBOX_STORE, SNAPSHOT_STORE], 'readwrite');
      tx.objectStore(OUTBOX_STORE).delete(target);
      tx.objectStore(SNAPSHOT_STORE).put(nextQueueEpochToken(), queueEpochKey(undefined));
      tx.oncomplete = () => resolve(true);
      tx.onabort = tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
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

export function computeOutboxGeneration(items: OutboxMutation[]): string | null {
  if (!items.length) return null;
  const sig = [...items]
    .sort((a, b) => a.id.localeCompare(b.id) || a.createdAt - b.createdAt)
    .map(
      (item) =>
        `${item.id}:${item.createdAt}:${item.idempotencyKey ?? ''}:${item.blockedReason ?? ''}:${item.ownerUid ?? ''}:${item.attempts ?? 0}:${item.nextRetryAt ?? 0}`
    )
    .join('|');
  // Deterministic 32-bit FNV-1a digest so replacing 1 item with another always alters the generation token
  let hash = 0x811c9dc5;
  for (let i = 0; i < sig.length; i += 1) {
    hash ^= sig.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${items.length}:${hash.toString(16).padStart(8, '0')}`;
}

export function partitionFlushableOutboxItems(
  items: OutboxMutation[],
  nowMs = Date.now()
): {
  flushable: OutboxMutation[];
  skippedBlocked: OutboxMutation[];
  skippedUnassigned: OutboxMutation[];
  skippedBackoff: OutboxMutation[];
} {
  const skippedBlocked: OutboxMutation[] = [];
  const skippedUnassigned: OutboxMutation[] = [];
  const skippedBackoff: OutboxMutation[] = [];
  const flushable: OutboxMutation[] = [];
  for (const item of items) {
    if (item.blockedReason) {
      skippedBlocked.push(item);
    } else if (item.ownerUid === null) {
      skippedUnassigned.push(item);
    } else if (typeof item.nextRetryAt === 'number' && item.nextRetryAt > nowMs) {
      skippedBackoff.push(item);
    } else {
      flushable.push(item);
    }
  }
  // Always process non-DELETE mutations before DELETE so a locked deletion never stalls offline saves
  flushable.sort((a, b) => {
    const aDel = a.method === 'DELETE' ? 1 : 0;
    const bDel = b.method === 'DELETE' ? 1 : 0;
    if (aDel !== bDel) return aDel - bDel;
    return a.createdAt - b.createdAt;
  });
  return { flushable, skippedBlocked, skippedUnassigned, skippedBackoff };
}

export async function idbUpdateOutboxItem(item: OutboxMutation): Promise<boolean> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enriched: OutboxMutation = {
      ...item,
      idempotencyKey: item.idempotencyKey || `outbox-${item.id}-${item.createdAt}`,
    };
    const enc = await encryptLocalRecordAesGcm(enriched, key);
    return await changeQueuedVersion(item, enc);
  } catch (err) {
    console.warn('[idb] idbUpdateOutboxItem error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function idbReadOutboxSnapshot(): Promise<{
  pending: number;
  blocked: number;
  unassigned: number;
  generation: string | null;
}> {
  const activeGrant = activeUnlockedVaultGrant();
  if (activeGrant) {
    const { actor, records, generation } = await readVaultOutboxWithGeneration(activeGrant);
    const legacyUnassigned = await readLegacyOutboxUnassignedCount(actor);
    assertVaultGrantStillCurrent(activeGrant);
    const status = outboxStatus(records, actor);
    return {
      pending: status.pending,
      blocked: status.blocked,
      unassigned: status.unassigned + legacyUnassigned,
      generation,
    };
  }
  const effectiveOwner = activeOutboxOwnerUid;
  if (effectiveOwner === null) {
    return { pending: 0, blocked: 0, unassigned: 0, generation: null };
  }
  const { items: all, epoch } = await readAllDecryptedOutboxWithEpoch(false, effectiveOwner);
  const items =
    typeof effectiveOwner === 'string'
      ? all.filter((item) => item.ownerUid === effectiveOwner)
      : all;
  const counts = summarizeOutboxItems(items);
  return { ...counts, generation: epoch ?? computeOutboxGeneration(items) };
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
  if (item.vaultScope) {
    return updateVaultOutboxCAS(item, reason);
  }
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
    return await changeQueuedVersion(item, enc);
  } catch {
    return false;
  }
}

export async function idbUpsertConflict(item: SyncConflictItem): Promise<void> {
  try {
    const db = await openClinicDb();
    const key = await getOrCreateDeviceCryptoKey(db);
    const enc = await encryptLocalRecordAesGcm(item, key);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CONFLICTS_STORE, 'readwrite');
      tx.objectStore(CONFLICTS_STORE).add({ id: item.id, ...enc });
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(new Error('CONFLICT_STORE_FAILED'));
    });
  } catch {
    throw new Error('CONFLICT_STORE_FAILED');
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
  const db = await openClinicDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CONFLICTS_STORE, 'readwrite');
    tx.objectStore(CONFLICTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(new Error('CONFLICT_REMOVE_FAILED'));
  });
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
    if (list.length > LOCAL_CACHE_CAPS.attachmentsPerPatient) {
      console.warn(
        `[idb] Local attachment cache cap reached for ${patientId} (${list.length} > ${LOCAL_CACHE_CAPS.attachmentsPerPatient}).`
      );
    }
    const enc = await encryptLocalRecordAesGcm(list.slice(0, LOCAL_CACHE_CAPS.attachmentsPerPatient), key);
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
    if (list.length > LOCAL_CACHE_CAPS.consentsPerPatient) {
      console.warn(
        `[idb] Local consent cache cap reached for ${patientId} (${list.length} > ${LOCAL_CACHE_CAPS.consentsPerPatient}).`
      );
    }
    const enc = await encryptLocalRecordAesGcm(list.slice(0, LOCAL_CACHE_CAPS.consentsPerPatient), key);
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
  snapshotWiping = true;
  wipeEpoch += 1;
  await snapshotTail;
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

  snapshotWiping = false;
  return {
    wipedStores,
    keyDestroyed: cachedDeviceKey === null,
    wipedAtIso: new Date().toISOString(),
  };
}

export async function assertNoPendingRecoveryWork(): Promise<void> {
  const db = await openClinicDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([OUTBOX_STORE, CONFLICTS_STORE], 'readonly');
    const queued = tx.objectStore(OUTBOX_STORE).count();
    const conflicts = tx.objectStore(CONFLICTS_STORE).count();
    tx.onabort = tx.onerror = () => reject(new Error('QUEUE_READ_FAILED'));
    tx.oncomplete = () => {
      if (queued.result || conflicts.result) reject(new Error('RESTORE_PENDING_EDITS'));
      else resolve();
    };
  });
}

// =====================================================================
// Scoped Vault & Cache-Lease API (restored from 8f06f6e for C2A/ClinicAccessBoundary)
// Additive on top of minadental_idb_v3 without breaking DB01-DB10 or RC02/RC03.
// =====================================================================
type CacheGrant = { actorUid: string; scope: string; verifiedAt: number };
type VaultGrant = { scope: string; key: CryptoKey; indexKey: CryptoKey };
const VAULT_HEADER_KEY = '__vault_header_v1__';
let cacheGrant: CacheGrant | null = null;
let vaultGrant: VaultGrant | null = null;
let registeredActorReader: (() => string | null) | null = null;

export function registerClinicActorReader(reader: (() => string | null) | null): void {
  registeredActorReader = reader;
}

function readCurrentVaultActor(): string | null {
  if (registeredActorReader) return registeredActorReader();
  return typeof activeOutboxOwnerUid === 'string' ? activeOutboxOwnerUid : null;
}

const VAULT_OUTBOX_STORE = 'encrypted_outbox_v1';
const VAULT_OUTBOX_GEN_KEY = 'outbox_generation_v1';
type VaultOutboxRow = { id: string; revision: string; encrypted: unknown };

function openScopedVaultDb(scope: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(scope, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE);
      }
      if (!db.objectStoreNames.contains(VAULT_OUTBOX_STORE)) {
        db.createObjectStore(VAULT_OUTBOX_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('VAULT_OPEN_FAILED'));
  });
}

function activeUnlockedVaultGrant(): VaultGrant | null {
  const scope = getClinicCacheScope();
  if (!scope || vaultGrant?.scope !== scope) return null;
  return vaultGrant;
}

function requireUnlockedVaultGrant(scope: string): VaultGrant {
  if (!scope || scope !== getClinicCacheScope() || vaultGrant?.scope !== scope) {
    throw new Error('VAULT_LOCKED');
  }
  return vaultGrant;
}

function assertVaultGrantStillCurrent(grant: VaultGrant): void {
  if (requireUnlockedVaultGrant(grant.scope) !== grant) {
    throw new Error('VAULT_SESSION_CHANGED');
  }
}

async function readLegacyOutboxUnassignedCount(actor: string): Promise<number> {
  const db = await openClinicDb();
  try {
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      let settled = false;
      const fail = (err: unknown, fallback: string) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error || (typeof DOMException !== 'undefined' && err instanceof DOMException) ? err : new Error(fallback));
      };
      tx.onabort = () => fail(tx.error, 'LEGACY_OUTBOX_READ_ABORTED');
      tx.onerror = () => fail(tx.error, 'LEGACY_OUTBOX_READ_FAILED');
      let req: IDBRequest<unknown[]>;
      try {
        req = tx.objectStore(OUTBOX_STORE).getAll();
      } catch (err) {
        try {
          tx.abort();
        } catch {
          // ignore abort failure after sync throw
        }
        fail(err, 'LEGACY_OUTBOX_READ_FAILED');
        return;
      }
      req.onerror = () => fail(req.error, 'LEGACY_OUTBOX_READ_FAILED');
      tx.oncomplete = () => {
        if (settled) return;
        if (!Array.isArray(req.result)) {
          settled = true;
          reject(new Error('LEGACY_OUTBOX_INVALID_RESULT'));
          return;
        }
        settled = true;
        resolve(req.result);
      };
    });
    // Legacy plaintext/v3 records without confirmed matching ownerUid block fresh dossier claims
    // without ever deleting or auto-replaying them. Malformed non-object rows map to {} so they
    // are conservatively counted as unresolved legacy recovery records.
    return legacyRecoveryCount(
      rows.map((r) => (r && typeof r === 'object' ? r : {})),
      actor
    );
  } finally {
    db.close();
  }
}

async function readVaultOutboxWithGeneration(grant: VaultGrant): Promise<{
  actor: string;
  records: Array<Record<string, unknown>>;
  generation: string | null;
}> {
  const actor = readCurrentVaultActor() ?? cacheGrant?.actorUid ?? null;
  if (!actor) throw new Error('OUTBOX_ACTOR_REQUIRED');
  const db = await openScopedVaultDb(grant.scope);
  try {
    const { rows, generation } = await new Promise<{ rows: VaultOutboxRow[]; generation: string | null }>(
      (resolve, reject) => {
        const tx = db.transaction([VAULT_OUTBOX_STORE, SNAPSHOT_STORE], 'readonly');
        const rowsReq = tx.objectStore(VAULT_OUTBOX_STORE).getAll();
        const genReq = tx.objectStore(SNAPSHOT_STORE).get(VAULT_OUTBOX_GEN_KEY);
        tx.oncomplete = () =>
          resolve({
            rows: (rowsReq.result || []) as VaultOutboxRow[],
            generation: typeof genReq.result === 'string' ? genReq.result : null,
          });
        tx.onabort = () => reject(tx.error ?? new Error('VAULT_OUTBOX_READ_ABORTED'));
        tx.onerror = () => reject(tx.error ?? new Error('VAULT_OUTBOX_READ_FAILED'));
      }
    );
    const records = await Promise.all(rows.map((row) => decodeQueuedRow(grant, actor, row)));
    assertVaultGrantStillCurrent(grant);
    return { actor, records, generation };
  } finally {
    db.close();
  }
}

async function enqueueVaultOutbox(
  item: OutboxMutation,
  ownerUid: string | null,
  expectedScope: string
): Promise<boolean> {
  const grant = requireUnlockedVaultGrant(expectedScope);
  const activeActor = readCurrentVaultActor() ?? cacheGrant?.actorUid ?? null;
  if (!ownerUid || ownerUid !== activeActor) {
    throw new Error('OUTBOX_ACTOR_CHANGED');
  }
  const db = await openScopedVaultDb(expectedScope);
  try {
    const id = await outboxToken(grant, item.id);
    for (let attempt = 0; attempt < 4; attempt++) {
      const prior = await new Promise<VaultOutboxRow | undefined>((resolve, reject) => {
        const tx = db.transaction(VAULT_OUTBOX_STORE, 'readonly');
        const req = tx.objectStore(VAULT_OUTBOX_STORE).get(id);
        tx.oncomplete = () => resolve(req.result as VaultOutboxRow | undefined);
        tx.onabort = () => reject(tx.error ?? new Error('VAULT_OUTBOX_READ_ABORTED'));
        tx.onerror = () => reject(tx.error ?? new Error('VAULT_OUTBOX_READ_FAILED'));
      });
      const decoded = prior ? await decodeQueuedRow(grant, ownerUid, prior) : undefined;
      if (decoded?.blockedReason) throw new Error('OUTBOX_REVIEW_REQUIRED');
      const next = (await encodeQueuedRow(grant, ownerUid, item, nextQueueEpochToken(), decoded)) as VaultOutboxRow;
      const committed = await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([VAULT_OUTBOX_STORE, SNAPSHOT_STORE], 'readwrite');
        const store = tx.objectStore(VAULT_OUTBOX_STORE);
        let conflict = false;
        tx.oncomplete = () => resolve(true);
        tx.onabort = () =>
          conflict ? resolve(false) : reject(tx.error ?? new Error('VAULT_OUTBOX_WRITE_ABORTED'));
        tx.onerror = () => reject(tx.error ?? new Error('VAULT_OUTBOX_WRITE_FAILED'));
        const req = store.get(next.id);
        req.onsuccess = () => {
          try {
            assertVaultGrantStillCurrent(grant);
          } catch {
            tx.abort();
            return;
          }
          const curRev = (req.result as VaultOutboxRow | undefined)?.revision ?? null;
          const priorRev = prior?.revision ?? null;
          if (curRev !== priorRev) {
            conflict = true;
            tx.abort();
            return;
          }
          store.put(next);
          tx.objectStore(SNAPSHOT_STORE).put(nextQueueEpochToken(), VAULT_OUTBOX_GEN_KEY);
        };
      });
      if (committed) return true;
    }
    throw new Error('OUTBOX_CONFLICT');
  } finally {
    db.close();
  }
}

async function updateVaultOutboxCAS(
  item: OutboxMutation,
  blockedReason?: 'forbidden' | 'delete_locked' | 'invalid'
): Promise<boolean> {
  if (!item.vaultScope || !item.revision || !item.ownerUid) return false;
  const grant = requireUnlockedVaultGrant(item.vaultScope);
  const activeActor = readCurrentVaultActor() ?? cacheGrant?.actorUid ?? null;
  if (item.ownerUid !== activeActor) return false;
  const db = await openScopedVaultDb(grant.scope);
  try {
    const id = await outboxToken(grant, item.id);
    const prior = await new Promise<VaultOutboxRow | undefined>((resolve, reject) => {
      const tx = db.transaction(VAULT_OUTBOX_STORE, 'readonly');
      const req = tx.objectStore(VAULT_OUTBOX_STORE).get(id);
      tx.oncomplete = () => resolve(req.result as VaultOutboxRow | undefined);
      tx.onabort = () => reject(tx.error ?? new Error('VAULT_OUTBOX_READ_ABORTED'));
      tx.onerror = () => reject(tx.error ?? new Error('VAULT_OUTBOX_READ_FAILED'));
    });
    if (!prior || prior.revision !== item.revision) return false;
    const decoded = await decodeQueuedRow(grant, item.ownerUid, prior);
    if (decoded.logicalId !== item.id) return false;

    if (blockedReason) {
      const next = (await encodeExistingQueuedRow(grant, id, {
        ...decoded,
        revision: nextQueueEpochToken(),
        blockedReason,
      })) as VaultOutboxRow;
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([VAULT_OUTBOX_STORE, SNAPSHOT_STORE], 'readwrite');
        const store = tx.objectStore(VAULT_OUTBOX_STORE);
        let updated = false;
        const req = store.get(id);
        req.onsuccess = () => {
          const curRev = (req.result as VaultOutboxRow | undefined)?.revision ?? null;
          if (curRev !== item.revision) return;
          try {
            assertVaultGrantStillCurrent(grant);
          } catch {
            tx.abort();
            return;
          }
          store.put(next);
          tx.objectStore(SNAPSHOT_STORE).put(nextQueueEpochToken(), VAULT_OUTBOX_GEN_KEY);
          updated = true;
        };
        tx.oncomplete = () => resolve(updated);
        tx.onabort = () => reject(tx.error ?? new Error('VAULT_OUTBOX_BLOCK_ABORTED'));
        tx.onerror = () => reject(tx.error ?? new Error('VAULT_OUTBOX_BLOCK_FAILED'));
      });
    }

    assertVaultGrantStillCurrent(grant);
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction([VAULT_OUTBOX_STORE, SNAPSHOT_STORE], 'readwrite');
      const store = tx.objectStore(VAULT_OUTBOX_STORE);
      let removed = false;
      const req = store.get(id);
      req.onsuccess = () => {
        const curRev = (req.result as VaultOutboxRow | undefined)?.revision ?? null;
        if (curRev !== item.revision) return;
        try {
          assertVaultGrantStillCurrent(grant);
        } catch {
          tx.abort();
          return;
        }
        store.delete(id);
        tx.objectStore(SNAPSHOT_STORE).put(nextQueueEpochToken(), VAULT_OUTBOX_GEN_KEY);
        removed = true;
      };
      tx.oncomplete = () => resolve(removed);
      tx.onabort = () => reject(tx.error ?? new Error('VAULT_OUTBOX_ACK_ABORTED'));
      tx.onerror = () => reject(tx.error ?? new Error('VAULT_OUTBOX_ACK_FAILED'));
    });
  } finally {
    db.close();
  }
}

function readVaultKv(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const req = tx.objectStore(SNAPSHOT_STORE).get(key);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error ?? new Error('VAULT_READ_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('VAULT_READ_FAILED'));
  });
}

function writeVaultKv(db: IDBDatabase, key: string, value: unknown, createOnly = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const store = tx.objectStore(SNAPSHOT_STORE);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('VAULT_WRITE_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('VAULT_WRITE_FAILED'));
    if (createOnly) store.add(value, key);
    else store.put(value, key);
  });
}

export function activateClinicCacheScope(actorUid: string, scope: string): void {
  const active = readCurrentVaultActor();
  if ((active !== null && active !== actorUid) || !scope.startsWith('minadental_cache_v4:')) {
    throw new Error('CACHE_SCOPE_DENIED');
  }
  vaultGrant = null;
  cacheGrant = { actorUid, scope, verifiedAt: Date.now() };
  setDeviceCacheActor(actorUid);
  setOutboxActiveOwnerUid(actorUid);
}

export function clearClinicCacheScope(expected?: string): void {
  if (!expected || cacheGrant?.scope === expected) {
    if (cacheGrant && deviceActor === cacheGrant.actorUid) setDeviceCacheActor(null);
    if (cacheGrant && activeOutboxOwnerUid === cacheGrant.actorUid) setOutboxActiveOwnerUid(null);
    cacheGrant = null;
    vaultGrant = null;
  }
}

export function getClinicCacheScope(): string | null {
  if (!cacheGrant || !isLeaseFresh(cacheGrant.verifiedAt, Date.now())) {
    clearClinicCacheScope();
    return null;
  }
  const active = readCurrentVaultActor() ?? cacheGrant.actorUid;
  const scope = cacheScopeForActor(cacheGrant, active);
  if (!scope) clearClinicCacheScope();
  return scope;
}

export function renewClinicCacheScope(actorUid: string, scope: string): boolean {
  const current = cacheGrant;
  const active = readCurrentVaultActor() ?? actorUid;
  if (!current || active !== actorUid || !canRenewLease(current, actorUid, scope, Date.now())) {
    return false;
  }
  current.verifiedAt = Date.now();
  return true;
}

export function captureClinicVaultGuard(scope: string): () => boolean {
  const capturedCache = cacheGrant;
  const capturedVault = vaultGrant;
  if (!scope || scope !== getClinicCacheScope() || capturedVault?.scope !== scope) {
    throw new Error('VAULT_LOCKED');
  }
  return () =>
    getClinicCacheScope() === scope &&
    cacheGrant === capturedCache &&
    vaultGrant === capturedVault;
}

export function isClinicVaultUnlocked(scope: string): boolean {
  return Boolean(vaultGrant?.scope === scope && getClinicCacheScope() === scope);
}

export async function hasClinicVaultHeader(scope: string): Promise<boolean> {
  const db = await openScopedVaultDb(scope);
  try {
    return (await readVaultKv(db, VAULT_HEADER_KEY)) !== undefined;
  } finally {
    db.close();
  }
}

export async function unlockClinicVault(
  scope: string,
  passphrase: string,
  create: boolean
): Promise<void> {
  const initialGrant = cacheGrant;
  if (!initialGrant || getClinicCacheScope() !== scope) {
    throw new Error('CACHE_SCOPE_CHANGED');
  }
  const db = await openScopedVaultDb(scope);
  try {
    let header = await readVaultKv(db, VAULT_HEADER_KEY);
    let key: CryptoKey;
    if (header === undefined) {
      if (!create) throw new Error('VAULT_SETUP_REQUIRED');
      const created = await createVaultHeader(passphrase, scope);
      if (scope !== getClinicCacheScope() || cacheGrant !== initialGrant) {
        throw new Error('CACHE_SCOPE_CHANGED');
      }
      await writeVaultKv(db, VAULT_HEADER_KEY, created.header, true);
      header = created.header;
      key = created.key;
    } else {
      key = await unlockVaultHeader(passphrase, scope, header);
    }
    const indexKey = await deriveVaultIndexKey(passphrase, (header as { salt: Uint8Array }).salt);
    if (scope !== getClinicCacheScope() || cacheGrant !== initialGrant) {
      throw new Error('CACHE_SCOPE_CHANGED');
    }
    vaultGrant = { scope, key, indexKey };
  } finally {
    db.close();
  }
}
