# MD-ENG-TRACE-003 — implementation and evidence register

This register indexes history without replacing the existing 18 engineering records. Status is scoped; green CI is not complete product acceptance. Last update 2026-12-11 / Continuity 007.

| Change ID | Evidence / identity | Disposition |
|---|---|---|
| MD-CHG-016Z-007 | f3c57e341f14bdd3723c6c77cdc6106a040b1b83; CI 48763645592, 48765043054 277/277 | previously integrated and CI verified in bounded scope |
| MD-CHG-TRACE-002 | e5c12871cdc92ed95c5c4084eae2c5f25fb214c1; CI 48766553558 277/277 | documentation rule applied |
| MD-AUD-017A | 5b308af78fe77d13068d99340fa96d0f2cca28b7; CI 48767145350 277/277 | audit recorded, findings tracked |
| MD-CHG-017B-C01 | 8f59f55a1dabb4a942748a4b492972a58d28d386; RED 3/10 GREEN 10/10 | superseded by cumulative C04; tests integrated in 9edb2aa56942206bdb59a7914f8276f35cfa440c |
| MD-CHG-017B-C02 | d3cb79c18f491494eff68a1c9c4d7ef972355944; CI 48768750239 287/287 | superseded by cumulative C04; code/tests integrated in 9edb2aa56942206bdb59a7914f8276f35cfa440c |
| MD-CHG-017B-C03 | f0171447105da6a777372fdba9c919126836eab8; CI 48769856913 288/288 | superseded by cumulative C04; code/tests integrated in 9edb2aa56942206bdb59a7914f8276f35cfa440c |
| MD-CHG-017B-C04 / MD-CHG-017B-005 | 9edb2aa56942206bdb59a7914f8276f35cfa440c; prepush CI 48770481780 303/303 | integrated bounded slice; exact postpush CI pending; no release |

Older stages before 016Z remain in HANDOFF.md, TEST_MATRIX.md, AUDIT_LOG.md, REGRESSION_REGISTRY.md and CHANGE_TRACEABILITY.md. Their individual integration disposition still requires historical inventory; do not claim all prior work reconciled. 016Z initial/B/C candidates retained, latest C supersedes earlier variants, 016Z-007 integrated. Do not apply superseded versions again.

## Exact prepush source tree
3e808cd825e3c46bff7b84c3eeb54b20e5ed0821

| Path | Verified Git blob |
|---|---|
| src/db/schema.ts | 6cef0af849eb4abea2d7bb549f5c14bfda913462 |
| src/db/clinicRepo.ts | 021ee57f09c5b75aa150902296ea90fbb1894b2a |
| server.ts | cafbb4b685724c35233b7c1786905eb1c3bc8988 |
| src/utils/sqlSyncClient.ts | e86016ef13e9b449d47a7aa2f264697d65833b4f |
| src/context/ClinicContext.tsx | f84132dceeca79380801059cfe2202972619d7f1 |
| src/lib/standaloneSettlementFlow.mjs | 677c3787bdc0010fcbd51f81ecde3d1b4b6c2d62 |
| scripts/standalone-settlement-flow.test.mjs | fac51af68d6c7426764d8e06f8c893a4ef9a9786 |
| scripts/security-postgres.integration.test.mjs | db574f79e1ae4850e0a8fc97cf1bc66836a41b7b |
| src/modules/FinanceAndRemindersModule.tsx | 52140ad2e1fc43d2031ccc9b8a5b46b29a98d023 |
| src/db/migrations/019_settlement_operation_identity.sql | 4f2644d2e26b8bf1106f029fef3d1e9d7a3e4ce5 |
| scripts/settlement-correlation.test.mjs | 27434a1b2608b31051126477c71a369ed18d350e |
| src/lib/standaloneSettlementRecovery.mjs | 602d90719b3085a5c6464d5d5a2c9220fdad033f |
| scripts/standalone-settlement-recovery.test.mjs | 8c6ac963ec039a421f9b32970825d8c037ff92b4 |

