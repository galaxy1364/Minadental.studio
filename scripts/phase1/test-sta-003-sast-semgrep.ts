/**
 * T-STA-003: SAST (Semgrep) — Zero High/Critical Findings
 * Honestly reports BLOCKED (exit 1) when real `semgrep` binary is not installed. NEVER fakes Semgrep.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function main() {
  console.log('========================================================================');
  console.log(`T-STA-003: SAST SEMGREP GATE (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let semgrepVersion = '';
  try {
    semgrepVersion = execFileSync('semgrep', ['--version'], {
      cwd: ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    const blockedReport = {
      testId: 'T-STA-003',
      tool: 'semgrep',
      toolVersion: 'NOT_INSTALLED',
      status: 'BLOCKED',
      timestampUtc: new Date().toISOString(),
      reason: 'Real semgrep CLI is not installed in this sandbox and python3 pip is unavailable; refusing to fabricate SAST results (R1/R9).',
    };
    fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(blockedReport, null, 2) + '\n', 'utf-8');
    console.error('BLOCKED: real semgrep binary is not installed in PATH (python3 pip unavailable in sandbox).');
    console.error('ACTION REQUIRED: Run T-STA-003 in GitHub Actions CI or a container with `semgrep` installed.');
    process.exit(1);
  }

  console.log(`Detected real semgrep version: ${semgrepVersion}`);
  const out = execFileSync('semgrep', ['--config', 'auto', '--json', '--quiet', 'src', 'server.ts'], {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(out) as { results?: Array<{ extra?: { severity?: string } }> };
  const findings = parsed.results || [];
  const highOrCritical = findings.filter((r) => /^(ERROR|HIGH|CRITICAL)$/i.test(r.extra?.severity || ''));

  const report = {
    testId: 'T-STA-003',
    tool: 'semgrep',
    toolVersion: semgrepVersion,
    timestampUtc: new Date().toISOString(),
    totalFindings: findings.length,
    highOrCritical: highOrCritical.length,
    results: findings,
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');

  if (highOrCritical.length > 0) {
    console.error(`FAIL: Semgrep found ${highOrCritical.length} High/Critical findings.`);
    process.exit(1);
  }

  console.log(`PASS: Semgrep ${semgrepVersion} reported 0 High/Critical findings (total=${findings.length}).`);
  console.log('SUMMARY: total=1 passed=1 failed=0 skipped=0');
}

main();
