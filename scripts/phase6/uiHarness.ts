import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';
import {
  ADMIN_EMAIL,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
  type Phase5Session,
  STAFF_PASSWORDS,
} from '../phase5/e2eHarness.ts';
import { runPsqlSql, writeArtifact } from '../phase3/pgLocalHelper.ts';

export const PHASE6_WIDTHS = [320, 360, 390, 420, 768, 1440] as const;

export const MINACARD_MODULES = [
  'patients',
  'treatments',
  'appointments',
  'finance',
  'lab',
  'implant',
  'reminders',
] as const;

export type MinaCardModuleId = (typeof MINACARD_MODULES)[number];

export interface Phase6Context {
  session: Phase5Session;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  teardown: (report: Record<string, unknown>, redProofLines: string[]) => Promise<void>;
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

export function seedRichClinicalRecords(session: Phase5Session): void {
  const d = session.todayKey;
  runPsqlSql(
    session.dbName,
    `
    INSERT INTO treatments (
      id, clinic_id, patient_id, patient_name, doctor_id, doctor_name,
      tooth_palmer, service_id, title, base_price, discount, final_price,
      paid_amount, lab_cost, date_key, status, notes
    ) VALUES
      ('trt-p6-1', 'minadental_main', 'pat-1', 'زهرا حسینی', 'st-doc-1', 'دکتر سارا کریمی',
       'UR6', 'srv-endo', 'عصب‌کشی مولر اول بالا', 4500000, 0, 4500000, 2000000, 0, ${sqlLiteral(d)}, 'in_progress', 'تست فاز ۶'),
      ('trt-p6-2', 'minadental_main', 'pat-2', 'امیررضا محمدی', 'st-admin', 'دکتر مهدی امیری',
       'LL4', 'srv-comp', 'ترمیم کامپوزیت پرمولر', 2200000, 200000, 2000000, 2000000, 0, ${sqlLiteral(d)}, 'completed', 'تسویه کامل')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO financial_items (
      id, clinic_id, patient_id, patient_name, doctor_name, tooth_palmer,
      kind, title, amount, due_date_key, status, notes
    ) VALUES
      ('fin-p6-1', 'minadental_main', 'pat-1', 'زهرا حسینی', 'دکتر سارا کریمی', 'UR6',
       'payment', 'دریافت علی‌الحساب درمان', 2000000, ${sqlLiteral(d)}, 'paid', 'کارتخوان پذیرش'),
      ('fin-p6-2', 'minadental_main', 'pat-2', 'امیررضا محمدی', 'دکتر مهدی امیری', 'LL4',
       'installment', 'قسط اول ترمیم', 1000000, ${sqlLiteral(d)}, 'pending', 'قسط ماهانه')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO lab_orders (
      id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name,
      lab_name, lab_type, work_type, shade, send_date_key, due_date_key,
      cost, stage, notes
    ) VALUES
      ('lab-p6-1', 'minadental_main', 'pat-1', 'زهرا حسینی', 'UR6', 'دکتر سارا کریمی',
       'لابراتوار تخصصی پارس', 'fixed', 'روکش زیرکونیا فول کانتور', 'A2', ${sqlLiteral(d)}, ${sqlLiteral(d)},
       1850000, 'sent', 'ارسال به لابراتوار')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO implant_cases (
      id, clinic_id, patient_id, patient_name, tooth_palmer, doctor_name,
      brand, surgery_date_key, healing_date_key, impression_date_key,
      lab_order_date_key, delivery_date_key, stage, notes
    ) VALUES
      ('imp-p6-1', 'minadental_main', 'pat-2', 'امیررضا محمدی', 'LR6', 'دکتر مهدی امیری',
       'Straumann BLX', ${sqlLiteral(d)}, ${sqlLiteral(d)}, ${sqlLiteral(d)},
       ${sqlLiteral(d)}, ${sqlLiteral(d)}, 'surgery', 'کاشت فیکسچر پایه')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO reminders (
      id, clinic_id, title, notes, patient_id, patient_name,
      due_date_key, time, category, priority, done, recurrence, assigned_to_name
    ) VALUES
      ('rem-p6-1', 'minadental_main', 'پیگیری درد پس از عصب‌کشی', 'تماس تلفنی ۲۴ ساعته',
       'pat-1', 'زهرا حسینی', ${sqlLiteral(d)}, '11:00', 'followup', 'high', FALSE, 'none', 'خانم زهرا رضایی (منشی)')
    ON CONFLICT (id) DO NOTHING;
    `
  );
}

export async function bootPhase6UI(
  testSlug: string,
  opts?: {
    viewport?: { width: number; height: number };
    isMobile?: boolean;
    hasTouch?: boolean;
    seedRich?: boolean;
    extraSql?: string;
    queryParams?: string;
  }
): Promise<Phase6Context> {
  const session = await bootPhase5E2E(`p6_${testSlug}`);
  if (opts?.seedRich !== false) {
    seedRichClinicalRecords(session);
  }
  if (opts?.extraSql) {
    runPsqlSql(session.dbName, opts.extraSql);
  }

  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: opts?.viewport ?? { width: 390, height: 844 },
    isMobile: opts?.isMobile ?? false,
    hasTouch: opts?.hasTouch ?? false,
    recordVideo: false,
    saveTrace: false,
  });

  await openAppAndLogin(
    page,
    session.baseUrl,
    ADMIN_EMAIL,
    STAFF_PASSWORDS.admin,
    opts?.queryParams ?? ''
  );

  async function teardown(report: Record<string, unknown>, redProofLines: string[]): Promise<void> {
    assertNoUncaughtErrors(session);
    writeArtifact('ui_report.json', JSON.stringify(report, null, 2));
    writeArtifact('red_proof.log', `${redProofLines.join('\n')}\n`);
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      redProofLines,
      report,
    });
  }

  return { session, browser, context, page, teardown };
}

