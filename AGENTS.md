# Mandatory engineering entry point

Before any project-engineering task, including a one-word continuation, read [the universal master protocol](docs/engineering/MASTER_EXECUTION_PROTOCOL.md) from the current repository HEAD, then follow its startup, evidence, quality and continuation rules. Project-specific stricter rules remain binding. Read actual current state and open work; do not trust stale conversation summaries. This file is an instruction pointer, not a claim that CI enforcement is installed. No production deployment, merge or release without explicit authorization.

Mandatory compact handoff and latest evidence: [protocol](docs/engineering/COMPACT_HANDOFF_PROTOCOL.md) and [Continuity 021](docs/engineering/evidence/CONTINUITY-021.md). Preserve all historical records; subsequent evidence supersedes only verified status.

Latest continuation: [022](docs/engineering/evidence/CONTINUITY-022.md) and [023](docs/engineering/evidence/CONTINUITY-023.md). Read both; latest verified status supersedes pending observations.

Latest continuation: [024](docs/engineering/evidence/CONTINUITY-024.md) and [025](docs/engineering/evidence/CONTINUITY-025.md). Read both; preserve prior records.

Latest continuation: [026](docs/engineering/evidence/CONTINUITY-026.md) and [027](docs/engineering/evidence/CONTINUITY-027.md). Read both, preserve prior records.

Continuation 027 supplement: [C2A RED/GREEN](docs/engineering/evidence/CONTINUITY-027-C2A.md).


Latest continuation: [028](docs/engineering/evidence/CONTINUITY-028.md). C2A raw CI verified; mounted provider evidence pending; NOT INTEGRATED.


Latest continuation: [029](docs/engineering/evidence/CONTINUITY-029.md). Mounted provider RED candidate running; NOT INTEGRATED.


Latest continuation: [030](docs/engineering/evidence/CONTINUITY-030.md). Independent message RED and mounted CI pending.


Latest continuation: [031](docs/engineering/evidence/CONTINUITY-031.md). 030 transferred; message RED verified, GREEN pending; mounted harness H01 pending.


Latest continuation: [032](docs/engineering/evidence/CONTINUITY-032.md). Verified message fix exact integration; postpush CI pending. C2A mounted H02 pending.


Latest continuation: [033](docs/engineering/evidence/CONTINUITY-033.md). Mounted RED verified; combined GREEN candidate pending. Message final postpush bridge pending.


Latest continuation: [034](docs/engineering/evidence/CONTINUITY-034.md). C2A verified integration, postpush pending; C2B-MSG accepted within scope.


Latest continuation: [035](docs/engineering/evidence/CONTINUITY-035.md). C2A postpush accepted within scope; outbox RED candidate pending.


Latest continuation: [036](docs/engineering/evidence/CONTINUITY-036.md). C2B-OUTBOX-001..003 expected RED verified from both raw browser logs (4 PASS / 3 expected FAIL each; exit 1; no skip/cancel/todo). Conservative queue guard and positive recovery test OUTBOX-004 applied only to isolated QA candidate 166b76eeb0bb0f90fc02dc9d4bf98a0e59c1d063; three GREEN workflows in progress at observation, NOT VERIFIED or integrated. All OPEN items retained.


Latest continuation: [037](docs/engineering/evidence/CONTINUITY-037.md). G01 all eight raw logs inspected: five jobs passed, Node 225/238 (13 injected-dependency errors), mounted each 7/8 (C2A-016 failure; OUTBOX-001..004 each PASS). G02 isolated candidate 87e74a4caa2c72b11991e6c77fde3689072372f5 distinguishes empty scan from real replay, updates harness dependencies/timing and adds OUTBOX-005..007; three new workflows queued/running, NOT VERIFIED or integrated. No old assertion removed; all OPEN items retained.


Latest continuation: [038](docs/engineering/evidence/CONTINUITY-038.md). C2B-OUTBOX G02 PREPUSH_VERIFIED / APPLIED_TO_ENGINEERING exact runtime and two permanent test blobs at 079908ba5d4dad4dadc47011ae9cde75a3b65501. Eight raw logs all successful: ordinary 335/335, bridges each32/32, mounted each9/9; OUTBOX-001..007 PASS, prior C2A regressions PASS. Postpush runs 48865427046, 48865427079, 48865427008 in progress at observation; final docs-head CI also required. Scope remains conservative queue guard, not full reconciliation. All OPEN items retained.


