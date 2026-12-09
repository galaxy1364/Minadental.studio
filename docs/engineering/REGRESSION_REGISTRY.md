# Regression registry

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

| ID | Coverage | Script / state |
|---|---|---|
| REG-001 | Public metadata allowlist | public-release-metadata.test.mjs |
| REG-002 | Locked price preservation | treatment-price-policy.test.mjs |
| REG-003 | Finance projection/partial updates | treatment-access-policy.test.mjs |
| REG-004 | Owner-bound outbox and revision | offline-outbox-policy.test.mjs |
| REG-005 | Permission scoped cache | clinic-cache-scope.test.mjs |
| REG-006 | Vault cryptographic authenticity | clinic-vault.test.mjs |
| REG-007 | Private patient/phone/call index | private-cache-policy.test.mjs |
| REG-008 | Encrypted outbox | encrypted-outbox.test.mjs |
| REG-009 | Read-only legacy archive | legacy-recovery.test.mjs |
| REG-010 | Patient identity conflict preview | recovery-patient-plan.test.mjs |
| REG-011 | Authorization lease | clinic-session-lease.test.mjs |
| REG-012 | Staff credential generation | staff-credential-policy.test.mjs, new |

REG-001..011 = 78 Node tests verified on c222e8002002b30c49beaca39117b8dd65ebaadd. REG-012 = 8 new tests; Stage 012 CI 48180648712 failed; inspect exact job logs and repair before further feature changes. Registry identifiers are new for this repository, not copied from Dendalcare. Add integration regressions for every bug; never delete existing tests to obtain a pass.

### Continuation 012A — harness compatibility and isolation

CI 48180648712 on cd2856c9c02c886796b8ecb29c34190f1a6b6a05: **86/86 Node tests passed**, TypeScript failed TS2741 in scripts/heavy-live-e2e-suite.ts (missing credentialVersion). Build/smoke skipped. Fix: positive HTTP test sessions now require real fixture staff login, negative signed unregistered session expects 401, no production auth bypass; explicit opt-in, loopback and named minadental_test_* DB checks, current_database assertion, three role credentials from environment, and row-content hashes for selected fixture tables. This is not sufficient proof of isolation (never tunnel to production); suite remains NOT RUN, other assumptions need review. New CI pending; do not certify build or actual DB/browser/device testing. No production data touched. Next: verify current HEAD CI, then staff reset/catalog/restore race + SSE/logout and draft protection before GATE 000 exit.

## Continuation 013 — shared clinic settings transaction boundary

Verified CI 48181362816 at 8ff63e6f565fbc0e875a9e3a3acc610d1fc919d5: 86/86 Node tests, TypeScript, PWA build and fixture/static/HTTP smoke PASS. New changes: shared PostgreSQL transaction advisory lock for delete password, staff password, seed, catalog settings, snapshot restore, inventory/extended operations and legacy reminder migration; reread settings inside lock, fail closed on invalid stored settings, preserve live credential/delete-lock fields rather than importing backup security fields, avoid stale catalog partial preference replacement. Migration only clears legacy reminders after matching the captured settings version within transaction. Five new pure policy tests locally PASS (5/5, expected blobs a08ab18c1fc4de124093a9cd533564c4f1a54cb1 and 7eed654d1820582f45a383736f1f3cd7caf773f3); 91 total tests defined, new CI pending. Actual PostgreSQL transaction/concurrency and rollback tests NOT RUN. Existing broad restore path still requires full selected import/backup integrity/authorization audit; no clinical restore performed. Other settings/role write paths, logout/SSE, rate limits, drafts, historic plaintext and real browser/device tests remain open. Next: verify current HEAD CI, add isolated database concurrency tests, continue logout/SSE and draft safety. GATE 000 active; NO MERGE — NO RELEASE — NO DEPLOY.

## Continuation 014 — durable per-session revocation and authenticated SSE

Code commit 8bb12ad1df65dda393cfaf8f33475c58c59dbd2a; parent 0e25b67ae574cea1c03bebafe5c34966a9d9676f; current main remains 11cc426394bc0fdaf14b4601d63cede8e89b3126. Verified previous CI 48182034211: 91/91 Node regressions, TypeScript, PWA build and fixture/static/HTTP smoke PASS. Stage 014 CI 48247670789 started; 99 Node tests defined, exact run not yet confirmed complete.

Implemented unique per-login session IDs, DB revocation lookup on password-token authorization, idempotent POST /api/auth/staff-logout, local logout without waiting for network, unconfirmed-server-logout warning, same-session SSE close, and token/permission revalidation before each SSE frame plus 25s heartbeat. Removed actor email from revision notifications. Existing staff tokens without sessionId need new login. Delete-unlock invalidation remains UID-wide and in-memory; does not revoke other valid staff sessions. Eight new unit tests (REG-014, scripts/staff-revocation-policy.test.mjs). No independent local execution of those tests claimed.