export async function navigateToModule(
  page: Page,
  baseUrl: string,
  moduleId: string,
  theme?: 'light' | 'dark'
): Promise<void> {
  const params = new URLSearchParams();
  if (moduleId && moduleId !== 'dashboard') {
    params.set('module', moduleId);
  }
  if (theme) {
    params.set('theme', theme);
  }
  const qs = params.toString();
  const targetUrl = qs ? `${baseUrl}/?${qs}` : `${baseUrl}/`;
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(450);

  // On Appointments, switch to "همه" chip when needed so full-width MinaCard list is active
  if (moduleId === 'appointments') {
    const allChip = page.locator('button', { hasText: /^همه/ }).first();
    if (await allChip.isVisible().catch(() => false)) {
      await allChip.click().catch(() => {});
      await page.waitForTimeout(300);
    }
  }
}

export async function setColorScheme(page: Page, scheme: 'light' | 'dark'): Promise<void> {
  await page.evaluate((mode) => {
    const html = document.documentElement;
    if (mode === 'dark') {
      html.classList.add('dark');
      html.setAttribute('data-theme', 'dark');
      html.style.colorScheme = 'dark';
    } else {
      html.classList.remove('dark');
      html.setAttribute('data-theme', 'light');
      html.style.colorScheme = 'light';
    }
  }, scheme);
  await page.waitForTimeout(180);
}

export async function saveEvidencePng(page: Page, filename: string): Promise<string> {
  const outPath = path.resolve(process.cwd(), filename);
  await page.screenshot({ path: outPath, fullPage: false, animations: 'disabled' });
  const stat = fs.statSync(outPath);
  if (stat.size <= 0) {
    throw new Error(`Empty PNG artifact generated: ${filename}`);
  }
  return outPath;
}

export async function injectAxeCore(page: Page): Promise<void> {
  const axePath = path.resolve(process.cwd(), 'node_modules/axe-core/axe.min.js');
  if (!fs.existsSync(axePath)) {
    throw new Error(`axe-core script not found at ${axePath}`);
  }
  const alreadyLoaded = await page.evaluate(() => Boolean((window as unknown as { axe?: unknown }).axe));
  if (!alreadyLoaded) {
    await page.addScriptTag({ path: axePath });
  }
}
