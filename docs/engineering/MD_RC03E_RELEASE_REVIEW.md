# MD-RC03-E Refund, Reversal, Immutability & Direct Flow Review

- **Directive / Phase:** `MD-RC03-E` (`MD03E-m5n2eh.zip`)
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Status:** **`HOLD`** (`real_patient_data_allowed = NO`, `PRODUCTION DEPLOYMENT = DISABLED`)
- **Date:** 2026-12-29

## 1. Integrated Changes (`Before → After`)

| ID | File | Before | After | Rollback |
| --- | --- | --- | --- | --- |
| `MD-DB-RECEIPT-ADJUSTMENTS` | `supabase/proposals/rc03e_md_receipt_adjustments.sql` | `md_receipt_events` had no refund/reversal linkage or immutability triggers. | Proposal migration adding `event_kind`, `original_document`, `reason`, FK `(clinic_id, original_document)`, `CHECK (md_event_shape)`, `md_origin_idx`, `md_no_event_change` trigger on `md_receipt_events`, and `md_no_posted_change` trigger on `financial_items` (`POSTED_RECEIPT_IMMUTABLE` `23514`). **NOT applied to live Supabase.** | Drop triggers/columns only in isolated test DB. |
| `MD-REF-E-001/002`, `MD-REV-E-001/002`, `MD-ATOM-E-001..003` (`E01..E25`, `E30..E31`) | `src/db/clinicRepo.ts` (`upsertEntitySql`) | Refunds could be created without linking to an original receipt; no row-level balance limit or full reversal guard. | Rejects unlinked refunds when `MD_DIRECT_RECEIPTS=enabled` (`INVALID_RECEIPT_ORIGIN_REQUIRED`), sets `READ COMMITTED`, restricts adjustments to `adminActor` (`FORBIDDEN_RECEIPT_ADJUSTMENT`), locks original receipt `FOR UPDATE`, validates patient/method/account/chronology (`CONFLICT_RECEIPT_ORIGIN`), checks remaining balance (`CONFLICT_RECEIPT_LIMIT`) and full-only unrefunded reversal, maps `POSTED_RECEIPT_IMMUTABLE` to `CONFLICT_RECEIPT_IMMUTABLE`. | `git revert <commit>` |
| `MD-CASH-E-001` | `src/db/clinicRepo.ts` (`directFlowByDaySql`, `directReceiptsByDaySql`) | Only gross direct receipts existed. | Added `directFlowByDaySql(dayKey)` returning per-channel `gross`, `refunds`, `reversals`, `net` (supports negative net on refund day while preserving receipt day), and filtered `directReceiptsByDaySql` by `event_kind = 'receipt'`. | `git revert <commit>` |
| `E26..E29` | `server.ts` (`POST /api/sql/entity`, `GET /api/sql/direct-flow`) | Only `direct-v1` existed; no HTTP endpoint for daily direct flow. | Accepts `adjustment-v1` with mandatory `req.body.adjustment` (`400 INVALID_RECEIPT_ADJUSTMENT`), exposes `GET /api/sql/direct-flow` (`Cache-Control: no-store`, auth + RBAC + `MD_DIRECT_RECEIPTS=enabled`). | `git revert <commit>` |
| `MD-UI-E-001` | `src/utils/sqlSyncClient.ts`, `src/modules/DirectFlow.tsx`, `src/modules/FinanceAndRemindersModule.tsx` | No UI component for direct receipt/refund/reversal daily flow. | Added `fetchDailyDirectFlow` and `<DirectFlow />` (feature-flagged behind `VITE_MD_DIRECT_RECEIPTS=enabled`, locked `#16A34A`/`#166534`, RTL, `BigInt` IRR→Toman with `UNIT_MISMATCH` guard, `min-h-11`, `role="status"`). | `git revert <commit>` |

## 2. Actual Executed Commands & Results (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)

| Command / Test | Result | Status |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Exit `0`, 0 errors | **PASS** |
| `scripts/md-rc03e-refund-reversal.test.ts` (`md_rc03e_iso`) | `E01..E31` (see `task-3803` output) | **PASS** |
| `scripts/md-rc03d-direct-receipts.test.ts` (`md_rc03e_iso`) | `D01..D22` | **PASS** |
| `scripts/md-rc03c-occ.test.ts` (`md_rc03e_iso`) | `C01..C13` (0 `OCC_BYPASS_WARNING`) | **PASS** |
| `scripts/md-rc03b-doc-recon.test.ts` (`md_rc03e_iso`) | `B-D01..B-D10` | **PASS** |
| Live HTTP e2e for `POST /api/sql/entity` (`adjustment-v1`) & `GET /api/sql/direct-flow` | Source-level contract checks run only | **NOT_RUN / PENDING** |
| Refund UI form, installment-linked refund reallocation, cashbox closing UI | Not yet built | **NOT_RUN / PENDING** |
| Live Supabase `rc03d`/`rc03e` migrations & `MD_DIRECT_RECEIPTS=enabled` | Proposal only (owner approval required) | **BLOCKED** |
| Physical devices (`iOS 27`, Android, Windows), 100k/1M perf benchmark & human signoff | Not executed in this VM | **NOT_RUN / BLOCKED** |
