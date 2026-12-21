import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { applyDisplayPrefsToDom, getDisplayPrefs } from './utils/displayScale';
import {
  autoSyncIfOutdated,
  cleanupSyncQueryParams,
  forceSyncPhoneUpdate,
} from './utils/pwaUpdater';

applyDisplayPrefsToDom(getDisplayPrefs());
cleanupSyncQueryParams();

if (typeof window !== 'undefined') {
  const CHUNK_RELOAD_KEY = 'minadental_chunk_reload_at';
  const attemptChunkRecovery = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
      if (!Number.isFinite(lastReload) || Date.now() - lastReload > 20_000) {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
        void forceSyncPhoneUpdate();
      }
    } catch {
      // ignore restricted storage contexts
    }
  };
  const isDynamicChunkError = (msg: string) =>
    /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      msg
    );

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    attemptChunkRecovery();
  });

  window.addEventListener('error', (event) => {
    if (event.message && isDynamicChunkError(event.message)) {
      attemptChunkRecovery();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (event.reason instanceof Error && event.reason.message === 'CANCELLED') {
      event.preventDefault();
      return;
    }
    const reasonMsg =
      event.reason instanceof Error ? event.reason.message : String(event.reason || '');
    if (reasonMsg && isDynamicChunkError(reasonMsg)) {
      event.preventDefault();
      attemptChunkRecovery();
    }
  });
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (isInIframe) {
    // Inside preview iframe: clear caches & unregister SW so preview always opens cleanly
    try {
      if ('caches' in window) {
        void caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => {});
      }
      void navigator.serviceWorker
        .getRegistrations()
        .then(async (regs) => {
          for (const reg of regs) {
            await reg.unregister();
          }
        })
        .catch(() => {});
    } catch {
      // ignore strict sandboxed iframe access errors
    }
  } else if (import.meta.env.DEV) {
    // Outside iframe in dev/mobile browser: register clean pass-through SW for real OS/Phone notifications
    const baseUrl = import.meta.env.BASE_URL || './';
    void navigator.serviceWorker
      .register(`${baseUrl}pwa-sw.js`, { scope: baseUrl })
      .catch((err) => {
        console.warn('[sw] dev pass-through registration failed:', err instanceof Error ? err.message : String(err));
      });
  } else {
    const baseUrl = import.meta.env.BASE_URL || './';
    const hadController = Boolean(navigator.serviceWorker.controller);
    let hasReloadedForController = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || hasReloadedForController) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      hasReloadedForController = true;
      window.location.reload();
    });

    const scheduleSwRegistration = () => {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          void updateSW(true);
        },
        onRegisteredSW(_swUrl, registration) {
          const triggerCheck = () => {
            if (registration) {
              void registration.update().catch((err) => {
                console.warn('[sw] update check failed:', err instanceof Error ? err.message : String(err));
              });
            }
            void autoSyncIfOutdated();
          };

          triggerCheck();
          setInterval(triggerCheck, 45 * 1000);

          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              triggerCheck();
            }
          });
          window.addEventListener('focus', triggerCheck);
          window.addEventListener('online', triggerCheck);
        },
        onRegisterError() {
          void navigator.serviceWorker
            .register(`${baseUrl}pwa-sw.js`, { scope: baseUrl })
            .catch((err) => {
              console.warn('[sw] fallback registration failed:', err instanceof Error ? err.message : String(err));
            });
          void autoSyncIfOutdated();
        },
      });
      window.__MINADENTAL_SW_UPDATE__ = updateSW;
      void autoSyncIfOutdated();
    };

    // Check immediately on boot so outdated phones upgrade without waiting
    void autoSyncIfOutdated();

    if (document.readyState === 'complete') {
      window.setTimeout(scheduleSwRegistration, 400);
    } else {
      window.addEventListener(
        'load',
        () => {
          window.setTimeout(scheduleSwRegistration, 400);
        },
        { once: true }
      );
    }
  }
}

createRoot(document.getElementById('root')!).render(<App />);
