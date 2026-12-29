# V12 Release Gate (`docs/engineering/V12_RELEASE_GATE.md`)

**تصمیم نهایی دروازه V12:** **`RED / HOLD / BLOCKED`**
**آیا این نسخه برای ورود اطلاعات واقعی بیمار مجاز است؟** **خیر (`NO`).**

## دلیل قطعی عدم مجوز
1. **`V11` وجود ندارد و احراز نشده است** (`V11_RELEASE_GATE.md` در هیچ شاخه‌ای موجود نیست).
2. **`V10` و `V6–V9` هنوز `BLOCKED` هستند:**
   - `V10-SEC-ROTATE` (P0): رمز دیتابیس Supabase هنوز باید در داشبورد تعویض شود.
   - `BUG-P1-004` (P1): `STAFF_SESSION_SECRET` در محیط میزبان تولید تنظیم نشده است.
   - `BUG-P1-007` (P1): مهاجرت دو‌مرحله‌ای `integer → bigint` در `src/db/schema.ts` اجرا نشده است.
   - `V10-DR-OFFSITE` (P1): بکاپ آفلاین رمزنگاری‌شده و `PITR` ابری (`NOT_RUN`).
   - `V10-PEN-001` / `V10-MOB-001` / `HUMAN_ACCEPTANCE`: تست نفوذ مستقل، دستگاه‌های فیزیکی (iPhone/Android/Windows) و سه پذیرش مستقل فنی، کاربردپذیری و عملیاتی (`NOT_RUN`).
3. **ماتریس پوشش V12 (`docs/engineering/V12_COVERAGE.csv`):** هر **`987` ردیف** در وضعیت صادقانه **`NOT_RUN`** قرار دارند (`18` تک‌ماژول `DIRECT` + `969` ترکیب `UNASSESSED`).

## وضعیت گیت‌های `MD-V12-G00` تا `G09`
| گیت | وضعیت | یادداشت |
|---|---|---|
| `MD-V12-G00` | **`BLOCKED`** | ممیزی خواندنی انجام شد؛ `V11` ناموجود و `V6–V10` باز |
| `MD-V12-G01..G09` | **`NOT_RUN`** *(مسدود توسط `G00`)* | مطابق قانون V12، بدون احراز گیت قبلی آغاز نمی‌شوند |

## گام دقیق بعدی (`Next Executable Action`)
1. بررسی نتیجه اجرای دوباره CI روی PR #4 (`mounted (chromium)` و `mounted (webkit)`) پس از اصلاح `scripts/dossier-mounted-provider.test.mjs`.
2. تعویض رمز Supabase توسط مالک (`V10-SEC-ROTATE`) و تنظیم `STAFF_SESSION_SECRET` (`BUG-P1-004`).
3. تصمیم مالک درباره صدور/تعریف `V11` یا ثبت معافیت رسمی جهت ادامه ترتیب گیت‌ها، و سپس مهاجرت کنترل‌شده `BUG-P1-007` (`integer → bigint`).
