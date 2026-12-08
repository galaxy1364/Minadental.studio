# Release and validation incidents

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

INC-001: prior public master signing bundle and misleading native claims; current branch sanitized new metadata, historical exposure and rotation remain open. INC-002: previous CI failures on 9f1e33f... (AI ctx reference), 5dd0f09... (vault never type) and 93f6a67... (implicit any) recorded in SECURITY_GATE_000.md; later successful 60/60 CI 48178804645 confirms repaired integrated branch. No release incident closure inferred from Node tests alone. INC-003: actual native build/signing not proven; release block remains. Record exact SHA/run, root cause, correction, regression, evidence and explicit close date. No production deploy from this branch.

### Continuation 012A — harness compatibility and isolation

CI 48180648712 on cd2856c9c02c886796b8ecb29c34190f1a6b6a05: **86/86 Node tests passed**, TypeScript failed TS2741 in scripts/heavy-live-e2e-suite.ts (missing credentialVersion). Build/smoke skipped. Fix: positive HTTP test sessions now require real fixture staff login, negative signed unregistered session expects 401, no production auth bypass; explicit opt-in, loopback and named minadental_test_* DB checks, current_database assertion, three role credentials from environment, and row-content hashes for selected fixture tables. This is not sufficient proof of isolation (never tunnel to production); suite remains NOT RUN, other assumptions need review. New CI pending; do not certify build or actual DB/browser/device testing. No production data touched. Next: verify current HEAD CI, then staff reset/catalog/restore race + SSE/logout and draft protection before GATE 000 exit.