Latest continuation: [039](docs/engineering/evidence/CONTINUITY-039.md). C2B-OUTBOX POSTPUSH_CI_VERIFIED / ACCEPTED_WITHIN_SCOPE: eight final-head raw logs, ordinary335/335, bridges each32/32, mounted each9/9; OUTBOX-001..007 PASS. C2B-RACE isolated RED candidate 4c8ad1be65ea8f3a67fadd8b60bca4b831a736a8 CI48869005700 running, actual NOT VERIFIED. Runtime unchanged; all OPEN items retained.


Latest continuation: [040](docs/engineering/evidence/CONTINUITY-040.md). C2B-RACE-001/002 RED VERIFIED both raw browser logs: each9 prior PASS,2 expected assertion FAIL,0 skip/cancel/todo. G01 candidate e5de78fc0b4955a3a66fb7e2d85e1cb9072ec202 adds provider online write lifetime guard and atomic durable encrypted queue marker, RACE-003 and fresh recovery; three isolated CI runs in progress, NOT VERIFIED or integrated. All OPEN items retained.


Latest continuation: [041](docs/engineering/evidence/CONTINUITY-041.md). RACE G01 eight raw jobs verified all PASS (ordinary336/336, bridges each32/32, mounted each11/11, RACE-001..003 PASS). G02 test-only candidate b8c488afc9cef8dcb41155695e2db830ee775c09 adds RACE-004 stale CAS/marker and RACE-005 actual transaction abort/rollback/recovery, exact runtime unchanged from G01. Three new CI runs queued/running; integration held until atomicity coverage verified. All OPEN items retained.


Latest continuation: [042](docs/engineering/evidence/CONTINUITY-042.md). RACE G02 PREPUSH_VERIFIED / APPLIED_TO_ENGINEERING at 07cb95ad6d3b3b7ce4c4eb37e2c3268041ffb84b. Eight raw jobs PASS: ordinary336/336, bridges each32/32, mounted each13/13, RACE-001..005 PASS. Exact four code/test blobs integrated; permanent CI retained. Postpush 48878942186, 48878942126, 48878942320 running; not verified. All OPEN items retained.


Latest continuation: [043](docs/engineering/evidence/CONTINUITY-043.md). RACE G02 POSTPUSH_CI_VERIFIED / ACCEPTED_WITHIN_SCOPE: eight final-head raw jobs PASS, ordinary336/336, bridge each32/32, mounted each13/13, RACE-001..005 PASS. DELETE-001..003 isolated RED candidate 9e7189362df4ae5e6aa93df2cb6b59d97afeda45 CI48880324718 queued; actual NOT VERIFIED. Engineering runtime unchanged. All OPEN items retained.


Latest continuation: [044](docs/engineering/evidence/CONTINUITY-044.md). DELETE-001..003 RED VERIFIED, Node241/244, 3 expected assertion FAIL, PG31/31 and storage each32/32. G01 candidate 7800b79da1ee2a8a038d03900e03c790b358e455 implements guarded online deletion and patient archive only after server ack, adds DELETE-004..008. Three CI runs queued; not verified or integrated. Six infrastructure packages remain, B active A/C partial D/E/F open; all OPEN items retained.


Latest continuation: [045](docs/engineering/evidence/CONTINUITY-045.md). DELETE G01 eight raw jobs GREEN (ordinary344/344, bridges each32/32, mounted each13/13; DELETE-001..008 PASS extracted). G02 test-only candidate 5665789d919864f7446a4ca6e56e68add84d9693 adds DELETE-009/010 mounted real two-step modal with synthetic admin/HTTP, delayed archive success and forbidden rejection, exact G01 runtime retained. Three CI runs in progress; not integrated. All OPEN items retained.


Latest continuation: [046](docs/engineering/evidence/CONTINUITY-046.md). DELETE G02 PREPUSH_VERIFIED / APPLIED_TO_ENGINEERING at 1d5082149e78a97ec14ad0eb55918d8f12983a88. Eight raw jobs PASS, ordinary344/344, bridges each32/32, mounted each15/15, DELETE-001..010 PASS. Exact three code/test blobs integrated, permanent workflows retained. Postpush not verified. All OPEN items retained.


