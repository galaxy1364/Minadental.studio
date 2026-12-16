/**
 * T-ENV-004: Verify Coverage/Mutation Threshold Ratchet + Deliberate Threshold-Drop Red Proof
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const GATE_SCRIPT = path.join(ROOT, 'scripts', 'phase0', 'check-threshold-ratchet.ts');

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
  console.log(`T-ENV-004: COVERAGE & MUTATION THRESHOLD RATCHET (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  // 1. Locked thresholds.json passes
  const cleanRes = runGate([]);
  assert.equal(cleanRes.status, 0, `Threshold ratchet must exit 0 on locked thresholds.json: ${cleanRes.stderr}`);
  console.log(`PASS [1/3]: ${cleanRes.stdout.trim().replace(/\n/g, ' | ')}`);
  passed++;

  // 2. Verify CI workflow and CODEOWNERS protect thresholds.json
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release-platforms.yml'), 'utf-8');
  const codeowners = fs.readFileSync(path.join(ROOT, '.github', 'CODEOWNERS'), 'utf-8');
  assert.ok(wf.includes('check-threshold-ratchet.ts'), 'CI workflow must invoke check-threshold-ratchet.ts');
  assert.ok(codeowners.includes('/thresholds.json'), '.github/CODEOWNERS must protect /thresholds.json');
  console.log('PASS [2/3]: CI workflow & CODEOWNERS lock thresholds.json.');
  passed++;

  // 3. Red Proof: create temp thresholds.json with lowered mutation/coverage and missing ADR
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-env-004-'));
  const mutantThresholds = path.join(tmpDir, 'lowered-thresholds.json');
  try {
    const original = JSON.parse(fs.readFileSync(path.join(ROOT, 'thresholds.json'), 'utf-8')) as Record<string, unknown>;
    const lowered = {
      ...original,
      domainLineCoverageMin: 70,
      mutationScoreMin: 75,
      retriesMax: 2,
      adrPath: 'docs/adr/NON_EXISTENT_ADR.md',
    };
    fs.writeFileSync(mutantThresholds, JSON.stringify(lowered, null, 2), 'utf-8');

    const redRes = runGate(['--file', mutantThresholds]);
    assert.notEqual(redRes.status, 0, 'Threshold ratchet MUST fail when thresholds are lowered or ADR is missing');
    assert.ok(redRes.stderr.includes('THRESHOLD_VIOLATION'), 'Expected THRESHOLD_VIOLATION in stderr');
    assert.ok(redRes.stderr.includes('ADR_VIOLATION'), 'Expected ADR_VIOLATION in stderr');

    const redLog = [
      '=== T-ENV-004 RED PROOF: DELIBERATE THRESHOLD LOWERING WITHOUT ADR ===',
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
