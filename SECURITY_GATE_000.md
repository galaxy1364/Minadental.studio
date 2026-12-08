# MinaDental Studio — Gate 000: release containment

Baseline: 11cc426394bc0fdaf14b4601d63cede8e89b3126. No production release authorized.

This branch removes the generation and serving of release credentials, marks manifest metadata as distinct from native binary signatures, requires verified Firebase email on the server, and replaces automatic deployment with validation-only CI. Existing clinical functionality and the design lock are preserved.

Local evidence: Node.js 22.16.0, `node --test scripts/public-release-metadata.test.mjs`: 2 passed, 0 failed. Full checkout and dependency installation were blocked by GitHub DNS resolution in the local environment. Typecheck, build, HTTP regression, database, browser and device tests are not independently certified. CI must be inspected before merge.

Outstanding P0: repository is public; main is unprotected; previously published credentials and history remain exposed; rotate credentials and remove public copies (including old Pages and artifacts) with owner coordination. Existing fingerprint configuration is retained, not verified. Native binaries remain unbuilt/unverified. The main branch still has its original deployment workflow until this change is reviewed and merged.

Outstanding engineering: frozen dependency resolution, endpoint RBAC and privacy, clinical data at rest, logout isolation, database constraints/migrations, AI safeguards, full engineering documentation, browser and device E2E, and independently authorized deployment. No clinical or financial data was accessed or changed.

## Continuation 002 — SQL write protection

Previous CI run 48173985751 on ecb6d3ff5756652c0480759143454e912b2f98bc completed successfully (metadata regression, install, typecheck, web build, fixture/static/HTTP smoke). This change preserves locked SQL treatment prices and lock state, serializes competing treatment writes, restricts SQL bootstrap seeding to the clinic owner, binds staff password sessions to current staff identity and marks authenticated responses no-store. Six new regression cases are supplied; new CI and real concurrent PostgreSQL integration evidence are pending. Financial redaction, write field authorization, Firestore parity, clinical storage isolation and native-device tests remain open. No deployment authorized.

## Continuation 003 — treatment access and partial write integrity

Previous CI run 48174598918 on 4c5dc267194aa76b76f8c704c905363defea8d95 completed successfully (regression, typecheck, web build, fixture/static/HTTP smoke). This change applies one server-side treatment financial projection to SQL bootstrap, dossier, page and search. Stable doctor ID, not display name, controls own-treatment financial visibility. Existing treatment edits merge omitted fields with the database record and preserve amounts hidden by the projection. Backup payloads now require explicit backup permission; patient financial history and AI dossier financial summaries are filtered by finance permissions. Eight new unit regression cases are supplied; new CI and authenticated database integration tests are pending. Scope excludes free-text financial content, other financial fields in lab/implant/inventory/settings, Firestore mirror rules, offline cache and UI presentation of restricted values. No production release authorized.

Continuation 003 follow-up: prevent a doctor from self-reassigning another doctor's treatment through a financial-redacted edit; a ninth regression case covers the sequential read/write privilege boundary. CI pending.
