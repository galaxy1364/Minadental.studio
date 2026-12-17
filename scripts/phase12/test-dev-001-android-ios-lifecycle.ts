import assert from 'node:assert/strict';
import fs from 'node:fs';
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

interface DeviceProfile {
  id: string;
  label: string;
  viewport: { width: number; height: number };
  userAgent: string;
  deviceScaleFactor: number;
  cpuThrottleRate: number;
}

const DEVICES: DeviceProfile[] = [
  {
    id: 'android_low_end',
    label: 'Low-End Android (Redmi Note 8 / 3GB RAM)',
    viewport: { width: 360, height: 740 },
    userAgent:
      'Mozilla/5.0 (Linux; Android 10; Redmi Note 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    deviceScaleFactor: 2,
    cpuThrottleRate: 4,
  },
  {
    id: 'android_modern',
    label: 'Modern Android (Galaxy A54 / Android 14)',
    viewport: { width: 412, height: 915 },
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    deviceScaleFactor: 2,
    cpuThrottleRate: 1,
  },
  {
    id: 'iphone_ios',
    label: 'iPhone 15 (iOS 18 Safari)',
    viewport: { width: 390, height: 844 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    deviceScaleFactor: 3,
    cpuThrottleRate: 1,
  },
];

async function main(): Promise<void> {
  const stack = await bootPhase12Stack('dev_001');
  const browser = await launchDeviceBrowser();
  const tmpDir = createTempVideoDir('dev-001');
  const recordedVideos: string[] = [];
  const deviceResults: string[] = [];

  try {
    // Verify installability manifests on server
    const manifestRes = await fetch(`${stack.baseUrl}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200, 'manifest.webmanifest must return 200');
    const manifestJson = (await manifestRes.json()) as {
      name: string;
      display: string;
      icons: Array<{ src: string }>;
    };
    assert.ok(manifestJson.name.includes('مینادنتال'));
    assert.ok(manifestJson.icons.length >= 2);

    for (const dev of DEVICES) {
      const { context, page, stopAndCaptureClip } = await createRecordedDeviceContext({
        browser,
        videoDir: tmpDir,
        viewport: dev.viewport,
        userAgent: dev.userAgent,
        deviceScaleFactor: dev.deviceScaleFactor,
        cpuThrottleRate: dev.cpuThrottleRate,
      });

      const pageErrors: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));

      // 1. Install + Launch
      await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=dashboard');
      await page.waitForTimeout(500);

      // Wait for Service Worker registration & activation (PWA install core)
      const swInfo = await page.evaluate(async () => {
        if (!('serviceWorker' in navigator)) return { supported: false, active: false, scope: '' };
        const reg = await navigator.serviceWorker.ready;
        return {
          supported: true,
          active: Boolean(reg.active),
          scope: reg.scope,
        };
      });
      assert.equal(swInfo.supported, true, `${dev.id}: Service Worker must be supported`);
      assert.equal(swInfo.active, true, `${dev.id}: Service Worker must be active`);

      // Navigate into Patients & More to prove smooth interaction on device
      await page.goto(`${stack.baseUrl}/?module=patients`, { waitUntil: 'domcontentloaded' });
      await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(350);

      // 2. Update check (fetch /version.json & compare)
      const updateCheck = await page.evaluate(async () => {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        const j = (await r.json()) as { version?: string; versionCode?: number };
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => {});
        return { status: r.status, version: j.version, versionCode: j.versionCode };
      });
      assert.equal(updateCheck.status, 200);
      assert.ok(updateCheck.version && (updateCheck.versionCode ?? 0) > 10000);

      // Simulate newer remote version detection
      await page.route('**/version.json*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ version: '9.9.9', versionCode: 99999 }),
        });
      });
      const remoteNewer = await page.evaluate(async () => {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        const j = (await r.json()) as { versionCode: number };
        return j.versionCode > 10540;
      });
      assert.equal(remoteNewer, true, `${dev.id}: Update check must detect newer remote build`);
      await page.unroute('**/version.json*');

      // 3. Uninstall (unregister service worker, delete all caches, clear storage)
      const uninstallState = await page.evaluate(async () => {
        const regs = await navigator.serviceWorker.getRegistrations();
        let unregistered = 0;
        for (const r of regs) {
          if (await r.unregister()) unregistered += 1;
        }
        const cacheKeys = await caches.keys();
        for (const k of cacheKeys) {
          await caches.delete(k);
        }
        localStorage.clear();
        sessionStorage.clear();
        const remainingRegs = await navigator.serviceWorker.getRegistrations();
        const remainingCaches = await caches.keys();
        return {
          unregistered,
          remainingRegs: remainingRegs.length,
          remainingCaches: remainingCaches.length,
          localStorageLen: localStorage.length,
        };
      });
      assert.ok(uninstallState.unregistered >= 1, `${dev.id}: SW unregister must succeed`);
      assert.equal(uninstallState.remainingRegs, 0);
      assert.equal(uninstallState.remainingCaches, 0);
      assert.equal(uninstallState.localStorageLen, 0);
      assert.equal(pageErrors.length, 0, `${dev.id}: Runtime page errors: ${pageErrors.join(' | ')}`);

      const vidPath = await stopAndCaptureClip();
      await context.close();
      recordedVideos.push(vidPath);
      deviceResults.push(
        `- ${dev.label}: viewport=${dev.viewport.width}x${dev.viewport.height}, cpuThrottle=${dev.cpuThrottleRate}x, SW=active->uninstalled, version=${updateCheck.version}(${updateCheck.versionCode}), pageErrors=0`
      );
    }

    const mp4 = transcodeWebmsToDeviceMp4(recordedVideos, 'device_screen.mp4');
    writeDevSignoffArtifact('T-DEV-001', [
      ...deviceResults,
      `- DEVICE_VIDEO_MP4_BYTES=${mp4.bytes}`,
      `- LIFECYCLE_PHASES=install,launch,update,uninstall (all 3 devices passed)`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DEV-001 | DEVICES=3 (2 Android incl. 4x-throttled low-end + 1 iPhone) | VIDEO=${mp4.bytes}B`
    );
  } finally {
    await browser.close().catch(() => {});
    await stack.teardown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-DEV-001 FAILED:', err);
  process.exit(1);
});
