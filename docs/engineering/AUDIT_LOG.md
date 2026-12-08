# Audit log

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Authoritative chronological history: [root SECURITY_GATE_000.md](../../SECURITY_GATE_000.md). Preserve all entries. Stages 001–002: public signing claims and credential metadata, locked pricing/auth. 003: treatment finance and partial edits. 004: outbox retention and ownership. 005: auth boundary/cache scope. 006–008: encryption for snapshots/backup/attachments/consents, phone/calls, outbox. 009: owner recovery archive. 010: read-only identity conflict preview. 011: lease and Firebase revocation. 012: staff credential generation validation; eight files changed in code commit cd2856c9c02c886796b8ecb29c34190f1a6b6a05. Last proven 78/78 exact c222e8002002b30c49beaca39117b8dd65ebaadd (CI 48179889936). Stage 012 CI 48180648712 failed; inspect exact job logs and repair before further feature changes. Documentation baseline created after stage 012; no clinical data modified by source commits.

For every next continuation append UTC date, baseline SHA, changes, exact CI run and counts, local/browser/DB/device status, open risks, and authorization state. Never backfill guessed results.

### Continuation 012A — harness compatibility and isolation

CI 48180648712 on cd2856c9c02c886796b8ecb29c34190f1a6b6a05: **86/86 Node tests passed**, TypeScript failed TS2741 in scripts/heavy-live-e2e-suite.ts (missing credentialVersion). Build/smoke skipped. Fix: positive HTTP test sessions now require real fixture staff login, negative signed unregistered session expects 401, no production auth bypass; explicit opt-in, loopback and named minadental_test_* DB checks, current_database assertion, three role credentials from environment, and row-content hashes for selected fixture tables. This is not sufficient proof of isolation (never tunnel to production); suite remains NOT RUN, other assumptions need review. New CI pending; do not certify build or actual DB/browser/device testing. No production data touched. Next: verify current HEAD CI, then staff reset/catalog/restore race + SSE/logout and draft protection before GATE 000 exit.
