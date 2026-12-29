# V6 Release Blockers (`docs/engineering/V6_RELEASE_BLOCKERS.md`)

**وضعیت فعلی انتشار واقعی و ورود انبوه اطلاعات بیماران: `RED / HOLD`**

| شناسه | اولویت | حوزه | توضیح واقعی | وضعیت | راه حل / نیاز |
|---|---|---|---|---|---|
| `BUG-P0-001` | P0 | Cloud DB | طبق `PROJECT_STATUS.md`: `rowsecurity=false`, نبود FK/Trigger/Exclude در دیتابیس توسعه ابری | `BLOCKED` | بکاپ + مجوز صریح مالک + اجرای `migrations/0002..0004` |
| `BUG-P1-004` | P1 | Auth/Security | تنظیم نبودن `STAFF_SESSION_SECRET` در محیط اجرا | `BLOCKED` | تنظیم متغیر محیطی امن در محیط تولید |
| `BUG-V5-004` | P0 | M18 Outbox | در یک اجرای قبلی مرورگر با قطع POST، صف خالی ولی SELECT خالی بود | `IN_PROGRESS` | در کد: سخت‌سازی تأیید `ack.ok === true` روی هر ۷ نوع outbox + `10/10` PG16 زنده پاس شد؛ تکرار مرورگر Playwright برای بستن قطعی باقی است |
| `CI-C2A-001` | P2 | CI | `C2A mounted provider regression` (`52387791448`) روی `bccaf5c` شکست می‌خورد | `OPEN` | بررسی fixture/تفاوت طراحی C2A با UX فعلی `main` |
| `HW-IOS-27` | P1 | M17 | نبود iPhone فیزیکی با iOS 27 / Xcode 27 / Android فیزیکی / Windows Native | `BLOCKED` | اجرای تست روی دستگاه واقعی |
| `EXT-SERVICES` | P1 | M04/M09 | نبود سخت‌افزار PC-POS، چاپگر، Caller ID، SMS زنده و API رسمی مودیان | `BLOCKED` | اتصال در محیط مجاز با کلیدهای واقعی |
| `UAT-HUMAN` | P1 | پذیرش | نبود آزمون مستقل با منشی، پزشک و حسابدار واقعی مطب | `NOT_RUN` | اجرای سناریوی واقعی با رضایت |
