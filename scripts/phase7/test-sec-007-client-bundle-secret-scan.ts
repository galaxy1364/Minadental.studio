import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { writeArtifact } from '../phase3/pgLocalHelper.ts';

interface SecretPattern {
  name: string;
  regex: RegExp;
}

const FORBIDDEN_CLIENT_SECRET_PATTERNS: SecretPattern[] = [
  { name: 'PEM_PRIVATE_KEY', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'FIREBASE_ADMIN_SDK', regex: /firebase-admin|FIREBASE_PRIVATE_KEY|private_key_id/ },
  { name: 'SERVICE_ROLE_KEY', regex: /SUPABASE_SERVICE_ROLE|service_role_key|SERVICE_ROLE_KEY/i },
  { name: 'STAFF_SESSION_SECRET_VALUE', regex: /STAFF_SESSION_SECRET\s*[:=]\s*['"][^'"]{8,}/ },
  { name: 'DELETE_LOCK_SECRET_VALUE', regex: /DELETE_LOCK_SECRET\s*[:=]\s*['"][^'"]{8,}/ },
  { name: 'SMS_WEBHOOK_SECRET_VALUE', regex: /SMS_WEBHOOK_SECRET\s*[:=]\s*['"][^'"]{8,}/ },
  { name: 'SQL_PASSWORD_LITERAL', regex: /SQL_PASSWORD\s*[:=]\s*['"][^'"]{4,}/ },
  { name: 'SERVER_GEMINI_KEY_LEAK', regex: /GEMINI_API_KEY\s*[:=]\s*['"]AIza/ },
  { name: 'GCP_SERVICE_ACCOUNT_JSON', regex: /"type"\s*:\s*"service_account"/ },
  { name: 'AWS_SECRET_KEY', regex: /AKIA[0-9A-Z]{16}/ },
  { name: 'POSTGRES_URI_CREDS', regex: /postgres(ql)?:\/\/[^:\s]+:[^@\s]+@/i },
  { name: 'KEYSTORE_PASSWORD_LEAK', regex: /defaultKeystorePassword|ANDROID_KEYSTORE_PASSWORD["']?\s*:\s*["'][^"']+["']/ },
  { name: 'SIGNING_SEED_SECRET_LEAK', regex: /signingSeedSecret["']?\s*:\s*["'][^"']+["']/ },
];

function collectDistFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectDistFiles(full));
    } else if (/\.(js|mjs|cjs|css|html|json|webmanifest|txt|map)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function scanTextForSecrets(text: string): string[] {
  const hits: string[] = [];
  for (const pat of FORBIDDEN_CLIENT_SECRET_PATTERNS) {
    if (pat.regex.test(text)) {
      hits.push(pat.name);
    }
  }
  return hits;
}

function main() {
  const distDir = path.resolve(process.cwd(), 'dist');
  assert.ok(fs.existsSync(distDir), 'dist/ directory must exist (run npm run build first)');

  // 1. RED Proof: Prove scanner catches synthetic leaked service_account & private key
  const pemBegin = ['-----BEGIN ', 'PRIVATE KEY-----'].join('');
  const pemEnd = ['-----END ', 'PRIVATE KEY-----'].join('');
  const syntheticLeak = `{"type":"service_account","private_key":"${pemBegin}\\nFAKE\\n${pemEnd}","SERVICE_ROLE_KEY":"eyJfake"}`;
  const redHits = scanTextForSecrets(syntheticLeak);
  assert.ok(redHits.includes('PEM_PRIVATE_KEY') && redHits.includes('GCP_SERVICE_ACCOUNT_JSON'), 'Scanner RED proof must detect synthetic private key & service account');

  // 2. Scan every built client asset in dist/
  const files = collectDistFiles(distDir);
  assert.ok(files.length >= 3, `Expected built client assets in dist/, found ${files.length}`);

  const findings: Array<{ file: string; hits: string[] }> = [];
  let totalBytesScanned = 0;

  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    totalBytesScanned += Buffer.byteLength(content, 'utf8');
    const hits = scanTextForSecrets(content);
    if (hits.length > 0) {
      findings.push({ file: path.relative(process.cwd(), f), hits });
    }
  }

  // 3. Also verify vite.config.ts does not expose GEMINI_API_KEY or server secrets via define/VITE_
  const viteCfg = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  const viteExposesServerKey = /process\.env\.(GEMINI_API_KEY|STAFF_SESSION_SECRET|SQL_PASSWORD|DELETE_LOCK_SECRET)/.test(viteCfg);
  assert.equal(viteExposesServerKey, false, 'vite.config.ts must not inject server secrets into client bundle');

  const report = [
    '====================================================================',
    'T-SEC-007 — Client Bundle Service Key & Server Secret Scan',
    `Seed: ${process.env.TEST_SEED || '20261214'} | TZ: ${process.env.TZ || 'Asia/Tehran'}`,
    '====================================================================',
    '',
    `[RED PROOF] Synthetic leak detected rules: ${redHits.join(', ')} :: PASS`,
    `[SCAN TARGET] dist/ (${files.length} files, ${(totalBytesScanned / 1024).toFixed(1)} KB scanned)`,
    `[VITE CONFIG CHECK] Server secrets injected into client define: ${viteExposesServerKey ? 'YES (FAIL)' : 'NO (PASS)'}`,
    `[FINDINGS COUNT] ${findings.length}`,
    '',
    'SCANNED FILES SAMPLE:',
    ...files.slice(0, 30).map((f) => `  - ${path.relative(process.cwd(), f)}`),
    '',
    findings.length === 0
      ? 'VERDICT: PASS (0 service keys, 0 private keys, 0 server secrets in client bundle)'
      : `VERDICT: FAIL — ${JSON.stringify(findings)}`,
  ].join('\n');

  writeArtifact('poc_request_response.txt', `${report}\n`);
  assert.equal(findings.length, 0, `Client bundle secret leaks detected: ${JSON.stringify(findings)}`);
  console.log(`T-SEC-007 PASS_CANDIDATE: Scanned ${files.length} dist/ files (${(totalBytesScanned / 1024).toFixed(1)} KB) — 0 service keys or server secrets found.`);
}

main();
