import { CheckpointStore } from './checkpointStore.ts';
import {
  assertZeroCostPolicy,
  redactSecrets,
  scanForOutboundViolations,
  validateModelZeroCost,
} from './policyAndSanitizer.ts';
import { MODEL_REGISTRY, PROVIDER_REGISTRY } from './providerRegistry.ts';
import type {
  ModelDefinition,
  ProviderDefinition,
  ProviderHealthState,
  TaskCheckpoint,
  ZeroCostPolicy,
} from './types.ts';
import { STRICT_ZERO_COST_POLICY } from './types.ts';

export interface AdapterCallResult {
  ok: boolean;
  text?: string;
  httpStatus?: number;
  errorCode?: string;
  retryAfterSec?: number;
  quotaExhausted?: boolean;
  modelRemoved?: boolean;
  authError?: boolean;
  simulated?: boolean;
}

export type ProviderInvoker = (
  provider: ProviderDefinition,
  model: ModelDefinition,
  prompt: string,
  apiKey: string | undefined
) => Promise<AdapterCallResult>;

export function resolveProviderApiKey(provider: ProviderDefinition, env: NodeJS.ProcessEnv = process.env): string | undefined {
  for (const name of provider.authEnvVars) {
    const val = env[name];
    if (val && val.trim()) return val.trim();
  }
  return undefined;
}

export const defaultHttpInvoker: ProviderInvoker = async (provider, model, prompt, apiKey) => {
  if (provider.protocol !== 'ollama' && !apiKey) {
    return { ok: false, authError: true, errorCode: 'MISSING_API_KEY' };
  }

  try {
    let url = '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    let body = '';

    if (provider.protocol === 'gemini') {
      url = `${provider.apiBaseUrl}/models/${encodeURIComponent(model.id)}:generateContent?key=${encodeURIComponent(apiKey!)}`;
      body = JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2 },
      });
    } else {
      url = `${provider.apiBaseUrl}/chat/completions`;
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      body = JSON.stringify({
        model: model.id,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
      });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(30_000),
    });

    const retryAfterRaw = res.headers.get('retry-after');
    const retryAfterSec = retryAfterRaw && /^\d+$/.test(retryAfterRaw) ? Number(retryAfterRaw) : undefined;

    if (!res.ok) {
      const errText = redactSecrets(await res.text().catch(() => ''));
      if (res.status === 401 || res.status === 403) {
        return { ok: false, httpStatus: res.status, authError: true, errorCode: `HTTP_${res.status}` };
      }
      if (res.status === 429 || /quota|rate.?limit/i.test(errText)) {
        return {
          ok: false,
          httpStatus: res.status,
          quotaExhausted: true,
          retryAfterSec: retryAfterSec ?? 60,
          errorCode: 'QUOTA_EXHAUSTED',
        };
      }
      if (res.status === 404 || /model.*not.*found|deprecated/i.test(errText)) {
        return { ok: false, httpStatus: res.status, modelRemoved: true, errorCode: 'MODEL_REMOVED' };
      }
      return { ok: false, httpStatus: res.status, errorCode: `HTTP_${res.status}`, retryAfterSec };
    }

    const json = (await res.json()) as Record<string, any>;
    const text =
      provider.protocol === 'gemini'
        ? json?.candidates?.[0]?.content?.parts?.[0]?.text
        : json?.choices?.[0]?.message?.content;

    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, httpStatus: res.status, errorCode: 'INVALID_EMPTY_RESPONSE' };
    }
    return { ok: true, httpStatus: res.status, text };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, errorCode: `NETWORK_ERROR:${redactSecrets(msg).slice(0, 80)}` };
  }
};

export interface EngineOptions {
  store: CheckpointStore;
  providers?: ProviderDefinition[];
  models?: ModelDefinition[];
  policy?: ZeroCostPolicy;
  invoker?: ProviderInvoker;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  maxAttemptsPerTask?: number;
}

export class FreeAiFallbackEngine {
  private readonly store: CheckpointStore;
  private readonly providers: ProviderDefinition[];
  private readonly models: ModelDefinition[];
  private readonly policy: ZeroCostPolicy;
  private readonly invoker: ProviderInvoker;
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => number;
  private readonly maxAttemptsPerTask: number;
  private readonly health = new Map<string, ProviderHealthState>();

  constructor(opts: EngineOptions) {
    this.store = opts.store;
    this.providers = [...(opts.providers ?? PROVIDER_REGISTRY)].sort((a, b) => a.priority - b.priority);
    this.models = opts.models ?? MODEL_REGISTRY;
    this.policy = assertZeroCostPolicy(opts.policy ?? STRICT_ZERO_COST_POLICY);
    this.invoker = opts.invoker ?? defaultHttpInvoker;
    this.env = opts.env ?? process.env;
    this.now = opts.now ?? (() => Date.now());
    this.maxAttemptsPerTask = opts.maxAttemptsPerTask ?? 6;
  }

  private getHealth(providerId: string): ProviderHealthState {
    let state = this.health.get(providerId);
    if (!state) {
      state = {
        consecutiveFailures: 0,
        cooldownUntilMs: 0,
        circuitOpen: false,
        quotaExhaustedUntilMs: 0,
      };
      this.health.set(providerId, state);
    }
    return state;
  }

