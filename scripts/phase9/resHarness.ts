import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import express from 'express';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import {
  ensureLocalPostgresRunning,
  PG_HOST,
  PG_PORT,
  PG_USER,
  recreateDatabase,
  runPsqlSql,
  writeArtifact,
} from '../phase3/pgLocalHelper.ts';
import { APP_SCHEMA_SQL } from '../phase4/apiTestHarness.ts';
import {
  DEFAULT_LABS,
  DEFAULT_REMINDER_PREFS,
  DEFAULT_SERVICES,
} from '../../src/data/defaultClinicData.ts';
import { getTodayJalaliKey } from '../../src/utils/jalali.ts';

export const ADMIN_EMAIL = 'mehdi.amiri19851364@gmail.com';
export const DOCTOR_EMAIL = 'dr.karimi.dental@gmail.com';
export const SECRETARY_EMAIL = 'reception.minadental@gmail.com';

export const STAFF_PASSWORDS = {
  admin: 'Admin#Phase9!2026',
  doctor: 'Doctor#Phase9!2026',
  secretary: 'Secretary#Phase9!2026',
} as const;

export const PHASE9_STAFF_SECRET = 'phase9-deterministic-hmac-secret-key-2026';

export async function mintPhase9StaffToken(params: {
  staffId: string;
  email: string;
  name: string;
  role: string;
}): Promise<string> {
  process.env.STAFF_SESSION_SECRET = PHASE9_STAFF_SECRET;
  const { signStaffSessionToken } = await import('../../src/lib/staffSession.ts');
  return signStaffSessionToken(params).token;
}

export function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

