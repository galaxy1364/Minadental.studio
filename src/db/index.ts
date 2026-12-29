import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = process.env.DATABASE_URL?.trim() || undefined;
    const targetHost = process.env.SQL_HOST || connectionString || '';
    const isLocalHost =
      targetHost === 'localhost' ||
      targetHost === '127.0.0.1' ||
      targetHost.includes('@localhost') ||
      targetHost.includes('@127.0.0.1') ||
      targetHost.startsWith('/');
    const wantsSsl =
      process.env.SQL_SSL === 'true' ||
      process.env.PGSSLMODE === 'require' ||
      (Boolean(connectionString) && !isLocalHost);
    const isSupabasePooler = targetHost.includes('pooler.supabase.com');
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
      ...(wantsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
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
