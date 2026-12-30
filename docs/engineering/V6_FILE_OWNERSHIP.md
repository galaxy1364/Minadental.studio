# V6 File Ownership (`docs/engineering/V6_FILE_OWNERSHIP.md`)

| فایل / پوشه | مالک اصلی | هماهنگ‌کننده | قاعده تغییر |
|---|---|---|---|
| `server.ts`, `src/db/schema.ts`, `migrations/*`, `src/db/migrations/*`, `tests/clinical-postgres.mjs` | مسیر A (Codex) | مسیر B | پیش از تغییر بررسی تداخل و اجرای `test:audit` زنده |
| `src/context/ClinicContext.tsx`, `src/db/clinicRepo.ts`, `src/utils/financeEngine.ts`, `src/utils/implantShareCalc.ts` | مشترک (قفل بر اساس تسک) | A + B | فقط یک عامل هم‌زمان تغییر دهد؛ ادغام با تست رگرسیون کامل |
| `src/components/*`, `src/modules/*`, `src/theme/*`, `src/index.css` | مسیر B (Google AI Studio / Antigravity) | مسیر A | حفظ `DESIGN_SYSTEM_LOCK.md` و `min-h-[80px]` در `CurvedModuleTile.tsx` |
| `scripts/real-data-release-audit.test.ts`, `scripts/v6-bug-v5-004-replay-audit.ts` | مسیر B | مسیر A | حفظ در رگرسیون دائمی |
| `scripts/v5-quality.mjs`, `tests/patient-ui-v5.mjs`, `docs/engineering/V5_QUALITY.md` | مسیر A (Codex) | مسیر B | حفظ کامل آزمون‌های Codex |
| `package-lock.json` | قفل‌شده | — | در این محیط کامیت نشود |
