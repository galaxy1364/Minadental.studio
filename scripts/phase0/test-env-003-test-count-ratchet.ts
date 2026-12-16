/**
 * T-ENV-003: Verify Test Count Ratchet Gate + Deliberate Test-Deletion Red Proof
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const GATE_SCRIPT = path.join(ROOT, 'scripts', 'phase0', 'check-test-count-ratchet.ts');
const AUDIT_FILE = path.join(ROOT, 'scripts', 'run-domain-audit-tests.ts');

function runGate(extraArgs: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const out = execFileSync('npx', ['tsx', GATE_SCRIPT, ...extraArgs], {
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
  console.log(`T-ENV-003: TEST COUNT RATCHET GATE (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  // 1. Current repo satisfies ratchet
  const cleanRes = runGate([]);
  assert.equal(cleanRes.status, 0, `Ratchet gate must exit 0 on current repo: ${cleanRes.stderr}`);
  console.log(`PASS [1/3]: ${cleanRes.stdout.trim().replace(/\n/g, ' | ')}`);
  passed++;

  // 2. Verify CI workflow invokes check-test-count-ratchet.ts
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release-platforms.yml'), 'utf-8');
  assert.ok(
    wf.includes('check-test-count-ratchet.ts'),
    'GitHub Actions workflow must invoke scripts/phase0/check-test-count-ratchet.ts'
  );
  console.log('PASS [2/3]: CI workflow enforces test count ratchet gate.');
  passed++;

  // 3. Red Proof: remove one `await test(...)` registration in a temp copy and verify exit != 0
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-env-003-'));
  const reducedFile = path.join(tmpDir, 'reduced-audit-tests.ts');
  try {
    const original = fs.readFileSync(AUDIT_FILE, 'utf-8');
    const mutated = original.replace(/await\s+test\(\s*'MD-TC-DOM-01'/, '// REMOVED_BY_T_ENV_003_MUTANT');
    assert.notEqual(mutated, original, 'Mutant must remove at least one test registration');
    fs.writeFileSync(reducedFile, mutated, 'utf-8');

    const redRes = runGate(['--audit-file', reducedFile]);
    assert.notEqual(redRes.status, 0, 'Test count ratchet MUST fail when a test is deleted');
    assert.ok(redRes.stderr.includes('RATCHET_VIOLATION'), 'Expected RATCHET_VIOLATION in stderr');

    const redLog = [
      '=== T-ENV-003 RED PROOF: DELIBERATE TEST COUNT REDUCTION (42 -> 41) ===',
      `TimestampUTC: ${new Date().toISOString()}`,
      `ExitCode: ${redRes.status}`,
      '--- stdout ---',
      redRes.stdout,
      '--- stderr ---',
      redRes.stderr,
    ].join('\n');

    fs.writeFileSync(path.join(ROOT, 'red_proof.log'), redLog, 'utf-8');
    console.log(`PASS [3/3]: Red Proof verified (exit=${redRes.status}) & wrote red_proof.log (${redLog.length} bytes)`);
    passed++;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
