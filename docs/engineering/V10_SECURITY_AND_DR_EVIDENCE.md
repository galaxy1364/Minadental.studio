# V10 Security & Disaster Recovery Evidence (`docs/engineering/V10_SECURITY_AND_DR_EVIDENCE.md`)

**تاریخ اجرا:** `2026-12-29` (`UTC`) / `1405-10-08` (`Asia/Tehran`) · **کامیت پایه:** `c884be5` روی `feat/v6-track-b-integration` (PR #4)

## ۱. اسکن اسرار (`MD-V10-016`)
- **نتیجه:** **`0` راز واقعی در مخزن** (`src/`, `server.ts`, `scripts/`, `docs/`, `migrations/`, `supabase/`).
- تنها ۳ انطباق شامل ۲ regex مصنوعی داخل فایل‌های تست و رشته عمومی `pooler.supabase.com` در `src/db/index.ts` بودند.
- **مانع باز `V10-SEC-ROTATE`:** رمز دیتابیس Supabase که در چت ارسال شده بود باید پس از پایان تست‌ها در داشبورد Supabase (`Reset database password`) تعویض شود.

## ۲. ممیزی آسیب‌پذیری وابستگی‌های تولید (`MD-V10-046` / `npm audit --omit=dev`)
| شدت | تعداد |
|---|---:|
| `critical` | **`1`** |
| `high` | **`7`** |
| `moderate` | **`9`** |
| `low` / `info` | `0` |
| **مجموع** | **`17`** |

- **وضعیت:** **`OPEN` (`V10-DEP-001`)** — پیش از تولید نهایی باید با ارتقای کنترل‌شده و اجرای کامل رگرسیون بررسی و بسته شود.

## ۳. مانور واقعی بکاپ و بازیابی ایزوله (`MD-V10-038` / `MD-V10-040`)
- **مقصد ایزوله:** `minadental-pg-audit` (`postgres:16-alpine`), پایگاه `minadental_audit` ← `md_v10_restore_drill` (با `ON_ERROR_STOP=1` و حذف پس از تطبیق).
- **حجم بکاپ (`pg_dump --no-owner --no-acl`):** **`123,974` بایت**
- **زمان واقعی بازیابی اندازه‌گیری‌شده (`RTO`):** **`3,125 ms` (`3.13s`)**
- **تطبیق کامل قبل و بعد (`patients | staff_members | audit_hash_chain | rls_enabled_tables`):**
  - قبل: **`1|3|71|23`**
  - بعد: **`1|3|71|23`**
- **نتیجه:** **`PASS` (`RESTORE_DRILL=PASS`)**
- *(محدودیت: مانور PITR چند-ساعته و بکاپ آفلاین رمزنگاری‌شده روی فضای ابری خارجی `NOT_RUN` است و نباید `PASS` اعلام شود.)*

## ۴. دروازه‌های هنوز باز (`MD-V10-059` / `MD-V10-060`)
- `V10-DEP-001` (`1 critical / 7 high / 9 moderate` در `npm audit --omit=dev`)
- `V10-SEC-ROTATE` (تعویض رمز دیتابیس Supabase)
- `BUG-P1-004` (`STAFF_SESSION_SECRET` در سرور میزبان)
- `BUG-P1-007` (مهاجرت کنترل‌شده `integer -> bigint` در `schema.ts`)
- تست نفوذ مستقل، `SBOM`، `soak test` ۲۴/۷۲/۱۶۸ ساعته، دستگاه‌های فیزیکی و تأیید مستقل انسانی (`NOT_RUN` / `BLOCKED`).
