import assert from 'node:assert/strict';
import http from 'node:http';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { getSeed, writeArtifact } from '../phase3/pgLocalHelper.ts';
import type { ProviderContractResult } from '../../src/server/externalContracts.ts';

interface SandboxServerHandle {
  baseUrl: string;
  counters: Record<string, number>;
  close: () => Promise<void>;
}

async function startLocalProviderSandboxes(): Promise<SandboxServerHandle> {
  const counters: Record<string, number> = {};

  const server = http.createServer((req, res) => {
    const urlPath = req.url || '/';
    counters[urlPath] = (counters[urlPath] || 0) + 1;
    const hit = counters[urlPath];

    let raw = '';
    req.on('data', (chunk) => {
      raw += String(chunk);
    });
    req.on('end', () => {
      const sendJson = (status: number, obj: unknown) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(obj));
      };

      // Happy-path contracts for all 4 Iranian clinic external integrations
      if (urlPath === '/sms/ok') {
        sendJson(200, { messageId: `sms_${hit}`, status: 'queued', provider: 'sandbox-sms' });
        return;
      }
      if (urlPath === '/gateway/ok') {
        sendJson(200, { authority: `AUTH00000000${hit}`, amountRial: 4500000, status: 'pending_redirect' });
        return;
      }
      if (urlPath === '/insurance/ok') {
        sendJson(200, { claimRef: `INS-${hit}`, eligible: true, coveredRial: 1800000 });
        return;
      }
      if (urlPath === '/moadian/ok') {
        let taxId = 'A1B2C30000000000000001';
        try {
          const parsed = JSON.parse(raw) as { header?: { taxid?: string } };
          if (parsed.header?.taxid) taxId = parsed.header.taxid;
        } catch {
          // keep default
        }
        sendJson(200, { uid: `MOA-UID-${hit}`, taxId, status: 'ACCEPTED' });
        return;
      }

      // Transient 503 twice, then 200 on 3rd attempt (proves retry recovery)
      if (urlPath === '/sms/flaky-recover') {
        if (hit <= 2) {
          sendJson(503, { error: 'Upstream SMS carrier temporarily unavailable' });
          return;
        }
        sendJson(200, { messageId: `sms_recovered_${hit}`, status: 'sent' });
        return;
      }

      // Always 503 (proves bounded retry cap exhaustion)
      if (urlPath === '/gateway/always-503') {
        sendJson(503, { error: 'PSP gateway down' });
        return;
      }

      // Non-retryable 400 validation error (proves zero retries on 4xx)
      if (urlPath === '/insurance/bad-400') {
        sendJson(400, { error: 'Invalid insurance policy code' });
        return;
      }

      // Slow timeout endpoint (sleeps 450ms vs 120ms client timeout)
      if (urlPath === '/moadian/slow-timeout') {
        setTimeout(() => {
          sendJson(200, { uid: 'TOO_LATE', taxId: 'X', status: 'ACCEPTED' });
        }, 450);
        return;
      }

      // Contract violation (returns 200 but missing mandatory fields)
      if (urlPath === '/sms/broken-contract') {
        sendJson(200, { unexpectedField: true });
        return;
      }

      sendJson(404, { error: 'Unknown sandbox route' });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to start sandbox HTTP server');
  }
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    counters,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_005_sandbox_contracts');
  const sandbox = await startLocalProviderSandboxes();
  const reportItems: Array<{ scenario: string; status: number; result: ProviderContractResult }> = [];

  try {
    // 1. Happy paths across ALL 4 providers: SMS, Gateway, Insurance, Moadian
    const happyCases: Array<{ provider: 'sms' | 'gateway' | 'insurance' | 'moadian'; path: string; payload: Record<string, unknown> }> = [
      { provider: 'sms', path: '/sms/ok', payload: { receptor: '09120001122', message: 'یادآور نوبت دندانپزشکی' } },
      { provider: 'gateway', path: '/gateway/ok', payload: { amountRial: 4500000, callbackUrl: 'https://clinic.local/cb' } },
      { provider: 'insurance', path: '/insurance/ok', payload: { nationalId: '0012345679', serviceCode: 'D2391' } },
      { provider: 'moadian', path: '/moadian/ok', payload: { header: { taxid: `A1B2C3000000000000${seed % 10000}` } } },
    ];

    for (const c of happyCases) {
      const res = await harness.httpCall({
        method: 'POST',
        path: `/api/contracts/sandbox/${c.provider}`,
        token: harness.tokens.admin,
        headers: { 'Idempotency-Key': `contract-${c.provider}-${seed}` },
        body: { endpointUrl: `${sandbox.baseUrl}${c.path}`, payload: c.payload, timeoutMs: 1500, maxRetries: 2 },
        label: `CONTRACT_OK_${c.provider.toUpperCase()}`,
      });
      assert.equal(res.status, 200, `${c.provider} sandbox happy path failed: ${res.bodyText}`);
      const body = res.json as ProviderContractResult;
      assert.equal(body.ok, true);
      assert.equal(body.attemptsUsed, 1);
      reportItems.push({ scenario: `${c.provider}_ok`, status: res.status, result: body });
    }

    // 2. Transient 503 -> Retry succeeds on 3rd attempt
    const flakyRes = await harness.httpCall({
      method: 'POST',
      path: '/api/contracts/sandbox/sms',
      token: harness.tokens.admin,
      body: {
        endpointUrl: `${sandbox.baseUrl}/sms/flaky-recover`,
        payload: { receptor: '09120001122', message: 'تست بازیابی خطای موقت' },
        timeoutMs: 1500,
        maxRetries: 2,
        retryDelayMs: 25,
      },
      label: 'CONTRACT_SMS_RETRY_RECOVER',
    });
    assert.equal(flakyRes.status, 200);
    const flakyBody = flakyRes.json as ProviderContractResult;
    assert.equal(flakyBody.ok, true);
    assert.equal(flakyBody.attemptsUsed, 3, 'Expected 2 failed 503 attempts + 1 success = 3 attempts');
    reportItems.push({ scenario: 'sms_503_retry_recover', status: flakyRes.status, result: flakyBody });

    // 3. Persistent 503 -> Bounded Retry Cap Exhausted (NEVER infinite!)
    const exhaustRes = await harness.httpCall({
      method: 'POST',
      path: '/api/contracts/sandbox/gateway',
      token: harness.tokens.admin,
      body: {
        endpointUrl: `${sandbox.baseUrl}/gateway/always-503`,
        payload: { amountRial: 1000000 },
        timeoutMs: 1000,
        maxRetries: 2,
        retryDelayMs: 20,
      },
      label: 'RED_GATEWAY_RETRY_EXHAUSTED',
    });
    assert.equal(exhaustRes.status, 502);
    const exhaustBody = exhaustRes.json as ProviderContractResult;
    assert.equal(exhaustBody.ok, false);
    assert.equal(exhaustBody.attemptsUsed, 3);
    assert.equal(exhaustBody.maxAttempts, 3);
    assert.equal(exhaustBody.errorCode, 'PROVIDER_RETRY_EXHAUSTED');
    reportItems.push({ scenario: 'gateway_503_retry_cap', status: exhaustRes.status, result: exhaustBody });

    // 4. Hard 400 -> Zero retries (fast-fail on client error)
    const bad400Res = await harness.httpCall({
      method: 'POST',
      path: '/api/contracts/sandbox/insurance',
      token: harness.tokens.admin,
      body: {
        endpointUrl: `${sandbox.baseUrl}/insurance/bad-400`,
        payload: { policyId: 'BAD' },
        timeoutMs: 1000,
        maxRetries: 3,
      },
      label: 'RED_INSURANCE_400_NO_RETRY',
    });
    assert.equal(bad400Res.status, 400);
    const bad400Body = bad400Res.json as ProviderContractResult;
    assert.equal(bad400Body.ok, false);
    assert.equal(bad400Body.attemptsUsed, 1, '4xx error MUST NOT be retried');
    assert.equal(bad400Body.attempts[0]?.outcome, 'http_4xx_no_retry');
    reportItems.push({ scenario: 'insurance_400_no_retry', status: bad400Res.status, result: bad400Body });

    // 5. Slow server -> AbortController timeout + bounded retry cap -> 504
    const timeoutRes = await harness.httpCall({
      method: 'POST',
      path: '/api/contracts/sandbox/moadian',
      token: harness.tokens.admin,
      body: {
        endpointUrl: `${sandbox.baseUrl}/moadian/slow-timeout`,
        payload: { header: { taxid: 'T1' } },
        timeoutMs: 120,
        maxRetries: 1,
        retryDelayMs: 20,
      },
      label: 'RED_MOADIAN_TIMEOUT_EXHAUSTED',
    });
    assert.equal(timeoutRes.status, 504);
    const timeoutBody = timeoutRes.json as ProviderContractResult;
    assert.equal(timeoutBody.ok, false);
    assert.equal(timeoutBody.attemptsUsed, 2);
    assert.equal(timeoutBody.errorCode, 'PROVIDER_TIMEOUT_EXHAUSTED');
    reportItems.push({ scenario: 'moadian_timeout_cap', status: timeoutRes.status, result: timeoutBody });

    // 6. Contract Schema Violation -> rejected with 502 CONTRACT_SCHEMA_VIOLATION
    const brokenRes = await harness.httpCall({
      method: 'POST',
      path: '/api/contracts/sandbox/sms',
      token: harness.tokens.admin,
      body: {
        endpointUrl: `${sandbox.baseUrl}/sms/broken-contract`,
        payload: { receptor: '09120001122', message: 'test' },
      },
      label: 'RED_SMS_CONTRACT_MISMATCH',
    });
    assert.equal(brokenRes.status, 502);
    const brokenBody = brokenRes.json as ProviderContractResult;
    assert.equal(brokenBody.errorCode, 'CONTRACT_SCHEMA_VIOLATION');
    reportItems.push({ scenario: 'sms_contract_violation', status: brokenRes.status, result: brokenBody });

    // 7. SSRF attempt to cloud metadata IP -> blocked with 400 SSRF_BLOCKED_ORIGIN (0 network calls!)
    const ssrfRes = await harness.httpCall({
      method: 'POST',
      path: '/api/contracts/sandbox/gateway',
      token: harness.tokens.admin,
      body: {
        endpointUrl: 'http://169.254.169.254/latest/meta-data/',
        payload: {},
      },
      label: 'RED_SSRF_METADATA_BLOCKED',
    });
    assert.equal(ssrfRes.status, 400);
    const ssrfBody = ssrfRes.json as ProviderContractResult;
    assert.equal(ssrfBody.errorCode, 'SSRF_BLOCKED_ORIGIN');
    assert.equal(ssrfBody.attemptsUsed, 0);
    reportItems.push({ scenario: 'ssrf_blocked', status: ssrfRes.status, result: ssrfBody });

    writeArtifact('contract_report.json', JSON.stringify({ seed, providers: 4, scenarios: reportItems }, null, 2));
    harness.writeRedProof([
      `[RED-PROOF T-API-005] Gateway persistent 503 capped at ${exhaustBody.attemptsUsed}/${exhaustBody.maxAttempts} attempts -> HTTP 502 PROVIDER_RETRY_EXHAUSTED.`,
      `[RED-PROOF T-API-005] Insurance 400 fast-failed with ${bad400Body.attemptsUsed} attempt (zero retry) -> HTTP 400.`,
      `[RED-PROOF T-API-005] Moadian slow server aborted at 120ms timeout (2/2 attempts) -> HTTP 504 PROVIDER_TIMEOUT_EXHAUSTED.`,
      `[RED-PROOF T-API-005] SMS schema mismatch rejected -> HTTP 502 CONTRACT_SCHEMA_VIOLATION.`,
      `[RED-PROOF T-API-005] SSRF 169.254.169.254 blocked with 0 outbound calls -> HTTP 400 SSRF_BLOCKED_ORIGIN.`,
    ]);
    harness.flushTranscript('T-API-005 External Provider Sandbox Contracts (SMS, Gateway, Insurance, Moadian)');
    harness.dumpDbAfter();

    console.log(
      `PASS_CANDIDATE T-API-005 | PROVIDERS=4 (sms,gateway,insurance,moadian) | SCENARIOS=${reportItems.length} | RETRY_CAP_VERIFIED=true | TIMEOUT_VERIFIED=true | SSRF_BLOCKED=true`
    );
  } finally {
    await sandbox.close();
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-005 FAILED:', err);
  process.exit(1);
});
