# MD-FINAL-003 Financial Integrity & Installment Audit (`docs/engineering/MD_FINAL_003_FINANCE_AUDIT.md`)

**شناسه دستور:** `MD-FINAL-003` · **مبنای بررسی:** `4fb1bd3` روی `feat/v6-track-b-integration` (PR #4)
**منبع:** `MinaDental-Final-03-Finance-rsssko.zip` (سازگار با `90f2574`)
**رأی نهایی:** **`RED / HOLD / BLOCKED`** — `FIN-06` و `FIN-08` هنوز باز هستند.

## ۱. نتایج واقعی بازتولید روی همین مخزن (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)
- `node preview.test.mjs` (**۱۰۰٬۰۰۰ شبیه‌سازی مرجع اقساط**): **`PASS`** (`EXIT=0`)
  - پرداخت ۱ (`7M`): `[3M, 10M, 10M, 10M, 10M, 10M]` → مانده **`53M`**
  - پرداخت ۲ (`15M`): `[0, 0, 8M, 10M, 10M, 10M]` → مانده **`38M`**
  - پرداخت ۳ (`8M`): `[0, 0, 0, 10M, 10M, 10M]` → مانده **`30M`**
  - پرداخت مازاد `32M` → اعتبار `2M`؛ استرداد دریافت دوم → مانده `45M`
- `git apply --check finance.patch`: تعارض فقط در خط `7146` از `src/db/clinicRepo.ts` (به‌دلیل تکامل بعدی Z-report در این شاخه). **force-apply انجام نشد** و اصلاح‌های معتبر به‌صورت دستی و دقیق روی کد فعلی اعمال شدند.
- ۵ مجموعه رگرسیون (`m04-m05-finance-checks-100k`, `m06-m07-implants-lab-20k`, `outbox-guard`, `v4-trust-and-mutation`, `v4-m05-m08-m13-m15`): **`29/29 PASS`**

## ۲. وضعیت نقص‌های `MD-F03-001` تا `MD-F03-008`
| شناسه | موضوع | وضعیت |
|---|---|---|
| `MD-F03-001` (**`FIN-06`**) | تخصیص خودکار رسید عمومی به برنامه اقساط در DB/UI | **`OPEN` (مانع انتشار)** — نیازمند تأیید سیاست تخصیص و جدول پایدار `installment_allocations` |
| `MD-F03-002` (**`FIN-08`**) | ناهماهنگی برچسب `currency=IRR` با مبالغ تومانی در گزارش Z | **`OPEN` (مانع انتشار)** — تبدیل دسته‌جمعی خودکار بدون تأیید حسابدار ممنوع |
| `MD-F03-003` (`FIN-09/10`) | جلوگیری از دوبار شمردن ردیف `installment` همراه رسید در دفتر کل | **`FIXED` در `ledgerDeltaPairs`** (`clinicRepo.ts:2313`) — یکپارچه‌سازی تک‌تراکنش فرم UI هنوز باز |
| `MD-F03-004` (`FIN-15..17`) | محاسبه `subType='refund'` به‌عنوان خروج وجه / برگشت AR به‌جای دریافتی | **`FIXED` در `ledgerDeltaPairs`** (`clinicRepo.ts:2321`) |
| `MD-F03-005` (`FIN-20`) | جلوگیری از تغییر مالک `patientId` روی سند مالی موجود | **`FIXED`** (`CONFLICT_FINANCIAL_OWNER` در `clinicRepo.ts:2254`) |
| `MD-F03-006` (`FIN-22/23`) | جلوگیری از تکرار سهم پزشک برای پزشکان هم‌نام فاقد `doctorId` | **`FIXED`** (`nameCount.get(dn) === 1` در `financeEngine.ts:762-774`) |
| `MD-F03-007` (`FIN-25/26`) | جلوگیری از ثبت `credit_usage` به‌عنوان دریافت وجه جدید | **`FIXED` در `ledgerDeltaPairs`** (`clinicRepo.ts:2314`) |
| `MD-F03-008` | هشدارهای `OCC_BYPASS_WARNING` و نبود version اجباری در همه درخواست‌ها | **`OPEN`** |

## ۳. موانع باز برای پذیرش مالی تولید
1. **`FIN-06` (`MD-F03-001`)** و **`FIN-08` (`MD-F03-002`)** (با تأیید رسمی حسابدار مستقل)
2. **`MD-F03-008`** (`OCC_BYPASS_WARNING`)
3. **`BUG-P1-007`** (`integer → bigint` در `src/db/schema.ts`)
4. **`V10-SEC-ROTATE`**, **`BUG-P1-004`**, **`V10-DR-OFFSITE`**, **`V11`**, **`V12 (987 NOT_RUN)`**, و **`HUMAN_ACCEPTANCE`**
