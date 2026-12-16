import assert from 'node:assert/strict';
import { bootPhase4ApiHarness } from './apiTestHarness.ts';
import { generateValidNationalId, getSeed } from '../phase3/pgLocalHelper.ts';
import { redactPiiText, sanitizeLogPath } from '../../src/server/observability.ts';

async function main() {
  const seed = getSeed();
  const harness = await bootPhase4ApiHarness('api_008_pii_logs');

  // Synthetic PII canary values — NONE of these may appear anywhere in server logs!
  const CANARY_PHONE = '09128765432';
  const CANARY_NID = generateValidNationalId(seed + 808);
  const CANARY_EMAIL = 'zahra.hosseini.canary@example.ir';
  const CANARY_CARD = '6037991122334455';
  const CANARY_NAME = 'زهرا حسینی قناری';

  const capturedLogs: string[] = [];
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;

  console.log = (...args: unknown[]) => {
    capturedLogs.push(`[LOG] ${args.map(String).join(' ')}`);
  };
  console.warn = (...args: unknown[]) => {
    capturedLogs.push(`[WARN] ${args.map(String).join(' ')}`);
  };
  console.error = (...args: unknown[]) => {
    capturedLogs.push(`[ERR] ${args.map(String).join(' ')}`);
  };

  try {
    // 1. Trigger diverse API flows carrying all PII classes in URLs, query params, headers, and bodies
    await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      label: 'PII_CREATE_PATIENT',
      body: {
        entityType: 'patient',
        record: {
          id: `pat_pii_${seed}`,
          fileNumber: '4008',
          fullName: CANARY_NAME,
          phone: CANARY_PHONE,
          nationalId: CANARY_NID,
          notes: `email=${CANARY_EMAIL} card=${CANARY_CARD}`,
        },
      },
    });

    await harness.httpCall({
      method: 'GET',
      path: `/api/sql/patients/search?q=${encodeURIComponent(CANARY_PHONE)}&nid=${CANARY_NID}&email=${encodeURIComponent(CANARY_EMAIL)}`,
      token: harness.tokens.admin,
      label: 'PII_QUERY_STRING_SEARCH',
    });

    await harness.httpCall({
      method: 'GET',
      path: `/api/sql/patients/${CANARY_PHONE}/dossier`,
      token: harness.tokens.admin,
      label: 'PII_PATH_SEGMENT_404',
    });

    await harness.httpCall({
      method: 'POST',
      path: '/api/auth/otp/request',
      body: { phone: CANARY_PHONE },
      label: 'PII_OTP_REQUEST',
    });

    await harness.httpCall({
      method: 'POST',
      path: '/api/auth/staff-login',
      body: { identifier: CANARY_EMAIL, password: `secret-${CANARY_CARD}` },
      label: 'PII_LOGIN_FAILURE',
    });

    // Trigger intentional 400 error containing PII in request
    await harness.httpCall({
      method: 'POST',
      path: '/api/sql/entity',
      token: harness.tokens.admin,
      body: `{"broken": "${CANARY_PHONE} ${CANARY_NID} ${CANARY_EMAIL} ${CANARY_CARD}"`,
      label: 'PII_MALFORMED_ERROR',
    });

    // Also inspect observability snapshot paths (recentSlowRequests / routes)
    const obsRes = await harness.httpCall({
      method: 'GET',
      path: '/api/sql/observability',
      token: harness.tokens.admin,
      label: 'PII_OBSERVABILITY_INSPECT',
    });
    assert.equal(obsRes.status, 200);

    // 2. Direct unit verification of redaction & path sanitization helpers
    const rawDangerLog = `User ${CANARY_EMAIL} phone=${CANARY_PHONE} nid=${CANARY_NID} card=${CANARY_CARD} Authorization: Bearer mdstaff.eyJ0ZXN0IjoxfQ.abcdef123456`;
    const redactedSample = redactPiiText(rawDangerLog);
    const sanitizedPath = sanitizeLogPath(`/api/sql/patients/${CANARY_PHONE}/dossier?q=${CANARY_NID}&email=${CANARY_EMAIL}`);

    // Restore console before writing final output
    console.log = origLog;
    console.warn = origWarn;
    console.error = origError;

    // 3. Automated PII Scanner across ALL captured logs + observability JSON + redaction outputs
    const scanSurface = [
      ...capturedLogs,
      obsRes.bodyText,
      redactedSample,
      sanitizedPath,
    ].join('\n');

    const piiChecks: Array<{ label: string; pattern: RegExp }> = [
      { label: 'IRAN_MOBILE_CANARY', pattern: new RegExp(CANARY_PHONE) },
      { label: 'NATIONAL_ID_CANARY', pattern: new RegExp(CANARY_NID) },
      { label: 'EMAIL_CANARY', pattern: new RegExp(CANARY_EMAIL.replace(/\./g, '\\.'), 'i') },
      { label: 'CARD_16_DIGIT_CANARY', pattern: new RegExp(CANARY_CARD) },
      { label: 'PERSIAN_NAME_CANARY', pattern: new RegExp(CANARY_NAME) },
      { label: 'RAW_BEARER_TOKEN', pattern: /mdstaff\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/ },
    ];

    const violations: string[] = [];
    for (const check of piiChecks) {
      if (check.pattern.test(scanSurface)) {
        violations.push(check.label);
      }
    }
    assert.equal(
      violations.length,
      0,
      `PII LEAK DETECTED in server logs/observability: ${violations.join(', ')}\nSurface:\n${scanSurface}`
    );

    // Red proof: confirm the scanner WOULD catch unredacted rawDangerLog!
    const redMatches = piiChecks.filter((c) => c.label !== 'PERSIAN_NAME_CANARY' && c.pattern.test(rawDangerLog));
    assert.equal(redMatches.length, 5, 'Red proof: PII scanner must detect all 5 synthetic PII classes on unredacted text');

    harness.writeRedProof([
      `[RED-PROOF T-API-008] PII scanner detected ${redMatches.length}/5 unredacted PII patterns on raw test string.`,
      `[GREEN-PROOF T-API-008] After redactPiiText & sanitizeLogPath + live HTTP log capture (${capturedLogs.length} lines), scanner found 0 violations.`,
      `[SAMPLE REDACTED] ${redactedSample}`,
      `[SAMPLE SANITIZED PATH] ${sanitizedPath}`,
    ]);
    harness.flushTranscript(
      `T-API-008 Automated PII-Free Log Scanner (capturedLines=${capturedLogs.length}, piiViolations=0)`
    );
    harness.dumpDbAfter(`SELECT id, file_number FROM patients WHERE id = 'pat_pii_${seed}';`);

    console.log(
      `PASS_CANDIDATE T-API-008 | CAPTURED_LOG_LINES=${capturedLogs.length} | PII_CLASSES_TESTED=${piiChecks.length} | PII_VIOLATIONS=0 | RED_SCANNER_DETECTIONS=${redMatches.length}/5`
    );
  } finally {
    console.log = origLog;
    console.warn = origWarn;
    console.error = origError;
    await harness.teardown();
  }
}

main().catch((err) => {
  console.error('T-API-008 FAILED:', err);
  process.exit(1);
});
