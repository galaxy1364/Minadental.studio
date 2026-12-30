// Run only after JOSE signature verification. A match confers no clinic privileges.
export const project = 'summer-berm-f01dl';
export const issuer = 'https://securetoken.google.com/' + project;

export function projectIdentity(p: Record<string, unknown>, now: number): boolean {
  const { sub, exp, iat, auth_time, email, firebase } = p;
  return p.iss === issuer && p.aud === project &&
    typeof sub === 'string' && sub.length > 0 && sub.length <= 128 &&
    typeof exp === 'number' && Number.isSafeInteger(exp) && exp > now &&
    typeof iat === 'number' && Number.isSafeInteger(iat) && iat <= now && exp - iat <= 3600 &&
    typeof auth_time === 'number' && Number.isSafeInteger(auth_time) && auth_time > 0 && auth_time <= iat &&
    p.role === 'authenticated' && p.email_verified === true &&
    typeof email === 'string' && email.trim().length > 0 &&
    typeof firebase === 'object' && firebase !== null &&
    'sign_in_provider' in firebase && firebase.sign_in_provider === 'google.com' && !('tenant' in firebase);
}
