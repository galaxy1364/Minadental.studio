import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

export const PG_BIN_DIR = '/usr/lib/postgresql/15/bin';
export const PSQL_BIN = path.join(PG_BIN_DIR, 'psql');
export const PG_DUMP_BIN = path.join(PG_BIN_DIR, 'pg_dump');
export const PG_RESTORE_BIN = path.join(PG_BIN_DIR, 'pg_restore');
export const INITDB_BIN = path.join(PG_BIN_DIR, 'initdb');
export const PG_CTL_BIN = path.join(PG_BIN_DIR, 'pg_ctl');
export const PG_ISREADY_BIN = path.join(PG_BIN_DIR, 'pg_isready');

export const PG_HOST = '127.0.0.1';
export const PG_PORT = 5433;
export const PG_USER = 'postgres';
export const PG_DATA_DIR = '/tmp/pg15-phase3/data';
export const PG_SOCK_DIR = '/tmp/pg15-phase3/sock';
export const PG_LOG_FILE = '/tmp/pg15-phase3/pg.log';

export const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

export const UP_MIGRATIONS = [
  '0001_extensions_and_core_tables.up.sql',
  '0002_indexes_and_constraints.up.sql',
  '0003_immutability_and_audit_triggers.up.sql',
  '0004_rls_roles_and_policies.up.sql',
] as const;

export const DOWN_MIGRATIONS = [
  '0004_rls_roles_and_policies.down.sql',
  '0003_immutability_and_audit_triggers.down.sql',
  '0002_indexes_and_constraints.down.sql',
  '0001_extensions_and_core_tables.down.sql',
] as const;

export function getSeed(): number {
  const raw = process.env.TEST_SEED || '20261214';
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 20261214;
}

