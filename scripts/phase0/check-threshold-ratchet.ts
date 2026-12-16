/**
 * Phase 0 CI Gate (T-ENV-004): Coverage & Mutation Threshold Ratchet + ADR Enforcement
 * Rejects any threshold drop below policy floors or below HEAD~1 thresholds.json.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface ThresholdsConfig {
  schemaVersion: number;
  minTestCount: number;
  minPlatformChecks: number;
  domainLineCoverageMin: number;
  totalLineCoverageMin: number;
  mutationScoreMin: number;
  retriesMax: number;
  adrPath: string;
  humanApprovalRequired: boolean;
}

const HARD_FLOORS = {
  domainLineCoverageMin: 80,
  totalLineCoverageMin: 60,
  mutationScoreMin: 80,
  retriesMax: 0,
};

function readPreviousThresholds(rootDir: string): ThresholdsConfig | null {
  try {
    const raw = execSync('git show HEAD~1:thresholds.json', {
      cwd: rootDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return JSON.parse(raw) as ThresholdsConfig;
  } catch {
    return null;
  }
}

function main() {
  const rootDir = process.cwd();
  const args = process.argv.slice(2);
  let targetFile = path.join(rootDir, 'thresholds.json');

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--file' && args[i + 1]) {
      targetFile = path.resolve(args[i + 1]);
      i++;
    }
  }

  const cfg = JSON.parse(fs.readFileSync(targetFile, 'utf-8')) as ThresholdsConfig;
  const errors: string[] = [];

  if (cfg.domainLineCoverageMin < HARD_FLOORS.domainLineCoverageMin) {
    errors.push(
      `THRESHOLD_VIOLATION: domainLineCoverageMin (${cfg.domainLineCoverageMin}) < floor (${HARD_FLOORS.domainLineCoverageMin})`
    );
  }
  if (cfg.totalLineCoverageMin < HARD_FLOORS.totalLineCoverageMin) {
    errors.push(
      `THRESHOLD_VIOLATION: totalLineCoverageMin (${cfg.totalLineCoverageMin}) < floor (${HARD_FLOORS.totalLineCoverageMin})`
    );
  }
  if (cfg.mutationScoreMin < HARD_FLOORS.mutationScoreMin) {
    errors.push(
      `THRESHOLD_VIOLATION: mutationScoreMin (${cfg.mutationScoreMin}) < floor (${HARD_FLOORS.mutationScoreMin})`
    );
  }
  if (cfg.retriesMax > HARD_FLOORS.retriesMax) {
    errors.push(`THRESHOLD_VIOLATION: retriesMax (${cfg.retriesMax}) > allowed (${HARD_FLOORS.retriesMax})`);
  }
  if (!cfg.humanApprovalRequired) {
    errors.push('THRESHOLD_VIOLATION: humanApprovalRequired must be true');
  }

  const adrFullPath = path.resolve(rootDir, cfg.adrPath || '');
  if (!cfg.adrPath || !fs.existsSync(adrFullPath) || fs.statSync(adrFullPath).size === 0) {
    errors.push(`ADR_VIOLATION: adrPath "${cfg.adrPath}" does not exist or is empty`);
  }

  const prev = readPreviousThresholds(rootDir);
  if (prev) {
    if (cfg.domainLineCoverageMin < prev.domainLineCoverageMin) {
      errors.push(`RATCHET_DROP: domainLineCoverageMin dropped ${prev.domainLineCoverageMin} -> ${cfg.domainLineCoverageMin}`);
    }
    if (cfg.totalLineCoverageMin < prev.totalLineCoverageMin) {
      errors.push(`RATCHET_DROP: totalLineCoverageMin dropped ${prev.totalLineCoverageMin} -> ${cfg.totalLineCoverageMin}`);
    }
    if (cfg.mutationScoreMin < prev.mutationScoreMin) {
      errors.push(`RATCHET_DROP: mutationScoreMin dropped ${prev.mutationScoreMin} -> ${cfg.mutationScoreMin}`);
    }
  }

  console.log(
    `Threshold Ratchet: domainCov=${cfg.domainLineCoverageMin}%, totalCov=${cfg.totalLineCoverageMin}%, mutation=${cfg.mutationScoreMin}%, retriesMax=${cfg.retriesMax}, adr=${cfg.adrPath}`
  );

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(err);
    }
    process.exit(1);
  }

  console.log('PASS: Coverage & Mutation threshold ratchet and ADR reference verified.');
}

main();
