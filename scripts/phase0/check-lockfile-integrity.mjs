import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function checkLockfileIntegrity(repoRoot, expectedSha256 = null) {
  // 1. Must be tracked in git (rejects missing or untracked lockfile — T01, T02)
  execFileSync('git', ['ls-files', '--error-unmatch', 'package-lock.json'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // 2. Must exist and be non-empty
  const lockPath = path.join(repoRoot, 'package-lock.json');
  const pkgPath = path.join(repoRoot, 'package.json');
  const lockBytes = fs.readFileSync(lockPath);
  if (lockBytes.length === 0) {
    throw new Error('LOCKFILE_EMPTY');
  }

  // 3. Must match committed HEAD cleanly (T03)
  execFileSync('git', ['diff', '--exit-code', 'HEAD', '--', 'package.json', 'package-lock.json'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // 4. Root package.json dependencies must match package-lock.json root entry (T04)
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const lock = JSON.parse(lockBytes.toString('utf8'));
  const rootPkg = lock?.packages?.[''];
  if (!rootPkg || typeof rootPkg !== 'object') {
    throw new Error('LOCKFILE_INVALID_ROOT');
  }
  for (const section of ['dependencies', 'devDependencies']) {
    const a = pkg[section] || {};
    const b = rootPkg[section] || {};
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      if (a[k] !== b[k]) {
        throw new Error(`LOCKFILE_MISMATCH:${section}.${k}`);
      }
    }
  }

  const sha256 = createHash('sha256').update(lockBytes).digest('hex');
  if (expectedSha256 && sha256 !== expectedSha256) {
    throw new Error('LOCKFILE_SHA256_CHANGED');
  }
  return { sha256, bytes: lockBytes.length };
}

const isCli = import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const args = process.argv.slice(2);
  const expIdx = args.indexOf('--expected-sha256');
  const expected = expIdx !== -1 ? args[expIdx + 1] : null;
  const { sha256, bytes } = checkLockfileIntegrity(process.cwd(), expected);
  console.log(`lockfile_sha256=${sha256}`);
  console.log(`lockfile_bytes=${bytes}`);
}
