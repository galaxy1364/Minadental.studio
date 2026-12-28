# شواهد واقعی اجراشده (`TEST_EVIDENCE.md`)

> فقط خروجی‌های واقعی اجراشده در محیط ثبت شده‌اند. `NOT_RUN` و `BLOCKED` هرگز `PASS` نامیده نشده‌اند.

## ۱. ممیزی و اجرای واقعی دور ۵ — V3 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10699`**, `2026-12-28T11:33:32.966Z`).
2. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
3. `TZ=Asia/Tehran TEST_SEED=14050101 npx tsx --test scripts/outbox-guard.test.ts scripts/m01-appointments-20k.test.ts scripts/m02-m03-patients-treatments-40k.test.ts scripts/m04-m05-finance-checks-100k.test.ts scripts/m06-m07-implants-lab-20k.test.ts scripts/m08-m10-reminders-inventory-20k.test.ts scripts/m18-sync-outbox-20k.test.ts` → **`29/29 pass, 0 fail`** (و پس از اصلاح `updatedAtKey` در `m08-m10` مجدداً `5/5 pass, 0 fail`):
   - `M01-20K`: `20,000` ترکیب یکتا + `M01-REG-001..003`
   - `M02-20K`: `20,000` ترکیب یکتا + `M02-REG-001`
   - `M03-20K`: `20,000` ترکیب یکتا + `52` تست جامع Palmer
   - `M04-50K`: `50,000` ترکیب یکتا + `M04-M05-REG-001`
   - `M05-50K`: `50,000` ترکیب یکتا + `10,000` تقسیط دقیق + سناریوی `M05-MANDATORY-60M`
   - `M06-10K`: `10,000` ترکیب یکتا + `M06-REG-001` (`BUG-M06-001`) + `M06-REG-002` (`BUG-M06-002`)
   - `M07-10K`: `10,000` ترکیب یکتا + `M07-REG-001` (`BUG-M07-001`)
   - `M08-10K`: `10,000` ترکیب یکتا + `M08-REG-001/002` (`BUG-M08-001/002`)
   - `M10-10K`: `10,000` ترکیب یکتا + `M10-REG-001` (`BUG-M10-001` و کشف/رفع `BUG-M10-002`)
   - `M18-20K`: `20,000` ترکیب یکتا (retry/backoff، FNV-1a، partition و merge چنددستگاهی)
   - `MD-OUTBOX-01..06` + `MD-BACKUP-ENC-01`
4. گیت‌ها (همگی **PASS**): `gate:tz-seed`, `gate:code-quality`, `gate:workflow-lock`, `gate:ui-layout`, `gate:banned-patterns`, `gate:seed-pii`, `gate:triple-sync` (`v1.3.0 build 10699`).
5. `TZ=Asia/Tehran TEST_SEED=14050101 npm run test:audit` → **`93 passed, 0 failed`** (شامل 500 property-based fuzz trials).
6. `git`: همچنان `NO_GIT_REPO` (بدون جعل Commit SHA).

## ۲. اجرای واقعی دور ۶ — V4 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10699`**, `2026-12-28T11:43:21.700Z`).
2. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
3. `TZ=Asia/Tehran TEST_SEED=14050101 npx tsx --test scripts/v4-trust-and-mutation.test.ts` → **`6/6 pass, 0 fail`**:
   - `V4-TRUST-001`: بررسی ۱۷ وضعیت یکتای `OperationTrustState`، برچسب فارسی و ممنوعیت موفقیت کاذب.
   - `V4-TRUST-002`: منع Retry کورکورانه روی `UNKNOWN_OUTCOME`/`CONFLICT` و نگاشت `timeout -> UNKNOWN_OUTCOME`.
   - `V4-TRUST-003`: رد گذرهای غیرمجاز و تأیید مسیر بازیابی معتبر.
   - `V4-MED-001`: تفکیک کامل `not_collected` از `confirmed_none` (و بازگشت‌پذیری در `pack/unpack` SQL).
   - `V4-DUP-001`: کشف مشابه/تکراری عربی `ي`/`ك`/نیم‌فاصله، `secondaryPhone` و اعداد فارسی بدون ادغام خودکار.
   - `V4-L14-MUTATION`: کشتن کنترل‌شده **`6/6` جهش (`100%`)** روی قواعد حیاتی (`MUT-001..MUT-006`).
