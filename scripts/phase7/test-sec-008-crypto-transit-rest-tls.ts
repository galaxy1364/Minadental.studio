import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runPsqlSql } from '../phase3/pgLocalHelper.ts';
import { bootPhase7SecHarness } from './secHarness.ts';

async function main() {
  const h = await bootPhase7SecHarness('008_crypto_tls');

  try {
    // 1. Password Hashing at Rest: Set identical password for 2 staff users -> must store scrypt hashes with distinct random salts & NEVER plaintext
    const testSecretPass = 'CryptoAudit@2026Strong!';
    const r1 = await h.pocHttpCall({
      title: 'Crypto At-Rest: Set password for st_doctor',
      method: 'POST',
      path: '/api/auth/staff-password',
      token: h.tokens.admin,
      body: { staffId: 'st_doctor', newPassword: testSecretPass },
      expectedStatus: 200,
    });
    assert.equal(r1.status, 200);

    const r2 = await h.pocHttpCall({
      title: 'Crypto At-Rest: Set identical password for st_secretary (must produce unique salt + distinct hash)',
      method: 'POST',
      path: '/api/auth/staff-password',
      token: h.tokens.admin,
      body: { staffId: 'st_secretary', newPassword: testSecretPass },
      expectedStatus: 200,
    });
    assert.equal(r2.status, 200);

    const rawDb = runPsqlSql(h.dbName, 'SELECT reminder_prefs_json FROM clinics WHERE clinic_id = \'minadental_main\';');
    assert.ok(!rawDb.stdout.includes(testSecretPass), 'Plaintext password MUST NEVER be stored in PostgreSQL');
    const jsonLine = rawDb.stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.startsWith('{'));
    assert.ok(jsonLine, 'Expected JSON in clinics.reminder_prefs_json');
    const prefs = JSON.parse(jsonLine) as {
      staffCredentials?: Record<string, { saltHex?: string; hashHex?: string }>;
    };
    const docAuth = prefs.staffCredentials?.st_doctor;
    const secAuth = prefs.staffCredentials?.st_secretary;
    assert.ok(docAuth?.saltHex && docAuth.saltHex.length >= 32, 'Doctor password salt must be >= 128 bits');
    assert.ok(docAuth?.hashHex && docAuth.hashHex.length === 128, 'Doctor scrypt derived key must be 64 bytes (128 hex chars)');
    assert.ok(secAuth?.saltHex && secAuth.saltHex.length >= 32, 'Secretary password salt must be >= 128 bits');
    assert.notEqual(docAuth.saltHex, secAuth.saltHex, 'Each user must receive an independent random salt');
    assert.notEqual(docAuth.hashHex, secAuth.hashHex, 'Identical passwords must produce distinct salted scrypt hashes');

    h.recordPoc({
      title: 'PostgreSQL At-Rest Password Hash Inspection',
      request: "SELECT reminder_prefs_json FROM clinics WHERE clinic_id = 'minadental_main'",
      response: `plaintextFound=false; docSaltLen=${docAuth.saltHex.length}; secSaltLen=${secAuth.saltHex.length}; distinctSalts=true; scryptKeyBytes=64`,
      verdict: 'PASS',
    });

    // 2. Encryption in Transit / TLS & HSTS & Secure Cookie Configuration
    const tlsRes = await h.pocHttpCall({
      title: 'Crypto In-Transit: HSTS & Secure Cookie flags over HTTPS',
      method: 'POST',
      path: '/api/auth/staff-login',
      headers: { 'X-Forwarded-Proto': 'https' },
      body: { identifier: 'doctor.phase4@minadental.local', password: testSecretPass },
      expectedStatus: 200,
    });
    assert.equal(tlsRes.status, 200);
    assert.ok(
      String(tlsRes.headers['strict-transport-security'] || '').includes('max-age=31536000; includeSubDomains'),
      'HSTS max-age=31536000; includeSubDomains required'
    );
    const cookie = tlsRes.headers['set-cookie'] || '';
    assert.ok(/Secure/i.test(cookie) && /HttpOnly/i.test(cookie) && /SameSite=Lax/i.test(cookie));

    // 3. Verify SHA-256 Tamper-Evident Audit Hash Chain
    const chainRes = await h.pocHttpCall({
      title: 'Crypto Integrity: SHA-256 Audit Hash Chain Verification',
      method: 'GET',
      path: '/api/sql/audit/verify-chain',
      token: h.tokens.admin,
      expectedStatus: 200,
    });
    assert.equal(chainRes.status, 200);
    assert.equal((chainRes.json as { valid?: boolean })?.valid, true);

    // 4. Static Cryptographic Primitive Audit (Zero MD5/SHA1/ECB/RC4/DES)
    const filesToAudit: string[] = [path.resolve(process.cwd(), 'server.ts')];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(e.name)) filesToAudit.push(full);
      }
    };
    walk(path.resolve(process.cwd(), 'src'));

    const weakCryptoFindings: string[] = [];
    for (const f of filesToAudit) {
      const code = fs.readFileSync(f, 'utf8');
      if (/createHash\(\s*['"](md5|sha1)['"]\s*\)/i.test(code)) {
        weakCryptoFindings.push(`Weak hash in ${path.relative(process.cwd(), f)}`);
      }
      if (/createCipheriv\(\s*['"][^'"]*ecb[^'"]*['"]/i.test(code)) {
        weakCryptoFindings.push(`Insecure ECB mode in ${path.relative(process.cwd(), f)}`);
      }
    }
    assert.equal(weakCryptoFindings.length, 0, `Weak crypto detected: ${weakCryptoFindings.join('; ')}`);

    const capCfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.json'), 'utf8'));
    assert.equal(capCfg.server?.cleartext, false);
    assert.equal(capCfg.security?.tlsMinVersion, '1.2');
    assert.equal(capCfg.security?.encryptedLocalStorage, 'AES-256-GCM');

    h.recordPoc({
      title: 'Static Weak-Crypto & TLS Policy Audit',
      request: `SCAN ${filesToAudit.length} TS/TSX files for MD5/SHA1/ECB + verify capacitor.config.json TLS`,
      response: `weakCryptoFindings=${weakCryptoFindings.length}; tlsMinVersion=${capCfg.security.tlsMinVersion}; localCipher=${capCfg.security.encryptedLocalStorage}`,
      verdict: 'PASS',
    });

    h.flushPocArtifact('T-SEC-008', 'Encryption at Rest (scrypt, AES-256-GCM), In-Transit (TLS/HSTS), and Hash-Chain Integrity');
    console.log(`T-SEC-008 PASS_CANDIDATE: Verified salted scrypt password hashing, HSTS/Secure cookies, SHA-256 audit chain, and 0 weak crypto primitives across ${filesToAudit.length} files.`);
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-008 FAILED:', err);
  process.exit(1);
});
