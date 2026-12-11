# MD-ENG-TRACE-001 — Permanent evidence and continuity lock

Owner-directed, effective 2026-12-11. Supplements the 20-section constitution. Applies to every task and future conversation in galaxy1364/Minadental.studio. This is governance, not feature completion or release certification.

## Mandatory procedure
1. Resolve exact branch HEAD; read this ledger, HANDOFF, PROJECT_STATE, INCOMPLETE_WORK, TEST_MATRIX, QUALITY_GATES, AUDIT_LOG, REGRESSION_REGISTRY, KNOWN_ISSUES and ROADMAP. Latest verified evidence overrides old narrative baselines. Do not restart verified work or change repository. Keep every OPEN-001 through OPEN-020 and historical incident.
2. Assign stable MD-CHG-<continuation>-<sequence>, MD-TST-<change>-<sequence>, MD-BUG-<change>-<sequence> IDs; link existing OPEN/REG/INC IDs. Record actual contributor/QA role and GitHub author identity from commit metadata, not a fabricated account or patient identifier.
3. Per task record scope, base SHA, changed paths, acceptance and rollback, test IDs, command, environment, timestamp, actual pass/fail/skip/not-run, durable evidence, commit SHA, CI run/job URLs, remaining work and next step. Preserve previous failures and fixes. Never store secrets or patient data.
4. Status: OPEN -> IN_PROGRESS -> IMPLEMENTED_UNVERIFIED -> LOCAL_VERIFIED -> PUSHED_CI_PENDING -> CI_VERIFIED -> PREVIEW_VERIFIED -> USER_ACCEPTED -> CLOSED, only after applicable gates. FAILED/BLOCKED/REOPENED/NOT_RUN explicit; CANDIDATE_NOT_APPLIED for external artifacts. Documentation-only changes can be DOC_VERIFIED after exact content/scope/history checks; this does not certify runtime. Never count defined, skipped, mocked or unexecuted tests as actual full E2E/device results.
5. Before application-code push: applicable actual local focused regression, typecheck, build, integration tests against exact staged changes; review diff, protect data, keep old tests. If required local environment unavailable, BLOCKED; do not push application code as verified. This stricter rule supersedes older provisional-push wording. Owner's standing permission applies to proven changes on the security/feature branch, never force push, main merge, production data change or gate bypass. Non-force fast-forward with current HEAD check. After push verify exact SHA CI; record and repair failures before next feature.
6. GitHub push is not publication. Record real deployment URL, version/build and deployed SHA only after verification. Propose isolated preview using synthetic data after relevant safety checks; user can open it and report issue by build/task ID. Real device, emulator, browser fixture, full E2E, production smoke are distinct. Later user/device testing supplements, not replaces, required gates. Main, production Vercel release, migrations and signed artifacts stay blocked until applicable gates and explicit authorization. Never claim installed version from CI.
7. Update this ledger and relevant existing state, issues, roadmap, regression/test, audit and handoff records in the same commit, or linked evidence-only follow-up when CI/deployment ID becomes available after push. Record completed AND incomplete tasks, skipped tests, failed attempts, limitations, next exact action. Evidence follow-up distinguishes tested code SHA from documentation SHA. On new conversation read current HEAD and resume first unmet criterion. Do not silently drop tasks.

## Current verified handoff, before governance change
- Repo galaxy1364/Minadental.studio; branch security/gate-000-release-safety; application SHA 28146a5895d769fb3f45fbee17c1fc1e65ba7d55.
- Main observed 11cc426394bc0fdaf14b4601d63cede8e89b3126; 1.2.0 historical source baseline, not a new installed build.
- CI [48539601621](https://github.com/galaxy1364/Minadental.studio/actions/runs/48539601621): 141/141 Node (149127934332), 24/24 isolated PostgreSQL/HTTP/SSE incl parent (149127933956), 27/27 Chromium (149127934286), 27/27 WebKit (149127934273); 219/219, 0 fail/skip in those suites; TypeScript/Vite/smoke PASS. Full product E2E, physical device, production migration and local full-checkout tests not verified.
- Six packages A PARTIAL, B ACTIVE, C PARTIAL, D/E/F OPEN; 0/6 accepted, all 20 OPEN register IDs tracked. GATE 000 active. No GATE 001, merge, production release/deploy.

## Task ledger — append, never erase
| Change ID | Scope / references | Status and evidence | Remaining action |
|---|---|---|---|
| MD-CHG-016Y-001 | Standalone installment receipt lookup; B / OPEN-011, OPEN-014 | CI_VERIFIED for exact SHA above, isolated suites 219/219, not feature closure | Both UI paths, durable unknown-outcome recovery, dependent settlement |
| MD-BUG-016Z-001 | FinanceAndRemindersModule and PatientDetailSheet separate non-atomic installment writers; divergent calculations | OPEN P0; source audit only | Shared server transaction and receipt path; no legacy bypass; verify both surfaces |
| MD-CHG-016Z-001 | Initial standalone candidate | CANDIDATE_NOT_APPLIED; earlier chat reported 38/38 isolated tests; no repo SHA or durable logs independently verified here | Recover candidate; check actual HEAD and rerun |
| MD-CHG-016Z-002 | UI integration and encrypted intent candidate | CANDIDATE_NOT_APPLIED; earlier chat reported 54/54 independent tests, not integrated | Inspect candidate and preserve tests |
| MD-CHG-016Z-003 | Session hardening candidate | CANDIDATE_NOT_APPLIED; earlier chat reported 58/58 independent tests, not integrated | Recover and validate against exact source, local tests and CI/E2E |
| MD-CHG-TRACE-001 | This governance and continuity lock | DOC_VERIFIED subject to exact history/scope/ID checks; no new runtime tests claimed | Read back commit; verify next CI |

Next executable feature step: recover and inspect 016Z candidate, obtain full checkout/dependencies in permitted test environment, run real local tests; connect only eligible standalone settlement to both UI paths and protect unknown outcomes. Dependent plan/guarantee/insurance/implant flows need separate safe transaction work. No candidate becomes implemented because a ZIP was produced.

## Record template
Change ID / linked OPEN, REG, INC / severity; actor/reviewer; exact base SHA; paths, scope, acceptance and rollback; test IDs/commands/environment/time/evidence; PASS/FAIL/SKIP/NOT_RUN; commit SHA/CI jobs; preview URL/version/deployed SHA/device evidence; status/blockers/next task; owner validation and gate acceptance.

ZERO CONTEXT LOSS — NO FORCE PUSH — NO UNVERIFIED APPLICATION PUSH — NO UNAUTHORIZED MERGE / RELEASE / DEPLOY.

## MD-CHG-016Z-004 — preserved all prior candidate work (2026-12-11)

[Candidate archive and evidence](candidates/README.md): 016Z, 016Z-B and 016Z-C all archived in this repository; latest C supersedes the earlier versions. Independent extracted-source reruns 38/38, 54/54, 58/58 (overlapping suites, not additive); 9/9 original input source hashes match. Archive SHA-256 133875b70b30b74f47cea24f9248fa507264ebcd19ff510780341bd7dd3ab861. Evidence IDs MD-TST-016Z-004-001 through -006. Status: ARCHIVED / CANDIDATE_NOT_APPLIED / INTEGRATION_BLOCKED. Full checkout failed DNS; actual integrated app, local build/DB/browser/device E2E NOT RUN. All 20 OPEN items remain tracked. Previous docs-only CI 48676542997 success. Resume latest C only from exact current HEAD after updating its pinned baseline guard through reviewed rebase, full local checks, then verified application push. Do not claim archive as an installed fix or release.
