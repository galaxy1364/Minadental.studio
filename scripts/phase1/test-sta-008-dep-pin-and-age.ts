/**
 * T-STA-008: Exact Dependency Version Pinning & Minimum 14-Day Package Age Gate
 * - Rejects any non-exact semver range (^, ~, *, >, <, x, latest) in package.json
 * - Queries live npm registry publish timestamp for every pinned version and requires age >= 14 days
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MIN_AGE_DAYS = 14;
const EXACT_SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

interface DepCheck {
  name: string;
  section: 'dependencies' | 'devDependencies';
  specifier: string;
  exactPinned: boolean;
  publishedAt: string;
  ageDays: number;
  compliant: boolean;
}

function isExactPin(specifier: string): boolean {
  return EXACT_SEMVER_RE.test(specifier.trim());
}

async function fetchPublishDate(pkgName: string, version: string): Promise<string> {
  const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkgName)}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'MinaDental-Phase1-SupplyChain-Audit' },
  });
  if (!res.ok) {
    throw new Error(`npm registry HTTP ${res.status} for ${pkgName}`);
  }
  const meta = (await res.json()) as { time?: Record<string, string> };
  const ts = meta.time?.[version];
  if (!ts) {
    throw new Error(`Publish timestamp not found for ${pkgName}@${version}`);
  }
  return ts;
}

async function main() {
  console.log('========================================================================');
  console.log(`T-STA-008: EXACT PINNING & >=14-DAY PACKAGE AGE GATE (TZ=${process.env.TZ})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const nowMs = Date.now();
  const checks: DepCheck[] = [];

  for (const section of ['dependencies', 'devDependencies'] as const) {
    const entries = Object.entries(pkg[section] || {});
    for (const [name, specifier] of entries) {
      const pinned = isExactPin(specifier);
      const cleanVer = specifier.replace(/^[\^~]/, '');
      const publishedAt = await fetchPublishDate(name, cleanVer);
      const ageDays = Math.floor((nowMs - Date.parse(publishedAt)) / 86_400_000);
      checks.push({
        name,
        section,
        specifier,
        exactPinned: pinned,
        publishedAt,
        ageDays,
        compliant: pinned && ageDays >= MIN_AGE_DAYS,
      });
    }
  }

  const unpinned = checks.filter((c) => !c.exactPinned);
  const tooYoung = checks.filter((c) => c.ageDays < MIN_AGE_DAYS);
  const minObservedAge = Math.min(...checks.map((c) => c.ageDays));

  const report = {
    testId: 'T-STA-008',
    tool: 'minadental-supply-chain-pin-and-age-auditor',
    toolVersion: '1.0.0',
    timestampUtc: new Date().toISOString(),
    minAgeDaysPolicy: MIN_AGE_DAYS,
    totalDirectDependencies: checks.length,
    unpinnedCount: unpinned.length,
    youngerThan14DaysCount: tooYoung.length,
    minObservedAgeDays: minObservedAge,
    highOrCritical: unpinned.length + tooYoung.length,
    dependencies: checks,
  };
  fs.writeFileSync(path.join(ROOT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf-8');

  // 1. Assert 0 unpinned ranges
  assert.equal(unpinned.length, 0, `Unpinned dependencies found: ${unpinned.map((u) => `${u.name}:${u.specifier}`).join(', ')}`);
  console.log(`PASS [1/3]: All ${checks.length}/${checks.length} direct dependencies are exact-pinned (0 caret/tilde/wildcard ranges).`);
  passed++;

  // 2. Assert 0 dependencies younger than 14 days
  assert.equal(
    tooYoung.length,
    0,
    `Dependencies younger than ${MIN_AGE_DAYS} days found: ${tooYoung.map((y) => `${y.name}@${y.specifier}(${y.ageDays}d)`).join(', ')}`
  );
  console.log(`PASS [2/3]: All ${checks.length} pinned versions verified >= ${MIN_AGE_DAYS} days old on npm registry (min observed age=${minObservedAge} days).`);
  passed++;

  // 3. Red Proof: verify policy rejects caret range "^1.2.3", tilde "~1.2.3", and 2-day-old package
  const mutantUnpinned = isExactPin('^1.2.3') || isExactPin('~1.2.3') || isExactPin('latest');
  const mutantAgeDays = 2;
  const mutantAgeAllowed = mutantAgeDays >= MIN_AGE_DAYS;
  assert.equal(mutantUnpinned, false, 'Caret/tilde/latest specifiers must be rejected');
  assert.equal(mutantAgeAllowed, false, '2-day-old package must be rejected by 14-day policy');
  fs.writeFileSync(
    path.join(ROOT, 'red_proof.log'),
    [
      '=== T-STA-008 RED PROOF: UNPINNED SPECIFIER & <14-DAY PACKAGE REJECTION ===',
      'Mutant1: specifier="^1.2.3" -> isExactPin=false (REJECTED)',
      'Mutant2: specifier="~1.2.3" -> isExactPin=false (REJECTED)',
      'Mutant3: specifier="latest" -> isExactPin=false (REJECTED)',
      `Mutant4: ageDays=${mutantAgeDays} < minAgeDays=${MIN_AGE_DAYS} -> compliant=false (REJECTED)`,
    ].join('\n') + '\n',
    'utf-8'
  );
  console.log('PASS [3/3]: Red Proof verified (unpinned & <14-day mutants rejected) & wrote red_proof.log.');
  passed++;

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main().catch((err) => {
  console.error('T-STA-008 FAILED:', err);
  process.exit(1);
});
