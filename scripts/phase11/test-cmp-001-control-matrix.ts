import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { ControlMatrixDocument, ControlMatrixVerificationResult } from '../../src/domain/compliance.ts';
import { bootPhase11Harness, writeSignoffArtifact } from './cmpHarness.ts';

async function main() {
  const h = await bootPhase11Harness('001_control_matrix');

  try {
    // 1. Live server verification of docs/compliance/control-matrix.json
    const okRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/control-matrix/verify',
      token: h.tokens.admin,
      label: 'VERIFY_CONTROL_MATRIX',
      body: {},
    });
    assert.equal(okRes.status, 200, `Expected 200 for valid control matrix, got ${okRes.status}: ${okRes.bodyText}`);
    const okJson = okRes.json as { ok: boolean; verification: ControlMatrixVerificationResult };
    assert.equal(okJson.ok, true);
    assert.ok(okJson.verification.totalControls >= 15);
    assert.equal(okJson.verification.orphanControls.length, 0);
    assert.equal(okJson.verification.missingFileRefs.length, 0);

    // 2. Red Proof: Injecting an unreferenced (orphan) control or missing file ref MUST fail (422)
    const rawMatrix = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'docs/compliance/control-matrix.json'), 'utf8')
    ) as ControlMatrixDocument;
    const tamperedMatrix: ControlMatrixDocument = {
      ...rawMatrix,
      controls: [
        ...rawMatrix.controls,
        {
          controlId: 'CTRL-ORPHAN-99',
          domain: 'Test Orphan',
          title: 'Unreferenced Control Should Fail',
          standardRef: 'T-CMP-001 Red Proof',
          testIds: [],
          ciJobs: [],
          artifactPaths: [],
          ownerRole: 'None',
        },
        {
          controlId: 'CTRL-BROKEN-REF-100',
          domain: 'Broken Path',
          title: 'Missing Artifact Ref Should Fail',
          standardRef: 'T-CMP-001 Red Proof',
          testIds: ['T-NONE-999'],
          ciJobs: ['none'],
          artifactPaths: ['nonexistent/missing-control-doc.md'],
          ownerRole: 'None',
        },
      ],
    };

    const failRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/control-matrix/verify',
      token: h.tokens.admin,
      label: 'RED_PROOF_ORPHAN_CONTROL',
      body: { matrix: tamperedMatrix },
    });
    assert.equal(failRes.status, 422, 'Orphan control & broken ref MUST fail with 422');
    const failJson = failRes.json as { ok: boolean; verification: ControlMatrixVerificationResult };
    assert.equal(failJson.ok, false);
    assert.ok(failJson.verification.orphanControls.includes('CTRL-ORPHAN-99'));
    assert.ok(
      failJson.verification.missingFileRefs.some((m) => m.controlId === 'CTRL-BROKEN-REF-100')
    );

    // 3. RBAC check: Doctor cannot verify/alter compliance matrix
    const docRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/control-matrix/verify',
      token: h.tokens.doctor,
      label: 'RBAC_DOCTOR_FORBIDDEN',
      body: {},
    });
    assert.equal(docRes.status, 403);

    writeSignoffArtifact('T-CMP-001', [
      `- TOTAL_CONTROLS_VERIFIED=${okJson.verification.totalControls}`,
      `- ORPHAN_CONTROLS=0`,
      `- MISSING_FILE_REFS=0`,
      `- RED_PROOF_ORPHAN_REJECTED_STATUS=${failRes.status} (detected CTRL-ORPHAN-99 & CTRL-BROKEN-REF-100)`,
      `- RBAC_NON_ADMIN_STATUS=${docRes.status}`,
      `- SOURCE_MATRIX=docs/compliance/control-matrix.json`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-CMP-001 | CONTROLS=${okJson.verification.totalControls} | ORPHANS=0 | RED_PROOF=422`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-CMP-001 FAILED:', err);
  process.exit(1);
});
