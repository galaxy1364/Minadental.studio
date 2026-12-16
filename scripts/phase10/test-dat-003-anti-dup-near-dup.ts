import assert from 'node:assert/strict';
import type { MigrationSourceDataset, NearDuplicateFinding, ExactDuplicateFinding } from '../../src/domain/dataMigration.ts';
import { generateValidNationalId } from '../phase3/pgLocalHelper.ts';
import { bootPhase10Harness, writeReconciliationArtifact } from './datHarness.ts';

async function main() {
  const h = await bootPhase10Harness('003_anti_dup_near_dup');

  try {
    const nidExisting = generateValidNationalId(h.seed + 301);
    const nidUnique = generateValidNationalId(h.seed + 302);
    const nidNear = generateValidNationalId(h.seed + 303);

    // Seed existing patient + appointment in target DB
    const pRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      label: 'SEED_EXISTING_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: `pat_existing_${h.seed}`,
          fileNumber: '7001',
          fullName: 'علی کریمی',
          phone: '09123456789',
          nationalId: nidExisting,
          birthYear: '1366',
        },
      },
    });
    assert.equal(pRes.status, 200);

    const source: MigrationSourceDataset = {
      batchId: `dup_batch_${h.seed}`,
      patients: [
        // 1. Exact duplicate by National ID & normalized phone (different source ID)
        {
          id: `src_exact_dup_${h.seed}`,
          fileNumber: '9901',
          fullName: 'علي كريمي', // Arabic yeh/kaf variant
          phone: '+989123456789',
          nationalId: nidExisting,
          birthYear: '1366',
          medicalAlerts: 'ندارد',
          notes: '',
          createdByUid: 'legacy',
        },
        // 2. Near-duplicate: Arabic ي/ك + ZWNJ + similar phone suffix + same birthYear
        {
          id: `src_near_dup_${h.seed}`,
          fileNumber: '9902',
          fullName: 'علي\u200c كريمي',
          phone: '09193456789', // last 7 digits 3456789 match 09123456789
          nationalId: nidNear,
          birthYear: '1366',
          medicalAlerts: 'ندارد',
          notes: '',
          createdByUid: 'legacy',
        },
        // 3. Truly unique new patient
        {
          id: `src_unique_${h.seed}`,
          fileNumber: '9903',
          fullName: 'مریم بهرامی',
          phone: '09351112299',
          nationalId: nidUnique,
          birthYear: '1374',
          medicalAlerts: 'ندارد',
          notes: '',
          createdByUid: 'legacy',
        },
      ],
      appointments: [],
      treatments: [],
      financials: [],
    };

    const res = await h.httpCall({
      method: 'POST',
      path: '/api/sql/migration/apply',
      token: h.tokens.admin,
      headers: { 'Idempotency-Key': `dat003-${h.seed}` },
      label: 'APPLY_WITH_DUPS',
      body: source,
    });
    assert.equal(res.status, 200);

    const json = res.json as {
      analysis: {
        exactDuplicates: ExactDuplicateFinding[];
        nearDuplicates: NearDuplicateFinding[];
        expectedTargetDeltaCounts: { patients: number };
      };
    };

    assert.equal(json.analysis.exactDuplicates.length, 1, 'Exact duplicate must be detected & blocked');
    assert.equal(json.analysis.exactDuplicates[0].sourceId, `src_exact_dup_${h.seed}`);
    assert.equal(json.analysis.nearDuplicates.length, 1, 'Near duplicate must be detected & reported');
    assert.equal(json.analysis.nearDuplicates[0].sourceId, `src_near_dup_${h.seed}`);
    assert.equal(json.analysis.expectedTargetDeltaCounts.patients, 2, 'Only near-dup + unique inserted; exact-dup skipped');

    writeReconciliationArtifact('T-DAT-003', [
      `EXACT_DUPLICATES_BLOCKED=${json.analysis.exactDuplicates.length}`,
      ...json.analysis.exactDuplicates.map(
        (d) => `  EXACT_DUP: source=${d.sourceId} -> matched=${d.matchedExistingId} (${d.reason})`
      ),
      `NEAR_DUPLICATES_REPORTED=${json.analysis.nearDuplicates.length}`,
      ...json.analysis.nearDuplicates.map(
        (n) =>
          `  NEAR_DUP: source=${n.sourceId} -> candidate=${n.matchedExistingId} reason=${n.reason} score=${n.similarityScore} [${n.sourceSummary} vs ${n.existingSummary}]`
      ),
      `INSERTED_NON_DUPLICATE_PATIENTS=${json.analysis.expectedTargetDeltaCounts.patients}`,
      `RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DAT-003 | EXACT_DUPS_BLOCKED=1 | NEAR_DUPS_REPORTED=1 | UNIQUE_INSERTED=${json.analysis.expectedTargetDeltaCounts.patients}`
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-DAT-003 FAILED:', err);
  process.exit(1);
});
