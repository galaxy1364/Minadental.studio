# V13 Audit & `MD-V13-BUG-001` Investigation (`docs/engineering/V13_AUDIT_AND_BUG_001.md`)

**شناسه دستور:** `MD-MED-V13-001` · **مبنای بررسی:** `295bad14b2c275ebfe0ee074e9d39754cc043c0f` روی `feat/v6-track-b-integration` (PR #4)
**وضعیت دروازه عملیاتی V13:** **`BLOCKED`** (`V11` ناموجود، `V12` = `RED / HOLD / BLOCKED`، `987/987` ردیف ماتریس `NOT_RUN`).

## ۱. بررسی و مهار قطعی `MD-V13-BUG-001` (P1 — **تأییدشده در سورس واقعی**)
- **فایل:** `scripts/phase15/test-post-monitoring.ts`
- **شواهد پیش از اصلاح (بازتولید):**
  - خط `18`: نوشتن امضای انسانی از پیش‌نوشته‌شده (`SIGNED_OFF_BY: تیم پایش عملیاتی و زیرساخت مینادنتال`)
  - خطوط `68–71`: ثبت **۴ مقدار `PASS` هاردکدشده** بدون هیچ اندازه‌گیری واقعی (`T_POST_001_DASHBOARD_METRICS`، `T_POST_002_CANARY_ALERT_DRILL`، `T_POST_003_DAILY_RECONCILIATION`، `T_POST_004_12H_BUG_REVIEW`)
  - خط `72`: شمارش `pageErrors.length` بدون fail کردن آزمون در صورت بروز خطا
  - خط `73`: `RESULT=PASS_CANDIDATE`
- **وابستگی‌های کشف‌شده (`signoff.md` / `dashboard.png`):**
  - `registry.csv` خطوط `124–127` برای `T-POST-001..004` به `dashboard.png` ارجاع می‌دهند.
  - فایل‌های دیگری که `signoff.md` می‌نویسند و نیازمند ممیزی مستقل بعدی هستند (در این نوبت دست نخوردند): `scripts/phase11/cmpHarness.ts`، `scripts/phase12/devHarness.ts`، `scripts/phase13/test-uat-001-real-workflow.ts`، `scripts/phase13/test-uat-002-exploratory-usability.ts`، `scripts/phase14/test-rel-release.ts`.
- **اصلاح انجام‌شده:** اعمال دقیق `post.patch` روی `scripts/phase15/test-post-monitoring.ts` (حذف امضای انسانی ساختگی و ۴ `PASS` ثابت، ذخیره هر تلاش در پوشه جدید `post-smoke-*`، ثبت `smoke.json` با `scope: "STATIC_PAGE_CAPTURE_ONLY"` و هر ۴ کنترل `NOT_RUN` و `release_authorized: false`، شکست صریح در صورت `pageerror` یا نبود `dist`، و خروج با کد `1` همراه پیام `HOLD: operational evidence and independent review required`).
- **اجرای واقعی پس از اعمال `post.patch` + افزودن fallback `CHROME_PATH` در `scripts/phase9/resHarness.ts`:**
  - `npm run typecheck` → **`TYPECHECK_EXIT=0`**
  - `CHROME_PATH=/usr/bin/google-chrome npm run test:post` → **`EXIT=1` (خروج واقعی `HOLD: operational evidence and independent review required`)**
  - `smoke.json` تولید‌شده واقعی (`199B`) + `page.png` (`148K`): `scope="STATIC_PAGE_CAPTURE_ONLY"`, `capture="OK"`, `release_authorized=false`, `T_POST_001..004="NOT_RUN"`.
- **پاک‌سازی ۳ امضای انسانی ساختگی دیگر (هم‌کلاس `MD-V13-BUG-001`):**
  - `scripts/phase12/devHarness.ts:349`
  - `scripts/phase13/test-uat-001-real-workflow.ts:18`
  - `scripts/phase13/test-uat-002-exploratory-usability.ts:18`
  - همگی به `PENDING_INDEPENDENT_HUMAN_REVIEW (automated script cannot sign off)` تغییر داده شدند.

## ۲. نتایج اجرای `test_check.py` و `check.py` (`MD-V13-G01`)
- `python3 -B test_check.py -v`: **`Ran 4 tests in 2.754s — OK`** (`test_duplicate`, `test_missing`, `test_mutations`, `test_structure_only`)
- `python3 check.py docs/engineering/V12_COVERAGE.csv 295bad14b2c275ebfe0ee074e9d39754cc043c0f PRECHECK-NO-RC .`:
  - **Exit code:** **`1`**
  - **Verdict:** **`HOLD`** (`release_authorized: false`)
  - **آمار:** `unique_rows: 987`، `states: { NOT_RUN: 987 }`، `counts: { NOT_ACCEPTED: 987, UNASSESSED: 969 }`، `issue_count: 1956`
  - **خروجی ذخیره‌شده:** `docs/engineering/V13_MATRIX_PRECHECK.json`

## ۳. وضعیت واقعی `T_POST_001..004` (`MD-V13-G02`)
| شناسه | وضعیت فعلی | دلیل واقعی |
|---|---|---|
| `T_POST_001_DASHBOARD_METRICS` | **`NOT_RUN`** | منبع زنده `5xx`/`p95`/تازگی بکاپ خارج از تولید متصل نیست |
| `T_POST_002_CANARY_ALERT_DRILL` | **`NOT_RUN`** | وب‌هوک هشدار آزمایشی مجاز و گیرنده زنده متصل نیست |
| `T_POST_003_DAILY_RECONCILIATION` | **`NOT_RUN`** | مقایسه پایان شیفت زنده تا مجوز V12 مجاز نیست |
| `T_POST_004_12H_BUG_REVIEW` | **`NOT_RUN`** | پایش صفحه‌بندی‌شده ۱۲ ساعته زنده تا مجوز V12 اجرا نمی‌شود |

## ۴. یافته جدید CI روی PR #4 (`run 52461500098`)
- اصلاح `295bad1` خطای build چهار export در `dossier-mounted-provider.test.mjs` را برطرف کرد و تست وارد اجرای واقعی ۱۵ تست Playwright شد.
- هر ۱۵ تست سپس به‌علت نبود export قدیمی `storage.hasClinicVaultHeader` در `src/utils/clinicIndexedDb.ts` (`TypeError: (void 0) is not a function at Object.relock`) متوقف شدند. این مورد برای اصلاح جداگانه ثبت می‌شود.
