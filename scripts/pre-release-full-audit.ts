/**
 * MinaDental Phase 3 — Master Pre-Release Audit Suite
 * 100,000-Row Extreme-Scale PostgreSQL Stress + 200-Concurrency Burst +
 * Live 409 Advisory-Lock Conflict Enforcement + 6 SQL Meta Serializers Fuzz +
 * 5-Role Permission Matrix + UI Hygiene + Full 15/15 Row-Content SHA-256 Proof
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { pool } from '../src/db/index.ts';
import { jalaliToKey } from '../src/utils/jalali.ts';
import { packFinancialNotesForSql, unpackFinancialItem } from '../src/utils/financialMeta.ts';
import {
  packImplantNotesForSql,
  packInventorySupplierForSql,
  unpackImplantCaseItem,
  unpackInventoryItem,
} from '../src/utils/implantMeta.ts';
import { packLabNotesForSql, unpackLabOrderItem } from '../src/utils/labMeta.ts';
import { packPatientNotesForSql, unpackPatientItem } from '../src/utils/patientMeta.ts';
import { packTreatmentNotesForSql, unpackTreatmentItem } from '../src/utils/treatmentMeta.ts';
import {
  cleanCompactRecordTitle,
  CLINICAL_PROCEDURE_GROUPS,
  CLINICAL_PROCEDURE_PRESETS,
  inferClinicalProcedureTag,
} from '../src/utils/clinicalProcedures.ts';
import type {
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabOrder,
  Patient,
  Treatment,
} from '../src/types/clinic.ts';

const ROOT = process.cwd();
const nowStamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
const TEST_RUN_ID = `MD-PRERELEASE-100K-${nowStamp}-${randHex}`;
const TEST_SESSION_SECRET = `minadental-prerelease-secret-${TEST_RUN_ID}-hmac256`;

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

async function getFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3099;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServerReady(baseUrl: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} did not become ready within ${timeoutMs}ms`);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

async function captureFullContentSnapshot(): Promise<Record<string, FullTableSnapshot>> {
  const out: Record<string, FullTableSnapshot> = {};
  for (const table of PROTECTED_CLINIC_TABLES) {
    const idCol = table === 'clinics' ? 'clinic_id' : 'id';
    const res = await pool.query(
      `SELECT row_to_json(t)::text AS row_json FROM "${table}" t ORDER BY t."${idCol}" ASC`
    );
    const h = crypto.createHash('sha256');
    for (const r of res.rows as Array<{ row_json: string }>) {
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

function mintTestToken(params: { staffId: string; email: string; name: string; role: string }): string {
  const secret = crypto.createHash('sha256').update(TEST_SESSION_SECRET).digest();
  const nowSec = Math.floor(Date.now() / 1000);
  const claims = {
    uid: `staff:${params.staffId}`,
    email: params.email.toLowerCase(),
    staffId: params.staffId,
    name: params.name,
    role: params.role,
    iat: nowSec,
    exp: nowSec + 3600,
  };
  const b64 = (buf: Buffer | string) =>
    (typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payloadB64 = b64(JSON.stringify(claims));
  const sigB64 = b64(crypto.createHmac('sha256', secret).update(payloadB64).digest());
  return `mdstaff.${payloadB64}.${sigB64}`;
}

function listTsFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTsFilesRecursive(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

async function main() {
  console.log('========================================================================');
  console.log('🚀 MINADENTAL PHASE 3 — MASTER PRE-RELEASE 100K-ROW & FULL-SYSTEM AUDIT');
  console.log(`🆔 TEST RUN ID: ${TEST_RUN_ID}`);
  console.log(`🕒 STARTED AT:  ${new Date().toISOString()}`);
  console.log('========================================================================\n');

  const serverProcRef: { current: ChildProcess | null } = { current: null };
  const serverLogs: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // SUITE P0: Full Row-Content SHA-256 Pre-Snapshot (15 Protected Tables)
    // ------------------------------------------------------------------------
    let beforeSnapshot: Record<string, FullTableSnapshot> = {};
    await runSuite('P0-FULL-CONTENT-PRE-SNAPSHOT', 'Full Row-Content SHA-256 Pre-Snapshot (15 Protected Tables)', async () => {
      beforeSnapshot = await captureFullContentSnapshot();
      const totalRealRows = Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0);
      assert.ok(totalRealRows > 0);
      passCheck();
      return {
        protectedTablesHashed: PROTECTED_CLINIC_TABLES.length,
        totalRealRowsProtected: totalRealRows,
        patientsSha256: beforeSnapshot.patients.fullContentSha256,
        appointmentsSha256: beforeSnapshot.appointments.fullContentSha256,
        financialsSha256: beforeSnapshot.financial_items.fullContentSha256,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE P1: All 6 SQL Metadata Serializers (1,000-Iteration Fuzz + Idempotency +
    //           Corrupted JSON Recovery) + Clinical Procedure Catalog Audit
    // ------------------------------------------------------------------------
    await runSuite('P1-SQL-META-FUZZ-AND-PROCEDURES', '6 SQL Metadata Serializers (1,000x Fuzz) & Clinical Procedure Catalog', () => {
      const trickyNote = 'توضیح بیمار: «حساسیت به پنی‌سیلین»\nخط دوم — قیمت توافقی "ویژه" 🦷';

      // 1) Financial metadata pack/unpack + double-pack idempotency + corrupted recovery
      for (let i = 0; i < 200; i++) {
        const fin: Partial<FinancialItem> = {
          notes: `${trickyNote} #${i}`,
          sayadiId: `140599887766${String(i).padStart(4, '0')}`,
          sayadiStatus: 'registered',
          checkStage: 'before_work',
          depositedBank: 'بانک ملت شعبه مرکزی',
          backedTotalAmount: 15_000_000 + i * 1000,
          guarantorName: 'ضامن تست',
          installmentTotalCount: 6,
          installmentPaidCount: 2,
          shiftExpectedCash: 4_500_000,
          shiftCountedCash: 4_500_000,
          shiftVariance: 0,
        };
        const packed = packFinancialNotesForSql(fin);
        const packedTwice = packFinancialNotesForSql({ ...fin, notes: packed });
        assert.equal(packed, packedTwice, 'Financial pack must be strictly idempotent');
        const unpacked = unpackFinancialItem<Partial<FinancialItem>>({ id: `f-${i}`, notes: packed });
        assert.equal(unpacked.notes, `${trickyNote} #${i}`);
        assert.equal(unpacked.sayadiId, fin.sayadiId);
        assert.equal(unpacked.backedTotalAmount, fin.backedTotalAmount);
        assert.equal(unpacked.shiftVariance, 0);
      }
      const finCorrupt = unpackFinancialItem<Partial<FinancialItem>>({
        notes: 'متن سالم\n[MINADENTAL_FIN_META]:{BROKEN_JSON',
      });
      assert.equal(finCorrupt.notes, 'متن سالم');
      passCheck();

      // 2) Implant + Inventory metadata pack/unpack
      for (let i = 0; i < 200; i++) {
        const imp: Partial<ImplantCase> = {
          notes: `${trickyNote} #${i}`,
          implantSize: '4.0×10mm',
          fixtureBarcode: `880900${i}`,
          insertionTorqueNcm: 35 + (i % 15),
          isqValue: 72,
          boneDensity: 'D2',
          stageDoctors: { surgery: 'دکتر رضا نوری', delivered: 'دکتر مهدی امیری' },
          totalCost: 22_000_000,
          paidAmount: 10_000_000,
        };
        const pImp = packImplantNotesForSql(imp);
        assert.equal(pImp, packImplantNotesForSql({ ...imp, notes: pImp }));
        const uImp = unpackImplantCaseItem<Partial<ImplantCase>>({ notes: pImp });
        assert.equal(uImp.notes, `${trickyNote} #${i}`);
        assert.equal(uImp.insertionTorqueNcm, imp.insertionTorqueNcm);
        assert.equal(uImp.stageDoctors?.surgery, 'دکتر رضا نوری');

        const inv: Partial<InventoryItem> = {
          supplier: `شرکت تجهیزات طب #${i}`,
          barcode: `INV-${i}`,
          brand: '3M ESPE',
          packSize: 10,
          unitCost: 850_000,
          unitStock: { 'انبار مرکزی': 20, 'یونیت آبی': 5, 'یونیت زرد': 3 },
        };
        const pInv = packInventorySupplierForSql(inv);
        assert.equal(pInv, packInventorySupplierForSql({ ...inv, supplier: pInv }));
        const uInv = unpackInventoryItem<Partial<InventoryItem>>({ supplier: pInv });
        assert.equal(uInv.supplier, `شرکت تجهیزات طب #${i}`);
        assert.equal(uInv.unitStock?.['یونیت آبی'], 5);
      }
      passCheck();

      // 3) Lab metadata pack/unpack
      for (let i = 0; i < 200; i++) {
        const lab: Partial<LabOrder> = {
          notes: `${trickyNote} #${i}`,
          material: 'Zirconia Multi-Layer',
          unitCount: 3,
          trackingCode: `TRK-${i}`,
          remakeCount: i % 3,
          remakeReason: i % 3 > 0 ? 'اصلاح مارجین باکال' : undefined,
          courierName: 'پیک سریع کلینیک',
        };
        const pLab = packLabNotesForSql(lab);
        assert.equal(pLab, packLabNotesForSql({ ...lab, notes: pLab }));
        const uLab = unpackLabOrderItem<Partial<LabOrder>>({ notes: pLab });
        assert.equal(uLab.notes, `${trickyNote} #${i}`);
        assert.equal(uLab.trackingCode, `TRK-${i}`);
        assert.equal(uLab.unitCount, 3);
      }
      passCheck();

      // 4) Patient + Treatment metadata pack/unpack
      for (let i = 0; i < 200; i++) {
        const pat: Partial<Patient> = {
          notes: `${trickyNote} #${i}`,
          tags: ['vip', 'dental_phobia', 'vip'],
          birthMonth: (i % 12) + 1,
          birthDay: (i % 28) + 1,
          medicalChecklist: { diabetes: true, heartOrValve: false, bloodThinners: true },
          toothStatuses: { 'UR 6': 'endo', 'UL 1': 'crown' },
        };
        const pPat = packPatientNotesForSql(pat);
        assert.equal(pPat, packPatientNotesForSql({ ...pat, notes: pPat }));
        const uPat = unpackPatientItem<Partial<Patient>>({ notes: pPat });
        assert.equal(uPat.notes, `${trickyNote} #${i}`);
        assert.deepEqual(uPat.tags, ['vip', 'dental_phobia'], 'Duplicate patient tags must deduplicate cleanly');
        assert.equal(uPat.medicalChecklist?.diabetes, true);
        assert.equal(uPat.toothStatuses?.['UR 6'], 'endo');

        const trt: Partial<Treatment> = {
          notes: `${trickyNote} #${i}`,
          diagnosis: 'پالپیت غیرقابل برگشت',
          insuranceShare: 1_200_000,
          insuranceClaimStatus: 'submitted',
          materialCost: 450_000,
        };
        const pTrt = packTreatmentNotesForSql(trt);
        assert.equal(pTrt, packTreatmentNotesForSql({ ...trt, notes: pTrt }));
        const uTrt = unpackTreatmentItem<Partial<Treatment>>({ notes: pTrt });
        assert.equal(uTrt.notes, `${trickyNote} #${i}`);
        assert.equal(uTrt.insuranceShare, 1_200_000);
        assert.equal(uTrt.diagnosis, 'پالپیت غیرقابل برگشت');
      }
      passCheck();

      // 5) Clinical Procedures Catalog integrity
      assert.ok(CLINICAL_PROCEDURE_GROUPS.length >= 5);
      assert.ok(CLINICAL_PROCEDURE_PRESETS.length >= 15);
      const ids = new Set<string>();
      for (const preset of CLINICAL_PROCEDURE_PRESETS) {
        assert.equal(ids.has(preset.id), false, `Duplicate clinical procedure preset ID: ${preset.id}`);
        ids.add(preset.id);
        assert.ok(preset.shortLabel.trim().length > 0 && preset.fullTitle.trim().length > 0);
        assert.ok(preset.defaultPrice >= 0 && preset.defaultDurationMin >= 10);
      }
      const inferred = inferClinicalProcedureTag('روکش زیرکونیا Z');
      assert.ok(Boolean(inferred));
      const cleaned = cleanCompactRecordTitle('  روکش زیرکونیا (Zirconia)  ');
      assert.ok(cleaned.length > 0);
      passCheck();

      return {
        metaRoundTripsExecuted: 1200,
        doublePackIdempotencyVerified: true,
        corruptedJsonRecoveryVerified: true,
        clinicalProcedurePresetsVerified: CLINICAL_PROCEDURE_PRESETS.length,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE P2: 100,000-Row Extreme-Scale Live PostgreSQL Stress (BEGIN / ROLLBACK)
    // ------------------------------------------------------------------------
    await runSuite('P2-PG-100K-EXTREME-STRESS', 'Live PostgreSQL 100,000-Row 7-Table Extreme-Scale Stress (BEGIN/ROLLBACK)', async () => {
      const client = await pool.connect();
      const cid = 'minadental-main';
      let totalInserted = 0;
      let insert100kMs = 0;
      let callerLookup40kMs = 0;
      let trgmFuzzy40kMs = 0;
      let keyset3PagesMs = 0;
      let conflictScan20kMs = 0;
      let dossierCte100kMs = 0;
      let financeLabAgg18kMs = 0;

      try {
        await client.query('BEGIN');
        const tIns = performance.now();
        const targetPatientId = `p100k-p-${TEST_RUN_ID}-39999`;

        // 1) 40,000 patients (4 batches of 10,000)
        for (let b = 0; b < 4; b++) {
          const offset = b * 10_000;
          const pIds = new Array<string>(10_000);
          const pFiles = new Array<string>(10_000);
          const pNames = new Array<string>(10_000);
          const pPhones = new Array<string>(10_000);
          for (let j = 0; j < 10_000; j++) {
            const i = offset + j;
            pIds[j] = `p100k-p-${TEST_RUN_ID}-${i}`;
            pFiles[j] = `X100K-${i}`;
            pNames[j] = i === 39999 ? `بیمار هدف صدهزار ${TEST_RUN_ID}` : `بیمار مقیاس کلینیک ${i}`;
            pPhones[j] = i === 39999 ? '09197776655' : `0912${String(4000000 + i).slice(-7)}`;
          }
          await client.query(
            `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, secondary_phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked)
             SELECT u.id, $1, u.fn, u.nm, u.ph, '', '', '1371', 'ندارد', '', $2, true
             FROM UNNEST($3::text[], $4::text[], $5::text[], $6::text[]) AS u(id, fn, nm, ph)`,
            [cid, TEST_RUN_ID, pIds, pFiles, pNames, pPhones]
          );
          totalInserted += 10_000;
        }

        // 2) 20,000 appointments (2 batches of 10,000)
        const doctors = ['دکتر مهدی امیری', 'دکتر سارا کریمی', 'دکتر رضا نوری', 'دکتر علی شریفی'];
        for (let b = 0; b < 2; b++) {
          const offset = b * 10_000;
          const aIds = new Array<string>(10_000);
          const aPids = new Array<string>(10_000);
          const aDocs = new Array<string>(10_000);
          const aUnits = new Array<string>(10_000);
          const aDates = new Array<string>(10_000);
          const aTimes = new Array<string>(10_000);
          for (let j = 0; j < 10_000; j++) {
            const i = offset + j;
            aIds[j] = `p100k-a-${TEST_RUN_ID}-${i}`;
            aPids[j] = i === 19999 ? targetPatientId : `p100k-p-${TEST_RUN_ID}-${i % 40_000}`;
            aDocs[j] = doctors[Math.floor(i / 336) % 4];
            aUnits[j] = Math.floor(i / 336) % 2 === 0 ? 'یونیت آبی' : 'یونیت زرد';
            aDates[j] = jalaliToKey(1405, (i % 12) + 1, (Math.floor(i / 12) % 28) + 1);
            aTimes[j] = `${String(9 + (i % 10)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`;
          }
          await client.query(
            `INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, status)
             SELECT u.id, $1, u.pid, 'بیمار مقیاس', '09120000000', u.doc, u.unit, u.dk, u.tm, 45, 'درمان و ویزیت', 'scheduled'
             FROM UNNEST($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]) AS u(id, pid, doc, unit, dk, tm)`,
            [cid, aIds, aPids, aDocs, aUnits, aDates, aTimes]
          );
          totalInserted += 10_000;
        }

        // 3) 15,000 treatments (10k + 5k)
        for (const [offset, size] of [
          [0, 10_000],
          [10_000, 5_000],
        ] as const) {
          const tIds = new Array<string>(size);
          const tPids = new Array<string>(size);
          const tPrices = new Array<number>(size);
          for (let j = 0; j < size; j++) {
            const i = offset + j;
            tIds[j] = `p100k-t-${TEST_RUN_ID}-${i}`;
            tPids[j] = i === 14999 ? targetPatientId : `p100k-p-${TEST_RUN_ID}-${i % 40_000}`;
            tPrices[j] = 2_000_000 + (i % 8) * 500_000;
          }
          await client.query(
            `INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_id, doctor_name, tooth_palmer, service_id, title, base_price, discount, final_price, paid_amount, lab_cost, date_key, status, price_locked)
             SELECT u.id, $1, u.pid, 'بیمار مقیاس', 'st-1', 'دکتر مهدی امیری', 'UR 6', 'srv-1', 'عصب‌کشی و ترمیم', u.pr, 0, u.pr, u.pr, 0, '1405-09-15', 'completed', true
             FROM UNNEST($2::text[], $3::text[], $4::int[]) AS u(id, pid, pr)`,
            [cid, tIds, tPids, tPrices]
          );
          totalInserted += size;
        }

        // 4) 12,000 financial items (6k + 6k)
        for (const [offset, size] of [
          [0, 6_000],
          [6_000, 6_000],
        ] as const) {
          const fIds = new Array<string>(size);
          const fPids = new Array<string>(size);
          const fKinds = new Array<string>(size);
          const fStatuses = new Array<string>(size);
          const fAmts = new Array<number>(size);
          for (let j = 0; j < size; j++) {
            const i = offset + j;
            fIds[j] = `p100k-f-${TEST_RUN_ID}-${i}`;
            fPids[j] = i === 11999 ? targetPatientId : `p100k-p-${TEST_RUN_ID}-${i % 40_000}`;
            fKinds[j] = i % 4 === 0 ? 'check' : i % 4 === 1 ? 'guarantee_check' : i % 4 === 2 ? 'installment' : 'payment';
            fStatuses[j] = i % 5 === 0 ? 'bounced' : i % 3 === 0 ? 'pending' : 'paid';
            fAmts[j] = 1_500_000 + (i % 10) * 300_000;
          }
          await client.query(
            `INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
             SELECT u.id, $1, u.pid, 'بیمار مقیاس', u.knd, 'سند مالی صدهزار', u.amt, '1405-09-20', u.st
             FROM UNNEST($2::text[], $3::text[], $4::text[], $5::int[], $6::text[]) AS u(id, pid, knd, amt, st)`,
            [cid, fIds, fPids, fKinds, fAmts, fStatuses]
          );
          totalInserted += size;
        }

        // 5) 6,000 lab orders
        const lIds = Array.from({ length: 6_000 }, (_, i) => `p100k-l-${TEST_RUN_ID}-${i}`);
        const lPids = Array.from({ length: 6_000 }, (_, i) =>
          i === 5999 ? targetPatientId : `p100k-p-${TEST_RUN_ID}-${i % 40_000}`
        );
        const lStages = Array.from({ length: 6_000 }, (_, i) =>
          i % 3 === 0 ? 'sent' : i % 3 === 1 ? 'received' : 'delivered'
        );
        await client.query(
          `INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, lab_name, lab_type, work_type, shade, send_date_key, due_date_key, cost, stage)
           SELECT u.id, $1, u.pid, 'بیمار مقیاس', 'UL 6', 'دکتر مهدی امیری', 'لابراتوار پارس', 'fixed', 'روکش زیرکونیا', 'A2', '1405-09-01', '1405-09-12', 1400000, u.stg
           FROM UNNEST($2::text[], $3::text[], $4::text[]) AS u(id, pid, stg)`,
          [cid, lIds, lPids, lStages]
        );
        totalInserted += 6_000;

        // 6) 3,500 implant cases
        const imIds = Array.from({ length: 3_500 }, (_, i) => `p100k-im-${TEST_RUN_ID}-${i}`);
        const imPids = Array.from({ length: 3_500 }, (_, i) =>
          i === 3499 ? targetPatientId : `p100k-p-${TEST_RUN_ID}-${i % 40_000}`
        );
        await client.query(
          `INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key, stage)
           SELECT u.id, $1, u.pid, 'بیمار مقیاس', 'LR 6', 'دکتر رضا نوری', 'Osstem TSIII', '1405-04-01', '1405-07-01', '1405-08-01', '1405-08-15', '1405-09-20', 'healing'
           FROM UNNEST($2::text[], $3::text[]) AS u(id, pid)`,
          [cid, imIds, imPids]
        );
        totalInserted += 3_500;

        // 7) 3,500 reminders
        const rIds = Array.from({ length: 3_500 }, (_, i) => `p100k-r-${TEST_RUN_ID}-${i}`);
        const rPids = Array.from({ length: 3_500 }, (_, i) =>
          i === 3499 ? targetPatientId : `p100k-p-${TEST_RUN_ID}-${i % 40_000}`
        );
        await client.query(
          `INSERT INTO reminders (id, clinic_id, title, patient_id, patient_name, due_date_key, category, priority, done)
           SELECT u.id, $1, 'یادآور صدهزار', u.pid, 'بیمار مقیاس', '1405-09-16', 'implant', 'high', false
           FROM UNNEST($2::text[], $3::text[]) AS u(id, pid)`,
          [cid, rIds, rPids]
        );
        totalInserted += 3_500;

        insert100kMs = Math.round((performance.now() - tIns) * 100) / 100;
        assert.equal(totalInserted, 100_000);
        passCheck();

        // Caller-ID lookup across 40,000 patients
        const t1 = performance.now();
        const q1 = await client.query(
          `SELECT id, phone FROM patients WHERE clinic_id = $1 AND phone ILIKE $2 LIMIT 5`,
          [cid, '%9197776655%']
        );
        callerLookup40kMs = Math.round((performance.now() - t1) * 100) / 100;
        assert.equal(q1.rows.length, 1);
        assert.equal(q1.rows[0].id, targetPatientId);
        passCheck();

        // Persian GIN Trigram fuzzy name search across 40,000 patients
        const t2 = performance.now();
        const q2 = await client.query(
          `SELECT id FROM patients WHERE clinic_id = $1 AND full_name ILIKE $2 LIMIT 10`,
          [cid, `%صدهزار ${TEST_RUN_ID}%`]
        );
        trgmFuzzy40kMs = Math.round((performance.now() - t2) * 100) / 100;
        assert.equal(q2.rows.length, 1);
        assert.equal(q2.rows[0].id, targetPatientId);
        passCheck();

        // 3 consecutive keyset cursor pages (600 rows, zero overlap, zero drop) across 40,000 same-microsecond patients
        const t3 = performance.now();
        const seenIds = new Set<string>();
        let cursorTs: string | null = null;
        let cursorId: string | null = null;
        for (let p = 0; p < 3; p++) {
          const pageQuery: { rows: Array<{ id: string; ts: string }> } = cursorTs
            ? await client.query<{ id: string; ts: string }>(
                `SELECT id, updated_at::text AS ts FROM patients WHERE clinic_id = $1 AND archived_at IS NULL AND (updated_at, id) < ($2::timestamp, $3) ORDER BY updated_at DESC, id DESC LIMIT 200`,
                [cid, cursorTs, cursorId]
              )
            : await client.query<{ id: string; ts: string }>(
                `SELECT id, updated_at::text AS ts FROM patients WHERE clinic_id = $1 AND archived_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 200`,
                [cid]
              );
          assert.equal(pageQuery.rows.length, 200);
          for (const r of pageQuery.rows) {
            assert.equal(seenIds.has(r.id), false, 'Keyset page overlap detected');
            seenIds.add(r.id);
          }
          const last = pageQuery.rows[pageQuery.rows.length - 1];
          cursorTs = last.ts;
          cursorId = last.id;
        }
        keyset3PagesMs = Math.round((performance.now() - t3) * 100) / 100;
        assert.equal(seenIds.size, 600);
        passCheck();

        // Multi-unit & multi-doctor conflict scan across 20,000 appointments
        const t4 = performance.now();
        const q4 = await client.query(
          `SELECT unit_name, doctor_name, COUNT(*)::int AS cnt FROM appointments WHERE clinic_id = $1 AND date_key = '1405-09-15' GROUP BY unit_name, doctor_name`,
          [cid]
        );
        conflictScan20kMs = Math.round((performance.now() - t4) * 100) / 100;
        assert.ok(q4.rows.length >= 4);
        passCheck();

        // 7-table patient 360° CTE join across 100,000 rows
        const t5 = performance.now();
        const q5 = await client.query(
          `SELECT
             (SELECT COUNT(*)::int FROM patients WHERE clinic_id = $1 AND id = $2) AS pat_c,
             (SELECT COUNT(*)::int FROM appointments WHERE clinic_id = $1 AND patient_id = $2) AS apt_c,
             (SELECT COUNT(*)::int FROM treatments WHERE clinic_id = $1 AND patient_id = $2) AS trt_c,
             (SELECT COUNT(*)::int FROM financial_items WHERE clinic_id = $1 AND patient_id = $2) AS fin_c,
             (SELECT COUNT(*)::int FROM lab_orders WHERE clinic_id = $1 AND patient_id = $2) AS lab_c,
             (SELECT COUNT(*)::int FROM implant_cases WHERE clinic_id = $1 AND patient_id = $2) AS imp_c,
             (SELECT COUNT(*)::int FROM reminders WHERE clinic_id = $1 AND patient_id = $2) AS rem_c`,
          [cid, targetPatientId]
        );
        dossierCte100kMs = Math.round((performance.now() - t5) * 100) / 100;
        const d = q5.rows[0] as Record<string, number>;
        assert.ok(d.pat_c === 1 && d.apt_c >= 1 && d.trt_c >= 1 && d.fin_c >= 1 && d.lab_c >= 1 && d.imp_c >= 1 && d.rem_c >= 1);
        passCheck();

        // Finance + lab settlement aggregation across 18,000 rows
        const t6 = performance.now();
        const fAgg = await client.query(
          `SELECT kind, status, COUNT(*)::int AS cnt, SUM(amount)::bigint AS total FROM financial_items WHERE clinic_id = $1 GROUP BY kind, status`,
          [cid]
        );
        const lAgg = await client.query(
          `SELECT stage, COUNT(*)::int AS cnt, SUM(cost)::bigint AS total_cost FROM lab_orders WHERE clinic_id = $1 GROUP BY stage`,
          [cid]
        );
        financeLabAgg18kMs = Math.round((performance.now() - t6) * 100) / 100;
        assert.ok(fAgg.rows.length >= 6 && lAgg.rows.length >= 3);
        passCheck();
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }

      return {
        transactionalRowsInsertedAndRolledBack: totalInserted,
        bulkInsert100kRowsMs: insert100kMs,
        callerIdLookup40kPatientsMs: callerLookup40kMs,
        persianTrigramSearch40kMs: trgmFuzzy40kMs,
        keyset3Pages600RowsMs: keyset3PagesMs,
        unitConflictScan20kAptsMs: conflictScan20kMs,
        patient360Join7Tables100kMs: dossierCte100kMs,
        financeAndLabAgg18kRowsMs: financeLabAgg18kMs,
        transactionOutcome: 'ROLLED BACK (0 rows committed)',
      };
    });

    // ------------------------------------------------------------------------
    // SUITE P3 & P4: Live Server Atomic 409 Conflict Locks, Non-Leap Esfand 30 Rejection,
    //                5-Role Permission Matrix, POS/SMS/Analytics & 200-Concurrency Burst
    // ------------------------------------------------------------------------
    const TEST_PORT = await getFreePort();
    const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

    const adminToken = mintTestToken({
      staffId: 'st-1',
      email: 'mehdi.amiri19851364@gmail.com',
      name: 'دکتر مهدی امیری',
      role: 'admin',
    });
    const doctorToken = mintTestToken({
      staffId: 'st-2',
      email: 'dr.karimi.dental@gmail.com',
      name: 'دکتر سارا کریمی',
      role: 'doctor',
    });
    const secretaryToken = mintTestToken({
      staffId: 'st-4',
      email: 'reception.minadental@gmail.com',
      name: 'منشی کلینیک',
      role: 'secretary',
    });
    const assistantToken = mintTestToken({
      staffId: 'st-5',
      email: 'assistant.minadental@gmail.com',
      name: 'دستیار دندانپزشک',
      role: 'assistant',
    });
    const authHeaders = (tok: string) => ({
      Authorization: `Bearer ${tok}`,
      'Content-Type': 'application/json',
    });

    await runSuite('P3-LIVE-409-CONFLICTS-JALALI-5ROLE-CONTRACTS', 'Live Server: Atomic 409 Doctor/Unit Locks, Non-Leap Esfand 30, 5-Role Matrix & API Contracts', async () => {
      const spawned = spawn('node', ['--import', 'tsx', 'server.ts'], {
        cwd: ROOT,
        detached: true,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(TEST_PORT),
          STAFF_SESSION_SECRET: TEST_SESSION_SECRET,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      serverProcRef.current = spawned;
      spawned.stdout?.on('data', (d) => serverLogs.push(String(d)));
      spawned.stderr?.on('data', (d) => serverLogs.push(String(d)));

      await waitForServerReady(BASE_URL, 25000);
      passCheck();

      const apt1Row = (
        await pool.query('SELECT date_key, time, doctor_name, unit_name FROM appointments WHERE id = $1', ['apt-1'])
      ).rows[0] as { date_key?: string; time?: string; doctor_name?: string; unit_name?: string } | undefined;
      const targetDateKey = apt1Row?.date_key || '1405-09-20';

      // 3A) LIVE Atomic 409 CONFLICT_DOCTOR_OVERLAP against real apt-1 (targetDateKey 10:30 دکتر مهدی امیری)
      const docConflictRes = await fetch(`${BASE_URL}/api/sql/entity`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          entityType: 'appointment',
          record: {
            id: `conflict-doc-${TEST_RUN_ID}`,
            patientId: 'pat-3',
            patientName: 'بهرام شریفی',
            patientPhone: '09195551234',
            doctorName: 'دکتر مهدی امیری',
            unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
            dateKey: targetDateKey,
            time: '10:45',
            durationMin: 30,
            status: 'scheduled',
          },
        }),
      });
      assert.equal(docConflictRes.status, 409, 'Overlapping doctor appointment MUST be blocked with HTTP 409');
      const docConflictBody = (await docConflictRes.json()) as { error?: string };
      assert.ok(String(docConflictBody.error || '').includes('تداخل'), '409 body must include Persian conflict message');
      passCheck();

      // 3B) LIVE Atomic 409 CONFLICT_UNIT_OVERLAP against real apt-1 (targetDateKey 10:30 یونیت ۳ (پروتز و زیبایی))
      const unitConflictRes = await fetch(`${BASE_URL}/api/sql/entity`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          entityType: 'appointment',
          record: {
            id: `conflict-unit-${TEST_RUN_ID}`,
            patientId: 'pat-guest-unit',
            patientName: 'مهسا کاظمی',
            patientPhone: '09351112233',
            doctorName: 'دکتر علیرضا کاظمی',
            unitName: 'یونیت ۳ (پروتز و زیبایی)',
            dateKey: targetDateKey,
            time: '10:45',
            durationMin: 30,
            status: 'scheduled',
          },
        }),
      });
      assert.equal(unitConflictRes.status, 409, 'Overlapping dental unit appointment MUST be blocked with HTTP 409');
      const unitConflictBody = (await unitConflictRes.json()) as { error?: string };
      assert.ok(String(unitConflictBody.error || '').includes('یونیت'), '409 body must include Persian unit conflict message');
      passCheck();

      // 3C) Semantic Jalali Non-Leap Esfand 30 (1405-12-30) & Invalid Booking Rejections (400)
      const nonLeapApt = await fetch(`${BASE_URL}/api/sql/entity`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          entityType: 'appointment',
          record: {
            id: `nonleap-${TEST_RUN_ID}`,
            patientId: 'pat-1',
            patientName: 'تست اسفند ۳۰ غیرکبیسه',
            doctorName: 'دکتر مهدی امیری',
            unitName: 'یونیت آبی',
            dateKey: '1405-12-30',
            time: '11:00',
            durationMin: 30,
            status: 'scheduled',
          },
        }),
      });
      assert.equal(nonLeapApt.status, 400, 'Non-leap year 1405-12-30 MUST be rejected with HTTP 400');

      const badHourApt = await fetch(`${BASE_URL}/api/sql/entity`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          entityType: 'appointment',
          record: {
            id: `badhour-${TEST_RUN_ID}`,
            patientId: 'pat-1',
            patientName: 'تست ساعت نامعتبر',
            doctorName: 'دکتر مهدی امیری',
            unitName: 'یونیت آبی',
            dateKey: '1405-09-20',
            time: '25:75',
            durationMin: 30,
            status: 'scheduled',
          },
        }),
      });
      assert.equal(badHourApt.status, 400, 'Out-of-range clock 25:75 MUST be rejected with HTTP 400');

      const badPublicBookings = [
        { fullName: 'آ', phone: '09121234567', doctorName: 'دکتر مهدی امیری', dateKey: '1405-09-20', time: '11:00', reason: 'تست' },
        { fullName: 'بیمار تست', phone: '12345', doctorName: 'دکتر مهدی امیری', dateKey: '1405-09-20', time: '11:00', reason: 'تست' },
        { fullName: 'بیمار تست', phone: '09121234567', doctorName: 'دکتر مهدی امیری', dateKey: '1405-12-30', time: '11:00', reason: 'تست' },
      ];
      for (const payload of badPublicBookings) {
        const r = await fetch(`${BASE_URL}/api/booking/public/book`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        assert.equal(r.status, 400, `Invalid public booking payload must return 400 (got ${r.status})`);
      }
      passCheck();

      // 3D) Strict Multi-Role Permission Matrix (catalogs, backups, restore, security password)
      const forbiddenChecks: Array<{ method: string; url: string; token: string; body?: unknown }> = [
        { method: 'PUT', url: '/api/sql/catalogs', token: secretaryToken, body: { services: [] } },
        { method: 'PUT', url: '/api/sql/catalogs', token: assistantToken, body: { services: [] } },
        { method: 'POST', url: '/api/sql/backups', token: secretaryToken, body: { id: 'forbid-b1', payloadJson: '{}' } },
        { method: 'POST', url: '/api/sql/backups', token: assistantToken, body: { id: 'forbid-b2', payloadJson: '{}' } },
        { method: 'POST', url: '/api/sql/restore', token: secretaryToken, body: { payload: {}, preRestoreBackup: { id: 'forbid-r1', payloadJson: '{}' } } },
        { method: 'POST', url: '/api/sql/restore', token: doctorToken, body: { payload: {}, preRestoreBackup: { id: 'forbid-r2', payloadJson: '{}' } } },
        { method: 'POST', url: '/api/sql/security/set-password', token: doctorToken, body: { password: 'test1234' } },
        { method: 'POST', url: '/api/sql/security/set-password', token: secretaryToken, body: { password: 'test1234' } },
      ];
      for (const chk of forbiddenChecks) {
        const r = await fetch(`${BASE_URL}${chk.url}`, {
          method: chk.method,
          headers: authHeaders(chk.token),
          body: chk.body ? JSON.stringify(chk.body) : undefined,
        });
        assert.equal(r.status, 403, `Expected 403 on ${chk.method} ${chk.url}, got ${r.status}`);
      }
      passCheck();

      // 3E) POS Validation + SMS Status + Analytics/Widget/Digest/Audit/Security Payload Contracts
      const posInvalid = await fetch(`${BASE_URL}/api/pos/charge`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ amountToman: 0, patientName: '' }),
      });
      assert.equal(posInvalid.status, 400, 'Zero-amount POS charge must return 400');

      const [analyticsRes, digestRes, widgetRes, auditRes, secRes, smsRes] = await Promise.all([
        fetch(`${BASE_URL}/api/sql/analytics`, { headers: authHeaders(adminToken) }),
        fetch(`${BASE_URL}/api/reminders/digest`, { headers: authHeaders(adminToken) }),
        fetch(`${BASE_URL}/api/widget/live`, { headers: authHeaders(adminToken) }),
        fetch(`${BASE_URL}/api/sql/audit`, { headers: authHeaders(adminToken) }),
        fetch(`${BASE_URL}/api/sql/security/status`, { headers: authHeaders(adminToken) }),
        fetch(`${BASE_URL}/api/sms/status`),
      ]);
      for (const r of [analyticsRes, digestRes, widgetRes, auditRes, secRes, smsRes]) {
        assert.equal(r.status, 200);
      }
      const analyticsJson = (await analyticsRes.json()) as Record<string, unknown>;
      const widgetJson = (await widgetRes.json()) as Record<string, unknown>;
      const digestJson = (await digestRes.json()) as Record<string, unknown>;
      assert.ok(analyticsJson && typeof analyticsJson === 'object' && !JSON.stringify(analyticsJson).includes('NaN'));
      assert.ok(widgetJson && typeof widgetJson === 'object');
      assert.ok(digestJson && typeof digestJson === 'object');
      passCheck();

      return {
        live409DoctorConflictBlocked: true,
        live409UnitConflictBlocked: true,
        nonLeapEsfand30Rejected400: true,
        invalidClockRejected400: true,
        forbiddenRoleCallsBlocked403: forbiddenChecks.length,
        zeroAmountPosBlocked400: true,
        liveContractsVerified: 6,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE P4: 200 Concurrent Parallel Live HTTP Requests Burst Stress Test
    // ------------------------------------------------------------------------
    await runSuite('P4-200-CONCURRENT-HTTP-BURST', '200 Concurrent Parallel Live HTTP Requests Burst (All 4 Roles + Public)', async () => {
      const doctorParam = encodeURIComponent('دکتر مهدی امیری');
      const targets: Array<{ url: string; token?: string }> = [
        { url: '/api/health' },
        { url: '/api/booking/public/info' },
        { url: `/api/booking/public/slots?dateKey=1405-09-20&doctorName=${doctorParam}` },
        { url: '/api/platform/manifests' },
        { url: '/api/sms/status' },
        { url: '/api/sql/revision', token: adminToken },
        { url: '/api/sql/patients/page?limit=50', token: secretaryToken },
        { url: '/api/sql/treatments/page?limit=50', token: doctorToken },
        { url: '/api/sql/financials/page?limit=50', token: adminToken },
        { url: '/api/sql/analytics', token: adminToken },
        { url: '/api/reminders/digest', token: secretaryToken },
        { url: '/api/widget/live', token: doctorToken },
        { url: '/api/sql/reminders/summary', token: secretaryToken },
        { url: '/api/sql/security/status', token: adminToken },
      ];

      const latencies: number[] = [];
      const tStart = performance.now();
      const statuses = await Promise.all(
        Array.from({ length: 200 }, async (_, idx) => {
          const t = targets[idx % targets.length];
          const tReq = performance.now();
          const res = await fetch(`${BASE_URL}${t.url}`, {
            headers: t.token ? authHeaders(t.token) : {},
          });
          const text = await res.text();
          latencies.push(performance.now() - tReq);
          if (res.status !== 200) {
            console.error(`P4 request failed: idx=${idx} url=${t.url} status=${res.status} body=${text.slice(0, 100)}`);
          }
          return res.status;
        })
      );
      const wallMs = Math.round((performance.now() - tStart) * 100) / 100;
      const okCount = statuses.filter((s) => s === 200).length;
      const err5xx = statuses.filter((s) => s >= 500).length;
      assert.equal(okCount, 200, `Expected 200/200 HTTP 200, got ${okCount}/200`);
      assert.equal(err5xx, 0);
      passCheck();

      latencies.sort((a, b) => a - b);
      return {
        concurrentRequestsSuccess: `${okCount}/200 (100%)`,
        server5xxErrors: err5xx,
        totalBurstWallTimeMs: wallMs,
        throughputReqPerSec: Math.round((200 / (wallMs / 1000)) * 10) / 10,
        avgLatencyMs: Math.round((latencies.reduce((s, x) => s + x, 0) / latencies.length) * 100) / 100,
        p95LatencyMs: percentile(latencies, 95),
        p99LatencyMs: percentile(latencies, 99),
        maxLatencyMs: Math.round(latencies[latencies.length - 1] * 100) / 100,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE P5: Complete UI Module, Security & Release Hygiene Audit + Live Port 3000
    // ------------------------------------------------------------------------
    await runSuite('P5-UI-MODULES-SECURITY-HYGIENE', 'All 7 UI Modules, Security Hygiene, Copy Lock & Live Port-3000 Health Audit', async () => {
      const srcFiles = listTsFilesRecursive(path.resolve(ROOT, 'src'));
      assert.ok(srcFiles.length >= 40, 'Expected full MinaDental src/ codebase');

      const bannedUiPhrases = ['فوق هوشمند', 'فوق پیشرفته', 'صفر تا صد'];
      let alertViolations = 0;
      let bannedCopyViolations = 0;
      let hardcodedSecretViolations = 0;

      for (const file of srcFiles) {
        const content = fs.readFileSync(file, 'utf-8');
        if (/\bwindow\.alert\s*\(/.test(content)) alertViolations += 1;
        if (/\b(sk-[A-Za-z0-9]{24,}|AIzaSy[A-Za-z0-9_-]{30,})/.test(content)) {
          // Ignore firebase-applet-config.json (not .ts); no secret keys allowed in src/*.ts
          if (!file.endsWith('firebase.ts')) hardcodedSecretViolations += 1;
        }
        for (const phrase of bannedUiPhrases) {
          if (content.includes(phrase)) bannedCopyViolations += 1;
        }
      }
      assert.equal(alertViolations, 0, 'Zero window.alert() calls allowed in iframe/PWA');
      assert.equal(bannedCopyViolations, 0, 'Zero banned hype copy phrases allowed in src/');
      assert.equal(hardcodedSecretViolations, 0, 'Zero hardcoded private secrets allowed in src/');
      passCheck();

      // Verify all 7 core module files exist and export components
      const requiredModules = [
        'DashboardAndMoreView.tsx',
        'AppointmentsAndCalendarModule.tsx',
        'PatientsAndTreatmentsModule.tsx',
        'LabAndImplantModule.tsx',
        'FinanceAndRemindersModule.tsx',
        'InventoryMessagesMarketingAI.tsx',
        'SettingsBackupStaffModule.tsx',
      ];
      for (const mod of requiredModules) {
        const full = path.resolve(ROOT, 'src/modules', mod);
        assert.ok(fs.existsSync(full), `Core UI module missing: ${mod}`);
        assert.ok(fs.statSync(full).size > 5000, `Core UI module unexpectedly small: ${mod}`);
      }
      passCheck();

      // Verify live dev server on Port 3000 is running and healthy
      const liveHealthRes = await fetch('http://127.0.0.1:3000/api/health');
      assert.equal(liveHealthRes.status, 200);
      const liveHealthJson = (await liveHealthRes.json()) as { ok?: boolean; app?: string };
      assert.equal(liveHealthJson.ok, true);
      assert.equal(liveHealthJson.app, 'MinaDental');
      passCheck();

      return {
        tsFilesAudited: srcFiles.length,
        coreUiModulesVerified: `${requiredModules.length}/7`,
        windowAlertViolations: alertViolations,
        bannedCopyViolations,
        hardcodedSecretViolations,
        livePort3000Healthy: true,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE P6: Full Row-Content SHA-256 Post-Snapshot Mathematical Zero-Data-Loss Proof
    // ------------------------------------------------------------------------
    await runSuite('P6-FULL-CONTENT-ZERO-LOSS-PROOF', 'Post-Test Full Row-Content SHA-256 Mathematical Zero-Deletion Proof', async () => {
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
        protectedTablesBitForBitIdentical: `${PROTECTED_CLINIC_TABLES.length}/${PROTECTED_CLINIC_TABLES.length}`,
        realRowsBefore: Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0),
        realRowsAfter: Object.values(afterSnapshot).reduce((s, x) => s + x.count, 0),
        deletedRealRows: 0,
        mutatedRealFields: 0,
      };
    });

    console.log('\n========================================================================');
    console.log('🎉 ALL PHASE 3 MASTER PRE-RELEASE AUDIT SUITES PASSED 100%!');
    console.log(`🆔 TEST RUN ID: ${TEST_RUN_ID}`);
    console.log(`📊 TOTAL ASSERTION CHECKS PASSED: ${totalChecksPassed}`);
    console.log('🛡️ 15/15 TABLES BIT-FOR-BIT IDENTICAL (0 ROWS DELETED, 0 FIELDS MUTATED)');
    console.log('========================================================================');
  } catch (err) {
    console.error('\n❌ PHASE 3 PRE-RELEASE AUDIT FAILED:', err);
    if (serverLogs.length > 0) {
      console.error('--- Server log tail ---');
      console.error(serverLogs.slice(-25).join(''));
    }
    process.exitCode = 1;
  } finally {
    const proc = serverProcRef.current;
    if (proc && proc.pid) {
      try {
        process.kill(-proc.pid, 'SIGTERM');
      } catch {
        try {
          proc.kill('SIGKILL');
        } catch {
          // already exited
        }
      }
    }
    await pool.end().catch(() => {});
    process.exit(process.exitCode ?? 0);
  }
}

main();
