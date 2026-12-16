/**
 * Official Node.js 22 Built-In V8 Coverage Report Runner for Phase 2
 * Runs `node --test --experimental-test-coverage --import tsx scripts/phase2/domain-coverage.test.ts`
 * and saves the exact, unmodified Node V8 coverage table to docs/coverage/phase2-v8-coverage.txt.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const res = spawnSync(
  'node',
  ['--test', '--experimental-test-coverage', '--import', 'tsx', 'scripts/phase2/domain-coverage.test.ts'],
  { cwd: rootDir, encoding: 'utf-8', timeout: 60_000 }
);

const output = `${res.stdout || ''}${res.stderr ? `\n${res.stderr}` : ''}`;
const outDir = path.join(rootDir, 'docs/coverage');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'phase2-v8-coverage.txt');
fs.writeFileSync(outFile, output, 'utf-8');
console.log(output);

if (res.status !== 0) {
  process.exit(res.status ?? 1);
}
