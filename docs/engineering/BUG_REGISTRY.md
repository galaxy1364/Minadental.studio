# رجیستری باگ‌ها و ریسک‌های تأییدشده (`BUG_REGISTRY.md`)

| شناسه | اولویت | وضعیت | محل دقیق | شرح فنی (با شاهد واقعی) |
|---|---|---|---|---|
| `BUG-P0-001` | **P0** | **باز (نیازمند تأیید Migration)** | `cloud_sql_development_database` vs `migrations/0002..0004` | در دیتابیس زنده توسعه: هر ۲۵ جدول `rowsecurity=false`، `EXCLUDE constraints=[]`، `triggers=[]`. قیدهای ضدتداخل نوبت، تغییرناپذیری دفتر کل/لاگ و RLS فعلاً فقط در کد اپلیکیشن و فایل‌های Migration هستند و روی DB زنده فعال نیستند. |
| `BUG-P0-002` | **P1** | **رفع‌شده (این نوبت)** | `src/context/ClinicContext.tsx:2261-2266` | در `flushOfflineOutboxToSql` هنگام خطای `SqlDeleteLockedError` یا `SqlForbiddenError`، آیتم آفلاین با `idbRemoveOutboxItem` **حذف** می‌شد، برخلاف وعده UI (`SettingsBackupStaffModule.tsx:2849`). اکنون با `idbBlockOutboxItem` حفظ و در صف رد می‌شود (`MD-OUTBOX-04`). |
| `BUG-P1-003` | **P1** | **رفع‌شده (این نوبت)** | `src/utils/clinicIndexedDb.ts:703-729` | `idbEnqueueOutbox` خطای IndexedDB را بی‌صدا می‌بلعید و `void` برمی‌گرداند. اکنون `Promise<boolean>` برمی‌گرداند و `tx.onerror`/`tx.onabort` را لاگ می‌کند. |
| `BUG-P1-004` | **P1** | **باز** | `src/lib/staffSession.ts:10-20` & runtime env | متغیر محیطی `STAFF_SESSION_SECRET` تنظیم نشده (`false`)؛ در هر راه‌اندازی مجدد سرور، کلید تصادفی در حافظه تولید و همه نشست‌های رمز عبور پرسنل باطل می‌شوند. |
| `BUG-P1-005` | **P1** | **رفع‌شده (این نوبت)** | `src/utils/sqlSyncClient.ts`, `src/utils/clinicIndexedDb.ts`, `src/context/ClinicContext.tsx` | Head-of-Line Blocking رفع شد: `SqlHttpError` وضعیت عددی HTTP را حمل می‌کند، خطای شبکه/401 صف را متوقف می‌کند، خطای دائمی 4xx/سقف تلاش آیتم را با `blockedReason='invalid'` قرنطینه می‌کند، و خطای گذرای 408/429/5xx با exponential backoff + deterministic jitter زمان‌بندی و ادامه صف را مجاز می‌کند (`MD-OUTBOX-04`, `MD-OUTBOX-06`). |
| `BUG-P1-006` | **P1** | **رفع‌شده (این نوبت)** | `src/types/clinic.ts`, `src/db/clinicRepo.ts` (`exportFullClinicSnapshotSql`, `restoreSnapshotSql`) | هر ۷ جدول باقی‌مانده (`ledger_entries`, `tax_invoices`, `patient_intakes`, `sms_opt_outs`, `dsar_requests`, `storage_objects`, `audit_hash_chain`) با تبدیل امن `bigint -> string` و حفظ append-only (`onConflictDoNothing`) اضافه شدند (`24` کلید، تست‌شده با `phase0-isolated-restore-proof.ts`). |
| `BUG-P1-007` | **P1** | **باز** | `src/db/schema.ts` (lines 117,147-151,186,244,423) | ستون‌های پولی هسته از نوع `integer` (سقف ۲٫۱۴ میلیارد) هستند در حالی که `ledger_entries` و `tax_invoices` از نوع `bigint` می‌باشند. |
| `BUG-P1-008` | **P1** | **کاهش ریسک (هشدار ساختاریافته + `STRICT_OCC` اختیاری)** | `src/db/clinicRepo.ts:1725,2507` | هنگام ویرایش رکورد موجود بدون `expectedUpdatedAt`، هشدار `[OCC_BYPASS_WARNING]` ثبت می‌شود، `occChecked`/`occWarning` در خروجی برمی‌گردد و با `STRICT_OCC=true` درخواست رد می‌شود (سازگاری با کلاینت‌های قدیمی حفظ شد). |
| `BUG-P1-009` | **P1** | **باز** | `src/db/clinicRepo.ts` (`financial_items` vs `ledger_entries`) | جدول `ledger_entries` صفر ردیف دارد ولی `financial_items` دارای ۴ سند (`18,000,000` تومان) است؛ هم‌ترازی خودکار دوبل در داده‌های زنده اولیه برقرار نیست. |
| `BUG-P1-010` | **P1** | **باز** | `migrations/*.up.sql` & live DB | صفر کلید خارجی (`FK = 0`). در بررسی فعلی یتیمی یافت نشد (`0`) اما دیتابیس مانع ایجاد رکورد یتیم نمی‌شود. |
| `BUG-P2-001` | **P2** | **رفع‌شده** | `src/utils/clinicIndexedDb.ts:806-850` | `idbReadOutboxSnapshot().generation` اکنون با هش قطعی `computeOutboxGeneration` جایگزینی ۱ آیتم با آیتم دیگر را تشخیص می‌دهد (`MD-OUTBOX-03`). |
| `BUG-P2-002` | **P2** | **رفع‌شده** | `src/utils/clinicIndexedDb.ts:205-208` | `encryptLocalRecordAesGcm` پیش از مقداردهی کلید دستگاه خطای صریح `DEVICE_KEY_NOT_INITIALIZED` می‌دهد (`MD-OUTBOX-05`). |
| `BUG-P2-003` | **P2** | **کاهش ریسک (هشدار فعال)** | `src/utils/clinicIndexedDb.ts:17-22` | سقف‌های کش محلی (`1500/30/80/60`) در `LOCAL_CACHE_CAPS` متمرکز و با `console.warn` ثبت می‌شوند. |
| `BUG-P2-004` | **P2** | **رفع‌شده (موتور + UI)** | `src/utils/googleDriveBackup.ts`, `src/context/ClinicContext.tsx`, `src/modules/SettingsBackupStaffModule.tsx` | رمزنگاری اختیاری `PBKDF2-SHA256 100k + AES-256-GCM` در آپلود Google Drive و مودال درون‌برنامه‌ای رمزگشایی (بدون `window.prompt`) در بازیابی متصل شد (`MD-BACKUP-ENC-01` و `audit:ui-mobile=0`). |
| `BUG-M01-001` | **P1** | **رفع‌شده (این نوبت)** | `src/domain/clinicRules.ts` (`normalizePersianTextPure`, `isSamePatientIdentity`, `checkAppointmentDomainRules`) | حروف عربی `ي`/`ك`/`ة`/`أ`/`إ` و نیم‌فاصله می‌توانستند کنترل ضدتداخل بیمار/پزشک/یونیت در همان روز را دور بزنند؛ نرمال‌سازی سراسری اضافه شد (`M01-REG-001` و `M01-20K`). |
| `BUG-M01-002` | **P2** | **رفع‌شده (این نوبت)** | `src/domain/clinicRules.ts:262-267` | مدت نوبت موجود (`existing.durationMin`) در برابر `NaN` یا مقادیر بیش از `240` دقیقه clamp نمی‌شد؛ هم‌تراز با کاندیدا (`[15, 240]`) شد (`M01-REG-001`). |
| `BUG-M01-003` | **P1** | **رفع‌شده (این نوبت)** | `src/utils/multiSessionPlanner.ts` | تطابق نام بیمار/پزشک/یونیت/تلفن و مدت نوبت در برنامه‌ریز چندجلسه‌ای نیز از `normalizePersianTextPure`، `normalizeClinicPhoneSuffix` و clamp `[15, 240]` استفاده می‌کند (`M01-REG-003` و `M01-20K`). |

