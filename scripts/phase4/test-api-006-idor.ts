import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed, runPsqlSql } from '../phase3/pgLocalHelper.ts';

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_006_idor');

  try {
    const ownPatientId = `pat_own_${seed}`;
    const foreignPatientId = `pat_foreign_clinic_b_${seed}`;
    const ownNid = generateValidNationalId(seed + 601);
    const foreignNid = generateValidNationalId(seed + 602);

    // 1. Create legitimate patient in current clinic via API
    const createOwn = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'SEED_OWN_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: ownPatientId,
          fileNumber: '4006',
          fullName: 'بیمار کلینیک اصلی',
          phone: '09127770001',
          nationalId: ownNid,
        },
      },
    });
    assert.equal(createOwn.status, 200);

    // 2. Directly insert a foreign-tenant patient in another clinic_id to simulate cross-tenant IDOR probing
    runPsqlSql(
      harness.dbName,
      `
      INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, is_locked)
      VALUES ('${foreignPatientId}', 'clinic_other_tenant', '9999', 'بیمار محرمانه کلینیک دیگر', '09129990009', '${foreignNid}', TRUE);
      `
    );

    // 3. URL IDOR Probing against foreign-tenant & nonexistent patient IDs -> MUST return 404 with ZERO data leak
    const idorGetPaths = [
      `/api/sql/patients/${foreignPatientId}/dossier`,
      `/api/sql/patients/${foreignPatientId}/history`,
      `/api/sql/patients/${foreignPatientId}/attachments`,
      `/api/sql/patients/${foreignPatientId}/consents`,
      `/api/sql/patients/nonexistent_idor_999/dossier`,
      `/api/sql/patients/nonexistent_idor_999/history`,
      `/api/sql/patients/nonexistent_idor_999/attachments`,
      `/api/sql/patients/nonexistent_idor_999/consents`,
    ];
    for (const p of idorGetPaths) {
      const res = await harness.httpCall({
        method: 'GET',
        path: p,
        token: harness.tokens.admin,
        label: 'IDOR_URL_PROBE_404',
      });
      assert.equal(res.status, 404, `IDOR URL probe ${p} MUST return 404 (got ${res.status}): ${res.bodyText}`);
      assert.ok(!res.bodyText.includes('کلینیک دیگر'), `Foreign tenant data leaked on ${p}!`);
    }

    // 4. URL IDOR Write Probe: attaching imaging to foreign-tenant patient -> MUST return 404
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const idorAttWrite = await harness.httpCall({
      method: 'POST',
      path: `/api/sql/patients/${foreignPatientId}/attachments`,
      token: harness.tokens.admin,
      label: 'IDOR_FOREIGN_ATTACH_WRITE',
      body: {
        id: `att_idor_${seed}`,
        title: 'تلاش نفوذ پیوست',
        dataUrl: tinyPng,
        dateKey: '1405-09-23',
      },
    });
    assert.equal(idorAttWrite.status, 404, `Foreign patient attachment write must return 404 (got ${idorAttWrite.status})`);

    // 5. Body IDOR Tampering: injecting foreign clinicId in entity upsert body -> MUST return 403
    const crossTenantBody = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'IDOR_BODY_CLINIC_TAMPER',
      body: {
        entityType: 'patient',
        record: {
          id: foreignPatientId,
          clinicId: 'clinic_other_tenant',
          fileNumber: '9999',
          fullName: 'تلاش بازنویسی کلینیک دیگر',
          phone: '09120000000',
        },
      },
    });
    assert.equal(crossTenantBody.status, 403, `Body clinicId tampering must return 403 (got ${crossTenantBody.status})`);

    // 6. Horizontal/Vertical Privilege Escalation via ID tampering in body/URL:
    // 6a. Secretary attempting to change Admin password by targeting staffId='st_admin' -> 403
    const secPwdTamper = await harness.httpCall({
      method: 'POST',
      path: '/api/auth/staff-password',
      token: harness.tokens.secretary,
      label: 'IDOR_SEC_CHANGE_ADMIN_PWD',
      body: { staffId: 'st_admin', newPassword: 'HackedPassword123!' },
    });
    assert.equal(secPwdTamper.status, 403, 'Secretary targeting admin staffId password must get 403');

    // 6b. Doctor attempting to delete patient by ID -> 403
    const docDeletePat = await harness.httpCall({
      method: 'DELETE',
      path: `/api/sql/entity/patient/${ownPatientId}`,
      token: harness.tokens.doctor,
      label: 'IDOR_DOC_DELETE_PATIENT',
    });
    assert.equal(docDeletePat.status, 403, 'Doctor deleting patient by ID must get 403');

    // 6c. Secretary attempting to overwrite locked patient record by ID -> 403
    const secEditLocked = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.secretary,
      label: 'IDOR_SEC_OVERWRITE_LOCKED_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: ownPatientId,
          fileNumber: '4006',
          fullName: 'تلاش تغییر غیرمجاز پرونده قفل‌شده',
          phone: '09127770001',
          nationalId: ownNid,
        },
      },
    });
    assert.equal(secEditLocked.status, 403, 'Secretary modifying locked patient must get 403');

    // 6d. Admin attempting to deactivate owner account by targeting st_admin -> 403
    const ownerDeactivate = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'IDOR_DEACTIVATE_OWNER',
      body: {
        entityType: 'staff',
        record: {
          id: 'st_admin',
          name: 'دکتر مهدی امیری',
          email: 'mehdi.amiri19851364@gmail.com',
          role: 'secretary',
          shareModel: 'percentage',
          sharePercent: 0,
          active: false,
        },
      },
    });
    assert.equal(ownerDeactivate.status, 403, 'Demoting/deactivating clinic owner must get 403');

    // 6e. Nonexistent tax invoice correction/cancellation -> 404
    const tax404 = await harness.httpCall({
      method: 'POST',
      path: '/api/sql/tax-invoices/tax_nonexistent_999/cancel',
      token: harness.tokens.admin,
      label: 'IDOR_TAX_404',
      body: {},
    });
    assert.equal(tax404.status, 404, 'Nonexistent tax invoice cancel must return 404');

    // Verify DB state proves BOTH own patient and foreign patient were NEVER modified
    const verifyOut = runPsqlSql(
      harness.dbName,
      `SELECT id, clinic_id, full_name FROM patients ORDER BY id;`
    );
    assert.ok(verifyOut.stdout.includes('بیمار کلینیک اصلی'), 'Own patient name must remain intact');
    assert.ok(verifyOut.stdout.includes('بیمار محرمانه کلینیک دیگر'), 'Foreign tenant patient must remain untouched');
    assert.ok(!verifyOut.stdout.includes('تلاش تغییر غیرمجاز'), 'Tampered value must NOT exist in DB');

    harness.writeRedProof([
      `[RED-PROOF T-API-006] 8 URL IDOR probes on foreign/nonexistent IDs returned HTTP 404 with 0 data leaked.`,
      `[RED-PROOF T-API-006] Foreign attachment write returned HTTP 404.`,
      `[RED-PROOF T-API-006] Cross-tenant clinicId body injection returned HTTP 403.`,
      `[RED-PROOF T-API-006] Privilege tampering (secretary->admin password, doctor->delete, secretary->locked patient, owner->deactivate) ALL returned HTTP 403.`,
    ]);
    harness.flushTranscript('T-API-006 IDOR URL & Body ID Tampering Verification (403/404)');
    harness.dumpDbAfter(
      `SELECT id, clinic_id, full_name, is_locked FROM patients ORDER BY id;
       SELECT id, role, active FROM staff_members ORDER BY id;`
    );

    console.log(
      `PASS_CANDIDATE T-API-006 | URL_IDOR_404_CHECKS=10 | BODY_PRIVILEGE_403_CHECKS=5 | FOREIGN_ROWS_LEAKED=0 | TARGET_ROWS_INTACT=true`
    );
  } finally {
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-006 FAILED:', err);
  process.exit(1);
});
