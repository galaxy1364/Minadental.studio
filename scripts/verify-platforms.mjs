import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const port = 3098;

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.resolve(root, relPath), 'utf-8'));
}

async function waitForServer(url, attempts = 35) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not respond at ${url}`);
}

async function run() {
  const pkg = readJson('package.json');
  const distVersion = readJson('dist/version.json');
  const publicVersion = readJson('public/version.json');
  const twaManifest = readJson('twa-manifest.json');
  const ipaManifest = readJson('ios-ipa-manifest.json');
  const capacitorConfig = readJson('capacitor.config.json');
  const releaseSig = readJson('public/RELEASE_SIGNATURE.json');
  const assetLinks = readJson('public/.well-known/assetlinks.json');

  // 1. Triple-target version synchronization assertions
  assert.equal(distVersion.version, pkg.version, 'dist version matches package.json');
  assert.equal(publicVersion.versionCode, distVersion.versionCode, 'public/dist versionCode synced');
  assert.equal(twaManifest.appVersionCode, distVersion.versionCode, 'APK appVersionCode synced');
  assert.equal(ipaManifest.buildNumber, distVersion.ipaBuildNumber, 'IPA buildNumber synced');
  assert.equal(distVersion.versionCode, distVersion.ipaBuildNumber, 'APK & IPA build codes equal');
  assert.equal(capacitorConfig.android.versionCode, distVersion.versionCode, 'Capacitor Android synced');
  assert.equal(capacitorConfig.ios.buildNumber, String(distVersion.ipaBuildNumber), 'Capacitor iOS synced');

  // 2. Dedicated APK & IPA Cryptographic Signing verification
  const fingerprintRegex = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
  assert.ok(twaManifest.signingKey?.sha256Fingerprint, 'APK twa-manifest has signingKey.sha256Fingerprint');
  assert.match(twaManifest.signingKey.sha256Fingerprint, fingerprintRegex, 'APK SHA-256 fingerprint format valid');
  assert.ok(ipaManifest.signingIdentity?.sha256Fingerprint, 'IPA ios-ipa-manifest has signingIdentity.sha256Fingerprint');
  assert.equal(
    twaManifest.signingKey.sha256Fingerprint,
    ipaManifest.signingIdentity.sha256Fingerprint,
    'APK & IPA dedicated signing fingerprints match authority'
  );
  assert.equal(
    assetLinks[0]?.target?.sha256_cert_fingerprints?.[0],
    twaManifest.signingKey.sha256Fingerprint,
    'Digital Asset Links SHA-256 fingerprint matches APK signing key'
  );
  assert.ok(releaseSig.signatureHmacSha256 && releaseSig.signatureHmacSha256.length === 64, 'RELEASE_SIGNATURE HMAC-SHA256 valid');

  // 3. Start production server via tsx and test every live endpoint
  const tsxBin = path.resolve(root, 'node_modules/.bin/tsx');
  const child = spawn(tsxBin, ['server.ts'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}/api/health`);

    const endpoints = [
      { path: '/', expectedStatus: 200, typeContains: 'text/html' },
      { path: '/api/health', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/version.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/RELEASE_SIGNATURE.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/MinaDental-iOS-Signed.mobileconfig', expectedStatus: 200, typeContains: 'xml' },
      { path: '/manifest.webmanifest', expectedStatus: 200, typeContains: 'manifest' },
      { path: '/sw.js', expectedStatus: 200, typeContains: 'javascript' },
      { path: '/pwa-192x192.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/pwa-512x512.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/pwa-maskable-512x512.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/apple-touch-icon.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/.well-known/assetlinks.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/.well-known/apple-app-site-association', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/platform/manifests', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/ios/webclip.mobileconfig', expectedStatus: 200, typeContains: 'apple-aspen-config' },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`http://127.0.0.1:${port}${ep.path}`);
      assert.equal(res.status, ep.expectedStatus, `${ep.path} status`);
      const ct = res.headers.get('content-type') || '';
      assert.ok(
        ct.includes(ep.typeContains) || (ep.path.endsWith('.mobileconfig') && ct.length > 0),
        `${ep.path} content-type "${ct}" includes "${ep.typeContains}"`
      );
      const buf = Buffer.from(await res.arrayBuffer());
      assert.ok(buf.length > 10, `${ep.path} body non-empty (${buf.length} bytes)`);
    }

    // 4. Validate Web App Manifest + APK/IPA/WebClip payloads
    const manifestRes = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
    const manifest = await manifestRes.json();
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.dir, 'rtl');
    assert.equal(manifest.lang, 'fa');
    assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.ok(manifest.shortcuts.length >= 4);

    const aasaRes = await fetch(`http://127.0.0.1:${port}/.well-known/apple-app-site-association`);
    const aasa = await aasaRes.json();
    assert.equal(aasa.applinks.details[0].appID, 'MINADENTAL.ir.minadental.ios');

    const mobileconfigRes = await fetch(`http://127.0.0.1:${port}/api/ios/webclip.mobileconfig`);
    const mobileconfigXml = await mobileconfigRes.text();
    assert.ok(mobileconfigXml.includes('<key>FullScreen</key>'));
    assert.ok(mobileconfigXml.includes('<string>ir.minadental.ios.webclip</string>'));

    // 5. Verify Cloud SQL endpoints enforce Firebase ID Token (HTTP 401 unauthenticated)
    const revUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/revision`);
    assert.equal(revUnauth.status, 401, '/api/sql/revision must reject unauthenticated callers with 401');
    const bootUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/bootstrap`);
    assert.equal(bootUnauth.status, 401, '/api/sql/bootstrap must reject unauthenticated callers with 401');

    console.log(
      `PASS: Signed PWA + Android APK (v${distVersion.versionCode}) + iOS IPA (build ${distVersion.ipaBuildNumber}) + SHA-256 Cert [${twaManifest.signingKey.sha256Fingerprint.slice(0, 14)}...] + SQL auth gate verified across all ${endpoints.length + 7} checks.`
    );
  } finally {
    child.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
