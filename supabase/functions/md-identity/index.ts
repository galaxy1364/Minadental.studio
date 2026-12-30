import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.10.0';
import { project, issuer, projectIdentity } from './claims.ts';

const jwks = createRemoteJWKSet(new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
));
const allowed = new Set(['https://' + project + '.web.app', 'https://' + project + '.firebaseapp.com']);

// No database access, staff lookup, role grant or session issuance.
Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin');
  const headers = new Headers({
    'Cache-Control': 'no-store', 'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  });
  const result = (status: number) => Response.json({
    firebaseIdentityVerified: status === 200, clinicAccessGranted: false
  }, { status, headers });
  if (origin && !allowed.has(origin)) return result(403);
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') return result(405);
  if (new URL(request.url).pathname !== '/md-identity/check') return result(404);
  const header = request.headers.get('authorization') || '';
  if (header.length > 8192 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/i.test(header)) return result(401);
  try {
    const {payload, protectedHeader} = await jwtVerify(header.slice(7), jwks, {
      algorithms: ['RS256'], audience: project, issuer, maxTokenAge: '1h',
      requiredClaims: ['sub','iat','auth_time','exp','role','email','email_verified','firebase']
    });
    if (!protectedHeader.kid || !projectIdentity(payload, Math.floor(Date.now()/1000))) return result(403);
    return result(200);
  } catch {
    return result(401);
  }
});
