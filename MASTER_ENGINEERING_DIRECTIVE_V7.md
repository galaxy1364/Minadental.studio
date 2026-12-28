# MASTER_ENGINEERING_DIRECTIVE_V7.md — پروتکل نهایی سخت‌سازی MinaDental (`MD-MED-V7-001`)

این سند مکمل دائمی تمام اسناد قبلی (`V1` تا `V6`، `DESIGN_SYSTEM_LOCK.md`، `AGENTS.md` و تمام رجیستری‌های `docs/engineering/`) است.

## وضعیت دروازه پیش‌نیاز V6 (`V7-GAT-001`)
- **وضعیت کلی دروازه V7:** **`BLOCKED` (برای ورود انبوه اطلاعات واقعی بیماران / انتشار عمومی)**
- **موانع باز V6 / بیرونی:**
  - زیرساخت ابری متصل به Google AI Studio **Firebase** (`firestore.rules`) است؛ در این ماشین مجازی هیچ `FIREBASE_TOKEN` / `GOOGLE_APPLICATION_CREDENTIALS` / `DATABASE_URL` / `STAFF_SESSION_SECRET` تنظیم نشده است.
  - اجرای مایگریشن‌های PostgreSQL (`0001..0005` + `014..019`) و تنظیم `STAFF_SESSION_SECRET` روی دیتابیس عملیاتی باز است (`BUG-P0-001` و `BUG-P1-004`).
  - نتیجه آزمون فیزیکی روی **iPhone (iOS 27)**، **Android**، **Windows** و بارکدخوان دوربین واقعی توسط مالک هنوز ثبت نشده است.
  - پذیرش مستقل انسانی (`V7-UAT-024`) هنوز اجرا نشده است.

## شواهد واقعی اجراشده در مسیر V7 (روی `feat/v6-track-b-integration` · PR #4)
- **آزمون `V7-INS-013` (`scripts/v7-financial-100k-property.test.ts`):**
  - سناریوی مرجع **`60M / 6×10M`**: پرداخت `7M` → مانده `53M`؛ پرداخت `15M` → مانده `38M`؛ پرداخت `8M` → مانده `30M` (اقساط ۱ تا ۳ کامل شدند) → **`PASS`**.
  - **`100,000`** سناریوی قطعی مالی، اقساط (تخصیص قدیمی‌ترین سررسید و مانده تولیدی) و ایمپلنت چندپزشکی (`TEST_SEED=424242`, `TZ=Asia/Tehran`) → **`PASS` در `745.78ms`**.
- **آزمون `V7-UX-021` (`scripts/v7-responsive-chrome-audit.mjs`):**
  - بررسی واقعی **Google Chrome 158** در **۷ عرض استاندارد** (`320, 360, 390, 430, 768, 1024, 1440px`) روی بیلد زنده + Express + PostgreSQL 16 `md_qa_ui` (RTL، صفر اسکرول افقی، صفر خطای `pageerror`).
- **شواهد پیش‌نیاز تأییدشده روی همین شاخه:**
  - `tests/patient-ui-v5.mjs` (Chrome 158 زنده): آنلاین `PASS` + **`3/3` قطع POST و بازپخش `MD_UI_DROP=1` (`replay HTTP 200`) `PASS`**.
  - `npm run test:audit` (PG16 زنده + HTTP + 500 fuzz): **`93/93 PASS`**.
  - `220,000` ترکیب `M01`–`M18`: **`22/22 PASS`** (همراه با `M04-M05-REG-001` سخت‌سازی‌شده برای جداسازی قطعی `patientId`).
  - `tests/clinical-sqlite.mjs` + `tests/clinical-callbacks.py` + `tests/patient-document-v5.mjs` (`4/4`): **`PASS`**.
  - `md_qa_ui` (۱۱ مایگریشن): `23/27` جدول `rowsecurity=true`، `9` تریگر، `1` FK.
  - `tsc --noEmit`: `0` خطا، `8/8` گیت Phase-0: **`PASS`**.

## محدودیت‌ها و تصمیم‌های صریح مالک
- سرور **پیامک (SMS)** و **چاپگر** فعلاً API/سخت‌افزار ندارند و طبق دستور مالک به مرحله بعدی موکول شده‌اند (`DEFERRED`).
- تا تأیید مستقل انسانی و رفع موانع فوق، هیچ ادعای `GREEN` یا آماده انتشار عمومی مطرح نمی‌شود و `V8` آغاز نمی‌شود.
