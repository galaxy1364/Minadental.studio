# پیوستگی جلسات (`CONTINUITY.md`)

> هنگام دریافت **«ادامه»** یا **«فاز بعد»**، ابتدا `AGENTS.md`، `MASTER_ENGINEERING_DIRECTIVE.md`، `MASTER_ENGINEERING_DIRECTIVE_V3.md`، `MASTER_ENGINEERING_DIRECTIVE_V4.md` و سپس این فایل را بخوان.

## دور پنجم شاخهٔ QA، ۲۰۲۶-۱۲-۲۸
[نتیجهٔ آزمون نقش‌ها و PostgreSQL](./QA-2627885.md) روی نسخهٔ ترکیبی موفق بود. تأیید عملیاتی RED است. گام بعد بررسی رابط کامل روی حساب‌های محدود و بازیابی تغییرات بدون مالک است.

## آخرین نقطه توقف (2026-12-28 — دور ۶: آغاز اجرای V4، ثبت دائمی V4، اعتماد تراکنشی ۱۷وضعیتی، ایمنی سابقه پزشکی و تست جهش سطح ۱۴)
- **تکمیل‌شده در این نوبت (V4 دور ۶):**
  - ثبت دائمی [`MASTER_ENGINEERING_DIRECTIVE_V4.md`](../../MASTER_ENGINEERING_DIRECTIVE_V4.md)، ارجاع در `AGENTS.md`، افزودن `REQ-V4-001..010` در `REQUIREMENTS_REGISTRY.md` و ایجاد [`V4_PLATFORM_AND_MODULE_MATRIX.md`](./V4_PLATFORM_AND_MODULE_MATRIX.md).
  - پیاده‌سازی ماشین وضعیت اعتماد تراکنشی ۱۷وضعیتی مشترک (`src/domain/operationTrust.ts`) و مؤلفه دسترس‌پذیر `src/components/common/OperationTrustBadge.tsx` (رنگ + آیکون + متن فارسی، ممنوعیت موفقیت کاذب روی `LOCAL_COMMITTED`/`PENDING_SYNC` و ممنوعیت Retry کورکورانه روی `UNKNOWN_OUTCOME`).
  - کشف و رفع **۳ نقص واقعی V4**:
    - `BUG-V4-001` (**P1**): تفکیک مطلق `not_collected` از `confirmed_none` در `Patient`، `patientMeta.ts`، `patientMedicalAlerts.ts`، `ClinicalStepHeader.tsx`، `PatientsAndTreatmentsModule.tsx`، `AppointmentsAndCalendarModule.tsx`، `DashboardCommandPanels.tsx`، `PatientDetailSheet.tsx` و `ClinicContext.tsx`.
    - `BUG-V4-002` (**P1**): اتصال `OperationTrustBadge` و گذر وضعیت‌های `VALIDATING` / `SUBMITTING` / `LOCAL_COMMITTED` / `PENDING_SYNC` / `CONFLICT` / `UNKNOWN_OUTCOME` / `FAILED` / `CANCELLED` در فرم ثبت بیمار (`M02`).
    - `BUG-V4-003` (**P1**): افزودن `findSimilarPatientCandidates` (نرمال‌سازی `ي`/`ك`/نیم‌فاصله، `secondaryPhone` و اعداد فارسی/عربی) بدون ادغام خودکار در `clinicRules.ts` و `PatientsAndTreatmentsModule.tsx`.
  - اجرای سوئیت جدید `scripts/v4-trust-and-mutation.test.ts` (**`6/6 PASS, 0 fail`** شامل تست جهش کنترل‌شده سطح ۱۴: **`6/6` کشته شده = `100%`**).
- **بیلد و گیت‌ها:** `compile_applet` (`Build succeeded`, `v1.3.0 build 10699`)، `lint_applet` (`tsc --noEmit`, `0 errors`)، تمام ۸ سوئیت دامنه/اعتماد (`outbox-guard` + `m01..m18` + `v4-trust-and-mutation` همگی `PASS`)، `test:audit` (**`93 passed, 0 failed`**)، `gate:tz-seed`/`code-quality`/`workflow-lock`/`ui-layout`/`banned-patterns`/`seed-pii`/`triple-sync` (همگی `PASS`, `2026-12-28T11:43:21.700Z`).
- **حکم فعلی:** **`YELLOW`** برای تست کنترل‌شده با داده مصنوعی/آزمایشی؛ **`RED / HOLD`** برای ورود انبوه اطلاعات واقعی بیماران و انتشار عمومی تا بستن موارد باز زیرساخت/DB، تست تعاملی مرورگر، سخت‌افزار واقعی و UAT انسانی.

## گام دقیق بعدی هنگام دریافت «ادامه»
1. **تعمیم `OperationTrustBadge` و `operationTrust.ts`** به فرم‌های ثبت نوبت (`M01`)، درمان (`M03`)، مالی/چک (`M04`/`M05`)، ایمپلنت (`M06`) و لابراتوار (`M07`).
2. **اجرای ممیزی تعاملی ۵‌خروجی** برای تایم‌لاین بالینی (`M03`)، چندپرونده‌ای ایمپلنت (`M06`) و تایم‌لاین مالی (`M04`) + فهرست نقطه-به-نقطه عناصر تعاملی UI در مرورگر زنده (هنگام دسترسی به نشست مرورگر/Playwright).
3. **موارد باز مالک/زیرساخت:** `BUG-P0-001` (اعمال `migrations/0002..0004` روی DB زنده پس از بکاپ)، `BUG-P1-004` (`STAFF_SESSION_SECRET`)، `BUG-P1-007` (`integer`→`bigint`)، `BUG-P1-009` (۴ سند اولیه `pending` بدون ردیف `ledger_entries`)، `BUG-P1-010` (`FK=0`)، `NO_GIT_REPO`، SMS زنده، سخت‌افزار واقعی iPhone (**iOS 27**)/Android/Windows/PC-POS و تأیید انسانی (`HUMAN_ACCEPTANCE`).


## شاخهٔ آزمایشی، دور چهارم، ۲۰۲۶-۱۲-۲۸
[نتایج هر ده اجرای مرورگر](./QA-2627885.md) روی توابع استخراج‌شده موفق بود. انتشار RED است. پیش از ادغام، تغییرات main را تطبیق دهید. گام بعدی شامل بررسی بازیابی صف بدون مالک، کش مشترک و دو حساب با API واقعی موقت است.

## شاخهٔ آزمایشی، ۲۰۲۶-۱۲-۲۸، دور سوم
[آزمون محلی PostgreSQL و شواهد دور سوم](./QA-2627885.md) موفق بود. وضعیت انتشار RED است. بررسی بعدی شامل ثبت از رابط واقعی، قطع شبکه و بازپخش روی دو دستگاه، بررسی نقش‌های محدود و تطبیق کل اسناد و واحد پول است. نسخهٔ اصلی تغییر نکرده است.

## شاخهٔ آزمایشی، ۲۰۲۶-۱۲-۲۸، دور دوم
وضعیت انتشار RED است. [شواهد دور دوم](./QA-2627885.md) و BUG-QA-2627-D تا F را بخوانید. آزمون محلی SQLite موفق بود. ابتدا اجرای گردش PostgreSQL، مقایسهٔ دفتر و ثبت پس از بازیابی را بررسی کنید. آزمون مستقل دو دستگاه و تأیید انسانی باقی است. تغییری در دادهٔ مطب انجام نشد.

