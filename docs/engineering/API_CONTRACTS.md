# API contracts

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Source of truth server.ts + src/utils/sqlSyncClient.ts. Authenticated calls carry Bearer, no-store, server-resolved staff; 401 invalid session, 403 forbidden, 423 delete lock, 503 verification unavailable. Public booking, consent, intake routes require separate threat models.

GET /api/sql/revision: revision/serverTime/activeStaff/isOwner. Bootstrap, treatment page/search, patient dossier use projected financial data; further fields and histories need review. POST /api/sql/recovery/patient-preview: owner only, 1–100 identity triples, clinic-scoped exact lookup including archive, statuses/count only; 1000 client candidates max, no write. POST /api/auth/staff-login: credential version claim internal, memory-only client token, existing 12h token TTL and 15min workspace lease distinct. Existing token without version rejected. Staff-password routes recheck current DB credential each HTTP request; open SSE needs separate invalidation. Do not expose hashes or credential version via staff response. Full API inventory/schema/error/permission integration matrix pending.

## Continuation 014 — durable per-session revocation and authenticated SSE

Code commit 8bb12ad1df65dda393cfaf8f33475c58c59dbd2a; parent 0e25b67ae574cea1c03bebafe5c34966a9d9676f; current main remains 11cc426394bc0fdaf14b4601d63cede8e89b3126. Verified previous CI 48182034211: 91/91 Node regressions, TypeScript, PWA build and fixture/static/HTTP smoke PASS. Stage 014 CI 48247670789 started; 99 Node tests defined, exact run not yet confirmed complete.

Implemented unique per-login session IDs, DB revocation lookup on password-token authorization, idempotent POST /api/auth/staff-logout, local logout without waiting for network, unconfirmed-server-logout warning, same-session SSE close, and token/permission revalidation before each SSE frame plus 25s heartbeat. Removed actor email from revision notifications. Existing staff tokens without sessionId need new login. Delete-unlock invalidation remains UID-wide and in-memory; does not revoke other valid staff sessions. Eight new unit tests (REG-014, scripts/staff-revocation-policy.test.mjs). No independent local execution of those tests claimed.

**Migration and release blocker:** src/db/migrations/014_revoked_staff_sessions.sql exists, not applied. Table stores session ID, staff ID, expiry and revocation timestamps, not bearer tokens. Staff-password login fails closed if table unavailable. Apply only in explicitly isolated synthetic fixture DB first, verify schema and permissions and run actual concurrent auth/logout/SSE tests. Do not remove unexpired revocations. Offline logout cannot confirm server revocation; token can remain valid until expiry/password reset. Firebase logout is local, not global Firebase token revocation. Already admitted HTTP operations and distributed timing still need analysis. Retention and performance tests outstanding. No production DB access, data changes, merge or deployment.

Next: resolve actual branch HEAD, verify exact CI and repair errors; build isolated PostgreSQL integration harness with migration, independent session login/logout/reuse, password reset and permission-change SSE tests; protect RAM-only drafts and test lock/expiry; then recovery/import/rollback and Firestore parity. Maintain GATE 000 active. NO MERGE — NO RELEASE — NO DEPLOY.


### Continuity 071 — confirmed archive intent, mandatory version/key (QA verified)
[Evidence](evidence/CONTINUITY-071.md) · [Machine-readable records](evidence/CONTINUITY-071.json). MD-CHG-TRACE-071; 070 exact postpush raw logs 499/499; isolated RED 499/510, G01 496/517 and G02 518/518, all preserved. G02 `9d7387b4e9476e8e05638b0778adf77aba0b67df` selected nine exact code/test blobs, no QA workflow selector changes. Permanent engineering CI must be independently verified postpush; independent human acceptance still pending. All OPEN-001..020 retained. GATE 000 active; B ACTIVE, A/C PARTIAL, D/E/F OPEN; 0/6 accepted. No main merge, force push, production migration, deployment, signing or release.

New PostgreSQL patient archive mutation requires the exact captured archiveVersion and durable Operation Key. Missing or stale binding must not mutate; exact legacy historical receipt replay/read only remains supported; no refresh at dispatch or automatic re-execution of old outbox deletes. See tested source and evidence for exact transport contract.


### Continuity 072 — MD-CHG-TRACE-072 — patient restore checkpoint and historical generation safety
[Evidence](evidence/CONTINUITY-072.md) · [JSON](evidence/CONTINUITY-072.json). 071 documentation-head exact raw audit 518/518. 072 RED 515/532; G01 08681ab1a7b28ffd028cf1ac4e4d982a7896370b 536/536 on eight jobs. Exact seven source/test/fixture blobs selected; QA selectors excluded. Engineering postpush raw audit and independent human acceptance pending. Patient-only clinic collision and checkpoint single-use; remaining restore entity ownership, backup save collision, full schema/financial/clinical/receipt integrity, session fencing and readback remain OPEN. GATE000 active; 0/6; B ACTIVE; all OPEN-001..020 retained; no release or production access.

Authenticated patient-only restore: accept exact matching existing pre-restore checkpoint or record it, reject consumed/mismatched checkpoint and foreign patient row collision HTTP409; no automatic repeat; no full schema acceptance.
