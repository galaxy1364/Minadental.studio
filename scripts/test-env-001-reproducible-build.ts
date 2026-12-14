/**
 * T-ENV-001: Reproducible Clean Build Verification & Red Proof
 * - Two consecutive clean builds must produce identical bundle hashes
 * - Red Proof: intentional syntax error must cause build failure
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

function computeDistManifest(): Record<string, string> {
  assert.ok(fs.existsSync(DIST), 'dist/ directory must exist after build');
  const manifest: Record<string, string> = {};

  function scanDir(dir: string, prefix = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(prefix, entry.name);
      if (entry.isDirectory()) {
        scanDir(fullPath, relPath);
      } else if (entry.isFile()) {
        // Exclude version.json or any dynamically timestamped release signature if any
        if (entry.name === 'version.json' || entry.name === 'RELEASE_SIGNATURE.json') continue;
        const buf = fs.readFileSync(fullPath);
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        manifest[relPath] = hash;
      }
    }
  }

  scanDir(DIST);
  return manifest;
}

function cleanDist() {
  if (fs.existsSync(DIST)) {
    fs.rmSync(DIST, { recursive: true, force: true });
  }
}

async function main() {
  console.log('========================================================================');
  console.log('🔍 RUNNING T-ENV-001: REPRODUCIBLE CLEAN BUILD VERIFICATION');
  console.log('========================================================================');

  // STEP 1: First Clean Build
  console.log('[1/4] Executing Clean Build #1...');
  cleanDist();
  const buildEnv = { ...process.env, DETERMINISTIC_BUILD: 'true', SOURCE_DATE_EPOCH: '1797206400' };
  execSync('npm run build', { cwd: ROOT, stdio: 'inherit', env: buildEnv });
  const manifest1 = computeDistManifest();
  const fileCount1 = Object.keys(manifest1).length;
  console.log(`✓ Build #1 succeeded: ${fileCount1} distribution files generated.`);

  // STEP 2: Second Clean Build
  console.log('[2/4] Executing Clean Build #2 from scratch...');
  cleanDist();
  execSync('npm run build', { cwd: ROOT, stdio: 'inherit', env: buildEnv });
  const manifest2 = computeDistManifest();
  const fileCount2 = Object.keys(manifest2).length;
  console.log(`✓ Build #2 succeeded: ${fileCount2} distribution files generated.`);

  // STEP 3: Bit-for-Bit Identity Check
  console.log('[3/4] Comparing SHA-256 hash manifest of Build #1 vs Build #2...');
  assert.equal(fileCount1, fileCount2, `File count mismatch: ${fileCount1} vs ${fileCount2}`);
  for (const [file, hash1] of Object.entries(manifest1)) {
    const hash2 = manifest2[file];
    assert.ok(hash2, `File ${file} missing in Build #2`);
    assert.equal(hash1, hash2, `Hash mismatch on ${file}: ${hash1} !== ${hash2}`);
  }
  console.log(`✓ 100% REPRODUCIBLE: All ${fileCount1} bundle files matched bit-for-bit!`);

  // STEP 4: Red Proof (Negative Control)
  console.log('[4/4] Executing Red Proof (Intentional Syntax Error Injection)...');
  const mainTsxPath = path.join(ROOT, 'src/main.tsx');
  const originalMainTsx = fs.readFileSync(mainTsxPath, 'utf-8');
  const brokenFilePath = path.join(ROOT, 'src/broken_test_syntax_mutant.ts');
  fs.writeFileSync(brokenFilePath, 'export const broken: number = "THIS_IS_A_DELIBERATE_SYNTAX_ERROR_MUTANT" === ;;;');
  fs.writeFileSync(mainTsxPath, `${originalMainTsx}\nimport './broken_test_syntax_mutant';\n`);
  
  let redProofOutput = '';
  let redProofFailedAsExpected = false;
  try {
    execSync('npm run build', { cwd: ROOT, stdio: 'pipe' });
  } catch (err: unknown) {
    redProofFailedAsExpected = true;
    const procErr = err as { stdout?: Buffer; stderr?: Buffer; status?: number };
    redProofOutput = [
      '=== DELIBERATE MUTANT BUILD FAILURE (RED PROOF) ===',
      `Timestamp: ${new Date().toISOString()}`,
      `Exit Code: ${procErr.status ?? 1}`,
      '--- stdout ---',
      procErr.stdout ? procErr.stdout.toString() : '',
      '--- stderr ---',
      procErr.stderr ? procErr.stderr.toString() : '',
    ].join('\n');
  } finally {
    if (fs.existsSync(brokenFilePath)) {
      fs.unlinkSync(brokenFilePath);
    }
    fs.writeFileSync(mainTsxPath, originalMainTsx);
    // Rebuild clean to leave dist/ intact
    execSync('npm run build', { cwd: ROOT, stdio: 'pipe', env: buildEnv });
  }

  assert.ok(redProofFailedAsExpected, 'Build MUST fail when intentional syntax error is injected!');
  console.log('✓ RED PROOF VERIFIED: Build failed as expected on mutant code.');

  // Save red_proof.log locally and write to evidence if directory exists
  const redProofPath = path.join(ROOT, 'red_proof.log');
  fs.writeFileSync(redProofPath, redProofOutput);
  console.log(`✓ Saved red_proof.log (${redProofOutput.length} bytes).`);

  console.log('========================================================================');
  console.log('✅ T-ENV-001 PASSED: Reproducible build verified & Red Proof captured.');
  console.log('========================================================================');
}

main().catch((err) => {
  console.error('❌ T-ENV-001 FAILED:', err);
  process.exit(1);
});