export function findChromiumExecutablePath(): string | undefined {
  const envPath = process.env.CHROME_PATH || process.env.CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const roots = ['/ms-playwright', `${os.homedir()}/.cache/ms-playwright`];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs.readdirSync(root).sort().reverse();
    for (const dir of dirs) {
      if (dir.startsWith('chromium_headless_shell-')) {
        const candidate = path.join(root, dir, 'chrome-headless-shell-linux64/chrome-headless-shell');
        if (fs.existsSync(candidate)) return candidate;
      }
      if (dir.startsWith('chromium-')) {
        const candidate = path.join(root, dir, 'chrome-linux/chrome');
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  for (const sys of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(sys)) return sys;
  }
  return undefined;
}

export async function seedBaselineClinicDatabase(dbName: string): Promise<string> {
  ensureLocalPostgresRunning();
  recreateDatabase(dbName);
  runPsqlSql(dbName, APP_SCHEMA_SQL);

  const todayKey = getTodayJalaliKey();
  const adminPerms = JSON.stringify([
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
    'delete_records',
  ]);
  const doctorPerms = JSON.stringify([
    'patients_write',
    'appointments_write',
    'treatments_write',
    'lab_manage',
    'implant_manage',
  ]);
  const secretaryPerms = JSON.stringify([
    'patients_write',
    'appointments_write',
    'finance_view',
    'finance_manage',
  ]);

  runPsqlSql(
    dbName,
    `
    INSERT INTO clinics (clinic_id, clinic_name, owner_email, services_json, labs_json, reminder_prefs_json, next_file_number)
    VALUES (
      'minadental_main',
      'کلینیک تخصصی دندانپزشکی مینادنتال',
      ${sqlLiteral(ADMIN_EMAIL)},
      ${sqlLiteral(JSON.stringify(DEFAULT_SERVICES))},
      ${sqlLiteral(JSON.stringify(DEFAULT_LABS))},
      ${sqlLiteral(JSON.stringify(DEFAULT_REMINDER_PREFS))},
      1050
    );

    INSERT INTO staff_members (id, clinic_id, name, email, phone, role, share_model, share_percent, fixed_surgery_fee, permissions_json, active)
    VALUES
      ('st-admin', 'minadental_main', 'دکتر مهدی امیری', ${sqlLiteral(ADMIN_EMAIL)}, '09121112233', 'admin', 'owner_full', 100, 0, ${sqlLiteral(adminPerms)}, TRUE),
      ('st-doc-1', 'minadental_main', 'دکتر سارا کریمی', ${sqlLiteral(DOCTOR_EMAIL)}, '09124445566', 'doctor', 'net_half', 50, 2500000, ${sqlLiteral(doctorPerms)}, TRUE),
      ('st-sec-1', 'minadental_main', 'خانم زهرا رضایی (منشی)', ${sqlLiteral(SECRETARY_EMAIL)}, '09357778899', 'secretary', 'fixed', 0, 0, ${sqlLiteral(secretaryPerms)}, TRUE);

    INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid)
    VALUES
      ('pat-1', 'minadental_main', '1001', 'زهرا حسینی', '09123456789', '0084567891', '1368', 'ندارد', 'بیمار پایه تاب‌آوری ۱', 'seed'),
      ('pat-2', 'minadental_main', '1002', 'امیررضا محمدی', '09129876543', '0013520841', '1364', 'حساسیت پنی‌سیلین', 'بیمار پایه تاب‌آوری ۲', 'seed');

    INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, tooth_palmer, status, reminder_days_before, notes)
    VALUES
      ('apt-1', 'minadental_main', 'pat-1', 'زهرا حسینی', '09123456789', 'دکتر سارا کریمی', 'یونیت آبی', ${sqlLiteral(todayKey)}, '10:30', 45, 'معاینه و ترمیم', 'UR4', 'scheduled', 1, 'نوبت پایه');

    INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity, unit, expiry_key, supplier)
    VALUES
      ('inv-1', 'minadental_main', 'کامپوزیت نانوهیبرید A2', 'ترمیم', 14, 5, 'سرنگ', '1406/12/29', 'تجهیزات دنتال پارس');
    `
  );
  return todayKey;
}

export async function bootPhase9Stack(testSlug: string) {
  const safeSlug = testSlug.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const dbName = `phase9_${safeSlug}_${Date.now().toString(36)}`;
  const todayKey = await seedBaselineClinicDatabase(dbName);

  process.env.SQL_HOST = PG_HOST;
  process.env.SQL_PORT = String(PG_PORT);
  process.env.SQL_USER = PG_USER;
  process.env.SQL_PASSWORD = '';
  process.env.SQL_DB_NAME = dbName;
  process.env.MINADENTAL_NO_AUTO_START = '1';
  process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX = '1';
  process.env.STAFF_SESSION_SECRET = PHASE9_STAFF_SECRET;
  process.env.SMS_WEBHOOK_SECRET = 'phase9-deterministic-sms-webhook-secret';
  process.env.NODE_ENV = 'production';

  const { createClinicApiApp } = await import('../../server.ts');
  const { assertClinicStaffAccess, setStaffPasswordSql } = await import('../../src/db/clinicRepo.ts');
  const { pool } = await import('../../src/db/index.ts');

  const adminCtx = await assertClinicStaffAccess(ADMIN_EMAIL);
  await setStaffPasswordSql({
    staffId: 'st-admin',
    newPassword: STAFF_PASSWORDS.admin,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });
  await setStaffPasswordSql({
    staffId: 'st-doc-1',
    newPassword: STAFF_PASSWORDS.doctor,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });
  await setStaffPasswordSql({
    staffId: 'st-sec-1',
    newPassword: STAFF_PASSWORDS.secretary,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });

  const apiApp = await createClinicApiApp();
  const outerApp = express();
  const distPath = path.resolve(process.cwd(), 'dist');
  if (!fs.existsSync(path.join(distPath, 'index.html'))) {
    throw new Error('dist/index.html missing — run npm run build before Phase 9 tests.');
  }

  outerApp.use((req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return express.static(distPath, {
      setHeaders(staticRes, filePath) {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
          staticRes.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })(req, res, next);
  });
  outerApp.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return apiApp(req, res, next);
    }
    return res.sendFile(path.join(distPath, 'index.html'));
  });

  const server = http.createServer(outerApp);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind Phase 9 Express server');
  }
  const port = addr.port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const tokens = {
    admin: await mintPhase9StaffToken({
      staffId: 'st-admin',
      email: ADMIN_EMAIL,
      name: 'دکتر مهدی امیری',
      role: 'admin',
    }),
    doctor: await mintPhase9StaffToken({
      staffId: 'st-doc-1',
      email: DOCTOR_EMAIL,
      name: 'دکتر سارا کریمی',
      role: 'doctor',
    }),
    secretary: await mintPhase9StaffToken({
      staffId: 'st-sec-1',
      email: SECRETARY_EMAIL,
      name: 'خانم زهرا رضایی (منشی)',
      role: 'secretary',
    }),
  };

  async function teardown() {
    server.closeIdleConnections?.();
    server.closeAllConnections?.();
    await Promise.race([
      new Promise<void>((resolve) => server.close(() => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
    await Promise.race([
      pool.end().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
  }

  return {
    dbName,
    port,
    baseUrl,
    todayKey,
    tokens,
    teardown,
  };
}

export async function spawnRealServerProcess(opts: {
  dbName: string;
  port?: number;
  pgPort?: number;
  secret?: string;
}): Promise<{
  port: number;
  baseUrl: string;
  pid: number;
  stopGracefully: () => Promise<void>;
  killAbruptly: () => Promise<void>;
}> {
  const targetPort = opts.port ?? 0;
  const child: ChildProcess = spawn('npx', ['tsx', 'scripts/phase9/standaloneServerBoot.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(targetPort),
      SQL_HOST: PG_HOST,
      SQL_PORT: String(opts.pgPort ?? PG_PORT),
      SQL_USER: PG_USER,
      SQL_PASSWORD: '',
      SQL_DB_NAME: opts.dbName,
      MINADENTAL_NO_AUTO_START: '1',
      MINADENTAL_ALLOW_LOOPBACK_SANDBOX: '1',
      STAFF_SESSION_SECRET: opts.secret ?? PHASE9_STAFF_SECRET,
      SMS_WEBHOOK_SECRET: 'phase9-deterministic-sms-webhook-secret',
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let stderrBuf = '';
  const boundPort = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Server child startup timeout. stdout=${stdoutBuf} stderr=${stderrBuf}`));
    }, 20000);

    child.stdout?.on('data', (chunk) => {
      const s = chunk.toString('utf8');
      stdoutBuf += s;
      const m = s.match(/PHASE9_SERVER_READY port=(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    child.stderr?.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server child exited early (${code}). stderr=${stderrBuf}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${boundPort}`;
  // Verify health endpoint responds 200
  const healthRes = await fetch(`${baseUrl}/api/health`);
  if (!healthRes.ok) {
    throw new Error(`Child server health failed: ${healthRes.status}`);
  }

  async function stopGracefully() {
    if (child.killed || child.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(() => {
        if (child.exitCode === null) child.kill('SIGKILL');
      }, 2500);
    });
  }

  async function killAbruptly() {
    if (child.killed || child.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      child.kill('SIGKILL');
    });
  }

  return {
    port: boundPort,
    baseUrl,
    pid: child.pid ?? 0,
    stopGracefully,
    killAbruptly,
  };
}

export function captureDbSnapshot(dbName: string, label: string, extraSql = '', pgPort = PG_PORT): string {
  const query = `
    SELECT current_database() AS db, inet_server_port() AS port;
    SELECT
      (SELECT count(*)::int FROM patients) AS patients,
      (SELECT count(*)::int FROM appointments) AS appointments,
      (SELECT count(*)::int FROM treatments) AS treatments,
      (SELECT count(*)::int FROM financial_items) AS financials,
      (SELECT count(*)::int FROM ledger_entries) AS ledger_entries,
      (SELECT count(*)::int FROM idempotency_keys) AS idempotency_keys,
      (SELECT count(*)::int FROM audit_logs) AS audit_logs;
    SELECT
      COALESCE(SUM(amount), 0)::bigint AS financial_sum,
      COALESCE((SELECT SUM(debit_rial) FROM ledger_entries), 0)::bigint AS ledger_debit_sum,
      COALESCE((SELECT SUM(credit_rial) FROM ledger_entries), 0)::bigint AS ledger_credit_sum
    FROM financial_items;
    ${extraSql}
  `;
  const envArgs = ['-h', PG_HOST, '-p', String(pgPort), '-U', PG_USER, '-d', dbName, '-v', 'ON_ERROR_STOP=1', '-X'];
  const out = pgPort === PG_PORT
    ? runPsqlSql(dbName, query).stdout
    : (() => {
        const { spawnSync } = require('node:child_process') as typeof import('node:child_process');
        const res = spawnSync('/usr/lib/postgresql/15/bin/psql', envArgs, {
          encoding: 'utf8',
          input: query,
          env: { ...process.env, PGCLIENTENCODING: 'UTF8', TZ: 'Asia/Tehran' },
        });
        if ((res.status ?? 1) !== 0) {
          throw new Error(`psql port=${pgPort} snapshot failed: ${res.stderr || res.stdout}`);
        }
        return res.stdout || '';
      })();

  const digest = crypto.createHash('sha256').update(out).digest('hex').slice(0, 16);
  return [`=== DB SNAPSHOT [${label}] (sha256_prefix=${digest}) ===`, out.trim(), ''].join('\n');
}

export class FaultRecorder {
  private readonly testId: string;
  private readonly lines: string[] = [];

  constructor(testId: string, header: string) {
    this.testId = testId;
    this.lines.push(`# ${testId} — ${header}`);
    this.lines.push(`# TZ=${process.env.TZ || 'Asia/Tehran'} TEST_SEED=${process.env.TEST_SEED || '20261214'}`);
    this.lines.push(`# STARTED_UTC=${new Date().toISOString()}`);
    this.lines.push('');
  }

  record(stage: 'INJECT' | 'OBSERVE' | 'RECOVER' | 'VERIFY', message: string): void {
    const line = `[${new Date().toISOString()}] [${stage}] ${message}`;
    this.lines.push(line);
  }

  flush(beforeSnap: string, afterSnap: string): void {
    this.lines.push('');
    this.lines.push(`# COMPLETED_UTC=${new Date().toISOString()} RESULT=PASS_CANDIDATE`);
    writeArtifact('fault_injection.log', `${this.lines.join('\n')}\n`);
    writeArtifact('db_before_after.txt', `${beforeSnap}\n${afterSnap}\n`);
  }
}

export async function launchChromiumEphemeral(opts?: {
  viewport?: { width: number; height: number };
}): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  const exe = findChromiumExecutablePath();
  const browser = await chromium.launch({
    headless: true,
    ...(exe ? { executablePath: exe } : {}),
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--js-flags=--max-old-space-size=256',
      '--disable-extensions',
      '--disable-background-networking',
    ],
  });
  const context = await browser.newContext({
    viewport: opts?.viewport ?? { width: 1280, height: 840 },
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
  });
  const page = await context.newPage();
  return { browser, context, page };
}

export async function launchChromiumPersistent(userDataDir: string): Promise<{
  context: BrowserContext;
  page: Page;
}> {
  const exe = findChromiumExecutablePath();
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    ...(exe ? { executablePath: exe } : {}),
    viewport: { width: 1280, height: 840 },
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--js-flags=--max-old-space-size=256',
      '--disable-extensions',
      '--disable-background-networking',
    ],
  });
  const page = context.pages()[0] || (await context.newPage());
  return { context, page };
}

