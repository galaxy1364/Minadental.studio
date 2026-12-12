#!/usr/bin/env python3
"""Local-only candidate patch, guarded by exact Git SHA and file blob. No git push."""
from pathlib import Path
import subprocess, sys
BASE='28c18789e8785eb873eb0a133848a30f30e21fdb'
BLOB='fd90137fec3dc34234cac10af64c37352ddff8aa'
OLD='''async function writeProtectedKv(recordKey: string, value: unknown, expectedScope = getClinicCacheScope()) {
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
}'''
NEW='''// Compare structured-cloned values conservatively. Unsupported legacy values fail closed.
function sameProtectedKvValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (depth > 128 || !a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a instanceof Uint8Array || b instanceof Uint8Array) {
    return a instanceof Uint8Array && b instanceof Uint8Array && a.length === b.length && a.every((v, i) => v === b[i]);
  }
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return false;
  if (!Array.isArray(a) && (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype)) return false;
  const left = Object.keys(a).sort(), right = Object.keys(b).sort();
  const av = a as Record<string, unknown>, bv = b as Record<string, unknown>;
  return left.length === right.length && left.every((k, i) => k === right[i] && sameProtectedKvValue(av[k], bv[k], depth + 1));
}
async function compareAndWriteProtectedKv(db: IDBDatabase, key: string, prior: unknown, encrypted: unknown, isCurrent: () => boolean) {
  if (!isCurrent()) throw new Error('VAULT_SESSION_CHANGED');
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite', { durability: 'strict' });
    const store = tx.objectStore(SNAPSHOT_STORE);
    let failure: unknown;
    const abort = (reason: unknown) => { failure = reason; try { tx.abort(); } catch { /* terminal event handles result */ } };
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('VAULT_WRITE_ABORTED'));
    tx.onerror = () => { failure = tx.error ?? new Error('VAULT_WRITE_FAILED'); };
    tx.oncomplete = () => {
      // Commit is already durable; a late session change must not be reported as a rollback.
      if (isCurrent()) resolve(); else reject(new Error('VAULT_COMMITTED_SESSION_CHANGED'));
    };
    const req = store.get(key);
    req.onsuccess = () => {
      try {
        if (!isCurrent()) return abort(new Error('VAULT_SESSION_CHANGED'));
        if (!sameProtectedKvValue(req.result, prior)) return abort(new Error('VAULT_WRITE_CONFLICT'));
        const put = store.put(encrypted, key);
        put.onsuccess = () => { try { if (!isCurrent()) abort(new Error('VAULT_SESSION_CHANGED')); } catch (e) { abort(e); } };
      } catch (e) { abort(e); }
    };
  });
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
}'''
def main():
    if len(sys.argv)!=2: raise SystemExit('usage: apply-protected-kv-cas.py /path/to/clean/checkout')
    repo=Path(sys.argv[1]).resolve()
    def git(*args): return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()
    if git('rev-parse','HEAD')!=BASE or git('status','--porcelain'): raise SystemExit('Exact clean baseline required')
    path=repo/'src/utils/clinicIndexedDb.ts'
    if git('hash-object',str(path))!=BLOB: raise SystemExit('Source blob mismatch')
    data=path.read_text(encoding='utf-8')
    if data.count(OLD)!=1: raise SystemExit('Exact anchor required')
    path.write_text(data.replace(OLD,NEW),encoding='utf-8')
    print('Local candidate applied; full integration tests required. NO PUSH.')
if __name__=='__main__': main()
