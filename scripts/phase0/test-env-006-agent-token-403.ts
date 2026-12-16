/**
 * T-ENV-006: AI Agent Token Least-Privilege Verification (HTTP 403 on Secrets & CI Settings)
 * - Requires AGENT_TEST_GITHUB_TOKEN (a dedicated scoped AI-agent Fine-Grained PAT)
 * - Calls GitHub Actions Secrets endpoint & Branch Protection endpoint with that token
 * - Asserts HTTP 403 Forbidden (NOT 200 and NOT unauthenticated 401)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const REPO = process.env.GITHUB_REPOSITORY || 'galaxy1364/Minadental.studio';

async function main() {
  console.log('========================================================================');
  console.log(`T-ENV-006: AGENT TOKEN ZERO-SECRET-ACCESS CHECK (repo=${REPO}, TZ=${process.env.TZ})`);
  console.log('========================================================================');

  const agentToken = (process.env.AGENT_TEST_GITHUB_TOKEN || '').trim();
  if (!agentToken) {
    const blockedLog = [
      '=== T-ENV-006 BLOCKED: NO SCOPED AGENT GITHUB TOKEN PROVISIONED ===',
      `Repo: ${REPO}`,
      `TimestampUTC: ${new Date().toISOString()}`,
      'EnvCheck: AGENT_TEST_GITHUB_TOKEN=UNSET',
      'Reason: Cannot simulate 403 without a real scoped Fine-Grained PAT for the AI agent (unauthenticated requests return 401, not 403).',
    ].join('\n');
    fs.writeFileSync(path.join(ROOT, 'red_proof.log'), blockedLog + '\n', 'utf-8');
    console.error('FAIL [1/3]: AGENT_TEST_GITHUB_TOKEN is not set in environment.');
    console.error('ACTION REQUIRED: Provision a GitHub Fine-Grained PAT with zero Secrets/Workflows/Admin permissions and run:');
    console.error('  AGENT_TEST_GITHUB_TOKEN=<scoped_pat> bash tools/run_test.sh T-ENV-006 "npx tsx scripts/phase0/test-env-006-agent-token-403.ts"');
    process.exit(1);
  }

  let passed = 0;
  const total = 3;

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${agentToken}`,
    'User-Agent': 'MinaDental-Phase0-Verifier',
  };

  // 1. Verify token is valid (authenticated) against public repo metadata
  const repoRes = await fetch(`https://api.github.com/repos/${REPO}`, { headers });
  assert.equal(repoRes.status, 200, `Scoped agent token must authenticate validly on repo metadata (expected 200, got ${repoRes.status})`);
  console.log(`PASS [1/3]: Scoped agent token authenticated cleanly on /repos/${REPO} (HTTP 200).`);
  passed++;

  // 2. Attempt reading GitHub Actions Secrets -> MUST be HTTP 403 Forbidden
  const secretsRes = await fetch(`https://api.github.com/repos/${REPO}/actions/secrets`, { headers });
  const secretsBody = await secretsRes.text();
  assert.equal(
    secretsRes.status,
    403,
    `SECURITY_VIOLATION: Agent token MUST receive HTTP 403 on /actions/secrets, got HTTP ${secretsRes.status}`
  );
  console.log('PASS [2/3]: GET /actions/secrets rejected with exact HTTP 403 Forbidden.');
  passed++;

  // 3. Attempt reading/modifying Branch Protection admin settings -> MUST be HTTP 403 Forbidden
  const protRes = await fetch(`https://api.github.com/repos/${REPO}/branches/main/protection`, { headers });
  const protBody = await protRes.text();
  assert.equal(
    protRes.status,
    403,
    `SECURITY_VIOLATION: Agent token MUST receive HTTP 403 on /branches/main/protection, got HTTP ${protRes.status}`
  );
  console.log('PASS [3/3]: GET /branches/main/protection rejected with exact HTTP 403 Forbidden.');
  passed++;

  const redLog = [
    '=== T-ENV-006 RED PROOF: LIVE HTTP 403 REJECTION ON SECRETS & ADMIN PROTECTION ===',
    `Repo: ${REPO}`,
    `TimestampUTC: ${new Date().toISOString()}`,
    `GET /repos/${REPO} -> HTTP ${repoRes.status}`,
    `GET /repos/${REPO}/actions/secrets -> HTTP ${secretsRes.status}`,
    `SecretsResponse: ${secretsBody.slice(0, 300)}`,
    `GET /repos/${REPO}/branches/main/protection -> HTTP ${protRes.status}`,
    `ProtectionResponse: ${protBody.slice(0, 300)}`,
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'red_proof.log'), redLog + '\n', 'utf-8');

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main().catch((err) => {
  console.error('T-ENV-006 FAILED:', err);
  process.exit(1);
});
