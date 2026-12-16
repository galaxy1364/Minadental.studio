# ADR-0001: Quality Gate Thresholds & Non-Regression Ratchet

- **Status:** Accepted (Phase 0 Baseline)
- **Date:** 2026-12-14
- **Owner:** @galaxy1364

## Context

Per MinaDental Mandatory Verification Protocol (Phase 0: `T-ENV-003`, `T-ENV-004`, and Rules R4 & R17), automated quality gates must enforce strict non-regression floors so neither human contributors nor AI agents can weaken coverage, mutation score, retry ceilings, or registered test counts.

## Decision

The initial baseline stored in `/thresholds.json` is locked at:

- `minTestCount`: `42` (exact count of domain/security/fuzz/audit tests in `scripts/run-domain-audit-tests.ts`)
- `minPlatformChecks`: `47` (platform & E2E verification checks in `scripts/verify-platforms.mjs`)
- `domainLineCoverageMin`: `80` (%)
- `totalLineCoverageMin`: `60` (%)
- `mutationScoreMin`: `80` (%)
- `retriesMax`: `0` (flaky retries forbidden in gate runs)

## Governance

Any reduction to any threshold in `thresholds.json` is automatically rejected by `scripts/phase0/check-threshold-ratchet.ts` and requires:

1. A new ADR document explaining the technical justification.
2. Explicit human reviewer approval via `.github/CODEOWNERS`.
