# MASTER_ENGINEERING_DIRECTIVE_V8.md — مهندسی کامل جریان بالینی و محافظت دائمی از رگرسیون (`MD-MED-V8-001`)

این سند مکمل دائمی تمام اسناد قبلی (`V1` تا `V7`، `DESIGN_SYSTEM_LOCK.md`، `AGENTS.md`) است.

## ۱. نتیجه دروازه پیش‌نیاز `MD-V8-001` (وضعیت واقعی فعلی)
- **`BUG-P0-001` (RLS / Triggers / pg_trgm):** روی **Supabase جدید `PostgreSQL 17.12` (`kpyvkewtbevtxxhbjofz`) بسته و تأیید شد**: `27/27` جدول دارای `rowsecurity=true`، `21` تریگر فعال، `pg_trgm=1`. *(دیتابیس توسعه قدیمی همچنان بدون تغییر باقی مانده است.)*
- **`BUG-P1-010` (کلیدهای خارجی):** روی Supabase جدید **`31` قید FK** فعال شد.
- **`BUG-V5-004` (خالی شدن صف آفلاین):** سخت‌سازی تأیید `ack.ok === true` روی هر ۷ نوع outbox + **`3/3`** بازپخش موفق در **Google Chrome 158** (`MD_UI_DROP=1`) + **`10/10`** چرخه زنده روی **Supabase PG17** (`maxWrite=1133.57ms`, `maxReadback=41.99ms`, بدون `EMAXCONNSESSION` پس از اصلاح `poolMax=10` در `src/db/index.ts`).
- **`BUG-P1-004`:** **باز** — متغیر محیطی `STAFF_SESSION_SECRET` باید روی سرور میزبان تولید ست شود.
- **`BUG-P1-007`:** **باز** — بعضی ستون‌های پولی هسته در `src/db/schema.ts` از نوع `integer` هستند (در حالی که `ledger_entries` و `tax_invoices` از نوع `bigint` هستند).
- **`BUG-P1-009`:** **شفاف‌سازی‌شده/باز** — در دیتابیس توسعه قدیمی ۴ ردیف `pending` (`18M` تومان) بدون پرداخت وصول‌شده باعث صفر بودن `ledger_entries` شده بودند.
- **`HUMAN_ACCEPTANCE`:** **باز** — نیازمند تأیید مستقل دندانپزشک، منشی، حسابدار و نتایج تست دستگاه‌های فیزیکی مالک (آیفون/اندروید/ویندوز/بارکدخوان).

## ۲. وضعیت دروازه انتشار V8
- **دروازه کلی انتشار V8:** **`BLOCKED`** (به‌علت باز بودن `BUG-P1-004`، `BUG-P1-007`، بازبینی/ادغام PR #4، تست‌های فیزیکی مالک و `HUMAN_ACCEPTANCE`).
- **`V9` تا پذیرش مستقل `V8` آغاز نمی‌شود.**

## ۳. شواهد جدید V8 اجراشده روی `feat/v6-track-b-integration` (PR #4)
- **رجیستر خطرات بالینی (`HZ-001`–`HZ-010`):** [`docs/engineering/V8_CLINICAL_HAZARD_REGISTER.md`](./docs/engineering/V8_CLINICAL_HAZARD_REGISTER.md)
- **مجموعه تست یکپارچگی بالینی:** [`scripts/v8-clinical-integrity.test.ts`](./scripts/v8-clinical-integrity.test.ts) (`IMP-T001..T003`, `MD-V8-003`, `MD-V8-004`, `MD-V8-022`, `HZ-001..HZ-007`).
- **پشتیبانی ابری واقعی Supabase (`src/db/index.ts`, کامیت `a058b2e`):** `DATABASE_URL` + SSL خودکار + سقف `max: 10` برای `pooler.supabase.com`.
