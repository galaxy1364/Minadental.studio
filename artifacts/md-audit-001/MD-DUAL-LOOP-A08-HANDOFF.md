# MinaDental — Dual Engineering Loop A08 Handoff Packet (Round 1)

- **Protocol:** `MD-DUAL-ENGINEERING-LOOP-V1.0`
- **Active Scope:** `MD-AUDIT-001` / `G00 REMEDIATION`
- **Branch / Draft PR:** `audit/md-audit-001` → https://github.com/galaxy1364/Minadental.studio/pull/5
- **Parent Remediation Commit:** `380cc1f7872fd192377009ace1c79eac387fe0cd` (tree `4571c4996b744221f8128a0fca151cf206cb61d7`)
- **Reference Baseline SHA:** `90f2574be1654ef660a54b40ec7a2ca1b5148cc0`
- **Historical C2A Origin Commit:** `8f06f6e` (present in local git history)
- **Release Decision:** **`HOLD`** (no direct merge to `main`, no release, no test weakening)

## A01 — Repository & Protection State
- `main` branch protection: **`HTTP 404 — Branch not protected`** (owner/admin action required).
- Draft PR #5 is open targeting `main` from `audit/md-audit-001` (commit `380cc1f`).
- GitHub Actions C2A run `52551400050` (on `d8babfa`): **`2/15 PASS`, `13/15 FAIL`** in both Chromium and WebKit.

## A02–A03 — Exact Root-Cause Diagnosis of All 13 Remaining C2A Failures

Divergence from `8f06f6e` to `HEAD`:
- `src/context/ClinicContext.tsx`: `4735` insertions/deletions block
- `src/utils/clinicIndexedDb.ts`: `1818` insertions/deletions block
- `scripts/dossier-mounted-provider.test.mjs`: `163` lines changed

The 13 failing tests in `scripts/dossier-mounted-provider.test.mjs` divide into **3 exact, non-overlapping clusters**:

| Cluster | Failing Tests (Count) | Observed Error (from Run `52551400050`) | Root Cause |
| --- | --- | --- | --- |
| **C1: Seeded Demo Patients in Initial State** | `C2A-015`, `C2A-016` (2) + affects empty-array checks across `OUTBOX`/`RACE` | Expected `[]` / `['p-latest']`; actual `['pat-1', 'pat-2', 'pat-3']` / `['pat-1', 'pat-2', 'pat-3', 'p-latest']` | `src/context/ClinicContext.tsx:648` initializes `patients` from `initial.patients`, which pulls `pat-1`, `pat-2`, `pat-3` from `src/data/defaultClinicData.ts:126,180`. `8f06f6e` returned empty arrays when locked/unauthenticated. |
| **C2: Divergent Outbox / Vault Storage Engine** | `OUTBOX-001..005`, `RACE-001..002`, `RACE-004..005` (9) + `C2B-RACE-001` (1) | `'real encrypted pending patient write required'`, queue/marker revision & generation mismatches | `scripts/dossier-mounted-provider.test.mjs` directly asserts `8f06f6e`'s `minadental_cache_v4` / `encrypted_outbox_v1` schema (`idbEnqueueOutbox(item, ownerUid, expectedScope)`, `row.revision`, `generation` CAS marker). `HEAD` uses `minadental_idb_v3` / `sync_outbox` + `queueEpoch:<owner>` (`idbEnqueueOutbox(item)`, `idbReadOutboxSnapshot()`, `idbRemoveOutboxItem(target)`, `idbBlockOutboxItem(...)`). `HEAD`'s engine passes `md-final-003c-db-idb.mjs` (`10/10 PASS`) and `md-rc02-dossier.test.ts` (`3/3 PASS`), but does NOT match `8f06f6e`'s `encrypted_outbox_v1` API/schema contract. |
| **C3: Pre-Archive Backup Gate (Fail-Closed Safety)** | `DELETE-009`, `DELETE-010` (2) | `pageerror Error: BACKUP_NOT_CONFIRMED`, `expected: 1, actual: 0` | `src/context/ClinicContext.tsx:3640-3644` requires `createBackupRef.current(...)` to return `{ serverConfirmed: true, localVerified: true }` **before** calling `deleteDocCloud('patients', id)`. The C2A harness returns `503` for backup endpoints, so `deletePatient` rightly refuses deletion. Weakening `BACKUP_NOT_CONFIRMED` is prohibited. |

## A06 — Verification Summary Already Executed on `380cc1f`
- `npx tsx scripts/phase0/check-secrets.ts`: **PASS** (`0` secrets across `792` tracked files; self-test `9/9 PASS`)
- `npm run typecheck` + all 8 Phase-0 gates: **PASS** (`EXIT=0`)
- `npm run test:audit` (PG16 isolated): **PASS** (`76/76`, incl. 500 fuzz trials)
- `npx vite build` (non-signing) + `test-sec-007`: **PASS** (`80 dist/ files`, `0` secrets)
- `md-rc02-dossier.test.ts`: **3/3 PASS**
- `md-rc03a-finance.test.ts`: **3/3 PASS**
- `md-rc03f-plan-events.test.ts`: **5/5 PASS** (incl. `10,000` seeded cases, `TEST_SEED=14050101`)
- `v10-security-invariants.test.ts`: **6/6 PASS**
- `final-003c-contrast-audit.ts`: **15/15 themes PASS**
- `md-final-003c-db-idb.mjs` (Chrome): **10/10 PASS**

## A08 — Hand-Off Items for ChatGPT Independent Review (`B01..B04`)
1. **Verify Draft PR #5 (`380cc1f`)** diff for `MD-008` (`.github/workflows/release-platforms.yml` + `qa-017b-c07-c2a-mounted.yml`) and `MD-009` (`scripts/phase0/check-secrets.ts` + `MD-TC-SEC-02` + `test-sec-007`). Confirm no bypass remains in release gating and check whether `release-platforms.yml` lines removing 5 existing legacy files (`ClinicAccessBoundary.tsx`, etc.) should be removed or formally tracked as a separate defect.
2. **Decide authoritative IndexedDB/Outbox architecture (Cluster C2)** without losing `DB01–DB10` or `RC02` `queueEpoch` guarantees:
   - Option A: Adopt `minadental_idb_v3` + `queueEpoch` as authoritative and add encrypted-at-rest outbox + revision CAS + migration preserving legacy rows, then update C2A behavioral assertions cleanly with zero test weakening.
   - Option B: Migrate `HEAD` forward to `minadental_cache_v4` / `encrypted_outbox_v1` while porting all `28` `HEAD` exports (`DB01–DB10`, `RC02`, conflicts, quarantine).
3. **Decide initial state policy (Cluster C1)**: should `ClinicContext` suppress `defaultClinicData.ts` demo patients (`pat-1..pat-3`) when an authenticated/isolated clinic scope or empty server snapshot is active?
4. **Confirm backup-before-archive contract (Cluster C3)**: keep `BACKUP_NOT_CONFIRMED` mandatory in `ClinicContext.tsx:3640-3644` and update the C2A test harness to stub a real verified backup endpoint rather than weakening production safety.

**Why NOT auto-patched in A04–A05:** Silently rewriting a `4,735`-line diverged `ClinicContext` + `1,818`-line `clinicIndexedDb` or removing `BACKUP_NOT_CONFIRMED` violates the locked protocol (`NO SILENT DATA LOSS`, `NO TEST WEAKENING`, `NO SECURITY BYPASS`). Independent architectural sign-off (`B01–B04`) + owner decision is required first.
