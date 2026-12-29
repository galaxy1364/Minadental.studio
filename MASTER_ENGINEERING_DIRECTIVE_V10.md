# MASTER_ENGINEERING_DIRECTIVE_V10.md — امنیت سازمانی سلامت، یکپارچگی داده، تاب‌آوری و بازیابی از بحران (`MD-MED-V10-001`)

این سند مکمل دائمی تمام اسناد قبلی (`V1` تا `V9`، `DESIGN_SYSTEM_LOCK.md`، `AGENTS.md`) است.

## ۱. نتیجه دروازه پیش‌نیاز `MD-V10-001`
- **`BUG-P0-001` و `BUG-P1-010`:** بسته روی **Supabase جدید `PostgreSQL 17.12` (`kpyvkewtbevtxxhbjofz`)** (`27/27 RLS`، `21` تریگر، `31` FK، `pg_trgm=1`).
- **`BUG-V5-004`:** سخت‌سازی و تأیید شده (`3/3` Chrome 158 `MD_UI_DROP=1` + `10/10` PG16 + `10/10` Supabase PG17).
- **`BUG-P1-004`:** **باز** — `STAFF_SESSION_SECRET` باید روی سرور میزبان تولید تنظیم شود.
- **`BUG-P1-007`:** **باز** — ستون‌های `integer` هسته در `src/db/schema.ts` (`117, 147–151, 244, 423`).
- **`BUG-P1-009`:** شفاف‌سازی‌شده در دیتابیس توسعه قدیمی (۴ ردیف `pending` بدون وصول).
- **`V10-DEP-001` (به‌روزرسانی‌شده):** ارتقای ایمن هم‌نسخه (`express@4.22.3`، `vite@8.4.6`، `firebase@13.5.1`) → کاهش از `17 (1C/7H/9M)` به **`8 (0 critical / 0 high / 8 moderate)`**. ۸ مورد باقی‌مانده فقط ابزارهای ساخت (`drizzle-kit`, `vite-plugin-pwa`) با پیشنهاد downgrade تخریبی هستند و عمداً downgrade نشدند.
- **`V10-SEC-ROTATE`:** رمز دیتابیس Supabase که در چت قرار گرفته بود باید توسط مالک در داشبورد Supabase تعویض شود.
- **`HUMAN_ACCEPTANCE` / تست دستگاه فیزیکی / حسابدار و متخصص امنیت مستقل:** **باز**.

## ۲. تصمیم دروازه انتشار V10
- **دروازه انتشار V10:** **`BLOCKED`** تا بسته شدن `V10-SEC-ROTATE`، `BUG-P1-004`، `BUG-P1-007`، `V10-DR-OFFSITE`، تست دستگاه فیزیکی و پذیرش مستقل انسانی.
- **`V11` تا پذیرش مستقل `V10` آغاز نمی‌شود.**

## ۳. شواهد واقعی اجراشده V10
- [`docs/engineering/V10_SECURITY_AND_DR_EVIDENCE.md`](./docs/engineering/V10_SECURITY_AND_DR_EVIDENCE.md)
- [`docs/engineering/V10_THREAT_MODEL.md`](./docs/engineering/V10_THREAT_MODEL.md)
- [`docs/engineering/V10_RISK_REGISTER.md`](./docs/engineering/V10_RISK_REGISTER.md)
- [`docs/engineering/V10_ASSET_REGISTRY.csv`](./docs/engineering/V10_ASSET_REGISTRY.csv)
- [`docs/engineering/V10_RELEASE_GATE.md`](./docs/engineering/V10_RELEASE_GATE.md)
- [`docs/engineering/V10_SBOM.json`](./docs/engineering/V10_SBOM.json) (`CycloneDX 1.5` — ۴۵ وابستگی مستقیم واقعی)
- [`scripts/v10-security-invariants.test.ts`](./scripts/v10-security-invariants.test.ts) (`6 passed, 0 failed`)