## Evidence and remaining gate
Raw logs: [Node 224](https://github.com/galaxy1364/Minadental.studio/actions/runs/48770481780/job/149933037652), [SQL 25](https://github.com/galaxy1364/Minadental.studio/actions/runs/48770481780/job/149933038149), [Chromium 27](https://github.com/galaxy1364/Minadental.studio/actions/runs/48770481780/job/149933038302), [WebKit 27](https://github.com/galaxy1364/Minadental.studio/actions/runs/48770481780/job/149933038216). Commands/environment in candidate workflow qa-017b-c04.yml and C01..C04 manifest/readmes; C01-001..010 and C04-001..015 named tests preserved; C03 SQL scenario covers eight controls. No sum of repeated runs. MD-TST-017B-005-TREE exact tree comparison PASS. MD-TST-017B-005-POSTCI pending. MD-TST-017B-005-E2E full recovery UI/API/DB NOT RUN. MD-TST-017B-005-DEVICE NOT RUN. Production migration NOT APPLIED. Full historical integration reconciliation NOT COMPLETE. No release. See INCOMPLETE_WORK and INFRASTRUCTURE_CLOSURE.


## MD-CHG-017B-005 / MD-AUD-HISTORY-008 — Continuity 008 (2026-12-11)

Exact post-push CI [48771197306](https://github.com/galaxy1364/Minadental.studio/actions/runs/48771197306) on ad69a81a9a111844bc00fa5283884404eaca1da8 SUCCESS: 224/224 Node (149935477547), 25/25 PostgreSQL/HTTP/SSE incl parent (149935476951), 27/27 Chromium (149935477216), 27/27 WebKit (149935477281), 303/303, zero fail/skip/cancel, raw logs independently read; typecheck/build/smoke pass. MD-TST-017B-005-POSTCI PASS; application 9edb2aa56942206bdb59a7914f8276f35cfa440c APPLIED / POSTPUSH_CI_VERIFIED within scope. Not full E2E or release. [Historical ancestry inventory](HISTORICAL_INTEGRATION_AUDIT.md): 56 actual linked ancestor commits checked, no claim of feature completeness. [C05 candidate](candidates/017B-C05/README.md) extends actual browser storage tests by five per engine, fixture review boundary; expected 313; runtime pending. Apply tested exact source after gates, preserve old tests. All OPEN-001..020 and 0/6 packages retained. Repeat cumulative handoff. No main/merge/deploy/release or production migration.


## MD-CHG-017B-006 / MD-AUD-REG-009 — Continuity 009 (2026-12-11)

C05 exact prepush CI [48772114856](https://github.com/galaxy1364/Minadental.studio/actions/runs/48772114856) 313/313 PASS: 224 Node (149938634104), 25 PostgreSQL/HTTP/SSE incl parent (149938633712), 32 Chromium (149938634267), 32 WebKit (149938634073), 0 fail/skip/cancel. All four raw logs checked, same tree 7f93861fb5fe2e358aa602d49e1b2fb9b178e090 and browser test blob a5c9e09a5965c15ba7a3ffbf7b6292ddc570274e. Each C05-001..005 passed in both real browser engines. Production recovery helper and real encrypted IndexedDB exercised with synthetic review callbacks, NOT full real UI/API/DB E2E. Exact candidate tree reproduced and test file integrated as 29fc874ae932103060329ef77e9bc7a9ea2c3941; no runtime source change, ordinary CI already runs the file. Postpush CI pending. MD-TST-017B-006-TREE and BLOB PASS. Historical regression file inventory: all 18 named scripts found, 17 referenced in ordinary CI, 25/25 .test.mjs scripts in ordinary CI. Heavy live E2E not in ordinary CI, remains NOT RUN; master certification suite not automatically executed. Presence and suite invocation do not prove preservation of each historical assertion or requirement. All OPEN-001..020 retained, 0/6 packages accepted; no production migration/release/deploy/merge. Next exact postpush evidence, historical test-level diff and end-to-end recovery with real API. Repeat cumulative handoff.


## MD-CHG-017B-006 / MD-CHG-017B-C06 — Continuity 010 (2026-12-11)

Exact post-push [CI 48772597898](https://github.com/galaxy1364/Minadental.studio/actions/runs/48772597898) on d4691e0e3ce52b15f39d3599049373194ea3224f: 313/313 PASS (224 Node job 149940283479, 25 PostgreSQL/HTTP/SSE incl parent 149940283149, 32 Chromium 149940283425, 32 WebKit 149940283603), zero fail/skip/cancel, raw four logs checked. TypeScript/PWA/build/smoke success. C05-001..005 pass in both browsers; test integration commit 29fc874ae932103060329ef77e9bc7a9ea2c3941 now APPLIED / POSTPUSH_CI_VERIFIED within scope. C06 [candidate](candidates/017B-C06/README.md) adds real loopback HTTP connection drop after upstream successful settlement AND review; production helpers, real authenticated Express and disposable PG16, local marker/confirmation callbacks in memory (not browser). Tests verify retained exact marker, one payment, one audit, blocked resubmit, repeated review, no local projection. Expected 314 results, actual C06 NOT VERIFIED. No application change; all OPEN-001..020, 0/6 accepted, release blocked. Historical inventory 56 ancestor commits and 25/25 .test.mjs scripts in CI; historical assertion/feature audit still incomplete. Repeat cumulative handoff.


## MD-CHG-017B-007 / MD-AUD-REG-011 — Continuity 011 (2026-12-11)

C06 exact prepush [CI 48773726702](https://github.com/galaxy1364/Minadental.studio/actions/runs/48773726702) SUCCESS; raw logs independently checked: 224/224 Node (149944121913), 26/26 PostgreSQL/HTTP/SSE incl parent (149944122279), 32/32 Chromium (149944122308), 32/32 WebKit (149944122276), total 314/314, zero fail/skip/cancel. TypeScript/build/smoke successful. All four runners emitted tree 84d8c9a66783cecec8049c96fa0f64ca67c4f709 and browser-independent SQL test blob eb90198fe725b029a10daa8abc3ceadfb4322008. MD-TST-017B-C06-001 PASS: actual loopback HTTP socket destruction after successful upstream settlement AND review; production helpers + authenticated Express + synthetic PostgreSQL, in-memory local marker and confirmation callback; one payment, one review audit, no duplicate submit, exact marker held then closed. Not full browser/UI/API/DB E2E or actual devices. Exact test source scripts/security-postgres.integration.test.mjs reconstructed and verified, commit e111a5f74c5819e7de9f22f22380ae85b44fb1de; permanent CI already runs this file. No runtime application changes. MD-TST-017B-007-TREE/BLOB PASS; postpush CI pending.

MD-AUD-REG-011: compared raw TAP Subtest names from verified baseline CI 48765043054 to C06 CI 48773726702, separate engine/job sets. Node 199 -> 224, SQL 24 -> 26 incl parent, Chromium 27 -> 32, WebKit 27 -> 32. No missing baseline subtest names, 37 additional results, total 277 -> 314. Initial parser incorrectly matched zero names and was discarded; corrected extraction /# Subtest: (.+)$/ yielded nonempty exact counts. This is test-name retention evidence only, not assertion-level semantic equivalence, not every historical release or complete feature acceptance. Historical 56 ancestor commits and 25/25 test.mjs references retained; heavy/master suites not verified. All OPEN-001..020 and 0/6 package exits remain. Next exact postpush CI and combined browser+actual API/DB recovery; complete balance synchronization, safe cancellation, legacy reconciliation/reversal and other package B gaps. No production migration, merge, deployment, signing or release. Repeat cumulative handoff.


## MD-CHG-TRACE-012 / MD-AUD-CI-012-001 — Continuity 012 (2026-12-11)

Independent ChatGPT QA verified exact branch HEAD 3dc8705d008962330c613196352d9943a07e4d58 and [postpush CI 48775228218](https://github.com/galaxy1364/Minadental.studio/actions/runs/48775228218), completed SUCCESS, four raw logs checked. MD-TST-TRACE-012-001 Node 224/224 (149949279197); -002 PostgreSQL/HTTP/SSE 26/26 incl parent (149949279740), C06-001 explicitly ok 22; -003 Chromium 32/32 (149949279821); -004 WebKit 32/32 (149949279698). All four checkout logs show exact SHA; total 314/314, fail/skip/cancel/todo 0. MD-CHG-017B-007 test integration e111a5f74c5819e7de9f22f22380ae85b44fb1de is APPLIED / POSTPUSH_CI_VERIFIED within scope. Permanent SQL test blob independently fetched eb90198fe725b029a10daa8abc3ceadfb4322008. MD-TST-TRACE-012-005: compared per-job raw TAP name multisets against prepush 48773726702; 224,26,32,32 exact matches, zero missing or extra names in each job. Name retention only, not historical assertion-level equivalence. Repeated runs not additive. This is independent verification of existing execution, not a fresh local or device run. Runtime baseline 9edb2aa56942206bdb59a7914f8276f35cfa440c unchanged by this documentation-only task.

MD-AUD-CI-012-001 OPEN: each job log warns actions/checkout@v4 and actions/setup-node@v4 target deprecated Node 20 and are forced to run on Node 24. Audit supported pinned action upgrades and reproducibility separately; do not alter workflow without verified regression. C07 next planned, NOT IMPLEMENTED / NOT RUN: combined real production UI + encrypted persistent browser storage + authenticated API + disposable PostgreSQL, drop HTTP response after successful settlement and separately after successful review; reload, exact retained marker, explicit two-stage confirmation, block duplicate submission, authoritative balance refresh, one payment and one review audit; Chromium and WebKit, synthetic data only. No closure of OPEN-001..020; 0/6 infrastructure exits; GATE 000 active, GATE 001..005 not fully accepted, GATE 006 blocked; production migration 019, physical devices, heavy/master, 55-category completeness and signed release not verified. No main merge/deploy/release. Documentation follow-up only; rollback via reviewed non-force revert if needed. Preserve all previous entries, including obsolete pending states as historical evidence. Read exact HEAD and all engineering records in next conversation; repeat cumulative handoff.
