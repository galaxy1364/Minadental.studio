/**
 * Phase 0 CI Gate (T-ENV-003): Test Count Non-Regression Ratchet
 * Fails if registered test count drops below thresholds.json.minTestCount OR below HEAD~1.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface ThresholdsConfig {
  minTestCount: number;
}

function countTestsInSource(sourceText: string): number {
  const matches = sourceText.match(/await\s+test\(\s*['"`][A-Z0-9-]+['"`]/g);
  return matches ? matches.length : 0;
}

function getPreviousCommitTestCount(rootDir: string, relFile: string): number | null {
  try {
    const prevSource = execSync(`git show HEAD~1:${relFile}`, {
      cwd: rootDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return countTestsInSource(prevSource);
  } catch {
    return null;
  }
}

function main() {
  const rootDir = process.cwd();
  const args = process.argv.slice(2);
  let auditFile = path.join(rootDir, 'scripts', 'run-domain-audit-tests.ts');
  let thresholdsFile = path.join(rootDir, 'thresholds.json');

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--audit-file' && args[i + 1]) {
      auditFile = path.resolve(args[i + 1]);
      i++;
    } else if (args[i] === '--thresholds' && args[i + 1]) {
      thresholdsFile = path.resolve(args[i + 1]);
      i++;
    }
  }

  const thresholds = JSON.parse(fs.readFileSync(thresholdsFile, 'utf-8')) as ThresholdsConfig;
  const currentSource = fs.readFileSync(auditFile, 'utf-8');
  const currentCount = countTestsInSource(currentSource);
  const prevCount = getPreviousCommitTestCount(rootDir, 'scripts/run-domain-audit-tests.ts');

  console.log(
    `Test Count Ratchet: current=${currentCount}, thresholds.minTestCount=${thresholds.minTestCount}, HEAD~1=${prevCount ?? 'N/A'}`
  );

  let failed = false;
  if (currentCount < thresholds.minTestCount) {
    console.error(
      `RATCHET_VIOLATION: current test count (${currentCount}) < thresholds.json minTestCount (${thresholds.minTestCount})`
    );
    failed = true;
  }
  if (prevCount !== null && currentCount < prevCount) {
    console.error(
      `RATCHET_VIOLATION: current test count (${currentCount}) < previous commit HEAD~1 count (${prevCount})`
    );
    failed = true;
  }

  if (failed) {
    process.exit(1);
  }

  console.log('PASS: Test count ratchet satisfied without regression.');
}

main();
