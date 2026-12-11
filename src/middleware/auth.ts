import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isStaffSessionToken, verifyStaffSessionToken } from '../lib/staffSession.ts';
import { isStaffSessionCurrentSql } from '../db/clinicRepo.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken & { authMethod?: 'firebase' | 'staff_password'; staffId?: string };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  // Authenticated API responses must not be stored in shared or browser HTTP caches.
  res.setHeader('Cache-Control', 'no-store');
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.split('Bearer ')[1].trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  if (isStaffSessionToken(token)) {
    const claims = verifyStaffSessionToken(token);
    if (!claims) {
      res.status(401).json({ error: 'نشست پرسنلی منقضی شده است؛ لطفاً دوباره وارد شوید.' });
      return;
    }
    try {
      if (!await isStaffSessionCurrentSql(claims)) {
        res.status(401).json({ error: 'نشست پرسنلی دیگر معتبر نیست؛ دوباره وارد شوید.' }); return;
      }
    } catch {
      res.status(503).json({ error: 'تأیید نشست پرسنلی موقتاً ممکن نیست.' }); return;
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

  try {
    const decodedToken = await adminAuth.verifyIdToken(token, true);
    if (decodedToken.email_verified !== true || !decodedToken.email) {
      res.status(403).json({ error: 'ایمیل حساب کاربری باید تأیید شده باشد.' });
      return;
    }
    req.user = { ...decodedToken, authMethod: 'firebase' };
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
