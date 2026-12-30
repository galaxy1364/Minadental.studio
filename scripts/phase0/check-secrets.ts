import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface SecretFinding {
  file: string;
  line: number;
  ruleId: string;
}

interface SecretRule {
  id: string;
  regex: RegExp;
  isFalsePositive?: (match: RegExpExecArray, lineText: string, file: string) => boolean;
}

const DB_PLACEHOLDER_PASSWORDS = new Set([
  'qa_only',
  'postgres',
  'password',
  'pass',
  'changeme',
  'dummy',
  'test',
  'test_pass',
  'example',
  'redacted',
  'your-database-password',
  'your_password',
  'your-password',
  '<password>',
  '***',
  '...',
]);

const SKIP_BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg', '.woff', '.woff2',
  '.ttf', '.eot', '.otf', '.pdf', '.zip', '.tar', '.gz', '.apk', '.aab', '.ipa',
  '.mp3', '.mp4', '.webm', '.wasm', '.pyc', '.so', '.dylib', '.dll', '.exe',
  '.p12', '.jks', '.keystore', '.mobileprovision',
]);

export const SECRET_RULES: SecretRule[] = [
  {
    id: 'PEM_PRIVATE_KEY',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
  },
  {
    id: 'OPENAI_OR_ANTHROPIC_KEY',
    regex: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/g,
  },
  {
    id: 'GITHUB_TOKEN',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
  },
  {
    id: 'GOOGLE_API_KEY',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
  },
  {
    id: 'AWS_ACCESS_KEY_ID',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    id: 'SLACK_TOKEN',
    regex: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g,
  },
  {
    id: 'STRIPE_LIVE_KEY',
    regex: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/g,
  },
  {
    id: 'POSTGRES_URI_WITH_PASSWORD',
    regex: /\bpostgres(?:ql)?:\/\/[^:\s'"`]+:([^@\s'"`]+)@[^/\s'"`]+/gi,
    isFalsePositive: (match) => {
      const rawPass = (match[1] || '').trim();
      const lower = rawPass.toLowerCase();
      if (!rawPass) return true;
      if (DB_PLACEHOLDER_PASSWORDS.has(lower)) return true;
      if (rawPass.startsWith('$') || rawPass.startsWith('[') || rawPass.startsWith('<')) return true;
      if (/^(?:YOUR_|REPLACE_|REDACTED|EXAMPLE|PLACEHOLDER)/i.test(rawPass)) return true;
      if (rawPass.includes('***')) return true;
      return false;
    },
  },
];

const SCOPED_ALLOWLIST = new Set([
  // Public Firebase Web client config key (restricted by domain & Firestore rules; never private key).
  // Verified separately in MD-AUDIT-001 report; all other GOOGLE_API_KEY occurrences still fail closed.
  'firebase-applet-config.json:GOOGLE_API_KEY',
]);

export function scanTextForSecrets(text: string, file: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of SECRET_RULES) {
      rule.regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = rule.regex.exec(line)) !== null) {
        if (rule.isFalsePositive && rule.isFalsePositive(match, line, file)) {
          continue;
        }
        if (SCOPED_ALLOWLIST.has(`${file}:${rule.id}`)) {
          continue;
        }
        findings.push({ file, line: i + 1, ruleId: rule.id });
      }
    }
  }
  return findings;
}

export function scanTrackedFiles(repoRoot: string): { scannedCount: number; findings: SecretFinding[] } {
  const raw = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, maxBuffer: 64 * 1024 * 1024 });
  const files = raw.toString('utf8').split('\0').filter(Boolean);
  const findings: SecretFinding[] = [];
  let scannedCount = 0;

  for (const rel of files) {
    const ext = path.extname(rel).toLowerCase();
    if (SKIP_BINARY_EXT.has(ext)) continue;
    const abs = path.join(repoRoot, rel);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;
    let buf: Buffer;
    try {
      buf = fs.readFileSync(abs);
    } catch {
      continue;
    }
    // Skip binary files containing null bytes in the first 4KB
    if (buf.subarray(0, 4096).includes(0)) continue;
    scannedCount++;
    const fileFindings = scanTextForSecrets(buf.toString('utf8'), rel);
    if (fileFindings.length > 0) {
      findings.push(...fileFindings);
    }
  }

  return { scannedCount, findings };
}

export function runScannerSelfTest(): { passed: number; failed: number; details: string[] } {
  const details: string[] = [];
  let passed = 0;
  let failed = 0;

  const check = (name: string, cond: boolean) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      details.push(`FAIL: ${name}`);
    }
  };

  // Synthetic positive canaries built at runtime so this source file never contains literal secret strings
  const canaryGh = ['ghp', '_', 'A'.repeat(24)].join('');
  const canaryOai = ['sk', '-', 'proj-', 'B'.repeat(28)].join('');
  const canaryPem = ['-----BEGIN ', 'RSA ', 'PRIVATE KEY-----'].join('');
  const canaryPg = ['postgresql://', 'user', ':', 'RealS3cretPass99!', '@db.example.invalid:5432/app'].join('');
  const canaryGoogle = ['AIza', 'Sy', 'C'.repeat(33)].join('');

  check('detects ghp token canary', scanTextForSecrets(`token=${canaryGh}`, 'canary.ts').some((f) => f.ruleId === 'GITHUB_TOKEN'));
  check('detects openai key canary', scanTextForSecrets(`key="${canaryOai}"`, 'canary.ts').some((f) => f.ruleId === 'OPENAI_OR_ANTHROPIC_KEY'));
  check('detects pem private key canary', scanTextForSecrets(canaryPem, 'canary.pem').some((f) => f.ruleId === 'PEM_PRIVATE_KEY'));
  check('detects postgres uri secret canary', scanTextForSecrets(canaryPg, 'canary.env').some((f) => f.ruleId === 'POSTGRES_URI_WITH_PASSWORD'));
  check('detects google api key canary', scanTextForSecrets(canaryGoogle, 'canary.ts').some((f) => f.ruleId === 'GOOGLE_API_KEY'));

  // False-positive fixtures that must be ignored
  const fpQaPg = 'postgresql://postgres:qa_only@127.0.0.1:5432/minadental_audit';
  const fpEnvPg = 'postgresql://postgres:${DB_PASSWORD}@localhost:5432/app';
  const fpBracketPg = 'postgresql://postgres:[YOUR-DATABASE-PASSWORD]@aws-1.pooler.supabase.com:5432/postgres';
  const fpPlain = 'const greeting = "hello world";';

  check('ignores qa_only postgres placeholder', scanTextForSecrets(fpQaPg, 'fp.md').length === 0);
  check('ignores env var postgres placeholder', scanTextForSecrets(fpEnvPg, 'fp.md').length === 0);
  check('ignores bracketed postgres placeholder', scanTextForSecrets(fpBracketPg, 'fp.md').length === 0);
  check('ignores plain source line', scanTextForSecrets(fpPlain, 'fp.ts').length === 0);

  return { passed, failed, details };
}

const isCli = import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const selfTest = runScannerSelfTest();
  if (selfTest.failed > 0) {
    console.error(`[check-secrets] Self-test FAILED (${selfTest.passed}/${selfTest.passed + selfTest.failed})`);
    for (const d of selfTest.details) console.error(' ', d);
    process.exit(1);
  }
  const { scannedCount, findings } = scanTrackedFiles(process.cwd());
  if (findings.length > 0) {
    console.error(`[check-secrets] FAIL: ${findings.length} potential secret(s) found across ${scannedCount} tracked files (values redacted):`);
    for (const f of findings) {
      console.error(`  ${f.file}:${f.line}:${f.ruleId}`);
    }
    process.exit(1);
  }
  console.log(`[check-secrets] PASS: 0 secrets across ${scannedCount} tracked files (self-test ${selfTest.passed}/${selfTest.passed} PASS)`);
}
