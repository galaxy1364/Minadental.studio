import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import {
  buildRealEngineeringQualityReport,
  parseBugRegistryMarkdown,
  parseRequirementsRegistryMarkdown,
} from '../src/server/engineeringQuality.ts';
import { csrfOriginGuardMiddleware } from '../src/server/securityMiddleware.ts';
import { buildPersianRtlCsv, sanitizeSpreadsheetCell } from '../src/domain/dataMigration.ts';
import { normalizePersianTextPure } from '../src/domain/clinicRules.ts';

const ROOT = process.cwd();

function mockReqRes(opts: {
  method?: string;
  path?: string;
  headers?: Record<string, string>;
}): {
  req: Request;
  res: Response;
  getStatus: () => number;
  getBody: () => unknown;
  wasNextCalled: () => boolean;
  next: NextFunction;
} {
  let statusCode = 200;
  let body: unknown = null;
  let nextCalled = false;
  const normalizedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers || {})) {
    normalizedHeaders[k.toLowerCase()] = v;
  }
  const req = {
    method: opts.method || 'POST',
    path: opts.path || '/sql/entity',
    headers: normalizedHeaders,
  } as unknown as Request;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;
  const next: NextFunction = () => {
    nextCalled = true;
  };
  return {
    req,
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    wasNextCalled: () => nextCalled,
    next,
  };
}

test('V4-REQ-013: Engineering quality reader loads real registries without fabricating GREEN', () => {
  const report = buildRealEngineeringQualityReport({
    rootDir: ROOT,
    dbIntegrity: {
      queried: true,
      rlsTablesEnabled: 0,
      totalPublicTables: 25,
      excludeConstraintsCount: 0,
      foreignKeysCount: 0,
      ledgerEntriesCount: 0,
    },
  });

  assert.ok(report.version.length >= 5);
  assert.ok(report.buildCode >= 10000);
  assert.equal(report.testRegistry.totalRows, 628);
  assert.ok(report.requirements.total >= 20);
  assert.ok(report.bugs.total >= 40);
  assert.equal(report.modules.total, 18);
  // Real blockers (NO_GIT_REPO, RLS=0, physical devices pending) MUST keep operational verdict HOLD
  assert.equal(report.overallOperationalVerdict, 'RED_HOLD_REAL_DATA');
  if (fs.existsSync(path.resolve(process.cwd(), '.git'))) {
    assert.ok(!report.openBlockers.includes('NO_GIT_REPO'));
  } else {
    assert.ok(report.openBlockers.includes('NO_GIT_REPO'));
  }
  assert.ok(report.openBlockers.includes('DB_RLS_NOT_ACTIVE'));

  // Verify admin-only route & admin-only UI binding exist
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.ok(serverSrc.includes("'/api/sql/engineering/quality-status'"));
  assert.ok(serverSrc.includes('isClinicAdmin(ctx)'));
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/modules/SettingsBackupStaffModule.tsx'), 'utf8');
  assert.ok(settingsSrc.includes('fetchEngineeringQualityStatusApi'));
  assert.ok(settingsSrc.includes('qualityReport.overallOperationalVerdict'));
});

test('V4-M11-001: CSRF middleware enforces origin on cookie mutations and supports comma-separated proxy hosts', () => {
  // 1. Cookie mutation with missing Origin/Referer/X-Requested-With MUST be rejected (403)
  const missingOrigin = mockReqRes({
    headers: {
      cookie: 'minadental_staff_session=mdstaff.abc.def',
      host: 'clinic.example.com',
    },
  });
  csrfOriginGuardMiddleware(missingOrigin.req, missingOrigin.res, missingOrigin.next);
  assert.equal(missingOrigin.wasNextCalled(), false);
  assert.equal(missingOrigin.getStatus(), 403);
  assert.equal((missingOrigin.getBody() as { code?: string }).code, 'CSRF_ORIGIN_MISSING');

  // 2. Evil Origin with session cookie MUST be rejected (403)
  const evilOrigin = mockReqRes({
    headers: {
      cookie: 'minadental_staff_session=mdstaff.abc.def',
      origin: 'https://attacker.invalid',
      host: 'clinic.example.com',
    },
  });
  csrfOriginGuardMiddleware(evilOrigin.req, evilOrigin.res, evilOrigin.next);
  assert.equal(evilOrigin.wasNextCalled(), false);
  assert.equal(evilOrigin.getStatus(), 403);
  assert.equal((evilOrigin.getBody() as { code?: string }).code, 'CSRF_ORIGIN_MISMATCH');

  // 3. Multi-proxy comma-separated x-forwarded-host matching Origin MUST succeed
  const multiProxyOk = mockReqRes({
    headers: {
      cookie: 'minadental_staff_session=mdstaff.abc.def',
      origin: 'https://clinic.example.com',
      'x-forwarded-host': 'clinic.example.com, 10.0.0.5:3000',
    },
  });
  csrfOriginGuardMiddleware(multiProxyOk.req, multiProxyOk.res, multiProxyOk.next);
  assert.equal(multiProxyOk.wasNextCalled(), true);

  // 4. Bearer token mutations bypass cookie CSRF restriction
  const bearerOk = mockReqRes({
    headers: {
      authorization: 'Bearer header.payload.sig',
    },
  });
  csrfOriginGuardMiddleware(bearerOk.req, bearerOk.res, bearerOk.next);
  assert.equal(bearerOk.wasNextCalled(), true);
});

