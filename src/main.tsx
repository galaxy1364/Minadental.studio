import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  // Always clear any stale caches that might have been stored by a previous service worker
  if ('caches' in window) {
    void caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }

  if (import.meta.env.DEV || isInIframe) {
    // Inside AI Studio preview iframe or dev mode: unregister any active service workers so preview always opens cleanly
    void navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        for (const reg of regs) {
          await reg.unregister();
        }
      })
      .catch(() => {});
  } else {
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
        void navigator.serviceWorker.register('/pwa-sw.js', { scope: '/' }).catch(() => {});
      },
    });
    window.__MINADENTAL_SW_UPDATE__ = updateSW;
  }
}

createRoot(document.getElementById('root')!).render(<App />);
