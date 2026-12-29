# MD-RC03-D Atomic Direct Receipts & Permanent Idempotency Review

- **Directive / Phase:** `MD-RC03D-ATOMIC-001` (`MD03D-ke9cgq.txt`)
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Status:** **`BLOCKED / HOLD`** (`real_patient_data_allowed = NO`, `PRODUCTION DEPLOYMENT = DISABLED`)
- **Date:** 2026-12-29

## 1. Integrated Changes (`Before → After`)

| ID | File | Before | After | Rollback |
| --- | --- | --- | --- | --- |
| `MD-DB-RECEIPT-EVENTS-001` | `supabase/proposals/rc03d_md_receipt_events.sql` | No dedicated append-only event table for direct receipts. | Proposal SQL migration defining `md_receipt_events` (`PK (clinic_id, operation_id)`, `UNIQUE (clinic_id, document_id)`, `UNIQUE (clinic_id, ledger_tx)`, `CHECK (amount_rial > 0)`, cash vs non-cash CHECK, partial unique index `md_receipt_bank_ref`, index `md_receipt_day`). **NOT applied to live Supabase.** | Drop table only in isolated env; do not run on live DB without backup/approval. |
| `MD-ATOMIC-TRANSACTION-001` / `MD-IDEMPOTENCY-ATOMIC-001` (`D01..D16`) | `src/db/clinicRepo.ts` (`upsertEntitySql`) | Direct receipts relied on generic 10-minute response cache + unlinked `financial_items`. | Adds `receiptOperation?: { id: string }` with strict token/method/bank-ref/UTC-ISO validation, `reportRial()`, Tehran `paid_day`, SHA-256 `request_digest`, `pg_advisory_xact_lock`, active patient `.for('share')` lock, `CONFLICT_RECEIPT_DOCUMENT`, atomic `INSERT INTO md_receipt_events` in the same DB tx as `ledger_entries`, and `receiptReplayed` flag. | `git revert <commit>` |
| `MD-DAILY-CASHBOX-ATOMIC-001` | `src/db/clinicRepo.ts` (`directReceiptsByDaySql`) | No gross direct-receipts-by-Tehran-settlement-day query. | Added read-only `directReceiptsByDaySql(dayKey)` returning `DIRECT_RECEIPTS_GROSS_ONLY` (`currency: 'IRR'`, `cashboxClosed: false`). | `git revert <commit>` |
| `D17..D22` | `server.ts` (`POST /api/sql/entity`) | No `X-MD-Receipt-Mode: direct-v1` route branch; relied on generic response cache. | Handles `x-md-receipt-mode: direct-v1`, gated behind `MD_DIRECT_RECEIPTS=enabled` (`503 RECEIPTS_DISABLED` by default), validates header & key consistency (`400 INVALID_RECEIPT_REQUEST`), bypasses generic response cache so auth/permissions/digest are always rechecked, sets `X-Idempotent-Replayed: true` on replay. | `git revert <commit>` (or unset `MD_DIRECT_RECEIPTS`) |

## 2. Actual Executed Commands & Results (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)

| Command / Test | Result | Status |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Exit `0`, 0 errors | **PASS** |
| `scripts/md-rc03d-direct-receipts.test.ts` (`md_rc03d_iso`, dropped after) | `D01..D16` live PG16 + `D17..D22` `server.ts` guards (see `task-3756` result) | **PASS** |
| `scripts/md-rc03c-occ.test.ts` (`md_rc03d_iso`, `--test-concurrency=1`) | `C01..C13` passed (**0** `OCC_BYPASS_WARNING`) | **PASS** |
| `scripts/md-rc03b-doc-recon.test.ts` (`md_rc03d_iso`, `--test-concurrency=1`) | `B-D01..B-D10` passed | **PASS** |
| Live HTTP e2e for `D17..D22` (real Express + auth cookie) | Source-level contract checks run only | **NOT_RUN / PENDING** |
| Live Supabase `md_receipt_events` migration & `MD_DIRECT_RECEIPTS=enabled` | Intentionally NOT applied (proposal only) | **BLOCKED (owner approval)** |
| UI payment form wiring, offline outbox `direct-v1` queue, PR #4 `mounted` CI | Pending | **NOT_RUN / BLOCKED** |
| Physical devices (`iOS 27`, Android, Windows), 50k/50k/20k perf matrix & human signoff | Not executed in this VM | **NOT_RUN / BLOCKED** |

## 3. Honest Limitations

- `directReceiptsByDaySql(dayKey)` returns **gross direct-v1 receipts only** — excludes legacy rows, checks, installments, refunds, expenses, reversals, and opening cashbox balance (`cashboxClosed: false`).
- Two independent cash receipts with different operation keys and document IDs cannot be distinguished from duplicate cash entries programmatically.
- `bank_ref` uniqueness is enforced per `(clinic_id, account_id, bank_ref)` for exact string matches without external bank/Sayadi verification.
- Legacy requests without `X-MD-Receipt-Mode: direct-v1` still follow the existing path.
