import assert from 'node:assert/strict';
import { runPsqlSql } from '../phase3/pgLocalHelper.ts';
import { bootPhase7SecHarness } from './secHarness.ts';

async function main() {
  const h = await bootPhase7SecHarness('011_key_rotation');

  try {
    // 1. Setup real staff passwords for admin & secretary so we execute a genuine full login -> rotate -> reject -> re-login drill
    const adminPass = 'AdminRotateDrill!2026';
    const secPass = 'SecRotateDrill!2026';

    assert.equal(
      (
        await h.pocHttpCall({
          title: 'Setup: Assign admin staff password',
          method: 'POST',
          path: '/api/auth/staff-password',
          token: h.tokens.admin,
          body: { staffId: 'st_admin', newPassword: adminPass },
          expectedStatus: 200,
        })
      ).status,
      200
    );

    assert.equal(
      (
        await h.pocHttpCall({
          title: 'Setup: Assign secretary staff password',
          method: 'POST',
          path: '/api/auth/staff-password',
          token: h.tokens.admin,
          body: { staffId: 'st_secretary', newPassword: secPass },
          expectedStatus: 200,
        })
      ).status,
      200
    );

    // 2. Obtain live Key-v1 tokens via /api/auth/staff-login
    const adminLoginV1 = await h.pocHttpCall({
      title: 'Step 1: Admin logs in under Key v1',
      method: 'POST',
      path: '/api/auth/staff-login',
      body: { identifier: 'mehdi.amiri19851364@gmail.com', password: adminPass },
      expectedStatus: 200,
    });
    assert.equal(adminLoginV1.status, 200);
    const adminTokenV1 = String((adminLoginV1.json as { token?: string })?.token || '');
    assert.ok(adminTokenV1.startsWith('mdstaff.'));

    const secLoginV1 = await h.pocHttpCall({
      title: 'Step 2: Secretary logs in under Key v1 (simulates token issued before leak)',
      method: 'POST',
      path: '/api/auth/staff-login',
      body: { identifier: 'secretary.phase4@minadental.local', password: secPass },
      expectedStatus: 200,
    });
    assert.equal(secLoginV1.status, 200);
    const secTokenV1 = String((secLoginV1.json as { token?: string })?.token || '');
    assert.ok(secTokenV1.startsWith('mdstaff.'));

    // Prove Key-v1 token works before rotation
    const preRotCheck = await h.pocHttpCall({
      title: 'Step 3: Pre-rotation check — Key v1 token succeeds (200)',
      method: 'GET',
      path: '/api/sql/revision',
      token: secTokenV1,
      expectedStatus: 200,
    });
    assert.equal(preRotCheck.status, 200);

    // 3. RBAC check: Non-admin cannot rotate signing key (403)
    const secRotDeny = await h.pocHttpCall({
      title: 'Step 4: Non-admin attempt to rotate signing key rejected (403)',
      method: 'POST',
      path: '/api/security/rotate-session-key',
      token: secTokenV1,
      body: { reason: 'unauthorized_rotation_attempt' },
      expectedStatus: 403,
    });
    assert.equal(secRotDeny.status, 403);

    // 4. Incident Drill: Admin rotates leaked signing key (Key v1 -> Key v2)
    const rotateRes = await h.pocHttpCall({
      title: 'Step 5: Admin executes leaked-key rotation drill (Key v1 -> Key v2)',
      method: 'POST',
      path: '/api/security/rotate-session-key',
      token: adminTokenV1,
      body: {
        newSecret: `rotated-secret-after-leak-drill-${process.env.TEST_SEED || '20261214'}-v2`,
        reason: 'leaked_key_incident_drill',
      },
      expectedStatus: 200,
    });
    assert.equal(rotateRes.status, 200);
    const rotJson = rotateRes.json as { previousKid?: string; kid?: string; version?: number };
    assert.ok(rotJson.previousKid && rotJson.kid && rotJson.previousKid !== rotJson.kid);

    // 5. CRITICAL PROOF: ALL old leaked-key tokens (both admin v1 and secretary v1) are IMMEDIATELY rejected with 401!
    const oldAdminRejected = await h.pocHttpCall({
      title: 'Step 6a: Old leaked Key v1 admin token immediately rejected (401)',
      method: 'GET',
      path: '/api/sql/revision',
      token: adminTokenV1,
      expectedStatus: 401,
    });
    assert.equal(oldAdminRejected.status, 401);

    const oldSecRejected = await h.pocHttpCall({
      title: 'Step 6b: Old leaked Key v1 secretary token immediately rejected (401)',
      method: 'GET',
      path: '/api/sql/revision',
      token: secTokenV1,
      expectedStatus: 401,
    });
    assert.equal(oldSecRejected.status, 401);

    // 6. Re-login under rotated Key v2 succeeds and grants access (200)
    const secLoginV2 = await h.pocHttpCall({
      title: 'Step 7: Re-authentication after rotation issues valid Key v2 token (200)',
      method: 'POST',
      path: '/api/auth/staff-login',
      body: { identifier: 'secretary.phase4@minadental.local', password: secPass },
      expectedStatus: 200,
    });
    assert.equal(secLoginV2.status, 200);
    const secTokenV2 = String((secLoginV2.json as { token?: string })?.token || '');
    assert.ok(secTokenV2.startsWith('mdstaff.') && secTokenV2 !== secTokenV1);

    const postRotCheck = await h.pocHttpCall({
      title: 'Step 8: New Key v2 token succeeds on protected clinical API (200)',
      method: 'GET',
      path: '/api/sql/revision',
      token: secTokenV2,
      expectedStatus: 200,
    });
    assert.equal(postRotCheck.status, 200);

    // 7. Verify rotation is immutably recorded in PostgreSQL audit_logs
    const auditOut = runPsqlSql(
      h.dbName,
      "SELECT action, entity_type, entity_id, actor_email FROM audit_logs WHERE action = 'ROTATE_SESSION_KEY';"
    );
    assert.ok(
      auditOut.stdout.includes('ROTATE_SESSION_KEY') &&
        auditOut.stdout.includes(`${rotJson.previousKid}->${rotJson.kid}`),
      'PostgreSQL audit_logs must record ROTATE_SESSION_KEY transition'
    );

    h.recordPoc({
      title: 'PostgreSQL Audit Trail Proof for Key Rotation',
      request: "SELECT action, entity_type, entity_id, actor_email FROM audit_logs WHERE action = 'ROTATE_SESSION_KEY'",
      response: auditOut.stdout.trim(),
      verdict: 'PASS',
    });

    h.flushPocArtifact('T-SEC-011', 'Leaked Signing Key Rotation Drill & Post-Rotation Revocation Proof');
    console.log(`T-SEC-011 PASS_CANDIDATE: Rotated signing key (${rotJson.previousKid} -> ${rotJson.kid}); old tokens immediately got 401, new login got 200, audit_logs recorded rotation.`);
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-011 FAILED:', err);
  process.exit(1);
});
