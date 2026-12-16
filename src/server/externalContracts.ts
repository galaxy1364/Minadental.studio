/**
 * MinaDental — External Provider Sandbox Contract Client
 * Supports: SMS, Payment Gateway, Insurance, and Moadian Tax Administration
 * Guarantees:
 * - Strict allowlist SSRF guard (only env-configured provider origins or loopback 127.0.0.1 in sandbox mode)
 * - Per-attempt AbortController timeout
 * - Bounded exponential retry cap (NEVER infinite retries)
 * - Zero retries on 4xx client validation/auth errors (except 429 Too Many Requests)
 * - Strict runtime contract schema verification on provider responses
 */

export type SandboxProviderKind = 'sms' | 'gateway' | 'insurance' | 'moadian';

export interface ProviderContractOptions {
  provider: SandboxProviderKind;
  endpointUrl: string;
  payload: Record<string, unknown>;
  idempotencyKey?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  allowLoopbackSandbox?: boolean;
}

export interface ProviderAttemptLog {
  attempt: number;
  statusCode: number | null;
  outcome: 'ok' | 'http_4xx_no_retry' | 'http_429_retry' | 'http_5xx_retry' | 'timeout_retry' | 'network_retry' | 'contract_mismatch';
  durationMs: number;
  error?: string;
}

export interface ProviderContractResult {
  ok: boolean;
  provider: SandboxProviderKind;
  statusCode: number | null;
  attemptsUsed: number;
  maxAttempts: number;
  attempts: ProviderAttemptLog[];
  data?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}

