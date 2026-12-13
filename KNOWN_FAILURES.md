# Known Failures & Risk Register

No critical test failures are present in the current production release candidate. All 42 domain/HTTP unit-integration tests and 47 platform verification checks passed successfully.

## Monitored Edge Cases
1. **Cloud SQL Scale-to-Zero Connection Drops**: Handled by automatic `pg.Pool` reconnection and `/api/ready` health probes.
2. **Offline Mobile Sync**: Managed via SQLite/IndexedDB optimistic UI updates and server-side `expectedUpdatedAt` version conflict checks (409 Conflict).