export async function dismissInstallModalIfPresent(page: Page): Promise<void> {
  const dismissBtn = page.getByRole('button', { name: /ورود به برنامه|فعلاً نه/i }).first();
  for (let i = 0; i < 3; i += 1) {
    try {
      await dismissBtn.waitFor({ state: 'visible', timeout: i === 0 ? 2500 : 800 });
      await dismissBtn.click();
      await page.waitForTimeout(200);
    } catch {
      break;
    }
  }
}

export async function loginUiAsStaff(
  page: Page,
  baseUrl: string,
  email: string,
  password: string,
  query = '?module=patients'
): Promise<void> {
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
  await dismissInstallModalIfPresent(page);
  await page.getByRole('button', { name: 'حساب کاربری' }).click();
  const loginInput = page.getByPlaceholder('جیمیل یا شماره موبایل پرسنل...');
  const logoutBtn = page.getByRole('button', { name: 'خروج' });
  await Promise.race([
    loginInput.waitFor({ state: 'visible', timeout: 6000 }).catch(() => null),
    logoutBtn.waitFor({ state: 'visible', timeout: 6000 }).catch(() => null),
  ]);
  if (await loginInput.isVisible().catch(() => false)) {
    await loginInput.fill(email);
    await page.getByPlaceholder('رمز عبور تعیین‌شده توسط مدیر...').fill(password);
    await page.getByRole('button', { name: 'ورود پرسنلی به مطب' }).click();
    await page.getByRole('dialog', { name: 'حساب کاربری و همگام‌سازی' }).waitFor({ state: 'hidden', timeout: 12000 });
    await page.waitForTimeout(600);
  } else {
    const closeBtn = page.getByRole('button', { name: 'بستن پنجره حساب کاربری' });
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
    }
  }
  if (query) {
    await page.goto(`${baseUrl}/${query}`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await dismissInstallModalIfPresent(page);
    await page.waitForTimeout(450);
  }
}

export async function confirmTwoStepModalIfPresent(page: Page): Promise<boolean> {
  const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
  try {
    await step1.waitFor({ state: 'visible', timeout: 3500 });
    await step1.click();
    const step2 = page.locator('button:has-text("مرحله ۲:")');
    await step2.waitFor({ state: 'visible', timeout: 5000 });
    await step2.click();
    await step2.waitFor({ state: 'hidden', timeout: 8000 });
    return true;
  } catch {
    return false;
  }
}
