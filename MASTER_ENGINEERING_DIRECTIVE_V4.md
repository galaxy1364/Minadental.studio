# MINADENTAL — MASTER ENGINEERING DIRECTIVE V4
**CLINICAL WORKFLOW ENGINEERING · PREMIUM HUMAN EXPERIENCE · TRANSACTIONAL TRUST & PRODUCT RELIABILITY · REAL-WORLD PRODUCTION ACCEPTANCE**

این سند مکمل تمام دستورات مادر قبلی (`MASTER_ENGINEERING_DIRECTIVE.md` و `MASTER_ENGINEERING_DIRECTIVE_V3.md`)، اسناد مهندسی، رجیستری‌ها، قفل طراحی و گیت‌های کیفیت MinaDental است و هیچ‌یک از الزامات قبلی را لغو یا تضعیف نمی‌کند.

## ۱. اصل پایه پذیرش V4
صرف وجود کد یا ظاهر زیبا معادل تکمیل‌شدن یا قابل‌اعتماد بودن محصول نیست. هر عملیات باید از اولین لمس کاربر واقعی مطب دندانپزشکی ایران تا آخرین نتیجه ذخیره‌شده و مسیر بازیابی بررسی، اصلاح و با شاهد واقعی تأیید شود.

## ۲. ۵ خروجی الزامی جریان کاربر (برای هر ماژول)
1. **Current User Flow** (وضعیت فعلی واقعی)
2. **Problems and Missing Steps** (ایرادات، ریسک‌های خطای انسانی و مراحل گمشده)
3. **Optimized User Flow** (جریان بهینه‌شده منطبق با مطب ایران)
4. **Implemented User Flow** (تغییرات واقعی اعمال‌شده در سورس)
5. **Verified User Flow** (شاهد تست و وضعیت واقعی — تفکیک `VERIFIED` / `NOT_RUN` / `BLOCKED`)

## ۳. استاندارد ثبت و پذیرش بیمار (`M02`)
- تفکیک شفاف ثبت سریع و پرونده کامل، بدون حذف قوانین اعتبارسنجی هویتی.
- کشف موارد تکراری/مشابه با نرمال‌سازی حروف عربی/فارسی (`ي`/`ك`/نیم‌فاصله)، اعداد فارسی/عربی، شماره اصلی و شماره همراه دوم/ولی، کد ملی/فراگیر و شماره پرونده — **بدون ادغام خودکار (No Auto-Merge)**.
- **تفکیک مطلق و غیرقابل‌اختلاط میان «اطلاعات دریافت نشده» (`not_collected`) و «فاقد سابقه پزشکی تأییدشده» (`confirmed_none`)**. هرگونه تبدیل بی‌صدای فیلد خالی به `'ندارد'` نقص ایمنی بالینی (`P1`) محسوب می‌شود.
- مدیریت بیماران بدون کد ملی/کودک/اتباع خارجی بدون مسدودسازی نادرست.

## ۴. ماشین وضعیت اعتماد عملیات (Global Operation Trust FSM)
تمام عملیات نوشتن/ذخیره/سینک از ۱۷ وضعیت استاندارد مشترک استفاده می‌کنند (`src/domain/operationTrust.ts`):
`IDLE`, `EDITING`, `DRAFT_SAVED`, `VALIDATING`, `SUBMITTING`, `LOCAL_COMMITTED`, `PENDING_SYNC`, `SYNCING`, `SERVER_CONFIRMED`, `SUCCESS`, `VALIDATION_ERROR`, `RETRYABLE_ERROR`, `UNKNOWN_OUTCOME`, `CONFLICT`, `FAILED`, `RECOVERED`, `CANCELLED`.

قوانین غیرقابل‌دورزدن:
- نمایش موفقیت قطعی (`SUCCESS` / `SERVER_CONFIRMED`) پیش از تأیید واقعی سرور ممنوع است.
- تلاش مجدد کورکورانه (Blind Retry) روی `UNKNOWN_OUTCOME` یا `CONFLICT` ممنوع است.
- نمایش وضعیت همواره با **رنگ + آیکون + متن فارسی دسترس‌پذیر** انجام می‌شود (`role="status"` / `aria-live="polite"`).

## ۵. سلسله‌مراتب ۲۰سطحی آزمون و آزمون جهش (Mutation Testing)
- سطوح ۱ تا ۲۰ از Unit/Domain/Contract تا Integration/DB/Concurrency/Offline/Recovery، **Mutation Testing (سطح ۱۴)**، E2E/A11y/Performance/Security/Platform Matrix و Human Clinic UAT.
- هیچ سطحی که اجرا نشده باشد یا سخت‌افزار آن در دسترس نباشد `PASS` اعلام نمی‌شود.

## ۶. ماتریس ۱۸ ماژول و پلتفرم‌ها
- ماتریس کامل ۱۸ ماژول شامل ۱۸ حالت تکی، ۱۵۳ جفت غیرمرتب و ۸۱۶ سه‌تایی غیرمرتب در `docs/engineering/V4_PLATFORM_AND_MODULE_MATRIX.md` ثبت و پیگیری می‌شود.
- پلتفرم‌ها: Apple **iOS 27**، Android Native (APK/AAB)، PWA و **Windows 10/11** (بدون معرفی Windows PWA به‌عنوان Native).

## ۷. دروازه‌های پذیرش سه‌گانه
1. **TECHNICAL ACCEPTANCE** (سورس، تایپ، بیلد، دامنه، Mutation، گیت‌ها)
2. **USABILITY ACCEPTANCE** (جریان واقعی، بازخورد اعتماد، خطای انسانی، A11y، بررسی تعاملی)
3. **OPERATIONAL ACCEPTANCE** (مهاجرت‌های DB زنده، رمزنگاری/بکاپ، سشن و محیط اجرا، سخت‌افزار واقعی، UAT انسانی)

تا تکمیل هر سه دروازه، ورود انبوه اطلاعات واقعی بیماران در وضعیت **RED / HOLD** باقی می‌ماند.
