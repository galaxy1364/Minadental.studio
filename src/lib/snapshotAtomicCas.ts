// Conservative structured-clone comparison, preserved from Continuity 165.
export function sameProtectedKvValue(a: unknown, b: unknown, depth = 0): boolean {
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
// The marker shares the same IDB transaction as compare-and-put. The queue writer
// already updates this marker atomically with every mutation of encrypted_outbox_v1.
export async function compareAndWriteProtectedKv(db: IDBDatabase, key: string, prior: unknown, encrypted: unknown, isCurrent: () => boolean, recoveryGeneration?: string | null) {
  if (!isCurrent()) throw new Error('VAULT_SESSION_CHANGED');
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('clinic_kv', 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('clinic_kv');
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
        const putCurrent = () => {
          if (!isCurrent()) return abort(new Error('VAULT_SESSION_CHANGED'));
          const put = store.put(encrypted, key);
          put.onsuccess = () => { try { if (!isCurrent()) abort(new Error('VAULT_SESSION_CHANGED')); } catch (e) { abort(e); } };
        };
        if (recoveryGeneration === undefined) putCurrent();
        else {
          const marker = store.get('__outbox_generation_v1__');
          marker.onsuccess = () => {
            try {
              if ((marker.result ?? null) !== recoveryGeneration) return abort(new Error('VAULT_WRITE_CONFLICT'));
              putCurrent();
            } catch (e) { abort(e); }
          };
        }
      } catch (e) { abort(e); }
    };
  });
}
