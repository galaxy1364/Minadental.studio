// Node 22+. Only a project legacy anon JWT is accepted. Never pass a service key.
import assert from 'node:assert/strict';
const token = process.env.MD_SUPABASE_ANON_JWT || '';
const ref = 'kpyvkewtbevtxxhbjofz';
const origin = 'https://summer-berm-f01dl.web.app';
const base = 'https://' + ref + '.supabase.co/functions/v1/md-status/';
if (token.split('.').length !== 3) throw Error('MD_SUPABASE_ANON_JWT required');
const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
if (claims.role !== 'anon' || claims.ref !== ref) throw Error('Expected project anon token');
for (const [route,authorized,expected] of [
  ['health',true,200], ['ready',true,200], ['ready',false,401], ['missing',true,404]
]) {
  const headers = {Origin:origin};
  if (authorized) headers.Authorization='Bearer '+token;
  const response=await fetch(base+route,{headers,redirect:'error',signal:AbortSignal.timeout(20000)});
  assert.equal(response.status,expected);
  if (expected===200) {
    assert.equal(response.headers.get('access-control-allow-origin'),origin);
    assert.deepEqual(await response.json(),{app:'MinaDental',ok:true});
  }
  console.log(route,authorized?'authenticated':'anonymous',response.status);
}
