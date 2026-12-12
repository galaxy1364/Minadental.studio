import { ClinicBackup, ClinicSnapshotPayload, Patient } from '../types/clinic';
import { recoverPendingPatients } from '../lib/pendingPatientRecovery';
import { sameProtectedKvValue, compareAndWriteProtectedKv } from '../lib/snapshotAtomicCas';
import { getCurrentClinicActorUid } from '../firebase';
import { outboxStatus, replayableOutbox } from '../lib/offlineOutboxPolicy.mjs';
import { outboxToken, encodeQueuedRow, decodeQueuedRow, encodeExistingQueuedRow, legacyRecoveryCount } from '../lib/encryptedOutboxPolicy.mjs';

import { cacheScopeForActor } from '../lib/clinicCacheScope.mjs';
import { isLeaseFresh, canRenewLease } from '../lib/clinicSessionLease.mjs';
import { createVaultHeader, unlockVaultHeader, sealVaultRecord, openVaultRecord, isVaultEnvelope, deriveVaultIndexKey, privateIndexToken } from '../lib/clinicVault.mjs';
import { privateRowRevision, phoneBucketAfterUpdate, isPrivateRow } from '../lib/privateCachePolicy.mjs';
import { makeTreatmentCheckpoint, sortTreatmentDrafts, createDraftWriteQueue } from '../lib/treatmentDraftPolicy.mjs';

