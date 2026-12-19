# CONTINUITY-074 — financial restore invariant guards
2026-12-19 · MD-CHG-TRACE-074 · source 1.2.0 · [JSON](CONTINUITY-074.json)

## Baseline
Engineering HEAD `b6fcdccf82d8ff8ba016b564fb629021145d5c24`, tree `4059cad6ac89232195fa6471acee970cc959e358`; prior runtime commit `ae8cee0b924b3e40328b2103a36a5b8640765fc5`. Readback of latest HEAD at selection matches. Main independently observed `ac3ea273c2f72ca82c51faf22ce32c5d3b7e4d42` (26 ahead / 20 behind, diverged, API 300-file limit; no complete semantic or branch-protection audit). Main untouched. Required startup records retrieved and scoped source/evidence review performed; no claim of full historical semantic review.

### 073 evidence-only successor raw audit
All 8 exact checkout logs successful, 605/605, zero fail/skip/cancel/todo. RESTORE-001..023 in PG and both bridge jobs.
| Job | Run | Job ID | Pass/tests | Decoded log SHA-256 |
|---|---:|---:|---:|---|
| bridge (chromium) | 50339737477 | 155288773147 | 71/71 | `a6fbb7537a5961f04f45857fc6d556d97065a4811df728c56d0070a88ffdb221` |
| bridge (webkit) | 50339737477 | 155288773888 | 71/71 | `2eeb6d6c688342688f2f8bfa4eb65115bf577209fa56b9b559931bbd7a14e82e` |
| postgres-security-integration | 50339737566 | 155288804931 | 70/70 | `52d984541a6a0bc9bc6dfa32af4de4b434d524e18ea5e61f89fd1b280a5ec5f1` |
| validate | 50339737566 | 155288805449 | 257/257 | `1dee1cf9bbee2fddffaf75b143ba423d463e1236d71edbfb919a18baa39af832` |
| browser-storage-integration (chromium) | 50339737566 | 155288805623 | 32/32 | `668ca1b9b6caea8932f57a5bfdca695ddb70fab28345a7c48ffcb678618ecb8e` |
| browser-storage-integration (webkit) | 50339737566 | 155288805842 | 32/32 | `016670104a531da0932a617ce0ae2ab416b71fec608c845345c4721866febf9c` |
| mounted (webkit) | 50339737548 | 155288773435 | 36/36 | `e3c91b3f6125d6b3de27f1a2821c041c003d8995bb90bbc69082c0587d89f0c6` |
| mounted (chromium) | 50339737548 | 155288774061 | 36/36 | `37c11bb2dd425b91609b19bdb710f79a74db2b9353b607c858e60503e268024b` |

