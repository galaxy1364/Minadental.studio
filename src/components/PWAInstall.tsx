import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  Download,
  HardDrive,
  Radio,
  RefreshCw,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { getSavedToothMood, ToothMood } from '../utils/clinicMood';
import { copyTextSafely } from '../utils/clipboard';
import {
  activateAllPhoneCapabilities,
  inspectPhoneCapabilitiesStatus,
  isPhoneSetupCompleted,
  markPhoneSetupCompleted,
  PhoneCapabilitiesActivationResult,
  PhoneCapabilitiesStatus,
  scheduleDelayedPhoneNotificationTest,
  sendServerWebPushTest,
} from '../utils/globalReminders';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture beforeinstallprompt globally as early as possible so it is never missed before React mounts
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((cb) => cb(globalDeferredPrompt));
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    promptListeners.forEach((cb) => cb(null));
    window.dispatchEvent(new CustomEvent('minadental:pwa-installed'));
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    if (globalDeferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt);
    }

    const listener = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
      if (!ev) {
        const nowStandalone =
          window.matchMedia('(display-mode: fullscreen)').matches ||
          window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as unknown as { standalone?: boolean }).standalone === true;
        if (nowStandalone) setIsInstalled(true);
      }
    };

    promptListeners.add(listener);
    return () => {
      promptListeners.delete(listener);
    };
  }, []);

  const install = async () => {
    const targetPrompt = deferredPrompt || globalDeferredPrompt;
    if (!targetPrompt) return false;
    await targetPrompt.prompt();
    const { outcome } = await targetPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
      window.dispatchEvent(new CustomEvent('minadental:pwa-installed'));
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!(deferredPrompt || globalDeferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function useLiveBuildVersion() {
  const compiledCode =
    typeof __APP_VERSION_CODE__ !== 'undefined' ? Number(__APP_VERSION_CODE__) : 10218;
  const compiledVersion =
    typeof __APP_VERSION__ !== 'undefined' ? String(__APP_VERSION__) : '1.3.0';

  const [buildInfo, setBuildInfo] = useState<{
    version: string;
    versionCode: number;
    ipaBuildNumber: number;
    buildTime?: string;
    justUpdatedFrom?: number | null;
    updateAvailable?: boolean;
  }>(() => {
    const justFrom = sessionStorage.getItem('minadental_updated_from_build');
    return {
      version: compiledVersion,
      versionCode: compiledCode,
      ipaBuildNumber: compiledCode,
      justUpdatedFrom: justFrom ? Number(justFrom) : null,
      updateAvailable: false,
    };
  });

  useEffect(() => {
    let mounted = true;
    const isInIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
    if (import.meta.env.DEV || isInIframe) return;
    const baseUrl = import.meta.env.BASE_URL || '/';

    const checkRemoteBuild = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const res = await fetch(`${baseUrl}version.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          version?: string;
          versionCode?: number;
          ipaBuildNumber?: number;
          buildTime?: string;
        };
        if (!mounted || typeof data.versionCode !== 'number') return;

        const compiledTime =
          typeof __APP_BUILD_TIME__ !== 'undefined' ? Date.parse(String(__APP_BUILD_TIME__)) : 0;
        const remoteTime = data.buildTime ? Date.parse(data.buildTime) : 0;
        const storedCode = Number(localStorage.getItem('minadental_installed_build_code') || '0');
        const isNewerCode =
          data.versionCode > compiledCode || (storedCode > 0 && data.versionCode > storedCode);
        const isNewerTime =
          Number.isFinite(compiledTime) &&
          Number.isFinite(remoteTime) &&
          compiledTime > 0 &&
          remoteTime > compiledTime + 60_000;
        if (isNewerCode || isNewerTime) {
          sessionStorage.setItem('minadental_updated_from_build', String(storedCode || compiledCode));
          localStorage.setItem('minadental_installed_build_code', String(data.versionCode));
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
          const swUpdater = (window as unknown as { __MINADENTAL_SW_UPDATE__?: (reload?: boolean) => Promise<void> }).__MINADENTAL_SW_UPDATE__;
          if (swUpdater) {
            await swUpdater(true);
          } else {
            window.location.reload();
          }
          return;
        }

        localStorage.setItem('minadental_installed_build_code', String(data.versionCode));
        setBuildInfo((prev) => ({
          ...prev,
          version: data.version || prev.version,
          versionCode: data.versionCode || prev.versionCode,
          ipaBuildNumber: data.ipaBuildNumber || data.versionCode || prev.ipaBuildNumber,
          buildTime: data.buildTime,
        }));
      } catch {
        // offline or preview
      }
    };

    void checkRemoteBuild();
    const interval = setInterval(() => void checkRemoteBuild(), 45_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkRemoteBuild();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      mounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const clearUpdateNotice = () => {
    sessionStorage.removeItem('minadental_updated_from_build');
    setBuildInfo((prev) => ({ ...prev, justUpdatedFrom: null }));
  };

  return { buildInfo, clearUpdateNotice };
}

/**
 * Automatic PWA Install, Live Build Update, and Post-Install 1-Tap Phone Connection Modal:
 * - Opens automatically when outside standalone mode (or ?install=1).
 * - Automatically opens the 1-Tap "اتصال خودکار به گوشی" sheet right after installation
 *   (`appinstalled` / accepted install) AND on first launch in installed PWA standalone mode
 *   so notifications, background sync, OS icon badge, and persistent offline storage connect in 1 tap.
 */
export const PWAInstallAutoModal: React.FC<{deferSetup?: boolean}> = ({deferSetup = false}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { buildInfo, clearUpdateNotice } = useLiveBuildVersion();
  const [open, setOpen] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [phoneSetupOpen, setPhoneSetupOpen] = useState(false);
  const [phoneStatus, setPhoneStatus] = useState<PhoneCapabilitiesStatus | null>(null);
  const [activatingPhone, setActivatingPhone] = useState(false);
  const [activationResult, setActivationResult] =
    useState<PhoneCapabilitiesActivationResult | null>(null);
  const [liveMood, setLiveMood] = useState<ToothMood>(() => getSavedToothMood());
  const [copiedDirectLink, setCopiedDirectLink] = useState(false);
  const [testingLockPush, setTestingLockPush] = useState(false);
  const [lockPushFeedback, setLockPushFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const refreshPhoneStatus = async () => {
    const st = await inspectPhoneCapabilitiesStatus();
    setPhoneStatus(st);
    return st;
  };

  useEffect(() => {
    const onMood = (ev: Event) => {
      const m = (ev as CustomEvent<{ mood?: ToothMood }>).detail?.mood;
      if (m) setLiveMood(m);
    };
    window.addEventListener('minadental:mood-changed', onMood);
    return () => window.removeEventListener('minadental:mood-changed', onMood);
  }, []);

  // Open 1-Tap Phone Connect immediately upon fresh PWA installation or explicit open event
  useEffect(() => {
    const openPhoneSetupSheet = async () => {
      setOpen(false);
      setActivationResult(null);
      await refreshPhoneStatus();
      setPhoneSetupOpen(true);
    };

    const onPwaInstalled = () => {
      void openPhoneSetupSheet();
    };
    const onExplicitOpen = () => {
      void openPhoneSetupSheet();
    };

    window.addEventListener('minadental:pwa-installed', onPwaInstalled);
    window.addEventListener('minadental:open-phone-setup', onExplicitOpen);
    return () => {
      window.removeEventListener('minadental:pwa-installed', onPwaInstalled);
      window.removeEventListener('minadental:open-phone-setup', onExplicitOpen);
    };
  }, []);

  // Auto-open on first launch inside installed PWA (iPhone Home Screen / Android APK / PWA) or ?setup=phone
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const forcePhoneSetup = params.get('setup') === 'phone';
    if (forcePhoneSetup) {
      void refreshPhoneStatus().then(() => setPhoneSetupOpen(true));
      return;
    }

    if (!isInstalled) return;
    if (isPhoneSetupCompleted()) return;
    if (sessionStorage.getItem('minadental_phone_setup_dismissed') === '1') return;

    const timer = window.setTimeout(() => {
      void refreshPhoneStatus().then((st) => {
        if (st.permission !== 'granted' || !st.persistentStorage) {
          setPhoneSetupOpen(true);
        } else {
          markPhoneSetupCompleted();
        }
      });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [isInstalled]);

  useEffect(() => {
    if (isInstalled) {
      setOpen(false);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const forceInstallParam = params.get('install') === '1' || params.get('pwa') === '1';
    const dismissedOnce = sessionStorage.getItem('minadental_install_modal_dismissed') === '1';
    const isTopLevelWindow = (() => {
      try {
        return window.self === window.top;
      } catch {
        return false;
      }
    })();

    if (forceInstallParam) {
      setOpen(true);
      setBannerVisible(false);
      return;
    }

    // Show a clean non-blocking install banner instead of locking the dashboard on startup
    if (isTopLevelWindow && !dismissedOnce) {
      setBannerVisible(true);
    }
  }, [isInstalled, isInstallable, isIOS]);

  const handleDismissInstall = () => {
    sessionStorage.setItem('minadental_install_modal_dismissed', '1');
    setOpen(false);
    setBannerVisible(false);
    // If on non-iOS browser and phone notifications haven't been connected yet, offer 1-tap connect right away
    if (
      !isIOS &&
      !isPhoneSetupCompleted() &&
      sessionStorage.getItem('minadental_phone_setup_dismissed') !== '1'
    ) {
      void refreshPhoneStatus().then((st) => {
        if (st.permission === 'default') {
          setPhoneSetupOpen(true);
        }
      });
    }
  };

  const handleDismissPhoneSetup = () => {
    sessionStorage.setItem('minadental_phone_setup_dismissed', '1');
    setPhoneSetupOpen(false);
  };

  const handleActivateAllPhone = async () => {
    setActivatingPhone(true);
    setLockPushFeedback(null);
    try {
      const res = await activateAllPhoneCapabilities();
      setActivationResult(res);
      setPhoneStatus(res);
      if (res.notificationsGranted) {
        markPhoneSetupCompleted();
      }
    } finally {
      setActivatingPhone(false);
    }
  };

  const handleCopyDirectPhoneLink = async () => {
    const url = window.location.href;
    const copied = await copyTextSafely(url);
    if (copied) {
      setCopiedDirectLink(true);
      window.setTimeout(() => setCopiedDirectLink(false), 2600);
    }
  };

  const handleTestLockScreenPush = async () => {
    setTestingLockPush(true);
    setLockPushFeedback(null);
    try {
      const serverRes = await sendServerWebPushTest(5);
      if (serverRes.ok) {
        setLockPushFeedback({
          ok: true,
          message: 'پوش ۵ ثانیه‌ای ارسال شد — الان صفحه گوشی را قفل کنید ✓',
        });
        await refreshPhoneStatus();
        return;
      }
      const localRes = await scheduleDelayedPhoneNotificationTest(5, liveMood);
      setLockPushFeedback({
        ok: localRes.ok,
        message: localRes.ok
          ? 'تست ۵ ثانیه‌ای زمان‌بندی شد — الان صفحه گوشی را قفل کنید ✓'
          : localRes.message,
      });
    } finally {
      setTestingLockPush(false);
    }
  };

  const notifReady = Boolean(
    activationResult?.notificationsGranted || phoneStatus?.permission === 'granted'
  );
  // Show green ONLY when a genuine VAPID Web Push subscription exists (never swActive alone)
  const pushReady = Boolean(
    activationResult?.pushSubscribed || phoneStatus?.pushSubscribed
  );
  const storageReady = Boolean(
    activationResult?.persistentStorage || phoneStatus?.persistentStorage
  );
  const cameraReady =
    (activationResult?.cameraPermission || phoneStatus?.cameraPermission) === 'granted';
  const wakeLockReady = Boolean(
    activationResult?.wakeLockReady || phoneStatus?.wakeLockSupported
  );
  const isEmbeddedIframe = Boolean(
    activationResult?.isEmbeddedIframe ?? phoneStatus?.isEmbeddedIframe
  );
  const isNotifDenied =
    (activationResult?.permission || phoneStatus?.permission) === 'denied';

  return (
    <>
      {/* Live Auto-Update Confirmation Toast when versionCode increments */}
      {buildInfo.justUpdatedFrom && (
        <div className="fixed top-14 inset-x-3 z-[75] mx-auto max-w-md rounded-2xl bg-emerald-950/95 text-white px-4 py-3 shadow-xl border border-emerald-400/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="text-xs">
              <p className="font-black">
                ارتقای خودکار به نسخه {buildInfo.version} (بیلد {buildInfo.versionCode}) انجام شد
              </p>
              <p className="text-[11px] text-emerald-200 font-bold">
                ارتقا از بیلد {buildInfo.justUpdatedFrom} به {buildInfo.versionCode} با موفقیت انجام شد
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearUpdateNotice}
            className="px-2.5 py-1 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-[11px] font-black shrink-0"
          >
            تأیید
          </button>
        </div>
      )}

      {/* Non-Blocking Compact Install Banner (does not lock the workspace on startup) */}
      {!deferSetup && !isInstalled && bannerVisible && !open && !phoneSetupOpen && (
        <div
          dir="rtl"
          className="fixed bottom-24 inset-x-3 z-[40] mx-auto max-w-md rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-violet-200 dark:border-violet-800/80 px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ExpressiveToothMascot
              mood={liveMood}
              size={34}
              showSparkles={false}
              className="shrink-0"
              label="مینادنتال"
            />
            <div className="min-w-0">
              <p className="text-xs font-black text-slate-900 dark:text-slate-50 truncate">
                نصب نسخه سریع مینادنتال
              </p>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                دسترسی مستقیم از صفحه اصلی و یادآورهای مطب
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                if (isInstallable) {
                  const ok = await install();
                  if (ok) {
                    setBannerVisible(false);
                    await refreshPhoneStatus();
                    setPhoneSetupOpen(true);
                  }
                } else {
                  setBannerVisible(false);
                  setOpen(true);
                }
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-black whitespace-nowrap"
            >
              {isInstallable ? 'نصب' : 'راهنما'}
            </button>
            <button
              type="button"
              onClick={handleDismissInstall}
              aria-label="بستن پیشنهاد نصب"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Pre-Install Modal (explicit ?install=1 or banner guide click) */}
      {!deferSetup && !isInstalled && open && !phoneSetupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/60 p-3.5"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-2xl border-2 border-violet-200 dark:border-violet-800/70 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <ExpressiveToothMascot
                  mood={liveMood}
                  size={48}
                  showSparkles={false}
                  className="shrink-0 drop-shadow-sm"
                  label="مینادنتال"
                />
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 id="pwa-install-title" className="text-base font-black text-slate-900 dark:text-slate-100">نصب و به‌روزرسانی مینادنتال</h3>
                    <span className="px-2 py-0.5 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200 text-[11px] font-black tabular-nums">
                      v{buildInfo.version} · بیلد {buildInfo.versionCode}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    دسترسی سریع‌تر از صفحه اصلی و دریافت به‌موقع یادآورهای مطب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissInstall}
                aria-label="بستن"
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1-Click Native Chromium/Android Install Button */}
            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) {
                    setOpen(false);
                    await refreshPhoneStatus();
                    setPhoneSetupOpen(true);
                  }
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white text-sm font-black shadow-md flex items-center justify-center gap-2 active:scale-98 transition"
              >
                <Download className="w-5 h-5 shrink-0" />
                <span>نصب فوری اپلیکیشن مینادنتال (با ۱ کلیک)</span>
              </button>
            )}

            {/* iPhone / iPad (iOS) Direct Profile + Safari Add to Home Screen */}
            <div className="space-y-2.5 text-xs">
              <div className="rounded-2xl bg-violet-50/90 p-3.5 border border-violet-200 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-black text-violet-950 flex items-center gap-1.5 min-w-0">
                    <Share className="w-4 h-4 text-violet-700 shrink-0" />
                    <span>
                      نصب در آیفون و آیپد{' '}
                      <span dir="ltr" className="inline-block">(iOS / Safari)</span>:
                    </span>
                  </p>
                  <a
                    href={`${import.meta.env.BASE_URL || '/'}MinaDental-iOS-Signed.mobileconfig`}
                    download="MinaDental-iOS-Signed.mobileconfig"
                    className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-[11px] font-extrabold hover:bg-violet-700 whitespace-nowrap shrink-0"
                  >
                    دانلود پروفایل iOS
                  </a>
                </div>
                <p className="text-slate-700 font-bold leading-relaxed">
                  ۱. در نوار پایین Safari دکمه <strong>Share</strong> را بزنید.
                  <br />
                  ۲. گزینه <strong>Add to Home Screen</strong> را بزنید؛ پس از باز کردن از هوم‌اسکرین،
                  اتصال نوتیفیکیشن گوشی خودکار باز می‌شود.
                </p>
              </div>

              {!isInstallable && !isIOS && (
                <div className="rounded-2xl bg-sky-50/90 p-3.5 border border-sky-200 space-y-1.5">
                  <p className="font-black text-sky-950 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-sky-700" />
                    <span>نصب در اندروید و کروم (Android / Chrome):</span>
                  </p>
                  <p className="text-slate-700 font-bold leading-relaxed">
                    منوی سه نقطه بالای مرورگر ← <strong>Install app</strong> یا{' '}
                    <strong>Add to Home screen</strong>
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                <BellRing className="w-3.5 h-3.5" />
                فعال‌سازی خودکار نوتیفیکیشن پس از نصب
              </span>
              <button
                type="button"
                onClick={handleDismissInstall}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                ورود به برنامه
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Automatic 1-Tap Phone Capabilities Onboarding Sheet (Post-Install & First Launch) */}
      {!deferSetup && phoneSetupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="اتصال خودکار به گوشی"
          dir="rtl"
          className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-slate-950/60 p-3.5"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-2xl border-2 border-violet-200/90 dark:border-violet-800/70 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <ExpressiveToothMascot
                  mood={notifReady ? 'happy' : liveMood}
                  size={48}
                  showSparkles={false}
                  className="shrink-0 drop-shadow-sm"
                  label="مینادنتال"
                />
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-slate-100">اتصال خودکار به گوشی</h3>
                  <p className="text-[11.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    فعال‌سازی همه امکانات ضروری مطب با یک لمس
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissPhoneSetup}
                aria-label="بستن"
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between rounded-2xl bg-violet-50/85 border border-violet-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <BellRing className="w-4 h-4 text-violet-600 shrink-0" />
                  <span className="text-xs font-black text-slate-800">
                    نوتیفیکیشن یادآوری گوشی (چک، قسط، نوبت، لابراتوار)
                  </span>
                </div>
                {notifReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <CircleDot className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-fuchsia-50/85 border border-fuchsia-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <RefreshCw className="w-4 h-4 text-fuchsia-600 shrink-0" />
                  <span className="text-xs font-black text-slate-800">
                    پوش ۲۴ ساعته سرور (حتی در قفل صفحه و بسته بودن اپ)
                  </span>
                </div>
                {pushReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <CircleDot className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-emerald-50/85 border border-emerald-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <HardDrive className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-black text-slate-800">
                    حافظه دائمی آفلاین + نشانگر عدد یادآور روی آیکون
                  </span>
                </div>
                {storageReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <CircleDot className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-sky-50/85 border border-sky-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Camera className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="text-xs font-black text-slate-800">
                    دوربین اسکنر بارکد/ایمپلنت و میکروفون
                  </span>
                </div>
                {cameraReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <CircleDot className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-indigo-50/85 border border-indigo-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Radio className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-black text-slate-800">
                    بیدارماندن مطب (Wake Lock) + شناساگر تماس ورودی
                  </span>
                </div>
                {wakeLockReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <CircleDot className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </div>
            </div>

            {/* Embedded iframe preview recovery */}
            {isEmbeddedIframe && !notifReady && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 space-y-2">
                <p className="text-[11.5px] font-black text-amber-900 leading-relaxed">
                  در پنجره پیش‌نمایش، مرورگر اجازه نوتیفیکیشن نمی‌دهد. لینک مستقیم را کپی کنید و در کروم/سافاری گوشی باز کنید:
                </p>
                <button
                  type="button"
                  onClick={handleCopyDirectPhoneLink}
                  className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center justify-center gap-1.5 transition"
                >
                  {copiedDirectLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>لینک مستقیم کپی شد ✓ در مرورگر گوشی Paste کنید</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>کپی لینک مستقیم گوشی</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Blocked permission 2-step guide outside iframe */}
            {!isEmbeddedIframe && isNotifDenied && !notifReady && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11.5px] font-bold text-amber-950 leading-relaxed">
                مجوز نوتیفیکیشن در مرورگر مسدود شده است:
                <br />
                ۱. روی آیکون تنظیمات/قفل کنار آدرس مرورگر بزنید.
                <br />
                ۲. بخش <strong>Notifications</strong> را روی <strong>Allow</strong> بگذارید و دوباره بزنید.
              </div>
            )}

            {activationResult && (
              <div
                className={`rounded-2xl px-3.5 py-2.5 text-xs font-black border ${
                  activationResult.notificationsGranted
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
                }`}
              >
                {activationResult.message}
              </div>
            )}

            {/* Immediate 5-second Lock-Screen Push Test right inside Phone Connect sheet */}
            {notifReady && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={testingLockPush}
                  onClick={handleTestLockScreenPush}
                  className="w-full py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {testingLockPush
                      ? 'در حال ارسال پوش ۵ ثانیه‌ای...'
                      : 'تست پوش ۵ ثانیه‌ای قفل صفحه (بزنید و گوشی را قفل کنید)'}
                  </span>
                </button>
                {lockPushFeedback && (
                  <p
                    className={`text-[11px] font-black text-center ${
                      lockPushFeedback.ok ? 'text-emerald-700' : 'text-amber-800'
                    }`}
                  >
                    {lockPushFeedback.message}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={activatingPhone}
                onClick={handleActivateAllPhone}
                className="flex-1 py-3.5 px-4 rounded-2xl bg-gradient-to-l from-violet-600 via-fuchsia-600 to-indigo-600 text-white text-sm font-black shadow-lg flex items-center justify-center gap-2 active:scale-98 transition disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {activatingPhone
                    ? 'در حال اتصال به گوشی...'
                    : notifReady && pushReady
                    ? 'اتصال کامل ۲۴ ساعته فعال است ✓'
                    : notifReady
                    ? 'تکمیل اتصال پوش ۲۴ ساعته و دوربین'
                    : 'فعال‌سازی همه امکانات گوشی'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDismissPhoneSetup}
                className="px-4 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
              >
                {notifReady ? 'ورود به برنامه' : 'فعلاً نه'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [liveMood, setLiveMood] = useState<ToothMood>(() => getSavedToothMood());

  useEffect(() => {
    const onMood = (ev: Event) => {
      const m = (ev as CustomEvent<{ mood?: ToothMood }>).detail?.mood;
      if (m) setLiveMood(m);
    };
    window.addEventListener('minadental:mood-changed', onMood);
    return () => window.removeEventListener('minadental:mood-changed', onMood);
  }, []);

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else {
            setShowGuide(true);
          }
        }}
        aria-label={compact ? 'نصب برنامه' : undefined}
        title="نصب برنامه مینادنتال"
        className={`flex items-center justify-center gap-1.5 rounded-2xl font-semibold transition active:scale-95 whitespace-nowrap shrink-0 ${
          compact
            ? 'bg-violet-100 text-violet-800 hover:bg-violet-200 w-[44px] sm:w-auto sm:px-3 min-w-[44px] min-h-[44px] text-xs'
            : 'bg-violet-600 text-white hover:bg-violet-700 px-4 py-2.5 text-sm shadow-sm min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {compact ? 'نصب' : isInstallable ? 'نصب فوری اپ' : isIOS ? 'نصب روی آیفون' : 'نصب روی گوشی'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-violet-100 dark:border-violet-800/70 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ExpressiveToothMascot
                  mood={liveMood}
                  size={44}
                  showSparkles={false}
                  className="shrink-0 drop-shadow-sm"
                  label="مینادنتال"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    نصب مینادنتال روی صفحه اصلی
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    نسخه تمام‌صفحه آیفون (iOS) و اندروید (PWA)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="بستن"
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setShowGuide(false);
                }}
                className="w-full py-3 rounded-2xl bg-violet-600 text-white text-sm font-black flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                نصب مستقیم با ۱ کلیک
              </button>
            )}

            <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
              <div className="rounded-2xl bg-violet-50/70 p-3.5 border border-violet-100 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-violet-900 flex items-center gap-1.5">
                    <Share className="w-4 h-4 shrink-0" />
                    <span>
                      آیفون و آیپد <span dir="ltr" className="inline-block">(Safari)</span>:
                    </span>
                  </p>
                  <a
                    href={`${import.meta.env.BASE_URL || './'}MinaDental-iOS-Signed.mobileconfig`}
                    download="MinaDental-iOS-Signed.mobileconfig"
                    className="px-2.5 py-1 rounded-xl bg-violet-600 text-white text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    پروفایل مستقیم iOS
                  </a>
                </div>
                <p className="text-xs text-slate-700">
                  ۱. در نوار پایین مرورگر Safari دکمه <strong>Share</strong> (مربع و فلش رو به بالا)
                  را بزنید.
                  <br />
                  ۲. گزینه <strong>Add to Home Screen</strong> (افزودن به صفحه اصلی) را انتخاب کنید
                  تا آیکون بنفش مینادنتال اضافه شود.
                </p>
              </div>

              <div className="rounded-2xl bg-sky-50/70 p-3.5 border border-sky-100">
                <p className="font-bold text-sky-900 mb-1">
                  اندروید <span dir="ltr" className="inline-block">(Chrome / Edge)</span>:
                </p>
                <p className="text-xs text-slate-700">
                  منوی سه نقطه بالای مرورگر را باز کرده و <strong>Install app</strong> یا{' '}
                  <strong>Add to Home screen</strong> را انتخاب کنید.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-3 rounded-2xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-2xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hide-on-keyboard">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>حالت آفلاین — ذخیره محلی و همگام‌سازی خودکار به محض اتصال اینترنت</span>
    </div>
  );
};