// Keep the old database intact for the identity-bound outbox and controlled recovery.
const LEGACY_OUTBOX_DB = 'minadental_idb_v3';
type CacheGrant = { actorUid: string; scope: string; verifiedAt: number };
let cacheGrant: CacheGrant | null = null;
type VaultGrant = { scope: string; key: CryptoKey; indexKey: CryptoKey };
let vaultGrant: VaultGrant | null = null;
export function activateClinicCacheScope(actorUid: string, scope: string): void {
  if (getCurrentClinicActorUid() !== actorUid || !scope.startsWith('minadental_cache_v4:')) throw new Error('CACHE_SCOPE_DENIED');
  vaultGrant = null;
  cacheGrant = { actorUid, scope, verifiedAt: Date.now() };
}
export function clearClinicCacheScope(expected?: string): void {
  if (!expected || cacheGrant?.scope === expected) { cacheGrant = null; vaultGrant = null; }
}
export function getClinicCacheScope(): string | null {
  if (!cacheGrant || !isLeaseFresh(cacheGrant.verifiedAt, Date.now())) { clearClinicCacheScope(); return null; }
  const scope = cacheScopeForActor(cacheGrant, getCurrentClinicActorUid());
  if (!scope) clearClinicCacheScope();
  return scope;
}
export function renewClinicCacheScope(actorUid: string, scope: string): boolean {
  const current = cacheGrant;
  if (!current || getCurrentClinicActorUid() !== actorUid || !canRenewLease(current, actorUid, scope, Date.now())) return false;
  current.verifiedAt = Date.now();
  return true;
}
const DB_VERSION = 7;
const PRIVATE_PATIENT_DELETE = 'encrypted_patient_delete_v1';
const PRIVATE_FINANCIAL_INTENT = 'encrypted_financial_intent_v1';
const PRIVATE_TREATMENT_DRAFTS = 'encrypted_treatment_drafts_v1';
const PRIVATE_OUTBOX = 'encrypted_outbox_v1';
// Opaque mutation marker, no clinical data. Written atomically with queue changes.
const OUTBOX_GENERATION_KEY = '__outbox_generation_v1__';
const PRIVATE_PATIENTS = 'encrypted_patients_v1';
const PRIVATE_PHONES = 'encrypted_phone_directory_v1';
const PRIVATE_CALLS = 'encrypted_call_log_v1';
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
// Capture the exact grant objects, not just the actor or scope string.
// A lock/unlock or new login of the same actor invalidates the old operation.
export function captureClinicVaultGuard(scope: string): () => boolean {
  const capturedCache = cacheGrant;
  const capturedVault = requireVault(scope);
  return () => getClinicCacheScope() === scope && cacheGrant === capturedCache && vaultGrant === capturedVault;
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
  const initialGrant = cacheGrant;
  if (!initialGrant || getClinicCacheScope() !== scope) throw new Error('CACHE_SCOPE_CHANGED');
  const db = await openClinicDb(scope);
  try {
    let header = await readKv(db, VAULT_HEADER);
    let key: CryptoKey;
    if (header === undefined) {
      if (!create) throw new Error('VAULT_SETUP_REQUIRED');
      const created = await createVaultHeader(passphrase, scope);
      if (scope !== getClinicCacheScope() || cacheGrant !== initialGrant) throw new Error('CACHE_SCOPE_CHANGED');
      // add, not put: another tab cannot silently replace an existing vault header.
      await writeKv(db, VAULT_HEADER, created.header, true);
      header = created.header;
      key = created.key;
    } else {
      key = await unlockVaultHeader(passphrase, scope, header);
    }
    const indexKey = await deriveVaultIndexKey(passphrase, (header as { salt: Uint8Array }).salt);
    if (scope !== getClinicCacheScope() || cacheGrant !== initialGrant) throw new Error('CACHE_SCOPE_CHANGED');
    vaultGrant = { scope, key, indexKey };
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
  const isCurrent = captureClinicVaultGuard(grant.scope);
  const captured = structuredClone(value);
  const db = await openClinicDb(expectedScope);
  try {
    if (!isCurrent()) throw new Error('VAULT_SESSION_CHANGED');
    const previous = await readKv(db, recordKey);
    // Never overwrite unreadable ciphertext or an unknown envelope version.
    if (isVaultEnvelope(previous)) await openVaultRecord(grant.key, grant.scope, recordKey, previous);
    else if (previous && typeof previous === 'object' && 'format' in previous && previous.format === 'minadental-vault') throw new Error('VAULT_UNSUPPORTED_RECORD');
    const encrypted = await sealVaultRecord(grant.key, grant.scope, recordKey, captured);
    if (!isCurrent()) throw new Error('VAULT_SESSION_CHANGED');
    await compareAndWriteProtectedKv(db, recordKey, previous, encrypted, isCurrent);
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
  vaultScope: string;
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
      for (const name of [PRIVATE_PATIENTS, PRIVATE_PHONES, PRIVATE_CALLS, PRIVATE_OUTBOX, PRIVATE_TREATMENT_DRAFTS, PRIVATE_FINANCIAL_INTENT, PRIVATE_PATIENT_DELETE]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

// Unowned v2/v3 clinical data is intentionally not automatically imported or deleted.

type PrivateRow = { id: string; revision: string; encrypted: unknown };
function assertCurrentVault(grant: VaultGrant) {
  if (requireVault(grant.scope) !== grant) throw new Error('VAULT_SESSION_CHANGED');
}
function getPhoneKeys(patient: Pick<Patient, 'phone' | 'secondaryPhone'>) {
  return [...new Set([normalizePhoneSuffixKey(patient.phone), normalizePhoneSuffixKey(patient.secondaryPhone || '')].filter(key => key.length >= 7))];
}
async function getPrivateRow(db: IDBDatabase, storeName: string, id: string): Promise<PrivateRow | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(id);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error ?? new Error('PRIVATE_READ_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('PRIVATE_READ_FAILED'));
  });
}
async function listPrivateRows(db: IDBDatabase, storeName: string): Promise<PrivateRow[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    tx.oncomplete = () => resolve(req.result || []);
    tx.onabort = () => reject(tx.error ?? new Error('PRIVATE_READ_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('PRIVATE_READ_FAILED'));
  });
}
async function decodePrivate<T>(grant: VaultGrant, store: string, row: PrivateRow | undefined): Promise<T | undefined> {
  if (!row) return undefined;
  if (!isPrivateRow(row)) throw new Error('PRIVATE_ROW_INVALID');
  return await openVaultRecord(grant.key, grant.scope, store + ':' + row.id, row.encrypted) as T;
}
async function encodePrivate(grant: VaultGrant, store: string, id: string, value: unknown): Promise<PrivateRow> {
  return { id, revision: crypto.randomUUID(), encrypted: await sealVaultRecord(grant.key, grant.scope, store + ':' + id, value) };
}
type PrivateChange = { store: string; prior: PrivateRow | undefined; next: PrivateRow };
async function commitPrivateChanges(db: IDBDatabase, grant: VaultGrant, changes: PrivateChange[]): Promise<boolean> {
  assertCurrentVault(grant);
  return new Promise((resolve, reject) => {
    const touchesOutbox = changes.some(c => c.store === PRIVATE_OUTBOX);
    const stores = [...new Set(changes.map(c => c.store))];
    if (touchesOutbox) stores.push(SNAPSHOT_STORE);
    const tx = db.transaction([...new Set(stores)], 'readwrite');
    if (touchesOutbox) tx.objectStore(SNAPSHOT_STORE).put(crypto.randomUUID(), OUTBOX_GENERATION_KEY);
    let conflict = false;
    tx.oncomplete = () => resolve(true);
    tx.onabort = () => conflict ? resolve(false) : reject(tx.error ?? new Error('PRIVATE_WRITE_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('PRIVATE_WRITE_FAILED'));
    for (const change of changes) {
      const store = tx.objectStore(change.store);
      const req = store.get(change.next.id);
      req.onsuccess = () => {
        try { assertCurrentVault(grant); } catch { tx.abort(); return; }
        if (privateRowRevision(req.result) !== privateRowRevision(change.prior)) { conflict = true; tx.abort(); return; }
        store.put(change.next);
      };
    }
  });
}
async function cacheOnePatient(db: IDBDatabase, grant: VaultGrant, patient: Patient) {
  const token = await privateIndexToken(grant.indexKey, grant.scope, 'patient', patient.id);
  for (let attempt = 0; attempt < 4; attempt++) {
    const prior = await getPrivateRow(db, PRIVATE_PATIENTS, token);
    const old = await decodePrivate<Patient>(grant, PRIVATE_PATIENTS, prior);
    const entry = toCallerEntry(patient);
    const keys = [...new Set([...getPhoneKeys(patient), ...(old ? getPhoneKeys(old) : [])])];
    const changes: PrivateChange[] = [{ store: PRIVATE_PATIENTS, prior, next: await encodePrivate(grant, PRIVATE_PATIENTS, token, patient) }];
    for (const phone of keys) {
      const phoneToken = await privateIndexToken(grant.indexKey, grant.scope, 'phone', phone);
      const previous = await getPrivateRow(db, PRIVATE_PHONES, phoneToken);
      const bucket = await decodePrivate<LocalCallerEntry[]>(grant, PRIVATE_PHONES, previous) || [];
      const next = phoneBucketAfterUpdate(bucket, [entry], phone, getPhoneKeys);
      changes.push({ store: PRIVATE_PHONES, prior: previous, next: await encodePrivate(grant, PRIVATE_PHONES, phoneToken, next) });
    }
    if (await commitPrivateChanges(db, grant, changes)) return;
  }
  throw new Error('PRIVATE_CACHE_CONFLICT');
}

// Opaque in-memory version capability, bound to the exact authenticated vault grant.
// A new read cannot be used to rebase a previously captured payload.
declare const snapshotVersionBrand: unique symbol;
export type ClinicSnapshotVersion = { readonly [snapshotVersionBrand]: true };
type SnapshotBasis = {
  raw: unknown;
  payload: ClinicSnapshotPayload | null;
  scope: string;
  current: () => boolean;
  recoveryGeneration?: string | null;
};
const snapshotVersions = new WeakMap<ClinicSnapshotVersion, SnapshotBasis>();
function registerSnapshotVersion(basis: SnapshotBasis): ClinicSnapshotVersion {
  const version = Object.freeze({}) as ClinicSnapshotVersion;
  snapshotVersions.set(version, basis);
  return version;
}
export async function idbReadSnapshotWithVersion(): Promise<{
  snapshot: ClinicSnapshotPayload | null;
  version: ClinicSnapshotVersion;
}> {
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const current = captureClinicVaultGuard(grant.scope);
  const db = await openClinicDb(grant.scope);
  try {
    const raw = await readKv(db, SNAPSHOT_KEY);
    if (!current()) throw new Error('VAULT_SESSION_CHANGED');
    const snapshot = raw === undefined ? null : isVaultEnvelope(raw)
      ? await openVaultRecord(grant.key, grant.scope, SNAPSHOT_KEY, raw) as ClinicSnapshotPayload
      : raw && typeof raw === 'object' && 'format' in raw && raw.format === 'minadental-vault'
        ? (() => { throw new Error('VAULT_UNSUPPORTED_RECORD'); })()
        : raw as ClinicSnapshotPayload;
    if (!current()) throw new Error('VAULT_SESSION_CHANGED');
    const version = registerSnapshotVersion({raw, payload: structuredClone(snapshot), scope: grant.scope, current});
    return {snapshot, version};
  } finally { db.close(); }
}
// Atomic observation of the current primary snapshot and the encrypted outbox generation.
async function readSnapshotRecoveryBasis(db: IDBDatabase): Promise<{raw: unknown; generation: unknown}> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const store = tx.objectStore(SNAPSHOT_STORE);
    const raw = store.get(SNAPSHOT_KEY), marker = store.get(OUTBOX_GENERATION_KEY);
    tx.oncomplete = () => resolve({raw: raw.result, generation: marker.result ?? null});
    tx.onabort = () => reject(tx.error ?? new Error('RECOVERY_BASIS_ABORTED'));
    tx.onerror = () => reject(tx.error ?? new Error('RECOVERY_BASIS_FAILED'));
  });
}
export async function idbReadPendingPatientRecovery(version: ClinicSnapshotVersion, actor: string, scope: string): Promise<{
  version: ClinicSnapshotVersion; patients: Patient[]; recoveredIds: string[]; reviewCount: number;
}> {
  const basis = snapshotVersions.get(version);
  if (!basis || basis.scope !== scope || !basis.current() || actor !== getCurrentClinicActorUid()) throw new Error('RECOVERY_SESSION_CHANGED');
  const { actor: queueActor, grant, records, generation } = await readEncryptedOutbox();
  if (!basis.current() || queueActor !== actor || grant.scope !== scope) throw new Error('RECOVERY_SESSION_CHANGED');
  const db = await openClinicDb(scope);
  try {
    const actual = await readSnapshotRecoveryBasis(db);
    if (!basis.current() || actual.generation !== generation || !sameProtectedKvValue(actual.raw,basis.raw)) throw new Error('RECOVERY_BASIS_CHANGED');
    const rows = records.map(record => ({...record, id: record.logicalId, vaultScope: scope}));
    const recovery = recoverPendingPatients(basis.payload?.patients ?? [], rows, actor, scope, true);
    if (!basis.current()) throw new Error('RECOVERY_SESSION_CHANGED');
    // A recovered pending row can only enter the durable snapshot if the queue generation
    // is still current at the atomic compare-and-put. Never acknowledge or replay here.
    const guarded = recovery.recoveredIds.length ? registerSnapshotVersion({...basis,recoveryGeneration:generation}) : version;
    return {...recovery, version: guarded};
  } finally { db.close(); }
}

export function idbSameSnapshotVersion(a: ClinicSnapshotVersion, b: ClinicSnapshotVersion): boolean {
  const left = snapshotVersions.get(a), right = snapshotVersions.get(b);
  return !!left && !!right && left.scope === right.scope && left.current() && right.current()
    && sameProtectedKvValue(left.raw, right.raw);
}
export type SnapshotVersionWriteResult =
  | {kind: 'committed'; version: ClinicSnapshotVersion}
  | {kind: 'unchanged'; version: ClinicSnapshotVersion}
  | {kind: 'conflict'}
  | {kind: 'unavailable'};
export async function idbWriteSnapshotFromVersion(
  payload: ClinicSnapshotPayload,
  version: ClinicSnapshotVersion,
  expectedScope: string,
  lifetimeCurrent: () => boolean,
): Promise<SnapshotVersionWriteResult> {
  let db: IDBDatabase | undefined;
  try {
    const basis = snapshotVersions.get(version);
    if (!basis || basis.scope !== expectedScope || !basis.current() || !lifetimeCurrent()) return {kind: 'unavailable'};
    const grant = requireVault(expectedScope);
    const current = () => basis.current() && lifetimeCurrent();
    // Match the vault JSON codec exactly (undefined fields are not durable).
    const captured = JSON.parse(JSON.stringify(payload)) as ClinicSnapshotPayload;
    db = await openClinicDb(expectedScope);
    if (!current()) return {kind: 'unavailable'};
    // An unchanged logical payload must not create new ciphertext generations or broadcasts.
    if (isVaultEnvelope(basis.raw) && basis.payload !== null && sameProtectedKvValue(basis.payload, captured)) {
      const {raw, generation} = basis.recoveryGeneration === undefined
        ? {raw: await readKv(db, SNAPSHOT_KEY), generation: undefined} : await readSnapshotRecoveryBasis(db);
      if (!current()) return {kind: 'unavailable'};
      if (!sameProtectedKvValue(raw, basis.raw) || (basis.recoveryGeneration !== undefined && generation !== basis.recoveryGeneration)) return {kind: 'conflict'};
      return {kind: 'unchanged', version};
    }
    const encrypted = await sealVaultRecord(grant.key, grant.scope, SNAPSHOT_KEY, captured);
    if (!current()) return {kind: 'unavailable'};
    // Crucially, compare against the raw record from the original hydration/own commit,
    // not a fresh read at write invocation. Compare and put share one IDB transaction.
    await compareAndWriteProtectedKv(db, SNAPSHOT_KEY, basis.raw, encrypted, current, basis.recoveryGeneration);
    const nextVersion = registerSnapshotVersion({raw: encrypted, payload: captured, scope: grant.scope, current: basis.current, recoveryGeneration: basis.recoveryGeneration});
    // Preserve existing secondary-index behavior, with immutable input and exact grant.
    // SYNC-039 remains open: index writes are not atomic with the snapshot generation.
    if (current()) await idbUpsertPatientsLocalCache(captured.patients.slice(0, 1500)).catch(() => {});
    if (!current()) return {kind: 'unavailable'};
    return {kind: 'committed', version: nextVersion};
  } catch (error) {
    return {kind: error instanceof Error && error.message === 'VAULT_WRITE_CONFLICT' ? 'conflict' : 'unavailable'};
  } finally { db?.close(); }
}

export async function idbReadSnapshot(): Promise<ClinicSnapshotPayload | null> {
  return readProtectedKv<ClinicSnapshotPayload>(SNAPSHOT_KEY);
}

export async function idbWriteSnapshot(payload: ClinicSnapshotPayload, expectedScope = getClinicCacheScope()): Promise<boolean> {
  try {
    await writeProtectedKv(SNAPSHOT_KEY, payload, expectedScope);
    // Only the encrypted index receives new patient records. A secondary index
    // failure does not invalidate the already committed clinical snapshot.
    if (expectedScope === getClinicCacheScope()) await idbUpsertPatientsLocalCache(payload.patients.slice(0, 1500)).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/** Encrypted exact-match patient and phone index. Legacy plaintext stores are not used by this path. */
export async function idbUpsertPatientsLocalCache(list: Patient[]): Promise<void> {
  if (!list.length) return;
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const db = await openClinicDb(scope);
  try {
    for (const patient of list) {
      assertCurrentVault(grant);
      await cacheOnePatient(db, grant, patient);
    }
  } finally { db.close(); }
}

export async function idbLookupCallerByPhone(rawPhone: string): Promise<LocalCallerEntry[]> {
  const key = normalizePhoneSuffixKey(rawPhone);
  if (key.length < 7) return [];
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const db = await openClinicDb(scope);
  try {
    const token = await privateIndexToken(grant.indexKey, grant.scope, 'phone', key);
    const row = await getPrivateRow(db, PRIVATE_PHONES, token);
    const entries = await decodePrivate<LocalCallerEntry[]>(grant, PRIVATE_PHONES, row);
    assertCurrentVault(grant);
    return entries || [];
  } finally { db.close(); }
}

export async function idbAppendCallLog(item: LocalCallLogItem): Promise<void> {
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const db = await openClinicDb(scope);
  try {
    const token = await privateIndexToken(grant.indexKey, grant.scope, 'call', item.id);
    for (let attempt = 0; attempt < 4; attempt++) {
      const prior = await getPrivateRow(db, PRIVATE_CALLS, token);
      await decodePrivate(grant, PRIVATE_CALLS, prior);
      const next = await encodePrivate(grant, PRIVATE_CALLS, token, item);
      if (await commitPrivateChanges(db, grant, [{ store: PRIVATE_CALLS, prior, next }])) return;
    }
    throw new Error('PRIVATE_CALL_CONFLICT');
  } finally { db.close(); }
}

export async function idbReadCallLogs(limit = 40): Promise<LocalCallLogItem[]> {
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const db = await openClinicDb(scope);
  try {
    const rows = await listPrivateRows(db, PRIVATE_CALLS);
    const entries = await Promise.all(rows.map(row => decodePrivate<LocalCallLogItem>(grant, PRIVATE_CALLS, row)));
    assertCurrentVault(grant);
    return entries.filter((row): row is LocalCallLogItem => Boolean(row)).sort((a,b) => b.timestamp - a.timestamp).slice(0, limit);
  } finally { db.close(); }
}

export async function idbClearCallLogs(): Promise<void> {
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  const db = await openClinicDb(scope);
  try {
    assertCurrentVault(grant);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PRIVATE_CALLS, 'readwrite');
      tx.objectStore(PRIVATE_CALLS).clear();
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('PRIVATE_CLEAR_ABORTED'));
      tx.onerror = () => reject(tx.error ?? new Error('PRIVATE_CLEAR_FAILED'));
    });
  } finally { db.close(); }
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
        [PRIVATE_PATIENTS, PRIVATE_PHONES, PRIVATE_CALLS],
        'readonly'
      );
      const rP = tx.objectStore(PRIVATE_PATIENTS).count();
      const rPh = tx.objectStore(PRIVATE_PHONES).count();
      const rC = tx.objectStore(PRIVATE_CALLS).count();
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

