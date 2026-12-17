import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bootPhase11Harness, writeSignoffArtifact } from './cmpHarness.ts';

async function main() {
  const h = await bootPhase11Harness('005_reg_integrations');

  try {
    const docPath = path.resolve(process.cwd(), 'docs/compliance/REGULATORY_INTEGRATIONS_STATUS.md');
    assert.ok(fs.existsSync(docPath), 'REGULATORY_INTEGRATIONS_STATUS.md must exist');
    const docText = fs.readFileSync(docPath, 'utf8');
    assert.ok(docText.includes('مودیان'));
    assert.ok(docText.includes('سپاس') && docText.includes('دیتاس'));
    assert.ok(docText.includes('منتفی'));

    const res = await h.httpCall({
      method: 'GET',
      path: '/api/sql/compliance/summary',
      token: h.tokens.admin,
      label: 'COMPLIANCE_SUMMARY',
    });
    assert.equal(res.status, 200);
    const json = res.json as {
      integrations: Array<{ systemId: string; status: string; statusLabelFa: string }>;
      controlMatrix: { passed: boolean; totalControls: number };
    };
    assert.equal(json.controlMatrix.passed, true);

    const moadian = json.integrations.find((x) => x.systemId === 'moadian');
    const sepas = json.integrations.find((x) => x.systemId === 'sepas_ditas');
    assert.ok(moadian && moadian.status === 'VERIFIED');
    assert.ok(sepas && sepas.status === 'DESCOPED_OUTPATIENT_OFFICE' && sepas.statusLabelFa.includes('منتفی'));

    writeSignoffArtifact('T-CMP-005', [
      `- MOADIAN_STATUS=${moadian.status} (${moadian.statusLabelFa})`,
      `- SEPAS_DITAS_STATUS=${sepas.status} (${sepas.statusLabelFa})`,
      `- DOC_VERIFIED=docs/compliance/REGULATORY_INTEGRATIONS_STATUS.md`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-CMP-005 | MOADIAN=${moadian.status} | SEPAS_DITAS=${sepas.status}`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-CMP-005 FAILED:', err);
  process.exit(1);
});
