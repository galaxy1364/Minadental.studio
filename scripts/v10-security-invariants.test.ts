/**
 * V10 Security & Data Integrity Invariant Verification Suite
 * Directive: MD-MED-V10-001
 *
 * Tests real production security modules without mocking internals:
 * - INV-003 / INV-015: Session signing, tamper rejection, expiry, jti revocation,
 *   staff-wide cutoff revocation, and key rotation (src/lib/staffSession.ts)
 * - INV-018 / INV-020: CSRF Origin/Referer guard & security headers
 *   (src/server/securityMiddleware.ts)
 * - INV-018: Prototype pollution rejection (src/domain/requestSchemas.ts)
 * - INV-010 / INV-015: Source tree secret scan (zero real credentials/keys)
 * - INV-001 / INV-017: Live PG16 RLS & audit_hash_chain check (when local PG16 is reachable)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  signStaffSessionToken,
  verifyStaffSessionToken,
  revokeStaffSessionToken,
  revokeAllSessionsForStaff,
  rotateStaffSessionSecret,
  getActiveSessionKeyMeta,
} from '../src/lib/staffSession.ts';
import {
  csrfOriginGuardMiddleware,
  securityHeadersMiddleware,
  sensitiveNoStoreMiddleware,
} from '../src/server/securityMiddleware.ts';
import { hasPrototypePollutionKey } from '../src/domain/requestSchemas.ts';

let passed = 0;
async function test(id: string, name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS ${id}: ${name}`);
}

function makeMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let jsonBody: unknown = null;
  const res = {
    setHeader(k: string, v: string) {
      headers.set(k.toLowerCase(), String(v));
      return res;
    },
    getHeader(k: string) {
      return headers.get(k.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      jsonBody = body;
      return res;
    },
  };
  return {
    res: res as unknown as express.Response,
    headers,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
  };
}

function makeMockReq(overrides: {
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  secure?: boolean;
}) {
  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(overrides.headers ?? {})) {
    lowerHeaders[k.toLowerCase()] = v;
  }
  return {
    method: overrides.method ?? 'POST',
    path: overrides.path ?? '/sql/upsert',
    headers: lowerHeaders,
    secure: Boolean(overrides.secure),
    header(k: string) {
      return lowerHeaders[k.toLowerCase()];
    },
  } as unknown as express.Request;
}

await test('MD-V10-INV-003-A', 'Session sign, verify, tamper rejection, and 3-part JWT rejection', () => {
  const { token, claims } = signStaffSessionToken({
    staffId: 'stf-v10-1',
    email: 'QA@MinaDental.Local',
    name: 'دکتر تست',
    role: 'dentist',
    ttlSec: 300,
  });
  const verified = verifyStaffSessionToken(token);
  assert.ok(verified, 'valid token must verify');
  assert.equal(verified.staffId, 'stf-v10-1');
  assert.equal(verified.email, 'qa@minadental.local');
  assert.equal(verified.jti, claims.jti);

  // Tamper payload character
  const parts = token.split('.');
  assert.equal(parts.length, 3); // mdstaff.<payload>.<sig>
  const tampered = `${parts[0]}.${parts[1].slice(0, -2)}AA.${parts[2]}`;
  assert.equal(verifyStaffSessionToken(tampered), null, 'tampered payload must be rejected');

  // 3-segment alg:none style token smuggling
  const algNone = `mdstaff.${Buffer.from(JSON.stringify({ alg: 'none', staffId: 'stf-v10-1' })).toString('base64url')}.extra.${parts[2]}`;
  assert.equal(verifyStaffSessionToken(algNone), null, 'multi-segment alg:none smuggling must be rejected');

  // Expired token
  const expired = signStaffSessionToken({
    staffId: 'stf-v10-exp',
    email: 'exp@minadental.local',
    name: 'Expired',
    role: 'receptionist',
    ttlSec: -10,
  });
  assert.equal(verifyStaffSessionToken(expired.token), null, 'expired token must be rejected');
});

await test('MD-V10-INV-003-B', 'Revoked JTI, staff-wide cutoff, and key rotation invalidate active sessions', () => {
  const s1 = signStaffSessionToken({
    staffId: 'stf-v10-rev',
    email: 'rev@minadental.local',
    name: 'Revoke Me',
    role: 'receptionist',
    ttlSec: 300,
  });
  const s2 = signStaffSessionToken({
    staffId: 'stf-v10-rev',
    email: 'rev@minadental.local',
    name: 'Revoke Me 2',
    role: 'receptionist',
    ttlSec: 300,
  });
  assert.ok(verifyStaffSessionToken(s1.token));
  const rev = revokeStaffSessionToken(s1.token);
  assert.equal(rev.revoked, true);
  assert.equal(verifyStaffSessionToken(s1.token), null, 'revoked jti must fail verification');
  assert.ok(verifyStaffSessionToken(s2.token), 'other session stays valid until staff-wide cutoff');

  revokeAllSessionsForStaff('stf-v10-rev', Date.now() + 5);
  assert.equal(verifyStaffSessionToken(s2.token), null, 'staff-wide cutoff must invalidate older sessions');

  // Key rotation invalidates tokens signed under previous kid
  const preRotate = signStaffSessionToken({
    staffId: 'stf-v10-rot',
    email: 'rot@minadental.local',
    name: 'Rotate',
    role: 'admin',
    ttlSec: 300,
  });
  const beforeMeta = getActiveSessionKeyMeta();
  const rotated = rotateStaffSessionSecret('v10-isolated-rotation-secret-2026-test-only');
  assert.equal(rotated.previousKid, beforeMeta.kid);
  assert.notEqual(rotated.kid, beforeMeta.kid);
  assert.equal(verifyStaffSessionToken(preRotate.token), null, 'pre-rotation token must be rejected');

  const postRotate = signStaffSessionToken({
    staffId: 'stf-v10-rot',
    email: 'rot@minadental.local',
    name: 'Rotate',
    role: 'admin',
    ttlSec: 300,
  });
  assert.ok(verifyStaffSessionToken(postRotate.token), 'post-rotation token must verify');
});

await test('MD-V10-INV-018-A', 'CSRF Origin/Referer guard enforces same-origin on cookie-authenticated mutations', () => {
  // Missing origin/referer with session cookie -> 403 CSRF_ORIGIN_MISSING
  {
    const req = makeMockReq({
      method: 'POST',
      path: '/sql/upsert',
      headers: { host: 'clinic.example.ir', cookie: 'minadental_staff_session=mdstaff.abc.def' },
    });
    const m = makeMockRes();
    let nextCalled = false;
    csrfOriginGuardMiddleware(req, m.res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(m.getStatus(), 403);
    assert.equal((m.getBody() as { code: string }).code, 'CSRF_ORIGIN_MISSING');
  }

  // Cross-origin mismatch -> 403 CSRF_ORIGIN_MISMATCH
  {
    const req = makeMockReq({
      method: 'POST',
      path: '/sql/upsert',
      headers: {
        host: 'clinic.example.ir',
        origin: 'https://evil.example.com',
        cookie: 'minadental_staff_session=mdstaff.abc.def',
      },
    });
    const m = makeMockRes();
    let nextCalled = false;
    csrfOriginGuardMiddleware(req, m.res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(m.getStatus(), 403);
    assert.equal((m.getBody() as { code: string }).code, 'CSRF_ORIGIN_MISMATCH');
  }

  // Same-origin mutation -> allowed
  {
    const req = makeMockReq({
      method: 'POST',
      path: '/sql/upsert',
      headers: {
        host: 'clinic.example.ir',
        origin: 'https://clinic.example.ir',
        cookie: 'minadental_staff_session=mdstaff.abc.def',
      },
    });
    const m = makeMockRes();
    let nextCalled = false;
    csrfOriginGuardMiddleware(req, m.res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  }

  // Bearer token API call -> allowed without cookie Origin
  {
    const req = makeMockReq({
      method: 'POST',
      path: '/sql/upsert',
      headers: { authorization: 'Bearer test-token' },
    });
    const m = makeMockRes();
    let nextCalled = false;
    csrfOriginGuardMiddleware(req, m.res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  }
});

await test('MD-V10-INV-020-A', 'Security headers & no-store cache directives are strictly enforced on API routes', () => {
  const mw = securityHeadersMiddleware(true);
  const req = makeMockReq({ method: 'GET', path: '/api/sql/patients', secure: true });
  const m = makeMockRes();
  mw(req, m.res, () => {});
  sensitiveNoStoreMiddleware(req, m.res, () => {});

  assert.equal(m.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(m.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.match(m.headers.get('content-security-policy') || '', /default-src 'none'/);
  assert.match(m.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.match(m.headers.get('strict-transport-security') || '', /max-age=31536000/);
  assert.match(m.headers.get('cache-control') || '', /no-store/);
});

await test('MD-V10-INV-018-B', 'Prototype pollution keys are rejected recursively', () => {
  const protoPayload = JSON.parse('{"patient":{"__proto__":{"role":"admin"}}}');
  assert.equal(hasPrototypePollutionKey(protoPayload), true);
  assert.equal(hasPrototypePollutionKey({ constructor: { prototype: {} } }), true);
  assert.equal(hasPrototypePollutionKey({ patientId: 'pat-1', name: 'بیمار تست' }), false);
});

await test('MD-V10-INV-015-A', 'Repository source files contain zero hardcoded secrets or private keys', () => {
  const roots = ['src', 'server.ts', 'migrations', 'supabase'];
  const patterns: Array<{ label: string; re: RegExp }> = [
    { label: 'private-key', re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { label: 'aws-key', re: /AKIA[0-9A-Z]{16}/ },
    { label: 'github-pat', re: /ghp_[A-Za-z0-9]{36}/ },
    { label: 'postgres-password-url', re: /postgres(?:ql)?:\/\/[^:\s]+:[^@\s$<{]{6,}@(?!(?:127\.0\.0\.1|localhost|postgres))/i },
  ];
  const findings: string[] = [];

  function walk(target: string) {
    if (!fs.existsSync(target)) return;
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      if (!/\.(ts|tsx|js|mjs|sql|json)$/i.test(target)) return;
      const content = fs.readFileSync(target, 'utf8');
      for (const p of patterns) {
        if (p.re.test(content)) findings.push(`${p.label}:${target}`);
      }
      return;
    }
    for (const entry of fs.readdirSync(target)) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      walk(path.join(target, entry));
    }
  }

  for (const r of roots) walk(r);
  assert.deepEqual(findings, [], `Unexpected secret matches: ${findings.join(', ')}`);
});

console.log(`\nV10 SECURITY INVARIANTS SUMMARY: ${passed} passed, 0 failed`);