export async function idbEnqueueOutbox(item: OutboxMutation, ownerUid: string | null, expectedScope: string): Promise<void> {
  const grant = requireVault(expectedScope);
  if (!ownerUid || ownerUid !== getCurrentClinicActorUid()) throw new Error('OUTBOX_ACTOR_CHANGED');
  const db = await openClinicDb(expectedScope);
  try {
    const id = await outboxToken(grant, item.id);
    for (let attempt = 0; attempt < 4; attempt++) {
      const prior = await getPrivateRow(db, PRIVATE_OUTBOX, id);
      const decoded = prior ? await decodeQueuedRow(grant, ownerUid, prior) : undefined;
      // Do not silently unblock a rejected edit. It must be reviewed before replacement.
      if (decoded?.blockedReason) throw new Error('OUTBOX_REVIEW_REQUIRED');
      const next = await encodeQueuedRow(grant, ownerUid, item, crypto.randomUUID(), decoded);
      if (await commitPrivateChanges(db, grant, [{ store: PRIVATE_OUTBOX, prior, next }])) return;
    }
    throw new Error('OUTBOX_CONFLICT');
  } finally { db.close(); }
}

async function readLegacyOutbox(): Promise<unknown[]> {
  const db = await openLegacyOutboxDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      const req = tx.objectStore(OUTBOX_STORE).getAll();
      tx.oncomplete = () => resolve(req.result || []);
      tx.onabort = () => reject(tx.error ?? new Error('Legacy outbox read aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('Legacy outbox read failed'));
    });
  } finally { db.close(); }
}

