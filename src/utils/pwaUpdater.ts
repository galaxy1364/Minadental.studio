export interface AppBuildInfo {
  version: string;
  versionCode: number;
  ipaBuildNumber: number;
  buildTime: string;
  apkPackageId: string;
  ipaBundleId: string;
}

export interface PlatformCheckItem {
  id: string;
  platform: 'PWA' | 'APK' | 'IPA';
  title: string;
  passed: boolean;
  detail: string;
}

declare global {
  interface Window {
    __MINADENTAL_SW_UPDATE__?: (reloadPage?: boolean) => Promise<void>;
  }
}

export const CURRENT_BUILD_INFO: AppBuildInfo = {
  version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.2.0',
  versionCode: typeof __APP_VERSION_CODE__ !== 'undefined' ? __APP_VERSION_CODE__ : 10200,
  ipaBuildNumber: typeof __APP_IPA_BUILD__ !== 'undefined' ? __APP_IPA_BUILD__ : 10200,
  buildTime: typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : new Date().toISOString(),
  apkPackageId: 'ir.minadental.app',
  ipaBundleId: 'ir.minadental.ios',
};

export async function checkAndUpgradeApp(): Promise<{
  status: 'updated' | 'latest' | 'offline';
  remoteVersion?: string;
  remoteVersionCode?: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline' };
  }

  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const remote = (await res.json()) as Partial<AppBuildInfo>;
      if (
        typeof remote.versionCode === 'number' &&
        remote.versionCode > CURRENT_BUILD_INFO.versionCode
      ) {
        if (window.__MINADENTAL_SW_UPDATE__) {
          await window.__MINADENTAL_SW_UPDATE__(true);
        } else {
          window.location.reload();
        }
        return {
          status: 'updated',
          remoteVersion: remote.version,
          remoteVersionCode: remote.versionCode,
        };
      }
      if (window.__MINADENTAL_SW_UPDATE__) {
        await window.__MINADENTAL_SW_UPDATE__(false);
      }
      return {
        status: 'latest',
        remoteVersion: remote.version ?? CURRENT_BUILD_INFO.version,
        remoteVersionCode: remote.versionCode ?? CURRENT_BUILD_INFO.versionCode,
      };
    }
  } catch {
    // ignore fetch failures cleanly
  }

  if (window.__MINADENTAL_SW_UPDATE__) {
    await window.__MINADENTAL_SW_UPDATE__(true);
  }
  return { status: 'latest', remoteVersion: CURRENT_BUILD_INFO.version };
}

