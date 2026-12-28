# ماتریس تست دستگاه و پلتفرم (`DEVICE_TEST_MATRIX.md`)

> **شفافیت درباره «iOS 27»:** در این کانتینر لینوکس بدون دسترسی به مستندات رسمی زنده Apple Developer / Xcode، نسخه رسمی و APIهای دقیق «iOS 27» تأیید مستقل نشده‌اند (`UNVERIFIED`). پیاده‌سازی فعلی مبتنی بر کلاس‌های CSS `ios27-glass`، متاتگ‌های استاندارد PWA/WebKit (`index.html`, `public/manifest.webmanifest`)، `src/utils/iosCapabilities.ts` و فایل `public/MinaDental-iOS-Signed.mobileconfig` است.

| پلتفرم / دستگاه | نصب / اجرا | آفلاین / IndexedDB | کیبورد / Safe-Area / RTL | اعلان / Push | Hardware (POS / Caller ID) | وضعیت |
|---|---|---|---|---|---|---|
| Chrome Desktop (Headless Linux) | `PASS` (فازهای قبلی) | `NOT_RUN` (این نوبت) | `PASS` (`audit:ui-mobile` قبلی) | `NOT_RUN` | `BLOCKED` | `YELLOW` |
| WebKit / Safari Linux | `BLOCKED` (`libwebkit2gtk` ناموجود) | `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` |
| Android فیزیکی (ضعیف/متوسط) | `NOT_RUN` / `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` |
| iPhone فیزیکی / iOS Safari / TestFlight | `BLOCKED` (بدون macOS/Xcode/دستگاه) | `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` | `BLOCKED` |
| پلاگین USB/Serial دستگاه PC-POS | — | — | — | — | `BLOCKED` (فقط شبیه‌سازی) | `BLOCKED` |
| درگاه پیامک واقعی (KaveNegar/Melipayamak) | — | — | — | — | `BLOCKED` (کلیدهای env غیرفعال) | `BLOCKED` |
