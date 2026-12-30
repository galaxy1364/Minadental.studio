# MinaDental — Production Readiness Matrix (`MD-PRODUCTION-READINESS-V1.0`)

- **Repository:** `galaxy1364/Minadental.studio` (**`PUBLIC`**)
- **Main SHA:** `90f2574be1654ef660a54b40ec7a2ca1b5148cc0`
- **Audit / RC Branch:** `rc/md-prod-rc1` (branched from `audit/md-audit-001` @ `6ef60849a9a3e7d40e34db71ece5d0c72c294809`, tree `d564c0d4f545484a0e7eac27b6c40a2d439edd73`)
- **Divergence (`origin/main...6ef6084`):** `0` behind / `109` ahead
- **Draft PR #5:** https://github.com/galaxy1364/Minadental.studio/pull/5
- **Timezone / Seed:** `TZ=Asia/Tehran`, `TEST_SEED=14050101`
- **Release Decision:** **`HOLD` (NO real patient data until R6 independent ChatGPT + human approval & `main` branch protection!)**

## R1–R7 Production Readiness Matrix

| MODULE | REQUIREMENT | PRIORITY | CURRENT_STATUS | DEFECT_ID | FIX_SHA | TEST_ID | TEST_RESULT | EVIDENCE_URL | REMAINING_WORK | RELEASE_BLOCKER |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Freeze | RC branch isolated, divergence verified, zero unrelated edits | P0 | **PASS** | — | `6ef6084` | `git rev-list` | `0 behind / 109 ahead` | Draft PR #5 | Merge only after R6 approval | No |
| R1 Freeze | `MD-B03-002` completion | P1 | **NOT RUN** | `MD-B03-002` | — | repo/PR search | Not found in local repo or PR #5 comments | — | Supply exact `MD-B03-002` spec/patch if external | Verify |
| R1 Release Gate | Fail-closed release workflow (`MD-008`) | P0 | **PASS** | `MD-008` | `380cc1f` | YAML review + `workflow-lock` | `continue-on-error` removed; `c2a-gate` + `needs:` added | Draft PR #5 | Verify first real non-deploying dispatch | No (pending admin branch protection) |
| R1 Governance | GitHub `main` Branch Protection | P0 | **BLOCKED** | `MD-GOV-BP-01` | — | `gh api .../branches/main/protection` | **`HTTP 404` — Branch not protected** | GitHub API | **Repo owner/admin must enable required checks (`ci-audit`, `c2a-gate`)** | **YES** |
| R2 Security | Full tracked-file secret scan (`MD-009`) | P0 | **PASS** | `MD-009` | `380cc1f` | `check-secrets.ts` | `0` secrets across `795` files (`self-test 9/9 PASS`) | Local + PR #5 | Verify Google Cloud domain/API restrictions on Firebase Web `apiKey` | No |
| R2 Security | Client bundle secret scan | P0 | **PASS** | — | `6ef6084` | `test-sec-007` | `80 dist/ files`, `0` service keys/secrets | Local | Re-run on final signed build | No |
| R2 Privacy | Zero real PII in public GitHub seed | P0 | **PASS** | — | `6ef6084` | `gate:seed-pii` | `findings=0` (`repo visibility: PUBLIC`) | GitHub API + Local | Keep all real clinic data strictly off GitHub | **Operational rule** |
| R2 Auth/RBAC | Session, JWT rejection, JTI revocation, CSRF, headers, prototype pollution | P0 | **PASS** | — | `6ef6084` | `v10-security-invariants.test.ts` | `6/6 PASS` | Local | Rotate Supabase DB password before R6 (`V10-SEC-ROTATE`) | **YES (before prod)** |
| R2 Live DB | Production Supabase password rotation & live RLS verification | P0 | **BLOCKED** | `V10-SEC-ROTATE` | — | Deferred by owner | Owner deferred rotation until right before prod | — | Rotate password + apply approved `rc03d`/`rc03e` SQL proposals on prod/staging with explicit approval | **YES** |
| R3 Storage/IDB | Mounted provider C2A/C2B + fail-closed legacy outbox (`MD-B02-001`) | P0 | **PASS** | `MD-001..007`, `MD-B02-001` | `6ef6084` | GitHub Actions C2A | **Chromium `21/21 PASS`, WebKit `21/21 PASS` (`42/42`)** | https://github.com/galaxy1364/Minadental.studio/actions/runs/52559340275 | Independent ChatGPT audit of `6ef6084` | Pending review |
| R3 Storage/IDB | `DB01–DB10` actor isolation & stale-ACK guard | P0 | **PASS** | — | `6ef6084` | `md-final-003c-db-idb.mjs` | `10/10 PASS` (Chrome) | Local | None | No |
| R3 Backup/Restore | Encrypted PG16 backup, decrypt & restore to separate DB | P0 | **PASS** | — | `6ef6084` | R3 PG16 drill (`minadental_audit` → `minadental_rc1_restore`) | Backup `709ms`, Restore **`7885ms` RTO**, `27/27` tables diff `0`, fin totals `6\|21000000` EXACT, orphans `0`, `SHA-256: 3ffe455e...0f0e1` | Local PG16 | Repeat on staging Supabase clone with larger synthetic DB | No (for local PG16) |
| R4 Domain & E2E | All 18 modules rules, FSM, fuzzy & Iranian workflows | P0 | **PASS** | — | `6ef6084` | `npm run test:audit` | `76/76 PASS` (incl. `500` fuzz trials) | Local PG16 | — | No |
| R4 Finance | Dossier isolation (`RC02`), Z-report (`RC03-A`), event-sourced plan (`RC03-F`) | P0 | **PASS** | — | `6ef6084` | `md-rc02`, `md-rc03a`, `md-rc03f` | `3/3`, `3/3`, `5/5` (incl. `10,000` seeded cases) | Local PG16 | Re-run isolated PG clone suites `MD-RC03-B/C/D/E` on `6ef6084` | Verify |
| R4 Finance Scale | Synthetic `1,000` patients / `5,000` apts / `3,000` treatments / `500` implants / `1,000` labs / `10,000` tx / `1,000` inst / `500` checks (in-memory `BigInt`) | P1 | **PASS** (in-memory model) | — | `6ef6084` | Node `BigInt` model (`seed=14050101`) | `dupesBlocked=100`, `rialInvariantDiff=0`, `elapsedMs=70` | Local | Load-test same volume directly inside PostgreSQL staging | Verify |
| R4 UI / A11y | 15 themes contrast, UI layout safety, workflow lock | P1 | **PASS** | — | `6ef6084` | `contrast`, `ui-layout`, `code-quality`, `workflow-lock` | `15/15` themes, `0` violations, `19/19` workflows | Local | — | No |
| R5 PWA Build | Non-signing Vite PWA build & manifest version lock | P0 | **PASS** | — | `6ef6084` | `npx vite build` + version check | `2.42s`, `121` precache entries; all manifests **`1.3.0 / 10700`** | Local | Signed build only after R6 approval | No |
| R5 Native Devices | Physical `iOS 27` IPA, Android APK/AAB, Windows Native | P0 | **NOT RUN** | — | — | No physical devices in VM | Not executed | — | Run real-device install/upgrade/offline/restart checks on owner devices | **YES (before R7)** |
| R6 Pilot | Private clinic pilot + real-time monitoring + ChatGPT + human sign-off | P0 | **BLOCKED** | — | — | — | Waiting on `main` branch protection, `V10-SEC-ROTATE`, independent ChatGPT audit, and owner approval | — | Complete blockers above before entering any real patient data | **YES** |
| R7 Stable Release | Public signed release | P0 | **BLOCKED** | — | — | — | Blocked by R5 & R6 | — | After successful controlled R6 pilot | **YES** |

## Shortest Safe Path to Real Clinic Pilot (Exact Remaining Tasks)
1. **Owner (GitHub Admin):** Enable Branch Protection on `main` requiring `ci-audit` and `c2a-gate` checks (`HTTP 404` currently).
2. **ChatGPT (`C01/B03` Independent Audit):** Review commit `6ef6084` + raw CI Run `52559340275` (`42/42 PASS`) + this matrix; supply `MD-B03-002` details if applicable.
3. **Owner + DevOps (Pre-Pilot DB):** Rotate Supabase DB password (`V10-SEC-ROTATE`), verify Google Cloud Web `apiKey` domain restrictions, and approve staging migration for `rc03d`/`rc03e` proposals.
4. **Owner (Physical Devices):** Test `1.3.0 / 10700` install/update/offline/restart on real Android + iPhone (`iOS 27`) + Windows (if in scope).
5. **Owner (Explicit R6 Sign-Off):** Authorize small controlled pilot with real clinic records only after steps 1–4 pass.
