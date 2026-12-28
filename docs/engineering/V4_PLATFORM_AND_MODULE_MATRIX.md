# ماتریس ۱۸ ماژول، جریان‌های V4، سطوح ۲۰گانه آزمون و پلتفرم‌ها (`V4_PLATFORM_AND_MODULE_MATRIX.md`)

> مرجع دائمی مکمل `MASTER_ENGINEERING_DIRECTIVE_V4.md` — آخرین به‌روزرسانی: `2026-12-28` (`v1.3.0 build 10699`, `2026-12-28T19:47:20.219Z`).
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

### `M03` — پرونده بیمار، درمان و تایم‌لاین بالینی
1. **Current User Flow:** ثبت طرح درمان/درمان فعال روی چارت پالمر (`┘ └ ┐ ┌`)، مشاهده تاریخچه یکپارچه (`unifiedTimeline`) و سوابق پزشکی داخل `PatientDetailSheet.tsx`.
2. **Problems and Missing Steps:**
   - `matchesRecord` در `PatientDetailSheet.tsx` در صورت وجود `patientId` متفاوت، همچنان با نام یا شماره موبایل مشترک خانواده سابقه بیمار دیگر را وارد پرونده می‌کرد (`BUG-V4-007`).
   - مقایسه نام پیامک‌ها بدون نرمال‌سازی `ي`/`ك`/نیم‌فاصله انجام می‌شد.
3. **Optimized User Flow:** جداسازی قطعی `patientId` (حتی بین اعضای یک خانواده با شماره تماس مشترک)، نرمال‌سازی متن فارسی/عربی برای سوابق قدیمی فاقد `patientId`، و تفکیک شفاف `not_collected` از `confirmed_none`.
4. **Implemented User Flow:** اصلاح `matchesRecord` و `pMessages` در `PatientDetailSheet.tsx` با `normalizePersianTextPure` و شرط بازگشت قطعی `rec.patientId === patient.id`.
5. **Verified User Flow:** `M03-20K` + `52` Palmer + `V4-TRUST-006`: **VERIFIED (دامنه)** · اجرای تعاملی مرورگر/صفحه‌خوان: **BLOCKED (محیطی)**.

### `M04` — مالی، دفتر کل بیمار و تایم‌لاین تراکنش‌ها
1. **Current User Flow:** محاسبه مانده بیمار در سه نقطه (`patientLedger.ts`، `PatientDetailSheet.tsx`، `ClinicContext.tsx`) و نمایش رویدادهای مالی در `unifiedTimeline`.
2. **Problems and Missing Steps:**
   - عدم هم‌راستایی `standaloneImplants` بین `patientLedger.ts`، `PatientDetailSheet.tsx` و `ClinicContext.tsx`؛ یک طرح درمان `planned` باعث حذف بی‌صدای هزینه ایمپلنت جراحی‌شده فعال می‌شد (`BUG-V4-004`).
   - جمع‌آوری `linkedImplantFinIds` فقط روی ایمپلنت‌های مستقل انجام می‌شد و در حالت تطبیق‌شده، رسید متصل می‌توانست دو بار شمرده شود.
   - `unifiedTimeline` رکوردهای داخلی `pos_transfer` و `shift_close` را نشان می‌داد و روی چک `bounced`/`replaced` با `status='paid'` برچسب سبز «تسویه / وصول» نمایش می‌داد (`BUG-V4-005`).
   - عدم مهار مقادیر غیرمتناهی (`Infinity`/`NaN`) در `patientLedger.ts` و عدم حذف `refund`/`adjustment_*` از `paidFromReceipts` در `PatientDetailSheet.tsx`.
3. **Optimized User Flow:** یک منبع حقیقت واحد (`partitionStandaloneImplants`) بین هر سه مصرف‌کننده، حذف `pos_transfer`/`shift_close` از تایم‌لاین بیمار، برچسب دقیق `برگشتی`/`جایگزین‌شده` روی چک‌های نامعتبر، و محافظت در برابر `NaN`/`Infinity`.
4. **Implemented User Flow:** افزودن `safeNonNegAmount` و `partitionStandaloneImplants` در `patientLedger.ts`، هم‌راستاسازی `PatientDetailSheet.tsx` و `ClinicContext.tsx`، و اصلاح `unifiedTimeline`.
5. **Verified User Flow:** `M04-50K` + `V4-TIMELINE-001/002` + `MUT-009/011`: **VERIFIED (دامنه)** · `BUG-P1-009` روی DB زنده: **OPEN / HOLD**.

