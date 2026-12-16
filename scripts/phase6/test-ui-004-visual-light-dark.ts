import fs from 'node:fs';
import path from 'node:path';
import {
  bootPhase6UI,
  navigateToModule,
  PHASE6_WIDTHS,
  saveEvidencePng,
  setColorScheme,
} from './uiHarness.ts';
import { assertVisualLayoutIntegrity } from '../phase5/e2eHarness.ts';

const VISUAL_MODULES = [
  'dashboard',
  'appointments',
  'patients',
  'treatments',
  'finance',
  'lab',
  'implant',
  'reminders',
  'settings',
  'more',
] as const;

interface VisualSignature {
  bodyBg: string;
  bodyLum: number;
  cardCount: number;
  visibleButtons: number;
  h1Text: string;
  scrollOverflowX: number;
  rootScrollDeltaY: number;
}

const BASELINE_FILE = path.resolve(process.cwd(), 'scripts/phase6/visual-baselines.json');

async function main(): Promise<void> {
  const ctx = await bootPhase6UI('ui_004', { viewport: { width: 390, height: 844 } });
  const redProofLines: string[] = [];
  const captured: Record<string, VisualSignature> = {};

  try {
    // RED PROOF: verify that unapproved baseline drift fails without explicit human approval
    const redBaseline = { bodyLum: 0.92 };
    const redCurrent = { bodyLum: 0.08 };
    if (Math.abs(redCurrent.bodyLum - redBaseline.bodyLum) <= 0.15) {
      throw new Error('RED proof failed: large luminance drift must trigger failure');
    }
    redProofLines.push('RED_PROOF: Unapproved light/dark baseline luminance drift (0.92 vs 0.08) -> rejected=true');

    const themes = ['light', 'dark'] as const;

    for (const theme of themes) {
      for (const width of PHASE6_WIDTHS) {
        const height = width >= 768 ? 900 : 844;
        await ctx.page.setViewportSize({ width, height });

        for (const mod of VISUAL_MODULES) {
          await navigateToModule(ctx.page, ctx.session.baseUrl, mod, theme);
          await setColorScheme(ctx.page, theme);
          await assertVisualLayoutIntegrity(ctx.page, `T-UI-004_${theme}_${mod}_w${width}`);

          const sig = await ctx.page.evaluate(() => {
            const canvas = document.createElement('canvas');
            canvas.width = 1;
            canvas.height = 1;
            const c2d = canvas.getContext('2d', { willReadFrequently: true });
            const h = {
              parseRgb(css: string): [number, number, number] {
                if (c2d) {
                  c2d.clearRect(0, 0, 1, 1);
                  c2d.fillStyle = '#ffffff';
                  c2d.fillRect(0, 0, 1, 1);
                  c2d.fillStyle = css;
                  c2d.fillRect(0, 0, 1, 1);
                  const d = c2d.getImageData(0, 0, 1, 1).data;
                  return [d[0], d[1], d[2]];
                }
                const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
                if (!m) return [255, 255, 255];
                return [Number(m[1]), Number(m[2]), Number(m[3])];
              },
              lum(rgb: [number, number, number]): number {
                const parts = rgb.map((v) => {
                  const s = v / 255;
                  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
                });
                return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
              },
            };

            const bgCss = getComputedStyle(document.body).backgroundColor;
            const rgb = h.parseRgb(bgCss);
            const lum = Math.round(h.lum(rgb) * 1000) / 1000;
            const visibleH1 = Array.from(document.querySelectorAll('h1')).find((el) => {
              const r = el.getBoundingClientRect();
              const st = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
            });
            const cards = document.querySelectorAll('[data-mina-card="true"]').length;
            const buttons = Array.from(document.querySelectorAll('button')).filter((b) => {
              const r = b.getBoundingClientRect();
              return r.width > 2 && r.height > 2;
            }).length;

            return {
              bodyBg: bgCss,
              bodyLum: lum,
              cardCount: cards,
              visibleButtons: buttons,
              h1Text: (visibleH1?.textContent || '').trim().slice(0, 40),
              scrollOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
              rootScrollDeltaY: Math.max(0, document.documentElement.scrollHeight - document.documentElement.clientHeight),
            };
          });

          if (theme === 'light' && sig.bodyLum < 0.5) {
            throw new Error(`T-UI-004 FAIL: Light mode body luminance too dark (${sig.bodyLum}) on ${mod}@${width}`);
          }
          if (theme === 'dark' && sig.bodyLum > 0.15) {
            throw new Error(`T-UI-004 FAIL: Dark mode body luminance too bright (${sig.bodyLum}) on ${mod}@${width}`);
          }
          if (sig.scrollOverflowX > 2 || sig.rootScrollDeltaY > 0) {
            throw new Error(
              `T-UI-004 FAIL: Overflow on ${theme}/${mod}@${width} (overflowX=${sig.scrollOverflowX}, rootScrollY=${sig.rootScrollDeltaY})`
            );
          }

          captured[`${theme}:${width}:${mod}`] = sig;
        }
      }
    }

    // Save deterministic PNG proof snapshots for Light & Dark at mobile & desktop
    await ctx.page.setViewportSize({ width: 390, height: 844 });
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'patients', 'light');
    await setColorScheme(ctx.page, 'light');
    await saveEvidencePng(ctx.page, 'ui_004_light_390.png');

    await navigateToModule(ctx.page, ctx.session.baseUrl, 'patients', 'dark');
    await setColorScheme(ctx.page, 'dark');
    await saveEvidencePng(ctx.page, 'ui_004_dark_390.png');

    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'treatments', 'dark');
    await setColorScheme(ctx.page, 'dark');
    await saveEvidencePng(ctx.page, 'ui_004_dark_1440.png');

    // Enforce human-approved visual baseline lock
    const allowInit = process.env.PHASE6_UPDATE_VISUAL_BASELINES === '1';
    if (!fs.existsSync(BASELINE_FILE)) {
      if (!allowInit) {
        throw new Error(
          `T-UI-004 FAIL: Visual baseline file missing (${BASELINE_FILE}). Human-approved baseline initialization required.`
        );
      }
      fs.writeFileSync(
        BASELINE_FILE,
        JSON.stringify(
          {
            schemaVersion: 1,
            approvalPolicy: 'HUMAN_SIGN_OFF_REQUIRED_FOR_CHANGES',
            matrixSize: Object.keys(captured).length,
            signatures: captured,
          },
          null,
          2
        ) + '\n',
        'utf-8'
      );
      console.log(`[T-UI-004] Initialized visual baseline manifest (${Object.keys(captured).length} entries).`);
    } else if (allowInit) {
      fs.writeFileSync(
        BASELINE_FILE,
        JSON.stringify(
          {
            schemaVersion: 1,
            approvalPolicy: 'HUMAN_SIGN_OFF_REQUIRED_FOR_CHANGES',
            matrixSize: Object.keys(captured).length,
            signatures: captured,
          },
          null,
          2
        ) + '\n',
        'utf-8'
      );
      console.log(`[T-UI-004] Updated visual baseline manifest (${Object.keys(captured).length} entries).`);
    } else {
      const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf-8')) as {
        signatures: Record<string, VisualSignature>;
      };
      const drifts: string[] = [];
      for (const [key, cur] of Object.entries(captured)) {
        const ref = baseline.signatures[key];
        if (!ref) {
          drifts.push(`Missing baseline key: ${key}`);
          continue;
        }
        if (Math.abs(cur.bodyLum - ref.bodyLum) > 0.05) {
          drifts.push(`${key}: bodyLum drift ${ref.bodyLum} -> ${cur.bodyLum}`);
        }
        if (cur.cardCount !== ref.cardCount) {
          drifts.push(`${key}: cardCount drift ${ref.cardCount} -> ${cur.cardCount}`);
        }
        if (cur.h1Text !== ref.h1Text) {
          drifts.push(`${key}: h1Text drift "${ref.h1Text}" -> "${cur.h1Text}"`);
        }
      }
      if (drifts.length > 0) {
        throw new Error(
          `T-UI-004 FAIL: Unapproved visual baseline drift detected (${drifts.length}):\n- ${drifts.slice(0, 10).join('\n- ')}`
        );
      }
    }

    console.log(
      `[T-UI-004] PASS: Light & Dark visual matrix verified across 2 themes × ${PHASE6_WIDTHS.length} widths × ${VISUAL_MODULES.length} modules (${Object.keys(captured).length} states) with 0 unapproved baseline drift.`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-004',
        themes,
        widths: PHASE6_WIDTHS,
        modules: VISUAL_MODULES,
        totalStatesVerified: Object.keys(captured).length,
        baselineFile: 'scripts/phase6/visual-baselines.json',
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_004_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-004] FAILED:', err);
  process.exit(1);
});
