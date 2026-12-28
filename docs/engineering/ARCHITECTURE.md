# معماری واقعی سیستم (`ARCHITECTURE.md`)

برگرفته از بازرسی مستقیم کد، `docs/ADR-001-server-authoritative-architecture.md` و بررسی زنده `/api/health` و `/api/ready`.

## ۱. پشته فناوری
- **کلاینت:** React `19.0.1`، TypeScript `7.0.2`، Vite `8.3.0`، Tailwind CSS `4.3.3`، `vite-plugin-pwa` `2.0.0`، `jalaali-js` `2.0.1`، `motion` `12.23.24`، `three` `0.187.0`، `lucide-react` `0.546.0`.
- **سرور:** Express `4.21.2` (`server.ts` با `tsx server.ts` در dev و `node server.ts` در prod)، `pg` `8.23.1`، `drizzle-orm` `0.45.4`.
- **دیتابیس اصلی (تأییدشده زنده):** PostgreSQL `18.7` (`cloud_sql_development_database`) با `pool` در `src/db/index.ts` (متغیرهای `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` فعال؛ `SQL_PORT` پیش‌فرض).
- **احراز هویت:** Firebase Auth (`firebase-applet-config.json`، پروژه `summer-berm-f01dl`) + نشست پرسنلی امضاشده با HMAC-SHA256 در کوکی HttpOnly (`src/lib/staffSession.ts` و `src/middleware/auth.ts`).
- **ذخیره‌سازی محلی/آفلاین:** IndexedDB `minadental_idb_v3` (نسخه ۴) با رمزنگاری `AES-256-GCM` توسط WebCrypto (`src/utils/clinicIndexedDb.ts`).
- **مهاجرت‌ها:** ۵ جفت فایل up/down در `migrations/0001..0005` — **هشدار:** روی دیتابیس زنده فعلی `cloud_sql_development_database` کامل اعمال نشده‌اند (`0` trigger, `0` exclude, `rowsecurity=false`).

## ۲. محل دقیق ذخیره‌سازی داده
1. **سرور (مرجع اصلی):** PostgreSQL (`25` جدول در schema `public`).
2. **دستگاه کاربر (کپی آفلاین رمزنگاری‌شده):** IndexedDB (`clinic_kv`, `patients_idx`, `phone_directory`, `call_log`, `sync_outbox`, `sync_conflicts`, `crypto_keys`).
3. **`localStorage`:** تنظیمات UI/صدا/مقیاس/ساعت سرور/تگ رنگ/سابقه ارسال یادآور/پیش‌نویس‌ها (کپی‌های متنی قدیمی رضایت‌نامه و تصویربرداری هنگام نوشتن پاک می‌شوند: `PatientConsentsTab.tsx:67-73`, `PatientImagingTab.tsx:70-76`).
4. **پشتیبان ابری اختیاری:** Google Drive (`src/utils/googleDriveBackup.ts`, پوشه `MinaDental_Backups` با توکن OAuth کلاینت).

## ۳. وضعیت زنده APIها (نمونه تأییدشده)
- `GET http://127.0.0.1:3000/api/health` → `200 OK` (`tz: Asia/Tehran`, `architecture: server-authoritative-v3`)
- `GET http://127.0.0.1:3000/api/ready` → `200 OK` (`dbOk: true, latencyMs: 174.8`)
- `GET /api/sql/audit/verify-chain` و `verifyAuditHashChainSql()` → `valid: true, checkedCount: 258`

## ۴. متغیرهای محیطی بررسی‌شده (فقط وضعیت وجود، بدون نمایش مقدار)
- فعال: `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `APP_URL`, `PORT`, `NODE_ENV`
- **غیرفعال (خالی):** `SQL_PORT`, `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_WEBHOOK_SECRET`, `SESSION_SECRET`, **`STAFF_SESSION_SECRET`**, `AUDIT_CHAIN_GENESIS_HASH`
