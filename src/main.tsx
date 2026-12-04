import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { applyDisplayPrefsToDom, getDisplayPrefs } from './utils/displayScale';

applyDisplayPrefsToDom(getDisplayPrefs());

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (import.meta.env.DEV || isInIframe) {
    // Inside AI Studio preview iframe or dev mode: clear caches & unregister SW so preview always opens cleanly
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
  } else {
    const baseUrl = import.meta.env.BASE_URL || './';
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          setInterval(() => {
            void registration.update();
          }, 15 * 60 * 1000);
        }
      },
      onRegisterError() {
        void navigator.serviceWorker
          .register(`${baseUrl}pwa-sw.js`, { scope: baseUrl })
          .catch(() => {});
      },
    });
    window.__MINADENTAL_SW_UPDATE__ = updateSW;
  }
}

createRoot(document.getElementById('root')!).render(<App />);
