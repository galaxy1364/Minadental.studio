# CONTINUITY-074-POSTPUSH — exact engineering audit
2026-12-19 · MD-CHG-TRACE-074 · [primary evidence](CONTINUITY-074.md) · [JSON](CONTINUITY-074-POSTPUSH.json)

Engineering commit `413256b9028e318cb6e8911f21fcac651fa23482`, tree `59d8d17ad2e9e47198a47a9e8aafbc7e7220267b`, parent `b6fcdccf82d8ff8ba016b564fb629021145d5c24`, branch `security/gate-000-release-safety`. Exact QA source/test blob readback matches G01. 17 index files append-only with complete old content verified, two new evidence files; permanent workflows and all previous evidence unchanged in comparison. Non-force expected-HEAD integration verified. Main observed `ac3ea273c2f72ca82c51faf22ce32c5d3b7e4d42`; no main mutation by this session. Source version 1.2.0; installed/native/device NOT VERIFIED.

## Exact 8 raw postpush logs
629/629 executions, zero fail/skip/cancel/todo. All three direct run metadata success; exact checkout SHA in each log. All 8 TAP name multisets matched isolated GREEN (zero missing or extra). RESTORE-001..031 each PASS in PG and two bridges. No additive counts; exit success inferred from job/step status, not invented explicit log lines.
| Job | Run | Job ID | Pass/tests | Decoded-log SHA-256 |
|---|---:|---:|---:|---|
| validate | 50475447010 | 155745710937 | 257/257 | `5c39a4fb6a8e5cdc74d819f328085104d248636dd4567cc7f6eeffb94c70c956` |
| browser-storage-integration (chromium) | 50475447010 | 155745711374 | 32/32 | `9bff4e9d68211b4169147d1a3d3e2c05dadb4812cf1fc33f262fe90b56ae87a9` |
| mounted (chromium) | 50475447036 | 155745710605 | 36/36 | `38799b6f29a11765b7a78bb2c17f6cca42e47cbce52783844d52caeab21eac8a` |
| browser-storage-integration (webkit) | 50475447010 | 155745711240 | 32/32 | `8ad4eb3aaa238d138de5e07ed8f19c6458f448d421bb573b9f4abdbbdf755580` |
| postgres-security-integration | 50475447010 | 155745711273 | 78/78 | `5d21aeeb2ece7dbd86fa573b7be9cae5f33799b76bb14acb1e89f26d56849466` |
| bridge (webkit) | 50475446978 | 155745709899 | 79/79 | `a21537ec392525e6aa22481f65b938c3d162ec0d77a4e11a2c3c59aa89c2de9b` |
| bridge (chromium) | 50475446978 | 155745710091 | 79/79 | `26543bb22bcd67b01eda85886aa1f05a64fdf9c4153f4bbdc07862dafe2d38f9` |
| mounted (webkit) | 50475447036 | 155745710211 | 36/36 | `a040ebc49dcde8d0b658a3b11f00f2893a4eb970d0e72a665c37b7ca48efae26` |

[Validation run](https://github.com/galaxy1364/Minadental.studio/actions/runs/50475447010) · [Bridge run](https://github.com/galaxy1364/Minadental.studio/actions/runs/50475446978) · [Mounted run](https://github.com/galaxy1364/Minadental.studio/actions/runs/50475447036).

## Status and next bounded work
POSTPUSH_CI_VERIFIED for exact scoped source/test, not independent human acceptance. 
- Synthetic minimal schema; not full clinic/whole-product/device acceptance
- Receipt-bound rows and reserved payment IDs are conservatively rejected, including exact snapshots; no reversal, recovery or reconciliation mutation authorized
- Treatment-linked financial checks cover exact same-clinic same-patient treatment, not complete linked guarantee/lab/purchase order/receipt/cancellation/owner/paid-installment parity
- Restored clinical records can still affect related financial data not present in snapshot; full linkage invariants open
- Lock ordering/deadlocks/concurrent restore-vs-settlement/archive/session generation remain open; no concurrency guarantee
- Authoritative checkpoint, financial period holds, legacy restore/vault/cross-device/Firestore/SSE/readback and physical devices open
- No production DB, main mutation, merge, signing, release, deployment or native installation
GATE000 active, 0/6 accepted; B ACTIVE A/C PARTIAL D/E/F OPEN; all OPEN-001..020 and all history retained. No release. This evidence-only successor has its own automatic CI: do not attribute 629 to it without its raw log verification.
Next CONTINUITY-075: Verify evidence-only successor CI, then bounded RED/GREEN for non-settlement receipt/cancellation, generic paid-installment/financial owner, financial link/clinical mutation and locked-period restore safeguards; authoritative checkpoint and concurrent restore-vs-settlement/archive/session/readback remain OPEN.
