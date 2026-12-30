# MASTER_ENGINEERING_DIRECTIVE_V9.md — مهندسی کامل مالی، حسابداری، خزانه‌داری و یکپارچگی دائمی مالی (`MD-MED-V9-001`)

این سند مکمل دائمی تمام اسناد قبلی (`V1` تا `V8`، `DESIGN_SYSTEM_LOCK.md`، `AGENTS.md`) است.

## ۱. وضعیت دروازه پیش‌نیاز `MD-V9-001`
- **`BUG-P0-001` و `BUG-P1-010`:** بسته روی **Supabase جدید `PostgreSQL 17.12` (`kpyvkewtbevtxxhbjofz`)** (`27/27 RLS`، `21` تریگر، `31` FK، `pg_trgm=1`).
- **`BUG-V5-004`:** سخت‌سازی و تأیید شده (`3/3` Chrome 158 `MD_UI_DROP=1` + `10/10` PG16 + `10/10` Supabase PG17).
- **`BUG-P1-004`:** **باز** — تنظیم `STAFF_SESSION_SECRET` در محیط تولید.
- **`BUG-P1-007`:** **باز** — ستون‌های `integer` در `src/db/schema.ts` (خطوط `117, 147-151, 244, 423`) مستند شدند (`docs/engineering/V9_FINANCIAL_INVARIANTS.md`).
- **`BUG-P1-009`:** شفاف‌سازی‌شده روی دیتابیس توسعه قدیمی (۴ ردیف `pending` بدون وصول).
- **پذیرش مستقل حسابدار (`MD-V9-041`) و دستگاه‌های فیزیکی:** **باز**.

## ۲. تصمیم دروازه انتشار V9
- **دروازه انتشار V9:** **`BLOCKED`** تا بسته شدن `BUG-P1-004`، تصمیم/اجرای مهاجرت `integer -> bigint` (`BUG-P1-007`)، تعویض رمز دیتابیس Supabase، تست واقعی دستگاه‌ها و پذیرش مستقل حسابدار (`MD-V9-041`).
- **`V10` تا پذیرش مستقل `V9` آغاز نمی‌شود.**

## ۳. شواهد واقعی جدید V9
- مدل حسابداری مرجع مستقل + **`100,000` سناریو**: [`scripts/v9-financial-invariants.test.ts`](./scripts/v9-financial-invariants.test.ts)
- رجیستری اینواریانت‌ها و ممیزی `BUG-P1-007`: [`docs/engineering/V9_FINANCIAL_INVARIANTS.md`](./docs/engineering/V9_FINANCIAL_INVARIANTS.md)
