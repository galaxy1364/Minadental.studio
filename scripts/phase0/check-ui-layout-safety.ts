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

// 5. Lock UnifiedRecordCard (MinaCard) 9-slot deterministic geometry, anti-crowding, and Persian digits
const cardFile = fs.readFileSync(
  path.join(root, 'src/components/UnifiedRecordCard.tsx'),
  'utf8'
);
for (let slot = 1; slot <= 9; slot += 1) {
  if (!cardFile.includes(`data-mina-slot="${slot}"`)) {
    violations.push(`src/components/UnifiedRecordCard.tsx is missing locked geometric slot data-mina-slot="${slot}"`);
  }
}
for (const requiredToken of [
  'h-[44px]',
  'h-[24px]',
  'h-[36px]',
  'tabular-nums',
  'toPersianDigits(resolvedFileNumber)',
  '<bdi dir="ltr"',
]) {
  if (!cardFile.includes(requiredToken)) {
    violations.push(`src/components/UnifiedRecordCard.tsx is missing locked layout token "${requiredToken}"`);
  }
}

// 6. Lock mandatory MinaCard usage across all core record lists (Patients, Treatments, Appointments, Lab, Implants, Finance, Installments, Checks, Debtors, Reminders)
const requiredMinaCardModules: Array<{ file: string; tokens: string[] }> = [
  { file: 'src/modules/PatientsAndTreatmentsModule.tsx', tokens: ['moduleId="patients"', 'moduleId="treatments"'] },
  { file: 'src/modules/AppointmentsAndCalendarModule.tsx', tokens: ['moduleId="appointments"'] },
  { file: 'src/modules/LabAndImplantModule.tsx', tokens: ['moduleId="lab"', 'moduleId="implant"'] },
  {
    file: 'src/modules/FinanceAndRemindersModule.tsx',
    tokens: [
      'moduleId="finance"',
      'moduleId="installments"',
      'moduleId={f.kind}',
      'moduleId="debtors"',
      'moduleId="reminders"',
    ],
  },
];
for (const check of requiredMinaCardModules) {
  const src = fs.readFileSync(path.join(root, check.file), 'utf8');
  for (const tok of check.tokens) {
    if (!src.includes(tok)) {
      violations.push(`${check.file} must render unified MinaCard with ${tok}`);
    }
  }
}

// 7. Anti-Jump Stacked Sheet & Android Chrome Compositor Safety Regression Lock
const glassSheetFile = fs.readFileSync(
  path.join(root, 'src/components/GlassBottomSheet.tsx'),
  'utf8'
);
const glassSheetCodeOnly = glassSheetFile
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/.*$/gm, '');
if (!glassSheetCodeOnly.includes('activeSheetStack') || !glassSheetCodeOnly.includes('data-glass-sheet-topmost')) {
  violations.push('src/components/GlassBottomSheet.tsx must maintain reference-counted activeSheetStack & topmost guard');
}
if (glassSheetCodeOnly.includes('backdrop-blur-2xl')) {
  violations.push('src/components/GlassBottomSheet.tsx must not use backdrop-blur-2xl inside stacked sheets (causes Android Chrome blank body tearing)');
}
if (glassSheetCodeOnly.includes('scale: 0.97')) {
  violations.push('src/components/GlassBottomSheet.tsx must not apply scale: 0.97 Framer Motion transforms to mobile sheet shells');
}

const implantFormFile = fs.readFileSync(
  path.join(root, 'src/modules/lab/ImplantOrderFormSheet.tsx'),
  'utf8'
);
if (implantFormFile.includes('stackLevel={2}')) {
  violations.push('src/modules/lab/ImplantOrderFormSheet.tsx must not open a 3rd-level nested GlassBottomSheet (stackLevel={2})');
}
if (implantFormFile.includes('انتخاب جراحی یا بیومتریال...')) {
  violations.push('src/modules/lab/ImplantOrderFormSheet.tsx must not revert to native <select> dialog for adjunct surgeries');
}

console.log(`UI Layout Safety Gate scanned ${tsxFiles.length} TSX files. Violations: ${violations.length}`);
if (violations.length > 0) {
  for (const v of violations) {
    console.error(`  [FAIL] ${v}`);
  }
  process.exit(1);
}
console.log('PASS: UI layout safety gate passed with 0 violations.');
