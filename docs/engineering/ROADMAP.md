# Roadmap and acceptance

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

| Gate | State | Required exit evidence |
|---|---|---|
| 000 Security/governance | ACTIVE, not passed | Current CI, credential lifecycle, full RBAC/Firestore/SQL, secure recovery/rollback, browser IndexedDB concurrency, draft safety, history exposure containment, 18 docs maintained |
| 001 Global shell | NOT STARTED | Single navigation, upper contextual tabs, no duplicate dock, overlay/focus/back/keyboard/safe area, RTL/dark/200%, real iOS/Android/desktop viewport E2E |
| 002 Data architecture | NOT STARTED | Explicit data ownership, schema validation/FKs, migrations, conflict handling, idempotency, audit, privacy, real DB integration |
| 003 Patients/treatment | NOT STARTED | Unified guided treatment, mandatory doctor, Palmer permanent/deciduous, compact service picker, medical/financial timeline, insurance print/share approval |
| 004 All modules | NOT STARTED | Per-module acceptance and real cross-module flows, clinical/financial correctness |
| 005 Comprehensive QA | NOT STARTED | Regression matrix, actual browser/DB/device tests, accessibility/security/performance, recovery drills |
| 006 Controlled release | BLOCKED | Explicit approval; protected branch PR, signed real native binaries, verified PWA deployment, rollback and health checks |

Current next actions in order: CI on latest HEAD; fix all failures; credential reset/restore race + logout/SSE invalidation and rate limits; durable encrypted drafts + expiry UX; recover only selected validated records with backup and conflict review; run isolated browser/DB tests; complete full security audit and close P0 blockers; approve shell only after gate evidence.

## Continuation 013 — shared clinic settings transaction boundary

Verified CI 48181362816 at 8ff63e6f565fbc0e875a9e3a3acc610d1fc919d5: 86/86 Node tests, TypeScript, PWA build and fixture/static/HTTP smoke PASS. New changes: shared PostgreSQL transaction advisory lock for delete password, staff password, seed, catalog settings, snapshot restore, inventory/extended operations and legacy reminder migration; reread settings inside lock, fail closed on invalid stored settings, preserve live credential/delete-lock fields rather than importing backup security fields, avoid stale catalog partial preference replacement. Migration only clears legacy reminders after matching the captured settings version within transaction. Five new pure policy tests locally PASS (5/5, expected blobs a08ab18c1fc4de124093a9cd533564c4f1a54cb1 and 7eed654d1820582f45a383736f1f3cd7caf773f3); 91 total tests defined, new CI pending. Actual PostgreSQL transaction/concurrency and rollback tests NOT RUN. Existing broad restore path still requires full selected import/backup integrity/authorization audit; no clinical restore performed. Other settings/role write paths, logout/SSE, rate limits, drafts, historic plaintext and real browser/device tests remain open. Next: verify current HEAD CI, add isolated database concurrency tests, continue logout/SSE and draft safety. GATE 000 active; NO MERGE — NO RELEASE — NO DEPLOY.

## Continuation 014 — durable per-session revocation and authenticated SSE

Code commit 8bb12ad1df65dda393cfaf8f33475c58c59dbd2a; parent 0e25b67ae574cea1c03bebafe5c34966a9d9676f; current main remains 11cc426394bc0fdaf14b4601d63cede8e89b3126. Verified previous CI 48182034211: 91/91 Node regressions, TypeScript, PWA build and fixture/static/HTTP smoke PASS. Stage 014 CI 48247670789 started; 99 Node tests defined, exact run not yet confirmed complete.

Implemented unique per-login session IDs, DB revocation lookup on password-token authorization, idempotent POST /api/auth/staff-logout, local logout without waiting for network, unconfirmed-server-logout warning, same-session SSE close, and token/permission revalidation before each SSE frame plus 25s heartbeat. Removed actor email from revision notifications. Existing staff tokens without sessionId need new login. Delete-unlock invalidation remains UID-wide and in-memory; does not revoke other valid staff sessions. Eight new unit tests (REG-014, scripts/staff-revocation-policy.test.mjs). No independent local execution of those tests claimed.

**Migration and release blocker:** src/db/migrations/014_revoked_staff_sessions.sql exists, not applied. Table stores session ID, staff ID, expiry and revocation timestamps, not bearer tokens. Staff-password login fails closed if table unavailable. Apply only in explicitly isolated synthetic fixture DB first, verify schema and permissions and run actual concurrent auth/logout/SSE tests. Do not remove unexpired revocations. Offline logout cannot confirm server revocation; token can remain valid until expiry/password reset. Firebase logout is local, not global Firebase token revocation. Already admitted HTTP operations and distributed timing still need analysis. Retention and performance tests outstanding. No production DB access, data changes, merge or deployment.

Next: resolve actual branch HEAD, verify exact CI and repair errors; build isolated PostgreSQL integration harness with migration, independent session login/logout/reuse, password reset and permission-change SSE tests; protect RAM-only drafts and test lock/expiry; then recovery/import/rollback and Firestore parity. Maintain GATE 000 active. NO MERGE — NO RELEASE — NO DEPLOY.
