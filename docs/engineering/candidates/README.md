# MD-CHG-016Z-004 — Candidate preservation and independent rerun

Recorded 2026-12-11 UTC. All three previous candidate revisions are now preserved together in [016Z-all-candidates.tar.xz](016Z-all-candidates.tar.xz). This is an engineering archive, **not an application integration, production release, or permission to apply unverified code**.

## Exact artifact identity

- SHA-256: 133875b70b30b74f47cea24f9248fa507264ebcd19ff510780341bd7dd3ab861
- Git blob: ff836c07b6fa18954174de464b4395a7a7238a13
- Size: 13,484 bytes; 16 members. No patient data, credentials, or compiled application artifacts.
- Archive contains original initial patch and log, original extracted 016Z-B source/script/tests/log/readme, and original extracted 016Z-C source/script/tests/log/readme. 016Z-C supersedes B and initial policy; do not apply the three cumulatively.
- Source baseline: 28146a5895d769fb3f45fbee17c1fc1e65ba7d55. Archive commit parent: d22bd22f5fd8cbe4d592d6a4223170b230ad01a1. The nine input source/workflow Git blob IDs in 016Z-C were checked against this parent and all nine match. Parent only changed engineering documentation. The candidate script currently refuses any HEAD different from its original pinned baseline: do not bypass the guard; review and deliberately rebase against current HEAD with fresh exact input hashes and a clean checkout.

## Independent tests, rerun from extracted archive
Environment: local isolated Linux container, Node v22.16.0, Git patch dry-run in empty temporary repository for the initial two new files, no real clinic records or network/SQL access. Completed 2026-12-11T00:18:11Z. The tests execute actual helper source with synthetic fixtures/callbacks, not full app browser/SQL E2E.

| Stable evidence ID | Check | Result |
|---|---|---|
| MD-TST-016Z-004-001 | 016Z: git apply --check, git apply, node --test scripts/standalone-settlement*.test.mjs | 38 PASS, 0 FAIL, 0 SKIP |
| MD-TST-016Z-004-002 | 016Z-B: node --test scripts/standalone-settlement*.test.mjs | 54 PASS, 0 FAIL, 0 SKIP |
| MD-TST-016Z-004-003 | 016Z-C: node --test scripts/standalone-settlement*.test.mjs | 58 PASS, 0 FAIL, 0 SKIP |
| MD-TST-016Z-004-004 | Python compile check of both apply_candidate.py files; xz integrity check; SHA-256 and exact Git blob identity | PASS |
| MD-TST-016Z-004-005 | Compare all nine candidate original source/workflow hashes with current parent Git tree | 9/9 match |
| MD-TST-016Z-004-006 | Local full checkout, integrated typecheck/build, full regression, PostgreSQL/HTTP/SSE, browser, device and app E2E on candidate | NOT RUN — git ls-remote still failed DNS resolution of github.com; dependencies/full tree not available |

The 38/54/58 are overlapping candidate revisions, not 150 distinct new tests. The latest candidate is 58/58. Prior application CI 48539601621 verified 219/219 before candidate work; documentation-only CI 48676542997 on parent completed successfully. Neither CI run tested the new integration. Existing test logs within archive are historical; above are this turn's independently rerun summaries.

## Resume in a permitted, clean full checkout
Extract into a temporary directory, inspect source and the pinned-base script. Rebase 016Z-C to the actual HEAD with history preserved. Re-run every prior test and all relevant local gate checks; compare exact diff, run isolated synthetic DB and browser E2E. Do not copy the candidate archive into runtime or deploy. Current application code, workflow, main, clinical records and all OPEN register items remain unchanged. Candidate integration stays BLOCKED / CANDIDATE_NOT_APPLIED. After verified integration, push one reviewed code commit to security branch and track exact CI, preview, and acceptance under MD-ENG-TRACE-001.

ZERO CONTEXT LOSS — NO UNVERIFIED APPLICATION PUSH — NO MERGE / RELEASE / DEPLOY.
