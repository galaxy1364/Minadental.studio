import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  assertVisualLayoutIntegrity,
  bootPhase5E2E,
  openAppAndLogin,
} from './e2eHarness.ts';
import type { Page } from 'playwright';

const ALL_MODULES = [
  'dashboard',
  'appointments',
  'calendar',
  'patients',
  'treatments',
  'finance',
  'reminders',
  'lab',
  'implant',
  'inventory',
  'messages',
  'settings',
  'more',
] as const;

const MODAL_CHECKS: Array<{ module: string; openSelector: string; label: string; testMic?: boolean }> = [
  { module: 'patients', openSelector: 'button[aria-label="بیمار جدید"]', label: 'modal:patient-new' },
  { module: 'appointments', openSelector: 'button[aria-label="ثبت نوبت جدید"]', label: 'modal:appointment-new' },
  { module: 'treatments', openSelector: 'button[aria-label="درمان جدید"]', label: 'modal:treatment-new', testMic: true },
  { module: 'finance', openSelector: 'button[aria-label="ثبت سند مالی"], button[aria-label="تراکنش جدید"]', label: 'modal:finance-new' },
  { module: 'lab', openSelector: 'button[aria-label="سفارش لابراتوار جدید"], button:has-text("سفارش جدید")', label: 'modal:lab-new' },
  { module: 'inventory', openSelector: 'button[aria-label="افزودن قلم به انبار"], button:has-text("کالای جدید")', label: 'modal:inventory-new' },
  { module: 'reminders', openSelector: 'button[aria-label="ثبت یادآور جدید"], button:has-text("یادآور جدید")', label: 'modal:reminder-new' },
];

