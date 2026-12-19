/**
 * Phase 0 Static Code Quality & Hardening Ratchet Gate
 * Zero-dependency companion to `tsc --noEmit` (TypeScript 7) and ESLint 10.
 * Prevents regressions in security, localization, accessibility, and non-blocking server I/O.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

interface Violation {
  rule: string;
  file: string;
  line: number;
  snippet: string;
}

function walkFiles(dir: string, exts: RegExp, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      walkFiles(full, exts, out);
    } else if (exts.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const sourceFiles = [
  ...walkFiles(path.join(ROOT, 'src'), /\.(ts|tsx)$/),
  path.join(ROOT, 'server.ts'),
];

const lineChecks: Array<{
  rule: string;
  pattern: RegExp;
  scope?: (relPath: string) => boolean;
}> = [
  { rule: 'NO_SUB_10PX_TEXT', pattern: /text-\[(?:[0-9](?:\.\d+)?)px\]/ },
  { rule: 'NO_EN_US_LOCALE_STRING', pattern: /toLocaleString\(\s*['"]en-US['"]\s*\)/ },
  { rule: 'NO_FA_IR_LOCALE_TIME', pattern: /toLocaleTimeString\(\s*['"]fa-IR['"]/ },
  { rule: 'NO_TS_IGNORE', pattern: /@ts-(?:ignore|expect-error)\b/ },
  { rule: 'NO_DANGEROUS_HTML', pattern: /dangerouslySetInnerHTML|\.innerHTML\b/ },
  { rule: 'NO_EVAL', pattern: /\beval\s*\(|new\s+Function\s*\(/ },
  { rule: 'NO_WINDOW_DIALOG', pattern: /\bwindow\.(?:alert|confirm|prompt|open)\s*\(/ },
  {
    rule: 'NO_SYNC_EXEC_OR_GZIP_SERVER',
    pattern: /\b(?:execSync|execFileSync|gzipSync)\s*\(/,
    scope: (rel) => rel === 'server.ts' || rel.startsWith('src/server/'),
  },
  {
    rule: 'NO_BANNED_UI_HYPE',
    pattern: /فوق\s*هوشمند|فوق‌هوشمند|فوق\s*پیشرفته|فوق‌پیشرفته|صفر تا صد|۳۶۰ درجه/,
    scope: (rel) => rel.startsWith('src/components/') || rel.startsWith('src/modules/'),
  },
  {
    rule: 'NO_DEFERRED_MARKERS',
    pattern: /\b(?:TODO|FIXME|HACK|XXX)\b/,
  },
];

const violations: Violation[] = [];

for (const absPath of sourceFiles) {
  const relPath = path.relative(ROOT, absPath).split(path.sep).join('/');
  const content = fs.readFileSync(absPath, 'utf8');
  const lines = content.split('\n');

  for (const check of lineChecks) {
    if (check.scope && !check.scope(relPath)) continue;
    lines.forEach((line, idx) => {
      if (check.pattern.test(line)) {
        violations.push({
          rule: check.rule,
          file: relPath,
          line: idx + 1,
          snippet: line.trim().slice(0, 120),
        });
      }
    });
  }

  if (relPath.endsWith('.tsx')) {
    const blankTargetMatches = content.matchAll(/<a\b[\s\S]*?target\s*=\s*["']_blank["'][\s\S]*?>/g);
    for (const m of blankTargetMatches) {
      const tag = m[0];
      if (!/rel\s*=\s*["'][^"']*\bnoopener\b[^"']*["']/.test(tag)) {
        const line = content.slice(0, m.index ?? 0).split('\n').length;
        violations.push({
          rule: 'TARGET_BLANK_REQUIRES_NOOPENER',
          file: relPath,
          line,
          snippet: tag.replace(/\s+/g, ' ').slice(0, 120),
        });
      }
    }

    const imgMatches = content.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/g);
    for (const m of imgMatches) {
      const tag = m[0];
      if (!/\balt\s*=/.test(tag)) {
        const line = content.slice(0, m.index ?? 0).split('\n').length;
        violations.push({
          rule: 'IMG_REQUIRES_ALT',
          file: relPath,
          line,
          snippet: tag.replace(/\s+/g, ' ').slice(0, 120),
        });
      }
    }
  }
}

console.log(`Code Quality Gate scanned ${sourceFiles.length} TS/TSX files. Violations: ${violations.length}`);
if (violations.length > 0) {
  for (const v of violations.slice(0, 30)) {
    console.error(`  [${v.rule}] ${v.file}:${v.line} -> ${v.snippet}`);
  }
  process.exit(1);
}
console.log('PASS: Code quality, security, accessibility, and localization ratchet passed with 0 violations.');
