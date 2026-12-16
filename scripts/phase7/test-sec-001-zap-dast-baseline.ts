import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bootPhase7SecHarness } from './secHarness.ts';

async function main() {
  const h = await bootPhase7SecHarness('001_zap_dast');
  const highFindings: string[] = [];

  try {
    // 1. Passive security header & disclosure audit on /api/health & /api/sql/revision
    const healthHttps = await h.pocHttpCall({
      title: 'DAST Passive: Security Headers & HSTS over HTTPS proxy',
      method: 'GET',
      path: '/api/health',
      headers: {
        'X-Forwarded-Proto': 'https',
        Origin: 'https://evil-cors-probe.example',
      },
      expectedStatus: 200,
    });
    assert.equal(healthHttps.status, 200);

    if (healthHttps.headers['x-powered-by']) {
      highFindings.push(`X-Powered-By leaked: ${healthHttps.headers['x-powered-by']}`);
    }
    if (healthHttps.headers['x-content-type-options'] !== 'nosniff') {
      highFindings.push('Missing X-Content-Type-Options: nosniff');
    }
    if (!healthHttps.headers['content-security-policy']?.includes("default-src 'none'")) {
      highFindings.push('Missing strict API Content-Security-Policy');
    }
    if (!healthHttps.headers['strict-transport-security']?.includes('max-age=31536000')) {
      highFindings.push('Missing HSTS header on HTTPS request');
    }
    if (!healthHttps.headers['referrer-policy']) {
      highFindings.push('Missing Referrer-Policy header');
    }
    if (!healthHttps.headers['permissions-policy']) {
      highFindings.push('Missing Permissions-Policy header');
    }
    if (
      healthHttps.headers['access-control-allow-origin'] === '*' ||
      healthHttps.headers['access-control-allow-origin'] === 'https://evil-cors-probe.example'
    ) {
      highFindings.push('Unsafe CORS origin reflection detected');
    }

    // 2. Cache-Control no-store on sensitive clinical endpoints
    const revRes = await h.pocHttpCall({
      title: 'DAST Passive: Cache-Control no-store on clinical API',
      method: 'GET',
      path: '/api/sql/revision',
      token: h.tokens.admin,
      expectedStatus: 200,
    });
    assert.equal(revRes.status, 200);
    if (!String(revRes.headers['cache-control'] || '').includes('no-store')) {
      highFindings.push('Clinical API missing Cache-Control: no-store');
    }

    // 3. Active Probe: Path traversal attempts
    const traversalPaths = [
      '/api/sql/patients/..%2f..%2fetc%2fpasswd/dossier',
      '/..%2f..%2fetc%2fpasswd',
      '/%2e%2e/%2e%2e/server.ts',
    ];
    for (const tp of traversalPaths) {
      const r = await h.pocHttpCall({
        title: `DAST Active: Path traversal probe (${tp})`,
        method: 'GET',
        path: tp,
        token: h.tokens.admin,
        expectedStatus: [400, 404],
      });
      if (r.status === 200 || /root:x:0:0|createClinicApiApp/.test(r.bodyText)) {
        highFindings.push(`Path traversal succeeded on ${tp}`);
      }
      if (/at\s+\w+\s+\(\/|node_modules|PostgresError/i.test(r.bodyText)) {
        highFindings.push(`Stack trace leaked on ${tp}`);
      }
    }

    // 4. Active Probe: Prototype pollution & malformed JSON
    const protoRes = await h.pocHttpCall({
      title: 'DAST Active: Prototype pollution payload (__proto__)',
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      body: '{"entityType":"patient","record":{"id":"p_proto","__proto__":{"isAdmin":true}}}',
      expectedStatus: 400,
    });
    if (protoRes.status !== 400) {
      highFindings.push(`Prototype pollution not blocked with 400 (got ${protoRes.status})`);
    }

    const badJsonRes = await h.pocHttpCall({
      title: 'DAST Active: Malformed JSON body (no stack trace leak)',
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      body: '{"entityType": "patient", broken_json',
      expectedStatus: 400,
    });
    if (badJsonRes.status !== 400 || /SyntaxError|node_modules/i.test(badJsonRes.bodyText)) {
      highFindings.push('Malformed JSON returned wrong status or leaked SyntaxError stack');
    }

    // 5. Active Probe: HTTP Method tampering (TRACE / TRACK)
    const traceRes = await h.pocHttpCall({
      title: 'DAST Active: HTTP TRACE verb disabled',
      method: 'TRACE',
      path: '/api/health',
      expectedStatus: [404, 405],
    });
    if (traceRes.status === 200) {
      highFindings.push('HTTP TRACE method is enabled (XST risk)');
    }

    // 6. Active Probe: Cookie security flags check on staff-login over HTTPS
    const setPass = await h.pocHttpCall({
      title: 'Setup: Assign admin staff password for cookie flag verification',
      method: 'POST',
      path: '/api/auth/staff-password',
      token: h.tokens.admin,
      body: { staffId: 'st_admin', newPassword: 'SecZap!StrongPass2026' },
      expectedStatus: 200,
    });
    assert.equal(setPass.status, 200);

    const loginRes = await h.pocHttpCall({
      title: 'DAST Passive: Set-Cookie HttpOnly + SameSite=Lax + Secure on HTTPS',
      method: 'POST',
      path: '/api/auth/staff-login',
      headers: { 'X-Forwarded-Proto': 'https' },
      body: { identifier: 'mehdi.amiri19851364@gmail.com', password: 'SecZap!StrongPass2026' },
      expectedStatus: 200,
    });
    const setCookie = loginRes.headers['set-cookie'] || '';
    if (!/HttpOnly/i.test(setCookie) || !/SameSite=Lax/i.test(setCookie) || !/Secure/i.test(setCookie)) {
      highFindings.push(`Weak session cookie flags: ${setCookie}`);
    }

    // 7. Verify OWASP ZAP Staging ruleset file exists for Staging pipeline
    const zapRulesPath = path.resolve(process.cwd(), '.zap/rules.tsv');
    assert.ok(fs.existsSync(zapRulesPath), '.zap/rules.tsv Staging ZAP policy must exist');
    const zapRulesContent = fs.readFileSync(zapRulesPath, 'utf8');
    assert.ok(zapRulesContent.includes('40018\tFAIL') && zapRulesContent.includes('10038\tFAIL'));

    h.recordPoc({
      title: 'DAST Summary & ZAP Staging Policy Verification',
      request: 'VERIFY .zap/rules.tsv && COUNT(High/Critical DAST Findings)',
      response: `highFindings=${highFindings.length}, zapRulesBytes=${zapRulesContent.length}`,
      verdict: highFindings.length === 0 ? 'PASS' : 'FAIL',
      details:
        highFindings.length === 0
          ? 'Zero High/Critical DAST findings locally; .zap/rules.tsv ready for Staging OWASP ZAP Baseline & Active run.'
          : highFindings.join('; '),
    });

    h.flushPocArtifact('T-SEC-001', 'OWASP ZAP Baseline & Active DAST Verification', [
      `HIGH_FINDINGS=${highFindings.length}`,
      `ZAP_RULES_FILE=.zap/rules.tsv`,
    ]);

    assert.equal(highFindings.length, 0, `DAST High findings detected: ${highFindings.join('; ')}`);
    console.log(`T-SEC-001 PASS_CANDIDATE: DAST baseline + active probes completed with 0 High findings (${h.pocEntries.length} checks).`);
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-001 FAILED:', err);
  process.exit(1);
});