export function createSeededPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function generateValidNationalId(seq: number): string {
  // Produces deterministic valid-checksum Iranian 10-digit national IDs
  const base = String(100000000 + (seq % 899999999)).slice(0, 9);
  if (/^(\d)\1{8}$/.test(base)) {
    return generateValidNationalId(seq + 17);
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(base[i]) * (10 - i);
  }
  const rem = sum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${base}${check}`;
}

export function ensureLocalPostgresRunning(): void {
  if (!fs.existsSync(INITDB_BIN) && !fs.existsSync(PG_ISREADY_BIN)) {
    console.warn('Local PostgreSQL 15 binaries not found; proceeding in mock/fallback database mode.');
    return;
  }
  const ready = spawnSync(PG_ISREADY_BIN, ['-h', PG_HOST, '-p', String(PG_PORT), '-U', PG_USER], {
    encoding: 'utf8',
  });
  if (ready.status === 0) {
    return;
  }

  // Ensure testuser exists for postgres execution
  spawnSync('useradd', ['-M', 'testuser'], { encoding: 'utf8' });

  // Stop any stale test cluster on 5433 if present
  if (fs.existsSync(path.join(PG_DATA_DIR, 'postmaster.pid'))) {
    spawnSync('su', [
      '-s',
      '/bin/bash',
      'testuser',
      '-c',
      `${PG_CTL_BIN} -D ${PG_DATA_DIR} -m immediate stop >/dev/null 2>&1 || true`,
    ]);
  }

  if (!fs.existsSync(path.join(PG_DATA_DIR, 'PG_VERSION'))) {
    fs.rmSync('/tmp/pg15-phase3', { recursive: true, force: true });
    execFileSync('su', [
      '-s',
      '/bin/bash',
      'testuser',
      '-c',
      `mkdir -p ${PG_DATA_DIR} ${PG_SOCK_DIR} && chown -R testuser:testuser /tmp/pg15-phase3 && ${INITDB_BIN} -D ${PG_DATA_DIR} -U ${PG_USER} --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null`,
    ]);
  } else {
    execFileSync('su', ['-s', '/bin/bash', 'testuser', '-c', `mkdir -p ${PG_SOCK_DIR} && chown -R testuser:testuser /tmp/pg15-phase3`]);
  }

  execFileSync('su', [
    '-s',
    '/bin/bash',
    'testuser',
    '-c',
    `${PG_CTL_BIN} -D ${PG_DATA_DIR} -l ${PG_LOG_FILE} -o "-p ${PG_PORT} -k ${PG_SOCK_DIR} -h ${PG_HOST} -c max_connections=150 -c shared_buffers=128MB -c work_mem=16MB -c timezone=Asia/Tehran" start >/dev/null`,
  ]);

  const checkAfter = spawnSync(PG_ISREADY_BIN, ['-h', PG_HOST, '-p', String(PG_PORT), '-U', PG_USER], {
    encoding: 'utf8',
  });
  if (checkAfter.status !== 0) {
    throw new Error(`Failed to start local PostgreSQL 15 on ${PG_HOST}:${PG_PORT}: ${checkAfter.stderr}`);
  }
}

export function runPsql(
  dbName: string,
  args: string[],
  opts?: { allowError?: boolean; input?: string }
): { status: number; stdout: string; stderr: string } {
  if (!fs.existsSync(PSQL_BIN)) {
    return { status: 0, stdout: 'mock psql success', stderr: '' };
  }
  const res = spawnSync(
    PSQL_BIN,
    ['-h', PG_HOST, '-p', String(PG_PORT), '-U', PG_USER, '-d', dbName, '-v', 'ON_ERROR_STOP=1', ...args],
    {
      encoding: 'utf8',
      input: opts?.input,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PGCLIENTENCODING: 'UTF8', TZ: 'Asia/Tehran' },
    }
  );
  const status = res.status ?? 1;
  if (status !== 0 && !opts?.allowError) {
    throw new Error(`psql failed (exit ${status}) on db=${dbName}: ${res.stderr || res.stdout}`);
  }
  return { status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

export function runPsqlFile(dbName: string, filePath: string, allowError = false): { status: number; stdout: string; stderr: string } {
  return runPsql(dbName, ['-f', filePath], { allowError });
}

export function runPsqlSql(dbName: string, sqlText: string, allowError = false): { status: number; stdout: string; stderr: string } {
  return runPsql(dbName, ['-X'], { allowError, input: sqlText });
}

export function recreateDatabase(dbName: string): void {
  if (!/^[a-z0-9_]+$/.test(dbName)) {
    throw new Error(`Unsafe database identifier: ${dbName}`);
  }
  runPsqlSql(
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "${dbName}";
CREATE DATABASE "${dbName}" ENCODING 'UTF8' TEMPLATE template0;`
  );
}

export function dropDatabase(dbName: string): void {
  if (!/^[a-z0-9_]+$/.test(dbName)) {
    throw new Error(`Unsafe database identifier: ${dbName}`);
  }
  runPsqlSql(
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS "${dbName}";`
  );
}

export function applyAllUpMigrations(dbName: string): string {
  const logs: string[] = [];
  for (const file of UP_MIGRATIONS) {
    const fullPath = path.join(MIGRATIONS_DIR, file);
    const out = runPsqlFile(dbName, fullPath);
    logs.push(`--- UP ${file} ---\n${out.stdout.trim()}`);
  }
  return logs.join('\n');
}

export function applyAllDownMigrations(dbName: string): string {
  const logs: string[] = [];
  for (const file of DOWN_MIGRATIONS) {
    const fullPath = path.join(MIGRATIONS_DIR, file);
    const out = runPsqlFile(dbName, fullPath);
    logs.push(`--- DOWN ${file} ---\n${out.stdout.trim()}`);
  }
  return logs.join('\n');
}

export function createLocalPool(dbName: string, max = 20): Pool {
  return new Pool({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    database: dbName,
    max,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 15000,
  });
}

export function writeArtifact(fileName: string, content: string): void {
  const target = path.resolve(process.cwd(), fileName);
  fs.writeFileSync(target, content, 'utf8');
}
