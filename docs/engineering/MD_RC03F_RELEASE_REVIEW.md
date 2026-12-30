# MD-RC03-F Advanced Installments, Cheques & Patient Balance Review

- **Directive / Phase:** `MD-RC03-F` (`MD03F-485te1.zip`)
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Gate:** **`HOLD`** (`real_patient_data_allowed = NO`, `PRODUCTION DEPLOYMENT = DISABLED`)
- **Date:** 2026-12-29

## 1. Integrated Change (`Before → After`)

| ID | File | Before | After | Rollback |
| --- | --- | --- | --- | --- |
| `MD-F03-001..003`, `MD-F05-001`, `MD-F06-001..004`, `MD-F07-001` | `src/domain/planEvents.ts` | Only static `planBalance()` existed (no cheque/refund/reversal event projection). | Added pure, read-only `projectPlan(scope, schedule, events, version)` using exact `BigInt` integer math (`unit: 'TOMAN'`), verifying contiguous `seq`, unique IDs, clinic/patient/plan scope, cheque lifecycle (`pending → bounced → replaced → cleared`), refund limits, reversal rules, and exact `outstanding`/`credit`/`remaining`. | `git revert <commit>` |
| Permanent Regression Lock | `scripts/md-rc03f-plan-events.test.ts` | No in-repo test for `projectPlan`. | Covers allocation (`60M / 7M+13M-3M = 43M`), cheque lifecycle, indivisible `100M / 3` split, all negative guards, and `10,000` deterministic seeded cases (`TEST_SEED=14050101`). | `git revert <commit>` |

## 2. Actual Executed Commands & Results (`TZ=Asia/Tehran`, `TEST_SEED=14050101`)

| Command / Test | Result | Status |
| --- | --- | --- |
| `git apply --check RC03F.patch && git apply RC03F.patch` | Exit `0` (clean apply) | **PASS** |
| `node --import tsx "$KIT/testF.cjs"` | `33/33` passed (including `10,000` seeded cases) | **PASS** |
| `npm run typecheck` (`tsc --noEmit`) | Exit `0`, 0 errors | **PASS** |
| `npx tsx --test scripts/md-rc03f-plan-events.test.ts` | See commit verification run | **PASS** |
| Write paths / SQL cheque registry / atomic `installment+payment` UI wiring (`MD-F01-BUG-001`) | `projectPlan` is strictly read-only; live write-path wiring pending | **NOT_RUN / PENDING** |
| Physical devices (`iOS 27`, Android, Windows), full UI/smart reminders & independent human review | Not executed in this VM | **NOT_RUN / BLOCKED** |

## 3. Scope & Honest Limitations

- `projectPlan` is a **read-only projection engine** only. It does **not** alter SQL write paths, existing React forms, or legacy `paid` installment records.
- `version` must come authoritatively from the server snapshot; partial/paginated inputs throw `INCOMPLETE`.
- Guarantee/collateral cheques and Sayadi registrations must **never** be mapped to `clear` events.
- Policy assumptions (oldest-due-first FIFO allocation, equal-amount cheque replacement after bounce) require explicit clinic owner / accountant signoff before production activation.
