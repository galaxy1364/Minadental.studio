import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';

const execFileAsync = promisify(execFile);
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { toGregorian, toJalaali } from 'jalaali-js';
import * as webpush from 'web-push';
import {
  type AuthRequest,
  extractStaffCookieToken,
  requireAuth,
  STAFF_SESSION_COOKIE_NAME,
} from './src/middleware/auth.ts';
import { and, desc, eq } from 'drizzle-orm';
import { db, pool } from './src/db/index.ts';
import { auditLogs } from './src/db/schema.ts';
import { isActiveVisit } from './src/domain/stateMachines.ts';
import { hasRestoreCollections } from './src/domain/restoreShape.ts';
import { isValidJalaliDateKeyPure, normalizeIdempotencyKey } from './src/domain/clinicRules.ts';
import {
  validateEntityUpsertPayload,
  validatePublicBookingPayload,
} from './src/domain/requestSchemas.ts';
import {
  getObservabilitySnapshot,
  recordIdempotentReplayMetric,
  redactPiiText,
  requestObservabilityMiddleware,
} from './src/server/observability.ts';
import {
  invokeExternalProviderContract,
  type SandboxProviderKind,
} from './src/server/externalContracts.ts';
import {
  getActiveSessionKeyMeta,
  hydrateStaffRevocations,
  revokeAllSessionsForStaff,
  revokeStaffSessionToken,
  rotateStaffSessionSecret,
  signStaffSessionToken,
  verifyStaffSessionToken,
} from './src/lib/staffSession.ts';
import {
  computeOtpChallengeHash,
  hydrateDeleteUnlockCutoffs,
  issueDeleteUnlockToken,
  revokeDeleteUnlockForUid,
  verifyDeleteUnlockToken,
  verifyOtpChallengeHash,
  verifyScopedDeleteUnlockToken,
} from './src/server/deleteUnlock.ts';
import {
  asyncGzipJsonMiddleware,
  createTieredJsonBodyParserMiddleware,
  csrfOriginGuardMiddleware,
  jsonErrorHandlerMiddleware,
  prototypePollutionGuardMiddleware,
  securityHeadersMiddleware,
  sensitiveNoStoreMiddleware,
} from './src/server/securityMiddleware.ts';
import { readJsonSafe, registerPlatformRoutes } from './src/server/platformRoutes.ts';
import { formatPersianNumber } from './src/utils/jalali.ts';
import { isValidSayadiIdFormat } from './src/utils/iranValidation.ts';
import {
  computeLiveDaysLeftIran,
  getIranNowParts,
  isQuietHourNow,
  isSafeWebPushEndpoint,
} from './src/server/pushScheduleUtils.ts';
import {
  assertClinicStaffAccess,
  appendPatientRxHistorySql,
  checkDatabaseReadinessSql,
  CLINIC_ID,
  collectVariableInstallmentPlanSql,
  getVariablePlanStateSql,
  type ClinicEntityType,
  correctOrCancelTaxInvoiceSql,
  createConsentRequestSql,
  createDsarRequestSql,
  listPatientRxHistorySql,
  recordSentReminderIdsSql,
  setRecordColorTagSql,
  createPatientIntakeSql,
  createPublicBookingSql,
  createTaxInvoiceSql,
  dispatchTaxInvoiceQueueSql,
  fulfillDsarRequestSql,
  getCanonicalDbStateHashSql,
  getDailyCashboxZReportSql,
  getFullReconciliationSql,
  directFlowByDaySql,
  getMoadianLedgerReconciliationSql,
  isPhoneSmsOptedOutSql,
  listDsarRequestsSql,
  listPatientReadAuditsSql,
  listSmsOptOutsSql,
  listTaxInvoicesSql,
  patientExistsInClinicSql,
  recordPatientReadAuditSql,
  deleteEntitySql,
  deletePatientAttachmentSql,
  deletePatientConsentSql,
  getArchivedPatientsSql,
  getClinicAnalyticsSummarySql,
  exportFullClinicSnapshotSql,
  getClinicBootstrapSql,
  offlineHistoryPageSql,
  getClinicRevision,
  getClinicSecurityConfigSql,
  getGlobalAuditLogsSql,
  getOrCreateUser,
  getPatientAuditLogsSql,
  getPatientDossierSql,
  getPublicAvailableSlotsSql,
  getPublicBookingPortalDataSql,
  getPublicConsentByTokenSql,
  getPublicIntakeByTokenSql,
  getPublicLabCourierViewSql,
  getRemindersSummarySql,
  handoverLabCourierByTrackingCodeSql,
  hasStaffPermission,
  getAutoBackupStatusSummarySql,
  isClinicAdmin,
  listDueActiveRemindersSql,
  listFinancialsPageSql,
  listPatientAttachmentsSql,
  listPatientConsentsSql,
  listPatientsPageSql,
  listRemindersPageSql,
  listTreatmentsPageSql,
  lookupCallerByPhoneSql,
  processIncomingSmsReplySql,
  pruneExpiredOperationalTablesSql,
  readIdempotencyKeySql,
  resetRateLimitSql,
  restoreArchivedPatientSql,
  restoreSnapshotSql,
  rollbackMigrationBackupSql,
  runMigrationDryRunOrApplySql,
  runPostgresStressBenchmarkSql,
  saveBackupSql,
  searchFinancialsSql,
  searchPatientsSql,
  searchRemindersSql,
  searchTreatmentsSql,
  seedClinicIfEmpty,
  setClinicDeletePasswordSql,
  setStaffPasswordSql,
  storeIdempotencyKeySql,
  consumeRateLimitSql,
  submitPublicConsentSql,
  submitPublicIntakeSql,
  updateClinicCatalogsSql,
  updateClinicExtendedOpsSql,
  updateInventoryOpsSql,
  upsertEntitySql,
  upsertPatientAttachmentSql,
  verifyAuditHashChainSql,
  verifyClinicDeletePasswordSql,
  verifyConsentByTrackingCodeSql,
  verifyStaffCredentialsSql,
} from './src/db/clinicRepo.ts';
import {
  deleteOtpChallengeSql,
  getOtpChallengeSql,
  loadActiveSecurityRevocationsSql,
  persistDeleteUnlockRevokedSql,
  persistRevokedStaffBeforeSql,
  persistRevokedStaffJtiSql,
  upsertOtpChallengeSql,
} from './src/db/securityStateRepo.ts';
import {
  buildPersianRtlCsv,
  buildPersianRtlPrintHtml,
  compareParallelRunDays,
  type LegacyDailyCashboxRecord,
  type MigrationSourceDataset,
} from './src/domain/dataMigration.ts';
import {
  type ControlMatrixDocument,
  ensureSmsOptOutFooter,
  isIranQuietHour,
  REGULATORY_INTEGRATION_STATUS,
  verifyControlMatrix,
} from './src/domain/compliance.ts';
import {
  runAiAgent,
  runVisionAnalysisWithGemini,
  transcribeAudioWithGemini,
} from './src/server/aiAgent.ts';
import {
  buildRealEngineeringQualityReport,
  type EngineeringDbIntegrityCheck,
} from './src/server/engineeringQuality.ts';
import type {
  ClinicBackup,
  ClinicBookingSettings,
  ClinicCampaignRecord,
  ClinicSnapshotPayload,
  CustomReminder,
  DoctorIntradayBlock,
  ImplantRadiographyCheckRecord,
  InventoryMovement,
  InventoryPurchaseOrder,
  InventoryStocktakeSession,
  PatientAttachment,
  PatientConsentTemplateId,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
  StaffAttendanceLog,
} from './src/types/clinic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
let isServerShuttingDown = false;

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
  'reminder',
  'staff',
]);

interface ClinicSseClient {
  res: express.Response;
  uid: string;
}

const sseClients = new Set<ClinicSseClient>();

let onClinicMutationForAutoBackup: ((actorEmail?: string) => void) | null = null;

function broadcastClinicRevision(
  revision: string,
  serverTime = new Date().toISOString(),
  actorEmail?: string,
  options?: { skipAutoBackup?: boolean }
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
  if (!options?.skipAutoBackup && onClinicMutationForAutoBackup) {
    onClinicMutationForAutoBackup(actorEmail);
  }
}

