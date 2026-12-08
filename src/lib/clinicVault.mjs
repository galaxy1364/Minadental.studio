// Web Crypto only. The passphrase and derived non-extractable key are never persisted.
// The scope and logical record key are authenticated, preventing ciphertext substitution.
const VERSION = 1;
const ITERATIONS = 600000;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
function cryptoApi() {
  if (!globalThis.crypto?.subtle) throw new Error('VAULT_WEB_CRYPTO_REQUIRED');
  return globalThis.crypto;
}
function bytes(n) { return cryptoApi().getRandomValues(new Uint8Array(n)); }
function asBytes(value, length) {
  if (!(value instanceof Uint8Array) || (length !== undefined && value.length !== length)) throw new Error('VAULT_INVALID_FORMAT');
  return value;
}
function aad(scope, recordKey) { return encoder.encode(JSON.stringify(['MinaDental', VERSION, scope, recordKey])); }
export async function deriveVaultKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || Array.from(passphrase).length < 12) throw new Error('VAULT_PASSPHRASE_TOO_SHORT');
  const subtle = cryptoApi().subtle;
  const material = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: asBytes(salt, 16), iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export function isVaultEnvelope(value) { return value?.format === 'minadental-vault' && value?.version === VERSION; }
export async function sealVaultRecord(key, scope, recordKey, value) {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error('VAULT_INVALID_VALUE');
  const iv = bytes(12);
  const cipher = await cryptoApi().subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(scope, recordKey), tagLength: 128 }, key, encoder.encode(serialized));
  return { format: 'minadental-vault', version: VERSION, iv, cipher: new Uint8Array(cipher) };
}
export async function openVaultRecord(key, scope, recordKey, envelope) {
  if (!isVaultEnvelope(envelope)) throw new Error('VAULT_INVALID_FORMAT');
  const plain = await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: asBytes(envelope.iv, 12), additionalData: aad(scope, recordKey), tagLength: 128 }, key, asBytes(envelope.cipher));
  return JSON.parse(decoder.decode(plain));
}
export async function createVaultHeader(passphrase, scope) {
  const salt = bytes(16);
  const key = await deriveVaultKey(passphrase, salt);
  const verifier = await sealVaultRecord(key, scope, '__vault_verifier__', 'minadental-vault-check-v1');
  return { header: { version: VERSION, iterations: ITERATIONS, salt, verifier }, key };
}
export async function unlockVaultHeader(passphrase, scope, header) {
  if (header?.version !== VERSION || header?.iterations !== ITERATIONS) throw new Error('VAULT_UNSUPPORTED_HEADER');
  const key = await deriveVaultKey(passphrase, header.salt);
  if (await openVaultRecord(key, scope, '__vault_verifier__', header.verifier) !== 'minadental-vault-check-v1') throw new Error('VAULT_VERIFICATION_FAILED');
  return key;
}

/** A separately derived non-extractable HMAC key for private exact-match indexes. */
export async function deriveVaultIndexKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || Array.from(passphrase).length < 12) throw new Error('VAULT_PASSPHRASE_TOO_SHORT');
  const subtle = cryptoApi().subtle;
  const domainSalt = new Uint8Array(16 + encoder.encode('minadental-index-v1').length);
  domainSalt.set(asBytes(salt, 16));
  domainSalt.set(encoder.encode('minadental-index-v1'), 16);
  const material = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: domainSalt, iterations: ITERATIONS }, material, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
}
export async function privateIndexToken(key, scope, kind, value) {
  const digest = await cryptoApi().subtle.sign('HMAC', key, encoder.encode(JSON.stringify(['MinaDental-index-v1', scope, kind, value])));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
