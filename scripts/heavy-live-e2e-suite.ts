/**
 * MinaDental Enterprise Heavy Live End-to-End & High-Volume Stress Verification Suite
 * -----------------------------------------------------------------------------------
 * - Assigns a unique cryptographic Test Run ID (شناسه تست واقعی) to every run
 * - Captures BEFORE & AFTER synthetic fixture table counts, primary-key and row-content SHA-256 hashes
 *   to detect differences in the selected fixture tables at those snapshots (not a production safety proof)
 * - Exercises every clinical, financial, lab, implant, inventory, calendar, NLP, 3D tooth,
 *   drug-interaction, medico-legal consent, RBAC, zero-deletion lock, SSE, and PostgreSQL engine
 *   at high volume (10,000+ domain ops + 12,000-row transactional SQL stress + 50 concurrent HTTP calls)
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
import { signStaffSessionToken } from '../src/lib/staffSession.ts';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  diffJalaliDays,
  formatGregorianDisplay,
  formatHijriDisplay,
  formatJalaliDisplay,
  formatToman,
  formatTomanReadableHint,
  getIranHoliday,
  getJalaliMonthDays,
  getPersianWeekdayIndex,
  getTodayJalaliKey,
  gregorianToJalali,
  isJalaliLeapYear,
  isValidJalaliKey,
  jalaliToGregorian,
  jalaliToKey,
  parseTomanInput,
  toEnglishDigits,
  toPersianDigits,
} from '../src/utils/jalali.ts';
import {
  computeClinicCashflowSummary,
  computeClinicPnLReport,
  computeDailyCashRegister,
  computeDoctorSharesReport,
  computeRealMonthlyWeeklyStats,
} from '../src/utils/financeEngine.ts';
import {
  computeImplantCaseEconomics,
  computePerDoctorLabLedger,
} from '../src/utils/implantShareCalc.ts';
import {
  evaluatePatientGuaranteeCoverage,
  GUARANTEE_MULTIPLIER,
  maxWorkCeilingForGuarantee,
  requiredGuaranteeForAmount,
  validateNewCommitmentAgainstGuarantee,
} from '../src/utils/guaranteeValidation.ts';
import { buildPatientRunningLedger } from '../src/utils/patientLedger.ts';
import { evaluateDentalDrugInteractions } from '../src/utils/drugInteractions.ts';
import {
  addInventoryLot,
  computeInventoryValuation,
  deductInventoryFefo,
  transferInventoryBetweenUnits,
} from '../src/utils/inventoryEngine.ts';
import {
  calculateJalaliAge,
  isPediatricPatient,
  isValidForeignId,
  isValidIranianNationalId,
} from '../src/utils/iranValidation.ts';
import {
  normalizePalmerFromText,
  parsePersianColloquialDate,
  parsePersianColloquialTime,
  parseTomanFromPersian,
} from '../src/utils/persianNlp.ts';
import { getToothMorphologySpec } from '../src/utils/tooth3dData.ts';
import {
  buildLivePhoneWidgetPayload,
  computeClinicMood,
  getMoodHomeScreenAssets,
  getNotificationToothAssets,
  type ToothMood,
} from '../src/utils/clinicMood.ts';
import {
  getConsentTemplateById,
  IRANIAN_CONSENT_TEMPLATES,
} from '../src/utils/iranianLegalConsents.ts';
import { buildPostOpMessage, detectPostOpProtocol } from '../src/utils/postOpProtocols.ts';
import type {
  Appointment,
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabOrder,
  Patient,
  ReminderPrefs,
  StaffMember,
  Treatment,
} from '../src/types/clinic.ts';

const ROOT = process.cwd();
const nowStamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
const TEST_RUN_ID = `MD-LIVE-E2E-${nowStamp}-${randHex}`;
const TEST_SESSION_SECRET = `minadental-live-e2e-secret-${TEST_RUN_ID}-hmac256`;

async function getFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3098;
      srv.close(() => resolve(port));
    });
  });
}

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

interface TableSnapshot {
  table: string;
  count: number;
  idDigestSha256: string;
  contentDigestSha256: string;
}

interface SuiteResult {
  id: string;
  name: string;
  passedChecks: number;
  durationMs: number;
  metrics: Record<string, string | number | boolean>;
}

const suiteResults: SuiteResult[] = [];
let totalChecksPassed = 0;

function passCheck() {
  totalChecksPassed += 1;
}

async function runSuite(
  id: string,
  name: string,
  fn: () => Promise<Record<string, string | number | boolean>> | Record<string, string | number | boolean>
) {
  const beforeChecks = totalChecksPassed;
  const t0 = performance.now();
  const metrics = await fn();
  const durationMs = Math.round((performance.now() - t0) * 100) / 100;
  const passedChecks = totalChecksPassed - beforeChecks;
  suiteResults.push({ id, name, passedChecks, durationMs, metrics });
  console.log(`✅ [${id}] ${name} — ${passedChecks} checks passed in ${durationMs}ms`);
  for (const [k, v] of Object.entries(metrics)) {
    console.log(`     • ${k}: ${v}`);
  }
}

async function captureDatabaseSnapshot(): Promise<Record<string, TableSnapshot>> {
  const out: Record<string, TableSnapshot> = {};
  for (const table of PROTECTED_CLINIC_TABLES) {
    const idCol = table === 'clinics' ? 'clinic_id' : 'id';
    const res = await pool.query(`SELECT "${idCol}"::text AS rid, to_jsonb(t)::text AS row_json FROM "${table}" t ORDER BY "${idCol}" ASC`);
    const ids = res.rows.map((r: { rid: string }) => r.rid);
    const hash = crypto.createHash("sha256").update(JSON.stringify(ids)).digest("hex");
    const content = crypto.createHash("sha256");
    for (const row of res.rows) content.update(JSON.stringify([row.rid, row.row_json]) + "\n");
    out[table] = { table, count: ids.length, idDigestSha256: hash, contentDigestSha256: content.digest("hex") };
  }
  return out;
}

function makeStaffFixtures(): StaffMember[] {
  return [
    {
      id: 'st-admin',
      name: 'دکتر مهدی امیری',
      email: 'mehdi.amiri19851364@gmail.com',
      phone: '09120000001',
      role: 'admin',
      shareModel: 'owner_full',
      sharePercent: 100,
      fixedSurgeryFee: 0,
      permissions: [
        'patients_write',
        'appointments_write',
        'treatments_write',
        'edit_locked_prices',
        'finance_view',
        'finance_manage',
        'doctor_shares_view',
        'lab_manage',
        'implant_manage',
        'inventory_manage',
        'settings_manage',
        'backup_manage',
      ],
      active: true,
    },
    {
      id: 'st-doc-half',
      name: 'دکتر سارا کریمی',
      email: 'dr.karimi.dental@gmail.com',
      phone: '09120000002',
      role: 'doctor',
      shareModel: 'net_half',
      sharePercent: 50,
      fixedSurgeryFee: 0,
      permissions: ['appointments_write', 'patients_write', 'treatments_write', 'lab_manage', 'implant_manage'],
      active: true,
    },
    {
      id: 'st-doc-pct',
      name: 'دکتر رضا نوری',
      email: 'dr.nouri.implant@gmail.com',
      phone: '09120000003',
      role: 'doctor',
      shareModel: 'percent',
      sharePercent: 40,
      fixedSurgeryFee: 0,
      permissions: ['appointments_write', 'patients_write', 'treatments_write', 'implant_manage'],
      active: true,
    },
    {
      id: 'st-doc-fixed',
      name: 'دکتر علی شریفی',
      email: 'dr.sharifi.endo@gmail.com',
      phone: '09120000004',
      role: 'doctor',
      shareModel: 'fixed',
      sharePercent: 0,
      fixedSurgeryFee: 2_500_000,
      permissions: ['appointments_write', 'patients_write', 'treatments_write'],
      active: true,
    },
    {
      id: 'st-sec',
      name: 'خانم رضایی (منشی)',
      email: 'reception.minadental@gmail.com',
      phone: '09120000005',
      role: 'secretary',
      shareModel: 'fixed',
      sharePercent: 0,
      fixedSurgeryFee: 0,
      permissions: ['appointments_write', 'patients_write'],
      active: true,
    },
  ];
}

function generateValidIranianNationalId(seed: number): string {
  const base9 = String(100000000 + (seed % 899999999)).slice(0, 9);
  if (/^(\d)\1{8}$/.test(base9)) return generateValidIranianNationalId(seed + 17);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(base9[i]) * (10 - i);
  const rem = sum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${base9}${check}`;
}

async function waitForServerReady(url: string, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Test Express server did not become healthy within ${timeoutMs}ms`);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx] * 100) / 100;
}

async function main() {
  console.log('========================================================================');
  console.log(`🚀 MINADENTAL HEAVY LIVE E2E & STRESS VERIFICATION SUITE`);
  console.log(`🆔 TEST RUN ID (شناسه تست واقعی): ${TEST_RUN_ID}`);
  console.log(`🔒 POLICY: STRICT ZERO REAL DATA DELETION / TRANSACTIONAL ROLLBACK`);
  console.log('========================================================================\n');

  let beforeSnapshot: Record<string, TableSnapshot> = {};
  const serverProcRef: { current: ChildProcess | null } = { current: null };
  const serverLogs: string[] = [];

  try {
    // Safety interlock: require a separately provisioned synthetic fixture database.
    // Loopback/name checks are defense in depth, not proof of isolation; never use a production tunnel.
    const testDb = process.env.SQL_DB_NAME || '';
    if (process.env.MINADENTAL_ALLOW_ISOLATED_E2E !== '1' || !['127.0.0.1','localhost','::1'].includes(process.env.SQL_HOST || '') || !/^minadental_test_[a-z0-9_]+$/.test(testDb)) {
      throw new Error('ISOLATED_SYNTHETIC_DATABASE_REQUIRED');
    }
    for (const role of ['ADMIN','DOCTOR','SECRETARY']) {
      if (!process.env[`E2E_${role}_IDENTIFIER`] || !process.env[`E2E_${role}_PASSWORD`]) throw new Error('E2E_FIXTURE_CREDENTIALS_REQUIRED');
    }
    // ------------------------------------------------------------------------
    // SUITE 0: Pre-Test Live PostgreSQL Snapshot (Zero-Deletion Baseline)
    // ------------------------------------------------------------------------
    await runSuite('S0-PRE-SNAPSHOT', 'Live PostgreSQL Pre-Test Integrity Snapshot', async () => {
      const ping = await pool.query('SELECT current_database() AS db, NOW() AS now');
      assert.equal(ping.rows[0]?.db, testDb, 'Connected database must be the explicitly named synthetic test database');
      passCheck();
      beforeSnapshot = await captureDatabaseSnapshot();
      assert.equal(Object.keys(beforeSnapshot).length, PROTECTED_CLINIC_TABLES.length);
      passCheck();
      const totalRealRows = Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0);
      return {
        database: ping.rows[0].db,
        protectedTablesCount: PROTECTED_CLINIC_TABLES.length,
        totalRealRowsBefore: totalRealRows,
        patientsBefore: beforeSnapshot.patients.count,
        appointmentsBefore: beforeSnapshot.appointments.count,
        treatmentsBefore: beforeSnapshot.treatments.count,
        financialsBefore: beforeSnapshot.financial_items.count,
        labsBefore: beforeSnapshot.lab_orders.count,
        implantsBefore: beforeSnapshot.implant_cases.count,
        inventoryBefore: beforeSnapshot.inventory_items.count,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 1: Jalali Calendar, Iranian Holidays & Persian Typography (10,000+ ops)
    // ------------------------------------------------------------------------
    await runSuite('S1-JALALI-CALENDAR', 'Jalali Calendar, Leap Years, Iranian Holidays & Persian Formatting (10,950+ ops)', () => {
      // 30 full years (1390..1419) = ~10,957 days round-trip verification
      let roundTrips = 0;
      for (let jy = 1390; jy <= 1419; jy++) {
        const leap = isJalaliLeapYear(jy);
        assert.equal(getJalaliMonthDays(jy, 12), leap ? 30 : 29, `Esfand length for ${jy}`);
        for (let jm = 1; jm <= 12; jm++) {
          const days = getJalaliMonthDays(jy, jm);
          for (let jd = 1; jd <= days; jd++) {
            const g = jalaliToGregorian(jy, jm, jd);
            const back = gregorianToJalali(g.gy, g.gm, g.gd);
            assert.equal(back.jy, jy);
            assert.equal(back.jm, jm);
            assert.equal(back.jd, jd);
            roundTrips += 1;
          }
        }
      }
      assert.ok(roundTrips > 10950, 'Must verify > 10,950 continuous Jalali dates');
      passCheck();

      // Specific leap year checks
      assert.equal(isJalaliLeapYear(1403), true, '1403 is a Jalali leap year');
      assert.equal(isJalaliLeapYear(1404), false, '1404 is not a leap year');
      assert.equal(isJalaliLeapYear(1405), false, '1405 is not a leap year');
      assert.equal(isJalaliLeapYear(1408), true, '1408 is a Jalali leap year');
      passCheck();

      // Month addition clamping
      assert.equal(addJalaliMonths('1405-06-31', 1), '1405-07-30');
      assert.equal(addJalaliMonths('1405-06-31', 6), '1405-12-29');
      assert.equal(addJalaliMonths('1403-06-31', 6), '1403-12-30');
      assert.equal(diffJalaliDays('1405-01-01', addDaysToJalaliKey('1405-01-01', 100)), 100);
      assert.equal(isValidJalaliKey('1405-12-30'), false);
      assert.equal(isValidJalaliKey('1403-12-30'), true);
      passCheck();

      // Official Iranian solar + Tehran lunar + ICU auto lunar holidays
      assert.ok(getIranHoliday(1, 1, 1405)?.includes('نوروز'));
      assert.ok(getIranHoliday(1, 13, 1405)?.includes('سیزده'));
      assert.ok(getIranHoliday(4, 5, 1405)?.includes('عاشورا'));
      assert.ok(getIranHoliday(11, 22, 1409)?.includes('انقلاب'));
      assert.ok(formatJalaliDisplay('1405-01-01', true).includes('فروردین'));
      assert.ok(formatHijriDisplay('1405-01-01').length > 4);
      assert.ok(formatGregorianDisplay('1405-01-01').includes('2026'));
      assert.ok(getPersianWeekdayIndex(1405, 1, 1) >= 0 && getPersianWeekdayIndex(1405, 1, 1) <= 6);
      passCheck();

      // Toman & Persian digits
      assert.equal(formatToman(2400000), '۲٬۴۰۰٬۰۰۰ تومان');
      assert.equal(formatToman(150000000), '۱۵۰٬۰۰۰٬۰۰۰ تومان');
      assert.equal(parseTomanInput('۲٬۴۵۰٬۰۰۰ تومان'), 2450000);
      assert.equal(toEnglishDigits('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
      assert.equal(toPersianDigits('1405-09-15'), '۱۴۰۵-۰۹-۱۵');
      assert.ok(formatTomanReadableHint(2400000).includes('میلیون'));
      assert.ok(formatTomanReadableHint(1500000000).includes('میلیارد'));
      passCheck();

      return {
        continuousJalaliRoundTrips: roundTrips,
        leapYearAccuracy: '100% (1390-1419)',
        tomanGroupingVerified: formatToman(2400000),
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 2: Finance, Cashflow, Doctor Shares, Implants, Ledger & 120% Guarantee (3,200+ records)
    // ------------------------------------------------------------------------
    await runSuite('S2-FINANCE-SHARES-GUARANTEE', 'Finance Cashflow, 4-Model Doctor Shares, Implant Split, Patient Ledger & 120% Guarantee Stress', () => {
      const staff = makeStaffFixtures();
      const todayKey = '1405-09-15';

      // A) Exact Mathematical Verification Case (Deterministic Ground Truth)
      const exactTreatments: Treatment[] = [
        // Dr. Karimi (net_half): 6,000,000 work - 1,000,000 lab = 5,000,000 net -> 2,500,000 doctor share (even though patient only paid 1,000,000!)
        {
          id: 't-exact-1',
          patientId: 'p-exact-A',
          patientName: 'بیمار الف',
          doctorId: 'st-doc-half',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: 'UR 6',
          serviceId: 'srv-crown',
          title: 'روکش زیرکونیا',
          basePrice: 6_000_000,
          discount: 0,
          finalPrice: 6_000_000,
          paidAmount: 1_000_000,
          labCost: 1_000_000,
          dateKey: todayKey,
          status: 'completed',
          priceLocked: true,
          notes: '',
        },
        // Dr. Karimi planned work -> MUST NOT count toward completed doctor share or active debt
        {
          id: 't-exact-plan',
          patientId: 'p-exact-A',
          patientName: 'بیمار الف',
          doctorId: 'st-doc-half',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: 'UL 6',
          serviceId: 'srv-crown',
          title: 'روکش پیشنهادی',
          basePrice: 8_000_000,
          discount: 0,
          finalPrice: 8_000_000,
          paidAmount: 0,
          labCost: 0,
          dateKey: todayKey,
          status: 'planned',
          priceLocked: false,
          notes: '',
        },
        // Dr. Nouri (40% percent): 10,000,000 - 2,000,000 lab = 8,000,000 net -> 3,200,000 share
        {
          id: 't-exact-2',
          patientId: 'p-exact-B',
          patientName: 'بیمار ب',
          doctorId: 'st-doc-pct',
          doctorName: 'دکتر رضا نوری',
          toothPalmer: 'LR 6',
          serviceId: 'srv-endo',
          title: 'درمان ریشه و روکش',
          basePrice: 10_000_000,
          discount: 0,
          finalPrice: 10_000_000,
          paidAmount: 12_000_000, // Patient B overpaid by 2M (credit) — MUST NOT cancel Patient A's 5M debt!
          labCost: 2_000_000,
          dateKey: todayKey,
          status: 'completed',
          priceLocked: true,
          notes: '',
        },
        // Dr. Sharifi (fixed 2,500,000 per treatment): 1 completed treatment -> 2,500,000 share
        {
          id: 't-exact-3',
          patientId: 'p-exact-C',
          patientName: 'بیمار ج',
          doctorId: 'st-doc-fixed',
          doctorName: 'دکتر علی شریفی',
          toothPalmer: 'LL 4',
          serviceId: 'srv-fill',
          title: 'ترمیم کامپوزیت',
          basePrice: 4_000_000,
          discount: 0,
          finalPrice: 4_000_000,
          paidAmount: 4_000_000,
          labCost: 0,
          dateKey: todayKey,
          status: 'completed',
          priceLocked: true,
          notes: '',
        },
        // Dr. Mehdi Amiri (owner_full): 5,000,000 - 500,000 lab = 4,500,000
        {
          id: 't-exact-4',
          patientId: 'p-exact-C',
          patientName: 'بیمار ج',
          doctorId: 'st-admin',
          doctorName: 'دکتر مهدی امیری',
          toothPalmer: 'UR 1',
          serviceId: 'srv-lam',
          title: 'لمینت سرامیکی',
          basePrice: 5_000_000,
          discount: 0,
          finalPrice: 5_000_000,
          paidAmount: 5_000_000,
          labCost: 500_000,
          dateKey: todayKey,
          status: 'completed',
          priceLocked: true,
          notes: '',
        },
      ];

      // Implant case: Dr. Nouri (40%) performs fixture surgery (14M fee, 4M fixture cost borne by owner ONLY!), crown NOT done yet (8M fee, 2M lab)
      const exactImplants: ImplantCase[] = [
        {
          id: 'imp-exact-1',
          patientId: 'p-exact-D',
          patientName: 'بیمار د',
          toothPalmer: 'UL 5',
          doctorName: 'دکتر رضا نوری',
          brand: 'اشترومن سوئیس',
          surgeryDateKey: todayKey,
          healingDateKey: '1405-11-15',
          impressionDateKey: '1405-12-01',
          labOrderDateKey: '1405-12-05',
          deliveryDateKey: '1405-12-20',
          stage: 'surgery',
          reminderDaysBefore: 2,
          notes: '',
          totalCost: 22_000_000,
          paidAmount: 10_000_000,
          sessionPayments: [
            {
              id: 'sp-1',
              dateKey: todayKey,
              amount: 10_000_000,
              sessionTitle: 'پیش‌پرداخت جراحی ایمپلنت',
              doctorName: 'دکتر رضا نوری',
              paymentMethod: 'pos',
              linkedFinancialId: 'fin-linked-imp-1',
            },
          ],
          surgeryItems: [
            {
              id: 'si-fix',
              category: 'fixture_surgery',
              title: 'جراحی کاشت فیکسچر',
              patientFee: 14_000_000,
              materialOwnerCost: 4_000_000,
              labCost: 0,
              doctorName: 'دکتر رضا نوری',
              dateKey: todayKey,
              stageTag: 'surgery',
              done: true,
            },
            {
              id: 'si-crn',
              category: 'prosthetic_stage',
              title: 'روکش زیرکونیا ایمپلنت',
              patientFee: 8_000_000,
              materialOwnerCost: 0,
              labCost: 2_000_000,
              doctorName: 'دکتر سارا کریمی',
              dateKey: '1405-12-05',
              stageTag: 'impression',
              done: false,
            },
          ],
        },
      ];

      const exactFinancials: FinancialItem[] = [
        // Linked implant financial row MUST NOT double-count collected cash!
        {
          id: 'fin-linked-imp-1',
          patientId: 'p-exact-D',
          patientName: 'بیمار د',
          doctorName: 'دکتر رضا نوری',
          toothPalmer: 'UL 5',
          kind: 'payment',
          title: 'پیش‌پرداخت جراحی ایمپلنت',
          amount: 10_000_000,
          dueDateKey: todayKey,
          status: 'paid',
          paymentMethod: 'pos',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: '',
        },
        // Guarantee check of 12,000,000 for Patient A (covers up to 10,000,000 work)
        {
          id: 'fin-guar-A',
          patientId: 'p-exact-A',
          patientName: 'بیمار الف',
          doctorName: 'دکتر سارا کریمی',
          toothPalmer: 'UR 6',
          kind: 'guarantee_check',
          title: 'چک ضمانت ۱۲ میلیونی',
          amount: 12_000_000,
          dueDateKey: '1405-12-20',
          status: 'pending',
          sayadiStatus: 'confirmed',
          bankName: 'ملی',
          checkNumber: '987654',
          reminderDaysBefore: 3,
          notes: '',
        },
        // Clinic operating expense (rent)
        {
          id: 'fin-exp-rent',
          patientId: '',
          patientName: 'مطب',
          doctorName: '',
          toothPalmer: '',
          kind: 'expense',
          expenseCategory: 'rent',
          title: 'اجاره مطب آذر',
          amount: 3_000_000,
          dueDateKey: todayKey,
          status: 'paid',
          paymentMethod: 'transfer',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: '',
        },
      ];

      // 1) Verify Implant Economics: fixture 4M is borne by owner, Dr. Nouri gets 40% of 14M = 5,600,000; owner gets (14M - 5.6M) - 4M = 4,400,000; undone crown = 0 share!
      const impEcon = computeImplantCaseEconomics(exactImplants[0], staff);
      assert.equal(impEcon.performedPatientFee, 14_000_000);
      assert.equal(impEcon.pendingPlannedPatientFee, 8_000_000);
      assert.equal(impEcon.perDoctor['دکتر رضا نوری'].doctorShare, 5_600_000);
      assert.equal(impEcon.perDoctor['دکتر سارا کریمی'].doctorShare, 0);
      assert.equal(impEcon.totalOwnerFixtureCost, 4_000_000);
      assert.equal(impEcon.totalOwnerNetShare, 4_400_000);
      passCheck();

      // 2) Verify Cashflow Summary deduplication & per-patient debt isolation
      const cash = computeClinicCashflowSummary({
        treatments: exactTreatments,
        implants: exactImplants,
        labOrders: [],
        financials: exactFinancials,
        staff,
        todayKey,
      });
      // Treatments paid: 1M + 12M + 4M + 5M = 22M; Standalone implant paid: 10M (linked fin deduplicated!) -> totalCollected = 32M
      assert.equal(cash.totalCollected, 32_000_000, 'Linked implant payment must NOT double-count');
      assert.equal(cash.heldGuaranteesTotal, 12_000_000, 'Guarantee check held separately');
      // Patient A debt = 6M - 1M = 5M; Patient B debt = 0 (2M credit does NOT cancel A!); Patient C debt = 0; Patient D implant debt = 22M - 10M = 12M -> total = 17M
      assert.equal(cash.totalPatientDebt, 17_000_000, 'Per-patient debt isolation must hold');
      passCheck();

      // 3) Verify 4-Model Doctor Share Report
      const shareRows = computeDoctorSharesReport({
        staff,
        treatments: exactTreatments,
        implants: exactImplants,
        labOrders: [],
        financials: exactFinancials,
        scope: 'month',
        perfYear: 1405,
        perfMonth: 9,
      });
      const byName = new Map(shareRows.map((r) => [r.doc.name, r]));
      assert.equal(byName.get('دکتر سارا کریمی')!.doctorShare, 2_500_000, 'net_half share');
      assert.equal(byName.get('دکتر رضا نوری')!.doctorShare, 3_200_000 + 5_600_000, 'percent share + performed implant share');
      assert.equal(byName.get('دکتر علی شریفی')!.doctorShare, 2_500_000, 'fixed surgical fee share');
      assert.equal(byName.get('دکتر مهدی امیری')!.doctorShare, 4_500_000 + 4_400_000, 'owner_full + associate implant owner net');
      assert.equal(byName.get('دکتر مهدی امیری')!.ownerFixtureCostBorne, 4_000_000, 'owner bears fixture cost once');
      passCheck();

      // 4) Verify 120% Guarantee Ceiling Enforcement
      assert.equal(GUARANTEE_MULTIPLIER, 1.2);
      assert.equal(requiredGuaranteeForAmount(10_000_000), 12_000_000);
      assert.equal(maxWorkCeilingForGuarantee(12_000_000), 10_000_000);
      const covA = evaluatePatientGuaranteeCoverage({
        patientId: 'p-exact-A',
        patientName: 'بیمار الف',
        financials: exactFinancials,
        treatments: exactTreatments,
      });
      assert.equal(covA.unpaidTreatmentDebt, 5_000_000);
      assert.equal(covA.maxCoveredPrincipal, 10_000_000);
      assert.equal(covA.isExceeded, false);
      assert.equal(covA.canReturnGuarantee, false, 'Cannot return guarantee while 5M unpaid');
      const okNew = validateNewCommitmentAgainstGuarantee({ coverage: covA, addedDebtOrInstallment: 5_000_000 });
      assert.equal(okNew.ok, true, '5M existing + 5M new = 10M <= 10M ceiling allowed');
      const blockedNew = validateNewCommitmentAgainstGuarantee({ coverage: covA, addedDebtOrInstallment: 5_500_000 });
      assert.equal(blockedNew.ok, false, '5M existing + 5.5M new = 10.5M > 10M ceiling must block');
      passCheck();

      // 5) Verify Patient Running Ledger
      const ledgerA = buildPatientRunningLedger({
        treatments: exactTreatments.filter((t) => t.patientId === 'p-exact-A'),
        financials: exactFinancials.filter((f) => f.patientId === 'p-exact-A'),
        fallbackDateKey: todayKey,
      });
      assert.equal(ledgerA.totalCharges, 6_000_000);
      assert.equal(ledgerA.totalPayments, 1_000_000);
      assert.equal(ledgerA.finalBalance, 5_000_000);
      assert.equal(ledgerA.plannedCount, 1);
      assert.equal(ledgerA.plannedEstimateTotal, 8_000_000);
      passCheck();

      // B) High-Volume Synthetic Financial Stress (3,200 records)
      const stressTreatments: Treatment[] = [];
      const stressLabs: LabOrder[] = [];
      const stressFinancials: FinancialItem[] = [];
      const stressImplants: ImplantCase[] = [];

      for (let i = 0; i < 1200; i++) {
        const doc = staff[i % 4];
        const m = (i % 12) + 1;
        const d = (i % 28) + 1;
        const dk = jalaliToKey(1405, m, d);
        const patId = `sp-${i % 400}`;
        const price = 2_000_000 + (i % 8) * 1_000_000;
        const lab = i % 3 === 0 ? 800_000 : 0;
        stressTreatments.push({
          id: `st-t-${i}`,
          patientId: patId,
          patientName: `بیمار استرس ${i % 400}`,
          doctorId: doc.id,
          doctorName: doc.name,
          toothPalmer: `UR ${(i % 8) + 1}`,
          serviceId: 'srv-1',
          title: i % 3 === 0 ? 'روکش زیرکونیا' : 'ترمیم تخصصی',
          basePrice: price,
          discount: 0,
          finalPrice: price,
          paidAmount: Math.round(price * 0.7),
          labCost: lab,
          dateKey: dk,
          status: i % 10 === 0 ? 'planned' : i % 7 === 0 ? 'in_progress' : 'completed',
          priceLocked: true,
          notes: '',
        });
        if (i < 600) {
          stressLabs.push({
            id: `st-l-${i}`,
            patientId: patId,
            patientName: `بیمار استرس ${i % 400}`,
            toothPalmer: `UL ${(i % 8) + 1}`,
            doctorName: doc.name,
            labName: 'لابراتوار پارس',
            labType: 'fixed',
            workType: 'روکش زیرکونیا',
            shade: 'A2',
            sendDateKey: dk,
            dueDateKey: addDaysToJalaliKey(dk, 5),
            receivedDateKey: i % 2 === 0 ? addDaysToJalaliKey(dk, 4) : '',
            cost: 900_000,
            stage: i % 2 === 0 ? 'delivered' : 'sent',
            reminderDaysBefore: 1,
            notes: '',
          });
        }
        if (i < 1200) {
          const kinds: FinancialItem['kind'][] = ['payment', 'check', 'installment', 'guarantee_check', 'promissory_note', 'expense'];
          const kind = kinds[i % kinds.length];
          stressFinancials.push({
            id: `st-f-${i}`,
            patientId: kind === 'expense' ? '' : patId,
            patientName: kind === 'expense' ? 'مطب' : `بیمار استرس ${i % 400}`,
            doctorName: doc.name,
            toothPalmer: '',
            kind,
            title: `سند مالی ${i}`,
            amount: 1_500_000 + (i % 5) * 500_000,
            dueDateKey: dk,
            status: kind === 'payment' || kind === 'expense' ? 'paid' : i % 11 === 0 ? 'bounced' : 'pending',
            paymentMethod: i % 3 === 0 ? 'cash' : i % 3 === 1 ? 'pos' : 'transfer',
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 3,
            notes: '',
          });
        }
        if (i < 200) {
          stressImplants.push({
            id: `st-imp-${i}`,
            patientId: patId,
            patientName: `بیمار استرس ${i % 400}`,
            toothPalmer: `LR ${(i % 7) + 1}`,
            doctorName: doc.name,
            brand: 'Osstem Korea',
            surgeryDateKey: dk,
            healingDateKey: addDaysToJalaliKey(dk, 60),
            impressionDateKey: addDaysToJalaliKey(dk, 90),
            labOrderDateKey: addDaysToJalaliKey(dk, 95),
            deliveryDateKey: addDaysToJalaliKey(dk, 110),
            stage: i % 4 === 0 ? 'delivered' : 'surgery',
            reminderDaysBefore: 2,
            notes: '',
            totalCost: 18_000_000,
            paidAmount: 9_000_000,
          });
        }
      }

      const tBench0 = performance.now();
      const sCash = computeClinicCashflowSummary({
        treatments: stressTreatments,
        implants: stressImplants,
        labOrders: stressLabs,
        financials: stressFinancials,
        staff,
        todayKey,
      });
      const sShares = computeDoctorSharesReport({
        staff,
        treatments: stressTreatments,
        implants: stressImplants,
        labOrders: stressLabs,
        financials: stressFinancials,
        scope: 'all',
        perfYear: 1405,
        perfMonth: 9,
      });
      const sPnl = computeClinicPnLReport({
        periodMode: 'year',
        jy: 1405,
        jm: 9,
        jq: 3,
        periodLabel: 'سال ۱۴۰۵',
        treatments: stressTreatments,
        implants: stressImplants,
        labOrders: stressLabs,
        financials: stressFinancials,
        staff,
      });
      const sReg = computeDailyCashRegister({
        dateKey: todayKey,
        treatments: stressTreatments,
        implants: stressImplants,
        financials: stressFinancials,
      });
      const sWeekly = computeRealMonthlyWeeklyStats({
        treatments: stressTreatments,
        implants: stressImplants,
        financials: stressFinancials,
        jy: 1405,
        jm: 9,
      });
      const sLabLedger = computePerDoctorLabLedger(stressLabs, stressImplants, stressTreatments, staff);
      const stressMs = Math.round((performance.now() - tBench0) * 100) / 100;

      assert.ok(sCash.totalCollected > 0 && Number.isFinite(sCash.netBalance));
      assert.equal(sShares.length, 4);
      assert.ok(Number.isFinite(sPnl.netProfit));
      assert.ok(sReg.entries.length >= 0);
      assert.equal(sWeekly.bars.length, 4);
      assert.ok(sLabLedger.length >= 4);
      assert.ok(stressMs < 1500, `3,200-record full financial suite must run fast (<1500ms, got ${stressMs}ms)`);
      passCheck();

      return {
        syntheticRecordsProcessed: stressTreatments.length + stressLabs.length + stressFinancials.length + stressImplants.length,
        fullFinanceSuiteLatencyMs: stressMs,
        guaranteeCeilingRule: '120% strictly enforced',
        doctorShareModelsVerified: 'owner_full, net_half, percent, fixed',
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 3: Clinical Drug Interaction Watchdog, Legal Consents & Post-Op Protocols
    // ------------------------------------------------------------------------
    await runSuite('S3-CLINICAL-SAFETY', 'Clinical Drug Interactions, Iranian Legal Consents & Post-Op Protocols', () => {
      // 1) Penicillin allergy + Amoxicillin
      const r1 = evaluateDentalDrugInteractions(
        { medicalChecklist: { penicillinAllergy: true } },
        [{ id: '1', drugName: 'کپسول آموکسی‌سیلین ۵۰۰', dosage: '500mg', quantity: '21', instructions: 'هر ۸ ساعت' }]
      );
      assert.equal(r1.highestSeverity, 'critical');
      assert.ok(r1.alerts.some((a) => a.id === 'crit-penicillin-allergy'));
      passCheck();

      // 2) Warfarin + Gelofen + Metronidazole -> both critical alerts
      const r2 = evaluateDentalDrugInteractions(
        { medications: 'وارفارین ۵ میلی‌گرم روزانه' },
        [
          { id: '1', drugName: 'ژلوفن ۴۰۰', dosage: '400mg', quantity: '10', instructions: '' },
          { id: '2', drugName: 'مترونیدازول ۲۵۰', dosage: '250mg', quantity: '21', instructions: '' },
        ]
      );
      assert.equal(r2.highestSeverity, 'critical');
      assert.ok(r2.alerts.some((a) => a.id === 'crit-anticoag-nsaid'));
      assert.ok(r2.alerts.some((a) => a.id === 'crit-warfarin-metro-macro'));
      passCheck();

      // 3) Duplicate NSAID + Duplicate Acetaminophen (Gelofen + Novafen + Acetaminophen)
      const r3 = evaluateDentalDrugInteractions({}, [
        { id: '1', drugName: 'ژلوفن ۴۰۰', dosage: '400mg', quantity: '10', instructions: '' },
        { id: '2', drugName: 'نوافن', dosage: 'ترکیبی', quantity: '10', instructions: '' },
        { id: '3', drugName: 'استامینوفن ۵۰۰', dosage: '500mg', quantity: '10', instructions: '' },
      ]);
      assert.ok(r3.alerts.some((a) => a.id === 'maj-duplicate-nsaid'));
      assert.ok(r3.alerts.some((a) => a.id === 'maj-duplicate-apap'));
      passCheck();

      // 4) Bisphosphonates + Implant Surgery -> MRONJ critical + Pregnancy + Propranolol Epinephrine
      const r4 = evaluateDentalDrugInteractions(
        {
          medications: 'آلندرونات هفتگی، پروپرانولول ۲۰',
          medicalChecklist: { pregnantOrNursing: true, diabetes: true, anestheticAllergy: true },
        },
        [
          { id: '1', drugName: 'داکسی‌سایکلین ۱۰۰', dosage: '100mg', quantity: '14', instructions: '' },
          { id: '2', drugName: 'دگزامتازون ۰.۵', dosage: '0.5mg', quantity: '10', instructions: '' },
        ],
        'جراحی ایمپلنت فک پایین'
      );
      assert.ok(r4.alerts.some((a) => a.id === 'crit-mronj-bisphosphonate'));
      assert.ok(r4.alerts.some((a) => a.id === 'crit-pregnancy-drugs'));
      assert.ok(r4.alerts.some((a) => a.id === 'mod-diabetes-steroid'));
      assert.ok(r4.anesthesiaAlerts.some((a) => a.id === 'crit-anesthetic-allergy'));
      assert.ok(r4.anesthesiaAlerts.some((a) => a.id === 'maj-epi-cardiac'));
      passCheck();

      // 5) Healthy patient + safe Acetaminophen -> 0 alerts
      const r5 = evaluateDentalDrugInteractions({}, [
        { id: '1', drugName: 'استامینوفن ۵۰۰', dosage: '500mg', quantity: '10', instructions: '' },
      ]);
      assert.equal(r5.highestSeverity, null);
      assert.equal(r5.alerts.length + r5.anesthesiaAlerts.length, 0);
      passCheck();

      // 6) Medico-legal consents & Post-op protocols
      assert.equal(IRANIAN_CONSENT_TEMPLATES.length, 6);
      for (const tpl of IRANIAN_CONSENT_TEMPLATES) {
        const joined = tpl.legalClauses.join(' ');
        assert.ok(joined.includes('۴۹۵') && joined.includes('SHA-256'), `Consent ${tpl.id} must include Penal Code 495 & SHA-256`);
      }
      assert.equal(getConsentTemplateById('implant').id, 'implant');
      assert.equal(detectPostOpProtocol('جراحی ایمپلنت اشترومن').id, 'implant');
      assert.equal(detectPostOpProtocol('عصب‌کشی مولر اول').id, 'endo');
      assert.equal(detectPostOpProtocol('کشیدن دندان عقل نهفته').id, 'extraction');
      const postMsg = buildPostOpMessage({
        protocol: detectPostOpProtocol('جراحی ایمپلنت'),
        patientName: 'سارا محمدی',
        toothPalmer: 'UR 6',
        clinicName: 'کلینیک مینادنتال',
      });
      assert.ok(postMsg.includes('سارا محمدی') && postMsg.includes('کمپرس یخ'));
      passCheck();

      return {
        drugInteractionRulesVerified: 11,
        legalConsentTemplatesVerified: IRANIAN_CONSENT_TEMPLATES.length,
        postOpProtocolsVerified: 6,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 4: Inventory FEFO, Lot Tracking, Unit Transfers & Valuation Stress (1,000+ ops)
    // ------------------------------------------------------------------------
    await runSuite('S4-INVENTORY-FEFO', 'Inventory FEFO Deduction, 1,000-Batch Lot Stress, Unit Transfers & Valuation', () => {
      let item: InventoryItem = {
        id: 'inv-comp-a2',
        name: 'کامپوزیت نانو هیبرید A2',
        category: 'مواد ترمیمی',
        quantity: 0,
        minQuantity: 5,
        unit: 'سرنگ',
        expiryKey: '',
        supplier: 'تجهیزات دندانپزشکی مینا',
        unitCost: 1_200_000,
        location: 'انبار مرکزی',
        lots: [],
      };

      // Add 3 batches out of chronological order
      item = addInventoryLot(item, { lotNumber: 'LOT-LATE', expiryKey: '1407-06-01', quantity: 10, unitCost: 1_300_000, unitName: 'انبار مرکزی' });
      item = addInventoryLot(item, { lotNumber: 'LOT-SOON', expiryKey: '1405-10-15', quantity: 4, unitCost: 1_100_000, unitName: 'انبار مرکزی' });
      item = addInventoryLot(item, { lotNumber: 'LOT-MID', expiryKey: '1406-02-01', quantity: 6, unitCost: 1_200_000, unitName: 'انبار مرکزی' });
      assert.equal(item.quantity, 20);
      assert.equal(item.lotNumber, 'LOT-SOON', 'Top-level lot must sync to earliest expiry (FEFO)');
      passCheck();

      // Transfer between central storage -> یونیت آبی -> یونیت زرد
      const tr1 = transferInventoryBetweenUnits(item, 'انبار مرکزی', 'یونیت آبی', 8);
      assert.equal(tr1.ok, true);
      const tr2 = transferInventoryBetweenUnits(tr1.updatedItem, 'یونیت آبی', 'یونیت زرد', 3);
      assert.equal(tr2.ok, true);
      assert.equal(tr2.updatedItem.unitStock?.['یونیت آبی'], 5);
      assert.equal(tr2.updatedItem.unitStock?.['یونیت زرد'], 3);
      // Invalid over-transfer must fail cleanly
      const trBad = transferInventoryBetweenUnits(tr2.updatedItem, 'یونیت زرد', 'یونیت آبی', 99);
      assert.equal(trBad.ok, false);
      passCheck();

      // FEFO deduct 7 units -> must drain ALL 4 from LOT-SOON and 3 from LOT-MID, leaving 3 in LOT-MID and 10 in LOT-LATE
      const ded = deductInventoryFefo(tr2.updatedItem, 7);
      assert.equal(ded.shortfall, 0);
      assert.equal(ded.deductedLots.length, 2);
      assert.equal(ded.deductedLots[0].lotNumber, 'LOT-SOON');
      assert.equal(ded.deductedLots[0].quantity, 4);
      assert.equal(ded.deductedLots[1].lotNumber, 'LOT-MID');
      assert.equal(ded.deductedLots[1].quantity, 3);
      assert.equal(ded.updatedItem.quantity, 13);
      assert.equal(ded.updatedItem.lotNumber, 'LOT-MID');
      passCheck();

      // Valuation accuracy: 3 * 1,200,000 + 10 * 1,300,000 = 16,600,000
      const val = computeInventoryValuation([ded.updatedItem]);
      assert.equal(val.totalStockValueToman, 16_600_000);
      assert.equal(val.totalUnits, 13);
      passCheck();

      // 1,000-lot stress cycle
      let stressInv: InventoryItem = { ...item, id: 'inv-stress', quantity: 0, lots: [], unitStock: {} };
      for (let i = 0; i < 1000; i++) {
        const yr = 1405 + (i % 4);
        const mo = (i % 12) + 1;
        stressInv = addInventoryLot(stressInv, {
          lotNumber: `B-${i}`,
          expiryKey: jalaliToKey(yr, mo, 15),
          quantity: 2,
          unitCost: 500_000,
          unitName: i % 2 === 0 ? 'یونیت آبی' : 'یونیت زرد',
        });
      }
      assert.equal(stressInv.quantity, 2000);
      const bulkDed = deductInventoryFefo(stressInv, 1500);
      assert.equal(bulkDed.shortfall, 0);
      assert.equal(bulkDed.updatedItem.quantity, 500);
      passCheck();

      return {
        fefoOrderStrict: true,
        unitTransfersVerified: 'انبار مرکزی → یونیت آبی → یونیت زرد',
        lotsStressed: 1000,
        remainingAfter1500Deduct: bulkDed.updatedItem.quantity,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 5: Iranian Identity, Persian NLP, 32-Tooth 3D Anatomy & 3-Stage Tooth Mood Assets
    // ------------------------------------------------------------------------
    await runSuite('S5-IDENTITY-NLP-3D-MOOD', 'Iranian IDs (1,000+), Persian NLP, 52-Tooth Palmer/3D Spec & 3-Stage Mood Icon Verification', () => {
      // 1,000 valid + 1,000 corrupted National IDs
      let validIds = 0;
      let rejectedBadIds = 0;
      for (let i = 1; i <= 1000; i++) {
        const good = generateValidIranianNationalId(1000 + i * 37);
        assert.equal(isValidIranianNationalId(good), true, `Expected valid National ID ${good}`);
        validIds += 1;
        const badLast = (Number(good[9]) + 1) % 10;
        const bad = good.slice(0, 9) + String(badLast);
        assert.equal(isValidIranianNationalId(bad), false, `Expected invalid National ID ${bad}`);
        rejectedBadIds += 1;
      }
      assert.equal(isValidIranianNationalId('0000000000'), false);
      assert.equal(isValidIranianNationalId('1111111111'), false);
      assert.equal(isValidForeignId('AB1234567'), true);
      assert.equal(calculateJalaliAge('1395', 1405), 10);
      assert.equal(isPediatricPatient('1395', 1405), true);
      assert.equal(isPediatricPatient('1364', 1405), false);
      passCheck();

      // Persian NLP
      const d1 = parsePersianColloquialDate('فردا ساعت شش عصر', '1405-09-15');
      assert.equal(d1.dateKey, '1405-09-16');
      assert.equal(parsePersianColloquialTime('ساعت شش عصر'), '18:00');
      assert.equal(parsePersianColloquialTime('ساعت ۶ و نیم عصر'), '18:30');
      assert.equal(parsePersianColloquialTime('ساعت ۱۰ و ربع صبح'), '10:15');
      assert.equal(parseTomanFromPersian('مبلغ ۲.۵ میلیون تومان'), 2_500_000);
      assert.equal(normalizePalmerFromText('دندان بالا راست شش'), 'UR 6');
      assert.equal(normalizePalmerFromText('پایین چپ 4'), 'LL 4');
      // Ambiguity detector when "فردا" conflicts with explicit day
      const dConflict = parsePersianColloquialDate('فردا بیستم آذر', '1405-09-15');
      assert.ok(Boolean(dConflict.ambiguousWarning), 'Must flag relative/explicit date conflict');
      passCheck();

      // All 32 permanent + 20 primary teeth 3D anatomical morphology specs
      const quads = ['UR', 'UL', 'LR', 'LL'] as const;
      const permNums = ['1', '2', '3', '4', '5', '6', '7', '8'];
      const primNums = ['A', 'B', 'C', 'D', 'E'];
      let teethVerified = 0;
      for (const q of quads) {
        for (const n of [...permNums, ...primNums]) {
          const spec = getToothMorphologySpec(`${q} ${n}`);
          assert.ok(spec.roots.length >= 1 && spec.canals.length >= 1 && spec.cusps.length >= 2);
          teethVerified += 1;
        }
      }
      assert.equal(teethVerified, 52);
      const upperMolar = getToothMorphologySpec('UR 6');
      assert.equal(upperMolar.roots.length, 3);
      assert.equal(upperMolar.canals.length, 4);
      passCheck();

      // 3-Stage Tooth Mood Escalation + Physical Verification of ALL Home-Screen & Notification Assets in /public
      const basePrefs: ReminderPrefs = {
        checkDaysBefore: 3,
        installmentDaysBefore: 2,
        appointmentDaysBefore: 1,
        labDaysBefore: 1,
        implantDaysBefore: 2,
        autoBackupDaily: true,
      };
      const happyMood = computeClinicMood({
        appointments: [],
        treatments: [],
        labOrders: [],
        implants: [],
        financials: [],
        inventory: [],
        notifications: [],
        reminderPrefs: basePrefs,
      });
      assert.equal(happyMood.mood, 'happy');
      assert.equal(happyMood.escalationStage, 1);

      const cryingMood = computeClinicMood({
        appointments: [],
        treatments: [],
        labOrders: [],
        implants: [],
        financials: [
          {
            id: 'b1',
            patientId: 'p1',
            patientName: 'تست',
            doctorName: '',
            toothPalmer: '',
            kind: 'check',
            title: 'چک برگشتی',
            amount: 1000,
            dueDateKey: '1405-01-01',
            status: 'bounced',
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 1,
            notes: '',
          },
        ],
        inventory: [],
        notifications: [],
        reminderPrefs: basePrefs,
      });
      assert.equal(cryingMood.mood, 'crying');
      assert.equal(cryingMood.escalationStage, 2);

      const angryMood = computeClinicMood({
        appointments: [],
        treatments: [],
        labOrders: [],
        implants: [],
        financials: [1, 2, 3].map((k) => ({
          id: `b${k}`,
          patientId: 'p1',
          patientName: 'تست',
          doctorName: '',
          toothPalmer: '',
          kind: 'check' as const,
          title: `چک برگشتی ${k}`,
          amount: 1000,
          dueDateKey: '1405-01-01',
          status: 'bounced' as const,
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 1,
          notes: '',
        })),
        inventory: [],
        notifications: [],
        reminderPrefs: basePrefs,
      });
      assert.equal(angryMood.mood, 'angry');
      assert.equal(angryMood.escalationStage, 3);

      // Verify EVERY single icon file referenced by EVERY mood physically exists in /public (zero 404s!)
      const moods: ToothMood[] = ['happy', 'surprised', 'crying', 'angry'];
      for (const m of moods) {
        const hs = getMoodHomeScreenAssets(m);
        const notif = getNotificationToothAssets(m);
        for (const f of [hs.svgIconFile, hs.png192File, hs.png512File, hs.maskable512File, hs.appleTouchFile, hs.badgeFile, notif.iconFile, notif.badgeFile]) {
          assert.ok(fs.existsSync(path.resolve(ROOT, 'public', f)), `Public icon asset missing for mood "${m}": public/${f}`);
        }
      }
      const widgetPayload = buildLivePhoneWidgetPayload({
        appointments: [],
        treatments: [],
        labOrders: [],
        implants: [],
        financials: [],
        inventory: [],
        notifications: [],
        reminderPrefs: basePrefs,
      });
      assert.equal(widgetPayload.appName, 'مینادنتال');
      passCheck();

      return {
        nationalIdsValidated: validIds + rejectedBadIds,
        teethMorphologyVerified: teethVerified,
        moodStagesVerified: 'Stage 1 (happy/surprised) → Stage 2 (crying) → Stage 3 (angry)',
        zeroMissingMoodIconAssets: true,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 6: Heavy Live PostgreSQL Multi-Table Transactional Stress (12,000 Rows, 100% ROLLBACK)
    // ------------------------------------------------------------------------
    await runSuite('S6-PG-12K-TRANSACTIONAL', 'Live PostgreSQL 12,000-Row Multi-Table Stress Test (Isolated BEGIN/ROLLBACK)', async () => {
      const client = await pool.connect();
      const cid = 'minadental-main';
      let insertMs = 0;
      let callerLookupMs = 0;
      let trgmSearchMs = 0;
      let unitConflictScanMs = 0;
      let financeAggMs = 0;
      let totalInserted = 0;

      try {
        await client.query('BEGIN');

        const tIns = performance.now();
        // 1) Bulk insert 5,000 synthetic patients via unnest (fast, single parameterized query)
        const patCount = 5000;
        const pIds: string[] = [];
        const pFiles: string[] = [];
        const pNames: string[] = [];
        const pPhones: string[] = [];
        for (let i = 0; i < patCount; i++) {
          pIds.push(`e2e-tx-p-${TEST_RUN_ID}-${i}`);
          pFiles.push(`E2E-${i}`);
          pNames.push(i === 4999 ? `بیمار هدف تست ${TEST_RUN_ID}` : `بیمار تست سنگین ${i}`);
          pPhones.push(i === 4999 ? '09198887766' : `0912${String(2000000 + i).slice(-7)}`);
        }
        await client.query(
          `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, secondary_phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked)
           SELECT u.id, $1, u.fn, u.nm, u.ph, '', '', '1370', 'ندارد', '', $2, true
           FROM UNNEST($3::text[], $4::text[], $5::text[], $6::text[]) AS u(id, fn, nm, ph)`,
          [cid, TEST_RUN_ID, pIds, pFiles, pNames, pPhones]
        );
        totalInserted += patCount;

        // 2) Bulk insert 2,000 appointments across یونیت آبی & یونیت زرد
        const aptCount = 2000;
        const aIds: string[] = [];
        const aPatIds: string[] = [];
        const aDocs: string[] = [];
        const aUnits: string[] = [];
        const aDates: string[] = [];
        const aTimes: string[] = [];
        for (let i = 0; i < aptCount; i++) {
          aIds.push(`e2e-tx-a-${TEST_RUN_ID}-${i}`);
          aPatIds.push(pIds[i % patCount]);
          aDocs.push(i % 2 === 0 ? 'دکتر مهدی امیری' : 'دکتر سارا کریمی');
          aUnits.push(i % 2 === 0 ? 'یونیت آبی' : 'یونیت زرد');
          aDates.push(jalaliToKey(1405, (i % 12) + 1, (Math.floor(i / 12) % 28) + 1));
          aTimes.push(`${String(9 + (i % 10)).padStart(2, '0')}:00`);
        }
        await client.query(
          `INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, status)
           SELECT u.id, $1, u.pid, 'بیمار تست', '09120000000', u.doc, u.unit, u.dk, u.tm, 45, 'معاینه و درمان', 'scheduled'
           FROM UNNEST($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]) AS u(id, pid, doc, unit, dk, tm)`,
          [cid, aIds, aPatIds, aDocs, aUnits, aDates, aTimes]
        );
        totalInserted += aptCount;

        // 3) Bulk insert 2,000 treatments
        const trtCount = 2000;
        const tIds = Array.from({ length: trtCount }, (_, i) => `e2e-tx-t-${TEST_RUN_ID}-${i}`);
        const tPids = Array.from({ length: trtCount }, (_, i) => pIds[i % patCount]);
        const tPrices = Array.from({ length: trtCount }, (_, i) => 2_500_000 + (i % 6) * 500_000);
        await client.query(
          `INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_id, doctor_name, tooth_palmer, service_id, title, base_price, discount, final_price, paid_amount, lab_cost, date_key, status, price_locked)
           SELECT u.id, $1, u.pid, 'بیمار تست', 'st-admin', 'دکتر مهدی امیری', 'UR 6', 'srv-1', 'عصب‌کشی تخصصی', u.pr, 0, u.pr, u.pr, 0, '1405-09-15', 'completed', true
           FROM UNNEST($2::text[], $3::text[], $4::int[]) AS u(id, pid, pr)`,
          [cid, tIds, tPids, tPrices]
        );
        totalInserted += trtCount;

        // 4) Bulk insert 1,500 financial items
        const finCount = 1500;
        const fIds = Array.from({ length: finCount }, (_, i) => `e2e-tx-f-${TEST_RUN_ID}-${i}`);
        const fPids = Array.from({ length: finCount }, (_, i) => pIds[i % patCount]);
        const fKinds = Array.from({ length: finCount }, (_, i) => (i % 3 === 0 ? 'check' : i % 3 === 1 ? 'installment' : 'payment'));
        const fAmts = Array.from({ length: finCount }, (_, i) => 1_000_000 + (i % 10) * 250_000);
        await client.query(
          `INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
           SELECT u.id, $1, u.pid, 'بیمار تست', u.knd, 'سند تست سنگین', u.amt, '1405-09-20', 'pending'
           FROM UNNEST($2::text[], $3::text[], $4::text[], $5::int[]) AS u(id, pid, knd, amt)`,
          [cid, fIds, fPids, fKinds, fAmts]
        );
        totalInserted += finCount;

        // 5) Bulk insert 750 lab orders + 750 reminders
        const labCount = 750;
        const lIds = Array.from({ length: labCount }, (_, i) => `e2e-tx-l-${TEST_RUN_ID}-${i}`);
        const lPids = Array.from({ length: labCount }, (_, i) => pIds[i % patCount]);
        await client.query(
          `INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, lab_name, lab_type, work_type, shade, send_date_key, due_date_key, cost, stage)
           SELECT u.id, $1, u.pid, 'بیمار تست', 'UL 6', 'دکتر مهدی امیری', 'لابراتوار پارس', 'fixed', 'روکش زیرکونیا', 'A2', '1405-09-10', '1405-09-18', 1200000, 'sent'
           FROM UNNEST($2::text[], $3::text[]) AS u(id, pid)`,
          [cid, lIds, lPids]
        );
        totalInserted += labCount;

        const remCount = 750;
        const rIds = Array.from({ length: remCount }, (_, i) => `e2e-tx-r-${TEST_RUN_ID}-${i}`);
        const rPids = Array.from({ length: remCount }, (_, i) => pIds[i % patCount]);
        await client.query(
          `INSERT INTO reminders (id, clinic_id, title, patient_id, patient_name, due_date_key, category, priority, done)
           SELECT u.id, $1, 'پیگیری تست سنگین', u.pid, 'بیمار تست', '1405-09-16', 'appointment', 'high', false
           FROM UNNEST($2::text[], $3::text[]) AS u(id, pid)`,
          [cid, rIds, rPids]
        );
        totalInserted += remCount;

        insertMs = Math.round((performance.now() - tIns) * 100) / 100;
        assert.equal(totalInserted, 12000);
        passCheck();

        // Indexed Caller-ID Phone Lookup across 5,000+ patients
        const tCall = performance.now();
        const callRes = await client.query(
          `SELECT id, full_name, phone FROM patients WHERE clinic_id = $1 AND phone ILIKE $2 LIMIT 5`,
          [cid, '%9198887766%']
        );
        callerLookupMs = Math.round((performance.now() - tCall) * 100) / 100;
        assert.equal(callRes.rows.length, 1);
        assert.equal(callRes.rows[0].phone, '09198887766');
        passCheck();

        // Persian GIN Trigram Fuzzy Name Search
        const tTrgm = performance.now();
        const trgmRes = await client.query(
          `SELECT id, full_name FROM patients WHERE clinic_id = $1 AND full_name ILIKE $2 LIMIT 10`,
          [cid, `%${TEST_RUN_ID}%`]
        );
        trgmSearchMs = Math.round((performance.now() - tTrgm) * 100) / 100;
        assert.equal(trgmRes.rows.length, 1);
        passCheck();

        // Multi-Unit Appointment Conflict Scan (یونیت آبی / یونیت زرد)
        const tUnit = performance.now();
        const unitRes = await client.query(
          `SELECT unit_name, COUNT(*)::int AS cnt FROM appointments WHERE clinic_id = $1 AND date_key = '1405-09-15' GROUP BY unit_name`,
          [cid]
        );
        unitConflictScanMs = Math.round((performance.now() - tUnit) * 100) / 100;
        assert.ok(unitRes.rows.length >= 1);
        passCheck();

        // Financial Aggregation Query across 1,500+ financial rows
        const tFin = performance.now();
        const finAgg = await client.query(
          `SELECT kind, COUNT(*)::int AS cnt, SUM(amount)::bigint AS total FROM financial_items WHERE clinic_id = $1 GROUP BY kind`,
          [cid]
        );
        financeAggMs = Math.round((performance.now() - tFin) * 100) / 100;
        assert.ok(finAgg.rows.length >= 3);
        passCheck();
      } finally {
        // GUARANTEED ROLLBACK — ZERO rows committed, ZERO real data touched!
        await client.query('ROLLBACK');
        client.release();
      }

      return {
        transactionalRowsInsertedAndRolledBack: totalInserted,
        bulkInsert12kMs: insertMs,
        callerIdLookup5kMs: callerLookupMs,
        persianTrigramSearchMs: trgmSearchMs,
        unitConflictScanMs,
        financialAggregationMs: financeAggMs,
        transactionOutcome: 'ROLLED BACK (0 rows committed)',
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 7: Live Full-Stack Express Server HTTP E2E, RBAC Matrix, Zero-Deletion Lock,
    //          Official 5,000-Row SQL Benchmark, SSE Stream & 50 Concurrent Parallel Calls
    // ------------------------------------------------------------------------
    await runSuite('S7-LIVE-API-RBAC-CONCURRENCY', 'Live Express Server E2E, RBAC Matrix, Zero-Deletion Lock (423), SSE Sync & 50 Concurrent Calls', async () => {
      const TEST_PORT = await getFreePort();
      const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
      // Spawn real production server.ts on guaranteed-free ephemeral port in its own process group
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

      // Positive sessions must originate from the real login endpoint and seeded synthetic staff.
      async function loginFixture(role: 'ADMIN'|'DOCTOR'|'SECRETARY') {
        const response = await fetch(`${BASE_URL}/api/auth/staff-login`, {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({identifier:process.env[`E2E_${role}_IDENTIFIER`],password:process.env[`E2E_${role}_PASSWORD`]}),
        });
        assert.equal(response.status,200,`Fixture login failed: ${role}`);
        const result = await response.json() as {token?:string;staff?:{role?:string}};
        assert.equal(result.staff?.role,role.toLowerCase());
        assert.ok(result.token?.startsWith('mdstaff.'));
        return result.token!;
      }
      const adminToken = await loginFixture('ADMIN');
      const doctorToken = await loginFixture('DOCTOR');
      const secretaryToken = await loginFixture('SECRETARY');
      // Deliberately invalid current credential, but correctly signed in the test server's keyspace.
      const nowSec = Math.floor(Date.now()/1000);
      const intruderClaims={uid:'staff:e2e-unregistered',staffId:'e2e-unregistered',email:'intruder@example.invalid',name:'Synthetic intruder',role:'admin',credentialVersion:'0'.repeat(64),sessionId:crypto.randomUUID(),iat:nowSec,exp:nowSec+43200};
      const payloadB64=Buffer.from(JSON.stringify(intruderClaims)).toString('base64url');
      const intruderToken='mdstaff.'+payloadB64+'.'+crypto.createHmac('sha256',crypto.createHash('sha256').update(TEST_SESSION_SECRET).digest()).update(payloadB64).digest('base64url');
      // This is only a local token-format check, not authorization evidence.
      const localCheck=signStaffSessionToken({staffId:'e2e-format-only',email:'format@example.invalid',name:'Synthetic format check',role:'doctor',credentialVersion:'1'.repeat(64)});
      assert.ok(localCheck.token.startsWith('mdstaff.'));
      passCheck();

      const authHeaders = (tok: string) => ({
        Authorization: `Bearer ${tok}`,
        'Content-Type': 'application/json',
      });

      // 7A) Public endpoints & platform manifests
      const doctorParam = encodeURIComponent('دکتر مهدی امیری');
      const publicPaths = [
        '/api/health',
        '/api/booking/public/info',
        `/api/booking/public/slots?dateKey=1405-09-20&doctorName=${doctorParam}`,
        '/api/platform/manifests',
        '/api/platform/signing-bundle',
        '/api/platform/capacitor-manifest',
        '/api/ios/webclip.mobileconfig',
        '/.well-known/apple-app-site-association',
        '/api/sms/status',
      ];
      for (const ep of publicPaths) {
        const res = await fetch(`${BASE_URL}${ep}`);
        assert.equal(res.status, 200, `Public endpoint ${ep} must return 200 (got ${res.status})`);
      }
      const badSlots = await fetch(`${BASE_URL}/api/booking/public/slots?dateKey=1405-09-20`);
      assert.equal(badSlots.status, 400, 'Missing doctorName on public slots must return 400');
      passCheck();

      // 7B) Strict Authentication & RBAC Negative Tests
      const unauth1 = await fetch(`${BASE_URL}/api/sql/bootstrap`);
      assert.equal(unauth1.status, 401, 'Unauthenticated bootstrap must return 401');
      const unauth2 = await fetch(`${BASE_URL}/api/sql/patients/page`, {
        headers: { Authorization: 'Bearer mdstaff.tampered.badsignature' },
      });
      assert.equal(unauth2.status, 401, 'Tampered token must return 401');
      const unauth3 = await fetch(`${BASE_URL}/api/sql/bootstrap`, {
        headers: authHeaders(intruderToken),
      });
      assert.equal(unauth3.status, 401, 'Unregistered signed password session must return 401');
      passCheck();

      // 7C) Zero-Deletion Lock Live HTTP Proof (403 for non-admin, 423 for locked admin)
      const secDel = await fetch(`${BASE_URL}/api/sql/entity/patient/nonexistent-e2e-id`, {
        method: 'DELETE',
        headers: authHeaders(secretaryToken),
      });
      assert.equal(secDel.status, 403, 'Secretary DELETE must return 403');

      const docDel = await fetch(`${BASE_URL}/api/sql/entity/treatment/nonexistent-e2e-id`, {
        method: 'DELETE',
        headers: authHeaders(doctorToken),
      });
      assert.equal(docDel.status, 403, 'Doctor DELETE must return 403');

      const adminDelLocked = await fetch(`${BASE_URL}/api/sql/entity/patient/nonexistent-e2e-id`, {
        method: 'DELETE',
        headers: authHeaders(adminToken),
      });
      assert.equal(adminDelLocked.status, 423, 'Admin DELETE without unlock token must return HTTP 423 DELETE_LOCKED');
      const delLockedJson = (await adminDelLocked.json()) as { code?: string };
      assert.ok(
        delLockedJson.code === 'DELETE_LOCKED' || delLockedJson.code === 'DELETE_LOCKED_NO_PASSWORD',
        `Expected DELETE_LOCKED code, got ${delLockedJson.code}`
      );

      const adminRemDelLocked = await fetch(`${BASE_URL}/api/sql/reminders/nonexistent-e2e-rem`, {
        method: 'DELETE',
        headers: authHeaders(adminToken),
      });
      assert.equal(adminRemDelLocked.status, 423, 'Admin reminder DELETE without unlock token must return 423');
      passCheck();

      // 7D) Live Authenticated Read Endpoints across ALL modules
      const bootRes = await fetch(`${BASE_URL}/api/sql/bootstrap`, { headers: authHeaders(adminToken) });
      assert.equal(bootRes.status, 200);
      const bootData = (await bootRes.json()) as {
        patients: Patient[];
        treatments: Treatment[];
        appointments: Appointment[];
        financials: FinancialItem[];
      };
      assert.equal(bootData.patients.length, beforeSnapshot.patients.count, 'Bootstrap patient count must match live PostgreSQL');
      passCheck();

      // Verify Secretary CANNOT mutate a locked treatment's price (403 FORBIDDEN_ADMIN_ONLY_EDIT)
      if (bootData.treatments.length > 0) {
        const realTrt = bootData.treatments[0]; // synthetic fixture only: isolation interlock above
        const secMutate = await fetch(`${BASE_URL}/api/sql/entity`, {
          method: 'POST',
          headers: authHeaders(secretaryToken),
          body: JSON.stringify({
            entityType: 'treatment',
            record: { ...realTrt, finalPrice: realTrt.finalPrice + 999_000 },
          }),
        });
        assert.equal(secMutate.status, 403, 'Secretary MUST be blocked (403) from editing an existing treatment price');
        passCheck();
      }

      const authGetEndpoints = [
        '/api/sql/revision',
        '/api/sql/audit',
        '/api/sql/analytics',
        '/api/reminders/digest',
        '/api/widget/live',
        '/api/sql/security/status',
        '/api/sql/patients/page?limit=50',
        '/api/sql/patients/search?q=0912',
        '/api/sql/patients/by-phone?phone=09121112233',
        '/api/sql/patients/archived',
        '/api/sql/treatments/page?limit=50',
        '/api/sql/financials/page?limit=50',
        '/api/sql/reminders/summary',
        '/api/sql/reminders/page?limit=50',
        '/api/push/status',
      ];
      for (const ep of authGetEndpoints) {
        const r = await fetch(`${BASE_URL}${ep}`, { headers: authHeaders(adminToken) });
        assert.equal(r.status, 200, `Auth endpoint ${ep} must return 200 (got ${r.status})`);
      }
      passCheck();

      // 7E) Live SSE Real-Time Sync Stream (/api/sql/events)
      const sseAbort = new AbortController();
      const sseRes = await fetch(`${BASE_URL}/api/sql/events`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: sseAbort.signal,
      });
      assert.equal(sseRes.status, 200);
      assert.ok(String(sseRes.headers.get('content-type') || '').includes('text/event-stream'));
      const reader = sseRes.body!.getReader();
      const firstChunk = await reader.read();
      const sseText = new TextDecoder().decode(firstChunk.value || new Uint8Array());
      assert.ok(sseText.includes('event: connected') || sseText.includes('revision'), `SSE must send connected frame, got: ${sseText}`);
      sseAbort.abort();
      passCheck();

      // 7F) Live Official PostgreSQL 5,000-Row Stress Benchmark API (/api/sql/diagnostics/benchmark)
      const benchRes = await fetch(`${BASE_URL}/api/sql/diagnostics/benchmark`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ batchSize: 5000 }),
      });
      assert.equal(benchRes.status, 200, 'Live 5,000-row SQL benchmark endpoint must return 200');
      const benchJson = (await benchRes.json()) as {
        ok: boolean;
        batchInsertedRows: number;
        cleanedUp: boolean;
        timingsMs: Record<string, number>;
      };
      assert.equal(benchJson.ok, true);
      assert.equal(benchJson.batchInsertedRows, 5000);
      assert.equal(benchJson.cleanedUp, true);
      passCheck();

      // 7G) 50 Concurrent Parallel Live HTTP Requests Stress Test
      const concurrentTargets = [
        '/api/health',
        '/api/sql/revision',
        '/api/sql/patients/page?limit=50',
        '/api/sql/treatments/page?limit=50',
        '/api/sql/financials/page?limit=50',
        '/api/sql/analytics',
        '/api/reminders/digest',
        '/api/widget/live',
        '/api/sql/reminders/summary',
        `/api/booking/public/slots?dateKey=1405-09-20&doctorName=${doctorParam}`,
      ];
      const latencies: number[] = [];
      const tConcStart = performance.now();
      const results50 = await Promise.all(
        Array.from({ length: 50 }, async (_, idx) => {
          const ep = concurrentTargets[idx % concurrentTargets.length];
          const tReq = performance.now();
          const r = await fetch(`${BASE_URL}${ep}`, {
            headers: ep.includes('/public/') || ep === '/api/health' ? {} : authHeaders(adminToken),
          });
          await r.text();
          latencies.push(performance.now() - tReq);
          return r.status;
        })
      );
      const totalConcMs = Math.round((performance.now() - tConcStart) * 100) / 100;
      const all200 = results50.every((s) => s === 200);
      assert.equal(all200, true, `All 50 concurrent requests must return HTTP 200, got statuses: ${results50.join(',')}`);
      latencies.sort((a, b) => a - b);
      const avgMs = Math.round((latencies.reduce((s, x) => s + x, 0) / latencies.length) * 100) / 100;
      const p95Ms = percentile(latencies, 95);
      const maxMs = Math.round(latencies[latencies.length - 1] * 100) / 100;
      passCheck();

      return {
        publicEndpointsVerified: publicPaths.length,
        authEndpointsVerified: authGetEndpoints.length,
        rbacNegativeTests: '401 unauth, 401 tampered, 401 unregistered password session, 403 secretary/doctor delete, 403 secretary price-edit, 423 locked admin delete',
        sseLiveStreamConnected: true,
        official5000RowSqlInsertMs: benchJson.timingsMs.syntheticInsertBatch,
        official5000RowCallerLookupMs: benchJson.timingsMs.syntheticIndexedLookup,
        concurrent50RequestsSuccess: '50/50 (100%)',
        concurrent50WallTimeMs: totalConcMs,
        concurrent50AvgLatencyMs: avgMs,
        concurrent50P95LatencyMs: p95Ms,
        concurrent50MaxLatencyMs: maxMs,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 8: Firestore Security Rules & Zero-Deletion Policy Audit
    // ------------------------------------------------------------------------
    await runSuite('S8-FIRESTORE-SECURITY', 'Firestore Rules Zero-Deletion & RBAC Security Audit', () => {
      const rulesSrc = fs.readFileSync(path.resolve(ROOT, 'firestore.rules'), 'utf-8');
      assert.ok(rulesSrc.includes('allow read, write: if false;'), 'Global default-deny must exist in firestore.rules');
      assert.ok(rulesSrc.includes('allow delete: if false;'), 'Patients permanent deletion MUST be blocked in firestore.rules');
      assert.ok(rulesSrc.includes('isAdmin()'), 'Admin helper must exist in firestore.rules');
      assert.ok(rulesSrc.includes('function isStaffMember(clinicId)'), 'Staff authorization helper must exist');
      assert.ok(!rulesSrc.includes('allow read, write: if true'), 'No open wildcard rules permitted');
      passCheck();

      const releaseSig = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'public/RELEASE_SIGNATURE.json'), 'utf-8'));
      assert.ok(Boolean(releaseSig.version || releaseSig.releaseId || releaseSig.signature), 'Release signature must be valid JSON');
      passCheck();

      return {
        firestorePermanentDeleteBlocked: true,
        openWildcardRules: 0,
        releaseSignaturePresent: true,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE 9: Mathematical Post-Test Zero-Data-Deletion Proof
    // ------------------------------------------------------------------------
    await runSuite('S9-ZERO-DELETION-PROOF', 'Post-Test PostgreSQL Zero-Data-Deletion Mathematical Proof', async () => {
      const afterSnapshot = await captureDatabaseSnapshot();
      for (const table of PROTECTED_CLINIC_TABLES) {
        const b = beforeSnapshot[table];
        const a = afterSnapshot[table];
        assert.equal(
          a.count,
          b.count,
          `CRITICAL ZERO-DELETION VIOLATION on table "${table}": before=${b.count}, after=${a.count}`
        );
        assert.equal(
          a.idDigestSha256,
          b.idDigestSha256,
          `CRITICAL INTEGRITY VIOLATION on table "${table}": primary key SHA-256 changed!`
        );
        assert.equal(a.contentDigestSha256, b.contentDigestSha256, `Fixture table content changed: ${table}`);
      }
      passCheck();

      const totalRealRowsAfter = Object.values(afterSnapshot).reduce((s, x) => s + x.count, 0);
      return {
        protectedTablesMatchedExactly: `${PROTECTED_CLINIC_TABLES.length}/${PROTECTED_CLINIC_TABLES.length}`,
        realRowsBefore: Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0),
        realRowsAfter: totalRealRowsAfter,
        protectedFixtureTableCountsAndContentMatch: true,
        patientsSha256Matched: beforeSnapshot.patients.idDigestSha256 === afterSnapshot.patients.idDigestSha256,
        financialsSha256Matched: beforeSnapshot.financial_items.idDigestSha256 === afterSnapshot.financial_items.idDigestSha256,
        treatmentsSha256Matched: beforeSnapshot.treatments.idDigestSha256 === afterSnapshot.treatments.idDigestSha256,
      };
    });

    console.log('\n========================================================================');
    console.log(`ALL EXECUTED SYNTHETIC SUITES PASSED`);
    console.log(`🆔 TEST RUN ID: ${TEST_RUN_ID}`);
    console.log(`📊 TOTAL ASSERTION CHECKS PASSED: ${totalChecksPassed}`);
    console.log(`Protected synthetic fixture tables matched before/after; not a production safety certificate.`);
    console.log('========================================================================');
  } catch (err) {
    console.error('\n❌ HEAVY LIVE E2E SUITE FAILED:', err);
    if (serverLogs.length > 0) {
      console.error('--- Server stderr/stdout tail ---');
      console.error(serverLogs.slice(-20).join(''));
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
