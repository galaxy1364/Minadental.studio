import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkLockfileIntegrity } from './check-lockfile-integrity.mjs';
import { verifyReleaseVersion } from './check-release-version-guard.mjs';

const workflowPath = path.resolve('.github/workflows/release-platforms.yml');
const yaml = fs.readFileSync(workflowPath, 'utf8');

function extractJob(text, name) {
  const start = text.indexOf(`\n  ${name}:\n`);
  assert.ok(start !== -1, `Missing job: ${name}`);
  const bodyStart = start + `\n  ${name}:\n`.length;
  const rest = text.slice(bodyStart);
  const next = rest.search(/\n  [a-zA-Z0-9_-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

function validateWorkflowYaml(text) {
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
  assert.ok(ciAudit.includes('set -euo pipefail'), 'ci-audit must use pipefail');
  assert.ok(ciAudit.includes('check-lockfile-integrity.mjs'), 'ci-audit must run check-lockfile-integrity.mjs');
  assert.ok(ciAudit.includes('npm ci --no-audit --no-fund'), 'ci-audit must use npm ci');
  assert.ok(buildJob.includes('needs: [ci-audit, c2a-gate]'), 'build job must depend on ci-audit and c2a-gate');
  assert.ok(buildJob.includes('check-lockfile-integrity.mjs'), 'build job must run check-lockfile-integrity.mjs');
  assert.ok(buildJob.includes('npm ci --no-audit --no-fund'), 'build job must use npm ci');
  assert.ok(buildJob.includes('Verify source integrity before build'), 'pre-build integrity check missing');
  assert.ok(buildJob.includes('Verify source integrity after build'), 'post-build integrity check missing');
  assert.ok(
    buildJob.includes('git diff --exit-code HEAD -- src server.ts scripts package.json package-lock.json index.html vite.config.ts tsconfig.json firestore.rules .github/workflows'),
    'production integrity check must include package-lock.json and index.html'
  );
  assert.ok(publishJob.includes('environment: production'), 'publish-production must require environment: production');
  assert.ok(publishJob.includes('needs: [ci-audit, c2a-gate, build-sign-and-verify]'), 'publish job must depend on all upstream jobs');
  assert.ok(publishJob.includes("group: 'minadental-production-publish'"), 'publish-production must serialize across refs');
  assert.equal(publishJob.includes('audit/md-audit-001'), false, 'audit branch must never be allowed to publish');
  assert.ok(publishJob.includes("github.ref == 'refs/heads/main'"), 'publish job must restrict publication to main');
  assert.equal(publishJob.includes("startsWith(github.ref, 'refs/tags/v')"), false, 'V1 pilot must not publish from tags');
  assert.equal(publishJob.includes('LIVE_CODE=0'), false, 'fail-open LIVE_CODE=0 must not exist');
  assert.ok(publishJob.includes('check-release-version-guard.mjs'), 'publish-production must invoke check-release-version-guard.mjs');
}

// 0. Validate real production workflow YAML
validateWorkflowYaml(yaml);

// 1. MD-REL-003-A: T01..T06 against actual checkLockfileIntegrity() in isolated git repo
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'md-rel-006-'));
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

  // T01: Missing lockfile blocks
  assert.throws(() => checkLockfileIntegrity(tmp));

  // T02: Untracked lockfile blocks
  fs.writeFileSync(path.join(tmp, 'package-lock.json'), lockJson);
  assert.throws(() => checkLockfileIntegrity(tmp));

  // T05: Committed matching lockfile passes
  git('add', 'package-lock.json');
  git('commit', '-m', 'add lock');
  const clean = checkLockfileIntegrity(tmp);
  assert.ok(clean.sha256.length === 64);

  // T03 & T06: Modified tracked lockfile blocks (and SHA256 mismatch blocks)
  fs.writeFileSync(path.join(tmp, 'package-lock.json'), lockJson + '\n');
  assert.throws(() => checkLockfileIntegrity(tmp));
  git('checkout', '--', 'package-lock.json');
  assert.throws(() => checkLockfileIntegrity(tmp, '0'.repeat(64)), /LOCKFILE_SHA256_CHANGED/);

  // T04: Package/lockfile mismatch blocks even when committed
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 't', version: '1.0.0', dependencies: { a: '2.0.0' } }));
  git('add', 'package.json');
  git('commit', '-m', 'mismatch');
  assert.throws(() => checkLockfileIntegrity(tmp), /LOCKFILE_MISMATCH/);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 2. MD-REL-004-A: T07..T16 against actual verifyReleaseVersion()
