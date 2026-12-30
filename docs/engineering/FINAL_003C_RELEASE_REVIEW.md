# FINAL-003C Release Review Registry — 27 Items (`docs/engineering/FINAL_003C_RELEASE_REVIEW.md`)

**مبنای شاخه:** `feat/v6-track-b-integration` (PR #4) · **پایه:** `4e16fb9` · **تصمیم انتشار:** **`HOLD / BLOCKED`** (`real_patient_data_allowed=NO`).
**هیچ آزمون اجرا‌نشده (`NOT_RUN`) یا مسدود (`BLOCKED`) به‌عنوان `PASS` گزارش نشده است.**

## ۱. انتشار و زیرساخت (`R01–R03`)
| شناسه | عنوان | وضعیت | مدرک / مانع واقعی |
|---|---|---|---|
| `R01` | نسخه واحد و آزمون دو مرورگر | **`PARTIAL / FAIL (CI)`** | ۴ export `fixture-id:identity` در `295bad1` رفع شد؛ ۱۵/۱۵ تست CI هنوز روی حذف `storage.hasClinicVaultHeader` در `dossier-mounted-provider.test.mjs` متوقف می‌شوند. |
| `R02` | مهاجرت و صحت داده (`BUG-P0-001` / `BUG-P1-010`) | **`PARTIAL`** | Supabase PG17 (`27/27 RLS`, `21` تریگر, `31 FK`)؛ PG16 محلی (`1 FK`, `0` orphan, `0` unbalanced). `MD-F02-001..004` تأیید/اصلاح شد (`4fb1bd3`). |
| `R03` | پشتیبان و بحران | **`PARTIAL`** | مانور محلی PG16 `pg_dump`/restore پاس (`123,974B`, `RTO=3.13s`, `1|3|71|23`)؛ بکاپ آفلاین ابری و `PITR` (`V10-DR-OFFSITE`) = **`NOT_RUN`**. |

## ۲. هجده ماژول (`M01–M18`)
| شناسه | ماژول | وضعیت | مدرک / مانع واقعی |
|---|---|---|---|
| `M01` | نوبت و تقویم | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `v7`, `v8`, `run-domain-audit-tests.ts` (`76/76`) + `MD-FINAL-001` (`bbed955`) |
| `M02` | بیماران | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `patientId` سخت در `Dashboard`/`Lab`/`Implant` (`bbed955`)؛ نقاط باقیمانده `AppointmentsAndCalendarModule.tsx` باز |
| `M03` | درمان و پرونده (پالمر ۵۲ موقعیت) | **`AUTOMATED_PASS`** *(نیاز به دندانپزشک)* | `v8-clinical-integrity.test.ts` (`5/5`) |
| `M04` | صندوق و دفتر بیمار | **`HOLD`** | `MD-F03-003/004/005/007` اصلاح شد (`419bd64`)، `reportRial()` fail-closed (`4e16fb9`)؛ **`FIN-08` و `BUG-P1-007` باز** |
| `M05` | اقساط و چک | **`HOLD`** | `planBalance()` + `B01–B11` (`8/8`) + `preview.test.mjs` (`100k`)؛ اتصال تک‌تراکنش **`FIN-06`** باز |
| `M06` | ایمپلنت | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `MD-FINAL-001` + `v8` (`5/5`) + `real-data-release-audit.test.ts` (`8/8`) |
| `M07` | لابراتوار | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `MD-FINAL-001` (`LabOrderFormSheet`) + `m06-m07` (`29/29`) |
| `M08` | یادآوری | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `v4-m05-m08-m13-m15` + `run-domain-audit-tests.ts` |
| `M09` | پیامک و اعلان | **`DEFERRED`** | کاربر فاقد API پیامک است (موکول‌شده) |
| `M10` | انبار | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `run-domain-audit-tests.ts` (`MD-TC-INV-REAL-01/02`) |
| `M11` | نقش و نشست | **`PARTIAL / HOLD`** | `v10-security-invariants.test.ts` (`6/6`)؛ **`BUG-P1-004` (`STAFF_SESSION_SECRET`)** باز |
| `M12` | گزارش‌ها | **`HOLD`** | وابسته به **`FIN-08`** و تأیید واحد پول حسابدار |
| `M13` | حقوق و سهم پزشک | **`AUTOMATED_PASS`** *(نیاز به حسابدار)* | `MD-F03-006` (`nameCount.get(dn) === 1`) + `v7` (`100k`) |
| `M14` | تعرفه و تنظیمات | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `run-domain-audit-tests.ts` (`MD-TC-SET-REAL-01/02`) |
| `M15` | پذیرش آنلاین | **`AUTOMATED_PASS`** *(نیاز به UAT)* | `run-domain-audit-tests.ts` (`MD-TC-PORTAL-01`) |
| `M16` | چاپ، رسید و نسخه | **`DEFERRED`** | کاربر فعلاً چاپگر متصل ندارد (موکول‌شده) |
| `M17` | خروجی‌های نصب (`iOS 27`, Android, Windows, PWA) | **`NOT_RUN`** | تست فیزیکی دستگاه‌ها و باینری بومی در این VM ممکن نیست |
| `M18` | همگام‌سازی و صف (`BUG-V5-004` / `OCC`) | **`PARTIAL`** | `BUG-V5-004` سخت‌سازی و تأیید شد (`3/3` Chrome 158 + `10/10` PG16 + `10/10` Supabase)؛ **۱۱ هشدار `OCC_BYPASS_WARNING` (`MD-F03-008`) باز** |

## ۳. رنگ‌بندی، ظاهر و دسترس‌پذیری (`D01–D03`)
| شناسه | عنوان | وضعیت | مدرک / اقدام واقعی |
|---|---|---|---|
| `D01` | رنگ و معنا (`15` تم) | **`AUTOMATED_PASS`** *(نیاز به بازبینی نهایی)* | ۱۱ رنگ `badgeBgClass`/`accentBgClass` در `src/theme/moduleThemes.ts` به `-700` ارتقا یافتند؛ `scripts/final-003c-contrast-audit.ts`: **`15/15 >= 4.5:1`** |
| `D02` | ظاهر و راست‌به‌چپ | **`AUTOMATED_PASS`** *(نیاز به بازبینی بصری)* | `v7-responsive-chrome-audit.mjs` (`7/7` عرض با Chrome 158) + `ui.py` (`16/16` روی `MinaDental-03B.html`) |
| `D03` | دسترس‌پذیری واقعی (VoiceOver / TalkBack / Keyboard) | **`NOT_RUN`** | نیازمند آیفون `iOS 27`، اندروید و ویندوز واقعی |

## ۴. پایداری، تمرین مطب و تصمیم نهایی (`R04–R06`)
| شناسه | عنوان | وضعیت | مانع |
|---|---|---|---|
| `R04` | بار و پایداری | **`NOT_RUN`** | `soak test` ۲۴/۷۲/۱۶۸ ساعته و سقف‌های مصوب |
| `R05` | تمرین زنده مطب (۵ نقش مستقل) | **`NOT_RUN`** | نیازمند تمرین با کاربران واقعی مطب |
| `R06` | تصمیم انتشار مالک و بازبین مستقل | **`BLOCKED`** | `V10-SEC-ROTATE`، `BUG-P1-004`، `BUG-P1-007`، `FIN-06`، `FIN-08`، `MD-F03-008`، `V10-DR-OFFSITE`، `V11`، `V12 (987 NOT_RUN)` و تأیید مستقل انسانی باز هستند. |
