import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkLockfileIntegrity } from './check-lockfile-integrity.mjs';
import { verifyReleaseVersion } from './check-release-version-guard.mjs';

const releaseWorkflowPath = path.resolve('.github/workflows/release-platforms.yml');
const c2aWorkflowPath = path.resolve('.github/workflows/qa-017b-c07-c2a-mounted.yml');
const releaseYaml = fs.readFileSync(releaseWorkflowPath, 'utf8');
const c2aYaml = fs.readFileSync(c2aWorkflowPath, 'utf8');

function extractJob(text, name) {
  const start = text.indexOf(`\n  ${name}:\n`);
  assert.ok(start !== -1, `Missing job: ${name}`);
  const bodyStart = start + `\n  ${name}:\n`.length;
  const rest = text.slice(bodyStart);
  const next = rest.search(/\n  [a-zA-Z0-9_-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

// Parse steps within a job body; strip shell comment lines from `run:` blocks so commented-out commands never count as proof.
function parseJobSteps(jobText) {
  const stepsIdx = jobText.search(/^    steps:\s*$/m);
  assert.ok(stepsIdx !== -1, 'Job is missing steps:');
  const lines = jobText.slice(stepsIdx).split(/\r?\n/).slice(1);
  const steps = [];
  let current = null;
  let inRunBlock = false;
  let runIndent = 0;

  for (const raw of lines) {
    if (/^      -\s+/.test(raw)) {
      if (current) steps.push(current);
      current = { name: '', disabled: false, continueOnError: false, runLines: [] };
      inRunBlock = false;
      const inline = raw.replace(/^      -\s+/, '');
      const nm = inline.match(/^name:\s*(.+)$/);
      if (nm) current.name = nm[1].trim().replace(/^['"]|['"]$/g, '');
      continue;
    }
    if (!current) continue;
    if (inRunBlock) {
      const indent = raw.match(/^ */)?.[0].length ?? 0;
      if (raw.trim() === '' || indent >= runIndent) {
        const trimmed = raw.trim();
        if (trimmed && !trimmed.startsWith('#')) current.runLines.push(trimmed);
        continue;
      }
      inRunBlock = false;
    }
    const nm = raw.match(/^        name:\s*(.+)$/);
    if (nm) {
      current.name = nm[1].trim().replace(/^['"]|['"]$/g, '');
      continue;
    }
    if (/^        if:\s*(?:false|\$\{\{\s*false\s*\}\})\s*$/i.test(raw)) {
      current.disabled = true;
      continue;
    }
    if (/^        continue-on-error:\s*true\s*$/i.test(raw)) {
      current.continueOnError = true;
      continue;
    }
    const runMatch = raw.match(/^        run:\s*(.*)$/);
    if (runMatch) {
      const val = runMatch[1].trim();
      if (val === '|' || val === '>-' || val === '>') {
        inRunBlock = true;
        runIndent = 10;
      } else if (val && !val.startsWith('#')) {
        current.runLines.push(val);
      }
    }
  }
  if (current) steps.push(current);
  return steps;
}

function findEnabledStep(steps, nameFragment, label) {
  const step = steps.find((s) => s.name.includes(nameFragment));
  assert.ok(step, `Missing step: ${label}`);
  assert.equal(step.disabled, false, `Step disabled (if: false): ${label}`);
  assert.equal(step.continueOnError, false, `Step allows continue-on-error: ${label}`);
  return step;
}

function assertActiveCommand(step, pattern, label) {
  const joined = step.runLines.join('\n');
  assert.ok(pattern.test(joined), `Missing active executable command for ${label}`);
}

const INTEGRITY_DIFF_RE =
  /git diff --exit-code HEAD -- src server\.ts scripts package\.json package-lock\.json index\.html vite\.config\.ts tsconfig\.json firestore\.rules \.github\/workflows/;

export function validateReleaseWorkflow(text) {
  const ciAudit = extractJob(text, 'ci-audit');
  const buildJob = extractJob(text, 'build-sign-and-verify');
  const publishJob = extractJob(text, 'publish-production');

  assert.equal(/continue-on-error:\s*true/.test(text), false, 'No continue-on-error: true allowed');
  assert.equal(/npm install --no-audit --no-fund/.test(text), false, 'Silent npm install fallback must not exist');
  assert.equal(
    /rm -f\s*\\?\s*src\/components\/ClinicAccessBoundary\.tsx/.test(text),
    false,
    'Runner-only source deletion must be removed'
  );

  // ci-audit: lockfile check, npm ci, expected sha256, pipefail, and release gate test invocation
  const ciSteps = parseJobSteps(ciAudit);
  const ciInstall = findEnabledStep(ciSteps, 'Verify lockfile & install deterministically', 'ci-audit install');
  assertActiveCommand(ciInstall, /set -euo pipefail/, 'ci-audit install pipefail');
  assertActiveCommand(ciInstall, /node scripts\/phase0\/check-lockfile-integrity\.mjs(?!\s+--expected-sha256)/, 'ci-audit pre-install lockfile check');
  assertActiveCommand(ciInstall, /npm ci --no-audit --no-fund/, 'ci-audit npm ci');
  assertActiveCommand(ciInstall, /node scripts\/phase0\/check-lockfile-integrity\.mjs --expected-sha256/, 'ci-audit post-install expected lockfile hash');

  const ciGates = findEnabledStep(ciSteps, 'Phase 0 Anti-Cheat Gates', 'ci-audit phase0 gates');
  assertActiveCommand(ciGates, /set -euo pipefail/, 'ci-audit gates pipefail');
  assertActiveCommand(ciGates, /^node scripts\/phase0\/test-release-workflow-gates\.mjs(?:\s|\||$)/m, 'ci-audit release gate invocation');

  // build-sign-and-verify: deps, install, independent pre-build & post-build integrity commands
  assert.ok(buildJob.includes('needs: [ci-audit, c2a-gate]'), 'build job must depend on ci-audit and c2a-gate');
  const buildSteps = parseJobSteps(buildJob);
  const buildInstall = findEnabledStep(buildSteps, 'Verify lockfile & install deterministically', 'build install');
  assertActiveCommand(buildInstall, /npm ci --no-audit --no-fund/, 'build npm ci');
  assertActiveCommand(buildInstall, /node scripts\/phase0\/check-lockfile-integrity\.mjs --expected-sha256/, 'build post-install expected lockfile hash');

  const preBuild = findEnabledStep(buildSteps, 'Verify source integrity before build', 'pre-build integrity');
  assertActiveCommand(preBuild, /test "\$\(git rev-parse HEAD\)" = "\$\{GITHUB_SHA\}"/, 'pre-build HEAD check');
  assertActiveCommand(preBuild, INTEGRITY_DIFF_RE, 'pre-build git diff');

  const postBuild = findEnabledStep(buildSteps, 'Verify source integrity after build', 'post-build integrity');
  assertActiveCommand(postBuild, /test "\$\(git rev-parse HEAD\)" = "\$\{GITHUB_SHA\}"/, 'post-build HEAD check');
  assertActiveCommand(postBuild, INTEGRITY_DIFF_RE, 'post-build git diff');

  findEnabledStep(buildSteps, 'Upload verified compiled PWA candidate (dist/)', 'candidate dist upload');

  // publish-production: env, needs, concurrency, main-only, fail-closed version guard
  assert.ok(publishJob.includes('environment: production'), 'publish-production must require environment: production');
  assert.ok(publishJob.includes('needs: [ci-audit, c2a-gate, build-sign-and-verify]'), 'publish job must depend on all upstream jobs');
  assert.ok(publishJob.includes("group: 'minadental-production-publish'"), 'publish-production must serialize across refs');
  assert.equal(publishJob.includes('audit/md-audit-001'), false, 'audit branch must never be allowed to publish');
  assert.ok(publishJob.includes("github.ref == 'refs/heads/main'"), 'publish job must restrict publication to main');
  assert.equal(publishJob.includes("startsWith(github.ref, 'refs/tags/v')"), false, 'V1 pilot must not publish from tags');
  assert.equal(publishJob.includes('LIVE_CODE=0'), false, 'fail-open LIVE_CODE=0 must not exist');
  const pubSteps = parseJobSteps(publishJob);
  const pubGuard = findEnabledStep(pubSteps, 'verify fail-closed against live + gh-pages', 'publish version guard');
  assertActiveCommand(pubGuard, /node scripts\/phase0\/check-release-version-guard\.mjs/, 'publish version guard execution');
}

export function validateC2aWorkflow(text) {
  const mounted = extractJob(text, 'mounted');
  assert.equal(/continue-on-error:\s*true/.test(text), false, 'C2A must not use continue-on-error: true');
  assert.equal(/npm install\b/.test(text), false, 'C2A must not use npm install');
  assert.equal(/package-lock=false/.test(text), false, 'C2A must not bypass package-lock.json');

  // Browser matrix must contain both chromium and webkit
  assert.ok(/browser:\s*\[[^\]]*\bchromium\b[^\]]*\]/.test(mounted), 'C2A matrix missing chromium');
  assert.ok(/browser:\s*\[[^\]]*\bwebkit\b[^\]]*\]/.test(mounted), 'C2A matrix missing webkit');

  const steps = parseJobSteps(mounted);
  const installStep = findEnabledStep(steps, 'Verify lockfile & install deterministically', 'C2A install');
  assertActiveCommand(installStep, /set -euo pipefail/, 'C2A install pipefail');
  assertActiveCommand(installStep, /node scripts\/phase0\/check-lockfile-integrity\.mjs(?!\s+--expected-sha256)/, 'C2A pre-install lockfile check');
  assertActiveCommand(installStep, /npm ci --no-audit --no-fund/, 'C2A npm ci');
  assertActiveCommand(installStep, /node scripts\/phase0\/check-lockfile-integrity\.mjs --expected-sha256/, 'C2A post-install expected lockfile hash');
  assertActiveCommand(installStep, /npx --no-install playwright --version/, 'C2A locked playwright check');

  const browserStep = findEnabledStep(steps, 'Install browser', 'C2A browser install');
  assertActiveCommand(browserStep, /npx --no-install playwright install --with-deps \$\{\{ matrix\.browser \}\}/, 'C2A matrix browser install');

  const runStep = findEnabledStep(steps, 'Execute mounted provider behavior tests', 'C2A mounted test execution');
  assertActiveCommand(runStep, /^node --test scripts\/dossier-mounted-provider\.test\.mjs$/m, 'C2A mounted test execution');
}

// 0. Validate both real production workflow files
validateReleaseWorkflow(releaseYaml);
validateC2aWorkflow(c2aYaml);

// 1. MD-REL-003-A: T01..T06 against actual checkLockfileIntegrity() in isolated git repo
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'md-rel-008-'));
try {
  const git = (...args) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  const pkgJson = JSON.stringify({ name: 't', version: '1.0.0', dependencies: { a: '1.0.0' } });
  const lockJson = JSON.stringify({ name: 't', lockfileVersion: 3, packages: { '': { dependencies: { a: '1.0.0' } } } });
  fs.writeFileSync(path.join(tmp, 'package.json'), pkgJson);
  git('add', 'package.json');
  git('commit', '-m', 'no lock');

  assert.throws(() => checkLockfileIntegrity(tmp)); // T01 missing
  fs.writeFileSync(path.join(tmp, 'package-lock.json'), lockJson);
  assert.throws(() => checkLockfileIntegrity(tmp)); // T02 untracked
  git('add', 'package-lock.json');
  git('commit', '-m', 'add lock');
  const clean = checkLockfileIntegrity(tmp); // T05 clean
  assert.ok(clean.sha256.length === 64);
  fs.writeFileSync(path.join(tmp, 'package-lock.json'), lockJson + '\n');
  assert.throws(() => checkLockfileIntegrity(tmp)); // T03 modified
  git('checkout', '--', 'package-lock.json');
  assert.throws(() => checkLockfileIntegrity(tmp, '0'.repeat(64)), /LOCKFILE_SHA256_CHANGED/); // T06 sha mismatch
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 't', version: '1.0.0', dependencies: { a: '2.0.0' } }));
  git('add', 'package.json');
  git('commit', '-m', 'mismatch');
  assert.throws(() => checkLockfileIntegrity(tmp), /LOCKFILE_MISMATCH/); // T04 mismatch
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 2. MD-REL-004-A: T07..T16 against actual verifyReleaseVersion()
const mockFetch = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, text: async () => body });
const goodBranch = JSON.stringify({ versionCode: 10700 });
const goodPages = JSON.stringify({ versionCode: 10700 });

