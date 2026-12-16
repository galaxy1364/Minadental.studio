/**
 * T-STA-004: SCA (Real Google osv-scanner) — Zero High/Critical Unresolved Vulnerabilities
 * Runs real `osv-scanner` against bun.lock, produces report.json and genuine Red Proof (lodash@4.17.15).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();

interface OsvVuln {
  id: string;
  summary?: string;
  database_specific?: { severity?: string };
}

interface OsvReport {
  results?: Array<{
    packages?: Array<{
      package: { name: string; version: string };
      vulnerabilities?: OsvVuln[];
    }>;
  }>;
}

function runOsvScan(lockfilePath: string): { exitCode: number; json: OsvReport; stderr: string } {
  try {
    const out = execFileSync('osv-scanner', ['scan', 'source', `--lockfile=${lockfilePath}`, '--format=json'], {
      cwd: ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { exitCode: 0, json: JSON.parse(out) as OsvReport, stderr: '' };
  } catch (err: unknown) {
    const e = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer };
    const stdoutStr = e.stdout ? String(e.stdout) : '{}';
    let parsed: OsvReport = {};
    try {
      parsed = JSON.parse(stdoutStr) as OsvReport;
    } catch {
      parsed = {};
    }
    return { exitCode: e.status ?? 1, json: parsed, stderr: e.stderr ? String(e.stderr) : '' };
  }
}

function summarizeVulns(report: OsvReport) {
  const flat: Array<{ pkg: string; version: string; id: string; severity: string; summary: string }> = [];
  for (const r of report.results || []) {
    for (const p of r.packages || []) {
      for (const v of p.vulnerabilities || []) {
        flat.push({
          pkg: p.package.name,
          version: p.package.version,
          id: v.id,
          severity: (v.database_specific?.severity || 'UNKNOWN').toUpperCase(),
          summary: v.summary || '',
        });
      }
    }
  }
  const critical = flat.filter((v) => v.severity === 'CRITICAL');
  const high = flat.filter((v) => v.severity === 'HIGH');
  const moderate = flat.filter((v) => v.severity === 'MODERATE' || v.severity === 'MEDIUM');
  const low = flat.filter((v) => v.severity === 'LOW');
  return { flat, critical, high, moderate, low };
}

function main() {
  console.log('========================================================================');
  console.log(`T-STA-004: SCA VULNERABILITY SCANNER (OSV-SCANNER) (TZ=${process.env.TZ})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  // 1. Verify real osv-scanner binary version
  const osvVersion = execFileSync('osv-scanner', ['--version'], { cwd: ROOT, encoding: 'utf-8' })
    .trim()
    .split('\n')[0];
  assert.ok(osvVersion.includes('osv-scanner'), `Unexpected osv-scanner version: ${osvVersion}`);
  console.log(`PASS [1/3]: Verified real binary: ${osvVersion}`);
  passed++;

  // 2. Scan workspace bun.lock and assert 0 Critical & 0 High
  const scan = runOsvScan(path.join(ROOT, 'bun.lock'));
  const summary = summarizeVulns(scan.json);
  const finalReport = {
    testId: 'T-STA-004',
    tool: 'osv-scanner',
    toolVersion: osvVersion,
    lockfile: 'bun.lock',
    timestampUtc: new Date().toISOString(),
    counts: {
      total: summary.flat.length,
      critical: summary.critical.length,
      high: summary.high.length,
      moderate: summary.moderate.length,
      low: summary.low.length,
    },
    highOrCritical: summary.critical.length + summary.high.length,
    vulnerabilities: summary.flat,
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(finalReport, null, 2) + '\n', 'utf-8');

  assert.equal(summary.critical.length, 0, `Found ${summary.critical.length} CRITICAL vulnerabilities`);
  assert.equal(summary.high.length, 0, `Found ${summary.high.length} HIGH vulnerabilities`);
  console.log(
    `PASS [2/3]: osv-scanner on bun.lock -> CRITICAL=0, HIGH=0, MODERATE=${summary.moderate.length}, LOW=${summary.low.length}`
  );
  passed++;

  // 3. Red Proof: scan synthetic lockfile containing lodash@4.17.15 (known High/Critical CVEs) -> MUST detect High/Critical
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minadental-t-sta-004-'));
  const vulnLock = path.join(tmpDir, 'package-lock.json');
  try {
    fs.writeFileSync(
      vulnLock,
      JSON.stringify(
        {
          name: 'red-proof-vuln',
          version: '1.0.0',
          lockfileVersion: 3,
          packages: {
            '': { name: 'red-proof-vuln', version: '1.0.0', dependencies: { lodash: '4.17.15' } },
            'node_modules/lodash': { version: '4.17.15' },
          },
        },
        null,
        2
      ),
      'utf-8'
    );
    const redScan = runOsvScan(vulnLock);
    const redSummary = summarizeVulns(redScan.json);
    const redHighCrit = redSummary.critical.length + redSummary.high.length;
    assert.ok(redHighCrit > 0, 'osv-scanner MUST detect High/Critical CVEs in vulnerable lodash@4.17.15 mutant');
    fs.writeFileSync(
      path.join(ROOT, 'red_proof.log'),
      [
        '=== T-STA-004 RED PROOF: OSV-SCANNER DETECTION ON VULNERABLE lodash@4.17.15 ===',
        `Tool: ${osvVersion}`,
        `ExitCode: ${redScan.exitCode}`,
        `Detected: critical=${redSummary.critical.length}, high=${redSummary.high.length}, total=${redSummary.flat.length}`,
        ...redSummary.flat.slice(0, 10).map((v) => `  - ${v.pkg}@${v.version} [${v.severity}] ${v.id}: ${v.summary}`),
      ].join('\n') + '\n',
      'utf-8'
    );
    console.log(`PASS [3/3]: Red Proof confirmed (lodash@4.17.15 flagged high/critical=${redHighCrit}) & wrote red_proof.log.`);
    passed++;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