export async function runRealPlatformDiagnostics(): Promise<PlatformCheckItem[]> {
  const checks: PlatformCheckItem[] = [];

  // 1. Live Version & Triple-Sync Check
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    const data = res.ok ? ((await res.json()) as Partial<AppBuildInfo>) : null;
    const synced =
      !!data &&
      typeof data.versionCode === 'number' &&
      typeof data.ipaBuildNumber === 'number' &&
      data.versionCode === data.ipaBuildNumber;
    checks.push({
      id: 'version-sync',
      platform: 'PWA',
      title: 'همگام‌سازی نسخه PWA / APK / IPA',
      passed: Boolean(res.ok && synced),
      detail: data
        ? `نسخه ${data.version ?? CURRENT_BUILD_INFO.version} · کد APK ${data.versionCode ?? '-'} · بیلد IPA ${data.ipaBuildNumber ?? '-'}`
        : 'عدم دسترسی به فایل نسخه',
    });
  } catch {
    checks.push({
      id: 'version-sync',
      platform: 'PWA',
      title: 'همگام‌سازی نسخه PWA / APK / IPA',
      passed: false,
      detail: 'خطا در دریافت اطلاعات نسخه',
    });
  }

  // 2. Live Web App Manifest Check
  try {
    const res = await fetch(`/manifest.webmanifest?t=${Date.now()}`, { cache: 'no-store' });
    const manifest = res.ok
      ? ((await res.json()) as {
          display?: string;
          icons?: { sizes?: string; purpose?: string }[];
          shortcuts?: unknown[];
        })
      : null;
    const hasIcons =
      !!manifest?.icons?.some((i) => i.sizes === '192x192') &&
      !!manifest?.icons?.some((i) => i.sizes === '512x512');
    checks.push({
      id: 'pwa-manifest',
      platform: 'PWA',
      title: 'مانیفست استاندارد و آیکون‌های نصب',
      passed: Boolean(res.ok && manifest?.display === 'standalone' && hasIcons),
      detail: manifest
        ? `نمایش ${manifest.display} · ${manifest.icons?.length ?? 0} آیکون · ${manifest.shortcuts?.length ?? 0} میانبر`
        : 'مانیفست یافت نشد',
    });
  } catch {
    checks.push({
      id: 'pwa-manifest',
      platform: 'PWA',
      title: 'مانیفست استاندارد و آیکون‌های نصب',
      passed: false,
      detail: 'خطا در بررسی مانیفست',
    });
  }

  // 3. Service Worker & Offline Storage Check
  try {
    const hasSW = 'serviceWorker' in navigator;
    const reg = hasSW ? await navigator.serviceWorker.getRegistration() : undefined;
    const hasIDB = typeof indexedDB !== 'undefined';
    checks.push({
      id: 'sw-offline',
      platform: 'PWA',
      title: 'سرویس‌ورکر و پایگاه‌داده آفلاین',
      passed: Boolean(hasIDB && (reg || hasSW)),
      detail: reg?.active
        ? 'سرویس‌ورکر فعال + IndexedDB آماده'
        : hasIDB
        ? 'IndexedDB آماده (سرویس‌ورکر در حال ثبت)'
        : 'ذخیره‌سازی آفلاین در دسترس نیست',
    });
  } catch {
    checks.push({
      id: 'sw-offline',
      platform: 'PWA',
      title: 'سرویس‌ورکر و پایگاه‌داده آفلاین',
      passed: false,
      detail: 'خطا در بررسی سرویس‌ورکر',
    });
  }

  // 4. Android APK Manifest + AssetLinks Check
  try {
    const [manifestsRes, assetLinksRes] = await Promise.all([
      fetch(`/api/platform/manifests?t=${Date.now()}`, { cache: 'no-store' }),
      fetch(`/.well-known/assetlinks.json?t=${Date.now()}`, { cache: 'no-store' }),
    ]);
    const payloads = manifestsRes.ok
      ? ((await manifestsRes.json()) as {
          apk?: { packageId?: string; appVersionCode?: number };
          ipa?: { bundleId?: string; buildNumber?: number };
        })
      : null;
    const assetLinks = assetLinksRes.ok ? ((await assetLinksRes.json()) as unknown[]) : null;
    checks.push({
      id: 'android-apk',
      platform: 'APK',
      title: 'بسته اندروید (TWA / APK) و AssetLinks',
      passed: Boolean(
        manifestsRes.ok &&
          assetLinksRes.ok &&
          Array.isArray(assetLinks) &&
          payloads?.apk?.packageId === 'ir.minadental.app'
      ),
      detail: payloads?.apk
        ? `${payloads.apk.packageId} · کد نسخه ${payloads.apk.appVersionCode}`
        : 'مانیفست APK یافت نشد',
    });

    // 5. iOS IPA Manifest + Universal Links + WebClip Check
    const [aasaRes, webClipRes] = await Promise.all([
      fetch(`/.well-known/apple-app-site-association?t=${Date.now()}`, { cache: 'no-store' }),
      fetch(`/api/ios/webclip.mobileconfig?t=${Date.now()}`, { cache: 'no-store' }),
    ]);
    checks.push({
      id: 'ios-ipa',
      platform: 'IPA',
      title: 'بسته آیفون (IPA / Universal Links / WebClip)',
      passed: Boolean(
        manifestsRes.ok &&
          aasaRes.ok &&
          webClipRes.ok &&
          payloads?.ipa?.bundleId === 'ir.minadental.ios'
      ),
      detail: payloads?.ipa
        ? `${payloads.ipa.bundleId} · بیلد ${payloads.ipa.buildNumber}`
        : 'مانیفست IPA یافت نشد',
    });
  } catch {
    checks.push({
      id: 'android-apk',
      platform: 'APK',
      title: 'بسته اندروید (TWA / APK)',
      passed: false,
      detail: 'خطا در بررسی سرور پلتفرم',
    });
    checks.push({
      id: 'ios-ipa',
      platform: 'IPA',
      title: 'بسته آیفون (IPA / WebClip)',
      passed: false,
      detail: 'خطا در بررسی سرور آیفون',
    });
  }

  return checks;
}
