/**
 * T-STA-007: Dependency License Policy Compliance Audit
 * Scans every installed direct & transitive package in node_modules/ against an explicit commercial-safe license policy.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const ALLOWED_LICENSES = new Set([
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'MPL-2.0',
  'CC-BY-4.0',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'Python-2.0',
]);

interface PkgLicenseEntry {
  pkg: string;
  license: string;
  compliant: boolean;
}

function isLicenseCompliant(expr: string): boolean {
  const cleaned = expr.replace(/[()]/g, '').trim();
  if (!cleaned || cleaned === 'UNKNOWN') return false;
  if (/\b(?:AGPL|GPL|LGPL|SSPL|EUPL|BUSL|CPAL)\b/i.test(cleaned)) return false;
  // Support OR expressions (at least one allowed) and AND expressions (all allowed)
  if (/\s+OR\s+/.test(cleaned)) {
    return cleaned.split(/\s+OR\s+/).some((part) => ALLOWED_LICENSES.has(part.trim()));
  }
  if (/\s+AND\s+/.test(cleaned)) {
    return cleaned.split(/\s+AND\s+/).every((part) => ALLOWED_LICENSES.has(part.trim()));
  }
  return ALLOWED_LICENSES.has(cleaned);
}

function extractLicense(pkgJson: Record<string, unknown>): string {
  if (typeof pkgJson.license === 'string') return pkgJson.license.trim();
  if (pkgJson.license && typeof pkgJson.license === 'object' && 'type' in pkgJson.license) {
    const t = (pkgJson.license as { type?: unknown }).type;
    if (typeof t === 'string') return t.trim();
  }
  if (Array.isArray(pkgJson.licenses)) {
    const list = pkgJson.licenses
      .map((item) => (typeof item === 'string' ? item : (item as { type?: string })?.type || ''))
      .filter(Boolean);
    if (list.length > 0) return list.join(' OR ');
  }
  return 'UNKNOWN';
}

function scanAllLicenses(rootDir: string): PkgLicenseEntry[] {
  const seen = new Map<string, PkgLicenseEntry>();
  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.name.startsWith('@')) {
        walk(full);
        continue;
      }
      const pj = path.join(full, 'package.json');
      if (fs.existsSync(pj)) {
        const parsed = JSON.parse(fs.readFileSync(pj, 'utf-8')) as Record<string, unknown>;
        const name = String(parsed.name || entry.name);
        const ver = String(parsed.version || '0.0.0');
        const key = `${name}@${ver}`;
        if (!seen.has(key)) {
          const lic = extractLicense(parsed);
          seen.set(key, { pkg: key, license: lic, compliant: isLicenseCompliant(lic) });
        }
      }
      const nested = path.join(full, 'node_modules');
      if (fs.existsSync(nested)) walk(nested);
    }
  }
  walk(path.join(rootDir, 'node_modules'));
  return Array.from(seen.values()).sort((a, b) => a.pkg.localeCompare(b.pkg));
}

function main() {
  console.log('========================================================================');
  console.log(`T-STA-007: DEPENDENCY LICENSE POLICY AUDIT (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  // 1. Scan all installed packages
  const entries = scanAllLicenses(ROOT);
  assert.ok(entries.length >= 100, `Expected >= 100 packages scanned, got ${entries.length}`);
  const summaryCounts: Record<string, number> = {};
  for (const e of entries) {
    summaryCounts[e.license] = (summaryCounts[e.license] || 0) + 1;
  }
  const violations = entries.filter((e) => !e.compliant);

  const report = {
    testId: 'T-STA-007',
    tool: 'minadental-license-policy-auditor',
    toolVersion: '1.0.0',
    timestampUtc: new Date().toISOString(),
    allowedLicenses: Array.from(ALLOWED_LICENSES).sort(),
    totalPackagesScanned: entries.length,
    highOrCritical: violations.length,
    violations,
    licenseCounts: summaryCounts,
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');

  assert.equal(violations.length, 0, `Disallowed licenses detected: ${JSON.stringify(violations.slice(0, 10))}`);
  console.log(`PASS [1/3]: Scanned ${entries.length} installed packages across ${Object.keys(summaryCounts).length} licenses -> 0 policy violations.`);
  passed++;

  // 2. Verify zero copyleft (GPL/AGPL/SSPL) present
  assert.ok(!entries.some((e) => /GPL|AGPL|SSPL/i.test(e.license)), 'Zero copyleft licenses permitted');
  console.log('PASS [2/3]: Confirmed 0 GPL/AGPL/SSPL/UNKNOWN packages.');
  passed++;

  // 3. Red Proof: policy checker rejects GPL-3.0-only, AGPL-3.0, and UNKNOWN
  const mutants = ['GPL-3.0-only', 'AGPL-3.0-or-later', 'SSPL-1.0', 'UNKNOWN'];
  const rejected = mutants.filter((m) => !isLicenseCompliant(m));
  assert.equal(rejected.length, mutants.length, 'All disallowed license mutants must be rejected');
  fs.writeFileSync(
    path.join(ROOT, 'red_proof.log'),
    [
      '=== T-STA-007 RED PROOF: DISALLOWED LICENSE POLICY REJECTION ===',
      ...rejected.map((m) => `  REJECTED_AS_EXPECTED: ${m} -> compliant=false`),
    ].join('\n') + '\n',
    'utf-8'
  );
  console.log(`PASS [3/3]: Red Proof verified (${rejected.length}/${mutants.length} disallowed licenses rejected) & wrote red_proof.log.`);
  passed++;

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
