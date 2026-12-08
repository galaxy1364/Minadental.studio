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
