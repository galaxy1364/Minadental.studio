# Known issues — do not close without evidence

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

| ID | Priority | Issue / exit criterion |
|---|---|---|
| SEC-001 | P0 | Public historic signing credential exposure: inventory, revoke/rotate, review history/Pages artifacts; no claim resolved |
| SEC-002 | P0 | Public repo/unprotected main, old release workflow remains on main; protected PR and access policy required |
| SEC-003 | P0 | Firestore/SQL permission parity and all clinical/financial/backup/AI/audit routes unverified |
| SEC-004 | P0 | Recovery import/rollback, forgotten passphrase, old plaintext and scoped orphaned queues; no automatic deletion |
| SEC-005 | P0 | RAM-only clinical drafts at lease expiry and account switch; durable encrypted draft + tested restore |
| SEC-006 | P1 | Staff reset generation added, concurrent reset/catalog/restore, individual logout revocation, existing SSE, rate limit and production secret policy pending |
| SEC-007 | P1 | Existing hardcoded owner identity; confirm real clinic owner, avoid wrong ownership changes |
| DATA-001 | P1 | SQL FK/checks/idempotency and stale concurrent edits; actual DB integration |
| DATA-002 | P1 | Cross-tab encrypted outbox and backup/snapshot ordering, large-cache performance and unsupported legacy binary data |
| QA-001 | P0 | Real browser, DB, Firestore, physical device tests and signed binaries absent |
| UX-001 | P1 | Shell navigation duplicates, history/back, overlay focus and responsive/RTL/a11y verification |
| UX-002 | P1 | Unified patient treatment, insurance print/share, history/payment and other modules pending |

Release BLOCKED until all P0 closed and other release-critical risks reviewed. Experimental 15min offline authorization and separate passphrases must be validated with real workflow; not final policy.

### Continuation 012A — harness compatibility and isolation

CI 48180648712 on cd2856c9c02c886796b8ecb29c34190f1a6b6a05: **86/86 Node tests passed**, TypeScript failed TS2741 in scripts/heavy-live-e2e-suite.ts (missing credentialVersion). Build/smoke skipped. Fix: positive HTTP test sessions now require real fixture staff login, negative signed unregistered session expects 401, no production auth bypass; explicit opt-in, loopback and named minadental_test_* DB checks, current_database assertion, three role credentials from environment, and row-content hashes for selected fixture tables. This is not sufficient proof of isolation (never tunnel to production); suite remains NOT RUN, other assumptions need review. New CI pending; do not certify build or actual DB/browser/device testing. No production data touched. Next: verify current HEAD CI, then staff reset/catalog/restore race + SSE/logout and draft protection before GATE 000 exit.
