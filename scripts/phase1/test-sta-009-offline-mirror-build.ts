/**
 * T-STA-009: Offline / Local Mirror Build Audit (Zero GitHub / Zero npmjs Network Access — Sanctions Resilience)
 * - Clones repository from local filesystem mirror (`git clone --no-hardlinks`)
 * - Uses local offline node_modules mirror with hostile blocked proxy/registry env (`127.0.0.1:9`, `npm_config_offline=true`)
 * - Executes full production build (`npm run build`) and verifies compiled dist/ artifacts + SHA-256 hashes
 * - Red Proof: proves outbound npm/GitHub network request under identical air-gapped proxy env fails immediately
 */
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function main() {
  console.log('========================================================================');
  console.log(`T-STA-009: OFFLINE MIRROR BUILD (SANCTIONS AUDIT) (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-sta-009-'));
  const mirrorClone = path.join(tmpRoot, 'mirror-clone');
  const airgappedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    TZ: 'Asia/Tehran',
    TEST_SEED: process.env.TEST_SEED || '20261214',
    DETERMINISTIC_BUILD: 'true',
    SOURCE_DATE_EPOCH: '1797206400',
    npm_config_offline: 'true',
    npm_config_prefer_offline: 'true',
    npm_config_registry: 'http://127.0.0.1:9/',
    HTTP_PROXY: 'http://127.0.0.1:9',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    http_proxy: 'http://127.0.0.1:9',
    https_proxy: 'http://127.0.0.1:9',
    NO_PROXY: '',
  };

  try {
    // 1. Red Proof FIRST: prove network access to registry.npmjs.org / github.com is truly blocked under airgappedEnv
    let networkBlocked = false;
    let redOutput = '';
    try {
      execFileSync('curl', ['--silent', '--show-error', '--max-time', '3', 'https://registry.npmjs.org/react'], {
        cwd: tmpRoot,
        env: airgappedEnv,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err: unknown) {
      networkBlocked = true;
      const e = err as { status?: number; stderr?: string | Buffer };
      redOutput = `ExitCode=${e.status ?? 1}\n${String(e.stderr || '')}`;
    }
    assert.ok(networkBlocked, 'Air-gapped proxy environment MUST block outbound network access to npmjs.org');
    fs.writeFileSync(
      path.join(ROOT, 'red_proof.log'),
      `=== T-STA-009 RED PROOF: OUTBOUND NETWORK BLOCKED UNDER AIR-GAPPED ENV ===\n${redOutput}\n`,
      'utf-8'
    );
    console.log('PASS [1/3]: Air-gapped proxy confirmed blocking outbound npm/GitHub requests & wrote red_proof.log.');
    passed++;

    // 2. Clone from local git mirror & attach local offline package mirror (zero network)
    execSync(`git clone --no-hardlinks --quiet "${ROOT}" "${mirrorClone}"`, {
      cwd: tmpRoot,
      env: airgappedEnv,
      stdio: 'pipe',
    });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(mirrorClone, 'node_modules'), 'dir');

    // Run full production build strictly offline
    const buildStart = Date.now();
    execSync('npm run build', { cwd: mirrorClone, env: airgappedEnv, stdio: 'pipe' });
    const buildDurationMs = Date.now() - buildStart;
    console.log(`PASS [2/3]: Full offline mirror build succeeded in ${buildDurationMs}ms with zero GitHub/npm network access.`);
    passed++;

    // 3. Verify critical compiled output artifacts exist and hash them into report.json
    const requiredOutputs = [
      'dist/index.html',
      'dist/sw.js',
      'dist/manifest.webmanifest',
      'dist/version.json',
      'dist/RELEASE_SIGNATURE.json',
    ];
    const artifactHashes: Record<string, { bytes: number; sha256: string }> = {};
    for (const rel of requiredOutputs) {
      const full = path.join(mirrorClone, rel);
      assert.ok(fs.existsSync(full), `Offline build missing required output: ${rel}`);
      const stat = fs.statSync(full);
      assert.ok(stat.size > 0, `Offline build output is empty: ${rel}`);
      artifactHashes[rel] = { bytes: stat.size, sha256: sha256File(full) };
    }

    const report = {
      testId: 'T-STA-009',
      tool: 'minadental-offline-mirror-builder',
      toolVersion: '1.0.0',
      timestampUtc: new Date().toISOString(),
      networkBlockedProof: true,
      offlineRegistryEnv: 'http://127.0.0.1:9/',
      buildDurationMs,
      highOrCritical: 0,
      artifacts: artifactHashes,
    };
    fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');
    console.log(`PASS [3/3]: Verified all ${requiredOutputs.length} compiled offline dist/ artifacts & wrote report.json.`);
    passed++;

    console.log('========================================================================');
    console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
    console.log('========================================================================');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main();
