/**
 * T-ENV-005: CODEOWNERS Enforcement Verification (Local + Live GitHub API)
 * - Verifies .github/CODEOWNERS exists and protects tests/, .github/, tools/, thresholds.json, registry.csv
 * - Verifies remote GitHub repository has .github/CODEOWNERS AND Branch Protection active on main
 * - Fails honestly (exit 1) when GitHub Branch Protection / CODEOWNERS enforcement is not active yet
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const REPO = process.env.GITHUB_REPOSITORY || 'galaxy1364/Minadental.studio';
const REQUIRED_PROTECTED_PATHS = [
  '/tests/',
  '/.github/',
  '/tools/',
  '/thresholds.json',
  '/registry.csv',
  '/scripts/phase0/',
];

async function ghGet(apiPath: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MinaDental-Phase0-Verifier',
  };
  const token = process.env.GITHUB_ADMIN_AUDIT_TOKEN || process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com${apiPath}`, { headers });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  return { status: res.status, body };
}

async function main() {
  console.log('========================================================================');
  console.log(`T-ENV-005: CODEOWNERS PROTECTION GATE (repo=${REPO}, TZ=${process.env.TZ})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 4;

  // 1. Local .github/CODEOWNERS must exist and protect all required paths
  const codeownersPath = path.join(ROOT, '.github', 'CODEOWNERS');
  assert.ok(fs.existsSync(codeownersPath), 'Local .github/CODEOWNERS file is missing');
  const content = fs.readFileSync(codeownersPath, 'utf-8');
  for (const p of REQUIRED_PROTECTED_PATHS) {
    assert.ok(content.includes(p), `.github/CODEOWNERS must protect path: ${p}`);
  }
  console.log(`PASS [1/4]: Local .github/CODEOWNERS protects all ${REQUIRED_PROTECTED_PATHS.length} mandatory paths.`);
  passed++;

  // 2. Check remote .github/CODEOWNERS on live GitHub main
  const remoteCodeowners = await ghGet(`/repos/${REPO}/contents/.github/CODEOWNERS`);
  console.log(`Live GitHub GET /contents/.github/CODEOWNERS -> HTTP ${remoteCodeowners.status}`);

  // 3. Check live GitHub Branch Protection on main
  const branchRes = await ghGet(`/repos/${REPO}/branches/main`);
  assert.equal(branchRes.status, 200, `Expected HTTP 200 from GitHub branches/main, got ${branchRes.status}`);
  const isProtected = branchRes.body.protected === true;
  console.log(`Live GitHub GET /branches/main -> HTTP ${branchRes.status}, protected=${String(isProtected)}`);

  // Write live negative-control / audit proof
  const proofLines = [
    '=== T-ENV-005 LIVE GITHUB CODEOWNERS & PROTECTION AUDIT ===',
    `Repo: ${REPO}`,
    `TimestampUTC: ${new Date().toISOString()}`,
    `LocalCodeownersValid: true`,
    `RemoteCodeownersHTTP: ${remoteCodeowners.status}`,
    `MainBranchProtected: ${String(isProtected)}`,
  ];

  if (remoteCodeowners.status !== 200 || !isProtected) {
    proofLines.push('RESULT: BLOCKED_FAIL (Remote .github/CODEOWNERS missing or main branch protected=false)');
    fs.writeFileSync(path.join(ROOT, 'red_proof.log'), proofLines.join('\n') + '\n', 'utf-8');
    console.error(
      `FAIL [2/4]: Live GitHub enforcement not active yet (remote CODEOWNERS HTTP=${remoteCodeowners.status}, main.protected=${String(isProtected)}).`
    );
    console.error('ACTION REQUIRED: Push commit to GitHub and enable Branch Protection + Require review from Code Owners on main.');
    process.exit(1);
  }
  console.log('PASS [2/4]: Remote .github/CODEOWNERS exists on GitHub main.');
  passed++;

  // 4. Verify CODEOWNERS review requirement (requires admin audit token or verified PR block log)
  const reviewsRes = await ghGet(`/repos/${REPO}/branches/main/protection/required_pull_request_reviews`);
  const requireCodeOwnerReviews = reviewsRes.status === 200 && reviewsRes.body.require_code_owner_reviews === true;
  proofLines.push(`RequiredPRReviewsHTTP: ${reviewsRes.status}`);
  proofLines.push(`RequireCodeOwnerReviews: ${String(requireCodeOwnerReviews)}`);
  fs.writeFileSync(path.join(ROOT, 'red_proof.log'), proofLines.join('\n') + '\n', 'utf-8');

  if (!requireCodeOwnerReviews) {
    console.error(
      `FAIL [3/4]: Could not confirm require_code_owner_reviews=true via GitHub API (HTTP ${reviewsRes.status}).`
    );
    console.error('ACTION REQUIRED: Enable "Require review from Code Owners" and run with GITHUB_ADMIN_AUDIT_TOKEN (read-only metadata) to confirm.');
    process.exit(1);
  }
  passed += 2;
  console.log('PASS [3/4 & 4/4]: Live GitHub Branch Protection enforces require_code_owner_reviews=true.');
  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main().catch((err) => {
  console.error('T-ENV-005 FAILED:', err);
  process.exit(1);
});
