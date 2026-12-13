# Security Summary

MinaDental's server and client architecture enforces strict multi-layer boundaries across authentication, role-based access control, clinical and financial domain invariants, database concurrency, audit integrity, and input validation:

1. **Authentication & Role-Based Access Control (RBAC)**:
   - All `/api/sql/*` and clinic operational endpoints require a verified Bearer session (`requireAuth` + `assertClinicStaffAccess`), rejecting unauthenticated calls with `401 Unauthorized` and `Cache-Control: no-store`.
   - Administrative endpoints (`/api/sql/audit`, `/api/sql/audit/verify-chain`, `/api/sql/observability`, `/api/sql/restore`, `DELETE /api/sql/entity/*`) enforce server-side admin verification (`403`) plus an HMAC-signed short-lived delete-unlock passkey (`423` when locked).
   - Non-privileged bootstrap responses redact doctor compensation ratios, other doctors' treatment fees, and backup snapshot payloads on the server before transmission.

2. **Input Sanitization, Prototype Pollution & Error Isolation**:
   - `/api/*` request middleware rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`) with `400 Bad Request` and enforces schema validation (`validateEntityUpsertPayload`, `validatePublicBookingPayload`) before persistence.
   - Express JSON syntax errors and unhandled API exceptions return clean `400`/`500` JSON messages without leaking internal stack traces or third-party AI model identifiers.
   - Public rate-limited endpoints (`staff-login`, `consent`, `intake`, `booking`, `courier`) use PostgreSQL atomic fixed-window counters (`consumeRateLimitSql`) with bounded in-memory fallback buckets.

3. **Clinical, Scheduling & Financial Concurrency Integrity**:
   - Server-side PostgreSQL mutations use `pg_advisory_xact_lock` to serialize concurrent appointment booking, unit allocation, and same-day patient uniqueness checks, and verify `expectedUpdatedAt` optimistic locks (`409 CONFLICT_STALE_VERSION`) plus `X-Idempotency-Key` replay caches.
   - Client persistence (`ClinicContext.tsx`) reconciles UI state back to the authoritative PostgreSQL bootstrap whenever the server rejects a write (`403`/`409`) instead of mirroring rejected records locally or to Firestore.
   - Financial running balances, installment remaining math, guarantee check coverage blockers, and doctor net shares (clinical fee minus lab cost, independent of patient debt) run through pure domain engines validated identically on client and server.
   - Sensitive operations append to an unbroken SHA-256 `audit_hash_chain` verifiable via `/api/sql/audit/verify-chain`.

4. **DOM Hygiene, Accessibility & PWA Optimization**:
   - Zero unsafe DOM injection (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, `window.alert`, `window.open`) exists across `src/`.
   - Modals, bottom sheets, and full-screen overlays provide `role="dialog"`, `aria-modal="true"`, and `Escape` key dismissal, while the bottom dock portals cleanly at `z-[49]` with detached-input keyboard recovery.
   - Workbox precaching excludes unreferenced attachment directories (`assets/aistudio/**`), and `PatientDetailSheet` + Firebase modules are code-split for faster mobile loading.

## PoC Verification

All checks below ran directly against the live workspace codebase, PostgreSQL database, and Express HTTP application after final edits:

- **Automated Audit & Live HTTP/DB Suite (`npm run test:audit`)**: **38/38 passed, 0 failed** (including **500** randomized property-based trials across scheduling, ledger accounting, and doctor share independence):
  - `MD-TC-DOM-10` (`PASS`): Verified exact Jalali Esfand 29/30 leap-year parity across `1200..1600` (`1403`/`1408` Esfand 30 valid, `1404`/`1405`/`1406` Esfand 30 rejected) plus `NaN`/`Infinity` rejection across appointment, treatment, financial, inventory, and lab domain engines.
  - `MD-TC-HTTP-01` (`PASS`): Verified unauthenticated requests to `/api/sql/bootstrap`, `/api/sql/entity`, `/api/sql/audit`, `/api/sql/financials/page`, and `/api/sql/restore` return `401` with `Cache-Control: no-store`.
  - `MD-TC-HTTP-02` (`PASS`): Verified `__proto__` payload injection and malformed JSON payloads return clean `400` JSON errors with no `SyntaxError` stack exposure.
  - `MD-TC-HTTP-03` (`PASS`): Verified non-admin secretary and doctor tokens receive `403` on `/api/sql/audit`, `/api/sql/audit/verify-chain`, `/api/sql/observability`, `/api/sql/restore`, and `DELETE /api/sql/entity/*`, and verified secretary bootstrap responses redact `sharePercent`, `fixedSurgeryFee`, and `backups[].payloadJson`.
  - `MD-TC-HTTP-04` (`PASS`): Verified `X-Idempotency-Key` replays return cached response + `X-Idempotent-Replayed: true`, and stale `expectedUpdatedAt` returns `409 CONFLICT_STALE_VERSION`.
  - `MD-TC-HTTP-05` (`PASS`): Verified two concurrent PostgreSQL transactions serialize cleanly on `pg_advisory_xact_lock` and roll back without side effects.
  - `MD-TC-HTTP-06` (`PASS`): Verified live `/api/sql/audit/verify-chain` (`valid: true`), snapshot completeness across all clinical/financial arrays, and restore schema validation (`400` on invalid payload).
  - `MD-TC-HTTP-07` (`PASS`): Verified live HTTP pagination & audit endpoints safely clamp `NaN`, negative, and oversized `limit` parameters with `200 OK` without PostgreSQL errors.
  - `MD-TC-SEC-01..04` (`PASS`): Verified zero hardcoded secrets, zero `innerHTML`/`dangerouslySetInnerHTML`/`eval`/`any` patterns, zero AI model branding leaks, and zero `<button>` tags inside `<form>` missing explicit `type=` across `src/` and `server.ts`.
  - `MD-TC-PG-01..03` (`PASS`): Verified PostgreSQL rate limiting, persistent idempotency storage, and SHA-256 `audit_hash_chain` link integrity.
- **Production Bundle & PWA Build (`npm run build`)**: Clean build (`88` precache entries, `7382.23 KiB`, signed APK/IPA/PWA manifests with `PatientsAndTreatmentsModule` at `226.25 kB`).
