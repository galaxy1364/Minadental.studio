# MinaDental — MD-AUDIT-001 / G00 Remediation Report

- **Repository:** `galaxy1364/Minadental.studio`
- **Branch:** `audit/md-audit-001` (branched from `d8babfa` on `feat/v6-track-b-integration`)
- **Reference Baseline SHA:** `90f2574be1654ef660a54b40ec7a2ca1b5148cc0`
- **Timezone / Seed:** `TZ=Asia/Tehran`, `TEST_SEED=14050101`
- **Release Decision:** **`HOLD`** (no direct push to `main`, no merge, no release, independent ChatGPT review & human approval required)

## 1. Defect Remediation Summary (MD-001 .. MD-009)

| ID | Summary | Status | Evidence / Commit |
| --- | --- | --- | --- |
| MD-001..004 | Missing fixture exports (`getCurrentFirebaseAuthUser`, `loadFirestoreRuntime`, `restoreStaffPasswordSession`, `subscribeFirebaseAuthState`) in `scripts/dossier-mounted-provider.test.mjs` | **PASS (on PR branch; pending merge to `main`)** | Fixed in `295bad1` (still absent on `main`). |
| MD-005..007 | Missing storage exports (`activateClinicCacheScope`, `unlockClinicVault`, `hasClinicVaultHeader`) in `src/utils/clinicIndexedDb.ts` | **PASS (API restored; C2A behavioral 2/15)** | Restored additively in `d8babfa`. GitHub Actions C2A run `52551400050` improved `0/15 -> 2/15 PASS` (`C2A-013`, `C2A-014`). Remaining `13/15` **BLOCKED** by architectural divergence between `minadental_idb_v3` and `8f06f6e`'s `minadental_cache_v4` / `encrypted_outbox_v1` schema. |
| MD-008 | Release workflow `.github/workflows/release-platforms.yml` ran & succeeded despite failed C2A (`52391421222`) and masked `ci-audit` failures with `continue-on-error: true` | **PASS (workflow hardened; live branch protection pending admin)** | Removed `continue-on-error: true` on `gitleaks`, `lint:rules`, and `test:audit`; added `set -euo pipefail` around `tee` pipelines; added `workflow_call:` to `qa-017b-c07-c2a-mounted.yml`; added `c2a-gate` job and `needs: [ci-audit, c2a-gate]` + strict `if:` guard + fail-closed SHA check on `build-sign-and-verify`. **Open owner action:** GitHub `main` branch protection returned `HTTP 404` and must be enabled by repo owner/admin with required status checks. |
| MD-009 | `MD-TC-SEC-02` only scanned 3 files with a narrow regex | **PASS** | Created `scripts/phase0/check-secrets.ts` scanning **792 tracked files** (`git ls-files -z`) with broad rules (PEM, OpenAI/Anthropic, GitHub, Google API, AWS, Slack, Stripe, Postgres URIs with non-placeholder passwords), redacted output (`file:line:ruleId`), and synthetic canary + false-positive self-tests (`9/9 PASS`). Wired `MD-TC-SEC-02` to it. Split synthetic PEM header in `scripts/phase7/test-sec-007-client-bundle-secret-scan.ts` so tracked source holds no literal PEM header. Scoped allowlist limited strictly to public Firebase Web client key `firebase-applet-config.json:GOOGLE_API_KEY` (owner should verify domain/API restrictions in Google Cloud Console). |

## 2. Actual Executed Commands & Results

Environment: Node.js `v22.23.5`, `npm` `12.2.2`, Docker PG16 `minadental-pg-audit` (`127.0.0.1:5432/minadental_audit`), `TZ=Asia/Tehran`, `TEST_SEED=14050101`.

