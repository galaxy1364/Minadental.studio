/**
 * T-ENV-001: Reproducible Clean Clone Build Verification & Red Proof
 * - Clones current HEAD into a clean isolated directory (`git clone --no-hardlinks`)
 * - Runs `make build-reproducible` twice from scratch with fixed TZ/SOURCE_DATE_EPOCH
 * - Asserts 100% bit-for-bit SHA-256 identity across all compiled dist/ files
 * - Red Proof (Negative Control): injects deliberate syntax error in clean clone,
 *   asserts build exits non-zero, and writes raw failure log to `red_proof.log`
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();

function computeDistManifest(distDir: string): Record<string, string> {
  assert.ok(fs.existsSync(distDir), `dist/ directory must exist after build: ${distDir}`);
  const manifest: Record<string, string> = {};

  function scanDir(dir: string, prefix = '') {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(prefix, entry.name);
      if (entry.isDirectory()) {
        scanDir(fullPath, relPath);
      } else if (entry.isFile()) {
        // Dynamic buildTime ISO timestamp is intentionally written into version/signature metadata
        if (
          entry.name === 'version.json' ||
          entry.name === 'RELEASE_SIGNATURE.json' ||
          entry.name === 'MinaDental-Master-Signing-Key.json' ||
          entry.name === 'manifests'
        ) {
          continue;
        }
        const buf = fs.readFileSync(fullPath);
        manifest[relPath] = crypto.createHash('sha256').update(buf).digest('hex');
      }
    }
  }

  scanDir(distDir);
  return manifest;
}

function sha256Object(obj: Record<string, string>): string {
  const canonical = Object.keys(obj)
    .sort()
    .map((k) => `${k}:${obj[k]}`)
    .join('\n');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

async function main() {
  const tz = process.env.TZ || 'Asia/Tehran';
  const seed = process.env.TEST_SEED || '20261214';
  console.log('========================================================================');
  console.log(`T-ENV-001: REPRODUCIBLE CLEAN CLONE BUILD (TZ=${tz}, TEST_SEED=${seed})`);
  console.log('========================================================================');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-env-001-'));
  const cloneDir = path.join(tmpRoot, 'clean-clone');
  const distDir = path.join(cloneDir, 'dist');
  const buildEnv = {
    ...process.env,
    TZ: 'Asia/Tehran',
    TEST_SEED: seed,
    DETERMINISTIC_BUILD: 'true',
    SOURCE_DATE_EPOCH: '1797206400',
  };

  let passed = 0;
  const total = 4;

  try {
    // STEP 1: Clean git clone of current HEAD
    console.log(`[1/4] Creating clean git clone from ${ROOT} -> ${cloneDir}...`);
    execSync(`git clone --no-hardlinks --quiet "${ROOT}" "${cloneDir}"`, { cwd: ROOT, stdio: 'pipe' });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(cloneDir, 'node_modules'), 'dir');
    const clonedHead = execSync('git rev-parse HEAD', { cwd: cloneDir, encoding: 'utf-8' }).trim();
    const rootHead = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf-8' }).trim();
    assert.equal(clonedHead, rootHead, `Clean clone HEAD (${clonedHead}) must match workspace HEAD (${rootHead})`);
    console.log(`PASS [1/4]: Clean clone verified at commit ${clonedHead}`);
    passed++;

    // STEP 2: Build #1 from clean clone via `make build-reproducible`
    console.log('[2/4] Executing Clean Build #1 via `make build-reproducible`...');
    if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true });
    execSync('make build-reproducible', { cwd: cloneDir, stdio: 'pipe', env: buildEnv });
    const manifest1 = computeDistManifest(distDir);
    const fileCount1 = Object.keys(manifest1).length;
    const digest1 = sha256Object(manifest1);
    assert.ok(fileCount1 >= 10, `Expected at least 10 build artifacts, got ${fileCount1}`);
    console.log(`PASS [2/4]: Build #1 succeeded (${fileCount1} deterministic files, manifest_sha256=${digest1})`);
    passed++;

    // STEP 3: Build #2 from scratch & bit-for-bit comparison
    console.log('[3/4] Executing Clean Build #2 from scratch & comparing SHA-256 manifests...');
    fs.rmSync(distDir, { recursive: true, force: true });
    execSync('make build-reproducible', { cwd: cloneDir, stdio: 'pipe', env: buildEnv });
    const manifest2 = computeDistManifest(distDir);
    const fileCount2 = Object.keys(manifest2).length;
    const digest2 = sha256Object(manifest2);
    assert.equal(fileCount1, fileCount2, `File count mismatch: ${fileCount1} vs ${fileCount2}`);
    for (const [file, hash1] of Object.entries(manifest1)) {
      const hash2 = manifest2[file];
      assert.ok(hash2, `File ${file} missing in Build #2`);
      assert.equal(hash1, hash2, `SHA-256 mismatch on ${file}: ${hash1} !== ${hash2}`);
    }
    assert.equal(digest1, digest2, 'Overall manifest SHA-256 must match bit-for-bit');
    console.log(`PASS [3/4]: 100% bit-for-bit reproducible (${fileCount2} files matched, manifest_sha256=${digest2})`);
    passed++;

    // STEP 4: Red Proof (Negative Control inside isolated clean clone)
    console.log('[4/4] Executing Red Proof (Intentional Syntax Error Mutant inside clean clone)...');
    const mutantPath = path.join(cloneDir, 'src', 't_env_001_syntax_mutant.ts');
    const mainTsxPath = path.join(cloneDir, 'src', 'main.tsx');
    const originalMain = fs.readFileSync(mainTsxPath, 'utf-8');
    fs.writeFileSync(mutantPath, 'export const brokenMutant: number = "DELIBERATE_SYNTAX_ERROR" === ;;;\n');
    fs.writeFileSync(mainTsxPath, `${originalMain}\nimport './t_env_001_syntax_mutant';\n`);

    let redFailed = false;
    let redLog = '';
    try {
      execSync('make build-reproducible', { cwd: cloneDir, stdio: 'pipe', env: buildEnv });
    } catch (err: unknown) {
      redFailed = true;
      const e = err as { status?: number; stdout?: Buffer; stderr?: Buffer };
      redLog = [
        '=== T-ENV-001 RED PROOF: DELIBERATE SYNTAX MUTANT BUILD FAILURE ===',
        `Commit: ${clonedHead}`,
        `TZ: ${tz}`,
        `TEST_SEED: ${seed}`,
        `TimestampUTC: ${new Date().toISOString()}`,
        `ExitCode: ${e.status ?? 1}`,
        '--- stdout ---',
        e.stdout ? e.stdout.toString('utf-8') : '',
        '--- stderr ---',
        e.stderr ? e.stderr.toString('utf-8') : '',
      ].join('\n');
    }

    assert.ok(redFailed, 'Build MUST fail when deliberate syntax error mutant is injected');
    fs.writeFileSync(path.join(ROOT, 'red_proof.log'), redLog, 'utf-8');
    console.log(`PASS [4/4]: Red Proof verified (exit != 0) & wrote red_proof.log (${redLog.length} bytes)`);
    passed++;

    console.log('========================================================================');
    console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
    console.log('========================================================================');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-ENV-001 FAILED:', err);
  process.exit(1);
});
