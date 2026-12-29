# MD-RC02 Release Review & Dossier Isolation Audit

- **Directive / Phase:** `RC02 → RC03` (`MinaDental-RC02-79tkxq.zip`)
- **Branch / PR:** `feat/v6-track-b-integration` → PR #4 (unmerged)
- **Overall Release Status:** **`BLOCKED / HOLD`** (`real_patient_data_allowed = NO`)
- **Date:** 2026-12-29

## 1. Summary of Integrated RC02 Fixes

Manually integrated from `RC02.patch` (never force-applied; preserves all prior `DB03/DB04/DB06/DB10`, `RC01`, `FINAL-001/002/003/003B/003C`, and `V10/V12/V13` changes):

| Requirement / Test ID | Bug ID | Change ID | File | Before → After | Rollback Plan |
| --- | --- | --- | --- | --- | --- |
| `MD-RC02-D20` | Shared-phone message leak | `CHG-RC02-01` | `src/db/clinicRepo.ts` (`getPatientDossierSql`) | Queried `clinicMessages` by `targetPhone` → removed phone-only query and returns `messages: []` until messages carry an immutable `patientId` link. | `git revert <commit>` restores prior query (not recommended; reopens shared-phone leak). |
| `MD-RC02-D01..D10`, `D19..D24` | Stale/unmounted/cross-patient dossier writes | `CHG-RC02-02` | `src/context/ClinicContext.tsx` (`dossierSession`, `hydratePatientDossier`) | Used mutable refs and merged `dossier.messages` without verifying ownership or outbox state → now uses `useMemo` + `useLayoutEffect` session invalidation, per-patient `Symbol()` token, `before`/`after` `idbReadOutboxSnapshot()` guard, strict `patientId === cleanId` check on `patient` and all 5 arrays (`appointments`, `treatments`, `financials`, `labOrders`, `implants`), and stops merging `dossier.messages`. | `git revert <commit>` restores ref-based loader. |
| `MD-RC02-D17` | Empty-to-empty queue ABA race | `CHG-RC02-03` | `src/utils/clinicIndexedDb.ts` (`queueEpochKey`, `nextQueueEpochToken`, `readAllDecryptedOutboxWithEpoch`) | `idbReadOutboxSnapshot().generation` only hashed current queue items (so enqueue+ack between two reads left both snapshots `null`) → now atomically writes a fresh `queueEpoch:<owner>` marker into `SNAPSHOT_STORE` (`clinic_kv`) inside the same `readwrite` transaction as `OUTBOX_STORE` enqueue/update/remove and prefers `epoch` as `generation`. | `git revert <commit>`; schema version unchanged (reuses existing `clinic_kv` store). |

## 2. Actual Executed Commands & Results

| Command | Result | Status |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Exit code `0`, 0 errors | **PASS** |
| `npx tsx --test scripts/md-rc02-dossier.test.ts` | `3/3` passed (`D20`, `D01..D24`, `D17`) | **PASS** |
| `node scripts/md-final-003c-db-idb.mjs` (Chrome 158 real IndexedDB + AES-GCM) | `10/10` passed (`DB01–DB10`) | **PASS** |
| `npx tsx --test scripts/md-final-001-identity.test.ts` | `3/3` passed | **PASS** |
| `DATABASE_URL=postgresql://postgres:qa_only@127.0.0.1:5432/minadental_audit npx tsx --test scripts/md-final-002-pg-audit.test.ts` | `5/5` passed | **PASS** |
| `npx tsx --test scripts/md-final-003-finance.test.ts` | `3/3` passed | **PASS** |
| `npx tsx --test scripts/md-final-003b.test.ts` | `8/8` passed | **PASS** |
| `npx tsx --test scripts/v10-security-invariants.test.ts` | `6/6` passed | **PASS** |
| `npx tsx scripts/final-003c-contrast-audit.ts` | `15/15` themes passed (`badge>=6.4`, `button>=7.0`, `hover>=17.0`) | **PASS** |

## 3. Reference Kit Observations (Not Claimed as Executed in This Repo)

From `MinaDental-RC02-79tkxq.zip` README/logs (reference isolated Linux x64 run on base `90f2574`):
- `chromium-after.log`: `24/24 PASS`, `0 runtime errors` (before patch: `8/24 PASS`, `16 FAIL`).
- `webkit-before.log` / `webkit-after.log`: reported `24/24 PASS` after patch on Linux WebKit 27.2 (not real iOS 27 hardware).
- `queue.log`: `28/28 PASS` in Chromium 158.

## 4. Open Blockers Before RC03 Closure / Production Release

1. **PR #4 CI (`mounted chromium/webkit`):** Still blocked on the vault API (`activateClinicCacheScope`, `unlockClinicVault`, `hasClinicVaultHeader`) and `ClinicProvider` props (`actorUid`, `authorizedStaff`, `cacheScope`) removed in `ffb1137` (present in `8f06f6e`).
2. **Real WebKit / Linux / Physical Devices:** Real WebKit browser run in this VM, physical **`iOS 27`**, **Android**, and **Windows Native** verification are **`NOT_RUN / BLOCKED`**.
3. **Messages `patientId` Schema & Server Auth:** Dossier messages are intentionally suppressed (`[]`) until `clinic_messages` carries an authoritative immutable `patient_id` foreign key and server-side RBAC check.
4. **RC03 Financial Closure & Human Acceptance:** Unlinked receipt policy, canonical monetary unit contract (`TOMAN`/`IRR`), `BUG-P1-007` live migration (only dry-run on isolated clone), Supabase password rotation (`V10-SEC-ROTATE`), and independent human signoff remain **`BLOCKED`**.
5. **Deferred Integrations:** SMS (`M09`) and printer (`M16`) APIs remain **`DEFERRED`**.
