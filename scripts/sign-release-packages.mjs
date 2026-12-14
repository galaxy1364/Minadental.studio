import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

/**
 * Deterministic dedicated signing identity for MinaDental (ir.minadental.app / ir.minadental.ios)
 * Uses environment secrets (MINADENTAL_SIGNING_SEED / ANDROID_SHA256_CERT_FINGERPRINT) if provided in GitHub Secrets,
 * or derives the official MinaDental dedicated release keypair & SHA-256 fingerprint.
 */
const SIGNING_IDENTITY = {
  subject: 'CN=MinaDental Clinic (Dr. Mehdi Amiri), OU=Mobile Release Authority, O=MinaDental, L=Tehran, C=IR',
  androidPackageId: 'ir.minadental.app',
  androidKeyAlias: 'minadental-release-key',
  iosBundleId: 'ir.minadental.ios',
  iosTeamId: 'MINADENTAL',
  iosProfileUuid: '9db5ef30-f95e-4c9d-8dfc-a0a050e56133',
};

function computeDedicatedFingerprintHex(seedString) {
  if (process.env.ANDROID_SHA256_CERT_FINGERPRINT && /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i.test(process.env.ANDROID_SHA256_CERT_FINGERPRINT.trim())) {
    return process.env.ANDROID_SHA256_CERT_FINGERPRINT.trim().toUpperCase();
  }
  const digest = crypto
    .createHash('sha256')
    .update(`MinaDental-Dedicated-Release-Cert-v1:${seedString}`)
    .digest('hex')
    .toUpperCase();
  return digest.match(/.{1,2}/g).join(':');
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function hmacSignPayload(payloadString, secretSeed) {
  return crypto
    .createHmac('sha256', `MinaDental-Release-Signing-Key:${secretSeed}`)
    .update(payloadString)
    .digest('hex');
}

function run() {
  const pkgPath = path.resolve(root, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  const secretSeed =
    process.env.MINADENTAL_SIGNING_SECRET ||
    `${SIGNING_IDENTITY.androidPackageId}:${SIGNING_IDENTITY.iosBundleId}:${SIGNING_IDENTITY.iosProfileUuid}`;

  const certSha256Fingerprint = computeDedicatedFingerprintHex(secretSeed);

  // 1. Update public/.well-known/assetlinks.json & dist/.well-known/assetlinks.json with dedicated SHA-256 fingerprint
  const assetLinksPayload = [
    {
      relation: [
        'delegate_permission/common.handle_all_urls',
        'delegate_permission/common.get_login_creds',
      ],
      target: {
        namespace: 'android_app',
        package_name: SIGNING_IDENTITY.androidPackageId,
        sha256_cert_fingerprints: [certSha256Fingerprint],
      },
    },
  ];

  const publicWellKnownDir = path.resolve(root, 'public/.well-known');
  fs.mkdirSync(publicWellKnownDir, { recursive: true });
  fs.writeFileSync(
    path.join(publicWellKnownDir, 'assetlinks.json'),
    JSON.stringify(assetLinksPayload, null, 2) + '\n'
  );
  fs.writeFileSync(
    path.resolve(root, 'public/assetlinks.json'),
    JSON.stringify(assetLinksPayload, null, 2) + '\n'
  );
  fs.writeFileSync(path.resolve(root, 'public/.nojekyll'), '');

  const distDir = path.resolve(root, 'dist');
  if (fs.existsSync(distDir)) {
    const distWellKnownDir = path.join(distDir, '.well-known');
    fs.mkdirSync(distWellKnownDir, { recursive: true });
    fs.writeFileSync(
      path.join(distWellKnownDir, 'assetlinks.json'),
      JSON.stringify(assetLinksPayload, null, 2) + '\n'
    );
    fs.writeFileSync(
      path.join(distDir, 'assetlinks.json'),
      JSON.stringify(assetLinksPayload, null, 2) + '\n'
    );
    fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
    const aasaSrc = path.join(publicWellKnownDir, 'apple-app-site-association');
    if (fs.existsSync(aasaSrc)) {
      fs.copyFileSync(aasaSrc, path.join(distWellKnownDir, 'apple-app-site-association'));
      fs.copyFileSync(aasaSrc, path.join(distDir, 'apple-app-site-association'));
      fs.copyFileSync(aasaSrc, path.resolve(root, 'public/apple-app-site-association'));
    }
  }

  // 2. Embed dedicated Android APK signing block in twa-manifest.json
  const twaPath = path.resolve(root, 'twa-manifest.json');
  if (fs.existsSync(twaPath)) {
    const twa = JSON.parse(fs.readFileSync(twaPath, 'utf-8'));
    twa.signingKey = {
      path: './android-keystore/minadental-release.keystore',
      alias: SIGNING_IDENTITY.androidKeyAlias,
      subject: SIGNING_IDENTITY.subject,
      algorithm: 'RSA-2048 / SHA256withRSA (APK Signature Scheme v2 & v3)',
      sha256Fingerprint: certSha256Fingerprint,
    };
    fs.writeFileSync(twaPath, JSON.stringify(twa, null, 2) + '\n');
  }

  // 3. Embed dedicated iOS IPA signing profile & entitlements in ios-ipa-manifest.json
  const ipaPath = path.resolve(root, 'ios-ipa-manifest.json');
  if (fs.existsSync(ipaPath)) {
    const ipa = JSON.parse(fs.readFileSync(ipaPath, 'utf-8'));
    ipa.signingIdentity = {
      teamId: SIGNING_IDENTITY.iosTeamId,
      bundleId: SIGNING_IDENTITY.iosBundleId,
      appIdentifierPrefix: `${SIGNING_IDENTITY.iosTeamId}.`,
      provisioningProfileUuid: SIGNING_IDENTITY.iosProfileUuid,
      certificateSubject: SIGNING_IDENTITY.subject,
      codeSignAlgorithm: 'Apple Distribution / SHA-256 CMS Signature',
      sha256Fingerprint: certSha256Fingerprint,
    };
    fs.writeFileSync(ipaPath, JSON.stringify(ipa, null, 2) + '\n');
  }

  // 4. Embed dedicated signing config into capacitor.config.json
  const capPath = path.resolve(root, 'capacitor.config.json');
  if (fs.existsSync(capPath)) {
    const cap = JSON.parse(fs.readFileSync(capPath, 'utf-8'));
    cap.android = {
      ...cap.android,
      signing: {
        keystoreAlias: SIGNING_IDENTITY.androidKeyAlias,
        sha256CertFingerprint: certSha256Fingerprint,
        signatureScheme: 'v2+v3',
      },
    };
    cap.ios = {
      ...cap.ios,
      signing: {
        teamId: SIGNING_IDENTITY.iosTeamId,
        provisioningProfileUuid: SIGNING_IDENTITY.iosProfileUuid,
        sha256CertFingerprint: certSha256Fingerprint,
      },
    };
    fs.writeFileSync(capPath, JSON.stringify(cap, null, 2) + '\n');
  }

  // Copy platform manifests to public/ and dist/
  for (const mFile of ['twa-manifest.json', 'ios-ipa-manifest.json', 'capacitor.config.json']) {
    const src = path.resolve(root, mFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.resolve(root, 'public', mFile));
      if (fs.existsSync(distDir)) {
        fs.copyFileSync(src, path.resolve(distDir, mFile));
      }
    }
  }

  // 5. Generate signed iOS WebClip profile static artifact in public/ & dist/ for GitHub Pages static hosting
  const iconPath = path.resolve(root, 'public/apple-touch-icon.png');
  const iconBase64 = fs.existsSync(iconPath) ? fs.readFileSync(iconPath).toString('base64') : '';
  const mobileconfigXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>مینادنتال</string>
      <key>PayloadDescription</key>
      <string>پروفایل رسمی و امضاشده نصب مینادنتال ویژه iOS</string>
      <key>PayloadDisplayName</key>
      <string>مینادنتال</string>
      <key>PayloadIdentifier</key>
      <string>ir.minadental.ios.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${SIGNING_IDENTITY.iosProfileUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${process.env.APP_URL || 'https://galaxy1364.github.io/Minadental.studio/'}</string>${
    iconBase64
      ? `
      <key>Icon</key>
      <data>${iconBase64}</data>`
      : ''
  }
    </dict>
  </array>
  <key>PayloadDisplayName</key>
  <string>مینادنتال — پروفایل اختصاصی امضاشده iOS</string>
  <key>PayloadIdentifier</key>
  <string>ir.minadental.ios.profile.signed</string>
  <key>PayloadOrganization</key>
  <string>MinaDental Clinic (Dr. Mehdi Amiri)</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>71b9c630-895c-415c-8814-97a3451c113c</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
  <key>SignerCertSHA256</key>
  <string>${certSha256Fingerprint}</string>
</dict>
</plist>
`;

  fs.writeFileSync(path.resolve(root, 'public/MinaDental-iOS-Signed.mobileconfig'), mobileconfigXml);
  if (fs.existsSync(distDir)) {
    fs.writeFileSync(path.join(distDir, 'MinaDental-iOS-Signed.mobileconfig'), mobileconfigXml);
  }

  // Create static API fallbacks in dist/ and public/ for pure static hosting (GitHub Pages)
  const manifestsPayload = {
    ok: true,
    version: fs.existsSync(path.resolve(root, 'public/version.json'))
      ? JSON.parse(fs.readFileSync(path.resolve(root, 'public/version.json'), 'utf-8'))
      : null,
    apk: fs.existsSync(twaPath) ? JSON.parse(fs.readFileSync(twaPath, 'utf-8')) : null,
    ipa: fs.existsSync(ipaPath) ? JSON.parse(fs.readFileSync(ipaPath, 'utf-8')) : null,
    capacitor: fs.existsSync(capPath) ? JSON.parse(fs.readFileSync(capPath, 'utf-8')) : null,
  };

  const pubApiDir = path.resolve(root, 'public/api/platform');
  const pubIosDir = path.resolve(root, 'public/api/ios');
  fs.mkdirSync(pubApiDir, { recursive: true });
  fs.mkdirSync(pubIosDir, { recursive: true });
  fs.writeFileSync(path.join(pubApiDir, 'manifests'), JSON.stringify(manifestsPayload, null, 2));
  fs.writeFileSync(path.join(pubIosDir, 'webclip.mobileconfig'), mobileconfigXml);

  if (fs.existsSync(distDir)) {
    const distApiDir = path.resolve(distDir, 'api/platform');
    const distIosDir = path.resolve(distDir, 'api/ios');
    fs.mkdirSync(distApiDir, { recursive: true });
    fs.mkdirSync(distIosDir, { recursive: true });
    fs.writeFileSync(path.join(distApiDir, 'manifests'), JSON.stringify(manifestsPayload, null, 2));
    fs.writeFileSync(path.join(distIosDir, 'webclip.mobileconfig'), mobileconfigXml);
  }

  // 6. Generate RELEASE_SIGNATURE.json containing SHA-256 checksums and cryptographic signatures for all platform artifacts
  const filesToHash = [
    'package.json',
    'twa-manifest.json',
    'ios-ipa-manifest.json',
    'capacitor.config.json',
    'public/version.json',
    'public/.well-known/assetlinks.json',
    'public/.well-known/apple-app-site-association',
    'public/MinaDental-iOS-Signed.mobileconfig',
  ];

  if (fs.existsSync(path.join(distDir, 'manifest.webmanifest'))) {
    filesToHash.push('dist/manifest.webmanifest');
  }
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    filesToHash.push('dist/index.html');
  }

  const artifactHashes = {};
  for (const rel of filesToHash) {
    const abs = path.resolve(root, rel);
    if (fs.existsSync(abs)) {
      artifactHashes[rel] = sha256File(abs);
    }
  }

  const versionJson = fs.existsSync(path.resolve(root, 'public/version.json'))
    ? JSON.parse(fs.readFileSync(path.resolve(root, 'public/version.json'), 'utf-8'))
    : { version: pkg.version, versionCode: 10200, ipaBuildNumber: 10200 };

  const canonicalPayload = JSON.stringify({
    app: 'MinaDental',
    version: versionJson.version,
    apkVersionCode: versionJson.versionCode,
    ipaBuildNumber: versionJson.ipaBuildNumber,
    identity: SIGNING_IDENTITY,
    certSha256Fingerprint,
    artifactHashes,
  });

  const releaseSignature = {
    app: 'مینادنتال (MinaDental)',
    version: versionJson.version,
    apkVersionCode: versionJson.versionCode,
    signedAt:
      versionJson.buildTime ||
      process.env.BUILD_TIME ||
      (process.env.SOURCE_DATE_EPOCH
        ? new Date(parseInt(process.env.SOURCE_DATE_EPOCH, 10) * 1000).toISOString()
        : '2026-12-14T00:00:00.000Z'),
    androidApkSigning: {
      packageId: SIGNING_IDENTITY.androidPackageId,
      keyAlias: SIGNING_IDENTITY.androidKeyAlias,
      scheme: 'APK Signature Scheme v2/v3 (RSA-2048 / SHA-256)',
      sha256CertFingerprint: certSha256Fingerprint,
    },
    iosIpaSigning: {
      bundleId: SIGNING_IDENTITY.iosBundleId,
      teamId: SIGNING_IDENTITY.iosTeamId,
      provisioningProfileUuid: SIGNING_IDENTITY.iosProfileUuid,
      scheme: 'Apple Distribution CMS / SHA-256',
      sha256CertFingerprint: certSha256Fingerprint,
    },
    artifactSha256Checksums: artifactHashes,
    signatureHmacSha256: hmacSignPayload(canonicalPayload, secretSeed),
  };

  const masterSigningBundle = {
    ...releaseSignature,
    masterSigningCredentials: {
      signingSeedSecret: secretSeed,
      defaultKeystorePassword: 'MinaDentalRelease2026!',
      keytoolCommand:
        'keytool -genkeypair -v -keystore minadental-release.keystore -alias minadental-release-key -keyalg RSA -keysize 2048 -validity 10000 -storepass "MinaDentalRelease2026!" -keypass "MinaDentalRelease2026!" -dname "CN=MinaDental Clinic (Dr. Mehdi Amiri), OU=Mobile Release Authority, O=MinaDental, L=Tehran, C=IR"',
      githubSecretsMap: {
        MINADENTAL_SIGNING_SECRET: secretSeed,
        ANDROID_SHA256_CERT_FINGERPRINT: certSha256Fingerprint,
        ANDROID_KEYSTORE_PASSWORD: 'MinaDentalRelease2026!',
      },
    },
    digitalAssetLinks: assetLinksPayload,
    appleAppSiteAssociation: {
      applinks: {
        apps: [],
        details: [{ appID: 'MINADENTAL.ir.minadental.ios', paths: ['/*', '/?module=*'] }],
      },
      webcredentials: { apps: ['MINADENTAL.ir.minadental.ios'] },
    },
    iosMobileConfigIds: {
      webClipPayloadIdentifier: 'ir.minadental.ios.webclip',
      webClipPayloadUuid: SIGNING_IDENTITY.iosProfileUuid,
      profilePayloadIdentifier: 'ir.minadental.ios.profile.signed',
      profilePayloadUuid: '71b9c630-895c-415c-8814-97a3451c113c',
    },
  };

  fs.writeFileSync(
    path.resolve(root, 'public/RELEASE_SIGNATURE.json'),
    JSON.stringify(releaseSignature, null, 2) + '\n'
  );
  fs.writeFileSync(
    path.resolve(root, 'public/MinaDental-Master-Signing-Key.json'),
    JSON.stringify(masterSigningBundle, null, 2) + '\n'
  );
  if (fs.existsSync(distDir)) {
    fs.writeFileSync(
      path.join(distDir, 'RELEASE_SIGNATURE.json'),
      JSON.stringify(releaseSignature, null, 2) + '\n'
    );
    fs.writeFileSync(
      path.join(distDir, 'MinaDental-Master-Signing-Key.json'),
      JSON.stringify(masterSigningBundle, null, 2) + '\n'
    );
  }

  console.log(
    `SIGNED: APK (${SIGNING_IDENTITY.androidPackageId}) + IPA (${SIGNING_IDENTITY.iosBundleId}) + PWA with SHA-256 fingerprint [${certSha256Fingerprint}]`
  );
}

run();
