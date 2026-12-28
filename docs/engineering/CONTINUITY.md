# پیوستگی جلسات (`CONTINUITY.md`)

> هنگام دریافت **«ادامه»** یا **«فاز بعد»**، ابتدا `AGENTS.md`، `MASTER_ENGINEERING_DIRECTIVE.md`، `MASTER_ENGINEERING_DIRECTIVE_V3.md` و سپس این فایل را بخوان.

## شاخهٔ آزمایشی، ۲۰۲۶-۱۲-۲۸، دور سوم
[آزمون محلی PostgreSQL و شواهد دور سوم](./QA-2627885.md) موفق بود. وضعیت انتشار RED است. بررسی بعدی شامل ثبت از رابط واقعی، قطع شبکه و بازپخش روی دو دستگاه، بررسی نقش‌های محدود و تطبیق کل اسناد و واحد پول است. نسخهٔ اصلی تغییر نکرده است.

## شاخهٔ آزمایشی، ۲۰۲۶-۱۲-۲۸، دور دوم
وضعیت انتشار RED است. [شواهد دور دوم](./QA-2627885.md) و BUG-QA-2627-D تا F را بخوانید. آزمون محلی SQLite موفق بود. ابتدا اجرای گردش PostgreSQL، مقایسهٔ دفتر و ثبت پس از بازیابی را بررسی کنید. آزمون مستقل دو دستگاه و تأیید انسانی باقی است. تغییری در دادهٔ مطب انجام نشد.

## آخرین نقطه توقف (2026-12-28 — دور ۳: ثبت V3 + تکمیل UI رمزنگاری Drive + سخت‌سازی OCC + ۲۰٬۰۰۰ ترکیب M01)
- **تکمیل‌شده در این نوبت:**
  - ثبت دائمی `MASTER_ENGINEERING_DIRECTIVE_V3.md`، `AGENTS.md`، `docs/engineering/REQUIREMENTS_REGISTRY.md` و `docs/engineering/WORLD_STANDARDS_AUDIT.md` (بر پایه جست‌وجوی واقعی منابع Apple HIG، iOS 27 / Xcode 27، WCAG 2.2، Material Design 3، OWASP ASVS 5.0).
  - رفع **`BUG-P2-004`**: اتصال فیلد رمزنگاری اختیاری (`PBKDF2-SHA256 100k + AES-256-GCM`) و مودال درون‌برنامه‌ای رمزگشایی در `ClinicContext.tsx` و `SettingsBackupStaffModule.tsx`.
  - کاهش ریسک **`BUG-P1-008`**: هشدار ساختاریافته `[OCC_BYPASS_WARNING]`، برگرداندن `occChecked`/`occWarning` و فعال‌سازی اختیاری `STRICT_OCC=true` در `upsertEntitySql`.
  - کشف و رفع **`BUG-M01-001`, `BUG-M01-002`, `BUG-M01-003`**: نرمال‌سازی حروف عربی `ي`/`ك` و نیم‌فاصله + clamp `[15, 240]` برای مدت نوبت در `clinicRules.ts` و `multiSessionPlanner.ts`.
  - ساخت و اجرای قطعی سوئیت **`scripts/m01-appointments-20k.test.ts`**: **`20,000` ترکیب یکتا (`seed=14050101`, `TZ=Asia/Tehran`)، `0 fail`**.
- **بیلد و تست‌های تأییدشده:** `compile_applet` (`v1.3.0`, **`build 10692`**)، `lint_applet` (`0 errors`)، `outbox-guard.test.ts + m01-appointments-20k.test.ts` (**`11/11 PASS`**)، `phase0-isolated-restore-proof.ts` (**`ok: true, diff: 0, leaked: 0`**)، تمامی گیت‌های `gate:*` سبز (`gate:triple-sync` پس از بیلد پاس شد)، `test:audit` (**`93 passed, 0 failed`**)، `audit:ui-mobile` (**`0 violations`**)، `verifyAuditHashChainSql()` (**`valid: true, checkedCount: 274`**).
- **حکم فعلی:** `YELLOW` برای تست کنترل‌شده با داده مصنوعی/آزمایشی (تا بستن `BUG-P0-001`, `BUG-P1-004` و تأیید انسانی)؛ `RED / HOLD` برای انتشار عمومی.

## گام دقیق بعدی هنگام دریافت «ادامه»
1. **ورود به `M02` (بیماران) و `M03` (درمان‌ها) و `M05` (چک و اقساط):**
   - ابتدا سوئیت‌های قطعی **`20,000` ترکیب** برای `M02` و `M03` (`normalizePersianTextPure`, کد ملی، موبایل، پالمر L-شکل، تخفیف و سقف مجوز).
   - سپس **`M04`/`M05`**: سناریوی اجباری ۶۰M/۱۲M/۶×۸M/۵M/۱۱M/برگشت چک/تسویه جزئی/بازبرنامه‌ریزی + **`50,000` ترکیب مالی/چک** و هم‌ترازی `ledger_entries` (`BUG-P1-009`).
2. **موارد باز مالک (فقط با تأیید صریح مالک تغییر یابند):** `BUG-P0-001` (Migrationهای `0002..0004` روی DB زنده)، `BUG-P1-004` (`STAFF_SESSION_SECRET`)، اتصال `.git`، SMS زنده، سخت‌افزار واقعی iPhone/iOS 27/Android/PC-POS.
3. همیشه گزارش ۲۴بندی بخش ۲۲ + خلاصه اجرایی V3 + حکم صریح `RED`/`ORANGE`/`YELLOW`/`BLUE`/`GREEN` ارائه شود.

## ادامهٔ QA، جدا از main • ۲۰۲۶/۱۲/۲۸
[شواهد و محدودیت‌ها](./QA-2627885.md) و [V4](../../MASTER_ENGINEERING_DIRECTIVE_V4.md). گام بعد روی دیتابیس موقت، شکست درج رسید و دفتر، ارسال همزمان و بازیابی را اثبات کنید. تا آن زمان ورود اطلاعات واقعی RED است. موارد باز قبلی حفظ شدند.
