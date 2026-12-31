// This entry point is used only by the manually provisioned QA service.
import { pathToFileURL } from 'node:url';

export function checkQaConfig(env) {
  const fail = field => { throw new Error('Invalid QA setting: ' + field); };
  if (env.NODE_ENV !== 'production') fail('NODE_ENV');
  if (env.SQL_SSL !== 'true') fail('SQL_SSL');
  if (!['TOMAN', 'IRR'].includes(env.MD_VERIFIED_STORAGE_UNIT)) fail('MD_VERIFIED_STORAGE_UNIT');
  if ((env.STAFF_SESSION_SECRET || '').trim().length < 32) fail('STAFF_SESSION_SECRET');
  const deletionSecret = (env.DELETE_LOCK_SECRET || '').trim();
  if (deletionSecret.length < 32 || deletionSecret === env.STAFF_SESSION_SECRET.trim())
    fail('DELETE_LOCK_SECRET');
  let url;
  try { url = new URL(env.DATABASE_URL); } catch { fail('DATABASE_URL'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.username || !url.password || !url.hostname ||
      !/^\/md_qa[a-z0-9_]*$/.test(url.pathname) ||
      url.search || url.hash || ['localhost','127.0.0.1','[::1]'].includes(url.hostname))
    fail('DATABASE_URL (requires a dedicated md_qa database without query parameters)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    checkQaConfig(process.env);
    await import('./preflight.ts');
  } catch {
    console.error('QA startup denied. Check database, TLS, session secret and verified storage unit.');
    process.exitCode = 1;
  }
}
