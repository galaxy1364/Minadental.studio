import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright';
import {
  ensureLocalPostgresRunning,
  PG_HOST,
  PG_PORT,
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
  admin: 'Admin#Phase5!2026',
  doctor: 'Doctor#Phase5!2026',
  secretary: 'Secretary#Phase5!2026',
} as const;

export interface Phase5Session {
  dbName: string;
  baseUrl: string;
  todayKey: string;
  videoDir: string;
  consoleErrors: string[];
  pageErrors: string[];
  http500Errors: string[];
  queryDb: (sqlText: string) => string;
  createRecordedSession: (opts?: {
    engine?: 'chromium' | 'webkit';
    existingBrowser?: Browser;
    viewport?: { width: number; height: number };
    isMobile?: boolean;
    hasTouch?: boolean;
    recordVideo?: boolean;
    saveTrace?: boolean;
  }) => Promise<{
    browser: Browser;
    context: BrowserContext;
    page: Page;
  }>;
  finalizeAndTeardown: (opts: {
    contexts: Array<{ browser: Browser; context: BrowserContext }>;
    primaryTraceContext?: BrowserContext;
    primaryVideoPage?: Page;
    redProofLines: string[];
    report: Record<string, unknown>;
    extraDbSql?: string;
  }) => Promise<void>;
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

export async function bootPhase5E2E(testSlug: string): Promise<Phase5Session> {
  ensureLocalPostgresRunning();
  const safeSlug = testSlug.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const dbName = `phase5_${safeSlug}_${Date.now().toString(36)}`;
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

  const reminderPrefsWithBanks = {
    ...DEFAULT_REMINDER_PREFS,
    bankAccounts: [
      {
        id: 'bank-1',
        label: 'پوز اصلی پذیرش (ملت)',
        bankName: 'بانک ملت',
        terminalId: 'POS-101',
        posBridgeHost: '127.0.0.1:9090',
        active: true,
      },
    ],
  };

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
      ${sqlLiteral(JSON.stringify(reminderPrefsWithBanks))},
      1050
    );

    INSERT INTO staff_members (id, clinic_id, name, email, phone, role, share_model, share_percent, fixed_surgery_fee, permissions_json, active)
    VALUES
      ('st-admin', 'minadental_main', 'دکتر مهدی امیری', ${sqlLiteral(ADMIN_EMAIL)}, '09121112233', 'admin', 'owner_full', 100, 0, ${sqlLiteral(adminPerms)}, TRUE),
      ('st-doc-1', 'minadental_main', 'دکتر سارا کریمی', ${sqlLiteral(DOCTOR_EMAIL)}, '09124445566', 'doctor', 'net_half', 50, 2500000, ${sqlLiteral(doctorPerms)}, TRUE),
      ('st-sec-1', 'minadental_main', 'خانم زهرا رضایی (منشی)', ${sqlLiteral(SECRETARY_EMAIL)}, '09357778899', 'secretary', 'fixed', 0, 0, ${sqlLiteral(secretaryPerms)}, TRUE);

    INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid)
    VALUES
      ('pat-1', 'minadental_main', '1001', 'زهرا حسینی', '09123456789', '0084567891', '1368', 'ندارد', 'بیمار پایه راستی‌آزمایی', 'seed'),
      ('pat-2', 'minadental_main', '1002', 'امیررضا محمدی', '09129876543', '0013520841', '1364', 'حساسیت به پنی‌سیلین', 'بیمار پایه ۲', 'seed');

    INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, tooth_palmer, status, reminder_days_before, notes)
    VALUES
      ('apt-1', 'minadental_main', 'pat-1', 'زهرا حسینی', '09123456789', 'دکتر سارا کریمی', 'یونیت آبی', ${sqlLiteral(todayKey)}, '10:30', 45, 'معاینه و ترمیم اولیه', 'UR4', 'scheduled', 1, 'نوبت اولیه تست');

    INSERT INTO inventory_items (id, clinic_id, name, category, quantity, min_quantity, unit, expiry_key, supplier)
    VALUES
      ('inv-1', 'minadental_main', 'کامپوزیت نانوهیبرید A2', 'ترمیم', 14, 5, 'سرنگ', '1406/12/29', 'تجهیزات دنتال پارس');
    `
  );

  // Bind Express & Drizzle pg.Pool strictly to local PostgreSQL 15.20
  process.env.SQL_HOST = PG_HOST;
  process.env.SQL_PORT = String(PG_PORT);
  process.env.SQL_USER = 'postgres';
  process.env.SQL_PASSWORD = '';
  process.env.SQL_DB_NAME = dbName;
  process.env.MINADENTAL_NO_AUTO_START = '1';
  process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX = '1';
  process.env.STAFF_SESSION_SECRET = 'phase5-deterministic-hmac-secret-key-2026';
  process.env.SMS_WEBHOOK_SECRET = 'phase5-deterministic-sms-webhook-secret';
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
    throw new Error('dist/index.html missing — run npm run build before Phase 5 E2E tests.');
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
    throw new Error('Failed to bind local Phase 5 server.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), `p5-video-${safeSlug}-`));

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const http500Errors: string[] = [];

  async function createRecordedSession(opts?: {
    engine?: 'chromium' | 'webkit';
    existingBrowser?: Browser;
    viewport?: { width: number; height: number };
    isMobile?: boolean;
    hasTouch?: boolean;
    recordVideo?: boolean;
    saveTrace?: boolean;
  }): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
    const engine = opts?.engine ?? 'chromium';
    const preinstalledChromium =
      '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
    const chromiumExecutable = fs.existsSync(preinstalledChromium) ? preinstalledChromium : undefined;
    const browser =
      opts?.existingBrowser ??
      (engine === 'webkit'
        ? await webkit.launch({
            headless: true,
            env: {
              ...process.env,
              LIBGL_ALWAYS_SOFTWARE: '1',
              GALLIUM_DRIVER: 'llvmpipe',
              WEBKIT_DISABLE_DMABUF_RENDERER: '1',
              WEBKIT_DISABLE_COMPOSITING_MODE: '1',
            },
          })
        : await chromium.launch({
            headless: true,
            ...(chromiumExecutable ? { executablePath: chromiumExecutable } : {}),
            args: [
              '--no-sandbox',
              '--disable-dev-shm-usage',
              '--disable-gpu',
              '--js-flags=--max-old-space-size=256',
              '--disable-extensions',
              '--disable-background-networking',
              '--renderer-process-limit=2',
            ],
          }));

    const viewport = opts?.viewport ?? { width: 1280, height: 840 };
    const shouldRecordVideo = opts?.recordVideo !== false;
    const videoSize =
      viewport.width > 480
        ? { width: 480, height: Math.round((viewport.height * 480) / viewport.width) }
        : viewport;
    const context = await browser.newContext({
      viewport,
      locale: 'fa-IR',
      timezoneId: 'Asia/Tehran',
      isMobile: opts?.isMobile ?? false,
      hasTouch: opts?.hasTouch ?? false,
      ...(shouldRecordVideo
        ? {
            recordVideo: {
              dir: videoDir,
              size: videoSize,
            },
          }
        : {}),
    });

    if (opts?.saveTrace !== false) {
      await context.tracing.start({ screenshots: false, snapshots: false, sources: false });
    }

    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('ERR_INTERNET_DISCONNECTED') && !text.includes('Failed to fetch')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        http500Errors.push(`${res.status()} ${res.url()}`);
      }
    });

    return { browser, context, page };
  }

  function queryDb(sqlText: string): string {
    return runPsqlSql(dbName, sqlText).stdout;
  }

  async function finalizeAndTeardown(opts: {
    contexts: Array<{ browser: Browser; context: BrowserContext }>;
    primaryTraceContext?: BrowserContext;
    primaryVideoPage?: Page;
    redProofLines: string[];
    report: Record<string, unknown>;
    extraDbSql?: string;
  }): Promise<void> {
    const traceOutPath = path.resolve(process.cwd(), 'trace.zip');
    const traceCtx = opts.primaryTraceContext ?? opts.contexts[0]?.context;
    if (traceCtx) {
      await traceCtx.tracing.stop({ path: traceOutPath }).catch(() => {});
    }

    const videoObj = opts.primaryVideoPage?.video();

    const uniqueBrowsers = new Set<Browser>();
    for (const item of opts.contexts) {
      uniqueBrowsers.add(item.browser);
      await item.context.close().catch(() => {});
    }
    for (const b of uniqueBrowsers) {
      await b.close().catch(() => {});
    }

    if (videoObj) {
      const recordedPath = await videoObj.path();
      if (fs.existsSync(recordedPath)) {
        fs.copyFileSync(recordedPath, path.resolve(process.cwd(), 'video.webm'));
      }
    } else {
      const files = fs.readdirSync(videoDir).filter((f) => f.endsWith('.webm'));
      if (files.length > 0) {
        fs.copyFileSync(path.join(videoDir, files[0]), path.resolve(process.cwd(), 'video.webm'));
      }
    }
    fs.rmSync(videoDir, { recursive: true, force: true });

    const dbOut = runPsqlSql(
      dbName,
      `
      SELECT current_database() AS db, inet_server_addr() AS pg_host, inet_server_port() AS pg_port, version() AS pg_version;
      SELECT table_name, (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM public.%I', table_name), false, true, '')))[1]::text::int AS row_count
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name;
      ${opts.extraDbSql || ''}
      `
    );
    writeArtifact('db_after.txt', dbOut.stdout);
    writeArtifact('red_proof.log', `${opts.redProofLines.join('\n')}\n`);
    writeArtifact(
      'e2e_report.json',
      JSON.stringify(
        {
          ...opts.report,
          skipped: 0,
          retries: 0,
          consoleErrorsCount: consoleErrors.length,
          pageErrorsCount: pageErrors.length,
          http500ErrorsCount: http500Errors.length,
          consoleErrors,
          pageErrors,
          http500Errors,
        },
        null,
        2
      )
    );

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
    baseUrl,
    todayKey,
    videoDir,
    consoleErrors,
    pageErrors,
    http500Errors,
    queryDb,
    createRecordedSession,
    finalizeAndTeardown,
  };
}

export async function dismissInstallModalIfPresent(page: Page): Promise<void> {
  const dismissBtn = page.getByRole('button', { name: /ورود به برنامه|فعلاً نه/i }).first();
  for (let i = 0; i < 3; i += 1) {
    try {
      await dismissBtn.waitFor({ state: 'visible', timeout: i === 0 ? 3500 : 1200 });
      await dismissBtn.click();
      await page.waitForTimeout(250);
    } catch {
      break;
    }
  }
}

export async function openAppAndLogin(
  page: Page,
  baseUrl: string,
  identifier: string,
  password: string,
  queryParams = ''
): Promise<void> {
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
  await dismissInstallModalIfPresent(page);
  await page.getByRole('button', { name: 'حساب کاربری' }).click();
  await page.getByPlaceholder('جیمیل یا شماره موبایل پرسنل...').fill(identifier);
  await page.getByPlaceholder('رمز عبور تعیین‌شده توسط مدیر...').fill(password);
  await page.getByRole('button', { name: 'ورود پرسنلی به مطب' }).click();
  await page.getByRole('dialog', { name: 'حساب کاربری و همگام‌سازی' }).waitFor({ state: 'hidden', timeout: 12000 });
  await page.waitForTimeout(700);
  if (queryParams) {
    await page.goto(`${baseUrl}/${queryParams}`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await dismissInstallModalIfPresent(page);
    await page.waitForTimeout(500);
  }
}

export async function logoutFromUi(page: Page): Promise<void> {
  const closePageBtn = page.locator('button[aria-label="بستن صفحه"]').first();
  if (await closePageBtn.isVisible().catch(() => false)) {
    await closePageBtn.click().catch(() => {});
    await page.waitForTimeout(250);
  }
  const backDashBtn = page.getByRole('button', { name: /بازگشت به داشبورد/i }).first();
  if (await backDashBtn.isVisible().catch(() => false)) {
    await backDashBtn.click().catch(() => {});
    await page.waitForTimeout(250);
  }
  const dashNav = page.locator('nav[aria-label="منوی اصلی"] button', { hasText: 'داشبورد' }).first();
  if (await dashNav.isVisible().catch(() => false)) {
    await dashNav.click().catch(() => {});
    await page.waitForTimeout(250);
  }
  await page.getByRole('button', { name: 'حساب کاربری' }).click();
  await page.getByRole('button', { name: 'خروج' }).click();
  await page.getByRole('button', { name: 'ورود پرسنلی به مطب' }).waitFor({ state: 'visible', timeout: 8000 });
  await page.getByRole('button', { name: 'بستن پنجره حساب کاربری' }).click();
}

export async function confirmTwoStepModal(page: Page): Promise<void> {
  const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
  await step1.waitFor({ state: 'visible', timeout: 8000 });
  await step1.click();
  const step2 = page.locator('button:has-text("مرحله ۲:")');
  await step2.waitFor({ state: 'visible', timeout: 8000 });
  await step2.click();
  await step2.waitFor({ state: 'hidden', timeout: 10000 });
}

export function assertNoUncaughtErrors(session: Phase5Session): void {
  if (session.pageErrors.length > 0) {
    throw new Error(`Uncaught pageerror detected: ${session.pageErrors.join(' | ')}`);
  }
  if (session.http500Errors.length > 0) {
    throw new Error(`HTTP 5xx response detected: ${session.http500Errors.join(' | ')}`);
  }
}

export async function assertVisualLayoutIntegrity(
  page: Page,
  label: string,
  options?: {
    checkNoModuleClose?: boolean;
    checkBottomNav?: boolean;
  }
): Promise<{ checkedControls: number }> {
  const checkNoModuleClose = options?.checkNoModuleClose !== false;
  const checkBottomNav = options?.checkBottomNav !== false;

  const result = await page.evaluate(
    async ({ checkNoClose, checkNav }) => {
      await document.fonts.ready;

      const h = {
        desc(el: Element): string {
          const tag = el.tagName.toLowerCase();
          const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
          const ph = el.getAttribute('placeholder') || '';
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28);
          return `${tag}${aria ? `[${aria}]` : ph ? `[ph=${ph}]` : txt ? `("${txt}")` : ''}`;
        },
        visibleRect(el: Element): DOMRect | null {
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return null;
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) {
            return null;
          }
          let left = r.left;
          let right = r.right;
          let top = r.top;
          let bottom = r.bottom;
          let cur: HTMLElement | null = el.parentElement;
          while (cur && cur !== document.body && cur !== document.documentElement) {
            const cst = getComputedStyle(cur);
            const clipX = cst.overflowX === 'hidden' || cst.overflowX === 'clip' || cst.overflowX === 'auto' || cst.overflowX === 'scroll';
            const clipY = cst.overflowY === 'hidden' || cst.overflowY === 'clip' || cst.overflowY === 'auto' || cst.overflowY === 'scroll';
            if (clipX || clipY) {
              const cr = cur.getBoundingClientRect();
              if (clipX) {
                left = Math.max(left, cr.left);
                right = Math.min(right, cr.right);
              }
              if (clipY) {
                top = Math.max(top, cr.top);
                bottom = Math.min(bottom, cr.bottom);
              }
            }
            cur = cur.parentElement;
          }
          if (right - left < 2 || bottom - top < 2) return null;
          return new DOMRect(left, top, right - left, bottom - top);
        },
        inHScroll(el: Element): boolean {
          let cur: HTMLElement | null = el.parentElement;
          while (cur && cur !== document.body) {
            const st = getComputedStyle(cur);
            if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && cur.scrollWidth > cur.clientWidth + 2) {
              return true;
            }
            cur = cur.parentElement;
          }
          return false;
        },
        hasFixedAncestor(el: Element, root: Element): boolean {
          let cur: HTMLElement | null = el as HTMLElement;
          while (cur && cur !== root && cur !== document.body) {
            const pos = getComputedStyle(cur).position;
            if (pos === 'fixed' || pos === 'sticky' || pos === 'absolute') return true;
            cur = cur.parentElement;
          }
          return false;
        },
      };

      const issues: string[] = [];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dir = document.documentElement.dir || getComputedStyle(document.body).direction;
      if (dir !== 'rtl') {
        issues.push(`Expected dir=rtl, got ${dir}`);
      }

      const pageOverflow = document.documentElement.scrollWidth - vw;
      if (pageOverflow > 2) {
        issues.push(`Page horizontal overflow: ${pageOverflow}px (scrollWidth=${document.documentElement.scrollWidth}, vw=${vw})`);
      }

      if (checkNav) {
        const bottomNav = document.querySelector('nav[aria-label="منوی اصلی"]');
        if (!bottomNav) {
          issues.push('Missing bottom dock navigation');
        }
      }

      if (checkNoClose) {
        const moduleClose = document.querySelector('header button[aria-label="بستن صفحه"]');
        if (moduleClose && h.visibleRect(moduleClose)) {
          issues.push('Redundant module header close button ("بستن صفحه") must not be rendered');
        }
      }

      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => h.visibleRect(d));
      const fullScreenOverlays = Array.from(document.querySelectorAll('div, section, main')).filter((el) => {
        const st = getComputedStyle(el);
        if (st.position !== 'fixed') return false;
        const r = el.getBoundingClientRect();
        return r.width >= vw - 4 && r.height >= vh - 40 && st.display !== 'none' && st.visibility !== 'hidden';
      });
      const scopeRoot: Element =
        dialogs.length > 0
          ? dialogs[dialogs.length - 1]
          : fullScreenOverlays.length > 0
            ? fullScreenOverlays[fullScreenOverlays.length - 1]
            : document.body;

      const rawNodes = Array.from(
        scopeRoot.querySelectorAll('input, select, textarea, button, a[href]')
      );
      const controls: Array<{ el: Element; rect: DOMRect; raw: DOMRect; floating: boolean }> = [];

      for (const el of rawNodes) {
        if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
        if (dialogs.length === 0 && el.closest('nav[aria-label="منوی اصلی"]')) continue;
        const rect = h.visibleRect(el);
        if (!rect) continue;
        if (rect.bottom < 0 || rect.top > vh) continue;
        const raw = el.getBoundingClientRect();
        const floating = h.hasFixedAncestor(el, scopeRoot);
        controls.push({ el, rect, raw, floating });

        if (!h.inHScroll(el)) {
          if (raw.left < -2 || raw.right > vw + 2) {
            issues.push(
              `Viewport clip on ${h.desc(el)}: [${Math.round(raw.left)}..${Math.round(raw.right)}] vs vw=${vw}`
            );
          }
          const parent = el.parentElement;
          if (parent && parent !== document.body) {
            const pst = getComputedStyle(parent);
            if (pst.overflowX !== 'auto' && pst.overflowX !== 'scroll') {
              const pr = parent.getBoundingClientRect();
              if (pr.width > 10 && (raw.right > pr.right + 3 || raw.left < pr.left - 3)) {
                issues.push(
                  `Parent overflow on ${h.desc(el)}: [${Math.round(raw.left)}..${Math.round(raw.right)}] > parent [${Math.round(pr.left)}..${Math.round(pr.right)}]`
                );
              }
            }
          }
        }
      }

      for (let i = 0; i < controls.length; i += 1) {
        for (let j = i + 1; j < controls.length; j += 1) {
          const a = controls[i];
          const b = controls[j];
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          if (a.floating !== b.floating) continue;
          const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
          const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
          if (ox > 3 && oy > 3) {
            issues.push(
              `Control overlap (${Math.round(ox)}x${Math.round(oy)}px): ${h.desc(a.el)} <-> ${h.desc(b.el)}`
            );
          }
        }
      }

      return { checkedControls: controls.length, issues };
    },
    { checkNoClose: checkNoModuleClose, checkNav: checkBottomNav }
  );

  if (result.issues.length > 0) {
    throw new Error(
      `[VISUAL-LAYOUT-FAIL:${label}] (${result.issues.length} issue(s)):\n- ${result.issues.slice(0, 10).join('\n- ')}`
    );
  }
  return { checkedControls: result.checkedControls };
}
