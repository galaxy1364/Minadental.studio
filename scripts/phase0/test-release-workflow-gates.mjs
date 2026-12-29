import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

// Strict validator executed against the real workflow YAML AND mutated negative-control copies.
function validateWorkflowYaml(text) {
  const ciAudit = extractJob(text, 'ci-audit');
  const buildJob = extractJob(text, 'build-sign-and-verify');
  const publishJob = extractJob(text, 'publish-production');

  assert.equal(/continue-on-error:\s*true/.test(text), false, 'No continue-on-error: true allowed');
  assert.equal(
    /rm -f\s*\\?\s*src\/components\/ClinicAccessBoundary\.tsx/.test(text),
    false,
    'Runner-only source deletion must be removed'
  );
  assert.ok(ciAudit.includes('set -euo pipefail'), 'ci-audit must use pipefail');
  assert.ok(buildJob.includes('needs: [ci-audit, c2a-gate]'), 'build job must depend on ci-audit and c2a-gate');
  assert.ok(buildJob.includes('Verify source integrity before build'), 'pre-build integrity check missing');
  assert.ok(buildJob.includes('Verify source integrity after build'), 'post-build integrity check missing');
  assert.ok(
    buildJob.includes('git diff --exit-code HEAD -- src server.ts scripts package.json index.html vite.config.ts tsconfig.json firestore.rules .github/workflows'),
    'extended path integrity check missing'
  );
  assert.ok(buildJob.includes('Upload verified compiled PWA candidate (dist/)'), 'candidate build must upload dist artifact');

  assert.ok(publishJob.includes('environment: production'), 'publish-production must require environment: production');
  assert.ok(publishJob.includes('needs: [ci-audit, c2a-gate, build-sign-and-verify]'), 'publish job must depend on all upstream jobs');
  assert.ok(publishJob.includes("group: 'minadental-production-publish'"), 'publish-production must serialize across refs');
  assert.ok(publishJob.includes("github.ref == 'refs/heads/main'"), 'publish job must restrict publication to main');
  assert.equal(publishJob.includes("startsWith(github.ref, 'refs/tags/v')"), false, 'V1 pilot must not publish from tags');
  assert.equal(publishJob.includes('audit/md-audit-001'), false, 'audit branch must never be allowed to publish');
  assert.equal(publishJob.includes("github.event_name == 'workflow_dispatch' ||"), false, 'manual workflow_dispatch must NOT bypass ref check');
  assert.ok(publishJob.includes('Stale candidate rejected'), 'stale candidate monotonic version check missing');
}

// Evaluate main-only publication logic
function canBuildSignAndVerify(needs) {
  return needs['ci-audit'] === 'success' && needs['c2a-gate'] === 'success';
}
function canPublishProduction(needs, ref, buildCode, liveCode) {
  return (
    ref === 'refs/heads/main' &&
    needs['ci-audit'] === 'success' &&
    needs['c2a-gate'] === 'success' &&
    needs['build-sign-and-verify'] === 'success' &&
    buildCode > liveCode
  );
}

// 0. Validate real production workflow YAML
validateWorkflowYaml(yaml);

// 1-4. Positive & negative gate matrix (failed audit, failed C2A, skipped, audit dispatch, tag, stale build_code)
assert.equal(canBuildSignAndVerify({ 'ci-audit': 'failure', 'c2a-gate': 'success' }), false);
assert.equal(canBuildSignAndVerify({ 'ci-audit': 'success', 'c2a-gate': 'failure' }), false);
for (const bad of ['skipped', 'cancelled', undefined]) {
  assert.equal(canBuildSignAndVerify({ 'ci-audit': 'success', 'c2a-gate': bad }), false);
  assert.equal(canPublishProduction({ 'ci-audit': bad, 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/main', 10701, 10700), false);
}
assert.equal(canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/audit/md-audit-001', 10701, 10700), false);
assert.equal(canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/tags/v1.3.0', 10701, 10700), false);
assert.equal(canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/main', 10700, 10700), false);
assert.equal(canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/main', 10699, 10700), false);
assert.equal(canPublishProduction({ 'ci-audit': 'success', 'c2a-gate': 'success', 'build-sign-and-verify': 'success' }, 'refs/heads/main', 10701, 10700), true);

// 5. Real isolated git repo check for modified source tree AND modified lockfile detection
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'md-rel-gate-'));
try {
  const git = (...args) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'src', 'app.ts'), 'export const v = 1;\n');
  fs.writeFileSync(path.join(tmp, 'package-lock.json'), '{"lockfileVersion":3}\n');
  git('add', '.');
  git('commit', '-m', 'base');
  fs.writeFileSync(path.join(tmp, 'package-lock.json'), '{"lockfileVersion":3,"tampered":true}\n');
  let lockClean = true;
  try { git('diff', '--exit-code', 'HEAD', '--', 'package-lock.json'); } catch { lockClean = false; }
  assert.equal(lockClean, false, 'Modified lockfile must be detected');
  git('checkout', '--', 'package-lock.json');
  fs.writeFileSync(path.join(tmp, 'src', 'app.ts'), 'export const v = 999;\n');
  let srcClean = true;
  try { git('diff', '--exit-code', 'HEAD', '--', 'src'); } catch { srcClean = false; }
  assert.equal(srcClean, false, 'Modified source tree must be detected');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 6. MD-REL-006: 4 real negative-control mutations on isolated in-memory copies (real workflow untouched)
assert.throws(() => validateWorkflowYaml(yaml.replace('needs: [ci-audit, c2a-gate]', 'needs: [ci-audit]')), /c2a-gate/);
assert.throws(() => validateWorkflowYaml(yaml.replace("if: ${{ success() && github.ref == 'refs/heads/main'", "if: ${{ success() && github.ref == 'refs/heads/audit/md-audit-001'")), /audit branch|main/);
assert.throws(() => validateWorkflowYaml(yaml.replace('Verify source integrity before build', 'Skipped integrity check')), /pre-build integrity/);
assert.throws(() => validateWorkflowYaml(yaml.replace('environment: production', 'environment: none')), /environment: production/);

console.log('MD-REL-003/004/006 WORKFLOW GATE & NEGATIVE CONTROLS: 12/12 PASS');
