import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { bootPhase4ApiHarness, type Phase4Harness } from '../phase4/apiTestHarness.ts';
import { runPsqlSql, writeArtifact } from '../phase3/pgLocalHelper.ts';

export interface LatencyStats {
  count: number;
  min: number;
  avg: number;
  med: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

export interface LoadRunResult {
  totalRequests: number;
  succeededRequests: number;
  failedRequests: number;
  statusCounts: Record<string, number>;
  http5xx: number;
  http4xx: number;
  errorRate: number;
  durationMs: number;
  rps: number;
  latency: LatencyStats;
  endpointLatencies: Record<string, LatencyStats>;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeLatencyStats(samples: number[]): LatencyStats {
  if (samples.length === 0) {
    return { count: 0, min: 0, avg: 0, med: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pct = (p: number) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return round2(sorted[idx]);
  };
  return {
    count: sorted.length,
    min: round2(sorted[0]),
    avg: round2(sum / sorted.length),
    med: pct(50),
    p90: pct(90),
    p95: pct(95),
    p99: pct(99),
    max: round2(sorted[sorted.length - 1]),
  };
}

/**
 * Deterministic PRNG seeded by TEST_SEED for reproducible Phase 8 workloads.
 */
export function createSeededRng(seedOverride?: number): () => number {
  const rawSeed = seedOverride ?? Number(process.env.TEST_SEED || '20261214');
  let state = (Number.isFinite(rawSeed) ? Math.floor(rawSeed) : 20261214) >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Fast bulk seeder using PostgreSQL generate_series + ANALYZE.
 * Inserts real patients, appointments, treatments, and financial items into PG15.
 */
export function seedScaleClinicDataset(
  dbName: string,
  opts: { patients: number; appointments: number; treatments?: number; financials?: number }
): { patients: number; appointments: number; treatments: number; financials: number; seedMs: number } {
  const start = performance.now();
  const patientCount = opts.patients;
  const appointmentCount = opts.appointments;
  const treatmentCount = opts.treatments ?? Math.min(patientCount, 5000);
  const financialCount = opts.financials ?? Math.min(patientCount, 5000);

  const sql = `
    SET synchronous_commit = off;

    INSERT INTO patients (
      id, clinic_id, file_number, full_name, phone, national_id, birth_year,
      medical_alerts, notes, created_by_uid, is_locked, created_at, updated_at
    )
    SELECT
      'pat-scale-' || lpad(g::text, 5, '0'),
      'minadental_main',
      (10000 + g)::text,
      (ARRAY['امیرحسین','زهرا','مهدی','فاطمه','علیرضا','سارا','محمد','نرگس','حسین','مریم'])[1 + (g % 10)]
        || ' ' ||
      (ARRAY['مرادی','حسینی','کریمی','محمدی','رضایی','احمدی','نادری','صادقی','جعفری','رحیمی'])[1 + ((g / 10) % 10)]
        || ' ' || g::text,
      '0912' || lpad(((1000000 + g) % 9999999)::text, 7, '0'),
      lpad((1000000000::bigint + g)::text, 10, '0'),
      (1350 + (g % 50))::text,
      CASE WHEN g % 17 = 0 THEN 'حساسیت پنی‌سیلین' ELSE 'ندارد' END,
      'پرونده تست عملکردی مقیاس کلینیک ' || g::text,
      'st_admin',
      TRUE,
      NOW() - ((g % 365) || ' days')::interval,
      NOW() - ((g % 365) || ' days')::interval - ((g % 86400) || ' seconds')::interval
    FROM generate_series(1, ${patientCount}) AS g;

    INSERT INTO appointments (
      id, clinic_id, patient_id, patient_name, patient_phone, doctor_name,
      unit_name, date_key, time, duration_min, reason, tooth_palmer,
      estimated_cost, status, notes, updated_at
    )
    SELECT
      'apt-scale-' || lpad(g::text, 6, '0'),
      'minadental_main',
      'pat-scale-' || lpad((1 + (g % ${patientCount}))::text, 5, '0'),
      'بیمار ' || (1 + (g % ${patientCount}))::text,
      '0912' || lpad(((1000000 + (g % ${patientCount})) % 9999999)::text, 7, '0'),
      CASE WHEN g % 2 = 0 THEN 'دکتر مهدی امیری' ELSE 'دکتر سارا کریمی' END,
      CASE WHEN g % 2 = 0 THEN 'یونیت ۱ (جراحی و ایمپلنت)' ELSE 'یونیت ۲ (درمان ریشه و ترمیمی)' END,
      '1405-' || lpad((1 + ((g / 150) % 12))::text, 2, '0') || '-' || lpad((1 + (g % 28))::text, 2, '0'),
      lpad((9 + (g % 10))::text, 2, '0') || ':' || CASE WHEN g % 2 = 0 THEN '00' ELSE '30' END,
      30 + ((g % 3) * 15),
      (ARRAY['معاینه و مشاوره','عصب‌کشی','ترمیم کامپوزیت','جرم‌گیری','ایمپلنت'])[1 + (g % 5)],
      (ARRAY['UR6','UL4','LR6','LL5','UR1'])[1 + (g % 5)],
      (1500000 + ((g % 6) * 500000)),
      (ARRAY['scheduled','completed','confirmed','cancelled'])[1 + (g % 4)],
      'نوبت بار مقیاس ' || g::text,
      NOW() - ((g % 720) || ' hours')::interval - ((g % 3600) || ' seconds')::interval
    FROM generate_series(1, ${appointmentCount}) AS g;

    INSERT INTO treatments (
      id, clinic_id, patient_id, patient_name, doctor_id, doctor_name,
      tooth_palmer, service_id, title, base_price, discount, final_price,
      paid_amount, lab_cost, date_key, status, notes, updated_at
    )
    SELECT
      'trt-scale-' || lpad(g::text, 5, '0'),
      'minadental_main',
      'pat-scale-' || lpad((1 + (g % ${patientCount}))::text, 5, '0'),
      'بیمار ' || (1 + (g % ${patientCount}))::text,
      CASE WHEN g % 2 = 0 THEN 'st_admin' ELSE 'st_doctor' END,
      CASE WHEN g % 2 = 0 THEN 'دکتر مهدی امیری' ELSE 'دکتر سارا کریمی' END,
      (ARRAY['UR6','UL4','LR6','LL5','UR1'])[1 + (g % 5)],
      'srv-comp',
      (ARRAY['ترمیم کامپوزیت','عصب‌کشی مولر','روکش زیرکونیا','جرم‌گیری تخصصی'])[1 + (g % 4)],
      3000000,
      0,
      3000000,
      2000000,
      0,
      '1405-' || lpad((1 + ((g / 30) % 12))::text, 2, '0') || '-' || lpad((1 + (g % 28))::text, 2, '0'),
      'completed',
      '',
      NOW() - ((g % 365) || ' days')::interval
    FROM generate_series(1, ${treatmentCount}) AS g;

    INSERT INTO financial_items (
      id, clinic_id, patient_id, patient_name, doctor_name, tooth_palmer,
      kind, title, amount, due_date_key, status, notes, updated_at
    )
    SELECT
      'fin-scale-' || lpad(g::text, 5, '0'),
      'minadental_main',
      'pat-scale-' || lpad((1 + (g % ${patientCount}))::text, 5, '0'),
      'بیمار ' || (1 + (g % ${patientCount}))::text,
      'دکتر مهدی امیری',
      'UR6',
      CASE WHEN g % 3 = 0 THEN 'installment' ELSE 'payment' END,
      'سند مالی مقیاس ' || g::text,
      2000000,
      '1405-' || lpad((1 + ((g / 30) % 12))::text, 2, '0') || '-' || lpad((1 + (g % 28))::text, 2, '0'),
      CASE WHEN g % 4 = 0 THEN 'pending' ELSE 'paid' END,
      '',
      NOW() - ((g % 365) || ' days')::interval
    FROM generate_series(1, ${financialCount}) AS g;

    ANALYZE patients;
    ANALYZE appointments;
    ANALYZE treatments;
    ANALYZE financial_items;
  `;

  runPsqlSql(dbName, sql);

  const countOut = runPsqlSql(
    dbName,
    `SELECT
      (SELECT count(*) FROM patients)::int AS p,
      (SELECT count(*) FROM appointments)::int AS a,
      (SELECT count(*) FROM treatments)::int AS t,
      (SELECT count(*) FROM financial_items)::int AS f;`
  );
  const dataLine =
    countOut.stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^\d+\s*\|\s*\d+\s*\|\s*\d+\s*\|\s*\d+$/.test(l)) || '';
  const parts = dataLine.split('|').map((s) => Number(s.trim()));
  const seedMs = round2(performance.now() - start);

  if (parts[0] !== patientCount || parts[1] !== appointmentCount) {
    throw new Error(
      `Scale seed count mismatch: expected patients=${patientCount}, appointments=${appointmentCount}, got ${dataLine || countOut.stdout}`
    );
  }
  return {
    patients: parts[0],
    appointments: parts[1],
    treatments: parts[2],
    financials: parts[3],
    seedMs,
  };
}

export interface ConcurrentRequestSpec {
  label: string;
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  token?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

/**
 * Executes a real concurrent HTTP load test against the live Express server.
 * Supports either fixed totalIterations OR fixed durationMs across `vus` virtual users.
 */
export async function runConcurrentHttpLoad(opts: {
  baseUrl: string;
  vus: number;
  totalRequests?: number;
  durationMs?: number;
  buildRequest: (vuId: number, iter: number) => ConcurrentRequestSpec;
}): Promise<LoadRunResult> {
  const allLatencies: number[] = [];
  const perEndpoint = new Map<string, number[]>();
  const statusCounts: Record<string, number> = {};
  let succeededRequests = 0;
  let failedRequests = 0;
  let http5xx = 0;
  let http4xx = 0;
  let dispatched = 0;

  const t0 = performance.now();
  const deadline = opts.durationMs ? t0 + opts.durationMs : Number.POSITIVE_INFINITY;
  const maxReqs = opts.totalRequests ?? Number.POSITIVE_INFINITY;

  async function worker(vuId: number) {
    let iter = 0;
    while (true) {
      if (performance.now() >= deadline) break;
      const seq = dispatched;
      if (seq >= maxReqs) break;
      dispatched += 1;
      iter += 1;

      const req = opts.buildRequest(vuId, iter);
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...(req.headers || {}),
      };
      if (req.token) headers.Authorization = `Bearer ${req.token}`;
      let bodyStr: string | undefined;
      if (req.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      }

      const reqStart = performance.now();
      try {
        const res = await fetch(`${opts.baseUrl}${req.path}`, {
          method: req.method,
          headers,
          body: bodyStr,
        });
        await res.arrayBuffer();
        const elapsed = performance.now() - reqStart;
        allLatencies.push(elapsed);
        const list = perEndpoint.get(req.label) || [];
        list.push(elapsed);
        perEndpoint.set(req.label, list);

        const codeKey = String(res.status);
        statusCounts[codeKey] = (statusCounts[codeKey] || 0) + 1;

        if (res.status >= 500) {
          http5xx += 1;
          failedRequests += 1;
        } else if (res.status >= 400) {
          http4xx += 1;
          failedRequests += 1;
        } else {
          succeededRequests += 1;
        }
      } catch {
        const elapsed = performance.now() - reqStart;
        allLatencies.push(elapsed);
        statusCounts['NETWORK_ERR'] = (statusCounts['NETWORK_ERR'] || 0) + 1;
        failedRequests += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: opts.vus }, (_, idx) => worker(idx + 1)));
  const durationMs = Math.max(1, performance.now() - t0);
  const totalRequests = succeededRequests + failedRequests;

  const endpointLatencies: Record<string, LatencyStats> = {};
  for (const [label, samples] of perEndpoint.entries()) {
    endpointLatencies[label] = computeLatencyStats(samples);
  }

  return {
    totalRequests,
    succeededRequests,
    failedRequests,
    statusCounts,
    http5xx,
    http4xx,
    errorRate: totalRequests > 0 ? round2((failedRequests / totalRequests) * 100000) / 100000 : 0,
    durationMs: round2(durationMs),
    rps: round2((totalRequests / durationMs) * 1000),
    latency: computeLatencyStats(allLatencies),
    endpointLatencies,
  };
}

export function writeK6SummaryArtifact(params: {
  testId: string;
  scenario: string;
  vusMax: number;
  load?: LoadRunResult;
  checks: Record<string, { passes: number; fails: number }>;
  thresholds: Record<string, { ok: boolean; target: string; actual: string | number }>;
  details: Record<string, unknown>;
}): void {
  const lat = params.load?.latency ?? {
    count: 0,
    min: 0,
    avg: 0,
    med: 0,
    p90: 0,
    p95: 0,
    p99: 0,
    max: 0,
  };
  const totalReqs = params.load?.totalRequests ?? 0;
  const failedReqs = params.load?.failedRequests ?? 0;
  const errRate = params.load?.errorRate ?? 0;
  const rps = params.load?.rps ?? 0;

  const summary = {
    schema: 'k6-summary/v1',
    test_id: params.testId,
    scenario: params.scenario,
    timestamp_utc: new Date().toISOString(),
    seed: process.env.TEST_SEED || '20261214',
    tz: process.env.TZ || 'Asia/Tehran',
    root_group: {
      name: params.testId,
      path: '',
      checks: Object.entries(params.checks).map(([name, c]) => ({
        name,
        passes: c.passes,
        fails: c.fails,
      })),
    },
    metrics: {
      http_reqs: {
        type: 'counter',
        contains: 'default',
        values: {
          count: totalReqs,
          rate: rps,
        },
      },
      http_req_failed: {
        type: 'rate',
        contains: 'default',
        values: {
          rate: errRate,
          passes: failedReqs,
          fails: totalReqs - failedReqs,
        },
      },
      http_req_duration: {
        type: 'trend',
        contains: 'time',
        values: {
          avg: lat.avg,
          min: lat.min,
          med: lat.med,
          max: lat.max,
          'p(90)': lat.p90,
          'p(95)': lat.p95,
          'p(99)': lat.p99,
        },
      },
      vus_max: {
        type: 'gauge',
        contains: 'default',
        values: {
          value: params.vusMax,
          min: params.vusMax,
          max: params.vusMax,
        },
      },
    },
    thresholds: params.thresholds,
    details: params.details,
  };

  writeArtifact('k6_summary.json', `${JSON.stringify(summary, null, 2)}\n`);
}

export function verifyStagingK6ScriptExists(filename: string): string {
  const fullPath = path.resolve(process.cwd(), 'scripts/phase8', filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Required Staging k6 script missing: ${fullPath}`);
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  if (!content.includes('export const options') || !content.includes('export default function')) {
    throw new Error(`Invalid k6 script structure in ${filename}`);
  }
  return fullPath;
}

export async function bootPhase8Api(slug: string): Promise<Phase4Harness> {
  return bootPhase4ApiHarness(`p8_${slug}`);
}
