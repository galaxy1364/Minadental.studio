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
