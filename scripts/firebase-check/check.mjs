export async function checkIdentity(user, request = fetch) {
  const token = await user.getIdTokenResult(true);
  if (token.signInProvider !== 'google.com' || token.claims.email_verified !== true) return 'ACCOUNT';
  if (token.claims.role !== 'authenticated') return 'ROLE';
  if (token.claims.aud !== 'summer-berm-f01dl' || token.claims.iss !== 'https://securetoken.google.com/summer-berm-f01dl') return 'PROJECT';
  if (!token.token) return 'ACCOUNT';
  const response = await request('https://kpyvkewtbevtxxhbjofz.supabase.co/functions/v1/md-identity/check', {
    method: 'GET', credentials:'omit', cache:'no-store', redirect:'error',
    referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000),
    headers:{ Authorization:'Bearer '+token.token }
  });
  if (response.status === 401) return 'GATEWAY';
  if (response.status === 403) return 'DENIED';
  if (response.status !== 200) return 'FAILED';
  const data = await response.json();
  return data?.firebaseIdentityVerified === true && data?.clinicAccessGranted === false ? 'OK' : 'FAILED';
}
