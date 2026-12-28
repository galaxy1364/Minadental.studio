# فرهنگ‌نامه داده و وضعیت دیتابیس زنده (`DATA_DICTIONARY.md`)

مرجع کد: `src/db/schema.ts` (۶۷۷ خط) و `migrations/0001..0005`.

## ۱. آمار زنده فعلی (`cloud_sql_development_database` — PostgreSQL 18.7)
| جدول | تعداد ردیف زنده | RLS فعال؟ | توضیح |
|---|---:|:---:|---|
| `patients` | `3` | `false` | پرونده بیماران (ایندکس trigram و partial unique کد ملی در schema) |
| `appointments` | `3` | `false` | نوبت‌ها (`estimated_cost` از نوع `integer`) |
| `treatments` | `3` | `false` | درمان‌ها (`base_price`, `discount`, `final_price`, `paid_amount`, `lab_cost` از نوع `integer`) |
| `financial_items` | `4` | `false` | جمع کل زنده `18,000,000` تومان (`amount` از نوع `integer`) |
| `lab_orders` | `2` | `false` | سفارش‌های لابراتوار (`cost` از نوع `integer`) |
| `implant_cases` | `1` | `false` | پرونده‌های ایمپلنت |
| `reminders` | `0` | `false` | یادآورهای اختصاصی |
| `clinic_backups` | `4` | `false` | ۱ پشتیبان خودکار + ۳ دستی/روزانه (آخرین: `1405-10-07`) |
| `audit_hash_chain` | `258` | `false` | زنجیره هش `SHA-256` کاملاً سالم (`valid: true`) |
| `audit_logs` | `259` | `false` | لاگ ممیزی |
| `staff_members` | `3` | `false` | پرسنل فعال |
| `inventory_items` | `6` | `false` | اقلام انبار (از خروجی snapshot) |
| `clinic_messages` | `2` | `false` | پیام‌ها (از خروجی snapshot) |
| `idempotency_keys` | `0` | `false` | کلیدهای یکتاسازی ماندگار |
| `ledger_entries` | `0` | `false` | دفتر کل دوبل (`bigint` ریال) — **خالی در حالی که ۴ سند مالی وجود دارد** |
| `patient_attachments` | `0` | `false` | تصاویر/گرافی‌ها |
| `patient_consents` | `0` | `false` | رضایت‌نامه‌های دیجیتال |
| `patient_intakes` | `0` | `false` | لینک‌های پذیرش دیجیتال |
| `tax_invoices` | `0` | `false` | صورتحساب‌های مودیان (`bigint` ریال) |
| `sms_opt_outs` | `0` | `false` | ثبت لغو ۱۱ / عضویت مجدد ۱۲ |
| `dsar_requests` | `0` | `false` | درخواست‌های دسترسی/حذف بیمار |
| `storage_objects` | `0` | `false` | متادیتای فایل‌ها |
| `rate_limits` | `0` | `false` | محدودکننده نرخ پایدار |
| `clinics` / `users` | بررسی نشده در شمارش بالا | `false` | تنظیمات کلینیک و کاربران |

## ۲. شکاف‌های ساختاری اثبات‌شده (Schema vs Live DB)
1. **عدم اعمال RLS:** `rowsecurity = false` روی هر ۲۵ جدول زنده در برابر `migrations/0004_rls_roles_and_policies.up.sql`.
2. **صفر کلید خارجی (`FK = 0`):** هیچ `REFERENCES` در `migrations/*.up.sql` و دیتابیس زنده وجود ندارد. (بررسی زنده یتیم‌ها: `0` یتیم در هر ۵ جدول کلیدی.)
3. **صفر `EXCLUDE` و `TRIGGER` فعال روی دیتابیس زنده:** `LIVE_EXCLUDE_CONSTRAINTS = []` و `LIVE_TRIGGERS = []` — یعنی قوانین ضدهم‌پوشانی `0002` و تغییرناپذیری `0003` روی دیتابیس زنده توسعه فعلاً تنها در لایه اپلیکیشن (`clinicRepo.ts`) اعمال می‌شوند.
4. **ناهماهنگی `integer` در برابر `bigint`:**
   - ستون‌های پولی `appointments.estimated_cost`، `treatments.*`، `lab_orders.cost`، `financial_items.amount` و `patient_consents.estimated_cost` از نوع `integer` (سقف `2,147,483,647`) هستند.
   - ستون‌های `ledger_entries.*_rial` و `tax_invoices.*_rial` از نوع `bigint` هستند.
