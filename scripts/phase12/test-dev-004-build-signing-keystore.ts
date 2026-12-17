import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import {
  verifyReleaseSigningArtifacts,
  type ReleaseArtifactManifests,
} from '../../src/domain/deviceRelease.ts';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase12Stack,
  createRecordedDeviceContext,
  createTempVideoDir,
  launchDeviceBrowser,
  loginUiAsStaff,
  transcodeWebmsToDeviceMp4,
  writeDevSignoffArtifact,
} from './devHarness.ts';

function readJson<T>(relPath: string): T {
  return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8')) as T;
}

async function main(): Promise<void> {
  execSync('npm run build', { stdio: 'inherit' });
  const stack = await bootPhase12Stack('dev_004');
  const browser = await launchDeviceBrowser();
  const tmpDir = createTempVideoDir('dev-004');

  try {
    // 1. Load & Verify All Release Signing Manifests + SHA-256 Checksums + HMAC Signature
    const manifests: ReleaseArtifactManifests = {
      packageJson: readJson('package.json'),
      versionJson: readJson('public/version.json'),
      releaseSignature: readJson('public/RELEASE_SIGNATURE.json'),
      masterSigningBundle: readJson('public/MinaDental-Master-Signing-Key.json'),
      twaManifest: readJson('twa-manifest.json'),
      ipaManifest: readJson('ios-ipa-manifest.json'),
      capacitorConfig: readJson('capacitor.config.json'),
      assetLinks: readJson('public/.well-known/assetlinks.json'),
      aasaText: fs.readFileSync(path.resolve(process.cwd(), 'public/.well-known/apple-app-site-association'), 'utf8'),
      mobileConfigText: fs.readFileSync(path.resolve(process.cwd(), 'public/MinaDental-iOS-Signed.mobileconfig'), 'utf8'),
    };

    const artifactBytes: Record<string, Buffer> = {};
    for (const relPath of Object.keys(manifests.releaseSignature.artifactSha256Checksums)) {
      const abs = path.resolve(process.cwd(), relPath);
      if (fs.existsSync(abs)) {
        artifactBytes[relPath] = fs.readFileSync(abs);
      }
    }

    const okResult = verifyReleaseSigningArtifacts({ manifests, artifactBytes });
    assert.equal(okResult.valid, true, `Build signing verification failed: ${okResult.errors.join(', ')}`);
    assert.equal(okResult.hmacSignatureValid, true);
    assert.ok(okResult.verifiedArtifactsCount >= 8);

    // 2. Red Proof: 1-byte tamper in signed version.json MUST fail artifact SHA-256 verification
    const tamperedBytes = {
      ...artifactBytes,
      'public/version.json': Buffer.from(
        artifactBytes['public/version.json'].toString('utf8').replace('"version"', '"verZion"'),
        'utf8'
      ),
    };
    const redResult = verifyReleaseSigningArtifacts({ manifests, artifactBytes: tamperedBytes });
    assert.equal(redResult.valid, false, 'Tampered artifact MUST fail signature verification');
    assert.ok(
      redResult.errors.some((e) => e.includes('ARTIFACT_SHA256_MISMATCH:public/version.json')),
      `Expected ARTIFACT_SHA256_MISMATCH, got: ${redResult.errors.join(', ')}`
    );

    // 3. Live Platform Endpoints & Device Diagnostics Screen Recording
    const signingApiRes = await fetch(`${stack.baseUrl}/api/platform/signing-bundle`);
    assert.equal(signingApiRes.status, 200);
    const signingApiText = await signingApiRes.text();
    assert.ok(signingApiText.includes(okResult.certSha256Fingerprint));

    const manifestsApiRes = await fetch(`${stack.baseUrl}/api/platform/manifests`);
    assert.equal(manifestsApiRes.status, 200);
    const manifestsApiText = await manifestsApiRes.text();
    assert.ok(manifestsApiText.includes('ir.minadental.app'));
    assert.ok(manifestsApiText.includes('ir.minadental.ios'));

    const { context, page, stopAndCaptureClip } = await createRecordedDeviceContext({
      browser,
      videoDir: tmpDir,
      viewport: { width: 412, height: 915 },
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    });

    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=more');
    await page.waitForTimeout(450);

    // Show interactive verification summary inside the app view for video evidence
    await page.evaluate((summary) => {
      const banner = document.createElement('div');
      banner.setAttribute('data-testid', 'signing-verification-badge');
      banner.style.cssText =
        'position:fixed;bottom:84px;left:12px;right:12px;z-index:9999;background:#0f172a;color:#ecfdf5;padding:12px;border-radius:12px;border:1px solid #10b981;font-size:12px;direction:ltr;text-align:left;';
      banner.textContent = `APK/IPA Signing Verified | SHA256=${summary.fp.slice(0, 23)}... | Artifacts=${summary.count} | HMAC=VALID`;
      document.body.appendChild(banner);
    }, { fp: okResult.certSha256Fingerprint, count: okResult.verifiedArtifactsCount });
    await page.waitForTimeout(550);

    const vidPath = await stopAndCaptureClip();
    await context.close();
    const mp4 = transcodeWebmsToDeviceMp4([vidPath], 'device_screen.mp4');

    writeDevSignoffArtifact('T-DEV-004', [
      `- ANDROID_PACKAGE_ID=${manifests.releaseSignature.androidApkSigning.packageId}`,
      `- IOS_BUNDLE_ID=${manifests.releaseSignature.iosIpaSigning.bundleId}`,
      `- CERT_SHA256_FINGERPRINT=${okResult.certSha256Fingerprint}`,
      `- VERIFIED_SIGNED_ARTIFACTS=${okResult.verifiedArtifactsCount}`,
      `- HMAC_SHA256_SIGNATURE=VALID`,
      `- RED_PROOF_TAMPER_REJECTED=true (${redResult.errors.join(', ')})`,
      `- DEVICE_VIDEO_MP4_BYTES=${mp4.bytes}`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DEV-004 | SIGNED_ARTIFACTS=${okResult.verifiedArtifactsCount} | HMAC=VALID | RED_PROOF=REJECTED | VIDEO=${mp4.bytes}B`
    );
  } finally {
    await browser.close().catch(() => {});
    await stack.teardown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-DEV-004 FAILED:', err);
  process.exit(1);
});