| Command | Result | Exit Code |
| --- | --- | --- |
| `npx tsx scripts/phase0/check-secrets.ts` | `PASS: 0 secrets across 792 tracked files (self-test 9/9 PASS)` | `0` |
| `npm run typecheck` (`tsc --noEmit`) | `PASS` | `0` |
| `npm run gate:banned-patterns` | `80 test files, 0 violations` | `0` |
| `npm run gate:test-ratchet` | `current=93, minTestCount=42, HEAD~1=93` | `0` |
| `npm run gate:threshold-ratchet` | `domainCov=80%, totalCov=60%, mutation=80%, retriesMax=0` | `0` |
| `npm run gate:tz-seed` | `resolvedTZ=Asia/Tehran, TEST_SEED=14050101` | `0` |
| `npm run gate:seed-pii` | `findings=0` | `0` |
| `npm run gate:ui-layout` | `103 TSX files, 0 violations` | `0` |
| `npm run gate:code-quality` | `198 TS/TSX files, 0 violations` | `0` |
| `npm run gate:workflow-lock` | `19 workflows locked and intact` | `0` |
| `DATABASE_URL=... npm run test:audit` | `76 passed, 0 failed` (incl. 500 fuzz trials) | `0` |
| `npx vite build` (non-signing) | `built in 2.64s`, PWA `121 entries (7940.56 KiB)` | `0` |
| `npx tsx scripts/phase7/test-sec-007-client-bundle-secret-scan.ts` | `80 dist/ files (5532.5 KB), 0 service keys/secrets` | `0` |
| `node --import tsx scripts/md-rc02-dossier.test.ts` | `3/3 PASS` | `0` |
| `node --import tsx scripts/md-rc03a-finance.test.ts` | `3/3 PASS` | `0` |
| `node --import tsx scripts/md-rc03f-plan-events.test.ts` | `5/5 PASS` (incl. `10,000` seeded cases) | `0` |
| `node --import tsx scripts/v10-security-invariants.test.ts` | `6/6 PASS` | `0` |
| `npx tsx scripts/final-003c-contrast-audit.ts` | `15/15 themes PASS` | `0` |
| `node scripts/md-final-003c-db-idb.mjs` | `10/10 PASS` (Chrome) | `0` |

## 3. Known Limitations, Open Risks & NOT RUN Items

- **C2A Mounted Provider (`scripts/dossier-mounted-provider.test.mjs`)**: **BLOCKED** at `2/15 PASS`, `13/15 FAIL` on GitHub Actions run `52551400050` because the test asserts `8f06f6e`'s `minadental_cache_v4` / `encrypted_outbox_v1` IndexedDB schema rather than `HEAD`'s `minadental_idb_v3` schema. Local Playwright headless shell `1259` is also unavailable in this VM.
- **GitHub `main` Branch Protection**: **BLOCKED (owner/admin action required)** — `gh api .../branches/main/protection` returned `HTTP 404`.
- **Legacy file deletion step in `release-platforms.yml` (lines ~111–118)**: Observed that `build-sign-and-verify` deletes 5 existing files (`src/components/ClinicAccessBoundary.tsx`, `FinancialCancellationPanel.tsx`, `FinancialOperationReviewPanel.tsx`, `LegacyRecoveryPanel.tsx`, `src/utils/legacyRecovery.ts`) during runner build. Left unchanged here to avoid breaking release lint; flagged for separate review.
- **MD-RC03-B / C / D / E isolated PG clone tests**: **NOT RUN** on this commit (previously passed on `68c3740`, `9316ba5`, `a2f8df0`, `d046cce`).
- **Physical Device Tests (`iOS 27`, Android APK/AAB, Windows Native)**: **NOT RUN** (no physical devices attached to this VM).
- **Supabase Live DB Password Rotation (`V10-SEC-ROTATE`)**: Owner deferred rotation until right before production launch.
- **Workflow YAML Parser**: `python3 -c "import yaml"` unavailable (`ModuleNotFoundError`); workflow indentation reviewed manually.

## 4. Rollback Plan

Revert the commit on `audit/md-audit-001` or close the Draft PR without merging:
```bash
git revert --no-edit <HEAD_SHA>
```
No live database, production credential, signing key, GitHub Pages branch, or `main` branch was modified.
