import { bootPhase4ApiHarness } from '../phase4/apiTestHarness.ts';
import { getSeed, writeArtifact } from '../phase3/pgLocalHelper.ts';

export async function bootPhase10Harness(slug: string) {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness(`dat_${slug}`);
  return {
    ...harness,
    seed,
  };
}

export function writeReconciliationArtifact(testId: string, lines: string[]): void {
  const seed = getSeed();
  const header = [
    `# MinaDental Phase 10 Data & Financial Reconciliation Proof (${testId})`,
    `# TZ=${process.env.TZ || 'Asia/Tehran'} TEST_SEED=${seed}`,
    `# GENERATED_UTC=${new Date().toISOString()}`,
    '',
  ];
  writeArtifact('reconciliation.txt', `${[...header, ...lines].join('\n')}\n`);
}
