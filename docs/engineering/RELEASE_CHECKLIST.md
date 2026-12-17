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
