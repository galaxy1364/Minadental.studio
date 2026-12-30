# MD-RC03-A / RC03-B Financial Integrity & Release Review

- **Directive / Phase:** `MD-RC03-A / RC03-B` (`MD03-7e54xe.zip`)
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Status:** **`RED / HOLD`** (`real_patient_data_allowed = NO`)
- **Date:** 2026-12-29

## 1. Branch & Base Metadata

- **Base HEAD before RC03-A:** `70f658487d7bd5aa35f88746a54a77e421944f3a` (`tree: b20a0f574bfb677c29268aa0be2d275a88a20ec6`)
- **Divergence vs `origin/main`:** `0` behind / `97` ahead (before this commit)
- **Patches status:** `01.patch`–`06.patch` were already integrated in prior commits (`FINAL-001`, `FINAL-002`, `FINAL-003`, `FINAL-003B`, `RC01`, `RC02`) and were NOT double-applied. `07.patch` was manually integrated without conflict loss.

## 2. Changes Integrated in RC03-A

| Requirement / Test ID | Bug / Area | File | Before → After | Rollback Plan |
| --- | --- | --- | --- | --- |
| `RC03-01..03` | Invalid Jalali installment due dates | `src/domain/planBalance.ts` | Regex-only check allowed `1405-07-31` and `1405-12-31` → now validated with `isValidJalaliKey()` while keeping leap year `1403-12-30` valid. | `git revert <commit>` |
| `RC03-04`, `RC03-07`, `RC03-08` | Unnormalized / invalid Z-report date filters | `src/db/clinicRepo.ts` (`getDailyCashboxZReportSql`) | Empty/invalid dates or Persian digits were not strictly validated → now applies `toAsciiDigits()` and throws `INVALID_REPORT_DATE` when `!isValidJalaliKey(cleanDate)`. | `git revert <commit>` |
| `RC03-05`, `RC03-06`, `FIN-31` | Daily reconciliation falsely returned `0` diff & mixed storage units | `src/db/clinicRepo.ts` (`FullClinicReconciliationDto`, `getFullReconciliationSql`) | Returned `0n` for `cashboxDiff`/`receivableDiff` on daily scope and read raw ledger sums without `reportRial()` → now adds `reconciliationScope: 'ALL_TIME' | 'DAILY_NOT_COMPARED'`, returns `null` (never fake `0`) for daily diffs, and applies `reportRial()` consistently across ledger and per-patient reconciliation rows. | `git revert <commit>` |

## 3. OCC_BYPASS_WARNING Investigation (All 11 Warnings in `MD03/after.log`)

- Source location: `src/db/clinicRepo.ts:1763–1773`.
- Root cause: All 11 `[OCC_BYPASS_WARNING]` warnings in the kit's `after.log` (`p0`, `p1`, `p2`, `p2`, `i0`, `ck`, `ck`, `repeat`, `repeat`, `ref`, `ref`) occur when `upsertEntitySql` updates an existing financial row without `expectedUpdatedAt` while `STRICT_OCC !== 'true'`.
- Status: **OPEN (NOT flipped globally yet)** — enabling `STRICT_OCC=true` before auditing/updating every client/offline caller to pass `expectedUpdatedAt` risks breaking live sync flows. Tracked as a required `RC03-B` hardening task.

## 4. Actual Executed Commands & Results

| Command | Result | Status |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Verified (see task output) | **PASS** |
| `scripts/md-rc03a-finance.test.ts` (PG16 `minadental_audit`, `TZ=Asia/Tehran`, `TEST_SEED=14050101`) | `3/3` passed (`RC03-01..08` + mandatory 60M/6×10M + 4th payment reversal) | **PASS** |
| `scripts/md-rc02-dossier.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-002-pg-audit.test.ts` | `5/5` passed | **PASS** |
| `scripts/md-final-003-finance.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-003b.test.ts` | `8/8` passed | **PASS** |

## 5. Open Blockers / Not Run (Honest Status)

1. **`RC03-004` / `RC03-005` / `RC03-006` full end-to-end DB+UI:** Sayadi official external API query, hardware POS late-response drill, and daily-vs-ledger true range comparison (`DAILY_NOT_COMPARED`) remain **`BLOCKED / NOT_RUN`**.
2. **`OCC_BYPASS_WARNING` strict enforcement (`STRICT_OCC=true`):** Requires updating all client callers to send `expectedUpdatedAt` first.
3. **PR #4 CI (`mounted chromium/webkit`):** Still blocked on vault API removed in `ffb1137`.
4. **Physical device verification (`iOS 27`, Android, Windows):** **`NOT_RUN / BLOCKED`** (cannot be replaced by Linux WebKit/Chromium).
5. **Accounting & Human Signoff:** Historical storage unit verification (`TOMAN` vs `IRR`), `BUG-P1-007` live migration, Supabase password rotation (`V10-SEC-ROTATE`), and independent human approval remain **`BLOCKED`**.
