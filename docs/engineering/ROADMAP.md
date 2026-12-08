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
