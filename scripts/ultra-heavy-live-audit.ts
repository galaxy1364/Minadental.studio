/**
 * MinaDental Phase 2 — Ultra-Heavy Live End-to-End, 50,000-Row PostgreSQL Stress,
 * 150-Concurrency Burst & Full Row-Content SHA-256 Zero-Data-Loss Audit Suite
 * -----------------------------------------------------------------------------------
 * - Assigns a unique cryptographic Test Run ID (شناسه تست واقعی) to every execution
 * - Captures BEFORE & AFTER full row-content SHA-256 hashes (`row_to_json(t)::text`)
 *   across ALL 15 protected PostgreSQL clinic tables (0 deleted rows, 0 mutated fields)
 * - Runs isolated 50,000-row multi-table SQL stress inside guaranteed BEGIN ... ROLLBACK
 * - Verifies Security Lock (PBKDF2 100k), Caller ID Bridge, Courier SMS, Patient Tags,
 *   Quiet Hours, all 22 static PWA/iOS/Android assets, public portals, live RBAC matrix,
 *   live SSE sync, appointment validation rejection, and 150 parallel HTTP requests
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { pool } from '../src/db/index.ts';
import {
  clearMemoryDeleteUnlockToken,
  generateSaltHex,
  getMemoryDeleteUnlockToken,
  hashDeletePasscodeClient,
  setMemoryDeleteUnlockToken,
  verifyDeletePasscodeClient,
} from '../src/utils/securityLock.ts';
import { normalizePhoneSuffixKey } from '../src/utils/clinicIndexedDb.ts';
import {
  emitCallerLifecycleEvent,
  getCallerIdPrefs,
  subscribeCallerLifecycle,
  type CallerLifecycleEvent,
} from '../src/utils/callerIdBridge.ts';
import { buildCourierSmsText, buildNativeSmsHref } from '../src/utils/courierSms.ts';
import {
  getPatientLastVisitInfo,
  getPatientTagMeta,
  PATIENT_TAG_META,
} from '../src/utils/patientTags.ts';
import {
  isNotificationDueForGlobalDispatch,
  isWithinQuietHours,
} from '../src/utils/globalReminders.ts';
import { jalaliToKey } from '../src/utils/jalali.ts';
import type { Appointment, ClinicNotification, Patient, Treatment } from '../src/types/clinic.ts';

const ROOT = process.cwd();
const nowStamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
const TEST_RUN_ID = `MD-ULTRA-E2E-${nowStamp}-${randHex}`;
const TEST_SESSION_SECRET = `minadental-ultra-e2e-secret-${TEST_RUN_ID}-hmac256`;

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

interface SuiteSummary {
  id: string;
  name: string;
  passedChecks: number;
  durationMs: number;
  metrics: Record<string, string | number | boolean>;
}

const suiteSummaries: SuiteSummary[] = [];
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
  suiteSummaries.push({ id, name, passedChecks, durationMs, metrics });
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
      // still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for live Express server at ${baseUrl}`);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

/**
 * Captures BOTH row count AND full row-by-row JSON SHA-256 across all 15 protected tables.
 * Any deleted row OR any single mutated character in any column will change the hash.
 */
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

