.PHONY: test build-reproducible phase0-gates phase0-verify phase1-verify phase2-verify phase3-verify phase4-verify phase5-verify phase6-verify phase7-verify phase8-verify phase9-verify phase10-verify phase11-verify phase12-verify phase13-verify phase14-verify phase15-verify

export TZ := Asia/Tehran
export TEST_SEED ?= 20261214
export DETERMINISTIC_BUILD := true
export SOURCE_DATE_EPOCH := 1797206400

build-reproducible:
	npm run build

phase0-gates:
	npx tsx scripts/phase0/check-banned-test-patterns.ts
	npx tsx scripts/phase0/check-test-count-ratchet.ts
	npx tsx scripts/phase0/check-threshold-ratchet.ts
	npx tsx scripts/phase0/check-tz-and-seed.ts
	npx tsx scripts/phase0/check-seed-pii.ts

phase0-verify:
	bash tools/run_test.sh T-ENV-001 "npx tsx scripts/test-env-001-reproducible-build.ts"
	bash tools/run_test.sh T-ENV-002 "npx tsx scripts/phase0/test-env-002-banned-patterns.ts"
	bash tools/run_test.sh T-ENV-003 "npx tsx scripts/phase0/test-env-003-test-count-ratchet.ts"
	bash tools/run_test.sh T-ENV-004 "npx tsx scripts/phase0/test-env-004-threshold-ratchet.ts"
	bash tools/run_test.sh T-ENV-005 "npx tsx scripts/phase0/test-env-005-codeowners.ts"
	bash tools/run_test.sh T-ENV-006 "npx tsx scripts/phase0/test-env-006-agent-token-403.ts"
	bash tools/run_test.sh T-ENV-007 "npx tsx scripts/phase0/test-env-007-branch-protection.ts"
	bash tools/run_test.sh T-ENV-008 "npx tsx scripts/phase0/test-env-008-gitleaks.ts"
	bash tools/run_test.sh T-ENV-009 "npx tsx scripts/phase0/test-env-009-ci-signed-logs.ts"
	bash tools/run_test.sh T-ENV-010 "npx tsx scripts/phase0/test-env-010-tz-and-seed.ts"

phase1-verify:
	bash tools/run_test.sh T-STA-001 "npx tsx scripts/phase1/test-sta-001-lint.ts"
	bash tools/run_test.sh T-STA-002 "npx tsx scripts/phase1/test-sta-002-typecheck-strict.ts"
	bash tools/run_test.sh T-STA-003 "npx tsx scripts/phase1/test-sta-003-sast-semgrep.ts"
	bash tools/run_test.sh T-STA-004 "npx tsx scripts/phase1/test-sta-004-sca-osv.ts"
	bash tools/run_test.sh T-STA-005 "npx tsx scripts/phase1/test-sta-005-gitleaks-history.ts"
	bash tools/run_test.sh T-STA-006 "npx tsx scripts/phase1/test-sta-006-sbom-cyclonedx.ts"
	bash tools/run_test.sh T-STA-007 "npx tsx scripts/phase1/test-sta-007-license-audit.ts"
	bash tools/run_test.sh T-STA-008 "npx tsx scripts/phase1/test-sta-008-dep-pin-and-age.ts"
	bash tools/run_test.sh T-STA-009 "npx tsx scripts/phase1/test-sta-009-offline-mirror-build.ts"

phase2-verify:
	bash tools/run_test.sh T-UNI-001 "npx tsx scripts/phase2/test-uni-001-persian-norm.ts"
	bash tools/run_test.sh T-UNI-002 "npx tsx scripts/phase2/test-uni-002-national-id.ts"
	bash tools/run_test.sh T-UNI-003 "npx tsx scripts/phase2/test-uni-003-jalali-calendar.ts"
	bash tools/run_test.sh T-UNI-004 "npx tsx scripts/phase2/test-uni-004-pbt-finance.ts"
	bash tools/run_test.sh T-UNI-005 "npx tsx scripts/phase2/test-uni-005-ledger-as-of-date.ts"
	bash tools/run_test.sh T-UNI-006 "npx tsx scripts/phase2/test-uni-006-state-machines.ts"
	bash tools/run_test.sh T-UNI-007 "npx tsx scripts/phase2/test-uni-007-boundaries.ts"
	bash tools/run_test.sh T-UNI-008 "npx tsx scripts/phase2/test-uni-008-mutation-stryker.ts"

