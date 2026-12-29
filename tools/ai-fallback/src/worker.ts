import { CheckpointStore } from './checkpointStore.ts';
import { PROVIDER_REGISTRY } from './providerRegistry.ts';
import { FreeAiFallbackEngine, resolveProviderApiKey } from './routerAndEngine.ts';
import { STRICT_ZERO_COST_POLICY } from './types.ts';

const args = process.argv.slice(2);
const cmd = args[0] || '--status';
const taskId = args[1];

const store = new CheckpointStore();
const engine = new FreeAiFallbackEngine({ store, policy: STRICT_ZERO_COST_POLICY });

async function main() {
  if (cmd === '--status') {
    const providers = PROVIDER_REGISTRY.map((p) => ({
      id: p.id,
      name: p.name,
      enabledByDefault: p.enabledByDefault,
      freeEligibility: p.freeEligibility,
      billingVerifiedZeroUsd: p.billingVerifiedZeroUsd,
      hasCredential: p.authEnvVars.length === 0 || Boolean(resolveProviderApiKey(p)),
      registrationUrl: p.registrationUrl,
    }));
    console.log(JSON.stringify({ policy: STRICT_ZERO_COST_POLICY, providers, tasks: store.list() }, null, 2));
    return;
  }

  if (cmd === '--pause' && taskId) {
    console.log(JSON.stringify(store.transitionStatus(taskId, 'PAUSED'), null, 2));
    return;
  }
  if (cmd === '--resume' && taskId) {
    console.log(JSON.stringify(store.transitionStatus(taskId, 'QUEUED'), null, 2));
    return;
  }
  if (cmd === '--stop' && taskId) {
    console.log(JSON.stringify(store.transitionStatus(taskId, 'STOPPED'), null, 2));
    return;
  }
  if (cmd === '--retry' && taskId) {
    store.transitionStatus(taskId, 'QUEUED');
    if (!store.acquireLock('cli-worker')) throw new Error('WORKER_LOCK_BUSY');
    try {
      console.log(JSON.stringify(await engine.executeTask(taskId), null, 2));
    } finally {
      store.releaseLock();
    }
    return;
  }
  if (cmd === '--run-once') {
    if (!store.acquireLock('cli-worker')) throw new Error('WORKER_LOCK_BUSY');
    try {
      const next = store.list().find((t) => t.status === 'QUEUED' || t.status === 'WAITING_QUOTA_RESET');
      if (!next) {
        console.log(JSON.stringify({ message: 'NO_QUEUED_TASKS' }));
        return;
      }
      console.log(JSON.stringify(await engine.executeTask(next.taskId), null, 2));
    } finally {
      store.releaseLock();
    }
    return;
  }

  console.error('Usage: worker.ts [--status | --run-once | --pause <id> | --resume <id> | --stop <id> | --retry <id>]');
  process.exitCode = 2;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
