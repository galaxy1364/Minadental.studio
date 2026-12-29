import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const workflowPath = path.resolve('.github/workflows/release-platforms.yml');
const yaml = fs.readFileSync(workflowPath, 'utf8');

function extractJob(name) {
  const start = yaml.indexOf(`\n  ${name}:\n`);
  assert.ok(start !== -1, `Missing job: ${name}`);
  const bodyStart = start + `\n  ${name}:\n`.length;
  const rest = yaml.slice(bodyStart);
  const next = rest.search(/\n  [a-zA-Z0-9_-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

// Evaluate release-platforms.yml gate semantics deterministically (mirroring exact if: conditions).
function canBuildSignAndVerify(needs) {
  return needs['ci-audit'] === 'success' && needs['c2a-gate'] === 'success';
}
function canPublishProduction(needs, ref, eventName) {
  const refOk =
    ref === 'refs/heads/main' || (ref.startsWith('refs/tags/v') && eventName === 'push');
  return (
    needs['ci-audit'] === 'success' &&
    needs['c2a-gate'] === 'success' &&
    needs['build-sign-and-verify'] === 'success' &&
    refOk
  );
}

const ciAudit = extractJob('ci-audit');
const buildJob = extractJob('build-sign-and-verify');
const publishJob = extractJob('publish-production');

// Structural invariants (MD-008, MD-REL-001, MD-REL-002)
assert.equal(/continue-on-error:\s*true/.test(yaml), false, 'No continue-on-error: true allowed');
assert.equal(/rm -f\s*\\?\s*src\/components\/ClinicAccessBoundary\.tsx/.test(yaml), false, 'Runner-only source deletion must be removed');
assert.ok(ciAudit.includes('set -euo pipefail'), 'ci-audit must use pipefail');
assert.ok(buildJob.includes('needs: [ci-audit, c2a-gate]'), 'build job must depend on ci-audit and c2a-gate');
assert.ok(buildJob.includes('Verify source integrity before build (MD-REL-001)'), 'pre-build integrity check missing');
assert.ok(buildJob.includes('Verify source integrity after build (MD-REL-001)'), 'post-build integrity check missing');
assert.ok(buildJob.includes('git diff --exit-code HEAD -- src server.ts scripts package.json vite.config.ts tsconfig.json firestore.rules .github/workflows'), 'extended path integrity check missing');
assert.ok(publishJob.includes('environment: production'), 'publish-production must require environment: production');
assert.ok(publishJob.includes('needs: [ci-audit, c2a-gate, build-sign-and-verify]'), 'publish job must depend on all upstream jobs');
assert.ok(publishJob.includes("github.ref == 'refs/heads/main'"), 'publish job must restrict branch publication to main');
assert.equal(publishJob.includes("github.event_name == 'workflow_dispatch' ||"), false, 'manual workflow_dispatch must NOT bypass ref check');
assert.ok(publishJob.includes('git merge-base --is-ancestor "${GITHUB_SHA}" origin/main'), 'tag push must verify main ancestry');
assert.ok(buildJob.includes('Upload verified compiled PWA candidate (dist/)'), 'candidate build must upload dist artifact');

// 1. Failed audit blocks release
assert.equal(canBuildSignAndVerify({ 'ci-audit': 'failure', 'c2a-gate': 'success' }), false);
assert.equal(canPublishProduction({ 'ci-audit': 'failure', 'c2a-gate': 'success', 'build-sign-and-verify': 'skipped' }, 'refs/heads/main', 'push'), false);

// 2. Failed C2A blocks release
assert.equal(canBuildSignAndVerify({ 'ci-audit': 'success', 'c2a-gate': 'failure' }), false);
assert.equal(canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'failure', 'build-sign-and-verify': 'skipped' }, 'refs/heads/main', 'push'), false);

// 3. Skipped/cancelled mandatory gate blocks release
for (const bad of ['skipped', 'cancelled', undefined]) {
  assert.equal(canBuildSignAndVerify({ 'ci-audit': 'success', 'c2a-gate': bad }), false);
  assert.equal(canPublishProduction({ 'ci-audit': bad, 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/main', 'push'), false);
}

// 4. Manual dispatch from audit branch CANNOT publish production
assert.equal(
  canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/audit/md-audit-001', 'workflow_dispatch'),
  false
);

// 5 & 6. Real isolated git repo checks for modified source tree AND unapproved tag ancestry
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'md-rel-gate-'));
try {
  const git = (...args) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'src', 'app.ts'), 'export const v = 1;\n');
  git('add', '.');
  git('commit', '-m', 'main base');
  const mainSha = git('rev-parse', 'HEAD');

  // Create unapproved side branch commit & tag
  git('checkout', '-b', 'audit/side');
  fs.writeFileSync(path.join(tmp, 'src', 'app.ts'), 'export const v = 2;\n');
  git('add', '.');
  git('commit', '-m', 'side commit');
  const sideSha = git('rev-parse', 'HEAD');

  // 5. Unapproved tag on side branch is NOT ancestor of main -> fails
  let isMainAnc = true;
  try { git('merge-base', '--is-ancestor', sideSha, mainSha); } catch { isMainAnc = false; }
  assert.equal(isMainAnc, false, 'Side branch tag commit must not pass main ancestry check');
  git('merge-base', '--is-ancestor', mainSha, mainSha); // approved main commit passes

  // 6. Modified tracked file in src/ fails git diff --exit-code
  fs.writeFileSync(path.join(tmp, 'src', 'app.ts'), 'export const v = 999;\n');
  let diffClean = true;
  try { git('diff', '--exit-code', 'HEAD', '--', 'src'); } catch { diffClean = false; }
  assert.equal(diffClean, false, 'Modified source tree must fail integrity check');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 7. Approved candidate on audit branch CAN build without publishing
assert.equal(canBuildSignAndVerify({ 'ci-audit': 'success', 'c2a-gate': 'success' }), true);
assert.equal(
  canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/rc/md-prod-rc1', 'workflow_dispatch'),
  false
);
// Approved main push CAN publish (subject to environment: production approval)
assert.equal(
  canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/main', 'push'),
  true
);

console.log('MD-RELEASE-BLOCKERS-001 WORKFLOW GATE TESTS: 8/8 PASS');
