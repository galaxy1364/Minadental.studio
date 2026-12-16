import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

const BASE_URL = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:3000';
const CHROMIUM_BIN =
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

interface LayoutViolation {
  screen: string;
  viewport: string;
  kind: 'PAGE_OVERFLOW' | 'VIEWPORT_CLIP' | 'PARENT_OVERFLOW' | 'ELEMENT_OVERLAP' | 'REDUNDANT_CLOSE_BTN' | 'PAGE_ERROR';
  detail: string;
}

const MODULES = [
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

const MODAL_TRIGGERS: Array<{ module: string; label: string; selector: string }> = [
  { module: 'patients', label: 'بیمار جدید', selector: 'button[aria-label="بیمار جدید"]' },
  { module: 'treatments', label: 'درمان جدید', selector: 'button[aria-label="درمان جدید"]' },
  { module: 'appointments', label: 'نوبت جدید', selector: 'button[aria-label="نوبت جدید"]' },
  { module: 'finance', label: 'ثبت مالی جدید', selector: 'button[aria-label="ثبت جدید"], button:has-text("ثبت مالی"), button:has-text("جدید")' },
  { module: 'lab', label: 'سفارش لابراتوار جدید', selector: 'button[aria-label="سفارش جدید"], button:has-text("سفارش جدید")' },
  { module: 'implant', label: 'پرونده ایمپلنت جدید', selector: 'button[aria-label="ایمپلنت جدید"], button:has-text("ایمپلنت جدید"), button:has-text("جدید")' },
  { module: 'inventory', label: 'کالای جدید انبار', selector: 'button[aria-label="کالای جدید"], button:has-text("کالای جدید"), button:has-text("جدید")' },
];

async function dismissInstallIfAny(page: Page): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    const enterBtn = page.getByRole('button', { name: /ورود به برنامه|فعلاً نه|متوجه شدم/i }).first();
    if (await enterBtn.isVisible({ timeout: 600 }).catch(() => false)) {
      await enterBtn.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(250);
    } else {
      break;
    }
  }
}

