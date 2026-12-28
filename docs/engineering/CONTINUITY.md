# پیوستگی جلسات (`CONTINUITY.md`)

> هنگام دریافت **«ادامه»** یا **«فاز بعد»**، ابتدا `AGENTS.md`، `MASTER_ENGINEERING_DIRECTIVE.md`، `MASTER_ENGINEERING_DIRECTIVE_V3.md`، `MASTER_ENGINEERING_DIRECTIVE_V4.md` و سپس این فایل را بخوان.

## آخرین نقطه توقف (2026-12-28 — دور ۱۰: پیاده‌سازی داشبورد واقعی کیفیت مهندسی REQ-V3-013 و ممیزی/رفع BUG-V4-011..013 در M11/M12/M15)
- **تکمیل‌شده در این نوبت (V4 دور ۱۰):**
  - **پیاده‌سازی واقعی `REQ-V3-013` (داشبورد کیفیت مهندسی متصل به رجیستری‌ها، فایل نسخه، `registry.csv` و وضعیت DB زنده — صرفاً در بخش امنیت مدیر):**
    - ساخت `src/server/engineeringQuality.ts` (پارسر واقعی بدون درصد ساختگی برای `REQUIREMENTS_REGISTRY.md`، `BUG_REGISTRY.md`، `V4_PLATFORM_AND_MODULE_MATRIX.md`، `registry.csv` (`628` ردیف)، `public/version.json`، وجود `.git`، تنظیم بودن `STAFF_SESSION_SECRET` و شاخص‌های قیدهای دیتابیس).
    - افزودن مسیر ادمین `GET /api/sql/engineering/quality-status` در `server.ts` (با بررسی مستقیم `pg_tables`/`pg_constraint`/`ledger_entries` و قفل `isClinicAdmin(ctx)`).
    - افزودن `fetchEngineeringQualityStatusApi` در `src/utils/sqlSyncClient.ts` و کارت مدیریتی **«گزارش واقعی کیفیت مهندسی و رجیستری‌ها»** در `src/modules/SettingsBackupStaffModule.tsx` زیر تب `security` مخصوص مدیر کلینیک (خارج از UI روزمره منشی).
  - **ممیزی و رفع ۳ باگ واقعی در `M11`، `M12` و `M15`:**
    - `BUG-V4-011` (`P1` — `M15`): اصلاح `createPublicBookingSql` در `src/db/clinicRepo.ts` برای جلوگیری از آلوده شدن `medicalAlerts` در ثبت‌نام آنلاین (ثبت صریح `medicalHistoryStatus: 'not_collected'` و `medicalAlerts: ''`)، الزام حداقل ۲ حرف واقعی Unicode (`/\p{L}/gu`) در نام بیمار و نرمال‌سازی حروف عربی/نیم‌فاصله `doctorName` پیش از بررسی تداخل زمان.
    - `BUG-V4-012` (`P1` — `M12`): سخت‌سازی خنثی‌سازی تزریق فرمول CSV/Excel (شامل فاصله اول خط، نیم‌فاصله/کاراکتر عرض‌صفر، Tab و خط جدید) با تابع مشترک `sanitizeSpreadsheetCell` در `src/domain/dataMigration.ts` و هم‌ترازی `downloadFinanceCsvExcel` در `src/utils/financeEngine.ts` + اعتبارسنجی تاریخ شمسی `dateKey` در `/api/sql/exports/financial-report` (`server.ts`).
    - `BUG-V4-013` (`P1` — `M11`): سخت‌سازی `csrfOriginGuardMiddleware` در `src/server/securityMiddleware.ts` برای پردازش ایمن `x-forwarded-host` چندپروکسی (جداشده با کاما) و مسدود کردن درخواست‌های تغییر وضعیت دارای کوکی نشست بدون `Origin`/`Referer`/`X-Requested-With` (`CSRF_ORIGIN_MISSING`).
  - **تست و مستندسازی:**
    - ساخت `scripts/v4-m11-m12-m15-quality.test.ts` (`V4-REQ-013`, `V4-M11-001`, `V4-M12-001`, `V4-M15-002`, `MUT-017..MUT-020`).
- **بیلد و گیت‌ها:** `compile_applet` (`Build succeeded`, `v1.3.0 build 10699`, `2026-12-28T19:47:20.219Z`)، `lint_applet` (`tsc --noEmit`, `0 errors`)، سوئیت‌های V4 و Outbox (`v4-trust-and-mutation`, `v4-timelines-and-secondary`, `v4-m05-m08-m13-m15`, `v4-m11-m12-m15-quality`, `outbox-guard`): **`30/30 PASS, 0 fail`** (**`20/20` جهش کشته‌شده = `100%`**)، `test:audit` (**`93 passed, 0 failed`**)، و هر ۷ گیت (`tz-seed`, `code-quality` `187` فایل/`0` خطا, `workflow-lock` `v4.0.0`, `ui-layout` `98` TSX/`0` خطا, `banned-patterns` `26` تست/`0` خطا, `seed-pii` `0` یافته, `triple-sync` `v1.3.0 build 10699`): **همگی `PASS`**.
- **حکم فعلی:** **`YELLOW`** برای تست کنترل‌شده با داده مصنوعی/آزمایشی (`PHASE-0`, `M01–M15`, `M18`)؛ **`RED / HOLD`** برای ورود انبوه اطلاعات واقعی بیماران و انتشار عمومی تا بستن موارد باز زیرساخت/DB، تست تعاملی مرورگر، سخت‌افزار واقعی و UAT انسانی.

## گام دقیق بعدی هنگام دریافت «ادامه»
1. **ممیزی `M16` (آفلاین مودیان / چاپگر واقعی رسیدها) و بررسی یکپارچگی End-to-End مسیرهای باقیمانده، و تولید/اجرای شواهد کنترل‌شده `reconcile.py` برای ردیف‌های اتوماسیون قابل اجرا.**
2. **موارد باز مالک/زیرساخت:** `BUG-P0-001` (اعمال `migrations/0002..0004` روی DB زنده پس از بکاپ)، `BUG-P1-004` (`STAFF_SESSION_SECRET`)، `BUG-P1-007` (`integer`→`bigint`)، `BUG-P1-009` (۴ سند اولیه `pending` بدون ردیف `ledger_entries`)، `BUG-P1-010` (`FK=0`)، `NO_GIT_REPO`، SMS زنده، سخت‌افزار واقعی iPhone (**iOS 27**)/Android/Windows Native/PC-POS و تأیید انسانی (`HUMAN_ACCEPTANCE`).