Latest continuation: [047](docs/engineering/evidence/CONTINUITY-047.md). DELETE G02 POSTPUSH_CI_VERIFIED / ACCEPTED_WITHIN_SCOPE at observed HEAD 50927d339d0adc9a3c11d222063c2018d30805fe. Eight final-head raw jobs PASS: ordinary344/344, bridges each32/32, mounted each15/15; DELETE-001..010 PASS, exact three source/test blobs verified. Runtime-head ordinary run cancelled, retained; final-head run success. All OPEN items retained; durable unknown-outcome/retry guard next. No runtime change; new docs-head CI not verified.


Latest continuation: [048](docs/engineering/evidence/CONTINUITY-048.md). 047 docs-head eight raw jobs PASS, ordinary344/344, bridges each32/32, mounted each15/15. DELETE-RETRY RED 011..013 independently reproduced exact duplicate requests (249/252, expected three failures). G01 isolated candidate 8b6f0314e98a9a959b80d7d3f9572cd1b223c5e1 adds provider-lifetime target reservation and 014..016, three CI runs pending; NOT VERIFIED or integrated. Durable reload/cross-tab/server reconciliation still OPEN. All OPEN items retained.


Latest continuation: [049](docs/engineering/evidence/CONTINUITY-049.md). 048 docs-head eight raw jobs PASS 438/438. DELETE-RETRY G01 eight raw jobs PASS 444/444, DELETE-011..016 PASS; G02 mounted tests 017/018 candidate 96fd297099273a89f48b576ad5f570923989a417 pending, runtime unchanged, NOT INTEGRATED. MD-INC-049-MAIN-001: external PR3 merge changed main to 22b50451afa71dc56cc0ab1eeefd640846b781d7; protection false, rulesets empty, detailed protection GET403, release authorization/deployment unverified. No main mutation by this session; owner review and release hold. All OPEN items retained.


Latest continuation: [050](docs/engineering/evidence/CONTINUITY-050.md). 049 docs-head eight raw jobs PASS 438/438. DELETE-RETRY G02 eight raw jobs PASS 448/448; DELETE-011..018 PASS. Exact three tested runtime/test blobs applied to engineering c07daabcef7cf0cfb2a980504eea46634b932339; postpush CI pending. Provider-lifetime scope only. DELETE-DURABLE RED 019 full document reload test candidate 19cacaa951bdae9ee04f5240725207b782cdd93a, queued, NOT VERIFIED. Owner explicitly confirmed PR3 was merged by himself; incident actor uncertainty resolved, protection/deployment/release risk remains OPEN, no rollback or main change. All OPEN items retained.


Latest continuation: [051](docs/engineering/evidence/CONTINUITY-051.md). 050 final-head eight raw jobs PASS 448/448; DELETE-RETRY G02 POSTPUSH_CI_VERIFIED / ACCEPTED_WITHIN_SCOPE. Runtime-head Chromium storage cancelled, retained. DELETE-DURABLE RED 019 verified both mounted engines, actual two requests vs expected one after reload. G01 isolated candidate 1956c57bb86d490068c342d347385f9fff96791a implements encrypted scope-local target reservation, CAS, session guard, tests 020/021, CI in progress; NOT VERIFIED or integrated. Server reconciliation/cross-device/backup remain OPEN. All OPEN items retained.


Latest continuation: [052](docs/engineering/evidence/CONTINUITY-052.md). 051 docs-head eight raw jobs PASS 448/448. DELETE-DURABLE G01 eight raw jobs PASS 453/453, DELETE-019..021 PASS; G02 test-only candidate b57634002c6c2a0dfac0038ad25bcc77c0ff6cce adds mounted tests 022 abort, 023 ciphertext corruption/privacy, 024 actual second-tab transport. Runtime unchanged; three CI runs in progress, NOT VERIFIED or integrated. Same-browser/same-vault scope only; authoritative server reconciliation/cross-device/session/backup remain OPEN. All OPEN items retained.


