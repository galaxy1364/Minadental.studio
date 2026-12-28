# ماتریس ۱۸ ماژول، جریان‌های V4، سطوح ۲۰گانه آزمون و پلتفرم‌ها (`V4_PLATFORM_AND_MODULE_MATRIX.md`)

> مرجع دائمی مکمل `MASTER_ENGINEERING_DIRECTIVE_V4.md` — آخرین به‌روزرسانی: `2026-12-28` (`v1.3.0 build 10699`).
> تمام آمارها دقیقاً برابر با اجرای واقعی هستند و هیچ وضعیت `NOT_RUN` یا `BLOCKED` به‌عنوان `PASS` علامت‌گذاری نشده است.

## ۱. ۵ خروجی الزامی جریان کاربر برای ماژول‌های اولویت‌دار V4

### `M01` — نوبت‌دهی و تقویم مطب
1. **Current User Flow:** پذیرش نوبت‌دهی با انتخاب بیمار موجود یا ثبت سریع بیمار جدید، انتخاب پزشک/یونیت/تاریخ شمسی/ساعت و بررسی تداخل در `checkAppointmentDomainRules`.
2. **Problems and Missing Steps:** ثبت سریع بیمار جدید از داخل مودال نوبت‌دهی (`AppointmentsAndCalendarModule.tsx`) مقدار `medicalAlerts: 'ندارد'` را بی‌صدا ثبت می‌کرد و وضعیت `medicalHistoryStatus` نداشت؛ همچنین بازخورد اعتماد تراکنشی برای `UNKNOWN_OUTCOME` از `RETRYABLE_ERROR` در UI یکسان دیده نمی‌شد.
3. **Optimized User Flow:** ثبت سریع بیمار از نوبت‌دهی باید صریحاً `medicalHistoryStatus: 'not_collected'` و `medicalAlerts: ''` ذخیره کند تا پزشک/منشی بداند سابقه پزشکی هنوز دریافت نشده است؛ همچنین وضعیت ذخیره نوبت از FSM هفده‌وضعیتی عبور کند.
4. **Implemented User Flow:** اصلاح `AppointmentsAndCalendarModule.tsx` و `DashboardCommandPanels.tsx` برای ذخیره `medicalHistoryStatus: 'not_collected'` در پذیرش سریع، به همراه ماشین وضعیت `src/domain/operationTrust.ts`.
5. **Verified User Flow:** قواعد دامنه و ضدتداخل (`M01-20K` + `M01-REG-001..003`): **VERIFIED (دامنه)** · اجرای تعاملی مرورگر/Safari/iOS 27: **BLOCKED (محیط فاقد دستگاه فیزیکی و نشست تعاملی)**.

### `M02` — بیماران و پذیرش
1. **Current User Flow:** فرم `handleSavePatient` بررسی موبایل/کد ملی/کد فراگیر/شماره پرونده، بررسی تکراری دقیق (`phone`, `nationalId`, `fileNumber`)، چک‌لیست ۱۰گانه پزشکی و ذخیره از طریق `upsertPatient`.
2. **Problems and Missing Steps:**
   - تبدیل خاموش فیلد خالی سابقه پزشکی به `'ندارد'` (اختلاط خطرناک `not_collected` با `confirmed_none`).
   - عدم بررسی تشابه نام فارسی/عربی (`ي`/`ك`/نیم‌فاصله) و عدم بررسی `secondaryPhone` در کشف پرونده مشابه.
   - عدم وجود نشانگر اعتماد تراکنشی ۱۷وضعیتی (`OperationTrustBadge`) داخل فرم و فقدان تمایز `PENDING_SYNC` از `SERVER_CONFIRMED`.
3. **Optimized User Flow:** انتخاب صریح وضعیت سابقه پزشکی (`دریافت نشده` / `فاقد سابقه تأییدشده` / `دارای سابقه یا دارو` / `نیاز به بررسی پزشک`)، کشف خودکار کاندیداهای مشابه **بدون ادغام خودکار (No Auto-Merge)** با امکان باز کردن پرونده یا ثبت عضو خانواده، و نمایش `OperationTrustBadge` داخل فرم و بنر پرونده.
4. **Implemented User Flow:** اضافه شدن `medicalHistoryStatus` به `Patient` و `patientMeta.ts`، به‌روزرسانی `patientMedicalAlerts.ts` و `ClinicalStepHeader.tsx`، افزودن `findSimilarPatientCandidates` در `clinicRules.ts`، و سیم‌کشی کامل در `PatientsAndTreatmentsModule.tsx`، `PatientDetailSheet.tsx` و `ClinicContext.tsx`.
5. **Verified User Flow:** تست‌های دامنه (`M02-20K` + `v4-trust-and-mutation.test.ts`): **VERIFIED (دامنه + Mutation)** · تست تعاملی مرورگر و UAT انسانی: **BLOCKED / PENDING**.

## ۲. ماتریس ۱۸ ماژول (ساختار ترکیبی: `18` تکی · `153` جفت غیرمرتب · `816` سه‌تایی غیرمرتب)
- فرمول ترکیبی ریاضی: `C(18,1) = 18`، `C(18,2) = 153`، `C(18,3) = 816`.
- تعداد جفت‌ها/سه‌تایی‌های **تأییدشده در سطح مرورگر تعاملی زنده**: `0` (BLOCKED محیطی).
- تعداد ماژول‌های دارای سوئیت ترکیبی قطعی سطح دامنه (`TEST_SEED=14050101`): **۱۰ از ۱۸** (`M01`–`M08`, `M10`, `M18` = `220,000` ترکیب یکتا، `29/29 PASS` + سوئیت جدید `v4-trust-and-mutation`).

