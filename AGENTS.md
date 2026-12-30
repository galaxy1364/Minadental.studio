# AGENTS.md — راهنمای دائمی مهندسی MinaDental

پیش از هر تغییر، اصلاح، تست یا ادامه کار (حتی در پاسخ به پیام کوتاه «ادامه» یا «فاز بعد»)، خواندن و رعایت اسناد زیر **الزامی** است:

1. [`MASTER_ENGINEERING_DIRECTIVE.md`](./MASTER_ENGINEERING_DIRECTIVE.md) — سند مادر دائمی پروژه (قوانین ۲۴گانه، فازبندی G0–G9، گزارش ۲۴بندی).
2. [`MASTER_ENGINEERING_DIRECTIVE_V3.md`](./MASTER_ENGINEERING_DIRECTIVE_V3.md) — مکمل دائمی نسخه ۳ (حفاظت داده صفر‌خطا، ممیزی استانداردهای روز، اهداف ۲۰k/۵۰k ترکیب داده، سیاست پذیرش ۵‌سطحی).
3. [`MASTER_ENGINEERING_DIRECTIVE_V4.md`](./MASTER_ENGINEERING_DIRECTIVE_V4.md) — مکمل دائمی نسخه ۴ (مهندسی جریان کاربر مطب ایران، اعتماد تراکنشی ۱۷وضعیتی، تفکیک `not_collected`/`confirmed_none`، تست جهش سطح ۱۴، ماتریس ۱۸ ماژول و پذیرش سه‌گانه).
4. [`docs/engineering/CONTINUITY.md`](./docs/engineering/CONTINUITY.md) — آخرین نقطه واقعی تأییدشده و گام دقیق بعدی.
5. [`docs/engineering/BUG_REGISTRY.md`](./docs/engineering/BUG_REGISTRY.md) — باگ‌ها و ریسک‌های باز/رفع‌شده.
6. [`docs/engineering/REQUIREMENTS_REGISTRY.md`](./docs/engineering/REQUIREMENTS_REGISTRY.md) — رجیستری الزامات نسخه‌بندی‌شده.
7. [`docs/engineering/V4_PLATFORM_AND_MODULE_MATRIX.md`](./docs/engineering/V4_PLATFORM_AND_MODULE_MATRIX.md) — ماتریس ۱۸ ماژول، ۵ خروجی جریان، سطوح ۲۰گانه تست و پلتفرم‌ها.
8. [`DESIGN_SYSTEM_LOCK.md`](./DESIGN_SYSTEM_LOCK.md) — قفل طراحی (پالمر L-شکل، تومان صحیح، ۱۰۰٪ شمسی، `Asia/Tehran`، `Vazirmatn` RTL، بدون `window.alert`/`confirm`/`open`).

## قوانین غیرقابل دور زدن
- هیچ تست اجرا نشده، `BLOCKED` یا `NOT_RUN` را `PASS` اعلام نکن.
- هیچ شناسه Commit، آمار، اسکرین‌شات یا قابلیت سخت‌افزاری (مانند تست فیزیکی iOS 27) را جعل نکن.
- هیچ داده کاربری، جدول زنده یا Migration را بدون مجوز صریح مالک حذف یا اجرا نکن.
- تمام اعداد ترکیب داده با `TZ=Asia/Tehran` و `TEST_SEED` ثابت قابل بازتولید باشند.

در شاخهٔ QA مکمل [V4](./MASTER_ENGINEERING_DIRECTIVE_V4.md) و [شواهد](./docs/engineering/QA-2627885.md) نیز خوانده شوند. پیش از پذیرش، نتایج را روی نسخهٔ دقیق بازبینی کنید.

برای ادامهٔ V5 [تقسیم کار](./MASTER_ENGINEERING_DIRECTIVE_V5.md) و [داشبورد](./docs/engineering/V5_QUALITY.md) را نیز بررسی کنید. نتایج قبلی را به نسخهٔ جدید تعمیم ندهید.

برای ادامهٔ V6 [دستور مهندسی مادر نسخه ۶](./MASTER_ENGINEERING_DIRECTIVE_V6.md)، [تابلوی وظایف](./docs/engineering/V6_TASK_BOARD.md)، [مالکیت فایل‌ها](./docs/engineering/V6_FILE_OWNERSHIP.md)، [گزارش تحویل](./docs/engineering/V6_HANDOFF.md) و [موانع انتشار](./docs/engineering/V6_RELEASE_BLOCKERS.md) نیز بررسی شوند.

برای ادامهٔ V7 [پروتکل نهایی سخت‌سازی نسخه ۷](./MASTER_ENGINEERING_DIRECTIVE_V7.md) نیز بررسی شود.

برای ادامهٔ V8 [دستور مهندسی بالینی نسخه ۸](./MASTER_ENGINEERING_DIRECTIVE_V8.md) و [رجیستر خطرات بالینی](./docs/engineering/V8_CLINICAL_HAZARD_REGISTER.md) نیز بررسی شوند.

برای ادامهٔ V9 [دستور مهندسی مالی نسخه ۹](./MASTER_ENGINEERING_DIRECTIVE_V9.md) و [اینواریانت‌های مالی](./docs/engineering/V9_FINANCIAL_INVARIANTS.md) نیز بررسی شوند.

برای ادامهٔ V10 [دستور مهندسی امنیت و بازیابی نسخه ۱۰](./MASTER_ENGINEERING_DIRECTIVE_V10.md) و [شواهد امنیتی و DR](./docs/engineering/V10_SECURITY_AND_DR_EVIDENCE.md) نیز بررسی شوند.

برای ادامهٔ V12 [مبنای G00](./docs/engineering/V12_BASELINE.md)، [گیت انتشار V12](./docs/engineering/V12_RELEASE_GATE.md) و [ماتریس ۹۸۷ ردیفی پوشش](./docs/engineering/V12_COVERAGE.csv) نیز بررسی شوند (`V11` ناموجود و `V12` فعلاً `BLOCKED`).

برای ادامهٔ V13 [ممیزی V13 و مهار MD-V13-BUG-001](./docs/engineering/V13_AUDIT_AND_BUG_001.md) و [پیش‌بررسی ماتریس](./docs/engineering/V13_MATRIX_PRECHECK.json) نیز بررسی شوند (`V13` عملیاتی فعلاً `BLOCKED`).





