# V9 Financial Invariants & `BUG-P1-007` Audit (`docs/engineering/V9_FINANCIAL_INVARIANTS.md`)

## ۱. جدول حساب‌های مرجع (`MD-V9-003`)
| کد حساب | عنوان | نوع |
|---|---|---|
| `1010_CASH` | صندوق نقدی | دارایی |
| `1020_BANK_POS` | بانک / کارت‌خوان | دارایی |
| `1050_CHECK_PENDING` | چک‌های دریافتنی در جریان | دارایی (غیرنقدی تا وصول) |
| `1200_AR_PATIENT` | حساب‌های دریافتنی بیمار | دارایی |
| `2100_PATIENT_CREDIT` | بستانکاری / پیش‌پرداخت بیمار | بدهی |
| `4010_REVENUE` | درآمد خدمات درمانی | درآمد |
| `4090_DISCOUNT` | تخفیفات درمانی | کاهنده درآمد |
| `5010_REFUND` | استرداد وجه | برگشت از درآمد / بدهی |

- واحد پایه داخلی: **تومان صحیح**؛ دفتر کل و مودیان: **ریال صحیح** (`1 Toman = 10 Rials`).

## ۲. ممیزی واقعی `BUG-P1-007` در `src/db/schema.ts`
- ستون‌های پولی هسته که هنوز `integer` (سقف `2,147,483,647` تومان) هستند:
  - `src/db/schema.ts:117` — `appointments.estimated_cost`
  - `src/db/schema.ts:147-151` — `treatments.base_price`, `discount`, `final_price`, `paid_amount`, `lab_cost`
  - `src/db/schema.ts:244` — `financial_items.amount`
  - `src/db/schema.ts:423` — `estimated_cost`
- ستون‌های از قبل `bigint`:
  - `src/db/schema.ts:561-562` — `ledger_entries.debit_rial`, `credit_rial`
  - `src/db/schema.ts:611-616` — `tax_invoices.*_rial`
- **توصیه مهاجرت ایمن:** ارتقای ستون‌های `integer` هسته به `bigint` فقط در قالب یک مایگریشن افزایشی کنترل‌شده همراه با بکاپ و تأیید حسابدار/مالک انجام شود.

## ۳. وضعیت `INV-001` تا `INV-015`
- `INV-001` (توازن بدهکار/بستانکار)، `INV-002` (مالک معتبر)، `INV-003` (شناسه تراکنش)، `INV-004..005` (تخصیص و مانده `60M/6×10M`)، `INV-006` (idempotency)، `INV-007` (سقف استرداد)، `INV-008` (برگشت append-only)، `INV-009` (تفکیک چک در جریان از نقد)، `INV-010` (حفظ بستانکاری اضافه‌پرداخت)، `INV-011` (جداسازی بیمار هم‌نام)، `INV-013` (دقت `BigInt` دقیق): **همگی در [`scripts/v9-financial-invariants.test.ts`](../../scripts/v9-financial-invariants.test.ts) با `100,000` سناریو آزمایش شده‌اند.**
- `INV-012` (ثبات قراردادهای تاریخی پزشکان)، `INV-014` (تطبیق همه گزارش‌ها با حسابدار مستقل) و `INV-015` (آزمون بازیابی کامل مالی): نیازمند تأیید حسابدار مستقل (`MD-V9-041`).
