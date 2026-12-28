# ماتریس تست ۵۵‌دسته‌ای (`TEST_MATRIX.md`)

مرجع ثبت رسمی تست‌های پروژه: [`registry.csv`](../../registry.csv) (`628` ردیف داده + هدر) و ابزار راستی‌آزمایی [`reconcile.py`](../../reconcile.py) / `tools/reconcile.py`.

## تفکیک وضعیت لایه‌های تست
| لایه | ابزار / مرجع | وضعیت فعلی |
|---|---|---|
| ایستا و تایپ | `tsc --noEmit` (`lint_applet`), `compile_applet`, `gate:code-quality` | اجرا در پایان همین نوبت |
| واحد / دامین و Fuzz | `npm run test:audit` (93 تست + 500 fuzz) و `scripts/outbox-guard.test.ts` (5/5 `PASS`) | `PASS` (Outbox)؛ `test:audit` در پایان نوبت |
| ترکیب داده سنگین | `M01` ≥ ۱۰٬۰۰۰ ترکیب نوبت‌دهی و `M05` ≥ ۱۰٬۰۰۰ ترکیب مالی + سناریوی ۶۰M | **`NOT_RUN`** |
| دیتابیس زنده (فقط‌خواندنی) | بررسی `pg_tables`, `pg_constraint`, `pg_trigger`, `verifyAuditHashChainSql`, `ORPHAN_CHECK` | **`DONE` (شکاف `BUG-P0-001` شناسایی شد)** |
| RLS / EXCLUDE / Triggers روی DB زنده | `migrations/0002..0004` | **`FAIL / NOT_APPLIED` (`BUG-P0-001`)** |
| بازیابی ایزوله روی Postgres خالی | تست `Restore` مستقل | **`NOT_RUN`** |
| موبایل / UI / RTL | `audit:ui-mobile`, `gate:ui-layout` | در پایان نوبت |
| E2E WebKit / iOS / Android فیزیکی / SMS زنده / POS فیزیکی | نیاز به سخت‌افزار و کلیدهای واقعی | **`BLOCKED`** |
| UAT انسانی واقعی (منشی/پزشک) | تأیید مستقل انسانی | **`NOT_RUN` / `BLOCKED`** |
