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

### Continuation 012A — harness compatibility and isolation

CI 48180648712 on cd2856c9c02c886796b8ecb29c34190f1a6b6a05: **86/86 Node tests passed**, TypeScript failed TS2741 in scripts/heavy-live-e2e-suite.ts (missing credentialVersion). Build/smoke skipped. Fix: positive HTTP test sessions now require real fixture staff login, negative signed unregistered session expects 401, no production auth bypass; explicit opt-in, loopback and named minadental_test_* DB checks, current_database assertion, three role credentials from environment, and row-content hashes for selected fixture tables. This is not sufficient proof of isolation (never tunnel to production); suite remains NOT RUN, other assumptions need review. New CI pending; do not certify build or actual DB/browser/device testing. No production data touched. Next: verify current HEAD CI, then staff reset/catalog/restore race + SSE/logout and draft protection before GATE 000 exit.

## Continuation 013 — shared clinic settings transaction boundary

Verified CI 48181362816 at 8ff63e6f565fbc0e875a9e3a3acc610d1fc919d5: 86/86 Node tests, TypeScript, PWA build and fixture/static/HTTP smoke PASS. New changes: shared PostgreSQL transaction advisory lock for delete password, staff password, seed, catalog settings, snapshot restore, inventory/extended operations and legacy reminder migration; reread settings inside lock, fail closed on invalid stored settings, preserve live credential/delete-lock fields rather than importing backup security fields, avoid stale catalog partial preference replacement. Migration only clears legacy reminders after matching the captured settings version within transaction. Five new pure policy tests locally PASS (5/5, expected blobs a08ab18c1fc4de124093a9cd533564c4f1a54cb1 and 7eed654d1820582f45a383736f1f3cd7caf773f3); 91 total tests defined, new CI pending. Actual PostgreSQL transaction/concurrency and rollback tests NOT RUN. Existing broad restore path still requires full selected import/backup integrity/authorization audit; no clinical restore performed. Other settings/role write paths, logout/SSE, rate limits, drafts, historic plaintext and real browser/device tests remain open. Next: verify current HEAD CI, add isolated database concurrency tests, continue logout/SSE and draft safety. GATE 000 active; NO MERGE — NO RELEASE — NO DEPLOY.
