# V6 Handoff Log (`docs/engineering/V6_HANDOFF.md`)

## تحویل مسیر B به مسیر A / مالک — `2026-12-28`
- **شاخه کاری مستقل:** `feat/v6-track-b-integration` (ساخته‌شده روی `origin/qa/clinical-integrity-2627885` = `9e6fdfa` و ادغام‌شده با `origin/main` = `bccaf5c` در کامیت `2bde784`).
- **تغییرات Codex:** ۱۰۰٪ حفظ شده‌اند (هیچ کامیت Codex حذف یا بازنویسی نشده است).
- **کارهای واقعی انجام‌شده در این تحویل:**
  1. سخت‌سازی `flushOfflineOutboxToSql` در `src/context/ClinicContext.tsx` تا تمام ۷ نوع عملیات outbox (`UPSERT`, `CATALOGS`, `INVENTORY_OPS`, `EXTENDED_OPS`, `ATTACHMENT_CREATE`, `CONSENT_CREATE`, `DELETE`) پیش از حذف از صف، `ack.ok === true` (و `revision` برای `UPSERT`/`CATALOGS`/`DELETE`) را کنترل کنند.
  2. افزودن و اجرای `scripts/v6-bug-v5-004-replay-audit.ts` روی PostgreSQL 16 زنده (`minadental-pg-audit`): `10/10` چرخه commit → SELECT فوری بدون فاصله نامرئی (`maxWrite=123.22ms`, `maxReadback=4.81ms`)، `0` ردیف `ledger_entries` برای درمان `planned`، round-trip کامل `implantCase` چندپزشکی با `doctorAllocations`، و حذف نرم واقعی در bootstrap / dossier / caller lookup.
  3. رفع شکست واقعی CI `verify:platforms` روی `main` (`CurvedModuleTile` ارتفاع `80px` + قرارداد واقعی RTL) → Release CI `52387791284` = `success`.
  4. ثبت `MASTER_ENGINEERING_DIRECTIVE_V6.md` و اسناد هماهنگی V6.
- **نیازمند ادامه توسط مسیر A (Codex) / مالک:**
  - بررسی و تکرار `BUG-V5-004` داخل مرورگر Chromium با قطع واقعی POST (نیازمند محیط دارای Playwright).
  - فعال‌سازی `migrations/0002..0004` (RLS/FK/Trigger/Exclude) روی دیتابیس ابری پس از بکاپ و مجوز صریح مالک + تنظیم `STAFF_SESSION_SECRET`.
  - بررسی شکست قدیمی `C2A mounted provider regression` (`52387791448`).