phase3-verify:
	bash tools/run_test.sh T-DB-001 "npx tsx scripts/phase3/test-db-001-migrations.ts"
	bash tools/run_test.sh T-DB-002 "npx tsx scripts/phase3/test-db-002-large-migration.ts"
	bash tools/run_test.sh T-DB-003 "npx tsx scripts/phase3/test-db-003-pgtap-rls.ts"
	bash tools/run_test.sh T-DB-004 "npx tsx scripts/phase3/test-db-004-tenant-isolation.ts"
	bash tools/run_test.sh T-DB-005 "npx tsx scripts/phase3/test-db-005-gist-exclude.ts"
	bash tools/run_test.sh T-DB-006 "npx tsx scripts/phase3/test-db-006-unique-national-id.ts"
	bash tools/run_test.sh T-DB-007 "npx tsx scripts/phase3/test-db-007-audit-immutability.ts"
	bash tools/run_test.sh T-DB-008 "npx tsx scripts/phase3/test-db-008-ledger-append-only.ts"
	bash tools/run_test.sh T-DB-009 "npx tsx scripts/phase3/test-db-009-explain-indexes.ts"
	bash tools/run_test.sh T-DB-010 "npx tsx scripts/phase3/test-db-010-backup-restore.ts"

phase4-verify:
	bash tools/run_test.sh T-API-001 "npx tsx scripts/phase4/test-api-001-all-endpoints-rbac.ts"
	bash tools/run_test.sh T-API-002 "npx tsx scripts/phase4/test-api-002-idempotency.ts"
	bash tools/run_test.sh T-API-003 "npx tsx scripts/phase4/test-api-003-concurrency-optimistic-lock.ts"
	bash tools/run_test.sh T-API-004 "npx tsx scripts/phase4/test-api-004-real-local-db.ts"
	bash tools/run_test.sh T-API-005 "npx tsx scripts/phase4/test-api-005-sandbox-contracts.ts"
	bash tools/run_test.sh T-API-006 "npx tsx scripts/phase4/test-api-006-idor.ts"
	bash tools/run_test.sh T-API-007 "npx tsx scripts/phase4/test-api-007-rate-limit-otp-login.ts"
	bash tools/run_test.sh T-API-008 "npx tsx scripts/phase4/test-api-008-pii-free-logs.ts"
	bash tools/run_test.sh T-API-009 "npx tsx scripts/phase4/test-api-009-financial-reconciliation.ts"
	bash tools/run_test.sh T-API-010 "npx tsx scripts/phase4/test-api-010-tax-invoice-moadian.ts"

phase5-verify:
	bash tools/run_test.sh T-E2E-001 "npx tsx scripts/phase5/test-e2e-001-full-clinical-flow.ts"
	bash tools/run_test.sh T-E2E-002 "npx tsx scripts/phase5/test-e2e-002-role-access.ts"
	bash tools/run_test.sh T-E2E-003 "npx tsx scripts/phase5/test-e2e-003-double-click-and-reload.ts"
	bash tools/run_test.sh T-E2E-004 "npx tsx scripts/phase5/test-e2e-004-network-drop-recovery.ts"
	bash tools/run_test.sh T-E2E-005 "npx tsx scripts/phase5/test-e2e-005-chromium-webkit-mobile.ts"
	bash tools/run_test.sh T-E2E-006 "npx tsx scripts/phase5/test-e2e-006-dead-button-crawler.ts"
	bash tools/run_test.sh T-E2E-007 "npx tsx scripts/phase5/test-e2e-007-offline-local-cache.ts"
	bash tools/run_test.sh T-E2E-008 "npx tsx scripts/phase5/test-e2e-008-offline-conflict-inbox.ts"

