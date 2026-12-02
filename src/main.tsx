import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Clean up any stale dev-sw.js registrations and register our clean standard /pwa-sw.js for full PWA installability
    void navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        for (const reg of regs) {
          if (
            reg.active?.scriptURL.includes('dev-sw.js') ||
            reg.installing?.scriptURL.includes('dev-sw.js')
          ) {
            await reg.unregister();
          }
        }
        await navigator.serviceWorker.register('/pwa-sw.js', { scope: '/' });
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
