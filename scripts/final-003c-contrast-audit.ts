/**
 * FINAL-003C D01 WCAG 2.2 AA Contrast Verification
 * Independently computes contrast ratios for ALL 15 module themes:
 * - textDarkHex on lightHex >= 4.5:1
 * - #FFFFFF on Tailwind badgeBgClass background >= 4.5:1
 */

import assert from 'node:assert/strict';
import { MODULE_THEMES } from '../src/theme/moduleThemes.ts';

const TW_HEX: Record<string, string> = {
  'bg-sky-700': '#0369A1',
  'bg-emerald-700': '#047857',
  'bg-violet-700': '#6D28D9',
  'bg-pink-700': '#BE185D',
  'bg-pink-600': '#DB2777',
  'bg-cyan-700': '#0E7490',
  'bg-green-700': '#15803D',
  'bg-fuchsia-600': '#C026D3',
  'bg-red-700': '#B91C1C',
  'bg-amber-700': '#B45309',
  'bg-purple-700': '#7E22CE',
  'bg-purple-600': '#9333EA',
  'bg-indigo-700': '#4338CA',
};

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
  const cardRatio = ratio(theme.textDarkHex, theme.lightHex);
  const bgToken = theme.badgeBgClass.split(' ').find((c) => c.startsWith('bg-')) || '';
  const bgHex = TW_HEX[bgToken];
  assert.ok(bgHex, `${id}: unmapped badge class ${bgToken}`);
  const btnRatio = ratio('#FFFFFF', bgHex);

  assert.ok(cardRatio >= 4.5, `${id}: card contrast ${cardRatio.toFixed(2)} < 4.5`);
  assert.ok(btnRatio >= 4.5, `${id}: white-on-${bgToken} contrast ${btnRatio.toFixed(2)} < 4.5`);
  passed += 1;
  console.log(`PASS D01-${id}: card=${cardRatio.toFixed(2)}:1 (${theme.textDarkHex}/${theme.lightHex}) | badge=${btnRatio.toFixed(2)}:1 (#FFFFFF/${bgHex} ${bgToken})`);
}

console.log(`\nFINAL-003C D01 CONTRAST SUMMARY: ${passed}/15 themes >= 4.5:1 WCAG 2.2 AA`);
