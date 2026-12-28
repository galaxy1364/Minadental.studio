# گزارش یکپارچگی داده (`DATA_INTEGRITY.md`)

- **زنجیره هش `SHA-256` (`audit_hash_chain`):** `valid: true`, `checkedCount: 258`, `latestSeq: 258`.
- **بررسی رکوردهای یتیم زنده (`ORPHAN_CHECK`):**
  - `appointments` → `patients`: `0`
  - `treatments` → `patients`: `0`
  - `financial_items` → `patients`: `0`
  - `lab_orders` → `patients`: `0`
  - `implant_cases` → `patients`: `0`
- **تطابق مالی زنده در برابر Snapshot:** `snapFinSum = 18,000,000` تومان، `dbFinSum = 18,000,000` تومان، **`diff = 0`**.
- **نقص‌های یکپارچگی باز:**
  - `ledger_entries` زنده `0` ردیف دارد در برابر ۴ سند در `financial_items` (`BUG-P1-009`).
  - `FK = 0` در دیتابیس زنده (`BUG-P1-010`).
  - `EXCLUDE` constraints و `CHECK` constraints (`0002`) و Triggerهای تغییرناپذیری (`0003`) روی DB زنده فعال نیستند (`BUG-P0-001`).
  - ستون‌های پولی هسته `integer` هستند (`BUG-P1-007`).
