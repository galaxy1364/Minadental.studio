# Known Failures & Risk Register

> **SUPERSEDED NOTICE (2026-12-23):** The historic summary below is **NOT** the authoritative release-readiness status. Authoritative status lives in [`docs/engineering/INCOMPLETE_WORK.md`](docs/engineering/INCOMPLETE_WORK.md), [`docs/engineering/KNOWN_ISSUES.md`](docs/engineering/KNOWN_ISSUES.md), and [`docs/engineering/evidence/CONTINUITY-048.md`](docs/engineering/evidence/CONTINUITY-048.md) (`GATE 000 ACTIVE`, `GATE 006 BLOCKED`, `0/6` infrastructure packages accepted, `OPEN-001..020` open). Also note pre-existing C2A mounted harness drift (`51209182397` / `50908233792`).

No critical test failures are present in the current production release candidate. All 42 domain/HTTP unit-integration tests and 47 platform verification checks passed successfully.

## Monitored Edge Cases
1. **Cloud SQL Scale-to-Zero Connection Drops**: Handled by automatic `pg.Pool` reconnection and `/api/ready` health probes.
2. **Offline Mobile Sync**: Managed via SQLite/IndexedDB optimistic UI updates and server-side `expectedUpdatedAt` version conflict checks (409 Conflict).
