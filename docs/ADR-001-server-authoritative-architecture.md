# ADR-001: Server-Authoritative Clinical & Financial Architecture (MinaDental v3)

- **Status:** Accepted & Implemented
- **Scope:** Core Domain Engine, PostgreSQL Persistence, HTTP Boundary, Observability, Frontend Code Splitting, and Automated Verification

## 1. Context
MinaDental is a multi-user dental clinic management platform used simultaneously by doctors, receptionists, and clinic management across Web/PWA, Android APK, and iOS IPA. Clinical schedules, Palmer tooth treatments, lab orders, implant stages, patient ledgers, and doctor share calculations must remain deterministic, tamper-evident, and conflict-free under concurrent edits and unstable mobile networks.

## 2. Architectural Decisions

### 2.1 Shared Pure Domain Rules (`src/domain/clinicRules.ts`)
- Single source of truth executed identically in the React client (immediate feedback) and PostgreSQL transactions (authoritative enforcement):
  - One active appointment per patient per Jalali day (`CONFLICT_PATIENT_SAME_DAY`).
  - Doctor and dental chair/unit time-overlap prevention (`CONFLICT_DOCTOR_OVERLAP`, `CONFLICT_UNIT_OVERLAP`).
  - Treatment pricing invariants (non-negative fees, discount limits, role-based discount cap).
  - Financial item validation (positive amount, check metadata requirements).

### 2.2 Formal Finite State Machines (`src/domain/stateMachines.ts`)
- Explicit transition graphs govern `appointment`, `financial`, `labOrder`, and `implant` lifecycles.
- Illegal transitions (e.g., reopening a `cancelled` financial record or jumping from `completed` back to `waitlist`) are rejected with HTTP `409 Conflict` (`INVALID_STATE_TRANSITION`), with explicit admin override logged to the audit chain.

### 2.3 Persistent PostgreSQL Idempotency (`idempotency_keys`)
- Mutation retries carrying `X-Idempotency-Key` are persisted in PostgreSQL (`idempotency_keys` table) rather than volatile process memory alone, surviving server restarts and horizontal scaling without creating duplicate payments, treatments, or appointments.

### 2.4 Cryptographic Tamper-Evident Audit Hash Chain (`audit_hash_chain` & `src/domain/auditHashChain.ts`)
- Every entity upsert appends a canonical SHA-256 hash-chained link inside the same ACID transaction, serialized via `pg_advisory_xact_lock`.
- `GET /api/sql/audit/verify-chain` (admin-only) recomputes the entire chain from `AUDIT_CHAIN_GENESIS_HASH` to detect any inserted, deleted, reordered, or mutated record down to a single bit.

### 2.5 Optimistic Concurrency Control (`expectedUpdatedAt`)
- Clients may supply `expectedUpdatedAt` on `/api/sql/entity`. If another device modified the record concurrently, the server aborts the transaction with HTTP `409 Conflict` (`CONFLICT_STALE_VERSION`) and returns the latest server timestamp.

### 2.6 Strict HTTP Boundary Schemas & Structured Observability (`src/domain/requestSchemas.ts`, `src/server/observability.ts`)
- All write endpoints validate types, length ceilings, and recursively block prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
- Every HTTP request receives a correlation header (`X-Request-Id`), PII-redacted structured JSON logs, and rolling `p50`/`p95`/`p99` latency + status bucket telemetry exposed to clinic admins via `GET /api/sql/observability`.

### 2.7 Frontend Lazy Code Splitting & Vendor Chunking (`src/App.tsx`, `vite.config.ts`)
- The primary Dashboard renders immediately while heavy clinical modules load on demand via `React.lazy` + `<Suspense>`.
- Stable vendor chunks (`vendor-react`, `vendor-firebase`, `vendor-three`, `vendor-motion`, `vendor-icons`) maximize Workbox PWA cache hit ratios across deployments.

## 3. Verification Strategy
- `npm run test:audit`: Deterministic unit tests + 500+ seeded property-based randomized fuzz tests covering scheduling, ledger running balance accounting invariants, doctor share debt-independence, FSM transition graphs, tamper-evident hash chain mutation detection, and boundary schema validation.
- `npm run verify:platforms`: 47 cross-platform checks across PWA, Android TWA/APK, and iOS IPA manifests and service worker assets.
