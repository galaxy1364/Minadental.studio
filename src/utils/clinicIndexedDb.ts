import { ClinicBackup, ClinicSnapshotPayload, Patient } from '../types/clinic';
import { getCurrentClinicActorUid } from '../firebase';
import { matchesOutboxRevision, outboxStatus, outboxStorageKey, prepareOutboxRecord, replayableOutbox } from '../lib/offlineOutboxPolicy.mjs';

import { cacheScopeForActor } from '../lib/clinicCacheScope.mjs';
import { createVaultHeader, unlockVaultHeader, sealVaultRecord, openVaultRecord, isVaultEnvelope } from '../lib/clinicVault.mjs';

// Keep the old database intact for the identity-bound outbox and controlled recovery.
const LEGACY_OUTBOX_DB = 'minadental_idb_v3';
let cacheGrant: { actorUid: string; scope: string } | null = null;
let vaultGrant: { scope: string; key: CryptoKey } | null = null;
export function activateClinicCacheScope(actorUid: string, scope: string): void {
  if (getCurrentClinicActorUid() !== actorUid || !scope.startsWith('minadental_cache_v4:')) throw new Error('CACHE_SCOPE_DENIED');
  vaultGrant = null;
  cacheGrant = { actorUid, scope };
}
export function clearClinicCacheScope(expected?: string): void {
  if (!expected || cacheGrant?.scope === expected) { cacheGrant = null; vaultGrant = null; }
}
export function getClinicCacheScope(): string | null {
  return cacheScopeForActor(cacheGrant, getCurrentClinicActorUid());
}
const DB_VERSION = 2;
const SNAPSHOT_STORE = 'clinic_kv';
const PATIENTS_STORE = 'patients_idx';
const PHONE_DIR_STORE = 'phone_directory';
const CALL_LOG_STORE = 'call_log';
const OUTBOX_STORE = 'sync_outbox';
const SNAPSHOT_KEY = 'snapshot_v3';
const BACKUPS_KEY = 'backups_v3';

const VAULT_HEADER = '__vault_header_v1__';
function requireVault(scope: string | null) {
  if (!scope || scope !== getClinicCacheScope() || vaultGrant?.scope !== scope) throw new Error('VAULT_LOCKED');
  return vaultGrant;
}
export function isClinicVaultUnlocked(scope: string) {
  return Boolean(vaultGrant?.scope === scope && getClinicCacheScope() === scope);
}
async function readKv(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const req = tx.objectStore(SNAPSHOT_STORE).get(key);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error ?? new Error('VAULT_READ_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('VAULT_READ_FAILED'));
  });
}
async function writeKv(db: IDBDatabase, key: string, value: unknown, createOnly = false) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const store = tx.objectStore(SNAPSHOT_STORE);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('VAULT_WRITE_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('VAULT_WRITE_FAILED'));
    if (createOnly) store.add(value, key);
    else store.put(value, key);
  });
}
export async function hasClinicVaultHeader(scope: string) {
  const db = await openClinicDb(scope);
  try { return (await readKv(db, VAULT_HEADER)) !== undefined; }
  finally { db.close(); }
}
export async function unlockClinicVault(scope: string, passphrase: string, create: boolean) {
  const db = await openClinicDb(scope);
  try {
    let header = await readKv(db, VAULT_HEADER);
    let key: CryptoKey;
    if (header === undefined) {
      if (!create) throw new Error('VAULT_SETUP_REQUIRED');
      const created = await createVaultHeader(passphrase, scope);
      if (scope !== getClinicCacheScope()) throw new Error('CACHE_SCOPE_CHANGED');
      // add, not put: another tab cannot silently replace an existing vault header.
      await writeKv(db, VAULT_HEADER, created.header, true);
      key = created.key;
    } else {
      key = await unlockVaultHeader(passphrase, scope, header);
    }
    if (scope !== getClinicCacheScope()) throw new Error('CACHE_SCOPE_CHANGED');
    vaultGrant = { scope, key };
  } finally { db.close(); }
}
async function readProtectedKv<T>(recordKey: string): Promise<T | null> {
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const db = await openClinicDb(scope);
  try {
    const raw = await readKv(db, recordKey);
    if (raw === undefined) return null;
    // Already scoped v4 plaintext is readable only after vault unlock. It is
    // replaced atomically by ciphertext on the next successful save.
    const decoded = isVaultEnvelope(raw) ? await openVaultRecord(grant.key, grant.scope, recordKey, raw) :
      (raw && typeof raw === 'object' && 'format' in raw && raw.format === 'minadental-vault' ? (() => { throw new Error('VAULT_UNSUPPORTED_RECORD'); })() : raw);
    if (requireVault(scope) !== grant) throw new Error('VAULT_SESSION_CHANGED');
    return decoded as T;
  } finally { db.close(); }
}
async function writeProtectedKv(recordKey: string, value: unknown, expectedScope = getClinicCacheScope()) {
  const grant = requireVault(expectedScope);
  const db = await openClinicDb(expectedScope);
  try {
    const previous = await readKv(db, recordKey);
    // Never overwrite unreadable ciphertext or an unknown envelope version.
    if (isVaultEnvelope(previous)) await openVaultRecord(grant.key, grant.scope, recordKey, previous);
    else if (previous && typeof previous === 'object' && 'format' in previous && previous.format === 'minadental-vault') throw new Error('VAULT_UNSUPPORTED_RECORD');
    const encrypted = await sealVaultRecord(grant.key, grant.scope, recordKey, value);
    if (requireVault(expectedScope) !== grant) throw new Error('VAULT_SESSION_CHANGED');
    await writeKv(db, recordKey, encrypted);
  } finally { db.close(); }
}