await assert.rejects(
  verifyReleaseVersion({
    candidateJsonText: JSON.stringify({ versionCode: 10701 }),
    branchJsonText: goodBranch,
    pagesUrl: 'https://example.invalid/version.json',
    timeoutMs: 30,
    fetchImpl: (_url, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('ABORTED_ON_TIMEOUT')), { once: true })),
  }),
  /PAGES_FETCH_FAILED:ABORTED_ON_TIMEOUT/
);
await assert.rejects(verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: 10701 }), branchJsonText: goodBranch, pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(503, 'err') }), /PAGES_HTTP_503/);
await assert.rejects(verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: 10701 }), branchJsonText: goodBranch, pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(200, '{bad') }), /INVALID_LIVE_JSON/);
await assert.rejects(verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: 10701 }), branchJsonText: goodBranch, pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(200, '{}') }), /INVALID_LIVE_VERSION/);
for (const bad of [0, -1, 10700.5, '10700']) {
  await assert.rejects(verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: 10701 }), branchJsonText: goodBranch, pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(200, JSON.stringify({ versionCode: bad })) }), /INVALID_LIVE_VERSION/);
}
for (const stale of [10699, 10700]) {
  await assert.rejects(verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: stale }), branchJsonText: goodBranch, pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(200, goodPages) }), /STALE_RELEASE_CANDIDATE/);
}
await assert.rejects(verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: 10702 }), branchJsonText: JSON.stringify({ versionCode: 10701 }), pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(200, JSON.stringify({ versionCode: 10700 })) }), /INCONSISTENT_PRODUCTION_METADATA/);
assert.deepEqual(
  await verifyReleaseVersion({ candidateJsonText: JSON.stringify({ versionCode: 10701 }), branchJsonText: goodBranch, pagesUrl: 'https://example.invalid/v', fetchImpl: mockFetch(200, goodPages) }),
  { candidateCode: 10701, liveCode: 10700, pagesCode: 10700 }
);

