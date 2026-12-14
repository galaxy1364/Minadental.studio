import { toJalaali } from 'jalaali-js';
import { useCallback, useEffect, useState } from 'react';
import { toPersianDigits, PERSIAN_MONTHS } from './jalali';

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
  buildTime: typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : '2026-12-14T00:00:00.000Z',
  apkPackageId: 'ir.minadental.app',
  ipaBundleId: 'ir.minadental.ios',
};

export function formatBuildTimeJalali(isoString?: string): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    const j = toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const monthName = PERSIAN_MONTHS[j.jm - 1] || '';
    return `${toPersianDigits(j.jd)} ${monthName} ${toPersianDigits(j.jy)} — ساعت ${toPersianDigits(`${hours}:${minutes}`)}`;
  } catch {
    return isoString;
  }
}

export async function fetchServerBuildInfo(): Promise<AppBuildInfo | null> {
  try {
    const res = await fetch(`/version.json?_t=${Date.now()}&_r=${Math.random()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as AppBuildInfo;
  } catch {
    return null;
  }
}

export async function forceSyncPhoneUpdate(): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        'minadental_just_force_updated',
        JSON.stringify({
          at: Date.now(),
          fromCode: CURRENT_BUILD_INFO.versionCode,
        })
      );
      sessionStorage.removeItem('minadental_chunk_reload_at');
    }

    // 1. Unregister all existing service workers
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        await reg.unregister();
      }
    }

    // 2. Clear all browser CacheStorage caches
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((name) => caches.delete(name)));
    }
  } catch {
    // continue to reload
  }

  // 3. Force hard reload with timestamp query param to bypass mobile browser disk cache
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('_sync', String(Date.now()));
    window.location.href = url.toString();
  }
}

export function useLiveBuildSync() {
  const [remoteBuild, setRemoteBuild] = useState<AppBuildInfo | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [justUpdated, setJustUpdated] = useState<{ fromCode: number; at: number } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem('minadental_just_force_updated');
      if (raw) {
        sessionStorage.removeItem('minadental_just_force_updated');
        return JSON.parse(raw);
      }
    } catch {
      // ignore
    }
    return null;
  });

  const check = useCallback(async () => {
    setIsChecking(true);
    const remote = await fetchServerBuildInfo();
    if (remote) {
      setRemoteBuild(remote);
      setLastChecked(new Date());
    }
    setIsChecking(false);
  }, []);

  useEffect(() => {
    void check();
    const timer = setInterval(() => void check(), 30_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void check();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
    };
  }, [check]);

  const isUpdateAvailable = Boolean(
    remoteBuild &&
      typeof remoteBuild.versionCode === 'number' &&
      remoteBuild.versionCode > CURRENT_BUILD_INFO.versionCode
  );

  const isSynced = Boolean(
    remoteBuild &&
      typeof remoteBuild.versionCode === 'number' &&
      remoteBuild.versionCode <= CURRENT_BUILD_INFO.versionCode
  );

  return {
    localBuild: CURRENT_BUILD_INFO,
    remoteBuild,
    isChecking,
    isUpdateAvailable,
    isSynced,
    lastChecked,
    justUpdated,
    clearJustUpdated: () => setJustUpdated(null),
    checkNow: check,
    forceSyncNow: forceSyncPhoneUpdate,
  };
}

export async function checkAndUpgradeApp(): Promise<{
  status: 'updated' | 'latest' | 'offline';
  remoteVersion?: string;
  remoteVersionCode?: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline' };
  }

  try {
    const remote = await fetchServerBuildInfo();
    if (remote) {
      if (
        typeof remote.versionCode === 'number' &&
        remote.versionCode > CURRENT_BUILD_INFO.versionCode
      ) {
        await forceSyncPhoneUpdate();
        return {
          status: 'updated',
          remoteVersion: remote.version,
          remoteVersionCode: remote.versionCode,
        };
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
