# MinaDental — project state

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Repository: https://github.com/galaxy1364/Minadental.studio. Branch: `security/gate-000-release-safety`. Production/main reference observed unchanged: `11cc426394bc0fdaf14b4601d63cede8e89b3126`. Last code commit recorded: `cd2856c9c02c886796b8ecb29c34190f1a6b6a05`. Documentation commit follows that commit; resolve actual branch HEAD before editing. Last previously verified full CI: `c222e8002002b30c49beaca39117b8dd65ebaadd`, [48179889936](https://github.com/galaxy1364/Minadental.studio/actions/runs/48179889936), 78/78. Stage 012 CI 48180648712 failed; inspect exact job logs and repair before further feature changes.

**Release BLOCKED.** The branch is validation-only; main's historic workflow has not been replaced by merging. No authorized production deploy or native release. Source baseline version 1.2.0/build 10241 observed at main; CI generated manifest numbers are not installed versions. No local full checkout, physical device, real DB integration or browser E2E proof for this branch. Existing public repository and old signing metadata exposure remain P0.

Current work: GATE 000; continuation 012 implements credential-bound staff sessions. Next: read latest CI and fix failures; audit credential restore/concurrency and login rate limits, SSE/logout revocation, then draft protection and browser storage integration. Legacy recovery has archive + advisory preview only; no import/rollback yet. Do not start a redesign or certify any gate until acceptance evidence is recorded.

Read [HANDOFF.md](HANDOFF.md), [ROADMAP.md](ROADMAP.md), [QUALITY_GATES.md](QUALITY_GATES.md), [KNOWN_ISSUES.md](KNOWN_ISSUES.md), [TEST_MATRIX.md](TEST_MATRIX.md), and root [SECURITY_GATE_000.md](../../SECURITY_GATE_000.md).

### Continuation 012A — harness compatibility and isolation

CI 48180648712 on cd2856c9c02c886796b8ecb29c34190f1a6b6a05: **86/86 Node tests passed**, TypeScript failed TS2741 in scripts/heavy-live-e2e-suite.ts (missing credentialVersion). Build/smoke skipped. Fix: positive HTTP test sessions now require real fixture staff login, negative signed unregistered session expects 401, no production auth bypass; explicit opt-in, loopback and named minadental_test_* DB checks, current_database assertion, three role credentials from environment, and row-content hashes for selected fixture tables. This is not sufficient proof of isolation (never tunnel to production); suite remains NOT RUN, other assumptions need review. New CI pending; do not certify build or actual DB/browser/device testing. No production data touched. Next: verify current HEAD CI, then staff reset/catalog/restore race + SSE/logout and draft protection before GATE 000 exit.
