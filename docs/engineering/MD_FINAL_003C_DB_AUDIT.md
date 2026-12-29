# MD-FINAL-003C-DB Forensic Storage, Isolation & Integrated Audit (`docs/engineering/MD_FINAL_003C_DB_AUDIT.md`)

**شناسه دستور:** `MD-FINAL-003C-DB` · **شاخه:** `feat/v6-track-b-integration` (PR #4) · **پایه:** `d522f8d`
**منبع:** `MinaDental-003C-w4mwb7.zip`
**وضعیت نهایی:** **`HOLD / BLOCKED`** — انتشار و ورود داده واقعی بیمار ممنوع است (`real_patient_data_allowed=NO`).

## ۱. کشف ریشه‌ای دقیق حذف Vault و جداسازی کش (`git log --all -S`)
- **`8f06f6e`** (`MD-CHG-TRACE-040 preserve RACE RED evidence and G01 isolated candidate`, ۱۱ دسامبر ۲۰۲۶):
  شامل پیاده‌سازی واقعی `activateClinicCacheScope`، `unlockClinicVault`، `hasClinicVaultHeader`، `encrypted_outbox_v1` و `ClinicProvider` با `actorUid` / `authorizedStaff` / `cacheScope`.
- **`ffb1137`** (`chore: update release workflow and audit evidence files`, ۱۳ دسامبر ۲۰۲۶):
  `src/utils/clinicIndexedDb.ts` (`1,164` خط حذف) و `src/context/ClinicContext.tsx` (`1,303` خط بازنویسی) را جایگزین و **همه توابع Vault و scope را به‌طور ناخواسته حذف کرد**، در حالی که `scripts/dossier-mounted-provider.test.mjs` باقی ماند.
- **اجرای واقعی `node check.mjs` روی `d522f8d` (`EXIT=1`):**
  - `PASS fixture actor, initial callback, unsubscribe callable, no staff, no Firestore`
  - `BLOCKED missing name in clinicIndexedDb.ts activateClinicCacheScope`
  - `BLOCKED missing name in clinicIndexedDb.ts unlockClinicVault`
  - `BLOCKED missing name in clinicIndexedDb.ts hasClinicVaultHeader`
  - `REVIEW missing name in ClinicContext.tsx actorUid`
  - `REVIEW missing name in ClinicContext.tsx authorizedStaff`
  - `REVIEW missing name in ClinicContext.tsx cacheScope`
- **تصمیم معماری:** ساخت تابع توخالی (`stub`) یا بازنویسی کورکورانه `ClinicContext.tsx` (۸٬۹۷۳ خط فعلی) با نسخه قدیمی `8f06f6e` (۶٬۸۷۹ خط) **عمداً انجام نشد**؛ بازگرداندن امن Vault به یک Refactor مستقل و بازآزمایی کامل Chromium + WebKit نیاز دارد.

## ۲. بررسی سازگاری ۴ اصلاحیه روی `d522f8d` (بدون force-apply)
| اصلاحیه | نتیجه `git apply --check` | دلیل واقعی |
|---|---|---|
| `minadental.patch` | `CONFLICT_OR_ALREADY_APPLIED` | `test-post-monitoring.ts` قبلاً با `post.patch` (`2e86a08`) و هم‌نامی `Appointments` (`4a8c0d8`) مهار شده‌اند |
| `restore.patch` | `CONFLICT_OR_ALREADY_APPLIED` | `MD-F02-001..004` قبلاً در `src/db/clinicRepo.ts` (`4fb1bd3`) اعمال شده‌اند |
| `003B.patch` | `CONFLICT_OR_ALREADY_APPLIED` | `src/domain/planBalance.ts`، `reportRial()`، `CONFLICT_FINANCIAL_OWNER` و `financeEngine` (`419bd64`, `4e16fb9`) قبلاً اعمال شده‌اند |
| `003C.patch` | `CONFLICT_OR_ALREADY_APPLIED` | ۴ export هویت در `dossier-mounted-provider.test.mjs` قبلاً در `295bad1` اضافه شده‌اند |

## ۳. وضعیت یکپارچه آزمون‌ها (بدون جعل حتی یک `PASS`)
- **`MD-FINAL-001` (هویت و هم‌نامی):** **`3/3 PASS`**
- **`MD-FINAL-002` (PG16 بازیابی، تراز، sequence، orphan):** **`5/5 PASS`** (`LEDGER_SEQ=public.ledger_entries_id_seq`, `UNBALANCED=0`, `ORPHANS=0`)
- **`MD-FINAL-003` (مالک، استرداد، credit_usage، سهم پزشک هم‌نام):** **`3/3 PASS`**
- **`MD-FINAL-003B` (`planBalance` و `reportRial`):** **`8/8 PASS`**
- **`D01` (رنگ‌بندی و کنتراست ۱۵ تم):** **`15/15 >= 4.5:1 WCAG 2.2 AA`**
- **`V10` امنیت:** **`6/6 PASS`**
- **PR #4 CI `mounted (chromium / webkit)`:** **`FAIL / BLOCKED`** به‌علت حذف `activateClinicCacheScope` / `unlockClinicVault` / `hasClinicVaultHeader` در `ffb1137`
- **`iOS 27` واقعی / Android / Windows / `soak test` / `HUMAN_ACCEPTANCE`:** **`NOT_RUN`**

## ۴. اصلاح واقعی `DB03`، `DB04`، `DB06` و `DB10` در `src/utils/clinicIndexedDb.ts`
- **`DB03` (جداسازی کاربران هنگام تعویض حساب):** افزودن `setOutboxActiveOwnerUid()` / `getOutboxActiveOwnerUid()` و فیلتر `idbReadOutbox()` بر اساس مالک فعال (`null` ⇒ آرایه خالی؛ `string` ⇒ فقط ردیف‌های همان مالک؛ بدون حذف ردیف‌های کاربر قبلی).
- **`DB04` (جلوگیری از نوشتن متعارض/قدیمی بین کاربران):** رد `idbEnqueueOutbox()` و `changeQueuedVersion()` وقتی `item.ownerUid` با کاربر فعال مغایر است.
- **`DB06` (محافظت اتمیک در برابر ACK قدیمی):** ارتقای `idbRemoveOutboxItem(target: string | OutboxMutation)` تا در صورت ارسال snapshot به `changeQueuedVersion()` اتمیک (بررسی `row.iv === item.queueVersion` و `ownerUid`) تفویض شود و هرگز ویرایش جدیدتر را پاک نکند.
- **`DB10` (قرنطینه امن رکوردهای بی‌مالک):** افزودن `idbReadQuarantinedOutbox()` با `readAllDecryptedOutbox()` داخلی تا رکوردهای قدیمی بی‌مالک از صف عادی کاربر مخفی و همچنان قابل بازیابی بمانند.
- **آزمون واقعی Chrome 158 (`scripts/md-final-003c-db-idb.mjs`):** **`10/10 PASS`** (WebCrypto AES-GCM + IndexedDB واقعی، بدون mock).
- **`scripts/outbox-guard.test.ts`:** **`7/7 PASS`** · **`npm run typecheck`:** **`EXIT=0`**.
- *(محدودیت صادقانه: بازیابی کامل Vault رمزنگاری‌شده `8f06f6e` در `ClinicContext.tsx` و اجرای رسمی WebKit در PR #4 همچنان باز است.)*
