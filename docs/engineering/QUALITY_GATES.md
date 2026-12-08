# Quality gates

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

PASS means exact SHA and actual evidence; defined tests are not passing tests. GitHub CI = Node regressions + TypeScript + Vite + fixture/static/HTTP smoke, not E2E. Record failures and subsequent verified fixes. Local full checkout previously blocked by DNS; report limitations, don't claim local integration.

Before branch push: inspect exact HEAD, focused regression tests where executable, review diff and protect records; if local tests unavailable, disclose and use remote validation as a provisional change, never release approval. Before merge: all applicable gates, protected main, reviewed PR, clean CI, actual DB/browser E2E with synthetic data, credential incident containment, recovery and rollback drill. Before release: user approval; verify PWA metadata and actual APK/IPA build/sign/installation, no unsigned fallback, separate physical devices from emulators. Never certify if any critical open issue.

GATE 000 exit additionally requires secure credential lifecycle, permission tests for all paths including Firestore, encryption/migration and tested recovery, no stale data or lost drafts, documented current scope. See TEST_MATRIX and KNOWN_ISSUES.