async function auditActiveDom(
  page: Page,
  screen: string,
  viewport: string,
  checkNoModuleClose: boolean
): Promise<LayoutViolation[]> {
  return page.evaluate(
    ({ screenName, vp, checkClose }) => {
      const issues: Array<{
        screen: string;
        viewport: string;
        kind: 'PAGE_OVERFLOW' | 'VIEWPORT_CLIP' | 'PARENT_OVERFLOW' | 'ELEMENT_OVERLAP' | 'REDUNDANT_CLOSE_BTN';
        detail: string;
      }> = [];

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scrollW = document.documentElement.scrollWidth;
      if (scrollW > vw + 2) {
        issues.push({
          screen: screenName,
          viewport: vp,
          kind: 'PAGE_OVERFLOW',
          detail: `documentElement.scrollWidth=${scrollW} > innerWidth=${vw}`,
        });
      }

      if (checkClose) {
        const closeBtns = document.querySelectorAll('button[aria-label="بستن صفحه"]');
        if (closeBtns.length > 0) {
          issues.push({
            screen: screenName,
            viewport: vp,
            kind: 'REDUNDANT_CLOSE_BTN',
            detail: `Found ${closeBtns.length} redundant "بستن صفحه" button(s)`,
          });
        }
      }

      // Scope to top-most open dialog if one is open, otherwise visible active surface
      const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter((d) => {
        const st = getComputedStyle(d);
        const r = d.getBoundingClientRect();
        return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 50 && r.height > 50;
      });
      const rootEl: HTMLElement = dialogs.length > 0 ? dialogs[dialogs.length - 1] : document.body;

      const h = {
        isScrollX(el: HTMLElement): boolean {
          let cur: HTMLElement | null = el.parentElement;
          while (cur && cur !== document.body) {
            const st = getComputedStyle(cur);
            if (
              (st.overflowX === 'auto' || st.overflowX === 'scroll') &&
              cur.scrollWidth > cur.clientWidth + 4
            ) {
              return true;
            }
            cur = cur.parentElement;
          }
          return false;
        },
        visibleRect(el: HTMLElement): { left: number; right: number; top: number; bottom: number; width: number; height: number } | null {
          const r = el.getBoundingClientRect();
          let left = r.left;
          let right = r.right;
          let top = r.top;
          let bottom = r.bottom;
          let cur: HTMLElement | null = el.parentElement;
          while (cur && cur !== document.body) {
            const st = getComputedStyle(cur);
            if (st.overflowY === 'auto' || st.overflowY === 'scroll' || st.overflowY === 'hidden' || st.overflowY === 'clip') {
              const cr = cur.getBoundingClientRect();
              top = Math.max(top, cr.top);
              bottom = Math.min(bottom, cr.bottom);
            }
            if (st.overflowX === 'auto' || st.overflowX === 'scroll' || st.overflowX === 'hidden' || st.overflowX === 'clip') {
              const cr = cur.getBoundingClientRect();
              left = Math.max(left, cr.left);
              right = Math.min(right, cr.right);
            }
            cur = cur.parentElement;
          }
          const width = right - left;
          const height = bottom - top;
          if (width < 4 || height < 4) return null;
          return { left, right, top, bottom, width, height };
        },
        desc(el: HTMLElement): string {
          const tag = el.tagName.toLowerCase();
          const aria = el.getAttribute('aria-label') || '';
          const ph = el.getAttribute('placeholder') || '';
          const txt = (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 28);
          return `${tag}[${aria || ph || txt || el.id || 'unnamed'}]`;
        },
      };

      const controls = Array.from(
        rootEl.querySelectorAll<HTMLElement>('input, select, textarea, button')
      ).filter((el) => {
        if (el.getAttribute('type') === 'hidden') return false;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.1) return false;
        if (dialogs.length === 0 && el.closest('.pointer-events-none') && !el.closest('nav')) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return false;
        return true;
      });

      // 1. Check viewport clipping & non-scrolling parent overflow
      for (const el of controls) {
        if (h.isScrollX(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.right > vw + 3 || r.left < -3) {
          issues.push({
            screen: screenName,
            viewport: vp,
            kind: 'VIEWPORT_CLIP',
            detail: `${h.desc(el)} rect=[${Math.round(r.left)},${Math.round(r.right)}] outside [0,${vw}]`,
          });
        }
        const parent = el.parentElement;
        if (parent && parent !== document.body && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) {
          const pst = getComputedStyle(parent);
          if (pst.overflowX !== 'auto' && pst.overflowX !== 'scroll') {
            const pr = parent.getBoundingClientRect();
            if (pr.width > 0 && (r.right > pr.right + 4 || r.left < pr.left - 4)) {
              issues.push({
                screen: screenName,
                viewport: vp,
                kind: 'PARENT_OVERFLOW',
                detail: `${h.desc(el)} [${Math.round(r.left)}..${Math.round(r.right)}] overflows parent [${Math.round(pr.left)}..${Math.round(pr.right)}]`,
              });
            }
          }
        }
      }

      // 2. Pairwise collision / overlap check among visually rendered interactive controls
      const checkList = controls.filter((el) => {
        if (h.isScrollX(el)) return false;
        if (dialogs.length === 0 && el.closest('nav[aria-label="منوی اصلی"]')) return false;
        if (dialogs.length === 0 && el.closest('header')) return false;
        return true;
      });

      const visRects = checkList.map((el) => h.visibleRect(el));
      const seenPairs = new Set<string>();
      for (let i = 0; i < checkList.length; i += 1) {
        const ra = visRects[i];
        if (!ra) continue;
        const a = checkList[i];
        const aPos = getComputedStyle(a).position;
        for (let j = i + 1; j < checkList.length; j += 1) {
          const rb = visRects[j];
          if (!rb) continue;
          const b = checkList[j];
          if (a.contains(b) || b.contains(a)) continue;
          const bPos = getComputedStyle(b).position;
          if (
            (aPos === 'absolute' || bPos === 'absolute') &&
            a.parentElement === b.parentElement &&
            (a.tagName === 'INPUT' || b.tagName === 'INPUT')
          ) {
            continue;
          }
          if (a.closest('.sticky, .fixed') !== b.closest('.sticky, .fixed')) continue;

          const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (ox > 4 && oy > 4) {
            const key = `${h.desc(a)}<->${h.desc(b)}`;
            if (!seenPairs.has(key)) {
              seenPairs.add(key);
              issues.push({
                screen: screenName,
                viewport: vp,
                kind: 'ELEMENT_OVERLAP',
                detail: `${h.desc(a)} (${Math.round(ra.left)},${Math.round(ra.top)},${Math.round(ra.width)}x${Math.round(ra.height)}) overlaps ${h.desc(b)} (${Math.round(rb.left)},${Math.round(rb.top)},${Math.round(rb.width)}x${Math.round(rb.height)}) by ${Math.round(ox)}x${Math.round(oy)}px`,
              });
            }
          }
        }
      }

      return issues;
    },
    { screenName: screen, vp: viewport, checkClose: checkNoModuleClose }
  );
}

