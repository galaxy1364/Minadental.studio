import assert from 'node:assert/strict';
import { bootPhase7SecHarness } from './secHarness.ts';

async function main() {
  const h = await bootPhase7SecHarness('006_bruteforce');

  try {
    // Setup a real staff password for st_secretary
    const setupRes = await h.pocHttpCall({
      title: 'Setup: Assign password for brute-force target staff account',
      method: 'POST',
      path: '/api/auth/staff-password',
      token: h.tokens.admin,
      body: { staffId: 'st_secretary', newPassword: 'CorrectHorseBattery2026!' },
      expectedStatus: 200,
    });
    assert.equal(setupRes.status, 200);

    // 1. Staff Login Brute-Force: 10 bad attempts -> 401; 11th -> 429 Too Many Requests + Retry-After
    for (let i = 1; i <= 10; i += 1) {
      const r = await h.pocHttpCall({
        title: `Staff Login Brute-Force Attempt ${i}/10 (wrong password)`,
        method: 'POST',
        path: '/api/auth/staff-login',
        body: { identifier: 'secretary.phase4@minadental.local', password: `WrongPass_${i}` },
        expectedStatus: 401,
      });
      assert.equal(r.status, 401, `Attempt ${i} should return 401`);
    }

    const loginBlocked = await h.pocHttpCall({
      title: 'Staff Login Brute-Force Attempt 11 (LOCKED -> 429 Too Many Requests)',
      method: 'POST',
      path: '/api/auth/staff-login',
      body: { identifier: 'secretary.phase4@minadental.local', password: 'CorrectHorseBattery2026!' },
      expectedStatus: 429,
    });
    assert.equal(loginBlocked.status, 429, '11th login attempt MUST return 429 even with correct password');
    assert.ok(Number(loginBlocked.headers['retry-after'] || '0') > 0, 'Retry-After header must be positive');
    assert.equal((loginBlocked.json as { code?: string })?.code, 'RATE_LIMIT_EXCEEDED');

    // 2. OTP Request Flood: 5 requests -> 200; 6th -> 429
    const targetPhone = '09127778899';
    for (let i = 1; i <= 5; i += 1) {
      const r = await h.pocHttpCall({
        title: `OTP Request Flood ${i}/5`,
        method: 'POST',
        path: '/api/auth/otp/request',
        body: { phone: targetPhone },
        expectedStatus: 200,
      });
      assert.equal(r.status, 200, `OTP request ${i} should succeed`);
    }
    const otpReqBlocked = await h.pocHttpCall({
      title: 'OTP Request Flood 6/5 (LOCKED -> 429 OTP_RATE_LIMIT_EXCEEDED)',
      method: 'POST',
      path: '/api/auth/otp/request',
      body: { phone: targetPhone },
      expectedStatus: 429,
    });
    assert.equal(otpReqBlocked.status, 429);
    assert.ok(Number(otpReqBlocked.headers['retry-after'] || '0') > 0);
    assert.equal((otpReqBlocked.json as { code?: string })?.code, 'OTP_RATE_LIMIT_EXCEEDED');

    // 3. OTP Verify Brute-Force: 5 wrong 6-digit codes -> 401; 6th -> 429
    for (let i = 1; i <= 5; i += 1) {
      const r = await h.pocHttpCall({
        title: `OTP Verify Brute-Force ${i}/5`,
        method: 'POST',
        path: '/api/auth/otp/verify',
        body: { phone: targetPhone, code: String(100000 + i) },
        expectedStatus: 401,
      });
      assert.equal(r.status, 401);
    }
    const otpVerifyBlocked = await h.pocHttpCall({
      title: 'OTP Verify Brute-Force 6/5 (LOCKED -> 429 OTP_VERIFY_RATE_LIMIT_EXCEEDED)',
      method: 'POST',
      path: '/api/auth/otp/verify',
      body: { phone: targetPhone, code: '999999' },
      expectedStatus: 429,
    });
    assert.equal(otpVerifyBlocked.status, 429);
    assert.ok(Number(otpVerifyBlocked.headers['retry-after'] || '0') > 0);
    assert.equal((otpVerifyBlocked.json as { code?: string })?.code, 'OTP_VERIFY_RATE_LIMIT_EXCEEDED');

    h.flushPocArtifact('T-SEC-006', 'Brute-Force Protection on Staff Login, OTP Request, and OTP Verify');
    console.log('T-SEC-006 PASS_CANDIDATE: Login (11th->429), OTP request (6th->429), and OTP verify (6th->429) all locked with Retry-After.');
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-006 FAILED:', err);
  process.exit(1);
});
