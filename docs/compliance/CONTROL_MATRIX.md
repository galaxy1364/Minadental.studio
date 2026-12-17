# ماتریس کنترل انطباق و کیفیت مینادنتال (`T-CMP-001`)

این سند نگاشت کامل کنترل‌های امنیت، حریم خصوصی، مالی، بالینی و تاب‌آوری را به تست‌های خودکار، Jobهای CI و مستندات رسمی مخزن تثبیت می‌کند. مطابق قانون `T-CMP-001`، هیچ کنترل بی‌ارجاع (Orphan Control) مجاز نیست و وجود هر کنترل بدون سند یا تست متناظر باعث شکست خودکار گیت می‌شود.

| شناسه کنترل | حوزه | شرح کنترل | آزمون‌ها / شناسه رجیستری | فایل‌ها و اسناد مرجع |
| --- | --- | --- | --- | --- |
| `CTRL-01` | کیفیت و گیت‌های پایه | بیلد تکرارپذیر و ممنوعیت الگوهای معلق | `T-ENV-001..004` | `Makefile`, `thresholds.json`, `scripts/phase0/*` |
| `CTRL-02` | امنیت ایستا و زنجیره تامین | SAST (Semgrep)، تاریخچه گیت، SBOM و مجوزها | `T-STA-001..006` | `scripts/phase1/*` |
| `CTRL-03` | بومی‌سازی و قواعد بالینی | نرمال‌سازی فارسی، رقم کنترل کد ملی، کبیسه شمسی | `T-UNI-001..003` | `src/utils/iranValidation.ts`, `src/utils/jalali.ts` |
| `CTRL-04` | چندمستاجری و قیدهای دیتابیس | ماتریس RLS، جداسازی کلینیک و قید GIST ضدتداخل نوبت | `T-DB-003..006` | `migrations/0001..0004` |
| `CTRL-05` | حسابرسی و دفتر کل تغییرناپذیر | زنجیره هش SHA-256 و دفتر کل دوبل فقط‌افزودنی | `T-DB-007..008`, `T-DAT-001` | `src/domain/auditHashChain.ts`, `migrations/0003` |
| `CTRL-06` | کنترل دسترسی API و ضد-IDOR | ماتریس RBAC، قفل خوش‌بینانه، Idempotency و لاگ بدون PII | `T-API-001..008` | `src/middleware/auth.ts`, `src/server/observability.ts` |
| `CTRL-07` | سخت‌سازی امنیتی و رمزنگاری | ASVS L2، MASVS L2، کش محلی رمزشده، چرخش کلید | `T-SEC-001..011` | `src/lib/staffSession.ts`, `src/utils/clinicIndexedDb.ts` |
| `CTRL-08` | کارایی و مقیاس | `p95 < 300ms`، بار ۵x و جهش ۱۰x | `T-PRF-001..005` | `scripts/phase8/*` |
| `CTRL-09` | تاب‌آوری و بازیابی فاجعه | قطعی دیتابیس، RPO/RTO، کار آفلاین و پاک‌سازی گوشی گمشده | `T-RES-004..010` | `scripts/phase9/*` |
| `CTRL-10` | مالی، مهاجرت داده و مودیان | تطابق ۰ ریال، ضدتکرار، Rollback با SHA-256 و مودیان | `T-DAT-001..007` | `src/domain/dataMigration.ts`, `scripts/phase10/*` |
| `CTRL-11` | حاکمیت ماتریس کنترل | بررسی خودکار صفر کنترل بی‌ارجاع و صحت مسیر اسناد | `T-CMP-001` | `docs/compliance/control-matrix.json`, `scripts/phase11/test-cmp-001-control-matrix.ts` |
| `CTRL-12` | ضوابط پیامک مقرراتی | پاورقی «لغو ۱۱»، مسدودی Opt-Out، عضویت «۱۲» و ساعت سکوت | `T-CMP-002` | `src/domain/compliance.ts`, `server.ts`, `scripts/phase11/test-cmp-002-sms-optout-quiet-hours.ts` |
| `CTRL-13` | حقوق بیمار (DSAR) | خروجی قابل‌حمل حق دسترسی و ناشناس‌سازی حق حذف با حفظ اسناد مالیاتی در مهلت SLA | `T-CMP-003` | `src/db/clinicRepo.ts`, `scripts/phase11/test-cmp-003-dsar-access-erasure-sla.ts` |
| `CTRL-14` | ممیزی مشاهده پرونده | ثبت اجباری `READ_PATIENT_DOSSIER` با زنجیره هش برای هر مشاهده پرونده | `T-CMP-004` | `src/db/clinicRepo.ts`, `server.ts`, `scripts/phase11/test-cmp-004-read-audit-dossier.ts` |
| `CTRL-15` | وضعیت سامانه‌های بالادستی | وضعیت مودیان (عملیاتی) و سپاس/دیتاس (منتفی در فاز مطب سرپایی) | `T-CMP-005` | `docs/compliance/REGULATORY_INTEGRATIONS_STATUS.md` |
| `CTRL-16` | طبقه‌بندی نرم‌افزار پزشکی | ADR رسمی طبقه‌بندی غیرتجهیز پزشکی (Non-SaMD) | `T-CMP-006` | `docs/adr/ADR-0002-medical-device-classification.md` |
| `CTRL-17` | نظر حقوقی میزبانی و اسرار | مستند ماده ۶۴۸ مجازات اسلامی، اقامت داده و تکالیف رمزنگاری | `T-CMP-007` | `docs/compliance/LEGAL_HOSTING_MEDICAL_SECRECY.md` |
