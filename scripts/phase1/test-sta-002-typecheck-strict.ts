/**
 * T-STA-002: Strict TypeScript Typecheck Verification (`tsc --noEmit --strict`)
 * Produces report.json and genuine Red Proof (red_proof.log).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();

function main() {
  console.log('========================================================================');
  console.log(`T-STA-002: STRICT TYPESCRIPT TYPECHECK (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  const tscBin = path.join(ROOT, 'node_modules', '.bin', 'tsc');
  const tscVersion = execFileSync(tscBin, ['--version'], { cwd: ROOT, encoding: 'utf-8' }).trim();

  // 1. Assert tsconfig.json enables strict: true
  const tsconfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'tsconfig.json'), 'utf-8')) as {
    compilerOptions?: { strict?: boolean };
  };
  assert.equal(tsconfig.compilerOptions?.strict, true, 'tsconfig.json compilerOptions.strict must be true');
  console.log('PASS [1/3]: tsconfig.json enforces compilerOptions.strict = true.');
  passed++;

  // 2. Run tsc --noEmit --strict across workspace
  const out = execFileSync(tscBin, ['--noEmit', '--strict'], {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.equal(out.trim().length, 0, `Expected 0 diagnostics from tsc --strict, got: ${out}`);
  console.log(`PASS [2/3]: ${tscVersion} --noEmit --strict exited 0 with 0 errors.`);
  passed++;

  // 3. Red Proof: compile deliberate strict-mode violation (implicit any + null to number) -> MUST fail
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-sta-002-'));
  const mutantTs = path.join(tmpDir, 'strict_mutant.ts');
  let redFailed = false;
  let redOutput = '';
  try {
    fs.writeFileSync(
      mutantTs,
      'export function badStrict(x) {\n  const n: number = null;\n  return x + n;\n}\n',
      'utf-8'
    );
    try {
      execFileSync(tscBin, ['--noEmit', '--strict', '--ignoreConfig', mutantTs], {
        cwd: tmpDir,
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
  assert.ok(redFailed && /TS7006|TS2322/.test(redOutput), 'tsc --strict MUST fail with TS7006/TS2322 on mutant');
  fs.writeFileSync(
    path.join(ROOT, 'red_proof.log'),
    `=== T-STA-002 RED PROOF: STRICT TYPECHECK FAILURE ON MUTANT ===\n${redOutput}\n`,
    'utf-8'
  );
  console.log('PASS [3/3]: Red Proof confirmed (TS7006/TS2322 caught) & wrote red_proof.log.');
  passed++;

  const report = {
    testId: 'T-STA-002',
    tool: 'typescript',
    toolVersion: tscVersion,
    strictMode: true,
    timestampUtc: new Date().toISOString(),
    errors: 0,
    highOrCritical: 0,
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');
  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
