# وضعیت پشتیبان‌گیری و بازیابی (`BACKUP_RESTORE.md`)

## ۱. شواهد زنده فعلی (۲۸ دسامبر ۲۰۲۶ / `1405-10-07`)
- **`getAutoBackupStatusSummarySql()`:**
  - `totalBackups`: `4`
  - `autoSaveCount`: `1`
  - `lastDailyDateKey`: `1405-10-07`
  - `lastBackupAtIso`: `2026-12-28T03:56:13.451Z`
  - `autoBackupOnChangeEnabled`: `true`، `autoBackupDailyEnabled`: `true`
- **تست زنده خواندنی `exportFullClinicSnapshotSql()` (دور ۲ — ۲۴ کلید کامل):**
  - حجم: `162,933` بایت (شامل `auditHashChainRaw` و ۶ جدول عملیاتی/مالی/انطباق اضافه‌شده)
  - `SHA-256`: `cce9eefcc48bfbaa7f424543267e2328a380e4ad9ba81e53d70e56da8ec57609`
  - تطابق مالی زنده با snapshot: `finSumMatchDiffToman = 0` (`18,000,000` تومان)
  - پاک‌سازی اسرار در خروجی: `staffCredentials`، `deletePasswordHash` و `deletePasswordSalt` حذف شده (`true`).
- **تست بازیابی ایزوله روی PostgreSQL `18.7` (`scripts/phase0-isolated-restore-proof.ts`):**
  - `ok: true`, `snapshotKeys: 24`, `ledgerBalanceDiffRial: "0"`, `finSumMatchDiffToman: 0`, `leakedRowsAfterRollback: { p:0, l:0, t:0, ink:0, o:0, d:0, s:0 }`.
  - بازگردانی `SAVEPOINT` برای فاکتور مالیاتی `BIGINT` (`600000000` ریال) دقیقاً بازیابی شد.
- **موتور رمزنگاری بکاپ ابری (`src/utils/googleDriveBackup.ts`):**
  - `encryptBackupPayloadForCloud` / `decryptBackupPayloadFromCloud` (`PBKDF2 100k + AES-256-GCM`) با `MD-BACKUP-ENC-01` تأیید شد.
- **`restoreSnapshotSql()` (`src/db/clinicRepo.ts`):**
  - اکنون هر ۷ جدول تکمیلی را با `onConflictDoUpdate` / `onConflictDoNothing` (برای `ledger_entries` و `audit_hash_chain`) بازیابی می‌کند.

## ۲. شکاف‌های باز و محدودیت‌های صادقانه
1. **اتصال UI رمزنگاری بکاپ Google Drive (`BUG-P2-004`):** موتور رمزنگاری تست شده، اما فرم دریافت رمز عبور کاربر در مسیر آپلود هنوز وصل نشده است.
2. **بازیابی کامل از صفر روی یک دیتابیس Postgres خالی مستقل:** `NOT_RUN` (فعلاً بازیابی درون `BEGIN..ROLLBACK` روی DB توسعه اثبات شده).
3. **استراتژی 3-2-1-1-0 و RPO/RTO خارج از سایت:** هنوز تمرین و تأیید نشده است.
