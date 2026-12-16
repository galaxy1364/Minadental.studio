/**
 * T-ENV-010: Verify TZ=Asia/Tehran & Fixed TEST_SEED + Wrong-TZ/Missing-Seed Red Proof
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const GATE_SCRIPT = path.join(ROOT, 'scripts', 'phase0', 'check-tz-and-seed.ts');

function runGateWithEnv(envOverrides: NodeJS.ProcessEnv): { status: number; stdout: string; stderr: string } {
  try {
    const out = execFileSync('npx', ['tsx', GATE_SCRIPT], {
      cwd: ROOT,
      env: envOverrides,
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
  console.log(`T-ENV-010: TIMEZONE (Asia/Tehran) & FIXED SEED GATE (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  // 1. Valid TZ=Asia/Tehran and TEST_SEED must exit 0
  const validEnv: NodeJS.ProcessEnv = {
    ...process.env,
    TZ: 'Asia/Tehran',
    TEST_SEED: process.env.TEST_SEED || '20261214',
  };
  const cleanRes = runGateWithEnv(validEnv);
  assert.equal(cleanRes.status, 0, `Valid TZ/Seed must exit 0: ${cleanRes.stderr}`);
  assert.ok(cleanRes.stdout.includes('resolvedTZ=Asia/Tehran'), 'Resolved TZ must be Asia/Tehran');
  console.log(`PASS [1/3]: ${cleanRes.stdout.trim().replace(/\n/g, ' | ')}`);
  passed++;

  // 2. Verify Makefile & tools/run_test.sh enforce TZ=Asia/Tehran and TEST_SEED
  const makefile = fs.readFileSync(path.join(ROOT, 'Makefile'), 'utf-8');
  const runTestSh = fs.readFileSync(path.join(ROOT, 'tools', 'run_test.sh'), 'utf-8');
  assert.ok(makefile.includes('Asia/Tehran') && makefile.includes('TEST_SEED'), 'Makefile must export TZ and TEST_SEED');
  assert.ok(runTestSh.includes('Asia/Tehran') && runTestSh.includes('TEST_SEED'), 'tools/run_test.sh must export TZ and TEST_SEED');
  console.log('PASS [2/3]: Makefile and tools/run_test.sh both pin TZ=Asia/Tehran and TEST_SEED.');
  passed++;

  // 3. Red Proof: run with TZ=UTC and unset TEST_SEED -> must fail with exit 1
  const badEnv: NodeJS.ProcessEnv = { ...process.env, TZ: 'UTC' };
  delete badEnv.TEST_SEED;
  const redRes = runGateWithEnv(badEnv);
  assert.notEqual(redRes.status, 0, 'Gate MUST fail when TZ != Asia/Tehran or TEST_SEED is unset');
  assert.ok(redRes.stderr.includes('TZ_VIOLATION'), 'Expected TZ_VIOLATION in stderr');
  assert.ok(redRes.stderr.includes('SEED_VIOLATION'), 'Expected SEED_VIOLATION in stderr');

  const redLog = [
    '=== T-ENV-010 RED PROOF: WRONG TIMEZONE (TZ=UTC) & MISSING TEST_SEED ===',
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

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
