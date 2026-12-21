# CONTINUITY-075 — financial restore ledger, ownership, installment and period authority
2026-12-22 · MD-CHG-TRACE-075 · source 1.2.0 · [JSON](CONTINUITY-075.json)

## Baseline
Engineering HEAD `41d3626242c1114d363e4da1a28ff98387b9eaf1` tree `1c032d3127a809aa45773cf4ad31d93817e93a45`; prior verified runtime 413256b9028e318cb6e8911f21fcac651fa23482. Main independently observed `82ef1fbb183296ae3ff603c22dc97cdcbefe3553`, diverged 38 ahead/22 behind, 300-file API limit; no full semantic/protection audit; untouched. Startup documents retrieved at exact HEAD, scoped source/evidence review; not a comprehensive historical semantic audit.

### 074 documentation-head raw audit
8 exact checkout jobs, 629/629, 0 failed/skipped/cancelled/todo. RESTORE-001..031 passed in PG and both bridge jobs.
| Job | Run | Job ID | Pass/tests | Decoded log SHA-256 |
|---|---:|---:|---:|---|
| validate | 50475872143 | 155747020637 | 257/257 | `ed09a1dc3a32d29daf4e7628b118f27ddf4f9b7b8843d5b05d75801ef190b760` |
| browser-storage-integration (chromium) | 50475872143 | 155747020810 | 32/32 | `43352c8d8752675e505ea77a9cf51f783515e76b7e98af03f61f0d5edf09ccaa` |
| browser-storage-integration (webkit) | 50475872143 | 155747020831 | 32/32 | `ff67d4e4f1e530d54d347a2ac006f6f9fa900cfb3bcb1e2060867c627b5b57f0` |
| postgres-security-integration | 50475872143 | 155747020862 | 78/78 | `5a77dd977a7c0f52cc721cbe1b09ea41a7ab8f153e4d37c0d6c49592ad8d5f49` |
| bridge (webkit) | 50475872115 | 155747020235 | 79/79 | `b097d9325950536153d89f872d4e083eb5f1fc50e9c3e36e1923dab44ad23800` |
| bridge (chromium) | 50475872115 | 155747020408 | 79/79 | `3ccc9fbe93c271282e95d3ac7a6679f83f845164eb200895dc98a2c0d1b08be1` |
| mounted (webkit) | 50475872106 | 155747020172 | 36/36 | `03ecbe8d5e4b4af2274ab252cdd4090b6bd68ba9e6a155f5eaf1901240cd86d7` |
| mounted (chromium) | 50475872106 | 155747020304 | 36/36 | `10d4ffabd74a56bc3bfee0657a42541f80609499dfa963d4507f963dab0ee501` |

