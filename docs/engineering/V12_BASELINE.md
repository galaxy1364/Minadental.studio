# V12 Baseline & G00 Gate Audit (`docs/engineering/V12_BASELINE.md`)

**شناسه دستور:** `MD-MED-V12-001` · **فاز:** `MD-V12-G00` (ممیزی خواندنی و ثبت مانع اول)
**تاریخ:** `2026-12-29` (`UTC`) / `1405-10-08` (`Asia/Tehran`) · **TZ:** `Asia/Tehran` · **TEST_SEED:** `120001`

## ۱. مراجع واقعی مخزن (قبل از ثبت این کامیت)
- **Current Branch:** `feat/v6-track-b-integration` (PR #4 → `main`, **ادغام‌نشده**)
- **Commit SHA:** `b7a8a91050e039e6c0e132eb3c829c2ea0d1044d`
- **Tree SHA:** `13ee44392b77ae5af2932c01ee5aa5491cc3a83e`
- **origin/main:** `90f2574` (`chore(config): bump build version to 10700 and update engineering docs`)
- **origin/qa/clinical-integrity-2627885:** `9e6fdfa` (`V5: integrate current main, validate patient documents, test UI replay and generate quality dashboard`)

| مقایسه شاخه | اختلاف (`left / right`) |
|---|---|
| `HEAD` در برابر `origin/main` | **`84` جلو / `0` عقب** |
| `HEAD` در برابر `origin/qa/clinical-integrity-2627885` | **`16` جلو / `0` عقب** |
| `origin/main` در برابر `origin/qa/clinical-integrity-2627885` | **`3` جلو / `71` عقب** |

## ۲. وضعیت واقعی گیت‌های `V1–V11`
| نسخه | وضعیت | مدرک / دلیل واقعی |
|---|---|---|
| `V1–V5` | `AUTOMATED_PASS` *(با `HUMAN_ACCEPTANCE` باز)* | ۲۲/۲۲ مجموعه ترکیبی ۲۲۰k، `BUG-V5-004` سخت‌سازی و تأیید شده روی PG16 + Supabase PG17 + Chrome 158 (`MD_UI_DROP=1`: `3/3`) |
| `V6` | `BLOCKED` | `V6_RELEASE_BLOCKERS.md` / پذیرش مستقل انسانی و `mounted` CI باز |
| `V7` | `BLOCKED` | `7/7` ریسپانسیو Chrome 158 و `100k` مالی `PASS`، ولی دستگاه فیزیکی/حسابدار باز |
| `V8` | `BLOCKED` | `v8-clinical-integrity.test.ts` `5/5 PASS`، ولی تأیید دندانپزشک مستقل باز |
| `V9` | `BLOCKED` | `v9-financial-invariants.test.ts` `4/4 PASS` (`100k`)، ولی `BUG-P1-007` (`integer → bigint`) و تأیید حسابدار باز |
| `V10` | `BLOCKED` | `0C/0H/8M` در `npm audit --omit=dev`، `6/6` در `v10-security-invariants.test.ts`، `76/76` در `run-domain-audit-tests.ts`، مانور بازیابی محلی PG16 (`123,974B`, `RTO=3.13s`, `1|3|71|23`)؛ **موانع باز:** `V10-SEC-ROTATE`، `BUG-P1-004`، `BUG-P1-007`، `V10-DR-OFFSITE`، `V10-PEN-001`، `V10-MOB-001`، `HUMAN_ACCEPTANCE` |
| `V11` | **`NOT_FOUND / NOT_STARTED`** | `git log --all --grep='V11'` خالی؛ فایل `docs/engineering/V11_RELEASE_GATE.md` در هیچ شاخه‌ای وجود ندارد. |

## ۳. اولین گیت ناقص (`First Unresolved Gate`)
- **مسدودکننده ساختاری `MD-V12-G00`:** **`V11` احراز نشده است (`NOT_FOUND`)** و گیت‌های **`V6–V10`** نیز بدون تأیید مستقل انسانی و رفع موانع زیر هنوز `BLOCKED` هستند.
- **اصلاح فنی مجاز انجام‌شده در این نوبت:** علت ریشه‌ای شکست CI روی PR #4 (`mounted (chromium)` و `mounted (webkit)`, `run 52452408541`) شناسایی شد: نبود ۴ export جدید (`getCurrentFirebaseAuthUser`, `loadFirestoreRuntime`, `restoreStaffPasswordSession`, `subscribeFirebaseAuthState`) در `fixture-id:identity` داخل `scripts/dossier-mounted-provider.test.mjs`. اصلاح کمینه روی فایل تست انجام شد تا CI دوباره روی GitHub اجرا شود.

## ۴. یکپارچه‌سازی ماتریس ۹۸۷ ردیفی
- فایل `MinaDental-V12-Matrix-icma0u.csv` به‌صورت دست‌نخورده (بدون جعل حتی یک `PASS`) در `docs/engineering/V12_COVERAGE.csv` ثبت شد:
  - مجموع: **`987`** ردیف (`18` تک‌ماژول `DIRECT` + `153` جفت `UNASSESSED` + `816` سه‌تایی `UNASSESSED`)
  - وضعیت همه ردیف‌ها: **`987 NOT_RUN`** (`0` `PASS` جعلی)

## ۵. نتایج واقعی ۸ گیت Phase-0 با `TZ=Asia/Tehran TEST_SEED=120001`
همه **۸/۸ گیت `EXIT=0`**: `gate:tz-seed`, `gate:seed-pii` (`findings=0`), `gate:banned-patterns` (`0/68`), `gate:test-ratchet` (`current=93, min=42`), `gate:threshold-ratchet`, `gate:code-quality` (`0/195`), `gate:workflow-lock` (`v4.0.0`), `gate:ui-layout` (`0/102`).
