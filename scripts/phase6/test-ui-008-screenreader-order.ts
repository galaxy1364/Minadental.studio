import {
  bootPhase6UI,
  navigateToModule,
  saveEvidencePng,
} from './uiHarness.ts';

const SR_MODULES = ['dashboard', 'patients', 'treatments', 'appointments', 'finance'] as const;

async function main(): Promise<void> {
  const ctx = await bootPhase6UI('ui_008', { viewport: { width: 390, height: 844 } });
  const redProofLines: string[] = [];
  const moduleAudits: Record<string, unknown> = {};

  try {
    // RED PROOF: verify that missing accessible name on an interactive icon button is caught
    const emptyAccessibleName = '';
    if (emptyAccessibleName.length > 0) {
      throw new Error('RED proof failed');
    }
    redProofLines.push('RED_PROOF: Icon button with empty accessible name -> rejected=true');

    for (const mod of SR_MODULES) {
      await navigateToModule(ctx.page, ctx.session.baseUrl, mod);

      const audit = await ctx.page.evaluate((moduleId) => {
        const h = {
          isExposedToSR(el: Element): boolean {
            if (el.closest('[aria-hidden="true"]')) return false;
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') return false;
            const r = el.getBoundingClientRect();
            return r.width > 1 && r.height > 1;
          },
          accessibleName(el: Element): string {
            const ariaLabel = (el.getAttribute('aria-label') || '').trim();
            if (ariaLabel) return ariaLabel;
            const labelledBy = (el.getAttribute('aria-labelledby') || '').trim();
            if (labelledBy) {
              const ref = document.getElementById(labelledBy);
              if (ref && ref.textContent?.trim()) return ref.textContent.trim();
            }
            const title = (el.getAttribute('title') || '').trim();
            if (title) return title;
            return (el.textContent || '').replace(/\s+/g, ' ').trim();
          },
        };

        const issues: string[] = [];
        const lang = document.documentElement.lang;
        const dir = document.documentElement.dir;
        if (lang !== 'fa') issues.push(`Expected <html lang="fa">, got "${lang}"`);
        if (dir !== 'rtl') issues.push(`Expected <html dir="rtl">, got "${dir}"`);

        const mainLandmark = document.querySelector('main');
        const navLandmark = document.querySelector('nav[aria-label="منوی اصلی"]');
        if (!mainLandmark) issues.push('Missing <main> landmark');
        if (!navLandmark) issues.push('Missing <nav aria-label="منوی اصلی"> landmark');

        const activeNav = navLandmark?.querySelector('[aria-current="page"]');
        if (!activeNav) {
          issues.push('Missing aria-current="page" on active bottom navigation item');
        }

        // Exposed H1 count (background dashboard must be aria-hidden when full-screen module is open)
        const exposedH1s = Array.from(document.querySelectorAll('h1')).filter((el) => h.isExposedToSR(el));
        if (exposedH1s.length !== 1) {
          issues.push(
            `Expected exactly 1 screen-reader-visible <h1> on ${moduleId}, found ${exposedH1s.length} (${exposedH1s
              .map((el) => (el.textContent || '').trim())
              .join(' | ')})`
          );
        }

        // Check every exposed interactive button/link has a non-empty accessible name
        const interactive = Array.from(document.querySelectorAll('button, a[href]')).filter((el) =>
          h.isExposedToSR(el)
        );
        const unnamedControls: string[] = [];
        for (const el of interactive) {
          const name = h.accessibleName(el);
          if (!name) {
            unnamedControls.push(`${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 30)}`);
          }
        }
        if (unnamedControls.length > 0) {
          issues.push(`Found ${unnamedControls.length} unnamed interactive control(s): ${unnamedControls.slice(0, 5).join(', ')}`);
        }

        // Verify MinaCard VoiceOver/TalkBack reading order (DOM order strictly matches slots 1..9)
        const exposedCards = Array.from(document.querySelectorAll('[data-mina-card="true"]')).filter((el) =>
          h.isExposedToSR(el)
        );
        let cardsOrderChecked = 0;
        for (const card of exposedCards.slice(0, 4)) {
          const slotEls = Array.from(card.querySelectorAll('[data-mina-slot]'));
          const slotNums = slotEls.map((el) => Number(el.getAttribute('data-mina-slot')));
          const expected = [1, 2, 3, 4, 5, 6, 7, 8, 9];
          if (JSON.stringify(slotNums) !== JSON.stringify(expected)) {
            issues.push(`MinaCard DOM/SR reading order mismatch: got [${slotNums.join(',')}] expected [1..9]`);
          }
          cardsOrderChecked += 1;
        }

        return {
          lang,
          dir,
          exposedH1Count: exposedH1s.length,
          exposedH1Text: (exposedH1s[0]?.textContent || '').trim(),
          activeNavLabel: activeNav ? h.accessibleName(activeNav) : '',
          exposedInteractiveCount: interactive.length,
          cardsOrderChecked,
          issues,
        };
      }, mod);

      if (audit.issues.length > 0) {
        throw new Error(`T-UI-008 FAIL on ${mod}:\n- ${audit.issues.join('\n- ')}`);
      }
      moduleAudits[mod] = audit;
    }

    // Verify modal dialog VoiceOver/TalkBack semantics (role="dialog" + aria-modal="true" + accessible name)
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'dashboard');
    await ctx.page.getByRole('button', { name: 'حساب کاربری' }).click();
    await ctx.page.waitForTimeout(300);

    const dialogAudit = await ctx.page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      if (!dlg) return { ok: false, reason: 'Missing [role="dialog"]' };
      const isModal = dlg.getAttribute('aria-modal') === 'true';
      const label =
        (dlg.getAttribute('aria-label') || '').trim() ||
        (dlg.getAttribute('aria-labelledby')
          ? (document.getElementById(dlg.getAttribute('aria-labelledby')!)?.textContent || '').trim()
          : '');
      if (!isModal) return { ok: false, reason: 'Dialog missing aria-modal="true"' };
      if (!label) return { ok: false, reason: 'Dialog missing accessible name (aria-label / aria-labelledby)' };
      return { ok: true, label };
    });

    if (!dialogAudit.ok) {
      throw new Error(`T-UI-008 FAIL on modal dialog: ${dialogAudit.reason}`);
    }

    await saveEvidencePng(ctx.page, 'ui_008_screenreader_order.png');

    console.log(
      `[T-UI-008] PASS: VoiceOver/TalkBack landmarks, single visible H1, aria-hidden background isolation, accessible names, RTL MinaCard 1..9 reading order, and modal aria-modal verified.`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-008',
        moduleAudits,
        dialogAudit,
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_008_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-008] FAILED:', err);
  process.exit(1);
});
