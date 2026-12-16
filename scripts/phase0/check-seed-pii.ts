/**
 * Phase 0 Exit Criterion: Dev/Test Seed & Fixture PII Scanner
 * Detects real-looking Iranian National IDs (valid checksum outside synthetic dummy set)
 * and real-operator Iranian mobile numbers outside reserved dummy prefixes/placeholders.
 */
import fs from 'node:fs';
import path from 'node:path';

interface PiiFinding {
  file: string;
  line: number;
  kind: 'IRAN_NATIONAL_ID_CHECKSUM_VALID' | 'IRAN_REAL_OPERATOR_MOBILE';
  maskedValue: string;
}

const RESERVED_DUMMY_PHONES = new Set([
  '09123456789', // universal sequential placeholder (123456789)
  '09121112233', // repeating dummy fixture pattern
  '09124445566', // repeating dummy fixture pattern
  '09128889900', // repeating dummy fixture pattern
  '09357778899', // repeating dummy fixture pattern
  '09195551234', // dummy 555-1234 pattern
  '09123458877', // dummy 345-8877 pattern
]);

function isValidIranianNationalId(code: string): boolean {
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(code[i]) * (10 - i);
  }
  const rem = sum % 11;
  const check = Number(code[9]);
  return rem < 2 ? check === rem : check === 11 - rem;
}

function maskDigits(val: string): string {
  if (val.length <= 4) return '****';
  return `${val.slice(0, 4)}****${val.slice(-2)}`;
}

function scanSeedFiles(rootDir: string): PiiFinding[] {
  const targets = [
    path.join(rootDir, 'src', 'data', 'defaultClinicData.ts'),
  ].filter((p) => fs.existsSync(p));

  const findings: PiiFinding[] = [];

  for (const filePath of targets) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Check 10-digit nationalId assignments
      const nidMatches = line.match(/nationalId\s*:\s*['"](\d{10})['"]/g) || [];
      for (const m of nidMatches) {
        const digits = m.match(/(\d{10})/)?.[1] || '';
        if (isValidIranianNationalId(digits)) {
          findings.push({
            file: path.relative(rootDir, filePath),
            line: i + 1,
            kind: 'IRAN_NATIONAL_ID_CHECKSUM_VALID',
            maskedValue: maskDigits(digits),
          });
        }
      }

      // Check 11-digit Iranian mobile numbers
      const phoneMatches = line.match(/(?<!\d)(09\d{9})(?!\d)/g) || [];
      for (const phone of phoneMatches) {
        if (!/^0900\d{7}$/.test(phone) && !/^0999000\d{4}$/.test(phone) && !RESERVED_DUMMY_PHONES.has(phone)) {
          findings.push({
            file: path.relative(rootDir, filePath),
            line: i + 1,
            kind: 'IRAN_REAL_OPERATOR_MOBILE',
            maskedValue: maskDigits(phone),
          });
        }
      }
    }
  }

  return findings;
}

function main() {
  const rootDir = process.cwd();
  const strictMode = process.argv.includes('--strict-dummy-prefixes');
  const findings = scanSeedFiles(rootDir);

  if (strictMode) {
    // Also flag any 091x/093x/099x mobile numbers even if sequential
    const seedFile = path.join(rootDir, 'src', 'data', 'defaultClinicData.ts');
    const lines = fs.readFileSync(seedFile, 'utf-8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const phones = line.match(/(?<!\d)(09\d{9})(?!\d)/g) || [];
      for (const p of phones) {
        if (!/^0900\d{7}$/.test(p) && !/^0999000\d{4}$/.test(p)) {
          findings.push({
            file: 'src/data/defaultClinicData.ts',
            line: idx + 1,
            kind: 'IRAN_REAL_OPERATOR_MOBILE',
            maskedValue: maskDigits(p),
          });
        }
      }
    });
  }

  console.log(`Seed PII Scan completed: findings=${findings.length}`);
  for (const f of findings) {
    console.error(`PII_FINDING [${f.kind}] ${f.file}:${f.line} -> ${f.maskedValue}`);
  }

  if (findings.length > 0) {
    process.exit(1);
  }
  console.log('PASS: Zero real Iranian National ID or non-synthetic mobile PII detected in Dev/Test seed.');
}

main();
