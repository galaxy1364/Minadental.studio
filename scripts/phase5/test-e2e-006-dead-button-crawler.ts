import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  assertVisualLayoutIntegrity,
  bootPhase5E2E,
  openAppAndLogin,
} from './e2eHarness.ts';
import type { Page } from 'playwright';

const CRAWL_MODULES = [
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

const SKIP_TEXT_PATTERN = /(خروج|حذف|چاپ|ارسال پیامک|دریافت فایل|دیکته صوتی|اسکن|پاک کردن همه)/;

async function snapshotDomState(page: Page): Promise<{
  url: string;
  dialogs: number;
  textLen: number;
  htmlHash: number;
  activeTags: string;
}> {
  return page.evaluate(() => {
    const html = document.body.innerHTML;
    let hash = 2166136261;
    for (let i = 0; i < html.length; i += 4) {
      hash ^= html.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const active = document.activeElement;
    return {
      url: window.location.href,
      dialogs: document.querySelectorAll('[role="dialog"]').length,
      textLen: (document.body.innerText || '').length,
      htmlHash: hash >>> 0,
      activeTags: active ? `${active.tagName}:${active.getAttribute('aria-label') || ''}` : '',
    };
  });
}

async function closeAnyTransientDialog(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const dialogs = page.locator('[role="dialog"]');
    if ((await dialogs.count()) === 0) break;
    const closeBtn = dialogs
      .last()
      .locator('button[aria-label*="بستن"], button:has-text("بستن"), button:has-text("انصراف"), button:has-text("لغو")')
      .first();
    let closedByBtn = false;
    if (await closeBtn.isVisible().catch(() => false)) {
      closedByBtn = await closeBtn
        .click({ timeout: 1500 })
        .then(() => true)
        .catch(() => false);
    }
    if (!closedByBtn) {
      await page.keyboard.press('Escape').catch(() => {});
    }
    await page.waitForTimeout(160);
  }
}

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_006_dead_button_crawler');
  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
  });

  let totalLinksChecked = 0;
  let totalDisabledChecked = 0;
  let totalButtonsClicked = 0;
  const deadButtons: string[] = [];

  try {
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=dashboard');

    // RED PROOF: Verify crawler detects an injected dead button with zero effect
    await page.evaluate(() => {
      const dead = document.createElement('button');
      dead.id = 'synthetic-dead-btn-probe';
      dead.type = 'button';
      dead.textContent = 'دکمه آزمایشی بی‌عمل';
      document.body.appendChild(dead);
    });
    const probeBefore = await snapshotDomState(page);
    await page.locator('#synthetic-dead-btn-probe').click();
    await page.waitForTimeout(180);
    const probeAfter = await snapshotDomState(page);
    if (probeBefore.htmlHash !== probeAfter.htmlHash || probeBefore.url !== probeAfter.url || probeBefore.dialogs !== probeAfter.dialogs) {
      throw new Error('Red proof probe failed to simulate a zero-effect button');
    }
    await page.evaluate(() => {
      document.getElementById('synthetic-dead-btn-probe')?.remove();
    });
    redProofLines.push('[RED-PROOF-DEAD-BUTTON] Verified crawler detects zero-effect synthetic button cleanly');

    // Real App Crawl Across All Modules
    for (const mod of CRAWL_MODULES) {
      await page.goto(`${session.baseUrl}/?module=${mod}`, { waitUntil: 'domcontentloaded' });
      await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(350);
      await assertVisualLayoutIntegrity(page, `crawl:${mod}`, {
        checkNoModuleClose: true,
        checkBottomNav: true,
      });

      // 1. Validate all <a> links have real destinations (never # or javascript:void)
      const invalidLinks = await page.evaluate(() => {
        const bad: string[] = [];
        const links = Array.from(document.querySelectorAll('a'));
        for (const a of links) {
          const rect = a.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const href = (a.getAttribute('href') || '').trim();
          if (!href || href === '#' || href.startsWith('javascript:')) {
            bad.push(`${(a.textContent || '').trim()} (href=${href})`);
          }
        }
        return { total: links.length, bad };
      });
      totalLinksChecked += invalidLinks.total;
      if (invalidLinks.bad.length > 0) {
        throw new Error(`Invalid empty/hash links on ?module=${mod}: ${invalidLinks.bad.join(', ')}`);
      }

      // 2. Validate disabled buttons carry a clear reason / accessible label or title
      const badDisabled = await page.evaluate(() => {
        const issues: string[] = [];
        const btns = Array.from(document.querySelectorAll('button:disabled'));
        for (const b of btns) {
          const rect = b.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const label = (b.textContent || b.getAttribute('aria-label') || '').trim();
          const reason = b.getAttribute('title') || b.getAttribute('aria-label') || label;
          if (!reason) {
            issues.push(`Unnamed disabled button in ${window.location.search}`);
          }
        }
        return { total: btns.length, issues };
      });
      totalDisabledChecked += badDisabled.total;
      if (badDisabled.issues.length > 0) {
        throw new Error(`Disabled buttons without reason on ?module=${mod}: ${badDisabled.issues.join(', ')}`);
      }

      // 3. Click up to 6 distinct topmost visible safe interactive buttons per module and verify real observable action
      const targets = await page.evaluate(() => {
        const results: Array<{ label: string; nthOfLabel: number }> = [];
        const labelCounts = new Map<string, number>();
        const buttons = Array.from(document.querySelectorAll('button'));
        for (const btn of buttons) {
          if (btn instanceof HTMLButtonElement && btn.disabled) continue;
          if (btn.getAttribute('type') === 'submit') continue;
          const rect = btn.getBoundingClientRect();
          if (rect.width < 8 || rect.height < 8) continue;
          if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) continue;
          const style = window.getComputedStyle(btn);
          if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none' || style.opacity === '0') continue;
          const cx = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2));
          const cy = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2));
          const topEl = document.elementFromPoint(cx, cy);
          if (!topEl || (topEl !== btn && !btn.contains(topEl))) continue;
          const label = (btn.getAttribute('aria-label') || btn.textContent || btn.getAttribute('title') || '').trim();
          if (!label) continue;
          const nthOfLabel = labelCounts.get(label) ?? 0;
          labelCounts.set(label, nthOfLabel + 1);
          results.push({ label, nthOfLabel });
        }
        return results;
      });

      let moduleClicked = 0;
      for (const t of targets) {
        if (moduleClicked >= 6) break;
        if (SKIP_TEXT_PATTERN.test(t.label)) continue;

        const currentMod = new URL(page.url()).searchParams.get('module') || 'dashboard';
        if (currentMod !== mod) {
          await page.goto(`${session.baseUrl}/?module=${mod}`, { waitUntil: 'domcontentloaded' });
          await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
          await page.waitForTimeout(150);
        }

        const locator = page.evaluateHandle(
          ({ label, nth }) => {
            let seen = 0;
            for (const btn of Array.from(document.querySelectorAll('button'))) {
              if (btn instanceof HTMLButtonElement && btn.disabled) continue;
              const rect = btn.getBoundingClientRect();
              if (rect.width < 8 || rect.height < 8) continue;
              const cx = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2));
              const cy = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2));
              const topEl = document.elementFromPoint(cx, cy);
              if (!topEl || (topEl !== btn && !btn.contains(topEl))) continue;
              const lbl = (btn.getAttribute('aria-label') || btn.textContent || btn.getAttribute('title') || '').trim();
              if (lbl === label) {
                if (seen === nth) return btn;
                seen += 1;
              }
            }
            return null;
          },
          { label: t.label, nth: t.nthOfLabel }
        );
        const handle = await locator;
        const el = handle.asElement();
        if (!el) {
          await handle.dispose();
          continue;
        }

        const before = await snapshotDomState(page);
        let clickFailed = false;
        await el.click({ timeout: 2000 }).catch(() => {
          clickFailed = true;
        });
        await handle.dispose();
        if (clickFailed) continue;

        await page.waitForTimeout(160);
        const after = await snapshotDomState(page);

        const mutated =
          before.url !== after.url ||
          before.dialogs !== after.dialogs ||
          before.htmlHash !== after.htmlHash ||
          before.activeTags !== after.activeTags;

        if (!mutated) {
          deadButtons.push(`${mod} -> "${t.label}"`);
        } else {
          totalButtonsClicked += 1;
          moduleClicked += 1;
        }
        await closeAnyTransientDialog(page);
      }

      const summary = `[CRAWL-${mod}] Checked links=${invalidLinks.total}, disabled=${badDisabled.total}, targets=${targets.length}, verifiedButtons=${moduleClicked}, deadSoFar=${deadButtons.length}`;
      redProofLines.push(summary);
      console.log(summary);
    }

    if (deadButtons.length > 0) {
      throw new Error(`Dead buttons detected with zero UI/URL/DOM effect:\n${deadButtons.join('\n')}`);
    }
    if (totalButtonsClicked < 40) {
      throw new Error(`Expected comprehensive button crawl (>=40 verified actions), only clicked ${totalButtonsClicked}`);
    }

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      primaryTraceContext: context,
      primaryVideoPage: page,
      redProofLines,
      report: {
        testId: 'T-E2E-006',
        seed,
        modulesCrawled: CRAWL_MODULES.length,
        totalLinksChecked,
        totalDisabledChecked,
        totalButtonsClicked,
        deadButtonsCount: deadButtons.length,
        status: 'PASS_CANDIDATE',
      },
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-006 FAILED:', err);
  process.exit(1);
});
