import { initializeApp } from 'firebase/app';
import { initializeAuth, GoogleAuthProvider, signInWithPopup, signOut, inMemoryPersistence, browserPopupRedirectResolver } from 'firebase/auth';
import config from '../../firebase-applet-config.json';
import { checkIdentity } from './check.mjs';

const result = document.querySelector('output');
const start = document.querySelector('button');
const messages = {
  OK: 'هویت حساب تأیید شد. دسترسی به اطلاعات مطب همچنان بسته است.',
  ACCOUNT: 'حساب گوگل با ایمیل تأییدشده لازم است.',
  ROLE: 'نقش authenticated در توکن Firebase وجود ندارد.',
  PROJECT: 'شناسه پروژه با مینادنتال یکسان نیست.',
  GATEWAY: 'توکن پذیرفته نشد. تنظیمات اتصال Firebase و اعتبار توکن را بررسی کنید.',
  DENIED: 'دامنه یا مشخصات حساب پذیرفته نشد.',
  FAILED: 'آزمون کامل نشد. اتصال اینترنت و تنظیمات ورود را بررسی کنید.'
};
if (['https://summer-berm-f01dl.web.app','https://summer-berm-f01dl.firebaseapp.com'].includes(location.origin)
    && window.self === window.top && config.projectId === 'summer-berm-f01dl') {
  const app = initializeApp(config, 'identity-diagnostic');
  const auth = initializeAuth(app, {persistence:inMemoryPersistence, popupRedirectResolver:browserPopupRedirectResolver});
  start.disabled = false;
  start.onclick = async () => {
    start.disabled = true;
    result.textContent = 'در حال بررسی…';
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({prompt:'select_account'});
      const {user} = await signInWithPopup(auth,provider);
      const code = await checkIdentity(user);
      result.textContent = code+' — '+messages[code];
    } catch (error) {
      result.textContent = error?.code === 'auth/popup-blocked' ? 'پنجره ورود مسدود شده است.' : messages.FAILED;
    } finally {
      await signOut(auth).catch(()=>{});
      start.disabled = false;
    }
  };
} else result.textContent = 'آزمون فقط روی دامنهٔ اصلی Firebase فعال است.';