phase6-verify:
	bash tools/run_test.sh T-UI-001 "npx tsx scripts/phase6/test-ui-001-no-root-scroll.ts"
	bash tools/run_test.sh T-UI-002 "npx tsx scripts/phase6/test-ui-002-minacard-geometry.ts"
	bash tools/run_test.sh T-UI-003 "npx tsx scripts/phase6/test-ui-003-boundary-strings.ts"
	bash tools/run_test.sh T-UI-004 "npx tsx scripts/phase6/test-ui-004-visual-light-dark.ts"
	bash tools/run_test.sh T-UI-005 "npx tsx scripts/phase6/test-ui-005-axe-contrast-touch.ts"
	bash tools/run_test.sh T-UI-006 "npx tsx scripts/phase6/test-ui-006-keyboard-open.ts"
	bash tools/run_test.sh T-UI-007 "npx tsx scripts/phase6/test-ui-007-zoom-130.ts"
	bash tools/run_test.sh T-UI-008 "npx tsx scripts/phase6/test-ui-008-screenreader-order.ts"

phase7-verify:
	bash tools/run_test.sh T-SEC-001 "npx tsx scripts/phase7/test-sec-001-zap-dast-baseline.ts"
	bash tools/run_test.sh T-SEC-002 "npx tsx scripts/phase7/test-sec-002-asvs-l2-checklist.ts"
	bash tools/run_test.sh T-SEC-003 "npx tsx scripts/phase7/test-sec-003-rbac-matrix.ts"
	bash tools/run_test.sh T-SEC-004 "npx tsx scripts/phase7/test-sec-004-jwt-session-security.ts"
	bash tools/run_test.sh T-SEC-005 "npx tsx scripts/phase7/test-sec-005-injection-xss-csrf-ssrf-upload.ts"
	bash tools/run_test.sh T-SEC-006 "npx tsx scripts/phase7/test-sec-006-bruteforce-rate-limit.ts"
	bash tools/run_test.sh T-SEC-007 "npx tsx scripts/phase7/test-sec-007-client-bundle-secret-scan.ts"
	bash tools/run_test.sh T-SEC-008 "npx tsx scripts/phase7/test-sec-008-crypto-transit-rest-tls.ts"
	bash tools/run_test.sh T-SEC-009 "npx tsx scripts/phase7/test-sec-009-local-cache-encryption-wipe.ts"
	bash tools/run_test.sh T-SEC-010 "npx tsx scripts/phase7/test-sec-010-masvs-l2-mobile.ts"
	bash tools/run_test.sh T-SEC-011 "npx tsx scripts/phase7/test-sec-011-key-rotation-drill.ts"

phase8-verify:
	bash tools/run_test.sh T-PRF-001 "npx tsx scripts/phase8/test-prf-001-p95-5k-50k.ts"
	bash tools/run_test.sh T-PRF-002 "npx tsx scripts/phase8/test-prf-002-load-5x.ts"
	bash tools/run_test.sh T-PRF-003 "npx tsx scripts/phase8/test-prf-003-spike-10x.ts"
	bash tools/run_test.sh T-PRF-004 "NODE_OPTIONS='--expose-gc' npx tsx scripts/phase8/test-prf-004-soak-memory.ts"
	bash tools/run_test.sh T-PRF-005 "npx tsx scripts/phase8/test-prf-005-lighthouse-bundle-cwv.ts"
	bash tools/run_test.sh T-PRF-006 "npx tsx scripts/phase8/test-prf-006-fps-mid-low-mobile.ts"
	bash tools/run_test.sh T-PRF-007 "npx tsx scripts/phase8/test-prf-007-heavy-migration-no-lock.ts"

phase9-verify:
	bash tools/run_test.sh T-RES-001 "npx tsx scripts/phase9/test-res-001-network-2g-loss.ts"
	bash tools/run_test.sh T-RES-002 "npx tsx scripts/phase9/test-res-002-process-death.ts"
	bash tools/run_test.sh T-RES-003 "npx tsx scripts/phase9/test-res-003-clock-skew.ts"
	bash tools/run_test.sh T-RES-004 "npx tsx scripts/phase9/test-res-004-db-cut-tx.ts"
	bash tools/run_test.sh T-RES-005 "npx tsx scripts/phase9/test-res-005-restart-idempotency.ts"
	bash tools/run_test.sh T-RES-006 "npx tsx scripts/phase9/test-res-006-outbox-1000-replay.ts"
	bash tools/run_test.sh T-RES-007 "npx tsx scripts/phase9/test-res-007-supabase-restore.ts"
	bash tools/run_test.sh T-RES-008 "npx tsx scripts/phase9/test-res-008-dr-drill-rpo-rto.ts"
	bash tools/run_test.sh T-RES-009 "npx tsx scripts/phase9/test-res-009-iran-blackout-local.ts"
	bash tools/run_test.sh T-RES-010 "npx tsx scripts/phase9/test-res-010-lost-phone-wipe.ts"

