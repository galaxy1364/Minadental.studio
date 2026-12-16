/**
 * Phase 0 CI Gate (T-ENV-002): Banned Test Pattern Scanner
 * Rejects skip / only / xit / xdescribe / xtest / fit / fdescribe / @Ignore / test.todo / TODO / FIXME in test files.
 */
import fs from 'node:fs';
import path from 'node:path';

interface PatternRule {
  id: string;
  regex: RegExp;
}

const BANNED_RULES: PatternRule[] = [
  { id: 'SKIP_MODIFIER', regex: /\b(?:it|test|describe)\s*\.\s*skip\b/ },
  { id: 'ONLY_MODIFIER', regex: /\b(?:it|test|describe)\s*\.\s*only\b/ },
  { id: 'TODO_MODIFIER', regex: /\b(?:it|test|describe)\s*\.\s*todo\s*\(/ },
  { id: 'X_PREFIX_SKIP', regex: /\b(?:xit|xdescribe|xtest|fit|fdescribe)\s*\(/ },
  { id: 'AT_IGNORE', regex: /@Ignore\b/ },
  { id: 'TODO_OR_FIXME_MARKER', regex: /(?:\/\/|\/\*|\*)\s*(?:TODO|FIXME)\b/ },
];

function collectTestFiles(rootDir: string): string[] {
  const results: string[] = [];

  const scanDir = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(full);
      } else if (entry.isFile() && /\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) {
        results.push(full);
      }
    }
  };

  // All files under tests/ if present
  scanDir(path.join(rootDir, 'tests'));

  // Test and audit scripts under scripts/ (excluding phase0 pattern-definition gate scripts themselves)
  const scriptsDir = path.join(rootDir, 'scripts');
  if (fs.existsSync(scriptsDir)) {
    for (const entry of fs.readdirSync(scriptsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if (
        /(?:test|audit|verify|suite).*\.(ts|tsx|js|mjs)$/.test(entry.name) &&
        !entry.name.startsWith('check-banned')
      ) {
        results.push(path.join(scriptsDir, entry.name));
      }
    }
  }

  return results.sort();
}

export interface Violation {
  file: string;
  line: number;
  ruleId: string;
  snippet: string;
}

export function scanFilesForBannedPatterns(files: string[], baseDir: string): Violation[] {
  const violations: Violation[] = [];
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx];
      for (const rule of BANNED_RULES) {
        if (rule.regex.test(lineText)) {
          violations.push({
            file: path.relative(baseDir, filePath),
            line: idx + 1,
            ruleId: rule.id,
            snippet: lineText.trim().slice(0, 140),
          });
        }
      }
    }
  }
  return violations;
}

function main() {
  const rootDir = process.cwd();
  const args = process.argv.slice(2);
  const extraFiles: string[] = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--extra-file' && args[i + 1]) {
      extraFiles.push(path.resolve(args[i + 1]));
      i++;
    }
  }

  const files = [...collectTestFiles(rootDir), ...extraFiles];
  if (files.length === 0) {
    console.error('ERROR: No test files discovered to scan.');
    process.exit(1);
  }

  const violations = scanFilesForBannedPatterns(files, rootDir);
  console.log(`Scanned ${files.length} test files. Violations found: ${violations.length}`);

  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`BANNED_PATTERN [${v.ruleId}] ${v.file}:${v.line} -> ${v.snippet}`);
    }
    process.exit(1);
  }

  console.log('PASS: Zero banned test patterns (skip/only/xit/@Ignore/TODO/FIXME) detected.');
}

main();
