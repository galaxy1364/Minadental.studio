import express from 'express';
import zlib from 'zlib';
import { hasPrototypePollutionKey } from '../domain/requestSchemas.ts';

export function securityHeadersMiddleware(isProduction: boolean): express.RequestHandler {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.path.startsWith('/api')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      );
    } else {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'; form-action 'self'"
      );
    }
    if (req.secure || req.header('x-forwarded-proto') === 'https' || isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

/**
 * Strict CSRF Origin/Referer guard on state-changing API requests authenticated via cookies.
 */
export const csrfOriginGuardMiddleware: express.RequestHandler = (req, res, next) => {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path === '/sms/webhook/incoming') {
    next();
    return;
  }
  const authHeader = String(req.headers.authorization || '');
  const hasBearer = authHeader.startsWith('Bearer ');
  const originHeader = String(req.headers.origin || '').trim();
  const refererHeader = String(req.headers.referer || '').trim();
  const hasSessionCookie = String(req.headers.cookie || '').includes('minadental_staff_session=');
  const hasCustomHeader = Boolean(String(req.headers['x-requested-with'] || '').trim());

  if (!hasBearer && hasSessionCookie && !originHeader && !refererHeader && !hasCustomHeader && req.path !== '/auth/staff-login') {
    res.status(403).json({
      ok: false,
      code: 'CSRF_ORIGIN_MISSING',
      error: 'هدر مبدا برای درخواست‌های تغییر داده الزامی است.',
    });
    return;
  }

  if (!hasBearer && (originHeader || refererHeader)) {
    const allowedHosts = new Set<string>();
    const rawFwdHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const rawHost = String(req.headers.host || '').trim().toLowerCase();
    if (rawFwdHost) allowedHosts.add(rawFwdHost);
    if (rawHost) allowedHosts.add(rawHost);
    if (process.env.APP_URL) {
      try {
        allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
      } catch {
        // ignore malformed APP_URL
      }
    }
    const candidate = originHeader || refererHeader;
    try {
      const parsed = new URL(candidate);
      if (!allowedHosts.has(parsed.host.toLowerCase())) {
        res.status(403).json({
          ok: false,
          code: 'CSRF_ORIGIN_MISMATCH',
          error: 'درخواست تغییر داده از مبدا نامعتبر مسدود شد.',
        });
        return;
      }
    } catch {
      res.status(403).json({
        ok: false,
        code: 'CSRF_ORIGIN_INVALID',
        error: 'هدر مبدا درخواست نامعتبر است.',
      });
      return;
    }
  }
  next();
};

export const sensitiveNoStoreMiddleware: express.RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
};

/**
 * Non-blocking gzip compression for large JSON API responses (>= 1KB).
 */
export const asyncGzipJsonMiddleware: express.RequestHandler = (req, res, next) => {
  if (req.method === 'HEAD' || req.path === '/sql/events') {
    next();
    return;
  }
  const acceptEncoding = String(req.header('accept-encoding') || '').toLowerCase();
  if (!/\bgzip\b/.test(acceptEncoding)) {
    next();
    return;
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    try {
      if (res.headersSent || res.statusCode === 204 || res.statusCode === 304) {
        return origJson(body);
      }
      const jsonText = JSON.stringify(body);
      if (!jsonText) return origJson(body);
      const rawBuf = Buffer.from(jsonText, 'utf8');
      if (rawBuf.byteLength < 1024) {
        return origJson(body);
      }
      zlib.gzip(rawBuf, { level: 6 }, (err, gzBuf) => {
        if (err || res.headersSent) {
          if (!res.headersSent) origJson(body);
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        res.setHeader('Content-Length', String(gzBuf.byteLength));
        res.end(gzBuf);
      });
      return res;
    } catch {
      return origJson(body);
    }
  }) as typeof res.json;
  next();
};

/**
 * Route-scoped JSON body parsers: tight limits on unauthenticated/public endpoints,
 * 1mb on signed public intake/consent forms, 20mb on authenticated imaging/backup endpoints.
 */
export function createTieredJsonBodyParserMiddleware(): express.RequestHandler {
  const jsonTightParser = express.json({ limit: '256kb' });
  const jsonPublicFormParser = express.json({ limit: '1mb' });
  const jsonAppParser = express.json({ limit: '20mb' });
  return (req, res, next) => {
    const p = req.path;
    if (
      p.startsWith('/api/auth/') ||
      p.startsWith('/api/booking/public/') ||
      p.startsWith('/api/lab/public/') ||
      p.startsWith('/api/sms/webhook/')
    ) {
      return jsonTightParser(req, res, next);
    }
    if (p.startsWith('/api/consent/public/') || p.startsWith('/api/intake/public/')) {
      return jsonPublicFormParser(req, res, next);
    }
    return jsonAppParser(req, res, next);
  };
}

export const jsonErrorHandlerMiddleware: express.ErrorRequestHandler = (err, req, res, next) => {
  if (req.path.startsWith('/api') && err && typeof err === 'object') {
    const status = (err as { status?: number; statusCode?: number }).status ??
      (err as { statusCode?: number }).statusCode;
    const type = (err as { type?: string }).type;
    if (status === 413 || type === 'entity.too.large') {
      res.status(413).json({ error: 'حجم بدنه درخواست بیش از حد مجاز است.' });
      return;
    }
    if (err instanceof SyntaxError && status === 400 && 'body' in err) {
      res.status(400).json({ error: 'ساختار JSON درخواست نامعتبر است.' });
      return;
    }
  }
  next(err);
};

export const prototypePollutionGuardMiddleware: express.RequestHandler = (req, res, next) => {
  if (req.body && typeof req.body === 'object' && hasPrototypePollutionKey(req.body)) {
    res.status(400).json({ error: 'کلیدهای غیرمجاز در بدنه درخواست شناسایی شد.' });
    return;
  }
  next();
};
