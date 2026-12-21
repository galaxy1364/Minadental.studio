import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const releaseDir = path.resolve(root, 'release-bundle');
fs.mkdirSync(releaseDir, { recursive: true });

function readJson(rel) {
  const p = path.resolve(root, rel);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf-8')) : {};
}

const pkg = readJson('package.json');
const versionJson = readJson('public/version.json');
const version = versionJson.version || pkg.version || '1.2.1';
const buildCode = versionJson.versionCode || 10221;
const buildTime = versionJson.buildTime || new Date().toISOString();
const tag = `v${version}`;

// Hard lock: refuse to package mismatched PWA / Android APK / iOS IPA artifacts
execSync('node scripts/check-triple-platform-sync.mjs', { stdio: 'inherit' });

console.log(`📦 Packaging Synchronized Triple-Platform Release (PWA + APK + IPA) for ${tag} (Build ${buildCode})...`);

// 1. Prepare Android APK bundle folder
const androidDir = path.resolve(releaseDir, 'android-apk-bundle');
fs.rmSync(androidDir, { recursive: true, force: true });
fs.mkdirSync(androidDir, { recursive: true });
fs.mkdirSync(path.join(androidDir, '.well-known'), { recursive: true });
fs.mkdirSync(path.join(androidDir, 'icons'), { recursive: true });

fs.copyFileSync(path.resolve(root, 'twa-manifest.json'), path.join(androidDir, 'twa-manifest.json'));
fs.copyFileSync(path.resolve(root, 'capacitor.config.json'), path.join(androidDir, 'capacitor.config.json'));
fs.copyFileSync(path.resolve(root, 'public/version.json'), path.join(androidDir, 'version.json'));
fs.copyFileSync(path.resolve(root, 'public/RELEASE_SIGNATURE.json'), path.join(androidDir, 'RELEASE_SIGNATURE.json'));
fs.copyFileSync(path.resolve(root, 'public/.well-known/assetlinks.json'), path.join(androidDir, '.well-known/assetlinks.json'));

for (const icon of ['pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'icon.svg']) {
  const src = path.resolve(root, 'public', icon);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(androidDir, 'icons', icon));
}

const androidInstructions = `# راهنمای ساخت خروجی APK اندروید — مینادنتال
نسخه: ${version} (بیلد ${buildCode})
شناسه بسته: ir.minadental.app

برای ساخت APK اختصاصی اندروید به سادگی می‌توانید از Bubblewrap CLI استفاده کنید:

\`\`\`bash
# ۱. نصب ابزار استاندارد گوگل برای تبدیل PWA به APK
npm install -g @bubblewrap/cli

# ۲. ساخت پروژه اندروید بر اساس twa-manifest.json موجود
bubblewrap init --manifest twa-manifest.json

# ۳. بیلد خروجی APK امضاشده
bubblewrap build
\`\`\`
فایل خروجی app-release-signed.apk آماده نصب روی تمام گوشی‌های اندروید و انتشار در کافه‌بازار و گوگل‌پلی خواهد بود.
`;
fs.writeFileSync(path.join(androidDir, 'README-ANDROID-APK.md'), androidInstructions, 'utf-8');

// 2. Prepare iOS IPA bundle folder
const iosDir = path.resolve(releaseDir, 'ios-ipa-bundle');
fs.rmSync(iosDir, { recursive: true, force: true });
fs.mkdirSync(iosDir, { recursive: true });
fs.mkdirSync(path.join(iosDir, '.well-known'), { recursive: true });
fs.mkdirSync(path.join(iosDir, 'icons'), { recursive: true });

fs.copyFileSync(path.resolve(root, 'ios-ipa-manifest.json'), path.join(iosDir, 'ios-ipa-manifest.json'));
fs.copyFileSync(path.resolve(root, 'capacitor.config.json'), path.join(iosDir, 'capacitor.config.json'));
fs.copyFileSync(path.resolve(root, 'public/version.json'), path.join(iosDir, 'version.json'));
fs.copyFileSync(path.resolve(root, 'public/RELEASE_SIGNATURE.json'), path.join(iosDir, 'RELEASE_SIGNATURE.json'));
fs.copyFileSync(path.resolve(root, 'public/MinaDental-iOS-Signed.mobileconfig'), path.join(iosDir, 'MinaDental-iOS-Signed.mobileconfig'));
fs.copyFileSync(path.resolve(root, 'public/.well-known/apple-app-site-association'), path.join(iosDir, '.well-known/apple-app-site-association'));

