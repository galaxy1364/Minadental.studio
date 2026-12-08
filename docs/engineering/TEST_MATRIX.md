# Test matrix and evidence

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

| Suite | Count/Result | Evidence |
|---|---|---|
| public metadata + price + treatment access + outbox + cache scope + vault + private index + encrypted outbox + archive + preview + lease | 78/78 PASS | [48179889936](https://github.com/galaxy1364/Minadental.studio/actions/runs/48179889936) exact c222e8002002b30c49beaca39117b8dd65ebaadd |
| staff credential policy | 8 new defined | [48180648712](https://github.com/galaxy1364/Minadental.studio/actions/runs/48180648712) |
| total Node | 86 defined | Stage 012 CI 48180648712 failed; inspect exact job logs and repair before further feature changes. |
| TypeScript/Vite/fixture/static HTTP | PASS at last verified SHA | 48179889936 |
| PostgreSQL authenticated integration | NOT RUN / no evidence | isolated fixture DB needed |
| Firestore emulator rules | NOT RUN / no evidence | rules test harness |
| Playwright Chromium/WebKit actual UI | NOT RUN / no evidence | synthetic clinical flows |
| IndexedDB real browser, multitab, migration and restore | NOT RUN / no evidence | required |
| Physical iPhone/Android and signed native artifacts | NOT RUN / no evidence | required |

Other existing scripts heavy-live-e2e-suite.ts, master-certification-suite.ts, pre-release-full-audit.ts, ultra-heavy-live-audit.ts require methodology audit before execution. Never use live patients in destructive stress tests. CI smoke is not a comprehensive UI or DB integration test. Record test command, SHA, runtime, logs and failure/retest history.
