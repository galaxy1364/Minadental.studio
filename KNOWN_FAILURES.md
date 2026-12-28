# Known Failures & Risk Register

This register replaces outdated links to missing `docs/engineering/*` files with the current verified repository status.

## Current Automated Status (Verified)
- TypeScript (`tsc --noEmit`): 0 errors.
- Domain & HTTP Audit Suite (`npm run test:audit`): 93 passed, 0 failed (including 500 property-based fuzz trials).
- Safety Gates (`gate:ui-layout`, `gate:code-quality`, `gate:workflow-lock`, `gate:tz-seed`, `gate:banned-patterns`, `gate:seed-pii`, `gate:triple-sync`, `audit:ui-mobile`): all passing.

## Remaining Unverified / Environment-Limited Capabilities
1. **Live SMS Telecommunication Gateway**: Requires production `SMS_PROVIDER`, `SMS_API_KEY`, and `SMS_WEBHOOK_SECRET` environment variables; otherwise server endpoints return HTTP `503` with explicit fallback indicators (`fallbackToDevice` / `fallbackToLocalLog`).
2. **Physical PC-POS USB/Serial Bridge**: Validated via simulation/mock payloads; direct hardware access requires native Capacitor plugins in signed APK/IPA builds.
3. **Physical iOS WebKit / Safari E2E**: Blocked inside the headless Linux container (`libwebkit2gtk` unavailable); verify on real iOS devices / TestFlight.

## Monitored Runtime Edge Cases
1. **Cloud SQL Scale-to-Zero Connection Drops**: Handled by automatic `pg.Pool` reconnection and `/api/ready` health probes.
2. **Offline Mobile Sync**: Managed via IndexedDB optimistic UI updates and server-side `expectedUpdatedAt` conflict checks (`409 Conflict`).