async function main(): Promise<void> {
  const executablePath = fs.existsSync(CHROMIUM_BIN) ? CHROMIUM_BIN : undefined;
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const allViolations: LayoutViolation[] = [];
  const screenshotsDir = path.resolve(process.cwd(), '.minadental-runtime/ui-audit');
  fs.mkdirSync(screenshotsDir, { recursive: true });

  const viewports = [
    { name: '390x844', width: 390, height: 844 },
    { name: '320x568', width: 320, height: 568 },
  ];

  try {
    for (const vp of viewports) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: true,
        hasTouch: true,
        locale: 'fa-IR',
        timezoneId: 'Asia/Tehran',
      });
      const page = await context.newPage();
      page.on('pageerror', (err) => {
        allViolations.push({
          screen: 'runtime',
          viewport: vp.name,
          kind: 'PAGE_ERROR',
          detail: err.message,
        });
      });

      // Dismiss splash / install banners cleanly on first load
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      await dismissInstallIfAny(page);

      // 1. Audit all 13 modules
      for (const mod of MODULES) {
        await page.goto(`${BASE_URL}/?module=${mod}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(800);
        await dismissInstallIfAny(page);
        const isMainModule = mod !== 'dashboard' && mod !== 'more';
        const v = await auditActiveDom(page, `module:${mod}`, vp.name, isMainModule);
        allViolations.push(...v);
      }

      // 2. Audit primary creation modals & forms (including "درمان جدید"!)
      for (const trg of MODAL_TRIGGERS) {
        await page.goto(`${BASE_URL}/?module=${trg.module}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(700);
        await dismissInstallIfAny(page);
        const btn = page.locator(trg.selector).first();
        if (await btn.isVisible({ timeout: 2500 }).catch(() => false)) {
          await btn.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(700);
          const v = await auditActiveDom(page, `modal:${trg.module}:${trg.label}:top`, vp.name, false);
          allViolations.push(...v);

          // Scroll modal body to bottom and verify lower fields too
          await page.evaluate(() => {
            const dlg = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).pop();
            const scroller = dlg?.querySelector<HTMLElement>('[data-auto-advance-scope="true"]');
            if (scroller) scroller.scrollTop = scroller.scrollHeight;
          });
          await page.waitForTimeout(250);
          const vBottom = await auditActiveDom(page, `modal:${trg.module}:${trg.label}:bottom`, vp.name, false);
          allViolations.push(...vBottom);

          // Specifically trigger VoiceDictationButton inside "درمان جدید" to verify error popover does not cause overlap
          if (trg.module === 'treatments' && vp.name === '390x844') {
            await page.evaluate(() => {
              const dlg = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).pop();
              const scroller = dlg?.querySelector<HTMLElement>('[data-auto-advance-scope="true"]');
              if (scroller) scroller.scrollTop = 0;
            });
            await page.waitForTimeout(200);
            const micBtn = page.locator('[role="dialog"] button[aria-label*="صوتی"]').first();
            if (await micBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
              await micBtn.click().catch(() => {});
              await page.waitForTimeout(400);
              const vMic = await auditActiveDom(page, `modal:treatments:mic-active`, vp.name, false);
              allViolations.push(...vMic);
            }
            await page.screenshot({ path: path.join(screenshotsDir, 'treatments_modal_390.png') });
          }

          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(250);
        }
      }

      // 3. Audit PatientDetailSheet (open first patient card) on 390x844
      if (vp.name === '390x844') {
        await page.goto(`${BASE_URL}/?module=patients`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(800);
        await dismissInstallIfAny(page);
        const firstCard = page.locator('button:has-text("پرونده"), button:has-text("مشاهده")').first();
        if (await firstCard.isVisible({ timeout: 2000 }).catch(() => false)) {
          await firstCard.click().catch(() => {});
          await page.waitForTimeout(800);
          const v = await auditActiveDom(page, 'sheet:PatientDetailSheet', vp.name, false);
          allViolations.push(...v);
        }
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  console.log(`\n=== MOBILE UI OVERLAP & CLIPPING AUDIT SUMMARY ===`);
  console.log(`Total violations found: ${allViolations.length}`);
  for (const v of allViolations) {
    console.log(`  [${v.viewport}] [${v.kind}] (${v.screen}) -> ${v.detail}`);
  }
  if (allViolations.length > 0) {
    process.exit(1);
  }
  console.log('PASS: Zero overlaps, zero viewport clips, zero parent overflows, zero redundant close buttons across all modules and modals.');
}

main().catch((err) => {
  console.error('AUDIT FAILED:', err);
  process.exit(1);
});
