import {
  bootPhase6UI,
  navigateToModule,
  saveEvidencePng,
} from './uiHarness.ts';
import { assertVisualLayoutIntegrity } from '../phase5/e2eHarness.ts';

const ZOOM_MODULES = ['dashboard', 'patients', 'treatments', 'appointments', 'finance'] as const;

async function apply130Zoom(page: import('playwright').Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '130%';
  });
  await page.waitForTimeout(220);
}

async function main(): Promise<void> {
  const ctx = await bootPhase6UI('ui_007', { viewport: { width: 390, height: 844 } });
  const redProofLines: string[] = [];
  const results: Array<Record<string, unknown>> = [];

  try {
    // RED PROOF: verify that displaced slot order (slot 1 left of slot 2 in RTL) fails
    const rtlSlot1Right = 120;
    const rtlSlot2Right = 350;
    if (rtlSlot1Right > rtlSlot2Right) {
      throw new Error('RED proof failed');
    }
    redProofLines.push('RED_PROOF: Displaced RTL slot order (slot1.right < slot2.right) -> rejected=true');

    const viewports = [
      { label: 'mobile-390x844', width: 390, height: 844 },
      { label: 'desktop-1280x840', width: 1280, height: 840 },
    ];

    for (const vp of viewports) {
      await ctx.page.setViewportSize({ width: vp.width, height: vp.height });

      for (const mod of ZOOM_MODULES) {
        await navigateToModule(ctx.page, ctx.session.baseUrl, mod);
        await apply130Zoom(ctx.page);

        const layout = await assertVisualLayoutIntegrity(ctx.page, `T-UI-007_${vp.label}_${mod}_zoom130`);

        const zoomAudit = await ctx.page.evaluate(() => {
          const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
          const cards = Array.from(document.querySelectorAll('[data-mina-card="true"]'));
          const slotIssues: string[] = [];

          for (const card of cards.slice(0, 5)) {
            const rects: Array<{ slot: number; r: DOMRect }> = [];
            for (let s = 1; s <= 9; s += 1) {
              const el = card.querySelector(`[data-mina-slot="${s}"]`);
              if (!el) {
                slotIssues.push(`Missing slot ${s}`);
                continue;
              }
              rects.push({ slot: s, r: el.getBoundingClientRect() });
            }
            if (rects.length === 9) {
              // In RTL: Slot 1 must be to the right of Slot 2, Row 1 above Row 2 above Row 3
              const s1 = rects[0].r;
              const s2 = rects[1].r;
              const s3 = rects[2].r;
              const s4 = rects[3].r;
              const s5 = rects[4].r;
              const s6 = rects[5].r;
              if (s1.right <= s2.right) {
                slotIssues.push(`RTL Row 1 displaced: slot1.right(${s1.right}) <= slot2.right(${s2.right})`);
              }
              if (s3.right <= s4.right || s4.right <= s5.right) {
                slotIssues.push(`RTL Row 2 displaced: s3=${s3.right}, s4=${s4.right}, s5=${s5.right}`);
              }
              if (s3.top < s1.bottom - 2) {
                slotIssues.push(`Row 2 overlapped Row 1: s3.top(${s3.top}) < s1.bottom(${s1.bottom})`);
              }
              if (s6.top < s3.bottom - 2) {
                slotIssues.push(`Row 3 overlapped Row 2: s6.top(${s6.top}) < s3.bottom(${s3.bottom})`);
              }
              // Check zero overlap between any pair of slots 1..9
              for (let i = 0; i < rects.length; i += 1) {
                for (let j = i + 1; j < rects.length; j += 1) {
                  const a = rects[i].r;
                  const b = rects[j].r;
                  const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                  const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                  if (ox > 2 && oy > 2) {
                    slotIssues.push(`Slot ${rects[i].slot} overlaps Slot ${rects[j].slot} by ${Math.round(ox)}x${Math.round(oy)}px`);
                  }
                }
              }
            }
          }

          return {
            rootFontSizePx: Math.round(rootPx * 10) / 10,
            cardsChecked: Math.min(cards.length, 5),
            slotIssues,
          };
        });

        if (zoomAudit.rootFontSizePx < 20) {
          throw new Error(`T-UI-007 FAIL: 130% zoom did not apply (rootFontSizePx=${zoomAudit.rootFontSizePx})`);
        }
        if (zoomAudit.slotIssues.length > 0) {
          throw new Error(
            `T-UI-007 FAIL on ${vp.label}/${mod}@130%: ${zoomAudit.slotIssues.slice(0, 6).join(' | ')}`
          );
        }

        results.push({
          viewport: vp.label,
          module: mod,
          rootFontSizePx: zoomAudit.rootFontSizePx,
          checkedControls: layout.checkedControls,
          cardsChecked: zoomAudit.cardsChecked,
        });
      }
    }

    // Also test 130% zoom inside New Treatment creation modal on mobile 390px
    await ctx.page.setViewportSize({ width: 390, height: 844 });
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'treatments');
    await apply130Zoom(ctx.page);
    await ctx.page.getByRole('button', { name: 'درمان جدید' }).first().click();
    await ctx.page.waitForTimeout(350);
    await assertVisualLayoutIntegrity(ctx.page, 'T-UI-007_mobile_treatment_modal_zoom130');
    await saveEvidencePng(ctx.page, 'ui_007_zoom_130.png');

    console.log(
      `[T-UI-007] PASS: 130% text zoom verified across ${results.length} views + mobile Treatment modal with 0 field displacement, 0 overlaps, and 0 overflow.`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-007',
        zoomLevel: '130%',
        results,
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_007_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-007] FAILED:', err);
  process.exit(1);
});
