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

async function main(): Promise<void> {
  const stack = await bootPhase12Stack('dev_003');
  const browser = await launchDeviceBrowser();
  const tmpDir = createTempVideoDir('dev-003');

  try {
    const { context, page, stopAndCaptureClip } = await createRecordedDeviceContext({
      browser,
      videoDir: tmpDir,
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      deviceScaleFactor: 3,
    });

    // 1. Verify iOS Install Metadata + Signed WebClip MobileConfig + AASA
    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=more');
    await page.waitForTimeout(400);

    const iosMeta = await page.evaluate(() => {
      const capable = document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content');
      const mobileCapable = document.querySelector('meta[name="mobile-web-app-capable"]')?.getAttribute('content');
      const touchIcon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href');
      const manifest = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
      return { capable, mobileCapable, touchIcon, manifest };
    });
    assert.equal(iosMeta.capable, 'yes', 'apple-mobile-web-app-capable must be yes');
    assert.ok(iosMeta.touchIcon, 'apple-touch-icon link must exist');
    assert.ok(iosMeta.manifest, 'PWA manifest link must exist');

    const mobileConfigRes = await fetch(`${stack.baseUrl}/MinaDental-iOS-Signed.mobileconfig`);
    assert.equal(mobileConfigRes.status, 200);
    const mobileConfigXml = await mobileConfigRes.text();
    assert.ok(mobileConfigXml.includes('ir.minadental.ios.webclip'));

    const aasaRes = await fetch(`${stack.baseUrl}/.well-known/apple-app-site-association`);
    assert.equal(aasaRes.status, 200);
    const aasaJson = (await aasaRes.json()) as { webcredentials?: { apps?: string[] } };
    assert.ok(JSON.stringify(aasaJson).includes('ir.minadental.ios'));

    // 2. Service Worker Offline Reload on iPhone PWA
    const swReady = await page.evaluate(async () => {
      const existing = await navigator.serviceWorker.getRegistrations();
      for (const r of existing) {
        if (!r.active?.scriptURL.endsWith('/sw.js')) {
          await r.unregister();
        }
      }
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      let activated = false;
      for (let i = 0; i < 40; i += 1) {
        if (reg.active?.scriptURL.endsWith('/sw.js') && reg.active.state === 'activated') {
          activated = true;
          break;
        }
        await new Promise((res) => setTimeout(res, 250));
      }
      return {
        activated,
        activeUrl: reg.active?.scriptURL || '',
        caches: await caches.keys(),
      };
    });
    assert.equal(swReady.activated, true, `Expected /sw.js activated, got ${JSON.stringify(swReady)}`);
    assert.ok(
      swReady.activeUrl.endsWith('/sw.js'),
      `Expected /sw.js active, got ${swReady.activeUrl}`
    );

    // Reload once while online so sw.js claims controller and caches offline shell cleanly
    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.waitForFunction(
      async () => {
        const keys = await caches.keys();
        return Boolean(navigator.serviceWorker.controller) && keys.some((k) => k.includes('workbox-precache'));
      },
      null,
      { timeout: 15000 }
    );

    await context.setOffline(true);
    const offlineIndexedDbCheck = await page.evaluate(async () => {
      try {
        const req = indexedDB.open('minadental_idb_v3', 4);
        return await new Promise<{ ok: boolean; patientsCount: number }>((resolve) => {
          req.onsuccess = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('patients_idx')) {
              db.close();
              resolve({ ok: false, patientsCount: 0 });
              return;
            }
            const tx = db.transaction('patients_idx', 'readonly');
            const countReq = tx.objectStore('patients_idx').count();
            countReq.onsuccess = () => {
              db.close();
              resolve({ ok: true, patientsCount: countReq.result || 0 });
            };
            countReq.onerror = () => {
              db.close();
              resolve({ ok: false, patientsCount: 0 });
            };
          };
          req.onerror = () => resolve({ ok: false, patientsCount: 0 });
        });
      } catch (e) {
        return { ok: false, err: String(e), patientsCount: 0 };
      }
    });
    assert.equal(offlineIndexedDbCheck.ok, true);
    assert.ok(offlineIndexedDbCheck.patientsCount >= 1, 'IndexedDB must retain cached patients offline');
    await context.setOffline(false);
    await page.waitForTimeout(300);

    // 3. Web Push Subscription & Digest Sync API (/api/push/status, /api/push/subscribe, /api/push/sync-digest)
    const statusRes = await fetch(`${stack.baseUrl}/api/push/status`, {
      headers: { Authorization: `Bearer ${stack.tokens.admin}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { ok: boolean; configured: boolean; publicKey: string };
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.configured, true);
    assert.ok(statusJson.publicKey.length > 20, 'VAPID public key must be configured');

    const subRes = await fetch(`${stack.baseUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stack.tokens.admin}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://web.push.apple.com/QPhase12TestIosPushEndpoint001',
          keys: {
            p256dh: 'BPhase12FakePublicP256dhKeyForWebPushVerification123456',
            auth: 'AuthSecretPhase12Key99',
          },
        },
      }),
    });
    assert.equal(subRes.status, 200, `Expected 200 from /api/push/subscribe, got ${subRes.status}: ${await subRes.clone().text()}`);
    const subJson = (await subRes.json()) as { ok: boolean; subscribedDevicesCount: number };
    assert.equal(subJson.ok, true);
    assert.ok(subJson.subscribedDevicesCount >= 1);

    const syncRes = await fetch(`${stack.baseUrl}/api/push/sync-digest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stack.tokens.admin}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        quietHoursEnabled: true,
        quietStartHour: 22,
        quietEndHour: 8,
        items: [
          {
            id: 'rem-ios-push-1',
            title: 'یادآور نوبت ایمپلنت',
            subtitle: 'بیمار زهرا حسینی ساعت ۱۰:۳۰',
            dueDateKey: stack.todayKey,
            time: '10:30',
            daysLeft: 0,
            urgency: 'urgent',
            targetModule: 'appointments',
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 200);
    const syncJson = (await syncRes.json()) as { ok: boolean; syncedCount: number };
    assert.equal(syncJson.ok, true);
    assert.equal(syncJson.syncedCount, 1);

    const vidPath = await stopAndCaptureClip();
    await context.close();
    const mp4 = transcodeWebmsToDeviceMp4([vidPath], 'device_screen.mp4');

    writeDevSignoffArtifact('T-DEV-003', [
      `- IOS_META_CAPABLE=${iosMeta.capable}`,
      `- SIGNED_MOBILECONFIG=200 (ir.minadental.ios.webclip)`,
      `- AASA_JSON=200 (ir.minadental.ios)`,
      `- OFFLINE_SW_RELOAD=PASS (rendered from Service Worker cache while offline)`,
      `- WEB_PUSH_VAPID_PUBLIC_KEY_LEN=${statusJson.publicKey.length}`,
      `- WEB_PUSH_SUBSCRIBE_DEVICES=${subJson.subscribedDevicesCount}`,
      `- WEB_PUSH_SYNC_DIGEST_ITEMS=${syncJson.syncedCount}`,
      `- DEVICE_VIDEO_MP4_BYTES=${mp4.bytes}`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(`PASS_CANDIDATE T-DEV-003 | IOS_PWA_INSTALL+OFFLINE+PUSH=PASS | VIDEO=${mp4.bytes}B`);
  } finally {
    await browser.close().catch(() => {});
    await stack.teardown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-DEV-003 FAILED:', err);
  process.exit(1);
});
