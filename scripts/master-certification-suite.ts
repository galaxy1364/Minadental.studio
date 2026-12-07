/**
 * MinaDental Phase 4 — Live Port-3000 Master Certification & Full Clinic Lifecycle Suite
 * --------------------------------------------------------------------------------------
 * - Executes directly against the LIVE running Port-3000 MinaDental server AND live Cloud SQL PostgreSQL
 * - Assigns a unique cryptographic Master Certification ID (`MD-CERT-LIVE-YYYYMMDDHHMMSS-XXXXXX`)
 * - Verifies:
 *   1) Full Row-Content SHA-256 Pre-Snapshot across ALL 15 protected PostgreSQL tables
 *   2) Complete 11-table real clinic patient lifecycle (Patient -> CallerID -> Appointment ->
 *      Treatment -> Lab Order -> 5-Stage Implant -> Guarantee Check/Installments/Ledger ->
 *      FEFO Inventory Transfer -> Legal Consent SHA-256 -> Patient Intake -> Reminder & SMS)
 *      inside an isolated BEGIN ... ROLLBACK transaction (0 synthetic rows committed)
 *   3) 25-Connection Parallel PostgreSQL Pool Stress across live clinic tables
 *   4) LIVE Port-3000 Server Audit: HTML RTL/iOS27/PWA meta tags, ALL dist/ JS/CSS bundle files,
 *      Service Worker JS syntax verification (`pwa-sw.js`, `sw-notifications.js`),
 *      ALL 23 static PWA/iOS/Android/Widget/Mood assets, ALL 4 AI routes auth-hardening (401),
 *      Public booking & portal endpoints, and 250 Concurrent Live HTTP Requests Burst on Port 3000
 *   5) Post-Test Full Row-Content SHA-256 Proof confirming 15/15 tables bit-for-bit identical
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';
import { pool } from '../src/db/index.ts';
import { computeDoctorSharesReport } from '../src/utils/financeEngine.ts';
import {
  evaluatePatientGuaranteeCoverage,
  requiredGuaranteeForAmount,
} from '../src/utils/guaranteeValidation.ts';
import { buildPatientRunningLedger } from '../src/utils/patientLedger.ts';
import {
  addInventoryLot,
  deductInventoryFefo,
  transferInventoryBetweenUnits,
} from '../src/utils/inventoryEngine.ts';
import { evaluateDentalDrugInteractions } from '../src/utils/drugInteractions.ts';
import { buildCourierSmsText } from '../src/utils/courierSms.ts';
import { isValidIranianNationalId } from '../src/utils/iranValidation.ts';
import { normalizePhoneSuffixKey } from '../src/utils/clinicIndexedDb.ts';
import { packPatientNotesForSql, unpackPatientItem } from '../src/utils/patientMeta.ts';
import type {
  FinancialItem,
  InventoryItem,
  Patient,
  StaffMember,
  Treatment,
} from '../src/types/clinic.ts';

const ROOT = process.cwd();
const LIVE_URL = 'http://127.0.0.1:3000';
const nowStamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
const CERT_RUN_ID = `MD-CERT-LIVE-${nowStamp}-${randHex}`;

const PROTECTED_CLINIC_TABLES = [
  'clinics',
  'staff_members',
  'patients',
  'appointments',
  'treatments',
  'lab_orders',
  'implant_cases',
  'financial_items',
  'inventory_items',
  'clinic_messages',
  'reminders',
  'clinic_backups',
  'patient_attachments',
  'patient_consents',
  'patient_intakes',
] as const;

interface FullTableSnapshot {
  table: string;
  count: number;
  fullContentSha256: string;
}

let totalChecksPassed = 0;
function passCheck() {
  totalChecksPassed += 1;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

async function runSuite(
  id: string,
  name: string,
  fn: () => Promise<Record<string, string | number | boolean>> | Record<string, string | number | boolean>
) {
  const before = totalChecksPassed;
  const t0 = performance.now();
  const metrics = await fn();
  const durationMs = Math.round((performance.now() - t0) * 100) / 100;
  const passedChecks = totalChecksPassed - before;
  console.log(`✅ [${id}] ${name} — ${passedChecks} checks passed in ${durationMs}ms`);
  for (const [k, v] of Object.entries(metrics)) {
    console.log(`     • ${k}: ${v}`);
  }
}

async function captureFullContentSnapshot(): Promise<Record<string, FullTableSnapshot>> {
  const out: Record<string, FullTableSnapshot> = {};
  for (const table of PROTECTED_CLINIC_TABLES) {
    const idCol = table === 'clinics' ? 'clinic_id' : 'id';
    const res = await pool.query<{ row_json: string }>(
      `SELECT row_to_json(t)::text AS row_json FROM "${table}" t ORDER BY t."${idCol}" ASC`
    );
    const h = crypto.createHash('sha256');
    for (const r of res.rows) {
      h.update(r.row_json);
      h.update('\n');
    }
    out[table] = {
      table,
      count: res.rows.length,
      fullContentSha256: h.digest('hex').slice(0, 24),
    };
  }
  return out;
}

function generateValidIranianNationalId(seed: number): string {
  const base = String(100000000 + (seed % 899999999)).slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(base[i]) * (10 - i);
  }
  const rem = sum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${base}${check}`;
}

async function main() {
  console.log('========================================================================');
  console.log('🏆 MINADENTAL PHASE 4 — LIVE PORT-3000 MASTER CERTIFICATION SUITE');
  console.log(`🆔 CERTIFICATION ID: ${CERT_RUN_ID}`);
  console.log(`🌐 LIVE TARGET URL:  ${LIVE_URL}`);
  console.log(`🕒 STARTED AT:       ${new Date().toISOString()}`);
  console.log('========================================================================\n');

  try {
    // ------------------------------------------------------------------------
    // SUITE C0: Full Row-Content SHA-256 Pre-Snapshot (15 Protected Tables)
    // ------------------------------------------------------------------------
    let beforeSnapshot: Record<string, FullTableSnapshot> = {};
    await runSuite('C0-PRE-SNAPSHOT-SHA256', 'Full Row-Content SHA-256 Pre-Snapshot (All 15 Real Clinic Tables)', async () => {
      beforeSnapshot = await captureFullContentSnapshot();
      const totalRealRows = Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0);
      assert.ok(totalRealRows > 0);
      passCheck();
      return {
        protectedTablesHashed: PROTECTED_CLINIC_TABLES.length,
        totalRealRowsProtected: totalRealRows,
        patientsSha256: beforeSnapshot.patients.fullContentSha256,
        treatmentsSha256: beforeSnapshot.treatments.fullContentSha256,
        financialsSha256: beforeSnapshot.financial_items.fullContentSha256,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE C1: Complete 11-Table End-to-End Real Clinic Patient Lifecycle
    //           (Isolated PostgreSQL BEGIN ... ROLLBACK — 0 Synthetic Rows Committed)
    // ------------------------------------------------------------------------
    await runSuite('C1-FULL-11TABLE-CLINIC-LIFECYCLE', 'End-to-End 11-Table Clinic Workflow Simulation (BEGIN/ROLLBACK)', async () => {
      const client = await pool.connect();
      const cid = 'minadental_main';
      const patId = `cert-pat-${CERT_RUN_ID}`;
      const aptId = `cert-apt-${CERT_RUN_ID}`;
      const trtId = `cert-trt-${CERT_RUN_ID}`;
      const labId = `cert-lab-${CERT_RUN_ID}`;
      const impId = `cert-imp-${CERT_RUN_ID}`;
      const invId = `cert-inv-${CERT_RUN_ID}`;
      const remId = `cert-rem-${CERT_RUN_ID}`;
      const msgId = `cert-msg-${CERT_RUN_ID}`;
      const conId = `cert-con-${CERT_RUN_ID}`;
      const intId = `cert-int-${CERT_RUN_ID}`;
      const nid = generateValidIranianNationalId(4051234);
      assert.equal(isValidIranianNationalId(nid), true);

      try {
        await client.query('BEGIN');

        // 1) Register Patient with medical checklist, tags & Palmer chart metadata
        const patObj: Partial<Patient> = {
          id: patId,
          fileNumber: `CERT-${randHex}`,
          fullName: 'علیرضا رضایی (پرونده تست چرخه کامل)',
          phone: '09193332211',
          nationalId: nid,
          birthYear: '1366',
          medicalAlerts: 'مصرف وارفارین و فشار خون',
          medicalChecklist: { bloodThinners: true, hypertension: true },
          tags: ['vip', 'prepay_required'],
          toothStatuses: { 'UR 6': 'endo', 'LR 6': 'implant' },
          notes: 'یادداشت بالینی بیمار',
        };
        const packedPatNotes = packPatientNotesForSql(patObj);
        await client.query(
          `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, secondary_phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked)
           VALUES ($1, $2, $3, $4, $5, '', $6, '1366', $7, $8, $9, true)`,
          [patId, cid, patObj.fileNumber, patObj.fullName, patObj.phone, nid, patObj.medicalAlerts, packedPatNotes, CERT_RUN_ID]
        );
        // Verify Caller-ID phone suffix resolution + unpacked metadata
        const callerRow = await client.query<{ id: string; notes: string; phone: string }>(
          `SELECT id, notes, phone FROM patients WHERE clinic_id = $1 AND phone LIKE $2`,
          [cid, `%${normalizePhoneSuffixKey('+98-919-333-2211')}`]
        );
        assert.equal(callerRow.rows.length, 1);
        const unpackedPat = unpackPatientItem<Partial<Patient>>({ notes: callerRow.rows[0].notes });
        assert.equal(unpackedPat.medicalChecklist?.bloodThinners, true);
        // Drug safety check for warfarin + ibuprofen / epinephrine
        const drugEval = evaluateDentalDrugInteractions(
          { ...(patObj as Patient), medications: 'وارفارین و آتنولول' },
          [
            { id: 'rx-1', drugName: 'ایبوپروفن ۴۰۰', dosage: '۴۰۰mg', quantity: '۱۰ عدد', instructions: 'هر ۸ ساعت بعد از غذا' },
          ],
          'جراحی ایمپلنت'
        );
        assert.ok(drugEval.alerts.length >= 1, 'Must warn on anticoagulant/NSAID interaction');
        passCheck();

        // 2) Book appointment on یونیت آبی & verify slot occupancy
        await client.query(
          `INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, tooth_palmer, status)
           VALUES ($1, $2, $3, $4, $5, 'دکتر سارا کریمی', 'یونیت آبی', '1405-10-12', '15:00', 60, 'عصب‌کشی و روکش زیرکونیا', 'UR 6', 'scheduled')`,
          [aptId, cid, patId, patObj.fullName, patObj.phone]
        );
        const slotCheck = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM appointments WHERE clinic_id = $1 AND date_key = '1405-10-12' AND unit_name = 'یونیت آبی' AND status != 'cancelled'`,
          [cid]
        );
        assert.equal(slotCheck.rows[0].cnt, 1);
        passCheck();

        // 3) Record treatment (12,000,000 Toman, Lab Cost 2,000,000 Toman -> Doctor net_half = 5,000,000 Toman!)
        await client.query(
          `INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_id, doctor_name, tooth_palmer, service_id, title, base_price, discount, final_price, paid_amount, lab_cost, date_key, status, price_locked)
           VALUES ($1, $2, $3, $4, 'st-doc', 'دکتر سارا کریمی', 'UR 6', 'srv-crown', 'عصب‌کشی و روکش زیرکونیا', 12500000, 500000, 12000000, 4000000, 2000000, '1405-10-12', 'completed', true)`,
          [trtId, cid, patId, patObj.fullName]
        );
        const staffList: StaffMember[] = [
          {
            id: 'st-doc',
            name: 'دکتر سارا کریمی',
            email: 'dr.karimi.dental@gmail.com',
            phone: '09120000002',
            role: 'doctor',
            shareModel: 'net_half',
            sharePercent: 50,
            fixedSurgeryFee: 0,
            permissions: ['treatments_write'],
            active: true,
          },
        ];
        const trtFixture: Treatment = {
          id: trtId,
          patientId: patId,
          patientName: patObj.fullName!,
          doctorId: 'st-doc',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: 'UR 6',
          serviceId: 'srv-crown',
          title: 'عصب‌کشی و روکش زیرکونیا',
          basePrice: 12_500_000,
          discount: 500_000,
          finalPrice: 12_000_000,
          paidAmount: 0,
          labCost: 2_000_000,
          dateKey: '1405-10-12',
          status: 'completed',
          priceLocked: true,
          notes: '',
        };
        const shareReport = computeDoctorSharesReport({
          staff: staffList,
          treatments: [trtFixture],
          implants: [],
          labOrders: [],
          financials: [],
          scope: 'all',
          perfYear: 1405,
          perfMonth: 10,
        });
        assert.equal(shareReport[0].doctorShare, 5_000_000, 'Net-half share must equal (12M - 2M) / 2 = 5M');
        passCheck();

        // 4) Dispatch Lab Order + advance stage sent -> received -> delivered + build courier SMS
        await client.query(
          `INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, lab_name, lab_type, work_type, shade, send_date_key, due_date_key, cost, stage)
           VALUES ($1, $2, $3, $4, 'UR 6', 'دکتر سارا کریمی', 'لابراتوار پارس', 'fixed', 'روکش زیرکونیا', 'A2', '1405-10-12', '1405-10-19', 2000000, 'sent')`,
          [labId, cid, patId, patObj.fullName]
        );
        await client.query(`UPDATE lab_orders SET stage = 'received', received_date_key = '1405-10-18' WHERE id = $1`, [labId]);
        await client.query(`UPDATE lab_orders SET stage = 'delivered' WHERE id = $1`, [labId]);
        const smsText = buildCourierSmsText({
          clinicName: 'کلینیک دندانپزشکی مینادنتال',
          labName: 'لابراتوار پارس',
          patientName: patObj.fullName!,
          workType: 'روکش زیرکونیا',
          toothPalmer: 'UR 6',
          shade: 'A2',
          trackingCode: `TRK-${randHex}`,
          dueDateKey: '1405-10-19',
        });
        assert.ok(smsText.includes(`TRK-${randHex}`));
        passCheck();

        // 5) Open 5-stage Implant Case & advance through stages
        await client.query(
          `INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key, stage)
           VALUES ($1, $2, $3, $4, 'LR 6', 'دکتر رضا نوری', 'Straumann BLT', '1405-10-12', '1406-01-12', '1406-02-01', '1406-02-05', '1406-02-20', 'surgery')`,
          [impId, cid, patId, patObj.fullName]
        );
        await client.query(`UPDATE implant_cases SET stage = 'healing' WHERE id = $1`, [impId]);
        passCheck();

        // 6) Financial records: 4M cash payment + 8M remaining covered by 120% Guarantee Check (9.6M) + 2 installments (4M each)
        const reqGuarantee = requiredGuaranteeForAmount(8_000_000);
        assert.equal(reqGuarantee, 9_600_000, '120% guarantee requirement for 8M debt must equal 9.6M');
        const finRows: FinancialItem[] = [
          {
            id: `cert-f1-${CERT_RUN_ID}`,
            patientId: patId,
            patientName: patObj.fullName!,
            doctorName: 'دکتر سارا کریمی',
            toothPalmer: 'UR 6',
            kind: 'payment',
            title: 'پیش‌پرداخت نقدی',
            amount: 4_000_000,
            dueDateKey: '1405-10-12',
            status: 'paid',
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes: '',
          },
          {
            id: `cert-f2-${CERT_RUN_ID}`,
            patientId: patId,
            patientName: patObj.fullName!,
            doctorName: 'دکتر سارا کریمی',
            toothPalmer: 'UR 6',
            kind: 'guarantee_check',
            title: 'چک ضمانت ۱۲۰٪',
            amount: 9_600_000,
            dueDateKey: '1405-12-20',
            status: 'pending',
            bankName: 'بانک ملت',
            checkNumber: '887766',
            reminderDaysBefore: 3,
            notes: '',
          },
          {
            id: `cert-f3-${CERT_RUN_ID}`,
            patientId: patId,
            patientName: patObj.fullName!,
            doctorName: 'دکتر سارا کریمی',
            toothPalmer: 'UR 6',
            kind: 'installment',
            title: 'قسط اول',
            amount: 4_000_000,
            dueDateKey: '1405-11-12',
            status: 'pending',
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 2,
            notes: '',
          },
          {
            id: `cert-f4-${CERT_RUN_ID}`,
            patientId: patId,
            patientName: patObj.fullName!,
            doctorName: 'دکتر سارا کریمی',
            toothPalmer: 'UR 6',
            kind: 'installment',
            title: 'قسط دوم',
            amount: 4_000_000,
            dueDateKey: '1405-12-12',
            status: 'pending',
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 2,
            notes: '',
          },
        ];
        for (const f of finRows) {
          await client.query(
            `INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, doctor_name, tooth_palmer, kind, title, amount, due_date_key, status, bank_name, check_number)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [f.id, cid, f.patientId, f.patientName, f.doctorName, f.toothPalmer, f.kind, f.title, f.amount, f.dueDateKey, f.status, f.bankName, f.checkNumber]
          );
        }
        const gCov = evaluatePatientGuaranteeCoverage({
          patientId: patId,
          patientName: patObj.fullName,
          treatments: [{ ...trtFixture, paidAmount: 4_000_000 }],
          financials: finRows,
        });
        assert.equal(gCov.isExceeded, false, '9.6M guarantee check must fully cover 8M installment debt at 120%');
        assert.equal(gCov.maxCoveredPrincipal, 8_000_000);
        const ledger = buildPatientRunningLedger({
          treatments: [trtFixture],
          financials: finRows,
          fallbackDateKey: '1405-10-12',
        });
        assert.equal(ledger.totalCharges, 12_000_000);
        assert.equal(ledger.totalPayments, 4_000_000);
        assert.equal(ledger.finalBalance, 8_000_000);
        passCheck();

        // 7) Inventory FEFO Deduction & Unit Transfer (انبار مرکزی -> یونیت آبی) + SQL insert
        let invItem: InventoryItem = {
          id: invId,
          name: 'فیکسچر اشترومن 4.1×10',
          category: 'implant',
          quantity: 0,
          minQuantity: 3,
          unit: 'عدد',
          expiryKey: '1407-01-01',
          supplier: 'نمایندگی اشترومن',
        };
        invItem = addInventoryLot(invItem, { lotNumber: 'LOT-A', expiryKey: '1406-05-01', quantity: 2, unitCost: 8_000_000, unitLocation: 'انبار مرکزی' });
        invItem = addInventoryLot(invItem, { lotNumber: 'LOT-B', expiryKey: '1407-08-01', quantity: 3, unitCost: 8_500_000, unitLocation: 'انبار مرکزی' });
        invItem = transferInventoryBetweenUnits(invItem, 'انبار مرکزی', 'یونیت آبی', 2).updatedItem;
        const deducted = deductInventoryFefo(invItem, 3);
        assert.equal(deducted.updatedItem.quantity, 2, 'Remaining stock must be 2 (< minQuantity 3 -> low-stock alarm!)');
        assert.ok(deducted.updatedItem.quantity < deducted.updatedItem.minQuantity);
        await client.query(
          `INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity, unit, expiry_key, supplier)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [invItem.id, cid, invItem.name, invItem.category, deducted.updatedItem.quantity, invItem.minQuantity, invItem.unit, invItem.expiryKey, invItem.supplier]
        );
        passCheck();

        // 8) Legal Consent (with SHA-256 tamper-evident hash), Patient Intake, Reminder & SMS Log
        const nowIso = new Date().toISOString();
        const expIso = new Date(Date.now() + 86_400_000).toISOString();
        const consentHash = crypto.createHash('sha256').update(`${conId}:${patId}:implant_surgery`).digest('hex');
        await client.query(
          `INSERT INTO patient_consents (id, clinic_id, patient_id, patient_name, template_id, title, tracking_code, status, document_sha256, token, expires_at_iso, created_at_iso, created_date_key, doctor_name, tooth_palmer, signer_full_name)
           VALUES ($1, $2, $3, $4, 'implant_surgery', 'رضایت‌نامه جراحی ایمپلنت', $5, 'signed', $6, $7, $8, $9, '1405-10-12', 'دکتر رضا نوری', 'LR 6', $4)`,
          [conId, cid, patId, patObj.fullName, `CNS-${randHex}`, consentHash, `tok-${CERT_RUN_ID}`, expIso, nowIso]
        );
        await client.query(
          `INSERT INTO patient_intakes (id, clinic_id, token, mode, patient_id, patient_name_hint, patient_phone_hint, status, expires_at_iso, created_at_iso)
           VALUES ($1, $2, $3, 'existing_patient', $4, $5, $6, 'submitted', $7, $8)`,
          [intId, cid, `int-${CERT_RUN_ID}`, patId, patObj.fullName, patObj.phone, expIso, nowIso]
        );
        await client.query(
          `INSERT INTO reminders (id, clinic_id, title, patient_id, patient_name, due_date_key, category, priority, done)
           VALUES ($1, $2, 'پیگیری هیلینگ ایمپلنت', $3, $4, '1406-01-10', 'implant', 'high', false)`,
          [remId, cid, patId, patObj.fullName]
        );
        await client.query(
          `INSERT INTO clinic_messages (id, clinic_id, target_name, target_phone, category, title, body, sent_date_key, status)
           VALUES ($1, $2, $3, $4, 'sms', 'یادآوری نوبت', 'نوبت شما ثبت شد', '1405-10-12', 'sent')`,
          [msgId, cid, patObj.fullName, patObj.phone]
        );

        // 9) Complete 11-table relational verification join inside the transaction
        const linkCheck = await client.query<Record<string, number>>(
          `SELECT
             (SELECT COUNT(*)::int FROM patients WHERE id = $1) AS c_pat,
             (SELECT COUNT(*)::int FROM appointments WHERE patient_id = $1) AS c_apt,
             (SELECT COUNT(*)::int FROM treatments WHERE patient_id = $1) AS c_trt,
             (SELECT COUNT(*)::int FROM lab_orders WHERE patient_id = $1) AS c_lab,
             (SELECT COUNT(*)::int FROM implant_cases WHERE patient_id = $1) AS c_imp,
             (SELECT COUNT(*)::int FROM financial_items WHERE patient_id = $1) AS c_fin,
             (SELECT COUNT(*)::int FROM inventory_items WHERE id = $2) AS c_inv,
             (SELECT COUNT(*)::int FROM patient_consents WHERE patient_id = $1) AS c_con,
             (SELECT COUNT(*)::int FROM patient_intakes WHERE patient_id = $1) AS c_int,
             (SELECT COUNT(*)::int FROM reminders WHERE patient_id = $1) AS c_rem,
             (SELECT COUNT(*)::int FROM clinic_messages WHERE id = $3) AS c_msg`,
          [patId, invId, msgId]
        );
        const row = linkCheck.rows[0];
        assert.equal(row.c_pat, 1);
        assert.equal(row.c_apt, 1);
        assert.equal(row.c_trt, 1);
        assert.equal(row.c_lab, 1);
        assert.equal(row.c_imp, 1);
        assert.equal(row.c_fin, 4);
        assert.equal(row.c_inv, 1);
        assert.equal(row.c_con, 1);
        assert.equal(row.c_int, 1);
        assert.equal(row.c_rem, 1);
        assert.equal(row.c_msg, 1);
        passCheck();
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }

      return {
        tablesExercisedEndToEnd: '11/11 (patients, appointments, treatments, lab, implants, financials, inventory, consents, intakes, reminders, messages)',
        drugInteractionsCaught: true,
        doctorNetHalfShareVerified: '5,000,000 Toman',
        guarantee120PercentVerified: '9,600,000 Toman covers 8,000,000 debt',
        fefoLowStockAlarmTriggered: true,
        transactionOutcome: 'ROLLED BACK (0 synthetic rows committed)',
      };
    });

    // ------------------------------------------------------------------------
    // SUITE C2: 25-Connection Parallel PostgreSQL Pool Concurrency Stress
    // ------------------------------------------------------------------------
    await runSuite('C2-PG-25-POOL-CONCURRENCY', '25 Simultaneous Live PostgreSQL Pool Connections Read Stress', async () => {
      const queries = [
        'SELECT COUNT(*)::int AS c FROM patients',
        'SELECT COUNT(*)::int AS c FROM appointments',
        'SELECT COUNT(*)::int AS c FROM treatments',
        'SELECT COUNT(*)::int AS c FROM financial_items',
        'SELECT COUNT(*)::int AS c FROM lab_orders',
        'SELECT COUNT(*)::int AS c FROM implant_cases',
        'SELECT COUNT(*)::int AS c FROM inventory_items',
        'SELECT COUNT(*)::int AS c FROM staff_members',
        'SELECT COUNT(*)::int AS c FROM reminders',
        'SELECT COUNT(*)::int AS c FROM clinic_messages',
      ];
      const t0 = performance.now();
      const results = await Promise.all(
        Array.from({ length: 25 }, async (_, i) => {
          const r = await pool.query<{ c: number }>(queries[i % queries.length]);
          return r.rows[0].c;
        })
      );
      const wallMs = Math.round((performance.now() - t0) * 100) / 100;
      assert.equal(results.length, 25);
      assert.ok(results.every((n) => typeof n === 'number' && n >= 0));
      passCheck();
      return {
        parallelDbQueriesSucceeded: '25/25 (100%)',
        totalWallTimeMs: wallMs,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE C3: LIVE Port-3000 Server Audit (HTML/RTL/iOS27/PWA Meta, dist/ Bundles,
    //           Service Worker Syntax, All 23 Assets, All 4 AI Routes Auth-Hardening)
    // ------------------------------------------------------------------------
    await runSuite('C3-LIVE-PORT3000-FULL-AUDIT', 'Live Port-3000 Server: RTL/iOS27 HTML, dist/ Bundles, SW Syntax, 23 Assets & 4 AI Routes', async () => {
      // 3A) HTML shell on live Port 3000 + compiled production dist/index.html PWA manifest check
      const htmlRes = await fetch(`${LIVE_URL}/`);
      assert.equal(htmlRes.status, 200, 'Live Port-3000 / must return 200');
      const html = await htmlRes.text();
      assert.ok(html.includes('dir="rtl"') && html.includes('lang="fa"'), 'HTML must enforce Persian RTL');
      assert.ok(html.includes('مینادنتال'), 'HTML title must include مینادنتال');
      assert.ok(html.includes('apple-mobile-web-app-capable'), 'HTML must enable iOS standalone PWA mode');
      assert.ok(html.includes('apple-touch-icon'), 'HTML must include iOS apple-touch-icon');
      passCheck();

      // 3B) Verify compiled dist/index.html links manifest.webmanifest & every JS/CSS asset exists
      const distIndex = fs.readFileSync(path.resolve(ROOT, 'dist/index.html'), 'utf-8');
      assert.ok(distIndex.includes('manifest.webmanifest'), 'Production dist/index.html must link manifest.webmanifest');
      const assetRefs = Array.from(distIndex.matchAll(/(?:src|href)="(\.?\/assets\/[^"]+)"/g)).map((m) => m[1]);
      assert.ok(assetRefs.length >= 2, 'Compiled dist/index.html must reference JS & CSS assets');
      for (const ref of assetRefs) {
        const rel = ref.replace(/^\.?\//, '');
        const full = path.resolve(ROOT, 'dist', rel);
        assert.ok(fs.existsSync(full) && fs.statSync(full).size > 100, `Compiled bundle missing or empty: ${full}`);
      }
      passCheck();

      // 3C) Verify Service Workers parse cleanly as valid JavaScript via Node vm.Script
      for (const swPath of ['/pwa-sw.js', '/sw-notifications.js']) {
        const swRes = await fetch(`${LIVE_URL}${swPath}`);
        assert.equal(swRes.status, 200, `Live Service Worker ${swPath} must return 200`);
        const swCode = await swRes.text();
        assert.ok(swCode.length > 200);
        new vm.Script(swCode, { filename: swPath }); // Throws SyntaxError if broken!
      }
      passCheck();

      // 3D) Verify ALL 23 static PWA/iOS/Android/Widget/Mood assets return HTTP 200 on LIVE Port 3000
      const staticAssets = [
        '/manifest.webmanifest',
        '/version.json',
        '/RELEASE_SIGNATURE.json',
        '/pwa-sw.js',
        '/sw-notifications.js',
        '/icon.svg',
        '/pwa-192x192.png',
        '/pwa-512x512.png',
        '/pwa-maskable-512x512.png',
        '/apple-touch-icon.png',
        '/apple-touch-icon-happy.png',
        '/apple-touch-icon-surprised.png',
        '/apple-touch-icon-crying.png',
        '/apple-splash-1179x2556.png',
        '/tooth-happy-192x192.png',
        '/tooth-surprised-192x192.png',
        '/tooth-crying-192x192.png',
        '/tooth-badge-96x96.png',
        '/MinaDental-iOS-Signed.mobileconfig',
        '/widgets/widget-data.json',
        '/widgets/minadental-mood-2x2.json',
        '/widgets/minadental-clinic-2x1.json',
        '/.well-known/apple-app-site-association',
      ];
      for (const p of staticAssets) {
        const r = await fetch(`${LIVE_URL}${p}`);
        assert.equal(r.status, 200, `Live Port-3000 asset ${p} returned ${r.status}`);
        if (p.endsWith('.json') || p.endsWith('.webmanifest')) {
          const parsed = await r.json();
          assert.ok(parsed && typeof parsed === 'object');
        }
      }
      passCheck();

      // 3E) Verify ALL 4 AI proxy routes + core SQL endpoints enforce strict HTTP 401 without valid auth on LIVE Port 3000
      const protectedPostEndpoints = [
        '/api/ai/chat',
        '/api/ai/agent',
        '/api/ai/vision',
        '/api/ai/transcribe',
        '/api/sql/entity',
        '/api/sql/backups',
        '/api/sql/restore',
      ];
      for (const ep of protectedPostEndpoints) {
        const unauth = await fetch(`${LIVE_URL}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(unauth.status, 401, `Unauthenticated POST ${ep} on live Port 3000 MUST return 401 (got ${unauth.status})`);

        const tampered = await fetch(`${LIVE_URL}${ep}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer mdstaff.fakePayload.badSignature',
          },
          body: JSON.stringify({}),
        });
        assert.equal(tampered.status, 401, `Tampered token on POST ${ep} MUST return 401 (got ${tampered.status})`);
      }
      passCheck();

      return {
        livePort3000HtmlRtlPwaVerified: true,
        compiledDistBundlesVerified: assetRefs.length,
        serviceWorkersSyntaxValid: '2/2 (pwa-sw.js, sw-notifications.js)',
        staticAssetsLive200: `${staticAssets.length}/${staticAssets.length}`,
        aiAndSqlAuthGuardsVerified401: protectedPostEndpoints.length * 2,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE C4: 250 Concurrent Parallel Live HTTP Requests Burst directly on Port 3000
    // ------------------------------------------------------------------------
    await runSuite('C4-LIVE-PORT3000-250-BURST', '250 Concurrent Parallel Live HTTP Requests Burst on Port 3000', async () => {
      const doctorParam = encodeURIComponent('دکتر مهدی امیری');
      const liveTargets = [
        '/api/health',
        '/api/booking/public/info',
        `/api/booking/public/slots?dateKey=1405-09-20&doctorName=${doctorParam}`,
        '/api/platform/manifests',
        '/api/platform/signing-bundle',
        '/api/platform/capacitor-manifest',
        '/api/ios/webclip.mobileconfig',
        '/.well-known/apple-app-site-association',
        '/api/sms/status',
        '/manifest.webmanifest',
        '/version.json',
        '/widgets/widget-data.json',
      ];
      const latencies: number[] = [];
      const tStart = performance.now();
      const statuses = await Promise.all(
        Array.from({ length: 250 }, async (_, idx) => {
          const ep = liveTargets[idx % liveTargets.length];
          const tReq = performance.now();
          const res = await fetch(`${LIVE_URL}${ep}`);
          await res.text();
          latencies.push(performance.now() - tReq);
          return res.status;
        })
      );
      const wallMs = Math.round((performance.now() - tStart) * 100) / 100;
      const okCount = statuses.filter((s) => s === 200).length;
      const err5xx = statuses.filter((s) => s >= 500).length;
      assert.equal(okCount, 250, `Expected 250/250 HTTP 200 on live Port 3000, got ${okCount}/250`);
      assert.equal(err5xx, 0);
      passCheck();

      latencies.sort((a, b) => a - b);
      return {
        livePort3000BurstSuccess: `${okCount}/250 (100%)`,
        server5xxErrors: err5xx,
        wallTimeMs: wallMs,
        throughputReqPerSec: Math.round((250 / (wallMs / 1000)) * 10) / 10,
        avgLatencyMs: Math.round((latencies.reduce((s, x) => s + x, 0) / latencies.length) * 100) / 100,
        p95LatencyMs: percentile(latencies, 95),
        p99LatencyMs: percentile(latencies, 99),
        maxLatencyMs: Math.round(latencies[latencies.length - 1] * 100) / 100,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE C5: Post-Test Full Row-Content SHA-256 Zero-Data-Loss Proof
    // ------------------------------------------------------------------------
    await runSuite('C5-POST-SNAPSHOT-ZERO-LOSS-PROOF', 'Post-Test Full Row-Content SHA-256 Zero-Data-Loss Proof (15/15 Tables)', async () => {
      const afterSnapshot = await captureFullContentSnapshot();
      for (const table of PROTECTED_CLINIC_TABLES) {
        const b = beforeSnapshot[table];
        const a = afterSnapshot[table];
        assert.equal(a.count, b.count, `ZERO-DELETION VIOLATION on ${table}: ${b.count} -> ${a.count}`);
        assert.equal(
          a.fullContentSha256,
          b.fullContentSha256,
          `ROW-CONTENT MUTATION on ${table}: ${b.fullContentSha256} -> ${a.fullContentSha256}`
        );
      }
      passCheck();
      return {
        protectedTablesExactBitMatch: `${PROTECTED_CLINIC_TABLES.length}/${PROTECTED_CLINIC_TABLES.length}`,
        realRowsBefore: Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0),
        realRowsAfter: Object.values(afterSnapshot).reduce((s, x) => s + x.count, 0),
        deletedRealRows: 0,
        mutatedRealFields: 0,
      };
    });

    console.log('\n========================================================================');
    console.log('🏆 MASTER PRE-RELEASE CERTIFICATION PASSED 100% ON LIVE PORT 3000!');
    console.log(`🆔 CERTIFICATION ID: ${CERT_RUN_ID}`);
    console.log(`📊 TOTAL ASSERTION CHECKS PASSED: ${totalChecksPassed}`);
    console.log('🛡️ 15/15 TABLES BIT-FOR-BIT IDENTICAL (0 ROWS DELETED, 0 FIELDS MUTATED)');
    console.log('========================================================================');
  } catch (err) {
    console.error('\n❌ MASTER CERTIFICATION FAILED:', err);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
    process.exit(process.exitCode ?? 0);
  }
}

main();
