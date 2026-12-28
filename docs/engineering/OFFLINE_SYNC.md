# وضعیت آفلاین‌محور و همگام‌سازی (`OFFLINE_SYNC.md`)

- **ذخیره‌سازی محلی:** IndexedDB `minadental_idb_v3` (نسخه ۴) با رمزنگاری `AES-256-GCM` توسط WebCrypto (`src/utils/clinicIndexedDb.ts`).
- **فهرست Object Storeها:** `clinic_kv`, `patients_idx`, `phone_directory` (کلید هش‌شده SHA-256)، `call_log`, `sync_outbox`, `sync_conflicts`, `crypto_keys`.

## قابلیت‌های تأییدشده
1. **Idempotency پایدار سمت سرور:** جدول `idempotency_keys` در PostgreSQL و هدر `X-Idempotency-Key` در `sqlSyncClient.ts` و `ClinicContext.tsx`.
2. **Optimistic Concurrency Control (OCC):** `expectedUpdatedAt` به همراه `pg_advisory_xact_lock` در `src/db/clinicRepo.ts:1654-1675` (`409 Conflict` → `CONFLICT_STALE_VERSION`).
3. **صندوق تعارض:** ذخیره در `sync_conflicts` هنگام خطای `SqlConflictError`.
4. **بهبودهای واقعی فاز ۰ (این نوبت):**
   - `idbEnqueueOutbox` اکنون `Promise<boolean>` برمی‌گرداند و خطای تراکنش/`onabort` را لاگ می‌کند (`BUG-P1-003`).
   - `partitionFlushableOutboxItems` آیتم‌های `blockedReason` و `ownerUid === null` را رد می‌کند تا صف را متوقف نکنند، و عملیات غیرحذف را پیش از `DELETE` ارسال می‌کند (`MD-OUTBOX-04`).
   - هنگام خطای `SqlDeleteLockedError` / `SqlForbiddenError`، عملیات به‌جای حذف با `idbBlockOutboxItem` حفظ می‌شود (`BUG-P0-002`).
   - `computeOutboxGeneration` از هش قطعی FNV-1a استفاده می‌کند تا تغییر محتوای صف با طول برابر را تشخیص دهد (`BUG-P2-001` / `MD-OUTBOX-03`).
   - `encryptLocalRecordAesGcm` بدون کلید مقداردهی‌شده خطای `DEVICE_KEY_NOT_INITIALIZED` می‌دهد (`BUG-P2-002` / `MD-OUTBOX-05`).
   - هشدار صریح `console.warn` هنگام رسیدن به سقف‌های `LOCAL_CACHE_CAPS` (`1500` بیمار، `30` بکاپ، `80` تصویر، `60` رضایت‌نامه).
   - **رفع Head-of-Line Blocking (`BUG-P1-005`):** `SqlHttpError` وضعیت HTTP را حمل می‌کند؛ `computeOutboxRetryDecision` خطای auth/شبکه را متوقف (`halt_queue`)، خطای دائمی 4xx/سقف تلاش را قرنطینه (`block_invalid`) و خطای گذرای 408/429/5xx را با exponential backoff + deterministic jitter زمان‌بندی (`idbUpdateOutboxItem`) می‌کند تا آیتم‌های مستقل ادامه یابند (`MD-OUTBOX-04`, `MD-OUTBOX-06`).

## ریسک‌های باز
- **دور زدن OCC بدون `expectedUpdatedAt` (`BUG-P1-008`):** در `upsertEntitySql` اگر `expectedUpdatedAt` ارسال نشود، مقایسه نسخه انجام نمی‌شود.
- **تست صف ۱٬۰۰۰ عملیاتی و قطع/وصل اینترنت در مرورگر واقعی:** `NOT_RUN` در این نوبت.
