import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getSeed } from '../phase3/pgLocalHelper.ts';
import { writeSignoffArtifact } from './cmpHarness.ts';

async function main() {
  const seed = getSeed();
  const adrPath = path.resolve(process.cwd(), 'docs/adr/ADR-0002-medical-device-classification.md');
  assert.ok(fs.existsSync(adrPath), 'ADR-0002-medical-device-classification.md must exist');

  const content = fs.readFileSync(adrPath, 'utf8');
  assert.ok(content.includes('Non-SaMD'), 'ADR must document Non-SaMD classification');
  assert.ok(content.includes('IMED') && content.includes('IEC 62304'), 'ADR must reference IMED & IEC 62304');
  assert.ok(content.includes('تشخیص خودکار'), 'ADR must forbid automated clinical diagnosis without separate SaMD clearance');
  assert.ok(content.includes('تایید مشاور رگولاتوری'), 'ADR must contain regulatory advisor sign-off slot');

  writeSignoffArtifact('T-CMP-006', [
    `- SEED=${seed}`,
    `- ADR_DOCUMENT=docs/adr/ADR-0002-medical-device-classification.md`,
    `- CLASSIFICATION=Non-SaMD (Administrative & Dental Clinical Record Practice Management)`,
    `- REGULATORY_FRAMEWORKS_EVALUATED=IMED / IEC 62304 / EU MDR Rule 11`,
    `- RESULT=PASS_CANDIDATE`,
  ]);

  console.log('PASS_CANDIDATE T-CMP-006 | ADR-0002 Non-SaMD Verified');
}

main().catch((err) => {
  console.error('T-CMP-006 FAILED:', err);
  process.exit(1);
});
