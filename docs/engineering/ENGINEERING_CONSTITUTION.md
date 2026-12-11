# Engineering constitution — 20 sections

> **Mandatory current continuation lock (2026-12-11):** [MD-ENG-TRACE-001 — evidence and task ledger](CHANGE_TRACEABILITY.md). Read first; exact current HEAD, verified tests, unimplemented candidates, remaining tasks and stricter pre-push requirements take precedence over older narrative entries. All historical content is retained below.

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

1. Zero context loss: verify branch and SHA; never substitute a different repo.
2. Safety first: protect clinical records and irreversible operations.
3. Independent QA and evidence; no invented tests, badges or certification.
4. Preserve historical baselines and audit trail.
5. Small guarded commits; no force pushes, no unrelated changes.
6. User-authorized feature-branch push only; no merge/release/deploy without explicit approval.
7. No real patient records in tests, logs, screenshots or public artifacts.
8. RBAC server-side, deny by default, current identity and permissions.
9. Secrets outside code and public files; revoke exposed credentials.
10. Encryption with authenticated context and separate keys, safe recovery before release.
11. Data integrity, transaction boundaries, referential integrity and idempotency.
12. No silent loss of drafts, pending edits, archived records or conflicts.
13. Permanent design lock and one common shell; do not duplicate navigation.
14. Native-like adaptive ergonomics, RTL, Vazirmatn, dark mode and accessibility.
15. Palmer clinical chart and Jalali/Persian/Toman conventions; no notation drift.
16. Unified patient treatment flow; accountable doctor, date, tooth, service and price.
17. Two-step sensitive decisions, audit logs, selectable insurance outputs.
18. Real test matrix across code, DB, browser and physical devices; distinguish each.
19. Release only signed verified artifacts, health checks and rollback plan.
20. After each iteration update state, roadmap, regression/test evidence, issues and handoff. This initial constitution is a working baseline, not a claim that prior unrelated project documents were recovered verbatim.


## MD-CHG-TRACE-014 / MD-AUD-REG-014 — Continuity 014 (2026-12-11)

Independent QA verified branch HEAD e3a2fa981453c52d7074cb68243f4b1da00c2975 and [CI 48777442623](https://github.com/galaxy1364/Minadental.studio/actions/runs/48777442623) SUCCESS. Raw TAP and checkout SHA verified: MD-TST-TRACE-014-001 Node 224/224 (149956871263); -002 PostgreSQL/HTTP/SSE 26/26 (149956870800), C06-001 ok 22; -003 Chromium 32/32 (149956871393); -004 WebKit 32/32 (149956871039). 314/314, zero fail/skip/cancel/todo. MD-TST-TRACE-014-005 exact sorted name multisets matched previous CI 48775228218 in each job; no missing or added names. Repeated runs not additive. MD-AUD-CI-012-001 still OPEN: Node20 action warnings in all jobs. No new local test execution.

MD-AUD-REG-014: compared f3c57e341f14bdd3723c6c77cdc6106a040b1b83 to e3a2fa981453c52d7074cb68243f4b1da00c2975 (16 commits ahead, 51 changed paths reported); three modified existing test scripts: browser 72 additions/2 deletions, PostgreSQL 108/4, standalone flow 2/2. Exact file line multisets independently compared; eight removed lines are setup/fixture/HTTP-call lines, none contain direct assert calls. Not proof of assertion semantic equivalence, full historical coverage or unchanged input behavior. Continue review. Browser blob a5c9e09a5965c15ba7a3ffbf7b6292ddc570274e; SQL blob eb90198fe725b029a10daa8abc3ceadfb4322008; standalone flow blob fac51af68d6c7426764d8e06f8c893a4ef9a9786.

MD-BLK-014-001: local git ls-remote attempted for exact security branch, failed DNS (Could not resolve host: github.com); Node 22.16.0 available, no psql found. Connector reads remain available. C07 NOT IMPLEMENTED / NOT RUN. Reviewed current browser and SQL harnesses: browser uses actual React components and encrypted IndexedDB but fixture ClinicContext/identity/remote callbacks; C06 SQL uses actual authenticated API/PG and socket loss with in-memory marker/confirmation callbacks. Next obtain full isolated checkout, combine harnesses on same loopback origin with disposable PG and actual authenticated staff session, real financial UI confirmation and real recovery path, exact marker through reload and vault unlock; selectively destroy downstream socket after upstream 200 for settlement and review, independently assert one payment, one audit, exact canonical balance refresh and no duplicate submit, in both engines. Fail closed if fixture boundaries are mistaken for full application E2E. No unverified code pushed. Read all remaining engineering records; partial inspection only. 20 OPEN items retained, 0/6 package exits, GATE 000 active, 001..005 not fully accepted, 006 blocked. Production migration 019 not applied; physical devices, heavy/master, 55 categories and release not verified. Main/production untouched. Docs-only evidence update, rollback by reviewed revert.

MD-ENG-HANDOFF-014 — permanent owner mandate reiterated in Continuity 013/014: at the end of EVERY engineering response, including failure, blocker, or no change, write a complete, visible, standalone copy-ready textual handoff (not only a copy button, link or short summary). Increment continuity number; include repository, branch, exact last observed HEAD, runtime/test SHAs, version/build status, cumulative history, actual change/test IDs, commits, CI/job evidence, applied/unapplied status, limitations, all open work, exact next actions and permanent rules. Preserve history and also record engineering changes in GitHub under applicable gates; GitHub remains authoritative. Never fabricate evidence or abandon verified fixes; independent QA and patient/financial safety override shortcuts. User on phone, request computer only if essential. ZERO CONTEXT LOSS — NO FAKE PASS — NO UNTRACKED CHANGE — NO ABANDONED VERIFIED FIX — NO UNVERIFIED APPLICATION PUSH — NO FORCE PUSH — NO UNAUTHORIZED MERGE — NO UNSAFE RELEASE — NO UNAUTHORIZED DEPLOY.


## MD-ENG-MASTER-019 — universal supplemental execution protocol

Mandatory startup for every engineering turn: read [MASTER_EXECUTION_PROTOCOL.md](MASTER_EXECUTION_PROTOCOL.md) from actual current HEAD; root AGENTS.md points to it. Universal 55-category matrix, real evidence IDs, RED/GREEN, pre/postpush integration, historical reconciliation, automated gate requirements and recursive handoff. Project-specific stricter rules remain. This is documentation only, not implementation of automated enforcement or new runtime testing. Preserve CONTINUITY-018 and all OPEN items.


## MD-ENG-HANDOFF-COMPACT-001 / MD-CHG-TRACE-021

Read [COMPACT_HANDOFF_PROTOCOL.md](COMPACT_HANDOFF_PROTOCOL.md) and [CONTINUITY-021.md](evidence/CONTINUITY-021.md) before continuing. Owner-authorized compact presentation only; full evidence and all prior rules retained. C07-B postpush CI verified within scope; full balance/UI still open.
