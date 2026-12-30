import type {
  ModelDefinition,
  ProviderDefinition,
  ZeroCostPolicy,
} from './types.ts';
import { STRICT_ZERO_COST_POLICY } from './types.ts';

export function assertZeroCostPolicy(policy: Partial<ZeroCostPolicy> = {}): ZeroCostPolicy {
  const effective: ZeroCostPolicy = {
    ...STRICT_ZERO_COST_POLICY,
    ...policy,
  };
  if (effective.FREE_ONLY !== true) throw new Error('POLICY_VIOLATION:FREE_ONLY_MUST_BE_TRUE');
  if (effective.ALLOW_PAID_MODELS !== false) throw new Error('POLICY_VIOLATION:PAID_MODELS_FORBIDDEN');
  if (effective.ALLOW_PAID_FALLBACK !== false) throw new Error('POLICY_VIOLATION:PAID_FALLBACK_FORBIDDEN');
  if (effective.ALLOW_AUTO_BILLING !== false) throw new Error('POLICY_VIOLATION:AUTO_BILLING_FORBIDDEN');
  if (effective.MAX_BUDGET_USD !== 0) throw new Error('POLICY_VIOLATION:MAX_BUDGET_MUST_BE_ZERO');
  if (effective.FAIL_CLOSED !== true) throw new Error('POLICY_VIOLATION:FAIL_CLOSED_MUST_BE_TRUE');
  return effective;
}

export function validateModelZeroCost(
  provider: ProviderDefinition,
  model: ModelDefinition,
  policy: ZeroCostPolicy = STRICT_ZERO_COST_POLICY
): { allowed: boolean; reason?: string } {
  assertZeroCostPolicy(policy);

  if (provider.protocol === 'ollama') {
    return { allowed: true };
  }
  if (!provider.enabledByDefault) {
    return { allowed: false, reason: `PROVIDER_DISABLED:${provider.id}` };
  }
  if (provider.freeEligibility === 'EXCLUDED_PAID_OR_UNVERIFIED') {
    return { allowed: false, reason: `PROVIDER_NOT_VERIFIED_FREE:${provider.id}` };
  }
  if (!provider.billingVerifiedZeroUsd) {
    return { allowed: false, reason: `BILLING_POLICY_UNVERIFIED:${provider.id}` };
  }
  if (model.deprecated) {
    return { allowed: false, reason: `MODEL_DEPRECATED:${model.id}` };
  }
  // FAIL_CLOSED: unknown pricing (null) is strictly rejected!
  if (model.pricingInputUsdPer1M === null || model.pricingOutputUsdPer1M === null) {
    return { allowed: false, reason: `UNKNOWN_PRICE_REJECTED:${model.id}` };
  }
  if (model.pricingInputUsdPer1M !== 0 || model.pricingOutputUsdPer1M !== 0) {
    return { allowed: false, reason: `PAID_MODEL_REJECTED:${model.id}` };
  }
  if (!model.isFreeVariant) {
    return { allowed: false, reason: `NON_FREE_VARIANT_REJECTED:${model.id}` };
  }
  return { allowed: true };
}

const SECRET_PATTERNS: Array<{ code: string; re: RegExp }> = [
  { code: 'PRIVATE_KEY', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { code: 'GOOGLE_API_KEY', re: /AIza[0-9A-Za-z_-]{30,}/ },
  { code: 'OPENAI_STYLE_KEY', re: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { code: 'GROQ_KEY', re: /\bgsk_[A-Za-z0-9]{20,}/ },
  { code: 'HF_TOKEN', re: /\bhf_[A-Za-z0-9]{20,}/ },
  { code: 'GITHUB_PAT', re: /\bgh[pousr]_[A-Za-z0-9]{25,}/ },
  { code: 'POSTGRES_URL_WITH_PASSWORD', re: /postgres(?:ql)?:\/\/[^:\s]+:[^@\s$<{]{4,}@/i },
  { code: 'BEARER_TOKEN', re: /Bearer\s+[A-Za-z0-9._-]{25,}/i },
];

const SENSITIVE_DATA_PATTERNS: Array<{ code: string; re: RegExp }> = [
  // Iranian mobile numbers (09xxxxxxxxx / +989xxxxxxxxx) — block real-looking numbers unless synthetic 0912000xxxx
  { code: 'IRAN_MOBILE_NUMBER', re: /(?:\+98|0098|0)9(?!120000)\d{9}\b/ },
  // Potential Iranian National ID (10 consecutive digits inside patient/nationalId context)
  { code: 'PATIENT_NATIONAL_ID_CONTEXT', re: /(?:nationalId|کد\s*ملی|کدملی)\s*[:=]\s*["']?\d{10}["']?/i },
  // Clinical / financial raw database dump keywords
  { code: 'PHI_EXPORT_MARKER', re: /MINADENTAL_PHI_EXPORT|medicalAlerts\s*[:=]\s*["'][^"']{5,}["']/i },
  { code: 'CARD_NUMBER_CANDIDATE', re: /\b(?:\d{4}[-\s]?){3}\d{4}\b/ },
];

export function scanForOutboundViolations(text: string): {
  safe: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  for (const p of SECRET_PATTERNS) {
    if (p.re.test(text)) violations.push(`SECRET:${p.code}`);
  }
  for (const p of SENSITIVE_DATA_PATTERNS) {
    if (p.re.test(text)) violations.push(`SENSITIVE_DATA:${p.code}`);
  }
  return { safe: violations.length === 0, violations };
}

export function redactSecrets(input: string): string {
  let out = input;
  for (const p of SECRET_PATTERNS) {
    out = out.replace(new RegExp(p.re.source, p.re.flags.includes('g') ? p.re.flags : `${p.re.flags}g`), '[REDACTED_SECRET]');
  }
  return out;
}
