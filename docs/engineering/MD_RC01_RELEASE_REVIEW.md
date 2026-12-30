# MinaDental RC01 Release Readiness Review (`docs/engineering/MD_RC01_RELEASE_REVIEW.md`)

**مبنای بررسی:** `b33fe4c` روی `feat/v6-track-b-integration` (PR #4) · **منبع:** `MinaDental-RC01-7ifcdc.zip`
**تصمیم فعلی:** **`HOLD / BLOCKED`** — انتشار و ورود اطلاعات واقعی بیمار ممنوع است (`real_patient_data_allowed=NO`).

## ۱. وضعیت ۴ بند `RC01`
| شناسه | عنوان | وضعیت واقعی روی `feat/v6-track-b-integration` |
|---|---|---|
| `MD-RC01-01` | جداسازی صف آفلاین بر اساس UID و منع ثبت بی‌هویت | **`VERIFIED` در لایه ذخیره‌سازی** (`b33fe4c`: `setOutboxActiveOwnerUid`, `idbReadOutbox`, `idbEnqueueOutbox`, `DB03/DB04/DB05/DB10` = `PASS` در Chrome 158)؛ بازبینی پیام خطا/حفظ پیش‌نویس کل فرم‌های UI باز است. |
| `MD-RC01-02` | حذف/مسدودسازی اتمیک صف بر اساس نسخه (`queueVersion`) | **`VERIFIED` در لایه ذخیره‌سازی** (`b33fe4c`: `changeQueuedVersion` + `idbRemoveOutboxItem`, `DB06/DB07/DB08/DB09` = `PASS` در Chrome 158). هماهنگی کلید اولیه دستگاه بین ۲ تب (`v4→v5`) هنوز باز است. |
| `MD-RC01-03` | ارتقای نسخه IndexedDB از `4` به `5` و صفحه بازیابی رکورد قرنطینه | **`PARTIAL / HOLD`** — `idbReadQuarantinedOutbox()` پیاده و تست شد (`DB10 PASS`)؛ ارتقای نسخه DB `4→5` و UI بازیابی/تعیین مالک بدون حذف دیتا نیازمند برنامه ارتقای کنترل‌شده است. |
| `MD-RC01-04` | جداسازی سطح خوانای badge/button/hover در ۱۵ تم | **`AUTOMATED_PASS`** — `src/theme/moduleThemes.ts` به توکن‌های `RC01` ارتقا یافت (`badge >= 6.49:1`, `button >= 7.13:1`, `hover = 17.85:1` روی همه ۱۵ ماژول). تفکیک رنگ تکراری نوبت/پیام و بازبینی نهایی حالت تاریک/آیفون باز است. |

## ۲. بررسی سازگاری `release.patch`
- `git apply --check release.patch`: تعارض در `ClinicContext.tsx`، `moduleThemes.ts` و `clinicIndexedDb.ts` (به‌علت اصلاح‌های قبلی این شاخه). **`force-apply` انجام نشد**؛ `fixed/theme/moduleThemes.ts` بدون دستکاری `fixed/firebase.ts` منتقل شد.

## ۳. موانع باز مسدودکننده انتشار
1. بازگردانی کامل Vault رمزنگاری‌شده (`8f06f6e` → `ffb1137`) + سبز شدن رسمی **WebKit و Chromium C2A** روی PR #4.
2. **`FIN-06`** (اتصال تک‌تراکنش اقساط به UI)، **`FIN-08`** (تأیید رسمی واحد پول توسط حسابدار)، **`MD-F03-008`** (`OCC_BYPASS_WARNING`) و **`BUG-P1-007`** (`financial_installment_settlements.amount` در Supabase زنده).
3. **`BUG-P1-004`** (`STAFF_SESSION_SECRET`)، **`V10-SEC-ROTATE`** (تعویض رمز Supabase پیش از انتشار)، **`V10-DR-OFFSITE`** (`PITR` و بکاپ آفلاین).
4. **`V11`**, **`V12 (987 NOT_RUN)`**, دستگاه‌های واقعی (**`iOS 27` / Android / Windows**), **`soak test`**, و **تأیید مستقل انسانی** (`HUMAN_ACCEPTANCE`).