  selectCandidates(task: TaskCheckpoint): Array<{ provider: ProviderDefinition; model: ModelDefinition }> {
    const tNow = this.now();
    const out: Array<{ provider: ProviderDefinition; model: ModelDefinition }> = [];
    for (const provider of this.providers) {
      const h = this.getHealth(provider.id);
      if (h.quotaExhaustedUntilMs > tNow) continue;
      if (h.cooldownUntilMs > tNow) continue;
      const models = this.models.filter((m) => m.providerId === provider.id);
      for (const model of models) {
        const check = validateModelZeroCost(provider, model, this.policy);
        if (!check.allowed) continue;
        if (task.complexity === 'high' && model.minComplexity === 'low' && provider.protocol !== 'ollama') {
          // Prefer stronger models for high-complexity critical tasks
          continue;
        }
        out.push({ provider, model });
      }
    }
    // Reset circuit automatically if cooldown passed and no other candidate matched
    return out;
  }

  async executeTask(taskId: string): Promise<TaskCheckpoint> {
    let task = this.store.get(taskId);
    if (!task) throw new Error(`TASK_NOT_FOUND:${taskId}`);

    if (task.status === 'PAUSED' || task.status === 'STOPPED') {
      return task;
    }

    // Engineering gate & human approval enforcement (MD-AI-T021 / T022)
    if (!task.gateVerified) {
      return this.store.saveCheckpoint({
        ...task,
        status: 'FAILED',
        knownFailures: [...task.knownFailures, 'GATE_NOT_VERIFIED'],
      });
    }

    // Outbound secret & PHI blocking (MD-AI-T013 / T014)
    const scan = scanForOutboundViolations(task.prompt);
    if (!scan.safe) {
      return this.store.saveCheckpoint({
        ...task,
        status: 'FAILED',
        knownFailures: [...task.knownFailures, ...scan.violations],
      });
    }

    task = this.store.saveCheckpoint({ ...task, status: 'RUNNING' });
    const candidates = this.selectCandidates(task);
    let attempts = 0;
    let earliestResetMs = Number.POSITIVE_INFINITY;

    for (const { provider, model } of candidates) {
      if (attempts >= this.maxAttemptsPerTask) break;
      attempts += 1;

      // Checkpoint before provider transition (Section 9)
      task = this.store.saveCheckpoint({
        ...task,
        activeProviderId: provider.id,
        activeModelId: model.id,
      });

      const apiKey = resolveProviderApiKey(provider, this.env);
      const res = await this.invoker(provider, model, task.prompt, apiKey);
      const h = this.getHealth(provider.id);

      if (res.ok && res.text) {
        h.consecutiveFailures = 0;
        h.circuitOpen = false;
        h.cooldownUntilMs = 0;
        return this.store.saveCheckpoint({
          ...task,
          status: task.requiresHumanApproval && !task.humanApproved ? 'AWAITING_HUMAN_APPROVAL' : 'COMPLETED',
          lastResponse: redactSecrets(res.text),
          providerHistory: [
            ...task.providerHistory,
            {
              timestampIso: new Date(this.now()).toISOString(),
              providerId: provider.id,
              modelId: model.id,
              status: 'OK',
              httpStatus: res.httpStatus,
              simulated: res.simulated,
            },
          ],
        });
      }

      h.consecutiveFailures += 1;
      h.lastHttpStatus = res.httpStatus;
      h.lastError = res.errorCode;

      if (res.quotaExhausted) {
        const waitMs = (res.retryAfterSec ?? 3600) * 1000;
        h.quotaExhaustedUntilMs = this.now() + waitMs;
        earliestResetMs = Math.min(earliestResetMs, h.quotaExhaustedUntilMs);
        task = this.store.saveCheckpoint({
          ...task,
          providerHistory: [
            ...task.providerHistory,
            {
              timestampIso: new Date(this.now()).toISOString(),
              providerId: provider.id,
              modelId: model.id,
              status: 'QUOTA_EXHAUSTED',
              httpStatus: res.httpStatus,
              retryAfterSec: res.retryAfterSec,
              errorCode: res.errorCode,
              simulated: res.simulated,
            },
          ],
        });
        continue;
      }

      if (res.modelRemoved) {
        model.deprecated = true;
        task = this.store.saveCheckpoint({
          ...task,
          providerHistory: [
            ...task.providerHistory,
            {
              timestampIso: new Date(this.now()).toISOString(),
              providerId: provider.id,
              modelId: model.id,
              status: 'MODEL_REMOVED',
              httpStatus: res.httpStatus,
              errorCode: res.errorCode,
              simulated: res.simulated,
            },
          ],
        });
        continue;
      }

      const backoffMs = Math.min(60_000, (res.retryAfterSec ?? 2 ** Math.min(h.consecutiveFailures, 5)) * 1000);
      h.cooldownUntilMs = this.now() + backoffMs;
      if (h.consecutiveFailures >= 3) h.circuitOpen = true;
      earliestResetMs = Math.min(earliestResetMs, h.cooldownUntilMs);

      task = this.store.saveCheckpoint({
        ...task,
        providerHistory: [
          ...task.providerHistory,
          {
            timestampIso: new Date(this.now()).toISOString(),
            providerId: provider.id,
            modelId: model.id,
            status: res.authError ? 'AUTH_ERROR' : 'RETRYABLE_ERROR',
            httpStatus: res.httpStatus,
            errorCode: res.errorCode,
            retryAfterSec: res.retryAfterSec,
            simulated: res.simulated,
          },
        ],
      });
    }

    // All providers unavailable -> durable waiting queue until quota reset (MD-AI-T017 / T018)
    return this.store.saveCheckpoint({
      ...task,
      status: 'WAITING_QUOTA_RESET',
      nextEligibleAtMs: Number.isFinite(earliestResetMs) ? earliestResetMs : this.now() + 3600_000,
    });
  }
}
