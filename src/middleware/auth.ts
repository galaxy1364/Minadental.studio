import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  isStaffSessionToken,
  isStaffSessionTokenRevoked,
  verifyStaffSessionToken,
} from '../lib/staffSession.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken & { authMethod?: 'firebase' | 'staff_password'; staffId?: string };
}

export const STAFF_SESSION_COOKIE_NAME = 'minadental_staff_session';

export function extractStaffCookieToken(req: Request): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name === STAFF_SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1].trim();
  } else {
    token = extractStaffCookieToken(req) || '';
  }

  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  if (isStaffSessionToken(token)) {
    const claims = verifyStaffSessionToken(token);
    if (!claims) {
      const revoked = isStaffSessionTokenRevoked(token);
      res.status(401).json({
        error: 'نشست پرسنلی منقضی شده است؛ لطفاً دوباره وارد شوید.',
        ...(revoked ? { code: 'SESSION_REVOKED_WIPE_REQUIRED' } : {}),
      });
      return;
    }
    req.user = {
      uid: claims.uid,
      email: claims.email,
      aud: 'minadental-staff',
      auth_time: claims.iat,
      exp: claims.exp,
      iat: claims.iat,
      iss: 'minadental-staff-session',
      sub: claims.uid,
      firebase: { identities: {}, sign_in_provider: 'password' },
      authMethod: 'staff_password',
      staffId: claims.staffId,
    };
    next();
    return;
  }

  // Explicitly reject JWT alg:none or unsigned 3-part JWT tokens before any external verification
  if (token.split('.').length === 3) {
    const [hdrB64, , sigPart] = token.split('.');
    try {
      const hdrJson = JSON.parse(Buffer.from(hdrB64, 'base64url').toString('utf8')) as {
        alg?: string;
      };
      if (!sigPart || !hdrJson.alg || hdrJson.alg.toLowerCase() === 'none') {
        res.status(401).json({ error: 'Unauthorized: Unsigned or alg:none token rejected' });
        return;
      }
    } catch {
      res.status(401).json({ error: 'Unauthorized: Malformed token header' });
      return;
    }
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = { ...decodedToken, authMethod: 'firebase' };
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
