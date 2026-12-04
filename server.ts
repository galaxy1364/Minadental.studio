import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';
import {
  assertClinicStaffAccess,
  type ClinicEntityType,
  deleteEntitySql,
  getArchivedPatientsSql,
  getClinicBootstrapSql,
  getClinicRevision,
  getClinicSecurityConfigSql,
  getOrCreateUser,
  getPatientAuditLogsSql,
  isClinicAdmin,
  restoreArchivedPatientSql,
  restoreSnapshotSql,
  saveBackupSql,
  searchPatientsSql,
  seedClinicIfEmpty,
  setClinicDeletePasswordSql,
  updateClinicCatalogsSql,
  upsertEntitySql,
  verifyClinicDeletePasswordSql,
} from './src/db/clinicRepo.ts';
import type { ClinicBackup, ClinicSnapshotPayload } from './src/types/clinic.ts';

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
