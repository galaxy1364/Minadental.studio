# Architecture

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Observed: React/TypeScript/Vite PWA, Express API in server.ts, PostgreSQL/Drizzle in src/db, Firebase auth and Firestore mirror/fallback, IndexedDB/local storage, Web Crypto vault, custom staff HMAC bearer tokens. ClinicContext is a large central provider; modules grouped into seven TSX entry files. App.tsx hosts public routes and ClinicAccessBoundary; scoped provider mounts only after server authorization and vault unlock.

Target: explicit domain services (patients, treatment, appointments, finance, lab, implants, stock, staff), server-enforced RBAC, transactional persistence, per-account/permission vault, revision-aware outbox, audit events, one shell/navigation stack and shared components. Preserve existing domain behavior while extracting incrementally; don't rewrite wholesale. Distinguish SQL authoritative records from Firestore mirror; parity is not verified. Do not put clinical payload in public artifacts or logs.
