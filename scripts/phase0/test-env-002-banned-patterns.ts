/**
 * T-ENV-002: Verify Banned Pattern Gate + Deliberate Skip Injection Red Proof
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const GATE_SCRIPT = path.join(ROOT, 'scripts', 'phase0', 'check-banned-test-patterns.ts');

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
  console.log(`T-ENV-002: BANNED TEST PATTERNS GATE (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  // 1. Clean repository must pass with exit 0
  const cleanRes = runGate([]);
  assert.equal(cleanRes.status, 0, `Clean repo scan must exit 0, got ${cleanRes.status}: ${cleanRes.stderr}`);
  assert.ok(cleanRes.stdout.includes('Violations found: 0'), 'Expected 0 violations on clean repository');
  console.log(`PASS [1/3]: Clean repo scan exited 0 -> ${cleanRes.stdout.trim().replace(/\n/g, ' | ')}`);
  passed++;

  // 2. Verify CI workflow invokes check-banned-test-patterns.ts
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release-platforms.yml'), 'utf-8');
  assert.ok(
    wf.includes('check-banned-test-patterns.ts'),
    'GitHub Actions workflow must invoke scripts/phase0/check-banned-test-patterns.ts'
  );
  console.log('PASS [2/3]: CI workflow .github/workflows/release-platforms.yml enforces banned pattern gate.');
  passed++;

  // 3. Red Proof: inject synthetic test file containing skip/only/xit/@Ignore/TODO
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-env-002-'));
  const mutantFile = path.join(tmpDir, 'deliberate_skip_mutant.test.ts');
  try {
    fs.writeFileSync(
      mutantFile,
      [
        '// Deliberate Negative Control Mutant for T-ENV-002',
        "test.skip('deliberate skipped test must fail CI', () => {});",
        "it.only('deliberate only test must fail CI', () => {});",
        "xit('deliberate xit must fail CI', () => {});",
        '// @Ignore',
        '// TODO: remove unfinished assertion',
        '',
      ].join('\n'),
      'utf-8'
    );

    const redRes = runGate(['--extra-file', mutantFile]);
    assert.notEqual(redRes.status, 0, 'Banned pattern gate MUST fail (non-zero exit) on mutant test file');
    assert.ok(redRes.stderr.includes('SKIP_MODIFIER'), 'Red proof must detect SKIP_MODIFIER');
    assert.ok(redRes.stderr.includes('ONLY_MODIFIER'), 'Red proof must detect ONLY_MODIFIER');
    assert.ok(redRes.stderr.includes('X_PREFIX_SKIP'), 'Red proof must detect X_PREFIX_SKIP');
    assert.ok(redRes.stderr.includes('AT_IGNORE'), 'Red proof must detect AT_IGNORE');
    assert.ok(redRes.stderr.includes('TODO_OR_FIXME_MARKER'), 'Red proof must detect TODO_OR_FIXME_MARKER');

    const redLog = [
      '=== T-ENV-002 RED PROOF: DELIBERATE BANNED TEST PATTERNS INJECTION ===',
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
