# MD-RC03-C Transaction Integrity & Optimistic Concurrency Review

- **Directive / Phase:** `MD-RC03C-TRANSACTION-INTEGRITY` (`MD03C-y7hhje.zip`) → Next: `RC03-D`
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Status:** **`HOLD`** (`real_patient_data_allowed = NO`)
- **Date:** 2026-12-29

## 1. Integrated Changes (`Before → After`)

| ID | File | Before | After | Rollback |
| --- | --- | --- | --- | --- |
| `MD-OCC-001..004` (`C01..C08`, `C10`) | `src/db/clinicRepo.ts` (`upsertEntitySql`) | Generic pre-lock check logged `[OCC_BYPASS_WARNING]` and allowed unversioned `onConflictDoUpdate` overwrites; `updatedAt` used plain `new Date()`. | Locks full `financial_items` row `.for('update')`; rejects `archivedAt` (`CONFLICT_FINANCIAL_ARCHIVED`), versioned edit of nonexistent row (`CONFLICT_FINANCIAL_MISSING`), owner change (`CONFLICT_FINANCIAL_OWNER`), and unversioned mutations (`CONFLICT_STALE_VERSION`). Identical replay returns no-op without mutating version/ledger/audit (`C01`). Monotonic `updatedAt = Math.max(Date.now(), prev+1)`. Creates use `.onConflictDoNothing().returning()` (`C10`). | `git revert <commit>` |
| `C09` | `src/db/clinicRepo.ts` (`catch` block) | Logged redacted `err.message` and attached `{ cause: error }` (risking SQL parameter/PII leak). | Logs only a 5-char SQLSTATE code (`pgCause?.code`) or `'DB_WRITE_FAILED'` and throws without raw `{ cause }`. | `git revert <commit>` |
| `C11..C13` | `src/context/ClinicContext.tsx`, `src/utils/sqlSyncClient.ts` | Silently fell back to cached `updatedAtIso` for financial mutations. | Disables silent cache fallback when `entityType === 'financial'` so only explicit form/offline-queue versions are sent. | `git revert <commit>` |
| Test alignment | `scripts/md-final-003-finance.test.ts` | Matched old partial projection regex `patientId: financialItems.patientId,`. | Updated to match stronger locked full-row `.for('update')` + `current.patientId !== String(f.patientId || '')` check. | `git revert <commit>` |

## 2. Actual Executed Commands & Results (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)

| Command / Test | Result | Status |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Exit `0`, 0 errors | **PASS** |
| `scripts/md-rc03c-occ.test.ts` (`md_rc03c_iso`, dropped after) | `C01..C10` + `C11..C13` passed (**zero** `OCC_BYPASS_WARNING`s) | **PASS** |
| `scripts/md-rc03b-doc-recon.test.ts` (`md_rc03c_iso`, `--test-concurrency=1`) | `B-D01..B-D10` passed | **PASS** |
| `scripts/md-rc03a-finance.test.ts` (PG16 `minadental_audit`) | `3/3` passed | **PASS** |
| `scripts/md-rc02-dossier.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-001-identity.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-002-pg-audit.test.ts` | `5/5` passed | **PASS** |
| `scripts/md-final-003-finance.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-003b.test.ts` | `8/8` passed | **PASS** |
| `scripts/v10-security-invariants.test.ts` | `6/6` passed | **PASS** |
| `scripts/final-003c-contrast-audit.ts` | `15/15` themes passed | **PASS** |
| `node scripts/md-final-003c-db-idb.mjs` (Chrome 158 real IndexedDB + AES-GCM) | `10/10` passed | **PASS** |
| Real WebKit browser in this VM / Physical `iOS 27`, Android, Windows / PR #4 `mounted` CI | Not executed / vault API still missing from `ffb1137` | **NOT_RUN / BLOCKED** |

## 3. Open Blockers Before RC03-D Closure / Release

1. **Client Edit Form Version Wiring:** All financial edit UI forms must capture and submit `updatedAtIso` when opened (now that silent cache fallback is disabled for `financial`).
2. **Same-logical-payment / API Idempotency Replay:** Testing two different document IDs representing the same business payment and API-level idempotency replay after disconnect remains open.
3. **PR #4 CI (`mounted chromium/webkit`):** Still blocked on vault API (`activateClinicCacheScope`, `unlockClinicVault`, `hasClinicVaultHeader`) removed in `ffb1137`.
4. **Daily Cashbox Settlement-Day Statement, Accountant Signoff (`TOMAN`/`IRR`), `BUG-P1-007` Live Migration, `V10-SEC-ROTATE`, Physical Devices & Independent Human Approval:** **`BLOCKED`**.
