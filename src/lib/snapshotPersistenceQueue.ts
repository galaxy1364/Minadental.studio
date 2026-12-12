// Single writer per mounted provider. A later payload may advance ONLY over this writer's own successful commit.
export type VersionedWriteResult<V> = {kind: 'committed' | 'unchanged'; version: V} | {kind: 'conflict' | 'unavailable'};
export function createSnapshotPersistenceQueue<P, V>(options: {
  initialVersion: V;
  isCurrent: () => boolean;
  write: (payload: P, version: V) => Promise<VersionedWriteResult<V>>;
  onResult: (result: VersionedWriteResult<V>) => void;
}) {
  let version = options.initialVersion;
  let pending: {payload: P} | null = null;
  let running = false, stopped = false;
  const active = () => !stopped && options.isCurrent();
  const stop = () => { stopped = true; pending = null; };
  async function drain() {
    if (running || !active()) return;
    running = true;
    try {
      while (pending && active()) {
        const {payload} = pending;
        pending = null;
        let result: VersionedWriteResult<V>;
        try { result = await options.write(payload, version); }
        catch { result = {kind: 'unavailable'}; }
        if (!active()) { stop(); return; }
        if ('version' in result) version = result.version;
        else stop(); // External conflict / uncertain commit: no automatic rebase or retry.
        options.onResult(result);
      }
    } finally { running = false; }
  }
  return {
    offer(payload: P): boolean {
      if (!active()) return false;
      pending = {payload: structuredClone(payload)};
      void drain().catch(() => stop());
      return true;
    },
    stop,
  };
}
