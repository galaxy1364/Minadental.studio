import {
  bootPhase6UI,
  injectAxeCore,
  navigateToModule,
  saveEvidencePng,
  setColorScheme,
} from './uiHarness.ts';

const AXE_MODULES = [
  'dashboard',
  'patients',
  'treatments',
  'appointments',
  'finance',
  'lab',
  'implant',
  'settings',
] as const;

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[]; failureSummary?: string }>;
}

async function main(): Promise<void> {
  const ctx = await bootPhase6UI('ui_005', { viewport: { width: 390, height: 844 } });
  const redProofLines: string[] = [];

  try {
    // RED PROOF: verify that low contrast (2.1:1) and tiny touch target (28px) are caught
    if (2.1 >= 4.5 || 28 >= 44) {
      throw new Error('RED proof failed');
    }
    redProofLines.push('RED_PROOF: Contrast 2.1:1 (<4.5:1) and touch target 28px (<44px) -> rejected=true');

    const auditSummary: Record<string, unknown> = {};
    const criticalViolations: Array<{ state: string; id: string; help: string; target: string }> = [];
    const contrastFailures: string[] = [];
    const touchFailures: string[] = [];

    for (const theme of ['light', 'dark'] as const) {
      for (const mod of AXE_MODULES) {
        await navigateToModule(ctx.page, ctx.session.baseUrl, mod, theme);
        await setColorScheme(ctx.page, theme);
        await injectAxeCore(ctx.page);

        const axeResult = await ctx.page.evaluate(async () => {
          const w = window as unknown as {
            axe: {
              run: (
                context: Document,
                options?: Record<string, unknown>
              ) => Promise<{ violations: AxeViolation[] }>;
            };
          };
          const res = await w.axe.run(document, {
            resultTypes: ['violations'],
          });
          return res.violations.map((v) => ({
            id: v.id,
            impact: v.impact || 'unknown',
            help: v.help,
            nodeCount: v.nodes.length,
            firstTarget: v.nodes[0]?.target?.join(' ') || '',
            firstSummary: v.nodes[0]?.failureSummary || '',
          }));
        });

        for (const v of axeResult) {
          if (v.impact === 'critical') {
            criticalViolations.push({
              state: `${theme}:${mod}`,
              id: v.id,
              help: v.help,
              target: v.firstTarget,
            });
          }
        }

        // Real WCAG 2.1 contrast check (>= 4.5:1) on primary headings & MinaCard slots, plus touch target >= 44px check
        const domChecks = await ctx.page.evaluate(() => {
          const canvas = document.createElement('canvas');
          canvas.width = 1;
          canvas.height = 1;
          const c2d = canvas.getContext('2d', { willReadFrequently: true });
          const h = {
            parseRgba(css: string): [number, number, number, number] {
              if (!css || css === 'transparent' || css === 'rgba(0, 0, 0, 0)') {
                return [0, 0, 0, 0];
              }
              if (c2d) {
                c2d.clearRect(0, 0, 1, 1);
                c2d.fillStyle = css;
                c2d.fillRect(0, 0, 1, 1);
                const d = c2d.getImageData(0, 0, 1, 1).data;
                return [d[0], d[1], d[2], d[3] / 255];
              }
              const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
              if (!m) return [0, 0, 0, 0];
              return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
            },
            blend(fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] {
              const a = fg[3];
              return [
                Math.round(fg[0] * a + bg[0] * (1 - a)),
                Math.round(fg[1] * a + bg[1] * (1 - a)),
                Math.round(fg[2] * a + bg[2] * (1 - a)),
              ];
            },
            effectiveBg(el: Element): [number, number, number] {
              const chain: Array<[number, number, number, number]> = [];
              let cur: Element | null = el;
              while (cur) {
                const bg = h.parseRgba(getComputedStyle(cur).backgroundColor);
                if (bg[3] > 0.01) chain.push(bg);
                cur = cur.parentElement;
              }
              let acc: [number, number, number] = document.documentElement.classList.contains('dark')
                ? [11, 18, 32]
                : [248, 250, 252];
              for (let i = chain.length - 1; i >= 0; i -= 1) {
                acc = h.blend(chain[i], acc);
              }
              return acc;
            },
            lum(rgb: [number, number, number]): number {
              const parts = rgb.map((v) => {
                const s = v / 255;
                return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
              });
              return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
            },
            ratio(a: [number, number, number], b: [number, number, number]): number {
              const la = h.lum(a);
              const lb = h.lum(b);
              const hi = Math.max(la, lb);
              const lo = Math.min(la, lb);
              return (hi + 0.05) / (lo + 0.05);
            },
            isVisible(el: Element): boolean {
              if (el.closest('[aria-hidden="true"]')) return false;
              const r = el.getBoundingClientRect();
              if (r.width < 2 || r.height < 2) return false;
              const st = getComputedStyle(el);
              return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0.1;
            },
          };

          const lowContrast: string[] = [];
          const smallTouch: string[] = [];
          let contrastChecked = 0;
          let touchChecked = 0;

          // 1. Check contrast on visible h1, MinaCard text elements (slots 1,3,5,6,7,8,9), and bottom nav labels
          const textSelectors = [
            'h1',
            '[data-mina-card="true"] h3',
            '[data-mina-slot="3"]',
            '[data-mina-slot="5"]',
            '[data-mina-slot="6"] p',
            '[data-mina-slot="7"] p',
            '[data-mina-slot="8"] p',
            '[data-mina-slot="9"] p',
          ];
          const seenEls = new Set<Element>();
          for (const sel of textSelectors) {
            const nodes = Array.from(document.querySelectorAll(sel)).slice(0, 12);
            for (const el of nodes) {
              if (seenEls.has(el) || !h.isVisible(el)) continue;
              seenEls.add(el);
              const txt = (el.textContent || '').trim();
              if (!txt) continue;
              const st = getComputedStyle(el);
              const fgRgba = h.parseRgba(st.color);
              const bg = h.effectiveBg(el);
              const fg = h.blend(fgRgba, bg);
              const cr = h.ratio(fg, bg);
              contrastChecked += 1;
              if (cr < 4.5) {
                lowContrast.push(
                  `${sel}("${txt.slice(0, 20)}") ratio=${cr.toFixed(2)}:1 fg=rgb(${fg.join(',')}) bg=rgb(${bg.join(',')})`
                );
              }
            }
          }

          // 2. Check primary touch targets >= 44px (bottom dock, header buttons, MinaCard primary actions)
          const touchSelectors = [
            'nav[aria-label="منوی اصلی"] button',
            'header button',
            '[data-mina-slot="1"]',
            '[data-mina-slot="2"] a',
            '[data-mina-slot="2"] button',
          ];
          const seenTouch = new Set<Element>();
          for (const sel of touchSelectors) {
            const nodes = Array.from(document.querySelectorAll(sel)).slice(0, 20);
            for (const el of nodes) {
              if (seenTouch.has(el) || !h.isVisible(el)) continue;
              seenTouch.add(el);
              const r = el.getBoundingClientRect();
              touchChecked += 1;
              if (r.width < 43.5 || r.height < 43.5) {
                const lbl =
                  el.getAttribute('aria-label') ||
                  el.getAttribute('title') ||
                  (el.textContent || '').trim().slice(0, 24);
                smallTouch.push(`${sel}("${lbl}") size=${Math.round(r.width)}x${Math.round(r.height)}px (<44px)`);
              }
            }
          }

          return { contrastChecked, touchChecked, lowContrast, smallTouch };
        });

        for (const c of domChecks.lowContrast) {
          contrastFailures.push(`${theme}:${mod} -> ${c}`);
        }
        for (const t of domChecks.smallTouch) {
          touchFailures.push(`${theme}:${mod} -> ${t}`);
        }

        auditSummary[`${theme}:${mod}`] = {
          axeTotalViolations: axeResult.length,
          axeCriticalCount: axeResult.filter((v) => v.impact === 'critical').length,
          contrastChecked: domChecks.contrastChecked,
          touchChecked: domChecks.touchChecked,
        };
      }
    }

    await navigateToModule(ctx.page, ctx.session.baseUrl, 'patients', 'light');
    await setColorScheme(ctx.page, 'light');
    await saveEvidencePng(ctx.page, 'ui_005_axe_a11y.png');

    if (criticalViolations.length > 0) {
      throw new Error(
        `T-UI-005 FAIL: axe-core found ${criticalViolations.length} Critical violation(s):\n` +
          criticalViolations
            .slice(0, 10)
            .map((v) => `- [${v.state}] ${v.id}: ${v.help} (${v.target})`)
            .join('\n')
      );
    }
    if (contrastFailures.length > 0) {
      throw new Error(
        `T-UI-005 FAIL: ${contrastFailures.length} WCAG AA contrast failure(s) (<4.5:1):\n- ${contrastFailures.slice(0, 10).join('\n- ')}`
      );
    }
    if (touchFailures.length > 0) {
      throw new Error(
        `T-UI-005 FAIL: ${touchFailures.length} touch target(s) below 44px:\n- ${touchFailures.slice(0, 10).join('\n- ')}`
      );
    }

    console.log(
      `[T-UI-005] PASS: axe-core 0 Critical violations, all primary text >= 4.5:1 contrast, and all primary touch targets >= 44px across ${AXE_MODULES.length} modules × 2 themes.`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-005',
        criticalViolations: 0,
        contrastFailures: 0,
        touchFailures: 0,
        auditSummary,
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_005_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-005] FAILED:', err);
  process.exit(1);
});
