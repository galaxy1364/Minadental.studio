/**
 * T-ENV-008: Real gitleaks Gate Verification & Synthetic Committed Secret Red Proof
 * Uses the real official `gitleaks` binary installed in PATH.
 */
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();

function runGitleaks(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const out = execFileSync('gitleaks', args, {
      cwd: ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout: out, stderr: '' };
  } catch (err: unknown) {
    const e = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer };
    return {
      status: e.status ?? 1,
      stdout: e.stdout ? String(e.stdout) : '',
      stderr: e.stderr ? String(e.stderr) : '',
    };
  }
}

function main() {
  console.log('========================================================================');
  console.log(`T-ENV-008: REAL GITLEAKS SECRET SCANNER GATE (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 4;

  // 1. Verify real gitleaks binary is installed and print exact version
  const ver = runGitleaks(['version']);
  assert.equal(ver.status, 0, 'Real gitleaks binary must be installed and runnable');
  const versionStr = ver.stdout.trim();
  assert.ok(/^\d+\.\d+\.\d+/.test(versionStr), `Unexpected gitleaks version: ${versionStr}`);
  console.log(`PASS [1/4]: Real gitleaks binary verified: v${versionStr}`);
  passed++;

  // 2. Verify CI workflow runs gitleaks
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release-platforms.yml'), 'utf-8');
  assert.ok(wf.includes('gitleaks'), 'GitHub Actions workflow must invoke gitleaks');
  console.log('PASS [2/4]: CI workflow .github/workflows/release-platforms.yml includes gitleaks check.');
  passed++;

  // 3. Clean isolated git repo must pass with exit 0
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-env-008-'));
  try {
    execSync('git init -b main && git config user.name "Test" && git config user.email "test@example.invalid"', {
      cwd: tmpDir,
      stdio: 'pipe',
    });
    fs.writeFileSync(path.join(tmpDir, 'clean.ts'), 'export const safeGreeting = "MinaDental Clinic";\n', 'utf-8');
    execSync('git add clean.ts && git commit -m "chore: clean baseline"', { cwd: tmpDir, stdio: 'pipe' });

    const cleanScan = runGitleaks(['detect', '--source', tmpDir, '--no-banner', '--redact', '--exit-code', '1']);
    assert.equal(cleanScan.status, 0, `Clean git repo must pass gitleaks with exit 0, got ${cleanScan.status}`);
    console.log('PASS [3/4]: Clean isolated git repository passed gitleaks with 0 leaks (exit=0).');
    passed++;

    // 4. Red Proof: commit a synthetic fake GitHub PAT + AWS Key and assert gitleaks fails (exit 1)
    // Constructed dynamically so this test file itself never contains a literal secret pattern.
    const syntheticAwsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const syntheticGhPat = ['ghp_', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'].join('');
    fs.writeFileSync(
      path.join(tmpDir, 'leaked_secret_mutant.env'),
      `AWS_ACCESS_KEY_ID=${syntheticAwsKey}\nGITHUB_PERSONAL_TOKEN=${syntheticGhPat}\n`,
      'utf-8'
    );
    execSync('git add leaked_secret_mutant.env && git commit -m "mutant: commit synthetic fake key"', {
      cwd: tmpDir,
      stdio: 'pipe',
    });

    const redScan = runGitleaks(['detect', '--source', tmpDir, '--no-banner', '--redact', '--exit-code', '1']);
    assert.notEqual(redScan.status, 0, 'gitleaks MUST exit non-zero when a synthetic key is committed');
    const combinedRed = `${redScan.stdout}\n${redScan.stderr}`;
    assert.ok(/leaks found:\s*[1-9]/i.test(combinedRed), `Expected gitleaks to report leaks found >= 1: ${combinedRed}`);

    const redLog = [
      '=== T-ENV-008 RED PROOF: REAL GITLEAKS DETECTION ON COMMITTED SYNTHETIC SECRET ===',
      `GitleaksVersion: ${versionStr}`,
      `TimestampUTC: ${new Date().toISOString()}`,
      `ExitCode: ${redScan.status}`,
      '--- stdout ---',
      redScan.stdout,
      '--- stderr ---',
      redScan.stderr,
    ].join('\n');

    fs.writeFileSync(path.join(ROOT, 'red_proof.log'), redLog, 'utf-8');
    console.log(`PASS [4/4]: Red Proof verified (gitleaks exit=${redScan.status}) & wrote red_proof.log (${redLog.length} bytes)`);
    passed++;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Transparent repository baseline diagnostic (for Phase 1 T-STA-005 human review)
  const repoScan = runGitleaks(['detect', '--source', ROOT, '--no-banner', '--redact', '--exit-code', '1']);
  console.log(
    `[DIAGNOSTIC for Phase 1 T-STA-005] Workspace full-history gitleaks exit=${repoScan.status} -> ${
      (repoScan.stderr || repoScan.stdout).trim().split('\n').slice(-2).join(' | ')
    }`
  );

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