const mockFetch = (status, body) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => body,
});
const goodBranch = JSON.stringify({ versionCode: 10700 });
const goodPages = JSON.stringify({ versionCode: 10700 });

// T07: Network error / real AbortSignal timeout
await assert.rejects(
  verifyReleaseVersion({
    candidateJsonText: JSON.stringify({ versionCode: 10701 }),
    branchJsonText: goodBranch,
    pagesUrl: 'https://example.invalid/version.json',
    timeoutMs: 30,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('ABORTED_ON_TIMEOUT')), { once: true });
      }),
  }),
  /PAGES_FETCH_FAILED:ABORTED_ON_TIMEOUT/
);
// T08: HTTP error
await assert.rejects(
  verifyReleaseVersion({
    candidateJsonText: JSON.stringify({ versionCode: 10701 }),
    branchJsonText: goodBranch,
    pagesUrl: 'https://example.invalid/version.json',
    fetchImpl: mockFetch(503, 'unavailable'),
  }),
  /PAGES_HTTP_503/
);
// T09: Invalid JSON
await assert.rejects(
  verifyReleaseVersion({
    candidateJsonText: JSON.stringify({ versionCode: 10701 }),
    branchJsonText: goodBranch,
    pagesUrl: 'https://example.invalid/version.json',
    fetchImpl: mockFetch(200, '{bad json'),
  }),
  /INVALID_LIVE_JSON/
);
// T10: Missing versionCode
await assert.rejects(
  verifyReleaseVersion({
    candidateJsonText: JSON.stringify({ versionCode: 10701 }),
    branchJsonText: goodBranch,
    pagesUrl: 'https://example.invalid/version.json',
    fetchImpl: mockFetch(200, '{}'),
  }),
  /INVALID_LIVE_VERSION/
);
// T11: Invalid numeric version (0, negative, float, string)
for (const bad of [0, -1, 10700.5, '10700']) {
  await assert.rejects(
    verifyReleaseVersion({
      candidateJsonText: JSON.stringify({ versionCode: 10701 }),
      branchJsonText: goodBranch,
      pagesUrl: 'https://example.invalid/version.json',
      fetchImpl: mockFetch(200, JSON.stringify({ versionCode: bad })),
    }),
    /INVALID_LIVE_VERSION/
  );
}
// T12 & T13 & T16: Older or equal candidate blocked
for (const stale of [10699, 10700]) {
  await assert.rejects(
    verifyReleaseVersion({
      candidateJsonText: JSON.stringify({ versionCode: stale }),
      branchJsonText: goodBranch,
      pagesUrl: 'https://example.invalid/version.json',
      fetchImpl: mockFetch(200, goodPages),
    }),
    /STALE_RELEASE_CANDIDATE/
  );
}
// T15: Inconsistent cached Pages vs authoritative gh-pages branch blocked
await assert.rejects(
  verifyReleaseVersion({
    candidateJsonText: JSON.stringify({ versionCode: 10702 }),
    branchJsonText: JSON.stringify({ versionCode: 10701 }),
    pagesUrl: 'https://example.invalid/version.json',
    fetchImpl: mockFetch(200, JSON.stringify({ versionCode: 10700 })),
  }),
  /INCONSISTENT_PRODUCTION_METADATA/
);
// T14: Valid newer approved candidate passes
const ok = await verifyReleaseVersion({
  candidateJsonText: JSON.stringify({ versionCode: 10701 }),
  branchJsonText: goodBranch,
  pagesUrl: 'https://example.invalid/version.json',
  fetchImpl: mockFetch(200, goodPages),
});
assert.deepEqual(ok, { candidateCode: 10701, liveCode: 10700, pagesCode: 10700 });

// 3. Negative-control mutations on isolated in-memory copies of real workflow YAML
assert.throws(() => validateWorkflowYaml(yaml.replace('needs: [ci-audit, c2a-gate]', 'needs: [ci-audit]')), /c2a-gate/);
assert.throws(() => validateWorkflowYaml(yaml.replaceAll("github.ref == 'refs/heads/main'", "github.ref == 'refs/heads/audit/md-audit-001'")), /audit branch|main/);
assert.throws(() => validateWorkflowYaml(yaml.replace('Verify source integrity before build', 'Skipped integrity check')), /pre-build integrity/);
assert.throws(() => validateWorkflowYaml(yaml.replace('environment: production', 'environment: none')), /environment: production/);
assert.throws(() => validateWorkflowYaml(yaml.replaceAll('package-lock.json index.html', 'index.html')), /package-lock\.json/);

console.log('MD-RC-PRODUCTION-006 T01-T16 + 5 NEGATIVE CONTROLS: PASS');