async function readEncryptedOutbox() {
  const actor = getCurrentClinicActorUid();
  const scope = getClinicCacheScope();
  const grant = requireVault(scope);
  if (!actor) throw new Error('OUTBOX_ACTOR_REQUIRED');
  const db = await openClinicDb(scope);
  try {
    // Read the opaque marker and queue rows in the same transaction, not separate samples.
    const { rows, generation } = await new Promise<{ rows: PrivateRow[]; generation: string | null }>((resolve, reject) => {
      const tx = db.transaction([PRIVATE_OUTBOX, SNAPSHOT_STORE], 'readonly');
      const rowsReq = tx.objectStore(PRIVATE_OUTBOX).getAll();
      const markerReq = tx.objectStore(SNAPSHOT_STORE).get(OUTBOX_GENERATION_KEY);
      tx.oncomplete = () => {
        const marker = markerReq.result;
        if (marker !== undefined && (typeof marker !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(marker))) {
          reject(new Error('OUTBOX_GENERATION_INVALID')); return;
        }
        resolve({ rows: rowsReq.result || [], generation: marker ?? null });
      };
      tx.onabort = () => reject(tx.error ?? new Error('OUTBOX_SNAPSHOT_ABORTED'));
      tx.onerror = () => reject(tx.error ?? new Error('OUTBOX_SNAPSHOT_FAILED'));
    });
    const records = await Promise.all(rows.map(row => decodeQueuedRow(grant, actor, row)));
    assertCurrentVault(grant);
    return { actor, grant, records, generation };
  } finally { db.close(); }
}

