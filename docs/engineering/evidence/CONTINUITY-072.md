# CONTINUITY-072 — MD-CHG-TRACE-072 — 2026-12-18
Repository galaxy1364/Minadental.studio; engineering branch security/gate-000-release-safety; base `1e8f22dc519df9436035e1f4451657562b3be81f` tree `1d4f1a7d25be2df406a8740d45c926942a0b7ed4` parent `f8a565a9c87a150e42d0217ecfa543cabed2e7b9`. Source 1.2.0; no verified installed/released version. Read current AGENTS/master/compact/release lock and other mandatory records, 068–071 immutable evidence. 118 historical evidence/candidate blobs match 070; no history mutation. Main `73d1fd632b8fb34cfec96bd3d85a898d5c3aad3d` tree `b71c19410a9fa15c7f0d9d9556989a5de8effe03` unchanged, protected flags false; previous main divergence/protection audit remains OPEN.

## Prior 071 documentation-head raw audit
| Job | Raw job log | Pass/run | Fail | Cancel/skip/todo | SHA256 decoded log |
|---|---|---:|---:|---:|---|
| bridge (webkit) | [155228132009](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323390/job/155228132009) | 44/44 | 0 | 0/0/0 | `e31b8d711f5835c6eb0ea295701e953a4b4b37ff1ee2cb730fa1f71b889abecf` |
| bridge (chromium) | [155228132960](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323390/job/155228132960) | 44/44 | 0 | 0/0/0 | `8a75f017693f75c99a5b1fa640df21c63fd0e0064f6e96c1605df24cbe77b9a0` |
| mounted (webkit) | [155228132093](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323640/job/155228132093) | 33/33 | 0 | 0/0/0 | `be043ada6d922939a8744715eb813049c87296bcbbce3edb15cfce4111a56d68` |
| mounted (chromium) | [155228132462](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323640/job/155228132462) | 33/33 | 0 | 0/0/0 | `25e47950bf0995813fa2a03a8d4cd14d058f38d82b596725d8dacec20065a7d1` |
| validate | [155228132333](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323397/job/155228132333) | 257/257 | 0 | 0/0/0 | `0886d2d3155c8677174fcf04d6bb3a89cb8a05f18a8fb6327ae0258dbcd83bd6` |
| postgres-security-integration | [155228132883](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323397/job/155228132883) | 43/43 | 0 | 0/0/0 | `e4787c101c9df9d6044bb8ef7a90640436ff216e5290ef77407c5573dcf3132f` |
| browser-storage-integration (chromium) | [155228133067](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323397/job/155228133067) | 32/32 | 0 | 0/0/0 | `05d94cb6029139ad9bbb46d12713131449efb975594a051490cf190bcff6834b` |
| browser-storage-integration (webkit) | [155228133198](https://github.com/galaxy1364/Minadental.studio/actions/runs/50322323397/job/155228133198) | 32/32 | 0 | 0/0/0 | `b4a4f590ac21fe0cdc3bbb5bccd4dc4f282705f8ce0d73003b34d3654071a430` |

**518/518**, all 8 exact SHA job logs PASS, all 3 workflows success; counts not cumulative.

## Isolated RED
Branch `qa/continuity-072-restore-checkpoint`, commit `ac645d107874d7f2bdaffc8e903fd141c32d322f`, tree `94a47ad1b7f36928adb5102f851249bc650998ff`, parent `1e8f22dc519df9436035e1f4451657562b3be81f`. Tests/fixture and QA-only selectors, no runtime changes. Genuine synthetic reproduction: duplicate already-saved checkpoint -> HTTP500; foreign clinic patient and preceding own row modified with HTTP200, restore audit and checkpoint committed; concurrent attempts both 500; mismatched checkpoint 500; both mounted engines publish imported patient before server ACK and accept delayed old dossier, copy archive version into HTTP and encrypted cache. 
| Job | Raw job log | Pass/run | Fail | Cancel/skip/todo | SHA256 decoded log |
|---|---|---:|---:|---:|---|
| mounted (webkit) | [155264125900](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653073/job/155264125900) | 33/34 | 1 | 0/0/0 | `1740cfc93985f9866578e9451364c1c5d0d8d54d9e81837c024e0e0f917b6d58` |
| mounted (chromium) | [155264126572](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653073/job/155264126572) | 33/34 | 1 | 0/0/0 | `6b80193a388ac8f8f326c2e4f25627240e9d17a627754005e1b7ab9ccb8f8bb5` |
| bridge (chromium) | [155264126741](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653195/job/155264126741) | 43/48 | 5 | 0/0/0 | `0e1c27ea734bfce8b650e2fe975f52cc55870f7e77462e4338744121fae1c6ab` |
| bridge (webkit) | [155264127546](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653195/job/155264127546) | 43/48 | 5 | 0/0/0 | `c4f53b6b60b6588e3aa946350677530c8bab3edb508fe65508ab1e0417832f32` |
| validate | [155264128280](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653092/job/155264128280) | 257/257 | 0 | 0/0/0 | `b37269e217f225998a17ae4214ff9635835e719e0cd108c14299b9ea2ee02ea6` |
| browser-storage-integration (chromium) | [155264128651](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653092/job/155264128651) | 32/32 | 0 | 0/0/0 | `1bc6b0f43bc8b3179cf55e8131de19c2a39257550ab3290671ff1a23b205efa1` |
| browser-storage-integration (webkit) | [155264128699](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653092/job/155264128699) | 32/32 | 0 | 0/0/0 | `45eb93990ee97f4cd3ce478e378693b490af8f04866ef1ae61b4dae3eabb1596` |
| postgres-security-integration | [155264128731](https://github.com/galaxy1364/Minadental.studio/actions/runs/50332653092/job/155264128731) | 42/47 | 5 | 0/0/0 | `886514e77a7799851ed7fdbc292dc0c9ca736b46e8ff8570d1fb05fd26fe8b59` |

**515/532**, 17 failures including 3 parent harness failures, no skip/cancel/todo. RED syntax checks exit 0. No real data.

## G01 exact candidate after root-cause repair
Commit `08681ab1a7b28ffd028cf1ac4e4d982a7896370b`, tree `766e5cc6f165f07c5abdabe42c7f9b108e1ac66c`, parent `ac645d107874d7f2bdaffc8e903fd141c32d322f`. SQL uses existing clinic transaction lock + immutable same-checkpoint match, records a consumed checkpoint via atomic restore audit, rejects mismatch and reuse HTTP409, patient upsert restricted by clinic with returning/rollback; trigger 021 rotates generation. Client sanitizes historical backup version, blocks dossier and invalidates earlier confirmations during restore, waits for acknowledged SQL before state/cache publication, rejects failure and revokes same-actor archive unlock when stale. Scope patient-only, supplied backup checkpoint not full authoritative backup. 054–055 supplemental cases added in GREEN, initial independent RED NOT RUN; no previous assertions weakened. Local exact extracted callback 33/33, Node 24.24.0 exit 0; full local checkout blocked TLS. CI typecheck/build/fixture/static/HTTP smoke actual PASS.
| Job | Raw job log | Pass/run | Fail | Cancel/skip/todo | SHA256 decoded log |
|---|---|---:|---:|---:|---|
| browser-storage-integration (chromium) | [155267043549](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491271/job/155267043549) | 32/32 | 0 | 0/0/0 | `544a7569a362f12ee72b6d71223921945fa75f4a34b0e73544599966d90576e4` |
| validate | [155267043972](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491271/job/155267043972) | 257/257 | 0 | 0/0/0 | `8b8052f01e3b70dadf3568c494624b1783e14c016480b053e1b417b2636f806d` |
| postgres-security-integration | [155267044144](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491271/job/155267044144) | 47/47 | 0 | 0/0/0 | `e06ddb1e374688b61e47b83a9fb5fbd2a9e5b3cf8c01d0a8f51874ce38b3f65a` |
| browser-storage-integration (webkit) | [155267044283](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491271/job/155267044283) | 32/32 | 0 | 0/0/0 | `ebd6e233dc6e6a2a8539917a578fcb94166e5ee8c57e64393d99679f6cf556ae` |
| bridge (webkit) | [155267043162](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491116/job/155267043162) | 48/48 | 0 | 0/0/0 | `677c84b7859f18c25774746df3f1d9783df59a42db27011f45ef9ef66f3de175` |
| bridge (chromium) | [155267043462](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491116/job/155267043462) | 48/48 | 0 | 0/0/0 | `d273080b7f560eb0f825be54efea4d21f0bbde4257538329e255491d11c081a6` |
| mounted (webkit) | [155267042945](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491155/job/155267042945) | 36/36 | 0 | 0/0/0 | `aba0998a8d6ad33dd77d63c74f0b87669af320ff49c736c002531701cb3980e3` |
| mounted (chromium) | [155267043379](https://github.com/galaxy1364/Minadental.studio/actions/runs/50333491155/job/155267043379) | 36/36 | 0 | 0/0/0 | `a5e76ac60a606476bed63e0f1c0872981e4dd30b7bcd7b75ad920e3ce9fff497` |

**536/536**; every counted test PASS, three workflows completed/success, eight raw logs matched exact checkout SHA; bridge/mounted logs tree verified. Tests run instances, not unique or cumulative.

## Registry
- MD-TST-017B-C07-C2B-DELETE-049: checkpoint already saved; restore generation; historical receipt and stale new key. Expected: HTTP 200; immutable checkpoint; rotated server version; historical replay read-only; stale new key conflict. RED: HTTP 500. G01: PASS in all applicable suites.
- MD-TST-017B-C07-C2B-DELETE-050: foreign-clinic patient ID collision including preceding own patient in same transaction. Expected: HTTP 409 CONFLICT_RESTORE_PATIENT_CLINIC; both rows, checkpoint and restore audit unchanged. RED: HTTP 200; own and other synthetic clinic patient changed, checkpoint and audit written. G01: PASS in all applicable suites.
- MD-TST-017B-C07-C2B-DELETE-051: two concurrently submitted restore requests reusing already-saved checkpoint. Expected: exactly one HTTP 200 and one HTTP 409 CHECKPOINT_USED; one audit and later replay rejected. RED: two HTTP 500. G01: PASS in all applicable suites.
- MD-TST-017B-C07-C2B-DELETE-052: mounted provider historical backup version and delayed pre-restore dossier. Expected: no local projection before acknowledgement, stale dossier null, no backup version in memory/cache/HTTP, restored content preserved. RED: old dossier accepted; patient published before SQL response, version in cache and transport. G01: PASS in all applicable suites.
- MD-TST-017B-C07-C2B-DELETE-053: pre-existing checkpoint with different content. Expected: HTTP 409 CHECKPOINT_MISMATCH; checkpoint, patient, audit unchanged. RED: HTTP 500. G01: PASS in all applicable suites.
- MD-TST-017B-C07-C2B-DELETE-054: authenticated failed restore. Expected: HTTP failure rejected; original patient list preserved; no archive transport. RED: NOT RUN separately in RED; supplemental G01 coverage. G01: PASS in all applicable suites.
- MD-TST-017B-C07-C2B-DELETE-055: actual two-step archive confirmation opened before restore. Expected: no archive request or durable hold when restore intervenes; same-actor delete unlock revoked. RED: NOT RUN separately in RED; supplemental G01 coverage. G01: PASS in all applicable suites.

## Exact tested blobs selected for expected-head non-force integration
- scripts/dossier-hydration-guard.test.mjs: `e27ab6e972587094e909fce4a3e1d4e20cb86f91` → `3bbc99712a6ac6b8e9aa714cf5e5d3a9e3545171`
- scripts/dossier-mounted-provider.test.mjs: `1302c0c8389cdd3ad09d3a087e26b134e2e6a7ec` → `5b1d66ec59227662eff3675de08394af8cc0a7fd`
- scripts/fixtures/security-integration-schema.sql: `21a7a3d3deecaf26b7fe7501f1c577644115b971` → `55ce4ad7bd6cdc2188c66fc0c2432c829f7febfd`
- scripts/security-postgres.integration.test.mjs: `bd29dcaa06b01a962df174d118d5fa05f3fec201` → `346ffb72233a6242f57d9ecfdafe96ddc5b0d865`
- server.ts: `c70dc310f48c26dc36f2d054fa21d48744a403c5` → `6594ac47f9d113e085cf1431f58bbc26347a4dc3`
- src/context/ClinicContext.tsx: `5651e1a5a60c0cde7cbeb54353e3d354a86792a0` → `4b88075500a73531a8b4564c10f8cadbc26328e4`
- src/db/clinicRepo.ts: `242a7f9381646edde601aa2063dd91beeab94b1a` → `e41f522c018d9821eeb20715cdafce73287179b0`
Exclude all three QA-only workflow selectors. Permanent engineering CI must be independently audited after integration; do not assign QA counts to unobserved postpush. Full evidence [JSON](CONTINUITY-072.json), hashes decoded UTF-8 log text. No claim explicit zero exit-code text if success inferred from job conclusion.

## Limits, risks and next
- Full local checkout BLOCKED: Git TLS self-signed certificate chain; no bypass; no local psql/docker. Local Node v24.24.0 extracted callback suite PASS 33/33 exit 0, not mounted or E2E; RED MJS syntax checks exit 0.
- Historical evidence/candidate 118 blobs compared unchanged against 070 tree; current mandatory 28 records and 068–071 latest evidence retrieved; full semantic historical review incomplete.
- Restore checkpoint is supplied client content, not verified complete server-side backup. Keep E open. Single use chosen fail-closed; lost restore acknowledgement readback/reconciliation, different checkpoint concurrent restore, archive-vs-restore explicit lock barrier, authoritative all-schema rollback/RPO/RTO still open.
- Patient-only upsert has tenant collision guard. Source inspection found other restore entity upserts (appointment, treatment, lab, implant, financial, inventory, message, reminder) still lack equivalent ownership predicate; urgent P0 unresolved, not claimed independently reproduced. Backup save metadata collision, financial/clinical integrity and receipt coupling require audit before accepting restore.
- Provider-mounted fixture uses actual React + encrypted IndexedDB + isolated mocked HTTP/identity. PostgreSQL suite actual repository and authenticated HTTP against synthetic minimal schema. Not full combined restore product E2E or physical devices. Deployed Firestore and cross-tab/session/vault fencing remain OPEN.
- Authenticated restore failure now rejected before local publication; SettingsBackupStaffModule inspection shows generic confirmation callback lacks a rejection catch and upload feedback conflates network failure with invalid file. Global provider security alert exists, but UI feedback/reconciliation requires separate tested correction; no full UX acceptance. Anonymous/local path and full backup validation/offload behavior not certified.
- No production migration 021, no real patients, no main mutation, no deployment, signing, release, force push or independent human acceptance.

GATE 000 active, 0/6 accepted, B ACTIVE/A,C PARTIAL/D,E,F OPEN; order B→D→E→A→C→F; all OPEN-001..020 retained. After exact engineering postpush and independent review: P0 audit+RED/GREEN tenant ownership for all remaining restore entities and backup-save collisions; full-schema receipt/financial consistency, concurrent distinct restores/restore-vs-archive, safe user-facing failure/recovery and session fencing/hold reconciliation, SSE/main divergence. No repeat of verified patient restore absent regression; keep B ACTIVE.
