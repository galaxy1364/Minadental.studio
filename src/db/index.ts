import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

// pg connection-string SSL parameters override Pool.ssl. Normalize the
// supported modes before passing the URL to pg, and never log its contents.
export function databaseTransport(env: NodeJS.ProcessEnv) {
  const raw = env.DATABASE_URL?.trim();
  let uri: URL | undefined;
  if (raw) {
    try {
      uri = new URL(raw);
    } catch {
      throw new Error('Invalid DATABASE_URL');
    }
    if (!['postgres:', 'postgresql:'].includes(uri.protocol) || !uri.hostname ||
        uri.searchParams.has('host') || uri.searchParams.has('hostaddr')) {
      throw new Error('Expected a PostgreSQL URL with a single host');
    }
  }
  const host = (uri?.hostname || env.SQL_HOST || env.PGHOST || 'localhost').toLowerCase();
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host) || host.startsWith('/');
  const mode = uri?.searchParams.get('sslmode') || env.PGSSLMODE;
  const sslFlag = uri?.searchParams.get('ssl');
  if (uri) {
    for (const key of ['sslkey', 'sslcert', 'sslrootcert']) {
      if (uri.searchParams.has(key)) throw new Error('Use SQL_CA_FILE for the server CA and remove URL certificate options');
    }
    uri.searchParams.delete('sslmode');
    uri.searchParams.delete('ssl');
  }
  const useTls = !local || env.SQL_SSL === 'true' || Boolean(mode && mode !== 'disable') ||
    sslFlag === 'true' || sslFlag === '1';
  // Optional PEM bundle mounted on the server. Otherwise use Node's trusted roots.
  const caPath = env.SQL_CA_FILE?.trim();
  const ssl = useTls ? {
    rejectUnauthorized: true,
    ...(caPath ? { ca: readFileSync(caPath, 'utf8') } : {}),
  } : false;
  return { connectionString: uri?.href, ssl, isSupabasePooler: host.endsWith('.pooler.supabase.com') };
}

export const createPool = () => {
  if (!global._postgresPool) {
    const { connectionString, ssl, isSupabasePooler } = databaseTransport(process.env);
    const configuredMax = process.env.SQL_POOL_MAX ? Number(process.env.SQL_POOL_MAX) : NaN;
    const poolMax =
      Number.isFinite(configuredMax) && configuredMax >= 1 && configuredMax <= 100
        ? Math.floor(configuredMax)
        : isSupabasePooler
        ? 10
        : 20;
    global._postgresPool = new Pool({
      ...(connectionString
        ? { connectionString }
        : {
            host: process.env.SQL_HOST,
            port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : undefined,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
          }),
      ssl,
      max: poolMax,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 20000,
      statement_timeout: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const msg = String(err?.message || '');
      const code = String(err?.code || '');
      const isTransientIdleDrop =
        /Connection terminated unexpectedly/i.test(msg) ||
        /terminating connection/i.test(msg) ||
        /server closed the connection unexpectedly/i.test(msg) ||
        code === 'ECONNRESET' ||
        code === 'EPIPE' ||
        code === 'ETIMEDOUT' ||
        code === '57P01' ||
        code === '57P02' ||
        code === '57P03';
      if (isTransientIdleDrop) {
        // Cloud SQL scale-to-zero / proxy idle disconnect: pg.Pool automatically evicts this idle client and reconnects on next query.
        return;
      }
      console.warn('SQL pool client error:', msg || code || 'unknown');
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
