import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pool } from '../src/db/index.ts';
import {
  CLINIC_ID,
  getClinicBootstrapSql,
  getPatientDossierSql,
  lookupCallerByPhoneSql,
  upsertEntitySql,
  type AuthorizedStaffContext,
} from '../src/db/clinicRepo.ts';

async function main() {
  const ctx: AuthorizedStaffContext = {
    isOwner: true,
    staff: {
      id: 'st-v6-audit-owner',
      name: 'دکتر مهدی امیری',
      email: 'mehdi.amiri19851364@gmail.com',
      phone: '09000000000',
      role: 'admin',
      shareModel: 'owner_full',
      sharePercent: 100,
      fixedSurgeryFee: 0,
      active: true,
      permissions: ['patients_write', 'appointments_write', 'treatments_write', 'finance_manage', 'edit_locked_prices'],
    },
  };

  const runId = crypto.randomBytes(4).toString('hex');
  const patientId = `v6-audit-pat-${runId}`;
  const appointmentId = `v6-audit-apt-${runId}`;
  const plannedTrtId = `v6-audit-trt-plan-${runId}`;
  const implantId = `v6-audit-imp-${runId}`;
  const testPhone = `0900${Math.floor(1000000 + Math.random() * 8999999)}`;

  try {
    console.log(`=== V6 Live PG16 BUG-V5-004 & Integrity Audit (run=${runId}) ===`);

    // 1. 10x sequential upsert + immediate independent SELECT readback (zero commit/visibility gap)
    const timings: Array<{ cycle: number; writeMs: number; readbackMs: number; revision: string }> = [];
    for (let cycle = 1; cycle <= 10; cycle++) {
      const t0 = performance.now();
      const ack = await upsertEntitySql({
        entityType: 'patient',
        record: {
          id: patientId,
          fileNumber: `V6-${runId}`,
          fullName: `آزمون همگام‌سازی ${cycle}`,
          phone: testPhone,
          nationalId: '0012345679',
          medicalAlerts: 'ندارد',
          medicalHistoryStatus: 'not_collected',
          allergiesStatus: 'not_collected',
          medicationsStatus: 'not_collected',
        },
        actorUid: 'v6-audit-uid',
        actorEmail: 'mehdi.amiri19851364@gmail.com',
        ctx,
      });
      const tWriteDone = performance.now();
      assert.equal(typeof ack.revision, 'string');
      assert.ok(ack.revision.length > 0, `Empty revision on cycle ${cycle}`);

      const row = await pool.query(
        'SELECT id, full_name, phone, national_id, archived_at FROM patients WHERE clinic_id = $1 AND id = $2',
        [CLINIC_ID, patientId]
      );
      const tReadDone = performance.now();
      assert.equal(row.rowCount, 1, `BUG-V5-004 REPRODUCED: patient missing immediately after commit on cycle ${cycle}`);
      assert.equal(row.rows[0].full_name, `آزمون همگام‌سازی ${cycle}`);
      assert.equal(row.rows[0].national_id, '0012345679');
      assert.equal(row.rows[0].archived_at, null);
      timings.push({
        cycle,
        writeMs: Number((tWriteDone - t0).toFixed(2)),
        readbackMs: Number((tReadDone - tWriteDone).toFixed(2)),
        revision: ack.revision,
      });
    }
    const maxWriteMs = Math.max(...timings.map((t) => t.writeMs));
    const maxReadbackMs = Math.max(...timings.map((t) => t.readbackMs));
    console.log(`  [PASS] 10/10 commit->immediate-SELECT cycles visible (maxWrite=${maxWriteMs}ms, maxReadback=${maxReadbackMs}ms)`);

    // 2. Planned treatment must post ZERO premature ledger_entries rows
    await upsertEntitySql({
      entityType: 'treatment',
      record: {
        id: plannedTrtId,
        patientId,
        patientName: 'آزمون همگام‌سازی 10',
        doctorId: 'st-v6-audit-owner',
        doctorName: 'دکتر مهدی امیری',
        toothPalmer: 'UR 6',
        serviceId: 'srv-rct',
        title: 'طرح درمان پیشنهادی عصب‌کشی',
        basePrice: 8_000_000,
        discount: 0,
        finalPrice: 8_000_000,
        paidAmount: 0,
        labCost: 0,
        dateKey: '1405-10-08',
        status: 'planned',
        priceLocked: true,
        notes: '',
      },
      actorUid: 'v6-audit-uid',
      actorEmail: 'mehdi.amiri19851364@gmail.com',
      ctx,
    });
    const plannedLedger = await pool.query(
      'SELECT count(*)::int AS cnt FROM ledger_entries WHERE clinic_id = $1 AND financial_item_id = $2',
      [CLINIC_ID, plannedTrtId]
    );
    assert.equal(plannedLedger.rows[0].cnt, 0, 'Planned treatment posted premature ledger_entries!');
    console.log('  [PASS] Planned treatment posted 0 ledger_entries rows');

    // 3. Multi-doctor implantCase round-trip persistence (surgeryItems + doctorAllocations)
    const multiDocImplant = {
      id: implantId,
      patientId,
      patientName: 'آزمون همگام‌سازی 10',
      toothPalmer: 'UL 6',
      doctorName: 'دکتر مهدی امیری',
      brand: 'Straumann BLX',
      surgeryDateKey: '1405-10-08',
      healingDateKey: '1406-01-08',
      impressionDateKey: '1406-02-08',
      labOrderDateKey: '1406-02-10',
      deliveryDateKey: '1406-02-20',
      stage: 'surgery',
      totalFee: 30_000_000,
      paidAmount: 0,
      materialCost: 8_000_000,
      labCost: 0,
      notes: 'V6 multi-doctor live round-trip test',
      surgeryItems: [
        {
          id: `v6-stage-${runId}`,
          category: 'sinus_lift',
          title: 'سینوس لیفت باز',
          patientFee: 30_000_000,
          materialOwnerCost: 8_000_000,
          labCost: 0,
          doctorName: 'دکتر مهدی امیری',
          dateKey: '1405-10-08',
          stageTag: 'surgery',
          done: true,
          doctorAllocations: [
            { id: 'alloc-1', doctorName: 'دکتر مهدی امیری', role: 'lead_surgeon', mode: 'formula' },
            { id: 'alloc-2', doctorName: 'دکتر همکار دستیار', role: 'assistant', mode: 'fixed', fixedAmount: 3_000_000 },
          ],
        },
      ],
    };
    await upsertEntitySql({
      entityType: 'implant',
      record: multiDocImplant,
      actorUid: 'v6-audit-uid',
      actorEmail: 'mehdi.amiri19851364@gmail.com',
      ctx,
    });
    const dossierBeforeArchive = await getPatientDossierSql(patientId);
    assert.ok(dossierBeforeArchive, 'Dossier missing');
    const savedImp = dossierBeforeArchive.implants.find((i) => i.id === implantId);
    assert.ok(savedImp, 'Multi-doctor implant missing from getPatientDossierSql');
    assert.equal(savedImp.surgeryItems?.[0]?.doctorAllocations?.length, 2, 'doctorAllocations lost in SQL pack/unpack');
    assert.equal(savedImp.surgeryItems?.[0]?.doctorAllocations?.[1]?.fixedAmount, 3_000_000);
    console.log('  [PASS] Multi-doctor implantCase + doctorAllocations round-tripped losslessly');

    // 4. Soft-delete exclusion across bootstrap, dossier, and caller ID lookup
    await upsertEntitySql({
      entityType: 'appointment',
      record: {
        id: appointmentId,
        patientId,
        patientName: 'آزمون همگام‌سازی 10',
        patientPhone: testPhone,
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
        dateKey: '1405-10-15',
        time: '10:30',
        durationMin: 45,
        status: 'scheduled',
      },
      actorUid: 'v6-audit-uid',
      actorEmail: 'mehdi.amiri19851364@gmail.com',
      ctx,
    });
    await pool.query('UPDATE appointments SET archived_at = NOW() WHERE clinic_id = $1 AND id = $2', [
      CLINIC_ID,
      appointmentId,
    ]);
    await pool.query('UPDATE treatments SET archived_at = NOW() WHERE clinic_id = $1 AND id = $2', [
      CLINIC_ID,
      plannedTrtId,
    ]);

    const [bootstrap, dossierAfterArchive, callerAfterArchive] = await Promise.all([
      getClinicBootstrapSql({}),
      getPatientDossierSql(patientId),
      lookupCallerByPhoneSql(testPhone),
    ]);
    assert.equal(
      bootstrap.appointments.some((a: { id: string }) => a.id === appointmentId),
      false,
      'Soft-deleted appointment leaked into getClinicBootstrapSql'
    );
    assert.equal(
      dossierAfterArchive?.appointments.some((a: { id: string }) => a.id === appointmentId),
      false,
      'Soft-deleted appointment leaked into getPatientDossierSql'
    );
    assert.equal(
      dossierAfterArchive?.treatments.some((t: { id: string }) => t.id === plannedTrtId),
      false,
      'Soft-deleted treatment leaked into getPatientDossierSql'
    );
    assert.equal(
      callerAfterArchive.nextAppointmentByPatientId[patientId],
      undefined,
      'Soft-deleted appointment leaked into lookupCallerByPhoneSql'
    );
    console.log('  [PASS] Soft-delete exclusion verified across bootstrap, dossier, and caller lookup');
    console.log('=== V6 Live PG16 Audit: ALL CHECKS PASSED ===');
  } finally {
    await pool.query('DELETE FROM ledger_entries WHERE clinic_id = $1 AND financial_item_id = $2', [CLINIC_ID, plannedTrtId]);
    await pool.query('DELETE FROM appointments WHERE clinic_id = $1 AND id = $2', [CLINIC_ID, appointmentId]);
    await pool.query('DELETE FROM treatments WHERE clinic_id = $1 AND id = $2', [CLINIC_ID, plannedTrtId]);
    await pool.query('DELETE FROM implant_cases WHERE clinic_id = $1 AND id = $2', [CLINIC_ID, implantId]);
    await pool.query('DELETE FROM patients WHERE clinic_id = $1 AND id = $2', [CLINIC_ID, patientId]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error('V6 LIVE PG16 AUDIT FAILED:', err);
  process.exit(1);
});