| کد | نام ماژول | سوئیت دامنه V3/V4 | ۵ خروجی جریان V4 | وضعیت عملیاتی |
|---|---|---|---|---|
| `M01` | نوبت‌دهی و تقویم | `20,000` PASS | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M02` | بیماران و پذیرش | `20,000` PASS + V4 Trust/Dup | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M03` | درمان و چارت پالمر | `20,000` + `52` Palmer PASS | پایه ثبت‌شده | `YELLOW` (داده تستی) |
| `M04` | مالی و دریافت/پرداخت | `50,000` PASS | پایه ثبت‌شده | `YELLOW` (`BUG-P1-009` باز) |
| `M05` | چک صیادی و اقساط | `50,000` + سناریوی `60M` PASS | پایه ثبت‌شده | `YELLOW` (داده تستی) |
| `M06` | ایمپلنت | `10,000` PASS | پایه ثبت‌شده | `YELLOW` (داده تستی) |
| `M07` | لابراتوار | `10,000` PASS | پایه ثبت‌شده | `YELLOW` (داده تستی) |
| `M08` | یادآوری و پیگیری | `10,000` PASS | پایه ثبت‌شده | `YELLOW` (داده تستی) |
| `M09` | پیامک و اطلاع‌رسانی | `NOT_RUN` (SMS زنده) | منتظر بررسی | `RED / BLOCKED` |
| `M10` | انبار و FEFO | `10,000` PASS | پایه ثبت‌شده | `YELLOW` (داده تستی) |
| `M11` | کاربران، نقش‌ها و RBAC | بخشی در `test:audit` | منتظر بررسی | `RED` (`STAFF_SESSION_SECRET` و `0002..0004` باز) |
| `M12` | گزارش‌های مدیریتی | بخشی در `test:audit` | منتظر بررسی | `YELLOW` (مشروط به `BUG-P1-009`) |
| `M13` | حقوق، پورسانت و پرسنل | بخشی در `M06` | منتظر بررسی | `ORANGE / PENDING` |
| `M14` | تنظیمات و تعرفه‌ها | بخشی در `test:audit` | منتظر بررسی | `YELLOW` |
| `M15` | فرم پذیرش آنلاین / لینک بیمار | API موجود | منتظر بررسی | `ORANGE / PENDING` |
| `M16` | چاپ، رسید و نسخه | `NOT_RUN` روی پرینتر واقعی | منتظر بررسی | `BLOCKED` |
| `M17` | بسته‌بندی iOS 27 / Android / PWA / Windows | `gate:triple-sync` PASS | ماتریس ثبت‌شده | `BLOCKED` (فاقد دستگاه واقعی) |
| `M18` | همگام‌سازی آفلاین و Outbox | `20,000` PASS + V4 FSM | پایه ثبت‌شده | `YELLOW` (داده تستی) |

## ۳. وضعیت واقعی سلسله‌مراتب ۲۰سطحی آزمون
| سطح | عنوان | وضعیت واقعی | توضیح/شاهد |
|---|---|---|---|
| L1–L3 | Unit / Domain / Contract | **VERIFIED** | `29/29` سوئیت دامنه + `v4-trust-and-mutation` + `test:audit` |
| L4–L5 | Typecheck / Build / Quality Gates | **VERIFIED** | `tsc --noEmit = 0`، `compile_applet` موفق، `gate:*` PASS |
| L6–L7 | Combinatorial Data (`220k`) & Palmer | **VERIFIED** | `TEST_SEED=14050101`, `TZ=Asia/Tehran` |
| L8–L10 | Integration / DB Live / RLS & Migrations | **BLOCKED** | `migrations/0002..0004` هنوز روی DB زنده اعمال نشده (`BUG-P0-001`) |
| L11–L13 | Concurrency / Offline Outbox / Recovery | **PARTIAL** | مدل ریاضی `M18-20K` و `outbox-guard` تأیید شده؛ قطعی شبکه زنده روی دستگاه واقعی `BLOCKED` |
| L14 | **Controlled Mutation Testing** | **VERIFIED** | `scripts/v4-trust-and-mutation.test.ts` (کشتن جهش‌های کنترل‌شده روی قواعد حیاتی) |
| L15–L17 | Interactive E2E / Nonlinear UI / A11y Runtime | **BLOCKED** | فاقد مرورگر تعاملی زنده و تست صفحه‌خوان واقعی |
| L18 | Performance & Soak | **NOT_RUN** | تست فشار روی محیط استیج/سخت‌افزار هدف اجرا نشده |
| L19 | Platform Matrix (iOS 27 / Android / PWA / Win) | **BLOCKED** | فقط بیلد وب/PWA و اسکریپت `triple-sync` روی لینوکس اجرا شد |
| L20 | Human Clinic UAT | **OPEN / HOLD** | تأیید مستقل کاربر مطب واقعی انجام نشده است |

## ۴. ماتریس پلتفرم‌ها
| پلتفرم | هدف واقعی | وضعیت واقعی | نکته شفافیت |
|---|---|---|---|
| Web / PWA | Vite Build + Manifest + Service Worker | **BUILD VERIFIED** | بدون تست تعاملی Safari/Chrome روی دستگاه نهایی |
| Apple **iOS 27** | iPhone فیزیکی + Safari/WebKit 27 + Xcode 27 | **BLOCKED** | محیط اجرا لینوکس است؛ ادعای تست فیزیکی یا `libwebkit2gtk` ممنوع |
| Android Native | APK / AAB روی دستگاه واقعی | **BLOCKED** | `sign:packages` / `triple-sync` فقط بررسی ساختاری بسته است |
| **Windows 10/11** | Desktop App / PWA / PC-POS | **BLOCKED** | **Windows PWA هرگز به‌عنوان Native معرفی نمی‌شود** |
