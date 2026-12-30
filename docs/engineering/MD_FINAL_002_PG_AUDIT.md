# MD-FINAL-002 PostgreSQL Integrity & Disaster Recovery Audit (`docs/engineering/MD_FINAL_002_PG_AUDIT.md`)

**شناسه دستور:** `MD-FINAL-002` · **مبنای بررسی:** `bbed955` روی `feat/v6-track-b-integration` (PR #4)

## ۱. وضعیت فایل پیوست (`MinaDental-Final-02-PostgreSQL.zip`)
- فایل پیوست‌شده واقعی در این نوبت `MinaDental-V13-Kit-4hy6k0.zip` با `SHA-256` کاملاً یکسان با بسته V13 قبلی (`584ccf462ffe4f52b738208f095233e872bede74d115154655eeb84ffdee3f18`) بود.
- **`MinaDental-Final-02-PostgreSQL.zip`** (`restore.patch`, `fk-lab.sql` و ۲۲ سناریوی مرجع) دریافت نشد؛ بنابراین هیچ نتیجه ساختگی `9/13`، `19/3` یا `22/0` گزارش نمی‌شود.

## ۲. وضعیت واقعی نقص‌های ۵گانه روی سورس فعلی و PG16 ایزوله
| شناسه | وضعیت | مدرک واقعی |
|---|---|---|
| `MD-F02-001` | **`PASS` (مهارشده در کد)** | `src/db/clinicRepo.ts:3980-4039`: قفل `SHARE ROW EXCLUSIVE` و `setval(seq, highest, true)` غیرکاهشی روی `ledger_entries_id_seq` |
| `MD-F02-002` | **`PASS` (مهارشده در کد)** | `src/db/clinicRepo.ts:4014-4024`: مقایسه فیلدبه‌فیلد و پرتاب `RESTORE_LEDGER_CONFLICT` بدون نادیده گرفتن بی‌صدا |
| `MD-F02-003` | **`PASS` (مهارشده در کد)** | `src/db/clinicRepo.ts:3985-4028`: پرتاب `INVALID_RESTORE_LEDGER_ROW` و `UNBALANCED_RESTORE_LEDGER` با `bigint` |
| `MD-F02-004` | **`FIXED` (اصلاح‌شده در این نوبت)** | قبلاً `le.patientId` در بازگردانی دفتر کل اعتبارسنجی نمی‌شد؛ اکنون `validRestorePatientIds` (شامل بیماران فعال و بایگانی‌شده کلینیک) بررسی و خطای `INVALID_RESTORE_LEDGER_PATIENT_OWNERSHIP` پرتاب می‌شود. |
| `BUG-P1-010` | **`PARTIAL` (Supabase=`31 FK`, PG16=`1 FK`)** | `minadental_audit` محلی فقط `1 FK` دارد (`financial_installment_settlements → financial_operation_receipts`) ولی **Supabase PG17 (`kpyvkewtbevtxxhbjofz`)** با `bootstrap_all_migrations.sql` دارای **`31` FK، `27/27` RLS و `21` تریگر** است. |

## ۳. خروجی واقعی ممیزی PG16 محلی (`minadental_audit`)
- `TABLES_TOTAL`: **`27`** · `RLS_ENABLED`: **`23`** · `FK_CONSTRAINTS`: **`1`** · `TRIGGERS`: **`9`**
- `LEDGER_ID_SEQ`: **`public.ledger_entries_id_seq`**
- `LEDGER_UNBALANCED_TX`: **`0`**
- `ORPHAN_TREATMENTS` / `ORPHAN_APPOINTMENTS` / `ORPHAN_FINANCIALS` / `ORPHAN_IMPLANTS` / `ORPHAN_LAB_ORDERS` / `ORPHAN_LEDGER`: همگی **`0`**

## ۴. موارد `NOT_RUN` / `BLOCKED`
- اجرای ۲۲ سناریوی `MinaDental-Final-02-PostgreSQL.zip` (`NOT_RECEIVED`)
- آزمایش مقیاس بزرگ `10k/100k/250k` روی PostgreSQL زنده (`NOT_RUN`)
- بکاپ آفلاین رمزنگاری‌شده ابری و `PITR` (`V10-DR-OFFSITE`: `NOT_RUN`)
- `V10-SEC-ROTATE`، `BUG-P1-004`، `BUG-P1-007` (`integer → bigint`)، `V11`، `V12 (987 NOT_RUN)` و `HUMAN_ACCEPTANCE` (`BLOCKED`)