## RED — disposable PostgreSQL 16, real HTTP
Test-only `317efb3c61be95360d03a9bdb79d14f7e81e2845` tree `bcfbdbbfcb15e4c056823b67ee8e45efabbe9587` test blob `396018f5f0eda7de9b5e56de86094a24edd623b7`; [run 50900343362](https://github.com/galaxy1364/Minadental.studio/actions/runs/50900343362), job 157118925192, decoded log SHA-256 `38ad324f1589421981ccc4099c1a2b644ef114721cd8e0ec7a44b6c1bd7a4daa`. Exact checkout SHA. 77/88, 11 failures (10 assertions plus parent), 0 cancelled/skipped/todo, observed exit 1. Nine negative cases returned HTTP 200 instead of 409 with unsafe state persisted; 040 positive restore lost lock. Cases:
- MD-TST-017B-C07-C2B-RESTORE-032 committed ordinary receipt cannot be rewritten by restore
- MD-TST-017B-C07-C2B-RESTORE-033 deleted financial identity cannot be resurrected through backup restore
- MD-TST-017B-C07-C2B-RESTORE-034 cancelled unknown financial identity requires reconciliation before restore
- MD-TST-017B-C07-C2B-RESTORE-035 existing financial cannot move to a different same-clinic patient
- MD-TST-017B-C07-C2B-RESTORE-036 patient-bearing financial cannot be imported with blank patient identity
- MD-TST-017B-C07-C2B-RESTORE-037 absent installment cannot become paid via generic restore
- MD-TST-017B-C07-C2B-RESTORE-038 existing pending installment paid steps cannot advance via restore
- MD-TST-017B-C07-C2B-RESTORE-039 old locked financial period cannot be escaped by moving due date and omitting lock
- MD-TST-017B-C07-C2B-RESTORE-040 unlocked financial restore succeeds while current month lock survives incoming empty list
- MD-TST-017B-C07-C2B-RESTORE-041 new financial with locked issue month cannot import into unlocked due month
All negative cases compare patient, clinic, financial rows, receipts, cancellation, checkpoint and audit before and after. Positive case checks unlocked update and exact retained lock. No assertion removed; test-only addition of 77 lines.

## G01 — exact isolated QA
`800fc7ab2f31ad57599700ece7d38328fb6882f4` tree `02d884dfe17b1eb9bd78eff7b926932d84010388`, parent RED. All 8 exact checkout raw job logs independently retrieved and audited after execution: 659/659, 0 FAIL/skip/cancel/todo. All 629 baseline TAP name occurrences retained; 30 added executions (10 distinct cases across 3 environments). RESTORE-001..041 passed PG and both bridges. Actual TypeScript, PWA build and smoke, Chromium/WebKit browser and mounted provider regression passed. No invented numeric zero exit code.
| Job | Run | Job ID | Pass/tests | Decoded log SHA-256 |
|---|---:|---:|---:|---|
| validate | 50901309584 | 157122217887 | 257/257 | `fb2ed22fd488fbb90733408af2df84af9647872dd835015dbfb72879bc0fca12` |
| postgres-security-integration | 50901309584 | 157122218158 | 88/88 | `e42606a0df4083d0d75ad035351a49a3025494b7308cd36f0bd7d1210f495b4c` |
| bridge (chromium) | 50901309634 | 157122217164 | 89/89 | `25572479ba7443d8d2965600acbec553bcead0b99b2cc4ea8309abaf2f0eca39` |
| browser-storage-integration (chromium) | 50901309584 | 157122217253 | 32/32 | `60d296b79399886f0564570a8c37b1d99b222f44eaddad76639accbc208dd073` |
| mounted (chromium) | 50901309578 | 157122216564 | 36/36 | `5879c3c4a1109105dd1b13d2ee5c90e98c14c55c653d05827df3fa1dfb5aaeca` |
| browser-storage-integration (webkit) | 50901309584 | 157122217863 | 32/32 | `80d64f468e0b313cc0ca570d626d2e571a4d5ec21a31bdf3b251a565f10f4f0e` |
| bridge (webkit) | 50901309634 | 157122218092 | 89/89 | `e9b702cca7d14f786cefdb4fbf5a86a62d5c74ba3424d97a7b06b690ab720817` |
| mounted (webkit) | 50901309578 | 157122217287 | 36/36 | `43ee67fae400a07748e6013194cd08495ea604559e21afb4f8311dc2c805476e` |

## Correction and exact selection
- Reject any same-clinic durable receipt (including delete) affecting restored financial identity; cancellation history is a restore-specific conservative reconciliation hold, not a financial reversal or a permanent tombstone for all writers.
- Match ordinary upsert owner and paid-installment advancement guard; existing clinic ownership, settlement-prefix/link, metadata and guarantee guards remain.
- Preserve exact current stored month lock list; ignore incoming restoration of month authority. Compare prior/incoming due and issue month under both separators; malformed nonempty date/lock fails closed when relevant.
- Serialize first cancellation barrier insertion with financial entity advisory lock. This is not proof of all concurrent interleavings.
- Exact source `src/db/clinicRepo.ts`: `08e19258314180f065f18ade5245cc6492943c6c` → `031a92ed195df77fa1e66b6844d88af27720ada8`.
- Exact test `scripts/security-postgres.integration.test.mjs`: `0533f41f6e0a180c47a98389e9360a9fafc6928a` → `396018f5f0eda7de9b5e56de86094a24edd623b7`.
Only these blobs selected, plus append-only engineering evidence/index records; no QA workflow changes/candidate files transferred. Expected-head non-force fast-forward, readback, and separate postpush raw audit required. This evidence is pre-push, not postpush proof.

## Remaining risks and environment
- Receipt-bearing legitimate exact restores also fail closed; explicit reconciliation/reversal/recovery workflow remains absent.
- No full coverage of malformed month keys, absent/blank dates, alternate date formats, generic writers, or complete clinical/financial/guarantee/lab links; finance-period authority is this restore path only.
- Cross-transaction interleavings, lock ordering/deadlocks, restore-vs-archive/settlement/cancellation concurrency, session fencing, authoritative pre-restore checkpoint and recovery remain unproven.
- Synthetic minimal schema, not full clinical datasets or physical Android/iOS; local checkout TLS self-signed chain (no bypass); psql/docker unavailable. Node v24.24.0 MJS and TS syntax checks succeeded; full runtime, TypeScript and CI remote only.
- All OPEN-001..020 retained, GATE000 active, 0/6 accepted; B ACTIVE, A/C PARTIAL, D/E/F OPEN; ordering B→D→E→A→C→F. No independent human acceptance, main merge, migration, production access, signing, deployment or release.
Next: exact engineering postpush raw CI audit. Then bounded RED/GREEN on complete clinical/financial linkage and cross-transaction restore/session/authoritative checkpoint/reconciliation safety with unchanged gates.
