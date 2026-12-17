import assert from 'node:assert/strict';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase11Harness, writeSignoffArtifact } from './cmpHarness.ts';

async function main() {
  const h = await bootPhase11Harness('004_read_audit');

  try {
    const patId = `pat_ra_${h.seed}`;
    const pRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_PATIENT_FOR_READ_AUDIT',
      body: {
        entityType: 'patient',
        record: {
          id: patId,
          fileNumber: '6201',
          fullName: 'کیان رضایی',
          phone: '09129994455',
          nationalId: generateValidNationalId(h.seed + 601),
          birthYear: '1368',
        },
      },
    });
    assert.equal(pRes.status, 200);

    // 1. Doctor views dossier -> MUST record READ_PATIENT_DOSSIER in audit_logs + hash chain
    const docDossier = await h.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${patId}/dossier`,
      token: h.tokens.doctor,
      label: 'DOCTOR_READ_DOSSIER',
    });
    assert.equal(docDossier.status, 200);

    // 2. Secretary views attachments & consents -> MUST record READ_PATIENT_ATTACHMENTS & READ_PATIENT_CONSENTS
    const secAtt = await h.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${patId}/attachments`,
      token: h.tokens.secretary,
      label: 'SECRETARY_READ_ATTACHMENTS',
    });
    assert.equal(secAtt.status, 200);

    const adminCon = await h.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${patId}/consents`,
      token: h.tokens.admin,
      label: 'ADMIN_READ_CONSENTS',
    });
    assert.equal(adminCon.status, 200);

    const adminHist = await h.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${patId}/history`,
      token: h.tokens.admin,
      label: 'ADMIN_READ_HISTORY',
    });
    assert.equal(adminHist.status, 200);

    // 3. Query Read Audit trail as Admin -> verify all 4 READ_PATIENT_* events recorded
    const raRes = await h.httpCall({
      method: 'GET',
      path: `/api/sql/compliance/read-audits?patientId=${encodeURIComponent(patId)}`,
      token: h.tokens.admin,
      label: 'LIST_READ_AUDITS',
    });
    assert.equal(raRes.status, 200);
    const items = (raRes.json as { items: Array<{ action: string; actorEmail: string; entityId: string }> }).items;
    const actions = new Set(items.map((x) => x.action));
    assert.ok(actions.has('READ_PATIENT_DOSSIER'));
    assert.ok(actions.has('READ_PATIENT_ATTACHMENTS'));
    assert.ok(actions.has('READ_PATIENT_CONSENTS'));
    assert.ok(actions.has('READ_PATIENT_HISTORY'));

    // 4. RBAC check: Doctor cannot inspect full read-audit endpoint (403)
    const docRaRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/compliance/read-audits',
      token: h.tokens.doctor,
      label: 'RBAC_DOCTOR_READ_AUDITS_403',
    });
    assert.equal(docRaRes.status, 403);

    // 5. Verify tamper-evident audit hash chain integrity across all read audit inserts
    const chainRes = await h.httpCall({
      method: 'GET',
      path: '/api/sql/audit/verify-chain',
      token: h.tokens.admin,
      label: 'VERIFY_AUDIT_CHAIN_AFTER_READS',
    });
    assert.equal(chainRes.status, 200);
    const chainJson = chainRes.json as { valid: boolean; checkedCount: number };
    assert.equal(chainJson.valid, true);
    assert.ok(chainJson.checkedCount >= 4);

    writeSignoffArtifact('T-CMP-004', [
      `- PATIENT_ID=${patId}`,
      `- RECORDED_READ_AUDIT_ACTIONS=${Array.from(actions).join(', ')} (count=${items.length})`,
      `- AUDIT_HASH_CHAIN_VALID=${chainJson.valid} (checkedCount=${chainJson.checkedCount})`,
      `- RBAC_DOCTOR_QUERY_BLOCKED=${docRaRes.status}`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-CMP-004 | READ_AUDIT_COUNT=${items.length} | CHAIN_VALID=${chainJson.valid} | RBAC_403=true`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-CMP-004 FAILED:', err);
  process.exit(1);
});
