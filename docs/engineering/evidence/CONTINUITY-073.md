# CONTINUITY-073 — restore entity ownership, reference integrity and atomic backup checkpoint save
2026-12-18 · MD-CHG-TRACE-073 · source 1.2.0; no installed/released version verified.

## Readback of starting engineering and main
- Engineering: `1cc56ac5980284da7c024a742ce2a545d678d797`, tree `a334dab9f56f73a03076ef485f7998d7b29690fc`, parent `6d1f95afe15a6f280401afdf859135779c06de03`.
- Main: `73d1fd632b8fb34cfec96bd3d85a898d5c3aad3d`, tree `b71c19410a9fa15c7f0d9d9556989a5de8effe03`, parent `5101f2f419e4c556159616aefcc126f817d7f077`; both branches reported protected=false. Separate compare main vs engineering: main ahead 24, behind 18, diverged; merge base `9a9d17fa028e7b0ccfbc851462f8500d0896ff04`. Compare response limited to 300 files; not full semantic main audit. No change to main.
- Mandatory 28 startup records and current evidence were checked against actual tree/SHA. 122 historical evidence/candidate blobs verified unchanged versus prior observed tree, not claim of full historical semantic audit.

## 072 docs-head exact raw CI audit
536/536 executions, all 8 jobs, zero fail/skip/cancel/todo. No re-addition to prior 536.
| Job | Run | Job ID | Observed pass / tests | SHA-256 decoded raw log |
|---|---:|---:|---:|---|
| mounted (chromium) | 50335651914 | 155274636093 | 36/36 | `fe1d34e8c8d3261e14089d0f3aa858e4d3b9456c651bc942b2beb540a0f5069c` |
| mounted (webkit) | 50335651914 | 155274636920 | 36/36 | `164202b2165c8e4918d5fa2e95638758777f96bc181ef87133f87d66b9f0d0bc` |
| validate | 50335651816 | 155274636924 | 257/257 | `344a1c888291befa0844ea9eb52656f335142be428575465e807ab9efbb9edc5` |
| browser-storage-integration (webkit) | 50335651816 | 155274637525 | 32/32 | `62b3438b50cb3fce43f8e4f67b3a7dd8536af9769dbe025304875b53dd6fa8f4` |
| browser-storage-integration (chromium) | 50335651816 | 155274637675 | 32/32 | `4b28647d8e5b9110bb2f52cdc1c39473e3fce0a18afab693d5d56a8f9b06a3aa` |
| postgres-security-integration | 50335651816 | 155274637945 | 47/47 | `b7a57ef9366a2ebd8d24b502e8c8048b2b051a74aa23c42208b726c25066363b` |
| bridge (chromium) | 50335651800 | 155274636048 | 48/48 | `7eb176eed8a5e1c1cf8a34efe16258999380c2c997f7831bcff4df6848dc83ec` |
| bridge (webkit) | 50335651800 | 155274636318 | 48/48 | `15275c0b02ff7e336ce85588be218428a581c839218c1b928e81d1586c81c69e` |

