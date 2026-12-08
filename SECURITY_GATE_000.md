# MinaDental Studio — Gate 000: release containment

Baseline: 11cc426394bc0fdaf14b4601d63cede8e89b3126. No production release authorized.

This branch removes the generation and serving of release credentials, marks manifest metadata as distinct from native binary signatures, requires verified Firebase email on the server, and replaces automatic deployment with validation-only CI. Existing clinical functionality and the design lock are preserved.

Local evidence: Node.js 22.16.0, `node --test scripts/public-release-metadata.test.mjs`: 2 passed, 0 failed. Full checkout and dependency installation were blocked by GitHub DNS resolution in the local environment. Typecheck, build, HTTP regression, database, browser and device tests are not independently certified. CI must be inspected before merge.

Outstanding P0: repository is public; main is unprotected; previously published credentials and history remain exposed; rotate credentials and remove public copies (including old Pages and artifacts) with owner coordination. Existing fingerprint configuration is retained, not verified. Native binaries remain unbuilt/unverified. The main branch still has its original deployment workflow until this change is reviewed and merged.

Outstanding engineering: frozen dependency resolution, endpoint RBAC and privacy, clinical data at rest, logout isolation, database constraints/migrations, AI safeguards, full engineering documentation, browser and device E2E, and independently authorized deployment. No clinical or financial data was accessed or changed.
