import fs from 'node:fs';
import path from 'node:path';
import { getSeed } from '../phase3/pgLocalHelper.ts';
import { bootPhase4ApiHarness, type Phase4Harness } from '../phase4/apiTestHarness.ts';

export async function bootPhase11Harness(slug: string): Promise<Phase4Harness & { seed: number }> {
  const seed = getSeed();
  const h = await bootPhase4ApiHarness(`p11_${slug}_${seed}`);
  return Object.assign(h, { seed });
}

export function writeSignoffArtifact(testId: string, lines: string[]): string {
  const target = path.resolve(process.cwd(), 'signoff.md');
  const content = [
    `# MinaDental Phase 11 Compliance Governance & Sign-Off Evidence (${testId})`,
    `# TZ=${process.env.TZ || 'Asia/Tehran'} | TEST_SEED=${getSeed()}`,
    `# GENERATED_UTC=${new Date().toISOString()}`,
    '',
    ...lines,
    '',
    `## Human Reviewer Sign-Off Slot (${testId})`,
    `- Reviewed by: @galaxy1364 / Compliance Owner`,
    `- Automated Verification Status: PASS_CANDIDATE`,
    `- Signature / Approval Date (Asia/Tehran): _______________________`,
    '',
  ].join('\n');
  fs.writeFileSync(target, content, 'utf8');
  return target;
}
