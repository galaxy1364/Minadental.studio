# Mandatory incomplete-work register — ZERO CONTEXT LOSS

Updated 2026-12-09 · GATE 000 / Continuation 016A. All rows OPEN or PARTIAL. Passing isolated tests do not automatically close a requirement. Never delete this history; record closing evidence, exact commit/run, remaining exceptions and approval. Read this file before any continuation. Code HEAD at writing 223180f546e024ab4c3b9991e0d3b908c7b4ce0c; documentation commit follows. Resolve current HEAD from GitHub before editing.

| ID | Status / priority | Unfinished work and acceptance evidence required |
|---|---|---|
| OPEN-001 | OPEN P0 | Current CI: verify exact HEAD both jobs, actual counts, fix regressions. 106 unit tests defined + 7 integration results expected; previous 99+7 confirmed. |
| OPEN-002 | PARTIAL P0 | Draft coverage: standalone treatment sheet only. Add PatientDetailSheet, other treatment/clinical forms and cross-module handoff. Test each real browser flow. |
| OPEN-003 | OPEN P0 | Draft retry and lifecycle: prevent close/reopen during submit/checkpoint; failed pre-submit write must allow safe retry without losing form; stale async/session callbacks cannot affect new form; preserve latest durable revision. Test lock/expiry/reload/tab closure and network interruption, clearly show unsaved state; no guarantee of last keystroke. |
| OPEN-004 | OPEN P0 | Draft recovery: explicit selection, correct owner/permission/patient/doctor, compare current server record and revision, permission redaction; editable recovery only if safe, two-step sensitive confirmation; submission_started needs server reconciliation and idempotency, never auto replay; retention/discard policy and safe tests. |
| OPEN-005 | OPEN P0 | Atomic authoritative clinical save: treatment + inventory + appointment and finance integrity; no false success on optimistic or rejected write; idempotency across retry and tabs; actual API/DB tests. |
| OPEN-006 | PARTIAL P0 | Legacy archive/export and identity preview exist; selectable import, complete clinical/reference validation, conflict resolution, verified pre-restore backup, transactional rollback, recovery drill still absent. Existing broad restore path audit. |
| OPEN-007 | OPEN P0 | Forgotten vault passphrase, key recovery, old plaintext v2/v3/v4/other stores, permission-changed orphan queues, controlled migration and verification; never silently delete. |
| OPEN-008 | OPEN P0 | Actual browser IndexedDB vault/queue/draft/migration concurrency, failure/quota, cross-tab ownership/replay, stale responses, cache hydration and save ordering, mobile performance. Test Chromium and WebKit. |
| OPEN-009 | PARTIAL P0 | Staff revocation migration and selected SQL/HTTP/SSE tests passed in isolated PG16. Production migration not applied. Full DB schema parity, multi-instance SSE, already admitted HTTP requests, Firebase global revocation, secure secrets, retention, role/reset/restore races and load tests pending. |
| OPEN-010 | OPEN P1 | Login rate limit: trusted proxy policy, identifier normalization, concurrent attempt reservation, bounded map/distributed limits, generic errors, abuse tests and password policy. |
| OPEN-011 | OPEN P0 | SQL and Firestore parity: read/write permissions on every route, finance/lab/implant/inventory/AI/backup, old mirrors and client persistence, sensitive server fields, no cross-role data leakage; real tests. |
| OPEN-012 | OPEN P0 | Historic public signing material and source/history/Pages exposure: inventory, rotation/revocation, access policy; public repo and unprotected main unresolved. Do not repeat secrets or purge history without review. |
| OPEN-013 | OPEN P0 | Clinical offline authorization policy: experimental 15min lease needs workflow acceptance, explicit warning, no lost drafts or silent action failure; scope includes owner/role/permissions; server recheck and actual device tests. |
| OPEN-014 | OPEN P1 | Data model and operational integrity: complete FK/checks, audit, duplicate file numbering, transaction consistency, pagination, outbox, dependency reproducibility. GATE 002 full scope pending. |
| OPEN-015 | OPEN P0 | Global shell GATE 001: single navigation and contextual top tabs, no duplicate dock, history/back, modal/focus, dark/RTL/zoom/safe area, adaptive layout, touch/keyboard/assistive tech; actual platform acceptance. Not started. |
| OPEN-016 | OPEN P0 | GATE 003 patients/treatment: unified guided workflow, mandatory doctor, Palmer permanent/deciduous, compact services, handwriting/typing/voice, red debt, dated history/financial ledger, selected insurance print/share with letterhead, seal and signature; two-step sensitive confirmation. Not started beyond scoped security patch. |
| OPEN-017 | OPEN P0 | GATE 004: appointments, finance, lab, implant, stock, staff, communications, AI, settings, dashboard and all other modules; feature and cross-module acceptance. Not started. |
| OPEN-018 | OPEN P0 | GATE 005: complete regression suite, real Chromium/WebKit, actual SQL/Firestore and real iPhone/Android tests, accessibility/performance/security and rollback. Existing tests not complete certification. |
| OPEN-019 | BLOCKED P0 | GATE 006: actual native APK/IPA build/sign/install and PWA release proof; protected PR and explicit user approval; staged rollout and rollback. No merge/release/deploy. |

## Prior verified evidence

CI 48248754688 on b93b0a8b8c45ed4913516e8c3a435ff98113c2f2 completed success: 99 unit + 7 integration results, zero failed, TypeScript/Vite and fixture/static HTTP smoke PASS. 7 integration results include parent harness; six concrete scenario groups. Not production DB or device certification. Stage 016A new code 223180f546e024ab4c3b9991e0d3b908c7b4ce0c: CI 48255817162 status in_progress, conclusion not available at documentation time; inspect job logs before certifying new tests.

## Continuation rule

After each iteration update PROJECT_STATE, ROADMAP, TEST_MATRIX, REGRESSION_REGISTRY, AUDIT_LOG, KNOWN_ISSUES, HANDOFF and this register. Append failures, blocked actions and open acceptance criteria; never mark partial work done merely because code was pushed. NO MERGE — NO RELEASE — NO DEPLOY.
