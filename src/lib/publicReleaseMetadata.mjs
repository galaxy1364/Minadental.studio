// Public release metadata is not evidence of native APK/IPA signing.
const scalar = (value) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null;
function pick(source, keys) {
  const result = {};
  if (!source || typeof source !== 'object' || Array.isArray(source)) return result;
  for (const key of keys) {
    if (Object.hasOwn(source, key) && scalar(source[key])) result[key] = source[key];
  }
  return result;
}
export function publicReleaseMetadata(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const result = pick(source, ['app', 'version', 'apkVersionCode', 'ipaBuildNumber', 'signedAt', 'authority', 'signatureHmacSha256']);
  result.androidApkSigning = pick(source.androidApkSigning, ['packageId', 'keyAlias', 'scheme', 'sha256CertFingerprint']);
  result.iosIpaSigning = pick(source.iosIpaSigning, ['bundleId', 'teamId', 'provisioningProfileUuid', 'scheme', 'sha256CertFingerprint']);
  result.artifactSha256Checksums = {};
  for (const [file, hash] of Object.entries(source.artifactSha256Checksums || {})) {
    if (/^(package\.json|twa-manifest\.json|ios-ipa-manifest\.json|capacitor\.config\.json|public\/(version\.json|\.well-known\/assetlinks\.json|\.well-known\/apple-app-site-association|MinaDental-iOS-Signed\.mobileconfig)|dist\/(manifest\.webmanifest|index\.html))$/.test(file) && typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash)) {
      result.artifactSha256Checksums[file] = hash;
    }
  }
  result.metadataOnly = true;
  result.nativeBinaryVerified = false;
  return result;
}
