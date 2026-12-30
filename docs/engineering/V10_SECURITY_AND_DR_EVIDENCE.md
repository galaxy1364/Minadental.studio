# V10 Security & Disaster Recovery Evidence (`docs/engineering/V10_SECURITY_AND_DR_EVIDENCE.md`)

**تاریخ اجرا:** `2026-12-29` (`UTC`) / `1405-10-08` (`Asia/Tehran`) · **کامیت پایه:** `c884be5` روی `feat/v6-track-b-integration` (PR #4)

## ۱. اسکن اسرار (`MD-V10-016`)
- **نتیجه:** **`0` راز واقعی در مخزن** (`src/`, `server.ts`, `scripts/`, `docs/`, `migrations/`, `supabase/`).
- تنها ۳ انطباق شامل ۲ regex مصنوعی داخل فایل‌های تست و رشته عمومی `pooler.supabase.com` در `src/db/index.ts` بودند.
- **مانع باز `V10-SEC-ROTATE`:** رمز دیتابیس Supabase که در چت ارسال شده بود باید پس از پایان تست‌ها در داشبورد Supabase (`Reset database password`) تعویض شود.

## ۲. ممیزی و اصلاح آسیب‌پذیری وابستگی‌های تولید (`MD-V10-046` / `npm audit --omit=dev`)
| شدت | قبل از ارتقا | بعد از ارتقای ایمن (`express@4.22.3`, `vite@8.4.6`, `firebase@13.5.1`) |
|---|---:|---:|
| `critical` | `1` | **`0`** |
| `high` | `7` | **`0`** |
| `moderate` | `9` | **`8`** |
| `low` / `info` | `0` | `0` |
| **مجموع** | **`17`** | **`8`** |

- **وضعیت:** **`PARTIALLY_CLOSED` (`V10-DEP-001`)** — تمام آسیب‌پذیری‌های `critical` و `high` رفع شدند. ۸ مورد `moderate` باقی‌مانده فقط مربوط به زنجیره ساخت (`drizzle-kit`, `vite-plugin-pwa`) هستند و اصلاح پیشنهادی npm نیازمند downgrade تخریبی (`0.18.1` / `1.1.0`) است که رد شد.
- **تست‌های رگرسیون پس از ارتقا:**
  - `npx tsx scripts/v10-security-invariants.test.ts` → **`6 passed, 0 failed`**
  - `npx tsc --noEmit` + `npx vite build` (`vite v8.4.6`, PWA `121 entries`, `7936.23 KiB`) → **`PASS` (`2.25s`)**
  - `run-domain-audit-tests.ts` (PG16 ایزوله `minadental_audit`) → **`76 passed, 0 failed`** (شامل ۵۰۰ تست fuzz)
- **SBOM واقعی:** `docs/engineering/V10_SBOM.json` (`CycloneDX 1.5`، `45` وابستگی مستقیم واقعی)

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