function broadcastRemoteWipe(target: string, wipeEpochIso: string, reason: string) {
  const frame = `data: ${JSON.stringify({
    type: 'remote_wipe',
    target,
    wipeEpochIso,
    reason,
  })}\n\n`;
  for (const client of sseClients) {
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Short-lived server-side idempotency cache + in-flight single-flight map
// (prevents duplicate mutations on flaky retries AND simultaneous parallel double-clicks)
const idempotencyResponseCache = new Map<string, { expiresAt: number; status: number; body: unknown }>();
const inFlightIdempotencyMap = new Map<string, Promise<{ status: number; body: unknown }>>();
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

function readIdempotencyHeader(req: express.Request): string | undefined {
  return req.header('idempotency-key') || req.header('x-idempotency-key') || undefined;
}

function readIdempotencyHit(scopeKey: string) {
  const entry = idempotencyResponseCache.get(scopeKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyResponseCache.delete(scopeKey);
    return null;
  }
  return entry;
}

const MAX_IDEMPOTENCY_CACHE_ENTRIES = 4000;
function storeIdempotencyResult(scopeKey: string, status: number, body: unknown) {
  if (idempotencyResponseCache.size >= MAX_IDEMPOTENCY_CACHE_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of idempotencyResponseCache.entries()) {
      if (now > v.expiresAt) idempotencyResponseCache.delete(k);
    }
    while (idempotencyResponseCache.size >= MAX_IDEMPOTENCY_CACHE_ENTRIES) {
      const oldestKey = idempotencyResponseCache.keys().next().value;
      if (oldestKey === undefined) break;
      idempotencyResponseCache.delete(oldestKey);
    }
  }
  idempotencyResponseCache.set(scopeKey, {
    expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    status,
    body,
  });
}

async function resolveIdempotentReplay(
  req: AuthRequest,
  res: express.Response,
  scopePrefix: string
): Promise<string | null | 'REPLAYED'> {
  const idemKey = normalizeIdempotencyKey(readIdempotencyHeader(req));
  if (!idemKey || !req.user?.uid) return null;
  const scopeKey = `${scopePrefix}:${req.user.uid}:${idemKey}`;
  let cached: { status: number; body: unknown } | null = null;
  try {
    cached = await readIdempotencyKeySql(scopeKey);
  } catch {
    cached = readIdempotencyHit(scopeKey);
  }
  if (!cached) {
    cached = readIdempotencyHit(scopeKey);
  }
  if (cached) {
    recordIdempotentReplayMetric();
    res.setHeader('X-Idempotent-Replayed', 'true');
    res.status(cached.status).json(cached.body);
    return 'REPLAYED';
  }
  return scopeKey;
}

async function saveIdempotentOutcome(
  scopeKey: string | null,
  actorUid: string,
  entityType: string,
  statusCode: number,
  body: unknown
): Promise<void> {
  if (!scopeKey) return;
  storeIdempotencyResult(scopeKey, statusCode, body);
  try {
    await storeIdempotencyKeySql({
      scopeKey,
      actorUid,
      entityType,
      statusCode,
      body,
    });
  } catch (idemErr) {
    console.error('Persistent idempotency store warning:', redactPiiText(idemErr instanceof Error ? idemErr.message : String(idemErr)));
  }
}

function setBoundedRateBucket(
  map: Map<string, { count: number; resetAt: number }>,
  key: string,
  value: { count: number; resetAt: number },
  maxSize = 4000
): void {
  const now = Date.now();
  if (map.size >= maxSize) {
    for (const [k, v] of map.entries()) {
      if (now >= v.resetAt) map.delete(k);
    }
    while (map.size >= maxSize) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function isDeleteUnlockAuthorized(
  token: string,
  uid: string,
  entityType: string,
  entityId: string
): boolean {
  const clean = token.trim();
  if (!clean) return false;
  return (
    verifyScopedDeleteUnlockToken(clean, uid, entityType, entityId) ||
    verifyDeleteUnlockToken(clean, uid)
  );
}

function decodeDeleteReasonFromRequest(req: AuthRequest): string {
  const rawReason = String(
    req.headers['x-minadental-delete-reason'] ||
      (req.body as { reason?: string } | undefined)?.reason ||
      ''
  ).trim();
  if (!rawReason) return '';
  try {
    return decodeURIComponent(rawReason).trim().slice(0, 300);
  } catch {
    return rawReason.slice(0, 300);
  }
}

export async function createClinicApiApp(): Promise<express.Express> {
  isServerShuttingDown = false;
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware(isProduction));
  app.use('/api', csrfOriginGuardMiddleware);
  app.use(['/api/sql', '/api/auth', '/api/security'], sensitiveNoStoreMiddleware);
  app.use('/api', asyncGzipJsonMiddleware);
  app.use(requestObservabilityMiddleware);
  app.use(createTieredJsonBodyParserMiddleware());
  app.use(jsonErrorHandlerMiddleware);
  app.use('/api', prototypePollutionGuardMiddleware);

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      app: 'MinaDental',
      architecture: 'server-authoritative-v3',
      status: 'alive',
      serverTime: new Date().toISOString(),
      tz: 'Asia/Tehran',
      uptimeSec: Math.floor(process.uptime()),
    });
  });

  app.get('/api/ready', async (_req, res) => {
    if (isServerShuttingDown) {
      res.status(503).json({
        ok: false,
        app: 'MinaDental',
        status: 'draining',
        reason: 'shutting_down',
      });
      return;
    }
    const { ok: dbOk, ...dbMetrics } = await checkDatabaseReadinessSql(2000);
    if (!dbOk) {
      res.status(503).json({
        ok: false,
        app: 'MinaDental',
        status: 'not_ready',
        dbOk: false,
        ...dbMetrics,
      });
      return;
    }
    res.status(200).json({
      ok: true,
      app: 'MinaDental',
      status: 'ready',
      dbOk: true,
      ...dbMetrics,
    });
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

    const cleanupSse = () => {
      clearInterval(heartbeat);
      sseClients.delete(client);
    };

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        cleanupSse();
      }
    }, 25000);
    heartbeat.unref?.();

    req.on('close', cleanupSse);
    res.on('close', cleanupSse);
  });

  app.get('/api/widget/live', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const boot = await getClinicBootstrapSql({ patientsLimit: 50 });
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');

      const activeApts = (boot.appointments || []).filter(
        (a) => isActiveVisit(a.status)
      );
      const pendingFins = canFinance
        ? (boot.financials || []).filter(
            (f) => f.kind !== 'payment' && f.kind !== 'expense' && (f.status === 'pending' || f.status === 'bounced')
          )
        : [];
      const bouncedCount = canFinance ? pendingFins.filter((f) => f.status === 'bounced').length : 0;
      const lowInvCount = (boot.inventory || []).filter((i) => i.quantity <= i.minQuantity).length;
      const activeLabs = (boot.labOrders || []).filter((l) => l.stage !== 'delivered').length;
      const activeImplants = (boot.implants || []).filter((im) => im.stage !== 'delivered').length;
      const mood =
        bouncedCount + lowInvCount > 0
          ? 'crying'
          : activeApts.length + activeLabs + activeImplants > 0
          ? 'surprised'
          : 'happy';
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        appName: 'مینادنتال',
        mood,
        iconUrl: `tooth-${mood}-192x192.png`,
        badgeUrl: 'tooth-badge-96x96.png',
        activeAppointmentsCount: activeApts.length,
        openFinancialsCount: canFinance ? pendingFins.length : 0,
        activeLabsCount: activeLabs,
        activeImplantsCount: activeImplants,
        updatedAtIso: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Widget error' });
    }
  });

  // Rate limiter for staff password login (max 10 attempts per 15 min per IP + identifier)
  const staffLoginAttempts = new Map<string, { count: number; resetAt: number }>();

  app.post('/api/auth/staff-login', async (req, res) => {
    try {
      const body = (req.body || {}) as { identifier?: string; password?: string };
      const identifier = String(body.identifier || '').trim();
      const password = String(body.password || '');
      if (!identifier || !password) {
        res.status(400).json({ ok: false, error: 'ایمیل یا شماره موبایل و رمز عبور را وارد کنید.' });
        return;
      }

      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
        .split(',')[0]
        .trim();
      const rateKey = `staff-login:${ip}:${identifier.toLowerCase()}`;
      try {
        const peek = await consumeRateLimitSql({
          scopeKey: rateKey,
          maxHits: 10,
          windowMs: 15 * 60 * 1000,
        });
        if (!peek.allowed) {
          const retryAfterSec = Math.max(1, Math.ceil((peek.resetAtMs - Date.now()) / 1000));
          res.setHeader('Retry-After', String(retryAfterSec));
          res.status(429).json({
            ok: false,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSec,
            error: 'تعداد تلاش‌های ناموفق زیاد است. لطفاً ۱۵ دقیقه دیگر دوباره امتحان کنید.',
          });
          return;
        }
      } catch {
        const now = Date.now();
        const entry = staffLoginAttempts.get(rateKey);
        if (entry && entry.resetAt > now && entry.count >= 10) {
          const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
          res.setHeader('Retry-After', String(retryAfterSec));
          res.status(429).json({
            ok: false,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSec,
            error: 'تعداد تلاش‌های ناموفق زیاد است. لطفاً ۱۵ دقیقه دیگر دوباره امتحان کنید.',
          });
          return;
        }
      }

      let staffMember = null;
      try {
        staffMember = await verifyStaffCredentialsSql({ identifier, password });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_STAFF_INACTIVE') {
          res.status(403).json({
            ok: false,
            error: 'حساب پرسنلی شما توسط مدیر کلینیک غیرفعال شده است.',
          });
          return;
        }
        throw err;
      }

      if (!staffMember) {
        const now = Date.now();
        const entry = staffLoginAttempts.get(rateKey);
        const nextCount = entry && entry.resetAt > now ? entry.count + 1 : 1;
        setBoundedRateBucket(staffLoginAttempts, rateKey, {
          count: nextCount,
          resetAt: now + 15 * 60 * 1000,
        });
        res.status(401).json({
          ok: false,
          error: 'ایمیل/موبایل یا رمز عبور اشتباه است یا هنوز برای این پرسنل رمز تعیین نشده.',
        });
        return;
      }

      staffLoginAttempts.delete(rateKey);
      await resetRateLimitSql(rateKey).catch((err) => {
        console.warn('[rate-limit] login reset failed:', redactPiiText(err instanceof Error ? err.message : String(err)));
      });
      const signed = signStaffSessionToken({
        staffId: staffMember.id,
        email: staffMember.email,
        name: staffMember.name,
        role: staffMember.role,
      });

      const isHttpsReq =
        req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
      const cookieParts = [
        `${STAFF_SESSION_COOKIE_NAME}=${encodeURIComponent(signed.token)}`,
        'Path=/',
        'HttpOnly',
        isHttpsReq ? 'SameSite=None' : 'SameSite=Lax',
        'Max-Age=43200',
      ];
      if (isHttpsReq) {
        cookieParts.push('Secure', 'Partitioned');
      }
      res.setHeader('Set-Cookie', cookieParts.join('; '));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        token: signed.token,
        expiresAtIso: signed.expiresAtIso,
        staff: {
          id: staffMember.id,
          name: staffMember.name,
          email: staffMember.email,
          phone: staffMember.phone,
          role: staffMember.role,
          permissions: staffMember.permissions,
        },
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در ورود پرسنل',
      });
    }
  });

  app.get('/api/auth/staff-session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractStaffCookieToken(req);
    if (!token) {
      res.status(200).json({ ok: false, user: null });
      return;
    }
    const claims = verifyStaffSessionToken(token);
    if (!claims) {
      res.status(200).json({ ok: false, user: null });
      return;
    }
    try {
      const ctx = await assertClinicStaffAccess(claims.email);
      res.status(200).json({
        ok: true,
        user: {
          uid: claims.uid,
          email: ctx.staff.email,
          displayName: ctx.staff.name,
          staffId: ctx.staff.id,
          role: ctx.staff.role,
          expiresAtIso: new Date(claims.exp * 1000).toISOString(),
        },
      });
    } catch {
      res.status(200).json({ ok: false, user: null });
    }
  });

  app.post('/api/auth/staff-logout', async (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookieToken = extractStaffCookieToken(req) || '';
    const revokedTokens: string[] = [];
    if (bearerToken) {
      const r = revokeStaffSessionToken(bearerToken);
      if (r.revoked && r.jti) {
        revokedTokens.push(r.jti);
        if (r.expiresAtMs) {
          await persistRevokedStaffJtiSql(r.jti, r.expiresAtMs).catch((err) => {
            console.warn('[security-state] revoke-jti persist failed:', err instanceof Error ? err.message : String(err));
          });
        }
      }
    }
    if (cookieToken && cookieToken !== bearerToken) {
      const r = revokeStaffSessionToken(cookieToken);
      if (r.revoked && r.jti) {
        revokedTokens.push(r.jti);
        if (r.expiresAtMs) {
          await persistRevokedStaffJtiSql(r.jti, r.expiresAtMs).catch((err) => {
            console.warn('[security-state] revoke-jti cookie persist failed:', err instanceof Error ? err.message : String(err));
          });
        }
      }
    }
    const isHttpsReq =
      req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
    const cookieParts = [
      `${STAFF_SESSION_COOKIE_NAME}=`,
      'Path=/',
      'HttpOnly',
      isHttpsReq ? 'SameSite=None' : 'SameSite=Lax',
      'Max-Age=0',
    ];
    if (isHttpsReq) {
      cookieParts.push('Secure', 'Partitioned');
    }
    res.setHeader('Set-Cookie', cookieParts.join('; '));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, revoked: revokedTokens.length > 0 });
  });

  // Server-side remote wipe registry & leaked-key rotation controls (T-SEC-009, T-SEC-011, T-RES-010)
  const remoteWipeEpochs = new Map<string, { epochIso: string; reason: string; issuedBy: string }>();
  try {
    const persistedRevocations = await loadActiveSecurityRevocationsSql();
    hydrateStaffRevocations({
      jtis: persistedRevocations.jtis,
      staffCutoffs: persistedRevocations.staffCutoffs,
    });
    hydrateDeleteUnlockCutoffs(persistedRevocations.deleteUnlockCutoffs);
  } catch (err) {
    console.warn('[security-state] boot revocation hydration unavailable:', redactPiiText(err instanceof Error ? err.message : String(err)));
  }
  try {
    const persistedWipes = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.clinicId, CLINIC_ID), eq(auditLogs.action, 'REMOTE_WIPE_ISSUED')))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    for (const row of persistedWipes) {
      if (!remoteWipeEpochs.has(row.entityId)) {
        const epochMs = row.createdAt instanceof Date ? row.createdAt.getTime() : Date.now();
        remoteWipeEpochs.set(row.entityId, {
          epochIso: new Date(epochMs).toISOString(),
          reason: 'persisted_remote_wipe',
          issuedBy: row.actorEmail,
        });
        if (row.entityId.startsWith('staff:')) {
          const targetId = row.entityId.slice('staff:'.length);
          if (targetId) revokeAllSessionsForStaff(targetId, epochMs);
        }
      }
    }
  } catch (err) {
    console.warn('[security-state] boot remote-wipe hydration unavailable:', redactPiiText(err instanceof Error ? err.message : String(err)));
  }

  app.get('/api/security/wipe-status', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    let staffWipe = remoteWipeEpochs.get(`staff:${ctx.staff.id}`);
    let globalWipe = remoteWipeEpochs.get('all');
    try {
      const rows = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.clinicId, CLINIC_ID), eq(auditLogs.action, 'REMOTE_WIPE_ISSUED')))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50);
      for (const row of rows) {
        const epochMs = row.createdAt instanceof Date ? row.createdAt.getTime() : Date.now();
        const epochIso = new Date(epochMs).toISOString();
        if (row.entityId === `staff:${ctx.staff.id}`) {
          const prevMs = staffWipe ? Date.parse(staffWipe.epochIso) : 0;
          if (!staffWipe || epochMs > prevMs) {
            staffWipe = {
              epochIso,
              reason: 'persisted_remote_wipe',
              issuedBy: row.actorEmail,
            };
            remoteWipeEpochs.set(row.entityId, staffWipe);
            revokeAllSessionsForStaff(ctx.staff.id, epochMs);
          }
        } else if (row.entityId === 'all') {
          const prevMs = globalWipe ? Date.parse(globalWipe.epochIso) : 0;
          if (!globalWipe || epochMs > prevMs) {
            globalWipe = {
              epochIso,
              reason: 'persisted_remote_wipe',
              issuedBy: row.actorEmail,
            };
            remoteWipeEpochs.set('all', globalWipe);
          }
        }
      }
    } catch (err) {
      console.warn('[security-state] wipe-status db refresh failed; using memory cache:', redactPiiText(err instanceof Error ? err.message : String(err)));
    }
    const effective =
      staffWipe && globalWipe
        ? Date.parse(globalWipe.epochIso) >= Date.parse(staffWipe.epochIso)
          ? globalWipe
          : staffWipe
        : staffWipe || globalWipe || null;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      wipeRequired: Boolean(effective),
      wipeEpochIso: effective?.epochIso || null,
      reason: effective?.reason || null,
      activeKeyKid: getActiveSessionKeyMeta().kid,
      serverTime: new Date().toISOString(),
    });
  });

  app.post('/api/security/remote-wipe', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'صدور فرمان پاک‌سازی از راه دور فقط در اختیار مدیر کلینیک است.' });
      return;
    }
    const body = (req.body || {}) as { targetStaffId?: string; scope?: 'staff' | 'all'; reason?: string };
    const scope = body.scope === 'all' ? 'all' : 'staff';
    const targetStaffId = String(body.targetStaffId || '').trim();
    if (scope === 'staff' && !targetStaffId) {
      res.status(400).json({ ok: false, error: 'شناسه پرسنل هدف برای ابطال از راه دور الزامی است.' });
      return;
    }
    const nowMs = Date.now();
    const epochIso = new Date(nowMs).toISOString();
    const reason = String(body.reason || 'lost_or_revoked_device').slice(0, 120);
    const key = scope === 'all' ? 'all' : `staff:${targetStaffId}`;
    remoteWipeEpochs.set(key, {
      epochIso,
      reason,
      issuedBy: req.user.email.toLowerCase(),
    });
    let revokedBeforeMs: number | null = null;
    if (scope === 'staff') {
      revokedBeforeMs = revokeAllSessionsForStaff(targetStaffId, nowMs);
      await persistRevokedStaffBeforeSql(targetStaffId, revokedBeforeMs).catch((err) => {
        console.warn('[security-state] revoke-staff persist failed:', err instanceof Error ? err.message : String(err));
      });
    }
    try {
      await db.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        action: 'REMOTE_WIPE_ISSUED',
        entityType: 'security',
        entityId: key,
      });
    } catch (err) {
      console.warn('[security-state] remote-wipe audit insert failed:', redactPiiText(err instanceof Error ? err.message : String(err)));
    }
    broadcastRemoteWipe(key, epochIso, reason);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      target: key,
      wipeEpochIso: epochIso,
      revokedSessionsBeforeMs: revokedBeforeMs,
      reason,
      serverTime: epochIso,
    });
  });

  app.post('/api/security/rotate-session-key', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'چرخش کلید امضای نشست فقط در اختیار مدیر کلینیک است.' });
      return;
    }
    try {
      const body = (req.body || {}) as { newSecret?: string; reason?: string };
      const rotated = rotateStaffSessionSecret(body.newSecret);
      await db.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        action: 'ROTATE_SESSION_KEY',
        entityType: 'security',
        entityId: `${rotated.previousKid}->${rotated.kid}`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        previousKid: rotated.previousKid,
        kid: rotated.kid,
        version: rotated.version,
        rotatedAtIso: rotated.rotatedAtIso,
        reason: String(body.reason || 'leaked_key_rotation_drill').slice(0, 120),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Key rotation failed';
      if (msg === 'ROTATION_SECRET_MUST_BE_DISTINCT') {
        res.status(400).json({ ok: false, error: 'کلید جدید باید با کلید فعلی متفاوت باشد.' });
        return;
      }
      res.status(500).json({ ok: false, error: 'خطا در چرخش کلید امنیتی.' });
    }
  });

  app.post('/api/auth/staff-password', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'تعیین رمز عبور پرسنل فقط در اختیار مدیر مطب است.' });
      return;
    }
    try {
      const body = (req.body || {}) as { staffId?: string; newPassword?: string };
      const result = await setStaffPasswordSql({
        staffId: String(body.staffId || ''),
        newPassword: String(body.newPassword || ''),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'خطا در ثبت رمز پرسنل';
      if (msg === 'BAD_REQUEST_PASSWORD_TOO_SHORT') {
        res.status(400).json({ ok: false, error: 'رمز عبور پرسنل باید حداقل ۶ کاراکتر باشد.' });
        return;
      }
      if (msg === 'NOT_FOUND_STAFF') {
        res.status(404).json({ ok: false, error: 'پرسنل انتخاب‌شده در سیستم یافت نشد.' });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // PostgreSQL-backed rate-limited OTP endpoints (max 5 requests / 15 min per IP + phone)
  const otpChallengeStore = new Map<string, { codeHash: string; expiresAtMs: number }>();

  app.post('/api/auth/otp/request', async (req, res) => {
    try {
      const body = (req.body || {}) as { phone?: string };
      const rawPhone = String(body.phone || '').trim().replace(/\s+/g, '');
      if (!/^09\d{9}$/.test(rawPhone)) {
        res.status(400).json({ ok: false, error: 'شماره موبایل معتبر ایران (۱۱ رقم با شروع ۰۹) وارد کنید.' });
        return;
      }
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
        .split(',')[0]
        .trim();
      const phoneDigest = crypto.createHash('sha256').update(rawPhone).digest('hex').slice(0, 16);
      const rateKey = `otp-request:${ip}:${phoneDigest}`;
      const rate = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 5,
        windowMs: 15 * 60 * 1000,
      });
      if (!rate.allowed) {
        const retryAfterSec = Math.max(1, Math.ceil((rate.resetAtMs - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          ok: false,
          code: 'OTP_RATE_LIMIT_EXCEEDED',
          retryAfterSec,
          error: 'تعداد درخواست کد یکبارمصرف بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
        });
        return;
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const codeHash = computeOtpChallengeHash(phoneDigest, otpCode);
      const expiresAtMs = Date.now() + 2 * 60 * 1000;
      otpChallengeStore.set(phoneDigest, {
        codeHash,
        expiresAtMs,
      });
      await upsertOtpChallengeSql({
        phoneDigest,
        codeHash,
        expiresAtMs,
      }).catch((err) => {
        console.warn('[security-state] otp-upsert failed:', err instanceof Error ? err.message : String(err));
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ttlSec: 120,
        remainingRequests: rate.remaining,
        message: 'کد تأیید یکبارمصرف ارسال شد.',
      });
    } catch (error) {
      console.error('OTP request error:', redactPiiText(error instanceof Error ? error.message : String(error)));
      res.status(500).json({ ok: false, error: 'خطا در ارسال کد یکبارمصرف.' });
    }
  });

  app.post('/api/auth/otp/verify', async (req, res) => {
    try {
      const body = (req.body || {}) as { phone?: string; code?: string };
      const rawPhone = String(body.phone || '').trim().replace(/\s+/g, '');
      const code = String(body.code || '').trim();
      if (!/^09\d{9}$/.test(rawPhone) || !/^\d{6}$/.test(code)) {
        res.status(400).json({ ok: false, error: 'شماره موبایل یا قالب کد ۶ رقمی نامعتبر است.' });
        return;
      }
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
        .split(',')[0]
        .trim();
      const phoneDigest = crypto.createHash('sha256').update(rawPhone).digest('hex').slice(0, 16);
      const rateKey = `otp-verify:${ip}:${phoneDigest}`;
      const rate = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 5,
        windowMs: 15 * 60 * 1000,
      });
      if (!rate.allowed) {
        const retryAfterSec = Math.max(1, Math.ceil((rate.resetAtMs - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          ok: false,
          code: 'OTP_VERIFY_RATE_LIMIT_EXCEEDED',
          retryAfterSec,
          error: 'تعداد تلاش ناموفق بررسی کد بیش از حد مجاز است.',
        });
        return;
      }

      let challenge = otpChallengeStore.get(phoneDigest) ?? null;
      if (!challenge) {
        challenge = await getOtpChallengeSql(phoneDigest).catch((err) => {
          console.warn('[security-state] otp-read failed:', err instanceof Error ? err.message : String(err));
          return null;
        });
      }
      if (!challenge || Date.now() > challenge.expiresAtMs) {
        otpChallengeStore.delete(phoneDigest);
        await deleteOtpChallengeSql(phoneDigest).catch((err) => {
          console.warn('[security-state] otp-delete expired failed:', err instanceof Error ? err.message : String(err));
        });
        res.status(401).json({ ok: false, error: 'کد تأیید منقضی شده یا نامعتبر است.' });
        return;
      }
      if (!verifyOtpChallengeHash(phoneDigest, code, challenge.codeHash)) {
        res.status(401).json({ ok: false, error: 'کد تأیید اشتباه است.' });
        return;
      }
      otpChallengeStore.delete(phoneDigest);
      await deleteOtpChallengeSql(phoneDigest).catch((err) => {
        console.warn('[security-state] otp-delete consumed failed:', err instanceof Error ? err.message : String(err));
      });
      await resetRateLimitSql(rateKey).catch((err) => {
        console.warn('[rate-limit] otp reset failed:', redactPiiText(err instanceof Error ? err.message : String(err)));
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, verified: true });
    } catch (error) {
      console.error('OTP verify error:', redactPiiText(error instanceof Error ? error.message : String(error)));
      res.status(500).json({ ok: false, error: 'خطا در بررسی کد یکبارمصرف.' });
    }
  });

  app.get('/api/sql/audit', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'مشاهده گزارش حسابرسی کل مطب فقط برای مدیر مجاز است.' });
      return;
    }
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const limit = Number(req.query.limit || 200);
    const logs = await getGlobalAuditLogsSql({ entityType, search, limit });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, logs });
  });

  function filterOfflineTreatments<T extends {doctorId?: string | null; doctorName?: string | null}>(
    rows: T[], ctx: Awaited<ReturnType<typeof assertClinicStaffAccess>>, canFinance: boolean
  ) {
    if (canFinance || ctx.staff.role !== 'doctor') return rows;
    return rows.map(t => {
      if ((t.doctorId && t.doctorId === ctx.staff.id) ||
          (t.doctorName && t.doctorName === ctx.staff.name)) return t;
      return {...t, basePrice: 0, discount: 0, finalPrice: 0, paidAmount: 0, labCost: 0};
    });
  }

  app.get('/api/sql/offline/history', requireAuth, async (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const {section, before} = req.query;
    if (typeof section !== 'string' || !['appointments','treatments','labOrders','implants','financials'].includes(section) ||
        (before !== undefined && (typeof before !== 'string' || !before.length || before.length > 256))) {
      return void res.status(400).json({error:'INVALID_HISTORY_PAGE'});
    }
    const permissions = new Set(ctx.staff.permissions || []);
    const finance = isClinicAdmin(ctx) || permissions.has('finance_view') || permissions.has('finance_manage');
    if (!finance && section === 'financials') return void res.status(403).json({error:'FORBIDDEN_FINANCE'});
    try {
      const page = await offlineHistoryPageSql(section, typeof before === 'string' ? before : undefined);
      const items = section === 'treatments'
        ? filterOfflineTreatments(page.items as Array<{id:string; doctorId?:string; doctorName?:string}>, ctx, finance)
        : page.items;
      res.json({section, items, next: page.next, staffId: ctx.staff.id});
    } catch {
      res.status(503).json({error:'HISTORY_PAGE_UNAVAILABLE'});
    }
  });

  app.get('/api/sql/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const patientsLimit = Number(req.query.patientsLimit || 300);
      const patientsOffset = Number(req.query.patientsOffset || 0);
      const sinceIso = typeof req.query.since === 'string' ? req.query.since : undefined;
      const rawData = await getClinicBootstrapSql({ patientsLimit, patientsOffset, sinceIso });

      // Enterprise server-side RBAC redaction before sending payload over the wire
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      const canShares = admin || perms.has('doctor_shares_view');
      const canStaffOrBackup = admin || perms.has('settings_manage') || perms.has('backup_manage');

      const redactedFinancials = canFinance ? rawData.financials : [];
      const redactedTotalOpenFinancials = canFinance ? rawData.totalOpenFinancials : 0;
      const redactedStaff = canShares
        ? rawData.staff
        : (rawData.staff || []).map((s) =>
            s.id === ctx.staff.id
              ? s
              : {
                  ...s,
                  sharePercent: 0,
                  fixedSurgeryFee: 0,
                  monthlySalary: 0,
                }
          );
      const redactedTreatments = filterOfflineTreatments(rawData.treatments, ctx, canFinance);
      const redactedBackups = canStaffOrBackup
        ? rawData.backups
        : (rawData.backups || []).map((b) => ({ ...b, payloadJson: '' }));

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ...rawData,
        financials: redactedFinancials,
        totalOpenFinancials: redactedTotalOpenFinancials,
        staff: redactedStaff,
        treatments: redactedTreatments,
        backups: redactedBackups,
        activeStaff: ctx.staff,
        isOwner: ctx.isOwner,
      });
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
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      res.setHeader('Cache-Control', 'no-store');
      res.json(canFinance ? result : { ...result, debtByPatientId: {} });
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
      await recordPatientReadAuditSql({
        actorUid: req.user?.uid || ctx.staff.id,
        actorEmail: (req.user?.email || ctx.staff.email).toLowerCase(),
        action: 'READ_PATIENT_DOSSIER',
        patientId,
        scope: 'dossier',
      });
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      const safeDossier = canFinance ? dossier : { ...dossier, financials: [] };
      res.setHeader('Cache-Control', 'no-store');
      res.json(safeDossier);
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

  app.get('/api/sql/observability', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'مشاهده وضعیت فنی و عملکرد سرور فقط در اختیار مدیر کلینیک است.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...getObservabilitySnapshot() });
  });

  app.get('/api/sql/audit/verify-chain', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'بررسی زنجیره رمزنگاری ممیزی فقط در اختیار مدیر کلینیک است.' });
      return;
    }
    try {
      const limit = Number(req.query.limit || 2000);
      const report = await verifyAuditHashChainSql(Number.isFinite(limit) ? limit : 2000);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...report });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Audit verify error' });
    }
  });

  app.get('/api/sql/engineering/quality-status', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'مشاهده وضعیت واقعی کیفیت مهندسی و رجیستری‌ها فقط در اختیار مدیر کلینیک است.' });
      return;
    }
    let dbIntegrity: EngineeringDbIntegrityCheck = {
      queried: false,
      rlsTablesEnabled: 0,
      totalPublicTables: 0,
      excludeConstraintsCount: 0,
      foreignKeysCount: 0,
      ledgerEntriesCount: 0,
    };
    try {
      const [tblRes, conRes, ledgerRes] = await Promise.all([
        pool.query<{ total_tbl: string; rls_on: string }>(
          `SELECT COUNT(*)::TEXT AS total_tbl, COUNT(*) FILTER (WHERE rowsecurity)::TEXT AS rls_on FROM pg_tables WHERE schemaname = 'public'`
        ),
        pool.query<{ exc_cnt: string; fk_cnt: string }>(
          `SELECT COUNT(*) FILTER (WHERE contype = 'x')::TEXT AS exc_cnt, COUNT(*) FILTER (WHERE contype = 'f')::TEXT AS fk_cnt FROM pg_constraint WHERE connamespace = 'public'::regnamespace`
        ),
        pool.query<{ cnt: string }>(`SELECT COUNT(*)::TEXT AS cnt FROM ledger_entries`),
      ]);
      dbIntegrity = {
        queried: true,
        totalPublicTables: Number(tblRes.rows[0]?.total_tbl || 0),
        rlsTablesEnabled: Number(tblRes.rows[0]?.rls_on || 0),
        excludeConstraintsCount: Number(conRes.rows[0]?.exc_cnt || 0),
        foreignKeysCount: Number(conRes.rows[0]?.fk_cnt || 0),
        ledgerEntriesCount: Number(ledgerRes.rows[0]?.cnt || 0),
      };
    } catch (err) {
      dbIntegrity = {
        queried: true,
        rlsTablesEnabled: 0,
        totalPublicTables: 0,
        excludeConstraintsCount: 0,
        foreignKeysCount: 0,
        ledgerEntriesCount: 0,
        error: err instanceof Error ? err.message : 'DB_INSPECTION_FAILED',
      };
    }
    const report = buildRealEngineeringQualityReport({ dbIntegrity });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, report });
  });

  app.post(['/api/sql/entity', '/api/sql/treatment-stock', '/api/sql/collect-installment'], requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;

    const parsed = validateEntityUpsertPayload(req.body, VALID_ENTITY_TYPES);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const entityType = parsed.data.entityType as ClinicEntityType;
    const { record, expectedUpdatedAt } = parsed.data;
    const atomicStock = req.path === '/api/sql/treatment-stock';
    if (atomicStock && (entityType !== 'treatment' || !Array.isArray(record.consumedInventory) || !record.consumedInventory.length)) {
      res.status(400).json({error:'درخواست مصرف مواد ناقص است.'});
      return;
    }
    if (req.path === '/api/sql/collect-installment' &&
        (entityType !== 'financial' || !record.collectionRequest)) {
      res.status(400).json({error:'درخواست وصول قسط ناقص است.'});
      return;
    }

    // Cross-tenant IDOR guard: reject any body attempting to target another clinicId
    if (
      typeof record.clinicId === 'string' &&
      record.clinicId.trim() !== '' &&
      record.clinicId.trim() !== CLINIC_ID
    ) {
      res.status(403).json({
        code: 'FORBIDDEN_CROSS_TENANT_TAMPERING',
        error: 'دسترسی به شناسه کلینیک غیرمجاز است.',
      });
      return;
    }

    const rawIdem = readIdempotencyHeader(req);
    const idemKey = normalizeIdempotencyKey(rawIdem);
    const receiptMode = req.header('x-md-receipt-mode');
    if (receiptMode !== undefined) {
      if (
        !['direct-v1', 'adjustment-v1'].includes(receiptMode) ||
        entityType !== 'financial' ||
        !idemKey ||
        (req.header('idempotency-key') &&
          req.header('x-idempotency-key') &&
          req.header('idempotency-key') !== req.header('x-idempotency-key'))
      ) {
        res.status(400).json({
          code: 'INVALID_RECEIPT_REQUEST',
          error: 'شناسه عملیات پرداخت نامعتبر است.',
        });
        return;
      }
      if (process.env.MD_DIRECT_RECEIPTS !== 'enabled') {
        res.status(503).json({
          code: 'RECEIPTS_DISABLED',
          error: 'ثبت مستقیم دریافت فعال نیست.',
        });
        return;
      }
      const adjustment = receiptMode === 'adjustment-v1' ? req.body?.adjustment : undefined;
      if (
        (receiptMode === 'adjustment-v1' && !adjustment) ||
        (receiptMode === 'direct-v1' && req.body?.adjustment !== undefined)
      ) {
        res.status(400).json({
          code: 'INVALID_RECEIPT_ADJUSTMENT',
          error: 'مرجع اصلاح رسید معتبر نیست.',
        });
        return;
      }
      try {
        // Never use the generic response cache to authorize or replay a receipt (MD-RC03D-D20/D22).
        const result = await upsertEntitySql({
          entityType,
          record,
          expectedUpdatedAt,
          ctx,
          actorUid: req.user.uid,
          actorEmail: req.user.email.toLowerCase(),
          receiptOperation: { id: idemKey, adjustment },
        });
        if (result.receiptReplayed) {
          res.setHeader('X-Idempotent-Replayed', 'true');
        } else {
          broadcastClinicRevision(result.revision, result.serverTime, req.user.email.toLowerCase());
        }
        res.status(200).json({ ok: true, ...result });
      } catch (error) {
        const code = error instanceof Error ? error.message.split(':')[0] : '';
        const status = code.startsWith('CONFLICT_')
          ? 409
          : code.startsWith('FORBIDDEN_')
          ? 403
          : code.startsWith('INVALID_')
          ? 400
          : 500;
        res.status(status).json({
          code: status === 500 ? 'RECEIPT_FAILED' : code,
          error:
            status === 409
              ? 'تعارض در ثبت دریافت. سند را بررسی کنید.'
              : 'ثبت دریافت تأیید نشد.',
        });
      }
      return;
    }
    const idemScope = idemKey ? `entity:${req.user.uid}:${entityType}:${idemKey}` : null;
    if (idemScope) {
      let cached: { status: number; body: unknown } | null = null;
      try {
        cached = await readIdempotencyKeySql(idemScope);
      } catch {
        cached = readIdempotencyHit(idemScope);
      }
      if (!cached) {
        cached = readIdempotencyHit(idemScope);
      }
      if (cached) {
        recordIdempotentReplayMetric();
        res.setHeader('X-Idempotent-Replayed', 'true');
        res.status(cached.status).json(cached.body);
        return;
      }
      const inFlight = inFlightIdempotencyMap.get(idemScope);
      if (inFlight) {
        try {
          const outcome = await inFlight;
          recordIdempotentReplayMetric();
          res.setHeader('X-Idempotent-Replayed', 'true');
          res.status(outcome.status).json(outcome.body);
          return;
        } catch {
          // If the first in-flight call failed, let this caller run normally
        }
      }
    }

    const executeWrite = async (): Promise<{ status: number; body: unknown }> => {
      const rev = await upsertEntitySql({
        entityType,
        record,
        expectedUpdatedAt,
        requirePatientVersion: true,
        atomicStock,
        actorUid: req.user!.uid,
        actorEmail: req.user!.email!.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user!.email!.toLowerCase());
      const responseBody = { ok: true, ...rev };
      if (idemScope) {
        storeIdempotencyResult(idemScope, 200, responseBody);
        try {
          await storeIdempotencyKeySql({
            scopeKey: idemScope,
            actorUid: req.user!.uid,
            entityType,
            statusCode: 200,
            body: responseBody,
          });
        } catch (idemErr) {
          console.error(
            'Persistent idempotency store warning:',
            redactPiiText(idemErr instanceof Error ? idemErr.message : String(idemErr))
          );
        }
      }
      return { status: 200, body: responseBody };
    };

    try {
      let promise: Promise<{ status: number; body: unknown }>;
      if (idemScope) {
        promise = executeWrite();
        inFlightIdempotencyMap.set(idemScope, promise);
      } else {
        promise = executeWrite();
      }
      try {
        const outcome = await promise;
        res.status(outcome.status).json(outcome.body);
      } finally {
        if (idemScope) {
          inFlightIdempotencyMap.delete(idemScope);
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Save error';
      if (msg === 'FORBIDDEN_ADMIN_ONLY_EDIT') {
        res.status(403).json({
          error: 'تغییر و ویرایش داده‌های ثبت‌شده قفل است — فقط مدیر کلینیک مجاز است.',
        });
        return;
      }
      if (msg === 'FORBIDDEN_OWNER_PROTECTED') {
        res.status(403).json({
          error: 'تغییر وضعیت فعال‌بودن یا نقش مدیر کل اصلی مطب مجاز نیست.',
        });
        return;
      }
      if (msg === 'FORBIDDEN_SELF_LOCKOUT') {
        res.status(403).json({
          error: 'نمی‌توانید حساب کاربری فعال خودتان را غیرفعال کنید.',
        });
        return;
      }
      if (msg.startsWith('FORBIDDEN_DISCOUNT_LIMIT:')) {
        res.status(403).json({ error: msg.slice('FORBIDDEN_DISCOUNT_LIMIT:'.length) });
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
      if (msg.startsWith('INVALID_APPOINTMENT_MANDATORY:')) {
        res.status(400).json({ error: msg.slice('INVALID_APPOINTMENT_MANDATORY:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_PATIENT_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_PATIENT_DATA:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_IMPLANT_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_IMPLANT_DATA:'.length) });
        return;
      }
      if (msg === 'CONFLICT_STOCK') {
        res.status(409).json({code: msg, error:'ثبت هم‌زمان درمان و انبار انجام نشد. موجودی و مصرف قبلی را بررسی کنید.'});
        return;
      }
      if (msg.startsWith('INVALID_TREATMENT_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_TREATMENT_DATA:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_FINANCIAL_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_FINANCIAL_DATA:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_LAB_ORDER_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_LAB_ORDER_DATA:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_INVENTORY_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_INVENTORY_DATA:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_REMINDER_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_REMINDER_DATA:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_STATE_TRANSITION:')) {
        res.status(409).json({
          code: 'INVALID_STATE_TRANSITION',
          error: msg.slice('INVALID_STATE_TRANSITION:'.length) || 'تغییر وضعیت درخواستی طبق چرخه مجاز نیست.',
        });
        return;
      }
      if (msg.startsWith('CONFLICT_DUPLICATE_NATIONAL_ID:')) {
        res.status(409).json({
          code: 'CONFLICT_DUPLICATE_NATIONAL_ID',
          error: msg.slice('CONFLICT_DUPLICATE_NATIONAL_ID:'.length),
        });
        return;
      }
      if (msg.startsWith('CONFLICT_STALE_VERSION:')) {
        res.status(409).json({
          code: 'CONFLICT_STALE_VERSION',
          serverUpdatedAt: msg.slice('CONFLICT_STALE_VERSION:'.length),
          error: 'این رکورد لحظاتی پیش در دستگاه دیگری تغییر کرده است. لطفاً صفحه را تازه‌سازی کنید.',
        });
        return;
      }
      if (msg.startsWith('CONFLICT_PATIENT_SAME_DAY:')) {
        const [, pat, t, doc] = msg.split(':');
        res.status(409).json({
          code: 'CONFLICT_PATIENT_SAME_DAY',
          error: `تداخل نوبت هم‌روز: بیمار «${pat}» در این تاریخ قبلاً ساعت ${t} نزد ${doc} نوبت فعال دارد و ثبت نوبت دوم در همان روز مجاز نیست.`,
        });
        return;
      }
      if (msg.startsWith('CONFLICT_DOCTOR_OVERLAP:')) {
        const [, doc, t, pat] = msg.split(':');
        res.status(409).json({
          code: 'CONFLICT_DOCTOR_OVERLAP',
          error: `تداخل هم‌زمان در سرور: ${doc} در ساعت ${t} برای «${pat}» نوبت فعال دارد.`,
        });
        return;
      }
      if (msg.startsWith('CONFLICT_UNIT_OVERLAP:')) {
        const [, unit, t, doc] = msg.split(':');
        res.status(409).json({
          code: 'CONFLICT_UNIT_OVERLAP',
          error: `تداخل یونیت در سرور: ${unit} در ساعت ${t} در اختیار ${doc} است.`,
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/sql/plan-state/:planId', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const state = await getVariablePlanStateSql({
        planId: String(req.params.planId || ''),
        ctx,
      });
      res.setHeader('Cache-Control', 'no-store');
      const pending = req.get('X-Pending-Payment');
      if (pending) {
        const key = normalizeIdempotencyKey(pending);
        if (!key || !req.user?.uid) throw Error('INVALID_PAYMENT_KEY');
        const receipt = await pool.query(
          "select response_json from idempotency_keys where scope_key=$1 and clinic_id=$2 and actor_uid=$3 and entity_type='financial_plan'",
          ['varplan:' + CLINIC_ID + ':' + key, CLINIC_ID, req.user.uid]
        );
        if (receipt.rows.length) {
          const result = JSON.parse(receipt.rows[0].response_json).result;
          if (!result?.ok || !result.receiptId || result.planId !== state.planId ||
              result.patientId !== state.patientId) throw Error('INVALID_PAYMENT_SCOPE');
          res.status(200).json({...state, recoveredReceipt:{...result,replayed:true}});
          return;
        }
      }
      res.status(200).json(state);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ code: 'FORBIDDEN_PERMISSION', error: 'دسترسی مجاز نیست.' });
        return;
      }
      if (msg.startsWith('INVALID_')) {
        res.status(404).json({ code: msg.split(':')[0], error: msg.includes(':') ? msg.slice(msg.indexOf(':') + 1) : msg });
        return;
      }
      res.status(500).json({ code: 'PLAN_STATE_FAILED', error: 'دریافت وضعیت برنامه اقساط با خطا مواجه شد.' });
    }
  });

  app.post('/api/sql/collect-installment-plan', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (
      typeof body.clinicId === 'string' &&
      body.clinicId.trim() !== '' &&
      body.clinicId.trim() !== CLINIC_ID
    ) {
      res.status(403).json({
        code: 'FORBIDDEN_CROSS_TENANT_TAMPERING',
        error: 'دسترسی به شناسه کلینیک غیرمجاز است.',
      });
      return;
    }

    const rawIdem = readIdempotencyHeader(req) ?? (typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined);
    const idemKey = normalizeIdempotencyKey(rawIdem);
    if (!idemKey) {
      res.status(400).json({
        code: 'INVALID_IDEMPOTENCY_KEY',
        error: 'شناسه یکتای عملیات پرداخت الزامی است.',
      });
      return;
    }

    try {
      const result = await collectVariableInstallmentPlanSql({
        request: {
          clinicId: typeof body.clinicId === 'string' ? body.clinicId : undefined,
          patientId: typeof body.patientId === 'string' ? body.patientId : '',
          planId: typeof body.planId === 'string' ? body.planId : '',
          amount: body.amount as number,
          currencyUnit: body.currencyUnit as 'TOMAN',
          paymentMethod: body.paymentMethod as 'cash' | 'pos' | 'card_to_card' | 'transfer',
          paidDateKey: typeof body.paidDateKey === 'string' ? body.paidDateKey : '',
          notes: typeof body.notes === 'string' ? body.notes : '',
          receiptId: typeof body.receiptId === 'string' ? body.receiptId : undefined,
          expectedPlanRevision:
            typeof body.expectedPlanRevision === 'string' ? body.expectedPlanRevision : undefined,
          idempotencyKey: idemKey,
        },
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        ctx,
      });
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replayed', 'true');
        recordIdempotentReplayMetric();
      }
      res.status(200).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ code: msg.split(':')[0], error: 'دسترسی برای ثبت دریافت مالی مجاز نیست.' });
        return;
      }
      if (
        msg.startsWith('CONFLICT_') ||
        msg.startsWith('IDEMPOTENCY_PAYLOAD_MISMATCH')
      ) {
        res.status(409).json({ code: msg.split(':')[0], error: msg.includes(':') ? msg.slice(msg.indexOf(':') + 1) : msg });
        return;
      }
      if (msg.startsWith('INVALID_')) {
        res.status(400).json({ code: msg.split(':')[0], error: msg.includes(':') ? msg.slice(msg.indexOf(':') + 1) : msg });
        return;
      }
      res.status(500).json({ code: 'VARIABLE_COLLECTION_FAILED', error: 'ثبت دریافت متغیر اقساط با خطا مواجه شد.' });
    }
  });

  app.get('/api/sql/reminders/summary', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const { jalaliKey } = getIranNowParts();
      const summary = await getRemindersSummarySql(jalaliKey);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, todayJalaliKey: jalaliKey, ...summary });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Reminders summary error' });
    }
  });

  app.get('/api/sql/reminders/page', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const limit = Number(req.query.limit || 100);
      const done = req.query.done === 'true';
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const staffId = typeof req.query.staffId === 'string' ? req.query.staffId : undefined;
      const cursorDueDateKey =
        typeof req.query.cursorDueDateKey === 'string' ? req.query.cursorDueDateKey : undefined;
      const cursorId = typeof req.query.cursorId === 'string' ? req.query.cursorId : undefined;
      const page = await listRemindersPageSql({
        limit,
        done,
        category,
        staffId,
        cursorDueDateKey,
        cursorId,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(page);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Reminders page error' });
    }
  });

  app.get('/api/sql/reminders/search', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const limit = Number(req.query.limit || 50);
      const reminders = await searchRemindersSql(q, limit);
      res.json({ reminders });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Reminders search error' });
    }
  });

  app.post('/api/sql/reminders', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const body = req.body as Partial<CustomReminder> & { expectedUpdatedAt?: string };
    if (!body || typeof body !== 'object' || !body.id || !body.title || !body.dueDateKey) {
      res.status(400).json({ error: 'اطلاعات یادآور ناقص است.' });
      return;
    }
    const idemScope = await resolveIdempotentReplay(req, res, 'reminder');
    if (idemScope === 'REPLAYED') return;
    try {
      const expectedUpdatedAt =
        typeof body.expectedUpdatedAt === 'string' && body.expectedUpdatedAt.trim()
          ? body.expectedUpdatedAt.trim().slice(0, 64)
          : undefined;
      const rev = await upsertEntitySql({
        entityType: 'reminder',
        record: body as Record<string, unknown>,
        expectedUpdatedAt,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      const responseBody = { ok: true, ...rev };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'reminder', 200, responseBody);
      res.json(responseBody);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Reminder save error';
      if (msg === 'FORBIDDEN_ADMIN_ONLY_EDIT') {
        res.status(403).json({ error: 'تغییر یادآور ثبت‌شده قفل است — فقط مدیر کلینیک مجاز است.' });
        return;
      }
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'مجوز ثبت یا ویرایش یادآور ندارید.' });
        return;
      }
      if (msg.startsWith('INVALID_REMINDER_DATA:')) {
        res.status(400).json({ error: msg.slice('INVALID_REMINDER_DATA:'.length) });
        return;
      }
      if (msg.startsWith('CONFLICT_STALE_VERSION:')) {
        res.status(409).json({
          code: 'CONFLICT_STALE_VERSION',
          serverUpdatedAt: msg.slice('CONFLICT_STALE_VERSION:'.length),
          error: 'این یادآور لحظاتی پیش در دستگاه دیگری تغییر کرده است.',
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/sql/reminders/:id', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'شناسه یادآور نامعتبر است.' });
      return;
    }
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'حذف یادآور فقط توسط مدیر کلینیک مجاز است.' });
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
      if (!isDeleteUnlockAuthorized(unlockToken, req.user.uid, 'reminder', id)) {
        res.status(423).json({
          error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.',
          code: 'DELETE_LOCKED',
        });
        return;
      }
      const reason = decodeDeleteReasonFromRequest(req);
      const rev = await deleteEntitySql({
        entityType: 'reminder',
        id,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
        reason,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Reminder delete error' });
    }
  });

  app.get('/api/sql/analytics', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const { jalaliKey } = getIranNowParts();
      const raw = await getClinicAnalyticsSummarySql(jalaliKey);
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      res.setHeader('Cache-Control', 'no-store');
      res.json(
        canFinance
          ? { ok: true, ...raw }
          : {
              ok: true,
              todayJalaliKey: raw.todayJalaliKey,
              patientsCount: raw.patientsCount,
              appointments: raw.appointments,
              labOrders: { total: raw.labOrders.total, activeCount: raw.labOrders.activeCount, totalCost: 0 },
              implants: raw.implants,
              treatments: { total: raw.treatments.total, activeRevenue: 0, activeLabCost: 0, directPaid: 0 },
              financials: { total: 0, pendingCount: 0, bouncedCount: 0, pendingAmount: 0, bouncedAmount: 0 },
              reminders: raw.reminders,
            }
      );
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Analytics error' });
    }
  });

  app.get('/api/reminders/digest', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const { jalaliKey } = getIranNowParts();
      const [boot, remSummary] = await Promise.all([
        getClinicBootstrapSql({ patientsLimit: 200 }),
        getRemindersSummarySql(jalaliKey),
      ]);
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      const activeApts = (boot.appointments || []).filter(
        (a) => isActiveVisit(a.status)
      );
      const pendingFins = canFinance
        ? (boot.financials || []).filter((f) => f.status === 'pending' || f.status === 'bounced')
        : [];
      const activeLabs = (boot.labOrders || []).filter((l) => l.stage !== 'delivered');
      const activeImplants = (boot.implants || []).filter((im) => im.stage !== 'delivered');
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        generatedAt: new Date().toISOString(),
        counts: {
          appointments: activeApts.length,
          financials: canFinance ? pendingFins.length : 0,
          labOrders: activeLabs.length,
          implants: activeImplants.length,
          customRemindersActive: remSummary.totalActive,
          customRemindersOverdue: remSummary.overdueCount,
        },
        appointments: activeApts.slice(0, 50),
        financials: canFinance ? pendingFins.slice(0, 50) : [],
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
      if (currentPassword) {
        const rate = await consumeRateLimitSql({
          scopeKey: `delete-pwd-change:${req.user.uid}`,
          maxHits: 5,
          windowMs: 15 * 60 * 1000,
        });
        if (!rate.allowed) {
          const retryAfterSec = Math.max(1, Math.ceil((rate.resetAtMs - Date.now()) / 1000));
          res.setHeader('Retry-After', String(retryAfterSec));
          res.status(429).json({
            error: 'تعداد تلاش‌های تغییر رمز قفل حذف بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
            code: 'DELETE_UNLOCK_RATE_LIMITED',
          });
          return;
        }
      }
      const out = await setClinicDeletePasswordSql({
        newPassword,
        currentPassword,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      const revokedAtMs = revokeDeleteUnlockForUid(req.user.uid);
      await persistDeleteUnlockRevokedSql(req.user.uid, revokedAtMs).catch((err) => {
        console.warn('[security-state] delete-unlock revoke failed:', err instanceof Error ? err.message : String(err));
      });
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
      const rate = await consumeRateLimitSql({
        scopeKey: `delete-unlock:${req.user.uid}`,
        maxHits: 5,
        windowMs: 15 * 60 * 1000,
      });
      if (!rate.allowed) {
        const retryAfterSec = Math.max(1, Math.ceil((rate.resetAtMs - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          error: 'تعداد تلاش‌های ورود رمز قفل حذف بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
          code: 'DELETE_UNLOCK_RATE_LIMITED',
        });
        return;
      }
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
    const lockedAtMs = revokeDeleteUnlockForUid(req.user.uid);
    await persistDeleteUnlockRevokedSql(req.user.uid, lockedAtMs).catch((err) => {
      console.warn('[security-state] delete-unlock lock persist failed:', err instanceof Error ? err.message : String(err));
    });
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
      const exists = await patientExistsInClinicSql(patientId);
      if (!exists) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      await recordPatientReadAuditSql({
        actorUid: req.user?.uid || ctx.staff.id,
        actorEmail: (req.user?.email || ctx.staff.email).toLowerCase(),
        action: 'READ_PATIENT_HISTORY',
        patientId,
        scope: 'history',
      });
      const logs = await getPatientAuditLogsSql(patientId);
      res.json({ logs });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Audit history error' });
    }
  });

  const isSafeImageDataUrl = (val: unknown, maxChars = 950_000): val is string => {
    if (typeof val !== 'string' || val.length > maxChars) return false;
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(val);
    if (!match) return false;
    const mimeSub = match[1].toLowerCase();
    const b64Payload = match[2];
    if (b64Payload.length < 16) return false;
    try {
      const decoded = Buffer.from(b64Payload, 'base64');
      if (decoded.length < 12) return false;
      // Reject embedded executable or active HTML/SVG/PHP signatures regardless of declared MIME
      const headAscii = decoded.subarray(0, Math.min(decoded.length, 512)).toString('latin1').toLowerCase();
      if (
        headAscii.includes('<script') ||
        headAscii.includes('<svg') ||
        headAscii.includes('<?php') ||
        headAscii.includes('<!doctype') ||
        headAscii.includes('<html') ||
        (decoded[0] === 0x4d && decoded[1] === 0x5a) || // MZ (PE/EXE)
        (decoded[0] === 0x7f && decoded[1] === 0x45 && decoded[2] === 0x4c && decoded[3] === 0x46) // ELF
      ) {
        return false;
      }
      if (mimeSub === 'png') {
        return (
          decoded[0] === 0x89 &&
          decoded[1] === 0x50 &&
          decoded[2] === 0x4e &&
          decoded[3] === 0x47 &&
          decoded[4] === 0x0d &&
          decoded[5] === 0x0a &&
          decoded[6] === 0x1a &&
          decoded[7] === 0x0a
        );
      }
      if (mimeSub === 'jpeg' || mimeSub === 'jpg') {
        return decoded[0] === 0xff && decoded[1] === 0xd8 && decoded[2] === 0xff;
      }
      if (mimeSub === 'webp') {
        return (
          decoded.subarray(0, 4).toString('ascii') === 'RIFF' &&
          decoded.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      }
      return false;
    } catch {
      return false;
    }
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
      const exists = await patientExistsInClinicSql(patientId);
      if (!exists) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      await recordPatientReadAuditSql({
        actorUid: req.user?.uid || ctx.staff.id,
        actorEmail: (req.user?.email || ctx.staff.email).toLowerCase(),
        action: 'READ_PATIENT_ATTACHMENTS',
        patientId,
        scope: 'attachments',
      });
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
      const exists = await patientExistsInClinicSql(patientId);
      if (!exists) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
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
      const targetId = String(req.params.id || '');
      const unlockToken = String(req.headers['x-minadental-delete-unlock'] || '').trim();
      if (!isDeleteUnlockAuthorized(unlockToken, req.user.uid, 'patientAttachment', targetId)) {
        res.status(423).json({ error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.' });
        return;
      }
      const reason = decodeDeleteReasonFromRequest(req);
      const rev = await deletePatientAttachmentSql({
        id: targetId,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
        reason,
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
      const exists = await patientExistsInClinicSql(patientId);
      if (!exists) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      await recordPatientReadAuditSql({
        actorUid: req.user?.uid || ctx.staff.id,
        actorEmail: (req.user?.email || ctx.staff.email).toLowerCase(),
        action: 'READ_PATIENT_CONSENTS',
        patientId,
        scope: 'consents',
      });
      const consents = await listPatientConsentsSql(patientId, resolveRequestBaseUrl(req));
      res.json({ consents });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Consents error' });
    }
  });

  app.get('/api/sql/patients/:id/rx-history', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const patientId = String(req.params.id || '').trim();
    if (!patientId) {
      res.status(400).json({ error: 'شناسه بیمار نامعتبر است.' });
      return;
    }
    try {
      const exists = await patientExistsInClinicSql(patientId);
      if (!exists) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      const items = await listPatientRxHistorySql(patientId);
      res.json({ ok: true, items });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Rx history error' });
    }
  });

  app.post('/api/sql/patients/:id/rx-history', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const patientId = String(req.params.id || '').trim();
    const entry = (req.body as { entry?: Record<string, unknown> })?.entry;
    if (!patientId || !entry || typeof entry !== 'object' || !String(entry.id || '').trim()) {
      res.status(400).json({ error: 'اطلاعات سابقه نسخه نامعتبر است.' });
      return;
    }
    try {
      const exists = await patientExistsInClinicSql(patientId);
      if (!exists) {
        res.status(404).json({ error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      const items = await appendPatientRxHistorySql({
        patientId,
        entry,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
      });
      res.json({ ok: true, items });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Rx save error' });
    }
  });

  app.post('/api/sql/sync/color-tag', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const body = (req.body ?? {}) as { recordId?: unknown; tagId?: unknown };
    const recordId = typeof body.recordId === 'string' ? body.recordId.trim() : '';
    const tagId = typeof body.tagId === 'string' ? body.tagId.trim() : '';
    if (!recordId || !tagId) {
      res.status(400).json({ error: 'اطلاعات برچسب رنگی نامعتبر است.' });
      return;
    }
    try {
      const recordColorTags = await setRecordColorTagSql({
        recordId,
        tagId,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
      });
      res.json({ ok: true, recordColorTags });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Color tag sync error';
      const status = msg.startsWith('INVALID_') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/sql/sync/sent-reminder', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const body = (req.body ?? {}) as { dateKey?: unknown; ids?: unknown };
    const dateKey = typeof body.dateKey === 'string' ? body.dateKey.trim() : '';
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
    if (!dateKey) {
      res.status(400).json({ error: 'تاریخ گزارش ارسال یادآور نامعتبر است.' });
      return;
    }
    try {
      const sentReminderLog = await recordSentReminderIdsSql({
        dateKey,
        ids,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
      });
      res.json({ ok: true, sentReminderLog });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sent reminder sync error';
      const status = msg.startsWith('INVALID_') ? 400 : 500;
      res.status(status).json({ error: msg });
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
    const idemScope = await resolveIdempotentReplay(req, res, 'consent');
    if (idemScope === 'REPLAYED') return;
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
      const responseBody = { ok: true, ...out };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'patientConsent', 200, responseBody);
      res.json(responseBody);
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
      const targetId = String(req.params.id || '');
      const unlockToken = String(req.headers['x-minadental-delete-unlock'] || '').trim();
      if (!isDeleteUnlockAuthorized(unlockToken, req.user.uid, 'patientConsent', targetId)) {
        res.status(423).json({ error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.' });
        return;
      }
      const reason = decodeDeleteReasonFromRequest(req);
      const rev = await deletePatientConsentSql({
        id: targetId,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
        reason,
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
    const rateKey = `consent:${token.slice(0, 12)}:${rawIp}`;
    try {
      const rl = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 12,
        windowMs: 15 * 60 * 1000,
      });
      if (!rl.allowed) {
        res.status(429).json({ error: 'تعداد تلاش‌های احراز هویت زیاد است. چند دقیقه بعد دوباره امتحان کنید.' });
        return;
      }
    } catch {
      const now = Date.now();
      const bucket = consentSubmitAttempts.get(rateKey);
      if (bucket && now < bucket.resetAt && bucket.count >= 12) {
        res.status(429).json({ error: 'تعداد تلاش‌های احراز هویت زیاد است. چند دقیقه بعد دوباره امتحان کنید.' });
        return;
      }
      if (!bucket || now >= bucket.resetAt) {
        setBoundedRateBucket(consentSubmitAttempts, rateKey, {
          count: 1,
          resetAt: now + 15 * 60 * 1000,
        });
      } else {
        bucket.count += 1;
      }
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
      res.status(400).json({ error: 'نام امضاکننده و تأیید کامل بندهای قانونی الزامی است.' });
      return;
    }
    if (!isSafeImageDataUrl(body.signatureDataUrl, 350_000)) {
      res.status(400).json({ error: 'امضای دیجیتال معتبر ثبت نشده است.' });
      return;
    }
    if (body.photoDataUrl && !isSafeImageDataUrl(body.photoDataUrl, 900_000)) {
      res.status(400).json({ error: 'فرمت یا حجم تصویر تأیید هویت معتبر نیست.' });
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
        res.status(403).json({ error: 'کد تأیید هویت با کد ملی یا شماره موبایل پرونده مطابقت ندارد.' });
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
        res.status(400).json({ error: 'تأیید بندهای قانونی رضایت‌نامه و برائت الزامی است.' });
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
    const rateKey = `intake:${token.slice(0, 12)}:${rawIp}`;
    try {
      const rl = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 12,
        windowMs: 15 * 60 * 1000,
      });
      if (!rl.allowed) {
        res.status(429).json({ error: 'تعداد تلاش‌ها زیاد است. چند دقیقه بعد دوباره امتحان کنید.' });
        return;
      }
    } catch {
      const now = Date.now();
      const bucket = intakeSubmitAttempts.get(rateKey);
      if (bucket && now < bucket.resetAt && bucket.count >= 12) {
        res.status(429).json({ error: 'تعداد تلاش‌ها زیاد است. چند دقیقه بعد دوباره امتحان کنید.' });
        return;
      }
      if (!bucket || now >= bucket.resetAt) {
        setBoundedRateBucket(intakeSubmitAttempts, rateKey, {
          count: 1,
          resetAt: now + 15 * 60 * 1000,
        });
      } else {
        bucket.count += 1;
      }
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
      if (!isDeleteUnlockAuthorized(unlockToken, req.user.uid, entityType, id)) {
        res.status(423).json({
          error: 'حذف قفل است. ابتدا رمز قفل حذف مدیر را وارد کنید.',
          code: 'DELETE_LOCKED',
        });
        return;
      }
      const reason = decodeDeleteReasonFromRequest(req);
      const rev = await deleteEntitySql({
        entityType,
        id,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
        reason,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      res.json({ ok: true, ...rev });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Delete error';
      if (msg === 'FORBIDDEN_OWNER_PROTECTED') {
        res.status(403).json({ error: 'حذف حساب کاربری مدیر کل اصلی مطب مجاز نیست.' });
        return;
      }
      if (msg === 'FORBIDDEN_SELF_LOCKOUT') {
        res.status(403).json({ error: 'نمی‌توانید حساب کاربری فعال خودتان را حذف کنید.' });
        return;
      }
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

  app.post('/api/sql/inventory/ops', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const idemScope = await resolveIdempotentReplay(req, res, 'inventory-ops');
    if (idemScope === 'REPLAYED') return;
    try {
      const { inventoryMovements, purchaseOrders, clinicUnits } = req.body as {
        inventoryMovements?: InventoryMovement[];
        purchaseOrders?: InventoryPurchaseOrder[];
        clinicUnits?: string[];
      };
      const rev = await updateInventoryOpsSql({
        inventoryMovements,
        purchaseOrders,
        clinicUnits,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      const responseBody = { ok: true, ...rev };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'inventoryOps', 200, responseBody);
      res.json(responseBody);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Inventory ops error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'تغییر عملیات انبار بدون مجوز انبار مجاز نیست.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // Server-side keyset pagination & search for Treatments and Financials
  app.get('/api/sql/treatments/page', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const limit = Number(req.query.limit || 200);
      const cursorUpdatedAt = typeof req.query.cursorUpdatedAt === 'string' ? req.query.cursorUpdatedAt : undefined;
      const cursorId = typeof req.query.cursorId === 'string' ? req.query.cursorId : undefined;
      const page = await listTreatmentsPageSql({ limit, cursorUpdatedAt, cursorId });
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      const safeTreatments =
        canFinance || ctx.staff.role !== 'doctor'
          ? page.treatments
          : page.treatments.map((t) =>
              (t.doctorId && t.doctorId === ctx.staff.id) || (t.doctorName && t.doctorName === ctx.staff.name)
                ? t
                : { ...t, basePrice: 0, discount: 0, finalPrice: 0, paidAmount: 0, labCost: 0 }
            );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...page, treatments: safeTreatments });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Treatments page error' });
    }
  });

  app.get('/api/sql/treatments/search', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rows = await searchTreatmentsSql(q, Number(req.query.limit || 80));
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      const safeRows =
        canFinance || ctx.staff.role !== 'doctor'
          ? rows
          : rows.map((t) =>
              (t.doctorId && t.doctorId === ctx.staff.id) || (t.doctorName && t.doctorName === ctx.staff.name)
                ? t
                : { ...t, basePrice: 0, discount: 0, finalPrice: 0, paidAmount: 0, labCost: 0 }
            );
      res.json({ treatments: safeRows });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Treatments search error' });
    }
  });

  app.get('/api/sql/financials/page', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const admin = isClinicAdmin(ctx);
    const perms = new Set(ctx.staff.permissions || []);
    if (!admin && !perms.has('finance_view') && !perms.has('finance_manage')) {
      res.status(403).json({ error: 'مشاهده اسناد مالی در سطح دسترسی شما فعال نیست.' });
      return;
    }
    try {
      const page = await listFinancialsPageSql({
        limit: Number(req.query.limit || 200),
        cursorUpdatedAt: typeof req.query.cursorUpdatedAt === 'string' ? req.query.cursorUpdatedAt : undefined,
        cursorId: typeof req.query.cursorId === 'string' ? req.query.cursorId : undefined,
        kind: typeof req.query.kind === 'string' ? req.query.kind : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(page);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Financials page error' });
    }
  });

  app.get('/api/sql/financials/search', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const admin = isClinicAdmin(ctx);
    const perms = new Set(ctx.staff.permissions || []);
    if (!admin && !perms.has('finance_view') && !perms.has('finance_manage')) {
      res.status(403).json({ error: 'جستجوی مالی در سطح دسترسی شما فعال نیست.' });
      return;
    }
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rows = await searchFinancialsSql(q, Number(req.query.limit || 80));
      res.json({ financials: rows });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Financials search error' });
    }
  });

  // Exact BIGINT Cashbox Z-Report (T-API-009: independently verifiable to 0 Rial difference)
  app.get('/api/sql/financials/z-report', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const admin = isClinicAdmin(ctx);
    const perms = new Set(ctx.staff.permissions || []);
    if (!admin && !perms.has('finance_view') && !perms.has('finance_manage')) {
      res.status(403).json({ error: 'مشاهده گزارش بستن صندوق (Z-Report) در سطح دسترسی شما فعال نیست.' });
      return;
    }
    try {
      const dateKey = typeof req.query.dateKey === 'string' ? req.query.dateKey.trim() : undefined;
      if (dateKey && !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        res.status(400).json({ error: 'فرمت تاریخ شمسی گزارش صندوق باید YYYY-MM-DD باشد.' });
        return;
      }
      const report = await getDailyCashboxZReportSql(dateKey);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, report });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Z-Report error' });
    }
  });

  // Moadian Electronic Tax Invoice API (T-API-010: field mapping, correction/cancellation, outbound queue)
  app.get('/api/sql/tax-invoices', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    const admin = isClinicAdmin(ctx);
    const perms = new Set(ctx.staff.permissions || []);
    if (!admin && !perms.has('finance_view') && !perms.has('finance_manage')) {
      res.status(403).json({ error: 'مشاهده صورتحساب‌های مالیاتی در سطح دسترسی شما فعال نیست.' });
      return;
    }
    try {
      const invoices = await listTaxInvoicesSql(Number(req.query.limit || 100));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, invoices });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Tax invoices list error' });
    }
  });

  app.post('/api/sql/tax-invoices', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'صدور صورتحساب مالیاتی فقط در اختیار مدیر یا مسئول مالی است.' });
      return;
    }
    const idemScope = await resolveIdempotentReplay(req, res, 'tax-invoice-create');
    if (idemScope === 'REPLAYED') return;
    try {
      const body = (req.body || {}) as {
        id?: string;
        patientId?: string;
        buyerName?: string;
        buyerNationalId?: string;
        invoiceType?: 1 | 2;
        serviceCode?: string;
        serviceTitle?: string;
        grossRial?: string | number;
        discountRial?: string | number;
        vatRatePct?: number;
      };
      if (body.grossRial === undefined || body.grossRial === null || !/^-?\d+$/.test(String(body.grossRial))) {
        res.status(400).json({ error: 'مبلغ ریالی صورتحساب باید عدد صحیح باشد.' });
        return;
      }
      if (body.discountRial !== undefined && body.discountRial !== null && !/^-?\d+$/.test(String(body.discountRial))) {
        res.status(400).json({ error: 'مبلغ تخفیف باید عدد صحیح ریالی باشد.' });
        return;
      }
      const invoice = await createTaxInvoiceSql({
        id: body.id,
        patientId: body.patientId,
        buyerName: String(body.buyerName || ''),
        buyerNationalId: body.buyerNationalId,
        invoiceType: body.invoiceType,
        serviceCode: body.serviceCode,
        serviceTitle: String(body.serviceTitle || ''),
        grossRial: String(body.grossRial),
        discountRial: body.discountRial !== undefined ? String(body.discountRial) : '0',
        vatRatePct: body.vatRatePct,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
      });
      const responseBody = { ok: true, invoice };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'tax_invoice', 201, responseBody);
      res.status(201).json(responseBody);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Tax invoice error';
      if (msg.startsWith('INVALID_TAX_INVOICE:')) {
        const [, code, detail] = msg.split(':');
        res.status(400).json({ ok: false, code, error: detail || 'داده‌های صورتحساب مالیاتی نامعتبر است.' });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/sql/tax-invoices/:id/correct', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'اصلاح صورتحساب مالیاتی فقط در اختیار مدیر یا مسئول مالی است.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        grossRial?: string | number;
        discountRial?: string | number;
        serviceTitle?: string;
      };
      if (body.grossRial !== undefined && !/^-?\d+$/.test(String(body.grossRial))) {
        res.status(400).json({ error: 'مبلغ اصلاحی باید عدد صحیح ریالی باشد.' });
        return;
      }
      const invoice = await correctOrCancelTaxInvoiceSql({
        originalId: String(req.params.id || '').trim(),
        mode: 'correct',
        grossRial: body.grossRial !== undefined ? String(body.grossRial) : undefined,
        discountRial: body.discountRial !== undefined ? String(body.discountRial) : undefined,
        serviceTitle: body.serviceTitle,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
      });
      res.status(201).json({ ok: true, invoice });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Tax invoice correction error';
      if (msg === 'NOT_FOUND_TAX_INVOICE') {
        res.status(404).json({ ok: false, error: 'صورتحساب مالیاتی مرجع یافت نشد.' });
        return;
      }
      if (msg.startsWith('CONFLICT_TAX_INVOICE_STATE:')) {
        res.status(409).json({ ok: false, code: 'CONFLICT_TAX_INVOICE_STATE', error: msg.slice('CONFLICT_TAX_INVOICE_STATE:'.length) });
        return;
      }
      if (msg.startsWith('INVALID_TAX_INVOICE:')) {
        const [, code, detail] = msg.split(':');
        res.status(400).json({ ok: false, code, error: detail || 'ورودی اصلاحیه نامعتبر است.' });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/sql/tax-invoices/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'ابطال صورتحساب مالیاتی فقط در اختیار مدیر یا مسئول مالی است.' });
      return;
    }
    try {
      const invoice = await correctOrCancelTaxInvoiceSql({
        originalId: String(req.params.id || '').trim(),
        mode: 'cancel',
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
      });
      res.status(201).json({ ok: true, invoice });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Tax invoice cancellation error';
      if (msg === 'NOT_FOUND_TAX_INVOICE') {
        res.status(404).json({ ok: false, error: 'صورتحساب مالیاتی مرجع یافت نشد.' });
        return;
      }
      if (msg.startsWith('CONFLICT_TAX_INVOICE_STATE:')) {
        res.status(409).json({ ok: false, code: 'CONFLICT_TAX_INVOICE_STATE', error: msg.slice('CONFLICT_TAX_INVOICE_STATE:'.length) });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/sql/tax-invoices/queue/dispatch', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'ارسال صف صورتحساب مالیاتی فقط در اختیار مدیر یا مسئول مالی است.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        endpointUrl?: string;
        timeoutMs?: number;
        maxRetriesPerItem?: number;
        limit?: number;
      };
      const endpointUrl = String(body.endpointUrl || process.env.MOADIAN_SANDBOX_BASE_URL || '').trim();
      if (!endpointUrl) {
        res.status(400).json({ ok: false, error: 'آدرس سرویس سامانه مودیان تنظیم نشده است.' });
        return;
      }
      const allowLoopbackSandbox = process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1';
      const report = await dispatchTaxInvoiceQueueSql({
        endpointUrl,
        allowLoopbackSandbox,
        timeoutMs: body.timeoutMs,
        maxRetriesPerItem: body.maxRetriesPerItem,
        limit: body.limit,
      });
      res.json({ ok: true, ...report });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Tax queue dispatch error' });
    }
  });

  // Phase 10: Independent Full Reconciliation (Cashbox + Per-Patient Receivables + Double-Entry Ledger)
  app.get('/api/sql/direct-flow', requireAuth, async (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'دسترسی مالی لازم است.' });
      return;
    }
    if (process.env.MD_DIRECT_RECEIPTS !== 'enabled') {
      res.status(503).json({ error: 'گزارش فعال نیست.' });
      return;
    }
    try {
      res.json(await directFlowByDaySql(typeof req.query.day === 'string' ? req.query.day : ''));
    } catch (err) {
      res
        .status(err instanceof Error && err.message === 'INVALID_REPORT_DATE' ? 400 : 500)
        .json({ error: 'گزارش قابل دریافت نیست.' });
    }
  });

  app.get('/api/sql/reconciliation/full', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_view') && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'دسترسی به تطابق مالی در سطح دسترسی شما نیست.' });
      return;
    }
    try {
      const dateKey = typeof req.query.dateKey === 'string' ? req.query.dateKey.trim() : undefined;
      if (dateKey && !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        res.status(400).json({ error: 'فرمت تاریخ شمسی باید YYYY-MM-DD باشد.' });
        return;
      }
      const reconciliation = await getFullReconciliationSql(dateKey);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, reconciliation });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Full reconciliation error' });
    }
  });

  // Phase 10: Moadian Accepted Invoices vs Ledger Clinical Revenue Parity
  app.get('/api/sql/reconciliation/moadian', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_view') && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'دسترسی به تطابق مودیان در سطح دسترسی شما نیست.' });
      return;
    }
    try {
      const report = await getMoadianLedgerReconciliationSql();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, report });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Moadian reconciliation error' });
    }
  });

  // Phase 10: 14-Day Parallel Run Comparison (Legacy System Daily Totals vs Live SQL Z-Reports)
  app.post('/api/sql/reconciliation/parallel-run', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_view') && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'دسترسی به مقایسه اجرای موازی صندوق در سطح دسترسی شما نیست.' });
      return;
    }
    try {
      const body = (req.body || {}) as { days?: LegacyDailyCashboxRecord[] };
      if (!Array.isArray(body.days) || body.days.length === 0) {
        res.status(400).json({ error: 'فهرست روزهای سیستم قبلی الزامی است.' });
        return;
      }
      const pairs = await Promise.all(
        body.days.map(async (legacy) => {
          const z = await getDailyCashboxZReportSql(legacy.dateKey);
          return {
            legacy,
            mina: {
              dateKey: legacy.dateKey,
              financialPaidRial: z.financialPaidRial,
              financialRefundRial: z.financialRefundRial,
              financialExpenseRial: z.financialExpenseRial,
              cashboxNetCollectedRial: z.cashboxNetCollectedRial,
            },
          };
        })
      );
      const summary = compareParallelRunDays(pairs);
      res.json({ ok: true, summary });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Parallel run comparison error' });
    }
  });

  // Phase 10: Data Migration (State Hash, Dry-Run, Idempotent Apply + Backup SHA-256, Verified Rollback)
  app.get('/api/sql/migration/state-hash', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'backup_manage')) {
      res.status(403).json({ error: 'مشاهده وضعیت انتقال داده فقط برای مدیر یا پشتیبان مجاز است.' });
      return;
    }
    try {
      const state = await getCanonicalDbStateHashSql();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...state });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'State hash error' });
    }
  });

  app.post('/api/sql/migration/dry-run', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'backup_manage')) {
      res.status(403).json({ error: 'اجرای آزمایشی انتقال داده فقط برای مدیر یا پشتیبان مجاز است.' });
      return;
    }
    try {
      const source = req.body as MigrationSourceDataset;
      if (!source?.batchId || !Array.isArray(source.patients)) {
        res.status(400).json({ error: 'ساختار دسته انتقال داده نامعتبر است.' });
        return;
      }
      const result = await runMigrationDryRunOrApplySql({
        source,
        dryRun: true,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Migration dry-run error' });
    }
  });

  app.post('/api/sql/migration/apply', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'backup_manage')) {
      res.status(403).json({ error: 'اجرای انتقال داده فقط برای مدیر یا پشتیبان مجاز است.' });
      return;
    }
    const idemScope = await resolveIdempotentReplay(req, res, 'migration-apply');
    if (idemScope === 'REPLAYED') return;
    try {
      const source = req.body as MigrationSourceDataset;
      if (!source?.batchId || !Array.isArray(source.patients)) {
        res.status(400).json({ error: 'ساختار دسته انتقال داده نامعتبر است.' });
        return;
      }
      const result = await runMigrationDryRunOrApplySql({
        source,
        dryRun: false,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      const responseBody = { ok: true, ...result };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'migration', 200, responseBody);
      res.json(responseBody);
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Migration apply error' });
    }
  });

  app.post('/api/sql/migration/rollback', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'backup_manage')) {
      res.status(403).json({ error: 'بازگشت انتقال داده فقط برای مدیر یا پشتیبان مجاز است.' });
      return;
    }
    try {
      const body = (req.body || {}) as { backupId?: string; expectedBackupSha256?: string };
      if (!body.backupId || !body.expectedBackupSha256) {
        res.status(400).json({ error: 'شناسه پشتیبان و هش SHA-256 برای بازگشت الزامی است.' });
        return;
      }
      const result = await rollbackMigrationBackupSql({
        backupId: String(body.backupId),
        expectedBackupSha256: String(body.expectedBackupSha256),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Migration rollback error';
      if (msg.startsWith('BACKUP_SHA256_MISMATCH')) {
        res.status(409).json({ ok: false, code: 'BACKUP_SHA256_MISMATCH', error: msg });
        return;
      }
      if (msg === 'NOT_FOUND_BACKUP') {
        res.status(404).json({ ok: false, error: 'نسخه پشتیبان انتقال یافت نشد.' });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // Phase 10: Persian RTL CSV/Excel and Printable HTML-for-PDF Report Export
  app.get('/api/sql/exports/financial-report', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_view') && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'خروجی گزارش مالی در سطح دسترسی شما فعال نیست.' });
      return;
    }
    try {
      const format = req.query.format === 'html' ? 'html' : 'csv';
      const dateKey = typeof req.query.dateKey === 'string' ? req.query.dateKey.trim() : undefined;
      if (dateKey && (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !isValidJalaliDateKeyPure(dateKey))) {
        res.status(400).json({ error: 'فرمت تاریخ شمسی گزارش مالی باید YYYY-MM-DD معتبر باشد.' });
        return;
      }
      const [recon, items] = await Promise.all([
        getFullReconciliationSql(dateKey),
        listFinancialsPageSql({ limit: 200 }),
      ]);
      const headers = ['شناسه سند', 'نام بیمار', 'نوع سند', 'عنوان', 'مبلغ (ریال)', 'تاریخ سررسید', 'وضعیت'];
      const rows = items.financials.map((f) => [
        f.id,
        f.patientName || '—',
        f.kind,
        f.title || '—',
        formatPersianNumber(Math.round(f.amount || 0)),
        f.dueDateKey || '—',
        f.status,
      ]);
      if (format === 'html') {
        const html = buildPersianRtlPrintHtml({
          title: 'گزارش جامع مالی و تراز صندوق کلینیک مینادنتال',
          subtitle: 'خروجی رسمی راست‌به‌چپ با ارقام فارسی',
          generatedDateKey: dateKey || getIranNowParts().jalaliKey,
          headers,
          rows,
          summaryPairs: [
            { label: 'جمع دریافتی نقد و کارتخوان', value: `${formatPersianNumber(Number(recon.zReport.financialPaidRial))} ریال` },
            { label: 'خالص صندوق کلینیک', value: `${formatPersianNumber(Number(recon.zReport.cashboxNetCollectedRial))} ریال` },
            { label: 'مانده بدهی بیماران', value: `${formatPersianNumber(Number(recon.zReport.patientReceivableRial))} ریال` },
          ],
        });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(html);
        return;
      }
      const csv = buildPersianRtlCsv(headers, rows, { convertDigitsToPersian: true });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="minadental-financial-rtl.csv"');
      res.send(csv);
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Export error' });
    }
  });

  // Phase 11: Compliance Governance, Control Matrix, SMS Policy, Read Audit & DSAR SLA
  const loadDefaultControlMatrix = (): ControlMatrixDocument => {
    const matrixPath = path.resolve(process.cwd(), 'docs/compliance/control-matrix.json');
    const raw = fs.readFileSync(matrixPath, 'utf8');
    return JSON.parse(raw) as ControlMatrixDocument;
  };

  app.get('/api/sql/compliance/summary', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'settings_manage')) {
      res.status(403).json({ ok: false, error: 'دسترسی به پنل انطباق مقرراتی فقط برای مدیر مجاز است.' });
      return;
    }
    try {
      const matrix = loadDefaultControlMatrix();
      const matrixVerification = verifyControlMatrix(matrix, (relPath) =>
        fs.existsSync(path.resolve(process.cwd(), relPath))
      );
      const [optOuts, dsarList, readAudits] = await Promise.all([
        listSmsOptOutsSql(),
        listDsarRequestsSql(),
        listPatientReadAuditsSql(),
      ]);
      res.json({
        ok: true,
        controlMatrix: matrixVerification,
        integrations: REGULATORY_INTEGRATION_STATUS,
        smsOptOutCount: optOuts.filter((o) => o.status === 'opted_out').length,
        dsarTotalCount: dsarList.length,
        dsarFulfilledCount: dsarList.filter((d) => d.status === 'fulfilled').length,
        readAuditCount: readAudits.length,
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Compliance summary error' });
    }
  });

  app.post('/api/sql/compliance/control-matrix/verify', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'تأیید ماتریس کنترل فقط برای مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const customMatrix = (req.body as { matrix?: ControlMatrixDocument } | undefined)?.matrix;
      const matrix = customMatrix || loadDefaultControlMatrix();
      const verification = verifyControlMatrix(matrix, (relPath) =>
        fs.existsSync(path.resolve(process.cwd(), relPath))
      );
      res.status(verification.passed ? 200 : 422).json({
        ok: verification.passed,
        verification,
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Control matrix error' });
    }
  });

  app.post('/api/sql/compliance/sms-policy-check', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const body = (req.body || {}) as {
        phone?: string;
        message?: string;
        isEmergencyOtp?: boolean;
        enforceQuietHours?: boolean;
        quietStartHour?: number;
        quietEndHour?: number;
        tehranNowIso?: string;
      };
      const cleanPhone = String(body.phone || '').replace(/\D/g, '');
      const optedOut = cleanPhone ? await isPhoneSmsOptedOutSql(cleanPhone) : false;
      const refDate =
        process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1' && body.tehranNowIso
          ? new Date(body.tehranNowIso)
          : new Date();
      const quietStart = typeof body.quietStartHour === 'number' ? body.quietStartHour : 22;
      const quietEnd = typeof body.quietEndHour === 'number' ? body.quietEndHour : 8;
      const quietActive =
        !body.isEmergencyOtp &&
        Boolean(body.enforceQuietHours ?? true) &&
        isIranQuietHour(refDate, quietStart, quietEnd);
      const formatted = body.isEmergencyOtp
        ? { compliantMessage: String(body.message || '').trim(), footerApplied: false }
        : ensureSmsOptOutFooter(String(body.message || ''));

      const allowed = !optedOut && !quietActive && Boolean(formatted.compliantMessage);
      const blockReason = optedOut
        ? 'SMS_OPTED_OUT'
        : quietActive
          ? 'SMS_QUIET_HOURS_ACTIVE'
          : null;
      res.status(allowed ? 200 : optedOut ? 403 : 409).json({
        ok: allowed,
        allowed,
        optedOut,
        quietHoursActive: quietActive,
        blockReason,
        compliantMessage: formatted.compliantMessage,
        footerApplied: formatted.footerApplied,
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'SMS policy check error' });
    }
  });

  app.get('/api/sql/compliance/sms-opt-outs', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'settings_manage') && !hasStaffPermission(ctx, 'patients_write')) {
      res.status(403).json({ ok: false, error: 'دسترسی به لیست لغو پیامک ندارید.' });
      return;
    }
    try {
      const items = await listSmsOptOutsSql();
      res.json({ ok: true, items });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Opt-out list error' });
    }
  });

  app.get('/api/sql/compliance/read-audits', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'settings_manage')) {
      res.status(403).json({ ok: false, error: 'گزارش Read Audit پرونده فقط برای مدیر قابل مشاهده است.' });
      return;
    }
    try {
      const patientId = typeof req.query.patientId === 'string' ? req.query.patientId.trim() : undefined;
      const items = await listPatientReadAuditsSql(patientId || undefined);
      res.json({ ok: true, items });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Read audit query error' });
    }
  });

  app.get('/api/sql/compliance/dsar', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'patients_write')) {
      res.status(403).json({ ok: false, error: 'دسترسی به درخواست‌های حقوقی بیمار (DSAR) ندارید.' });
      return;
    }
    try {
      const items = await listDsarRequestsSql();
      res.json({ ok: true, items });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'DSAR list error' });
    }
  });

  app.post('/api/sql/compliance/dsar', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'patients_write')) {
      res.status(403).json({ ok: false, error: 'ثبت درخواست حق دسترسی/حذف بیمار در سطح دسترسی شما نیست.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        patientId?: string;
        requestType?: 'access' | 'erasure';
        slaHours?: number;
        notes?: string;
        requestedAtMs?: number;
      };
      if (!body.patientId || (body.requestType !== 'access' && body.requestType !== 'erasure')) {
        res.status(400).json({ ok: false, error: 'شناسه بیمار و نوع درخواست (access یا erasure) الزامی است.' });
        return;
      }
      const created = await createDsarRequestSql({
        patientId: String(body.patientId),
        requestType: body.requestType,
        slaHours: body.slaHours,
        notes: body.notes,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        requestedAtMs:
          process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1' && typeof body.requestedAtMs === 'number'
            ? body.requestedAtMs
            : undefined,
      });
      res.status(201).json({ ok: true, dsar: created });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'DSAR create error';
      if (msg === 'NOT_FOUND_PATIENT') {
        res.status(404).json({ ok: false, error: 'پرونده بیمار یافت نشد.' });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/sql/compliance/dsar/:id/fulfill', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'تکمیل درخواست حق دسترسی/حذف فقط با تأیید مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const body = (req.body || {}) as { nowMs?: number };
      const out = await fulfillDsarRequestSql({
        dsarId: String(req.params.id || ''),
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        nowMs:
          process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1' && typeof body.nowMs === 'number'
            ? body.nowMs
            : undefined,
      });
      res.json({ ok: true, ...out });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'DSAR fulfill error';
      if (msg === 'NOT_FOUND_DSAR' || msg === 'NOT_FOUND_PATIENT') {
        res.status(404).json({ ok: false, error: 'درخواست DSAR یا پرونده بیمار یافت نشد.' });
        return;
      }
      if (msg.startsWith('DSAR_SLA_EXCEEDED')) {
        res.status(409).json({ ok: false, code: 'DSAR_SLA_EXCEEDED', error: msg });
        return;
      }
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // External Sandbox Contract Gateway (T-API-005: SMS, Payment Gateway, Insurance, Moadian)
  app.post('/api/contracts/sandbox/:provider', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'اجرای قرارداد سرویس‌های بیرونی فقط در اختیار مدیر کلینیک است.' });
      return;
    }
    const provider = String(req.params.provider || '').trim() as SandboxProviderKind;
    if (!['sms', 'gateway', 'insurance', 'moadian'].includes(provider)) {
      res.status(400).json({ ok: false, error: 'نام سرویس‌دهنده بیرونی نامعتبر است.' });
      return;
    }
    const body = (req.body || {}) as {
      endpointUrl?: string;
      payload?: Record<string, unknown>;
      timeoutMs?: number;
      maxRetries?: number;
      retryDelayMs?: number;
    };
    const endpointUrl = String(body.endpointUrl || '').trim();
    if (!endpointUrl || !body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) {
      res.status(400).json({ ok: false, error: 'آدرس سرویس‌دهنده و بدنه قرارداد الزامی هستند.' });
      return;
    }
    const result = await invokeExternalProviderContract({
      provider,
      endpointUrl,
      payload: body.payload,
      idempotencyKey: normalizeIdempotencyKey(readIdempotencyHeader(req)) || undefined,
      timeoutMs: body.timeoutMs,
      maxRetries: body.maxRetries,
      retryDelayMs: body.retryDelayMs,
      allowLoopbackSandbox: process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1',
    });
    const httpStatus = result.ok
      ? 200
      : result.errorCode === 'SSRF_BLOCKED_ORIGIN'
        ? 400
        : result.errorCode === 'CONTRACT_SCHEMA_VIOLATION'
          ? 502
          : result.errorCode === 'PROVIDER_TIMEOUT_EXHAUSTED'
            ? 504
            : result.statusCode && result.statusCode >= 400 && result.statusCode < 500
              ? result.statusCode
              : 502;
    res.status(httpStatus).json(result);
  });

  app.post('/api/sql/extended-ops', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    const idemScope = await resolveIdempotentReplay(req, res, 'extended-ops');
    if (idemScope === 'REPLAYED') return;
    try {
      const body = (req.body || {}) as {
        staffAttendance?: StaffAttendanceLog[];
        stocktakes?: InventoryStocktakeSession[];
        campaigns?: ClinicCampaignRecord[];
        intradayBlocks?: DoctorIntradayBlock[];
        publicBooking?: ClinicBookingSettings;
        radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
      };
      const rev = await updateClinicExtendedOpsSql({
        staffAttendance: body.staffAttendance,
        stocktakes: body.stocktakes,
        campaigns: body.campaigns,
        intradayBlocks: body.intradayBlocks,
        publicBooking: body.publicBooking,
        radiographyChecks: body.radiographyChecks,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, rev.serverTime, req.user.email.toLowerCase());
      const responseBody = { ok: true, ...rev };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'extendedOps', 200, responseBody);
      res.json(responseBody);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Extended ops error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'دسترسی کافی برای ثبت این عملیات وجود ندارد.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/sql/diagnostics/benchmark', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'اجرای تست استرس پایگاه داده فقط توسط مدیر کلینیک مجاز است.' });
      return;
    }
    try {
      const batchSize = Number((req.body as { batchSize?: number } | undefined)?.batchSize || 1000);
      const { jalaliKey } = getIranNowParts();
      const report = await runPostgresStressBenchmarkSql({
        batchSize,
        todayJalaliKey: jalaliKey,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(report);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Benchmark failed' });
    }
  });

  // Public Online Patient Self-Booking Endpoints (isolated, rate-limited, conflict-checked)
  const publicBookingAttempts = new Map<string, { count: number; resetAt: number }>();

  app.get('/api/booking/public/info', async (_req, res) => {
    try {
      const info = await getPublicBookingPortalDataSql();
      res.setHeader('Cache-Control', 'no-store');
      res.json(info);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Booking info error' });
    }
  });

  app.get('/api/booking/public/slots', async (req, res) => {
    try {
      const dateKey = typeof req.query.dateKey === 'string' ? req.query.dateKey : '';
      const doctorName = typeof req.query.doctorName === 'string' ? req.query.doctorName : '';
      if (!dateKey || !doctorName) {
        res.status(400).json({ error: 'تاریخ و پزشک انتخاب نشده است.' });
        return;
      }
      const data = await getPublicAvailableSlotsSql({ dateKey, doctorName });
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Slots error' });
    }
  });

  app.post('/api/booking/public/book', async (req, res) => {
    const rawIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const rateKey = `booking:${rawIp}`;
    try {
      const rl = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 10,
        windowMs: 15 * 60 * 1000,
      });
      if (!rl.allowed) {
        res.status(429).json({ error: 'تعداد درخواست‌های رزرو بیش از حد مجاز است. دقایقی دیگر تلاش کنید.' });
        return;
      }
    } catch {
      const now = Date.now();
      const bucket = publicBookingAttempts.get(rawIp);
      if (bucket && now < bucket.resetAt && bucket.count >= 10) {
        res.status(429).json({ error: 'تعداد درخواست‌های رزرو بیش از حد مجاز است. دقایقی دیگر تلاش کنید.' });
        return;
      }
      if (!bucket || now >= bucket.resetAt) {
        setBoundedRateBucket(publicBookingAttempts, rawIp, {
          count: 1,
          resetAt: now + 15 * 60 * 1000,
        });
      } else {
        bucket.count += 1;
      }
    }

    try {
      const parsed = validatePublicBookingPayload(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const out = await createPublicBookingSql(parsed.data);
      broadcastClinicRevision(out.revision, out.serverTime, 'public_online_booking');
      res.json(out);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Booking error';
      if (msg === 'BOOKING_INVALID_NAME') {
        res.status(400).json({ error: 'لطفاً نام و نام خانوادگی کامل را وارد کنید.' });
        return;
      }
      if (msg === 'BOOKING_INVALID_PHONE') {
        res.status(400).json({ error: 'شماره موبایل معتبر ۱۱ رقمی (با ۰۹) وارد کنید.' });
        return;
      }
      if (msg === 'BOOKING_INVALID_DATETIME') {
        res.status(400).json({ error: 'تاریخ و ساعت انتخابی نامعتبر است.' });
        return;
      }
      if (msg === 'BOOKING_PATIENT_SAME_DAY') {
        res.status(409).json({
          code: 'BOOKING_PATIENT_SAME_DAY',
          error: 'شما در این تاریخ قبلاً یک نوبت فعال دارید و امکان ثبت دو نوبت در یک روز وجود ندارد.',
        });
        return;
      }
      if (msg === 'BOOKING_SLOT_TAKEN') {
        res.status(409).json({ error: 'این ساعت لحظاتی پیش رزرو یا مسدود شده است؛ ساعت دیگری را انتخاب کنید.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // Public Lab Courier QR Tracking & Handover Endpoints
  const courierAttempts = new Map<string, { count: number; resetAt: number }>();

  app.get('/api/lab/public/:trackingCode', async (req, res) => {
    const rawIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const rateKey = `courier-view:${rawIp}`;
    try {
      const rl = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 30,
        windowMs: 15 * 60 * 1000,
      });
      if (!rl.allowed) {
        res.status(429).json({ error: 'تعداد استعلام کد رهگیری بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.' });
        return;
      }
    } catch {
      const now = Date.now();
      const bucket = courierAttempts.get(rateKey);
      if (bucket && now < bucket.resetAt && bucket.count >= 30) {
        res.status(429).json({ error: 'تعداد استعلام کد رهگیری بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.' });
        return;
      }
      setBoundedRateBucket(courierAttempts, rateKey, {
        count: !bucket || now >= bucket.resetAt ? 1 : bucket.count + 1,
        resetAt: !bucket || now >= bucket.resetAt ? now + 15 * 60 * 1000 : bucket.resetAt,
      });
    }
    try {
      const code = String(req.params.trackingCode || '').trim();
      const order = await getPublicLabCourierViewSql(code);
      if (!order) {
        res.status(404).json({ error: 'کد رهگیری سفارش لابراتوار یافت نشد.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ order });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Courier view error' });
    }
  });

  app.post('/api/lab/public/:trackingCode/handover', async (req, res) => {
    const rawIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const rateKey = `courier:${req.params.trackingCode}:${rawIp}`;
    try {
      const rl = await consumeRateLimitSql({
        scopeKey: rateKey,
        maxHits: 12,
        windowMs: 15 * 60 * 1000,
      });
      if (!rl.allowed) {
        res.status(429).json({ error: 'تعداد تلاش بیش از حد مجاز است.' });
        return;
      }
    } catch {
      const now = Date.now();
      const bucket = courierAttempts.get(rateKey);
      if (bucket && now < bucket.resetAt && bucket.count >= 12) {
        res.status(429).json({ error: 'تعداد تلاش بیش از حد مجاز است.' });
        return;
      }
      if (!bucket || now >= bucket.resetAt) {
        setBoundedRateBucket(courierAttempts, rateKey, {
          count: 1,
          resetAt: now + 15 * 60 * 1000,
        });
      } else {
        bucket.count += 1;
      }
    }

    try {
      const body = (req.body || {}) as {
        pin?: string;
        action?: 'dispatch_to_lab' | 'receive_at_clinic';
        courierName?: string;
        note?: string;
      };
      const { jalaliKey, iranTimeLabel } = getIranNowParts();
      const out = await handoverLabCourierByTrackingCodeSql({
        trackingCode: String(req.params.trackingCode || ''),
        pin: body.pin,
        action: body.action === 'dispatch_to_lab' ? 'dispatch_to_lab' : 'receive_at_clinic',
        courierName: body.courierName,
        note: body.note,
        dateKey: jalaliKey,
        time: iranTimeLabel,
      });
      broadcastClinicRevision(out.revision, out.serverTime, 'lab_qr_courier');
      res.json(out);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Handover error';
      if (msg === 'LAB_NOT_FOUND') {
        res.status(404).json({ error: 'سفارش لابراتوار یافت نشد.' });
        return;
      }
      if (msg === 'LAB_INVALID_PIN') {
        res.status(403).json({ error: 'پین کد تأیید تحویل پیک اشتباه است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // PC-POS Card Terminal Bridge (SSRF-safe LAN/local POS gateway proxy)
  app.post('/api/pos/charge', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx) && !hasStaffPermission(ctx, 'finance_manage')) {
      res.status(403).json({ error: 'شما مجوز ارسال تراکنش به کارت‌خوان را ندارید.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        amountToman?: number;
        terminalId?: string;
        patientName?: string;
        referenceId?: string;
      };
      const amountToman = Math.round(Number(body.amountToman || 0));
      if (!Number.isFinite(amountToman) || amountToman <= 0) {
        res.status(400).json({ ok: false, error: 'مبلغ تراکنش کارت‌خوان نامعتبر است.' });
        return;
      }
      const amountRial = amountToman * 10;
      const terminalId = String(body.terminalId || '').trim().slice(0, 32);
      const referenceId = String(body.referenceId || `POS-${Date.now().toString().slice(-6)}`).slice(0, 40);

      // Only connect to a server-side configured POS_BRIDGE_URL (never trust client-supplied hosts/URLs)
      let targetUrl = '';
      const configuredPosUrl = String(process.env.POS_BRIDGE_URL || '').trim();
      if (configuredPosUrl) {
        try {
          const parsedPos = new URL(configuredPosUrl);
          const hostLower = parsedPos.hostname.toLowerCase();
          const isMetadataHost = hostLower === '169.254.169.254' || hostLower === '0.0.0.0';
          if ((parsedPos.protocol === 'http:' || parsedPos.protocol === 'https:') && !isMetadataHost) {
            targetUrl = parsedPos.toString();
          }
        } catch {
          targetUrl = '';
        }
      }

      if (!targetUrl) {
        res.json({
          ok: true,
          connected: false,
          requiresManualConfirmation: true,
          mode: 'manual_or_local_agent',
          terminalId,
          amountToman,
          amountRial,
          referenceId,
          message: 'سرویس PC-POS متصل نیست؛ مبلغ روی فرم برای ثبت دستی آماده شده است.',
        });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const posRes = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          redirect: 'error',
          body: JSON.stringify({
            amountRial,
            amountToman,
            terminalId,
            referenceId,
            patientName: body.patientName || '',
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        const posJson = (await posRes.json().catch(() => ({}))) as Record<string, unknown>;
        res.status(posRes.ok ? 200 : 502).json({
          ok: posRes.ok,
          mode: 'bridge_connected',
          terminalId,
          amountToman,
          amountRial,
          referenceId: String(posJson.rrn || posJson.traceNo || referenceId),
          bridgeResponse: posJson,
        });
      } catch (fetchErr) {
        clearTimeout(timer);
        res.status(502).json({
          ok: false,
          mode: 'bridge_unreachable',
          amountToman,
          amountRial,
          referenceId,
          error:
            fetchErr instanceof Error && fetchErr.name === 'AbortError'
              ? 'پاسخ از دستگاه کارت‌خوان دریافت نشد (Timeout).'
              : 'دستگاه PC-POS در شبکه کلینیک در دسترس نیست.',
        });
      }
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'POS error' });
    }
  });

  app.post('/api/sql/backups', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.email) return;
    if (!hasStaffPermission(ctx, 'backup_manage')) {
      res.status(403).json({ error: 'شما مجوز ثبت نسخه پشتیبان را ندارید.' });
      return;
    }
    const idemScope = await resolveIdempotentReplay(req, res, 'backup');
    if (idemScope === 'REPLAYED') return;
    try {
      const backup = req.body as ClinicBackup;
      if (!backup?.id || !backup?.payloadJson) {
        res.status(400).json({ error: 'اطلاعات پشتیبان ناقص است.' });
        return;
      }
      const rev = await saveBackupSql({
        backup,
        actorUid: req.user.uid,
        actorEmail: req.user.email.toLowerCase(),
        ctx,
      });
      broadcastClinicRevision(rev.revision, new Date().toISOString(), req.user.email.toLowerCase(), {
        skipAutoBackup: true,
      });
      const responseBody = { ok: true, ...rev };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'backup', 200, responseBody);
      res.json(responseBody);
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
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'فقط مدیر مجاز به بازیابی نسخه پشتیبان است.' });
      return;
    }
    const idemScope = await resolveIdempotentReplay(req, res, 'restore');
    if (idemScope === 'REPLAYED') return;
    try {
      const { payload, preRestoreBackup } = req.body as {
        payload?: ClinicSnapshotPayload;
        preRestoreBackup?: ClinicBackup;
      };
      if (!payload || !hasRestoreCollections(payload) || !preRestoreBackup?.id || !preRestoreBackup.payloadJson) {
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
      broadcastClinicRevision(rev.revision, new Date().toISOString(), req.user.email.toLowerCase(), {
        skipAutoBackup: true,
      });
      const responseBody = { ok: true, ...rev };
      await saveIdempotentOutcome(idemScope, req.user.uid, 'restore', 200, responseBody);
      res.json(responseBody);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Restore error';
      if (msg.startsWith('FORBIDDEN_')) {
        res.status(403).json({ error: 'فقط مدیر مجاز به بازیابی نسخه پشتیبان است.' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  registerPlatformRoutes(app, __dirname);

  app.post('/api/github/sync-push', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ error: 'فقط مدیر کلینیک مجاز به انتشار مستقیم کد روی گیت‌هاب است.' });
      return;
    }

    const { token, owner = 'galaxy1364', repo = 'Minadental.studio' } = (req.body || {}) as {
      token?: string;
      owner?: string;
      repo?: string;
    };
    if (!token || typeof token !== 'string') {
      res.status(400).json({ error: 'توکن دسترسی شخصی گیت‌هاب (GitHub Personal Access Token) الزامی است.' });
      return;
    }
    const cleanToken = token.trim();
    if (!cleanToken || cleanToken.length > 256 || /[\s\r\n\0]/.test(cleanToken)) {
      res.status(400).json({ error: 'فرمت توکن گیت‌هاب معتبر نیست.' });
      return;
    }
    const cleanOwner = typeof owner === 'string' && owner.trim() ? owner.trim() : 'galaxy1364';
    const cleanRepo = typeof repo === 'string' && repo.trim() ? repo.trim() : 'Minadental.studio';
    const ghSlugRegex = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,98}[a-zA-Z0-9]?$/;
    if (
      !ghSlugRegex.test(cleanOwner) ||
      !ghSlugRegex.test(cleanRepo) ||
      cleanOwner.includes('..') ||
      cleanRepo.includes('..')
    ) {
      res.status(400).json({ error: 'نام کاربری یا نام مخزن گیت‌هاب معتبر نیست.' });
      return;
    }

    const remoteUrl = `https://github.com/${cleanOwner}/${cleanRepo}.git`;
    const basicAuth = Buffer.from(`x-access-token:${cleanToken}`, 'utf-8').toString('base64');
    // Pass Git auth header via environment variables so the token never appears in process argv
    const gitAuthEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.extraheader',
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basicAuth}`,
    };
    let srcTmpDir: string | null = null;
    let ghPagesTmpDir: string | null = null;

    try {
      // 1. Check live GitHub Pages build code so the pushed build is always strictly higher
      let minBuildCode = 10680;
      try {
        const liveRes = await fetch(
          `https://${cleanOwner}.github.io/${cleanRepo}/version.json?t=${Date.now()}`,
          { signal: AbortSignal.timeout(4000) }
        );
        if (liveRes.ok) {
          const liveJson = (await liveRes.json()) as { versionCode?: unknown };
          const liveCode = Number(liveJson.versionCode);
          if (Number.isFinite(liveCode) && liveCode >= minBuildCode) {
            minBuildCode = liveCode + 1;
          }
        }
      } catch {
        // fallback to monotonic floor 10680
      }

      // 2. Ensure fresh build & release zip bundles using async execution
      const buildEnv: NodeJS.ProcessEnv = {
        ...process.env,
        MIN_BUILD_CODE: String(minBuildCode),
        BUILD_TIME: '',
      };
      await execFileAsync('npm', ['run', 'build'], { cwd: __dirname, env: buildEnv });
      await execFileAsync('npm', ['run', 'package:release'], { cwd: __dirname, env: buildEnv });

      let builtVersionCode = minBuildCode;
      try {
        const builtVersionRaw = await fs.promises.readFile(
          path.resolve(__dirname, 'public/version.json'),
          'utf-8'
        );
        const parsedBuilt = JSON.parse(builtVersionRaw) as { versionCode?: unknown };
        if (typeof parsedBuilt.versionCode === 'number') {
          builtVersionCode = parsedBuilt.versionCode;
        }
      } catch {
        // keep fallback
      }

      // 3. Stage clean project files into a temporary git repo so push works even inside gitless AI Studio containers
      srcTmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'minadental-src-'));
      const ignoredTopDirs = new Set([
        '.git',
        'node_modules',
        'dist',
        'release-bundle',
        '.aistudio',
        '.minadental-runtime',
        'evidence',
        'MUTATION_EVIDENCE',
        'playwright-report',
        'test-results',
        'dev-dist',
        'android-keystore',
        'ios-signing',
        'coverage',
        'build',
      ]);
      await fs.promises.cp(__dirname, srcTmpDir, {
        recursive: true,
        filter: (srcPath) => {
          const rel = path.relative(__dirname, srcPath).split(path.sep).join('/');
          if (!rel) return true;
          const top = rel.split('/')[0];
          if (ignoredTopDirs.has(top)) return false;
          if (rel === 'public/assets/aistudio' || rel.startsWith('public/assets/aistudio/')) return false;
          const base = path.basename(rel);
          if (base.startsWith('.env') && base !== '.env.example') return false;
          if (/\.(?:log|keystore|jks|p12|tar\.gz|trace\.zip|har|mp4)$/i.test(base)) return false;
          if (base === 'coverage-final.json' || base === 'coverage-summary.json' || base === 'lcov.info') {
            return false;
          }
          return true;
        },
      });
      await execFileAsync('git', ['init', '-b', 'main'], { cwd: srcTmpDir });
      await execFileAsync('git', ['config', 'user.name', 'MinaDental Bot'], { cwd: srcTmpDir });
      await execFileAsync('git', ['config', 'user.email', 'bot@minadental.ir'], { cwd: srcTmpDir });
      await execFileAsync('git', ['add', '-A'], { cwd: srcTmpDir });
      await execFileAsync(
        'git',
        ['commit', '-m', `chore: sync MinaDental build ${builtVersionCode}`],
        { cwd: srcTmpDir }
      );
      await execFileAsync('git', ['push', '--force', remoteUrl, 'main:main'], {
        cwd: srcTmpDir,
        env: gitAuthEnv,
      });
      await execFileAsync('git', ['push', '--force', remoteUrl, 'main:master'], {
        cwd: srcTmpDir,
        env: gitAuthEnv,
      });

      // 4. Publish compiled dist/ directly to gh-pages branch with SPA 404 fallback & .nojekyll
      const distDir = path.resolve(__dirname, 'dist');
      if (fs.existsSync(distDir)) {
        ghPagesTmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gh-pages-'));
        await fs.promises.cp(distDir, ghPagesTmpDir, { recursive: true });
        const idxPath = path.join(ghPagesTmpDir, 'index.html');
        if (fs.existsSync(idxPath)) {
          await fs.promises.copyFile(idxPath, path.join(ghPagesTmpDir, '404.html'));
        }
        await fs.promises.writeFile(path.join(ghPagesTmpDir, '.nojekyll'), '');
        await execFileAsync('git', ['init', '-b', 'gh-pages'], { cwd: ghPagesTmpDir });
        await execFileAsync('git', ['config', 'user.name', 'MinaDental Bot'], { cwd: ghPagesTmpDir });
        await execFileAsync('git', ['config', 'user.email', 'bot@minadental.ir'], {
          cwd: ghPagesTmpDir,
        });
        await execFileAsync('git', ['add', '-A'], { cwd: ghPagesTmpDir });
        await execFileAsync(
          'git',
          ['commit', '-m', `deploy: MinaDental Live PWA build ${builtVersionCode}`],
          { cwd: ghPagesTmpDir }
        );
        await execFileAsync('git', ['push', '--force', remoteUrl, 'gh-pages:gh-pages'], {
          cwd: ghPagesTmpDir,
          env: gitAuthEnv,
        });
      }

      res.json({
        ok: true,
        versionCode: builtVersionCode,
        message: `کدهای بیلد ${builtVersionCode} با موفقیت به شاخه‌های main و gh-pages گیت‌هاب ارسال شدند!`,
      });
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const safeMsg = rawMsg
        .split(cleanToken)
        .join('[REDACTED]')
        .split(basicAuth)
        .join('[REDACTED]');
      res.status(500).json({ error: `خطا در ارسال به گیت‌هاب: ${safeMsg}` });
    } finally {
      if (srcTmpDir) {
        await fs.promises.rm(srcTmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
      if (ghPagesTmpDir) {
        await fs.promises.rm(ghPagesTmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  });

  // Server-side Iranian SMS Gateway Bridge (Kavenegar / Melipayamak / FarazSMS / Webhook)
  app.get('/api/sms/status', (_req, res) => {
    const provider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
    const configured = Boolean(provider && process.env.SMS_API_KEY);
    res.json({
      configured,
      provider: configured ? provider : 'device_sms',
    });
  });

  app.post('/api/sms/send', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const { receptor, message, isEmergencyOtp, enforceQuietHours, tehranNowIso } = req.body as {
        receptor?: string;
        message?: string;
        isEmergencyOtp?: boolean;
        enforceQuietHours?: boolean;
        tehranNowIso?: string;
      };
      const cleanPhone = String(receptor || '').replace(/\D/g, '');
      const rawMsg = String(message || '').trim();
      if (!/^09\d{9}$/.test(cleanPhone)) {
        res.status(400).json({ ok: false, error: 'شماره موبایل معتبر ۱۱ رقمی نیست.' });
        return;
      }
      if (!rawMsg) {
        res.status(400).json({ ok: false, error: 'متن پیامک خالی است.' });
        return;
      }

      if (await isPhoneSmsOptedOutSql(cleanPhone)) {
        res.status(403).json({
          ok: false,
          code: 'SMS_OPTED_OUT',
          error: 'بیمار با ارسال «لغو ۱۱» دریافت پیامک را غیرفعال کرده است.',
        });
        return;
      }

      const refDate =
        process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1' && tehranNowIso
          ? new Date(tehranNowIso)
          : new Date();
      if (!isEmergencyOtp && Boolean(enforceQuietHours) && isIranQuietHour(refDate, 22, 8)) {
        res.status(409).json({
          ok: false,
          code: 'SMS_QUIET_HOURS_ACTIVE',
          error: 'ارسال پیامک در ساعت سکوت (۲۲ تا ۸ به وقت تهران) مجاز نیست.',
        });
        return;
      }

      const { compliantMessage: cleanMsg } = isEmergencyOtp
        ? { compliantMessage: rawMsg }
        : ensureSmsOptOutFooter(rawMsg);

      const provider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
      const apiKey = (process.env.SMS_API_KEY || '').trim();
      const sender = (process.env.SMS_SENDER || '').trim();

      if (!provider || !apiKey) {
        res.status(503).json({
          ok: false,
          fallbackToDevice: true,
          compliantMessage: cleanMsg,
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

  // Two-Way Incoming SMS Webhook (تایید ۱ یا لغو ۲ نوبت بیمار از پنل پیامک)
  app.post('/api/sms/webhook/incoming', async (req, res) => {
    const configuredSecret = (process.env.SMS_WEBHOOK_SECRET || '').trim();
    if (!configuredSecret) {
      res.status(503).json({
        ok: false,
        error: 'کلید وب‌هوک دوطرفه پیامک (SMS_WEBHOOK_SECRET) در تنظیمات سرور ثبت نشده است.',
      });
      return;
    }
    const headerSecret = String(
      req.headers['x-webhook-secret'] ||
        (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
          ? req.headers.authorization.slice(7)
          : '')
    ).trim();

    const aDigest = crypto.createHash('sha256').update(headerSecret, 'utf8').digest();
    const bDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest();
    if (!headerSecret || !crypto.timingSafeEqual(aDigest, bDigest)) {
      res.status(401).json({ ok: false, error: 'Unauthorized webhook secret' });
      return;
    }

    try {
      const body = (req.body || {}) as {
        from?: string;
        sender?: string;
        phone?: string;
        message?: string;
        text?: string;
      };
      const fromPhone = String(body.from || body.sender || body.phone || '');
      const text = String(body.message || body.text || '');
      if (!fromPhone || !text) {
        res.status(400).json({ ok: false, error: 'فرستنده یا متن پیامک ارسال نشده است.' });
        return;
      }
      const { jalaliKey } = getIranNowParts();
      const out = await processIncomingSmsReplySql({
        fromPhone,
        text,
        todayJalaliKey: jalaliKey,
      });
      if ('revision' in out && out.revision) {
        broadcastClinicRevision(out.revision, out.serverTime, 'sms_incoming_webhook');
      }
      res.json(out);
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : 'Webhook error' });
    }
  });

  // Batch Campaign SMS Sender
  app.post('/api/sms/batch', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (
      !isClinicAdmin(ctx) &&
      !hasStaffPermission(ctx, 'appointments_write') &&
      !hasStaffPermission(ctx, 'patients_write') &&
      !hasStaffPermission(ctx, 'settings_manage')
    ) {
      res.status(403).json({ ok: false, error: 'مجوز ارسال پیامک گروهی ندارید.' });
      return;
    }
    const body = (req.body || {}) as {
      recipients?: Array<{ name?: string; phone: string; message: string }>;
      enforceQuietHours?: boolean;
      tehranNowIso?: string;
    };
    const items = Array.isArray(body.recipients) ? body.recipients.slice(0, 100) : [];
    if (items.length === 0) {
      res.status(400).json({ ok: false, error: 'لیست مخاطبین پیامک خالی است.' });
      return;
    }

    const refDate =
      process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX === '1' && body.tehranNowIso
        ? new Date(body.tehranNowIso)
        : new Date();
    if (Boolean(body.enforceQuietHours) && isIranQuietHour(refDate, 22, 8)) {
      res.status(409).json({
        ok: false,
        code: 'SMS_QUIET_HOURS_ACTIVE',
        error: 'ارسال پیامک گروهی در ساعت سکوت (۲۲ تا ۸ به وقت تهران) مجاز نیست.',
      });
      return;
    }

    const provider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
    const apiKey = (process.env.SMS_API_KEY || '').trim();
    const sender = (process.env.SMS_SENDER || '').trim();

    if (!provider || !apiKey) {
      res.status(503).json({
        ok: false,
        fallbackToLocalLog: true,
        error: 'پنل پیامک سرور (SMS_PROVIDER / SMS_API_KEY) تنظیم نشده است؛ پیامک‌ها فقط در تاریخچه مطب ذخیره می‌شوند.',
      });
      return;
    }

    let sentCount = 0;
    let failedCount = 0;
    let blockedOptOutCount = 0;
    for (const item of items) {
      const cleanPhone = String(item.phone || '').replace(/\D/g, '');
      const rawMsg = String(item.message || '').trim();
      if (!/^09\d{9}$/.test(cleanPhone) || !rawMsg) {
        failedCount += 1;
        continue;
      }
      if (await isPhoneSmsOptedOutSql(cleanPhone)) {
        blockedOptOutCount += 1;
        continue;
      }
      const { compliantMessage: cleanMsg } = ensureSmsOptOutFooter(rawMsg);
      try {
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
          if (r.ok) sentCount += 1;
          else failedCount += 1;
        } else if (provider === 'farazsms' || provider === 'ippanel') {
          const r = await fetch('https://api2.ippanel.com/api/v1/sms/send/webservice/single', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: apiKey },
            body: JSON.stringify({ recipient: [cleanPhone], sender: sender || '+983000505', message: cleanMsg }),
          });
          if (r.ok) sentCount += 1;
          else failedCount += 1;
        } else if (provider === 'melipayamak') {
          const r = await fetch(
            `https://console.melipayamak.com/api/send/simple/${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ from: sender, to: cleanPhone, text: cleanMsg }),
            }
          );
          if (r.ok) sentCount += 1;
          else failedCount += 1;
        } else if (provider === 'webhook' && process.env.SMS_WEBHOOK_URL) {
          const r = await fetch(process.env.SMS_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify({ receptor: cleanPhone, sender, message: cleanMsg }),
          });
          if (r.ok) sentCount += 1;
          else failedCount += 1;
        } else {
          failedCount += 1;
        }
      } catch {
        failedCount += 1;
      }
    }

    res.json({ ok: sentCount > 0, sentCount, failedCount, blockedOptOutCount, provider });
  });

  // Capacitor Native API Prep Endpoints (Push Token, Caller Hook & Native Plugin Manifest)
  const nativePushTokens = new Map<string, { uid: string; email: string; platform: string; token: string; updatedAtIso: string }>();

  app.get('/api/platform/capacitor-manifest', (_req, res) => {
    const capConfig = readJsonSafe(__dirname, 'capacitor.config.json');
    res.json({
      ok: true,
      capacitor: capConfig,
      endpoints: {
        pushTokenRegister: '/api/native/push-token',
        callerHook: '/api/native/caller-hook',
        publicBookingPortal: '/api/booking/public/info',
        twoWaySmsWebhook: '/api/sms/webhook/incoming',
        courierQrHandover: '/api/lab/public/:trackingCode',
        posBridge: '/api/pos/charge',
      },
      requiredNativePermissions: {
        android: ['READ_PHONE_STATE', 'READ_CALL_LOG', 'POST_NOTIFICATIONS', 'CAMERA', 'RECORD_AUDIO', 'USE_BIOMETRIC'],
        ios: ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'NSFaceIDUsageDescription', 'CallDirectoryExtension', 'aps-environment'],
      },
    });
  });

  app.post('/api/native/push-token', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid || !req.user?.email) return;
    const body = (req.body || {}) as { platform?: string; token?: string };
    const token = String(body.token || '').trim();
    const platform = body.platform === 'ios' || body.platform === 'android' ? body.platform : 'web';
    if (!token || token.length < 16 || token.length > 512) {
      res.status(400).json({ ok: false, error: 'توکن نوتیفیکیشن دستگاه معتبر نیست.' });
      return;
    }
    nativePushTokens.set(`${req.user.uid}:${platform}`, {
      uid: req.user.uid,
      email: req.user.email.toLowerCase(),
      platform,
      token,
      updatedAtIso: new Date().toISOString(),
    });
    res.json({ ok: true, platform, stored: true });
  });

  app.post('/api/native/caller-hook', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const body = (req.body || {}) as { phone?: string };
      const phone = String(body.phone || '').trim();
      const lookup = await lookupCallerByPhoneSql(phone);
      const admin = isClinicAdmin(ctx);
      const perms = new Set(ctx.staff.permissions || []);
      const canFinance = admin || perms.has('finance_view') || perms.has('finance_manage');
      res.json(canFinance ? lookup : { ...lookup, debtByPatientId: {} });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Caller hook error' });
    }
  });

  // ============================================================================
  // Always-On Background Web Push (VAPID) + Durable Disk Store + Autonomous 24/7
  // Iran-Time Jalali Scheduler (Survives Restarts & Works When App Is Closed)
  // ============================================================================
  const PUSH_RUNTIME_DIR = path.resolve(process.cwd(), '.minadental-runtime');
  const PUSH_STATE_FILE = path.join(PUSH_RUNTIME_DIR, 'push-state.json');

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

  interface PersistedPushStateFile {
    vapidKeys?: { publicKey: string; privateKey: string };
    devices: Array<{
      key: string;
      uid: string;
      email: string;
      subscription: webpush.PushSubscription;
      createdAtIso: string;
      lastSeenIso: string;
      sentTodayDate: string;
      sentIds: string[];
    }>;
    digest: {
      items: StoredPushDigestItem[];
      urgentCount: number;
      totalCount: number;
      quietHoursEnabled: boolean;
      quietStartHour: number;
      quietEndHour: number;
      updatedAtIso: string;
    };
    lastPushSchedulerRunIso: string;
  }

  function loadPersistedPushState(): PersistedPushStateFile | null {
    try {
      if (!fs.existsSync(PUSH_STATE_FILE)) return null;
      const raw = fs.readFileSync(PUSH_STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PersistedPushStateFile;
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  const persistedPushState = loadPersistedPushState();

  const envVapidPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envVapidPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const hasEnvVapid = Boolean(envVapidPublic && envVapidPrivate);
  const vapidKeys = hasEnvVapid
    ? { publicKey: envVapidPublic, privateKey: envVapidPrivate }
    : persistedPushState?.vapidKeys?.publicKey && persistedPushState?.vapidKeys?.privateKey
    ? persistedPushState.vapidKeys
    : webpush.generateVAPIDKeys();
  const vapidSubject = String(process.env.VAPID_SUBJECT || 'mailto:clinic@minadental.ir').trim();
  webpush.setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);

  const pushDevices = new Map<string, StoredPushDevice>();
  if (Array.isArray(persistedPushState?.devices)) {
    for (const dev of persistedPushState.devices) {
      if (dev?.key && dev?.uid && dev?.subscription?.endpoint) {
        pushDevices.set(dev.key, {
          key: dev.key,
          uid: dev.uid,
          email: dev.email || '',
          subscription: dev.subscription,
          createdAtIso: dev.createdAtIso || new Date().toISOString(),
          lastSeenIso: dev.lastSeenIso || new Date().toISOString(),
          sentTodayDate: dev.sentTodayDate || '',
          sentIds: new Set(Array.isArray(dev.sentIds) ? dev.sentIds : []),
        });
      }
    }
  }

  let latestClinicPushDigest: PersistedPushStateFile['digest'] = persistedPushState?.digest || {
    items: [],
    urgentCount: 0,
    totalCount: 0,
    quietHoursEnabled: false,
    quietStartHour: 22,
    quietEndHour: 8,
    updatedAtIso: '',
  };
  let lastPushSchedulerRunIso = persistedPushState?.lastPushSchedulerRunIso || '';
  let lastLiveScanSummary: {
    evaluatedCount: number;
    dueNowCount: number;
    deliveredCount: number;
    iranJalaliToday: string;
    iranTimeLabel: string;
    ranAtIso: string;
  } | null = null;
  let durableStoreActive = false;

  function persistPushStateAtomic(): void {
    try {
      if (!fs.existsSync(PUSH_RUNTIME_DIR)) {
        fs.mkdirSync(PUSH_RUNTIME_DIR, { recursive: true, mode: 0o700 });
      }
      const payload: PersistedPushStateFile = {
        vapidKeys: hasEnvVapid ? undefined : vapidKeys,
        devices: Array.from(pushDevices.values()).map((d) => ({
          key: d.key,
          uid: d.uid,
          email: d.email,
          subscription: d.subscription,
          createdAtIso: d.createdAtIso,
          lastSeenIso: d.lastSeenIso,
          sentTodayDate: d.sentTodayDate,
          sentIds: Array.from(d.sentIds).slice(-250),
        })),
        digest: latestClinicPushDigest,
        lastPushSchedulerRunIso,
      };
      const tmpFile = `${PUSH_STATE_FILE}.tmp.${process.pid}`;
      fs.writeFileSync(tmpFile, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpFile, PUSH_STATE_FILE);
      durableStoreActive = true;
    } catch {
      durableStoreActive = false;
    }
  }

  // Persist immediately on startup so generated VAPID keys survive any restart
  persistPushStateAtomic();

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
        persistPushStateAtomic();
      }
      return false;
    }
  }

  async function collectAutonomousServerDueItems(): Promise<StoredPushDigestItem[]> {
    const { jalaliKey } = getIranNowParts();
    const mergedById = new Map<string, StoredPushDigestItem>();

    // 1. Recalculate live Iran daysLeft for every synced digest item (never trust stale daysLeft)
    for (const raw of latestClinicPushDigest.items) {
      // Only the live calendar can establish a visit time. A delayed client
      // digest may still contain the old time after cancellation or rescheduling.
      if (raw.id.startsWith('not-apt-') || raw.id.startsWith('srv-apt-')) continue;
      const liveDays = computeLiveDaysLeftIran(raw.dueDateKey, raw.daysLeft);
      const liveUrgency: StoredPushDigestItem['urgency'] =
        liveDays <= 0 ? 'urgent' : liveDays <= 2 ? 'soon' : raw.urgency;
      mergedById.set(raw.id, {
        ...raw,
        daysLeft: liveDays,
        urgency: liveUrgency,
      });
    }

    // 2. Always scan live PostgreSQL clinic database autonomously so alerts fire even if app stays closed for weeks
    try {
      const boot = await getClinicBootstrapSql({ patientsLimit: 200 });
      const prefs = (boot.reminderPrefs || {}) as {
        checkDaysBefore?: number;
        installmentDaysBefore?: number;
        appointmentDaysBefore?: number;
        labDaysBefore?: number;
        implantDaysBefore?: number;
      };
      const checkLead = Number(prefs.checkDaysBefore ?? 3);
      const instLead = Number(prefs.installmentDaysBefore ?? 2);
      const aptLead = Number(prefs.appointmentDaysBefore ?? 1);
      const labLead = Number(prefs.labDaysBefore ?? 1);
      const impLead = Number(prefs.implantDaysBefore ?? 3);

      // 2a. Appointments (today & upcoming within lead days)
      for (const apt of boot.appointments || []) {
        if (!isActiveVisit(apt.status)) continue;
        const dLeft = computeLiveDaysLeftIran(apt.dateKey, 99);
        if (dLeft >= 0 && dLeft <= (apt.reminderDaysBefore ?? aptLead)) {
          const id = `srv-apt-${apt.id}`;
          if (!mergedById.has(id)) {
            mergedById.set(id, {
              id,
              title: `نوبت ${apt.patientName || 'بیمار'}${apt.time ? ` ساعت ${apt.time}` : ''}`,
              subtitle: `${apt.reason || 'ویزیت دندانپزشکی'} · ${apt.doctorName || 'پزشک مطب'}`,
              dueDateKey: apt.dateKey || jalaliKey,
              time: apt.time,
              daysLeft: dLeft,
              urgency: dLeft === 0 ? 'urgent' : 'soon',
              targetModule: 'appointments',
            });
          }
        }
      }

      // 2b. Checks, Guarantee Checks, Installments & Unregistered Sayadi Escalation
      for (const fin of boot.financials || []) {
        if (fin.kind === 'payment' || fin.kind === 'expense') continue;
        if (fin.status === 'paid' || fin.status === 'returned') continue;
        if (fin.sayadiStatus === 'replaced') continue;
        const dLeft = computeLiveDaysLeftIran(fin.dueDateKey, 99);
        const isCheck = fin.kind === 'check' || fin.kind === 'guarantee_check';
        const hasValidSayadi =
          typeof fin.sayadiId === 'string' && isValidSayadiIdFormat(fin.sayadiId);
        const unregisteredSayadi =
          isCheck && (!hasValidSayadi || fin.sayadiStatus === 'unregistered');
        const lead = isCheck ? checkLead : instLead;

        if (fin.status === 'bounced' || dLeft <= lead || (unregisteredSayadi && dLeft <= 10)) {
          const id = `srv-fin-${fin.id}`;
          if (!mergedById.has(id)) {
            const label =
              fin.status === 'bounced'
                ? 'چک برگشتی فوری'
                : unregisteredSayadi && dLeft <= 10
                ? 'چک صیادی ثبت‌نشده (اخطار)'
                : isCheck
                ? 'سررسید چک'
                : 'سررسید قسط';
            mergedById.set(id, {
              id,
              title: `${label} · ${fin.patientName || fin.title || 'مالی'}`,
              subtitle: `${fin.title || ''} · مبلغ ${Number(fin.amount || 0).toLocaleString('fa-IR')} تومان`,
              dueDateKey: fin.dueDateKey || jalaliKey,
              daysLeft: dLeft,
              urgency:
                fin.status === 'bounced' || dLeft <= 0 || (unregisteredSayadi && dLeft <= 10)
                  ? 'urgent'
                  : 'soon',
              targetModule: 'finance',
            });
          }
        }
      }

      // 2c. Lab Orders (expected delivery due or delayed)
      for (const lab of boot.labOrders || []) {
        if (lab.stage === 'delivered' || lab.stage === 'received') continue;
        const dLeft = computeLiveDaysLeftIran(lab.dueDateKey, 99);
        if (dLeft <= labLead) {
          const id = `srv-lab-${lab.id}`;
          if (!mergedById.has(id)) {
            mergedById.set(id, {
              id,
              title:
                dLeft < 0
                  ? `تأخیر لابراتوار · ${lab.patientName || 'بیمار'}`
                  : `تحویل لابراتوار · ${lab.patientName || 'بیمار'}`,
              subtitle: `${lab.workType || 'کار لابراتوار'} · ${lab.labName || 'لابراتوار'}`,
              dueDateKey: lab.dueDateKey || jalaliKey,
              daysLeft: dLeft,
              urgency: dLeft <= 0 ? 'urgent' : 'soon',
              targetModule: 'lab',
            });
          }
        }
      }

      // 2d. Implant Surgical Milestones (healing, impression, delivery)
      for (const imp of boot.implants || []) {
        if (imp.stage === 'delivered') continue;
        const nextDate =
          imp.stage === 'surgery' || imp.stage === 'osseointegration'
            ? imp.healingDateKey
            : imp.stage === 'healing'
            ? imp.impressionDateKey
            : imp.deliveryDateKey;
        if (!nextDate) continue;
        const dLeft = computeLiveDaysLeftIran(nextDate, 99);
        if (dLeft <= impLead) {
          const id = `srv-imp-${imp.id}`;
          if (!mergedById.has(id)) {
            mergedById.set(id, {
              id,
              title: `مرحله بعدی ایمپلنت · ${imp.patientName || 'بیمار'}`,
              subtitle: `${imp.brand || 'ایمپلنت'} · دندان ${imp.toothPalmer || '-'}`,
              dueDateKey: nextDate,
              daysLeft: dLeft,
              urgency: dLeft <= 0 ? 'urgent' : 'soon',
              targetModule: 'implant',
            });
          }
        }
      }

      // 2e. Inventory Low Stock & Near Expiry
      const lowInv = (boot.inventory || []).filter((i) => i.quantity <= i.minQuantity);
      if (lowInv.length > 0) {
        mergedById.set(`srv-inv-low-${jalaliKey}`, {
          id: `srv-inv-low-${jalaliKey}`,
          title: `کمبود ${lowInv.length} قلم در انبار مطب`,
          subtitle: lowInv
            .slice(0, 3)
            .map((x) => x.name)
            .join('، '),
          dueDateKey: jalaliKey,
          daysLeft: 0,
          urgency: 'urgent',
          targetModule: 'inventory',
        });
      }
      for (const inv of boot.inventory || []) {
        if (!inv.expiryKey) continue;
        const dLeft = computeLiveDaysLeftIran(inv.expiryKey, 999);
        if (dLeft <= 30) {
          const id = `srv-inv-exp-${inv.id}`;
          if (!mergedById.has(id)) {
            mergedById.set(id, {
              id,
              title: dLeft < 0 ? `انقضای گذشته: ${inv.name}` : `نزدیک به انقضا: ${inv.name}`,
              subtitle: `تاریخ انقضا ${inv.expiryKey}`,
              dueDateKey: inv.expiryKey,
              daysLeft: dLeft,
              urgency: dLeft <= 7 ? 'urgent' : 'soon',
              targetModule: 'inventory',
            });
          }
        }
      }

      // 2f. Custom clinic reminders stored in indexed `reminders` table (scales to 1,000,000+ rows)
      const [jyN, jmN, jdN] = jalaliKey.split('-').map(Number);
      const gToday = toGregorian(jyN, jmN, jdN);
      const gTomorrow = new Date(Date.UTC(gToday.gy, gToday.gm - 1, gToday.gd + 1));
      const jTomorrow = toJalaali(
        gTomorrow.getUTCFullYear(),
        gTomorrow.getUTCMonth() + 1,
        gTomorrow.getUTCDate()
      );
      const maxDueKey = `${jTomorrow.jy}-${String(jTomorrow.jm).padStart(2, '0')}-${String(
        jTomorrow.jd
      ).padStart(2, '0')}`;
      const dueCustomRems = await listDueActiveRemindersSql(maxDueKey, 250);
      for (const cr of dueCustomRems) {
        if (cr.done || !cr.dueDateKey) continue;
        const dLeft = computeLiveDaysLeftIran(cr.dueDateKey, 99);
        if (dLeft <= 1) {
          const id = `srv-cr-${cr.id}`;
          if (!mergedById.has(id)) {
            mergedById.set(id, {
              id,
              title: cr.title || 'یادآور اختصاصی مطب',
              subtitle: cr.notes || cr.patientName || 'پیگیری یادآور',
              dueDateKey: cr.dueDateKey,
              time: cr.time,
              daysLeft: dLeft,
              urgency: dLeft <= 0 || cr.priority === 'high' ? 'urgent' : 'soon',
              targetModule: 'reminders',
            });
          }
        }
      }
    } catch (err) {
      console.warn('[push-scheduler] reminder db read failed:', redactPiiText(err instanceof Error ? err.message : String(err)));
    }

    return Array.from(mergedById.values());
  }

  async function runBackgroundPushSchedulerTick(opts?: {
    forceScan?: boolean;
  }): Promise<{
    evaluatedCount: number;
    dueNowCount: number;
    deliveredCount: number;
    skippedQuietHours: boolean;
    iranJalaliToday: string;
    iranTimeLabel: string;
    durableStoreActive: boolean;
    subscribedDevicesCount: number;
  }> {
    const nowIso = new Date().toISOString();
    lastPushSchedulerRunIso = nowIso;
    const { jalaliKey, iranNowMin, iranTimeLabel } = getIranNowParts();

    const quietNow = isQuietHourNow(
      latestClinicPushDigest.quietHoursEnabled,
      latestClinicPushDigest.quietStartHour,
      latestClinicPushDigest.quietEndHour
    );

    // Avoid waking idle Cloud SQL connections every 60s when no phone is subscribed yet (unless manual sweep)
    if (pushDevices.size === 0 && !opts?.forceScan) {
      return {
        evaluatedCount: latestClinicPushDigest.items.length,
        dueNowCount: 0,
        deliveredCount: 0,
        skippedQuietHours: quietNow,
        iranJalaliToday: jalaliKey,
        iranTimeLabel,
        durableStoreActive,
        subscribedDevicesCount: 0,
      };
    }

    const allItems = await collectAutonomousServerDueItems();
    const dueItems = allItems.filter((it) => {
      if (it.daysLeft < 0) return true;
      if (it.daysLeft === 0 && it.time && /^\d{1,2}:\d{2}$/.test(it.time)) {
        const [hh, mm] = it.time.split(':').map(Number);
        const targetMin = hh * 60 + mm;
        // Fire on exact minute (or up to 15 min before) so lock-screen alerts arrive right on time
        return iranNowMin >= Math.max(0, targetMin - 15);
      }
      return it.urgency === 'urgent' || it.daysLeft <= 0;
    });

    let deliveredCount = 0;
    if (!quietNow && pushDevices.size > 0 && dueItems.length > 0) {
      let dirty = false;
      for (const device of pushDevices.values()) {
        if (device.sentTodayDate !== jalaliKey) {
          device.sentTodayDate = jalaliKey;
          device.sentIds.clear();
          dirty = true;
        }
        const unsent = dueItems.filter((it) => !device.sentIds.has(it.id));
        if (unsent.length === 0) continue;

        const urgentCount = unsent.filter((it) => it.urgency === 'urgent').length;
        if (unsent.length > 2) {
          const ok = await sendWebPushToDevice(device, {
            title: `مینادنتال · ${unsent.length} یادآور فوری فعال`,
            body: `${unsent[0].title} و ${unsent.length - 1} مورد دیگر نیازمند پیگیری است.`,
            tag: `minadental-srv-digest-${jalaliKey}`,
            url: './?module=reminders',
            mood: urgentCount > 0 ? 'crying' : 'surprised',
            urgent: urgentCount > 0,
            badgeCount: Math.max(latestClinicPushDigest.totalCount, unsent.length),
          });
          if (ok) {
            unsent.forEach((it) => device.sentIds.add(it.id));
            deliveredCount += 1;
            dirty = true;
          }
        } else {
          for (const item of unsent) {
            const ok = await sendWebPushToDevice(device, {
              title: 'مینادنتال · یادآوری مطب',
              body: 'برای دیدن جزئیات، برنامه را باز کنید.',
              tag: `minadental-srv-${item.id}`,
              url: `./?module=${item.targetModule || 'reminders'}`,
              mood: item.daysLeft < 0 || item.urgency === 'urgent' ? 'crying' : 'surprised',
              urgent: item.urgency === 'urgent',
              badgeCount: Math.max(latestClinicPushDigest.totalCount, unsent.length),
            });
            if (ok) {
              device.sentIds.add(item.id);
              deliveredCount += 1;
              dirty = true;
            }
          }
        }
      }
      if (dirty) {
        persistPushStateAtomic();
      }
    }

    lastLiveScanSummary = {
      evaluatedCount: allItems.length,
      dueNowCount: dueItems.length,
      deliveredCount,
      iranJalaliToday: jalaliKey,
      iranTimeLabel,
      ranAtIso: nowIso,
    };

    return {
      evaluatedCount: allItems.length,
      dueNowCount: dueItems.length,
      deliveredCount,
      skippedQuietHours: quietNow,
      iranJalaliToday: jalaliKey,
      iranTimeLabel,
      durableStoreActive,
      subscribedDevicesCount: pushDevices.size,
    };
  }

  // Run an initial autonomous sweep 8 seconds after boot (only queries DB if devices are subscribed), then every 60 seconds 24/7
  if (process.env.MINADENTAL_NO_AUTO_START !== '1') {
    setTimeout(() => {
      void runBackgroundPushSchedulerTick();
    }, 8000).unref();
    setInterval(() => {
      void runBackgroundPushSchedulerTick();
    }, 60 * 1000).unref();
  }

  app.get('/api/push/status', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    const myDevices = Array.from(pushDevices.values()).filter((d) => d.uid === req.user!.uid);
    const { jalaliKey, iranTimeLabel } = getIranNowParts();
    res.json({
      ok: true,
      configured: true,
      hasEnvVapid,
      durableStoreActive,
      publicKey: vapidKeys.publicKey,
      subscribedDevicesCount: myDevices.length,
      totalClinicDevicesCount: pushDevices.size,
      schedulerIntervalMin: 1,
      lastSchedulerRunIso: lastPushSchedulerRunIso || null,
      digestItemsCount: latestClinicPushDigest.totalCount,
      iranJalaliToday: jalaliKey,
      iranTimeLabel,
      lastLiveScanSummary,
    });
  });

  // Autonomous 24/7 Server Daily Auto-Backup (runs even when no browser is open)
  let lastAutoBackupJalaliDay = '';
  async function runServerAutoBackupIfDue(force = false): Promise<{
    created: boolean;
    jalaliDateKey: string;
    label?: string;
    reason?: string;
  }> {
    const { jalaliKey, iranTimeLabel } = getIranNowParts();
    if (!force && lastAutoBackupJalaliDay === jalaliKey) {
      return { created: false, jalaliDateKey: jalaliKey, reason: 'already_ran_today' };
    }
    try {
      const fullSnap = await exportFullClinicSnapshotSql();
      const prefs = (fullSnap.reminderPrefs || {}) as { autoBackupDaily?: boolean };
      if (!force && prefs.autoBackupDaily === false) {
        return { created: false, jalaliDateKey: jalaliKey, reason: 'disabled' };
      }
      const alreadyExists = (fullSnap.backupMeta || []).some(
        (b) => b.jalaliDateKey === jalaliKey && b.createdBy === 'سرور ۲۴ ساعته'
      );
      if (!force && alreadyExists) {
        lastAutoBackupJalaliDay = jalaliKey;
        return { created: false, jalaliDateKey: jalaliKey, reason: 'already_exists_in_db' };
      }
      const ownerStaff =
        (fullSnap.staff || []).find((s) => s.role === 'admin' && s.active) || fullSnap.staff?.[0];
      const systemCtx = await assertClinicStaffAccess(
        ownerStaff?.email || 'mehdi.amiri19851364@gmail.com'
      );
      const snapshotPayload = {
        clinicName: fullSnap.clinicName,
        services: fullSnap.services,
        labs: fullSnap.labs,
        reminderPrefs: fullSnap.reminderPrefs,
        staff: fullSnap.staff,
        patients: fullSnap.patients,
        appointments: fullSnap.appointments,
        treatments: fullSnap.treatments,
        labOrders: fullSnap.labOrders,
        implants: fullSnap.implants,
        financials: fullSnap.financials,
        inventory: fullSnap.inventory,
        messages: fullSnap.messages,
        customReminders: fullSnap.customReminders,
        archivedPatientsRaw: fullSnap.archivedPatientsRaw,
        patientAttachmentsRaw: fullSnap.patientAttachmentsRaw,
        patientConsentsRaw: fullSnap.patientConsentsRaw,
        ledgerEntriesRaw: fullSnap.ledgerEntriesRaw,
        taxInvoicesRaw: fullSnap.taxInvoicesRaw,
        patientIntakesRaw: fullSnap.patientIntakesRaw,
        smsOptOutsRaw: fullSnap.smsOptOutsRaw,
        dsarRequestsRaw: fullSnap.dsarRequestsRaw,
        storageObjectsRaw: fullSnap.storageObjectsRaw,
        auditHashChainRaw: fullSnap.auditHashChainRaw,
      };
      const label = force
        ? `پشتیبان فوری سرور (${jalaliKey} · ${iranTimeLabel})`
        : `پشتیبان خودکار روزانه سرور (${jalaliKey})`;
      await saveBackupSql({
        backup: {
          id: `bkp-srv-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
          label,
          jalaliDateKey: jalaliKey,
          jalaliTime: iranTimeLabel,
          createdBy: 'سرور ۲۴ ساعته',
          summary: `${fullSnap.patients.length} بیمار · ${fullSnap.treatments.length} درمان · ${fullSnap.financials.length} رکورد مالی · ${fullSnap.customReminders.length} یادآور · ${fullSnap.patientAttachmentsRaw.length} تصویر · ${fullSnap.patientConsentsRaw.length} رضایت‌نامه`,
          payloadJson: JSON.stringify(snapshotPayload),
        },
        actorUid: 'system:auto-backup',
        actorEmail: systemCtx.staff.email,
        ctx: systemCtx,
      });
      lastAutoBackupJalaliDay = jalaliKey;
      return { created: true, jalaliDateKey: jalaliKey, label };
    } catch (err) {
      return {
        created: false,
        jalaliDateKey: jalaliKey,
        reason: err instanceof Error ? err.message : 'backup_failed',
      };
    }
  }

  // Automatic per-mutation Cloud PostgreSQL Backup (debounced, single-flight, SHA-256 deduped)
  let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
  let autoSaveInFlight = false;
  let autoSavePending = false;
  let lastAutoSaveActor = '';
  let lastAutoSaveContentHash = '';
  let lastAutoSaveAtIso: string | null = null;
  let lastAutoSaveError: string | null = null;

  async function runServerAutoSaveBackupNow(reasonActor?: string): Promise<{
    created: boolean;
    reason?: string;
    id?: string;
    label?: string;
  }> {
    if (autoSaveInFlight) {
      autoSavePending = true;
      if (reasonActor) lastAutoSaveActor = reasonActor;
      return { created: false, reason: 'queued_in_flight' };
    }
    autoSaveInFlight = true;
    const actorTag = reasonActor || lastAutoSaveActor || 'clinic_mutation';
    const { jalaliKey, iranTimeLabel } = getIranNowParts();
    try {
      const fullSnap = await exportFullClinicSnapshotSql();
      const prefs = (fullSnap.reminderPrefs || {}) as { autoBackupOnChange?: boolean };
      if (prefs.autoBackupOnChange === false) {
        return { created: false, reason: 'disabled' };
      }
      const snapshotPayload = {
        clinicName: fullSnap.clinicName,
        services: fullSnap.services,
        labs: fullSnap.labs,
        reminderPrefs: fullSnap.reminderPrefs,
        staff: fullSnap.staff,
        patients: fullSnap.patients,
        appointments: fullSnap.appointments,
        treatments: fullSnap.treatments,
        labOrders: fullSnap.labOrders,
        implants: fullSnap.implants,
        financials: fullSnap.financials,
        inventory: fullSnap.inventory,
        messages: fullSnap.messages,
        customReminders: fullSnap.customReminders,
        archivedPatientsRaw: fullSnap.archivedPatientsRaw,
        patientAttachmentsRaw: fullSnap.patientAttachmentsRaw,
        patientConsentsRaw: fullSnap.patientConsentsRaw,
        ledgerEntriesRaw: fullSnap.ledgerEntriesRaw,
        taxInvoicesRaw: fullSnap.taxInvoicesRaw,
        patientIntakesRaw: fullSnap.patientIntakesRaw,
        smsOptOutsRaw: fullSnap.smsOptOutsRaw,
        dsarRequestsRaw: fullSnap.dsarRequestsRaw,
        storageObjectsRaw: fullSnap.storageObjectsRaw,
        auditHashChainRaw: fullSnap.auditHashChainRaw,
      };
      const payloadJson = JSON.stringify(snapshotPayload);
      const contentHash = crypto.createHash('sha256').update(payloadJson).digest('hex');
      if (lastAutoSaveContentHash === contentHash) {
        return { created: false, reason: 'unchanged_hash' };
      }
      const ownerStaff =
        (fullSnap.staff || []).find((s) => s.role === 'admin' && s.active) || fullSnap.staff?.[0];
      const systemCtx = await assertClinicStaffAccess(
        ownerStaff?.email || 'mehdi.amiri19851364@gmail.com'
      );
      const backupId = `bkp-auto-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const label = `پشتیبان خودکار پس از ثبت تغییر (${jalaliKey} · ${iranTimeLabel})`;
      await saveBackupSql({
        backup: {
          id: backupId,
          label,
          jalaliDateKey: jalaliKey,
          jalaliTime: iranTimeLabel,
          createdBy: 'پشتیبان لحظه‌ای سرور',
          summary: `${fullSnap.patients.length} بیمار · ${fullSnap.treatments.length} درمان · ${fullSnap.financials.length} رکورد مالی · ${fullSnap.customReminders.length} یادآور · ${fullSnap.patientAttachmentsRaw.length} تصویر · ${fullSnap.patientConsentsRaw.length} رضایت‌نامه`,
          payloadJson,
        },
        actorUid: `system:auto-save:${actorTag.slice(0, 64)}`,
        actorEmail: systemCtx.staff.email,
        ctx: systemCtx,
      });
      lastAutoSaveContentHash = contentHash;
      lastAutoSaveAtIso = new Date().toISOString();
      lastAutoSaveError = null;
      return { created: true, id: backupId, label };
    } catch (err) {
      lastAutoSaveError = err instanceof Error ? err.message : 'auto_backup_failed';
      return { created: false, reason: lastAutoSaveError };
    } finally {
      autoSaveInFlight = false;
      if (autoSavePending) {
        autoSavePending = false;
        if (autoSaveTimer) clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(() => {
          autoSaveTimer = null;
          void runServerAutoSaveBackupNow(lastAutoSaveActor);
        }, 3000);
        autoSaveTimer.unref();
      }
    }
  }

  onClinicMutationForAutoBackup = (actorEmail?: string) => {
    if (process.env.MINADENTAL_NO_AUTO_START === '1') return;
    if (actorEmail) lastAutoSaveActor = actorEmail;
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      void runServerAutoSaveBackupNow(lastAutoSaveActor);
    }, 3000);
    autoSaveTimer.unref();
  };

  // Run one initial daily check shortly after boot, then every 6 hours for autonomous 24/7 backups
  if (process.env.MINADENTAL_NO_AUTO_START !== '1') {
    setTimeout(() => {
      void runServerAutoBackupIfDue(false);
    }, 15_000).unref();
    setInterval(() => {
      void runServerAutoBackupIfDue(false);
    }, 6 * 60 * 60 * 1000).unref();
  }

  app.get('/api/sql/backups/capacity', requireAuth, async (req: AuthRequest, res) => {
    res.set('Cache-Control', 'private, no-store');
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) return void res.status(403).json({ ok: false });
    try {
      const { rows } = await pool.query(`
        SELECT sampled_at, db_bytes::float8 AS db_bytes, file_bytes::float8 AS file_bytes,
               db_level, file_level, unknown_files > 0 AS incomplete,
               verified_day::text, coalesce(verified_day >=
                 ((now() AT TIME ZONE 'Asia/Tehran') - interval '23 hours 58 minutes')::date,false) AS verified
        FROM md_daily.capacity_status
        WHERE singleton AND sampled_at BETWEEN now() - interval '5 hours' AND now()`);
      if (rows.length === 1) {
        // Rolling upgrades: a missing repository monitor must not mask the backup status.
        const repo = await pool.query(
          `SELECT state FROM md_daily.repo_health
           WHERE singleton AND checked_at BETWEEN now() - interval '25 hours' AND now()`
        ).then(result => result.rows[0]?.state).catch(() => undefined);
        return void res.json({ ...rows[0], repo: repo ?? 'unavailable' });
      }
    } catch {
      // Older deployments may not have the private monitoring schema.
    }
    res.status(503).json({ ok: false });
  });

  app.get('/api/sql/backups/auto-status', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      const status = await getAutoBackupStatusSummarySql();
      res.json({
        ok: true,
        ...status,
        lastInMemoryAutoSaveAtIso: lastAutoSaveAtIso,
        inFlight: autoSaveInFlight,
        pending: Boolean(autoSaveTimer || autoSavePending),
        lastError: lastAutoSaveError,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load backup status',
      });
    }
  });

  // Opaque, encrypted disaster-recovery archives. Never export the Vault key.
  app.get('/api/sql/backups/daily-archive', requireAuth, async (req: AuthRequest, res) => {
    res.set('Cache-Control', 'private, no-store');
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) return void res.status(403).json({ ok: false });
    const day = req.query.day;
    if (day !== undefined && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day))) {
      return void res.status(400).json({ ok: false });
    }
    try {
      if (!day) {
        const { rows } = await pool.query(
          "SELECT day_tehran::text AS day FROM md_daily.runs ORDER BY day_tehran DESC LIMIT 7"
        );
        return void res.json({ days: rows.map(r => r.day) });
      }
      const { rows } = await pool.query(
        "SELECT encode(sha256(p.body),'hex') AS sha, encode(p.body,'base64') AS body FROM md_daily.payloads p JOIN md_daily.runs r USING(digest) WHERE r.day_tehran = $1::date",
        [day]
      );
      if (!rows.length) return void res.status(404).json({ ok: false });
      res.json({ format: 'md-pgp-v1', day, ...rows[0] });
    } catch {
      res.status(503).json({ ok: false, error: 'DAILY_ARCHIVE_UNAVAILABLE' });
    }
  });

  app.get('/api/sql/backups/export-full', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!hasStaffPermission(ctx, 'backup_manage') && !isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'فقط مدیر مجاز به دریافت نسخه پشتیبان کامل است.' });
      return;
    }
    try {
      const fullSnap = await exportFullClinicSnapshotSql();
      const snapshotPayload = {
        clinicName: fullSnap.clinicName,
        services: fullSnap.services,
        labs: fullSnap.labs,
        reminderPrefs: fullSnap.reminderPrefs,
        staff: fullSnap.staff,
        patients: fullSnap.patients,
        appointments: fullSnap.appointments,
        treatments: fullSnap.treatments,
        labOrders: fullSnap.labOrders,
        implants: fullSnap.implants,
        financials: fullSnap.financials,
        inventory: fullSnap.inventory,
        messages: fullSnap.messages,
        customReminders: fullSnap.customReminders,
        archivedPatientsRaw: fullSnap.archivedPatientsRaw,
        patientAttachmentsRaw: fullSnap.patientAttachmentsRaw,
        patientConsentsRaw: fullSnap.patientConsentsRaw,
        ledgerEntriesRaw: fullSnap.ledgerEntriesRaw,
        taxInvoicesRaw: fullSnap.taxInvoicesRaw,
        patientIntakesRaw: fullSnap.patientIntakesRaw,
        smsOptOutsRaw: fullSnap.smsOptOutsRaw,
        dsarRequestsRaw: fullSnap.dsarRequestsRaw,
        storageObjectsRaw: fullSnap.storageObjectsRaw,
        auditHashChainRaw: fullSnap.auditHashChainRaw,
      };
      const payloadJson = JSON.stringify(snapshotPayload);
      const sha256 = crypto.createHash('sha256').update(payloadJson).digest('hex');
      res.json({
        ok: true,
        sha256,
        summary: `${fullSnap.patients.length} بیمار · ${fullSnap.treatments.length} درمان · ${fullSnap.financials.length} رکورد مالی · ${fullSnap.customReminders.length} یادآور · ${fullSnap.patientAttachmentsRaw.length} تصویر · ${fullSnap.patientConsentsRaw.length} رضایت‌نامه`,
        payloadJson,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to export full clinic snapshot',
      });
    }
  });

  app.post('/api/sql/backups/server-auto-now', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    if (!isClinicAdmin(ctx)) {
      res.status(403).json({ ok: false, error: 'فقط مدیر مجاز به اجرای پشتیبان‌گیری سرور است.' });
      return;
    }
    const result = await runServerAutoBackupIfDue(true);
    res.json({ ok: result.created, ...result });
  });

  app.post('/api/push/run-now', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx || !req.user?.uid) return;
    const summary = await runBackgroundPushSchedulerTick({ forceScan: true });
    res.json({ ok: true, ...summary });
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
    persistPushStateAtomic();

    res.json({
      ok: true,
      durableStoreActive,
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
      persistPushStateAtomic();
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
    persistPushStateAtomic();
    // Immediately evaluate due items in background so new urgent alerts wake locked phones right away
    void runBackgroundPushSchedulerTick();
    res.json({ ok: true, syncedCount: cleanItems.length, durableStoreActive });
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
              : 'اتصال مستقیم پوش سرور به گوشی شما با موفقیت تأیید شد.',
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

  app.post('/api/ai/chat', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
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

  app.post('/api/ai/agent', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'کلید هوش مصنوعی پیکربندی نشده است. لطفاً در تنظیمات سرور GEMINI_API_KEY را وارد کنید.',
        });
        return;
      }
      const { prompt, history, activePatientId, activeModule } = req.body as {
        prompt?: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
        activePatientId?: string;
        activeModule?: string;
      };
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'لطفاً دستور یا پرسش خود را وارد کنید.' });
        return;
      }
      const ai = getGeminiClient();
      const result = await runAiAgent({
        ai,
        prompt: prompt.trim(),
        history: Array.isArray(history)
          ? history.map((h) => ({
              role: h.role === 'model' ? ('assistant' as const) : ('user' as const),
              text: String(h.text || ''),
            }))
          : [],
        activePatientId: typeof activePatientId === 'string' ? activePatientId : undefined,
        activeModule: typeof activeModule === 'string' ? activeModule : undefined,
        ctx,
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطا در اجرای دستیار هوشمند کلینیک';
      console.error('AI Agent error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/vision', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'کلید هوش مصنوعی پیکربندی نشده است. لطفاً GEMINI_API_KEY را بررسی کنید.',
        });
        return;
      }
      const { imageBase64, mimeType, analysisType, patientName, toothPalmer, userNote } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        analysisType?: 'radiography' | 'check_ocr' | 'invoice_ocr';
        patientName?: string;
        toothPalmer?: string;
        userNote?: string;
      };
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'تصویر جهت تحلیل ارسال نشده است.' });
        return;
      }
      const allowedTypes = new Set(['radiography', 'check_ocr', 'invoice_ocr']);
      const safeType = analysisType && allowedTypes.has(analysisType) ? analysisType : 'radiography';
      const ai = getGeminiClient();
      const result = await runVisionAnalysisWithGemini({
        ai,
        imageBase64,
        mimeType: mimeType || 'image/jpeg',
        analysisType: safeType,
        patientName,
        toothPalmer,
        userNote,
        ctx,
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطا در تحلیل تصویر کلینیکی';
      console.error('AI Vision error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/transcribe', requireAuth, async (req: AuthRequest, res) => {
    const ctx = await resolveAuthorizedStaff(req, res);
    if (!ctx) return;
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'کلید هوش مصنوعی پیکربندی نشده است. لطفاً GEMINI_API_KEY را بررسی کنید.',
        });
        return;
      }
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'فایل صوتی ارسال نشده است.' });
        return;
      }
      const ai = getGeminiClient();
      const transcript = await transcribeAudioWithGemini({
        ai,
        audioBase64,
        mimeType: mimeType || 'audio/webm',
      });
      res.json({ transcript });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطا در تبدیل گفتار به متن';
      console.error('AI Transcribe error:', redactPiiText(message));
      res.status(500).json({ error: message });
    }
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', redactPiiText(err instanceof Error ? err.message : String(err)));
    if (!res.headersSent) {
      res.status(500).json({ error: 'خطای داخلی سرور در پردازش درخواست.' });
    }
  });

  return app;
}

async function startServer() {
  const app = await createClinicApiApp();
  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 30_000;

  const pruneTimer = setInterval(() => {
    void pruneExpiredOperationalTablesSql().catch((err) => {
      console.warn('[maintenance] periodic table prune failed:', redactPiiText(err instanceof Error ? err.message : String(err)));
    });
  }, 30 * 60 * 1000);
  pruneTimer.unref();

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
        watch: disableHmr
          ? null
          : {
              ignored: [
                '**/evidence/**',
                '**/public/assets/**',
                '**/docs/**',
                '**/MUTATION_EVIDENCE/**',
              ],
            },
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
    app.use((req, res, next) => {
      const p = req.path || '';
      const isImmutableDep = p.startsWith('/node_modules/.vite/deps/');
      const isStaticAsset =
        !/\/(?:version\.json|manifest\.webmanifest)$/i.test(p) &&
        /\.(?:png|jpg|jpeg|svg|ico|webp|woff2?|json|css\.map|js\.map)$/i.test(p);
      if (!isImmutableDep && !isStaticAsset) {
        const noStore = 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0';
        res.setHeader('Cache-Control', noStore);
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        const origSetHeader = res.setHeader.bind(res);
        res.setHeader = ((name: string, value: number | string | readonly string[]) => {
          const lower = name.toLowerCase();
          if (lower === 'cache-control') {
            return origSetHeader('Cache-Control', noStore);
          }
          if (lower === 'etag') {
            return res;
          }
          return origSetHeader(name, value);
        }) as typeof res.setHeader;
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('version.json') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('pwa-sw.js') ||
            filePath.endsWith('sw-notifications.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
            );
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  let shuttingDown = false;
  const shutdownGracefully = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    isServerShuttingDown = true;
    clearInterval(pruneTimer);
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        event: 'server_shutdown',
        signal,
      })
    );
    for (const client of sseClients) {
      try {
        client.res.end();
      } catch {
        // ignore closed sockets
      }
    }
    sseClients.clear();
    let poolEnded = false;
    const closePoolOnce = (exitCode: number) => {
      if (poolEnded) {
        process.exit(exitCode);
        return;
      }
      poolEnded = true;
      void pool
        .end()
        .catch((err) => {
          console.warn('[shutdown] db pool close warning:', redactPiiText(err instanceof Error ? err.message : String(err)));
        })
        .finally(() => process.exit(exitCode));
    };
    const exitCode = signal === 'uncaughtException' ? 1 : 0;
    httpServer.close(() => closePoolOnce(exitCode));
    setTimeout(() => closePoolOnce(exitCode), 5000).unref();
  };

  process.once('SIGTERM', () => shutdownGracefully('SIGTERM'));
  process.once('SIGINT', () => shutdownGracefully('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event: 'unhandled_rejection',
        message: reason instanceof Error ? reason.message : String(reason),
      })
    );
  });
  process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
    const code = String(err?.code || '');
    const msg = err instanceof Error ? err.message : String(err);
    const isBenignSocketDrop =
      code === 'EPIPE' ||
      code === 'ECONNRESET' ||
      code === 'ECONNABORTED' ||
      code === 'ERR_STREAM_PREMATURE_CLOSE' ||
      code === 'ERR_STREAM_WRITE_AFTER_END' ||
      /write EPIPE|read ECONNRESET/i.test(msg);
    if (isBenignSocketDrop) {
      console.warn(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'warn',
          event: 'benign_socket_disconnect',
          code,
          message: msg,
        })
      );
      return;
    }
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'fatal',
        event: 'uncaught_exception',
        code,
        message: msg,
      })
    );
    shutdownGracefully('uncaughtException');
  });

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event: 'http_server_error',
        code: err?.code || '',
        message: err instanceof Error ? err.message : String(err),
      })
    );
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MinaDental server running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.MINADENTAL_NO_AUTO_START !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
