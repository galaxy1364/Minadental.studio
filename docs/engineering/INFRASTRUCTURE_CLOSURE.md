# GATE 000 — finite infrastructure closure program

Approved direction 2026-12-10. No scope deletion, no implied gate approval. All 20 OPEN register IDs retained. This document groups exit evidence; it does not lower QUALITY_GATES. Work in cohesive packages with a single accountable acceptance record per package. A finding inside a package is resolved, guarded with a documented operational restriction and explicit approval, or retained as a blocker; never silently defer safety. GATE 001 remains blocked until all six exit records exist.

| Package | Acceptance evidence | Register mapping | State |
|---|---|---|---|
| A Security and authority | All exposed SQL/Firestore/API paths inventoried and deny-by-default role tested; session lifecycle/revocation/rate limiting, secret exposure containment, protected access, no cross-role data. | OPEN-009/010/011/012 | PARTIAL |
| B Financial consistency | Keyed writes/deletes and unknown outcome resolution; canonical balances, duplicate prevention across devices, check lifecycle/guarantee and transactional settlement, historical migration/reconciliation; real DB + browser scenarios. | OPEN-005/011/014 | ACTIVE |
| C Durable storage/offline | Actor/permission scoped encrypted drafts/queues; every write state and expiry, recoverable versions, no silent data loss, concurrent tab/quota/cache/migration tests and deliberate recovery. | OPEN-002/003/004/007/008/013 | PARTIAL |
| D Atomic clinical operations | Authoritative treatment/appointment/stock/finance transaction; schema ownership/references, rollback, idempotency, exact patient and doctor, real full-schema fixture tests. | OPEN-005/011/014 | OPEN |
| E Backup/recovery | Selected validated import, secure pre-restore backup, conflict review, credential/receipt preservation, rollback and restore drill on disposable full schema; no automatic adoption. | OPEN-006/007/011/014 | OPEN |
| F Infrastructure acceptance | Exact HEAD all suites green, reproducible runtime (OPEN-020), full-schema isolated integration, current security/quality evidence, migration and rollback plan, no P0/P1 release blockers applicable to infrastructure; independent review and explicit gate acceptance. | OPEN-001/008/012/018/020 | OPEN |

OPEN-015/016/017/018/019 remain tracked across GATES 001–006; device/shell/module/release acceptance is not waived by infrastructure closure. Resolve applicable infrastructure portions before GATE 001; remaining product-specific checks must be proven at their own gates. Production migration, deployment and release remain separately prohibited until explicitly authorized. No calendar estimate is certified. Progress is closed packages / six, not a fabricated percentage based on test counts.

Execution sequence: finish B cohesive transaction/recovery slice (server cancellation, UI recovery, keyed delete, settlement), then D/E atomic authority/recovery; consolidate A/C remaining cross-cutting gaps; F independently verify all. Parallelize safe independent work only with clear test boundaries. Keep exact commit/run, remaining criteria and explicit blocked items after each bundle. No unbounded polishing; safety and actual acceptance remain mandatory.