Latest continuation: [053](docs/engineering/evidence/CONTINUITY-053.md). DELETE-DURABLE G02 eight raw jobs PASS 459/459; DELETE-019..024 PASS within same browser/vault scope. Exact five tested blobs integrated at 7c5d5299d8ac80a9b1a843554d71886cbbdf11e0; postpush CI pending. 052 docs-head WebKit storage cancelled, other jobs successful by metadata, not full raw verification. DELETE-SERVER RED candidate b54e56158a815f93fc028d2fb8c521bbe2ca52e8 adds PostgreSQL 025/026 duplicate archive and missing target; NOT VERIFIED or integrated. Server receipt/reconciliation and cross-device/session/backup remain OPEN. All OPEN items retained.


Latest continuation: [055](docs/engineering/evidence/CONTINUITY-055.md). Server RED confirmed, isolated GREEN candidate pending. Read before continuing.


Mandatory release-first lock: [MD-ENG-RELEASE-LOCK-001](docs/engineering/RELEASE_EXECUTION_LOCK.md) and [Continuity 056](docs/engineering/evidence/CONTINUITY-056.md). Read both before further engineering. No safety or publication gate waived.


Latest continuation: [057](docs/engineering/evidence/CONTINUITY-057.md), [058](docs/engineering/evidence/CONTINUITY-058.md), [059](docs/engineering/evidence/CONTINUITY-059.md). Server receipt QA verified, postpush and client wiring remain. Read before continuing.


Latest continuation: [060](docs/engineering/evidence/CONTINUITY-060.md), [061](docs/engineering/evidence/CONTINUITY-061.md), [062](docs/engineering/evidence/CONTINUITY-062.md), [063](docs/engineering/evidence/CONTINUITY-063.md). Client receipt QA verified; postpush and authoritative recovery remain open.


Latest continuation: [064](docs/engineering/evidence/CONTINUITY-064.md), [065](docs/engineering/evidence/CONTINUITY-065.md). Read-only server recovery QA verified; postpush and client recovery remain open.


Latest continuation: [066](docs/engineering/evidence/CONTINUITY-066.md), [067](docs/engineering/evidence/CONTINUITY-067.md). Client observation QA verified; postpush and reconciliation/version binding remain open.


Latest continuation: [068](docs/engineering/evidence/CONTINUITY-068.md), [069](docs/engineering/evidence/CONTINUITY-069.md), [070](docs/engineering/evidence/CONTINUITY-070.md). Versioned archive guard QA verified; postpush, client binding, mandatory version and deployment migration policy remain open.


Latest continuation: [071](docs/engineering/evidence/CONTINUITY-071.md) / [JSON](docs/engineering/evidence/CONTINUITY-071.json). 070 exact postpush 499/499; 071 isolated G02 518/518. Mandatory archive intent version+key and legacy/outbox safe rejection; engineering postpush raw audit and independent acceptance pending. No gate/package closure, main mutation or release.


Latest 071 postpush: [verified raw logs](docs/engineering/evidence/CONTINUITY-071-POSTPUSH.md) — exact engineering `f8a565a9c87a150e42d0217ecfa543cabed2e7b9`, 518/518; evidence-only successor CI separate, all gates remain open.


Latest continuation: [072](docs/engineering/evidence/CONTINUITY-072.md) · [JSON](docs/engineering/evidence/CONTINUITY-072.json). 071 docs-head raw audit 518/518; 072 patient restore G01 536/536, exact tested blobs only; engineering postpush pending. Other restore entity tenant guards and all independent acceptance/release gates remain open.


Latest 072 postpush: [verified raw logs](docs/engineering/evidence/CONTINUITY-072-POSTPUSH.md) — exact engineering `6d1f95afe15a6f280401afdf859135779c06de03`, 536/536. Evidence-only successor CI separate. All OPEN retained; remaining restore-entity ownership P0 first before broader restore, session and hold acceptance.


Latest continuation: [073](docs/engineering/evidence/CONTINUITY-073.md) · [JSON](docs/engineering/evidence/CONTINUITY-073.json). 072 docs-head 536/536; 073 isolated G01 605/605, RESTORE-001–023. Exact four tested source/test/fixture blobs selected, engineering raw postpush verification pending; remaining financial/clinical receipt integrity and restore concurrency/authoritative checkpoint/session/hold issues OPEN. GATE000 active, all OPEN retained, no release.