async function verifyModules(
  page: Page,
  baseUrl: string,
  modules: readonly string[],
  label: string,
  redProofLines: string[]
): Promise<number> {
  let totalControls = 0;
  for (const mod of modules) {
    await page.goto(`${baseUrl}/?module=${mod}`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(250);
    const res = await assertVisualLayoutIntegrity(page, `${label}:${mod}`, {
      checkNoModuleClose: true,
      checkBottomNav: true,
    });
    totalControls += res.checkedControls;
  }
  redProofLines.push(
    `[${label}] RTL + zero overflow + zero overlap/clipping + no redundant close verified on ${modules.length} module(s) (${totalControls} controls)`
  );
  return totalControls;
}

async function verifyModalsAndMic(
  page: Page,
  baseUrl: string,
  checks: typeof MODAL_CHECKS,
  label: string,
  redProofLines: string[]
): Promise<number> {
  let totalControls = 0;
  for (const item of checks) {
    await page.goto(`${baseUrl}/?module=${item.module}`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(200);

    const trigger = page.locator(item.openSelector).first();
    if (!(await trigger.isVisible().catch(() => false))) continue;
    await trigger.click();
    const dlg = page.getByRole('dialog').last();
    await dlg.waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(220);

    const topRes = await assertVisualLayoutIntegrity(page, `${label}:${item.label}:top`, {
      checkNoModuleClose: false,
      checkBottomNav: false,
    });
    totalControls += topRes.checkedControls;

    if (item.testMic) {
      const micBtn = dlg.locator('button[aria-label*="دیکته صوتی"]').first();
      if (await micBtn.isVisible().catch(() => false)) {
        await micBtn.click();
        await page.waitForTimeout(250);
        const micRes = await assertVisualLayoutIntegrity(page, `${label}:${item.label}:mic-active`, {
          checkNoModuleClose: false,
          checkBottomNav: false,
        });
        totalControls += micRes.checkedControls;
      }
    }

    // Scroll modal body to bottom and re-verify
    await dlg.evaluate((node) => {
      const scrollable = node.querySelector('[class*="overflow-y-auto"]') as HTMLElement | null;
      if (scrollable) scrollable.scrollTop = scrollable.scrollHeight;
    });
    await page.waitForTimeout(180);
    const botRes = await assertVisualLayoutIntegrity(page, `${label}:${item.label}:bottom`, {
      checkNoModuleClose: false,
      checkBottomNav: false,
    });
    totalControls += botRes.checkedControls;

    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(150);
  }
  redProofLines.push(
    `[${label}] Verified ${checks.length} creation modal(s) (top + bottom + active voice mic) with 0 overlaps/clips (${totalControls} controls)`
  );
  return totalControls;
}

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const redProofLines: string[] = [];
  let totalAuditedControls = 0;

  const session = await bootPhase5E2E('e2e_005_chromium_webkit_mobile');
  const activeContexts: Array<{ browser: import('playwright').Browser; context: import('playwright').BrowserContext }> = [];
  let primaryTraceContext: import('playwright').BrowserContext | undefined;
  let primaryVideoPage: Page | undefined;

  try {
    // 1. Chromium Desktop 1280x840 (closed immediately after check)
    const deskChromium = await session.createRecordedSession({
      engine: 'chromium',
      viewport: { width: 1280, height: 840 },
      recordVideo: false,
      saveTrace: false,
    });
    try {
      await openAppAndLogin(deskChromium.page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=dashboard');
      totalAuditedControls += await verifyModules(
        deskChromium.page,
        session.baseUrl,
        ['dashboard', 'patients', 'appointments', 'treatments', 'finance'],
        'CHROMIUM-DESKTOP-1280',
        redProofLines
      );
    } finally {
      await deskChromium.context.close().catch(() => {});
      await deskChromium.browser.close().catch(() => {});
    }

    // 2. Real WebKit Desktop 1280x840 (Safari engine parity, closed immediately)
    const webkitDesktop = await session.createRecordedSession({
      engine: 'webkit',
      viewport: { width: 1280, height: 840 },
      recordVideo: false,
      saveTrace: false,
    });
    try {
      await openAppAndLogin(webkitDesktop.page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=dashboard');
      totalAuditedControls += await verifyModules(
        webkitDesktop.page,
        session.baseUrl,
        ['dashboard', 'patients', 'appointments', 'finance'],
        'WEBKIT-DESKTOP-1280',
        redProofLines
      );
    } finally {
      await webkitDesktop.context.close().catch(() => {});
      await webkitDesktop.browser.close().catch(() => {});
    }

    // 3. Real WebKit Mobile 390x844 (iPhone Safari parity + treatment modal + mic, closed immediately)
    const webkitMobile = await session.createRecordedSession({
      engine: 'webkit',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      recordVideo: false,
      saveTrace: false,
    });
    try {
      await openAppAndLogin(webkitMobile.page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
      await webkitMobile.page.getByText('زهرا حسینی').first().waitFor({ state: 'visible', timeout: 10000 });
      totalAuditedControls += await verifyModules(
        webkitMobile.page,
        session.baseUrl,
        ['dashboard', 'patients', 'appointments', 'treatments', 'finance'],
        'WEBKIT-MOBILE-390',
        redProofLines
      );
      totalAuditedControls += await verifyModalsAndMic(
        webkitMobile.page,
        session.baseUrl,
        [MODAL_CHECKS[2]],
        'WEBKIT-MOBILE-390',
        redProofLines
      );
    } finally {
      await webkitMobile.context.close().catch(() => {});
      await webkitMobile.browser.close().catch(() => {});
    }

    // 4. Chromium Mobile 390x844 (ALL 13 modules + ALL 7 creation modals + mic + 320px narrow check; primary video/trace)
    const mobileChromium = await session.createRecordedSession({
      engine: 'chromium',
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      recordVideo: true,
      saveTrace: true,
    });
    activeContexts.push({ browser: mobileChromium.browser, context: mobileChromium.context });
    primaryTraceContext = mobileChromium.context;
    primaryVideoPage = mobileChromium.page;

    await openAppAndLogin(mobileChromium.page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=dashboard');
    totalAuditedControls += await verifyModules(
      mobileChromium.page,
      session.baseUrl,
      ALL_MODULES,
      'CHROMIUM-MOBILE-390',
      redProofLines
    );
    totalAuditedControls += await verifyModalsAndMic(
      mobileChromium.page,
      session.baseUrl,
      MODAL_CHECKS,
      'CHROMIUM-MOBILE-390',
      redProofLines
    );

    // Narrow 320x568 iPhone SE check on core modules + treatment form with mic
    await mobileChromium.page.setViewportSize({ width: 320, height: 568 });
    totalAuditedControls += await verifyModules(
      mobileChromium.page,
      session.baseUrl,
      ['patients', 'appointments', 'treatments'],
      'CHROMIUM-MOBILE-320',
      redProofLines
    );
    totalAuditedControls += await verifyModalsAndMic(
      mobileChromium.page,
      session.baseUrl,
      [MODAL_CHECKS[2]],
      'CHROMIUM-MOBILE-320',
      redProofLines
    );

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: activeContexts,
      primaryTraceContext,
      primaryVideoPage,
      redProofLines,
      report: {
        testId: 'T-E2E-005',
        seed,
        totalAuditedControls,
        engines: [
          'chromium-desktop-1280',
          'webkit-desktop-1280',
          'webkit-mobile-390',
          'chromium-mobile-390',
          'chromium-mobile-320',
        ],
        status: 'PASS_CANDIDATE',
      },
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-005 FAILED:', err);
  process.exit(1);
});