4. اجرای ترکیبی کل ۸ سوئیت دامنه/اعتماد (`v4-trust-and-mutation` + `outbox-guard` + `m01..m18`) و `npm run test:audit` → **همگی PASS** (`test:audit`: **`93 passed, 0 failed`**).
5. گیت‌ها (با `TZ=Asia/Tehran TEST_SEED=14050101`): `gate:tz-seed`, `gate:code-quality` (`185` فایل، `0` خطا), `gate:workflow-lock` (`v4.0.0`, `19` جریان), `gate:ui-layout` (`98` TSX، `0` خطا), `gate:banned-patterns` (`23` تست، `0` خطا), `gate:seed-pii` (`0` یافته), `gate:triple-sync` (`v1.3.0 build 10699`, `2026-12-28T11:43:21.700Z`) → همگی **PASS**.

## ۳. اجرای واقعی دور ۷ — V4 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10698`**, `2026-12-28T13:02:59.490Z`).
2. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
3. `npx tsx --test scripts/v4-trust-and-mutation.test.ts scripts/outbox-guard.test.ts` → **`15/15 pass, 0 fail`**:
   - شامل `V4-TRUST-004` (طبقه‌بندی خطا و وضعیت پس از ثبت محلی)، `V4-TRUST-005` (قرارداد سیم‌کشی `OperationTrustBadge` در تمام ۶ فرم `M01`–`M07`) و `V4-L14-MUTATION` (**`8/8` جهش کشته شده = `100%`**).
4. `npm run test:audit` → **`93 passed, 0 failed`**.
5. گیت‌ها: `gate:tz-seed`, `gate:code-quality` (`186` فایل، `0` خطا), `gate:workflow-lock` (`v4.0.0`, `19` جریان), `gate:ui-layout` (`98` TSX، `0` خطا), `gate:banned-patterns` (`23` تست، `0` خطا), `gate:seed-pii` (`0` یافته), `gate:triple-sync` (`v1.3.0 build 10698`, `2026-12-28T13:02:59.490Z`) → همگی **PASS**.

## ۴. اجرای واقعی دور ۸ — V4 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10700`**, `2026-12-28T13:20:34.206Z`).
2. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
3. `npx tsx --test scripts/v4-trust-and-mutation.test.ts scripts/v4-timelines-and-secondary.test.ts scripts/outbox-guard.test.ts` → **`20/20 pass, 0 fail`**:
   - شامل `V4-TIMELINE-001` (تطبیق ۱به‌۱ فقط با درمان‌های فعال و نرمال‌سازی پالمر)، `V4-TIMELINE-002` (تراز دفتر کل، مهار `Infinity`/`NaN`، حذف `pos_transfer`/`shift_close`/`bounced`/`replaced` و عدم دوباره‌شماری رسید متصل)، `V4-IMPLANT-001` (استقلال چندپرونده‌ای ایمپلنت و منع نشت هم‌نام)، `V4-TRUST-006` (سیم‌کشی `M09`/`M10`/`M14` و مصرف‌کنندگان واحد) و **`V4-L14-MUTATION` + `ROUND8` (`12/12` جهش کشته شده = `100%`)**.
4. `npm run test:audit` → **`93 passed, 0 failed`**.
5. گیت‌ها: `gate:tz-seed`, `gate:code-quality` (`186` فایل، `0` خطا), `gate:workflow-lock` (`v4.0.0`, `19` جریان), `gate:ui-layout` (`98` TSX، `0` خطا), `gate:banned-patterns` (`24` تست، `0` خطا), `gate:seed-pii` (`0` یافته), `gate:triple-sync` (`v1.3.0 build 10700`, `2026-12-28T13:20:34.206Z`) → همگی **PASS**.