test('V4-M12-001: Financial CSV export blocks whitespace/ZWNJ/newline formula injection and server validates dateKey', () => {
  const dangerousCells = [
    '=1+1',
    '  =HYPERLINK("https://evil.test","click")',
    '\u200C=CMD()',
    '\t+SUM(A1:A2)',
    '\n@SUM(1,2)',
  ];
  for (const cell of dangerousCells) {
    const out = sanitizeSpreadsheetCell(cell);
    assert.ok(out.startsWith("'"), `Formula payload must be apostrophe-neutralized: ${JSON.stringify(cell)}`);
  }

  // Pure signed integer remains untouched (never flagged as formula)
  assert.equal(sanitizeSpreadsheetCell('-250000'), '-250000');

  const csv = buildPersianRtlCsv(
    ['بیمار', 'یادداشت'],
    [['محمد رضایی', '  =1+1']],
    { convertDigitsToPersian: true }
  );
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'  =۱+۱"'));

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  assert.ok(
    serverSrc.includes("isValidJalaliDateKeyPure(dateKey)"),
    'M12 financial-report route must validate Jalali dateKey'
  );
});

test('V4-M15-002: Public online booking enforces not_collected medicalHistoryStatus and Arabic/Persian doctor normalization', () => {
  const repoSrc = fs.readFileSync(path.join(ROOT, 'src/db/clinicRepo.ts'), 'utf8');
  const startIdx = repoSrc.indexOf('export async function createPublicBookingSql');
  assert.ok(startIdx >= 0);
  const fnSlice = repoSrc.slice(startIdx, startIdx + 6500);

  assert.ok(fnSlice.includes("(cleanName.match(/\\p{L}/gu) || []).length < 2"));
  assert.ok(fnSlice.includes("medicalHistoryStatus: 'not_collected'"));
  assert.ok(fnSlice.includes("medicalAlerts: ''"));
  assert.ok(fnSlice.includes('normalizePersianTextPure(a.doctorName) === cleanDoctorNorm'));
});

test('V4-L14-MUTATION-ROUND10: controlled mutants MUT-017..MUT-020 are 100% killed', () => {
  const mutants: Array<{ id: string; killed: boolean }> = [];

  // MUT-017: What if requirement status summary counted BLOCKED/NOT_RUN as DONE?
  const mutReq = parseRequirementsRegistryMarkdown(
    '| `REQ-X-01` | 1.0 | 2026 | test | M01 | acc | **BLOCKED** |'
  );
  mutants.push({
    id: 'MUT-017',
    killed: mutReq.done === 0 && mutReq.blocked === 1,
  });

  // MUT-018: What if leading whitespace before '=' bypassed CSV formula neutralization?
  const mutCsv = sanitizeSpreadsheetCell(' \u200C=CMD|"/C calc"!A0');
  mutants.push({
    id: 'MUT-018',
    killed: mutCsv.startsWith("'"),
  });

  // MUT-019: What if comma-separated x-forwarded-host wasn't split (failing multi-proxy match or allowing bypass)?
  const mutCsrf = mockReqRes({
    headers: {
      cookie: 'minadental_staff_session=mdstaff.a.b',
      origin: 'https://clinic.example.com',
      'x-forwarded-host': 'clinic.example.com, internal.lb',
    },
  });
  csrfOriginGuardMiddleware(mutCsrf.req, mutCsrf.res, mutCsrf.next);
  const mutBug = parseBugRegistryMarkdown('| `BUG-T-1` | P0 | **باز** | x | y |');
  mutants.push({
    id: 'MUT-019',
    killed: mutCsrf.wasNextCalled() && mutBug.open === 1 && mutBug.openIds.includes('BUG-T-1'),
  });

  // MUT-020: What if doctor names with Arabic ي/ك and ZWNJ didn't match in public booking overlap?
  const mutDocA = normalizePersianTextPure('دکتر علي\u200Cاکبری');
  const mutDocB = normalizePersianTextPure('دکتر علی اکبری');
  mutants.push({
    id: 'MUT-020',
    killed: mutDocA === mutDocB,
  });

  for (const m of mutants) {
    assert.equal(m.killed, true, `${m.id} survived!`);
  }
  assert.equal(mutants.length, 4);
});
