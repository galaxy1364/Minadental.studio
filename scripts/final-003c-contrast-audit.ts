/**
 * FINAL-003C / RC01 D01 WCAG Contrast Verification
 * Independently computes contrast ratios for ALL 15 module themes:
 * - badgeBgClass (textDarkHex on lightHex) >= 6.4:1
 * - accentBgClass (#FFFFFF on textDarkHex) >= 7.0:1 (WCAG AAA)
 * - hover (#FFFFFF on #0F172A) >= 17.0:1
 */

import assert from 'node:assert/strict';
import { MODULE_THEMES } from '../src/theme/moduleThemes.ts';

function lum(hex: string): number {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(clean.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fg: string, bg: string): number {
  const l1 = lum(fg);
  const l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

let passed = 0;
for (const [id, theme] of Object.entries(MODULE_THEMES)) {
  const badgeMatch = /bg-\[(#[0-9A-Fa-f]{6})\]\s+text-\[(#[0-9A-Fa-f]{6})\]/.exec(theme.badgeBgClass);
  assert.ok(badgeMatch, `${id}: unexpected badgeBgClass ${theme.badgeBgClass}`);
  const badgeRatio = ratio(badgeMatch[2], badgeMatch[1]);

  const btnMatch = /bg-\[(#[0-9A-Fa-f]{6})\]\s+hover:bg-\[(#[0-9A-Fa-f]{6})\]\s+text-white/.exec(theme.accentBgClass);
  assert.ok(btnMatch, `${id}: unexpected accentBgClass ${theme.accentBgClass}`);
  const btnRatio = ratio('#FFFFFF', btnMatch[1]);
  const hoverRatio = ratio('#FFFFFF', btnMatch[2]);

  assert.ok(badgeRatio >= 6.4, `${id}: badge contrast ${badgeRatio.toFixed(2)} < 6.4`);
  assert.ok(btnRatio >= 7.0, `${id}: button contrast ${btnRatio.toFixed(2)} < 7.0`);
  assert.ok(hoverRatio >= 17.0, `${id}: hover contrast ${hoverRatio.toFixed(2)} < 17.0`);
  passed += 1;
  console.log(
    `PASS D01-${id}: badge=${badgeRatio.toFixed(2)}:1 | button=${btnRatio.toFixed(2)}:1 | hover=${hoverRatio.toFixed(2)}:1`
  );
}

console.log(`\nRC01 D01 CONTRAST SUMMARY: ${passed}/15 themes PASS (badge>=6.4, button>=7.0, hover>=17.0)`);