### `M06` — ایمپلنت و استقلال چندپرونده‌ای
1. **Current User Flow:** ثبت یک یا چند کیس ایمپلنت مستقل روی پایه‌های مختلف برای یک بیمار، مدیریت مراحل ۷گانه، لینک چک/اقساط و نمایش تاریخ‌های مراحل در پرونده بیمار.
2. **Problems and Missing Steps:**
   - در `LabAndImplantModule.tsx` (`caseChecksAndInst`) و `PatientDetailSheet.tsx` (`syncClearedFinancialToImplant`)، چک/قسط دارای تگ دندان مشخص (`16┐`) با عنوان حاوی «ایمپلنت» به کیس دندان دیگر (`46┘`) نیز نشت می‌کرد و برای بیمار دارای چند ایمپلنت بدون تگ دندان، پرداخت به‌صورت کورکورانه روی اولین کیس ثبت می‌شد (`BUG-V4-006`).
   - در کارت ایمپلنت داخل `PatientDetailSheet.tsx` شبکه ۴ تاریخ (جراحی/هیلینگ/قالب‌گیری/تحویل) دو بار پشت سر هم نمایش داده می‌شد (`BUG-V4-005`).
3. **Optimized User Flow:** تطبیق یک‌به‌یک با نرمال‌سازی کلید پالمر و `extraUnits` (`matchesFinancialToImplantCase`)، منع کامل نشت مالی بین دو کیس یا دو بیمار هم‌نام، و نمایش فقط یک شبکه تاریخ رنگی منظم در کارت ایمپلنت.
4. **Implemented User Flow:** پیاده‌سازی `normalizeToothPalmerKey`, `getImplantToothKeys`, `matchesFinancialToImplantCase`, `partitionStandaloneImplants` در `implantDomain.ts` و مصرف در `LabAndImplantModule.tsx` و `PatientDetailSheet.tsx` + حذف شبکه تاریخ تکراری.
5. **Verified User Flow:** `M06-10K` + `V4-IMPLANT-001` + `MUT-010/012`: **VERIFIED (دامنه)** · اجرای تعاملی دستگاه هدف: **BLOCKED (محیطی)**.

### `M05` — چک صیادی، اقساط و پوشش ضمانت
1. **Current User Flow:** ثبت چک‌های صیادی، چک ضمانت (جدا از بدهی نقدی)، اقساط ماهانه و بررسی سقف پوشش ضمانت (`evaluatePatientGuaranteeCoverage`) پیش از عودت چک ضمانت.
2. **Problems and Missing Steps:** در `guaranteeValidation.ts` تطابق نام بیمار در صورت وجود `patientId` متفاوت نشت می‌کرد، یک طرح درمان `planned` ایمپلنت جراحی‌شده فعال را از بدهی حذف می‌کرد، و `linkedImplantFinIds` فقط روی ایمپلنت‌های مستقل جمع می‌شد (`BUG-V4-009`).
3. **Optimized User Flow:** جداسازی قطعی `patientId`، استفاده مشترک از `partitionStandaloneImplants`، جمع‌آوری `linkedImplantFinIds` روی تمام ایمپلنت‌های بیمار و مهار `Infinity`/`NaN`.
4. **Implemented User Flow:** اصلاح `src/utils/guaranteeValidation.ts` هم‌تراز با `patientLedger.ts`، `PatientDetailSheet.tsx` و `ClinicContext.tsx`.
5. **Verified User Flow:** `M05-50K` + `M05-MANDATORY-60M` + `V4-M05-001` + `MUT-014/016`: **VERIFIED (دامنه)** · اجرای تعاملی مرورگر/استعلام واقعی صیادی: **BLOCKED (محیطی)**.

### `M07` — لابراتوار و رهگیری مرسوله
1. **Current User Flow:** ثبت سفارش لابراتوار، رنگ/شید، تاریخ ارسال/تحویل، پیک، مراحل ۵گانه، ثبت remake و تسویه با لابراتوار با `labTrust` (`LabOrderFormSheet.tsx`).
2. **Problems and Missing Steps:** کسر دوبار هزینه لابراتوار از سهم پزشک هنگام تفاوت ارقام فارسی/فاصله در `toothPalmer` یا حروف عربی/نیم‌فاصله نام پزشک (`BUG-V4-008` در `financeEngine.ts`).
3. **Optimized User Flow:** نرمال‌سازی `toothPalmer` (`normalizeToothPalmerKey`) و نام پزشک (`normalizePersianTextPure`) در تطبیق سفارش‌های لابراتوار با درمان/ایمپلنت.
4. **Implemented User Flow:** به‌روزرسانی `computeDoctorSharesReport` در `src/utils/financeEngine.ts` با حفظ `validateLabOrderDomainRules` (`BUG-M07-001`).
5. **Verified User Flow:** `M07-10K` + `M07-REG-001` + `V4-M13-001`: **VERIFIED (دامنه)** · چاپ برچسب و QR پیک فیزیکی: **BLOCKED (محیطی)**.

