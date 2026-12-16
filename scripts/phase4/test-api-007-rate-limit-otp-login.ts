import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_007_rate_limit');

  try {
    const testPhone = `0912${String(1000000 + (seed % 8999999)).slice(0, 7)}`;

    // 1. OTP Request Rate Limit (5 allowed, 6th -> 429 + Retry-After)
    const otpReqStatuses: number[] = [];
    for (let i = 1; i <= 6; i += 1) {
      const res = await harness.httpCall({
        method: 'POST',
        path: '/api/auth/otp/request',
        headers: { 'X-Forwarded-For': '198.51.100.11' },
        body: { phone: testPhone },
        label: `OTP_REQ_${i}`,
      });
      otpReqStatuses.push(res.status);
      if (i <= 5) {
        assert.equal(res.status, 200, `OTP request #${i} should succeed with 200 (got ${res.status})`);
      } else {
        assert.equal(res.status, 429, `OTP request #6 MUST be rate-limited with 429 (got ${res.status})`);
        assert.ok(Number(res.headers['retry-after'] || '0') > 0, '429 response MUST include positive Retry-After header');
        const body = res.json as { code?: string };
        assert.equal(body.code, 'OTP_RATE_LIMIT_EXCEEDED');
      }
    }

    // 2. OTP Verify Rate Limit (5 wrong attempts -> 401, 6th -> 429 + Retry-After)
    const otpVerifyStatuses: number[] = [];
    for (let i = 1; i <= 6; i += 1) {
      const res = await harness.httpCall({
        method: 'POST',
        path: '/api/auth/otp/verify',
        headers: { 'X-Forwarded-For': '198.51.100.11' },
        body: { phone: testPhone, code: String(100000 + i) },
        label: `OTP_VERIFY_${i}`,
      });
      otpVerifyStatuses.push(res.status);
      if (i <= 5) {
        assert.equal(res.status, 401, `OTP verify attempt #${i} with wrong code should return 401 (got ${res.status})`);
      } else {
        assert.equal(res.status, 429, `OTP verify attempt #6 MUST be rate-limited with 429 (got ${res.status})`);
        assert.ok(Number(res.headers['retry-after'] || '0') > 0, '429 OTP verify MUST include Retry-After');
        const body = res.json as { code?: string };
        assert.equal(body.code, 'OTP_VERIFY_RATE_LIMIT_EXCEEDED');
      }
    }

    // 3. Staff Login Rate Limit (10 wrong attempts -> 401, 11th -> 429 + Retry-After)
    const loginStatuses: number[] = [];
    for (let i = 1; i <= 11; i += 1) {
      const res = await harness.httpCall({
        method: 'POST',
        path: '/api/auth/staff-login',
        headers: { 'X-Forwarded-For': '198.51.100.22' },
        body: { identifier: 'secretary.phase4@minadental.local', password: `wrong-pass-${i}` },
        label: `STAFF_LOGIN_${i}`,
      });
      loginStatuses.push(res.status);
      if (i <= 10) {
        assert.equal(res.status, 401, `Staff login attempt #${i} should return 401 (got ${res.status})`);
      } else {
        assert.equal(res.status, 429, `Staff login attempt #11 MUST be rate-limited with 429 (got ${res.status})`);
        assert.ok(Number(res.headers['retry-after'] || '0') > 0, '429 login MUST include Retry-After');
        const body = res.json as { code?: string };
        assert.equal(body.code, 'RATE_LIMIT_EXCEEDED');
      }
    }

    // Verify PostgreSQL rate_limits table recorded all 3 buckets persistently
    const dbRates = runPsqlSql(
      harness.dbName,
      `SELECT scope_key, hits, reset_at FROM rate_limits ORDER BY scope_key;`
    );
    assert.ok(dbRates.stdout.includes('otp-request:'), 'PostgreSQL rate_limits must persist otp-request bucket');
    assert.ok(dbRates.stdout.includes('otp-verify:'), 'PostgreSQL rate_limits must persist otp-verify bucket');
    assert.ok(dbRates.stdout.includes('staff-login:'), 'PostgreSQL rate_limits must persist staff-login bucket');

    harness.writeRedProof([
      `[RED-PROOF T-API-007] /api/auth/otp/request blocked attempt #6 with HTTP 429 + Retry-After.`,
      `[RED-PROOF T-API-007] /api/auth/otp/verify blocked attempt #6 with HTTP 429 + Retry-After.`,
      `[RED-PROOF T-API-007] /api/auth/staff-login blocked attempt #11 with HTTP 429 + Retry-After.`,
    ]);
    harness.flushTranscript('T-API-007 OTP & Staff Login Rate Limiting Verification');
    harness.dumpDbAfter(`SELECT scope_key, hits, reset_at FROM rate_limits ORDER BY scope_key;`);

    console.log(
      `PASS_CANDIDATE T-API-007 | OTP_REQ_6TH=429 | OTP_VERIFY_6TH=429 | STAFF_LOGIN_11TH=429 | PG_RATE_LIMITS_PERSISTED=3`
    );
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-007 FAILED:', err);
  process.exit(1);
});
