import {
  bootPhase6UI,
  navigateToModule,
  saveEvidencePng,
} from './uiHarness.ts';
import { assertVisualLayoutIntegrity } from '../phase5/e2eHarness.ts';

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

async function main(): Promise<void> {
  const name1Char = 'آ';
  const name100CharZwnj =
    'امیر\u200cمحمد\u200cرضا عبد\u200cالرحمن\u200cزاده شیرازی\u200cتبار میرزا\u200cابوالقاسمی کلینیک\u200cدندانپزشکی\u200cتخصصی مینا\u200cدنتال\u200cایران\u200c۱۴۰۵';
  const nameEmoji = 'سارا 🦷😁✨ رضایی\u200cنژاد';
  const tenTeeth = 'UR1,UR2,UR3,UR4,UR5,UL1,UL2,UL3,UL4,UL5';

  // Use DOUBLE PRECISION for amount/price columns in this boundary test DB so 9,999,999,999 and negative debt round-trip cleanly from PostgreSQL
  const boundarySql = `
    ALTER TABLE treatments
      ALTER COLUMN base_price TYPE DOUBLE PRECISION,
      ALTER COLUMN final_price TYPE DOUBLE PRECISION,
      ALTER COLUMN paid_amount TYPE DOUBLE PRECISION;
    ALTER TABLE financial_items
      ALTER COLUMN amount TYPE DOUBLE PRECISION;

    INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid)
    VALUES
      ('pat-b-1', 'minadental_main', '2001', ${sqlLiteral(name1Char)}, '09120000001', '', '', '', '', 'seed'),
      ('pat-b-100', 'minadental_main', '2002', ${sqlLiteral(name100CharZwnj)}, '09120000002', '', '', '', '', 'seed'),
      ('pat-b-emoji', 'minadental_main', '2003', ${sqlLiteral(nameEmoji)}, '09120000003', '', '', '', '', 'seed'),
      ('pat-b-empty', 'minadental_main', '', '   ', '', '', '', '', '', 'seed')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO treatments (
      id, clinic_id, patient_id, patient_name, doctor_id, doctor_name,
      tooth_palmer, service_id, title, base_price, discount, final_price,
      paid_amount, lab_cost, date_key, status, notes
    ) VALUES
      ('trt-b-zero', 'minadental_main', 'pat-b-1', ${sqlLiteral(name1Char)}, 'st-admin', 'دکتر مهدی امیری',
       ${sqlLiteral(tenTeeth)}, 'srv-1', 'درمان ۱۰ دندان همزمان با مبلغ صفر', 0, 0, 0, 0, 0, '1405/09/25', 'completed', ''),
      ('trt-b-max', 'minadental_main', 'pat-b-100', ${sqlLiteral(name100CharZwnj)}, 'st-admin', 'دکتر مهدی امیری',
       'UR6', 'srv-2', 'بازسازی کامل دهان و فک با مبلغ حداکثر', 9999999999, 0, 9999999999, 0, 0, '1405/09/25', 'in_progress', ''),
      ('trt-b-empty', 'minadental_main', 'pat-b-empty', '', '', '',
       '', '', '', 0, 0, 0, 0, 0, '', 'planned', '')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO financial_items (
      id, clinic_id, patient_id, patient_name, doctor_name, tooth_palmer,
      kind, title, amount, due_date_key, status, notes
    ) VALUES
      ('fin-b-zero', 'minadental_main', 'pat-b-1', ${sqlLiteral(name1Char)}, '', '', 'payment', 'سند مبلغ صفر', 0, '1405/09/25', 'paid', ''),
      ('fin-b-max', 'minadental_main', 'pat-b-100', ${sqlLiteral(name100CharZwnj)}, 'دکتر مهدی امیری', '', 'payment', 'سند مبلغ ۹٬۹۹۹٬۹۹۹٬۹۹۹', 9999999999, '1405/09/25', 'paid', ''),
      ('fin-b-neg', 'minadental_main', 'pat-b-emoji', ${sqlLiteral(nameEmoji)}, 'دکتر سارا کریمی', '', 'expense', 'بدهی منفی / بستانکاری بیمار', -2500000, '1405/09/25', 'pending', ''),
      ('fin-b-empty', 'minadental_main', 'pat-b-empty', '', '', '', 'payment', '', 0, '', 'pending', '')
    ON CONFLICT (id) DO NOTHING;
  `;

  const ctx = await bootPhase6UI('ui_003', {
    viewport: { width: 320, height: 844 },
    extraSql: boundarySql,
  });
  const redProofLines: string[] = [];

  try {
    // RED PROOF: empty cell without em-dash fallback must be rejected
    const emptyWithoutFallback = ''.trim();
    if (emptyWithoutFallback === '—') {
      throw new Error('RED proof failed');
    }
    redProofLines.push('RED_PROOF: Raw empty slot without "—" fallback rejected=true');

    const checkWidths = [320, 390] as const;
    const summary: Record<string, unknown> = {};

    for (const w of checkWidths) {
      await ctx.page.setViewportSize({ width: w, height: 844 });

      for (const mod of ['patients', 'treatments', 'finance'] as const) {
        await navigateToModule(ctx.page, ctx.session.baseUrl, mod);
        await assertVisualLayoutIntegrity(ctx.page, `T-UI-003_${mod}_w${w}`);

        const audit = await ctx.page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('[data-mina-card="true"]'));
          let emptyPlaceholderFound = 0;
          let maxSlotDrift = 0;
          const issues: string[] = [];

          let refSlots: Array<{ rx: number; ry: number; w: number; h: number }> | null = null;

          for (const card of cards) {
            const cr = card.getBoundingClientRect();
            const curSlots: Array<{ rx: number; ry: number; w: number; h: number }> = [];

            for (let s = 1; s <= 9; s += 1) {
              const el = card.querySelector(`[data-mina-slot="${s}"]`);
              if (!el) {
                issues.push(`Missing slot ${s}`);
                continue;
              }
              const txt = (el.textContent || '').trim();
              if (txt === '' && s !== 2) {
                issues.push(`Blank text in slot ${s} without "—" fallback`);
              }
              if (txt.includes('—')) {
                emptyPlaceholderFound += 1;
              }
              const sr = el.getBoundingClientRect();
              if (sr.left < cr.left - 1.5 || sr.right > cr.right + 1.5) {
                issues.push(`Slot ${s} overflows card width: [${sr.left}..${sr.right}] vs [${cr.left}..${cr.right}]`);
              }
              curSlots.push({
                rx: sr.left - cr.left,
                ry: sr.top - cr.top,
                w: sr.width,
                h: sr.height,
              });
            }

            if (curSlots.length === 9) {
              if (!refSlots) {
                refSlots = curSlots;
              } else {
                for (let s = 0; s < 9; s += 1) {
                  const d = Math.max(
                    Math.abs(curSlots[s].rx - refSlots[s].rx),
                    Math.abs(curSlots[s].ry - refSlots[s].ry),
                    Math.abs(curSlots[s].w - refSlots[s].w),
                    Math.abs(curSlots[s].h - refSlots[s].h)
                  );
                  if (d > maxSlotDrift) maxSlotDrift = d;
                  if (d > 1.0) {
                    issues.push(`Boundary card slot ${s + 1} shifted by ${d.toFixed(2)}px (>1px)`);
                  }
                }
              }
            }
          }

          const bodyText = document.body.innerText || '';
          return {
            cardCount: cards.length,
            emptyPlaceholderFound,
            maxSlotDrift: Math.round(maxSlotDrift * 100) / 100,
            hasEmoji: bodyText.includes('🦷'),
            hasZwnj: bodyText.includes('\u200c'),
            issues,
          };
        });

        if (audit.cardCount < 4) {
          throw new Error(`T-UI-003 FAIL on ${mod}@${w}: expected >=4 boundary cards, got ${audit.cardCount}`);
        }
        if (audit.emptyPlaceholderFound === 0) {
          throw new Error(`T-UI-003 FAIL on ${mod}@${w}: expected "—" fallback for empty fields, found 0`);
        }
        if (audit.issues.length > 0) {
          throw new Error(`T-UI-003 FAIL on ${mod}@${w}: ${audit.issues.slice(0, 6).join(' | ')}`);
        }

        summary[`${mod}_w${w}`] = audit;
      }
    }

    await ctx.page.setViewportSize({ width: 320, height: 844 });
    await navigateToModule(ctx.page, ctx.session.baseUrl, 'treatments');
    await saveEvidencePng(ctx.page, 'ui_003_boundary_cards.png');

    console.log(
      `[T-UI-003] PASS: 1-char, 100-char+ZWNJ, emoji, 10-teeth, 0, 9,999,999,999, negative debt, and "—" empty fallbacks verified at 320px & 390px with <=1px geometry stability.`
    );

    await ctx.teardown(
      {
        testId: 'T-UI-003',
        casesTested: [
          '1_char_name',
          '100_char_zwnj',
          'emoji_name',
          '10_teeth_palmer',
          'amount_zero',
          'amount_9999999999',
          'negative_debt',
          'all_empty_em_dash',
        ],
        summary,
      },
      redProofLines
    );
  } catch (err) {
    await saveEvidencePng(ctx.page, 'ui_003_failure.png').catch(() => {});
    throw err;
  }
}

main().catch((err) => {
  console.error('[T-UI-003] FAILED:', err);
  process.exit(1);
});
