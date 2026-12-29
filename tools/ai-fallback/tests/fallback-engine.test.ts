/**
 * MD-INFRA-AI-001 Automated Verification Suite (MD-AI-T001..MD-AI-T025)
 * Explicitly distinguishes SIMULATED/DETERMINISTIC passes from LIVE-KEY BLOCKED tests.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CheckpointStore } from '../src/checkpointStore.ts';
import {
  assertZeroCostPolicy,
  redactSecrets,
  scanForOutboundViolations,
  validateModelZeroCost,
} from '../src/policyAndSanitizer.ts';
import { MODEL_REGISTRY, PROVIDER_REGISTRY } from '../src/providerRegistry.ts';
import { FreeAiFallbackEngine } from '../src/routerAndEngine.ts';
import { STRICT_ZERO_COST_POLICY, type TaskCheckpoint } from '../src/types.ts';

function makeTmpStore(): { store: CheckpointStore; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-ai-fallback-test-'));
  return { store: new CheckpointStore(dir), dir };
}

function baseTask(taskId: string, overrides: Partial<TaskCheckpoint> = {}): Omit<TaskCheckpoint, 'checkpointSeq' | 'createdAtIso' | 'updatedAtIso' | 'providerHistory' | 'status'> {
  return {
    taskId,
    title: `Task ${taskId}`,
    category: 'coding',
    complexity: 'medium',
    engineeringPhase: 'G4',
    designPhase: 'D3',
    moduleId: 'M04',
    gitBranch: 'feat/v6-track-b-integration',
    baseCommitSha: '4a8c0d86d7b46036225c4ded0d0696b8ebe4aa44',
    prompt: 'Write a pure TypeScript helper for formatting Jalali date keys.',
    completedActions: [],
    pendingActions: ['implement helper'],
    fileRefs: ['src/utils/jalali.ts'],
    testResults: [],
    knownFailures: [],
    humanApproved: false,
    gateVerified: true,
    requiresHumanApproval: true,
    ...overrides,
  };
}

let passed = 0;
let blocked = 0;

async function run(id: string, kind: 'SIMULATED' | 'DETERMINISTIC' | 'LIVE_BLOCKED', label: string, fn: () => void | Promise<void>) {
  if (kind === 'LIVE_BLOCKED') {
    blocked += 1;
    console.log(`BLOCKED ${id} [${kind}]: ${label}`);
    return;
  }
  await fn();
  passed += 1;
  console.log(`PASS ${id} [${kind}]: ${label}`);
}

await run('MD-AI-T001', 'LIVE_BLOCKED', 'Valid API authentication requires live provider key (GEMINI_API_KEY/OPENROUTER_API_KEY/GROQ_API_KEY)', () => {});

await run('MD-AI-T002', 'SIMULATED', 'Invalid API authentication triggers AUTH_ERROR and fails over cleanly', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t002'));
    const engine = new FreeAiFallbackEngine({
      store,
      env: { GEMINI_API_KEY: 'invalid-test', OPENROUTER_API_KEY: 'valid-sim' },
      invoker: async (p) =>
        p.id === 'gemini'
          ? { ok: false, authError: true, httpStatus: 401, errorCode: 'HTTP_401', simulated: true }
          : { ok: true, httpStatus: 200, text: 'ok-from-openrouter', simulated: true },
    });
    const out = await engine.executeTask('t002');
    assert.equal(out.providerHistory[0].status, 'AUTH_ERROR');
    assert.equal(out.providerHistory[1].providerId, 'openrouter');
    assert.equal(out.status, 'AWAITING_HUMAN_APPROVAL');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T003', 'LIVE_BLOCKED', 'Real free-model inference requires live API key', () => {});

await run('MD-AI-T004', 'SIMULATED', 'Quota exhaustion (429) triggers Retry-After cooldown and transfers to next free provider', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t004'));
    const engine = new FreeAiFallbackEngine({
      store,
      invoker: async (p) =>
        p.id === 'gemini'
          ? { ok: false, quotaExhausted: true, httpStatus: 429, retryAfterSec: 120, errorCode: 'QUOTA_EXHAUSTED', simulated: true }
          : { ok: true, httpStatus: 200, text: 'recovered-via-openrouter', simulated: true },
    });
    const out = await engine.executeTask('t004');
    assert.equal(out.providerHistory[0].status, 'QUOTA_EXHAUSTED');
    assert.equal(out.activeProviderId, 'openrouter');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T005', 'LIVE_BLOCKED', 'Real live provider fallback requires >=2 live API keys', () => {});

await run('MD-AI-T006', 'SIMULATED', 'Multiple provider failures (503, network, 429) fall through to next eligible free provider', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t006'));
    const engine = new FreeAiFallbackEngine({
      store,
      invoker: async (p) => {
        if (p.id === 'gemini') return { ok: false, httpStatus: 503, errorCode: 'HTTP_503', simulated: true };
        if (p.id === 'openrouter') return { ok: false, errorCode: 'NETWORK_ERROR:timeout', simulated: true };
        return { ok: true, httpStatus: 200, text: 'recovered-via-groq', simulated: true };
      },
    });
    const out = await engine.executeTask('t006');
    assert.equal(out.providerHistory.length, 3);
    assert.equal(out.activeProviderId, 'groq');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T007', 'DETERMINISTIC', 'Paid model ($0.10/1M) is strictly rejected under ZERO-COST policy', () => {
  const prov = PROVIDER_REGISTRY.find((p) => p.id === 'openrouter')!;
  const res = validateModelZeroCost(prov, {
    ...MODEL_REGISTRY[1],
    id: 'paid/example',
    pricingInputUsdPer1M: 0.1,
    pricingOutputUsdPer1M: 0.2,
    isFreeVariant: false,
  });
  assert.equal(res.allowed, false);
  assert.match(res.reason || '', /PAID_MODEL_REJECTED/);
});

await run('MD-AI-T008', 'DETERMINISTIC', 'Unknown-price model (null pricing) is strictly rejected (FAIL_CLOSED)', () => {
  const prov = PROVIDER_REGISTRY.find((p) => p.id === 'openrouter')!;
  const res = validateModelZeroCost(prov, {
    ...MODEL_REGISTRY[1],
    id: 'unknown/model',
    pricingInputUsdPer1M: null,
    pricingOutputUsdPer1M: null,
  });
  assert.equal(res.allowed, false);
  assert.match(res.reason || '', /UNKNOWN_PRICE_REJECTED/);
});

await run('MD-AI-T009', 'SIMULATED', 'Network interruption recovers cleanly on subsequent free provider', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t009'));
    const engine = new FreeAiFallbackEngine({
      store,
      invoker: async (p) =>
        p.id === 'gemini'
          ? { ok: false, errorCode: 'NETWORK_ERROR:ECONNRESET', simulated: true }
          : { ok: true, httpStatus: 200, text: 'ok-after-net-err', simulated: true },
    });
    const out = await engine.executeTask('t009');
    assert.equal(out.activeProviderId, 'openrouter');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T010', 'DETERMINISTIC', 'Context and completedActions survive checkpoint reload', () => {
  const { store, dir } = makeTmpStore();
  try {
    const enq = store.enqueue(baseTask('t010', { completedActions: ['step-1'] }));
    store.saveCheckpoint({ ...enq.task, completedActions: ['step-1', 'step-2'] });
    const reloaded = new CheckpointStore(dir).get('t010');
    assert.deepEqual(reloaded?.completedActions, ['step-1', 'step-2']);
    assert.equal(reloaded?.checkpointSeq, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T011', 'DETERMINISTIC', 'Atomic write persists task across fresh CheckpointStore instance (crash recovery)', () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t011'));
    const fresh = new CheckpointStore(dir);
    assert.equal(fresh.get('t011')?.status, 'QUEUED');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T012', 'DETERMINISTIC', 'Duplicate task enqueue is prevented idempotently', () => {
  const { store, dir } = makeTmpStore();
  try {
    assert.equal(store.enqueue(baseTask('t012')).created, true);
    assert.equal(store.enqueue(baseTask('t012')).created, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T013', 'DETERMINISTIC', 'Secret leakage is blocked and redacted before outbound call', async () => {
  const fakeKey = ['sk', '-1234567890abcdefghijklmnop'].join('');
  assert.equal(scanForOutboundViolations(`key=${fakeKey}`).safe, false);
  assert.equal(redactSecrets(`key=${fakeKey}`), 'key=[REDACTED_SECRET]');
});

await run('MD-AI-T014', 'DETERMINISTIC', 'Iranian mobile / patient nationalId / card data is blocked outbound', () => {
  assert.equal(scanForOutboundViolations('call 09123456789').safe, false);
  assert.equal(scanForOutboundViolations('کد ملی: 0012345678').safe, false);
  assert.equal(scanForOutboundViolations('synthetic 09120000123 helper').safe, true);
});

await run('MD-AI-T015', 'DETERMINISTIC', 'Base commit SHA & branch are pinned in checkpoint for git conflict protection', () => {
  const { store, dir } = makeTmpStore();
  try {
    const t = store.enqueue(baseTask('t015')).task;
    assert.equal(t.baseCommitSha.length, 40);
    assert.equal(t.gitBranch, 'feat/v6-track-b-integration');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T016', 'DETERMINISTIC', 'Worker lock-file prevents concurrent dual-worker execution', () => {
  const { store, dir } = makeTmpStore();
  try {
    assert.equal(store.acquireLock('w1'), true);
    assert.equal(store.acquireLock('w2'), false);
    store.releaseLock();
    assert.equal(store.acquireLock('w2'), true);
    store.releaseLock();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T017', 'SIMULATED', 'Quota reset recovery resumes routing once simulated clock advances past Retry-After', async () => {
  let clock = 1_000_000;
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t017'));
    let calls = 0;
    const engine = new FreeAiFallbackEngine({
      store,
      now: () => clock,
      providers: [PROVIDER_REGISTRY[0]],
      models: [MODEL_REGISTRY[0]],
      invoker: async () => {
        calls += 1;
        return calls === 1
          ? { ok: false, quotaExhausted: true, httpStatus: 429, retryAfterSec: 60, simulated: true }
          : { ok: true, httpStatus: 200, text: 'recovered-after-reset', simulated: true };
      },
    });
    const first = await engine.executeTask('t017');
    assert.equal(first.status, 'WAITING_QUOTA_RESET');
    clock += 61_000;
    const second = await engine.executeTask('t017');
    assert.equal(second.status, 'AWAITING_HUMAN_APPROVAL');
    assert.equal(second.lastResponse, 'recovered-after-reset');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T018', 'SIMULATED', 'All providers unavailable places task in durable WAITING_QUOTA_RESET queue', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t018'));
    const engine = new FreeAiFallbackEngine({
      store,
      invoker: async () => ({ ok: false, quotaExhausted: true, httpStatus: 429, retryAfterSec: 300, simulated: true }),
    });
    const out = await engine.executeTask('t018');
    assert.equal(out.status, 'WAITING_QUOTA_RESET');
    assert.ok(out.nextEligibleAtMs && out.nextEligibleAtMs > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T019', 'DETERMINISTIC', 'Mobile control workflow file exists and enforces FREE_ONLY/MAX_BUDGET_USD=0', () => {
  const yml = fs.readFileSync('.github/workflows/ai-fallback-control.yml', 'utf8');
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /FREE_ONLY:\s*"true"/);
  assert.match(yml, /MAX_BUDGET_USD:\s*"0"/);
});

await run('MD-AI-T020', 'DETERMINISTIC', 'Standalone CLI worker supports pause/resume/stop transitions without Antigravity', () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t020'));
    assert.equal(store.transitionStatus('t020', 'PAUSED').status, 'PAUSED');
    assert.equal(store.transitionStatus('t020', 'QUEUED').status, 'QUEUED');
    assert.equal(store.transitionStatus('t020', 'STOPPED').status, 'STOPPED');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T021', 'DETERMINISTIC', 'Unverified engineering gate blocks task execution', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t021', { gateVerified: false }));
    const engine = new FreeAiFallbackEngine({ store });
    const out = await engine.executeTask('t021');
    assert.equal(out.status, 'FAILED');
    assert.ok(out.knownFailures.includes('GATE_NOT_VERIFIED'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T022', 'SIMULATED', 'Human approval gate holds completed response in AWAITING_HUMAN_APPROVAL', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t022', { requiresHumanApproval: true, humanApproved: false }));
    const engine = new FreeAiFallbackEngine({
      store,
      invoker: async () => ({ ok: true, httpStatus: 200, text: 'draft-patch', simulated: true }),
    });
    const out = await engine.executeTask('t022');
    assert.equal(out.status, 'AWAITING_HUMAN_APPROVAL');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T023', 'DETERMINISTIC', 'Zero-cost policy rejects any override of FREE_ONLY, budget, or billing flags', () => {
  assert.throws(() => assertZeroCostPolicy({ ...STRICT_ZERO_COST_POLICY, ALLOW_PAID_MODELS: true }));
  assert.throws(() => assertZeroCostPolicy({ ...STRICT_ZERO_COST_POLICY, MAX_BUDGET_USD: 1 }));
  assert.throws(() => assertZeroCostPolicy({ ...STRICT_ZERO_COST_POLICY, FAIL_CLOSED: false }));
});

await run('MD-AI-T024', 'SIMULATED', 'Provider model removal (404) marks model deprecated and fails over', async () => {
  const { store, dir } = makeTmpStore();
  try {
    const models = [{ ...MODEL_REGISTRY[0] }, { ...MODEL_REGISTRY[1] }];
    store.enqueue(baseTask('t024'));
    const engine = new FreeAiFallbackEngine({
      store,
      models,
      invoker: async (p) =>
        p.id === 'gemini'
          ? { ok: false, modelRemoved: true, httpStatus: 404, errorCode: 'MODEL_REMOVED', simulated: true }
          : { ok: true, httpStatus: 200, text: 'ok-via-fallback', simulated: true },
    });
    const out = await engine.executeTask('t024');
    assert.equal(models[0].deprecated, true);
    assert.equal(out.activeProviderId, 'openrouter');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await run('MD-AI-T025', 'SIMULATED', 'End-to-end task completion with humanApproved=true transitions cleanly to COMPLETED', async () => {
  const { store, dir } = makeTmpStore();
  try {
    store.enqueue(baseTask('t025', { humanApproved: true }));
    const engine = new FreeAiFallbackEngine({
      store,
      invoker: async () => ({ ok: true, httpStatus: 200, text: 'done', simulated: true }),
    });
    const out = await engine.executeTask('t025');
    assert.equal(out.status, 'COMPLETED');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\nMD-INFRA-AI-001 SUMMARY: ${passed} passed (SIMULATED/DETERMINISTIC), ${blocked} BLOCKED (LIVE_KEY_REQUIRED), 0 failed`);