**Migration and release blocker:** src/db/migrations/014_revoked_staff_sessions.sql exists, not applied. Table stores session ID, staff ID, expiry and revocation timestamps, not bearer tokens. Staff-password login fails closed if table unavailable. Apply only in explicitly isolated synthetic fixture DB first, verify schema and permissions and run actual concurrent auth/logout/SSE tests. Do not remove unexpired revocations. Offline logout cannot confirm server revocation; token can remain valid until expiry/password reset. Firebase logout is local, not global Firebase token revocation. Already admitted HTTP operations and distributed timing still need analysis. Retention and performance tests outstanding. No production DB access, data changes, merge or deployment.

Next: resolve actual branch HEAD, verify exact CI and repair errors; build isolated PostgreSQL integration harness with migration, independent session login/logout/reuse, password reset and permission-change SSE tests; protect RAM-only drafts and test lock/expiry; then recovery/import/rollback and Firestore parity. Maintain GATE 000 active. NO MERGE — NO RELEASE — NO DEPLOY.

## Continuation 015 — isolated PostgreSQL integration harness

Verified previous HEAD 21db0dbc0e33f408defd6b629bcffe24ca765ad9: CI 48247790803 completed successfully, all 99 Node unit regressions, TypeScript, PWA build and fixture/static/HTTP smoke. Added a distinct validation-only CI job with disposable PostgreSQL 16 service, synthetic fixture account/database, explicit CI-only environment guard, empty database assertion and minimal schema fixture. It runs the actual 014 migration twice, actual repo functions, actual Express server HTTP staff login/logout/revision, independent tokens, persistent revocation, same-session SSE EOF, concurrent catalog+password changes, rollback on rejected audit insert, permission-change SSE heartbeat and disabled staff denial. No production DB credentials or clinical rows used; child receives allowlisted environment. Six integration subtests defined (parent harness separate), not yet passed until exact CI result verified. 99 existing unit tests retained. No full schema parity, clinical restore, multi-instance SSE, Firebase, browser/device or load proof. Migration applied ONLY by the new disposable test job when executed; production migration not authorized. Local PostgreSQL/docker/psql unavailable; no local run claimed. Next: verify both CI jobs, repair any failures, then encrypted durable clinical drafts at lock/expiry; recovery and Firestore parity remain open. GATE 000 active. NO MERGE — NO RELEASE — NO DEPLOY.

## Continuation 016A — verified DB evidence and partial encrypted treatment drafts

Previous exact code HEAD b93b0a8b8c45ed4913516e8c3a435ff98113c2f2 verified by CI 48248754688: 99/99 Node tests + 7/7 integration results (six subtests and parent harness), TypeScript, PWA build and fixture/static/HTTP smoke PASS; PostgreSQL service disposable and synthetic. Job 148113637592: migration twice, independent sessions, durable logout/revocation/SSE EOF, concurrent catalog and password preservation, audit rollback, permission change and disabled staff. Job 148113637998: 99 unit tests, 0 failures. Production migration NOT applied. New code commit 223180f546e024ab4c3b9991e0d3b908c7b4ce0c: encrypted IndexedDB v5 treatment checkpoint store, per-form random ID, serialized writes and revision check, 200ms debounce, explicit close checkpoint, submission_started marker before clinical write and read-only review. REG-016: scripts/treatment-draft-policy.test.mjs, seven new unit tests, 106 unit defined + seven integration results expected. CI 48255817162 status in_progress, conclusion not available at documentation time; inspect job logs before certifying new tests.

**PARTIAL — never mark completed:** only standalone PatientsAndTreatmentsModule sheet covered. PatientDetailSheet and other clinical forms remain uncovered. No editable recovery, exact server acknowledgement/reconciliation, safe retry after failed pre-submit checkpoint, retention or deliberate deletion, final-keystroke crash/lease-expiry guarantee, browser multi-tab integration, or device proof. Current implementation blocks clinical submission on failed checkpoint and keeps submitted markers; it does not prove atomic clinical write, inventory consumption and appointment completion. Prevent closing/reopening a busy form from losing submission state; guard against stale async callbacks. Review draft visibility/financial permissions and current patient/doctor authorization before recovery. No real patient data used or changed.

Read [INCOMPLETE_WORK.md](INCOMPLETE_WORK.md) as the current mandatory open-task register. Do not remove or close its entries unless exact evidence and acceptance are recorded. Next: verify current HEAD CI, fix failures and incomplete draft lifecycle; real browser IndexedDB integration; then full clinical recovery and Firestore/API parity. No merge/deploy/release. Main remains 11cc426394bc0fdaf14b4601d63cede8e89b3126.
