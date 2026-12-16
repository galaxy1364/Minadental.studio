/**
 * MinaDental — Production Structured Observability, Correlation IDs & Rolling SLO Telemetry
 * - Assigns X-Request-Id to every request
 * - Emits structured JSON logs with automatic PII redaction
 * - Tracks rolling p50/p95 latencies and HTTP status buckets for SRE/admin diagnostics
 */

import crypto from 'crypto';
import type express from 'express';

const BOOT_TIME_MS = Date.now();
const MAX_LATENCY_SAMPLES = 500;
const latencySamplesMs: number[] = [];

const telemetryCounters = {
  totalRequests: 0,
  apiRequests: 0,
  status2xx: 0,
  status4xx: 0,
  status5xx: 0,
  conflict409Count: 0,
  idempotentReplays: 0,
};

function recordLatencySample(durationMs: number) {
  if (latencySamplesMs.length >= MAX_LATENCY_SAMPLES) {
    latencySamplesMs.shift();
  }
  latencySamplesMs.push(durationMs);
}

function computePercentile(samples: number[], pct: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

export function recordIdempotentReplayMetric() {
  telemetryCounters.idempotentReplays += 1;
}

export function getObservabilitySnapshot() {
  const uptimeSec = Math.floor((Date.now() - BOOT_TIME_MS) / 1000);
  const errorRatePct =
    telemetryCounters.apiRequests > 0
      ? Math.round((telemetryCounters.status5xx / telemetryCounters.apiRequests) * 10000) / 100
      : 0;
  return {
    uptimeSec,
    startedAtIso: new Date(BOOT_TIME_MS).toISOString(),
    counters: { ...telemetryCounters },
    latencyMs: {
      sampleCount: latencySamplesMs.length,
      p50: computePercentile(latencySamplesMs, 50),
      p95: computePercentile(latencySamplesMs, 95),
      p99: computePercentile(latencySamplesMs, 99),
    },
    errorRatePct,
  };
}

/**
 * Redacts PII (Iranian mobile phones, national IDs, emails, 16-digit cards/Sayadi, tokens) from any log string.
 */
export function redactPiiText(raw: string): string {
  return String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/(?:\+?98|0)9\d{9}\b/g, '[REDACTED_PHONE]')
    .replace(/\b\d{16}\b/g, '[REDACTED_CARD16]')
    .replace(/\b\d{10}\b/g, '[REDACTED_NID]')
    .replace(/\/[a-f0-9]{24,}\b/gi, '/[REDACTED_TOKEN]');
}

/**
 * Redacts query strings and potential PII segments before logging request paths.
 */
export function sanitizeLogPath(rawUrl: string): string {
  const pathOnly = (rawUrl || '/').split('?')[0] || '/';
  let decoded = pathOnly;
  try {
    decoded = decodeURIComponent(pathOnly);
  } catch {
    decoded = pathOnly;
  }
  return redactPiiText(decoded)
    .replace(/\/[a-f0-9]{16,}\b/gi, '/[REDACTED_TOKEN]')
    .replace(/\/[\u0600-\u06FF\s]{3,}/g, '/[REDACTED_TEXT]');
}

export function requestObservabilityMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const incomingId = String(req.header('x-request-id') || '').trim();
  const requestId =
    /^[a-zA-Z0-9._:-]{6,64}$/.test(incomingId)
      ? incomingId
      : `req-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;

  res.setHeader('X-Request-Id', requestId);
  const startNs = process.hrtime.bigint();
  telemetryCounters.totalRequests += 1;
  const isApi = req.path.startsWith('/api/');
  if (isApi) telemetryCounters.apiRequests += 1;

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const status = res.statusCode;
    if (isApi) {
      recordLatencySample(durationMs);
      if (status >= 200 && status < 300) telemetryCounters.status2xx += 1;
      else if (status >= 400 && status < 500) {
        telemetryCounters.status4xx += 1;
        if (status === 409) telemetryCounters.conflict409Count += 1;
      } else if (status >= 500) {
        telemetryCounters.status5xx += 1;
      }

      // Structured JSON log for non-health API calls (no PII, tokens, or request bodies)
      if (req.path !== '/api/health') {
        const entry = {
          ts: new Date().toISOString(),
          level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
          requestId,
          method: req.method,
          path: sanitizeLogPath(req.originalUrl || req.url),
          status,
          durationMs: Math.round(durationMs * 10) / 10,
        };
        if (status >= 500) {
          console.error(JSON.stringify(entry));
        } else if (process.env.NODE_ENV === 'production' || status >= 400) {
          console.log(JSON.stringify(entry));
        }
      }
    }
  });

  next();
}