### `M08` — یادآوری و پیگیری
1. **Current User Flow:** ثبت یادآوری سفارشی از طریق `ReminderActionSheets.tsx` و پایش صف پیگیری‌های خودکار (قسط، چک، ایمپلنت، رادیوگرافی).
2. **Problems and Missing Steps:** فرم ثبت یادآوری سفارشی (`#rem-entry-form`) فاقد نمایشگر اعتماد تراکنشی ۱۷وضعیتی (`OperationTrustBadge`) بود.
3. **Optimized User Flow:** عبور ثبت یادآوری از `remTrust` (`VALIDATING` → `VALIDATION_ERROR`/`SUBMITTING` → `LOCAL_COMMITTED`/`PENDING_SYNC`/`FAILED`) با بازخورد دسترس‌پذیر درون فرم.
4. **Implemented User Flow:** افزودن `remTrust` به `FinanceAndRemindersModule.tsx` و اتصال به `ReminderActionSheets.tsx` (`V4-TRUST-007`).
5. **Verified User Flow:** `M08-10K` + `M08-REG-001/002` + `V4-TRUST-007`: **VERIFIED (دامنه)** · نوتیفیکیشن Push روی iOS 27/Android واقعی: **BLOCKED (محیطی)**.

## ۲. ماتریس ۱۸ ماژول (ساختار ترکیبی: `18` تکی · `153` جفت غیرمرتب · `816` سه‌تایی غیرمرتب)
- فرمول ترکیبی ریاضی: `C(18,1) = 18`، `C(18,2) = 153`، `C(18,3) = 816`.
- تعداد جفت‌ها/سه‌تایی‌های **تأییدشده در سطح مرورگر تعاملی زنده**: `0` (BLOCKED محیطی).
- تعداد ماژول‌های دارای سوئیت ترکیبی قطعی سطح دامنه (`TEST_SEED=14050101`): **۱۰ از ۱۸** (`M01`–`M08`, `M10`, `M18` = `220,000` ترکیب یکتا، `29/29 PASS` + ۴ سوئیت V4 با **`20/20` جهش کشته‌شده**).

| کد | نام ماژول | سوئیت دامنه V3/V4 | ۵ خروجی جریان V4 | وضعیت عملیاتی |
|---|---|---|---|---|
| `M01` | نوبت‌دهی و تقویم | `20,000` PASS + V4 Trust | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M02` | بیماران و پذیرش | `20,000` PASS + V4 Trust/Dup | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M03` | درمان و چارت پالمر | `20,000` + `52` Palmer + V4 Trust/Timeline | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M04` | مالی و دریافت/پرداخت | `50,000` PASS + V4 Trust/Ledger | تکمیل‌شده | `YELLOW` (`BUG-P1-009` باز) |
| `M05` | چک صیادی و اقساط | `50,000` + `60M` + V4 Trust/Guarantee | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M06` | ایمپلنت | `10,000` PASS + V4 Trust/Multi-Case | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M07` | لابراتوار | `10,000` PASS + V4 Trust/Dedup | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M08` | یادآوری و پیگیری | `10,000` PASS + `remTrust` | تکمیل‌شده | `YELLOW` (داده تستی) |
| `M09` | پیامک و اطلاع‌رسانی | Trust Wiring (`msgTrust`) · SMS زنده `NOT_RUN` | سیم‌کشی اعتماد تکمیل | `RED / BLOCKED` |
| `M10` | انبار و FEFO | `10,000` PASS + Trust Wiring (`invTrust`) | سیم‌کشی اعتماد تکمیل | `YELLOW` (داده تستی) |
| `M11` | کاربران، نقش‌ها و RBAC | `V4-M11-001` (`BUG-V4-013` CSRF رفع شد) + Trust (`staffTrust`) | گارد CSRF/RBAC تأیید شد | `RED` (`STAFF_SESSION_SECRET` و `0002..0004` باز) |
| `M12` | گزارش‌های مدیریتی | `V4-M12-001` (`BUG-V4-012` CSV/Export رفع شد) | امنیت خروجی تأیید شد | `YELLOW` (مشروط به `BUG-P1-009`) |
| `M13` | حقوق، پورسانت و پرسنل | `V4-M13-001` (`BUG-V4-008` رفع شد) | پایه دامنه تأیید شد | `YELLOW` (داده تستی) |
| `M14` | تنظیمات و تعرفه‌ها | بخشی در `test:audit` + Trust (`serviceTrust`, `staffTrust`) | سیم‌کشی اعتماد تکمیل | `YELLOW` |
| `M15` | فرم پذیرش آنلاین / لینک بیمار | `V4-M15-001/002` (`BUG-V4-010/011` رفع شد) | اعتبارسنجی کلاینت+DB تأیید شد | `YELLOW` (تست E2E مرورگر باز) |
| `M16` | چاپ، رسید و نسخه | `NOT_RUN` روی پرینتر واقعی | منتظر بررسی | `BLOCKED` |
| `M17` | بسته‌بندی iOS 27 / Android / PWA / Windows | `gate:triple-sync` PASS | ماتریس ثبت‌شده | `BLOCKED` (فاقد دستگاه واقعی) |
| `M18` | همگام‌سازی آفلاین و Outbox | `20,000` PASS + `REQ-V3-013` Quality Dashboard | داشبورد واقعی رجیستری‌ها فعال | `YELLOW` (داده تستی) |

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
