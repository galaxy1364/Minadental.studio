# MD-RC03-B Financial Integrity & Document-Level Reconciliation Review

- **Directive / Phase:** `MD-RC03B-FINANCIAL-INTEGRITY` (`MD03B-duj1mh.zip`) → Next: `RC03-C`
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Status:** **`HOLD`** (`real_patient_data_allowed = NO`)
- **Date:** 2026-12-29

## 1. Integrated Changes (`Before → After`)

| ID | File | Before | After | Rollback |
| --- | --- | --- | --- | --- |
| `MD-FIN-RECON-001` (`B-D01..B-D10`) | `src/db/clinicRepo.ts` (`cashReportCte`, `DueDocumentReconciliationResult`, `reconcileDueDocumentsSql`) | No document-level reconciliation function existed in SQL repo (only aggregate sums). | Added read-only `reconcileDueDocumentsSql(dateKey)` reconciling every active document due on `dateKey` individually against `ledger_entries` (`1010`, `1200`, `5010`), catching equal-and-opposite errors (`B-D07`), wrong patient IDs (`B-D08`), unlinked cash lines (`B-D09`), and missing ledger entries (`B-D10`). Returns `MATCHED_DOCUMENTS`, `MISMATCH`, or `NOT_COMPARED`. | `git revert <commit>` |
| `FIN-10`, `FIN-17`, `FIN-25`, `FIN-26`, `FIN-31` | `src/db/clinicRepo.ts` (`getDailyCashboxZReportSql`, `getFullReconciliationSql`) | Used raw `kind` and `NOT LIKE '%"lastInstallmentReceiptId":%'` instead of parsing `[MINADENTAL_FIN_META]:` `subType` tag. | Both queries now share `cashReportCte` / `cash_view` (excluding `installment`, `credit_usage`, `shift_close`, `pos_transfer` from cash movement and classifying `subType = 'refund'` as `refund`). | `git revert <commit>` |

## 2. Actual Executed Commands & Results (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)

| Command / Test | Result | Status |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Exit `0`, 0 errors | **PASS** |
| `scripts/md-rc03b-doc-recon.test.ts` on isolated PG16 clone `md_rc03b_iso` (dropped cleanly after) | `B-D01..B-D10` (`10/10` assertions passed) | **PASS** |
| `scripts/md-rc03a-finance.test.ts` (PG16 `minadental_audit`) | `3/3` passed | **PASS** |
| `scripts/md-rc02-dossier.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-002-pg-audit.test.ts` | `5/5` passed | **PASS** |
| `scripts/md-final-003-finance.test.ts` | `3/3` passed | **PASS** |
| `scripts/md-final-003b.test.ts` | `8/8` passed | **PASS** |
| Legacy 4 failures noted in `MD03B/README.txt` | Still tracked as separate legacy contract items | **FAIL (known)** |
| `OCC_BYPASS_WARNING` strict enforcement (`STRICT_OCC=true`) | 11 warnings remain open until all client callers send `expectedUpdatedAt` | **OPEN / BLOCKED** |
| API/UI wiring of `reconcileDueDocumentsSql` & Unassigned Receipts UI page | Not yet wired to HTTP route or React screen | **NOT_RUN / PENDING** |
| Physical devices (`iOS 27`, Android, Windows), 50k/50k/20k perf matrix & human signoff | Not executed in this VM | **NOT_RUN / BLOCKED** |

## 3. Scope & Honest Limitations

- `reconcileDueDocumentsSql(dateKey)` verifies **current ledger effects of financial documents selected by `due_date_key`**. It is **not** a settlement-day cashbox statement, bank reconciliation, or historical status reconstruction.
- `mismatchIds` is capped at 100 IDs.
- Append-only triggers on `ledger_entries` and `financial_items` remained **enabled** on `minadental_audit`; tamper simulation (`B-D07..B-D10`) ran strictly inside an ephemeral cloned database (`md_rc03b_iso`) guarded by `/(_iso|_synthetic|_tmp)$/` and dropped immediately after.
- No production database changes, merges to `main`, or fake approvals were performed.
