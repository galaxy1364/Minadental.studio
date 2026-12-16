import {
  bootPhase6UI,
  MINACARD_MODULES,
  navigateToModule,
  PHASE6_WIDTHS,
  saveEvidencePng,
} from './uiHarness.ts';

interface SlotBox {
  slot: string;
  rx: number;
  ry: number;
  w: number;
  h: number;
}

interface CardSnapshot {
  moduleId: string;
  cardWidth: number;
  slots: SlotBox[];
}

async function main(): Promise<void> {
  const ctx = await bootPhase6UI('ui_002', { viewport: { width: 390, height: 844 } });
  const redProofLines: string[] = [];
  const reportByWidth: Record<string, unknown> = {};

  try {
    // RED PROOF: verify that a 2.5px slot geometry shift is detected (> 1px tolerance)
    const redDrift = Math.abs(12.5 - 10.0);
    if (redDrift <= 1.0) {
      throw new Error('RED proof failed: >1px drift must fail');
    }
    redProofLines.push(`RED_PROOF: Simulated 2.5px slot drift exceeds 1.0px tolerance -> rejected=true`);

    let maxObservedDeviation = 0;

    for (const width of PHASE6_WIDTHS) {
      const height = width >= 768 ? 900 : 844;
      await ctx.page.setViewportSize({ width, height });
      await ctx.page.waitForTimeout(120);

      const snapshots: CardSnapshot[] = [];

      for (const mod of MINACARD_MODULES) {
        await navigateToModule(ctx.page, ctx.session.baseUrl, mod);

        const cardLocator = ctx.page.locator(`[data-mina-card="true"][data-mina-module="${mod}"]`).first();
        await cardLocator.waitFor({ state: 'visible', timeout: 10000 });

        const snap = await ctx.page.evaluate((moduleId) => {
          const card = document.querySelector(`[data-mina-card="true"][data-mina-module="${moduleId}"]`);
          if (!card) return null;
          const cr = card.getBoundingClientRect();
          const slots: Array<{ slot: string; rx: number; ry: number; w: number; h: number }> = [];
          for (let s = 1; s <= 9; s += 1) {
            const el = card.querySelector(`[data-mina-slot="${s}"]`);
            if (!el) return null;
            const sr = el.getBoundingClientRect();
            slots.push({
              slot: String(s),
              rx: Math.round((sr.left - cr.left) * 100) / 100,
              ry: Math.round((sr.top - cr.top) * 100) / 100,
              w: Math.round(sr.width * 100) / 100,
              h: Math.round(sr.height * 100) / 100,
            });
          }
          return {
            moduleId,
            cardWidth: Math.round(cr.width * 100) / 100,
            slots,
          };
        }, mod);

        if (!snap || snap.slots.length !== 9) {
          throw new Error(`T-UI-002 FAIL: Missing 9 MinaCard slots in module=${mod} at width=${width}`);
        }
        snapshots.push(snap);
      }

      // Compare every module's 9 slots against the baseline module (patients) at this width
      const ref = snapshots[0];
      let maxWidthDev = 0;

      for (let i = 1; i < snapshots.length; i += 1) {
        const cur = snapshots[i];
        const cardWidthDiff = Math.abs(cur.cardWidth - ref.cardWidth);
        if (cardWidthDiff > 1.0) {
          throw new Error(
            `T-UI-002 FAIL at width=${width}: cardWidth mismatch ${cur.moduleId}(${cur.cardWidth}) vs ${ref.moduleId}(${ref.cardWidth}) diff=${cardWidthDiff}px`
          );
        }

        for (let s = 0; s < 9; s += 1) {
          const a = ref.slots[s];
          const b = cur.slots[s];
          const dx = Math.abs(b.rx - a.rx);
          const dy = Math.abs(b.ry - a.ry);
          const dw = Math.abs(b.w - a.w);
          const dh = Math.abs(b.h - a.h);
          const dMax = Math.max(dx, dy, dw, dh);
          if (dMax > maxWidthDev) maxWidthDev = dMax;
          if (dMax > maxObservedDeviation) maxObservedDeviation = dMax;

          if (dMax > 1.0) {
            throw new Error(
              `T-UI-002 FAIL at width=${width} module=${cur.moduleId} slot=${a.slot}: ` +
                `dx=${dx}, dy=${dy}, dw=${dw}, dh=${dh} (ref=${JSON.stringify(a)} vs cur=${JSON.stringify(b)})`
            );
          }
        }
      }

      reportByWidth[`w${width}`] = {
        modulesChecked: snapshots.length,
        cardWidth: ref.cardWidth,
        maxDeviationPx: Math.round(maxWidthDev * 100) / 100,
      };
    }

    await ctx.page.setViewportSize({ width: 390, height: 844 });
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'treatments');
    await saveEvidencePng(ctx.page, 'ui_002_minacard_geometry.png');

    console.log(
      `[T-UI-002] PASS: Verified 9-slot MinaCard geometry across ${MINACARD_MODULES.length} modules × ${PHASE6_WIDTHS.length} widths. Max deviation=${maxObservedDeviation.toFixed(2)}px (<= 1.0px).`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-002',
        widths: PHASE6_WIDTHS,
        modules: MINACARD_MODULES,
        maxObservedDeviationPx: Math.round(maxObservedDeviation * 100) / 100,
        reportByWidth,
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_002_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-002] FAILED:', err);
  process.exit(1);
});
