# MD-CHG-016Z-007 — application code and pre-push evidence

Recorded 2026-12-11. Scope: latest 016Z-C standalone-installment integration; supersedes 016Z and 016Z-B. Parent 8e96aa586e6ad10f589c131d7151874391a054ec; tested original baseline 28146a5895d769fb3f45fbee17c1fc1e65ba7d55. The 14 path differences between the original baseline and the application parent were engineering documentation only; all 9 source inputs matched.

## Exact pre-push checks
| Evidence ID | Actual evidence |
|---|---|
| MD-TST-016Z-005-001 | Applied pinned, hash-checked candidate in four isolated runners; 9 changed +4 added files, git diff --check PASS; same tree 2756e25f7a7120b5aacac11508c1f6014e01405e in all four logs |
| MD-TST-016Z-005-002 | [Node, TypeScript, PWA build, fixture/static/HTTP smoke](https://github.com/galaxy1364/Minadental.studio/actions/runs/48763645592/job/149909683860): 199/199 Node, 0 fail/skip; typecheck/build/smoke PASS |
| MD-TST-016Z-005-003 | [Isolated PostgreSQL/HTTP/SSE](https://github.com/galaxy1364/Minadental.studio/actions/runs/48763645592/job/149909683935): 24/24 incl parent, 0 fail/skip |
| MD-TST-016Z-005-004 | [Chromium](https://github.com/galaxy1364/Minadental.studio/actions/runs/48763645592/job/149909683865): 27/27, 0 fail/skip |
| MD-TST-016Z-005-005 | [WebKit](https://github.com/galaxy1364/Minadental.studio/actions/runs/48763645592/job/149909683406): 27/27, 0 fail/skip |
| MD-TST-016Z-006-001 | [Read-only exact tree export](https://github.com/galaxy1364/Minadental.studio/actions/runs/48764301225/job/149911953730) reproduced tested tree; retrieved patch and recreated all 13 Git blobs, verified against manifest and reconstructed tree equals tested tree |
| MD-TST-016Z-007-001 | Current branch parent checked; no non-documentation drift; exact 13 file matches; post-push CI pending for application commit |
| MD-TST-016Z-007-002 | Full product E2E, live preview, physical iOS/Android, owner's machine local tests, production data/migration: NOT RUN/NOT VERIFIED |

Total 277/277 is 199+24+27+27, not additional to prior 219 or 58. Validation workflow SHA e45e355c23a12f2f9fb52ab8b283cef3e966c797; export workflow SHA 69c533f2bb23967e212e76bfdb39f4c4431b88d7; both isolated branch, no production deployment or write token in runners. Remote disposable full-checkout tests substitute for unavailable local full checkout for this source branch integration, not release approval. No claim of comprehensive user-flow E2E; browser suite is actual engines with storage/component scenarios and synthetic callbacks. Previous test history preserved.

## Tested Git blob manifest
| Path | Exact blob SHA |
|---|---|
| .github/workflows/release-platforms.yml | a2dc0654430fa5e8cbbd24a34880a061d79c4a91 |
| scripts/security-postgres.integration.test.mjs | 99fcb5c50436775e18e990f5ad09916fd8c00ee1 |
| scripts/standalone-settlement-flow.test.mjs | 899238d1c83685b8c572710fd69c15e078d3f0f9 |
| scripts/standalone-settlement-policy.test.mjs | 1c76be31f3d5d9836d7ab06af79f66d68e8c3b29 |
| server.ts | 4926b916c2eecff4b20360679c8946669a3314c1 |
| src/components/PatientDetailSheet.tsx | e4f791471fc90572648fa3e2b1f6973e84676d14 |
| src/context/ClinicContext.tsx | d747f1d54e6a9a6dc65276cb614d01350ffc8098 |
| src/db/clinicRepo.ts | be2459c630538f1fac724b4ff76a3f52e534926f |
| src/lib/standaloneSettlementFlow.mjs | 315927e7528bc733b9bf8abfc814c75384b22c2c |
| src/lib/standaloneSettlementPolicy.mjs | 78874be9c977a1fa38e6b24bfccc70bf7b4e8d71 |
| src/modules/FinanceAndRemindersModule.tsx | f55db45ce00be17486496015ff0b48de9297a81d |
| src/utils/clinicIndexedDb.ts | fd700e8a333bf37e40b570b99d99cb70fbc07759 |
| src/utils/sqlSyncClient.ts | 351ccfa2423fcc5bba3a8ddc3b540f4760e55479 |

## Limits and next step
B remains ACTIVE, OPEN-005/011/014 and the full 20-item register remain. Standalone card receipt recording, not external payment execution. Unsupported dependent/plan cases deliberately blocked; generic SQL guard is not a proof of all legacy bypass closure. Historical receipt lookup deliberately does not clear unresolved marker; canonical reconciliation, cancellation/reversal, full cross-module and historical ledger integrity, Firestore/restore/seed, applicable full UI E2E and real-device tests pending. No new Vercel project or verified deployment found in connected account/team. No main merge, release, migration or production write. Rollback reference: parent 8e96aa586e6ad10f589c131d7151874391a054ec (reviewed revert only, not force reset). Actual contributor identity from GitHub commit metadata. Read current HEAD and exact post-push CI before further work. ZERO CONTEXT LOSS.
