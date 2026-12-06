import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import * as webpush from 'web-push';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';
import {
  assertClinicStaffAccess,
  type ClinicEntityType,
  createConsentRequestSql,
  createPatientIntakeSql,
  deleteEntitySql,
  deletePatientAttachmentSql,
  deletePatientConsentSql,
  getArchivedPatientsSql,
  getClinicBootstrapSql,
  getClinicRevision,
  getClinicSecurityConfigSql,
  getOrCreateUser,
  getPatientAuditLogsSql,
  getPatientDossierSql,
  getPublicConsentByTokenSql,
  getPublicIntakeByTokenSql,
  isClinicAdmin,
  listPatientAttachmentsSql,
  listPatientConsentsSql,
  listPatientsPageSql,
  lookupCallerByPhoneSql,
  restoreArchivedPatientSql,
  restoreSnapshotSql,
  saveBackupSql,
  searchPatientsSql,
  seedClinicIfEmpty,
  setClinicDeletePasswordSql,
  submitPublicConsentSql,
  submitPublicIntakeSql,
  updateClinicCatalogsSql,
  upsertEntitySql,
  upsertPatientAttachmentSql,
  verifyClinicDeletePasswordSql,
  verifyConsentByTrackingCodeSql,
} from './src/db/clinicRepo.ts';
import type {
  ClinicBackup,
  ClinicSnapshotPayload,
  PatientAttachment,
  PatientConsentTemplateId,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
} from './src/types/clinic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const VALID_ENTITY_TYPES = new Set<ClinicEntityType>([
  'patient',
  'appointment',
  'treatment',
  'labOrder',
  'implant',
  'financial',
  'inventory',
  'message',
  'staff',
]);

const DELETE_LOCK_SECRET =
  process.env.DELETE_LOCK_SECRET || crypto.randomBytes(32).toString('hex');
const DELETE_UNLOCK_TTL_MS = 10 * 60 * 1000;
const revokedDeleteUnlockBeforeMs = new Map<string, number>();

function issueDeleteUnlockToken(uid: string): { unlockToken: string; expiresAtMs: number } {
  const issuedAtMs = Date.now();
  const expiresAtMs = issuedAtMs + DELETE_UNLOCK_TTL_MS;
  const payloadB64 = Buffer.from(JSON.stringify({ uid, iat: issuedAtMs, exp: expiresAtMs })).toString(
    'base64url'
  );
  const sig = crypto.createHmac('sha256', DELETE_LOCK_SECRET).update(payloadB64).digest('base64url');
  return { unlockToken: `${payloadB64}.${sig}`, expiresAtMs };
}

function verifyDeleteUnlockToken(token: string, expectedUid: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', DELETE_LOCK_SECRET)
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      iat?: number;
      exp?: number;
    };
    if (parsed.uid !== expectedUid) return false;
    if (!parsed.exp || Date.now() > parsed.exp) return false;
    const revokedBefore = revokedDeleteUnlockBeforeMs.get(expectedUid) ?? 0;
    if (!parsed.iat || parsed.iat <= revokedBefore) return false;
    return true;
  } catch {
    return false;
  }
}

interface ClinicSseClient {
  res: express.Response;
  uid: string;
}

const sseClients = new Set<ClinicSseClient>();

