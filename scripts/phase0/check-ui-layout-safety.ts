import fs from 'node:fs';
import path from 'node:path';

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsx(full, out);
    } else if (full.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

const root = process.cwd();
const violations: string[] = [];

// 1. Verify base CSS safeguards exist in src/index.css
const indexCss = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
if (!indexCss.includes('min-width: 0;') || !indexCss.includes('.grid > *')) {
  violations.push('src/index.css is missing base min-width: 0 safeguards for form controls / .grid > *');
}

// 2. Verify no flex-1 form control is missing min-w-0
const tsxFiles = walkTsx(path.join(root, 'src'));
for (const file of tsxFiles) {
  const rel = path.relative(root, file);
  const content = fs.readFileSync(file, 'utf8');
  const tagRe = /<(input|select|textarea)\b[\s\S]*?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(content)) !== null) {
    const tagText = match[0];
    if (/\bflex-1\b/.test(tagText) && !/\bmin-w-0\b/.test(tagText)) {
      const lineNum = content.slice(0, match.index).split('\n').length;
      violations.push(`${rel}:${lineNum} flex-1 form control missing min-w-0`);
    }
  }
}

// 3. Verify VoiceDictationButton renders errorMsg as floating popover (absolute) not inline
const voiceFile = fs.readFileSync(
  path.join(root, 'src/components/VoiceDictationButton.tsx'),
  'utf8'
);
if (!voiceFile.includes('absolute top-full') || !voiceFile.includes('shrink-0')) {
  violations.push('src/components/VoiceDictationButton.tsx must render errorMsg in an absolute popover with shrink-0 wrapper');
}

// 4. Verify ModulePageShell has no redundant "بستن صفحه" button
const shellFile = fs.readFileSync(
  path.join(root, 'src/components/ModulePageShell.tsx'),
  'utf8'
);
if (shellFile.includes('aria-label="بستن صفحه"')) {
  violations.push('src/components/ModulePageShell.tsx still contains redundant "بستن صفحه" button');
}

console.log(`UI Layout Safety Gate scanned ${tsxFiles.length} TSX files. Violations: ${violations.length}`);
if (violations.length > 0) {
  for (const v of violations) {
    console.error(`  [FAIL] ${v}`);
  }
  process.exit(1);
}
console.log('PASS: UI layout safety gate passed with 0 violations.');