## ۵. اجرای واقعی دور ۹ — V4 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10700`**, `2026-12-28T14:31:26.515Z`).
2. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
3. `npx tsx --test scripts/v4-trust-and-mutation.test.ts scripts/v4-timelines-and-secondary.test.ts scripts/v4-m05-m08-m13-m15.test.ts scripts/outbox-guard.test.ts scripts/m04-m05-finance-checks-100k.test.ts scripts/m06-m07-implants-lab-20k.test.ts scripts/m08-m10-reminders-inventory-20k.test.ts` → **`39/39 pass, 0 fail`**:
   - شامل `V4-M13-001` (نرمال‌سازی نام پزشک، `safeNonNegMoney` و کلید پالمر در `financeEngine.ts`)، `V4-M05-001` (جداسازی سخت‌گیرانه `patientId`، استفاده از `partitionStandaloneImplants` واحد و حذف دوباره‌شماری ایمپلنت در `guaranteeValidation.ts`)، `V4-M15-001` (رد نام عددی/علامتی در `validatePublicBookingPayload`)، `V4-TRUST-007` (سیم‌کشی `remTrust` در `M08`) و **`V4-L14-MUTATION-ROUND9` (`16/16` جهش کشته شده = `100%`)**.
4. `npm run test:audit` → **`93 passed, 0 failed`** (پس از بازگردانی دقیق رشته‌های ثابت قرارداد ممیزی `MD-TC-FIN-REAL-02` در `handleSaveCustomReminder`).
5. گیت‌ها: `gate:tz-seed`, `gate:code-quality` (`186` فایل، `0` خطا), `gate:workflow-lock` (`v4.0.0`, `19` جریان), `gate:ui-layout` (`98` TSX، `0` خطا), `gate:banned-patterns` (`25` تست، `0` خطا), `gate:seed-pii` (`0` یافته), `gate:triple-sync` (`v1.3.0 build 10700`, `2026-12-28T14:31:26.515Z`) → همگی **PASS**.

## ۶. اجرای واقعی دور ۱۰ — V4 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10699`**, `2026-12-28T19:47:20.219Z`).
2. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
3. `npx tsx --test scripts/v4-trust-and-mutation.test.ts scripts/v4-timelines-and-secondary.test.ts scripts/v4-m05-m08-m13-m15.test.ts scripts/v4-m11-m12-m15-quality.test.ts scripts/outbox-guard.test.ts` → **`30/30 pass, 0 fail`**:
   - شامل `V4-REQ-013` (خواندن واقعی `registry.csv` با `628` ردیف، رجیستری‌ها، `public/version.json` و قیدهای DB بدون جعل وضعیت سبز)، `V4-M11-001` (گارد CSRF روی کوکی و `x-forwarded-host` چندپروکسی)، `V4-M12-001` (خنثی‌سازی تزریق فرمول CSV و اعتبارسنجی `dateKey`)، `V4-M15-002` (پذیرش آنلاین `not_collected` بدون آلودگی `medicalAlerts` و نرمال‌سازی نام پزشک) و **`V4-L14-MUTATION-ROUND10` (`20/20` جهش کشته شده = `100%`)**.
4. `npm run test:audit` → **`93 passed, 0 failed`**.
5. گیت‌ها: `gate:tz-seed`, `gate:code-quality` (`187` فایل، `0` خطا), `gate:workflow-lock` (`v4.0.0`, `19` جریان), `gate:ui-layout` (`98` TSX، `0` خطا), `gate:banned-patterns` (`26` تست، `0` خطا), `gate:seed-pii` (`0` یافته), `gate:triple-sync` (`v1.3.0 build 10699`, `2026-12-28T19:47:20.219Z`) → همگی **PASS**.

## ۷. تست‌های اجرا نشده (`NOT_RUN`) یا مسدود (`BLOCKED`)
- `NOT_RUN`: ممیزی و تست یکپارچه `M16` روی چاپگر واقعی رسید/فاکتور، بسته کامل `reconcile.py` روی ۶۲۸ ردیف `registry.csv`، و تست کاربران واقعی مطب (`HUMAN_ACCEPTANCE`).
- `BLOCKED`: دستگاه فیزیکی iPhone / **iOS 27** / Xcode 27 / TestFlight، `libwebkit2gtk` WebKit، Android واقعی، **Windows 10/11** Native، مرورگر تعاملی زنده، SMS زنده و PC-POS فیزیکی.

