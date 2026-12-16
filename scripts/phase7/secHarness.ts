import http from 'node:http';
import { writeArtifact } from '../phase3/pgLocalHelper.ts';
import {
  bootPhase4ApiHarness,
  type HttpResponseRecord,
  type Phase4Harness,
} from '../phase4/apiTestHarness.ts';

export interface PocEntry {
  title: string;
  request: string;
  response: string;
  verdict: 'PASS' | 'FAIL' | 'INFO';
  details?: string;
}

export interface Phase7SecHarness extends Phase4Harness {
  pocEntries: PocEntry[];
  recordPoc: (entry: PocEntry) => void;
  pocHttpCall: (opts: {
    title: string;
    method: string;
    path: string;
    token?: string;
    rawAuthHeader?: string;
    headers?: Record<string, string>;
    body?: unknown;
    expectedStatus?: number | number[];
    details?: string;
  }) => Promise<HttpResponseRecord>;
  flushPocArtifact: (testId: string, summaryTitle: string, extraSections?: string[]) => void;
}

function sendRawHttpRequest(
  baseUrl: string,
  method: string,
  reqPath: string,
  headers: Record<string, string>,
  bodyStr?: string
): Promise<{ status: number; headers: Record<string, string>; bodyText: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(baseUrl);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: Number(parsed.port || 80),
        method,
        path: reqPath,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const bodyText = Buffer.concat(chunks).toString('utf8');
          const resHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) resHeaders[k.toLowerCase()] = v.join('; ');
            else if (typeof v === 'string') resHeaders[k.toLowerCase()] = v;
          }
          resolve({
            status: res.statusCode || 0,
            headers: resHeaders,
            bodyText,
          });
        });
      }
    );
    req.on('error', reject);
    if (bodyStr !== undefined) {
      req.write(bodyStr);
    }
    req.end();
  });
}

export async function bootPhase7SecHarness(testSlug: string): Promise<Phase7SecHarness> {
  const base = await bootPhase4ApiHarness(`sec_${testSlug}`);
  const pocEntries: PocEntry[] = [];

  function recordPoc(entry: PocEntry): void {
    pocEntries.push(entry);
  }

  async function pocHttpCall(opts: {
    title: string;
    method: string;
    path: string;
    token?: string;
    rawAuthHeader?: string;
    headers?: Record<string, string>;
    body?: unknown;
    expectedStatus?: number | number[];
    details?: string;
  }): Promise<HttpResponseRecord> {
    const start = performance.now();
    const reqHeaders: Record<string, string> = {
      Accept: 'application/json',
      ...(opts.headers || {}),
    };
    if (opts.rawAuthHeader !== undefined) {
      reqHeaders.Authorization = opts.rawAuthHeader;
    } else if (opts.token) {
      reqHeaders.Authorization = `Bearer ${opts.token}`;
    }

    let bodyStr: string | undefined;
    if (opts.body !== undefined) {
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      bodyStr = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
      reqHeaders['Content-Length'] = String(Buffer.byteLength(bodyStr, 'utf8'));
    }

    const res = await sendRawHttpRequest(base.baseUrl, opts.method, opts.path, reqHeaders, bodyStr);
    const durationMs = Math.round((performance.now() - start) * 10) / 10;
    const bodyText = res.bodyText;
    let json: unknown = null;
    try {
      json = JSON.parse(bodyText);
    } catch {
      json = null;
    }
    const resHeaders = res.headers;

    const sanitizedReqHeaders = Object.entries(reqHeaders)
      .map(([k, v]) => {
        if (k.toLowerCase() === 'authorization') {
          if (opts.rawAuthHeader !== undefined) {
            return `${k}: ${v.slice(0, 48)}${v.length > 48 ? '...[TRUNCATED]' : ''}`;
          }
          return `${k}: Bearer [REDACTED_TOKEN]`;
        }
        if (k.toLowerCase() === 'cookie') {
          return `${k}: [REDACTED_SESSION_COOKIE]`;
        }
        return `${k}: ${v}`;
      })
      .join('\n  ');

    const interestingResHeaders = [
      'content-type',
      'content-security-policy',
      'x-content-type-options',
      'referrer-policy',
      'permissions-policy',
      'strict-transport-security',
      'cache-control',
      'retry-after',
      'set-cookie',
      'x-powered-by',
      'access-control-allow-origin',
    ]
      .filter((h) => resHeaders[h] !== undefined)
      .map((h) => {
        const val =
          h === 'set-cookie'
            ? resHeaders[h].replace(/=([^;]+)/g, '=[REDACTED]')
            : resHeaders[h];
        return `${h}: ${val}`;
      })
      .join('\n  ');

    const reqPreview = bodyStr
      ? bodyStr.length > 260
        ? `${bodyStr.slice(0, 260)}...`
        : bodyStr
      : '';
    const resPreview = bodyText.length > 360 ? `${bodyText.slice(0, 360)}...` : bodyText;

    let verdict: 'PASS' | 'FAIL' | 'INFO' = 'INFO';
    if (opts.expectedStatus !== undefined) {
      const allowed = Array.isArray(opts.expectedStatus)
        ? opts.expectedStatus
        : [opts.expectedStatus];
      verdict = allowed.includes(res.status) ? 'PASS' : 'FAIL';
    }

    pocEntries.push({
      title: opts.title,
      request:
        `${opts.method} ${opts.path} HTTP/1.1\n` +
        (sanitizedReqHeaders ? `  ${sanitizedReqHeaders}\n` : '') +
        (reqPreview ? `  BODY: ${reqPreview}` : ''),
      response:
        `HTTP/1.1 ${res.status} (${durationMs}ms)\n` +
        (interestingResHeaders ? `  ${interestingResHeaders}\n` : '') +
        `  BODY: ${resPreview}`,
      verdict,
      details: opts.details,
    });

    return {
      status: res.status,
      headers: resHeaders,
      bodyText,
      json,
      durationMs,
    };
  }

  function flushPocArtifact(testId: string, summaryTitle: string, extraSections: string[] = []): void {
    const lines: string[] = [
      `====================================================================`,
      `${testId} — ${summaryTitle}`,
      `BaseURL: ${base.baseUrl} | DB: ${base.dbName} | TZ: ${process.env.TZ || 'Asia/Tehran'} | Seed: ${process.env.TEST_SEED || '20261214'}`,
      `Recorded PoC Checks: ${pocEntries.length}`,
      `====================================================================`,
      '',
    ];

    pocEntries.forEach((entry, idx) => {
      lines.push(`--- [${idx + 1}] ${entry.title} :: ${entry.verdict} ---`);
      lines.push(`REQUEST:`);
      lines.push(entry.request);
      lines.push(`RESPONSE:`);
      lines.push(entry.response);
      if (entry.details) {
        lines.push(`NOTES: ${entry.details}`);
      }
      lines.push('');
    });

    for (const sec of extraSections) {
      lines.push(sec);
      lines.push('');
    }

    writeArtifact('poc_request_response.txt', `${lines.join('\n')}\n`);
  }

  return {
    ...base,
    pocEntries,
    recordPoc,
    pocHttpCall,
    flushPocArtifact,
  };
}
