// Client-side cryptographic helpers for Admin Delete-Lock & memory-only unlock tokens.
// Passwords are NEVER hardcoded and NEVER stored in plaintext or localStorage.

let inMemoryDeleteUnlockToken = '';
let inMemoryDeleteUnlockExpiresAtMs = 0;

export function generateSaltHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashDeletePasscodeClient(password: string, saltHex: string): Promise<string> {
  const normalized = password.trim();
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(normalized),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function verifyDeletePasscodeClient(
  password: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!password.trim() || !saltHex || !expectedHashHex) return false;
  const derived = await hashDeletePasscodeClient(password, saltHex);
  return constantTimeEqualHex(derived, expectedHashHex);
}

export function setMemoryDeleteUnlockToken(token: string, expiresAtMs: number): void {
  inMemoryDeleteUnlockToken = token;
  inMemoryDeleteUnlockExpiresAtMs = expiresAtMs;
}

export function getMemoryDeleteUnlockToken(): string {
  if (!inMemoryDeleteUnlockToken || Date.now() >= inMemoryDeleteUnlockExpiresAtMs) {
    inMemoryDeleteUnlockToken = '';
    inMemoryDeleteUnlockExpiresAtMs = 0;
    return '';
  }
  return inMemoryDeleteUnlockToken;
}

export function clearMemoryDeleteUnlockToken(): void {
  inMemoryDeleteUnlockToken = '';
  inMemoryDeleteUnlockExpiresAtMs = 0;
}
