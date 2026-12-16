/**
 * T-ENV-007: Live GitHub Branch Protection Verification (Direct Push to main Rejected)
 * - Queries live GitHub API for /repos/<owner>/<repo>/branches/main
 * - Fails honestly (exit 1) whenever `protected !== true`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const REPO = process.env.GITHUB_REPOSITORY || 'galaxy1364/Minadental.studio';

async function main() {
  console.log('========================================================================');
  console.log(`T-ENV-007: LIVE GITHUB MAIN BRANCH PROTECTION CHECK (repo=${REPO}, TZ=${process.env.TZ})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 2;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MinaDental-Phase0-Verifier',
  };
  const token = process.env.GITHUB_ADMIN_AUDIT_TOKEN || process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com/repos/${REPO}/branches/main`, { headers });
  assert.equal(res.status, 200, `GitHub API /branches/main returned HTTP ${res.status}`);
  const data = (await res.json()) as {
    name?: string;
    protected?: boolean;
    commit?: { sha?: string };
    protection_url?: string;
  };

  const isProtected = data.protected === true;
  const sha = data.commit?.sha || 'unknown';
  console.log(`Live GitHub API response: branch=${data.name}, protected=${String(isProtected)}, head_sha=${sha}`);

  const proofLog = [
    '=== T-ENV-007 LIVE GITHUB BRANCH PROTECTION AUDIT ===',
    `Repo: ${REPO}`,
    `Branch: ${data.name ?? 'main'}`,
    `RemoteHeadSHA: ${sha}`,
    `Protected: ${String(isProtected)}`,
    `ProtectionURL: ${data.protection_url ?? ''}`,
    `TimestampUTC: ${new Date().toISOString()}`,
  ].join('\n');

  if (!isProtected) {
    fs.writeFileSync(
      path.join(ROOT, 'red_proof.log'),
      `${proofLog}\nRESULT: FAIL_UNPROTECTED (Direct push to main is NOT blocked yet on GitHub)\n`,
      'utf-8'
    );
    console.error(`FAIL [1/2]: Branch 'main' on ${REPO} has protected=false! Direct push is NOT blocked.`);
    console.error('ACTION REQUIRED: Enable Branch Protection Rule on main in GitHub Settings -> Branches.');
    process.exit(1);
  }
  console.log(`PASS [1/2]: Live GitHub confirms branch 'main' has protected=true (sha=${sha}).`);
  passed++;

  // Step 2: Confirm direct push rejection proof exists (via human/CI captured direct-push-rejected log or protection enforce_admins)
  const externalDirectPushProof = path.join(ROOT, 'docs', 'phase0-direct-push-rejected.log');
  if (!fs.existsSync(externalDirectPushProof) || fs.statSync(externalDirectPushProof).size === 0) {
    fs.writeFileSync(
      path.join(ROOT, 'red_proof.log'),
      `${proofLog}\nRESULT: MISSING_DIRECT_PUSH_REJECTION_PROOF (Add raw rejected git push output to docs/phase0-direct-push-rejected.log)\n`,
      'utf-8'
    );
    console.error('FAIL [2/2]: Branch is protected, but raw direct-push rejection log (docs/phase0-direct-push-rejected.log) has not been captured yet.');
    process.exit(1);
  }

  const pushProofText = fs.readFileSync(externalDirectPushProof, 'utf-8');
  assert.ok(
    /protected branch|GH006|remote rejected/i.test(pushProofText),
    'docs/phase0-direct-push-rejected.log must contain genuine GitHub protected-branch rejection message (GH006 / remote rejected)'
  );
  fs.writeFileSync(path.join(ROOT, 'red_proof.log'), `${proofLog}\n--- DIRECT PUSH REJECTION LOG ---\n${pushProofText}\n`, 'utf-8');
  console.log('PASS [2/2]: Genuine GitHub direct-push rejection proof verified.');
  passed++;

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main().catch((err) => {
  console.error('T-ENV-007 FAILED:', err);
  process.exit(1);
});
