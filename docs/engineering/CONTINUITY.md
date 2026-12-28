# پیوستگی جلسات (`CONTINUITY.md`)

> هنگام دریافت **«ادامه»** یا **«فاز بعد»**، ابتدا `AGENTS.md`، `MASTER_ENGINEERING_DIRECTIVE.md`، `MASTER_ENGINEERING_DIRECTIVE_V3.md`، `MASTER_ENGINEERING_DIRECTIVE_V4.md` و سپس این فایل را بخوان.

## V5 • ۲۰۲۶-۱۲-۲۹ • آخرین بررسی شاخهٔ QA
[برنامهٔ دو مسیر](../../MASTER_ENGINEERING_DIRECTIVE_V5.md) و [داشبورد شواهد](V5_QUALITY.md) آماده‌اند. پرونده از فرم تا PostgreSQL و انتقال به فرم نوبت بررسی شد. ابتدا اختلاف بازپخش BUG-V5-004 را با ثبت زمان و شناسهٔ درخواست در محیط موقت تکرار کنید. سپس ثبت نهایی نوبت و بازخوانی بعد از راه‌اندازی مجدد را کامل کنید. انتشار RED است.

## آخرین نقطه توقف (2026-12-28 — دور ۹: ممیزی و رفع باگ‌های M05/M08/M13/M15، منبع واحد ایمپلنت در ۴ مصرف‌کننده، سیم‌کشی remTrust و تست جهش ۱۶/۱۶)
- **تکمیل‌شده در این نوبت (V4 دور ۹):**
  - **ممیزی و رفع ۳ باگ واقعی در `M05`، `M13`/`M07` و `M15`:**
    - `BUG-V4-008` (`P1` — `M13`/`M07`): اصلاح `src/utils/financeEngine.ts` با `safeNonNegMoney` (مهار `NaN`/`Infinity`)، نرمال‌سازی حروف عربی `ي`/`ك`/نیم‌فاصله نام پزشک با `normalizePersianTextPure` در `isDoctorPayoutExpense` و `computeDoctorSharesReport` (`labRowByDocName`, `trtsByDocName`, `implantItemsByDoc`, `labOrdersByDocName`)، و نرمال‌سازی کلید حذف تکراری دندان پالمر با `normalizeToothPalmerKey`.
    - `BUG-V4-009` (`P1` — `M05`): اصلاح `src/utils/guaranteeValidation.ts` با جداسازی سخت‌گیرانه `patientId` در `matchPatient`، استفاده مشترک از منبع واحد `partitionStandaloneImplants` (تطبیق ۱به‌۱ فقط با درمان فعال)، جمع‌آوری `linkedImplantFinIds` روی تمام ایمپلنت‌های بیمار و مهار مقادیر غیرمتناهی با `safeAmt`. (اکنون هر ۴ مصرف‌کننده مالی `patientLedger`, `PatientDetailSheet`, `ClinicContext`, `guaranteeValidation` از یک منبع واحد `partitionStandaloneImplants` استفاده می‌کنند.)
    - `BUG-V4-010` (`P2` — `M15`): اصلاح `validatePublicBookingPayload` در `src/domain/requestSchemas.ts` برای الزام حداقل ۲ حرف واقعی Unicode (`/\p{L}/gu`) در `fullName`.
  - **تعمیم `useOperationTrust` + `OperationTrustBadge` به `M08`:**
    - افزودن propهای اختیاری `remTrustState`/`remTrustDetail` و رندر `<OperationTrustBadge />` داخل `#rem-entry-form` در `src/modules/finance/ReminderActionSheets.tsx`.
    - اتصال `remTrust = useOperationTrust('IDLE')` در `handleSaveCustomReminder` در `src/modules/FinanceAndRemindersModule.tsx` با حفظ رشته‌های ثابت قرارداد ممیزی `MD-TC-FIN-REAL-02`.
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
1. **پیاده‌سازی `REQ-V3-013` (داشبورد واقعی کیفیت مهندسی متصل به رجیستری‌ها و شواهد، خارج از UI روزمره منشی).**
2. **ممیزی عمیق‌تر و تست رگرسیون `M11` (امنیت/RBAC)، `M12` (جداول و حقوق/پرونده پرسنل)، `M15` (فرم پذیرش آنلاین کامل) و `M16` (آفلاین/مالیاتی/سازگاری).**
3. **موارد باز مالک/زیرساخت:** `BUG-P0-001` (اعمال `migrations/0002..0004` روی DB زنده پس از بکاپ)، `BUG-P1-004` (`STAFF_SESSION_SECRET`)، `BUG-P1-007` (`integer`→`bigint`)، `BUG-P1-009` (۴ سند اولیه `pending` بدون ردیف `ledger_entries`)، `BUG-P1-010` (`FK=0`)، `NO_GIT_REPO`، SMS زنده، سخت‌افزار واقعی iPhone (**iOS 27**)/Android/Windows Native/PC-POS و تأیید انسانی (`HUMAN_ACCEPTANCE`).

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

1. **ممیزی `M16` (آفلاین مودیان / چاپگر واقعی رسیدها) و بررسی یکپارچگی End-to-End مسیرهای باقیمانده، و تولید/اجرای شواهد کنترل‌شده `reconcile.py` برای ردیف‌های اتوماسیون قابل اجرا.**
2. **موارد باز مالک/زیرساخت:** `BUG-P0-001` (اعمال `migrations/0002..0004` روی DB زنده پس از بکاپ)، `BUG-P1-004` (`STAFF_SESSION_SECRET`)، `BUG-P1-007` (`integer`→`bigint`)، `BUG-P1-009` (۴ سند اولیه `pending` بدون ردیف `ledger_entries`)، `BUG-P1-010` (`FK=0`)، `NO_GIT_REPO`، SMS زنده، سخت‌افزار واقعی iPhone (**iOS 27**)/Android/Windows Native/PC-POS و تأیید انسانی (`HUMAN_ACCEPTANCE`).