for (const icon of ['apple-touch-icon.png', 'apple-splash-1179x2556.png', 'icon.svg']) {
  const src = path.resolve(root, 'public', icon);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(iosDir, 'icons', icon));
}

const iosInstructions = `# راهنمای نصب و ساخت بسته IPA آیفون — مینادنتال
نسخه: ${version} (بیلد ${buildCode})
شناسه باندل: ir.minadental.ios

### ۱. نصب مستقیم روی آیفون بدون نیاز به اپ استور:
فایل \`MinaDental-iOS-Signed.mobileconfig\` را با مرورگر Safari باز کرده یا از طریق AirDrop به آیفون بفرستید. سپس در تنظیمات گوشی:
Settings -> Profile Downloaded -> Install
را بزنید تا آیکون رسمی مینادنتال روی صفحه اصلی آیفون نصب و فعال شود.

### ۲. ساخت پکیج بومی IPA با Capacitor / Xcode:
\`\`\`bash
npx cap add ios
npx cap copy ios
npx cap open ios
\`\`\`
در محیط Xcode گزینه Product -> Archive را انتخاب کرده و خروجی .ipa تهیه نمایید.
`;
fs.writeFileSync(path.join(iosDir, 'README-IOS-IPA.md'), iosInstructions, 'utf-8');

// 3. Zip bundles using python3 zipfile module (clean old version zips first)
for (const oldFile of fs.readdirSync(releaseDir)) {
  if (oldFile.startsWith('MinaDental-') && oldFile.endsWith('.zip')) {
    fs.unlinkSync(path.join(releaseDir, oldFile));
  }
}
const distDir = path.resolve(root, 'dist');
const pwaZip = path.resolve(releaseDir, `MinaDental-PWA-Web-${tag}.zip`);
const androidZip = path.resolve(releaseDir, `MinaDental-Android-APK-Manifest-${tag}.zip`);
const iosZip = path.resolve(releaseDir, `MinaDental-iOS-IPA-Package-${tag}.zip`);

function zipDirectory(sourceDir, outZip) {
  if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
  execSync(`python3 -c "
import os, zipfile
zf = zipfile.ZipFile('${outZip}', 'w', zipfile.ZIP_DEFLATED)
for root, _, files in os.walk('${sourceDir}'):
    for f in files:
        fp = os.path.join(root, f)
        rel = os.path.relpath(fp, '${sourceDir}')
        zf.write(fp, rel)
zf.close()
"`, { stdio: 'inherit' });
}

if (fs.existsSync(distDir)) {
  zipDirectory(distDir, pwaZip);
  console.log(`✓ Created PWA Web package: ${pwaZip} (${fs.statSync(pwaZip).size} bytes)`);
}

zipDirectory(androidDir, androidZip);
console.log(`✓ Created Android APK manifest package: ${androidZip} (${fs.statSync(androidZip).size} bytes)`);

zipDirectory(iosDir, iosZip);
console.log(`✓ Created iOS IPA manifest package: ${iosZip} (${fs.statSync(iosZip).size} bytes)`);

// 4. Copy root release metadata files
const copyToRoot = [
  'twa-manifest.json',
  'ios-ipa-manifest.json',
  'capacitor.config.json',
  'public/version.json',
  'public/RELEASE_SIGNATURE.json',
  'public/MinaDental-Master-Signing-Key.json',
  'public/MinaDental-iOS-Signed.mobileconfig',
];

for (const rel of copyToRoot) {
  const src = path.resolve(root, rel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(releaseDir, path.basename(src)));
  }
}

const sigJson = readJson('public/RELEASE_SIGNATURE.json');
fs.writeFileSync(
  path.join(releaseDir, 'TRIPLE_SYNC_MANIFEST.json'),
  JSON.stringify(
    {
      locked: true,
      version,
      buildCode,
      buildTime,
      platforms: {
        pwa: { version, buildCode, buildTime, manifest: 'manifest.webmanifest' },
        androidApk: {
          packageId: 'ir.minadental.app',
          version,
          versionCode: buildCode,
          buildTime,
          sha256CertFingerprint: sigJson?.androidApkSigning?.sha256CertFingerprint || null,
        },
        iosIpa: {
          bundleId: 'ir.minadental.ios',
          version,
          buildNumber: buildCode,
          buildTime,
          sha256CertFingerprint: sigJson?.iosIpaSigning?.sha256CertFingerprint || null,
        },
      },
    },
    null,
    2
  ) + '\n'
);

console.log(`✅ All Triple-Platform Release artifacts (PWA + APK + IPA v${version} #${buildCode}) packaged into release-bundle/.`);
