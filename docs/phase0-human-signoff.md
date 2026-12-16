# چک‌لیست و فرم امضای انسانی فاز ۰ (قانون R31 و R10)

این سند دقیقاً ۴ مورد باقی‌مانده از فاز ۰ را که **فقط توسط مالک مخزن (`@galaxy1364`) در GitHub** قابل پیکربندی و تأیید هستند مشخص می‌کند.

---

## گام ۱ — ارسال (Push) آخرین commit به GitHub (پیش‌نیاز `T-ENV-005` و `T-ENV-009`)
از بخش تنظیمات برنامه (یا Git محلی)، آخرین commit این فضا را به مخزن `galaxy1364/Minadental.studio` (شاخه `main`) ارسال کنید تا فایل‌های `.github/CODEOWNERS`، `thresholds.json`، `Makefile` و گیت‌های امضای CI روی GitHub قرار گیرند.

---

## گام ۲ — فعال‌سازی Branch Protection و CODEOWNERS روی `main` (`T-ENV-007` و `T-ENV-005`)
در GitHub به مسیر زیر بروید:
`https://github.com/galaxy1364/Minadental.studio/settings/branches` ← `Add branch protection rule` ← `Branch name pattern: main`

تیک‌های الزامی:
- [ ] `Require a pull request before merging`
- [ ] `Require approvals` (حداقل ۱)
- [ ] `Require review from Code Owners`
- [ ] `Do not allow bypassing the above settings` (اجبار حتی برای Admin)
- [ ] یک اسکرین‌شات از صفحه تنظیمات ذخیره کنید.

**اثبات قرمز `T-ENV-007` (تلاش Push مستقیم به `main`):**
```bash
git push origin HEAD:main 2>&1 | tee docs/phase0-direct-push-rejected.log
```
*(باید با خطای `GH006: Protected branch update failed` یا `remote rejected` رد شود.)*

---

## گام ۳ — ساخت توکن محدود ایجنت و اثبات `HTTP 403` (`T-ENV-006`)
در GitHub ← `Settings` ← `Developer settings` ← `Personal access tokens` ← `Fine-grained tokens`:
- دسترسی فقط به مخزن `Minadental.studio`
- **صفر** دسترسی روی `Secrets`، `Workflows` و `Administration`
- سپس اجرای دستور:
```bash
AGENT_TEST_GITHUB_TOKEN="<YOUR_SCOPED_PAT>" bash tools/run_test.sh T-ENV-006 "npx tsx scripts/phase0/test-env-006-agent-token-403.ts"
```

---

## گام ۴ — بررسی Artifact امضاشده CI مستقل (`T-ENV-009`)
در GitHub ← تب `Actions` ← آخرین اجرای موفق `MinaDental Multi-Platform Signed Release & GitHub Pages Live PWA`:
- [ ] وجود Artifact با نام `minadental-phase0-ci-evidence`
- [ ] وجود فایل‌های `sha256sums.txt` و `ci-evidence-anchor.sha256` داخل آن

سپس اجرای نهایی بررسی هر ۴ مورد (۳ بار متوالی روی یک commit):
```bash
make phase0-verify
```

---

## گام ۵ — یادداشت بازبینی `gitleaks` برای فاز ۱ (`T-STA-005`)
اجرای واقعی `gitleaks 8.30.1` روی تاریخچه فعلی مخزن ۴ مورد شناسایی کرده است (بدون هیچ استثنای پنهان):
1. `firebase-applet-config.json:4` (کلید عمومی کلاینت Firebase)
2. `src/utils/haptics.ts:12` (`SOUND_PREF_KEY` — نام کلید `localStorage`)
3. `src/utils/globalReminders.ts:9,11` (`SENT_LOG_KEY` و `ALWAYS_ON_PREF_KEY` — نام کلید `localStorage`)

---

## فرم امضای مالک / مسئول فنی (بخش «فقط انسان» فاز ۰)
- نام و نقش: .............................................
- تاریخ و ساعت (`Asia/Tehran`): ...........................
- شناسه Commit بررسی‌شده: .................................
- لینک اجرای زنده GitHub Actions: .........................
- خروجی `python3 tools/reconcile.py` برای فاز ۰ (`مشکل=0`): [ ] تأیید شد
- امضا و عبارت رسمی باز کردن فاز ۱: **«فاز 0 تأیید شد»**