## RED — focused disposable PostgreSQL 16, real HTTP
`232edb19770114e0bc9065e6bf84f958fbe2a321` tree `79f94974233589052c52affce437821315ca3a7e`, test blob `4b2a80ab6c76863339359437205a3e1f534d8686`. [Run 50474678137](https://github.com/galaxy1364/Minadental.studio/actions/runs/50474678137) · job 155743302575 · decoded log SHA-256 `fbdcbe3353f367f5748be06011fc2164c00b039c8e346be56c89b2909999e78b`.
69/77, 8 FAIL (seven negative cases plus parent), zero skips/cancels/todo, observed process exit 1. Exact checkout SHA. Existing source unchanged, test-only branch. All seven returned HTTP 200 instead of 409; checkpoint and audit persisted with unsafe mutation.
- RESTORE-024: committed installment became pending and settlement metadata removed.
- RESTORE-025: receipt-bound payment amount 120 → 1.
- RESTORE-026: reserved settlement payment ID inserted without receipt.
- RESTORE-027: held guarantee pending → returned.
- RESTORE-028: guarantee amount 120000 → 1.
- RESTORE-029: linked clinical treatment metadata lost.
- RESTORE-030: new financial linked to a clinical treatment of another patient.
No production data; exact raw extracts and hashes in JSON. Command `node --import tsx --test scripts/security-postgres.integration.test.mjs`.

## G01 — exact isolated QA
`a61677fdd59861dbc216d92c57c1bc29ed312fbe` tree `5ca45b50923e51a580482a79bc8eda2a64fe8671`; parent RED. All 8 job logs independently read, exact checkout SHA and 629/629 with 0 fail/cancel/skip/todo. RESTORE-001..031 pass in PG and both bridges, 24 new executions (8 distinct cases across 3 environments). All old TAP names retained with zero missing; old test source preserved exactly, only additions. Positive RESTORE-031 confirms same-patient clinical link and permitted guarantee description update. TypeScript/PWA build and smoke succeeded. No explicit zero-exit log text invented.
| Job | Run | Job ID | Pass/tests | Decoded log SHA-256 |
|---|---:|---:|---:|---|
| browser-storage-integration (webkit) | 50474988237 | 155744282258 | 32/32 | `42fc3e6df41edaa358db450fe89daed219db7c61ae626b9e354c31ea52e7f742` |
| postgres-security-integration | 50474988237 | 155744282389 | 78/78 | `0e4a95ccc6b0d7ad73eb3421949149ad0ae7d96ab117e87def730d7a37fb4982` |
| browser-storage-integration (chromium) | 50474988237 | 155744282455 | 32/32 | `99eb7cb4e6c81b934e26e11ba2da5a8e1159a23b175abb44f566ea4ea297aeeb` |
| validate | 50474988237 | 155744282517 | 257/257 | `29cef0db7bd1b14738039fef84d1f9368352fbf5ab3b96d3810b91aa9cdedf0e` |
| bridge (webkit) | 50474988216 | 155744282270 | 79/79 | `7b777ef1eebbc0c7936c90bc50ecdc064f67fafb1407c7de81419129925c3720` |
| bridge (chromium) | 50474988216 | 155744282519 | 79/79 | `ce981941790a942baf64e74fb0fe6940e2a03d86dd5d66163bfa6524038b601b` |
| mounted (chromium) | 50474988206 | 155744282372 | 36/36 | `b759d0e538d12c5f4730bb46a320680c4ef9362cfc3cc68efecc2e40800a6513` |
| mounted (webkit) | 50474988206 | 155744282707 | 36/36 | `8194ac01052262c2ae3c6912283070145acff8497ab90218f0f20d1fcda07f94` |

## Correction and exact selection
- Shared financial entity advisory lock; lock existing row, enforce clinic ownership; block settlement-linked and prefix-reserved IDs, including apparently identical imported rows, until explicit reconciliation.
- Reuse financial metadata mutation hold and guarantee hold; map conflict to restore-specific HTTP409; validate linked treatment belongs to the same patient and clinic, under share lock.
- Exact selected source `src/db/clinicRepo.ts` `9312ada6aa7c8f0f747292769656e5f8ac590087` → `08e19258314180f065f18ade5245cc6492943c6c`.
- Exact selected test `scripts/security-postgres.integration.test.mjs` `84d443acf4496269c979beb6f10f51dbe73f10ba` → `0533f41f6e0a180c47a98389e9360a9fafc6928a`.
- Only these two exact tested source/test blobs selected for engineering. No QA workflows/selectors or candidate artifacts transferred. Preserve earlier evidence. Expected-head non-force fast-forward, readback and separate engineering postpush CI required; no claim of its success here.

## Local environment and remaining risk
Local Git checkout TLS blocked (self-signed chain), no bypass, no psql/docker. MJS syntax exit 0; initial TS `node --check` failed without ESM context; same source syntax passed exit 0 after temporary package.json type module. Full TypeScript and actual runtime tests remotely, not locally.
- Synthetic minimal schema; not full clinic/whole-product/device acceptance
- Receipt-bound rows and reserved payment IDs are conservatively rejected, including exact snapshots; no reversal, recovery or reconciliation mutation authorized
- Treatment-linked financial checks cover exact same-clinic same-patient treatment, not complete linked guarantee/lab/purchase order/receipt/cancellation/owner/paid-installment parity
- Restored clinical records can still affect related financial data not present in snapshot; full linkage invariants open
- Lock ordering/deadlocks/concurrent restore-vs-settlement/archive/session generation remain open; no concurrency guarantee
- Authoritative checkpoint, financial period holds, legacy restore/vault/cross-device/Firestore/SSE/readback and physical devices open
- No production DB, main mutation, merge, signing, release, deployment or native installation
GATE000 active; 0/6 accepted; B ACTIVE, A/C PARTIAL, D/E/F OPEN; OPEN-001..020 retained. Independent human acceptance pending. No release or production access.
Next: audit exact postpush raw logs and then address remaining receipt/clinical linkage/finance-period and restore concurrency/session-authoritative checkpoint/reconciliation constraints (bounded RED/GREEN); preserve B→D→E→A→C→F. No closure until real acceptance.