function broadcastClinicRevision(
  revision: string,
  serverTime = new Date().toISOString(),
  actorEmail?: string
) {
  const frame = `data: ${JSON.stringify({
    type: 'revision',
    revision,
    serverTime,
    actorEmail,
  })}\n\n`;
  for (const client of sseClients) {
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'MinaDental' });
  });

  async function resolveAuthorizedStaff(req: AuthRequest, res: express.Response) {
    const email = req.user?.email?.toLowerCase();
    if (!req.user?.uid || !email) {
      res.status(401).json({ error: 'حساب کاربری معتبر نیست.' });
      return null;
    }
    try {
      await getOrCreateUser(req.user.uid, email, String(req.user.name || ''));
      return await assertClinicStaffAccess(email);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'ACCESS_DENIED';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({
          error: 'ایمیل شما توسط مدیر کلینیک (دکتر مهدی امیری) در لیست پرسنل مجاز تعریف نشده است.',
          code: msg,
        });
        return null;
      }
      res.status(500).json({ error: 'خطا در بررسی دسترسی سرور' });
      return null;
    }
  }

  app.get('/api/sql/revision', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const rev = await getClinicRevision();
      res.json({ ...rev, activeStaff: ctx.staff, isOwner: ctx.isOwner });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Sync error' });
    }
  });

  app.get('/api/sql/events', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client: ClinicSseClient = { res, uid: req.user.uid };
    sseClients.add(client);

    try {
      const rev = await getClinicRevision();
      res.write(`data: ${JSON.stringify({ type: 'connected', ...rev })}\n\n`);
    } catch {
      res.write('data: {"type":"connected"}\n\n');
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        sseClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(client);
    });
  });

  app.get('/api/widget/live', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const boot = await getClinicBootstrapSql({ patientsLimit: 50 });
      const activeApts = (boot.appointments || []).filter(
        (a) => a.status !== 'cancelled' && a.status !== 'completed' && a.status !== 'waitlist'
      );
      const pendingFins = (boot.financials || []).filter(
        (f) => f.kind !== 'payment' && f.kind !== 'expense' && (f.status === 'pending' || f.status === 'bounced')
      );
      const bouncedCount = pendingFins.filter((f) => f.status === 'bounced').length;
      const lowInvCount = (boot.inventory || []).filter((i) => i.quantity <= i.minQuantity).length;
      const activeLabs = (boot.labOrders || []).filter((l) => l.stage !== 'delivered').length;
      const activeImplants = (boot.implants || []).filter((im) => im.stage !== 'delivered').length;
      const mood =
        bouncedCount + lowInvCount > 0
          ? 'crying'
          : activeApts.length + activeLabs + activeImplants > 0
          ? 'surprised'
          : 'happy';
      res.json({
        appName: 'مینادنتال',
        mood,
        iconUrl: `tooth-${mood}-192x192.png`,
        badgeUrl: 'tooth-badge-96x96.png',
        activeAppointmentsCount: activeApts.length,
        openFinancialsCount: pendingFins.length,
        activeLabsCount: activeLabs,
        activeImplantsCount: activeImplants,
        updatedAtIso: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Widget error' });
    }
  });

  app.get('/api/sql/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const patientsLimit = Number(req.query.patientsLimit || 300);
      const patientsOffset = Number(req.query.patientsOffset || 0);
      const sinceIso = typeof req.query.since === 'string' ? req.query.since : undefined;
      const data = await getClinicBootstrapSql({ patientsLimit, patientsOffset, sinceIso });
      res.json({ ...data, activeStaff: ctx.staff, isOwner: ctx.isOwner });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Bootstrap error' });
    }
  });

  app.get('/api/sql/patients/search', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const patients = await searchPatientsSql(q);
      res.json({ patients });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Search error' });
    }
  });

  app.get('/api/sql/patients/by-phone', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
      const result = await lookupCallerByPhoneSql(phone);
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Caller lookup error' });
    }
  });

  app.get('/api/sql/patients/page', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const limit = Number(req.query.limit || 200);
      const cursorUpdatedAt =
        typeof req.query.cursorUpdatedAt === 'string' ? req.query.cursorUpdatedAt : undefined;
      const cursorId = typeof req.query.cursorId === 'string' ? req.query.cursorId : undefined;
      const page = await listPatientsPageSql({ limit, cursorUpdatedAt, cursorId });
      res.json(page);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Page error' });
    }
  });

  app.get('/api/sql/patients/:id/dossier', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const patientId = String(req.params.id || '').trim();
    if (!patientId || patientId.length > 100) {
      res.status(400).json({ error: 'شناسه بیمار نامعتبر است.' });
      return;
    }
    try {
      const dossier = await getPatientDossierSql(patientId);
      if (!dossier) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(dossier);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Dossier error' });
    }
  });

  app.post('/api/sql/seed', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    try {
      const payload = req.body as ClinicSnapshotPayload;
      const out = await seedClinicIfEmpty(payload, req.user.uid, req.user.email.toLowerCase());
      if (out.seeded) {
        const rev = await getClinicRevision();
        broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      }
      res.json(out);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Seed error' });
    }
  });

  app.post('/api/sql/entity', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const { entityType, record } = req.body as {
      entityType?: ClinicEntityType;
      record?: Record<string, unknown>;
    };
    if (!entityType || !VALID_ENTITY_TYPES.has(entityType) || !record || typeof record !== 'object') {
      res.status(400).json({ error: 'نوع رکورد یا داده نامعتبر است.' });
      return;
    }
    try {
      const rev = await upsertEntitySql({
        entityType,
        record,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Save error';
      if (msg === 'FORBIDDEN_ADMIN_ONLY_EDIT') {
        res.status(403).json({
          error: 'تغییر و ویرایش داده‌های ثبت‌شده قفل است — فقط مدیر کلینیک مجاز است.',
        });
        return;
      }
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'شما مجوز انجام این تغییر را ندارید.' });
        return;
      }
      if (msg.startsWith('INVALID_APPOINTMENT_DATETIME')) {
        res.status(400).json({ error: 'فرمت تاریخ شمسی یا ساعت نوبت نامعتبر است.' });
        return;
      }
      if (msg.startsWith('CONFLICT_DOCTOR_OVERLAP:')) {
        const [, doc, t, pat] = msg.split(':');
        res.status(409).json({
          error: `تداخل هم‌زمان در سرور: ${doc} در ساعت ${t} برای «${pat}» نوبت فعال دارد.`,
        });
        return;
      }
      if (msg.startsWith('CONFLICT_UNIT_OVERLAP:')) {
        const [, unit, t, doc] = msg.split(':');
        res.status(409).json({
          error: `تداخل یونیت در سرور: ${unit} در ساعت ${t} در اختیار ${doc} است.`,
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/reminders/digest', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const boot = await getClinicBootstrapSql({ patientsLimit: 200 });
      const activeApts = (boot.appointments || []).filter(
        (a) => a.status !== 'cancelled' && a.status !== 'completed' && a.status !== 'waitlist'
      );
      const pendingFins = (boot.financials || []).filter(
        (f) => f.status === 'pending' || f.status === 'bounced'
      );
      const activeLabs = (boot.labOrders || []).filter((l) => l.stage !== 'delivered');
      const activeImplants = (boot.implants || []).filter((im) => im.stage !== 'delivered');
      res.json({
        ok: true,
        generatedAt: new Date().toISOString(),
        counts: {
          appointments: activeApts.length,
          financials: pendingFins.length,
          labOrders: activeLabs.length,
          implants: activeImplants.length,
        },
        appointments: activeApts.slice(0, 50),
        financials: pendingFins.slice(0, 50),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Digest error' });
    }
  });

  app.get('/api/sql/security/status', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const sec = await getClinicSecurityConfigSql();
      res.json({
        hasDeletePassword: sec.hasDeletePassword,
        strictAdminOnlyEdit: sec.strictAdminOnlyEdit,
        lockPatientFileDelete: sec.lockPatientFileDelete,
        passwordUpdatedAtIso: sec.passwordUpdatedAtIso,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Security status error' });
    }
  });

  app.post('/api/sql/security/set-password', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'تعریف یا تغییر رمز قفل حذف فقط توسط مدیر کلینیک مجاز است.' });
      return;
    }
    const { newPassword, currentPassword } = (req.body || {}) as {
      newPassword?: string;
      currentPassword?: string;
    };
    if (!newPassword || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'رمز جدید وارد نشده است.' });
      return;
    }
    try {
      const out = await setClinicDeletePasswordSql({
        newPassword,
        currentPassword,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      revokedDeleteUnlockBeforeMs.set(req.user.uid, Date.now());
      res.json(out);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Password error';
      if (msg === 'FORBIDDEN_INVALID_CURRENT_PASSWORD') {
        res.status(403).json({ error: 'رمز فعلی قفل حذف اشتباه است.' });
        return;
      }
      if (msg === 'BAD_REQUEST_PASSWORD_TOO_SHORT') {
        res.status(400).json({ error: 'رمز قفل حذف باید حداقل ۴ کاراکتر باشد.' });
        return;
      }
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'فقط مدیر کلینیک مجاز است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/sql/security/unlock', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'فقط مدیر کلینیک مجاز به باز کردن قفل حذف است.' });
      return;
    }
    const password = String((req.body as { password?: string } | undefined)?.password || '');
    if (!password.trim()) {
      res.status(400).json({ error: 'لطفاً رمز قفل حذف را وارد کنید.' });
      return;
    }
    try {
      const sec = await getClinicSecurityConfigSql();
      if (!sec.hasDeletePassword) {
        res.status(423).json({ error: 'هنوز رمزی برای قفل حذف تعریف نشده است.' });
        return;
      }
      const valid = await verifyClinicDeletePasswordSql(password);
      if (!valid) {
        res.status(403).json({ error: 'رمز قفل حذف مدیر نادرست است.' });
        return;
      }
      const issued = issueDeleteUnlockToken(req.user.uid);
      res.json({ ok: true, ...issued });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unlock error' });
    }
  });

  app.post('/api/sql/security/lock', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    revokedDeleteUnlockBeforeMs.set(req.user.uid, Date.now());
    res.json({ ok: true });
  });

  app.get('/api/sql/patients/archived', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'مشاهده بایگانی پرونده‌ها فقط برای مدیر مجاز است.' });
      return;
    }
    try {
      const list = await getArchivedPatientsSql();
      res.json({ patients: list });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Archived list error' });
    }
  });

  app.post('/api/sql/patients/:id/restore', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'بازگردانی پرونده فقط توسط مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const rev = await restoreArchivedPatientSql({
        id: req.params.id,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Restore error' });
    }
  });

  app.get('/api/sql/patients/:id/history', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const patientId = String(req.params.id || '').trim();
    if (!patientId) {
      res.status(400).json({ error: 'شناسه بیمار نامعتبر است.' });
      return;
    }
    try {
      const logs = await getPatientAuditLogsSql(patientId);
      res.json({ logs });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Audit history error' });
    }
  });

  const isSafeImageDataUrl = (val: unknown, maxChars = 950_000): val is string => {
    if (typeof val !== 'string' || val.length > maxChars) return false;
    return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val);
  };

  const resolveRequestBaseUrl = (req: express.Request): string => {
    if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
    return `${proto}://${host}`;
  };

  // In-memory rate limiter for public consent verification attempts (blocks brute-force guessing)
  const consentSubmitAttempts = new Map<string, { count: number; resetAt: number }>();

  app.get('/api/sql/patients/:id/attachments', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const patientId = String(req.params.id || '').trim();
    if (!patientId) {
      res.status(400).json({ error: 'شناسه بیمار نامعتبر است.' });
      return;
    }
    try {
      const attachments = await listPatientAttachmentsSql(patientId);
      res.json({ attachments });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Attachments error' });
    }
  });

  app.post('/api/sql/patients/:id/attachments', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const patientId = String(req.params.id || '').trim();
    const body = req.body as Partial<PatientAttachment>;
    if (!patientId || !body?.id || !body?.title || !isSafeImageDataUrl(body.dataUrl, 980_000)) {
      res.status(400).json({ error: 'تصویر پیوست نامعتبر است یا حجم آن بیش از حد مجاز است.' });
      return;
    }
    try {
      const rev = await upsertPatientAttachmentSql({
        attachment: {
          id: String(body.id),
          patientId,
          patientName: String(body.patientName || ''),
          category: (body.category || 'opg') as PatientAttachment['category'],
          title: String(body.title).slice(0, 120),
          toothPalmer: body.toothPalmer ? String(body.toothPalmer).slice(0, 24) : undefined,
          dateKey: String(body.dateKey || ''),
          dataUrl: body.dataUrl,
          notes: body.notes ? String(body.notes).slice(0, 500) : undefined,
          createdByEmail: req.user.email.toLowerCase(),
          createdAtIso: body.createdAtIso || new Date().toISOString(),
        },
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Attachment save error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'مجوز افزودن تصویر برای شما فعال نیست.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/sql/attachments/:id', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'حذف تصویر پرونده فقط توسط مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const sec = await getClinicSecurityConfigSql();
      if (!sec.hasDeletePassword) {
        res.status(423).json({ error: 'قفل حذف فعال است. ابتدا مدیر کلینیک رمز قفل حذف تعریف کند.' });
        return;
      }
      const unlockToken = String(req.headers['x-minadental-delete-unlock'] || '').trim();
      if (!unlockToken || !verifyDeleteUnlockToken(unlockToken, req.user.uid)) {
        res.status(423).json({ error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.' });
        return;
      }
      const rev = await deletePatientAttachmentSql({
        id: String(req.params.id || ''),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Delete error' });
    }
  });

  app.get('/api/sql/patients/:id/consents', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const patientId = String(req.params.id || '').trim();
    if (!patientId) {
      res.status(400).json({ error: 'شناسه بیمار نامعتبر است.' });
      return;
    }
    try {
      const consents = await listPatientConsentsSql(patientId, resolveRequestBaseUrl(req));
      res.json({ consents });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Consents error' });
    }
  });

  app.post('/api/sql/consents', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const body = req.body as {
      id?: string;
      patientId?: string;
      patientName?: string;
      fileNumber?: string;
      nationalId?: string;
      patientPhone?: string;
      doctorName?: string;
      medicalCouncilCode?: string;
      templateId?: PatientConsentTemplateId;
      title?: string;
      toothPalmer?: string;
      treatmentTitle?: string;
      estimatedCost?: number;
      legalClauses?: string[];
      requirePhoto?: boolean;
      requireOtp?: boolean;
      createdDateKey?: string;
      ttlHours?: number;
      inPersonSubmission?: {
        signedDateKey: string;
        signedTime: string;
        signerFullName: string;
        signerFatherName?: string;
        signerNationalId: string;
        signerRole: 'patient' | 'guardian';
        guardianRelation?: string;
        witnessName?: string;
        signatureDataUrl: string;
        photoDataUrl?: string;
      };
    };
    if (!body?.patientId || !body?.patientName || !body?.title || !Array.isArray(body?.legalClauses)) {
      res.status(400).json({ error: 'اطلاعات فرم رضایت‌نامه ناقص است.' });
      return;
    }
    if (body.inPersonSubmission) {
      if (!isSafeImageDataUrl(body.inPersonSubmission.signatureDataUrl, 350_000)) {
        res.status(400).json({ error: 'تصویر امضای دیجیتال نامعتبر است.' });
        return;
      }
      if (
        body.inPersonSubmission.photoDataUrl &&
        !isSafeImageDataUrl(body.inPersonSubmission.photoDataUrl, 900_000)
      ) {
        res.status(400).json({ error: 'تصویر پیوست بیمار نامعتبر است.' });
        return;
      }
    }
    try {
      const rawIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'clinic-local';
      const ipHash = crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16);
      const out = await createConsentRequestSql({
        input: {
          id: body.id,
          patientId: body.patientId,
          patientName: body.patientName,
          fileNumber: body.fileNumber || '',
          nationalId: body.nationalId || '',
          patientPhone: body.patientPhone || '',
          doctorName: body.doctorName || '',
          medicalCouncilCode: body.medicalCouncilCode,
          templateId: body.templateId || 'general',
          title: body.title,
          toothPalmer: body.toothPalmer,
          treatmentTitle: body.treatmentTitle,
          estimatedCost: body.estimatedCost,
          legalClauses: body.legalClauses,
          requirePhoto: Boolean(body.requirePhoto),
          requireOtp: body.requireOtp,
          createdDateKey: body.createdDateKey || '',
          ttlHours: body.ttlHours,
          inPersonSubmission: body.inPersonSubmission
            ? {
                ...body.inPersonSubmission,
                signerFatherName: body.inPersonSubmission.signerFatherName?.slice(0, 80),
                witnessName: body.inPersonSubmission.witnessName?.slice(0, 100),
                userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
                ipHash,
              }
            : undefined,
        },
        baseUrl: resolveRequestBaseUrl(req),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(out.revision, out.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...out });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Consent create error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'مجوز ثبت رضایت‌نامه برای شما فعال نیست.' });
        return;
      }
      if (msg === 'CONSENT_INVALID_NATIONAL_ID') {
        res.status(400).json({ error: 'کد ملی معتبر ۱۰ رقمی (یا کد فراگیر اتباع) برای اعتبار قانونی الزامی است.' });
        return;
      }
      if (msg === 'CONSENT_PHOTO_REQUIRED') {
        res.status(400).json({ error: 'ثبت تصویر احراز هویت برای این رضایت‌نامه الزامی است.' });
        return;
      }
      if (msg === 'CONSENT_GUARDIAN_RELATION_REQUIRED') {
        res.status(400).json({ error: 'ذکر نسبت قانونی ولی با بیمار الزامی است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/sql/consents/:id', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'حذف رضایت‌نامه فقط توسط مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const sec = await getClinicSecurityConfigSql();
      if (!sec.hasDeletePassword) {
        res.status(423).json({ error: 'قفل حذف فعال است.' });
        return;
      }
      const unlockToken = String(req.headers['x-minadental-delete-unlock'] || '').trim();
      if (!unlockToken || !verifyDeleteUnlockToken(unlockToken, req.user.uid)) {
        res.status(423).json({ error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.' });
        return;
      }
      const rev = await deletePatientConsentSql({
        id: String(req.params.id || ''),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Delete error';
      if (msg === 'SIGNED_CONSENT_IMMUTABLE') {
        res.status(409).json({
          error: 'رضایت‌نامه امضاشده سند قانونی غیرقابل‌تغییر (ماده ۱۲ قانون تجارت الکترونیک) است و امکان حذف آن وجود ندارد.',
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // Public Patient Informed Consent Portal endpoints (no clinic staff session required, isolated strictly by token)
  app.get('/api/consent/public/:token', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      res.status(404).json({ error: 'لینک رضایت‌نامه معتبر نیست.' });
      return;
    }
    try {
      const data = await getPublicConsentByTokenSql(token);
      if (!data) {
        res.status(404).json({ error: 'لینک رضایت‌نامه یافت نشد یا نامعتبر است.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ consent: data });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Consent fetch error' });
    }
  });

  // Public non-sensitive legal authenticity verification endpoint (court / patient tracking code check)
  app.get('/api/consent/verify/:trackingCode', async (req, res) => {
    const code = String(req.params.trackingCode || '').trim().toUpperCase();
    if (!code || code.length < 6 || code.length > 32) {
      res.status(404).json({ error: 'کد رهگیری حقوقی نامعتبر است.' });
      return;
    }
    try {
      const cert = await verifyConsentByTrackingCodeSql(code);
      if (!cert) {
        res.status(404).json({ error: 'سند امضاشده‌ای با این کد رهگیری یافت نشد.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ certificate: cert });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Verify error' });
    }
  });

  app.post('/api/consent/public/:token/submit', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      res.status(404).json({ error: 'لینک رضایت‌نامه معتبر نیست.' });
      return;
    }
    const rawIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const rateKey = `${token.slice(0, 12)}:${rawIp}`;
    const now = Date.now();
    const bucket = consentSubmitAttempts.get(rateKey);
    if (bucket && now < bucket.resetAt && bucket.count >= 12) {
      res.status(429).json({ error: 'تعداد تلاش‌های احراز هویت زیاد است. چند دقیقه بعد دوباره امتحان کنید.' });
      return;
    }
    if (!bucket || now >= bucket.resetAt) {
      consentSubmitAttempts.set(rateKey, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      bucket.count += 1;
    }

    const body = req.body as {
      verificationCode?: string;
      signerFullName?: string;
      signerFatherName?: string;
      signerNationalId?: string;
      signerRole?: 'patient' | 'guardian';
      guardianRelation?: string;
      signatureDataUrl?: string;
      photoDataUrl?: string;
      checkboxesAccepted?: boolean;
      signedDateKey?: string;
      signedTime?: string;
    };

    if (!body?.signerFullName?.trim() || !body?.checkboxesAccepted) {
      res.status(400).json({ error: 'نام امضاکننده و تایید کامل بندهای قانونی الزامی است.' });
      return;
    }
    if (!isSafeImageDataUrl(body.signatureDataUrl, 350_000)) {
      res.status(400).json({ error: 'امضای دیجیتال معتبر ثبت نشده است.' });
      return;
    }
    if (body.photoDataUrl && !isSafeImageDataUrl(body.photoDataUrl, 900_000)) {
      res.status(400).json({ error: 'فرمت یا حجم تصویر تایید هویت معتبر نیست.' });
      return;
    }

    try {
      const ipHash = crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16);
      const out = await submitPublicConsentSql({
        token,
        verificationCode: String(body.verificationCode || ''),
        signerFullName: String(body.signerFullName).slice(0, 120),
        signerFatherName: body.signerFatherName ? String(body.signerFatherName).slice(0, 80) : undefined,
        signerNationalId: String(body.signerNationalId || '').slice(0, 20),
        signerRole: body.signerRole === 'guardian' ? 'guardian' : 'patient',
        guardianRelation: body.guardianRelation ? String(body.guardianRelation).slice(0, 40) : undefined,
        signatureDataUrl: body.signatureDataUrl,
        photoDataUrl: body.photoDataUrl || '',
        checkboxesAccepted: Boolean(body.checkboxesAccepted),
        signedDateKey: String(body.signedDateKey || '').slice(0, 16),
        signedTime: String(body.signedTime || '').slice(0, 16),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
        ipHash,
      });
      broadcastClinicRevision(out.revision, out.serverTime, 'patient_public_link');
      res.json(out);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Consent submit error';
      if (msg === 'CONSENT_NOT_FOUND') {
        res.status(404).json({ error: 'لینک رضایت‌نامه یافت نشد.' });
        return;
      }
      if (msg === 'CONSENT_ALREADY_SIGNED') {
        res.status(409).json({ error: 'این رضایت‌نامه قبلاً با موفقیت امضا و قفل شده است.' });
        return;
      }
      if (msg === 'CONSENT_EXPIRED') {
        res.status(410).json({ error: 'مهلت اعتبار این لینک به پایان رسیده است. از پذیرش مطب لینک جدید بخواهید.' });
        return;
      }
      if (msg === 'CONSENT_OTP_MISMATCH') {
        res.status(403).json({ error: 'کد اختصاصی ۶ رقمی امضا اشتباه است. لطفاً کد ارسال‌شده از مطب را دقیق وارد کنید.' });
        return;
      }
      if (msg === 'CONSENT_IDENTITY_MISMATCH') {
        res.status(403).json({ error: 'کد تایید هویت با کد ملی یا شماره موبایل پرونده مطابقت ندارد.' });
        return;
      }
      if (msg === 'CONSENT_INVALID_NATIONAL_ID') {
        res.status(400).json({ error: 'کد ملی امضاکننده معتبر نیست. لطفاً کد ملی ۱۰ رقمی صحیح (یا کد فراگیر اتباع) وارد کنید.' });
        return;
      }
      if (msg === 'CONSENT_PATIENT_NATIONAL_ID_MISMATCH') {
        res.status(403).json({ error: 'کد ملی واردشده با کد ملی ثبت‌شده در پرونده بیمار تطابق ندارد.' });
        return;
      }
      if (msg === 'CONSENT_PHOTO_REQUIRED') {
        res.status(400).json({ error: 'ثبت تصویر احراز هویت / کارت ملی برای تکمیل قانونی این فرم الزامی است.' });
        return;
      }
      if (msg === 'CONSENT_GUARDIAN_RELATION_REQUIRED') {
        res.status(400).json({ error: 'ذکر نسبت قانونی ولی با بیمار الزامی است.' });
        return;
      }
      if (msg === 'CONSENT_CHECKBOX_REQUIRED') {
        res.status(400).json({ error: 'تایید بندهای قانونی رضایت‌نامه و برائت الزامی است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // ============================================================================
  // Pre-Visit Digital Patient Intake Link APIs (لینک پذیرش و شرح‌حال آنلاین)
  // ============================================================================
  const intakeSubmitAttempts = new Map<string, { count: number; resetAt: number }>();

  app.post('/api/sql/intakes', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const body = (req.body || {}) as {
      mode?: 'new_patient' | 'update_existing';
      patientId?: string;
      patientNameHint?: string;
      patientPhoneHint?: string;
      ttlHours?: number;
    };
    try {
      const out = await createPatientIntakeSql({
        input: {
          mode: body.mode === 'update_existing' ? 'update_existing' : 'new_patient',
          patientId: body.patientId ? String(body.patientId).trim().slice(0, 80) : undefined,
          patientNameHint: body.patientNameHint ? String(body.patientNameHint).slice(0, 120) : undefined,
          patientPhoneHint: body.patientPhoneHint ? String(body.patientPhoneHint).slice(0, 20) : undefined,
          ttlHours: typeof body.ttlHours === 'number' ? body.ttlHours : 72,
        },
        baseUrl: resolveRequestBaseUrl(req),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(out.revision, out.serverTime, req.user.email.toLowerCase());
      res.json(out);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Intake link create error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'مجوز ایجاد لینک پذیرش آنلاین برای شما فعال نیست.' });
        return;
      }
      if (msg === 'PATIENT_NOT_FOUND') {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/intake/public/:token', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16 || token.length > 96) {
      res.status(404).json({ error: 'لینک پذیرش آنلاین معتبر نیست.' });
      return;
    }
    try {
      const intake = await getPublicIntakeByTokenSql(token);
      if (!intake) {
        res.status(404).json({ error: 'لینک پذیرش آنلاین یافت نشد یا منقضی شده است.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ intake });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Intake fetch error' });
    }
  });

  app.post('/api/intake/public/:token/submit', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16 || token.length > 96) {
      res.status(404).json({ error: 'لینک پذیرش آنلاین معتبر نیست.' });
      return;
    }
    const rawIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const rateKey = `${token.slice(0, 12)}:${rawIp}`;
    const now = Date.now();
    const bucket = intakeSubmitAttempts.get(rateKey);
    if (bucket && now < bucket.resetAt && bucket.count >= 12) {
      res.status(429).json({ error: 'تعداد تلاش‌ها زیاد است. چند دقیقه بعد دوباره امتحان کنید.' });
      return;
    }
    if (!bucket || now >= bucket.resetAt) {
      intakeSubmitAttempts.set(rateKey, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      bucket.count += 1;
    }

    const body = (req.body || {}) as {
      fullName?: string;
      phone?: string;
      idType?: 'iranian' | 'foreign' | 'infant';
      nationalId?: string;
      gender?: 'male' | 'female';
      birthYear?: string;
      secondaryPhone?: string;
      address?: string;
      insuranceDetail?: PatientInsuranceDetail;
      medicalChecklist?: Partial<PatientMedicalChecklist>;
      allergiesText?: string;
      medications?: string;
      chiefComplaint?: string;
    };

    if (!body?.fullName?.trim() || !body?.phone?.trim()) {
      res.status(400).json({ error: 'نام و نام خانوادگی و شماره موبایل الزامی است.' });
      return;
    }

    try {
      const ipHash = crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16);
      const out = await submitPublicIntakeSql({
        token,
        fullName: String(body.fullName).slice(0, 120),
        phone: String(body.phone).slice(0, 20),
        idType:
          body.idType === 'foreign' ? 'foreign' : body.idType === 'infant' ? 'infant' : 'iranian',
        nationalId: String(body.nationalId || '').slice(0, 20),
        gender: body.gender === 'male' || body.gender === 'female' ? body.gender : undefined,
        birthYear: body.birthYear ? String(body.birthYear).slice(0, 6) : undefined,
        secondaryPhone: body.secondaryPhone ? String(body.secondaryPhone).slice(0, 20) : undefined,
        address: body.address ? String(body.address).slice(0, 240) : undefined,
        insuranceDetail: body.insuranceDetail,
        medicalChecklist: body.medicalChecklist,
        allergiesText: body.allergiesText ? String(body.allergiesText).slice(0, 160) : undefined,
        medications: body.medications ? String(body.medications).slice(0, 240) : undefined,
        chiefComplaint: body.chiefComplaint ? String(body.chiefComplaint).slice(0, 240) : undefined,
        ipHash,
      });
      broadcastClinicRevision(out.revision, out.serverTime, 'patient_intake_link');
      res.json(out);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Intake submit error';
      if (msg === 'INTAKE_NOT_FOUND') {
        res.status(404).json({ error: 'لینک پذیرش آنلاین یافت نشد.' });
        return;
      }
      if (msg === 'INTAKE_ALREADY_SUBMITTED') {
        res.status(409).json({ error: 'این فرم قبلاً با موفقیت ثبت شده است.' });
        return;
      }
      if (msg === 'INTAKE_EXPIRED') {
        res.status(410).json({ error: 'مهلت اعتبار این لینک به پایان رسیده است. لطفاً لینک جدید از پذیرش بخواهید.' });
        return;
      }
      if (msg === 'INTAKE_INVALID_NAME') {
        res.status(400).json({ error: 'لطفاً نام و نام خانوادگی کامل را وارد کنید.' });
        return;
      }
      if (msg === 'INTAKE_INVALID_PHONE') {
        res.status(400).json({ error: 'شماره موبایل معتبر نیست (باید ۱۱ رقم با ۰۹ شروع شود).' });
        return;
      }
      if (msg === 'INTAKE_INVALID_NATIONAL_ID') {
        res.status(400).json({ error: 'کد ملی ۱۰ رقمی (یا کد فراگیر اتباع) معتبر نیست.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/sql/entity/:type/:id', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const entityType = req.params.type as ClinicEntityType;
    const id = req.params.id;
    if (!VALID_ENTITY_TYPES.has(entityType) || !id) {
      res.status(400).json({ error: 'شناسه رکورد نامعتبر است.' });
      return;
    }
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'حذف فقط توسط مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const sec = await getClinicSecurityConfigSql();
      if (!sec.hasDeletePassword) {
        res.status(423).json({
          error: 'قفل حذف فعال است. ابتدا مدیر کلینیک باید رمز قفل حذف تعریف کند.',
          code: 'DELETE_LOCKED_NO_PASSWORD',
        });
        return;
      }
      const unlockToken = String(req.headers['x-minadental-delete-unlock'] || '').trim();
      if (!unlockToken || !verifyDeleteUnlockToken(unlockToken, req.user.uid)) {
        res.status(423).json({
          error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.',
          code: 'DELETE_LOCKED',
        });
        return;
      }
      const rev = await deleteEntitySql({
        entityType,
        id,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Delete error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'حذف فقط توسط مدیر کلینیک مجاز است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.put('/api/sql/catalogs', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    try {
      const { clinicName, services, labs, reminderPrefs } = req.body as {
        clinicName?: string;
        services?: unknown[];
        labs?: unknown[];
        reminderPrefs?: Record<string, unknown>;
      };
      const rev = await updateClinicCatalogsSql({
        clinicName,
        services,
        labs,
        reminderPrefs,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Catalog update error';
      if (msg === 'FORBIDDEN_ADMIN_ONLY_EDIT') {
        res.status(403).json({
          error: 'تغییر تنظیمات و تعرفه‌ها قفل است — فقط مدیر کلینیک مجاز است.',
        });
        return;
      }
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'تغییر تعرفه و تنظیمات فقط با مجوز مدیر امکان‌پذیر است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/sql/backups', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    try {
      const backup = req.body as ClinicBackup;
      if (!backup?.id || !backup?.payloadJson) {
        res.status(400).json({ error: 'اطلاعات بکاپ ناقص است.' });
        return;
      }
      const rev = await saveBackupSql({
        backup,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, new Date().toISOString(), req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Backup error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'شما مجوز ثبت نسخه پشتیبان را ندارید.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/sql/restore', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    try {
      const { payload, preRestoreBackup } = req.body as {
        payload?: ClinicSnapshotPayload;
        preRestoreBackup?: ClinicBackup;
      };
      if (!payload || !preRestoreBackup) {
        res.status(400).json({ error: 'فایل بازیابی نامعتبر است.' });
        return;
      }
      const rev = await restoreSnapshotSql({
        payload,
        preRestoreBackup,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, new Date().toISOString(), req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Restore error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'فقط مدیر مجاز به بازیابی نسخه پشتیبان است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  const readJsonSafe = (relPath: string): unknown => {
    try {
      const fullPath = path.resolve(__dirname, relPath);
      if (fs.existsSync(fullPath)) {
        return JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      }
    } catch {
      // ignore parse failures
    }
    return null;
  };

  app.get('/.well-known/apple-app-site-association', (_req, res) => {
    const aasa =
      readJsonSafe('public/.well-known/apple-app-site-association') ??
      readJsonSafe('dist/.well-known/apple-app-site-association');
    if (!aasa) {
      res.status(404).json({ error: 'AASA not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.json(aasa);
  });

  app.get('/api/platform/manifests', (_req, res) => {
    const version = readJsonSafe('public/version.json') ?? readJsonSafe('dist/version.json');
    const apk = readJsonSafe('twa-manifest.json');
    const ipa = readJsonSafe('ios-ipa-manifest.json');
    const capacitor = readJsonSafe('capacitor.config.json');
    const masterSigning =
      readJsonSafe('public/MinaDental-Master-Signing-Key.json') ??
      readJsonSafe('dist/MinaDental-Master-Signing-Key.json');
    res.json({
      ok: true,
      version,
      apk,
      ipa,
      capacitor,
      masterSigning,
    });
  });

  app.get('/api/platform/signing-bundle', (_req, res) => {
    const bundle =
      readJsonSafe('public/MinaDental-Master-Signing-Key.json') ??
      readJsonSafe('dist/MinaDental-Master-Signing-Key.json') ??
      readJsonSafe('public/RELEASE_SIGNATURE.json');
    if (!bundle) {
      res.status(404).json({ error: 'Signing bundle not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MinaDental-Master-Signing-Key.json"');
    res.send(JSON.stringify(bundle, null, 2));
  });

  app.get('/api/ios/webclip.mobileconfig', (req, res) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
    const baseUrl = process.env.APP_URL || `${proto}://${host}`;
    const rawMood = typeof req.query.mood === 'string' ? req.query.mood : '';
    const moodSuffix =
      rawMood === 'happy' || rawMood === 'surprised' || rawMood === 'crying' ? `-${rawMood}` : '';
    const iconCandidates = [
      ...(moodSuffix
        ? [
            path.resolve(__dirname, `public/apple-touch-icon${moodSuffix}.png`),
            path.resolve(__dirname, `dist/apple-touch-icon${moodSuffix}.png`),
          ]
        : []),
      path.resolve(__dirname, 'public/apple-touch-icon.png'),
      path.resolve(__dirname, 'dist/apple-touch-icon.png'),
    ];
    let iconBase64 = '';
    for (const candidate of iconCandidates) {
      if (fs.existsSync(candidate)) {
        iconBase64 = fs.readFileSync(candidate).toString('base64');
        break;
      }
    }

    const escapeXml = (str: string) =>
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const mobileconfig = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>مینادنتال</string>
      <key>PayloadDescription</key>
      <string>مدیریت هوشمند مطب دندانپزشکی مینادنتال</string>
      <key>PayloadDisplayName</key>
      <string>مینادنتال</string>
      <key>PayloadIdentifier</key>
      <string>ir.minadental.ios.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>9db5ef30-f95e-4c9d-8dfc-a0a050e56133</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(baseUrl)}</string>${
      iconBase64
        ? `
      <key>Icon</key>
      <data>${iconBase64}</data>`
        : ''
    }
    </dict>
  </array>
  <key>PayloadDisplayName</key>
  <string>مینادنتال (iOS App Profile)</string>
  <key>PayloadIdentifier</key>
  <string>ir.minadental.ios.profile</string>
  <key>PayloadOrganization</key>
  <string>MinaDental Clinic</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>71b9c630-895c-415c-8814-97a3451c113c</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>`;

    res.setHeader('Content-Type', 'application/x-apple-aspen-config; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MinaDental-iOS.mobileconfig"');
    res.send(mobileconfig);
  });

  // Server-side Iranian SMS Gateway Bridge (Kavenegar / Melipayamak / FarazSMS / Webhook)
  app.get('/api/sms/status', (_req, res) => {
    const provider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
    const configured = Boolean(provider && process.env.SMS_API_KEY);
    res.json({
      configured,
      provider: configured ? provider : 'device_sms',
      sender: configured ? process.env.SMS_SENDER || '' : '',
    });
  });

  app.post('/api/sms/send', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { receptor, message } = req.body as {
        receptor?: string;
        message?: string;
      };
      const cleanPhone = String(receptor || '').replace(/\D/g, '');
      const cleanMsg = String(message || '').trim();
      if (!/^09\d{9}$/.test(cleanPhone)) {
        res.status(400).json({ ok: false, error: 'شماره موبایل معتبر ۱۱ رقمی نیست.' });
        return;
      }
      if (!cleanMsg) {
        res.status(400).json({ ok: false, error: 'متن پیامک خالی است.' });
        return;
      }

      const provider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
      const apiKey = (process.env.SMS_API_KEY || '').trim();
      const sender = (process.env.SMS_SENDER || '').trim();

      if (!provider || !apiKey) {
        res.status(503).json({
          ok: false,
          fallbackToDevice: true,
          error:
            'پنل پیامک سرور (SMS_PROVIDER / SMS_API_KEY) تنظیم نشده است؛ ارسال از پیامک گوشی انجام شود.',
        });
        return;
      }

      if (provider === 'kavenegar') {
        const params = new URLSearchParams({ receptor: cleanPhone, message: cleanMsg });
        if (sender) params.set('sender', sender);
        const r = await fetch(
          `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/sms/send.json`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString(),
          }
        );
        const data = (await r.json().catch(() => ({}))) as {
          return?: { status?: number; message?: string };
          entries?: Array<{ messageid?: number }>;
        };
        const ok = r.ok && data.return?.status === 200;
        res.status(ok ? 200 : 502).json({
          ok,
          provider,
          messageId: data.entries?.[0]?.messageid ? String(data.entries[0].messageid) : undefined,
          error: ok ? undefined : data.return?.message || 'خطا در ارسال از کاوه‌نگار',
        });
        return;
      }

      if (provider === 'farazsms' || provider === 'ippanel') {
        const r = await fetch('https://api2.ippanel.com/api/v1/sms/send/webservice/single', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: apiKey,
          },
          body: JSON.stringify({
            recipient: [cleanPhone],
            sender: sender || '+983000505',
            message: cleanMsg,
          }),
        });
        const data = (await r.json().catch(() => ({}))) as {
          code?: number;
          data?: { message_id?: string | number };
          error_message?: string;
        };
        const ok = r.ok && (data.code === 200 || data.code === 0);
        res.status(ok ? 200 : 502).json({
          ok,
          provider,
          messageId: data.data?.message_id ? String(data.data.message_id) : undefined,
          error: ok ? undefined : data.error_message || 'خطا در ارسال از فرازاس‌ام‌اس',
        });
        return;
      }

      if (provider === 'melipayamak') {
        const r = await fetch(
          `https://console.melipayamak.com/api/send/simple/${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: sender,
              to: cleanPhone,
              text: cleanMsg,
            }),
          }
        );
        const data = (await r.json().catch(() => ({}))) as { recId?: number; status?: string };
        const ok = r.ok && Boolean(data.recId);
        res.status(ok ? 200 : 502).json({
          ok,
          provider,
          messageId: data.recId ? String(data.recId) : undefined,
          error: ok ? undefined : data.status || 'خطا در ارسال از ملی‌پیامک',
        });
        return;
      }

      if (provider === 'webhook' && process.env.SMS_WEBHOOK_URL) {
        const r = await fetch(process.env.SMS_WEBHOOK_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({ receptor: cleanPhone, sender, message: cleanMsg }),
        });
        res.status(r.ok ? 200 : 502).json({
          ok: r.ok,
          provider: 'webhook',
          error: r.ok ? undefined : `خطای وب‌هوک (${r.status})`,
        });
        return;
      }

      res.status(400).json({ ok: false, error: `سرویس‌دهنده پیامک ناشناخته: ${provider}` });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در ارسال پیامک سرور',
      });
    }
  });

  // ============================================================================
  // Always-On Background Web Push (VAPID) + 24/7 Server Reminder Scheduler
  // Works on iPhone (iOS 16.4+/27 Home Screen PWA) & Android even when app is closed!
  // ============================================================================
  const envVapidPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envVapidPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const hasEnvVapid = Boolean(envVapidPublic && envVapidPrivate);
  const vapidKeys = hasEnvVapid
    ? { publicKey: envVapidPublic, privateKey: envVapidPrivate }
    : webpush.generateVAPIDKeys();
  const vapidSubject = String(process.env.VAPID_SUBJECT || 'mailto:clinic@minadental.ir').trim();
  webpush.setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);

  interface StoredPushDigestItem {
    id: string;
    title: string;
    subtitle: string;
    dueDateKey: string;
    time?: string;
    daysLeft: number;
    urgency: 'urgent' | 'soon' | 'normal';
    targetModule: string;
  }

  interface StoredPushDevice {
    key: string;
    uid: string;
    email: string;
    subscription: webpush.PushSubscription;
    createdAtIso: string;
    lastSeenIso: string;
    sentTodayDate: string;
    sentIds: Set<string>;
  }

  const pushDevices = new Map<string, StoredPushDevice>();
  let latestClinicPushDigest: {
    items: StoredPushDigestItem[];
    urgentCount: number;
    totalCount: number;
    quietHoursEnabled: boolean;
    quietStartHour: number;
    quietEndHour: number;
    updatedAtIso: string;
  } = {
    items: [],
    urgentCount: 0,
    totalCount: 0,
    quietHoursEnabled: false,
    quietStartHour: 22,
    quietEndHour: 8,
    updatedAtIso: '',
  };
  let lastPushSchedulerRunIso = '';

  const ALLOWED_PUSH_HOST_SUFFIXES = [
    '.push.apple.com',
    'fcm.googleapis.com',
    'android.googleapis.com',
    'updates.push.services.mozilla.com',
    '.notify.windows.com',
    '.push.samsungosp.com',
    'push.services.mozilla.com',
    'wns2-par02p.notify.windows.com',
  ];

  function isSafeWebPushEndpoint(rawUrl: string): boolean {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return false;
      }
      return ALLOWED_PUSH_HOST_SUFFIXES.some((sfx) =>
        sfx.startsWith('.') ? host.endsWith(sfx) : host === sfx || host.endsWith(`.${sfx}`)
      );
    } catch {
      return false;
    }
  }

  function isQuietHourNow(enabled: boolean, startHour: number, endHour: number): boolean {
    if (!enabled) return false;
    // Iran standard time UTC+3:30
    const nowUtc = new Date();
    const iranMin = (nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes() + 210) % (24 * 60);
    const h = Math.floor(iranMin / 60);
    if (startHour === endHour) return false;
    return startHour > endHour ? h >= startHour || h < endHour : h >= startHour && h < endHour;
  }

  async function sendWebPushToDevice(
    device: StoredPushDevice,
    payload: {
      title: string;
      body: string;
      tag: string;
      url?: string;
      mood?: 'happy' | 'surprised' | 'crying';
      urgent?: boolean;
      badgeCount?: number;
    }
  ): Promise<boolean> {
    try {
      await webpush.sendNotification(device.subscription, JSON.stringify(payload), {
        TTL: 60 * 60 * 24,
        urgency: 'high',
      });
      return true;
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        pushDevices.delete(device.key);
      }
      return false;
    }
  }

  async function runBackgroundPushSchedulerTick(): Promise<void> {
    lastPushSchedulerRunIso = new Date().toISOString();
    if (pushDevices.size === 0) return;
    if (
      isQuietHourNow(
        latestClinicPushDigest.quietHoursEnabled,
        latestClinicPushDigest.quietStartHour,
        latestClinicPushDigest.quietEndHour
      )
    ) {
      return;
    }

    const nowUtc = new Date();
    const iranNowMin = (nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes() + 210) % (24 * 60);
    const todayStr = nowUtc.toISOString().slice(0, 10);
    let dueItems = latestClinicPushDigest.items.filter((it) => {
      if (it.daysLeft < 0) return true;
      if (it.daysLeft === 0 && it.time && /^\d{1,2}:\d{2}$/.test(it.time)) {
        const [hh, mm] = it.time.split(':').map(Number);
        const targetMin = hh * 60 + mm;
        // Fire on exact minute (or up to 15 min before) so lock-screen alerts arrive right on time
        return iranNowMin >= Math.max(0, targetMin - 15);
      }
      return it.urgency === 'urgent' || it.daysLeft <= 0;
    });

    // Fallback to live Postgres clinic state if no recent client digest was uploaded
    if (dueItems.length === 0) {
      try {
        const boot = await getClinicBootstrapSql({ patientsLimit: 50 });
        const pendingFins = (boot.financials || []).filter(
          (f) => f.kind !== 'payment' && f.kind !== 'expense' && f.status === 'bounced'
        );
        const lowInv = (boot.inventory || []).filter((i) => i.quantity <= i.minQuantity);
        if (pendingFins.length > 0) {
          dueItems.push({
            id: `srv-bounced-${todayStr}`,
            title: `هشدار ${pendingFins.length} چک/سند برگشتی`,
            subtitle: 'برای پیگیری سریع بخش مالی مینادنتال را باز کنید.',
            dueDateKey: todayStr,
            daysLeft: 0,
            urgency: 'urgent',
            targetModule: 'finance',
          });
        }
        if (lowInv.length > 0) {
          dueItems.push({
            id: `srv-inv-${todayStr}`,
            title: `کمبود ${lowInv.length} قلم در انبار مطب`,
            subtitle: 'برخی مواد به زیر حداقل موجودی رسیده‌اند.',
            dueDateKey: todayStr,
            daysLeft: 0,
            urgency: 'urgent',
            targetModule: 'inventory',
          });
        }
      } catch {
        // ignore transient DB read error in background tick
      }
    }

    if (dueItems.length === 0) return;

    for (const device of pushDevices.values()) {
      if (device.sentTodayDate !== todayStr) {
        device.sentTodayDate = todayStr;
        device.sentIds.clear();
      }
      const unsent = dueItems.filter((it) => !device.sentIds.has(it.id));
      if (unsent.length === 0) continue;

      const urgentCount = unsent.filter((it) => it.urgency === 'urgent').length;
      if (unsent.length > 2) {
        const ok = await sendWebPushToDevice(device, {
          title: `مینادنتال · ${unsent.length} یادآور فوری فعال`,
          body: `${unsent[0].title} و ${unsent.length - 1} مورد دیگر نیازمند پیگیری است.`,
          tag: `minadental-srv-digest-${todayStr}`,
          url: './?module=reminders',
          mood: urgentCount > 0 ? 'crying' : 'surprised',
          urgent: urgentCount > 0,
          badgeCount: latestClinicPushDigest.totalCount || unsent.length,
        });
        if (ok) {
          unsent.forEach((it) => device.sentIds.add(it.id));
        }
      } else {
        for (const item of unsent) {
          const ok = await sendWebPushToDevice(device, {
            title: `مینادنتال · ${item.title}`,
            body: item.subtitle,
            tag: `minadental-srv-${item.id}`,
            url: `./?module=${item.targetModule || 'reminders'}`,
            mood: item.daysLeft < 0 || item.urgency === 'urgent' ? 'crying' : 'surprised',
            urgent: item.urgency === 'urgent',
            badgeCount: latestClinicPushDigest.totalCount || unsent.length,
          });
          if (ok) device.sentIds.add(item.id);
        }
      }
    }
  }

  // Run 24/7 server background push scheduler every 60 seconds so lock-screen alerts fire immediately
  setInterval(() => {
    void runBackgroundPushSchedulerTick();
  }, 60 * 1000);

  app.get('/api/push/status', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    const myDevices = Array.from(pushDevices.values()).filter((d) => d.uid === req.user!.uid);
    res.json({
      ok: true,
      configured: true,
      hasEnvVapid,
      publicKey: vapidKeys.publicKey,
      subscribedDevicesCount: myDevices.length,
      totalClinicDevicesCount: pushDevices.size,
      schedulerIntervalMin: 1,
      lastSchedulerRunIso: lastPushSchedulerRunIso || null,
      digestItemsCount: latestClinicPushDigest.totalCount,
    });
  });

  app.post('/api/push/subscribe', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid || !req.user?.email) return;
    const body = (req.body || {}) as {
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
    };
    const sub = body.subscription;
    if (
      !sub ||
      typeof sub.endpoint !== 'string' ||
      !isSafeWebPushEndpoint(sub.endpoint) ||
      typeof sub.keys?.p256dh !== 'string' ||
      typeof sub.keys?.auth !== 'string' ||
      sub.keys.p256dh.length < 20 ||
      sub.keys.auth.length < 10
    ) {
      res.status(400).json({ ok: false, error: 'اطلاعات اشتراک پوش گوشی نامعتبر است.' });
      return;
    }

    const endpointHash = crypto.createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 20);
    const key = `${req.user.uid}:${endpointHash}`;
    const nowIso = new Date().toISOString();
    const existing = pushDevices.get(key);
    pushDevices.set(key, {
      key,
      uid: req.user.uid,
      email: req.user.email.toLowerCase(),
      subscription: {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      },
      createdAtIso: existing?.createdAtIso || nowIso,
      lastSeenIso: nowIso,
      sentTodayDate: existing?.sentTodayDate || '',
      sentIds: existing?.sentIds || new Set<string>(),
    });

    res.json({
      ok: true,
      subscribedDevicesCount: Array.from(pushDevices.values()).filter((d) => d.uid === req.user!.uid)
        .length,
    });
  });

  app.post('/api/push/unsubscribe', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    const endpoint = String((req.body as { endpoint?: string } | undefined)?.endpoint || '');
    if (endpoint) {
      const endpointHash = crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 20);
      pushDevices.delete(`${req.user.uid}:${endpointHash}`);
    }
    res.json({ ok: true });
  });

  app.post('/api/push/sync-digest', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const body = (req.body || {}) as {
      items?: Array<Partial<StoredPushDigestItem>>;
      quietHoursEnabled?: boolean;
      quietStartHour?: number;
      quietEndHour?: number;
    };
    const cleanItems: StoredPushDigestItem[] = Array.isArray(body.items)
      ? body.items.slice(0, 80).map((it, idx) => ({
          id: String(it.id || `item-${idx}`).slice(0, 96),
          title: String(it.title || 'یادآور مطب').slice(0, 140),
          subtitle: String(it.subtitle || '').slice(0, 220),
          dueDateKey: String(it.dueDateKey || '').slice(0, 16),
          time: typeof it.time === 'string' && /^\d{1,2}:\d{2}$/.test(it.time) ? it.time : undefined,
          daysLeft: Number.isFinite(Number(it.daysLeft)) ? Number(it.daysLeft) : 0,
          urgency:
            it.urgency === 'urgent' || it.urgency === 'soon' || it.urgency === 'normal'
              ? it.urgency
              : 'normal',
          targetModule: String(it.targetModule || 'reminders').slice(0, 32),
        }))
      : [];

    latestClinicPushDigest = {
      items: cleanItems,
      urgentCount: cleanItems.filter((x) => x.urgency === 'urgent').length,
      totalCount: cleanItems.length,
      quietHoursEnabled: Boolean(body.quietHoursEnabled),
      quietStartHour: Math.max(0, Math.min(23, Number(body.quietStartHour ?? 22))),
      quietEndHour: Math.max(0, Math.min(23, Number(body.quietEndHour ?? 8))),
      updatedAtIso: new Date().toISOString(),
    };
    // Immediately evaluate due items in background so new urgent alerts wake locked phones right away
    void runBackgroundPushSchedulerTick();
    res.json({ ok: true, syncedCount: cleanItems.length });
  });

  app.post('/api/push/test', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    const myDevices = Array.from(pushDevices.values()).filter((d) => d.uid === req.user!.uid);
    if (myDevices.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'این گوشی هنوز به پوش سرور متصل نشده است. ابتدا دکمه «اتصال همیشه فعال» را بزنید.',
      });
      return;
    }
    const rawDelay = Number((req.body as { delaySeconds?: number } | undefined)?.delaySeconds ?? 0);
    const delaySec = Math.max(0, Math.min(30, Number.isFinite(rawDelay) ? Math.round(rawDelay) : 0));

    const sendNow = async () => {
      let delivered = 0;
      for (const dev of myDevices) {
        const ok = await sendWebPushToDevice(dev, {
          title: 'تست پوش ۲۴ ساعته سرور مینادنتال ✓',
          body:
            delaySec > 0
              ? 'حتی با قفل صفحه یا بسته‌بودن برنامه، یادآوری‌های مطب به گوشی شما می‌رسد.'
              : 'اتصال مستقیم پوش سرور به گوشی شما با موفقیت تایید شد.',
          tag: `minadental-push-test-${Date.now()}`,
          url: './?module=reminders',
          mood: 'happy',
          urgent: true,
          badgeCount: Math.max(1, latestClinicPushDigest.totalCount),
        });
        if (ok) delivered += 1;
      }
      return delivered;
    };

    if (delaySec > 0) {
      setTimeout(() => {
        void sendNow();
      }, delaySec * 1000);
      res.json({
        ok: true,
        scheduled: true,
        delaySeconds: delaySec,
        devices: myDevices.length,
        message: `پوش واقعی از سرور تا ${delaySec} ثانیه دیگر ارسال می‌شود؛ می‌توانید صفحه گوشی را قفل کنید.`,
      });
      return;
    }

    const delivered = await sendNow();
    res.status(delivered > 0 ? 200 : 502).json({
      ok: delivered > 0,
      delivered,
      devices: myDevices.length,
      message:
        delivered > 0
          ? `پوش واقعی از سرور به ${delivered} دستگاه ارسال شد ✓`
          : 'ارسال پوش به سرویس گوشی ناموفق بود؛ اشتراک را دوباره فعال کنید.',
    });
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { prompt, context, mode } = req.body as {
        prompt?: string;
        context?: Record<string, unknown>;
        mode?: string;
      };

      if (!prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'لطفاً متن درخواست خود را وارد کنید.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'کلید هوش مصنوعی پیکربندی نشده است. لطفاً در بخش Settings > Secrets کلید را بررسی کنید.',
        });
        return;
      }

      const systemInstruction = [
        'شما دستیار هوشمند تخصصی کلینیک دندانپزشکی مینادنتال هستید.',
        'تمام پاسخ‌ها را به زبان فارسی روان، دقیق، حرفه‌ای و کاربردی برای دندانپزشک (دکتر مهدی امیری) و پرسنل مطب بنویسید.',
        'از سیستم شماره‌گذاری پالمر (UR, UL, LR, LL با شماره ۱ تا ۸ یا A-E) در مباحث دندانی استفاده کنید.',
        mode === 'sms'
          ? 'حالت فعلی: نگارش پیامک حرفه‌ای و مودبانه برای بیمار جهت یادآوری نوبت، قسط، چک یا مراقبت‌های بعد از درمان.'
          : mode === 'finance'
          ? 'حالت فعلی: تحلیل دقیق مالی، اقساط، چک‌ها، لابراتوار و سهم پزشکان مطب با اعداد واضح.'
          : mode === 'clinical'
          ? 'حالت فعلی: دستیار کلینیکی برای طرح درمان، پروتکل ایمپلنت، دارونامه، مراقبت پس از جراحی و مراحل لابراتوار.'
          : 'حالت فعلی: مشاور جامع مدیریت کلینیک دندانپزشکی.',
      ].join('\n');

      const userMessage = context
        ? `اطلاعات خلاصه مطب:\n${JSON.stringify(context)}\n\nدرخواست کاربر:\n${prompt}`
        : prompt;

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userMessage,
        config: {
          systemInstruction,
        },
      });

      res.json({
        reply: response.text ?? 'پاسخی دریافت نشد.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطا در ارتباط با سرویس هوش مصنوعی';
      console.error('Gemini API error:', message);
      res.status(500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL);
    if (disableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...(disableHmr ? { ws: false } : {}),
      },
      plugins: disableHmr
        ? [
            {
              name: 'minadental-disable-hmr-client-ws',
              enforce: 'post',
              transform(code, id) {
                if (id.includes('vite/dist/client/client.mjs')) {
                  return {
                    code: code
                      .replace(
                        'await wsTransport.connect(handlers);',
                        'return; /* HMR disabled in preview: WebSocket connection skipped */',
                      )
                      .replace(
                        'wsTransport.send(data);',
                        '/* HMR disabled in preview: transport.send skipped */',
                      ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MinaDental server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
