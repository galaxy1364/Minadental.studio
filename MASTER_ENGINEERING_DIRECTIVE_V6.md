# MASTER_ENGINEERING_DIRECTIVE_V6.md — دستور مهندسی مادر نسخه ۶ MinaDental

این سند مکمل دائمی و الزام‌آور تمام اسناد قبلی (`V1` تا `V5`، `DESIGN_SYSTEM_LOCK.md`، `AGENTS.md` و تمام رجیستری‌های `docs/engineering/`) است. هیچ الزام قبلی بدون ثبت دلیل و تأیید صریح مالک حذف، ضعیف یا جایگزین نمی‌شود.

## ۰. مرجع واقعی مخزن و همگام‌سازی دو مسیر
- **مخزن:** `galaxy1364/Minadental.studio`
- **شاخه مرجع Codex (مسیر الف):** `qa/clinical-integrity-2627885` (`9e6fdfa`)
- **شاخه اصلی منتشرشده:** `main` (`bccaf5c` — CI Release `52387791284` = `success`)
- **شاخه ادغام و اجرای مسیر ب (V6):** `feat/v6-track-b-integration` (ادغام بدون تعارض `9e6fdfa` + `bccaf5c` در `2bde784`)
- **سند قبلی V5:** [`MASTER_ENGINEERING_DIRECTIVE_V5.md`](./MASTER_ENGINEERING_DIRECTIVE_V5.md)

## ۱. تقسیم مسئولیت دو مسیر
- **مسیر A (Codex):** معماری و زیرساخت، PostgreSQL و API، یکپارچگی داده، تراکنش‌ها، همگام‌سازی، مدیریت تعارض، بکاپ/بازیابی، دفتر کل مالی، CI/CD و آزمون‌های سراسری.
- **مسیر B (Google AI Studio / Antigravity):** ممیزی کامل رابط کاربری، Design System، نوبت‌دهی (`M01`)، بیماران و پذیرش (`M02`)، درمان و چارت پالمر (`M03`)، ایمپلنت (`M06`)، لابراتوار (`M07`)، یادآوری (`M08`/`M09`)، فرم‌های مالی/چک/اقساط (`M04`/`M05`)، دسترس‌پذیری، عملکرد موبایل و تست تعاملی/بصری.

اسناد هماهنگی دائمی V6:
- [`docs/engineering/V6_TASK_BOARD.md`](./docs/engineering/V6_TASK_BOARD.md)
- [`docs/engineering/V6_FILE_OWNERSHIP.md`](./docs/engineering/V6_FILE_OWNERSHIP.md)
- [`docs/engineering/V6_HANDOFF.md`](./docs/engineering/V6_HANDOFF.md)
- [`docs/engineering/V6_DEPENDENCIES.md`](./docs/engineering/V6_DEPENDENCIES.md)
- [`docs/engineering/V6_RELEASE_BLOCKERS.md`](./docs/engineering/V6_RELEASE_BLOCKERS.md)
- [`docs/engineering/V6_ACCEPTANCE_MATRIX.md`](./docs/engineering/V6_ACCEPTANCE_MATRIX.md)

## ۲. قواعد غیرقابل دور زدن
1. ممنوعیت مطلق اعلام `PASS` بدون اجرای واقعی؛ وضعیت‌های `BLOCKED` و `NOT_RUN` هرگز `PASS` محسوب نمی‌شوند.
2. تیک سبز تنها پس از تأیید معتبر سرور (`ack.ok === true` و `revision`) مجاز است.
3. ذخیره محلی، در انتظار همگام‌سازی، نتیجه نامشخص (`UNKNOWN_OUTCOME`)، تعارض (`CONFLICT`) و خطا (`FAILED`) باید متن و نشانه مستقل داشته باشند.
4. تغییرات بدون مالک (`!ownerUid`) هرگز حذف یا به کاربر جدید منتسب نمی‌شوند.
5. هیچ ایراد شناخته‌شده P0/P1/P2 در دامنه پذیرش باز نمی‌ماند؛ هیچ تستی برای سبز شدن CI حذف یا ضعیف نمی‌شود.
6. عدم ارسال پیامک واقعی، تراکنش بانکی واقعی، انتشار عمومی یا مهاجرت دیتابیس عملیاتی بدون مجوز صریح مالک.
7. استاندارد پول: تمام محاسبات داخلی با عدد صحیح تومان؛ درگاه مودیان با ریال صحیح و معافیت ۰٪ پزشکی.
8. تفکیک `not_collected` از `confirmed_none` در سوابق پزشکی و حذف نرم (`archivedAt IS NULL`) در تمام خواندن‌های عملیاتی الزامی است.

## ۳. پروتکل بستن هر ماژول (`G0`–`G9`) و مراحل طراحی (`D0`–`D8`)
هر ماژول فقط با تکمیل `G0` (دامنه) تا `G9` (پذیرش و تثبیت)، تست‌های مستقل، ترکیبی، آفلاین/آنلاین، بازیابی، بازخوانی دیتابیس و تأیید انسانی مستقل به وضعیت `CLOSED` می‌رسد.
چرخه رفع باگ: `REPRODUCE → ROOT CAUSE → FIX → TEST → REGRESSION → INTEGRATION → VERIFY → DOCUMENT → LOCK`.

## ۴. اولویت‌های اجرایی V6
1. همگام‌سازی `main` و `qa/clinical-integrity-2627885` (تکمیل‌شده در `2bde784`).
2. حفاظت داده و `BUG-V5-004` (سخت‌سازی تأیید سرور روی هر ۷ نوع outbox در `ClinicContext.tsx` + اسکریپت زنده PG16 `scripts/v6-bug-v5-004-replay-audit.ts`).
3. تکمیل عملیاتی و تجمعی `M01` → `M02` → `M01+M02` → `M03` → `M04/M05` → `M06/M07` → `M08/M09` → `M10–M18`.
4. آزمون طراحی، عملکرد (`LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1`)، امنیت (`OWASP ASVS/MASVS`)، دستگاه‌های فیزیکی (`iOS 27`, `Android`, `Windows`) و `REAL USER UAT`.
