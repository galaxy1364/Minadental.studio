import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { signStaffSessionToken } from '../../src/lib/staffSession.ts';
import { bootPhase7SecHarness } from './secHarness.ts';

function toBase64Url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function main() {
  const h = await bootPhase7SecHarness('004_jwt_session');

  try {
    // 1. Baseline: Valid freshly signed token succeeds (200)
    const fresh = signStaffSessionToken({
      staffId: 'st_secretary',
      email: 'secretary.phase4@minadental.local',
      name: 'مریم نادری',
      role: 'secretary',
    });
    const okRes = await h.pocHttpCall({
      title: 'Session Baseline: Valid HMAC-SHA256 staff token accepted',
      method: 'GET',
      path: '/api/sql/revision',
      token: fresh.token,
      expectedStatus: 200,
    });
    assert.equal(okRes.status, 200);

    // 2. Tampered Payload (role escalation secretary -> admin with original signature)
    const [prefixAndPayload, origSig] = fresh.token.split('.');
    assert.ok(prefixAndPayload.startsWith('mdstaff.') === false); // split on first dot: mdstaff | payload | sig
    const parts = fresh.token.split('.');
    assert.equal(parts.length, 3);
    const decodedPayload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
    decodedPayload.role = 'admin';
    decodedPayload.email = 'mehdi.amiri19851364@gmail.com';
    const tamperedPayloadToken = `mdstaff.${toBase64Url(JSON.stringify(decodedPayload))}.${parts[2]}`;

    const tamperPayloadRes = await h.pocHttpCall({
      title: 'JWT Attack 1: Tampered payload (role escalation) rejected',
      method: 'GET',
      path: '/api/sql/revision',
      rawAuthHeader: `Bearer ${tamperedPayloadToken}`,
      expectedStatus: 401,
    });
    assert.equal(tamperPayloadRes.status, 401);

    // 3. Tampered Signature (flip character in HMAC signature)
    const flippedSig = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1);
    const tamperedSigToken = `mdstaff.${parts[1]}.${flippedSig}`;
    const tamperSigRes = await h.pocHttpCall({
      title: 'JWT Attack 2: Tampered HMAC signature rejected',
      method: 'GET',
      path: '/api/sql/revision',
      rawAuthHeader: `Bearer ${tamperedSigToken}`,
      expectedStatus: 401,
    });
    assert.equal(tamperSigRes.status, 401);

    // 4. Forged token signed with attacker's wrong secret
    const forgedSig = toBase64Url(
      crypto.createHmac('sha256', 'attacker-wrong-secret-key').update(parts[1]).digest()
    );
    const wrongKeyRes = await h.pocHttpCall({
      title: 'JWT Attack 3: Forged token signed with wrong key rejected',
      method: 'GET',
      path: '/api/sql/revision',
      rawAuthHeader: `Bearer mdstaff.${parts[1]}.${forgedSig}`,
      expectedStatus: 401,
    });
    assert.equal(wrongKeyRes.status, 401);

    // 5. Expired token (exp in the past)
    const expired = signStaffSessionToken({
      staffId: 'st_admin',
      email: 'mehdi.amiri19851364@gmail.com',
      name: 'دکتر مهدی امیری',
      role: 'admin',
      ttlSec: -120,
    });
    const expiredRes = await h.pocHttpCall({
      title: 'JWT Attack 4: Expired token (exp < now) rejected',
      method: 'GET',
      path: '/api/sql/revision',
      rawAuthHeader: `Bearer ${expired.token}`,
      expectedStatus: 401,
    });
    assert.equal(expiredRes.status, 401);

    // 6. Standard JWT alg:"none" attack (empty signature & dummy signature)
    const algNoneHeader = toBase64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }));
    const algNoneBody = toBase64Url(
      JSON.stringify({
        uid: 'staff:st_admin',
        email: 'mehdi.amiri19851364@gmail.com',
        role: 'admin',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    );
    const algNoneRes1 = await h.pocHttpCall({
      title: 'JWT Attack 5a: Standard JWT alg:"none" (empty sig) rejected',
      method: 'GET',
      path: '/api/sql/revision',
      rawAuthHeader: `Bearer ${algNoneHeader}.${algNoneBody}.`,
      expectedStatus: 401,
    });
    assert.equal(algNoneRes1.status, 401);

    const algNoneRes2 = await h.pocHttpCall({
      title: 'JWT Attack 5b: Standard JWT alg:"none" (non-empty sig) rejected',
      method: 'GET',
      path: '/api/sql/revision',
      rawAuthHeader: `Bearer ${algNoneHeader}.${algNoneBody}.unsigned`,
      expectedStatus: 401,
    });
    assert.equal(algNoneRes2.status, 401);

    // 7. Server-side session revocation on logout (replay of previously valid token MUST fail with 401)
    const logoutRes = await h.pocHttpCall({
      title: 'Session Revocation: POST /api/auth/staff-logout revokes active jti server-side',
      method: 'POST',
      path: '/api/auth/staff-logout',
      token: fresh.token,
      expectedStatus: 200,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal((logoutRes.json as { revoked?: boolean })?.revoked, true);

    const replayAfterLogout = await h.pocHttpCall({
      title: 'Session Revocation Proof: Replay of logged-out token immediately rejected (401)',
      method: 'GET',
      path: '/api/sql/revision',
      token: fresh.token,
      expectedStatus: 401,
    });
    assert.equal(replayAfterLogout.status, 401);

    // Ensure origSig unused warning avoided
    assert.ok(origSig.length > 0);

    h.flushPocArtifact('T-SEC-004', 'JWT/Session Tampering, Expiry, alg:none, and Server-Side Revocation');
    console.log('T-SEC-004 PASS_CANDIDATE: All JWT/session attacks (tamper, wrong-key, expiry, alg:none, post-logout replay) rejected with 401.');
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-004 FAILED:', err);
  process.exit(1);
});
