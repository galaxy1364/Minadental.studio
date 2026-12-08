# API contracts

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Source of truth server.ts + src/utils/sqlSyncClient.ts. Authenticated calls carry Bearer, no-store, server-resolved staff; 401 invalid session, 403 forbidden, 423 delete lock, 503 verification unavailable. Public booking, consent, intake routes require separate threat models.

GET /api/sql/revision: revision/serverTime/activeStaff/isOwner. Bootstrap, treatment page/search, patient dossier use projected financial data; further fields and histories need review. POST /api/sql/recovery/patient-preview: owner only, 1–100 identity triples, clinic-scoped exact lookup including archive, statuses/count only; 1000 client candidates max, no write. POST /api/auth/staff-login: credential version claim internal, memory-only client token, existing 12h token TTL and 15min workspace lease distinct. Existing token without version rejected. Staff-password routes recheck current DB credential each HTTP request; open SSE needs separate invalidation. Do not expose hashes or credential version via staff response. Full API inventory/schema/error/permission integration matrix pending.