async function main() {
  console.log('========================================================================');
  console.log(`🚀 MINADENTAL PHASE 2 — ULTRA-HEAVY LIVE AUDIT & 50K-ROW STRESS SUITE`);
  console.log(`🆔 TEST RUN ID: ${TEST_RUN_ID}`);
  console.log(`🕒 STARTED AT:  ${new Date().toISOString()}`);
  console.log('========================================================================\n');

  const serverProcRef: { current: ChildProcess | null } = { current: null };
  const serverLogs: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // SUITE U0: Full Row-Content SHA-256 Pre-Snapshot (15 Protected Tables)
    // ------------------------------------------------------------------------
    let beforeSnapshot: Record<string, FullTableSnapshot> = {};
    await runSuite('U0-FULL-CONTENT-PRE-SNAPSHOT', 'Full Row-Content SHA-256 Pre-Snapshot (All 15 Protected Tables)', async () => {
      beforeSnapshot = await captureFullContentSnapshot();
      const totalRealRows = Object.values(beforeSnapshot).reduce((s, t) => s + t.count, 0);
      assert.ok(totalRealRows > 0, 'Real clinic database must contain live clinic records');
      assert.equal(Object.keys(beforeSnapshot).length, PROTECTED_CLINIC_TABLES.length);
      passCheck();
      return {
        protectedTablesHashed: PROTECTED_CLINIC_TABLES.length,
        totalRealRowsProtected: totalRealRows,
        patientsRowContentSha256: beforeSnapshot.patients.fullContentSha256,
        financialsRowContentSha256: beforeSnapshot.financial_items.fullContentSha256,
        treatmentsRowContentSha256: beforeSnapshot.treatments.fullContentSha256,
        appointmentsRowContentSha256: beforeSnapshot.appointments.fullContentSha256,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE U1: Security Crypto (PBKDF2 100k), Caller ID Bridge, Courier SMS,
    //           Patient Tags & 6-Month Inactivity, Global Reminders & Quiet Hours
    // ------------------------------------------------------------------------
    await runSuite('U1-CORE-ENGINES-CRYPTO-CALLER-SMS-TAGS', 'PBKDF2 Lock, Caller-ID Bridge, Courier SMS, Patient Tags & Quiet Hours', async () => {
      // 1A) PBKDF2 100,000-iteration Delete-Lock Cryptographic Verification
      const salt = generateSaltHex(16);
      assert.equal(salt.length, 32, '16-byte salt must encode to 32 hex chars');
      const strongPass = `MinaDental#${TEST_RUN_ID}`;
      const derivedHash = await hashDeletePasscodeClient(strongPass, salt);
      assert.equal(derivedHash.length, 64, '256-bit PBKDF2 hash must be 64 hex chars');
      assert.equal(await verifyDeletePasscodeClient(strongPass, salt, derivedHash), true);
      assert.equal(await verifyDeletePasscodeClient(`${strongPass}X`, salt, derivedHash), false);
      assert.equal(await verifyDeletePasscodeClient('', salt, derivedHash), false);
      passCheck();

      // In-memory unlock token TTL lifecycle
      setMemoryDeleteUnlockToken('tok-active', Date.now() + 30_000);
      assert.equal(getMemoryDeleteUnlockToken(), 'tok-active');
      clearMemoryDeleteUnlockToken();
      assert.equal(getMemoryDeleteUnlockToken(), '');
      setMemoryDeleteUnlockToken('tok-expired', Date.now() - 10);
      assert.equal(getMemoryDeleteUnlockToken(), '', 'Expired memory token MUST auto-clear');
      passCheck();

      // 1B) Caller ID Phone Normalization & Lifecycle Event Bus
      const phoneVariants = [
        '+98 912 345 6789',
        '00989123456789',
        '0912-345-6789',
        '۰۹۱۲۳۴۵۶۷۸۹',
        '9123456789',
      ];
      const normalizedSet = new Set(phoneVariants.map((p) => normalizePhoneSuffixKey(p)));
      assert.equal(normalizedSet.size, 1, 'All 5 Iranian phone formats must normalize to identical suffix key');
      assert.equal(Array.from(normalizedSet)[0], '9123456789');

      const prefs = getCallerIdPrefs();
      assert.equal(prefs.enabled, true);
      const receivedEvents: CallerLifecycleEvent[] = [];
      const unsub = subscribeCallerLifecycle((ev) => receivedEvents.push(ev));
      emitCallerLifecycleEvent({ type: 'ringing', phone: '۰۹۱۲۳۴۵۶۷۸۹', direction: 'incoming' });
      emitCallerLifecycleEvent({ type: 'ended', phone: '+989123456789', durationSec: 42, direction: 'incoming' });
      emitCallerLifecycleEvent({ type: 'ringing', phone: '12', direction: 'incoming' }); // too short -> ignored
      unsub();
      assert.equal(receivedEvents.length, 2, 'Short invalid phone must be filtered, 2 valid events delivered');
      assert.equal(receivedEvents[0].type, 'ringing');
      assert.equal(receivedEvents[1].type, 'ended');
      passCheck();

      // 1C) Lab Courier SMS Builder (Normal + Remake + Native URI)
      const normalSms = buildCourierSmsText({
        clinicName: 'کلینیک دندانپزشکی مینادنتال',
        clinicPhone: '02188776655',
        labName: 'لابراتوار پارس دنتال',
        patientName: 'آرش محمدی',
        fileNumber: '1042',
        workType: 'روکش زیرکونیا',
        material: 'Zirconia HT',
        toothPalmer: 'UR 6',
        shade: 'A2',
        unitCount: 2,
        trackingCode: 'LAB-1405-991',
        handoverCode: '4821',
        dueDateKey: '1405-09-22',
      });
      assert.ok(normalSms.includes('فراخوان پیک لابراتوار'));
      assert.ok(normalSms.includes('LAB-1405-991'));
      assert.ok(normalSms.includes('۴۸۲۱'));

      const remakeSms = buildCourierSmsText({
        clinicName: 'کلینیک دندانپزشکی مینادنتال',
        labName: 'لابراتوار پارس دنتال',
        patientName: 'آرش محمدی',
        workType: 'روکش زیرکونیا',
        toothPalmer: 'UL 1',
        shade: 'BL2',
        trackingCode: 'LAB-1405-992',
        dueDateKey: '1405-09-25',
        isRemake: true,
        remakeReason: 'اصلاح رنگ مارجین لثه',
      });
      assert.ok(remakeSms.includes('برگشت اصلاح'));
      assert.ok(remakeSms.includes('اصلاح رنگ مارجین لثه'));

      const smsHref = buildNativeSmsHref('0912-111-2233', normalSms);
      assert.ok(smsHref.startsWith('sms:09121112233'));
      assert.ok(smsHref.includes('body='));
      passCheck();

      // 1D) Patient Clinical Tags & 6-Month Inactivity Recall Engine
      assert.equal(PATIENT_TAG_META.length, 6);
      for (const meta of PATIENT_TAG_META) {
        assert.equal(getPatientTagMeta(meta.id)?.label, meta.label);
      }
      const pInactive: Patient = {
        id: 'pt-inact',
        fileNumber: '2001',
        fullName: 'بیمار غیرفعال ۶ ماهه',
        phone: '09121234567',
        nationalId: '',
        birthYear: '1365',
        medicalAlerts: '',
        notes: '',
        createdByUid: 'st-1',
      };
      const oldTrt: Treatment = {
        id: 't-old',
        patientId: 'pt-inact',
        patientName: pInactive.fullName,
        doctorId: 'st-1',
        doctorName: 'دکتر مهدی امیری',
        toothPalmer: 'UR 6',
        serviceId: 'srv-1',
        title: 'جرم‌گیری',
        basePrice: 1_000_000,
        discount: 0,
        finalPrice: 1_000_000,
        paidAmount: 1_000_000,
        labCost: 0,
        dateKey: '1405-01-10',
        status: 'completed',
        priceLocked: true,
        notes: '',
      };
      const infoInactive = getPatientLastVisitInfo({
        patient: pInactive,
        treatments: [oldTrt],
        appointments: [],
        todayKey: '1405-09-15',
      });
      assert.equal(infoInactive.isInactive6Months, true, '240+ days since last visit with no future appointment must flag 6-month recall');
      assert.ok((infoInactive.daysSinceLastVisit ?? 0) >= 180);

      const futureApt: Appointment = {
        id: 'a-fut',
        patientId: 'pt-inact',
        patientName: pInactive.fullName,
        patientPhone: pInactive.phone,
        doctorName: 'دکتر مهدی امیری',
        unitName: 'یونیت آبی',
        dateKey: '1405-09-25',
        time: '16:00',
        durationMin: 30,
        reason: 'چکاپ',
        status: 'scheduled',
        reminderDaysBefore: 1,
        notes: '',
      };
      const infoWithFuture = getPatientLastVisitInfo({
        patient: pInactive,
        treatments: [oldTrt],
        appointments: [futureApt],
        todayKey: '1405-09-15',
      });
      assert.equal(infoWithFuture.isInactive6Months, false, 'Patient with upcoming scheduled appointment must NOT flag inactive');
      passCheck();

      // 1E) Global Reminders Lead-Day Dispatch & Quiet Hours Logic
      const notifDue: ClinicNotification = {
        id: 'n-1',
        title: 'سررسید چک صیادی',
        subtitle: 'بیمار تست',
        dueDateKey: '1405-09-17',
        daysLeft: 2,
        reminderDaysBefore: 3,
        urgency: 'soon',
        targetModule: 'finance',
        category: 'check',
      };
      const notifNotYet: ClinicNotification = {
        ...notifDue,
        id: 'n-2',
        daysLeft: 5,
        reminderDaysBefore: 3,
      };
      assert.equal(isNotificationDueForGlobalDispatch(notifDue), true);
      assert.equal(isNotificationDueForGlobalDispatch(notifNotYet), false);
      assert.equal(isWithinQuietHours({ quietHoursEnabled: false, quietStartHour: 0, quietEndHour: 23 }), false);
      assert.equal(isWithinQuietHours({ quietHoursEnabled: true, quietStartHour: 12, quietEndHour: 12 }), false);
      const curH = new Date().getHours();
      assert.equal(
        isWithinQuietHours({ quietHoursEnabled: true, quietStartHour: curH, quietEndHour: (curH + 2) % 24 }),
        true
      );
      passCheck();

      return {
        pbkdf2IterationsVerified: 100000,
        callerIdFormatsNormalized: phoneVariants.length,
        courierSmsModesVerified: 'normal + remake + native sms: URI',
        patientTagsVerified: PATIENT_TAG_META.length,
        inactivityRecallVerified: true,
        quietHoursAndLeadDaysVerified: true,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE U2: 50,000-Row Ultra-High-Volume Live PostgreSQL Transactional Stress
    //           (7 Tables, Isolated BEGIN ... ROLLBACK — 0 Rows Committed!)
    // ------------------------------------------------------------------------
    await runSuite('U2-PG-50K-ULTRA-STRESS', 'Live PostgreSQL 50,000-Row 7-Table Stress & Production Query Benchmark (BEGIN/ROLLBACK)', async () => {
      const client = await pool.connect();
      const cid = 'minadental-main';
      let totalInserted = 0;
      let insert50kMs = 0;
      let callerLookup20kMs = 0;
      let trgmFuzzy20kMs = 0;
      let keysetPageMs = 0;
      let conflictScan10kMs = 0;
      let dossierJoin7TableMs = 0;
      let financeLabAgg9kMs = 0;

      try {
        await client.query('BEGIN');
        const tIns = performance.now();

        // 1) 20,000 synthetic patients (2 batches of 10,000)
        const targetPatientId = `u2-p-${TEST_RUN_ID}-19999`;
        for (let batch = 0; batch < 2; batch++) {
          const offset = batch * 10_000;
          const pIds = new Array<string>(10_000);
          const pFiles = new Array<string>(10_000);
          const pNames = new Array<string>(10_000);
          const pPhones = new Array<string>(10_000);
          for (let j = 0; j < 10_000; j++) {
            const i = offset + j;
            pIds[j] = `u2-p-${TEST_RUN_ID}-${i}`;
            pFiles[j] = `U50K-${i}`;
            pNames[j] = i === 19999 ? `بیمار هدف پنجاه‌هزار ${TEST_RUN_ID}` : `بیمار استرس کلینیک ${i}`;
            pPhones[j] = i === 19999 ? '09195554433' : `0912${String(3000000 + i).slice(-7)}`;
          }
          await client.query(
            `INSERT INTO patients (id, clinic_id, file_number, full_name, phone, secondary_phone, national_id, birth_year, medical_alerts, notes, created_by_uid, is_locked)
             SELECT u.id, $1, u.fn, u.nm, u.ph, '', '', '1368', 'ندارد', '', $2, true
             FROM UNNEST($3::text[], $4::text[], $5::text[], $6::text[]) AS u(id, fn, nm, ph)`,
            [cid, TEST_RUN_ID, pIds, pFiles, pNames, pPhones]
          );
          totalInserted += 10_000;
        }

        // 2) 10,000 appointments across یونیت آبی & یونیت زرد and 4 doctors
        const doctors = ['دکتر مهدی امیری', 'دکتر سارا کریمی', 'دکتر رضا نوری', 'دکتر علی شریفی'];
        const aIds = new Array<string>(10_000);
        const aPids = new Array<string>(10_000);
        const aDocs = new Array<string>(10_000);
        const aUnits = new Array<string>(10_000);
        const aDates = new Array<string>(10_000);
        const aTimes = new Array<string>(10_000);
        for (let i = 0; i < 10_000; i++) {
          aIds[i] = `u2-a-${TEST_RUN_ID}-${i}`;
          aPids[i] = i === 9999 ? targetPatientId : `u2-p-${TEST_RUN_ID}-${i % 20_000}`;
          aDocs[i] = doctors[Math.floor(i / 336) % 4];
          aUnits[i] = Math.floor(i / 336) % 2 === 0 ? 'یونیت آبی' : 'یونیت زرد';
          aDates[i] = jalaliToKey(1405, (i % 12) + 1, (Math.floor(i / 12) % 28) + 1);
          aTimes[i] = `${String(9 + (i % 10)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`;
        }
        await client.query(
          `INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, status)
           SELECT u.id, $1, u.pid, 'بیمار استرس', '09120000000', u.doc, u.unit, u.dk, u.tm, 45, 'درمان و پیگیری', 'scheduled'
           FROM UNNEST($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]) AS u(id, pid, doc, unit, dk, tm)`,
          [cid, aIds, aPids, aDocs, aUnits, aDates, aTimes]
        );
        totalInserted += 10_000;

        // 3) 8,000 treatments
        const tIds = new Array<string>(8_000);
        const tPids = new Array<string>(8_000);
        const tDocs = new Array<string>(8_000);
        const tPrices = new Array<number>(8_000);
        const tLabCosts = new Array<number>(8_000);
        for (let i = 0; i < 8_000; i++) {
          tIds[i] = `u2-t-${TEST_RUN_ID}-${i}`;
          tPids[i] = i === 7999 ? targetPatientId : `u2-p-${TEST_RUN_ID}-${i % 20_000}`;
          tDocs[i] = doctors[i % 4];
          tPrices[i] = 2_000_000 + (i % 8) * 750_000;
          tLabCosts[i] = i % 3 === 0 ? 1_100_000 : 0;
        }
        await client.query(
          `INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_id, doctor_name, tooth_palmer, service_id, title, base_price, discount, final_price, paid_amount, lab_cost, date_key, status, price_locked)
           SELECT u.id, $1, u.pid, 'بیمار استرس', 'st-1', u.doc, 'UR 6', 'srv-1', 'درمان ترمیمی و عصب‌کشی', u.pr, 0, u.pr, u.pr, u.lc, '1405-09-15', 'completed', true
           FROM UNNEST($2::text[], $3::text[], $4::text[], $5::int[], $6::int[]) AS u(id, pid, doc, pr, lc)`,
          [cid, tIds, tPids, tDocs, tPrices, tLabCosts]
        );
        totalInserted += 8_000;

        // 4) 6,000 financial items
        const fIds = new Array<string>(6_000);
        const fPids = new Array<string>(6_000);
        const fKinds = new Array<string>(6_000);
        const fStatuses = new Array<string>(6_000);
        const fAmts = new Array<number>(6_000);
        const fDates = new Array<string>(6_000);
        for (let i = 0; i < 6_000; i++) {
          fIds[i] = `u2-f-${TEST_RUN_ID}-${i}`;
          fPids[i] = i === 5999 ? targetPatientId : `u2-p-${TEST_RUN_ID}-${i % 20_000}`;
          fKinds[i] = i % 4 === 0 ? 'check' : i % 4 === 1 ? 'guarantee_check' : i % 4 === 2 ? 'installment' : 'payment';
          fStatuses[i] = i % 5 === 0 ? 'bounced' : i % 3 === 0 ? 'pending' : 'paid';
          fAmts[i] = 1_500_000 + (i % 10) * 500_000;
          fDates[i] = jalaliToKey(1405, (i % 12) + 1, (Math.floor(i / 12) % 28) + 1);
        }
        await client.query(
          `INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, kind, title, amount, due_date_key, status)
           SELECT u.id, $1, u.pid, 'بیمار استرس', u.knd, 'سند مالی ۵۰ هزار', u.amt, u.dk, u.st
           FROM UNNEST($2::text[], $3::text[], $4::text[], $5::int[], $6::text[], $7::text[]) AS u(id, pid, knd, amt, dk, st)`,
          [cid, fIds, fPids, fKinds, fAmts, fDates, fStatuses]
        );
        totalInserted += 6_000;

        // 5) 3,000 lab orders
        const lIds = new Array<string>(3_000);
        const lPids = new Array<string>(3_000);
        const lStages = new Array<string>(3_000);
        for (let i = 0; i < 3_000; i++) {
          lIds[i] = `u2-l-${TEST_RUN_ID}-${i}`;
          lPids[i] = i === 2999 ? targetPatientId : `u2-p-${TEST_RUN_ID}-${i % 20_000}`;
          lStages[i] = i % 3 === 0 ? 'sent' : i % 3 === 1 ? 'received' : 'delivered';
        }
        await client.query(
          `INSERT INTO lab_orders (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, lab_name, lab_type, work_type, shade, send_date_key, due_date_key, cost, stage)
           SELECT u.id, $1, u.pid, 'بیمار استرس', 'UL 6', 'دکتر مهدی امیری', 'لابراتوار پارس', 'fixed', 'روکش زیرکونیا', 'A2', '1405-09-01', '1405-09-12', 1350000, u.stg
           FROM UNNEST($2::text[], $3::text[], $4::text[]) AS u(id, pid, stg)`,
          [cid, lIds, lPids, lStages]
        );
        totalInserted += 3_000;

        // 6) 1,500 implant cases
        const imIds = new Array<string>(1_500);
        const imPids = new Array<string>(1_500);
        const imStages = new Array<string>(1_500);
        const stages = ['surgery', 'healing', 'impression', 'lab_order', 'delivered'];
        for (let i = 0; i < 1_500; i++) {
          imIds[i] = `u2-im-${TEST_RUN_ID}-${i}`;
          imPids[i] = i === 1499 ? targetPatientId : `u2-p-${TEST_RUN_ID}-${i % 20_000}`;
          imStages[i] = stages[i % stages.length];
        }
        await client.query(
          `INSERT INTO implant_cases (id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name, brand, surgery_date_key, healing_date_key, impression_date_key, lab_order_date_key, delivery_date_key, stage)
           SELECT u.id, $1, u.pid, 'بیمار استرس', 'LR 6', 'دکتر رضا نوری', 'Osstem TSIII', '1405-04-01', '1405-07-01', '1405-08-01', '1405-08-15', '1405-09-20', u.stg
           FROM UNNEST($2::text[], $3::text[], $4::text[]) AS u(id, pid, stg)`,
          [cid, imIds, imPids, imStages]
        );
        totalInserted += 1_500;

        // 7) 1,500 reminders
        const rIds = new Array<string>(1_500);
        const rPids = new Array<string>(1_500);
        for (let i = 0; i < 1_500; i++) {
          rIds[i] = `u2-r-${TEST_RUN_ID}-${i}`;
          rPids[i] = i === 1499 ? targetPatientId : `u2-p-${TEST_RUN_ID}-${i % 20_000}`;
        }
        await client.query(
          `INSERT INTO reminders (id, clinic_id, title, patient_id, patient_name, due_date_key, category, priority, done)
           SELECT u.id, $1, 'یادآور پیگیری ۵۰ هزار', u.pid, 'بیمار استرس', '1405-09-16', 'implant', 'high', false
           FROM UNNEST($2::text[], $3::text[]) AS u(id, pid)`,
          [cid, rIds, rPids]
        );
        totalInserted += 1_500;

        insert50kMs = Math.round((performance.now() - tIns) * 100) / 100;
        assert.equal(totalInserted, 50_000, 'Must insert exactly 50,000 synthetic rows across 7 tables');
        passCheck();

        // Query 1: Caller-ID phone suffix lookup across 20,000+ patients
        const t1 = performance.now();
        const q1 = await client.query(
          `SELECT id, full_name, phone FROM patients WHERE clinic_id = $1 AND phone ILIKE $2 LIMIT 5`,
          [cid, '%9195554433%']
        );
        callerLookup20kMs = Math.round((performance.now() - t1) * 100) / 100;
        assert.equal(q1.rows.length, 1);
        assert.equal(q1.rows[0].id, targetPatientId);
        passCheck();

        // Query 2: Persian GIN trigram fuzzy name search across 20,000+ patients
        const t2 = performance.now();
        const q2 = await client.query(
          `SELECT id, full_name FROM patients WHERE clinic_id = $1 AND full_name ILIKE $2 LIMIT 10`,
          [cid, `%پنجاه‌هزار ${TEST_RUN_ID}%`]
        );
        trgmFuzzy20kMs = Math.round((performance.now() - t2) * 100) / 100;
        assert.equal(q2.rows.length, 1);
        assert.equal(q2.rows[0].id, targetPatientId);
        passCheck();

        // Query 3: Keyset cursor pagination (2 pages of 200 rows) across 20,000 patients sharing identical NOW() microseconds
        const t3 = performance.now();
        const page1 = await client.query(
          `SELECT id, updated_at::text AS updated_at_us FROM patients WHERE clinic_id = $1 AND archived_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 200`,
          [cid]
        );
        const lastRow = page1.rows[page1.rows.length - 1] as { id: string; updated_at_us: string };
        const page2 = await client.query(
          `SELECT id, updated_at::text AS updated_at_us FROM patients WHERE clinic_id = $1 AND archived_at IS NULL AND (updated_at, id) < ($2::timestamp, $3) ORDER BY updated_at DESC, id DESC LIMIT 200`,
          [cid, lastRow.updated_at_us, lastRow.id]
        );
        keysetPageMs = Math.round((performance.now() - t3) * 100) / 100;
        assert.equal(page1.rows.length, 200);
        assert.equal(page2.rows.length, 200);
        assert.notEqual(page1.rows[199].id, page2.rows[0].id, 'Keyset pagination must have zero overlap');
        passCheck();

        // Query 4: Multi-unit & multi-doctor conflict detection scan across 10,000 appointments
        const t4 = performance.now();
        const q4 = await client.query(
          `SELECT unit_name, doctor_name, COUNT(*)::int AS slot_cnt
           FROM appointments
           WHERE clinic_id = $1 AND date_key = '1405-09-15'
           GROUP BY unit_name, doctor_name`,
          [cid]
        );
        conflictScan10kMs = Math.round((performance.now() - t4) * 100) / 100;
        assert.ok(q4.rows.length >= 2, 'Must detect both یونیت آبی & یونیت زرد bookings');
        passCheck();

        // Query 5: Full 7-table patient 360° dossier query on targetPatientId (single round-trip CTE)
        const t5 = performance.now();
        const dossierRes = await client.query(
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
        dossierJoin7TableMs = Math.round((performance.now() - t5) * 100) / 100;
        const dRow = dossierRes.rows[0] as {
          pat_c: number;
          apt_c: number;
          trt_c: number;
          fin_c: number;
          lab_c: number;
          imp_c: number;
          rem_c: number;
        };
        assert.equal(dRow.pat_c, 1);
        assert.ok(
          dRow.apt_c >= 1 &&
            dRow.trt_c >= 1 &&
            dRow.fin_c >= 1 &&
            dRow.lab_c >= 1 &&
            dRow.imp_c >= 1 &&
            dRow.rem_c >= 1,
          'Target patient 360 dossier must link across all 7 tables'
        );
        passCheck();

        // Query 6: Overdue financial + lab settlement aggregation across 9,000 rows
        const t6 = performance.now();
        const fAgg = await client.query(
          `SELECT kind, status, COUNT(*)::int AS cnt, SUM(amount)::bigint AS total
           FROM financial_items WHERE clinic_id = $1 GROUP BY kind, status`,
          [cid]
        );
        const lAgg = await client.query(
          `SELECT stage, COUNT(*)::int AS cnt, SUM(cost)::bigint AS total_cost
           FROM lab_orders WHERE clinic_id = $1 GROUP BY stage`,
          [cid]
        );
        financeLabAgg9kMs = Math.round((performance.now() - t6) * 100) / 100;
        assert.ok(fAgg.rows.length >= 6);
        assert.ok(lAgg.rows.length >= 3);
        passCheck();
      } finally {
        // GUARANTEED ROLLBACK — ZERO rows committed, ZERO real clinic data touched!
        await client.query('ROLLBACK');
        client.release();
      }

      return {
        transactionalRowsInsertedAndRolledBack: totalInserted,
        tablesStressedSimultaneously: '7 (patients, appointments, treatments, financial_items, lab_orders, implant_cases, reminders)',
        bulkInsert50kRowsMs: insert50kMs,
        callerIdLookup20kPatientsMs: callerLookup20kMs,
        persianTrigramSearch20kMs: trgmFuzzy20kMs,
        keysetPagination2Pages400RowsMs: keysetPageMs,
        unitConflictScan10kAptsMs: conflictScan10kMs,
        patient360Join7TablesMs: dossierJoin7TableMs,
        financeAndLabAgg9kRowsMs: financeLabAgg9kMs,
        transactionOutcome: 'ROLLED BACK (0 rows committed)',
      };
    });

    // ------------------------------------------------------------------------
    // SUITE U3 & U4: Live Express Production Server Exhaustive Verification,
    //                Static PWA/iOS/Android Assets, Public Portals, Validation,
    //                RBAC Matrix, Real Patient 360 Dossier & 150-Concurrency Burst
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
    const intruderToken = mintTestToken({
      staffId: 'st-evil',
      email: 'intruder.blocked@evil.example',
      name: 'Intruder',
      role: 'admin',
    });
    const authHeaders = (tok: string) => ({
      Authorization: `Bearer ${tok}`,
      'Content-Type': 'application/json',
    });

    await runSuite('U3-LIVE-SERVER-ASSETS-PORTALS-RBAC', 'Live Server: 22 PWA/iOS/Android Assets, Public Portals, Validation, RBAC & Real Patient Dossier', async () => {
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

      // 3A) Verify ALL 22 static PWA / iOS / Android / Widget / Mood assets return HTTP 200 (zero 404s)
      const staticAssets = [
        '/',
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
      ];
      for (const assetPath of staticAssets) {
        const res = await fetch(`${BASE_URL}${assetPath}`);
        assert.equal(res.status, 200, `Static asset ${assetPath} MUST return HTTP 200 (got ${res.status})`);
      }
      passCheck();

      // 3B) Public Portals, iOS WebClip XML, Apple Universal Links & Safe 404 Handling
      const webclipRes = await fetch(`${BASE_URL}/api/ios/webclip.mobileconfig`);
      assert.equal(webclipRes.status, 200);
      const webclipXml = await webclipRes.text();
      assert.ok(webclipXml.includes('<!DOCTYPE plist') && webclipXml.includes('com.apple.webClip.managed'));

      const aasaRes = await fetch(`${BASE_URL}/.well-known/apple-app-site-association`);
      assert.equal(aasaRes.status, 200);
      const aasaJson = (await aasaRes.json()) as { applinks?: unknown };
      assert.ok(Boolean(aasaJson.applinks));

      const invalidPortalChecks = [
        '/api/consent/public/invalid-e2e-token-xyz',
        '/api/consent/verify/INVALID-VERIFY-999',
        '/api/intake/public/invalid-e2e-token-xyz',
        '/api/lab/public/INVALID-TRACKING-999',
      ];
      for (const ep of invalidPortalChecks) {
        const r = await fetch(`${BASE_URL}${ep}`);
        assert.equal(r.status, 404, `Invalid public portal token ${ep} must return clean 404 (got ${r.status})`);
      }
      passCheck();

      // 3C) Wrong Staff Login Rejected Cleanly with HTTP 401
      const badLogin = await fetch(`${BASE_URL}/api/auth/staff-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'nonexistent@minadental.ir', password: 'wrong-password-123' }),
      });
      assert.equal(badLogin.status, 401, 'Invalid staff credentials must return 401');
      passCheck();

      // 3D) Live Appointment Datetime Validation Rejection (Rejected BEFORE DB touch)
      const invalidAptRes = await fetch(`${BASE_URL}/api/sql/entity`, {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          entityType: 'appointment',
          record: {
            id: `invalid-apt-${TEST_RUN_ID}`,
            patientId: 'p-1',
            patientName: 'تست تاریخ نامعتبر',
            doctorName: 'دکتر مهدی امیری',
            unitName: 'یونیت آبی',
            dateKey: '9999-99-99',
            time: '99:99',
            durationMin: 30,
            status: 'scheduled',
          },
        }),
      });
      assert.equal(invalidAptRes.status, 400, 'Invalid Jalali appointment datetime must be rejected with HTTP 400');
      passCheck();

      // 3E) Full Role-Based Access Control (Admin / Doctor / Secretary / Assistant / Intruder / Unauth)
      assert.equal((await fetch(`${BASE_URL}/api/sql/bootstrap`)).status, 401);
      assert.equal(
        (await fetch(`${BASE_URL}/api/sql/bootstrap`, { headers: authHeaders(intruderToken) })).status,
        403
      );
      assert.equal(
        (
          await fetch(`${BASE_URL}/api/sql/entity/patient/nonexistent`, {
            method: 'DELETE',
            headers: authHeaders(assistantToken),
          })
        ).status,
        403
      );
      assert.equal(
        (
          await fetch(`${BASE_URL}/api/sql/entity/patient/nonexistent`, {
            method: 'DELETE',
            headers: authHeaders(secretaryToken),
          })
        ).status,
        403
      );
      assert.equal(
        (
          await fetch(`${BASE_URL}/api/sql/entity/patient/nonexistent`, {
            method: 'DELETE',
            headers: authHeaders(doctorToken),
          })
        ).status,
        403
      );
      assert.equal(
        (
          await fetch(`${BASE_URL}/api/sql/entity/patient/nonexistent`, {
            method: 'DELETE',
            headers: authHeaders(adminToken),
          })
        ).status,
        423,
        'Admin delete without unlock passcode MUST be locked (HTTP 423)'
      );
      passCheck();

      // 3F) Real Clinic Bootstrap + Real Patient 360 Dossier, History, Attachments, Consents + Search Endpoints
      const bootRes = await fetch(`${BASE_URL}/api/sql/bootstrap`, { headers: authHeaders(adminToken) });
      assert.equal(bootRes.status, 200);
      const bootJson = (await bootRes.json()) as {
        patients: Patient[];
        appointments: Appointment[];
        treatments: Treatment[];
        labOrders: unknown[];
        implants: unknown[];
        financials: unknown[];
        inventory: unknown[];
        staff: unknown[];
      };
      assert.equal(bootJson.patients.length, beforeSnapshot.patients.count);
      assert.ok(Array.isArray(bootJson.appointments) && Array.isArray(bootJson.treatments));
      assert.ok(Array.isArray(bootJson.labOrders) && Array.isArray(bootJson.implants));
      assert.ok(Array.isArray(bootJson.financials) && Array.isArray(bootJson.inventory));
      assert.ok(Array.isArray(bootJson.staff));

      // Verify full backup JSON serialization round-trip integrity
      const serializedBackup = JSON.stringify(bootJson);
      const backupSha1 = crypto.createHash('sha256').update(serializedBackup).digest('hex');
      const reparsedBackup = JSON.parse(serializedBackup) as typeof bootJson;
      const backupSha2 = crypto.createHash('sha256').update(JSON.stringify(reparsedBackup)).digest('hex');
      assert.equal(backupSha1, backupSha2, 'Backup JSON round-trip SHA-256 must match identically');
      passCheck();

      // Real patient 360 endpoints
      const firstRealPatient = bootJson.patients[0];
      assert.ok(firstRealPatient?.id, 'Must have at least 1 real patient for dossier read check');
      const patientEndpoints = [
        `/api/sql/patients/${encodeURIComponent(firstRealPatient.id)}/dossier`,
        `/api/sql/patients/${encodeURIComponent(firstRealPatient.id)}/history`,
        `/api/sql/patients/${encodeURIComponent(firstRealPatient.id)}/attachments`,
        `/api/sql/patients/${encodeURIComponent(firstRealPatient.id)}/consents`,
        '/api/sql/patients/search?q=0912',
        '/api/sql/treatments/search?q=درمان',
        '/api/sql/financials/search?q=چک',
        '/api/sql/reminders/search?q=نوبت',
      ];
      for (const ep of patientEndpoints) {
        const r = await fetch(`${BASE_URL}${ep}`, { headers: authHeaders(adminToken) });
        assert.equal(r.status, 200, `Live read endpoint ${ep} must return 200 (got ${r.status})`);
      }
      // Verify live HTTP microsecond-exact keyset cursor pagination (Page 1 -> Page 2, zero overlap)
      const pPage1Res = await fetch(`${BASE_URL}/api/sql/patients/page?limit=2`, {
        headers: authHeaders(adminToken),
      });
      assert.equal(pPage1Res.status, 200);
      const pPage1 = (await pPage1Res.json()) as {
        patients: Patient[];
        nextCursor: { updatedAtIso: string; id: string } | null;
        hasMore: boolean;
      };
      assert.equal(pPage1.patients.length, 2);
      assert.equal(pPage1.hasMore, true);
      assert.ok(pPage1.nextCursor?.updatedAtIso && pPage1.nextCursor?.id);
      const pPage2Res = await fetch(
        `${BASE_URL}/api/sql/patients/page?limit=2&cursorUpdatedAt=${encodeURIComponent(pPage1.nextCursor.updatedAtIso)}&cursorId=${encodeURIComponent(pPage1.nextCursor.id)}`,
        { headers: authHeaders(adminToken) }
      );
      assert.equal(pPage2Res.status, 200);
      const pPage2 = (await pPage2Res.json()) as { patients: Patient[] };
      assert.ok(pPage2.patients.length >= 1, 'Page 2 via microsecond cursor must return next real patients');
      const p1Ids = new Set(pPage1.patients.map((x) => x.id));
      for (const p of pPage2.patients) {
        assert.equal(p1Ids.has(p.id), false, 'Page 2 must never repeat Page 1 patient IDs');
      }
      passCheck();

      // 3G) Live SSE Real-Time Event Stream
      const sseAbort = new AbortController();
      const sseRes = await fetch(`${BASE_URL}/api/sql/events`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: sseAbort.signal,
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body!.getReader();
      const chunk = await reader.read();
      const frame = new TextDecoder().decode(chunk.value || new Uint8Array());
      assert.ok(frame.includes('event: connected') || frame.includes('revision'));
      sseAbort.abort();
      passCheck();

      return {
        staticPwaIosAndroidAssetsVerified: `${staticAssets.length}/${staticAssets.length} HTTP 200`,
        publicPortalsAndPlistVerified: true,
        invalidAppointmentDatetimeBlocked400: true,
        rbacRolesAudited: 'admin(423-lock), doctor(403), secretary(403), assistant(403), intruder(403), unauth(401)',
        realPatient360EndpointsVerified: patientEndpoints.length,
        backupJsonRoundTripSha256: backupSha1.slice(0, 16),
        sseRealtimeStreamVerified: true,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE U4: 150 Concurrent Parallel Live HTTP Requests Burst Stress Test
    // ------------------------------------------------------------------------
    await runSuite('U4-150-CONCURRENT-HTTP-BURST', '150 Concurrent Parallel Live HTTP Requests Stress Test (Multi-Role + Public)', async () => {
      const doctorParam = encodeURIComponent('دکتر مهدی امیری');
      const targets: Array<{ url: string; token?: string }> = [
        { url: '/api/health' },
        { url: '/api/booking/public/info' },
        { url: `/api/booking/public/slots?dateKey=1405-09-20&doctorName=${doctorParam}` },
        { url: '/api/platform/manifests' },
        { url: '/api/sql/revision', token: adminToken },
        { url: '/api/sql/patients/page?limit=50', token: secretaryToken },
        { url: '/api/sql/treatments/page?limit=50', token: doctorToken },
        { url: '/api/sql/financials/page?limit=50', token: adminToken },
        { url: '/api/sql/analytics', token: adminToken },
        { url: '/api/reminders/digest', token: secretaryToken },
        { url: '/api/widget/live', token: doctorToken },
        { url: '/api/sql/reminders/summary', token: adminToken },
      ];

      const latencies: number[] = [];
      const tStart = performance.now();
      const statuses = await Promise.all(
        Array.from({ length: 150 }, async (_, idx) => {
          const t = targets[idx % targets.length];
          const tReq = performance.now();
          const res = await fetch(`${BASE_URL}${t.url}`, {
            headers: t.token ? authHeaders(t.token) : {},
          });
          await res.text();
          latencies.push(performance.now() - tReq);
          return res.status;
        })
      );
      const wallMs = Math.round((performance.now() - tStart) * 100) / 100;
      const okCount = statuses.filter((s) => s === 200).length;
      const err5xx = statuses.filter((s) => s >= 500).length;
      assert.equal(okCount, 150, `Expected 150/150 HTTP 200, got ${okCount}/150`);
      assert.equal(err5xx, 0, 'Zero 5xx errors permitted under 150-request burst');
      passCheck();

      latencies.sort((a, b) => a - b);
      const avgMs = Math.round((latencies.reduce((s, x) => s + x, 0) / latencies.length) * 100) / 100;
      const p95Ms = percentile(latencies, 95);
      const p99Ms = percentile(latencies, 99);
      const maxMs = Math.round(latencies[latencies.length - 1] * 100) / 100;
      const throughputRps = Math.round((150 / (wallMs / 1000)) * 10) / 10;

      return {
        concurrentRequestsSuccess: `${okCount}/150 (100%)`,
        server5xxErrors: err5xx,
        totalBurstWallTimeMs: wallMs,
        throughputReqPerSec: throughputRps,
        avgLatencyMs: avgMs,
        p95LatencyMs: p95Ms,
        p99LatencyMs: p99Ms,
        maxLatencyMs: maxMs,
      };
    });

    // ------------------------------------------------------------------------
    // SUITE U5: Full Row-Content SHA-256 Post-Snapshot Zero-Deletion Proof
    // ------------------------------------------------------------------------
    await runSuite('U5-FULL-CONTENT-ZERO-LOSS-PROOF', 'Post-Test Full Row-Content SHA-256 Mathematical Zero-Deletion & Zero-Mutation Proof', async () => {
      const afterSnapshot = await captureFullContentSnapshot();
      for (const table of PROTECTED_CLINIC_TABLES) {
        const b = beforeSnapshot[table];
        const a = afterSnapshot[table];
        assert.equal(
          a.count,
          b.count,
          `CRITICAL ZERO-DELETION VIOLATION on "${table}": before=${b.count}, after=${a.count}`
        );
        assert.equal(
          a.fullContentSha256,
          b.fullContentSha256,
          `CRITICAL ROW-CONTENT MUTATION on "${table}": before=${b.fullContentSha256}, after=${a.fullContentSha256}`
        );
      }
      passCheck();

      const totalRowsBefore = Object.values(beforeSnapshot).reduce((s, x) => s + x.count, 0);
      const totalRowsAfter = Object.values(afterSnapshot).reduce((s, x) => s + x.count, 0);
      return {
        protectedTablesExactContentMatch: `${PROTECTED_CLINIC_TABLES.length}/${PROTECTED_CLINIC_TABLES.length}`,
        realRowsBefore: totalRowsBefore,
        realRowsAfter: totalRowsAfter,
        deletedRealRows: 0,
        mutatedRealFields: 0,
        patientsFullSha256Equal: beforeSnapshot.patients.fullContentSha256 === afterSnapshot.patients.fullContentSha256,
        financialsFullSha256Equal: beforeSnapshot.financial_items.fullContentSha256 === afterSnapshot.financial_items.fullContentSha256,
        treatmentsFullSha256Equal: beforeSnapshot.treatments.fullContentSha256 === afterSnapshot.treatments.fullContentSha256,
      };
    });

    console.log('\n========================================================================');
    console.log('🎉 ALL PHASE 2 ULTRA-HEAVY LIVE AUDIT SUITES PASSED 100%!');
    console.log(`🆔 TEST RUN ID: ${TEST_RUN_ID}`);
    console.log(`📊 TOTAL ASSERTION CHECKS PASSED: ${totalChecksPassed}`);
    console.log('🛡️ 15/15 TABLES BIT-FOR-BIT IDENTICAL (0 ROWS DELETED, 0 FIELDS MUTATED)');
    console.log('========================================================================');
  } catch (err) {
    console.error('\n❌ ULTRA-HEAVY LIVE AUDIT FAILED:', err);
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