export interface OutboxMutation {
  id: string;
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
  payload: unknown;
  createdAt: number;
}

export interface QueuedOutboxMutation extends OutboxMutation {
  ownerUid: string;
  storageKey: string;
  revision: string;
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
  blockedOutbox: number;
  unassignedOutbox: number;
  usageMb: number;
  quotaMb: number;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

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

async function openClinicDb(expectedScope = getClinicCacheScope()): Promise<IDBDatabase> {
  if (!expectedScope || expectedScope !== getClinicCacheScope()) throw new Error('CACHE_SCOPE_DENIED');
  const db = await openNamedDb(expectedScope);
  if (expectedScope !== getClinicCacheScope()) { db.close(); throw new Error('CACHE_SCOPE_CHANGED'); }
  return db;
}

function openLegacyOutboxDb(): Promise<IDBDatabase> { return openNamedDb(LEGACY_OUTBOX_DB); }

function openNamedDb(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(dbName, DB_VERSION);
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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

// Unowned v2/v3 clinical data is intentionally not automatically imported or deleted.

function indexPatientsIntoPhoneBuckets(
  pList: Patient[],
  dirStore: IDBObjectStore
): void {
  const buckets = new Map<string, Map<string, LocalCallerEntry>>();
  for (const p of pList) {
    const entry = toCallerEntry(p);
    const keys = [normalizePhoneSuffixKey(p.phone), normalizePhoneSuffixKey(p.secondaryPhone || '')].filter(
      (k) => k.length >= 7
    );
    for (const key of keys) {
      let byId = buckets.get(key);
      if (!byId) {
        byId = new Map();
        buckets.set(key, byId);
      }
      byId.set(entry.id, entry);
    }
  }
  buckets.forEach((byId, phoneKey) => {
    const getReq = dirStore.get(phoneKey);
    getReq.onsuccess = () => {
      const existing = getReq.result as LocalPhoneBucket | undefined;
      const merged = new Map<string, LocalCallerEntry>();
      for (const e of existing?.entries ?? []) {
        merged.set(e.id, e);
      }
      byId.forEach((e, id) => merged.set(id, e));
      dirStore.put({
        phoneKey,
        entries: Array.from(merged.values()),
        updatedAt: Date.now(),
      } satisfies LocalPhoneBucket);
    };
  });
}

export async function idbReadSnapshot(): Promise<ClinicSnapshotPayload | null> {
  return readProtectedKv<ClinicSnapshotPayload>(SNAPSHOT_KEY);
}

export async function idbWriteSnapshot(payload: ClinicSnapshotPayload, expectedScope = getClinicCacheScope()): Promise<boolean> {
  try {
    await writeProtectedKv(SNAPSHOT_KEY, payload, expectedScope);
    // Existing caller directory remains a separate cache pending encrypted-index migration.
    if (expectedScope === getClinicCacheScope()) await idbUpsertPatientsLocalCache(payload.patients.slice(0, 1500));
    return true;
  } catch {
    return false;
  }
}

/**
 * Incrementally caches patients fetched via 5M-row cloud search, pagination, or dossier hydration
 * into the device's local IndexedDB phone directory so future Caller ID lookups resolve in <1ms offline.
 */
export async function idbUpsertPatientsLocalCache(list: Patient[]): Promise<void> {
  if (!list.length) return;
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([PATIENTS_STORE, PHONE_DIR_STORE], 'readwrite');
      const pStore = tx.objectStore(PATIENTS_STORE);
      for (const p of list) {
        pStore.put(p);
      }
      indexPatientsIntoPhoneBuckets(list, tx.objectStore(PHONE_DIR_STORE));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

/**
 * Sub-millisecond O(1) Caller ID lookup from the local device IndexedDB `phone_directory`.
 */
export async function idbLookupCallerByPhone(rawPhone: string): Promise<LocalCallerEntry[]> {
  const key = normalizePhoneSuffixKey(rawPhone);
  if (key.length < 7) return [];
  try {
    const db = await openClinicDb();
    return await new Promise<LocalCallerEntry[]>((resolve) => {
      const tx = db.transaction(PHONE_DIR_STORE, 'readonly');
      const req = tx.objectStore(PHONE_DIR_STORE).get(key);
      req.onsuccess = () => {
        const bucket = req.result as LocalPhoneBucket | undefined;
        resolve(bucket?.entries ?? []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function idbAppendCallLog(item: LocalCallLogItem): Promise<void> {
  try {
    const db = await openClinicDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readwrite');
      tx.objectStore(CALL_LOG_STORE).put(item);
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
    return await new Promise<LocalCallLogItem[]>((resolve) => {
      const tx = db.transaction(CALL_LOG_STORE, 'readonly');
      const req = tx.objectStore(CALL_LOG_STORE).getAll();
      req.onsuccess = () => {
        const all = ((req.result as LocalCallLogItem[]) ?? []).sort(
          (a, b) => b.timestamp - a.timestamp
        );
        resolve(all.slice(0, limit));
      };
      req.onerror = () => resolve([]);
    });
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
    unassignedOutbox: 0,
    usageMb: 0,
    quotaMb: 0,
  };
  if (typeof indexedDB === 'undefined') return empty;
  try {
    const [db, persisted, est] = await Promise.all([
      openClinicDb(),
      navigator.storage?.persisted?.().catch(() => false) ?? Promise.resolve(false),
      navigator.storage?.estimate?.().catch(() => ({ usage: 0, quota: 0 })) ??
        Promise.resolve({ usage: 0, quota: 0 }),
    ]);
    const actor = getCurrentClinicActorUid();
    const queueStatus = await idbReadOutboxStatus();
    const counts = await new Promise<{
      patients: number;
      phones: number;
      calls: number;
      outbox: number;
      blocked: number;
      unassigned: number;
    }>((resolve) => {
      const tx = db.transaction(
        [PATIENTS_STORE, PHONE_DIR_STORE, CALL_LOG_STORE],
        'readonly'
      );
      const rP = tx.objectStore(PATIENTS_STORE).count();
      const rPh = tx.objectStore(PHONE_DIR_STORE).count();
      const rC = tx.objectStore(CALL_LOG_STORE).count();
      tx.oncomplete = () => {
        const status = getCurrentClinicActorUid() === actor ? queueStatus : { pending: 0, blocked: 0, unassigned: 0 };
        resolve({ patients: rP.result || 0, phones: rPh.result || 0, calls: rC.result || 0, outbox: status.pending, blocked: status.blocked, unassigned: status.unassigned });
      };
      tx.onerror = () => resolve({ patients: 0, phones: 0, calls: 0, outbox: 0, blocked: 0, unassigned: 0 });
    });
    return {
      supported: true,
      persisted: Boolean(persisted),
      cachedPatients: counts.patients,
      cachedPhoneKeys: counts.phones,
      callLogsCount: counts.calls,
      pendingOutbox: counts.outbox,
      blockedOutbox: counts.blocked,
      unassignedOutbox: counts.unassigned,
      usageMb: Math.round(((est.usage || 0) / (1024 * 1024)) * 100) / 100,
      quotaMb: Math.round(((est.quota || 0) / (1024 * 1024)) * 10) / 10,
    };
  } catch {
    return empty;
  }
}

export async function idbReadBackups(): Promise<ClinicBackup[] | null> {
  return readProtectedKv<ClinicBackup[]>(BACKUPS_KEY);
}

export async function idbWriteBackups(backups: ClinicBackup[], expectedScope = getClinicCacheScope()): Promise<void> {
  await writeProtectedKv(BACKUPS_KEY, backups.slice(0, 30), expectedScope);
}

export async function idbEnqueueOutbox(item: OutboxMutation, ownerUid: string | null): Promise<void> {
  const revision = crypto.randomUUID();
  const key = outboxStorageKey(ownerUid, item.id, revision);
  const db = await openLegacyOutboxDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Outbox transaction aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('Outbox transaction failed'));
      const store = tx.objectStore(OUTBOX_STORE);
      const read = store.get(key);
      read.onsuccess = () => {
        try {
          store.put(prepareOutboxRecord(item, ownerUid, revision, read.result));
        } catch {
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

async function readStoredOutbox(): Promise<unknown[]> {
  const db = await openLegacyOutboxDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      const req = tx.objectStore(OUTBOX_STORE).getAll();
      tx.oncomplete = () => resolve(req.result || []);
      tx.onabort = () => reject(tx.error ?? new Error('Outbox read aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('Outbox read failed'));
    });
  } finally {
    db.close();
  }
}

export async function idbReadOutbox(): Promise<QueuedOutboxMutation[]> {
  const actor = getCurrentClinicActorUid();
  if (!actor) return [];
  try {
    const records = await readStoredOutbox();
    return getCurrentClinicActorUid() === actor ? replayableOutbox(records, actor) as QueuedOutboxMutation[] : [];
  } catch {
    return [];
  }
}

export async function idbReadOutboxStatus(): Promise<{ pending: number; blocked: number; unassigned: number }> {
  const actor = getCurrentClinicActorUid();
  const records = await readStoredOutbox();
  return outboxStatus(records, getCurrentClinicActorUid() === actor ? actor : null);
}

async function updateOutboxRevision(item: QueuedOutboxMutation, blockedReason?: 'forbidden' | 'delete_locked' | 'invalid'): Promise<boolean> {
  const db = await openLegacyOutboxDb();
  let changed = false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Outbox acknowledgement aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('Outbox acknowledgement failed'));
      const store = tx.objectStore(OUTBOX_STORE);
      const read = store.get(item.storageKey);
      read.onsuccess = () => {
        if (!matchesOutboxRevision(read.result, item)) return;
        if (blockedReason) store.put({ ...read.result, blockedReason });
        else store.delete(item.storageKey);
        changed = true;
      };
    });
    return changed;
  } finally {
    db.close();
  }
}

export async function idbRemoveOutboxItem(item: QueuedOutboxMutation): Promise<boolean> {
  return updateOutboxRevision(item);
}

export async function idbBlockOutboxItem(item: QueuedOutboxMutation, reason: 'forbidden' | 'delete_locked' | 'invalid'): Promise<boolean> {
  return updateOutboxRevision(item, reason);
}

export async function idbReadPatientAttachmentsLocal(patientId: string): Promise<import('../types/clinic').PatientAttachment[]> {
  return (await readProtectedKv<import('../types/clinic').PatientAttachment[]>(`att_${patientId}`)) ?? [];
}
export async function idbSavePatientAttachmentsLocal(patientId: string, list: import('../types/clinic').PatientAttachment[]): Promise<void> {
  await writeProtectedKv(`att_${patientId}`, list.slice(0, 80));
}
export async function idbReadPatientConsentsLocal(patientId: string): Promise<import('../types/clinic').PatientConsent[]> {
  return (await readProtectedKv<import('../types/clinic').PatientConsent[]>(`con_${patientId}`)) ?? [];
}
export async function idbSavePatientConsentsLocal(patientId: string, list: import('../types/clinic').PatientConsent[]): Promise<void> {
  await writeProtectedKv(`con_${patientId}`, list.slice(0, 60));
}
