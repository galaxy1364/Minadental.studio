# Release checklist — blocked

> **Mandatory current continuation lock (2026-12-11):** [MD-ENG-TRACE-001 — evidence and task ledger](CHANGE_TRACEABILITY.md). Read first; exact current HEAD, verified tests, unimplemented candidates, remaining tasks and stricter pre-push requirements take precedence over older narrative entries. All historical content is retained below.

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

- [ ] All GATE 000–005 exit evidence, P0 issues closed
- [ ] Revoke/rotate historical credentials and establish private/access-controlled repository policy
- [ ] Protected main, reviewed PR and explicit merge authorization
- [ ] Exact SHA CI green, reproducible dependency lock, full browser/DB/Firestore/device evidence
- [ ] Backup/restore and rollback drill with synthetic data
- [ ] Clinical, finance, privacy, accessibility and platform parity approval
- [ ] Actual signed APK and IPA and PWA artifacts; verify certificate/package IDs and installed version
- [ ] Staged rollout, health/smoke checks and rollback
- [ ] Explicit owner release approval, no implicit approval from feature-branch push
- [ ] Update state, audit, release incidents and handoff

NO MERGE — NO RELEASE — NO DEPLOY. Main baseline 11cc426394bc0fdaf14b4601d63cede8e89b3126; branch validation only.


## Owner-approved release-first execution (2026-12-17)
[MD-ENG-RELEASE-LOCK-001](RELEASE_EXECUTION_LOCK.md) governs prioritization, private synthetic preview, restricted beta and final publication. Existing checklist remains unchanged and unchecked until evidence. Current source version 1.2.0; release version/deployed SHA require verification.


### Continuity 073 — MD-CHG-TRACE-073 — restore entity ownership and atomic backup save
[Evidence](evidence/CONTINUITY-073.md) · [JSON](evidence/CONTINUITY-073.json). 072 documents-head exact raw audit 536/536. Focused RED first harness syntax failure preserved; behavioral RED 48/70, 21 negative scenarios failed plus parent, positive controls passed. G01 `469abaed06e4b2003614631d21595065b23b5cf9` 605/605 on eight exact raw jobs; RESTORE-001–023 PASS in PG and both bridges. Four exact product/test/fixture blobs selected; QA-only workflow selectors excluded. Permanent engineering postpush raw audit and independent human acceptance pending. Ownership/foreign or missing nonempty references and immutable backup fields/atomic audit guarded in SQL; full-schema, financial receipt/settlement/guarantee consistency, authoritative checkpoint, session fencing and UI recovery remain OPEN. GATE000 active; 0/6 accepted, B ACTIVE A/C PARTIAL D/E/F OPEN; OPEN-001..020 and prior evidence retained. No release or production access.


### Continuity 074 — MD-CHG-TRACE-074 — financial restore invariant guards
[Evidence](evidence/CONTINUITY-074.md) · [JSON](evidence/CONTINUITY-074.json). 073 documentation-head raw audit 605/605; focused behavioral RED 69/77 (seven new failures + parent), G01 `a61677fdd59861dbc216d92c57c1bc29ed312fbe` 629/629 across eight exact raw jobs, RESTORE-001..031 PG/both bridges pass, no previous test name or assertion removed. Exact two tested source/test blobs selected for engineering, QA workflow selectors excluded. Postpush CI and human acceptance pending. Scope: immutable settlement link/prefix, guarantee and financial metadata hold, same-patient/same-clinic treatment reference. Complete financial receipt/clinical linkage and restore concurrency/authoritative checkpoint/session/reconciliation remain OPEN. 0/6, B ACTIVE A/C PARTIAL D/E/F OPEN; all OPEN-001..020 preserved; no main merge, deployment or release.


### Continuity 075 — MD-CHG-TRACE-075 — financial restore ledger and period authority
[Evidence](evidence/CONTINUITY-075.md) · [JSON](evidence/CONTINUITY-075.json). 074 docs-head exact raw audit 629/629; RED 77/88 (ten new assertion failures + parent); G01 `800fc7ab2f31ad57599700ece7d38328fb6882f4` 659/659 across eight exact raw jobs, RESTORE-001..041 PASS PG and both bridges, no old test name or assertion removed. Exact two source/test blobs selected, no QA workflow selectors. Scope: ordinary receipt/deletion and cancellation history restore hold, exact financial owner, generic paid-installment hold, current authoritative finance-period locks and due/issue-month checks; cancellation insertion entity lock. Postpush CI and independent human acceptance pending. Explicit reconciliation, remaining clinical links, concurrent writers/lock ordering, authoritative checkpoint/session/recovery and physical device acceptance OPEN. All OPEN-001..020 retained; GATE000 active, 0/6, B ACTIVE A/C PARTIAL D/E/F OPEN; no release or production access.
