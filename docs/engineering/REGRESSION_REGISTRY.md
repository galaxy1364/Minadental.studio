# رجیستری رگرسیون‌ها (`REGRESSION_REGISTRY.md`)

| شناسه | تاریخ | شرح رگرسیون / مشکل | تست جلوگیری‌کننده | وضعیت |
|---|---|---|---|---|
| `REG-P0-001` | 2026-12-28 | حذف خودکار عملیات آفلاین در `SqlDeleteLockedError`/`SqlForbiddenError` برخلاف وعده UI | `MD-OUTBOX-04` (`scripts/outbox-guard.test.ts`) | **قفل‌شده و پاس** |
| `REG-P0-002` | 2026-12-28 | تولید توکن `generation` صرفاً از روی طول صف `items.length` | `MD-OUTBOX-03` (`scripts/outbox-guard.test.ts`) | **قفل‌شده و پاس** |
| `REG-P0-003` | 2026-12-28 | فراخوانی `encryptLocalRecordAesGcm` بدون کلید دستگاه می‌توانست کلید موقت ذخیره نشده بسازد | `MD-OUTBOX-05` (`scripts/outbox-guard.test.ts`) | **قفل‌شده و پاس** |