export async function idbReadOutbox(): Promise<QueuedOutboxMutation[]> {
  const { actor, grant, records } = await readEncryptedOutbox();
  return replayableOutbox(records, actor).map((record: Omit<QueuedOutboxMutation, 'vaultScope'>) => ({ ...record, vaultScope: grant.scope })) as QueuedOutboxMutation[];
}

export async function idbReadOutboxSnapshot(): Promise<{ pending: number; blocked: number; unassigned: number; generation: string | null }> {
  const { actor, grant, records, generation } = await readEncryptedOutbox();
  const legacy = await readLegacyOutbox();
  assertCurrentVault(grant);
  const status = outboxStatus(records, actor);
  return { ...status, unassigned: status.unassigned + legacyRecoveryCount(legacy, actor), generation };
}

export async function idbReadOutboxStatus(): Promise<{ pending: number; blocked: number; unassigned: number }> {
  const { pending, blocked, unassigned } = await idbReadOutboxSnapshot();
  return { pending, blocked, unassigned };
}

async function updateOutboxRevision(item: QueuedOutboxMutation, blockedReason?: 'forbidden' | 'delete_locked' | 'invalid'): Promise<boolean> {
  const grant = requireVault(item.vaultScope);
  if (item.ownerUid !== getCurrentClinicActorUid()) return false;
  const db = await openClinicDb(grant.scope);
  try {
    const id = await outboxToken(grant, item.id);
    const prior = await getPrivateRow(db, PRIVATE_OUTBOX, id);
    if (!prior || prior.revision !== item.revision) return false;
    const decoded = await decodeQueuedRow(grant, item.ownerUid, prior);
    if (decoded.logicalId !== item.id) return false;
    if (blockedReason) {
      const next = await encodeExistingQueuedRow(grant, id, { ...decoded, revision: crypto.randomUUID(), blockedReason });
      return commitPrivateChanges(db, grant, [{ store: PRIVATE_OUTBOX, prior, next }]);
    }
    assertCurrentVault(grant);
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction([PRIVATE_OUTBOX, SNAPSHOT_STORE], 'readwrite');
      const store = tx.objectStore(PRIVATE_OUTBOX);
      const read = store.get(id);
      let removed = false;
      read.onsuccess = () => {
        if (privateRowRevision(read.result) !== item.revision) return;
        try { assertCurrentVault(grant); } catch { tx.abort(); return; }
        store.delete(id);
        tx.objectStore(SNAPSHOT_STORE).put(crypto.randomUUID(), OUTBOX_GENERATION_KEY);
        removed = true;
      };
      tx.oncomplete = () => resolve(removed);
      tx.onabort = () => reject(tx.error ?? new Error('Outbox acknowledgement aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('Outbox acknowledgement failed'));
    });
  } finally { db.close(); }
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

export type TreatmentDraftFields = {
  patientId: string; doctorId: string; editingTreatmentId?: string; linkedAppointmentId: string | null;
  source?: 'patient-detail' | 'standalone'; auto24hReminder?: boolean;
  tooth: string; serviceId: string; title: string; procedure: string; diagnosis: string; plan: string;
  dateKey: string; basePrice: number; labCost: number; materialCost: number; otherCost: number;
  discount: number; insuranceShare: number; insuranceClaimStatus: string; paidAmount: number;
  status: string; notes: string;
  consumables: Array<{inventoryItemId:string;itemName:string;quantityPieces:number;unitName?:string}>;
};
export type TreatmentCheckpoint = {
  version: 1; phase: 'editing' | 'submission_started'; fields: TreatmentDraftFields;
  createdAt: number; updatedAt: number;
};
export function createTreatmentDraftWriter() {
  const grant = requireVault(getClinicCacheScope());
  const id = crypto.randomUUID(); // opaque random key, no patient ID in storage metadata
  const queue = createDraftWriteQueue(async (captured: TreatmentDraftFields, phase: TreatmentCheckpoint['phase']) => {
    assertCurrentVault(grant);
    const db = await openClinicDb(grant.scope);
    try {
      const prior = await getPrivateRow(db, PRIVATE_TREATMENT_DRAFTS, id);
      const previous = await decodePrivate<TreatmentCheckpoint>(grant, PRIVATE_TREATMENT_DRAFTS, prior);
      const record = makeTreatmentCheckpoint(previous, captured, phase, Date.now());
      const next = await encodePrivate(grant, PRIVATE_TREATMENT_DRAFTS, id, record);
      if (!await commitPrivateChanges(db, grant, [{store:PRIVATE_TREATMENT_DRAFTS,prior,next}])) throw Error('DRAFT_CONFLICT');
    } finally {db.close();}
  });
  return {
    assertActive: () => assertCurrentVault(grant),
    checkpoint(fields: TreatmentDraftFields, phase: TreatmentCheckpoint['phase'] = 'editing'): Promise<void> {
      return queue.checkpoint(fields, phase);
    }
  };
}
export async function listTreatmentCheckpoints(): Promise<Array<TreatmentCheckpoint & {id:string}>> {
  const grant=requireVault(getClinicCacheScope());
  const db=await openClinicDb(grant.scope);
  try {
    const rows=await listPrivateRows(db,PRIVATE_TREATMENT_DRAFTS);
    const decoded=await Promise.all(rows.map(async row=>{
      const record=await decodePrivate<TreatmentCheckpoint>(grant,PRIVATE_TREATMENT_DRAFTS,row);
      if(!record || record.version!==1 || !['editing','submission_started'].includes(record.phase))throw Error('DRAFT_INVALID_RECORD');
      return {...record,id:row.id};
    }));
    assertCurrentVault(grant);
    return sortTreatmentDrafts(decoded) as Array<TreatmentCheckpoint & {id:string}>;
  }finally{db.close();}
}


// Single active intent per unlocked permission/actor scope, encrypted at rest.
// No financial payload, amount, patient name or bearer token is stored here.
export type FinancialIntent = {
  version: 1; operationId: string; entityId: string; createdAt: number; phase: 'pending' | 'closed';
  operationKind?: 'upsert' | 'delete' | 'installment-settlement'; // older markers are upserts
};
const FINANCIAL_INTENT_SLOT = 'active';
function validateFinancialIntent(record: FinancialIntent | undefined): FinancialIntent | undefined {
  if (record && (record.version !== 1 || !['pending','closed'].includes(record.phase) ||
      (record.operationKind !== undefined && !['upsert','delete','installment-settlement'].includes(record.operationKind)) ||
      typeof record.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(record.operationId) ||
      typeof record.entityId !== 'string' || !record.entityId || !Number.isFinite(record.createdAt)))
    throw Error('FINANCIAL_INTENT_INVALID');
  return record;
}
export async function readPendingFinancialIntent(): Promise<FinancialIntent | null> {
  const grant = requireVault(getClinicCacheScope());
  const db = await openClinicDb(grant.scope);
  try {
    const row = await getPrivateRow(db, PRIVATE_FINANCIAL_INTENT, FINANCIAL_INTENT_SLOT);
    const intent = validateFinancialIntent(await decodePrivate<FinancialIntent>(grant, PRIVATE_FINANCIAL_INTENT, row));
    assertCurrentVault(grant);
    return intent?.phase === 'pending' ? intent : null;
  } finally { db.close(); }
}
export async function beginFinancialIntent(entityId: string, operationKind:'upsert'|'delete'|'installment-settlement' = 'upsert'): Promise<FinancialIntent> {
  if (!entityId || typeof entityId !== 'string' || !['upsert','delete','installment-settlement'].includes(operationKind)) throw Error('FINANCIAL_INTENT_INVALID');
  const grant = requireVault(getClinicCacheScope());
  const db = await openClinicDb(grant.scope);
  try {
    const prior = await getPrivateRow(db, PRIVATE_FINANCIAL_INTENT, FINANCIAL_INTENT_SLOT);
    const existing = validateFinancialIntent(await decodePrivate<FinancialIntent>(grant, PRIVATE_FINANCIAL_INTENT, prior));
    if (existing?.phase === 'pending') throw Error('FINANCIAL_INTENT_REVIEW_REQUIRED');
    const intent: FinancialIntent = {version:1,operationId:crypto.randomUUID(),entityId,operationKind,createdAt:Date.now(),phase:'pending'};
    const next = await encodePrivate(grant, PRIVATE_FINANCIAL_INTENT, FINANCIAL_INTENT_SLOT, intent);
    if (!await commitPrivateChanges(db, grant, [{store:PRIVATE_FINANCIAL_INTENT,prior,next}])) throw Error('FINANCIAL_INTENT_REVIEW_REQUIRED');
    assertCurrentVault(grant);
    return intent;
  } finally { db.close(); }
}
// Only the caller with a matching verified acknowledgement may close the exact intent.
export async function closeFinancialIntent(operationId: string): Promise<void> {
  const grant = requireVault(getClinicCacheScope());
  const db = await openClinicDb(grant.scope);
  try {
    const prior = await getPrivateRow(db, PRIVATE_FINANCIAL_INTENT, FINANCIAL_INTENT_SLOT);
    const intent = validateFinancialIntent(await decodePrivate<FinancialIntent>(grant, PRIVATE_FINANCIAL_INTENT, prior));
    if (intent?.phase !== 'pending' || intent.operationId !== operationId) throw Error('FINANCIAL_INTENT_CONFLICT');
    const next = await encodePrivate(grant, PRIVATE_FINANCIAL_INTENT, FINANCIAL_INTENT_SLOT, {...intent,phase:'closed'});
    if (!await commitPrivateChanges(db, grant, [{store:PRIVATE_FINANCIAL_INTENT,prior,next}])) throw Error('FINANCIAL_INTENT_CONFLICT');
    assertCurrentVault(grant);
  } finally { db.close(); }
}

// Patient deletion reservations are not an outbox: never replay or expire them automatically.
// Scope-local encrypted HMAC target index, transactional compare-and-swap across tabs.
type PatientDeleteIntent = {version:1; patientId:string; operationId:string; phase:'held'|'rejected'; createdAt:number};
function validatePatientDeleteIntent(value:PatientDeleteIntent|undefined, patientId:string):PatientDeleteIntent|undefined {
  if (value && (value.version!==1 || value.patientId!==patientId || !['held','rejected'].includes(value.phase) ||
      typeof value.operationId!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.operationId) ||
      !Number.isFinite(value.createdAt))) throw Error('PATIENT_DELETE_INTENT_INVALID');
  return value;
}
export async function reservePatientDelete(patientId:string):Promise<string> {
  if(typeof patientId!=='string'||!patientId.trim()) throw Error('PATIENT_DELETE_INTENT_INVALID');
  const grant=requireVault(getClinicCacheScope());
  const db=await openClinicDb(grant.scope);
  try {
    const token=await privateIndexToken(grant.indexKey,grant.scope,'patient-delete',patientId);
    const prior=await getPrivateRow(db,PRIVATE_PATIENT_DELETE,token);
    const existing=validatePatientDeleteIntent(await decodePrivate<PatientDeleteIntent>(grant,PRIVATE_PATIENT_DELETE,prior),patientId);
    if(existing?.phase==='held') throw Error('PATIENT_DELETE_REVIEW_REQUIRED');
    const intent:PatientDeleteIntent={version:1,patientId,operationId:crypto.randomUUID(),phase:'held',createdAt:Date.now()};
    const next=await encodePrivate(grant,PRIVATE_PATIENT_DELETE,token,intent);
    if(!await commitPrivateChanges(db,grant,[{store:PRIVATE_PATIENT_DELETE,prior,next}])) throw Error('PATIENT_DELETE_REVIEW_REQUIRED');
    assertCurrentVault(grant);
    return intent.operationId;
  }finally{db.close();}
}
// Only a definitive current-session server refusal may release this exact reservation.
// Acknowledged, malformed and unknown outcomes remain held pending authoritative reconciliation.
export async function rejectPatientDelete(patientId:string,operationId:string):Promise<void>{
  const grant=requireVault(getClinicCacheScope());
  const db=await openClinicDb(grant.scope);
  try {
    const token=await privateIndexToken(grant.indexKey,grant.scope,'patient-delete',patientId);
    const prior=await getPrivateRow(db,PRIVATE_PATIENT_DELETE,token);
    const intent=validatePatientDeleteIntent(await decodePrivate<PatientDeleteIntent>(grant,PRIVATE_PATIENT_DELETE,prior),patientId);
    if(intent?.phase!=='held'||intent.operationId!==operationId) throw Error('PATIENT_DELETE_INTENT_CONFLICT');
    const next=await encodePrivate(grant,PRIVATE_PATIENT_DELETE,token,{...intent,phase:'rejected'});
    if(!await commitPrivateChanges(db,grant,[{store:PRIVATE_PATIENT_DELETE,prior,next}])) throw Error('PATIENT_DELETE_INTENT_CONFLICT');
    assertCurrentVault(grant);
  }finally{db.close();}
}
