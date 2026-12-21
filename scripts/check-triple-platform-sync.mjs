import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

function readJson(relPath) {
  const full = path.resolve(root, relPath);
  if (!fs.existsSync(full)) {
    errors.push(`MISSING_FILE: ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf-8'));
  } catch (err) {
    errors.push(`INVALID_JSON: ${relPath} (${err instanceof Error ? err.message : String(err)})`);
    return null;
  }
}

function assertEqual(label, actual, expected) {
  if (actual !== expected) {
    errors.push(`DRIFT: ${label} expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)}`);
  }
}

const pkg = readJson('package.json');
const pubVersion = readJson('public/version.json');
const distVersion = readJson('dist/version.json');

const twaRoot = readJson('twa-manifest.json');
const twaPub = readJson('public/twa-manifest.json');
const twaDist = readJson('dist/twa-manifest.json');

const ipaRoot = readJson('ios-ipa-manifest.json');
const ipaPub = readJson('public/ios-ipa-manifest.json');
const ipaDist = readJson('dist/ios-ipa-manifest.json');

const capRoot = readJson('capacitor.config.json');
const capPub = readJson('public/capacitor.config.json');
const capDist = readJson('dist/capacitor.config.json');

const sigPub = readJson('public/RELEASE_SIGNATURE.json');
const sigDist = readJson('dist/RELEASE_SIGNATURE.json');
const masterPub = readJson('public/MinaDental-Master-Signing-Key.json');
const masterDist = readJson('dist/MinaDental-Master-Signing-Key.json');

const apiManifestsPub = readJson('public/api/platform/manifests');
const apiManifestsDist = readJson('dist/api/platform/manifests');

if (pkg && pubVersion) {
  const expectedVersion = String(pkg.version || '');
  const expectedCode = Number(pubVersion.versionCode);
  const expectedBuildTime = String(pubVersion.buildTime || '');

  if (!expectedVersion) errors.push('INVALID: package.json version is empty');
  if (!Number.isInteger(expectedCode) || expectedCode <= 0) {
    errors.push(`INVALID: public/version.json versionCode=${pubVersion.versionCode}`);
  }
  if (!expectedBuildTime || Number.isNaN(Date.parse(expectedBuildTime))) {
    errors.push(`INVALID: public/version.json buildTime=${pubVersion.buildTime}`);
  }

  // 1. PWA version.json parity (public vs dist)
  assertEqual('public/version.json version', pubVersion.version, expectedVersion);
  assertEqual('public/version.json ipaBuildNumber', Number(pubVersion.ipaBuildNumber), expectedCode);
  assertEqual('public/version.json apkPackageId', pubVersion.apkPackageId, 'ir.minadental.app');
  assertEqual('public/version.json ipaBundleId', pubVersion.ipaBundleId, 'ir.minadental.ios');

  if (distVersion) {
    assertEqual('dist/version.json version', distVersion.version, expectedVersion);
    assertEqual('dist/version.json versionCode', Number(distVersion.versionCode), expectedCode);
    assertEqual('dist/version.json ipaBuildNumber', Number(distVersion.ipaBuildNumber), expectedCode);
    assertEqual('dist/version.json buildTime', distVersion.buildTime, expectedBuildTime);
  }

  // 2. Android APK TWA manifest parity (root, public, dist)
  for (const [label, obj] of [
    ['twa-manifest.json', twaRoot],
    ['public/twa-manifest.json', twaPub],
    ['dist/twa-manifest.json', twaDist],
  ]) {
    if (!obj) continue;
    assertEqual(`${label} packageId`, obj.packageId, 'ir.minadental.app');
    assertEqual(`${label} appVersion`, obj.appVersion, expectedVersion);
    assertEqual(`${label} appVersionCode`, Number(obj.appVersionCode), expectedCode);
    assertEqual(`${label} buildTime`, obj.buildTime, expectedBuildTime);
    if (!obj.signingKey?.sha256Fingerprint) {
      errors.push(`UNSIGNED: ${label} missing signingKey.sha256Fingerprint`);
    }
  }

  // 3. iOS IPA manifest parity (root, public, dist)
  for (const [label, obj] of [
    ['ios-ipa-manifest.json', ipaRoot],
    ['public/ios-ipa-manifest.json', ipaPub],
    ['dist/ios-ipa-manifest.json', ipaDist],
  ]) {
    if (!obj) continue;
    assertEqual(`${label} bundleId`, obj.bundleId, 'ir.minadental.ios');
    assertEqual(`${label} version`, obj.version, expectedVersion);
    assertEqual(`${label} buildNumber`, Number(obj.buildNumber), expectedCode);
    assertEqual(`${label} buildTime`, obj.buildTime, expectedBuildTime);
    if (!obj.signingIdentity?.sha256Fingerprint) {
      errors.push(`UNSIGNED: ${label} missing signingIdentity.sha256Fingerprint`);
    }
  }

  // 4. Capacitor native wrapper parity (Android + iOS in root, public, dist)
  for (const [label, obj] of [
    ['capacitor.config.json', capRoot],
    ['public/capacitor.config.json', capPub],
    ['dist/capacitor.config.json', capDist],
  ]) {
    if (!obj) continue;
    assertEqual(`${label} android.packageId`, obj.android?.packageId, 'ir.minadental.app');
    assertEqual(`${label} android.versionName`, obj.android?.versionName, expectedVersion);
    assertEqual(`${label} android.versionCode`, Number(obj.android?.versionCode), expectedCode);
    assertEqual(`${label} ios.bundleId`, obj.ios?.bundleId, 'ir.minadental.ios');
    assertEqual(`${label} ios.version`, obj.ios?.version, expectedVersion);
    assertEqual(`${label} ios.buildNumber`, Number(obj.ios?.buildNumber), expectedCode);
    assertEqual(`${label} buildTime`, obj.buildTime, expectedBuildTime);
    const aFp = obj.android?.signing?.sha256CertFingerprint;
    const iFp = obj.ios?.signing?.sha256CertFingerprint;
    if (!aFp || !iFp || aFp !== iFp) {
      errors.push(`SIGNATURE_DRIFT: ${label} android/ios signing fingerprints missing or mismatched`);
    }
  }

  // 5. Cryptographic release signature & master bundle parity
  for (const [label, obj] of [
    ['public/RELEASE_SIGNATURE.json', sigPub],
    ['dist/RELEASE_SIGNATURE.json', sigDist],
    ['public/MinaDental-Master-Signing-Key.json', masterPub],
    ['dist/MinaDental-Master-Signing-Key.json', masterDist],
  ]) {
    if (!obj) continue;
    assertEqual(`${label} version`, obj.version, expectedVersion);
    assertEqual(`${label} apkVersionCode`, Number(obj.apkVersionCode), expectedCode);
    assertEqual(`${label} iosIpaSigning.buildNumber`, Number(obj.iosIpaSigning?.buildNumber), expectedCode);
    assertEqual(`${label} signedAt`, obj.signedAt, expectedBuildTime);
    const aFp = obj.androidApkSigning?.sha256CertFingerprint;
    const iFp = obj.iosIpaSigning?.sha256CertFingerprint;
    if (!aFp || !iFp || aFp !== iFp) {
      errors.push(`SIGNATURE_DRIFT: ${label} androidApkSigning/iosIpaSigning fingerprint mismatch`);
    }
  }

  // 6. Static platform manifests API parity (for GitHub Pages / offline PWA)
  for (const [label, obj] of [
    ['public/api/platform/manifests', apiManifestsPub],
    ['dist/api/platform/manifests', apiManifestsDist],
  ]) {
    if (!obj) continue;
    assertEqual(`${label} version.versionCode`, Number(obj.version?.versionCode), expectedCode);
    assertEqual(`${label} version.ipaBuildNumber`, Number(obj.version?.ipaBuildNumber), expectedCode);
    assertEqual(`${label} apk.appVersionCode`, Number(obj.apk?.appVersionCode), expectedCode);
    assertEqual(`${label} ipa.buildNumber`, Number(obj.ipa?.buildNumber), expectedCode);
    assertEqual(`${label} capacitor.android.versionCode`, Number(obj.capacitor?.android?.versionCode), expectedCode);
    assertEqual(`${label} capacitor.ios.buildNumber`, Number(obj.capacitor?.ios?.buildNumber), expectedCode);
  }

  // 7. iOS mobileconfig WebClip presence
  for (const rel of [
    'public/MinaDental-iOS-Signed.mobileconfig',
    'dist/MinaDental-iOS-Signed.mobileconfig',
  ]) {
    const abs = path.resolve(root, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).size < 200) {
      errors.push(`MISSING_OR_EMPTY: ${rel}`);
    }
  }

  if (errors.length === 0) {
    console.log(
      `PASS: Triple-platform sync LOCKED — PWA + Android APK + iOS IPA identical at v${expectedVersion} (build ${expectedCode}, ${expectedBuildTime})`
    );
  }
}

if (errors.length > 0) {
  console.error(`FAIL: Triple-platform sync detected ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
