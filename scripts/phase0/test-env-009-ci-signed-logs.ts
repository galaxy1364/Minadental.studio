/**
 * T-ENV-009: Independent CI Signed Evidence Logs Verification (OB10 & OB11)
 * - Verifies .github/workflows/release-platforms.yml signs & uploads `minadental-phase0-ci-evidence`
 * - Queries live GitHub Actions API to confirm the CURRENT commit HEAD ran on independent GitHub Actions CI
 *   and produced the immutable artifact `minadental-phase0-ci-evidence`
 * - Fails honestly (exit 1) until current HEAD has been pushed and verified in GitHub Actions CI
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const REPO = process.env.GITHUB_REPOSITORY || 'galaxy1364/Minadental.studio';

interface GhWorkflowRun {
  id: number;
  name: string;
  head_sha: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  artifacts_url: string;
}

interface GhArtifact {
  id: number;
  name: string;
  size_in_bytes: number;
  expired: boolean;
}

async function main() {
  console.log('========================================================================');
  console.log(`T-ENV-009: INDEPENDENT CI SIGNED LOGS VERIFICATION (repo=${REPO}, TZ=${process.env.TZ})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 4;
  const localHead = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf-8' }).trim();

  // 1. Verify workflow configures SHA-256 evidence signing & immutable artifact upload
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release-platforms.yml'), 'utf-8');
  assert.ok(wf.includes('ci-evidence-anchor.sha256'), 'Workflow must compute ci-evidence-anchor.sha256');
  assert.ok(wf.includes('minadental-phase0-ci-evidence'), 'Workflow must upload minadental-phase0-ci-evidence artifact');
  console.log('PASS [1/4]: CI workflow configures SHA-256 log signing and immutable artifact upload.');
  passed++;

  // 2. Red Proof (Tamper Detection): verify reconcile.py catches 1-byte tamper in sha256sums.txt
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-env-009-'));
  let tamperOutput = '';
  let tamperCaught = false;
  try {
    const runDir = path.join(tmpDir, 'ev', 'T-ENV-009', 'run-1');
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(path.join(runDir, 'cmd.txt'), 'echo ok\n');
    fs.writeFileSync(path.join(runDir, 'stdout.log'), 'ORIGINAL_CI_LOG\n');
    fs.writeFileSync(path.join(runDir, 'exit.txt'), '0\n');
    fs.writeFileSync(path.join(runDir, 'status.txt'), 'PASS_CANDIDATE\n');
    fs.writeFileSync(path.join(runDir, 'commit.txt'), `${localHead}\n`);
    fs.writeFileSync(path.join(runDir, 'start_utc.txt'), '2026-12-14T12:00:00Z\n');
    fs.writeFileSync(path.join(runDir, 'end_utc.txt'), '2026-12-14T12:00:01Z\n');
    execSync('sha256sum cmd.txt stdout.log exit.txt status.txt commit.txt start_utc.txt end_utc.txt > sha256sums.txt', {
      cwd: runDir,
      stdio: 'pipe',
    });
    // Tamper 1 byte in stdout.log AFTER signing
    fs.writeFileSync(path.join(runDir, 'stdout.log'), 'TAMPERED_CI_LOG\n');
    const miniReg = path.join(tmpDir, 'reg.csv');
    fs.writeFileSync(miniReg, 'id,required_artifacts,min_green_runs\nT-ENV-009,,1\n');
    try {
      execSync(`python3 "${path.join(ROOT, 'tools', 'reconcile.py')}" "${miniReg}" "${path.join(tmpDir, 'ev')}"`, {
        cwd: ROOT,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err: unknown) {
      tamperCaught = true;
      const e = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer };
      tamperOutput = `ExitCode=${e.status ?? 1}\n${String(e.stdout || '')}\n${String(e.stderr || '')}`;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  assert.ok(tamperCaught && tamperOutput.includes('دستکاری'), 'reconcile.py MUST catch 1-byte tamper of signed log');
  console.log('PASS [2/4]: Tamper Red Proof confirmed (reconcile.py rejected 1-byte modified log).');
  passed++;

  // 3. Query live GitHub Actions API for a completed/success run matching CURRENT localHead
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MinaDental-Phase0-Verifier',
  };
  const token = process.env.GITHUB_ADMIN_AUDIT_TOKEN || process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const runsRes = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?per_page=15`, { headers });
  assert.equal(runsRes.status, 200, `GitHub Actions API returned HTTP ${runsRes.status}`);
  const runsData = (await runsRes.json()) as { workflow_runs?: GhWorkflowRun[] };
  const matchingRun = (runsData.workflow_runs || []).find(
    (r) => r.head_sha === localHead && r.status === 'completed' && r.conclusion === 'success' && r.name.includes('MinaDental Multi-Platform')
  );

  const proofLogLines = [
    '=== T-ENV-009 RED PROOF & INDEPENDENT CI ARTIFACT VERIFICATION ===',
    `Repo: ${REPO}`,
    `LocalHeadSHA: ${localHead}`,
    `TimestampUTC: ${new Date().toISOString()}`,
    '--- Tamper Detection Red Proof ---',
    tamperOutput.trim(),
    '--- Live GitHub Actions Query ---',
    `MatchingCompletedSuccessRun: ${matchingRun ? `${matchingRun.id} (${matchingRun.html_url})` : 'NONE_FOUND'}`,
  ];

  if (!matchingRun) {
    fs.writeFileSync(path.join(ROOT, 'red_proof.log'), proofLogLines.join('\n') + '\n', 'utf-8');
    console.error(
      `FAIL [3/4]: No completed/success GitHub Actions release run found yet for current commit ${localHead}.`
    );
    console.error('ACTION REQUIRED: Push commit to GitHub, wait for GitHub Actions workflow to complete green, and re-run T-ENV-009.');
    process.exit(1);
  }
  console.log(`PASS [3/4]: Independent GitHub Actions run #${matchingRun.id} succeeded for commit ${localHead} (${matchingRun.html_url}).`);
  passed++;

  // 4. Verify immutable CI artifact `minadental-phase0-ci-evidence` exists on that run
  const artRes = await fetch(matchingRun.artifacts_url, { headers });
  assert.equal(artRes.status, 200, `GitHub Artifacts API returned HTTP ${artRes.status}`);
  const artData = (await artRes.json()) as { artifacts?: GhArtifact[] };
  const evidenceArt = (artData.artifacts || []).find((a) => a.name === 'minadental-phase0-ci-evidence' && !a.expired && a.size_in_bytes > 0);
  proofLogLines.push(
    `ImmutableCIArtifact: ${evidenceArt ? `id=${evidenceArt.id} name=${evidenceArt.name} bytes=${evidenceArt.size_in_bytes}` : 'MISSING'}`
  );
  fs.writeFileSync(path.join(ROOT, 'red_proof.log'), proofLogLines.join('\n') + '\n', 'utf-8');

  assert.ok(evidenceArt, 'GitHub Actions run must contain non-empty immutable artifact minadental-phase0-ci-evidence');
  console.log(`PASS [4/4]: Immutable CI artifact verified (id=${evidenceArt.id}, size=${evidenceArt.size_in_bytes} bytes).`);
  passed++;

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main().catch((err) => {
  console.error('T-ENV-009 FAILED:', err);
  process.exit(1);
});