// 3. Prior 5 negative controls
assert.throws(() => validateReleaseWorkflow(releaseYaml.replace('needs: [ci-audit, c2a-gate]', 'needs: [ci-audit]')), /c2a-gate/);
assert.throws(() => validateReleaseWorkflow(releaseYaml.replaceAll("github.ref == 'refs/heads/main'", "github.ref == 'refs/heads/audit/md-audit-001'")), /audit branch|main/);
assert.throws(() => validateReleaseWorkflow(releaseYaml.replace('Verify source integrity before build', 'Skipped integrity check')), /pre-build integrity/);
assert.throws(() => validateReleaseWorkflow(releaseYaml.replace('environment: production', 'environment: none')), /environment: production/);
assert.throws(() => validateReleaseWorkflow(releaseYaml.replaceAll('package-lock.json index.html', 'index.html')), /git diff/);

// 4. MD-REL-008-A permanent negative regression tests (REL008-N01..N10)
const postMarker = 'Verify source integrity after build';
const preMarker = 'Verify source integrity before build';
const diffLine = 'git diff --exit-code HEAD -- src server.ts scripts package.json package-lock.json index.html vite.config.ts tsconfig.json firestore.rules .github/workflows';

// REL008-N01: missing C2A npm ci
assert.throws(() => validateC2aWorkflow(c2aYaml.replace('npm ci --no-audit --no-fund', 'echo skipped')), /C2A npm ci/);
// REL008-N02: missing release gate invocation in ci-audit
assert.throws(() => validateReleaseWorkflow(releaseYaml.replace('node scripts/phase0/test-release-workflow-gates.mjs | tee ci-evidence/release-workflow-gates.log', 'echo skipped')), /release gate invocation/);
// REL008-N03: missing post-build git diff (step name preserved!)
{
  const idx = releaseYaml.indexOf(postMarker);
  const mutated = releaseYaml.slice(0, idx) + releaseYaml.slice(idx).replace(diffLine, 'echo skipped-post-diff');
  assert.throws(() => validateReleaseWorkflow(mutated), /post-build git diff/);
}
// REL008-N04: missing pre-build git diff (step name preserved!)
{
  const idx = releaseYaml.indexOf(preMarker);
  const mutated = releaseYaml.slice(0, idx) + releaseYaml.slice(idx).replace(diffLine, 'echo skipped-pre-diff');
  assert.throws(() => validateReleaseWorkflow(mutated), /pre-build git diff/);
}
// REL008-N05: commented-out mandatory command
{
  const idx = releaseYaml.indexOf(postMarker);
  const mutated = releaseYaml.slice(0, idx) + releaseYaml.slice(idx).replace(diffLine, '# ' + diffLine);
  assert.throws(() => validateReleaseWorkflow(mutated), /post-build git diff/);
}
// REL008-N06: missing expected lockfile hash check in C2A
assert.throws(() => validateC2aWorkflow(c2aYaml.replace('node scripts/phase0/check-lockfile-integrity.mjs --expected-sha256 "${PRE_LOCK_SHA}"', 'echo skipped')), /post-install expected lockfile hash/);
// REL008-N07: disabled mandatory step (if: false)
assert.throws(() => validateReleaseWorkflow(releaseYaml.replace('- name: Verify source integrity after build (MD-REL-001, MD-REL-003-A)', '- name: Verify source integrity after build (MD-REL-001, MD-REL-003-A)\n        if: false')), /Step disabled.*post-build integrity/);
// REL008-N08: incorrect job placement (release gate test removed from ci-audit and placed in build job)
{
  const moved = releaseYaml
    .replace('node scripts/phase0/test-release-workflow-gates.mjs | tee ci-evidence/release-workflow-gates.log\n', '')
    .replace('- name: TypeScript strict typecheck\n        run: npm run lint', '- name: TypeScript strict typecheck\n        run: |\n          node scripts/phase0/test-release-workflow-gates.mjs\n          npm run lint');
  assert.throws(() => validateReleaseWorkflow(moved), /ci-audit release gate invocation/);
}
// REL008-N09: missing browser matrix member
assert.throws(() => validateC2aWorkflow(c2aYaml.replace('browser: [chromium, webkit]', 'browser: [chromium]')), /missing webkit/);
// REL008-N10: missing actual mounted test execution
assert.throws(() => validateC2aWorkflow(c2aYaml.replace('node --test scripts/dossier-mounted-provider.test.mjs', 'echo skipped')), /mounted test execution/);

console.log('MD-REL-008-A T01-T16 + 5 PRIOR + REL008-N01..N10: PASS (all 10/10 negative controls rejected)');
