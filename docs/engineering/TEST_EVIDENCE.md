# شواهد واقعی اجراشده (`TEST_EVIDENCE.md`)

> فقط خروجی‌های واقعی اجراشده در محیط ثبت شده‌اند. `NOT_RUN` و `BLOCKED` هرگز `PASS` نامیده نشده‌اند.

## ۱. ممیزی و اجرای واقعی دور ۳ — V3 (`2026-12-28`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`)
1. `git remote -v && git branch && git rev-parse HEAD` → `exit 128`: `fatal: not a git repository` (`NO_GIT_REPO`, بدون جعل Commit SHA).
2. `compile_applet` → **Build succeeded** (`minadental v1.3.0`, **`build 10692`**, `2026-12-28T11:09:05.678Z`).
3. `lint_applet` (`tsc --noEmit`) → **Linting completed successfully** (`0` خطا).
4. `TZ=Asia/Tehran TEST_SEED=14050101 npx tsx --test scripts/outbox-guard.test.ts scripts/m01-appointments-20k.test.ts` → **`11/11 pass, 0 fail`** (`2536ms`) شامل:
   - `M01-REG-001..003` (رگرسیون عربی `ي`/`ك`، نیم‌فاصله، کبیسه شمسی و clamp مدت `[15, 240]`)
   - `M01-20K`: **`ruleCases: 10000`, `mandatoryCases: 4000`, `multiSessionCases: 6000`, `totalUniqueCombinations: 20000`, `uniqueSignatures: 20000`** (`1027ms`)
   - `MD-OUTBOX-01..06` و `MD-BACKUP-ENC-01`
5. `TZ=Asia/Tehran npx tsx scripts/phase0-isolated-restore-proof.ts` → **`ok: true`**, `snapshotKeys: 24`, `baselineBytes: 162933`, `baselineSha256: cce9eefcc48bfbaa7f424543267e2328a380e4ad9ba81e53d70e56da8ec57609`, `ledgerBalanceDiffRial: "0"`, `finSumMatchDiffToman: 0`, `leakedRowsAfterRollback: { p:0, l:0, t:0, ink:0, o:0, d:0, s:0 }`.
6. گیت‌ها (همگی **PASS**): `gate:tz-seed` (`Asia/Tehran`, `14050101`), `gate:code-quality` (`0/183`), `gate:workflow-lock` (`v4.0.0`, 19 workflows), `gate:ui-layout` (`0/97`), `gate:banned-patterns` (`0/17`), `gate:seed-pii` (`findings=0`), `gate:triple-sync` (`v1.3.0 build 10692` — اجراشده پس از اتمام بیلد).
7. `TZ=Asia/Tehran TEST_SEED=14050101 npm run test:audit` → **`93 passed, 0 failed`** (شامل 500 property-based fuzz trials).
8. `npm run audit:ui-mobile` → **`Total violations found: 0`**.
9. `verifyAuditHashChainSql()` → **`valid: true, checkedCount: 274, latestSeq: 274, latestHash: ac947661a0297f25e03f50c9d288648c94881a787dbbfec4b11c64a9775a845c`**.
10. نکته اجرای اولیه `gate:tz-seed`: اجرای اول بدون متغیر محیطی `TZ`/`TEST_SEED` با exit 1 رد شد و پس از تنظیم `TZ=Asia/Tehran TEST_SEED=14050101` سبز شد.

## ۲. تست‌های اجرا نشده (`NOT_RUN`) یا مسدود (`BLOCKED`)
- `NOT_RUN`: ۲۰٬۰۰۰ ترکیب برای `M02`/`M03`، ۵۰٬۰۰۰ ترکیب برای `M04`/`M05` + سناریوی اجباری ۶۰M/۱۲M/۶×۸M، ۱۰٬۰۰۰ ترکیب برای `M06`–`M10` و ۲۰٬۰۰۰ ترکیب همگام‌سازی `M18`.
- `NOT_RUN`: بازیابی روی یک کانتینر/سرور PostgreSQL کاملاً مستقل از dev DB.
- `NOT_RUN`: داشبورد واقعی کیفیت مهندسی و اجرای `reconcile.py` کامل روی ۶۲۸ ردیف `registry.csv`.
- `NOT_RUN`: آزمون کاربران واقعی مطب (`HUMAN_ACCEPTANCE` / منشی، پزشک، حسابدار).
- `BLOCKED`: دستگاه فیزیکی iPhone / iOS 27 / Xcode 27 / TestFlight، `libwebkit2gtk` WebKit، Android واقعی، SMS زنده و PC-POS فیزیکی.