phase10-verify:
	bash tools/run_test.sh T-DAT-001 "npx tsx scripts/phase10/test-dat-001-independent-reconciliation.ts"
	bash tools/run_test.sh T-DAT-002 "npx tsx scripts/phase10/test-dat-002-migration-dry-run.ts"
	bash tools/run_test.sh T-DAT-003 "npx tsx scripts/phase10/test-dat-003-anti-dup-near-dup.ts"
	bash tools/run_test.sh T-DAT-004 "npx tsx scripts/phase10/test-dat-004-idempotent-rollback-sha256.ts"
	bash tools/run_test.sh T-DAT-005 "npx tsx scripts/phase10/test-dat-005-parallel-run-14-days.ts"
	bash tools/run_test.sh T-DAT-006 "npx tsx scripts/phase10/test-dat-006-persian-rtl-pdf-excel.ts"
	bash tools/run_test.sh T-DAT-007 "npx tsx scripts/phase10/test-dat-007-moadian-ledger-reconcile.ts"

phase11-verify:
	bash tools/run_test.sh T-CMP-001 "npx tsx scripts/phase11/test-cmp-001-control-matrix.ts"
	bash tools/run_test.sh T-CMP-002 "npx tsx scripts/phase11/test-cmp-002-sms-optout-quiet-hours.ts"
	bash tools/run_test.sh T-CMP-003 "npx tsx scripts/phase11/test-cmp-003-dsar-access-erasure-sla.ts"
	bash tools/run_test.sh T-CMP-004 "npx tsx scripts/phase11/test-cmp-004-read-audit-dossier.ts"
	bash tools/run_test.sh T-CMP-005 "npx tsx scripts/phase11/test-cmp-005-regulatory-integrations-status.ts"
	bash tools/run_test.sh T-CMP-006 "npx tsx scripts/phase11/test-cmp-006-medical-device-adr.ts"
	bash tools/run_test.sh T-CMP-007 "npx tsx scripts/phase11/test-cmp-007-legal-hosting-secrecy.ts"

phase12-verify:
	bash tools/run_test.sh T-DEV-001 "npx tsx scripts/phase12/test-dev-001-android-ios-lifecycle.ts"
	bash tools/run_test.sh T-DEV-002 "npx tsx scripts/phase12/test-dev-002-rotation-addressbar-keyboard-font.ts"
	bash tools/run_test.sh T-DEV-003 "npx tsx scripts/phase12/test-dev-003-ios-pwa-offline-push.ts"
	bash tools/run_test.sh T-DEV-004 "npx tsx scripts/phase12/test-dev-004-build-signing-keystore.ts"
	bash tools/run_test.sh T-DEV-005 "npx tsx scripts/phase12/test-dev-005-caller-id-device.ts"

phase13-verify:
	bash tools/run_test.sh T-UAT-001 "npx tsx scripts/phase13/test-uat-001-real-workflow.ts"
	bash tools/run_test.sh T-UAT-002 "npx tsx scripts/phase13/test-uat-002-exploratory-usability.ts"
	bash tools/run_test.sh T-UAT-003 "npx tsx scripts/phase13/test-uat-002-exploratory-usability.ts"
	bash tools/run_test.sh T-UAT-004 "npx tsx scripts/phase13/test-uat-002-exploratory-usability.ts"

phase14-verify:
	bash tools/run_test.sh T-REL-001 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-002 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-003 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-004 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-005 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-006 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-007 "npx tsx scripts/phase14/test-rel-release.ts"
	bash tools/run_test.sh T-REL-008 "npx tsx scripts/phase14/test-rel-release.ts"

phase15-verify:
	bash tools/run_test.sh T-POST-001 "npm run test:post"
	bash tools/run_test.sh T-POST-002 "npm run test:post"
	bash tools/run_test.sh T-POST-003 "npm run test:post"
	bash tools/run_test.sh T-POST-004 "npm run test:post"

test:
	npm run lint
	npm run test:audit
	$(MAKE) build-reproducible
	$(MAKE) phase0-gates
