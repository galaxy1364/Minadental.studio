import test from 'node:test';
import assert from 'node:assert/strict';
import { publicReleaseMetadata } from '../src/lib/publicReleaseMetadata.mjs';

test('removes credentials and unknown fields including nested credential fields', () => {
  const data = publicReleaseMetadata({ app: 'MinaDental', version: '1.2.0', masterSigningCredentials: { signingSeedSecret: 'test-secret' }, androidApkSigning: { packageId: 'ir.minadental.app', password: 'test-secret' }, iosIpaSigning: { privateKey: 'test-secret' }, artifactSha256Checksums: { 'package.json': 'a'.repeat(64), secret: 'b'.repeat(64) }, nativeBinaryVerified: true });
  assert.equal(data.androidApkSigning.packageId, 'ir.minadental.app');
  assert.equal(data.nativeBinaryVerified, false);
  assert.equal(data.metadataOnly, true);
  assert.equal(data.artifactSha256Checksums['package.json'], 'a'.repeat(64));
  assert.equal(data.artifactSha256Checksums.secret, undefined);
  assert.ok(!JSON.stringify(data).includes('test-secret'));
  assert.ok(!Object.hasOwn(data, 'masterSigningCredentials'));
});
test('rejects invalid input and discards non-scalar field values', () => {
  assert.equal(publicReleaseMetadata(null), null);
  assert.equal(publicReleaseMetadata([]), null);
  assert.equal(publicReleaseMetadata('bad'), null);
  const data = publicReleaseMetadata({ version: { password: 'test-secret' }, androidApkSigning: ['test-secret'], artifactSha256Checksums: { 'package.json': 'invalid' } });
  assert.equal(data.version, undefined);
  assert.deepEqual(data.androidApkSigning, {});
  assert.deepEqual(data.artifactSha256Checksums, {});
});