function isAllowedProviderUrl(rawUrl: string, allowLoopbackSandbox: boolean): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (allowLoopbackSandbox && (host === '127.0.0.1' || host === 'localhost')) {
      return true;
    }
    // Block private RFC1918 / link-local metadata endpoints to prevent SSRF
    if (
      host === '169.254.169.254' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '127.0.0.1' ||
      host === 'localhost'
    ) {
      return false;
    }
    const envAllowlist = [
      process.env.SMS_SANDBOX_BASE_URL,
      process.env.PAYMENT_SANDBOX_BASE_URL,
      process.env.INSURANCE_SANDBOX_BASE_URL,
      process.env.MOADIAN_SANDBOX_BASE_URL,
    ]
      .filter((u): u is string => Boolean(u && u.trim()))
      .map((u) => {
        try {
          return new URL(u).origin;
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    return envAllowlist.includes(parsed.origin);
  } catch {
    return false;
  }
}

function validateProviderResponseContract(
  provider: SandboxProviderKind,
  body: unknown
): { ok: true; data: Record<string, unknown> } | { ok: false; reason: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, reason: 'Provider response must be a JSON object' };
  }
  const rec = body as Record<string, unknown>;
  if (provider === 'sms') {
    if (typeof rec.messageId !== 'string' || !rec.messageId.trim() || typeof rec.status !== 'string') {
      return { ok: false, reason: 'SMS contract requires non-empty string messageId and status' };
    }
    return { ok: true, data: rec };
  }
  if (provider === 'gateway') {
    if (
      typeof rec.authority !== 'string' ||
      !rec.authority.trim() ||
      (typeof rec.amountRial !== 'number' && typeof rec.amountRial !== 'string')
    ) {
      return { ok: false, reason: 'Gateway contract requires authority and amountRial' };
    }
    return { ok: true, data: rec };
  }
  if (provider === 'insurance') {
    if (typeof rec.claimRef !== 'string' || typeof rec.eligible !== 'boolean' || typeof rec.coveredRial !== 'number') {
      return { ok: false, reason: 'Insurance contract requires claimRef, eligible(boolean), and coveredRial(number)' };
    }
    return { ok: true, data: rec };
  }
  if (provider === 'moadian') {
    if (typeof rec.uid !== 'string' || !rec.uid.trim() || typeof rec.taxId !== 'string' || typeof rec.status !== 'string') {
      return { ok: false, reason: 'Moadian contract requires uid, taxId, and status' };
    }
    return { ok: true, data: rec };
  }
  return { ok: false, reason: `Unknown provider: ${provider}` };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function invokeExternalProviderContract(
  opts: ProviderContractOptions
): Promise<ProviderContractResult> {
  const timeoutMs = Math.max(50, Math.min(opts.timeoutMs ?? 2500, 15000));
  const maxRetries = Math.max(0, Math.min(opts.maxRetries ?? 2, 5));
  const retryDelayMs = Math.max(10, Math.min(opts.retryDelayMs ?? 40, 2000));
  const maxAttempts = 1 + maxRetries;

  if (!isAllowedProviderUrl(opts.endpointUrl, Boolean(opts.allowLoopbackSandbox))) {
    return {
      ok: false,
      provider: opts.provider,
      statusCode: null,
      attemptsUsed: 0,
      maxAttempts,
      attempts: [],
      errorCode: 'SSRF_BLOCKED_ORIGIN',
      errorMessage: 'آدرس سرویس‌دهنده بیرونی خارج از فهرست مجاز است.',
    };
  }

  const attempts: ProviderAttemptLog[] = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (opts.idempotencyKey) {
        headers['Idempotency-Key'] = opts.idempotencyKey;
      }

      const response = await fetch(opts.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(opts.payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const durationMs = Math.round((performance.now() - start) * 10) / 10;

      let parsedBody: unknown = null;
      try {
        parsedBody = await response.json();
      } catch {
        parsedBody = null;
      }

      if (response.ok) {
        const contract = validateProviderResponseContract(opts.provider, parsedBody);
        if (!contract.ok) {
          attempts.push({
            attempt,
            statusCode: response.status,
            outcome: 'contract_mismatch',
            durationMs,
            error: contract.reason,
          });
          return {
            ok: false,
            provider: opts.provider,
            statusCode: response.status,
            attemptsUsed: attempt,
            maxAttempts,
            attempts,
            errorCode: 'CONTRACT_SCHEMA_VIOLATION',
            errorMessage: contract.reason,
          };
        }
        attempts.push({ attempt, statusCode: response.status, outcome: 'ok', durationMs });
        return {
          ok: true,
          provider: opts.provider,
          statusCode: response.status,
          attemptsUsed: attempt,
          maxAttempts,
          attempts,
          data: contract.data,
        };
      }

      // Non-retryable 4xx (except 429 rate limit)
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        attempts.push({
          attempt,
          statusCode: response.status,
          outcome: 'http_4xx_no_retry',
          durationMs,
          error: `HTTP ${response.status}`,
        });
        return {
          ok: false,
          provider: opts.provider,
          statusCode: response.status,
          attemptsUsed: attempt,
          maxAttempts,
          attempts,
          errorCode: `PROVIDER_HTTP_${response.status}`,
          errorMessage: `سرویس‌دهنده خطای قطعی ${response.status} بازگرداند (بدون تکرار).`,
        };
      }

      const outcome = response.status === 429 ? 'http_429_retry' : 'http_5xx_retry';
      attempts.push({
        attempt,
        statusCode: response.status,
        outcome,
        durationMs,
        error: `HTTP ${response.status}`,
      });
      if (attempt < maxAttempts) {
        await sleep(retryDelayMs * attempt);
      }
    } catch (err) {
      clearTimeout(timer);
      const durationMs = Math.round((performance.now() - start) * 10) / 10;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      attempts.push({
        attempt,
        statusCode: null,
        outcome: isAbort ? 'timeout_retry' : 'network_retry',
        durationMs,
        error: isAbort ? `Timeout after ${timeoutMs}ms` : err instanceof Error ? err.message : 'Network error',
      });
      if (attempt < maxAttempts) {
        await sleep(retryDelayMs * attempt);
      }
    }
  }

  const last = attempts[attempts.length - 1];
  return {
    ok: false,
    provider: opts.provider,
    statusCode: last?.statusCode ?? null,
    attemptsUsed: attempts.length,
    maxAttempts,
    attempts,
    errorCode: last?.outcome === 'timeout_retry' ? 'PROVIDER_TIMEOUT_EXHAUSTED' : 'PROVIDER_RETRY_EXHAUSTED',
    errorMessage: `تلاش‌های مجاز (${maxAttempts}) برای ارتباط با سرویس‌دهنده ${opts.provider} به پایان رسید.`,
  };
}
