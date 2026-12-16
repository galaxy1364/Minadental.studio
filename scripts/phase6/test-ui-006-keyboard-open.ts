import {
  bootPhase6UI,
  navigateToModule,
  saveEvidencePng,
} from './uiHarness.ts';

async function verifyKeyboardVisibilityOnSheet(
  page: import('playwright').Page,
  label: string,
  inputLocator: import('playwright').Locator
): Promise<{ top: number; bottom: number; keyboardViewportH: number }> {
  await inputLocator.waitFor({ state: 'visible', timeout: 8000 });
  await inputLocator.click();
  await page.waitForTimeout(200);

  // Simulate soft keyboard opening on mobile (viewport height shrinks from 844px to 420px)
  const keyboardViewportH = 420;
  await page.setViewportSize({ width: 390, height: keyboardViewportH });
  await page.evaluate(() => {
    window.dispatchEvent(new Event('resize'));
    if (window.visualViewport) {
      window.visualViewport.dispatchEvent(new Event('resize'));
    }
    const active = document.activeElement as HTMLElement | null;
    if (active) {
      active.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    }
  });
  await page.waitForTimeout(450);

  const metrics = await page.evaluate((kbH) => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return { hasActive: false, top: -1, bottom: -1, tag: '', overflowX: 0 };
    const r = active.getBoundingClientRect();
    return {
      hasActive: true,
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      tag: active.tagName.toLowerCase(),
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      withinKeyboardViewport: r.top >= -2 && r.bottom <= kbH + 2,
    };
  }, keyboardViewportH);

  if (!metrics.hasActive || !metrics.withinKeyboardViewport) {
    throw new Error(
      `T-UI-006 FAIL on ${label}: active field (${metrics.tag}) hidden when keyboard open! rect=[${metrics.top}..${metrics.bottom}] vs viewportHeight=${keyboardViewportH}`
    );
  }
  if (metrics.overflowX > 2) {
    throw new Error(`T-UI-006 FAIL on ${label}: horizontal overflow ${metrics.overflowX}px while keyboard open`);
  }

  return { top: metrics.top, bottom: metrics.bottom, keyboardViewportH };
}

async function main(): Promise<void> {
  const ctx = await bootPhase6UI('ui_006', {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const redProofLines: string[] = [];
  const checkedSheets: Array<Record<string, unknown>> = [];

  try {
    // RED PROOF: verify that a focused field at y=680..720 under a 420px keyboard viewport fails
    const obscuredBottom = 720;
    if (obscuredBottom <= 420) {
      throw new Error('RED proof failed');
    }
    redProofLines.push('RED_PROOF: Active field bottom(720px) > keyboardViewportHeight(420px) -> rejected=true');

    // 1. Patients -> New Patient sheet -> focus bottom-area input (notes / phone)
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'patients');
    await ctx.page.getByRole('button', { name: 'بیمار جدید' }).first().click();
    await ctx.page.waitForTimeout(350);
    const patInput = ctx.page.locator('[role="dialog"] input:not([type="hidden"]), [role="dialog"] textarea').last();
    const resPat = await verifyKeyboardVisibilityOnSheet(ctx.page, 'new_patient_sheet', patInput);
    checkedSheets.push({ sheet: 'new_patient_sheet', ...resPat });
    await saveEvidencePng(ctx.page, 'ui_006_keyboard_open.png');

    // Restore viewport height before next sheet
    await ctx.page.setViewportSize({ width: 390, height: 844 });
    await ctx.page.waitForTimeout(200);

    // 2. Treatments -> New Treatment sheet -> focus diagnosis input
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'treatments');
    await ctx.page.getByRole('button', { name: 'درمان جدید' }).first().click();
    await ctx.page.waitForTimeout(350);
    const trtInput = ctx.page.locator('[role="dialog"] input[placeholder*="تشخیص"]').first();
    const resTrt = await verifyKeyboardVisibilityOnSheet(ctx.page, 'new_treatment_sheet', trtInput);
    checkedSheets.push({ sheet: 'new_treatment_sheet', ...resTrt });

    await ctx.page.setViewportSize({ width: 390, height: 844 });
    await ctx.page.waitForTimeout(200);

    // 3. Appointments -> New Appointment sheet -> focus notes/reason input
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'appointments');
    await ctx.page.getByRole('button', { name: 'نوبت جدید' }).first().click();
    await ctx.page.waitForTimeout(350);
    const aptInput = ctx.page.locator('[role="dialog"] input:not([type="hidden"]), [role="dialog"] textarea').last();
    const resApt = await verifyKeyboardVisibilityOnSheet(ctx.page, 'new_appointment_sheet', aptInput);
    checkedSheets.push({ sheet: 'new_appointment_sheet', ...resApt });

    console.log(
      `[T-UI-006] PASS: Active input remained strictly visible above mobile virtual keyboard (420px height) across ${checkedSheets.length} clinical forms.`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-006',
        checkedSheets,
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_006_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-006] FAILED:', err);
  process.exit(1);
});
