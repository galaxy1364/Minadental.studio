# MD-FINAL-003B Audit & Gate Hold (`docs/engineering/MD_FINAL_003B_AUDIT.md`)

**شناسه دستور:** `MD-FINAL-003B` · **مبنای بررسی:** `419bd64` روی `feat/v6-track-b-integration` (PR #4)
**منبع:** `MinaDental-Final-03B-gbn30p.zip`
**وضعیت نهایی:** **`HOLD`** — **عبور به `FINAL-004` تا تأیید مستقل ممنوع است (`real_patient_data_allowed=NO`).**

## ۱. پیاده‌سازی و شواهد واقعی اجراشده (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)
- [src/domain/planBalance.ts](../../src/domain/planBalance.ts): تابع محاسبه مشتق‌شده `planBalance()` (بدون نوشتن در DB، `unit: 'TOMAN'`).
- [src/db/clinicRepo.ts](../../src/db/clinicRepo.ts): تابع fail-closed **`reportRial(raw)`** روی `getDailyCashboxZReportSql()` (بدون `MD_VERIFIED_STORAGE_UNIT=TOMAN|IRR` خطای `UNVERIFIED_STORAGE_UNIT` می‌دهد تا از ضرب کورکورانه یا برچسب غلط `IRR` جلوگیری شود).
- `npx tsx scripts/md-final-003b.test.ts` (`B01–B11`): **`8 passed, 0 failed`** (`EXIT=0`)
- ۵ مجموعه رگرسیون (`m04-m05`, `m06-m07`, `outbox-guard`, `v4-m05-m08-m13-m15`, `v4-trust-and-mutation`): **`29 passed, 0 failed`**
- `CHROME=/usr/bin/google-chrome python3 ui.py` روی `MinaDental-03B.html` (`Chromium 158.0.8127.36`): **`16/16 PASS`** (`light`/`dark` × `320/375/390/430` × `16/32px`؛ کنتراست light: `15.89 / 7.18 / 6.94 / 6.97`؛ dark: `14.67 / 10.03 / 11.03 / 8.94`)
- `npm run typecheck`: **`EXIT=0`**

## ۲. وضعیت موارد باز `MD-B-*` (به ترتیب README)
| شناسه | وضعیت واقعی | مانع / اقدام لازم |
|---|---|---|
| `MD-B-FIN-06` | **`PARTIAL / HOLD`** | `planBalance()` پیاده و آزموده شد؛ اما ادغام تک‌تراکنش در UI اصلی، انتخاب صریح طرح در چند طرح، صندوق رسیدهای بی‌طرح و حذف هشدارهای `OCC_BYPASS_WARNING` هنوز باز است. |
| `MD-B-FIN-08` | **`PARTIAL / HOLD`** | گارد fail-closed `reportRial()` پیاده و آزموده شد؛ اما تأیید رسمی واحد هر جدول/داده قدیمی توسط مالک و حسابدار مستقل هنوز انجام نشده است. |
| `MD-B-UI-27` | **`AUTOMATED_PASS` *(نمونه HTML)*** | `ui.py` روی `MinaDental-03B.html` با Chrome 158 پاس شد (`16/16`)؛ مقایسه کامل بصری و برش متن با صفحه محصول واقعی همچنان باز است. |
| `MD-B-IOS27` | **`NOT_RUN`** | تست فیزیکی آیفون `iOS 27` (IPA/Safari/PWA + VoiceOver + Dynamic Type)، Android، Windows بومی در این VM انجام نشده است. |
| `MD-B-GATE` | **`HOLD`** | **عبور به `FINAL-004` تا تأیید مستقل انسانی و بستن موارد بالا ممنوع است.** |
