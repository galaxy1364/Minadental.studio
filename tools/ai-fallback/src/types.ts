export type TaskCategory =
  | 'architecture'
  | 'coding'
  | 'bugfix'
  | 'unit_test'
  | 'integration_test'
  | 'security_review'
  | 'ui_ux_review'
  | 'documentation'
  | 'performance'
  | 'db_migration'
  | 'sync_testing';

export type TaskStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'PAUSED'
  | 'STOPPED'
  | 'WAITING_QUOTA_RESET'
  | 'FAILED'
  | 'AWAITING_HUMAN_APPROVAL'
  | 'COMPLETED';

export type FreeEligibility =
  | 'VERIFIED_FREE'
  | 'LOCAL_FREE'
  | 'REQUIRES_ACCOUNT_CHECK'
  | 'EXCLUDED_PAID_OR_UNVERIFIED';

export interface ZeroCostPolicy {
  FREE_ONLY: boolean;
  ALLOW_PAID_MODELS: boolean;
  ALLOW_PAID_FALLBACK: boolean;
  ALLOW_AUTO_BILLING: boolean;
  MAX_BUDGET_USD: number;
  FAIL_CLOSED: boolean;
}

export const STRICT_ZERO_COST_POLICY: ZeroCostPolicy = Object.freeze({
  FREE_ONLY: true,
  ALLOW_PAID_MODELS: false,
  ALLOW_PAID_FALLBACK: false,
  ALLOW_AUTO_BILLING: false,
  MAX_BUDGET_USD: 0,
  FAIL_CLOSED: true,
});

export interface ProviderDefinition {
  id: string;
  name: string;
  priority: number;
  protocol: 'gemini' | 'openai_compatible' | 'ollama' | 'native_antigravity';
  apiBaseUrl: string;
  registrationUrl: string;
  docsUrl: string;
  authEnvVars: string[];
  freeEligibility: FreeEligibility;
  billingVerifiedZeroUsd: boolean;
  dataRetentionNote: string;
  quotaResetNote: string;
  geoNote: string;
  defaultLimits: {
    rpm: number | null;
    tpm: number | null;
    rpd: number | null;
    tpd: number | null;
  };
  enabledByDefault: boolean;
}

export interface ModelDefinition {
  id: string;
  providerId: string;
  pricingInputUsdPer1M: number | null;
  pricingOutputUsdPer1M: number | null;
  isFreeVariant: boolean;
  contextWindow: number;
  supportsToolCalling: boolean;
  supportsStructuredOutput: boolean;
  categories: TaskCategory[];
  minComplexity: 'low' | 'medium' | 'high';
  deprecated?: boolean;
}

export interface FallbackAttemptRecord {
  timestampIso: string;
  providerId: string;
  modelId: string;
  status: 'OK' | 'RETRYABLE_ERROR' | 'AUTH_ERROR' | 'MODEL_REMOVED' | 'POLICY_BLOCKED' | 'QUOTA_EXHAUSTED';
  httpStatus?: number;
  errorCode?: string;
  retryAfterSec?: number;
  simulated?: boolean;
}

export interface TaskCheckpoint {
  taskId: string;
  title: string;
  category: TaskCategory;
  complexity: 'low' | 'medium' | 'high';
  engineeringPhase: string;
  designPhase: string;
  moduleId: string;
  gitBranch: string;
  baseCommitSha: string;
  status: TaskStatus;
  checkpointSeq: number;
  prompt: string;
  completedActions: string[];
  pendingActions: string[];
  fileRefs: string[];
  testResults: string[];
  knownFailures: string[];
  providerHistory: FallbackAttemptRecord[];
  activeProviderId?: string;
  activeModelId?: string;
  lastResponse?: string;
  nextEligibleAtMs?: number;
  humanApproved: boolean;
  gateVerified: boolean;
  requiresHumanApproval: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ProviderHealthState {
  consecutiveFailures: number;
  cooldownUntilMs: number;
  circuitOpen: boolean;
  quotaExhaustedUntilMs: number;
  lastError?: string;
  lastHttpStatus?: number;
}
