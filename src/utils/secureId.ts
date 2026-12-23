/**
 * Cryptographically strong ID, token, and numeric code helpers
 * shared across browser client and Node.js server runtimes.
 */

export function secureRandomToken(length = 8): string {
  const safeLen = Math.max(4, Math.min(64, Math.floor(length)));
  if (typeof globalThis.crypto?.randomUUID === 'function' && safeLen >= 8 && safeLen <= 32) {
    return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, safeLen);
  }
  const bytes = new Uint8Array(safeLen);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random generator unavailable in current runtime');
  }
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < safeLen; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function securePrefixedId(prefix: string, tokenLength = 8): string {
  return `${prefix}-${Date.now().toString(36)}-${secureRandomToken(tokenLength)}`;
}

export function secureRandomDigits(digitCount: number): string {
  const count = Math.max(1, Math.min(12, Math.floor(digitCount)));
  const arr = new Uint32Array(1);
  if (typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw new Error('Secure random generator unavailable in current runtime');
  }
  globalThis.crypto.getRandomValues(arr);
  const min = 10 ** (count - 1);
  const range = 9 * min;
  return String(min + (arr[0] % range));
}