Latest 073 postpush: [verified raw logs](docs/engineering/evidence/CONTINUITY-073-POSTPUSH.md) · [JSON](docs/engineering/evidence/CONTINUITY-073-POSTPUSH.json) — exact engineering `ae8cee0b924b3e40328b2103a36a5b8640765fc5`, 605/605 on eight raw jobs. Evidence-only successor CI separate; all OPEN retained, no independent human acceptance or release. Next financial/clinical receipts/settlement/guarantee/hold integrity under restore.


### Continuity 074 — MD-CHG-TRACE-074 — financial restore invariant guards
[Evidence](docs/engineering/evidence/CONTINUITY-074.md) · [JSON](docs/engineering/evidence/CONTINUITY-074.json). 073 documentation-head raw audit 605/605; focused behavioral RED 69/77 (seven new failures + parent), G01 `a61677fdd59861dbc216d92c57c1bc29ed312fbe` 629/629 across eight exact raw jobs, RESTORE-001..031 PG/both bridges pass, no previous test name or assertion removed. Exact two tested source/test blobs selected for engineering, QA workflow selectors excluded. Postpush CI and human acceptance pending. Scope: immutable settlement link/prefix, guarantee and financial metadata hold, same-patient/same-clinic treatment reference. Complete financial receipt/clinical linkage and restore concurrency/authoritative checkpoint/session/reconciliation remain OPEN. 0/6, B ACTIVE A/C PARTIAL D/E/F OPEN; all OPEN-001..020 preserved; no main merge, deployment or release.


Latest 074 postpush: [verified raw logs](docs/engineering/evidence/CONTINUITY-074-POSTPUSH.md) · [JSON](docs/engineering/evidence/CONTINUITY-074-POSTPUSH.json) — 074 exact engineering `413256b9028e318cb6e8911f21fcac651fa23482` raw postpush 629/629, eight exact jobs, all TAP name multisets match QA, RESTORE-001..031 PASS PG and both bridges. POSTPUSH_CI_VERIFIED within tested scope, no independent human acceptance, no package/gate closure or release. Evidence-only successor CI separate. All OPEN retained; remaining non-settlement receipt/cancellation, generic paid-installment/financial owner, full clinical linkage and period holds, authoritative checkpoint/concurrency/session/reconciliation OPEN.


### Continuity 075 — MD-CHG-TRACE-075 — financial restore ledger and period authority
[Evidence](docs/engineering/evidence/CONTINUITY-075.md) · [JSON](docs/engineering/evidence/CONTINUITY-075.json). 074 docs-head exact raw audit 629/629; RED 77/88 (ten new assertion failures + parent); G01 `800fc7ab2f31ad57599700ece7d38328fb6882f4` 659/659 across eight exact raw jobs, RESTORE-001..041 PASS PG and both bridges, no old test name or assertion removed. Exact two source/test blobs selected, no QA workflow selectors. Scope: ordinary receipt/deletion and cancellation history restore hold, exact financial owner, generic paid-installment hold, current authoritative finance-period locks and due/issue-month checks; cancellation insertion entity lock. Postpush CI and independent human acceptance pending. Explicit reconciliation, remaining clinical links, concurrent writers/lock ordering, authoritative checkpoint/session/recovery and physical device acceptance OPEN. All OPEN-001..020 retained; GATE000 active, 0/6, B ACTIVE A/C PARTIAL D/E/F OPEN; no release or production access.


### Continuity 075 — exact engineering postpush raw audit
[Evidence](docs/engineering/evidence/CONTINUITY-075-POSTPUSH.md) · [JSON](docs/engineering/evidence/CONTINUITY-075-POSTPUSH.json). Exact engineering `4fa6e7079a2ea547352c0dac9f13333c13d55579` raw postpush 659/659, 8 exact jobs, all TAP name multisets match QA; RESTORE-001..041 PASS in PG and both bridges. POSTPUSH_CI_VERIFIED within tested scope, independent human acceptance pending, all OPEN-001..020 retained, GATE000 active 0/6 accepted; no release. Evidence-only successor CI separate. Explicit reconciliation, clinical link completeness, cross-transaction locking, authoritative checkpoint/session/recovery and device/whole-product verification remain OPEN.
