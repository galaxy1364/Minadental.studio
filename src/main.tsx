import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true);
  },
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      // Periodically check for PWA/APK updates while clinic tab stays open
      setInterval(() => {
        void registration.update();
      }, 15 * 60 * 1000);
    }
  },
});

if (typeof window !== 'undefined') {
  window.__MINADENTAL_SW_UPDATE__ = updateSW;
}

createRoot(document.getElementById('root')!).render(<App />);
