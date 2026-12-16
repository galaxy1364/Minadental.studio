/**
 * Phase 0 CI Gate (T-ENV-010): Timezone (TZ=Asia/Tehran) & Deterministic TEST_SEED Verification
 */
import fs from 'node:fs';
import path from 'node:path';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function main() {
  const rootDir = process.cwd();
  const errors: string[] = [];

  const envTz = process.env.TZ;
  const resolvedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const envSeed = process.env.TEST_SEED;

  if (envTz !== 'Asia/Tehran') {
    errors.push(`TZ_VIOLATION: process.env.TZ must be "Asia/Tehran", got "${envTz ?? 'UNSET'}"`);
  }
  if (resolvedTz !== 'Asia/Tehran') {
    errors.push(`TZ_VIOLATION: Intl resolved timeZone must be "Asia/Tehran", got "${resolvedTz}"`);
  }
  if (!envSeed || !/^\d{4,12}$/.test(envSeed)) {
    errors.push(`SEED_VIOLATION: process.env.TEST_SEED must be a fixed numeric seed (4-12 digits), got "${envSeed ?? 'UNSET'}"`);
  }

  // Verify deterministic PRNG repeatability with TEST_SEED
  const numericSeed = Number(envSeed || '0');
  const seqA = Array.from({ length: 5 }, mulberry32(numericSeed)).map((n) => n.toFixed(8));
  const seqB = Array.from({ length: 5 }, mulberry32(numericSeed)).map((n) => n.toFixed(8));
  if (seqA.join(',') !== seqB.join(',')) {
    errors.push('SEED_VIOLATION: Seeded PRNG produced non-deterministic output');
  }

  // Verify CI workflow defines TZ: Asia/Tehran and TEST_SEED
  const wfPath = path.join(rootDir, '.github', 'workflows', 'release-platforms.yml');
  const wf = fs.readFileSync(wfPath, 'utf-8');
  if (!/TZ:\s*['"]?Asia\/Tehran['"]?/.test(wf)) {
    errors.push('CI_VIOLATION: .github/workflows/release-platforms.yml missing TZ: Asia/Tehran');
  }
  if (!/TEST_SEED:\s*['"]?\d+['"]?/.test(wf)) {
    errors.push('CI_VIOLATION: .github/workflows/release-platforms.yml missing TEST_SEED');
  }

  console.log(
    `TZ & Seed Check: env.TZ=${envTz ?? 'UNSET'}, resolvedTZ=${resolvedTz}, TEST_SEED=${envSeed ?? 'UNSET'}, sample=${seqA[0]}`
  );

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(err);
    }
    process.exit(1);
  }

  console.log('PASS: TZ=Asia/Tehran and fixed deterministic TEST_SEED verified across runtime and CI.');
}

main();
