/**
 * T-STA-005: Full Git History Secret Scan via Real `gitleaks` (Zero Findings Required)
 * Never suppresses or hides any finding without an explicit human-approved security exception.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

interface GitleaksFinding {
  RuleID: string;
  File: string;
  StartLine: number;
  Commit: string;
  Description: string;
}

function main() {
  console.log('========================================================================');
  console.log(`T-STA-005: FULL-HISTORY GITLEAKS AUDIT (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  const version = execFileSync('gitleaks', ['version'], { cwd: ROOT, encoding: 'utf-8' }).trim();
  const rawReportPath = path.join(ROOT, 'report.raw-gitleaks.json');
  let exitCode = 0;
  let stderr = '';
  try {
    execFileSync(
      'gitleaks',
      ['detect', '--source', ROOT, '--no-banner', '--redact', '--report-format', 'json', '--report-path', rawReportPath, '--exit-code', '1'],
      { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } catch (err: unknown) {
    const e = err as { status?: number; stderr?: string | Buffer };
    exitCode = e.status ?? 1;
    stderr = e.stderr ? String(e.stderr) : '';
  }

  let findings: GitleaksFinding[] = [];
  if (fs.existsSync(rawReportPath)) {
    const raw = fs.readFileSync(rawReportPath, 'utf-8').trim();
    if (raw) findings = JSON.parse(raw) as GitleaksFinding[];
    fs.unlinkSync(rawReportPath);
  }

  const sanitized = findings.map((f) => ({
    ruleId: f.RuleID,
    file: f.File,
    line: f.StartLine,
    commit: f.Commit ? f.Commit.slice(0, 12) : '',
    description: f.Description,
  }));

  const report = {
    testId: 'T-STA-005',
    tool: 'gitleaks',
    toolVersion: version,
    timestampUtc: new Date().toISOString(),
    exitCode,
    findingsCount: sanitized.length,
    highOrCritical: sanitized.length,
    findings: sanitized,
    note:
      sanitized.length > 0
        ? 'Requires human security exception review (Phase 1 human-only gate) before any allowlist is permitted.'
        : 'Clean full git history.',
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');

  if (exitCode !== 0 || sanitized.length > 0) {
    console.error(`FAIL: gitleaks v${version} detected ${sanitized.length} finding(s) in repository git history:`);
    for (const f of sanitized) {
      console.error(`  - [${f.ruleId}] ${f.file}:${f.line} (commit=${f.commit}) -> ${f.description}`);
    }
    if (stderr.trim()) console.error(stderr.trim());
    process.exit(1);
  }

  console.log(`PASS: gitleaks v${version} full-history scan reported 0 findings.`);
  console.log('========================================================================');
  console.log('SUMMARY: total=1 passed=1 failed=0 skipped=0');
  console.log('========================================================================');
}

main();
