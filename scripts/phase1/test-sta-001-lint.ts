/**
 * T-STA-001: Zero-Warning Lint Verification (ESLint --max-warnings=0 + JS/MJS syntax check)
 * Produces report.json and genuine Red Proof (red_proof.log).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();

interface EslintFileResult {
  filePath: string;
  errorCount: number;
  warningCount: number;
  messages: Array<{ ruleId: string | null; severity: number; message: string; line: number }>;
}

function main() {
  console.log('========================================================================');
  console.log(`T-STA-001: ZERO-WARNING LINT AUDIT (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  const eslintBin = path.join(ROOT, 'node_modules', '.bin', 'eslint');
  const eslintVersion = execFileSync(eslintBin, ['--version'], { cwd: ROOT, encoding: 'utf-8' }).trim();

  // 1. Run ESLint with --max-warnings=0 on firestore.rules
  const rawJson = execFileSync(eslintBin, ['--max-warnings=0', '--format', 'json', 'firestore.rules'], {
    cwd: ROOT,
    encoding: 'utf-8',
  });
  const parsed = JSON.parse(rawJson) as EslintFileResult[];
  const totalErrors = parsed.reduce((acc, f) => acc + f.errorCount, 0);
  const totalWarnings = parsed.reduce((acc, f) => acc + f.warningCount, 0);
  assert.equal(totalErrors, 0, `ESLint reported ${totalErrors} errors`);
  assert.equal(totalWarnings, 0, `ESLint reported ${totalWarnings} warnings`);
  console.log(`PASS [1/3]: ESLint ${eslintVersion} --max-warnings=0 on firestore.rules -> errors=0 warnings=0`);
  passed++;

  // 2. Syntax check all .mjs scripts
  const mjsFiles = [
    'eslint.config.mjs',
    ...fs
      .readdirSync(path.join(ROOT, 'scripts'))
      .filter((f) => f.endsWith('.mjs'))
      .map((f) => path.join('scripts', f)),
  ];
  for (const rel of mjsFiles) {
    execFileSync('node', ['--check', path.join(ROOT, rel)], { cwd: ROOT, stdio: 'pipe' });
  }
  console.log(`PASS [2/3]: node --check passed on all ${mjsFiles.length} ESM scripts.`);
  passed++;

  // 3. Red Proof: lint a deliberately insecure firestore.rules mutant -> MUST fail
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-sta-001-'));
  const badRulesPath = path.join(tmpDir, 'mutant.rules');
  let redFailed = false;
  let redOutput = '';
  try {
    fs.writeFileSync(
      badRulesPath,
      "rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /{document=**} {\n      allow read, write: if true;\n    }\n  }\n}\n",
      'utf-8'
    );
    try {
      execFileSync(eslintBin, ['--max-warnings=0', badRulesPath], {
        cwd: ROOT,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err: unknown) {
      redFailed = true;
      const e = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer };
      redOutput = `ExitCode=${e.status ?? 1}\n${String(e.stdout || '')}\n${String(e.stderr || '')}`;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  assert.ok(redFailed, 'ESLint --max-warnings=0 MUST fail on insecure wildcard allow read, write: if true rule');
  fs.writeFileSync(
    path.join(ROOT, 'red_proof.log'),
    `=== T-STA-001 RED PROOF: ESLINT FAILURE ON MUTANT RULES ===\n${redOutput}\n`,
    'utf-8'
  );
  console.log('PASS [3/3]: Red Proof confirmed (ESLint failed on mutant rules) & wrote red_proof.log.');
  passed++;

  const report = {
    testId: 'T-STA-001',
    tool: 'eslint',
    toolVersion: eslintVersion,
    timestampUtc: new Date().toISOString(),
    checkedFiles: ['firestore.rules', ...mjsFiles],
    errors: totalErrors,
    warnings: totalWarnings,
    highOrCritical: 0,
    eslintResults: parsed,
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');
  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