| BUG-QA-2627-A | P0 | کاندیدای اصلاح | پرونده و ایمپلنت | تفکیک شناسه و رد مقصد مبهم. پذیرش دستگاه باز است. |
| BUG-QA-2627-B | P0 | کاندیدای اصلاح | صف و بازیابی | کنترل نسخه، خطای ذخیره و فایل ناقص. آزمایش واقعی بازیابی باز است. |
| BUG-QA-2627-C | P0 | کاندیدای اصلاح | اقساط | ثبت رسید و قسط در تراکنش مشترک. بررسی همزمانی و دفتر باز است. |
| BUG-QA-2627-D | P0 | در انتظار آزمون PostgreSQL | exportFullClinicSnapshotSql | چند خواندن مستقل به تراکنش فقط‌خواندنی مشترک منتقل شد. |
| BUG-QA-2627-E | P0 | اصلاح آزمایشی | upsertEntitySql و restoreSnapshotSql | جلوگیری از وصول قسط بایگانی و حفظ مشخصات بایگانی. آزمون نگاشت موفق بود. |
| BUG-QA-2627-F | P0 | خطر باز | restoreSnapshotSql | شناسهٔ صریح دفتر کل و نادیده‌گرفتن تعارض. تطبیق دفتر و ثبت پرداخت بعد از بازیابی روی PostgreSQL هنوز اجرا نشده است. |

### بازآزمایی دور سوم در PostgreSQL 16.16
برای BUG-QA-2627-D و F آزمون محلی موفق بود. خطای 23505 پس از بازیابی و پذیرش سند متعارض در نسخهٔ قبل بازتولید و در شاخهٔ QA اصلاح شد. برای E حفظ اطلاعات بایگانی در دیتابیس و منع وصول در آزمون جایگزین بررسی شد. [شواهد و محدودهٔ آزمون](./QA-2627885.md). پذیرش عملیاتی همچنان باز است.

### دور چهارم، آزمون مرورگر
| شناسه | اولویت | وضعیت | شرح |
|---|---|---|---|
| BUG-QA-2627-G | P0 | اصلاح آزمایشی | دو تعارض یک پرونده شناسهٔ یکسان داشتند. انتقال مشروط و اتمی و شناسهٔ یکتا در دو تب آزموده شد. |
| BUG-QA-2627-H | P0 | اصلاح در مسیر ارسال | خطای خواندن صف همانند صف خالی بود. در خواندن سخت‌گیرانه ارسال متوقف می‌شود. خواندن سایر مسیرها باز است. |
| BUG-QA-2627-I | P0 | باز، اصلاح جزئی | ارسال صف و حل تعارض حساب دیگر در آزمون محلی مسدود شد. تعیین تکلیف صف قدیمی و تعارض بدون مالک، نمایش کش مشترک، ثبت دسته‌ای، تعویض جلسه هنگام درخواست و API واقعی باز است. |
