# پیوستگی جلسات (`CONTINUITY.md`)

> هنگام دریافت **«ادامه»** یا **«فاز بعد»**، ابتدا `AGENTS.md`، `MASTER_ENGINEERING_DIRECTIVE.md`، `MASTER_ENGINEERING_DIRECTIVE_V3.md`، `MASTER_ENGINEERING_DIRECTIVE_V4.md` و سپس این فایل را بخوان.

## آخرین نقطه توقف (2026-12-28 — دور ۹: ممیزی و رفع باگ‌های M05/M08/M13/M15، منبع واحد ایمپلنت در ۴ مصرف‌کننده، سیم‌کشی remTrust و تست جهش ۱۶/۱۶)
- **تکمیل‌شده در این نوبت (V4 دور ۹):**
  - **ممیزی و رفع ۳ باگ واقعی در `M05`، `M13`/`M07` و `M15`:**
    - `BUG-V4-008` (`P1` — `M13`/`M07`): اصلاح `src/utils/financeEngine.ts` با `safeNonNegMoney` (مهار `NaN`/`Infinity`)، نرمال‌سازی حروف عربی `ي`/`ك`/نیم‌فاصله نام پزشک با `normalizePersianTextPure` در `isDoctorPayoutExpense` و `computeDoctorSharesReport` (`labRowByDocName`, `trtsByDocName`, `implantItemsByDoc`, `labOrdersByDocName`)، و نرمال‌سازی کلید حذف تکراری دندان پالمر با `normalizeToothPalmerKey`.
    - `BUG-V4-009` (`P1` — `M05`): اصلاح `src/utils/guaranteeValidation.ts` با جداسازی سخت‌گیرانه `patientId` در `matchPatient`، استفاده مشترک از منبع واحد `partitionStandaloneImplants` (تطبیق ۱به‌۱ فقط با درمان فعال)، جمع‌آوری `linkedImplantFinIds` روی تمام ایمپلنت‌های بیمار و مهار مقادیر غیرمتناهی با `safeAmt`. (اکنون هر ۴ مصرف‌کننده مالی `patientLedger`, `PatientDetailSheet`, `ClinicContext`, `guaranteeValidation` از یک منبع واحد `partitionStandaloneImplants` استفاده می‌کنند.)
    - `BUG-V4-010` (`P2` — `M15`): اصلاح `validatePublicBookingPayload` در `src/domain/requestSchemas.ts` برای الزام حداقل ۲ حرف واقعی Unicode (`/\p{L}/gu`) در `fullName`.
  - **تعمیم `useOperationTrust` + `OperationTrustBadge` به `M08`:**
    - افزودن propهای اختیاری `remTrustState`/`remTrustDetail` و رندر `<OperationTrustBadge />` داخل `#rem-entry-form` در `src/modules/finance/ReminderActionSheets.tsx`.
    - اتصال `remTrust = useOperationTrust('IDLE')` در `handleSaveCustomReminder` در `src/modules/FinanceAndRemindersModule.tsx` با حفظ رشته‌های ثابت قرارداد ممیزی `MD-TC-FIN-REAL-02`.
  - **تست و مستندسازی:**
    - ساخت `scripts/v4-m05-m08-m13-m15.test.ts` (`V4-M13-001`, `V4-M05-001`, `V4-M15-001`, `V4-TRUST-007`, `MUT-013..MUT-016`).
    - ثبت ۵ خروجی الزامی جریان کاربر V4 برای `M05`، `M07` و `M08` و به‌روزرسانی ردیف‌های ماتریس ۱۸ ماژول (`M05`, `M07`, `M08`, `M13`, `M15`) در `docs/engineering/V4_PLATFORM_AND_MODULE_MATRIX.md`.
- **بیلد و گیت‌ها:** `compile_applet` (`Build succeeded`, `v1.3.0 build 10700`, `2026-12-28T14:31:26.515Z`)، `lint_applet` (`tsc --noEmit`, `0 errors`)، هر ۷ سوئیت تست (`v4-trust-and-mutation`, `v4-timelines-and-secondary`, `v4-m05-m08-m13-m15`, `outbox-guard`, `m04-m05-finance-checks-100k`, `m06-m07-implants-lab-20k`, `m08-m10-reminders-inventory-20k`): **`39/39 PASS, 0 fail`** (**`16/16` جهش کشته‌شده = `100%`**)، `test:audit` (**`93 passed, 0 failed`**)، و هر ۷ گیت (`tz-seed`, `code-quality` `186` فایل/`0` خطا, `workflow-lock` `v4.0.0`, `ui-layout` `98` TSX/`0` خطا, `banned-patterns` `25` تست/`0` خطا, `seed-pii` `0` یافته, `triple-sync` `v1.3.0 build 10700`): **همگی `PASS`**.
- **حکم فعلی:** **`YELLOW`** برای تست کنترل‌شده با داده مصنوعی/آزمایشی (`PHASE-0`, `M01–M10`, `M13–M15`, `M18`)؛ **`RED / HOLD`** برای ورود انبوه اطلاعات واقعی بیماران و انتشار عمومی تا بستن موارد باز زیرساخت/DB، تست تعاملی مرورگر، سخت‌افزار واقعی و UAT انسانی.

## گام دقیق بعدی هنگام دریافت «ادامه»
1. **پیاده‌سازی `REQ-V3-013` (داشبورد واقعی کیفیت مهندسی متصل به رجیستری‌ها و شواهد، خارج از UI روزمره منشی).**
2. **ممیزی عمیق‌تر و تست رگرسیون `M11` (امنیت/RBAC)، `M12` (جداول و حقوق/پرونده پرسنل)، `M15` (فرم پذیرش آنلاین کامل) و `M16` (آفلاین/مالیاتی/سازگاری).**
3. **موارد باز مالک/زیرساخت:** `BUG-P0-001` (اعمال `migrations/0002..0004` روی DB زنده پس از بکاپ)، `BUG-P1-004` (`STAFF_SESSION_SECRET`)، `BUG-P1-007` (`integer`→`bigint`)، `BUG-P1-009` (۴ سند اولیه `pending` بدون ردیف `ledger_entries`)، `BUG-P1-010` (`FK=0`)، `NO_GIT_REPO`، SMS زنده، سخت‌افزار واقعی iPhone (**iOS 27**)/Android/Windows Native/PC-POS و تأیید انسانی (`HUMAN_ACCEPTANCE`).