## RED — focused isolated PostgreSQL HTTP/SSE
- Test-only initial candidate `32f2f8e6155015f880efbb0a04ac237fc76b07e2`, tree `d139f8631220d2193742ec53d0ede7e40c2a6cd7`, [run 50337243676](https://github.com/galaxy1364/Minadental.studio/actions/runs/50337243676), job 155280141245; syntax harness failure 0/1, exit 1, decoded-log SHA-256 `9ca613262978621c4a0a8749a1e5be6ac43a69273823da5b82f339e6112c45f3`. Not behavioral RED. The erroneous replacement expanded a JS replacement-string suffix into a SQL parameter marker: fixed only literal dollar parameter construction; existing tests and assertions preserved. Local syntax checks afterward exit 0.
- Corrected RED `6436b6e9b48bf211e62bd04d8e40e249e668c637`, tree `39a95532aec3487f783e0270d25c160f06967559`, parent `32f2f8e6155015f880efbb0a04ac237fc76b07e2`; [run 50337627776](https://github.com/galaxy1364/Minadental.studio/actions/runs/50337627776), job 155281475348: 48/70 pass; 22 failed (21 negative-case failures + parent), 0 skip/cancel/todo, observed exit 1. SHA-256 decoded log `b60f858632347aa4e4e6500336bc19c1a4a0f94dc6529721366245489b9bbcd8`. Source unchanged, dedicated QA branch/temporary focused workflow. Test command `node --import tsx --test scripts/security-postgres.integration.test.mjs`; PostgreSQL 16 synthetic disposable fixtures, Node 22, real authenticated HTTP.
- RESTORE-001..008: all HTTP 200 instead of 409, foreign row ownership overwritten; prior patient, checkpoint and audit changed. RESTORE-009..015: all HTTP 200 instead of 409, foreign patient linked including legacy preference reminders. RESTORE-016..017: foreign staff IDs accepted. RESTORE-018: absent nonempty patient reference accepted. RESTORE-020..021: HTTP 200 instead of 409, backup metadata and audit changed. RESTORE-022: HTTP 500 as expected on injected audit failure but backup metadata incorrectly persisted. Positive controls RESTORE-019 and 023 PASS in RED.
- Every failure retained. Raw per-case TAP extracts and hashes in [JSON evidence](CONTINUITY-073.json).

## G01 — independently checked exact isolated QA
Candidate `469abaed06e4b2003614631d21595065b23b5cf9`, tree `b2bc61b226da08515f4dbfb8f101a4b520fcfdf0`, parent `6436b6e9b48bf211e62bd04d8e40e249e668c637`. All three run metadata direct REST reads match candidate and QA branch; all 8 raw logs contain exact SHA, success conclusions, 605/605 executions; no failed/skipped/cancelled/todo. Count is per execution, not unique or cumulative. RESTORE-001–023 pass in standalone PG and both bridge jobs (69 executions, three copies of the same 23 cases). The full permanent check/typecheck/build succeeded. QA workflow changes selector-only; RED workflow absent from G01 tree.
| Job | Run | Job ID | Observed pass / tests | SHA-256 decoded raw log |
|---|---:|---:|---:|---|
| validate | 50338058580 | 155282971513 | 257/257 | `beea90693aa1878f2710bc62a386b3b3609e53196859a2319bf8fd80fa962481` |
| postgres-security-integration | 50338058580 | 155282972200 | 70/70 | `a3ea997a33cb84b566da4daa93d9cc4df03054abea0a05b0deb89de7bd59d8b9` |
| browser-storage-integration (chromium) | 50338058580 | 155282972455 | 32/32 | `243f9d59455e6cbce16aa6bf5416a8543e8702e8c41f0a3cf937456f58fb9a52` |
| browser-storage-integration (webkit) | 50338058580 | 155282972346 | 32/32 | `937a6b010efee852e37e2b8602a10b416c09aaa300de0b218c5f5646527c1b14` |
| mounted (chromium) | 50338058610 | 155282970796 | 36/36 | `faf0fd451333ac4f90d3219ae1aa8f3f1f7f5c82784a5e208ce129c1c39e5a65` |
| bridge (chromium) | 50338058878 | 155282972842 | 71/71 | `39d7fc19ec589e037014e1638952be9bca511843903280bab48e54d6837ff086` |
| bridge (webkit) | 50338058878 | 155282972426 | 71/71 | `4dd0a69f2ac1dbd0cc20fd47820903fd03dc698ef74de6f15e7debe7738c0cae` |
| mounted (webkit) | 50338058610 | 155282971800 | 36/36 | `33fd97002a3be9e98d72edc6de150de4182a3da89929716e3c024ba8054173a0` |

[Validation](https://github.com/galaxy1364/Minadental.studio/actions/runs/50338058580) · [Bridge](https://github.com/galaxy1364/Minadental.studio/actions/runs/50338058878) · [Mounted](https://github.com/galaxy1364/Minadental.studio/actions/runs/50338058610). Successful process exit inferred from step/job conclusions, not fabricated explicit zero-exit log text.

## Root correction and selected exact blobs
- Restore: atomic tenant-scoped conflict updates for appointments, treatments, labOrders, implants, financials, inventory, messages, reminders; no foreign row rewrite, 409 CONFLICT_RESTORE_ENTITY_CLINIC. Preserve existing patient guard. Validate nonempty patient and staff reference ownership with bounded batches and share locks inside the same transaction after patient upserts; reject missing/foreign, permit legacy empty references. Same-snapshot same-clinic new patient allowed. Legacy preference reminders included. Rollback checkpoint, audit, preceding patient and clinic writes on conflict.
- Backup save: immutable label, jalali date/time, creator and payload plus clinic ownership on ID collision; mutable summary and driveFileId only. Atomic audit insert; 409 CONFLICT_BACKUP_CHECKPOINT without metadata overwrite. Explicit positive control.
- scripts/security-postgres.integration.test.mjs: `346ffb72233a6242f57d9ecfdafe96ddc5b0d865` → `84d443acf4496269c979beb6f10f51dbe73f10ba`
- server.ts: `6594ac47f9d113e085cf1431f58bbc26347a4dc3` → `2e899bf42f022597bca9a056cc872aa411a84cf9`
- src/db/clinicRepo.ts: `e41f522c018d9821eeb20715cdafce73287179b0` → `9312ada6aa7c8f0f747292769656e5f8ac590087`
- scripts/fixtures/restore-ownership-fixture.sql: new → `0c7df4f4624d7da672999d75f3b2f2b0957e6204`
Exclude QA workflow selectors; no fixture promoted as production migration. Select these four exact blobs only via non-force fast-forward to engineering after current-revision lease. Permanent postpush raw audit must be separate; this evidence does not assert it.

## Limits, open work and next
- Synthetic minimal schema and real PostgreSQL/HTTP, bridge and mounted harness scope only; not actual whole-product restore or real devices.
- Blank legacy IDs permitted, nonempty patient/staff IDs checked and share-locked after patient upsert; no full referential/active staff semantics, universal session fencing or data generation fence claimed.
- Backup content is still client-supplied; exact stored label/date/time/creator/payload enforced; metadata summary/driveFileId may change; audit atomic; no authoritative full-schema or conflict readback.
- Financial receipt/settlement/guarantee/hold coupling and restore integrity, different-checkpoint concurrency, archive-vs-restore, complete backups/Vault/RPO/RTO, session/legacy/Firestore parity, UI rejection/reconciliation, real devices remain OPEN.
- Node 22 runtime/dependency warnings OPEN-020; no production migration, signing, install, merge, deployment, or release.
- Local checkout BLOCKED by Git TLS certificate chain, exit 128; no bypass; no psql/docker. Local Node 24.24.0 MJS and TypeScript syntax checks in isolated temporary package passed exit 0; TypeScript typecheck and full runtime CI remotely, not local.
- Historical registries and 55 categories, 18 modules, stages 0–9 / D0–D8, OPEN-001..020 retained. GATE 000 active; 0/6 accepted, B ACTIVE A/C PARTIAL, D/E/F OPEN. No independent human acceptance, no production migration, signing, deployment, force push, main mutation or publication.
- Next: Verify exact engineering postpush raw eight jobs, then audit restore financial/clinical receipt and settlement/guarantee integrity and reject unsafe reconciliation/restore mutations with RED/GREEN; do not skip prior open gates. Do not repeat proven ownership cases outside required regression. Maintain B→D→E→A→C→F.
