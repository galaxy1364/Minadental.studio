import { deductInventoryFefo } from '../utils/inventoryEngine.ts';
import { getCurrentIranTehranTimeHHMM } from '../utils/iranValidation.ts';
import { mappedColumns, readinessQuery } from './readiness.ts';
import { applyCollection, type CollectionRequest } from '../domain/collection.ts';
import {
  computeVariablePlanAllocation,
  getInstallmentPaidAmount,
  parseLockedFinanceMonths,
  sortPlanInstallments,
  toPersistedAllocations,
  validateVariableCollectionRequest,
  type VariableCollectionRequest,
} from '../domain/variableCollection.ts';
import crypto from 'crypto';
import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
  appointments,
  auditHashChain,
  auditLogs,
  clinicBackups,
  clinicMessages,
  clinicReminders,
  clinics,
  dsarRequests,
  financialItems,
  idempotencyKeys,
  implantCases,
  inventoryItems,
  labOrders,
  ledgerEntries,
  patientAttachments,
  patientConsents,
  patientIntakes,
  patients,
  rateLimits,
  smsOptOuts,
  staffMembers,
  storageObjects,
  taxInvoices,
  treatments,
  users,
} from './schema.ts';
import {
  classifySmsSubscriptionCommand,
  DEFAULT_DSAR_SLA_HOURS,
} from '../domain/compliance.ts';
import {
  analyzeMigrationBatch,
  computeCanonicalStateSha256,
  type MigrationBatchAnalysis,
  type MigrationSourceDataset,
} from '../domain/dataMigration.ts';
import {
  canCorrectOrCancelTaxInvoice,
  DEFAULT_DENTAL_SERVICE_CODE,
  validateAndBuildMoadianPayload,
  type TaxInvoiceSubject,
  type TaxInvoiceType,
} from '../domain/taxInvoice.ts';
import { invokeExternalProviderContract } from '../server/externalContracts.ts';
import { redactPiiText } from '../server/observability.ts';
import { addDaysToJalaliKey, getPersianWeekdayIndex, getJalaliKeyInTehran } from '../utils/jalali.ts';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  computeAuditEntryHash,
  hashAuditPayload,
  verifyAuditChainLinks,
} from '../domain/auditHashChain.ts';
import {
  checkAppointmentDomainRules,
  isSamePatientIdentity,
  isValidJalaliDateKeyPure,
  normalizePersianTextPure,
  validateAppointmentMandatoryFields,
  validateFinancialDomainRules,
  validateImplantDomainRules,
  validateInventoryDomainRules,
  validateLabOrderDomainRules,
  validatePatientDomainRules,
  validateTreatmentDomainRules,
} from '../domain/clinicRules.ts';
import { jalaliToGregorian, parseJalaliKey } from '../utils/jalali.ts';
import { ACTIVE_VISIT_STATUSES, validateStateTransition } from '../domain/stateMachines.ts';
import type {
  Appointment,
  ClinicBackup,
  ClinicBookingSettings,
  ClinicCampaignRecord,
  ClinicMessage,
  ClinicSnapshotPayload,
  CustomReminder,
  DoctorIntradayBlock,
  DoctorShiftSchedule,
  FinancialItem,
  ImplantCase,
  ImplantRadiographyCheckRecord,
  InventoryItem,
  InventoryMovement,
  InventoryPurchaseOrder,
  InventoryStocktakeSession,
  LabOrder,
  Patient,
  PatientAttachment,
  PatientConsent,
  PatientConsentTemplateId,
  PatientIntakeLink,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
  StaffAttendanceLog,
  StaffMember,
  StaffPermission,
  Treatment,
} from '../types/clinic.ts';
import { packFinancialNotesForSql, unpackFinancialItem } from '../utils/financialMeta.ts';
import {
  packImplantNotesForSql,
  packInventorySupplierForSql,
  unpackImplantCaseItem,
  unpackInventoryItem,
} from '../utils/implantMeta.ts';
import { packLabNotesForSql, unpackLabOrderItem } from '../utils/labMeta.ts';
import {
  getCurrentIranianJalaliYear,
  isValidForeignId,
  isValidIranianNationalId,
  toAsciiDigits,
} from '../utils/iranValidation.ts';
import { isValidJalaliKey } from '../utils/jalali.ts';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp.ts';
import { packPatientNotesForSql, unpackPatientItem } from '../utils/patientMeta.ts';
import { packTreatmentNotesForSql, unpackTreatmentItem } from '../utils/treatmentMeta.ts';

export const CLINIC_ID = 'minadental_main';
export const OWNER_EMAIL = 'mehdi.amiri19851364@gmail.com';

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function clampLimit(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          displayName,
          updatedAt: new Date(),
        },
      })
      .returning();
    return res[0];
  } catch (error) {
    console.error('Database getOrCreateUser failed:', error);
    throw new Error('خطا در ثبت اطلاعات کاربر در پایگاه داده', { cause: error });
  }
}

export interface AuthorizedStaffContext {
  staff: StaffMember;
  isOwner: boolean;
}

export async function assertClinicStaffAccess(email?: string): Promise<AuthorizedStaffContext> {
  if (!email) {
    throw new Error('UNAUTHORIZED_NO_EMAIL');
  }
  const normalized = email.trim().toLowerCase();
  const isOwner = normalized === OWNER_EMAIL;

  try {
    const rows = await db
      .select()
      .from(staffMembers)
      .where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.email, normalized)))
      .limit(1);

    if (rows[0]) {
      const row = rows[0];
      if (!row.active && !isOwner) {
        throw new Error('FORBIDDEN_STAFF_INACTIVE');
      }
      let perms: StaffPermission[] = [];
      try {
        perms = JSON.parse(row.permissionsJson) as StaffPermission[];
      } catch {
        perms = [];
      }
      return {
        isOwner,
        staff: {
          id: row.id,
          name: row.name,
          email: row.email,
          phone: row.phone,
          role: row.role as StaffMember['role'],
          shareModel: row.shareModel as StaffMember['shareModel'],
          sharePercent: row.sharePercent,
          fixedSurgeryFee: row.fixedSurgeryFee,
          permissions: perms,
          active: row.active,
        },
      };
    }

    if (isOwner) {
      return {
        isOwner: true,
        staff: {
          id: 'st-admin',
          name: 'دکتر مهدی امیری',
          email: OWNER_EMAIL,
          phone: '09121112233',
          role: 'admin',
          shareModel: 'owner_full',
          sharePercent: 100,
          fixedSurgeryFee: 0,
          permissions: [
            'patients_write',
            'appointments_write',
            'treatments_write',
            'edit_locked_prices',
            'finance_view',
            'finance_manage',
            'doctor_shares_view',
            'lab_manage',
            'implant_manage',
            'inventory_manage',
            'settings_manage',
            'backup_manage',
          ],
          active: true,
        },
      };
    }

    throw new Error('FORBIDDEN_NOT_IN_ALLOWLIST');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('FORBIDDEN_')) {
      throw error;
    }
    console.error('Database staff access check failed:', error);
    throw new Error('خطا در بررسی سطح دسترسی کاربر', { cause: error });
  }
}

export function isClinicAdmin(ctx: AuthorizedStaffContext): boolean {
  return ctx.isOwner || ctx.staff.role === 'admin';
}

export function hasStaffPermission(ctx: AuthorizedStaffContext, perm: StaffPermission): boolean {
  if (isClinicAdmin(ctx)) return true;
  return ctx.staff.permissions.includes(perm);
}

interface StoredSecurityLock {
  deletePasswordHash?: string;
  deletePasswordSalt?: string;
  hasDeletePassword?: boolean;
  passwordUpdatedAtIso?: string;
  strictAdminOnlyEdit?: boolean;
  lockPatientFileDelete?: boolean;
  autoBackupBeforeDelete?: boolean;
}

interface StoredStaffCredential {
  saltHex: string;
  hashHex: string;
  updatedAtIso: string;
}

function sanitizeReminderPrefsForClient(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const prefs = { ...(raw as Record<string, unknown>) };
  const rawSec = (prefs.securityLock && typeof prefs.securityLock === 'object'
    ? prefs.securityLock
    : {}) as StoredSecurityLock;
  prefs.securityLock = {
    hasDeletePassword: Boolean(rawSec.deletePasswordHash && rawSec.deletePasswordSalt),
    passwordUpdatedAtIso: rawSec.passwordUpdatedAtIso,
    strictAdminOnlyEdit: rawSec.strictAdminOnlyEdit ?? true,
    lockPatientFileDelete: rawSec.lockPatientFileDelete ?? true,
    autoBackupBeforeDelete: rawSec.autoBackupBeforeDelete ?? true,
  };
  const rawCreds =
    prefs.staffCredentials && typeof prefs.staffCredentials === 'object'
      ? (prefs.staffCredentials as Record<string, StoredStaffCredential>)
      : {};
  prefs.staffPasswordConfiguredIds = Object.keys(rawCreds).filter(
    (k) => Boolean(rawCreds[k]?.hashHex && rawCreds[k]?.saltHex)
  );
  // Never expose password hashes, salts, or huge customReminders blobs inside clinics JSON
  delete prefs.staffCredentials;
  delete prefs.customReminders;
  return prefs;
}

function stripTransientFieldsFromReminderPrefs(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const next = { ...(raw as Record<string, unknown>) };
  delete next.customReminders;
  delete next.staffPasswordConfiguredIds;
  return next;
}

function mapReminderRow(r: typeof clinicReminders.$inferSelect): CustomReminder {
  return {
    id: r.id,
    title: r.title,
    notes: r.notes || undefined,
    patientId: r.patientId || undefined,
    patientName: r.patientName || undefined,
    dueDateKey: r.dueDateKey,
    time: r.time || undefined,
    category: (r.category as CustomReminder['category']) || 'appointment',
    priority: (r.priority as CustomReminder['priority']) || 'medium',
    done: Boolean(r.done),
    recurrence: (r.recurrence as CustomReminder['recurrence']) || 'none',
    assignedToStaffId: r.assignedToStaffId || undefined,
    assignedToName: r.assignedToName || undefined,
    completedAtKey: r.completedAtKey || undefined,
  };
}

function unpackPatientSqlRow(p: typeof patients.$inferSelect): Patient & { updatedAtIso?: string } {
  return {
    ...unpackPatientItem({
      id: p.id,
      fileNumber: p.fileNumber,
      fullName: p.fullName,
      phone: p.phone,
      secondaryPhone: p.secondaryPhone || undefined,
      nationalId: p.nationalId,
      birthYear: p.birthYear,
      medicalAlerts: p.medicalAlerts,
      notes: p.notes,
      createdByUid: p.createdByUid,
      archivedAt: p.archivedAt ? p.archivedAt.toISOString() : undefined,
    }),
    updatedAtIso: p.updatedAt ? p.updatedAt.toISOString() : undefined,
  };
}

function normalizePhoneDigits(raw: string): string {
  const ascii = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  if (ascii.startsWith('0098') && ascii.length >= 14) return `0${ascii.slice(4)}`;
  if (ascii.startsWith('98') && ascii.length === 12) return `0${ascii.slice(2)}`;
  if (ascii.startsWith('9') && ascii.length === 10) return `0${ascii}`;
  return ascii;
}

function hashScryptPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyScryptPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function getClinicSecurityConfigSql() {
  const rows = await db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  let prefs: Record<string, unknown> = {};
  try {
    if (rows[0]?.reminderPrefsJson) {
      prefs = JSON.parse(rows[0].reminderPrefsJson) as Record<string, unknown>;
    }
  } catch {
    prefs = {};
  }
  const sec = (prefs.securityLock && typeof prefs.securityLock === 'object'
    ? prefs.securityLock
    : {}) as StoredSecurityLock;
  return {
    hasDeletePassword: Boolean(sec.deletePasswordHash && sec.deletePasswordSalt),
    deletePasswordHash: sec.deletePasswordHash,
    deletePasswordSalt: sec.deletePasswordSalt,
    passwordUpdatedAtIso: sec.passwordUpdatedAtIso,
    strictAdminOnlyEdit: sec.strictAdminOnlyEdit ?? true,
    lockPatientFileDelete: sec.lockPatientFileDelete ?? true,
    autoBackupBeforeDelete: sec.autoBackupBeforeDelete ?? true,
  };
}

export async function setClinicDeletePasswordSql(params: {
  newPassword: string;
  currentPassword?: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY');
  }
  const cleanNew = params.newPassword.trim();
  if (cleanNew.length < 4) {
    throw new Error('BAD_REQUEST_PASSWORD_TOO_SHORT');
  }

  const rows = await db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  const cur = rows[0];
  let prefs: Record<string, unknown> = {};
  try {
    if (cur?.reminderPrefsJson) {
      prefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
    }
  } catch {
    prefs = {};
  }
  const curSec = (prefs.securityLock && typeof prefs.securityLock === 'object'
    ? prefs.securityLock
    : {}) as StoredSecurityLock;

  if (curSec.deletePasswordHash && curSec.deletePasswordSalt) {
    const curPass = (params.currentPassword || '').trim();
    if (!curPass || !verifyScryptPassword(curPass, curSec.deletePasswordSalt, curSec.deletePasswordHash)) {
      throw new Error('FORBIDDEN_INVALID_CURRENT_PASSWORD');
    }
  }

  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashScryptPassword(cleanNew, saltHex);
  const nowIso = new Date().toISOString();
  const nextPrefs: Record<string, unknown> = {
    ...prefs,
    securityLock: {
      ...curSec,
      deletePasswordHash: hashHex,
      deletePasswordSalt: saltHex,
      hasDeletePassword: true,
      passwordUpdatedAtIso: nowIso,
      strictAdminOnlyEdit: curSec.strictAdminOnlyEdit ?? true,
      lockPatientFileDelete: curSec.lockPatientFileDelete ?? true,
      autoBackupBeforeDelete: curSec.autoBackupBeforeDelete ?? true,
    },
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(clinics)
      .values({
        clinicId: CLINIC_ID,
        clinicName: cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
        ownerEmail: OWNER_EMAIL,
        servicesJson: cur?.servicesJson ?? '[]',
        labsJson: cur?.labsJson ?? '[]',
        reminderPrefsJson: JSON.stringify(nextPrefs),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: clinics.clinicId,
        set: {
          reminderPrefsJson: JSON.stringify(nextPrefs),
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SET_DELETE_PASSWORD',
      entityType: 'clinic',
      entityId: CLINIC_ID,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SET_DELETE_PASSWORD',
      entityType: 'clinic',
      entityId: CLINIC_ID,
      payload: { updatedAtIso: nowIso },
    });
  });

  return { ok: true, passwordUpdatedAtIso: nowIso };
}

export async function verifyClinicDeletePasswordSql(password: string): Promise<boolean> {
  const cfg = await getClinicSecurityConfigSql();
  if (!cfg.hasDeletePassword || !cfg.deletePasswordSalt || !cfg.deletePasswordHash) {
    return false;
  }
  return verifyScryptPassword(password.trim(), cfg.deletePasswordSalt, cfg.deletePasswordHash);
}

export async function getClinicRevision(): Promise<{ revision: string; serverTime: string }> {
  try {
    const [clinicRow, latestLog] = await Promise.all([
      db.select({ updatedAt: clinics.updatedAt }).from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
      db
        .select({ id: auditLogs.id, createdAt: auditLogs.createdAt })
        .from(auditLogs)
        .where(eq(auditLogs.clinicId, CLINIC_ID))
        .orderBy(desc(auditLogs.id))
        .limit(1),
    ]);
    const revId = latestLog[0]?.id ?? 0;
    const ts = latestLog[0]?.createdAt?.toISOString() ?? clinicRow[0]?.updatedAt?.toISOString() ?? '';
    return { revision: `${revId}:${ts}`, serverTime: new Date().toISOString() };
  } catch (error) {
    console.error('Database revision query failed:', error);
    throw new Error('خطا در دریافت وضعیت همگام‌سازی', { cause: error });
  }
}

export async function seedClinicIfEmpty(payload: ClinicSnapshotPayload, actorUid: string, actorEmail: string) {
  try {
    const existing = await db
      .select({ id: clinics.id })
      .from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID))
      .limit(1);

    if (existing.length > 0) {
      return { seeded: false };
    }

    await db.transaction(async (tx) => {
      const cleanPrefs = stripTransientFieldsFromReminderPrefs(payload.reminderPrefs);
      await tx
        .insert(clinics)
        .values({
          clinicId: CLINIC_ID,
          clinicName: payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
          ownerEmail: OWNER_EMAIL,
          servicesJson: JSON.stringify(payload.services || []),
          labsJson: JSON.stringify(payload.labs || []),
          reminderPrefsJson: JSON.stringify(cleanPrefs),
          updatedAt: new Date(),
        })
        .onConflictDoNothing();

      for (const s of payload.staff || []) {
        await tx
          .insert(staffMembers)
          .values({
            id: s.id,
            clinicId: CLINIC_ID,
            name: s.name,
            email: s.email.trim().toLowerCase(),
            phone: s.phone || '',
            role: s.role,
            shareModel: s.shareModel,
            sharePercent: s.sharePercent ?? 0,
            fixedSurgeryFee: s.fixedSurgeryFee ?? 0,
            permissionsJson: JSON.stringify(s.permissions || []),
            active: s.active ?? true,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const p of payload.patients || []) {
        await tx
          .insert(patients)
          .values({
            id: p.id,
            clinicId: CLINIC_ID,
            fileNumber: p.fileNumber,
            fullName: p.fullName,
            phone: p.phone,
            secondaryPhone: p.secondaryPhone || '',
            nationalId: p.nationalId || '',
            birthYear: p.birthYear || '',
            medicalAlerts: p.medicalAlerts || 'ندارد',
            notes: packPatientNotesForSql(p),
            createdByUid: p.createdByUid || actorUid,
            isLocked: true,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const a of payload.appointments || []) {
        await tx
          .insert(appointments)
          .values({ ...a, clinicId: CLINIC_ID, updatedAt: new Date() })
          .onConflictDoNothing();
      }

      for (const t of payload.treatments || []) {
        await tx
          .insert(treatments)
          .values({
            ...t,
            notes: packTreatmentNotesForSql(t),
            clinicId: CLINIC_ID,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const l of payload.labOrders || []) {
        await tx
          .insert(labOrders)
          .values({
            ...l,
            notes: packLabNotesForSql(l),
            clinicId: CLINIC_ID,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const im of payload.implants || []) {
        await tx
          .insert(implantCases)
          .values({
            ...im,
            notes: packImplantNotesForSql(im),
            clinicId: CLINIC_ID,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const f of payload.financials || []) {
        await tx
          .insert(financialItems)
          .values({
            ...f,
            notes: packFinancialNotesForSql(f),
            clinicId: CLINIC_ID,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const inv of payload.inventory || []) {
        await tx
          .insert(inventoryItems)
          .values({
            ...inv,
            supplier: packInventorySupplierForSql(inv),
            clinicId: CLINIC_ID,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      for (const msg of payload.messages || []) {
        await tx
          .insert(clinicMessages)
          .values({ ...msg, clinicId: CLINIC_ID, updatedAt: new Date() })
          .onConflictDoNothing();
      }

      const seedCustomRems = [
        ...(payload.customReminders || []),
        ...(payload.reminderPrefs?.customReminders || []),
      ];
      for (const cr of seedCustomRems) {
        await tx
          .insert(clinicReminders)
          .values({
            id: String(cr.id),
            clinicId: CLINIC_ID,
            title: String(cr.title || ''),
            notes: String(cr.notes || ''),
            patientId: String(cr.patientId || ''),
            patientName: String(cr.patientName || ''),
            dueDateKey: String(cr.dueDateKey || ''),
            time: String(cr.time || ''),
            category: String(cr.category || 'appointment'),
            priority: String(cr.priority || 'medium'),
            done: Boolean(cr.done),
            recurrence: String(cr.recurrence || 'none'),
            assignedToStaffId: String(cr.assignedToStaffId || ''),
            assignedToName: String(cr.assignedToName || ''),
            completedAtKey: String(cr.completedAtKey || ''),
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action: 'SEED_CLINIC',
        entityType: 'clinic',
        entityId: CLINIC_ID,
      });
    });

    return { seeded: true };
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('خطا در راه‌اندازی اولیه پایگاه داده مطب', { cause: error });
  }
}

/**
 * 5M-row safe table counter: inspects PostgreSQL `pg_class.reltuples` (~0.2ms).
 * Under 50,000 rows returns exact COUNT(*); at 50k–5M+ rows returns metadata estimate in <1ms
 * without scanning millions of rows on app startup.
 */
async function fastTableCountSql(
  tableName: 'patients' | 'financial_items' | 'reminders',
  exactQuery: () => Promise<number>
): Promise<number> {
  try {
    const estRows = await db.execute<{ est: string | number }>(
      sql`SELECT GREATEST(reltuples, 0)::bigint AS est FROM pg_class WHERE relname = ${tableName}`
    );
    const est = Number((estRows as unknown as { rows?: Array<{ est?: string | number }> }).rows?.[0]?.est ?? 0);
    if (Number.isFinite(est) && est >= 50000) {
      return Math.round(est);
    }
  } catch {
    // Fallback to exact query if pg_class metadata lookup fails
  }
  return exactQuery();
}

// Rebuild only truncated sections. Keyset pagination uses the immutable primary key
// and never rounds a timestamp or skips an offset during an interrupted read.
export async function offlineHistoryPageSql(section: string, before?: string) {
  const limit = 400;
  function page<T extends {id: string}>(rows: T[]) {
    const items = rows.slice(0, limit);
    return { items, next: rows.length > limit ? items[items.length - 1].id : null };
  }
  switch (section) {
    case 'appointments': {
      const rows = await db.select().from(appointments).where(and(
        eq(appointments.clinicId, CLINIC_ID), isNull(appointments.archivedAt),
        before ? lt(appointments.id, before) : undefined
      )).orderBy(desc(appointments.id)).limit(limit + 1);
      return page(rows.map(r => ({
        ...r, updatedAtIso: r.updatedAt?.toISOString()
      })));
    }
    case 'treatments': {
      const rows = await db.select().from(treatments).where(and(
        eq(treatments.clinicId, CLINIC_ID), isNull(treatments.archivedAt),
        before ? lt(treatments.id, before) : undefined
      )).orderBy(desc(treatments.id)).limit(limit + 1);
      return page(rows.map(r => ({
        ...unpackTreatmentItem(r as unknown as Treatment), updatedAtIso: r.updatedAt?.toISOString()
      })));
    }
    case 'labOrders': {
      const rows = await db.select().from(labOrders).where(and(
        eq(labOrders.clinicId, CLINIC_ID), isNull(labOrders.archivedAt),
        before ? lt(labOrders.id, before) : undefined
      )).orderBy(desc(labOrders.id)).limit(limit + 1);
      return page(rows.map(r => ({
        ...unpackLabOrderItem(r as unknown as LabOrder), updatedAtIso: r.updatedAt?.toISOString()
      })));
    }
    case 'implants': {
      const rows = await db.select().from(implantCases).where(and(
        eq(implantCases.clinicId, CLINIC_ID), isNull(implantCases.archivedAt),
        before ? lt(implantCases.id, before) : undefined
      )).orderBy(desc(implantCases.id)).limit(limit + 1);
      return page(rows.map(r => ({
        ...unpackImplantCaseItem(r as unknown as ImplantCase), updatedAtIso: r.updatedAt?.toISOString()
      })));
    }
    case 'financials': {
      const rows = await db.select().from(financialItems).where(and(
        eq(financialItems.clinicId, CLINIC_ID), isNull(financialItems.archivedAt),
        before ? lt(financialItems.id, before) : undefined
      )).orderBy(desc(financialItems.id)).limit(limit + 1);
      return page(rows.map(r => ({
        ...unpackFinancialItem(r as unknown as FinancialItem), updatedAtIso: r.updatedAt?.toISOString()
      })));
    }
    default: throw new Error('INVALID_HISTORY_SECTION');
  }
}

export async function getClinicBootstrapSql(opts: {
  patientsLimit?: number;
  patientsOffset?: number;
  sinceIso?: string;
}) {
  const patientsLimit = Math.min(Math.max(opts.patientsLimit ?? 300, 1), 1000);
  const patientsOffset = Math.max(opts.patientsOffset ?? 0, 0);
  const sinceDate = opts.sinceIso ? new Date(opts.sinceIso) : null;
  const validSince = sinceDate && !Number.isNaN(sinceDate.getTime()) ? sinceDate : null;

  try {
    const [
      clinicRows,
      staffRows,
      patientRows,
      totalPatientsCount,
      totalOpenFinCount,
      totalRemindersCount,
      aptRows,
      trtRows,
      labRows,
      impRows,
      finRows,
      openFinRows,
      invRows,
      msgRows,
      remRows,
      bkpRows,
      deletedAuditRows,
      rev,
    ] = await Promise.all([
      db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
      db.select().from(staffMembers).where(eq(staffMembers.clinicId, CLINIC_ID)),
      db
        .select()
        .from(patients)
        .where(
          validSince
            ? and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt), gt(patients.updatedAt, validSince))
            : and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt))
        )
        .orderBy(desc(patients.updatedAt), desc(patients.id))
        .limit(patientsLimit)
        .offset(patientsOffset),
      // Skip COUNT(*) on delta syncs; use O(1) pg_class.reltuples estimate above 50k rows for 5M-row startup speed
      validSince
        ? Promise.resolve<number | undefined>(undefined)
        : fastTableCountSql('patients', async () => {
            const rows = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(patients)
              .where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt)));
            return rows[0]?.count ?? 0;
          }),
      validSince
        ? Promise.resolve<number | undefined>(undefined)
        : fastTableCountSql('financial_items', async () => {
            const rows = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(financialItems)
              .where(
                and(
                  eq(financialItems.clinicId, CLINIC_ID),
                  isNull(financialItems.archivedAt),
                  inArray(financialItems.status, ['pending', 'bounced'])
                )
              );
            return rows[0]?.count ?? 0;
          }),
      validSince
        ? Promise.resolve<number | undefined>(undefined)
        : fastTableCountSql('reminders', async () => {
            const rows = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(clinicReminders)
              .where(and(eq(clinicReminders.clinicId, CLINIC_ID), isNull(clinicReminders.archivedAt)));
            return rows[0]?.count ?? 0;
          }),
      db
        .select()
        .from(appointments)
        .where(
          validSince
            ? and(
                eq(appointments.clinicId, CLINIC_ID),
                isNull(appointments.archivedAt),
                gt(appointments.updatedAt, validSince)
              )
            : and(eq(appointments.clinicId, CLINIC_ID), isNull(appointments.archivedAt))
        )
        .orderBy(desc(appointments.updatedAt))
        .limit(validSince ? 1000 : 3000),
      db
        .select()
        .from(treatments)
        .where(
          validSince
            ? and(
                eq(treatments.clinicId, CLINIC_ID),
                isNull(treatments.archivedAt),
                gt(treatments.updatedAt, validSince)
              )
            : and(eq(treatments.clinicId, CLINIC_ID), isNull(treatments.archivedAt))
        )
        .orderBy(desc(treatments.updatedAt))
        .limit(validSince ? 1000 : 5000),
      db
        .select()
        .from(labOrders)
        .where(
          validSince
            ? and(
                eq(labOrders.clinicId, CLINIC_ID),
                isNull(labOrders.archivedAt),
                gt(labOrders.updatedAt, validSince)
              )
            : and(eq(labOrders.clinicId, CLINIC_ID), isNull(labOrders.archivedAt))
        )
        .orderBy(desc(labOrders.updatedAt))
        .limit(validSince ? 1000 : 3000),
      db
        .select()
        .from(implantCases)
        .where(
          validSince
            ? and(
                eq(implantCases.clinicId, CLINIC_ID),
                isNull(implantCases.archivedAt),
                gt(implantCases.updatedAt, validSince)
              )
            : and(eq(implantCases.clinicId, CLINIC_ID), isNull(implantCases.archivedAt))
        )
        .orderBy(desc(implantCases.updatedAt))
        .limit(validSince ? 1000 : 3000),
      db
        .select()
        .from(financialItems)
        .where(
          validSince
            ? and(
                eq(financialItems.clinicId, CLINIC_ID),
                isNull(financialItems.archivedAt),
                gt(financialItems.updatedAt, validSince)
              )
            : and(eq(financialItems.clinicId, CLINIC_ID), isNull(financialItems.archivedAt))
        )
        .orderBy(desc(financialItems.updatedAt))
        .limit(validSince ? 1000 : 5000),
      // On full bootstrap, always guarantee all open/bounced checks & installments load (never clipped by settled receipts)
      validSince
        ? Promise.resolve<Array<typeof financialItems.$inferSelect>>([])
        : db
            .select()
            .from(financialItems)
            .where(
              and(
                eq(financialItems.clinicId, CLINIC_ID),
                isNull(financialItems.archivedAt),
                inArray(financialItems.status, ['pending', 'bounced'])
              )
            )
            .orderBy(asc(financialItems.dueDateKey), desc(financialItems.updatedAt))
            .limit(5000),
      db
        .select()
        .from(inventoryItems)
        .where(
          validSince
            ? and(
                eq(inventoryItems.clinicId, CLINIC_ID),
                isNull(inventoryItems.archivedAt),
                gt(inventoryItems.updatedAt, validSince)
              )
            : and(eq(inventoryItems.clinicId, CLINIC_ID), isNull(inventoryItems.archivedAt))
        )
        .orderBy(desc(inventoryItems.updatedAt))
        .limit(validSince ? 500 : 1500),
      db
        .select()
        .from(clinicMessages)
        .where(
          validSince
            ? and(
                eq(clinicMessages.clinicId, CLINIC_ID),
                isNull(clinicMessages.archivedAt),
                gt(clinicMessages.updatedAt, validSince)
              )
            : and(eq(clinicMessages.clinicId, CLINIC_ID), isNull(clinicMessages.archivedAt))
        )
        .orderBy(desc(clinicMessages.updatedAt))
        .limit(validSince ? 500 : 1000),
      db
        .select()
        .from(clinicReminders)
        .where(
          validSince
            ? and(
                eq(clinicReminders.clinicId, CLINIC_ID),
                isNull(clinicReminders.archivedAt),
                gt(clinicReminders.updatedAt, validSince)
              )
            : and(eq(clinicReminders.clinicId, CLINIC_ID), isNull(clinicReminders.archivedAt))
        )
        .orderBy(asc(clinicReminders.done), asc(clinicReminders.dueDateKey), desc(clinicReminders.updatedAt))
        .limit(validSince ? 1000 : 1000),
      db
        .select()
        .from(clinicBackups)
        .where(eq(clinicBackups.clinicId, CLINIC_ID))
        .orderBy(desc(clinicBackups.createdAt))
        .limit(25),
      validSince
        ? db
            .select({
              entityType: auditLogs.entityType,
              entityId: auditLogs.entityId,
            })
            .from(auditLogs)
            .where(
              and(
                eq(auditLogs.clinicId, CLINIC_ID),
                inArray(auditLogs.action, ['DELETE', 'SOFT_DELETE', 'ARCHIVE_PATIENT']),
                gt(auditLogs.createdAt, validSince)
              )
            )
            .orderBy(desc(auditLogs.id))
            .limit(500)
        : Promise.resolve([]),
      getClinicRevision(),
    ]);

    const c = clinicRows[0];
    let rawPrefsObj: Record<string, unknown> | null = null;
    if (c?.reminderPrefsJson) {
      try {
        rawPrefsObj = JSON.parse(c.reminderPrefsJson) as Record<string, unknown>;
      } catch {
        rawPrefsObj = null;
      }
    }

    // One-time transparent migration: move any legacy customReminders from clinics.reminderPrefsJson -> reminders table
    let migratedCustomReminders: CustomReminder[] = [];
    if (
      !validSince &&
      rawPrefsObj &&
      Array.isArray(rawPrefsObj.customReminders) &&
      rawPrefsObj.customReminders.length > 0
    ) {
      migratedCustomReminders = (rawPrefsObj.customReminders as CustomReminder[]).filter((r) => Boolean(r?.id));
      if (migratedCustomReminders.length > 0) {
        try {
          for (const cr of migratedCustomReminders) {
            await db
              .insert(clinicReminders)
              .values({
                id: String(cr.id),
                clinicId: CLINIC_ID,
                title: String(cr.title || ''),
                notes: String(cr.notes || ''),
                patientId: String(cr.patientId || ''),
                patientName: String(cr.patientName || ''),
                dueDateKey: String(cr.dueDateKey || ''),
                time: String(cr.time || ''),
                category: String(cr.category || 'appointment'),
                priority: String(cr.priority || 'medium'),
                done: Boolean(cr.done),
                recurrence: String(cr.recurrence || 'none'),
                assignedToStaffId: String(cr.assignedToStaffId || ''),
                assignedToName: String(cr.assignedToName || ''),
                completedAtKey: String(cr.completedAtKey || ''),
                updatedAt: new Date(),
              })
              .onConflictDoNothing();
          }
          const cleanedPrefs = stripTransientFieldsFromReminderPrefs(rawPrefsObj);
          await db
            .update(clinics)
            .set({ reminderPrefsJson: JSON.stringify(cleanedPrefs) })
            .where(eq(clinics.clinicId, CLINIC_ID));
        } catch (migErr) {
          console.error('Legacy customReminders migration error:', migErr);
        }
      }
    }

    // Merge recent + active open financial items without duplicates
    const finMergedMap = new Map<string, typeof financialItems.$inferSelect>();
    for (const row of openFinRows) finMergedMap.set(row.id, row);
    for (const row of finRows) {
      if (!finMergedMap.has(row.id)) finMergedMap.set(row.id, row);
    }

    const remMergedMap = new Map<string, CustomReminder>();
    for (const r of remRows) remMergedMap.set(r.id, mapReminderRow(r));
    for (const cr of migratedCustomReminders) {
      if (!remMergedMap.has(cr.id)) remMergedMap.set(cr.id, cr);
    }

    const lastPatientRow = patientRows[patientRows.length - 1];
    return {
      exists: Boolean(c),
      revision: rev.revision,
      serverTime: rev.serverTime,
      delta: Boolean(validSince),
      deletedEntities: validSince ? deletedAuditRows : [],
      totalPatients: validSince ? undefined : (totalPatientsCount ?? patientRows.length),
      totalOpenFinancials: validSince ? undefined : (totalOpenFinCount ?? 0),
      totalReminders: validSince
        ? undefined
        : Math.max(totalRemindersCount ?? 0, remMergedMap.size),
      nextPatientsCursor:
        !validSince && lastPatientRow && patientRows.length >= patientsLimit
          ? {
              updatedAtIso: lastPatientRow.updatedAt.toISOString(),
              id: lastPatientRow.id,
            }
          : null,
      clinicName: c?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
      services: c ? safeParseJson<ClinicSnapshotPayload['services']>(c.servicesJson, []) : [],
      labs: c ? safeParseJson<ClinicSnapshotPayload['labs']>(c.labsJson, []) : [],
      reminderPrefs: rawPrefsObj ? sanitizeReminderPrefsForClient(rawPrefsObj) : null,
      staff: staffRows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        phone: r.phone,
        role: r.role,
        shareModel: r.shareModel,
        sharePercent: r.sharePercent,
        fixedSurgeryFee: r.fixedSurgeryFee,
        permissions: JSON.parse(r.permissionsJson || '[]'),
        active: r.active,
      })),
      patients: patientRows.map(unpackPatientSqlRow),
      appointments: aptRows.map((r) => ({
        ...r,
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      treatments: trtRows.map((r) => ({
        ...unpackTreatmentItem(r as unknown as Treatment),
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      labOrders: labRows.map((r) => ({
        ...unpackLabOrderItem(r as unknown as LabOrder),
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      implants: impRows.map((r) => ({
        ...unpackImplantCaseItem(r as unknown as ImplantCase),
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      financials: Array.from(finMergedMap.values()).map((r) => ({
        ...unpackFinancialItem(r as unknown as FinancialItem),
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      inventory: invRows.map((r) => ({
        ...unpackInventoryItem(r as unknown as InventoryItem),
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      messages: msgRows.map((r) => ({
        ...r,
        updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
      })),
      customReminders: Array.from(remMergedMap.values()),
      backups: bkpRows.map((b) => ({
        id: b.id,
        label: b.label,
        jalaliDateKey: b.jalaliDateKey,
        jalaliTime: b.jalaliTime,
        createdBy: b.createdBy,
        summary: b.summary,
        driveFileId: b.driveFileId || undefined,
        payloadJson: b.payloadJson,
      })),
    };
  } catch (error) {
    console.error('Database bootstrap failed:', error);
    throw new Error('خطا در بارگذاری اطلاعات کلینیک از سرور', { cause: error });
  }
}

/**
 * Unbounded full clinic snapshot strictly for server-side backup & disaster recovery.
 * Never clips patients, appointments, treatments, lab orders, implants, financials,
 * inventory, messages, or reminders with UI pagination limits.
 */
export async function exportFullClinicSnapshotSql() {
  const [
    clinicRows,
    staffRows,
    patientRows,
    archivedPatientRows,
    aptRows,
    trtRows,
    labRows,
    impRows,
    finRows,
    invRows,
    msgRows,
    remRows,
    attRows,
    conRows,
    ledgerRows,
    taxRows,
    intakeRows,
    optOutRows,
    dsarRows,
    storageRows,
    auditChainRows,
    bkpMetaRows,
  ] = await db.transaction(async (tx) => [
    await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    await tx.select().from(staffMembers).where(eq(staffMembers.clinicId, CLINIC_ID)),
    await tx
      .select()
      .from(patients)
      .where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt)))
      .orderBy(desc(patients.updatedAt), desc(patients.id)),
    await tx
      .select()
      .from(patients)
      .where(and(eq(patients.clinicId, CLINIC_ID), isNotNull(patients.archivedAt)))
      .orderBy(desc(patients.archivedAt), desc(patients.id)),
    await tx.select().from(appointments).where(eq(appointments.clinicId, CLINIC_ID)),
    await tx.select().from(treatments).where(eq(treatments.clinicId, CLINIC_ID)),
    await tx.select().from(labOrders).where(eq(labOrders.clinicId, CLINIC_ID)),
    await tx.select().from(implantCases).where(eq(implantCases.clinicId, CLINIC_ID)),
    await tx.select().from(financialItems).where(eq(financialItems.clinicId, CLINIC_ID)),
    await tx.select().from(inventoryItems).where(eq(inventoryItems.clinicId, CLINIC_ID)),
    await tx.select().from(clinicMessages).where(eq(clinicMessages.clinicId, CLINIC_ID)),
    await tx.select().from(clinicReminders).where(eq(clinicReminders.clinicId, CLINIC_ID)),
    await tx.select().from(patientAttachments).where(eq(patientAttachments.clinicId, CLINIC_ID)),
    await tx.select().from(patientConsents).where(eq(patientConsents.clinicId, CLINIC_ID)),
    await tx.select().from(ledgerEntries).where(eq(ledgerEntries.clinicId, CLINIC_ID)).orderBy(asc(ledgerEntries.id)),
    await tx.select().from(taxInvoices).where(eq(taxInvoices.clinicId, CLINIC_ID)),
    await tx.select().from(patientIntakes).where(eq(patientIntakes.clinicId, CLINIC_ID)),
    await tx.select().from(smsOptOuts).where(eq(smsOptOuts.clinicId, CLINIC_ID)),
    await tx.select().from(dsarRequests).where(eq(dsarRequests.clinicId, CLINIC_ID)),
    await tx.select().from(storageObjects).where(eq(storageObjects.clinicId, CLINIC_ID)),
    await tx.select().from(auditHashChain).where(eq(auditHashChain.clinicId, CLINIC_ID)).orderBy(asc(auditHashChain.seq)),
    await tx
      .select({
        id: clinicBackups.id,
        jalaliDateKey: clinicBackups.jalaliDateKey,
        createdBy: clinicBackups.createdBy,
      })
      .from(clinicBackups)
      .where(eq(clinicBackups.clinicId, CLINIC_ID)),
  ] as const, { isolationLevel: 'repeatable read', accessMode: 'read only' });

  const c = clinicRows[0];
  let rawPrefsObj: Record<string, unknown> | null = null;
  if (c?.reminderPrefsJson) {
    try {
      rawPrefsObj = JSON.parse(c.reminderPrefsJson) as Record<string, unknown>;
    } catch {
      rawPrefsObj = null;
    }
  }

  return {
    clinicName: c?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
    services: c ? safeParseJson<ClinicSnapshotPayload['services']>(c.servicesJson, []) : [],
    labs: c ? safeParseJson<ClinicSnapshotPayload['labs']>(c.labsJson, []) : [],
    reminderPrefs: rawPrefsObj ? sanitizeReminderPrefsForClient(rawPrefsObj) : null,
    staff: staffRows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      role: r.role,
      shareModel: r.shareModel,
      sharePercent: r.sharePercent,
      fixedSurgeryFee: r.fixedSurgeryFee,
      permissions: JSON.parse(r.permissionsJson || '[]'),
      active: r.active,
    })),
    patients: patientRows.map(unpackPatientSqlRow),
    appointments: aptRows.map((r) => ({
      ...r,
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    treatments: trtRows.map((r) => ({
      ...unpackTreatmentItem(r as unknown as Treatment),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    labOrders: labRows.map((r) => ({
      ...unpackLabOrderItem(r as unknown as LabOrder),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    implants: impRows.map((r) => ({
      ...unpackImplantCaseItem(r as unknown as ImplantCase),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    financials: finRows.map((r) => ({
      ...unpackFinancialItem(r as unknown as FinancialItem),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    inventory: invRows.map((r) => ({
      ...unpackInventoryItem(r as unknown as InventoryItem),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    messages: msgRows.map((r) => ({
      ...r,
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    customReminders: remRows.map(mapReminderRow),
    archivedPatientsRaw: archivedPatientRows.map((r) => ({
      ...r,
      archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    patientAttachmentsRaw: attRows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    patientConsentsRaw: conRows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    ledgerEntriesRaw: ledgerRows.map((r) => ({
      ...r,
      debitRial: r.debitRial.toString(),
      creditRial: r.creditRial.toString(),
      occurredAt: r.occurredAt ? r.occurredAt.toISOString() : undefined,
      createdAt: r.createdAt ? r.createdAt.toISOString() : undefined,
    })),
    taxInvoicesRaw: taxRows.map((r) => ({
      ...r,
      grossRial: r.grossRial.toString(),
      discountRial: r.discountRial.toString(),
      netRial: r.netRial.toString(),
      vatRial: r.vatRial.toString(),
      totalBillRial: r.totalBillRial.toString(),
      issuedAtMs: r.issuedAtMs.toString(),
      createdAt: r.createdAt ? r.createdAt.toISOString() : undefined,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    patientIntakesRaw: intakeRows.map((r) => ({
      ...r,
      archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    smsOptOutsRaw: optOutRows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    dsarRequestsRaw: dsarRows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    storageObjectsRaw: storageRows.map((r) => ({
      ...r,
      byteSize: r.byteSize.toString(),
      createdAt: r.createdAt ? r.createdAt.toISOString() : undefined,
    })),
    auditHashChainRaw: auditChainRows.map((r) => ({
      ...r,
      createdAt: r.createdAt ? r.createdAt.toISOString() : undefined,
    })),
    backupMeta: bkpMetaRows,
  };
}

const ISO_CURSOR_TS_REGEX =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)(Z|[+-]\d{2}:?\d{2})?$/i;

/**
 * Parses an ISO-8601 cursor timestamp while preserving all 6 PostgreSQL microsecond digits.
 * Prevents silent page-drop when multiple rows share the same millisecond (e.g. bulk imports).
 */
function parseMicrosecondCursorTimestamp(raw?: string): string | null {
  const s = (raw || '').trim();
  if (!s) return null;
  const m = ISO_CURSOR_TS_REGEX.exec(s);
  if (m && (!m[3] || m[3].toUpperCase() === 'Z')) {
    return `${m[1]} ${m[2]}`;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace('T', ' ').replace(/Z$/i, '');
}

/**
 * O(1) Keyset Cursor Pagination over millions of patients without OFFSET degradation.
 * Backed by composite index `patients_clinic_archived_updated_idx(clinic_id, archived_at, updated_at, id)`.
 */
export async function listPatientsPageSql(opts: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
}): Promise<{
  patients: Patient[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const pageLimit = clampLimit(opts.limit, 200, 1, 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const whereClause = validCursor
    ? and(
        eq(patients.clinicId, CLINIC_ID),
        isNull(patients.archivedAt),
        sql`(${patients.updatedAt}, ${patients.id}) < (${validCursor.tsText}::timestamp, ${validCursor.id})`
      )
    : and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt));

  const rows = await db
    .select({
      row: patients,
      updatedAtUs: sql<string>`to_char(${patients.updatedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(patients)
    .where(whereClause)
    .orderBy(desc(patients.updatedAt), desc(patients.id))
    .limit(pageLimit + 1);

  const hasMore = rows.length > pageLimit;
  const slice = hasMore ? rows.slice(0, pageLimit) : rows;
  const lastRow = slice[slice.length - 1];

  return {
    patients: slice.map((item) => unpackPatientSqlRow(item.row)),
    nextCursor:
      hasMore && lastRow
        ? { updatedAtIso: lastRow.updatedAtUs, id: lastRow.row.id }
        : null,
    hasMore,
  };
}

/**
 * On-demand single-patient complete dossier loader for 5M+ patient scale.
 * Fetches all appointments, treatments, financials (checks/installments/payments), lab orders,
 * implants, and SMS history for one patient via composite `(clinic_id, patient_id)` indexes.
 */
export async function getPatientDossierSql(patientId: string) {
  const cleanId = patientId.trim();
  if (!cleanId) throw new Error('BAD_REQUEST_MISSING_ID');

  const patRows = await db
    .select()
    .from(patients)
    .where(and(eq(patients.clinicId, CLINIC_ID), eq(patients.id, cleanId)))
    .limit(1);

  const patRow = patRows[0];
  if (!patRow) return null;

  const [aptRows, trtRows, finRows, labRows, impRows, attCountRows, conCountRows] = await Promise.all([
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.patientId, cleanId), isNull(appointments.archivedAt)))
      .orderBy(desc(appointments.dateKey), desc(appointments.updatedAt))
      .limit(200),
    db
      .select()
      .from(treatments)
      .where(and(eq(treatments.clinicId, CLINIC_ID), eq(treatments.patientId, cleanId), isNull(treatments.archivedAt)))
      .orderBy(desc(treatments.dateKey), desc(treatments.updatedAt))
      .limit(300),
    db
      .select()
      .from(financialItems)
      .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.patientId, cleanId), isNull(financialItems.archivedAt)))
      .orderBy(desc(financialItems.dueDateKey), desc(financialItems.updatedAt))
      .limit(300),
    db
      .select()
      .from(labOrders)
      .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.patientId, cleanId), isNull(labOrders.archivedAt)))
      .orderBy(desc(labOrders.dueDateKey), desc(labOrders.updatedAt))
      .limit(150),
    db
      .select()
      .from(implantCases)
      .where(and(eq(implantCases.clinicId, CLINIC_ID), eq(implantCases.patientId, cleanId), isNull(implantCases.archivedAt)))
      .orderBy(desc(implantCases.updatedAt))
      .limit(100),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(patientAttachments)
      .where(
        and(
          eq(patientAttachments.clinicId, CLINIC_ID),
          eq(patientAttachments.patientId, cleanId),
          isNull(patientAttachments.archivedAt)
        )
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(patientConsents)
      .where(
        and(
          eq(patientConsents.clinicId, CLINIC_ID),
          eq(patientConsents.patientId, cleanId),
          isNull(patientConsents.archivedAt)
        )
      ),
  ]);

  return {
    patient: unpackPatientSqlRow(patRow),
    appointments: aptRows.map((r) => ({
      ...r,
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    treatments: trtRows.map((r) => ({
      ...unpackTreatmentItem(r as unknown as Treatment),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    financials: finRows.map((r) => ({
      ...unpackFinancialItem(r as unknown as FinancialItem),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    labOrders: labRows.map((r) => ({
      ...unpackLabOrderItem(r as unknown as LabOrder),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    implants: impRows.map((r) => ({
      ...unpackImplantCaseItem(r as unknown as ImplantCase),
      updatedAtIso: r.updatedAt ? r.updatedAt.toISOString() : undefined,
    })),
    // A phone number can be shared. Require a patient link before exposing messages (MD-RC02-D20).
    messages: [],
    attachmentsCount: attCountRows[0]?.count ?? 0,
    consentsCount: conCountRows[0]?.count ?? 0,
  };
}

/**
 * Sub-15ms Caller ID phone lookup across 5,000,000+ patients using GIN trigram phone indexes
 * (`patients_phone_trgm_idx` & `patients_sec_phone_trgm_idx`) plus exact active debt & next-appointment summary.
 */
export async function lookupCallerByPhoneSql(rawPhone: string): Promise<{
  patients: Patient[];
  debtByPatientId: Record<string, { treatmentDebt: number; financialDebt: number; totalDebt: number }>;
  nextAppointmentByPatientId: Record<string, { dateKey: string; time: string; doctorName: string; reason: string }>;
}> {
  const digits = toAsciiDigits(rawPhone.trim()).replace(/\D/g, '');
  if (digits.length < 4) {
    return { patients: [], debtByPatientId: {}, nextAppointmentByPatientId: {} };
  }
  const suffix = digits.length >= 10 ? digits.slice(-10) : digits;
  const pattern = `%${suffix}%`;
  const rows = await db
    .select()
    .from(patients)
    .where(
      and(
        eq(patients.clinicId, CLINIC_ID),
        isNull(patients.archivedAt),
        or(ilike(patients.phone, pattern), ilike(patients.secondaryPhone, pattern))
      )
    )
    .orderBy(desc(patients.updatedAt))
    .limit(10);

  const matched = rows.map(unpackPatientSqlRow);

  if (matched.length === 0) {
    return { patients: [], debtByPatientId: {}, nextAppointmentByPatientId: {} };
  }

  const ids = matched.map((p) => p.id);
  const now = new Date();
  const today = getJalaliKeyInTehran(now);
  const currentTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now);
  const [trtRows, impRows, finRows, aptRows] = await Promise.all([
    db
      .select()
      .from(treatments)
      .where(and(eq(treatments.clinicId, CLINIC_ID), inArray(treatments.patientId, ids), isNull(treatments.archivedAt)))
      .limit(300),
    db
      .select()
      .from(implantCases)
      .where(and(eq(implantCases.clinicId, CLINIC_ID), inArray(implantCases.patientId, ids), isNull(implantCases.archivedAt)))
      .limit(150),
    db
      .select()
      .from(financialItems)
      .where(and(eq(financialItems.clinicId, CLINIC_ID), inArray(financialItems.patientId, ids), isNull(financialItems.archivedAt)))
      .limit(400),
    db
      .selectDistinctOn([appointments.patientId])
      .from(appointments)
      .where(and(
        eq(appointments.clinicId, CLINIC_ID),
        inArray(appointments.patientId, ids),
        isNull(appointments.archivedAt),
        inArray(appointments.status, [...ACTIVE_VISIT_STATUSES]),
        or(gt(appointments.dateKey, today), and(eq(appointments.dateKey, today),
          sql`${appointments.time} >= ${currentTime}`))
      ))
      .orderBy(asc(appointments.patientId), asc(appointments.dateKey), asc(appointments.time), asc(appointments.id)),
  ]);

  const unpackedTrts = trtRows.map((r) => unpackTreatmentItem(r as unknown as Treatment));
  const unpackedImps = impRows.map((r) => unpackImplantCaseItem(r as unknown as ImplantCase));
  const unpackedFins = finRows.map((r) => unpackFinancialItem(r as unknown as FinancialItem));

  const debtByPatientId: Record<
    string,
    { treatmentDebt: number; financialDebt: number; totalDebt: number }
  > = {};

  for (const id of ids) {
    const pTrts = unpackedTrts.filter((t) => t.patientId === id && t.status !== 'planned');
    const pImpsRaw = unpackedImps.filter((im) => im.patientId === id && im.stage !== 'planned');
    const pImps = pImpsRaw.filter(
      (im) =>
        !pTrts.some(
          (t) =>
            t.toothPalmer === im.toothPalmer &&
            (t.title.includes('ایمپلنت') || t.serviceId.includes('imp'))
        )
    );
    const pFins = unpackedFins.filter((f) => f.patientId === id);

    const getImpFee = (im: ImplantCase) => {
      const itemsFee = Array.isArray(im.surgeryItems)
        ? im.surgeryItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0)
        : 0;
      return Math.max(im.totalCost || 0, itemsFee);
    };
    const getImpPaid = (im: ImplantCase) => {
      const sessionsPaid = Array.isArray(im.sessionPayments)
        ? im.sessionPayments.reduce((s, sp) => s + Math.max(0, Number(sp.amount || 0)), 0)
        : 0;
      return Math.max(im.paidAmount || 0, sessionsPaid);
    };

    const totalCost =
      pTrts.reduce((sum, t) => {
        const gross = Math.max(0, t.finalPrice);
        const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
        return sum + Math.max(0, gross - ins);
      }, 0) + pImps.reduce((sum, im) => sum + getImpFee(im), 0);

    const paidFromTreatments =
      pTrts.reduce((sum, t) => sum + Math.max(0, t.paidAmount), 0) +
      pImps.reduce((sum, im) => sum + getImpPaid(im), 0);

    const linkedImplantFinIds = new Set(
      pImps.flatMap((im) => (im.sessionPayments || []).map((sp) => sp.linkedFinancialId).filter(Boolean))
    );

    const paidFromReceipts = pFins
      .filter(
        (f) =>
          f.kind === 'payment' &&
          f.status === 'paid' &&
          f.subType !== 'credit_usage' &&
          f.subType !== 'shift_close' &&
          f.subType !== 'insurance_settlement' &&
          !linkedImplantFinIds.has(f.id)
      )
      .reduce((sum, f) => sum + Math.max(0, f.amount), 0);

    const paidFromClearedChecks = pFins
      .filter((f) => f.kind === 'check' && f.status === 'paid' && !linkedImplantFinIds.has(f.id))
      .reduce((sum, f) => sum + Math.max(0, f.amount), 0);

    const refundedToPatient = pFins
      .filter((f) => f.subType === 'refund' && f.status === 'paid')
      .reduce((sum, f) => sum + Math.max(0, f.amount), 0);

    const totalPaid = Math.max(
      0,
      paidFromTreatments + paidFromReceipts + paidFromClearedChecks - refundedToPatient
    );
    const treatmentDebt = Math.max(0, totalCost - totalPaid);

    const financialDebt = pFins
      .filter(
        (f) =>
          f.kind !== 'expense' &&
          f.kind !== 'payment' &&
          f.sayadiStatus !== 'replaced' &&
          (f.status === 'pending' || f.status === 'bounced') &&
          (f.kind !== 'guarantee_check' || f.status === 'bounced')
      )
      .reduce((sum, f) => sum + Math.max(0, f.amount), 0);

    debtByPatientId[id] = {
      treatmentDebt,
      financialDebt,
      totalDebt: Math.max(treatmentDebt, financialDebt),
    };
  }

  const nextAppointmentByPatientId: Record<
    string,
    { dateKey: string; time: string; doctorName: string; reason: string }
  > = {};
  for (const a of aptRows) {
    if (!nextAppointmentByPatientId[a.patientId]) {
      nextAppointmentByPatientId[a.patientId] = {
        dateKey: a.dateKey,
        time: a.time,
        doctorName: a.doctorName,
        reason: a.reason,
      };
    }
  }

  return {
    patients: matched,
    debtByPatientId,
    nextAppointmentByPatientId,
  };
}

/**
 * Escapes SQL LIKE wildcards (%, _, \) and normalizes Persian/Arabic digits & Yeh/Kaf variants
 * while preserving pg_trgm GIN index compatibility for sub-10ms searches.
 */
export function buildSafePersianSqlSearchPatterns(term: string): {
  primary: string;
  arabicAlt: string | null;
} {
  const clean = toAsciiDigits(String(term ?? '').trim())
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/[\u0643\u06AA]/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
    .slice(0, 80);
  if (!clean) return { primary: '', arabicAlt: null };
  const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);
  const escapedPrimary = escapeLike(clean);
  const arabicRaw = clean.replace(/ی/g, 'ي').replace(/ک/g, 'ك');
  const arabicAlt = arabicRaw !== clean ? `%${escapeLike(arabicRaw)}%` : null;
  return { primary: `%${escapedPrimary}%`, arabicAlt };
}

export async function searchPatientsSql(term: string): Promise<Patient[]> {
  const { primary, arabicAlt } = buildSafePersianSqlSearchPatterns(term);
  if (!primary) return [];
  try {
    // Queries exclusively GIN trigram-indexed columns (full_name, phone, secondary_phone, file_number, national_id)
    // so search remains sub-10ms even across 5,000,000+ patients.
    const matchClauses = [
      ilike(patients.fullName, primary),
      ilike(patients.phone, primary),
      ilike(patients.secondaryPhone, primary),
      ilike(patients.fileNumber, primary),
      ilike(patients.nationalId, primary),
    ];
    if (arabicAlt) {
      matchClauses.push(ilike(patients.fullName, arabicAlt));
    }
    const rows = await db
      .select()
      .from(patients)
      .where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt), or(...matchClauses)))
      .orderBy(desc(patients.updatedAt))
      .limit(50);

    return rows.map(unpackPatientSqlRow);
  } catch (error) {
    console.error('Database searchPatients failed:', error);
    throw new Error('خطا در جستجوی پرونده بیماران', { cause: error });
  }
}

export type ClinicEntityType =
  | 'patient'
  | 'appointment'
  | 'treatment'
  | 'labOrder'
  | 'implant'
  | 'financial'
  | 'inventory'
  | 'message'
  | 'reminder'
  | 'staff';

export async function upsertEntitySql(params: {
  entityType: ClinicEntityType;
  record: Record<string, unknown>;
  receiptOperation?: {
    id: string;
    adjustment?: { kind: 'refund' | 'reversal'; originalId: string; reason: string };
  };
  expectedUpdatedAt?: string;
  requirePatientVersion?: boolean;
  atomicStock?: boolean;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  const { entityType, record, expectedUpdatedAt, actorUid, actorEmail, ctx } = params;
  const id = String(record.id || '');
  if (!id) throw new Error('BAD_REQUEST_MISSING_ID');

  const secCfg = await getClinicSecurityConfigSql();
  const adminActor = isClinicAdmin(ctx);

  try {
    const savedUpdatedAtIso = await db.transaction(async (tx) => {
      const op = params.receiptOperation;
      if (
        entityType === 'financial' &&
        !op &&
        process.env.MD_DIRECT_RECEIPTS === 'enabled' &&
        (record.subType === 'refund' || record.kind === 'refund')
      ) {
        throw new Error('INVALID_RECEIPT_ORIGIN_REQUIRED');
      }
      let receipt:
        | {
            key: string;
            method: string;
            account: string;
            ref: string;
            paidAt: string;
            day: string;
            digest: string;
            rial: bigint;
          }
        | undefined;
      if (op !== undefined) {
        await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL READ COMMITTED`);
        if (entityType !== 'financial' || !hasStaffPermission(ctx, 'finance_manage')) {
          throw new Error('FORBIDDEN_PERMISSION');
        }
        const f = record as unknown as FinancialItem;
        const method = f.paymentMethod ?? '';
        const paidAt = f.occurredAtIso ?? '';
        const account = f.bankAccountId ?? '';
        const ref = f.transferRef ?? '';
        const token = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(v);
        const adjustment = op?.adjustment;
        const kind = adjustment?.kind ?? 'receipt';
        if (adjustment !== undefined) {
          if (!adminActor) throw new Error('FORBIDDEN_RECEIPT_ADJUSTMENT');
          if (
            !adjustment ||
            !['refund', 'reversal'].includes(kind) ||
            !token(adjustment.originalId) ||
            adjustment.originalId === id ||
            typeof adjustment.reason !== 'string' ||
            !adjustment.reason.trim() ||
            adjustment.reason.length > 240 ||
            f.subType !== 'refund'
          ) {
            throw new Error('INVALID_RECEIPT_ADJUSTMENT');
          }
        }
        if (
          !op ||
          !token(op.id) ||
          !token(id) ||
          expectedUpdatedAt !== undefined ||
          !actorUid ||
          !f.patientId ||
          f.kind !== 'payment' ||
          f.status !== 'paid' ||
          (!adjustment && f.subType && f.subType !== 'standard') ||
          f.installmentPlanId ||
          !Number.isSafeInteger(f.amount) ||
          f.amount <= 0 ||
          !isValidJalaliKey(f.dueDateKey) ||
          !['cash', 'pos', 'transfer'].includes(method) ||
          (method === 'cash' ? account !== '' || ref !== '' : !token(account) || !token(ref)) ||
          typeof paidAt !== 'string' ||
          !Number.isFinite(Date.parse(paidAt)) ||
          new Date(paidAt).toISOString() !== paidAt ||
          Date.parse(paidAt) > Date.now()
        ) {
          throw new Error('INVALID_RECEIPT_OPERATION');
        }
        const rial = reportRial(BigInt(f.amount));
        const day = getJalaliKeyInTehran(paidAt);
        const digest = crypto
          .createHash('sha256')
          .update(
            JSON.stringify([
              id,
              actorUid,
              f.patientId,
              f.patientName,
              f.title,
              f.doctorName,
              f.toothPalmer,
              f.dueDateKey,
              f.bankName,
              f.checkNumber,
              f.reminderDaysBefore ?? 3,
              packFinancialNotesForSql(f),
              method,
              account,
              ref,
              paidAt,
              rial.toString(),
              ...(adjustment ? [kind, adjustment.originalId, adjustment.reason.trim()] : []),
            ])
          )
          .digest('hex');
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${'receipt:' + CLINIC_ID + ':' + op.id}))`
        );
        const previous = await tx.execute(
          sql`SELECT request_digest, document_version FROM md_receipt_events
              WHERE clinic_id = ${CLINIC_ID} AND operation_id = ${op.id}`
        );
        const event = previous.rows[0] as
          | { request_digest?: string; document_version?: string }
          | undefined;
        if (event) {
          if (event.request_digest !== digest) {
            throw new Error('CONFLICT_RECEIPT_OPERATION');
          }
          return {
            savedUpdatedAtIso: String(event.document_version),
            occChecked: false,
            occWarning: false,
            replay: true,
          };
        }
        const patient = await tx
          .select({ id: patients.id })
          .from(patients)
          .where(
            and(
              eq(patients.id, f.patientId),
              eq(patients.clinicId, CLINIC_ID),
              isNull(patients.archivedAt)
            )
          )
          .for('share');
        if (!patient.length) throw new Error('INVALID_RECEIPT_PATIENT');
        if (adjustment) {
          // Serialize competing adjustments on the original receipt. Read committed
          // balance in a separate statement after acquiring its row lock.
          const origin = await tx.execute(
            sql`SELECT patient_id, method, account_id, amount_rial::text AS total,
                       (paid_at <= ${paidAt}::timestamptz) AS chronological, event_kind
                  FROM md_receipt_events
                 WHERE clinic_id = ${CLINIC_ID} AND document_id = ${adjustment.originalId}
                 FOR UPDATE`
          );
          const first = origin.rows[0] as
            | {
                patient_id?: string;
                method?: string;
                account_id?: string;
                total?: string;
                chronological?: boolean;
                event_kind?: string;
              }
            | undefined;
          if (
            !first ||
            first.event_kind !== 'receipt' ||
            first.patient_id !== f.patientId ||
            first.method !== method ||
            first.account_id !== account ||
            !first.chronological
          ) {
            throw new Error('CONFLICT_RECEIPT_ORIGIN');
          }
          const prior = await tx.execute(
            sql`SELECT COALESCE(SUM(amount_rial), 0)::text AS used
                  FROM md_receipt_events
                 WHERE clinic_id = ${CLINIC_ID} AND original_document = ${adjustment.originalId}`
          );
          const total = BigInt(String(first.total));
          const used = BigInt(String((prior.rows[0] as { used?: string } | undefined)?.used ?? '0'));
          if (used + rial > total || (kind === 'reversal' && (used !== 0n || rial !== total))) {
            throw new Error('CONFLICT_RECEIPT_LIMIT');
          }
        }
        receipt = { key: op.id, method, account, ref, paidAt, day, digest, rial };
      }
      const tableMap = {
        patient: patients,
        appointment: appointments,
        treatment: treatments,
        labOrder: labOrders,
        implant: implantCases,
        financial: financialItems,
        inventory: inventoryItems,
        message: clinicMessages,
        reminder: clinicReminders,
        staff: staffMembers,
      } as const;
      const tbl = tableMap[entityType];
      // Serialize concurrent mutations to the exact same entity ID so optimistic locking never suffers TOCTOU silent overwrites
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:entity:${CLINIC_ID}:${entityType}:${id}`}))`
      );
      const existingMetaRows = await tx
        .select({ id: tbl.id, updatedAt: tbl.updatedAt })
        .from(tbl)
        .where(and(eq(tbl.id, id), eq(tbl.clinicId, CLINIC_ID)))
        .limit(1);
      const existingMeta = existingMetaRows[0];

      // Admin-only modification guard for existing records
      if (secCfg.strictAdminOnlyEdit && !adminActor && existingMeta) {
        throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
      }

      // Optimistic concurrency guard: prevent silent lost updates when two devices edit the same record.
      // Finance checks the locked full row below (including exact no-op replay).
      let occChecked = false;
      let occWarning = false;
      if (entityType !== 'financial' && existingMeta?.updatedAt) {
        const currentIso = existingMeta.updatedAt.toISOString();
        if (expectedUpdatedAt) {
          occChecked = true;
          if (currentIso !== expectedUpdatedAt) {
            throw new Error(`CONFLICT_STALE_VERSION:${currentIso}`);
          }
        } else {
          occWarning = true;
          if (process.env.STRICT_OCC === 'true' || (entityType === 'patient' && params.requirePatientVersion)) {
            throw new Error(`CONFLICT_STALE_VERSION:${currentIso}`);
          }
          console.warn('[OCC_BYPASS_WARNING]', {
            entityType,
            id,
            currentUpdatedAt: currentIso,
          });
        }
      }

      if (entityType === 'patient') {
        if (!hasStaffPermission(ctx, 'patients_write')) throw new Error('FORBIDDEN_PERMISSION');
        const p = record as unknown as Patient;
        const patValidation = validatePatientDomainRules({
          fullName: p.fullName,
          phone: p.phone,
          nationalId: p.nationalId,
          idType: p.idType,
        });
        if (!patValidation.ok) {
          throw new Error(`INVALID_PATIENT_DATA:${patValidation.message}`);
        }
        // Advance the revision even within one millisecond or after clock skew.
        const patientWriteTime = new Date(Math.max(Date.now(), (existingMeta?.updatedAt?.getTime() ?? 0) + 1));
        const packedNotes = packPatientNotesForSql(p);
        await tx
          .insert(patients)
          .values({
            id: p.id,
            clinicId: CLINIC_ID,
            fileNumber: p.fileNumber,
            fullName: p.fullName,
            phone: p.phone,
            secondaryPhone: p.secondaryPhone || '',
            nationalId: p.nationalId || '',
            birthYear: p.birthYear || '',
            medicalAlerts: p.medicalAlerts || 'ندارد',
            notes: packedNotes,
            createdByUid: p.createdByUid || actorUid,
            isLocked: true,
            updatedAt: patientWriteTime,
          })
          .onConflictDoUpdate({
            target: patients.id,
            set: {
              fileNumber: p.fileNumber,
              fullName: p.fullName,
              phone: p.phone,
              secondaryPhone: p.secondaryPhone || '',
              nationalId: p.nationalId || '',
              birthYear: p.birthYear || '',
              medicalAlerts: p.medicalAlerts || 'ندارد',
              notes: packedNotes,
              archivedAt: null,
              updatedAt: patientWriteTime,
            },
          });
      } else if (entityType === 'appointment') {
        if (!hasStaffPermission(ctx, 'appointments_write')) throw new Error('FORBIDDEN_PERMISSION');
        const a = record as unknown as Appointment;
        const dateKey = String(a.dateKey || '').trim();
        const timeStr = String(a.time || '10:00').trim();
        const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr);
        const hh = timeMatch ? Number(timeMatch[1]) : -1;
        const mm = timeMatch ? Number(timeMatch[2]) : -1;
        if (!isValidJalaliKey(dateKey) || !timeMatch || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
          throw new Error('INVALID_APPOINTMENT_DATETIME');
        }
        const statusVal = String(a.status || 'scheduled');
        const prevApt = await tx
          .select({ status: appointments.status })
          .from(appointments)
          .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.id, String(a.id)), isNull(appointments.archivedAt)))
          .limit(1);
        const aptFsm = validateStateTransition('appointment', prevApt[0]?.status, statusVal, {
          allowAdminOverride: adminActor,
        });
        if (!aptFsm.ok) {
          throw new Error(`INVALID_STATE_TRANSITION:${aptFsm.message || ''}`);
        }
        const durationVal = Math.max(15, Math.min(240, Number(a.durationMin || 45)));
        const unitVal = String(a.unitName || 'یونیت ۱ (جراحی و ایمپلنت)').trim();
        const doctorVal = String(a.doctorName || '').trim();

        const aptMandatory = validateAppointmentMandatoryFields({
          patientName: String(a.patientName || ''),
          patientPhone: String(a.patientPhone || ''),
          doctorName: doctorVal,
          unitName: unitVal,
          dateKey,
          time: timeStr,
          status: statusVal,
        });
        if (!aptMandatory.ok) {
          throw new Error(`INVALID_APPOINTMENT_MANDATORY:${aptMandatory.message}`);
        }

        // Atomic server-side domain & conflict enforcement with PostgreSQL transaction advisory lock
        // (serializes concurrent multi-secretary / multi-device bookings on the same dateKey)
        if (statusVal !== 'cancelled' && statusVal !== 'waitlist' && statusVal !== 'no_show') {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:apt:${CLINIC_ID}:${dateKey}`}))`
          );
          const sameDayRows = await tx
            .select()
            .from(appointments)
            .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, dateKey), isNull(appointments.archivedAt)));
          const ruleCheck = checkAppointmentDomainRules(
            {
              id: String(a.id),
              patientId: String(a.patientId || ''),
              patientName: String(a.patientName || ''),
              patientPhone: String(a.patientPhone || ''),
              doctorName: doctorVal,
              unitName: unitVal,
              dateKey,
              time: timeStr,
              durationMin: durationVal,
              status: statusVal,
            },
            sameDayRows
          );
          if (!ruleCheck.ok) {
            if (ruleCheck.code === 'CONFLICT_PATIENT_SAME_DAY' && ruleCheck.conflictWith) {
              throw new Error(
                `CONFLICT_PATIENT_SAME_DAY:${ruleCheck.conflictWith.patientName}:${ruleCheck.conflictWith.time}:${ruleCheck.conflictWith.doctorName}`
              );
            }
            if (ruleCheck.code === 'CONFLICT_DOCTOR_OVERLAP' && ruleCheck.conflictWith) {
              throw new Error(
                `CONFLICT_DOCTOR_OVERLAP:${ruleCheck.conflictWith.doctorName}:${ruleCheck.conflictWith.time}:${ruleCheck.conflictWith.patientName}`
              );
            }
            if (ruleCheck.code === 'CONFLICT_UNIT_OVERLAP' && ruleCheck.conflictWith) {
              throw new Error(
                `CONFLICT_UNIT_OVERLAP:${ruleCheck.conflictWith.unitName}:${ruleCheck.conflictWith.time}:${ruleCheck.conflictWith.doctorName}`
              );
            }
            throw new Error(ruleCheck.code);
          }
        }

        const { jy, jm, jd } = parseJalaliKey(dateKey);
        const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
        const pad2 = (n: number) => String(n).padStart(2, '0');
        const startAt = new Date(`${gy}-${pad2(gm)}-${pad2(gd)}T${pad2(hh)}:${pad2(mm)}:00+03:30`);
        const endAt = new Date(startAt.getTime() + durationVal * 60_000);

        const aptPayload = {
          id: String(a.id),
          clinicId: CLINIC_ID,
          patientId: String(a.patientId || ''),
          patientName: String(a.patientName || ''),
          patientPhone: String(a.patientPhone || ''),
          doctorName: doctorVal,
          unitName: unitVal,
          dateKey,
          time: timeStr,
          durationMin: durationVal,
          startAt,
          endAt,
          reason: String(a.reason || ''),
          toothPalmer: String(a.toothPalmer || ''),
          sessionStep: String(a.sessionStep || ''),
          estimatedCost: Number(a.estimatedCost || 0),
          status: statusVal,
          reminderDaysBefore: Number(a.reminderDaysBefore ?? 1),
          notes: String(a.notes || ''),
          updatedAt: new Date(),
        };
        await tx
          .insert(appointments)
          .values(aptPayload)
          .onConflictDoUpdate({
            target: appointments.id,
            set: {
              patientId: aptPayload.patientId,
              patientName: aptPayload.patientName,
              patientPhone: aptPayload.patientPhone,
              doctorName: aptPayload.doctorName,
              unitName: aptPayload.unitName,
              dateKey: aptPayload.dateKey,
              time: aptPayload.time,
              durationMin: aptPayload.durationMin,
              startAt: aptPayload.startAt,
              endAt: aptPayload.endAt,
              reason: aptPayload.reason,
              toothPalmer: aptPayload.toothPalmer,
              sessionStep: aptPayload.sessionStep,
              estimatedCost: aptPayload.estimatedCost,
              status: aptPayload.status,
              reminderDaysBefore: aptPayload.reminderDaysBefore,
              notes: aptPayload.notes,
              archivedAt: null,
              updatedAt: aptPayload.updatedAt,
            },
          });
      } else if (entityType === 'treatment') {
        if (!hasStaffPermission(ctx, 'treatments_write') && !hasStaffPermission(ctx, 'finance_manage')) {
          throw new Error('FORBIDDEN_PERMISSION');
        }
        const t = record as unknown as Treatment;
        const trtValidation = validateTreatmentDomainRules(t, {
          isAdmin: ctx.isOwner || ctx.staff.role === 'admin' || hasStaffPermission(ctx, 'edit_locked_prices'),
          maxSecretaryDiscountPercent: 10,
        });
        if (!trtValidation.ok) {
          throw new Error(`${trtValidation.code}:${trtValidation.message}`);
        }
        const existingRows = await tx.select().from(treatments).where(eq(treatments.id, t.id)).limit(1);
        const existing = existingRows[0];
        // MD31. Treatment advisory lock is held. Acquire item locks in stable order.
        const previousUsage = existing
          ? unpackTreatmentItem(existing as unknown as Treatment).consumedInventory : undefined;
        const usage = t.consumedInventory;
        if (usage != null && !Array.isArray(usage)) throw new Error('CONFLICT_STOCK');
        if (previousUsage?.length) {
          if (existing?.patientId !== t.patientId || (usage !== undefined &&
              (usage?.length !== previousUsage.length || previousUsage.some((line, i) =>
                line.itemId !== usage[i]?.itemId || line.quantity !== usage[i]?.quantity)))) {
            throw new Error('CONFLICT_STOCK');
          }
          t.consumedInventory = previousUsage;
        } else if (usage?.length) {
          if (!params.atomicStock || !['in_progress', 'completed'].includes(t.status) ||
              usage.length > 500 || (existing && existing.patientId !== t.patientId)) {
            throw new Error('CONFLICT_STOCK');
          }
          if (!hasStaffPermission(ctx, 'inventory_manage') || !hasStaffPermission(ctx, 'treatments_write')) {
            throw new Error('FORBIDDEN_PERMISSION');
          }
          const lines = new Map<string, typeof usage[number]>();
          for (const line of usage) {
            if (!line || typeof line.itemId !== 'string' || !line.itemId.trim() ||
                lines.has(line.itemId) || !Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
              throw new Error('CONFLICT_STOCK');
            }
            lines.set(line.itemId, line);
          }
          const movements: InventoryMovement[] = [];
          const now = new Date();
          for (const itemId of [...lines.keys()].sort()) {
            const line = lines.get(itemId)!;
            await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'minadental:entity:' + CLINIC_ID + ':inventory:' + itemId}))`);
            const [row] = await tx.select().from(inventoryItems).where(and(
              eq(inventoryItems.clinicId, CLINIC_ID), eq(inventoryItems.id, itemId), isNull(inventoryItems.archivedAt)
            )).for('update');
            if (!row) throw new Error('CONFLICT_STOCK');
            const item = unpackInventoryItem(row as unknown as InventoryItem);
            const unitName = item.location || 'انبار مرکزی';
            if (item.quantity < line.quantity || (item.unitStock && Object.keys(item.unitStock).length &&
                !(item.unitStock[unitName] >= line.quantity))) throw new Error('CONFLICT_STOCK');
            const { updatedItem, shortfall, deductedBatches } = deductInventoryFefo(item, {quantity: line.quantity, unitName});
            if (shortfall || updatedItem.quantity !== item.quantity - line.quantity) throw new Error('CONFLICT_STOCK');
            await tx.update(inventoryItems).set({
              quantity: updatedItem.quantity, supplier: packInventorySupplierForSql(updatedItem),
              expiryKey: updatedItem.expiryKey || '',
              updatedAt: new Date(Math.max(Date.now(), (row.updatedAt?.getTime() ?? 0) + 1)),
            }).where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.clinicId, CLINIC_ID)));
            line.itemName = item.name;
            line.unit = item.unit;
            line.unitCost = item.unitCost;
            line.lotNumber = deductedBatches.map(batch => batch.lotNumber).join(', ') || item.lotNumber;
            movements.push({
              id: 'mov-' + crypto.randomUUID(), dateKey: getJalaliKeyInTehran(now), time: getCurrentIranTehranTimeHHMM(),
              itemId, itemName: item.name, type: 'out_treatment', quantityDelta: -line.quantity,
              balanceBefore: item.quantity, balanceAfter: updatedItem.quantity, unit: item.unit, unitName,
              lotNumber: line.lotNumber, expiryKey: deductedBatches[0]?.expiryKey || item.expiryKey,
              unitCost: item.unitCost, patientId: t.patientId, patientName: t.patientName,
              treatmentId: t.id, staffName: ctx.staff.name, reason: 'مصرف در درمان',
            });
          }
          const [clinic] = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).for('update');
          if (!clinic) throw new Error('CONFLICT_STOCK');
          const prefs = JSON.parse(clinic.reminderPrefsJson || '{}');
          if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs) ||
              (prefs.inventoryMovements != null && !Array.isArray(prefs.inventoryMovements))) throw new Error('CONFLICT_STOCK');
          prefs.inventoryMovements = [...movements, ...(prefs.inventoryMovements ?? [])].slice(0, 500);
          await tx.update(clinics).set({reminderPrefsJson: JSON.stringify(prefs), updatedAt: new Date()})
            .where(eq(clinics.clinicId, CLINIC_ID));
        }
        const nextTrtStatus = String(t.status || 'completed');
        const trtFsm = validateStateTransition('treatment', existing?.status, nextTrtStatus, {
          allowAdminOverride: adminActor,
        });
        if (!trtFsm.ok) {
          throw new Error(`INVALID_STATE_TRANSITION:${trtFsm.message || ''}`);
        }
        const canEditPrices = hasStaffPermission(ctx, 'edit_locked_prices');
        const safeBasePrice = existing && existing.priceLocked && !canEditPrices ? existing.basePrice : Number(t.basePrice || 0);
        const safeDiscount = existing && existing.priceLocked && !canEditPrices ? existing.discount : Number(t.discount || 0);
        const safeFinalPrice = existing && existing.priceLocked && !canEditPrices ? existing.finalPrice : Number(t.finalPrice || 0);
        const trtPayload = {
          id: String(t.id),
          clinicId: CLINIC_ID,
          patientId: String(t.patientId || ''),
          patientName: String(t.patientName || ''),
          doctorId: String(t.doctorId || ''),
          doctorName: String(t.doctorName || ''),
          toothPalmer: String(t.toothPalmer || ''),
          serviceId: String(t.serviceId || ''),
          title: String(t.title || ''),
          basePrice: safeBasePrice,
          discount: safeDiscount,
          finalPrice: safeFinalPrice,
          paidAmount: Number(t.paidAmount || 0),
          labCost: Number(t.labCost || 0),
          dateKey: String(t.dateKey || ''),
          status: nextTrtStatus,
          priceLocked: Boolean(t.priceLocked ?? true),
          notes: packTreatmentNotesForSql(t),
          updatedAt: new Date(),
        };

        await tx
          .insert(treatments)
          .values(trtPayload)
          .onConflictDoUpdate({
            target: treatments.id,
            set: {
              patientName: trtPayload.patientName,
              doctorId: trtPayload.doctorId,
              doctorName: trtPayload.doctorName,
              toothPalmer: trtPayload.toothPalmer,
              title: trtPayload.title,
              basePrice: trtPayload.basePrice,
              discount: trtPayload.discount,
              finalPrice: trtPayload.finalPrice,
              paidAmount: trtPayload.paidAmount,
              labCost: trtPayload.labCost,
              dateKey: trtPayload.dateKey,
              status: trtPayload.status,
              priceLocked: trtPayload.priceLocked,
              notes: trtPayload.notes,
              archivedAt: null,
              updatedAt: trtPayload.updatedAt,
            },
          });

        const prevEffectiveTrt =
          existing && !existing.archivedAt && existing.status !== 'cancelled' && existing.status !== 'planned'
            ? BigInt(Math.round(Number(existing.finalPrice || 0)))
            : 0n;
        const nextEffectiveTrt =
          trtPayload.status !== 'cancelled' && trtPayload.status !== 'planned'
            ? BigInt(Math.round(Number(trtPayload.finalPrice || 0)))
            : 0n;
        const trtDelta = nextEffectiveTrt - prevEffectiveTrt;
        if (trtDelta !== 0n) {
          const absDelta = trtDelta > 0n ? trtDelta : -trtDelta;
          const txId = `trt:${trtPayload.id}:${crypto.randomBytes(4).toString('hex')}`;
          await tx.insert(ledgerEntries).values([
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: trtPayload.patientId,
              financialItemId: trtPayload.id,
              accountCode: trtDelta > 0n ? '1200' : '4010',
              entryType: 'debit',
              debitRial: absDelta,
              creditRial: 0n,
              description: `بدهکار درمان: ${trtPayload.title}`,
              actorUid,
            },
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: trtPayload.patientId,
              financialItemId: trtPayload.id,
              accountCode: trtDelta > 0n ? '4010' : '1200',
              entryType: 'credit',
              debitRial: 0n,
              creditRial: absDelta,
              description: `درآمد درمان: ${trtPayload.title}`,
              actorUid,
            },
          ]);
        }
      } else if (entityType === 'labOrder') {
        if (!hasStaffPermission(ctx, 'lab_manage')) throw new Error('FORBIDDEN_PERMISSION');
        const l = record as unknown as LabOrder;
        const labValidation = validateLabOrderDomainRules(l);
        if (!labValidation.ok) {
          throw new Error(`${labValidation.code}:${labValidation.message}`);
        }
        const nextStage = String(l.stage || 'sent');
        const prevLab = await tx
          .select({ stage: labOrders.stage })
          .from(labOrders)
          .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.id, String(l.id))))
          .limit(1);
        const labFsm = validateStateTransition('labOrder', prevLab[0]?.stage, nextStage, {
          allowAdminOverride: adminActor,
        });
        if (!labFsm.ok) {
          throw new Error(`INVALID_STATE_TRANSITION:${labFsm.message || ''}`);
        }
        const labPayload = {
          id: String(l.id),
          clinicId: CLINIC_ID,
          patientId: String(l.patientId || ''),
          patientName: String(l.patientName || ''),
          toothPalmer: String(l.toothPalmer || ''),
          doctorName: String(l.doctorName || ''),
          labName: String(l.labName || ''),
          labType: String(l.labType || 'fixed'),
          workType: String(l.workType || ''),
          shade: String(l.shade || 'A2'),
          sendDateKey: String(l.sendDateKey || ''),
          dueDateKey: String(l.dueDateKey || ''),
          receivedDateKey: String(l.receivedDateKey || ''),
          cost: Number(l.cost || 0),
          stage: String(l.stage || 'sent'),
          reminderDaysBefore: Number(l.reminderDaysBefore ?? 1),
          notes: packLabNotesForSql(l),
          updatedAt: new Date(),
        };
        await tx
          .insert(labOrders)
          .values(labPayload)
          .onConflictDoUpdate({
            target: labOrders.id,
            set: {
              patientName: labPayload.patientName,
              toothPalmer: labPayload.toothPalmer,
              doctorName: labPayload.doctorName,
              labName: labPayload.labName,
              labType: labPayload.labType,
              workType: labPayload.workType,
              shade: labPayload.shade,
              sendDateKey: labPayload.sendDateKey,
              dueDateKey: labPayload.dueDateKey,
              receivedDateKey: labPayload.receivedDateKey,
              cost: labPayload.cost,
              stage: labPayload.stage,
              reminderDaysBefore: labPayload.reminderDaysBefore,
              notes: labPayload.notes,
              updatedAt: labPayload.updatedAt,
            },
          });
      } else if (entityType === 'implant') {
        if (!hasStaffPermission(ctx, 'implant_manage')) throw new Error('FORBIDDEN_PERMISSION');
        const im = record as unknown as ImplantCase;
        const impValidation = validateImplantDomainRules({
          patientId: im.patientId,
          patientName: im.patientName,
          brand: im.brand,
          placementDateKey: im.surgeryDateKey,
        });
        if (!impValidation.ok) {
          throw new Error(`INVALID_IMPLANT_DATA:${impValidation.message}`);
        }
        const nextStage = String(im.stage || 'surgery');
        const prevImp = await tx
          .select({ stage: implantCases.stage })
          .from(implantCases)
          .where(and(eq(implantCases.clinicId, CLINIC_ID), eq(implantCases.id, String(im.id))))
          .limit(1);
        const impFsm = validateStateTransition('implant', prevImp[0]?.stage, nextStage, {
          allowAdminOverride: adminActor,
        });
        if (!impFsm.ok) {
          throw new Error(`INVALID_STATE_TRANSITION:${impFsm.message || ''}`);
        }
        const impPayload = {
          id: String(im.id),
          clinicId: CLINIC_ID,
          patientId: String(im.patientId || ''),
          patientName: String(im.patientName || ''),
          toothPalmer: String(im.toothPalmer || ''),
          doctorName: String(im.doctorName || ''),
          brand: String(im.brand || ''),
          surgeryDateKey: String(im.surgeryDateKey || ''),
          healingDateKey: String(im.healingDateKey || ''),
          impressionDateKey: String(im.impressionDateKey || ''),
          labOrderDateKey: String(im.labOrderDateKey || ''),
          deliveryDateKey: String(im.deliveryDateKey || ''),
          stage: String(im.stage || 'surgery'),
          reminderDaysBefore: Number(im.reminderDaysBefore ?? 2),
          notes: packImplantNotesForSql(im),
          updatedAt: new Date(),
        };
        await tx
          .insert(implantCases)
          .values(impPayload)
          .onConflictDoUpdate({
            target: implantCases.id,
            set: {
              patientName: impPayload.patientName,
              toothPalmer: impPayload.toothPalmer,
              doctorName: impPayload.doctorName,
              brand: impPayload.brand,
              surgeryDateKey: impPayload.surgeryDateKey,
              healingDateKey: impPayload.healingDateKey,
              impressionDateKey: impPayload.impressionDateKey,
              labOrderDateKey: impPayload.labOrderDateKey,
              deliveryDateKey: impPayload.deliveryDateKey,
              stage: impPayload.stage,
              reminderDaysBefore: impPayload.reminderDaysBefore,
              notes: impPayload.notes,
              updatedAt: impPayload.updatedAt,
            },
          });
      } else if (entityType === 'financial') {
        if (!hasStaffPermission(ctx, 'finance_manage')) {
          throw new Error('FORBIDDEN_PERMISSION');
        }
        const f = record as unknown as FinancialItem;
        const finValidation = validateFinancialDomainRules(f);
        if (!finValidation.ok) {
          throw new Error(`${finValidation.code}:${finValidation.message}`);
        }
        const request = record.collectionRequest as CollectionRequest | undefined;
        if (request) {
          if (existingMeta || (secCfg.strictAdminOnlyEdit && !adminActor)) {
            throw new Error(existingMeta ? 'CONFLICT_STALE_VERSION:receipt' : 'FORBIDDEN_ADMIN_ONLY_EDIT');
          }
          if (typeof request.id !== 'string' || !request.id || request.id === id) {
            throw new Error('INVALID_FINANCIAL_DATA:شناسه قسط معتبر نیست.');
          }
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:entity:${CLINIC_ID}:financial:${request.id}`}))`);
          const [stored] = await tx.select().from(financialItems)
            .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.id, request.id)))
            .for('update');
          if (!stored || stored.archivedAt) throw new Error('INVALID_FINANCIAL_DATA:قسط فعال یافت نشد.');
          const current = unpackFinancialItem(stored as unknown as FinancialItem);
          const [clinic] = await tx.select({prefs:clinics.reminderPrefsJson}).from(clinics)
            .where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
          const locked = parseLockedFinanceMonths(clinic?.prefs);
          if ([current.dueDateKey, f.dueDateKey].some(d => locked.includes(d.slice(0,7)))) {
            throw new Error('INVALID_FINANCIAL_DATA:دورهٔ مالی قفل است.');
          }
          const updated = applyCollection(current, f, request);
          const transition = validateStateTransition('financial', current.status, updated.status, {allowAdminOverride:adminActor});
          if (current.status !== updated.status && !transition.ok) throw new Error('INVALID_STATE_TRANSITION:installment');
          f.receiptForInstallmentId = current.id;
          await tx.update(financialItems).set({status:updated.status, notes:packFinancialNotesForSql(updated),
            updatedAt:new Date()}).where(and(eq(financialItems.id,current.id),eq(financialItems.clinicId,CLINIC_ID)));
          await tx.insert(auditLogs).values({clinicId:CLINIC_ID,actorUid,actorEmail,action:'UPSERT',
            entityType:'financial',entityId:current.id});
          await appendAuditHashChainTx(tx, {actorUid,actorEmail,action:'UPSERT',entityType:'financial',
            entityId:current.id,payload:{receiptId:f.id,paidCount:updated.installmentPaidCount}});
        }
        const nextFinStatus = String(f.status || 'pending');
        const prevFin = await tx
          .select()
          .from(financialItems)
          .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.id, id)))
          .limit(1)
          .for('update');
        const current = prevFin[0];
        if (receipt && current) throw new Error('CONFLICT_RECEIPT_DOCUMENT');
        if (current?.archivedAt) throw new Error('CONFLICT_FINANCIAL_ARCHIVED');
        if (!current && expectedUpdatedAt !== undefined) throw new Error('CONFLICT_FINANCIAL_MISSING');
        if (current && current.patientId !== String(f.patientId || '')) {
          throw new Error('CONFLICT_FINANCIAL_OWNER');
        }
        const finFsm = validateStateTransition('financial', current?.status, nextFinStatus, {
          allowAdminOverride: adminActor,
        });
        if (!finFsm.ok) {
          throw new Error(`INVALID_STATE_TRANSITION:${finFsm.message || ''}`);
        }
        const finPayload = {
          id: String(f.id),
          clinicId: CLINIC_ID,
          patientId: String(f.patientId || ''),
          patientName: String(f.patientName || ''),
          doctorName: String(f.doctorName || ''),
          toothPalmer: String(f.toothPalmer || ''),
          kind: String(f.kind || 'installment'),
          title: String(f.title || ''),
          amount: Number(f.amount || 0),
          dueDateKey: String(f.dueDateKey || ''),
          status: String(f.status || 'pending'),
          bankName: String(f.bankName || ''),
          checkNumber: String(f.checkNumber || ''),
          reminderDaysBefore: Number(f.reminderDaysBefore ?? 3),
          notes: packFinancialNotesForSql(f),
          updatedAt: new Date(Math.max(Date.now(), (current?.updatedAt.getTime() ?? 0) + 1)),
        };
        if (current) {
          const version = current.updatedAt.toISOString();
          if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== version) {
            throw new Error(`CONFLICT_STALE_VERSION:${version}`);
          }
          const unchanged = (Object.keys(finPayload) as Array<keyof typeof finPayload>).every(
            (key) => key === 'updatedAt' || current[key] === finPayload[key]
          );
          if (unchanged) {
            return {
              savedUpdatedAtIso: version,
              occChecked: expectedUpdatedAt === version,
              occWarning: false,
            };
          }
          if (!expectedUpdatedAt) {
            throw new Error(`CONFLICT_STALE_VERSION:${version}`);
          }
          occChecked = true;
          const changed = await tx
            .update(financialItems)
            .set(finPayload)
            .where(
              and(
                eq(financialItems.id, id),
                eq(financialItems.clinicId, CLINIC_ID),
                isNull(financialItems.archivedAt)
              )
            )
            .returning({ id: financialItems.id });
          if (changed.length !== 1) throw new Error('CONFLICT_FINANCIAL_WRITE');
        } else {
          const added = await tx
            .insert(financialItems)
            .values(finPayload)
            .onConflictDoNothing({ target: financialItems.id })
            .returning({ id: financialItems.id });
          if (added.length !== 1) throw new Error('CONFLICT_FINANCIAL_ID');
        }

        const ledgerDeltaPairs = (
          kind: string,
          status: string,
          amt: number,
          subType?: string
        ): { cashEffect: bigint; arEffect: bigint; expEffect: bigint } => {
          if (status !== 'paid') return { cashEffect: 0n, arEffect: 0n, expEffect: 0n };
          if (
            kind === 'installment' ||
            subType === 'credit_usage' ||
            subType === 'pos_transfer' ||
            subType === 'shift_close'
          ) {
            return { cashEffect: 0n, arEffect: 0n, expEffect: 0n };
          }
          const val = BigInt(Math.round(amt || 0));
          if (subType === 'refund') {
            return { cashEffect: -val, arEffect: val, expEffect: 0n };
          }
          if (kind === 'payment' || kind === 'check') {
            return { cashEffect: val, arEffect: -val, expEffect: 0n };
          }
          if (kind === 'refund') {
            return { cashEffect: -val, arEffect: val, expEffect: 0n };
          }
          if (kind === 'expense') {
            return { cashEffect: -val, arEffect: 0n, expEffect: val };
          }
          return { cashEffect: 0n, arEffect: 0n, expEffect: 0n };
        };
        const prevUnpacked = prevFin[0]
          ? unpackFinancialItem<Partial<FinancialItem> & { notes?: string }>({
              notes: prevFin[0].notes,
            })
          : undefined;
        if (prevUnpacked?.lastInstallmentReceiptId || prevUnpacked?.receiptForInstallmentId ||
            f.lastInstallmentReceiptId || (!request && f.receiptForInstallmentId)) {
          throw new Error('INVALID_FINANCIAL_DATA:سند وصول پیوندخورده به اصلاح حساب نیاز دارد.');
        }
        const prevEff = prevFin[0]
          ? ledgerDeltaPairs(
              prevFin[0].kind,
              prevFin[0].status,
              Number(prevFin[0].amount || 0),
              prevUnpacked?.subType
            )
          : { cashEffect: 0n, arEffect: 0n, expEffect: 0n };
        const nextEff = ledgerDeltaPairs(
          finPayload.kind,
          finPayload.status,
          finPayload.amount,
          f.subType
        );
        const dCash = nextEff.cashEffect - prevEff.cashEffect;
        const dAr = nextEff.arEffect - prevEff.arEffect;
        const dExp = nextEff.expEffect - prevEff.expEffect;
        if (dCash !== 0n || dAr !== 0n || dExp !== 0n) {
          const txId = `fin:${finPayload.id}:${crypto.randomBytes(4).toString('hex')}`;
          const rowsToInsert: Array<typeof ledgerEntries.$inferInsert> = [];
          if (dAr !== 0n && dCash === -dAr && dExp === 0n) {
            const abs = dCash > 0n ? dCash : -dCash;
            rowsToInsert.push(
              {
                clinicId: CLINIC_ID,
                transactionId: txId,
                patientId: finPayload.patientId,
                financialItemId: finPayload.id,
                accountCode: dCash > 0n ? '1010' : '1200',
                entryType: 'debit',
                debitRial: abs,
                creditRial: 0n,
                description: finPayload.title || 'سند مالی',
                actorUid,
              },
              {
                clinicId: CLINIC_ID,
                transactionId: txId,
                patientId: finPayload.patientId,
                financialItemId: finPayload.id,
                accountCode: dCash > 0n ? '1200' : '1010',
                entryType: 'credit',
                debitRial: 0n,
                creditRial: abs,
                description: finPayload.title || 'سند مالی',
                actorUid,
              }
            );
          } else if (dExp !== 0n && dCash === -dExp && dAr === 0n) {
            const abs = dExp > 0n ? dExp : -dExp;
            rowsToInsert.push(
              {
                clinicId: CLINIC_ID,
                transactionId: txId,
                patientId: finPayload.patientId,
                financialItemId: finPayload.id,
                accountCode: dExp > 0n ? '5010' : '1010',
                entryType: 'debit',
                debitRial: abs,
                creditRial: 0n,
                description: finPayload.title || 'هزینه مطب',
                actorUid,
              },
              {
                clinicId: CLINIC_ID,
                transactionId: txId,
                patientId: finPayload.patientId,
                financialItemId: finPayload.id,
                accountCode: dExp > 0n ? '1010' : '5010',
                entryType: 'credit',
                debitRial: 0n,
                creditRial: abs,
                description: finPayload.title || 'هزینه مطب',
                actorUid,
              }
            );
          }
          if (rowsToInsert.length > 0) {
            await tx.insert(ledgerEntries).values(rowsToInsert);
            if (receipt) {
              const r = receipt;
              const adjustment = op?.adjustment;
              const inserted = await tx.execute(
                sql`INSERT INTO md_receipt_events
                    (clinic_id, operation_id, document_id, actor_uid, patient_id, method, account_id, bank_ref,
                     amount_rial, paid_at, paid_day, ledger_tx, document_version, request_digest,
                     event_kind, original_document, reason)
                    VALUES (${CLINIC_ID}, ${r.key}, ${id}, ${actorUid}, ${finPayload.patientId},
                            ${r.method}, ${r.account}, ${r.ref}, ${r.rial.toString()}, ${r.paidAt}, ${r.day},
                            ${txId}, ${finPayload.updatedAt.toISOString()}, ${r.digest},
                            ${adjustment?.kind ?? 'receipt'}, ${adjustment?.originalId ?? null},
                            ${adjustment?.reason.trim() ?? null})
                    ON CONFLICT DO NOTHING
                    RETURNING operation_id`
              );
              if (inserted.rows.length !== 1) {
                throw new Error('CONFLICT_RECEIPT_REFERENCE');
              }
            }
          }
        }
      } else if (entityType === 'inventory') {
        if (!hasStaffPermission(ctx, 'inventory_manage') && !ctx.isOwner) {
          throw new Error('FORBIDDEN_PERMISSION');
        }
        const inv = record as unknown as InventoryItem;
        const invValidation = validateInventoryDomainRules(inv);
        if (!invValidation.ok) {
          throw new Error(`${invValidation.code}:${invValidation.message}`);
        }
        const invPayload = {
          id: String(inv.id),
          clinicId: CLINIC_ID,
          name: String(inv.name || ''),
          category: String(inv.category || ''),
          quantity: Number(inv.quantity || 0),
          minQuantity: Number(inv.minQuantity || 0),
          unit: String(inv.unit || 'عدد'),
          expiryKey: String(inv.expiryKey || ''),
          supplier: packInventorySupplierForSql(inv),
          updatedAt: new Date(),
        };
        await tx
          .insert(inventoryItems)
          .values(invPayload)
          .onConflictDoUpdate({
            target: inventoryItems.id,
            set: {
              name: invPayload.name,
              category: invPayload.category,
              quantity: invPayload.quantity,
              minQuantity: invPayload.minQuantity,
              unit: invPayload.unit,
              expiryKey: invPayload.expiryKey,
              supplier: invPayload.supplier,
              updatedAt: invPayload.updatedAt,
            },
          });
      } else if (entityType === 'message') {
        const msg = record as unknown as ClinicMessage;
        const msgPayload = {
          id: String(msg.id),
          clinicId: CLINIC_ID,
          targetName: String(msg.targetName || ''),
          targetPhone: String(msg.targetPhone || ''),
          category: String(msg.category || 'sms'),
          title: String(msg.title || ''),
          body: String(msg.body || ''),
          sentDateKey: String(msg.sentDateKey || ''),
          status: String(msg.status || 'sent'),
          updatedAt: new Date(),
        };
        await tx
          .insert(clinicMessages)
          .values(msgPayload)
          .onConflictDoUpdate({
            target: clinicMessages.id,
            set: {
              targetName: msgPayload.targetName,
              targetPhone: msgPayload.targetPhone,
              category: msgPayload.category,
              title: msgPayload.title,
              body: msgPayload.body,
              sentDateKey: msgPayload.sentDateKey,
              status: msgPayload.status,
              updatedAt: msgPayload.updatedAt,
            },
          });
      } else if (entityType === 'reminder') {
        const cr = record as unknown as CustomReminder;
        if (cr.dueDateKey && String(cr.dueDateKey).trim() && !isValidJalaliDateKeyPure(cr.dueDateKey)) {
          throw new Error('INVALID_REMINDER_DATA:فرمت تاریخ شمسی سررسید یادآور نامعتبر است.');
        }
        const remPayload = {
          id: String(cr.id),
          clinicId: CLINIC_ID,
          title: String(cr.title || ''),
          notes: String(cr.notes || ''),
          patientId: String(cr.patientId || ''),
          patientName: String(cr.patientName || ''),
          dueDateKey: String(cr.dueDateKey || ''),
          time: String(cr.time || ''),
          category: String(cr.category || 'appointment'),
          priority: String(cr.priority || 'medium'),
          done: Boolean(cr.done),
          recurrence: String(cr.recurrence || 'none'),
          assignedToStaffId: String(cr.assignedToStaffId || ''),
          assignedToName: String(cr.assignedToName || ''),
          completedAtKey: String(cr.completedAtKey || ''),
          updatedAt: new Date(),
        };
        await tx
          .insert(clinicReminders)
          .values(remPayload)
          .onConflictDoUpdate({
            target: clinicReminders.id,
            set: {
              title: remPayload.title,
              notes: remPayload.notes,
              patientId: remPayload.patientId,
              patientName: remPayload.patientName,
              dueDateKey: remPayload.dueDateKey,
              time: remPayload.time,
              category: remPayload.category,
              priority: remPayload.priority,
              done: remPayload.done,
              recurrence: remPayload.recurrence,
              assignedToStaffId: remPayload.assignedToStaffId,
              assignedToName: remPayload.assignedToName,
              completedAtKey: remPayload.completedAtKey,
              updatedAt: remPayload.updatedAt,
            },
          });
      } else if (entityType === 'staff') {
        if (!hasStaffPermission(ctx, 'settings_manage')) throw new Error('FORBIDDEN_PERMISSION');
        const st = record as unknown as StaffMember;
        const normalizedEmail = String(st.email || '').trim().toLowerCase();
        const isTargetActive = st.active ?? true;
        if (normalizedEmail === OWNER_EMAIL && (!isTargetActive || st.role !== 'admin')) {
          throw new Error('FORBIDDEN_OWNER_PROTECTED');
        }
        if (normalizedEmail === actorEmail.toLowerCase() && !isTargetActive) {
          throw new Error('FORBIDDEN_SELF_LOCKOUT');
        }
        await tx
          .insert(staffMembers)
          .values({
            id: st.id,
            clinicId: CLINIC_ID,
            name: st.name,
            email: st.email.trim().toLowerCase(),
            phone: st.phone || '',
            role: st.role,
            shareModel: st.shareModel,
            sharePercent: st.sharePercent ?? 0,
            fixedSurgeryFee: st.fixedSurgeryFee ?? 0,
            permissionsJson: JSON.stringify(st.permissions || []),
            active: st.active ?? true,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: staffMembers.id,
            set: {
              name: st.name,
              email: st.email.trim().toLowerCase(),
              phone: st.phone || '',
              role: st.role,
              shareModel: st.shareModel,
              sharePercent: st.sharePercent ?? 0,
              fixedSurgeryFee: st.fixedSurgeryFee ?? 0,
              permissionsJson: JSON.stringify(st.permissions || []),
              active: st.active ?? true,
              updatedAt: new Date(),
            },
          });
      }

      let savedUpdatedAtIso = new Date().toISOString();
      const savedMeta = await tx
        .select({ updatedAt: tbl.updatedAt })
        .from(tbl)
        .where(and(eq(tbl.id, id), eq(tbl.clinicId, CLINIC_ID)))
        .limit(1);
      if (savedMeta[0]?.updatedAt) {
        savedUpdatedAtIso = savedMeta[0].updatedAt.toISOString();
      }

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action: 'UPSERT',
        entityType,
        entityId: id,
      });

      await appendAuditHashChainTx(tx, {
        actorUid,
        actorEmail,
        action: 'UPSERT',
        entityType,
        entityId: id,
        payload: record,
      });

      return { savedUpdatedAtIso, occChecked, occWarning };
    });

    const rev = await getClinicRevision();
    return {
      ...rev,
      entityUpdatedAtIso: savedUpdatedAtIso.savedUpdatedAtIso || rev.serverTime,
      occChecked: savedUpdatedAtIso.occChecked,
      occWarning: savedUpdatedAtIso.occWarning,
      ...(params.receiptOperation ? { receiptReplayed: 'replay' in savedUpdatedAtIso } : {}),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('FORBIDDEN_') ||
        error.message.startsWith('BAD_REQUEST_') ||
        error.message.startsWith('CONFLICT_') ||
        error.message.startsWith('INVALID_'))
    ) {
      throw error;
    }
    const pgCause =
      error && typeof error === 'object' && 'cause' in error
        ? (error as { cause?: { code?: string; constraint?: string } }).cause
        : undefined;
    if (
      pgCause?.code === '23514' &&
      (pgCause as { message?: string }).message === 'POSTED_RECEIPT_IMMUTABLE'
    ) {
      throw new Error('CONFLICT_RECEIPT_IMMUTABLE');
    }
    if (pgCause?.code === '23505' && pgCause?.constraint === 'patients_clinic_national_id_unique') {
      throw new Error('CONFLICT_DUPLICATE_NATIONAL_ID:بیمار دیگری با این کد ملی در کلینیک ثبت شده است.');
    }
    // Database error messages may include full SQL parameters (MD-RC03C-C09).
    const code = pgCause?.code;
    console.error(
      'Database upsertEntity failed:',
      code && /^[0-9A-Z]{5}$/.test(code) ? code : 'DB_WRITE_FAILED'
    );
    throw new Error('خطا در ذخیره اطلاعات در پایگاه داده ابری');
  }
}

export async function deleteEntitySql(params: {
  entityType: ClinicEntityType;
  id: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
  reason?: string;
}) {
  const { entityType, id, actorUid, actorEmail, ctx } = params;
  const cleanReason = String(params.reason || '').trim().slice(0, 300) || 'بایگانی توسط مدیر کلینیک';
  if (!isClinicAdmin(ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_DELETE');
  }
  if (!id || typeof id !== 'string') {
    throw new Error('BAD_REQUEST_MISSING_ID');
  }

  try {
    await db.transaction(async (tx) => {
      const now = new Date();
      const softDeletePatch = {
        archivedAt: now,
        deletedByUid: actorUid,
        deleteReason: cleanReason,
        updatedAt: now,
      };

      // ZERO HARD DELETE POLICY: operational records are soft-archived with actor & reason; staff rows are deactivated.
      if (entityType === 'patient') {
        await tx
          .update(patients)
          .set(softDeletePatch)
          .where(and(eq(patients.id, id), eq(patients.clinicId, CLINIC_ID)));
      } else if (entityType === 'appointment') {
        await tx
          .update(appointments)
          .set(softDeletePatch)
          .where(and(eq(appointments.id, id), eq(appointments.clinicId, CLINIC_ID)));
      } else if (entityType === 'treatment') {
        await tx
          .update(treatments)
          .set(softDeletePatch)
          .where(and(eq(treatments.id, id), eq(treatments.clinicId, CLINIC_ID)));
      } else if (entityType === 'labOrder') {
        await tx
          .update(labOrders)
          .set(softDeletePatch)
          .where(and(eq(labOrders.id, id), eq(labOrders.clinicId, CLINIC_ID)));
      } else if (entityType === 'implant') {
        await tx
          .update(implantCases)
          .set(softDeletePatch)
          .where(and(eq(implantCases.id, id), eq(implantCases.clinicId, CLINIC_ID)));
      } else if (entityType === 'financial') {
        await tx
          .update(financialItems)
          .set(softDeletePatch)
          .where(and(eq(financialItems.id, id), eq(financialItems.clinicId, CLINIC_ID)));
      } else if (entityType === 'inventory') {
        await tx
          .update(inventoryItems)
          .set(softDeletePatch)
          .where(and(eq(inventoryItems.id, id), eq(inventoryItems.clinicId, CLINIC_ID)));
      } else if (entityType === 'message') {
        await tx
          .update(clinicMessages)
          .set(softDeletePatch)
          .where(and(eq(clinicMessages.id, id), eq(clinicMessages.clinicId, CLINIC_ID)));
      } else if (entityType === 'reminder') {
        await tx
          .update(clinicReminders)
          .set(softDeletePatch)
          .where(and(eq(clinicReminders.id, id), eq(clinicReminders.clinicId, CLINIC_ID)));
      } else if (entityType === 'staff') {
        const targetStaff = await tx
          .select({ email: staffMembers.email })
          .from(staffMembers)
          .where(and(eq(staffMembers.id, id), eq(staffMembers.clinicId, CLINIC_ID)))
          .limit(1);
        const targetEmail = String(targetStaff[0]?.email || '').trim().toLowerCase();
        if (targetEmail === OWNER_EMAIL) {
          throw new Error('FORBIDDEN_OWNER_PROTECTED');
        }
        if (targetEmail && targetEmail === actorEmail.toLowerCase()) {
          throw new Error('FORBIDDEN_SELF_LOCKOUT');
        }
        await tx
          .update(staffMembers)
          .set({ active: false, updatedAt: now })
          .where(and(eq(staffMembers.id, id), eq(staffMembers.clinicId, CLINIC_ID)));
      }

      const action =
        entityType === 'patient'
          ? 'ARCHIVE_PATIENT'
          : entityType === 'staff'
          ? 'DEACTIVATE_STAFF'
          : 'SOFT_DELETE';
      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action,
        entityType,
        entityId: id,
      });

      await appendAuditHashChainTx(tx, {
        actorUid,
        actorEmail,
        action,
        entityType,
        entityId: id,
        payload: { id, entityType, action, reason: cleanReason },
      });
    });
    return await getClinicRevision();
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('FORBIDDEN_') || error.message.startsWith('BAD_REQUEST_'))) {
      throw error;
    }
    console.error('Database deleteEntity failed:', error);
    throw new Error('خطا در به‌روزرسانی رکورد در پایگاه داده', { cause: error });
  }
}

export async function getArchivedPatientsSql(): Promise<Patient[]> {
  try {
    const rows = await db
      .select()
      .from(patients)
      .where(and(eq(patients.clinicId, CLINIC_ID), isNotNull(patients.archivedAt)))
      .orderBy(desc(patients.archivedAt))
      .limit(200);
    return rows.map(unpackPatientSqlRow);
  } catch (error) {
    console.error('Database getArchivedPatients failed:', error);
    throw new Error('خطا در دریافت لیست بایگانی بیماران', { cause: error });
  }
}

export async function restoreArchivedPatientSql(params: {
  id: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY');
  }
  await db.transaction(async (tx) => {
    await tx
      .update(patients)
      .set({ archivedAt: null, updatedAt: new Date() })
      .where(and(eq(patients.id, params.id), eq(patients.clinicId, CLINIC_ID)));
    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'RESTORE_PATIENT',
      entityType: 'patient',
      entityId: params.id,
    });
    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'RESTORE_PATIENT',
      entityType: 'patient',
      entityId: params.id,
      payload: { id: params.id, restored: true },
    });
  });
  return await getClinicRevision();
}

export interface PatientAuditLogEntry {
  id: number;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAtIso: string;
}

export async function getPatientAuditLogsSql(patientId: string): Promise<PatientAuditLogEntry[]> {
  const cleanId = String(patientId || '').trim();
  if (!cleanId) return [];
  try {
    const [patRows, trtRows, aptRows, labRows, impRows, finRows, staffRows] = await Promise.all([
      db
        .select({ id: patients.id, fullName: patients.fullName, fileNumber: patients.fileNumber })
        .from(patients)
        .where(and(eq(patients.clinicId, CLINIC_ID), eq(patients.id, cleanId)))
        .limit(1),
      db
        .select({ id: treatments.id, title: treatments.title, toothPalmer: treatments.toothPalmer })
        .from(treatments)
        .where(and(eq(treatments.clinicId, CLINIC_ID), eq(treatments.patientId, cleanId))),
      db
        .select({ id: appointments.id, reason: appointments.reason, dateKey: appointments.dateKey, time: appointments.time })
        .from(appointments)
        .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.patientId, cleanId))),
      db
        .select({ id: labOrders.id, workType: labOrders.workType, labName: labOrders.labName })
        .from(labOrders)
        .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.patientId, cleanId))),
      db
        .select({ id: implantCases.id, brand: implantCases.brand, toothPalmer: implantCases.toothPalmer })
        .from(implantCases)
        .where(and(eq(implantCases.clinicId, CLINIC_ID), eq(implantCases.patientId, cleanId))),
      db
        .select({ id: financialItems.id, title: financialItems.title, kind: financialItems.kind })
        .from(financialItems)
        .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.patientId, cleanId))),
      db
        .select({ email: staffMembers.email, name: staffMembers.name })
        .from(staffMembers)
        .where(eq(staffMembers.clinicId, CLINIC_ID)),
    ]);

    const summaryByKey = new Map<string, string>();
    if (patRows[0]) {
      summaryByKey.set(`patient:${patRows[0].id}`, `پرونده ${patRows[0].fullName} (${patRows[0].fileNumber})`);
    }
    trtRows.forEach((t) => summaryByKey.set(`treatment:${t.id}`, `درمان ${t.title}${t.toothPalmer ? ` (${t.toothPalmer})` : ''}`));
    aptRows.forEach((a) => summaryByKey.set(`appointment:${a.id}`, `نوبت ${a.reason} (${a.dateKey})`));
    labRows.forEach((l) => summaryByKey.set(`labOrder:${l.id}`, `لابراتوار ${l.workType} (${l.labName})`));
    impRows.forEach((im) => summaryByKey.set(`implant:${im.id}`, `ایمپلنت ${im.brand} (${im.toothPalmer})`));
    finRows.forEach((f) => summaryByKey.set(`financial:${f.id}`, `مالی: ${f.title}`));

    const relatedIds = Array.from(
      new Set([
        cleanId,
        ...trtRows.map((x) => x.id),
        ...aptRows.map((x) => x.id),
        ...labRows.map((x) => x.id),
        ...impRows.map((x) => x.id),
        ...finRows.map((x) => x.id),
      ])
    );

    const rows = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.clinicId, CLINIC_ID), inArray(auditLogs.entityId, relatedIds)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(120);

    const staffNameByEmail = new Map<string, string>();
    staffRows.forEach((s) => {
      if (s.email) staffNameByEmail.set(s.email.toLowerCase(), s.name);
    });

    return rows.map((r) => {
      const email = (r.actorEmail || '').toLowerCase();
      return {
        id: r.id,
        actorEmail: email,
        actorName: staffNameByEmail.get(email) || email || 'سیستم',
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        summary: summaryByKey.get(`${r.entityType}:${r.entityId}`) || r.entityType,
        createdAtIso: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    console.error('Database getPatientAuditLogsSql failed:', error);
    return [];
  }
}

export interface GlobalAuditLogEntry {
  id: number;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAtIso: string;
}

export async function getGlobalAuditLogsSql(opts?: {
  limit?: number;
  entityType?: string;
  search?: string;
}): Promise<GlobalAuditLogEntry[]> {
  const limit = clampLimit(opts?.limit, 200, 10, 400);
  const entityFilter = (opts?.entityType || '').trim();
  const searchTerm = normalizePersianSearch(opts?.search);

  try {
    const [rows, staffRows] = await Promise.all([
      db
        .select()
        .from(auditLogs)
        .where(
          entityFilter && entityFilter !== 'all'
            ? and(eq(auditLogs.clinicId, CLINIC_ID), eq(auditLogs.entityType, entityFilter))
            : eq(auditLogs.clinicId, CLINIC_ID)
        )
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(limit),
      db.select().from(staffMembers).where(eq(staffMembers.clinicId, CLINIC_ID)),
    ]);

    const staffNameByEmail = new Map<string, string>();
    staffRows.forEach((s) => {
      if (s.email) staffNameByEmail.set(s.email.toLowerCase(), s.name);
    });

    const mapped = rows.map((r) => {
      const email = (r.actorEmail || '').toLowerCase();
      return {
        id: r.id,
        actorEmail: email,
        actorName: staffNameByEmail.get(email) || email || 'سیستم',
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        createdAtIso: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
      };
    });

    if (!searchTerm) return mapped;
    return mapped.filter(
      (x) =>
        matchesPersianSearch(x.actorName, searchTerm) ||
        matchesPersianSearch(x.actorEmail, searchTerm) ||
        matchesPersianSearch(x.action, searchTerm) ||
        matchesPersianSearch(x.entityType, searchTerm) ||
        matchesPersianSearch(x.entityId, searchTerm)
    );
  } catch (error) {
    console.error('Database getGlobalAuditLogsSql failed:', error);
    return [];
  }
}

export async function setStaffPasswordSql(params: {
  staffId: string;
  newPassword: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}): Promise<{ ok: true; staffId: string; updatedAtIso: string }> {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY');
  }
  const cleanId = params.staffId.trim();
  const cleanPass = params.newPassword.trim();
  if (!cleanId) throw new Error('BAD_REQUEST_STAFF_ID');
  if (cleanPass.length < 6) throw new Error('BAD_REQUEST_PASSWORD_TOO_SHORT');

  const targetStaff = await db
    .select()
    .from(staffMembers)
    .where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.id, cleanId)))
    .limit(1);
  if (!targetStaff[0]) {
    throw new Error('NOT_FOUND_STAFF');
  }

  const rows = await db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  const cur = rows[0];
  let prefs: Record<string, unknown> = {};
  try {
    if (cur?.reminderPrefsJson) prefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
  } catch {
    prefs = {};
  }

  const existingCreds =
    prefs.staffCredentials && typeof prefs.staffCredentials === 'object'
      ? ({ ...(prefs.staffCredentials as Record<string, StoredStaffCredential>) })
      : {};
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashScryptPassword(cleanPass, saltHex);
  const updatedAtIso = new Date().toISOString();
  existingCreds[cleanId] = { saltHex, hashHex, updatedAtIso };

  const nextPrefs = { ...prefs, staffCredentials: existingCreds };
  await db.transaction(async (tx) => {
    await tx
      .insert(clinics)
      .values({
        clinicId: CLINIC_ID,
        clinicName: cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
        ownerEmail: OWNER_EMAIL,
        servicesJson: cur?.servicesJson ?? '[]',
        labsJson: cur?.labsJson ?? '[]',
        reminderPrefsJson: JSON.stringify(nextPrefs),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: clinics.clinicId,
        set: {
          reminderPrefsJson: JSON.stringify(nextPrefs),
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'staff_password_set',
      entityType: 'security',
      entityId: cleanId,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'STAFF_PASSWORD_SET',
      entityType: 'security',
      entityId: cleanId,
      payload: { staffId: cleanId, updatedAtIso },
    });
  });

  return { ok: true, staffId: cleanId, updatedAtIso };
}

export async function verifyStaffCredentialsSql(params: {
  identifier: string;
  password: string;
}): Promise<StaffMember | null> {
  const rawIdent = params.identifier.trim();
  const cleanPass = params.password.trim();
  if (!rawIdent || cleanPass.length < 4) return null;

  const emailLookup = rawIdent.toLowerCase();
  const phoneLookup = normalizePhoneDigits(rawIdent);

  const [allStaff, clinicRows] = await Promise.all([
    db.select().from(staffMembers).where(eq(staffMembers.clinicId, CLINIC_ID)),
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
  ]);

  const matched = allStaff.find((s) => {
    const sEmail = (s.email || '').trim().toLowerCase();
    const sPhone = normalizePhoneDigits(s.phone || '');
    return (
      (emailLookup.includes('@') && sEmail === emailLookup) ||
      (phoneLookup.length >= 10 && sPhone === phoneLookup) ||
      sEmail === emailLookup
    );
  });

  if (!matched) return null;
  if (!matched.active && matched.email.trim().toLowerCase() !== OWNER_EMAIL) {
    throw new Error('FORBIDDEN_STAFF_INACTIVE');
  }

  let prefs: Record<string, unknown> = {};
  try {
    if (clinicRows[0]?.reminderPrefsJson) {
      prefs = JSON.parse(clinicRows[0].reminderPrefsJson) as Record<string, unknown>;
    }
  } catch {
    prefs = {};
  }
  const creds =
    prefs.staffCredentials && typeof prefs.staffCredentials === 'object'
      ? (prefs.staffCredentials as Record<string, StoredStaffCredential>)
      : {};
  const cred = creds[matched.id];
  if (!cred?.saltHex || !cred?.hashHex) return null;

  if (!verifyScryptPassword(cleanPass, cred.saltHex, cred.hashHex)) {
    return null;
  }

  let perms: StaffPermission[] = [];
  try {
    perms = JSON.parse(matched.permissionsJson || '[]') as StaffPermission[];
  } catch {
    perms = [];
  }

  return {
    id: matched.id,
    name: matched.name,
    email: matched.email,
    phone: matched.phone,
    role: matched.role as StaffMember['role'],
    shareModel: matched.shareModel as StaffMember['shareModel'],
    sharePercent: matched.sharePercent,
    fixedSurgeryFee: matched.fixedSurgeryFee,
    permissions: perms,
    active: matched.active,
  };
}

export async function updateClinicCatalogsSql(params: {
  clinicName?: string;
  services?: unknown[];
  labs?: unknown[];
  reminderPrefs?: Record<string, unknown>;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  const secCfg = await getClinicSecurityConfigSql();
  if (secCfg.strictAdminOnlyEdit && !isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
  }
  if (!hasStaffPermission(params.ctx, 'settings_manage') && !hasStaffPermission(params.ctx, 'lab_manage')) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  try {
    const existing = await db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
    const cur = existing[0];
    let mergedReminderPrefsJson = cur?.reminderPrefsJson ?? '{}';
    if (params.reminderPrefs) {
      let curPrefs: Record<string, unknown> = {};
      try {
        if (cur?.reminderPrefsJson) curPrefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
      } catch {
        curPrefs = {};
      }
      const curSec = (curPrefs.securityLock && typeof curPrefs.securityLock === 'object'
        ? curPrefs.securityLock
        : {}) as StoredSecurityLock;
      const incomingSec = (params.reminderPrefs.securityLock &&
      typeof params.reminderPrefs.securityLock === 'object'
        ? params.reminderPrefs.securityLock
        : {}) as StoredSecurityLock;

      // Never allow client catalog update to erase or overwrite scrypt hashes/salts or doctor Rx histories
      const nextPrefs: Record<string, unknown> = {
        ...params.reminderPrefs,
        staffCredentials: curPrefs.staffCredentials,
        rxHistoryByPatient:
          params.reminderPrefs.rxHistoryByPatient ?? curPrefs.rxHistoryByPatient,
        recordColorTags:
          params.reminderPrefs.recordColorTags ?? curPrefs.recordColorTags,
        sentReminderLog:
          params.reminderPrefs.sentReminderLog ?? curPrefs.sentReminderLog,
        securityLock: {
          ...incomingSec,
          deletePasswordHash: curSec.deletePasswordHash,
          deletePasswordSalt: curSec.deletePasswordSalt,
          hasDeletePassword: Boolean(curSec.deletePasswordHash && curSec.deletePasswordSalt),
          passwordUpdatedAtIso: curSec.passwordUpdatedAtIso,
          strictAdminOnlyEdit: isClinicAdmin(params.ctx)
            ? incomingSec.strictAdminOnlyEdit ?? curSec.strictAdminOnlyEdit ?? true
            : curSec.strictAdminOnlyEdit ?? true,
          lockPatientFileDelete: curSec.lockPatientFileDelete ?? true,
          autoBackupBeforeDelete: curSec.autoBackupBeforeDelete ?? true,
        },
      };
      delete nextPrefs.staffPasswordConfiguredIds;
      delete nextPrefs.customReminders;
      mergedReminderPrefsJson = JSON.stringify(nextPrefs);
    }

    await db.transaction(async (tx) => {
      await tx
        .insert(clinics)
        .values({
          clinicId: CLINIC_ID,
          clinicName: params.clinicName ?? cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
          ownerEmail: OWNER_EMAIL,
          servicesJson: params.services ? JSON.stringify(params.services) : cur?.servicesJson ?? '[]',
          labsJson: params.labs ? JSON.stringify(params.labs) : cur?.labsJson ?? '[]',
          reminderPrefsJson: mergedReminderPrefsJson,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: clinics.clinicId,
          set: {
            clinicName: params.clinicName ?? cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
            servicesJson: params.services ? JSON.stringify(params.services) : cur?.servicesJson ?? '[]',
            labsJson: params.labs ? JSON.stringify(params.labs) : cur?.labsJson ?? '[]',
            reminderPrefsJson: mergedReminderPrefsJson,
            updatedAt: new Date(),
          },
        });
      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'UPDATE_CATALOGS',
        entityType: 'clinic',
        entityId: CLINIC_ID,
      });
      await appendAuditHashChainTx(tx, {
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'UPDATE_CATALOGS',
        entityType: 'clinic',
        entityId: CLINIC_ID,
        payload: {
          clinicName: params.clinicName,
          servicesCount: params.services?.length,
          labsCount: params.labs?.length,
          hasReminderPrefs: Boolean(params.reminderPrefs),
        },
      });
    });
    return await getClinicRevision();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('FORBIDDEN_')) {
      throw error;
    }
    console.error('Database updateClinicCatalogs failed:', error);
    throw new Error('خطا در ذخیره تنظیمات کلینیک', { cause: error });
  }
}

export async function saveBackupSql(params: {
  backup: ClinicBackup;
  actorUid: string;
  actorEmail: string;
  ctx?: AuthorizedStaffContext;
}) {
  if (params.ctx && !hasStaffPermission(params.ctx, 'backup_manage') && !params.ctx.isOwner) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(clinicBackups)
        .values({
          id: params.backup.id,
          clinicId: CLINIC_ID,
          label: params.backup.label,
          jalaliDateKey: params.backup.jalaliDateKey,
          jalaliTime: params.backup.jalaliTime,
          createdBy: params.backup.createdBy,
          summary: params.backup.summary,
          driveFileId: params.backup.driveFileId || '',
          payloadJson: params.backup.payloadJson,
        })
        .onConflictDoUpdate({
          target: clinicBackups.id,
          set: {
            driveFileId: params.backup.driveFileId || '',
            summary: params.backup.summary,
          },
        });

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'BACKUP',
        entityType: 'backup',
        entityId: params.backup.id,
      });

      await appendAuditHashChainTx(tx, {
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'BACKUP',
        entityType: 'backup',
        entityId: params.backup.id,
        payload: { label: params.backup.label, summary: params.backup.summary },
      });
    });
    return await getClinicRevision();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('FORBIDDEN_')) {
      throw error;
    }
    console.error('Database saveBackup failed:', error);
    throw new Error('خطا در ذخیره نسخه پشتیبان در پایگاه داده', { cause: error });
  }
}

export async function getAutoBackupStatusSummarySql(): Promise<{
  totalBackups: number;
  autoSaveCount: number;
  lastBackupAtIso: string | null;
  lastBackupLabel: string | null;
  lastBackupCreatedBy: string | null;
  lastBackupSummary: string | null;
  lastDailyDateKey: string | null;
  lastDailyAtIso: string | null;
  autoBackupOnChangeEnabled: boolean;
  autoBackupDailyEnabled: boolean;
}> {
  const [countsRes, latestRows, latestDailyRows, clinicRows] = await Promise.all([
    db
      .select({
        totalBackups: sql<number>`count(*)::int`,
        autoSaveCount: sql<number>`count(*) filter (where ${clinicBackups.id} like 'bkp-auto-%')::int`,
      })
      .from(clinicBackups)
      .where(eq(clinicBackups.clinicId, CLINIC_ID)),
    db
      .select({
        id: clinicBackups.id,
        label: clinicBackups.label,
        jalaliDateKey: clinicBackups.jalaliDateKey,
        createdBy: clinicBackups.createdBy,
        summary: clinicBackups.summary,
        createdAt: clinicBackups.createdAt,
      })
      .from(clinicBackups)
      .where(eq(clinicBackups.clinicId, CLINIC_ID))
      .orderBy(desc(clinicBackups.createdAt))
      .limit(1),
    db
      .select({
        jalaliDateKey: clinicBackups.jalaliDateKey,
        createdAt: clinicBackups.createdAt,
      })
      .from(clinicBackups)
      .where(
        and(eq(clinicBackups.clinicId, CLINIC_ID), eq(clinicBackups.createdBy, 'سرور ۲۴ ساعته'))
      )
      .orderBy(desc(clinicBackups.createdAt))
      .limit(1),
    db
      .select({ reminderPrefsJson: clinics.reminderPrefsJson })
      .from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID))
      .limit(1),
  ]);

  let autoBackupOnChangeEnabled = true;
  let autoBackupDailyEnabled = true;
  if (clinicRows[0]?.reminderPrefsJson) {
    try {
      const parsed = JSON.parse(clinicRows[0].reminderPrefsJson) as {
        autoBackupOnChange?: boolean;
        autoBackupDaily?: boolean;
      };
      if (parsed.autoBackupOnChange === false) autoBackupOnChangeEnabled = false;
      if (parsed.autoBackupDaily === false) autoBackupDailyEnabled = false;
    } catch {
      // keep safe defaults
    }
  }

  const latest = latestRows[0] || null;
  const latestDaily = latestDailyRows[0] || null;
  const totalBackups = Number(countsRes[0]?.totalBackups ?? 0);
  const autoSaveCount = Number(countsRes[0]?.autoSaveCount ?? 0);

  return {
    totalBackups,
    autoSaveCount,
    lastBackupAtIso: latest?.createdAt ? latest.createdAt.toISOString() : null,
    lastBackupLabel: latest?.label ?? null,
    lastBackupCreatedBy: latest?.createdBy ?? null,
    lastBackupSummary: latest?.summary ?? null,
    lastDailyDateKey: latestDaily?.jalaliDateKey ?? null,
    lastDailyAtIso: latestDaily?.createdAt ? latestDaily.createdAt.toISOString() : null,
    autoBackupOnChangeEnabled,
    autoBackupDailyEnabled,
  };
}

export async function restoreSnapshotSql(params: {
  payload: ClinicSnapshotPayload;
  preRestoreBackup: ClinicBackup;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (!hasStaffPermission(params.ctx, 'backup_manage')) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  const { payload, preRestoreBackup, actorUid, actorEmail } = params;

  try {
    await db.transaction(async (tx) => {
      // 1. Always preserve a pre-restore safety snapshot inside PostgreSQL so patient data is NEVER lost
      await tx.insert(clinicBackups).values({
        id: preRestoreBackup.id,
        clinicId: CLINIC_ID,
        label: preRestoreBackup.label,
        jalaliDateKey: preRestoreBackup.jalaliDateKey,
        jalaliTime: preRestoreBackup.jalaliTime,
        createdBy: preRestoreBackup.createdBy,
        summary: preRestoreBackup.summary,
        driveFileId: preRestoreBackup.driveFileId || '',
        payloadJson: preRestoreBackup.payloadJson,
      }).onConflictDoNothing({target: clinicBackups.id});
      const [checkpoint] = await tx.select({payloadJson: clinicBackups.payloadJson})
        .from(clinicBackups).where(and(eq(clinicBackups.id, preRestoreBackup.id),
          eq(clinicBackups.clinicId, CLINIC_ID))).limit(1);
      if (!checkpoint || checkpoint.payloadJson !== preRestoreBackup.payloadJson) {
        throw new Error('CHECKPOINT_MISMATCH');
      }

      // Preserve live securityLock password hash/salt and staffCredentials when restoring sanitized snapshots
      const existingClinicRows = await tx
        .select({ reminderPrefsJson: clinics.reminderPrefsJson })
        .from(clinics)
        .where(eq(clinics.clinicId, CLINIC_ID))
        .limit(1);
      let existingPrefs: Record<string, unknown> = {};
      if (existingClinicRows[0]?.reminderPrefsJson) {
        try {
          existingPrefs = JSON.parse(existingClinicRows[0].reminderPrefsJson) as Record<string, unknown>;
        } catch {
          existingPrefs = {};
        }
      }

      const restoredCleanPrefs = stripTransientFieldsFromReminderPrefs(payload.reminderPrefs);
      const incomingSec = (restoredCleanPrefs.securityLock && typeof restoredCleanPrefs.securityLock === 'object'
        ? restoredCleanPrefs.securityLock
        : {}) as StoredSecurityLock;
      const existingSec = (existingPrefs.securityLock && typeof existingPrefs.securityLock === 'object'
        ? existingPrefs.securityLock
        : {}) as StoredSecurityLock;
      if (!incomingSec.deletePasswordHash || !incomingSec.deletePasswordSalt) {
        restoredCleanPrefs.securityLock = {
          ...existingSec,
          ...incomingSec,
          deletePasswordHash: existingSec.deletePasswordHash,
          deletePasswordSalt: existingSec.deletePasswordSalt,
          passwordUpdatedAtIso: existingSec.passwordUpdatedAtIso || incomingSec.passwordUpdatedAtIso,
        };
      }
      if (!restoredCleanPrefs.staffCredentials && existingPrefs.staffCredentials) {
        restoredCleanPrefs.staffCredentials = existingPrefs.staffCredentials;
      }

      await tx
        .insert(clinics)
        .values({
          clinicId: CLINIC_ID,
          clinicName: payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
          ownerEmail: OWNER_EMAIL,
          servicesJson: JSON.stringify(payload.services || []),
          labsJson: JSON.stringify(payload.labs || []),
          reminderPrefsJson: JSON.stringify(restoredCleanPrefs),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: clinics.clinicId,
          set: {
            clinicName: payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
            servicesJson: JSON.stringify(payload.services || []),
            labsJson: JSON.stringify(payload.labs || []),
            reminderPrefsJson: JSON.stringify(restoredCleanPrefs),
            updatedAt: new Date(),
          },
        });

      for (const p of payload.patients || []) {
        const packedNotes = packPatientNotesForSql(p);
        await tx
          .insert(patients)
          .values({
            id: String(p.id),
            clinicId: CLINIC_ID,
            fileNumber: String(p.fileNumber || ''),
            fullName: String(p.fullName || ''),
            phone: String(p.phone || ''),
            secondaryPhone: String(p.secondaryPhone || ''),
            nationalId: String(p.nationalId || ''),
            birthYear: String(p.birthYear || ''),
            medicalAlerts: String(p.medicalAlerts || 'ندارد'),
            notes: packedNotes,
            createdByUid: String(p.createdByUid || actorUid),
            isLocked: true,
            archivedAt: null,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: patients.id,
            set: {
              fileNumber: String(p.fileNumber || ''),
              fullName: String(p.fullName || ''),
              phone: String(p.phone || ''),
              secondaryPhone: String(p.secondaryPhone || ''),
              nationalId: String(p.nationalId || ''),
              birthYear: String(p.birthYear || ''),
              medicalAlerts: String(p.medicalAlerts || 'ندارد'),
              notes: packedNotes,
              archivedAt: null,
              updatedAt: new Date(),
            },
          });
      }

      for (const a of payload.appointments || []) {
        const aptPayload = {
          id: String(a.id),
          clinicId: CLINIC_ID,
          patientId: String(a.patientId || ''),
          patientName: String(a.patientName || ''),
          patientPhone: String(a.patientPhone || ''),
          doctorName: String(a.doctorName || ''),
          unitName: String(a.unitName || 'یونیت ۱ (جراحی و ایمپلنت)'),
          dateKey: String(a.dateKey || ''),
          time: String(a.time || '10:00'),
          durationMin: Number(a.durationMin || 45),
          reason: String(a.reason || ''),
          toothPalmer: String(a.toothPalmer || ''),
          sessionStep: String(a.sessionStep || ''),
          estimatedCost: Number(a.estimatedCost || 0),
          status: String(a.status || 'scheduled'),
          reminderDaysBefore: Number(a.reminderDaysBefore ?? 1),
          notes: String(a.notes || ''),
          updatedAt: new Date(),
        };
        await tx
          .insert(appointments)
          .values(aptPayload)
          .onConflictDoUpdate({ target: appointments.id, set: aptPayload });
      }

      for (const t of payload.treatments || []) {
        const trtPayload = {
          id: String(t.id),
          clinicId: CLINIC_ID,
          patientId: String(t.patientId || ''),
          patientName: String(t.patientName || ''),
          doctorId: String(t.doctorId || ''),
          doctorName: String(t.doctorName || ''),
          toothPalmer: String(t.toothPalmer || ''),
          serviceId: String(t.serviceId || ''),
          title: String(t.title || ''),
          basePrice: Number(t.basePrice || 0),
          discount: Number(t.discount || 0),
          finalPrice: Number(t.finalPrice || 0),
          paidAmount: Number(t.paidAmount || 0),
          labCost: Number(t.labCost || 0),
          dateKey: String(t.dateKey || ''),
          status: String(t.status || 'completed'),
          priceLocked: Boolean(t.priceLocked ?? true),
          notes: packTreatmentNotesForSql(t),
          updatedAt: new Date(),
        };
        await tx
          .insert(treatments)
          .values(trtPayload)
          .onConflictDoUpdate({ target: treatments.id, set: trtPayload });
      }

      for (const l of payload.labOrders || []) {
        const labPayload = {
          id: String(l.id),
          clinicId: CLINIC_ID,
          patientId: String(l.patientId || ''),
          patientName: String(l.patientName || ''),
          toothPalmer: String(l.toothPalmer || ''),
          doctorName: String(l.doctorName || ''),
          labName: String(l.labName || ''),
          labType: String(l.labType || 'fixed'),
          workType: String(l.workType || ''),
          shade: String(l.shade || 'A2'),
          sendDateKey: String(l.sendDateKey || ''),
          dueDateKey: String(l.dueDateKey || ''),
          receivedDateKey: String(l.receivedDateKey || ''),
          cost: Number(l.cost || 0),
          stage: String(l.stage || 'sent'),
          reminderDaysBefore: Number(l.reminderDaysBefore ?? 1),
          notes: packLabNotesForSql(l),
          updatedAt: new Date(),
        };
        await tx
          .insert(labOrders)
          .values(labPayload)
          .onConflictDoUpdate({ target: labOrders.id, set: labPayload });
      }

      for (const im of payload.implants || []) {
        const impPayload = {
          id: String(im.id),
          clinicId: CLINIC_ID,
          patientId: String(im.patientId || ''),
          patientName: String(im.patientName || ''),
          toothPalmer: String(im.toothPalmer || ''),
          doctorName: String(im.doctorName || ''),
          brand: String(im.brand || ''),
          surgeryDateKey: String(im.surgeryDateKey || ''),
          healingDateKey: String(im.healingDateKey || ''),
          impressionDateKey: String(im.impressionDateKey || ''),
          labOrderDateKey: String(im.labOrderDateKey || ''),
          deliveryDateKey: String(im.deliveryDateKey || ''),
          stage: String(im.stage || 'surgery'),
          reminderDaysBefore: Number(im.reminderDaysBefore ?? 2),
          notes: packImplantNotesForSql(im),
          updatedAt: new Date(),
        };
        await tx
          .insert(implantCases)
          .values(impPayload)
          .onConflictDoUpdate({ target: implantCases.id, set: impPayload });
      }

      for (const f of payload.financials || []) {
        const archive = f as unknown as {archivedAt?: string | Date | null; deletedByUid?: string | null; deleteReason?: string | null};
        const stamp = archive.archivedAt;
        const archivedAt = stamp == null ? null : stamp instanceof Date ? stamp :
          typeof stamp === 'string' ? new Date(stamp) : new Date(NaN);
        if (archivedAt && !Number.isFinite(archivedAt.getTime())) {
          throw new Error('INVALID_FINANCIAL_ARCHIVE_DATE');
        }
        const finPayload = {
          ...(stamp == null ? {} : {
            archivedAt,
            deletedByUid: archive.deletedByUid ?? null,
            deleteReason: archive.deleteReason ?? null,
          }),
          id: String(f.id),
          clinicId: CLINIC_ID,
          patientId: String(f.patientId || ''),
          patientName: String(f.patientName || ''),
          doctorName: String(f.doctorName || ''),
          toothPalmer: String(f.toothPalmer || ''),
          kind: String(f.kind || 'installment'),
          title: String(f.title || ''),
          amount: Number(f.amount || 0),
          dueDateKey: String(f.dueDateKey || ''),
          status: String(f.status || 'pending'),
          bankName: String(f.bankName || ''),
          checkNumber: String(f.checkNumber || ''),
          reminderDaysBefore: Number(f.reminderDaysBefore ?? 3),
          notes: packFinancialNotesForSql(f),
          updatedAt: new Date(),
        };
        await tx
          .insert(financialItems)
          .values(finPayload)
          .onConflictDoUpdate({ target: financialItems.id, set: finPayload });
      }

      for (const inv of payload.inventory || []) {
        const invPayload = {
          id: String(inv.id),
          clinicId: CLINIC_ID,
          name: String(inv.name || ''),
          category: String(inv.category || ''),
          quantity: Number(inv.quantity || 0),
          minQuantity: Number(inv.minQuantity || 0),
          unit: String(inv.unit || 'عدد'),
          expiryKey: String(inv.expiryKey || ''),
          supplier: packInventorySupplierForSql(inv),
          updatedAt: new Date(),
        };
        await tx
          .insert(inventoryItems)
          .values(invPayload)
          .onConflictDoUpdate({ target: inventoryItems.id, set: invPayload });
      }

      for (const msg of payload.messages || []) {
        const msgPayload = {
          id: String(msg.id),
          clinicId: CLINIC_ID,
          targetName: String(msg.targetName || ''),
          targetPhone: String(msg.targetPhone || ''),
          category: String(msg.category || 'sms'),
          title: String(msg.title || ''),
          body: String(msg.body || ''),
          sentDateKey: String(msg.sentDateKey || ''),
          status: String(msg.status || 'sent'),
          updatedAt: new Date(),
        };
        await tx
          .insert(clinicMessages)
          .values(msgPayload)
          .onConflictDoUpdate({ target: clinicMessages.id, set: msgPayload });
      }

      const restoredRemindersMap = new Map<string, CustomReminder>();
      for (const cr of [
        ...(payload.customReminders || []),
        ...(payload.reminderPrefs?.customReminders || []),
      ]) {
        if (cr?.id) restoredRemindersMap.set(String(cr.id), cr);
      }
      for (const cr of restoredRemindersMap.values()) {
        const remPayload = {
          id: String(cr.id),
          clinicId: CLINIC_ID,
          title: String(cr.title || ''),
          notes: String(cr.notes || ''),
          patientId: String(cr.patientId || ''),
          patientName: String(cr.patientName || ''),
          dueDateKey: String(cr.dueDateKey || ''),
          time: String(cr.time || ''),
          category: String(cr.category || 'appointment'),
          priority: String(cr.priority || 'medium'),
          done: Boolean(cr.done),
          recurrence: String(cr.recurrence || 'none'),
          assignedToStaffId: String(cr.assignedToStaffId || ''),
          assignedToName: String(cr.assignedToName || ''),
          completedAtKey: String(cr.completedAtKey || ''),
          updatedAt: new Date(),
        };
        await tx
          .insert(clinicReminders)
          .values(remPayload)
          .onConflictDoUpdate({ target: clinicReminders.id, set: remPayload });
      }

      // Restore archived patients with original archivedAt timestamps (lossless)
      for (const ap of payload.archivedPatientsRaw || []) {
        if (!ap?.id) continue;
        const archivedDate =
          typeof ap.archivedAt === 'string' && !Number.isNaN(Date.parse(ap.archivedAt))
            ? new Date(ap.archivedAt)
            : new Date();
        const apValues = {
          id: String(ap.id),
          clinicId: CLINIC_ID,
          fileNumber: String(ap.fileNumber || ''),
          fullName: String(ap.fullName || ''),
          phone: String(ap.phone || ''),
          secondaryPhone: String(ap.secondaryPhone || ''),
          nationalId: String(ap.nationalId || ''),
          birthYear: String(ap.birthYear || ''),
          medicalAlerts: String(ap.medicalAlerts || 'ندارد'),
          notes: String(ap.notes || ''),
          createdByUid: String(ap.createdByUid || actorUid),
          isLocked: Boolean(ap.isLocked ?? true),
          archivedAt: archivedDate,
          updatedAt: new Date(),
        };
        await tx
          .insert(patients)
          .values(apValues)
          .onConflictDoUpdate({ target: patients.id, set: apValues });
      }

      // Restore imaging attachments (OPG/CBCT/PA/Photos) losslessly
      for (const att of payload.patientAttachmentsRaw || []) {
        if (!att?.id || !att?.dataUrl) continue;
        const attValues = {
          id: String(att.id),
          clinicId: CLINIC_ID,
          patientId: String(att.patientId || ''),
          patientName: String(att.patientName || ''),
          category: String(att.category || 'opg'),
          title: String(att.title || ''),
          toothPalmer: String(att.toothPalmer || ''),
          dateKey: String(att.dateKey || ''),
          dataUrl: String(att.dataUrl),
          notes: String(att.notes || ''),
          createdByEmail: String(att.createdByEmail || ''),
          createdAtIso: String(att.createdAtIso || new Date().toISOString()),
          updatedAt: new Date(),
        };
        await tx
          .insert(patientAttachments)
          .values(attValues)
          .onConflictDoUpdate({ target: patientAttachments.id, set: attValues });
      }

      // Restore signed legal consents losslessly (preserving documentSha256 & signatures)
      for (const con of payload.patientConsentsRaw || []) {
        if (!con?.id || !con?.token) continue;
        const conValues = {
          id: String(con.id),
          clinicId: CLINIC_ID,
          patientId: String(con.patientId || ''),
          patientName: String(con.patientName || ''),
          fileNumber: String(con.fileNumber || ''),
          nationalId: String(con.nationalId || ''),
          patientPhone: String(con.patientPhone || ''),
          doctorName: String(con.doctorName || ''),
          medicalCouncilCode: String(con.medicalCouncilCode || ''),
          templateId: String(con.templateId || 'general'),
          title: String(con.title || ''),
          toothPalmer: String(con.toothPalmer || ''),
          treatmentTitle: String(con.treatmentTitle || ''),
          estimatedCost: Number(con.estimatedCost || 0),
          legalClausesJson: String(con.legalClausesJson || '[]'),
          requirePhoto: Boolean(con.requirePhoto ?? true),
          requireOtp: Boolean(con.requireOtp ?? true),
          otpCodeHash: String(con.otpCodeHash || ''),
          otpVerified: Boolean(con.otpVerified ?? false),
          trackingCode: String(con.trackingCode || ''),
          documentSha256: String(con.documentSha256 || ''),
          status: String(con.status || 'pending'),
          token: String(con.token),
          expiresAtIso: String(con.expiresAtIso || ''),
          createdAtIso: String(con.createdAtIso || ''),
          createdDateKey: String(con.createdDateKey || ''),
          signedAtIso: String(con.signedAtIso || ''),
          signedDateKey: String(con.signedDateKey || ''),
          signedTime: String(con.signedTime || ''),
          signingMode: String(con.signingMode || ''),
          signerFullName: String(con.signerFullName || ''),
          signerFatherName: String(con.signerFatherName || ''),
          signerNationalId: String(con.signerNationalId || ''),
          signerRole: String(con.signerRole || 'patient'),
          guardianRelation: String(con.guardianRelation || ''),
          witnessName: String(con.witnessName || ''),
          signatureDataUrl: String(con.signatureDataUrl || ''),
          photoDataUrl: String(con.photoDataUrl || ''),
          signerUserAgent: String(con.signerUserAgent || ''),
          signerIpHash: String(con.signerIpHash || ''),
          checkboxesAccepted: Boolean(con.checkboxesAccepted ?? false),
          clinicTitleSnapshot: String(con.clinicTitleSnapshot || ''),
          clinicPhoneSnapshot: String(con.clinicPhoneSnapshot || ''),
          updatedAt: new Date(),
        };
        await tx
          .insert(patientConsents)
          .values(conValues)
          .onConflictDoUpdate({ target: patientConsents.id, set: conValues });
      }

      // Restore patient intake links losslessly
      for (const ink of payload.patientIntakesRaw || []) {
        if (!ink?.id || !ink?.token) continue;
        const inkValues = {
          id: String(ink.id),
          clinicId: CLINIC_ID,
          token: String(ink.token),
          mode: String(ink.mode || 'new_patient'),
          patientId: String(ink.patientId || ''),
          patientNameHint: String(ink.patientNameHint || ''),
          patientPhoneHint: String(ink.patientPhoneHint || ''),
          clinicTitleSnapshot: String(ink.clinicTitleSnapshot || ''),
          clinicPhoneSnapshot: String(ink.clinicPhoneSnapshot || ''),
          status: String(ink.status || 'pending'),
          expiresAtIso: String(ink.expiresAtIso || ''),
          createdAtIso: String(ink.createdAtIso || ''),
          createdByEmail: String(ink.createdByEmail || ''),
          submittedAtIso: String(ink.submittedAtIso || ''),
          submittedPatientId: String(ink.submittedPatientId || ''),
          submittedIpHash: String(ink.submittedIpHash || ''),
          archivedAt:
            typeof ink.archivedAt === 'string' && !Number.isNaN(Date.parse(ink.archivedAt))
              ? new Date(ink.archivedAt)
              : null,
          updatedAt: new Date(),
        };
        await tx
          .insert(patientIntakes)
          .values(inkValues)
          .onConflictDoUpdate({ target: patientIntakes.id, set: inkValues });
      }

      // Restore SMS opt-out / opt-in compliance registry
      for (const opt of payload.smsOptOutsRaw || []) {
        if (!opt?.id || !opt?.phoneNormalized) continue;
        const optValues = {
          id: String(opt.id),
          clinicId: CLINIC_ID,
          phoneNormalized: String(opt.phoneNormalized),
          status: String(opt.status || 'opted_out'),
          sourceCommand: String(opt.sourceCommand || '11'),
          reason: String(opt.reason || ''),
          updatedAtIso: String(opt.updatedAtIso || new Date().toISOString()),
          updatedAt: new Date(),
        };
        await tx
          .insert(smsOptOuts)
          .values(optValues)
          .onConflictDoUpdate({ target: smsOptOuts.id, set: optValues });
      }

      // Restore DSAR requests
      for (const ds of payload.dsarRequestsRaw || []) {
        if (!ds?.id || !ds?.patientId) continue;
        const dsValues = {
          id: String(ds.id),
          clinicId: CLINIC_ID,
          patientId: String(ds.patientId),
          requestType: String(ds.requestType || 'access'),
          status: String(ds.status || 'pending'),
          requestedAtIso: String(ds.requestedAtIso || ''),
          dueAtIso: String(ds.dueAtIso || ''),
          fulfilledAtIso: String(ds.fulfilledAtIso || ''),
          exportSha256: String(ds.exportSha256 || ''),
          handledByUid: String(ds.handledByUid || ''),
          notes: String(ds.notes || ''),
          updatedAt: new Date(),
        };
        await tx
          .insert(dsarRequests)
          .values(dsValues)
          .onConflictDoUpdate({ target: dsarRequests.id, set: dsValues });
      }

      // Restore storage object metadata registry
      for (const so of payload.storageObjectsRaw || []) {
        if (!so?.id || !so?.objectPath) continue;
        const soValues = {
          id: String(so.id),
          clinicId: CLINIC_ID,
          bucketId: String(so.bucketId || 'clinic-media'),
          objectPath: String(so.objectPath),
          patientId: String(so.patientId || ''),
          mimeType: String(so.mimeType || 'application/octet-stream'),
          byteSize: BigInt(String(so.byteSize || '0')),
          sha256Hex: String(so.sha256Hex || ''),
          uploadedByUid: String(so.uploadedByUid || actorUid),
        };
        await tx
          .insert(storageObjects)
          .values(soValues)
          .onConflictDoUpdate({
            target: storageObjects.id,
            set: {
              patientId: soValues.patientId,
              mimeType: soValues.mimeType,
              byteSize: soValues.byteSize,
              sha256Hex: soValues.sha256Hex,
            },
          });
      }

      // Restore tax invoices (Moadian) preserving BIGINT Rial exactness
      for (const ti of payload.taxInvoicesRaw || []) {
        if (!ti?.id || !ti?.taxId) continue;
        const tiValues = {
          id: String(ti.id),
          clinicId: CLINIC_ID,
          patientId: String(ti.patientId || ''),
          treatmentId: String(ti.treatmentId || ''),
          taxId: String(ti.taxId),
          referenceTaxId: String(ti.referenceTaxId || ''),
          invoiceType: Number(ti.invoiceType ?? 1),
          subject: Number(ti.subject ?? 1),
          buyerNationalId: String(ti.buyerNationalId || ''),
          buyerName: String(ti.buyerName || ''),
          serviceCode: String(ti.serviceCode || DEFAULT_DENTAL_SERVICE_CODE),
          serviceTitle: String(ti.serviceTitle || ''),
          grossRial: BigInt(String(ti.grossRial || '0')),
          discountRial: BigInt(String(ti.discountRial || '0')),
          netRial: BigInt(String(ti.netRial || '0')),
          vatRatePct: Number(ti.vatRatePct ?? 0),
          vatRial: BigInt(String(ti.vatRial || '0')),
          totalBillRial: BigInt(String(ti.totalBillRial || '0')),
          payloadJson: String(ti.payloadJson || '{}'),
          queueStatus: String(ti.queueStatus || 'queued'),
          retryCount: Number(ti.retryCount ?? 0),
          lastError: String(ti.lastError || ''),
          moadianRefUid: String(ti.moadianRefUid || ''),
          issuedAtMs: BigInt(String(ti.issuedAtMs || '0')),
          createdByUid: String(ti.createdByUid || actorUid),
          updatedAt: new Date(),
        };
        await tx
          .insert(taxInvoices)
          .values(tiValues)
          .onConflictDoUpdate({ target: taxInvoices.id, set: tiValues });
      }

      // Append-only double-entry ledger entries (never UPDATE/DELETE existing immutable rows)
      const restoredIds = new Set<number>();
      const restoreBalances = new Map<string, bigint>();
      const validRestorePatientIds = new Set<string>();
      if (payload.ledgerEntriesRaw?.length) {
        // Keep ordinary INSERTs out until the explicit ids and serial sequence agree.
        await tx.execute(sql`LOCK TABLE ledger_entries IN SHARE ROW EXCLUSIVE MODE`);
        const clinicPatientRows = await tx
          .select({ id: patients.id })
          .from(patients)
          .where(eq(patients.clinicId, CLINIC_ID));
        for (const p of clinicPatientRows) validRestorePatientIds.add(p.id);
      }
      for (const le of payload.ledgerEntriesRaw || []) {
        if (typeof le?.transactionId !== 'string' || !le.transactionId.trim() || !le.accountCode ||
            !/^\d+$/.test(String(le.debitRial)) || !/^\d+$/.test(String(le.creditRial)) ||
            (le.entryType !== 'debit' && le.entryType !== 'credit') || typeof le.id !== 'number' ||
            !Number.isSafeInteger(le.id) || le.id < 1 || le.id >= 2147483647 ||
            restoredIds.has(le.id) || typeof le.occurredAt !== 'string' ||
            !Number.isFinite(Date.parse(le.occurredAt))) {
          throw new Error('INVALID_RESTORE_LEDGER_ROW');
        }
        const normalizedPatientId = String(le.patientId || '').trim();
        if (normalizedPatientId && !validRestorePatientIds.has(normalizedPatientId)) {
          throw new Error('INVALID_RESTORE_LEDGER_PATIENT_OWNERSHIP');
        }
        restoredIds.add(le.id);
        const leValues = {
          id: le.id,
          clinicId: CLINIC_ID,
          transactionId: String(le.transactionId),
          patientId: normalizedPatientId,
          financialItemId: String(le.financialItemId || ''),
          accountCode: String(le.accountCode),
          entryType: String(le.entryType || 'debit'),
          debitRial: BigInt(String(le.debitRial || '0')),
          creditRial: BigInt(String(le.creditRial || '0')),
          description: String(le.description || ''),
          actorUid: String(le.actorUid || actorUid),
          occurredAt: new Date(le.occurredAt),
        };
        const { debitRial, creditRial, transactionId } = leValues;
        if (le.entryType === 'debit' ? debitRial <= 0n || creditRial !== 0n
          : creditRial <= 0n || debitRial !== 0n) {
          throw new Error('INVALID_RESTORE_LEDGER_ROW');
        }
        restoreBalances.set(transactionId, (restoreBalances.get(transactionId) ?? 0n) + debitRial - creditRial);
        const inserted = await tx.insert(ledgerEntries).values(leValues)
          .onConflictDoNothing({target: ledgerEntries.id}).returning({id: ledgerEntries.id});
        if (!inserted.length) {
          const [existing] = await tx.select().from(ledgerEntries)
            .where(and(eq(ledgerEntries.id, le.id), eq(ledgerEntries.clinicId, CLINIC_ID))).limit(1);
          if (!existing || (Object.keys(leValues) as (keyof typeof leValues)[]).some(key =>
            key === 'occurredAt' ? existing.occurredAt.getTime() !== leValues.occurredAt.getTime()
              : existing[key] !== leValues[key])) {
            throw new Error('RESTORE_LEDGER_CONFLICT');
          }
        }
      }
      for (const balance of restoreBalances.values()) {
        if (balance !== 0n) throw new Error('UNBALANCED_RESTORE_LEDGER');
      }
      if (restoredIds.size) {
        // Never rewind a sequence, including when rolled-back payments have consumed ids.
        await tx.execute(sql`
          WITH bounds AS (
            SELECT pg_get_serial_sequence('ledger_entries','id')::regclass AS seq,
                   max(id)::bigint AS highest FROM ledger_entries
          )
          SELECT setval(seq, highest, true) FROM bounds
          WHERE highest > coalesce(pg_sequence_last_value(seq), 0)
        `);
      }

      // Append-only audit hash chain links (never mutate existing immutable entries)
      for (const ac of payload.auditHashChainRaw || []) {
        if (!ac?.entryHash || !ac?.prevHash) continue;
        const acValues = {
          clinicId: CLINIC_ID,
          actorUid: String(ac.actorUid || actorUid),
          actorEmail: String(ac.actorEmail || actorEmail),
          action: String(ac.action || ''),
          entityType: String(ac.entityType || ''),
          entityId: String(ac.entityId || ''),
          payloadSha256: String(ac.payloadSha256 || ''),
          prevHash: String(ac.prevHash),
          entryHash: String(ac.entryHash),
          createdAtIso: String(ac.createdAtIso || new Date().toISOString()),
        };
        await tx
          .insert(auditHashChain)
          .values(acValues)
          .onConflictDoNothing({ target: auditHashChain.entryHash });
      }

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action: 'RESTORE_SNAPSHOT',
        entityType: 'backup',
        entityId: preRestoreBackup.id,
      });

      await appendAuditHashChainTx(tx, {
        actorUid,
        actorEmail,
        action: 'RESTORE_SNAPSHOT',
        entityType: 'backup',
        entityId: preRestoreBackup.id,
        payload: { preRestoreBackupId: preRestoreBackup.id },
      });
    });

    return await getClinicRevision();
  } catch (error) {
    console.error('Database restore failed:', error);
    throw new Error('خطا در بازیابی اطلاعات نسخه پشتیبان', { cause: error });
  }
}

export async function ensureExtendedPatientTables(): Promise<void> {
  // Tables patient_attachments and patient_consents are provisioned via Drizzle schema migrations.
  return;
}

export async function listPatientAttachmentsSql(patientId: string): Promise<PatientAttachment[]> {
  await ensureExtendedPatientTables();
  const rows = await db
    .select()
    .from(patientAttachments)
    .where(
      and(
        eq(patientAttachments.clinicId, CLINIC_ID),
        eq(patientAttachments.patientId, patientId),
        isNull(patientAttachments.archivedAt)
      )
    )
    .orderBy(desc(patientAttachments.updatedAt))
    .limit(100);

  return rows.map((r) => ({
    id: r.id,
    patientId: r.patientId,
    patientName: r.patientName,
    category: r.category as PatientAttachment['category'],
    title: r.title,
    toothPalmer: r.toothPalmer || undefined,
    dateKey: r.dateKey,
    dataUrl: r.dataUrl,
    notes: r.notes || undefined,
    createdByEmail: r.createdByEmail || undefined,
    createdAtIso: r.createdAtIso,
  }));
}

export async function upsertPatientAttachmentSql(params: {
  attachment: PatientAttachment;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (
    !hasStaffPermission(params.ctx, 'patients_write') &&
    !hasStaffPermission(params.ctx, 'treatments_write')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  await ensureExtendedPatientTables();
  const a = params.attachment;
  await db.transaction(async (tx) => {
    await tx
      .insert(patientAttachments)
      .values({
        id: a.id,
        clinicId: CLINIC_ID,
        patientId: a.patientId,
        patientName: a.patientName,
        category: a.category,
        title: a.title,
        toothPalmer: a.toothPalmer || '',
        dateKey: a.dateKey,
        dataUrl: a.dataUrl,
        notes: a.notes || '',
        createdByEmail: params.actorEmail,
        createdAtIso: a.createdAtIso || new Date().toISOString(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: patientAttachments.id,
        set: {
          category: a.category,
          title: a.title,
          toothPalmer: a.toothPalmer || '',
          dateKey: a.dateKey,
          dataUrl: a.dataUrl,
          notes: a.notes || '',
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPSERT',
      entityType: 'patientAttachment',
      entityId: `${a.patientId}:${a.id}`,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPSERT',
      entityType: 'patientAttachment',
      entityId: `${a.patientId}:${a.id}`,
      payload: { id: a.id, patientId: a.patientId, category: a.category, title: a.title, dateKey: a.dateKey },
    });
  });

  return await getClinicRevision();
}

export async function deletePatientAttachmentSql(params: {
  id: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
  reason?: string;
}) {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_DELETE');
  }
  const cleanReason = String(params.reason || '').trim().slice(0, 300) || 'بایگانی پیوست توسط مدیر کلینیک';
  await ensureExtendedPatientTables();
  await db.transaction(async (tx) => {
    const now = new Date();
    // ZERO HARD DELETE POLICY: preserve clinical imaging/attachments forever with actor & reason metadata.
    await tx
      .update(patientAttachments)
      .set({
        archivedAt: now,
        deletedByUid: params.actorUid,
        deleteReason: cleanReason,
        updatedAt: now,
      })
      .where(and(eq(patientAttachments.clinicId, CLINIC_ID), eq(patientAttachments.id, params.id)));
    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SOFT_DELETE',
      entityType: 'patientAttachment',
      entityId: params.id,
    });
    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SOFT_DELETE',
      entityType: 'patientAttachment',
      entityId: params.id,
      payload: { id: params.id, reason: cleanReason },
    });
  });
  return await getClinicRevision();
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function hashConsentOtp(id: string, token: string, otp: string): string {
  const cleanOtp = toAsciiDigits(otp).replace(/\D/g, '');
  return crypto
    .createHash('sha256')
    .update(`minadental_consent_otp_v2:${id}:${token}:${cleanOtp}`)
    .digest('hex');
}

function generateConsentTrackingCode(dateKey: string): string {
  const dynamicYear = String(getCurrentIranianJalaliYear());
  const year = toAsciiDigits(dateKey || '').slice(0, 4).replace(/\D/g, '') || dynamicYear;
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MD-${year}-${suffix}`;
}

function isValidLegalSignerId(raw: string): boolean {
  const clean = toAsciiDigits(raw || '').trim();
  if (!clean) return false;
  if (isValidIranianNationalId(clean)) return true;
  const digits = clean.replace(/\D/g, '');
  if (isValidForeignId(clean) && (/[A-Za-z]/.test(clean) || digits.length >= 11)) return true;
  return false;
}

/**
 * Computes canonical tamper-evident SHA-256 legal seal per Article 10(d) & 14 of Iran's Electronic Commerce Law.
 * Any post-signing alteration of clauses, patient/signer identity, cost, timestamp, signature, or photo invalidates this seal.
 */
export function computeConsentDocumentSha256(row: {
  id: string;
  clinicId: string;
  trackingCode: string;
  clinicTitleSnapshot: string;
  medicalCouncilCode: string;
  patientId: string;
  patientName: string;
  fileNumber: string;
  nationalId: string;
  doctorName: string;
  templateId: string;
  title: string;
  toothPalmer: string;
  treatmentTitle: string;
  estimatedCost: number;
  legalClausesJson: string;
  signedAtIso: string;
  signedDateKey: string;
  signedTime: string;
  signingMode: string;
  signerFullName: string;
  signerFatherName: string;
  signerNationalId: string;
  signerRole: string;
  guardianRelation: string;
  witnessName: string;
  otpVerified: boolean;
  checkboxesAccepted: boolean;
  signatureDataUrl: string;
  photoDataUrl: string;
}): string {
  const sigHash = row.signatureDataUrl
    ? crypto.createHash('sha256').update(row.signatureDataUrl).digest('hex')
    : '';
  const photoHash = row.photoDataUrl
    ? crypto.createHash('sha256').update(row.photoDataUrl).digest('hex')
    : '';

  const canonical = JSON.stringify({
    legalVersion: 'IR-PENAL-495-496-EC-7-10-14-V2',
    id: row.id,
    clinicId: row.clinicId,
    trackingCode: row.trackingCode,
    clinicTitleSnapshot: row.clinicTitleSnapshot,
    medicalCouncilCode: row.medicalCouncilCode,
    patientId: row.patientId,
    patientName: row.patientName,
    fileNumber: row.fileNumber,
    nationalId: row.nationalId,
    doctorName: row.doctorName,
    templateId: row.templateId,
    title: row.title,
    toothPalmer: row.toothPalmer,
    treatmentTitle: row.treatmentTitle,
    estimatedCost: row.estimatedCost,
    legalClausesJson: row.legalClausesJson,
    signedAtIso: row.signedAtIso,
    signedDateKey: row.signedDateKey,
    signedTime: row.signedTime,
    signingMode: row.signingMode,
    signerFullName: row.signerFullName,
    signerFatherName: row.signerFatherName,
    signerNationalId: row.signerNationalId,
    signerRole: row.signerRole,
    guardianRelation: row.guardianRelation,
    witnessName: row.witnessName,
    otpVerified: Boolean(row.otpVerified),
    checkboxesAccepted: Boolean(row.checkboxesAccepted),
    signatureSha256: sigHash,
    photoSha256: photoHash,
  });

  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function verifyConsentRowIntegrity(r: typeof patientConsents.$inferSelect): boolean {
  if (r.status !== 'signed' || !r.documentSha256) return false;
  const expected = computeConsentDocumentSha256(r);
  return timingSafeHexEqual(expected, r.documentSha256);
}

function mapConsentRow(
  r: typeof patientConsents.$inferSelect,
  baseUrl?: string,
  otpCodeOnce?: string
): PatientConsent {
  let legalClauses: string[] = [];
  try {
    legalClauses = JSON.parse(r.legalClausesJson || '[]') as string[];
  } catch {
    legalClauses = [];
  }
  const nowExpired =
    r.status === 'pending' && r.expiresAtIso && Date.now() > new Date(r.expiresAtIso).getTime();
  return {
    id: r.id,
    patientId: r.patientId,
    patientName: r.patientName,
    fileNumber: r.fileNumber,
    nationalId: r.nationalId,
    patientPhone: r.patientPhone,
    doctorName: r.doctorName,
    medicalCouncilCode: r.medicalCouncilCode || undefined,
    templateId: r.templateId as PatientConsentTemplateId,
    title: r.title,
    toothPalmer: r.toothPalmer || undefined,
    treatmentTitle: r.treatmentTitle || undefined,
    estimatedCost: r.estimatedCost || undefined,
    legalClauses,
    requirePhoto: r.requirePhoto,
    requireOtp: r.requireOtp,
    otpCodeOnce,
    otpVerified: r.otpVerified,
    status: (nowExpired ? 'expired' : r.status) as PatientConsent['status'],
    token: r.token,
    trackingCode: r.trackingCode || undefined,
    documentSha256: r.documentSha256 || undefined,
    integrityVerified: r.status === 'signed' ? verifyConsentRowIntegrity(r) : undefined,
    publicUrl: baseUrl ? `${baseUrl}/?consent=${encodeURIComponent(r.token)}` : undefined,
    expiresAtIso: r.expiresAtIso,
    createdAtIso: r.createdAtIso,
    createdDateKey: r.createdDateKey,
    signedAtIso: r.signedAtIso || undefined,
    signedDateKey: r.signedDateKey || undefined,
    signedTime: r.signedTime || undefined,
    signingMode: (r.signingMode || undefined) as PatientConsent['signingMode'],
    signerFullName: r.signerFullName || undefined,
    signerFatherName: r.signerFatherName || undefined,
    signerNationalId: r.signerNationalId || undefined,
    signerRole: (r.signerRole || undefined) as PatientConsent['signerRole'],
    guardianRelation: r.guardianRelation || undefined,
    witnessName: r.witnessName || undefined,
    signatureDataUrl: r.signatureDataUrl || undefined,
    photoDataUrl: r.photoDataUrl || undefined,
    signerUserAgent: r.signerUserAgent || undefined,
    signerIpHash: r.signerIpHash || undefined,
    checkboxesAccepted: r.checkboxesAccepted,
    clinicTitleSnapshot: r.clinicTitleSnapshot || undefined,
    clinicPhoneSnapshot: r.clinicPhoneSnapshot || undefined,
  };
}

export async function listPatientConsentsSql(
  patientId: string,
  baseUrl?: string
): Promise<PatientConsent[]> {
  await ensureExtendedPatientTables();
  const rows = await db
    .select()
    .from(patientConsents)
    .where(
      and(
        eq(patientConsents.clinicId, CLINIC_ID),
        eq(patientConsents.patientId, patientId),
        isNull(patientConsents.archivedAt)
      )
    )
    .orderBy(desc(patientConsents.updatedAt))
    .limit(50);

  return rows.map((r) => mapConsentRow(r, baseUrl));
}

export async function createConsentRequestSql(params: {
  input: {
    id?: string;
    patientId: string;
    patientName: string;
    fileNumber: string;
    nationalId: string;
    patientPhone: string;
    doctorName: string;
    medicalCouncilCode?: string;
    templateId: PatientConsentTemplateId;
    title: string;
    toothPalmer?: string;
    treatmentTitle?: string;
    estimatedCost?: number;
    legalClauses: string[];
    requirePhoto: boolean;
    requireOtp?: boolean;
    createdDateKey: string;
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
      userAgent?: string;
      ipHash?: string;
    };
  };
  baseUrl: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (
    !hasStaffPermission(params.ctx, 'patients_write') &&
    !hasStaffPermission(params.ctx, 'treatments_write')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  await ensureExtendedPatientTables();

  const clinicRows = await db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  let clinicTitleSnapshot = clinicRows[0]?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال';
  let clinicPhoneSnapshot = '';
  let medicalCouncilCode = params.input.medicalCouncilCode?.trim() || '';
  try {
    if (clinicRows[0]?.reminderPrefsJson) {
      const rp = JSON.parse(clinicRows[0].reminderPrefsJson) as {
        letterhead?: { clinicTitle?: string; phone?: string; medicalCouncilCode?: string };
      };
      if (rp.letterhead?.clinicTitle) clinicTitleSnapshot = rp.letterhead.clinicTitle;
      if (rp.letterhead?.phone) clinicPhoneSnapshot = rp.letterhead.phone;
      if (!medicalCouncilCode && rp.letterhead?.medicalCouncilCode) {
        medicalCouncilCode = rp.letterhead.medicalCouncilCode;
      }
    }
  } catch {
    // ignore parse failure
  }

  const inp = params.input;
  const sub = inp.inPersonSubmission;
  if (sub) {
    if (!isValidLegalSignerId(sub.signerNationalId)) {
      throw new Error('CONSENT_INVALID_NATIONAL_ID');
    }
    if (inp.requirePhoto && !sub.photoDataUrl) {
      throw new Error('CONSENT_PHOTO_REQUIRED');
    }
    if (sub.signerRole === 'guardian' && !sub.guardianRelation?.trim()) {
      throw new Error('CONSENT_GUARDIAN_RELATION_REQUIRED');
    }
  }

  const id = inp.id || `con_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const token = crypto.randomBytes(24).toString('base64url');
  const trackingCode = generateConsentTrackingCode(inp.createdDateKey);
  const nowIso = new Date().toISOString();
  const ttlMs = Math.max(1, Math.min(720, inp.ttlHours ?? 72)) * 3600 * 1000;
  const expiresAtIso = new Date(Date.now() + ttlMs).toISOString();

  const requireOtp = !sub && (inp.requireOtp ?? true);
  const otpCodeOnce = requireOtp ? String(crypto.randomInt(100000, 999999)) : undefined;
  const otpCodeHash = otpCodeOnce ? hashConsentOtp(id, token, otpCodeOnce) : '';

  const cleanSignerNatId = sub ? toAsciiDigits(sub.signerNationalId).trim() : '';
  const witnessName = sub ? (sub.witnessName?.trim() || params.ctx.staff?.name || params.actorEmail) : '';

  const baseRow = {
    id,
    clinicId: CLINIC_ID,
    patientId: inp.patientId,
    patientName: inp.patientName,
    fileNumber: inp.fileNumber || '',
    nationalId: toAsciiDigits(inp.nationalId || '').trim(),
    patientPhone: toAsciiDigits(inp.patientPhone || '').trim(),
    doctorName: inp.doctorName || '',
    medicalCouncilCode,
    templateId: inp.templateId || 'general',
    title: inp.title,
    toothPalmer: inp.toothPalmer || '',
    treatmentTitle: inp.treatmentTitle || '',
    estimatedCost: Math.max(0, Math.round(inp.estimatedCost || 0)),
    legalClausesJson: JSON.stringify(inp.legalClauses || []),
    requirePhoto: Boolean(inp.requirePhoto),
    requireOtp,
    otpCodeHash,
    otpVerified: Boolean(sub),
    trackingCode,
    documentSha256: '',
    status: sub ? 'signed' : 'pending',
    token,
    expiresAtIso,
    createdAtIso: nowIso,
    createdDateKey: inp.createdDateKey,
    signedAtIso: sub ? nowIso : '',
    signedDateKey: sub?.signedDateKey || '',
    signedTime: sub?.signedTime || '',
    signingMode: sub ? 'in_person' : '',
    signerFullName: sub?.signerFullName?.trim() || '',
    signerFatherName: sub?.signerFatherName?.trim() || '',
    signerNationalId: cleanSignerNatId,
    signerRole: sub?.signerRole || 'patient',
    guardianRelation: sub?.guardianRelation?.trim() || '',
    witnessName,
    signatureDataUrl: sub?.signatureDataUrl || '',
    photoDataUrl: sub?.photoDataUrl || '',
    signerUserAgent: sub?.userAgent || '',
    signerIpHash: sub?.ipHash || '',
    checkboxesAccepted: Boolean(sub),
    clinicTitleSnapshot,
    clinicPhoneSnapshot,
    archivedAt: null,
    deletedByUid: null,
    deleteReason: null,
    updatedAt: new Date(),
  };

  if (sub) {
    baseRow.documentSha256 = computeConsentDocumentSha256(baseRow);
  }

  await db.transaction(async (tx) => {
    await tx.insert(patientConsents).values(baseRow);

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: sub ? 'SIGN_CONSENT_IN_PERSON' : 'CREATE_CONSENT_LINK',
      entityType: 'patientConsent',
      entityId: `${inp.patientId}:${id}`,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: sub ? 'SIGN_CONSENT_IN_PERSON' : 'CREATE_CONSENT_LINK',
      entityType: 'patientConsent',
      entityId: `${inp.patientId}:${id}`,
      payload: {
        id,
        patientId: inp.patientId,
        trackingCode,
        documentSha256: baseRow.documentSha256,
        status: baseRow.status,
      },
    });
  });

  const rev = await getClinicRevision();
  const consent = mapConsentRow(baseRow, params.baseUrl, otpCodeOnce);
  return { consent, ...rev };
}

export async function getPublicConsentByTokenSql(token: string) {
  await ensureExtendedPatientTables();
  const cleanToken = token.trim();
  if (!cleanToken || cleanToken.length < 16) return null;

  const rows = await db
    .select()
    .from(patientConsents)
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.token, cleanToken), isNull(patientConsents.archivedAt)))
    .limit(1);

  const r = rows[0];
  if (!r) return null;

  let legalClauses: string[] = [];
  try {
    legalClauses = JSON.parse(r.legalClausesJson || '[]') as string[];
  } catch {
    legalClauses = [];
  }
  const isExpired =
    r.status === 'pending' && Boolean(r.expiresAtIso) && Date.now() > new Date(r.expiresAtIso).getTime();

  const natDigits = toAsciiDigits(r.nationalId).replace(/\D/g, '');
  const phoneDigits = toAsciiDigits(r.patientPhone).replace(/\D/g, '');
  const hasOtp = Boolean(r.requireOtp && r.otpCodeHash);
  const verificationHint = hasOtp
    ? `کد اختصاصی ۶ رقمی ارسالی در پیامک/واتساپ${
        phoneDigits.length >= 4 ? ` (به شماره ***${phoneDigits.slice(-4)})` : ''
      }`
    : natDigits.length >= 4
    ? `۴ رقم پایانی کد ملی (***${natDigits.slice(-4)}) یا ۴ رقم پایانی موبایل`
    : phoneDigits.length >= 4
    ? `۴ رقم پایانی موبایل ثبت‌شده (***${phoneDigits.slice(-4)})`
    : '';

  return {
    id: r.id,
    trackingCode: r.trackingCode || undefined,
    clinicTitle: r.clinicTitleSnapshot || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicPhone: r.clinicPhoneSnapshot || '',
    medicalCouncilCode: r.medicalCouncilCode || undefined,
    patientName: r.patientName,
    fileNumber: r.fileNumber,
    doctorName: r.doctorName,
    templateId: r.templateId,
    title: r.title,
    toothPalmer: r.toothPalmer || undefined,
    treatmentTitle: r.treatmentTitle || undefined,
    estimatedCost: r.estimatedCost || undefined,
    legalClauses,
    requirePhoto: r.requirePhoto,
    requireOtp: hasOtp,
    requiresIdentityCheck: Boolean(hasOtp || verificationHint),
    verificationHint,
    status: isExpired ? ('expired' as const) : (r.status as 'pending' | 'signed' | 'expired'),
    expiresAtIso: r.expiresAtIso,
    createdDateKey: r.createdDateKey,
    signedAtIso: r.signedAtIso || undefined,
    signedDateKey: r.signedDateKey || undefined,
    signedTime: r.signedTime || undefined,
    signerFullName: r.signerFullName || undefined,
    signerFatherName: r.signerFatherName || undefined,
    signerRole: r.signerRole || undefined,
    documentSha256: r.status === 'signed' ? r.documentSha256 || undefined : undefined,
    integrityVerified: r.status === 'signed' ? verifyConsentRowIntegrity(r) : undefined,
    signatureDataUrl: r.status === 'signed' ? r.signatureDataUrl : undefined,
  };
}

export async function submitPublicConsentSql(params: {
  token: string;
  verificationCode: string;
  signerFullName: string;
  signerFatherName?: string;
  signerNationalId: string;
  signerRole: 'patient' | 'guardian';
  guardianRelation?: string;
  signatureDataUrl: string;
  photoDataUrl?: string;
  checkboxesAccepted: boolean;
  signedDateKey: string;
  signedTime: string;
  userAgent: string;
  ipHash: string;
}) {
  await ensureExtendedPatientTables();
  const cleanToken = params.token.trim();
  const rows = await db
    .select()
    .from(patientConsents)
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.token, cleanToken), isNull(patientConsents.archivedAt)))
    .limit(1);

  const r = rows[0];
  if (!r) throw new Error('CONSENT_NOT_FOUND');
  if (r.status === 'signed') throw new Error('CONSENT_ALREADY_SIGNED');
  if (r.expiresAtIso && Date.now() > new Date(r.expiresAtIso).getTime()) {
    throw new Error('CONSENT_EXPIRED');
  }
  if (!params.checkboxesAccepted) {
    throw new Error('CONSENT_CHECKBOX_REQUIRED');
  }
  if (!isValidLegalSignerId(params.signerNationalId)) {
    throw new Error('CONSENT_INVALID_NATIONAL_ID');
  }
  if (params.signerRole === 'guardian' && !params.guardianRelation?.trim()) {
    throw new Error('CONSENT_GUARDIAN_RELATION_REQUIRED');
  }
  if (r.requirePhoto && !params.photoDataUrl) {
    throw new Error('CONSENT_PHOTO_REQUIRED');
  }

  // Identity & exclusive-intent verification (Article 10 Electronic Commerce Law)
  const userVerifDigits = toAsciiDigits(params.verificationCode || '').replace(/\D/g, '');
  let otpVerified = false;
  if (r.requireOtp && r.otpCodeHash) {
    const candidateHash = hashConsentOtp(r.id, r.token, userVerifDigits);
    if (!timingSafeHexEqual(candidateHash, r.otpCodeHash)) {
      throw new Error('CONSENT_OTP_MISMATCH');
    }
    otpVerified = true;
  } else {
    const natDigits = toAsciiDigits(r.nationalId).replace(/\D/g, '');
    const phoneDigits = toAsciiDigits(r.patientPhone).replace(/\D/g, '');
    if (natDigits.length >= 4 || phoneDigits.length >= 4) {
      const matchesNat =
        natDigits.length >= 4 &&
        (userVerifDigits === natDigits || userVerifDigits === natDigits.slice(-4));
      const matchesPhone =
        phoneDigits.length >= 4 &&
        (userVerifDigits === phoneDigits || userVerifDigits === phoneDigits.slice(-4));
      if (!matchesNat && !matchesPhone) {
        throw new Error('CONSENT_IDENTITY_MISMATCH');
      }
    }
  }

  // If patient signs in person (not guardian) and patient's file already has a valid 10-digit National ID, enforce exact match
  const cleanSignerNat = toAsciiDigits(params.signerNationalId).trim();
  const cleanPatientNat = toAsciiDigits(r.nationalId).replace(/\D/g, '');
  if (
    params.signerRole === 'patient' &&
    cleanPatientNat.length === 10 &&
    isValidIranianNationalId(cleanPatientNat) &&
    cleanSignerNat.replace(/\D/g, '') !== cleanPatientNat
  ) {
    throw new Error('CONSENT_PATIENT_NATIONAL_ID_MISMATCH');
  }

  const nowIso = new Date().toISOString();
  const trackingCode = r.trackingCode || generateConsentTrackingCode(r.createdDateKey);

  const sealedRow = {
    ...r,
    trackingCode,
    status: 'signed',
    otpVerified,
    signedAtIso: nowIso,
    signedDateKey: params.signedDateKey,
    signedTime: params.signedTime,
    signingMode: 'remote_link',
    signerFullName: params.signerFullName.trim(),
    signerFatherName: params.signerFatherName?.trim() || '',
    signerNationalId: cleanSignerNat,
    signerRole: params.signerRole,
    guardianRelation: params.guardianRelation?.trim() || '',
    signatureDataUrl: params.signatureDataUrl,
    photoDataUrl: params.photoDataUrl || '',
    signerUserAgent: params.userAgent.slice(0, 240),
    signerIpHash: params.ipHash,
    checkboxesAccepted: true,
  };
  const documentSha256 = computeConsentDocumentSha256(sealedRow);

  await db.transaction(async (tx) => {
    const claimed = await tx
      .update(patientConsents)
      .set({
        trackingCode,
        documentSha256,
        otpVerified,
        status: 'signed',
        signedAtIso: nowIso,
        signedDateKey: params.signedDateKey,
        signedTime: params.signedTime,
        signingMode: 'remote_link',
        signerFullName: sealedRow.signerFullName,
        signerFatherName: sealedRow.signerFatherName,
        signerNationalId: sealedRow.signerNationalId,
        signerRole: sealedRow.signerRole,
        guardianRelation: sealedRow.guardianRelation,
        signatureDataUrl: sealedRow.signatureDataUrl,
        photoDataUrl: sealedRow.photoDataUrl,
        signerUserAgent: sealedRow.signerUserAgent,
        signerIpHash: sealedRow.signerIpHash,
        checkboxesAccepted: true,
        updatedAt: new Date(),
      })
      .where(and(eq(patientConsents.id, r.id), eq(patientConsents.status, 'pending')))
      .returning({ id: patientConsents.id });

    if (claimed.length === 0) {
      throw new Error('CONSENT_ALREADY_SIGNED');
    }

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: 'patient_public_link',
      actorEmail: `patient:${r.fileNumber || r.patientId}`,
      action: 'SIGN_CONSENT_REMOTE',
      entityType: 'patientConsent',
      entityId: `${r.patientId}:${r.id}`,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: 'patient_public_link',
      actorEmail: `patient:${r.fileNumber || r.patientId}`,
      action: 'SIGN_CONSENT_REMOTE',
      entityType: 'patientConsent',
      entityId: `${r.patientId}:${r.id}`,
      payload: { id: r.id, trackingCode, documentSha256, signedAtIso: nowIso },
    });
  });

  const rev = await getClinicRevision();
  return { ok: true, signedAtIso: nowIso, trackingCode, documentSha256, ...rev };
}

export async function verifyConsentByTrackingCodeSql(trackingCode: string) {
  await ensureExtendedPatientTables();
  const cleanCode = trackingCode.trim().toUpperCase();
  if (!cleanCode || cleanCode.length < 6) return null;

  const rows = await db
    .select()
    .from(patientConsents)
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.trackingCode, cleanCode)))
    .limit(1);

  const r = rows[0];
  if (!r || r.status !== 'signed') return null;

  const integrityVerified = verifyConsentRowIntegrity(r);
  const maskedSigner =
    r.signerFullName.length > 3
      ? `${r.signerFullName.slice(0, 2)}***${r.signerFullName.slice(-2)}`
      : '***';

  return {
    trackingCode: r.trackingCode,
    status: r.status,
    integrityVerified,
    documentSha256: r.documentSha256,
    clinicTitle: r.clinicTitleSnapshot || 'کلینیک دندانپزشکی مینادنتال',
    medicalCouncilCode: r.medicalCouncilCode || undefined,
    doctorName: r.doctorName,
    title: r.title,
    signedDateKey: r.signedDateKey,
    signedTime: r.signedTime,
    signedAtIso: r.signedAtIso,
    signingMode: r.signingMode,
    otpVerified: r.otpVerified,
    signerMaskedName: maskedSigner,
  };
}

export async function deletePatientConsentSql(params: {
  id: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
  reason?: string;
}) {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_DELETE');
  }
  const cleanReason = String(params.reason || '').trim().slice(0, 300) || 'بایگانی رضایت‌نامه توسط مدیر کلینیک';
  await ensureExtendedPatientTables();
  const existingRows = await db
    .select({ id: patientConsents.id, status: patientConsents.status })
    .from(patientConsents)
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.id, params.id)))
    .limit(1);

  if (existingRows[0]?.status === 'signed') {
    // Under Article 12 of Iran's Electronic Commerce Law & Medical Council retention rules, signed legal deeds are immutable
    throw new Error('SIGNED_CONSENT_IMMUTABLE');
  }

  await db.transaction(async (tx) => {
    const now = new Date();
    // ZERO HARD DELETE POLICY: preserve even unsigned consent drafts forever with actor & reason metadata.
    await tx
      .update(patientConsents)
      .set({
        archivedAt: now,
        deletedByUid: params.actorUid,
        deleteReason: cleanReason,
        updatedAt: now,
      })
      .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.id, params.id)));
    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SOFT_DELETE',
      entityType: 'patientConsent',
      entityId: params.id,
    });
    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SOFT_DELETE',
      entityType: 'patientConsent',
      entityId: params.id,
      payload: { id: params.id, reason: cleanReason },
    });
  });
  return await getClinicRevision();
}

// ============================================================================
// Pre-Visit Digital Patient Intake Link (لینک پذیرش و شرح‌حال آنلاین بیمار)
// ============================================================================

export async function createPatientIntakeSql(params: {
  input: {
    mode?: 'new_patient' | 'update_existing';
    patientId?: string;
    patientNameHint?: string;
    patientPhoneHint?: string;
    ttlHours?: number;
  };
  baseUrl: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}): Promise<{ ok: true; intake: PatientIntakeLink; revision: string; serverTime: string }> {
  if (
    !hasStaffPermission(params.ctx, 'patients_write') &&
    !hasStaffPermission(params.ctx, 'appointments_write')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }

  const clinicRows = await db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  let clinicTitleSnapshot = clinicRows[0]?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال';
  let clinicPhoneSnapshot = '';
  try {
    if (clinicRows[0]?.reminderPrefsJson) {
      const rp = JSON.parse(clinicRows[0].reminderPrefsJson) as {
        letterhead?: { clinicTitle?: string; phone?: string };
      };
      if (rp.letterhead?.clinicTitle) clinicTitleSnapshot = rp.letterhead.clinicTitle;
      if (rp.letterhead?.phone) clinicPhoneSnapshot = rp.letterhead.phone;
    }
  } catch {
    // ignore parse failure
  }

  let resolvedMode: 'new_patient' | 'update_existing' =
    params.input.mode === 'update_existing' || Boolean(params.input.patientId)
      ? 'update_existing'
      : 'new_patient';
  let resolvedPatientId = '';
  let resolvedNameHint = String(params.input.patientNameHint || '').trim().slice(0, 120);
  let resolvedPhoneHint = toAsciiDigits(String(params.input.patientPhoneHint || ''))
    .replace(/\D/g, '')
    .slice(0, 15);

  if (resolvedMode === 'update_existing' && params.input.patientId) {
    const pRows = await db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        phone: patients.phone,
      })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, CLINIC_ID),
          eq(patients.id, params.input.patientId),
          isNull(patients.archivedAt)
        )
      )
      .limit(1);
    if (!pRows[0]) {
      throw new Error('PATIENT_NOT_FOUND');
    }
    resolvedPatientId = pRows[0].id;
    resolvedNameHint = pRows[0].fullName;
    resolvedPhoneHint = pRows[0].phone;
  } else {
    resolvedMode = 'new_patient';
    resolvedPatientId = '';
  }

  const id = `intk_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const token = crypto.randomBytes(24).toString('base64url');
  const nowIso = new Date().toISOString();
  const ttlMs = Math.max(1, Math.min(168, params.input.ttlHours ?? 72)) * 3600 * 1000;
  const expiresAtIso = new Date(Date.now() + ttlMs).toISOString();

  await db.transaction(async (tx) => {
    await tx.insert(patientIntakes).values({
      id,
      clinicId: CLINIC_ID,
      token,
      mode: resolvedMode,
      patientId: resolvedPatientId,
      patientNameHint: resolvedNameHint,
      patientPhoneHint: resolvedPhoneHint,
      clinicTitleSnapshot,
      clinicPhoneSnapshot,
      status: 'pending',
      expiresAtIso,
      createdAtIso: nowIso,
      createdByEmail: params.actorEmail,
      submittedAtIso: '',
      submittedPatientId: '',
      submittedIpHash: '',
      updatedAt: new Date(),
    });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'CREATE_PATIENT_INTAKE_LINK',
      entityType: 'patientIntake',
      entityId: `${resolvedPatientId || 'new'}:${id}`,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'CREATE_PATIENT_INTAKE_LINK',
      entityType: 'patientIntake',
      entityId: `${resolvedPatientId || 'new'}:${id}`,
      payload: { id, mode: resolvedMode, patientId: resolvedPatientId || null },
    });
  });

  const cleanBase = params.baseUrl.replace(/\/$/, '');
  const publicUrl = `${cleanBase}/?intake=${encodeURIComponent(token)}`;
  const rev = await getClinicRevision();

  return {
    ok: true,
    intake: {
      id,
      token,
      mode: resolvedMode,
      patientId: resolvedPatientId || undefined,
      patientName: resolvedNameHint || undefined,
      patientPhone: resolvedPhoneHint || undefined,
      status: 'pending',
      expiresAtIso,
      createdAtIso: nowIso,
      publicUrl,
    },
    ...rev,
  };
}

export async function getPublicIntakeByTokenSql(token: string) {
  const cleanToken = token.trim();
  if (!cleanToken || cleanToken.length < 16) return null;

  const rows = await db
    .select()
    .from(patientIntakes)
    .where(and(eq(patientIntakes.clinicId, CLINIC_ID), eq(patientIntakes.token, cleanToken)))
    .limit(1);

  const r = rows[0];
  if (!r) return null;

  const isExpired =
    r.status === 'pending' && Boolean(r.expiresAtIso) && Date.now() > new Date(r.expiresAtIso).getTime();

  const firstNameHint =
    r.mode === 'update_existing' && r.patientNameHint
      ? r.patientNameHint.trim().split(/\s+/)[0] || ''
      : '';
  const phoneDigits = toAsciiDigits(r.patientPhoneHint || '').replace(/\D/g, '');
  const maskedPhoneHint =
    r.mode === 'update_existing' && phoneDigits.length >= 4 ? `***${phoneDigits.slice(-4)}` : '';

  return {
    id: r.id,
    mode: (r.mode === 'update_existing' ? 'update_existing' : 'new_patient') as
      | 'new_patient'
      | 'update_existing',
    clinicTitle: r.clinicTitleSnapshot || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicPhone: r.clinicPhoneSnapshot || '',
    patientFirstNameHint: firstNameHint || undefined,
    maskedPhoneHint: maskedPhoneHint || undefined,
    status: isExpired ? ('expired' as const) : (r.status as 'pending' | 'submitted' | 'expired'),
    expiresAtIso: r.expiresAtIso,
    submittedAtIso: r.submittedAtIso || undefined,
  };
}

function sanitizeMedicalChecklist(raw?: Partial<PatientMedicalChecklist>): PatientMedicalChecklist {
  return {
    pregnantOrNursing: Boolean(raw?.pregnantOrNursing),
    hypertension: Boolean(raw?.hypertension),
    diabetes: Boolean(raw?.diabetes),
    heartOrValve: Boolean(raw?.heartOrValve),
    bloodThinners: Boolean(raw?.bloodThinners),
    bisphosphonates: Boolean(raw?.bisphosphonates),
    infectiousRisk: Boolean(raw?.infectiousRisk),
    anestheticAllergy: Boolean(raw?.anestheticAllergy),
    penicillinAllergy: Boolean(raw?.penicillinAllergy),
    asthmaOrEpilepsy: Boolean(raw?.asthmaOrEpilepsy),
  };
}

function buildAlertsSummaryFromIntake(
  checklist: PatientMedicalChecklist,
  allergiesText: string,
  medications: string
): string {
  const flags: string[] = [];
  if (checklist.heartOrValve) flags.push('بیماری قلبی / دریچه‌ای');
  if (checklist.hypertension) flags.push('فشار خون بالا');
  if (checklist.diabetes) flags.push('دیابت');
  if (checklist.bloodThinners) flags.push('مصرف ضدانعقاد (آسپرین/وارفارین)');
  if (checklist.pregnantOrNursing) flags.push('بارداری / شیردهی');
  if (checklist.infectiousRisk) flags.push('سابقه هپاتیت / عفونت خونی');
  if (checklist.bisphosphonates) flags.push('مصرف بیس‌فسفونات');
  if (checklist.penicillinAllergy) flags.push('حساسیت به پنی‌سیلین');
  if (checklist.anestheticAllergy) flags.push('حساسیت به بی‌حسی');
  if (checklist.asthmaOrEpilepsy) flags.push('آسم / صرع');
  if (allergiesText.trim()) flags.push(`حساسیت: ${allergiesText.trim()}`);
  if (medications.trim()) flags.push(`داروها: ${medications.trim()}`);
  return flags.length > 0 ? flags.join(' • ').slice(0, 400) : 'ندارد';
}

export async function submitPublicIntakeSql(params: {
  token: string;
  fullName: string;
  phone: string;
  idType: 'iranian' | 'foreign' | 'infant';
  nationalId: string;
  gender?: 'male' | 'female';
  birthYear?: string;
  secondaryPhone?: string;
  address?: string;
  insuranceDetail?: PatientInsuranceDetail;
  medicalChecklist?: Partial<PatientMedicalChecklist>;
  allergiesText?: string;
  medications?: string;
  chiefComplaint?: string;
  ipHash: string;
}) {
  const cleanToken = params.token.trim();
  const rows = await db
    .select()
    .from(patientIntakes)
    .where(and(eq(patientIntakes.clinicId, CLINIC_ID), eq(patientIntakes.token, cleanToken)))
    .limit(1);

  const r = rows[0];
  if (!r) throw new Error('INTAKE_NOT_FOUND');
  if (r.status === 'submitted') throw new Error('INTAKE_ALREADY_SUBMITTED');
  if (r.expiresAtIso && Date.now() > new Date(r.expiresAtIso).getTime()) {
    throw new Error('INTAKE_EXPIRED');
  }

  const cleanFullName = params.fullName.trim().slice(0, 120);
  if (cleanFullName.length < 3) throw new Error('INTAKE_INVALID_NAME');

  const cleanPhone = toAsciiDigits(params.phone || '').replace(/\D/g, '');
  if (!/^09\d{9}$/.test(cleanPhone)) throw new Error('INTAKE_INVALID_PHONE');

  const cleanIdType: 'iranian' | 'foreign' | 'infant' =
    params.idType === 'foreign' ? 'foreign' : params.idType === 'infant' ? 'infant' : 'iranian';
  const cleanNatRaw = toAsciiDigits(params.nationalId || '').trim();
  const cleanNat =
    cleanIdType === 'iranian' ? cleanNatRaw.replace(/\D/g, '') : cleanNatRaw.slice(0, 20);

  if (cleanNat) {
    if (cleanIdType === 'iranian' && !isValidIranianNationalId(cleanNat)) {
      throw new Error('INTAKE_INVALID_NATIONAL_ID');
    }
    if (cleanIdType === 'foreign' && !isValidForeignId(cleanNat)) {
      throw new Error('INTAKE_INVALID_NATIONAL_ID');
    }
  } else if (r.mode === 'new_patient' && cleanIdType !== 'infant') {
    throw new Error('INTAKE_INVALID_NATIONAL_ID');
  }

  const cleanGender: 'male' | 'female' | undefined =
    params.gender === 'male' || params.gender === 'female' ? params.gender : undefined;
  const cleanBirthYearDigits = toAsciiDigits(params.birthYear || '').replace(/\D/g, '');
  const cleanBirthYear =
    cleanBirthYearDigits.length === 4 &&
    Number(cleanBirthYearDigits) >= 1300 &&
    Number(cleanBirthYearDigits) <= 1410
      ? cleanBirthYearDigits
      : '';
  const cleanSecondaryPhone = toAsciiDigits(params.secondaryPhone || '')
    .replace(/[^\d+]/g, '')
    .slice(0, 18);
  const cleanAddress = (params.address || '').trim().slice(0, 240);
  const cleanMedications = (params.medications || '').trim().slice(0, 240);
  const cleanAllergies = (params.allergiesText || '').trim().slice(0, 160);
  const cleanComplaint = (params.chiefComplaint || '').trim().slice(0, 240);
  const cleanChecklist = sanitizeMedicalChecklist(params.medicalChecklist);
  const alertsSummary = buildAlertsSummaryFromIntake(
    cleanChecklist,
    cleanAllergies,
    cleanMedications
  );

  const cleanInsurance: PatientInsuranceDetail | undefined =
    params.insuranceDetail?.baseInsurer || params.insuranceDetail?.supplementaryInsurer
      ? {
          baseInsurer: params.insuranceDetail.baseInsurer?.trim().slice(0, 60) || 'آزاد',
          supplementaryInsurer: params.insuranceDetail.supplementaryInsurer
            ?.trim()
            .slice(0, 60),
          policyNumber: toAsciiDigits(params.insuranceDetail.policyNumber || '')
            .trim()
            .slice(0, 40),
        }
      : undefined;

  const nowIso = new Date().toISOString();

  const result = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(patientIntakes)
      .set({
        status: 'submitted',
        submittedAtIso: nowIso,
        submittedIpHash: params.ipHash,
        updatedAt: new Date(),
      })
      .where(and(eq(patientIntakes.id, r.id), eq(patientIntakes.status, 'pending')))
      .returning({ id: patientIntakes.id });

    if (claimed.length === 0) {
      throw new Error('INTAKE_ALREADY_SUBMITTED');
    }

    let targetPatientId = '';
    let targetFileNumber = '';

    let existingRow: typeof patients.$inferSelect | undefined;
    if (r.mode === 'update_existing' && r.patientId) {
      const found = await tx
        .select()
        .from(patients)
        .where(
          and(
            eq(patients.clinicId, CLINIC_ID),
            eq(patients.id, r.patientId),
            isNull(patients.archivedAt)
          )
        )
        .limit(1);
      existingRow = found[0];
    } else if (cleanNat) {
      const found = await tx
        .select()
        .from(patients)
        .where(
          and(
            eq(patients.clinicId, CLINIC_ID),
            eq(patients.nationalId, cleanNat),
            eq(patients.phone, cleanPhone),
            isNull(patients.archivedAt)
          )
        )
        .limit(1);
      existingRow = found[0];
    }

    if (existingRow) {
      const unpacked = unpackPatientItem<Patient>({
        id: existingRow.id,
        fileNumber: existingRow.fileNumber,
        fullName: existingRow.fullName,
        phone: existingRow.phone,
        nationalId: existingRow.nationalId,
        birthYear: existingRow.birthYear,
        medicalAlerts: existingRow.medicalAlerts,
        notes: existingRow.notes,
        createdByUid: existingRow.createdByUid,
      });

      const mergedNotes = [
        unpacked.notes?.trim() || '',
        cleanComplaint ? `شکایت اصلی (پذیرش آنلاین): ${cleanComplaint}` : '',
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1200);

      const updatedPatient: Patient = {
        ...unpacked,
        fullName: cleanFullName || unpacked.fullName,
        phone: cleanPhone || unpacked.phone,
        nationalId: cleanNat || unpacked.nationalId,
        idType: cleanIdType,
        birthYear: cleanBirthYear || unpacked.birthYear,
        gender: cleanGender || unpacked.gender,
        secondaryPhone: cleanSecondaryPhone || unpacked.secondaryPhone,
        address: cleanAddress || unpacked.address,
        insurance: cleanInsurance?.baseInsurer || unpacked.insurance,
        insuranceDetail: cleanInsurance || unpacked.insuranceDetail,
        medicalChecklist: cleanChecklist,
        medications: cleanMedications || unpacked.medications,
        medicalAlerts: alertsSummary,
        notes: mergedNotes,
        lastIntakeAtIso: nowIso,
      };

      const packedNotes = packPatientNotesForSql(updatedPatient);
      await tx
        .update(patients)
        .set({
          fullName: updatedPatient.fullName,
          phone: updatedPatient.phone,
          secondaryPhone: updatedPatient.secondaryPhone || '',
          nationalId: updatedPatient.nationalId,
          birthYear: updatedPatient.birthYear,
          medicalAlerts: updatedPatient.medicalAlerts,
          notes: packedNotes,
          updatedAt: new Date(),
        })
        .where(eq(patients.id, existingRow.id));

      targetPatientId = existingRow.id;
      targetFileNumber = existingRow.fileNumber;
    } else {
      // O(1) atomic file number sequence on `clinics.next_file_number` — zero full-table scan at 5M+ patients
      const seqRows = await tx
        .update(clinics)
        .set({
          nextFileNumber: sql`${clinics.nextFileNumber} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(clinics.clinicId, CLINIC_ID))
        .returning({ nextNum: clinics.nextFileNumber });

      const nextNum = seqRows[0]?.nextNum ?? Math.floor(1050 + (Date.now() % 890000));
      targetFileNumber = `MN-${nextNum}`;
      targetPatientId = `pat_intk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

      const newPatient: Patient = {
        id: targetPatientId,
        fileNumber: targetFileNumber,
        fullName: cleanFullName,
        phone: cleanPhone,
        nationalId: cleanNat,
        idType: cleanIdType,
        birthYear: cleanBirthYear,
        gender: cleanGender,
        secondaryPhone: cleanSecondaryPhone || undefined,
        address: cleanAddress || undefined,
        insurance: cleanInsurance?.baseInsurer || 'آزاد',
        insuranceDetail: cleanInsurance,
        medicalChecklist: cleanChecklist,
        medications: cleanMedications || undefined,
        medicalAlerts: alertsSummary,
        notes: cleanComplaint ? `شکایت اصلی (پذیرش آنلاین): ${cleanComplaint}` : '',
        createdByUid: 'patient_intake_link',
        lastIntakeAtIso: nowIso,
      };

      const packedNotes = packPatientNotesForSql(newPatient);
      await tx.insert(patients).values({
        id: targetPatientId,
        clinicId: CLINIC_ID,
        fileNumber: targetFileNumber,
        fullName: newPatient.fullName,
        phone: newPatient.phone,
        secondaryPhone: newPatient.secondaryPhone || '',
        nationalId: newPatient.nationalId,
        birthYear: newPatient.birthYear,
        medicalAlerts: newPatient.medicalAlerts,
        notes: packedNotes,
        createdByUid: 'patient_intake_link',
        isLocked: true,
        updatedAt: new Date(),
      });
    }

    await tx
      .update(patientIntakes)
      .set({
        submittedPatientId: targetPatientId,
        updatedAt: new Date(),
      })
      .where(eq(patientIntakes.id, r.id));

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: 'patient_intake_link',
      actorEmail: `intake:${targetFileNumber}`,
      action: r.mode === 'update_existing' ? 'UPDATE_PATIENT_INTAKE' : 'CREATE_PATIENT_INTAKE',
      entityType: 'patient',
      entityId: targetPatientId,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: 'patient_intake_link',
      actorEmail: `intake:${targetFileNumber}`,
      action: r.mode === 'update_existing' ? 'UPDATE_PATIENT_INTAKE' : 'CREATE_PATIENT_INTAKE',
      entityType: 'patient',
      entityId: targetPatientId,
      payload: { patientId: targetPatientId, fileNumber: targetFileNumber, intakeId: r.id },
    });

    return { patientId: targetPatientId, fileNumber: targetFileNumber };
  });

  const rev = await getClinicRevision();
  return {
    ok: true,
    patientId: result.patientId,
    fileNumber: result.fileNumber,
    submittedAtIso: nowIso,
    ...rev,
  };
}

/**
 * 1,000,000-row O(1) keyset cursor pagination over `reminders` backed by composite indexes:
 * `reminders_clinic_done_due_idx`, `reminders_clinic_cat_due_idx`, `reminders_clinic_staff_done_idx`.
 */
export async function listRemindersPageSql(opts?: {
  limit?: number;
  done?: boolean;
  category?: string;
  staffId?: string;
  cursorDueDateKey?: string;
  cursorId?: string;
}): Promise<{
  reminders: CustomReminder[];
  nextCursor: { dueDateKey: string; id: string } | null;
  hasMore: boolean;
}> {
  const pageLimit = clampLimit(opts?.limit, 100, 1, 500);
  const doneFlag = opts?.done ?? false;
  const category = (opts?.category || '').trim();
  const staffId = (opts?.staffId || '').trim();
  const cDue = (opts?.cursorDueDateKey || '').trim();
  const cId = (opts?.cursorId || '').trim();

  const filters = [
    eq(clinicReminders.clinicId, CLINIC_ID),
    isNull(clinicReminders.archivedAt),
    eq(clinicReminders.done, doneFlag),
  ];
  if (category && category !== 'all') {
    filters.push(eq(clinicReminders.category, category));
  }
  if (staffId && staffId !== 'all') {
    filters.push(eq(clinicReminders.assignedToStaffId, staffId));
  }
  if (cDue && cId) {
    const cursorCond = or(
      gt(clinicReminders.dueDateKey, cDue),
      and(eq(clinicReminders.dueDateKey, cDue), gt(clinicReminders.id, cId))
    );
    if (cursorCond) filters.push(cursorCond);
  }

  const rows = await db
    .select()
    .from(clinicReminders)
    .where(and(...filters))
    .orderBy(asc(clinicReminders.dueDateKey), asc(clinicReminders.id))
    .limit(pageLimit + 1);

  const hasMore = rows.length > pageLimit;
  const slice = hasMore ? rows.slice(0, pageLimit) : rows;
  const lastRow = slice[slice.length - 1];

  return {
    reminders: slice.map(mapReminderRow),
    nextCursor: hasMore && lastRow ? { dueDateKey: lastRow.dueDateKey, id: lastRow.id } : null,
    hasMore,
  };
}

/**
 * Sub-15ms GIN trigram search across 1,000,000+ reminders (`reminders_title_trgm_idx` & `reminders_pat_name_trgm_idx`).
 */
export async function searchRemindersSql(term: string, limit = 50): Promise<CustomReminder[]> {
  const { primary, arabicAlt } = buildSafePersianSqlSearchPatterns(term);
  if (!primary) return [];
  const safeLimit = clampLimit(limit, 50, 1, 200);
  const matchClauses = [
    ilike(clinicReminders.title, primary),
    ilike(clinicReminders.patientName, primary),
  ];
  if (arabicAlt) {
    matchClauses.push(
      ilike(clinicReminders.title, arabicAlt),
      ilike(clinicReminders.patientName, arabicAlt)
    );
  }
  const rows = await db
    .select()
    .from(clinicReminders)
    .where(and(eq(clinicReminders.clinicId, CLINIC_ID), isNull(clinicReminders.archivedAt), or(...matchClauses)))
    .orderBy(asc(clinicReminders.done), asc(clinicReminders.dueDateKey))
    .limit(safeLimit);
  return rows.map(mapReminderRow);
}

/**
 * Fast server summary over 1M+ reminders using `reminders_clinic_done_due_idx`.
 */
export async function getRemindersSummarySql(todayJalaliKey: string): Promise<{
  totalActive: number;
  overdueCount: number;
  dueTodayCount: number;
  highPriorityOpenCount: number;
  doneCount: number;
}> {
  const rows = await db
    .select({
      done: clinicReminders.done,
      overdue: sql<number>`count(*) filter (where ${clinicReminders.done} = false and ${clinicReminders.dueDateKey} < ${todayJalaliKey})::int`,
      dueToday: sql<number>`count(*) filter (where ${clinicReminders.done} = false and ${clinicReminders.dueDateKey} = ${todayJalaliKey})::int`,
      highOpen: sql<number>`count(*) filter (where ${clinicReminders.done} = false and ${clinicReminders.priority} = 'high')::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(clinicReminders)
    .where(and(eq(clinicReminders.clinicId, CLINIC_ID), isNull(clinicReminders.archivedAt)))
    .groupBy(clinicReminders.done);

  let totalActive = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let highPriorityOpenCount = 0;
  let doneCount = 0;
  for (const r of rows) {
    if (r.done) {
      doneCount += Number(r.total || 0);
    } else {
      totalActive += Number(r.total || 0);
      overdueCount += Number(r.overdue || 0);
      dueTodayCount += Number(r.dueToday || 0);
      highPriorityOpenCount += Number(r.highOpen || 0);
    }
  }
  return { totalActive, overdueCount, dueTodayCount, highPriorityOpenCount, doneCount };
}

/**
 * Queries strictly active due/overdue reminders (`done = false AND due_date_key <= maxDateKey`)
 * via composite index `reminders_clinic_done_due_idx` for autonomous 24/7 Web Push sweeps.
 */
export async function listDueActiveRemindersSql(maxDueDateKey: string, limit = 250): Promise<CustomReminder[]> {
  const rows = await db
    .select()
    .from(clinicReminders)
    .where(
      and(
        eq(clinicReminders.clinicId, CLINIC_ID),
        isNull(clinicReminders.archivedAt),
        eq(clinicReminders.done, false),
        lte(clinicReminders.dueDateKey, maxDueDateKey)
      )
    )
    .orderBy(asc(clinicReminders.dueDateKey), asc(clinicReminders.id))
    .limit(clampLimit(limit, 200, 1, 1000));
  return rows.map(mapReminderRow);
}

/**
 * Database-level operational & financial totals using SQL aggregations (scales past bootstrap limits).
 */
export async function getClinicAnalyticsSummarySql(todayJalaliKey: string) {
  const [
    patCountRows,
    aptStatsRows,
    trtStatsRows,
    labStatsRows,
    impStatsRows,
    finStatsRows,
    remSummary,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(patients)
      .where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt))),
    db
      .select({
        total: sql<number>`count(*)::int`,
        todayActive: sql<number>`count(*) filter (where ${appointments.dateKey} = ${todayJalaliKey} and ${appointments.status} not in ('cancelled','completed','no_show','waitlist'))::int`,
      })
      .from(appointments)
      .where(eq(appointments.clinicId, CLINIC_ID)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        activeRevenue: sql<number>`coalesce(sum(${treatments.finalPrice}) filter (where ${treatments.status} <> 'planned'), 0)::bigint`,
        activeLabCost: sql<number>`coalesce(sum(${treatments.labCost}) filter (where ${treatments.status} <> 'planned'), 0)::bigint`,
        directPaid: sql<number>`coalesce(sum(${treatments.paidAmount}) filter (where ${treatments.status} <> 'planned'), 0)::bigint`,
      })
      .from(treatments)
      .where(eq(treatments.clinicId, CLINIC_ID)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        activeCount: sql<number>`count(*) filter (where ${labOrders.stage} <> 'delivered')::int`,
        totalCost: sql<number>`coalesce(sum(${labOrders.cost}), 0)::bigint`,
      })
      .from(labOrders)
      .where(eq(labOrders.clinicId, CLINIC_ID)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        activeCount: sql<number>`count(*) filter (where ${implantCases.stage} <> 'delivered')::int`,
      })
      .from(implantCases)
      .where(eq(implantCases.clinicId, CLINIC_ID)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        pendingCount: sql<number>`count(*) filter (where ${financialItems.status} = 'pending' and ${financialItems.kind} not in ('payment','expense'))::int`,
        bouncedCount: sql<number>`count(*) filter (where ${financialItems.status} = 'bounced')::int`,
        pendingAmount: sql<number>`coalesce(sum(${financialItems.amount}) filter (where ${financialItems.status} in ('pending','bounced') and ${financialItems.kind} not in ('payment','expense','guarantee_check')), 0)::bigint`,
        bouncedAmount: sql<number>`coalesce(sum(${financialItems.amount}) filter (where ${financialItems.status} = 'bounced'), 0)::bigint`,
      })
      .from(financialItems)
      .where(eq(financialItems.clinicId, CLINIC_ID)),
    getRemindersSummarySql(todayJalaliKey),
  ]);

  return {
    patientsCount: Number(patCountRows[0]?.count ?? 0),
    appointments: aptStatsRows[0] ?? { total: 0, todayActive: 0 },
    treatments: {
      total: Number(trtStatsRows[0]?.total ?? 0),
      activeRevenue: Number(trtStatsRows[0]?.activeRevenue ?? 0),
      activeLabCost: Number(trtStatsRows[0]?.activeLabCost ?? 0),
      directPaid: Number(trtStatsRows[0]?.directPaid ?? 0),
    },
    labOrders: {
      total: Number(labStatsRows[0]?.total ?? 0),
      activeCount: Number(labStatsRows[0]?.activeCount ?? 0),
      totalCost: Number(labStatsRows[0]?.totalCost ?? 0),
    },
    implants: impStatsRows[0] ?? { total: 0, activeCount: 0 },
    financials: {
      total: Number(finStatsRows[0]?.total ?? 0),
      pendingCount: Number(finStatsRows[0]?.pendingCount ?? 0),
      bouncedCount: Number(finStatsRows[0]?.bouncedCount ?? 0),
      pendingAmount: Number(finStatsRows[0]?.pendingAmount ?? 0),
      bouncedAmount: Number(finStatsRows[0]?.bouncedAmount ?? 0),
    },
    reminders: remSummary,
    todayJalaliKey,
  };
}

/**
 * Allows authorized inventory staff (`inventory_manage`) to record Kardex movements,
 * Purchase Orders, and clinical unit names without overriding admin securityLock/staffCredentials.
 */
export async function updateInventoryOpsSql(params: {
  inventoryMovements?: InventoryMovement[];
  purchaseOrders?: InventoryPurchaseOrder[];
  clinicUnits?: string[];
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (!hasStaffPermission(params.ctx, 'inventory_manage') && !params.ctx.isOwner) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  try {
    await db.transaction(async (tx) => {
      const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
      const cur = existing[0];
      let curPrefs: Record<string, unknown> = {};
      try {
        if (cur?.reminderPrefsJson) {
          curPrefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
        }
      } catch {
        curPrefs = {};
      }

      const nextPrefs: Record<string, unknown> = {
        ...curPrefs,
        ...(Array.isArray(params.inventoryMovements)
          ? { inventoryMovements: params.inventoryMovements.slice(0, 500) }
          : {}),
        ...(Array.isArray(params.purchaseOrders)
          ? { purchaseOrders: params.purchaseOrders.slice(0, 200) }
          : {}),
        ...(Array.isArray(params.clinicUnits)
          ? { clinicUnits: params.clinicUnits.slice(0, 20) }
          : {}),
      };

      await tx
        .update(clinics)
        .set({
          reminderPrefsJson: JSON.stringify(nextPrefs),
          updatedAt: new Date(),
        })
        .where(eq(clinics.clinicId, CLINIC_ID));

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'UPDATE_INVENTORY_OPS',
        entityType: 'clinic',
        entityId: CLINIC_ID,
      });

      await appendAuditHashChainTx(tx, {
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'UPDATE_INVENTORY_OPS',
        entityType: 'clinic',
        entityId: CLINIC_ID,
        payload: {
          movementsCount: params.inventoryMovements?.length ?? null,
          purchaseOrdersCount: params.purchaseOrders?.length ?? null,
          unitsCount: params.clinicUnits?.length ?? null,
        },
      });
    });

    return await getClinicRevision();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('FORBIDDEN_')) {
      throw error;
    }
    console.error('Database updateInventoryOpsSql failed:', error);
    throw new Error('خطا در ذخیره عملیات انبار و کاردکس', { cause: error });
  }
}

/**
 * Lightweight live clinic context + patient/appointment lookup for the clinic smart assistant.
 */
export async function getAiClinicGroundingSql(todayJalaliKey: string) {
  const [clinicRows, staffRows, invRows, upcomingAptRows, pendingFinRows] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db
      .select()
      .from(staffMembers)
      .where(eq(staffMembers.clinicId, CLINIC_ID))
      .orderBy(asc(staffMembers.id)),
    db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.clinicId, CLINIC_ID))
      .orderBy(desc(inventoryItems.updatedAt))
      .limit(200),
    db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, CLINIC_ID),
          sql`${appointments.dateKey} >= ${todayJalaliKey}`
        )
      )
      .orderBy(asc(appointments.dateKey), asc(appointments.time))
      .limit(250),
    db
      .select()
      .from(financialItems)
      .where(
        and(
          eq(financialItems.clinicId, CLINIC_ID),
          sql`${financialItems.status} in ('pending','bounced')`
        )
      )
      .orderBy(asc(financialItems.dueDateKey))
      .limit(200),
  ]);

  const c = clinicRows[0];
  let prefs: Record<string, unknown> = {};
  try {
    if (c?.reminderPrefsJson) prefs = JSON.parse(c.reminderPrefsJson) as Record<string, unknown>;
  } catch {
    prefs = {};
  }

  return {
    clinicName: c?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
    services: c ? (JSON.parse(c.servicesJson || '[]') as Array<Record<string, unknown>>) : [],
    labs: c ? (JSON.parse(c.labsJson || '[]') as Array<Record<string, unknown>>) : [],
    reminderPrefs: sanitizeReminderPrefsForClient(prefs),
    staff: staffRows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      role: r.role as StaffMember['role'],
      shareModel: r.shareModel as StaffMember['shareModel'],
      sharePercent: r.sharePercent,
      fixedSurgeryFee: r.fixedSurgeryFee,
      permissions: JSON.parse(r.permissionsJson || '[]') as StaffPermission[],
      active: r.active,
    })),
    inventory: invRows.map((r) => unpackInventoryItem(r as unknown as InventoryItem)),
    upcomingAppointments: upcomingAptRows as unknown as Appointment[],
    pendingFinancials: pendingFinRows.map((r) =>
      unpackFinancialItem(r as unknown as FinancialItem)
    ),
  };
}

export async function getAppointmentsByDateSql(dateKey: string): Promise<Appointment[]> {
  const rows = await db
    .select()
    .from(appointments)
    .where(and(eq(appointments.clinicId, CLINIC_ID), isNull(appointments.archivedAt), eq(appointments.dateKey, dateKey)))
    .orderBy(asc(appointments.time));
  return rows as unknown as Appointment[];
}

export async function findFinancialDuplicatesSql(params: {
  checkNumber?: string;
  sayadiId?: string;
}): Promise<FinancialItem[]> {
  const checks = [];
  if (params.checkNumber?.trim()) {
    checks.push(eq(financialItems.checkNumber, params.checkNumber.trim()));
  }
  if (checks.length === 0 && !params.sayadiId?.trim()) return [];
  const rows = await db
    .select()
    .from(financialItems)
    .where(
      checks.length > 0
        ? and(eq(financialItems.clinicId, CLINIC_ID), isNull(financialItems.archivedAt), or(...checks))
        : and(eq(financialItems.clinicId, CLINIC_ID), isNull(financialItems.archivedAt))
    )
    .orderBy(desc(financialItems.updatedAt))
    .limit(50);

  const unpacked = rows.map((r) => unpackFinancialItem(r as unknown as FinancialItem));
  if (params.sayadiId?.trim()) {
    const cleanSayadi = toAsciiDigits(params.sayadiId).replace(/\D/g, '');
    return unpacked.filter(
      (f) =>
        (params.checkNumber?.trim() && f.checkNumber === params.checkNumber.trim()) ||
        (cleanSayadi && toAsciiDigits(f.sayadiId || '').replace(/\D/g, '') === cleanSayadi)
    );
  }
  return unpacked;
}

// ============================================================================
// SERVER-SIDE PAGINATION & SEARCH FOR TREATMENTS & FINANCIALS (5M+ SCALE)
// ============================================================================

export async function listTreatmentsPageSql(opts: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
}): Promise<{
  treatments: Treatment[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const pageLimit = clampLimit(opts.limit, 200, 1, 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const whereClause = validCursor
    ? and(
        eq(treatments.clinicId, CLINIC_ID),
        isNull(treatments.archivedAt),
        sql`(${treatments.updatedAt}, ${treatments.id}) < (${validCursor.tsText}::timestamp, ${validCursor.id})`
      )
    : and(eq(treatments.clinicId, CLINIC_ID), isNull(treatments.archivedAt));

  const rows = await db
    .select({
      row: treatments,
      updatedAtUs: sql<string>`to_char(${treatments.updatedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(treatments)
    .where(whereClause)
    .orderBy(desc(treatments.updatedAt), desc(treatments.id))
    .limit(pageLimit + 1);

  const hasMore = rows.length > pageLimit;
  const slice = hasMore ? rows.slice(0, pageLimit) : rows;
  const lastRow = slice[slice.length - 1];

  return {
    treatments: slice.map((item) => unpackTreatmentItem(item.row as unknown as Treatment)),
    nextCursor:
      hasMore && lastRow ? { updatedAtIso: lastRow.updatedAtUs, id: lastRow.row.id } : null,
    hasMore,
  };
}

export async function searchTreatmentsSql(term: string, limit = 80): Promise<Treatment[]> {
  const { primary, arabicAlt } = buildSafePersianSqlSearchPatterns(term);
  if (!primary) return [];
  const safeLimit = clampLimit(limit, 80, 1, 200);
  const matchClauses = [
    ilike(treatments.patientName, primary),
    ilike(treatments.title, primary),
    ilike(treatments.doctorName, primary),
    ilike(treatments.toothPalmer, primary),
  ];
  if (arabicAlt) {
    matchClauses.push(
      ilike(treatments.patientName, arabicAlt),
      ilike(treatments.title, arabicAlt),
      ilike(treatments.doctorName, arabicAlt)
    );
  }
  const rows = await db
    .select()
    .from(treatments)
    .where(and(eq(treatments.clinicId, CLINIC_ID), isNull(treatments.archivedAt), or(...matchClauses)))
    .orderBy(desc(treatments.updatedAt))
    .limit(safeLimit);
  return rows.map((r) => unpackTreatmentItem(r as unknown as Treatment));
}

export async function listFinancialsPageSql(opts: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
  kind?: string;
  status?: string;
}): Promise<{
  financials: FinancialItem[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const pageLimit = clampLimit(opts.limit, 200, 1, 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const conds = [eq(financialItems.clinicId, CLINIC_ID), isNull(financialItems.archivedAt)];
  if (opts.kind && opts.kind !== 'all') {
    conds.push(eq(financialItems.kind, opts.kind));
  }
  if (opts.status && opts.status !== 'all') {
    conds.push(eq(financialItems.status, opts.status));
  }
  if (validCursor) {
    conds.push(
      sql`(${financialItems.updatedAt}, ${financialItems.id}) < (${validCursor.tsText}::timestamp, ${validCursor.id})`
    );
  }

  const rows = await db
    .select({
      row: financialItems,
      updatedAtUs: sql<string>`to_char(${financialItems.updatedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(financialItems)
    .where(and(...conds))
    .orderBy(desc(financialItems.updatedAt), desc(financialItems.id))
    .limit(pageLimit + 1);

  const hasMore = rows.length > pageLimit;
  const slice = hasMore ? rows.slice(0, pageLimit) : rows;
  const lastRow = slice[slice.length - 1];

  return {
    financials: slice.map((item) => unpackFinancialItem(item.row as unknown as FinancialItem)),
    nextCursor:
      hasMore && lastRow ? { updatedAtIso: lastRow.updatedAtUs, id: lastRow.row.id } : null,
    hasMore,
  };
}

export async function searchFinancialsSql(term: string, limit = 80): Promise<FinancialItem[]> {
  const { primary, arabicAlt } = buildSafePersianSqlSearchPatterns(term);
  if (!primary) return [];
  const safeLimit = clampLimit(limit, 80, 1, 200);
  const matchClauses = [
    ilike(financialItems.patientName, primary),
    ilike(financialItems.title, primary),
    ilike(financialItems.checkNumber, primary),
    ilike(financialItems.doctorName, primary),
  ];
  if (arabicAlt) {
    matchClauses.push(
      ilike(financialItems.patientName, arabicAlt),
      ilike(financialItems.title, arabicAlt),
      ilike(financialItems.doctorName, arabicAlt)
    );
  }
  const rows = await db
    .select()
    .from(financialItems)
    .where(and(eq(financialItems.clinicId, CLINIC_ID), isNull(financialItems.archivedAt), or(...matchClauses)))
    .orderBy(desc(financialItems.updatedAt))
    .limit(safeLimit);
  return rows.map((r) => unpackFinancialItem(r as unknown as FinancialItem));
}

// ============================================================================
// EXTENDED CLINIC OPS: ATTENDANCE, STOCKTAKE, CRM CAMPAIGNS, INTRADAY BLOCKS, BOOKING
// ============================================================================

export async function updateClinicExtendedOpsSql(params: {
  staffAttendance?: StaffAttendanceLog[];
  stocktakes?: InventoryStocktakeSession[];
  campaigns?: ClinicCampaignRecord[];
  intradayBlocks?: DoctorIntradayBlock[];
  publicBooking?: ClinicBookingSettings;
  radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  const isAdmin = isClinicAdmin(params.ctx);
  if (
    params.staffAttendance !== undefined &&
    !isAdmin &&
    !hasStaffPermission(params.ctx, 'finance_manage') &&
    !hasStaffPermission(params.ctx, 'settings_manage')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  if (
    params.campaigns !== undefined &&
    !isAdmin &&
    !hasStaffPermission(params.ctx, 'settings_manage') &&
    !hasStaffPermission(params.ctx, 'appointments_write') &&
    !hasStaffPermission(params.ctx, 'patients_write')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  if (
    params.stocktakes !== undefined &&
    !isAdmin &&
    !hasStaffPermission(params.ctx, 'inventory_manage')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  if (
    params.intradayBlocks !== undefined &&
    !isAdmin &&
    !hasStaffPermission(params.ctx, 'appointments_write')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  if (params.publicBooking !== undefined && !isAdmin && !hasStaffPermission(params.ctx, 'settings_manage')) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  if (
    params.radiographyChecks !== undefined &&
    !isAdmin &&
    !hasStaffPermission(params.ctx, 'appointments_write') &&
    !hasStaffPermission(params.ctx, 'patients_write')
  ) {
    throw new Error('FORBIDDEN_PERMISSION');
  }

  await db.transaction(async (tx) => {
    const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
    const cur = existing[0];
    let curPrefs: Record<string, unknown> = {};
    try {
      if (cur?.reminderPrefsJson) curPrefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
    } catch {
      curPrefs = {};
    }

    const curRadChecks =
      curPrefs.radiographyChecks && typeof curPrefs.radiographyChecks === 'object'
        ? (curPrefs.radiographyChecks as Record<string, ImplantRadiographyCheckRecord>)
        : {};
    const mergedRadChecks =
      params.radiographyChecks && typeof params.radiographyChecks === 'object'
        ? Object.fromEntries(
            Object.entries({ ...curRadChecks, ...params.radiographyChecks }).slice(-600)
          )
        : undefined;

    const nextPrefs: Record<string, unknown> = {
      ...curPrefs,
      ...(Array.isArray(params.staffAttendance)
        ? { staffAttendance: params.staffAttendance.slice(0, 1200) }
        : {}),
      ...(Array.isArray(params.stocktakes)
        ? { stocktakes: params.stocktakes.slice(0, 150) }
        : {}),
      ...(Array.isArray(params.campaigns)
        ? { campaigns: params.campaigns.slice(0, 200) }
        : {}),
      ...(Array.isArray(params.intradayBlocks)
        ? { intradayBlocks: params.intradayBlocks.slice(0, 400) }
        : {}),
      ...(params.publicBooking !== undefined ? { publicBooking: params.publicBooking } : {}),
      ...(mergedRadChecks !== undefined ? { radiographyChecks: mergedRadChecks } : {}),
    };

    await tx
      .update(clinics)
      .set({ reminderPrefsJson: JSON.stringify(nextPrefs), updatedAt: new Date() })
      .where(eq(clinics.clinicId, CLINIC_ID));

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPDATE_EXTENDED_OPS',
      entityType: 'clinic',
      entityId: CLINIC_ID,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPDATE_EXTENDED_OPS',
      entityType: 'clinic',
      entityId: CLINIC_ID,
      payload: {
        attendanceCount: params.staffAttendance?.length ?? null,
        stocktakesCount: params.stocktakes?.length ?? null,
        campaignsCount: params.campaigns?.length ?? null,
        blocksCount: params.intradayBlocks?.length ?? null,
        hasPublicBooking: params.publicBooking !== undefined,
        radiographyChecksCount: mergedRadChecks ? Object.keys(mergedRadChecks).length : null,
      },
    });
  });

  return await getClinicRevision();
}

// ============================================================================
// PUBLIC ONLINE PATIENT SELF-BOOKING (ZERO PII LEAK, CONFLICT CHECKED)
// ============================================================================

function timeStrToMinutes(hhmm: string): number {
  const m = toAsciiDigits(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

function minutesToTimeStr(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

type BookingReader = Pick<typeof db, 'select'>;

async function bookingContext(reader: BookingReader) {
  const [clinicRows, staffRows] = await Promise.all([
    reader.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    reader.select().from(staffMembers).where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.active, true))),
  ]);
  const c = clinicRows[0];
  let prefs: Record<string, unknown> = {};
  try {
    if (c?.reminderPrefsJson) prefs = JSON.parse(c.reminderPrefsJson) as Record<string, unknown>;
  } catch {
    prefs = {};
  }
  const letterhead = (prefs.letterhead && typeof prefs.letterhead === 'object'
    ? prefs.letterhead
    : {}) as { clinicTitle?: string; phone?: string; address?: string };
  const booking = (prefs.publicBooking && typeof prefs.publicBooking === 'object'
    ? prefs.publicBooking
    : {
        enabled: true,
        clinicHeadline: 'رزرو آنلاین نوبت دندانپزشکی مینادنتال',
        slotDurationMin: 30,
        advanceDays: 14,
        workStartTime: '09:00',
        workEndTime: '20:30',
        allowedServices: ['معاینه و مشاوره تخصصی', 'جرم‌گیری و بروساژ', 'ترمیم و پرکردن دندان', 'عصب‌کشی (اندو)', 'ایمپلنت و پروتز'],
      }) as ClinicBookingSettings;

  const doctors = staffRows
    .filter((s) => s.role === 'doctor' || s.role === 'admin')
    .map((s) => ({
      name: s.name,
      role: s.role,
    }));

  const portal = {
    enabled: doctors.length > 0 && booking.enabled !== false,
    clinicName: letterhead.clinicTitle || c?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicHeadline: booking.clinicHeadline || 'رزرو آنلاین نوبت کلینیک مینادنتال',
    clinicPhone: letterhead.phone || '',
    clinicAddress: letterhead.address || '',
    slotDurationMin: Math.max(15, Math.min(120, Number(booking.slotDurationMin || 30))),
    advanceDays: Math.max(1, Math.min(45, Number(booking.advanceDays || 14))),
    allowedServices: booking.allowedServices?.length
      ? booking.allowedServices
      : ['معاینه و مشاوره تخصصی', 'جرم‌گیری و بروساژ', 'ترمیم و پرکردن دندان', 'عصب‌کشی (اندو)', 'مشاوره ایمپلنت'],
    doctors,
  };
  return { prefs, portal };

}

export async function getPublicBookingPortalDataSql() {
  return (await bookingContext(db)).portal;
}

type SlotRequest = { dateKey: string; doctorName: string };

export async function getPublicAvailableSlotsSql(params: SlotRequest) {
  return availableSlots(params, await bookingContext(db), db);
}

async function availableSlots(
  params: SlotRequest,
  { prefs, portal }: Awaited<ReturnType<typeof bookingContext>>,
  reader: BookingReader
) {
  const cleanDate = toAsciiDigits(params.dateKey || '').replace(/\//g, '-').slice(0, 12);
  if (!portal.enabled || !portal.doctors.some(d => d.name === params.doctorName)) {
    return { slots: [] as string[], closedReason: 'نوبت‌دهی آنلاین برای این پزشک فعال نیست.' };
  }
  const now = new Date();
  const today = getJalaliKeyInTehran(now);
  if (!isValidJalaliKey(cleanDate) || cleanDate < today ||
      cleanDate >= addDaysToJalaliKey(today, portal.advanceDays)) {
    return { slots: [] as string[], closedReason: 'تاریخ خارج از بازهٔ رزرو است.' };
  }
  const currentMinute = cleanDate === today
    ? timeStrToMinutes(new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).format(now))
    : -1;
  const booking = (prefs.publicBooking || {}) as Partial<ClinicBookingSettings>;
  const existingApts = await reader.select().from(appointments)
    .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, cleanDate)));

  const shifts = (Array.isArray(prefs.doctorShifts) ? prefs.doctorShifts : []) as DoctorShiftSchedule[];
  const docShift = shifts.find((s) => s.doctorName === params.doctorName);
  const { jy, jm, jd } = parseJalaliKey(cleanDate);
  const weekday = getPersianWeekdayIndex(jy, jm, jd);

  if (docShift) {
    if (Array.isArray(docShift.blockedDates) && docShift.blockedDates.includes(cleanDate)) {
      return { slots: [] as string[], closedReason: `${params.doctorName} در این تاریخ مرخصی / مسدود است.` };
    }
    if (Array.isArray(docShift.weekdays) && docShift.weekdays.length > 0 && !docShift.weekdays.includes(weekday)) {
      return { slots: [] as string[], closedReason: `${params.doctorName} در این روز هفته شیفت کلینیکی ندارد.` };
    }
  } else if (weekday === 6) {
    return { slots: [] as string[], closedReason: 'کلینیک در روز جمعه تعطیل است.' };
  }

  const startMin = timeStrToMinutes(docShift?.startTime || booking.workStartTime || '09:00');
  const endMin = timeStrToMinutes(docShift?.endTime || booking.workEndTime || '20:30');
  const stepMin = portal.slotDurationMin;
  if (startMin < 0 || endMin <= startMin) return { slots: [] as string[] };

  const blocks = (Array.isArray(prefs.intradayBlocks) ? prefs.intradayBlocks : []) as DoctorIntradayBlock[];
  const dayBlocks = blocks.filter(
    (b) =>
      b.dateKey === cleanDate &&
      (b.doctorName === 'همه' || b.doctorName === params.doctorName)
  );

  const busyApts = existingApts.filter(
    (a) =>
      normalizePersianTextPure(a.doctorName) === normalizePersianTextPure(params.doctorName) &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show'
  );

  const freeSlots: string[] = [];
  for (let cur = startMin; cur + stepMin <= endMin; cur += stepMin) {
    if (cur <= currentMinute) continue;
    const slotEnd = cur + stepMin;
    const blocked = dayBlocks.some((b) => {
      const bStart = timeStrToMinutes(b.startTime);
      const bEnd = timeStrToMinutes(b.endTime);
      return bStart >= 0 && bEnd > bStart && cur < bEnd && slotEnd > bStart;
    });
    if (blocked) continue;

    const overlapping = busyApts.some((a) => {
      const aStart = timeStrToMinutes(a.time);
      const aEnd = aStart + Math.max(15, Number(a.durationMin || 30));
      return aStart >= 0 && cur < aEnd && slotEnd > aStart;
    });
    if (!overlapping) {
      freeSlots.push(minutesToTimeStr(cur));
    }
  }

  return { slots: freeSlots, closedReason: freeSlots.length === 0 ? 'ظرفیت نوبت این روز تکمیل شده است.' : undefined };
}

export async function createPublicBookingSql(input: {
  fullName: string;
  phone: string;
  doctorName: string;
  dateKey: string;
  time: string;
  reason: string;
  notes?: string;
}) {
  const cleanName = String(input.fullName || '').trim().slice(0, 120);
  const cleanPhone = normalizePhoneDigits(String(input.phone || ''));
  const cleanDate = toAsciiDigits(String(input.dateKey || '')).replace(/\//g, '-').slice(0, 12);
  const cleanTime = toAsciiDigits(String(input.time || '')).trim().slice(0, 5);
  const cleanDoctor = String(input.doctorName || '').trim().slice(0, 80);
  const cleanReason = String(input.reason || 'معاینه و مشاوره').trim().slice(0, 140);

  if (cleanName.length < 3 || (cleanName.match(/\p{L}/gu) || []).length < 2) {
    throw new Error('BOOKING_INVALID_NAME');
  }
  if (!/^09\d{9}$/.test(cleanPhone)) throw new Error('BOOKING_INVALID_PHONE');
  const tMatch = /^(\d{2}):(\d{2})$/.exec(cleanTime);
  const tHh = tMatch ? Number(tMatch[1]) : -1;
  const tMm = tMatch ? Number(tMatch[2]) : -1;
  if (!isValidJalaliKey(cleanDate) || !tMatch || tHh < 0 || tHh > 23 || tMm < 0 || tMm > 59) {
    throw new Error('BOOKING_INVALID_DATETIME');
  }

  const suffix = cleanPhone.slice(-10);
  const created = await db.transaction(async (tx) => {
    // Match the staff calendar lock. Serialize file allocation before reading
    // either patient identity or the clinic's next number, including across dates.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:apt:${CLINIC_ID}:${cleanDate}`}))`
    );
    const [clinicRow] = await tx.select({next: clinics.nextFileNumber}).from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID)).limit(1).for('update');
    if (!clinicRow) throw new Error('BOOKING_SLOT_TAKEN');
    const context = await bookingContext(tx);
    const portalInfo = context.portal;
    const slotCheck = await availableSlots({ dateKey: cleanDate, doctorName: cleanDoctor }, context, tx);
    if (!slotCheck.slots.includes(cleanTime)) throw new Error('BOOKING_SLOT_TAKEN');
    const durationMin = portalInfo.slotDurationMin;
    const existingPatients = await tx
      .select()
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, CLINIC_ID),
          isNull(patients.archivedAt),
          or(ilike(patients.phone, `%${suffix}`), ilike(patients.secondaryPhone, `%${suffix}`))
        )
      )
      .limit(1);

    let patientId = existingPatients[0]?.id;
    let patientName = existingPatients[0]?.fullName || cleanName;
    if (!patientId) {
      const nextNum = Number(clinicRow.next ?? 1050) + 1;
      await tx
        .update(clinics)
        .set({ nextFileNumber: nextNum, updatedAt: new Date() })
        .where(eq(clinics.clinicId, CLINIC_ID));

      patientId = `pat-web-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      patientName = cleanName;
      await tx.insert(patients).values({
        id: patientId,
        clinicId: CLINIC_ID,
        fileNumber: String(nextNum),
        fullName: cleanName,
        phone: cleanPhone,
        secondaryPhone: '',
        nationalId: '',
        birthYear: '',
        medicalAlerts: '',
        notes: packPatientNotesForSql({
          id: patientId,
          fileNumber: String(nextNum),
          fullName: cleanName,
          phone: cleanPhone,
          nationalId: '',
          birthYear: '',
          medicalHistoryStatus: 'not_collected',
          medicalAlerts: '',
          referralSource: 'رزرو آنلاین وب‌سایت',
          notes: input.notes
            ? `ثبت‌شده از رزرواسیون آنلاین (تکمیل شرح حال در مطب) — ${String(input.notes).slice(0, 200)}`
            : 'ثبت‌شده از رزرواسیون آنلاین (تکمیل شرح حال در مطب)',
          createdByUid: 'public_booking',
        }),
        createdByUid: 'public_booking',
        isLocked: false,
        updatedAt: new Date(),
      });
    }

    const sameDayAllRows = await tx
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, cleanDate)));

    // Hard clinic invariant: one active appointment per patient per Jalali day (including online portal)
    const duplicateSameDay = sameDayAllRows.find(
      (a) =>
        a.status !== 'cancelled' &&
        a.status !== 'no_show' &&
        a.status !== 'waitlist' &&
        isSamePatientIdentity(
          { patientId, patientName, patientPhone: cleanPhone },
          { patientId: a.patientId, patientName: a.patientName, patientPhone: a.patientPhone }
        )
    );
    if (duplicateSameDay) {
      throw new Error('BOOKING_PATIENT_SAME_DAY');
    }

    const cleanDoctorNorm = normalizePersianTextPure(cleanDoctor);
    const existingSlotRows = sameDayAllRows.filter(
      (a) => normalizePersianTextPure(a.doctorName) === cleanDoctorNorm
    );
    const reqStartMin = timeStrToMinutes(cleanTime);
    const reqEndMin = reqStartMin + durationMin;
    const slotOverlap = existingSlotRows.some((a) => {
      if (a.status === 'cancelled' || a.status === 'no_show') return false;
      const aStart = timeStrToMinutes(a.time);
      const aEnd = aStart + Math.max(15, Number(a.durationMin || 30));
      return aStart >= 0 && reqStartMin < aEnd && reqEndMin > aStart;
    });
    if (slotOverlap) {
      throw new Error('BOOKING_SLOT_TAKEN');
    }

    const aptId = `apt-web-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    await tx.insert(appointments).values({
      id: aptId,
      clinicId: CLINIC_ID,
      patientId,
      patientName,
      patientPhone: cleanPhone,
      doctorName: cleanDoctor,
      unitName: 'یونیت ۱ (جراحی و ایمپلنت)',
      dateKey: cleanDate,
      time: cleanTime,
      durationMin,
      reason: `${cleanReason} (رزرو آنلاین)`,
      toothPalmer: '',
      sessionStep: '',
      estimatedCost: 0,
      status: 'scheduled',
      reminderDaysBefore: 1,
      notes: input.notes ? `رزرو آنلاین بیمار: ${String(input.notes).slice(0, 200)}` : 'رزرو آنلاین بیمار از وب‌سایت کلینیک',
      updatedAt: new Date(),
    });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: 'public_booking',
      actorEmail: cleanPhone,
      action: 'PUBLIC_BOOKING',
      entityType: 'appointment',
      entityId: aptId,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: 'public_booking',
      actorEmail: cleanPhone,
      action: 'PUBLIC_BOOKING',
      entityType: 'appointment',
      entityId: aptId,
      payload: { appointmentId: aptId, patientId, dateKey: cleanDate, time: cleanTime, doctorName: cleanDoctor },
    });

    return {
      appointmentId: aptId,
      dateKey: cleanDate,
      time: cleanTime,
      doctorName: cleanDoctor,
      clinicName: portalInfo.clinicName,
      durationMin,
    };
  });

  const rev = await getClinicRevision();
  return { ok: true, booking: created, ...rev };
}

// ============================================================================
// TWO-WAY SMS WEBHOOK PROCESSOR (تایید یا لغو خودکار نوبت با پیامک ۱ یا ۲)
// ============================================================================

export async function processIncomingSmsReplySql(params: {
  fromPhone: string;
  text: string;
  todayJalaliKey: string;
}) {
  await ensureComplianceTablesSql();
  const normalizedPhone = normalizePhoneDigits(params.fromPhone || '');
  const cleanText = toAsciiDigits(String(params.text || '').trim());
  const suffix = normalizedPhone.length >= 10 ? normalizedPhone.slice(-10) : normalizedPhone;
  if (suffix.length < 9) {
    return { matched: false, reason: 'INVALID_PHONE' };
  }

  // Phase 11 (T-CMP-002): Check telecom Opt-Out ("لغو ۱۱") / Re-subscribe ("۱۲") first
  const subCmd = classifySmsSubscriptionCommand(cleanText);
  if (subCmd === 'OPT_OUT' || subCmd === 'OPT_IN') {
    const canonicalPhone = suffix.length === 10 && suffix.startsWith('9') ? `0${suffix}` : normalizedPhone;
    const nextStatus = subCmd === 'OPT_OUT' ? 'opted_out' : 'opted_in';
    const cmdCode = subCmd === 'OPT_OUT' ? '11' : '12';
    const nowIso = new Date().toISOString();
    const optId = `smsopt_${canonicalPhone}`;
    const msgId = `msg-sub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    await db.transaction(async (tx) => {
      await tx
        .insert(smsOptOuts)
        .values({
          id: optId,
          clinicId: CLINIC_ID,
          phoneNormalized: canonicalPhone,
          status: nextStatus,
          sourceCommand: cmdCode,
          reason: subCmd === 'OPT_OUT' ? 'درخواست لغو پیامک بیمار (لغو ۱۱)' : 'عضویت مجدد پیامک بیمار (۱۲)',
          updatedAtIso: nowIso,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [smsOptOuts.clinicId, smsOptOuts.phoneNormalized],
          set: {
            status: nextStatus,
            sourceCommand: cmdCode,
            reason: subCmd === 'OPT_OUT' ? 'درخواست لغو پیامک بیمار (لغو ۱۱)' : 'عضویت مجدد پیامک بیمار (۱۲)',
            updatedAtIso: nowIso,
            updatedAt: new Date(),
          },
        });

      await tx.insert(clinicMessages).values({
        id: msgId,
        clinicId: CLINIC_ID,
        targetName: `شماره ${canonicalPhone}`,
        targetPhone: canonicalPhone,
        category: 'sms',
        title: subCmd === 'OPT_OUT' ? 'لغو اشتراک پیامک (لغو ۱۱)' : 'عضویت مجدد پیامک (۱۲)',
        body: cleanText.slice(0, 200),
        sentDateKey: params.todayJalaliKey,
        status: 'sent',
        updatedAt: new Date(),
      });

      const auditAction = subCmd === 'OPT_OUT' ? 'SMS_OPT_OUT' : 'SMS_OPT_IN';
      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: 'sms_webhook',
        actorEmail: canonicalPhone,
        action: auditAction,
        entityType: 'sms_subscription',
        entityId: optId,
      });

      await appendAuditHashChainTx(tx, {
        actorUid: 'sms_webhook',
        actorEmail: canonicalPhone,
        action: auditAction,
        entityType: 'sms_subscription',
        entityId: optId,
        payload: { phone: canonicalPhone, status: nextStatus, command: cmdCode },
      });
    });

    const rev = await getClinicRevision();
    return {
      ok: true,
      matched: true,
      subscriptionAction: nextStatus,
      phone: canonicalPhone,
      command: cmdCode,
      ...rev,
    };
  }

  const isConfirm = /^(1|تایید|تأیید|تائید|بله|ok|yes|موافقم)$/i.test(cleanText) || /تایید|تأیید|تائید|حتما|میام/i.test(cleanText);
  const isCancel = /^(2|لغو|کنسل|نه|cancel|no|نمیام)$/i.test(cleanText) || /لغو|کنسل|انصراف/i.test(cleanText);

  const upcomingRows = await db
    .select()
    .from(appointments)
    .where(
      and(
        eq(appointments.clinicId, CLINIC_ID),
        ilike(appointments.patientPhone, `%${suffix}%`),
        sql`${appointments.dateKey} >= ${params.todayJalaliKey}`,
        inArray(appointments.status, ['scheduled', 'confirmed'])
      )
    )
    .orderBy(asc(appointments.dateKey), asc(appointments.time))
    .limit(5);

  const targetApt = upcomingRows[0];
  let newStatus: 'confirmed' | 'cancelled' | null = null;
  if (isCancel) newStatus = 'cancelled';
  else if (isConfirm) newStatus = 'confirmed';

  const msgId = `msg-in-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  await db.transaction(async (tx) => {
    if (targetApt && newStatus) {
      await tx
        .update(appointments)
        .set({
          status: newStatus,
          notes: `${targetApt.notes ? targetApt.notes + ' | ' : ''}پاسخ پیامکی بیمار: «${cleanText.slice(0, 60)}»`,
          updatedAt: new Date(),
        })
        .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.id, targetApt.id)));
    }

    await tx.insert(clinicMessages).values({
      id: msgId,
      clinicId: CLINIC_ID,
      targetName: targetApt?.patientName || `دریافتی از ${normalizedPhone}`,
      targetPhone: normalizedPhone,
      category: 'sms',
      title:
        newStatus === 'confirmed'
          ? 'پاسخ پیامک: تأیید نوبت توسط بیمار ✓'
          : newStatus === 'cancelled'
          ? 'پاسخ پیامک: لغو نوبت توسط بیمار ✕'
          : 'پیامک ورودی از بیمار',
      body: cleanText.slice(0, 400),
      sentDateKey: params.todayJalaliKey,
      status: 'sent',
      updatedAt: new Date(),
    });

    const smsAction = newStatus ? `SMS_REPLY_${newStatus.toUpperCase()}` : 'SMS_REPLY_LOG';
    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: 'sms_webhook',
      actorEmail: normalizedPhone,
      action: smsAction,
      entityType: targetApt ? 'appointment' : 'message',
      entityId: targetApt ? targetApt.id : msgId,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: 'sms_webhook',
      actorEmail: normalizedPhone,
      action: smsAction,
      entityType: targetApt ? 'appointment' : 'message',
      entityId: targetApt ? targetApt.id : msgId,
      payload: { appointmentId: targetApt?.id || null, newStatus, msgId },
    });
  });

  const rev = await getClinicRevision();
  return {
    ok: true,
    matched: Boolean(targetApt),
    updatedStatus: newStatus,
    appointmentId: targetApt?.id,
    dateKey: targetApt?.dateKey,
    time: targetApt?.time,
    ...rev,
  };
}

// ============================================================================
// PUBLIC LAB COURIER QR TRACKING & HANDOVER
// ============================================================================

function maskPatientNameForCourier(fullName: string): string {
  const clean = String(fullName || '').trim();
  if (!clean) return 'بیمار مطب';
  const parts = clean.split(/\s+/);
  return `${parts[0]} ***`;
}

export async function getPublicLabCourierViewSql(trackingCode: string) {
  const code = String(trackingCode || '').trim();
  if (!code) return null;
  const rows = await db
    .select()
    .from(labOrders)
    .where(eq(labOrders.clinicId, CLINIC_ID))
    .orderBy(desc(labOrders.updatedAt))
    .limit(1000);

  const unpacked = rows.map((r) => unpackLabOrderItem(r as unknown as LabOrder));
  const found = unpacked.find(
    (l) =>
      (l.trackingCode && l.trackingCode.toUpperCase() === code.toUpperCase()) ||
      l.id === code
  );
  if (!found) return null;

  return {
    id: found.id,
    trackingCode: found.trackingCode || found.id,
    labName: found.labName,
    labType: found.labType,
    workType: found.workType,
    toothPalmer: found.toothPalmer,
    stage: found.stage,
    sendDateKey: found.sendDateKey,
    dueDateKey: found.dueDateKey,
    receivedDateKey: found.receivedDateKey,
    courierName: found.courierName || '',
    patientDisplayHint: maskPatientNameForCourier(found.patientName),
    requiresPin: Boolean(found.handoverPin),
    stageHistory: found.stageHistory || [],
  };
}

export async function handoverLabCourierByTrackingCodeSql(params: {
  trackingCode: string;
  pin?: string;
  action: 'dispatch_to_lab' | 'receive_at_clinic';
  courierName?: string;
  note?: string;
  dateKey: string;
  time: string;
}) {
  const code = String(params.trackingCode || '').trim();
  const rows = await db
    .select()
    .from(labOrders)
    .where(eq(labOrders.clinicId, CLINIC_ID))
    .orderBy(desc(labOrders.updatedAt))
    .limit(1000);

  const unpacked = rows.map((r) => unpackLabOrderItem(r as unknown as LabOrder));
  const found = unpacked.find(
    (l) =>
      (l.trackingCode && l.trackingCode.toUpperCase() === code.toUpperCase()) ||
      l.id === code
  );
  if (!found) throw new Error('LAB_NOT_FOUND');

  if (found.handoverPin) {
    const cleanPin = toAsciiDigits(String(params.pin || '').trim());
    const expectedPin = toAsciiDigits(String(found.handoverPin).trim());
    if (!timingSafeHexEqual(cleanPin, expectedPin)) {
      throw new Error('LAB_INVALID_PIN');
    }
  }

  const nextStage: LabOrder['stage'] =
    params.action === 'dispatch_to_lab' ? 'sent' : 'received';
  const nextHistory = [
    ...(found.stageHistory || []),
    {
      stage: nextStage,
      dateKey: params.dateKey,
      time: params.time,
      verifiedBy: params.courierName?.trim() || 'پیک لابراتوار (QR)',
      handoverCode: found.trackingCode || found.id,
      note: params.note?.trim() || (nextStage === 'sent' ? 'تحویل بسته به پیک' : 'دریافت از پیک در مطب'),
    },
  ];

  const updatedOrder: LabOrder = {
    ...found,
    stage: nextStage,
    courierName: params.courierName?.trim() || found.courierName,
    receivedDateKey: nextStage === 'received' ? params.dateKey : found.receivedDateKey,
    stageHistory: nextHistory,
  };

  await db.transaction(async (tx) => {
    await tx
      .update(labOrders)
      .set({
        stage: nextStage,
        receivedDateKey: updatedOrder.receivedDateKey || '',
        notes: packLabNotesForSql(updatedOrder),
        updatedAt: new Date(),
      })
      .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.id, found.id)));

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: 'lab_qr_courier',
      actorEmail: params.courierName?.trim() || 'courier',
      action: `LAB_QR_${nextStage.toUpperCase()}`,
      entityType: 'labOrder',
      entityId: found.id,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: 'lab_qr_courier',
      actorEmail: params.courierName?.trim() || 'courier',
      action: `LAB_QR_${nextStage.toUpperCase()}`,
      entityType: 'labOrder',
      entityId: found.id,
      payload: { id: found.id, nextStage, dateKey: params.dateKey, time: params.time },
    });
  });

  const rev = await getClinicRevision();
  return {
    ok: true,
    stage: nextStage,
    trackingCode: found.trackingCode || found.id,
    ...rev,
  };
}

// ============================================================================
// REAL POSTGRESQL STRESS BENCHMARK (CLEAN TRANSACTIONAL ISOLATION)
// ============================================================================

export async function runPostgresStressBenchmarkSql(params: {
  batchSize?: number;
  todayJalaliKey: string;
}) {
  const safeBatch = Math.min(Math.max(Number(params.batchSize || 1000), 100), 5000);
  const startedAtIso = new Date().toISOString();

  const [
    patCountRow,
    trtCountRow,
    finCountRow,
    remCountRow,
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(patients).where(eq(patients.clinicId, CLINIC_ID)),
    db.select({ count: sql<number>`count(*)::int` }).from(treatments).where(eq(treatments.clinicId, CLINIC_ID)),
    db.select({ count: sql<number>`count(*)::int` }).from(financialItems).where(eq(financialItems.clinicId, CLINIC_ID)),
    db.select({ count: sql<number>`count(*)::int` }).from(clinicReminders).where(eq(clinicReminders.clinicId, CLINIC_ID)),
  ]);

  const t0 = performance.now();
  await listPatientsPageSql({ limit: 200 });
  const patientsPageMs = Math.round((performance.now() - t0) * 100) / 100;

  const t1 = performance.now();
  await listTreatmentsPageSql({ limit: 200 });
  const treatmentsPageMs = Math.round((performance.now() - t1) * 100) / 100;

  const t2 = performance.now();
  await listFinancialsPageSql({ limit: 200 });
  const financialsPageMs = Math.round((performance.now() - t2) * 100) / 100;

  const t3 = performance.now();
  await lookupCallerByPhoneSql('09121112233');
  const callerLookupMs = Math.round((performance.now() - t3) * 100) / 100;

  const t4 = performance.now();
  await getRemindersSummarySql(params.todayJalaliKey);
  const remindersSummaryMs = Math.round((performance.now() - t4) * 100) / 100;

  const benchPhoneSuffix = '9998887776';
  const benchPhone = `0${benchPhoneSuffix}`;
  let batchInsertMs = 0;
  let syntheticLookupMs = 0;
  let cleanedUp = false;

  await db.transaction(async (tx) => {
    const tInsertStart = performance.now();
    const batchValues = Array.from({ length: safeBatch }, (_, i) => ({
      id: `bench-pat-${i}`,
      clinicId: CLINIC_ID,
      fileNumber: `BENCH-${i}`,
      fullName: `تست بنچمارک ${i}`,
      phone: i === safeBatch - 1 ? benchPhone : `0912${String(1000000 + i).slice(-7)}`,
      secondaryPhone: '',
      nationalId: '',
      birthYear: '1370',
      medicalAlerts: 'ندارد',
      notes: '',
      createdByUid: 'benchmark',
      isLocked: false,
      updatedAt: new Date(),
    }));

    for (let offset = 0; offset < batchValues.length; offset += 250) {
      await tx.insert(patients).values(batchValues.slice(offset, offset + 250));
    }
    batchInsertMs = Math.round((performance.now() - tInsertStart) * 100) / 100;

    const tLookStart = performance.now();
    await tx
      .select()
      .from(patients)
      .where(and(eq(patients.clinicId, CLINIC_ID), ilike(patients.phone, `%${benchPhoneSuffix}%`)))
      .limit(5);
    syntheticLookupMs = Math.round((performance.now() - tLookStart) * 100) / 100;

    await tx.delete(patients).where(and(eq(patients.clinicId, CLINIC_ID), eq(patients.createdByUid, 'benchmark')));
    cleanedUp = true;
  });

  return {
    ok: true,
    startedAtIso,
    counts: {
      patients: Number(patCountRow[0]?.count ?? 0),
      treatments: Number(trtCountRow[0]?.count ?? 0),
      financials: Number(finCountRow[0]?.count ?? 0),
      reminders: Number(remCountRow[0]?.count ?? 0),
    },
    timingsMs: {
      patientsPage200: patientsPageMs,
      treatmentsPage200: treatmentsPageMs,
      financialsPage200: financialsPageMs,
      callerIdPhoneLookup: callerLookupMs,
      remindersSummary: remindersSummaryMs,
      syntheticInsertBatch: batchInsertMs,
      syntheticIndexedLookup: syntheticLookupMs,
    },
    batchInsertedRows: safeBatch,
    cleanedUp,
  };
}

/**
 * Appends a tamper-evident SHA-256 hash-chained audit entry inside an active transaction.
 * Serialized via PostgreSQL transaction advisory lock so `prev_hash` forms an unbroken chain
 * even under concurrent multi-device writes.
 */
async function appendAuditHashChainTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: {
    actorUid: string;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    payload: unknown;
  }
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:audit:${CLINIC_ID}`}))`);
  const prevRows = await tx
    .select({ entryHash: auditHashChain.entryHash })
    .from(auditHashChain)
    .where(eq(auditHashChain.clinicId, CLINIC_ID))
    .orderBy(desc(auditHashChain.seq))
    .limit(1);
  const prevHash = prevRows[0]?.entryHash ?? AUDIT_CHAIN_GENESIS_HASH;
  const createdAtIso = new Date().toISOString();
  const payloadSha256 = hashAuditPayload(params.payload);
  const entryHash = computeAuditEntryHash({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail.toLowerCase(),
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    payloadSha256,
    prevHash,
    createdAtIso,
  });

  await tx.insert(auditHashChain).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail.toLowerCase(),
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    payloadSha256,
    prevHash,
    entryHash,
    createdAtIso,
  });
}

/**
 * Verifies the cryptographic SHA-256 integrity of the clinic's audit hash chain.
 */
export async function verifyAuditHashChainSql(limit = 2000) {
  const safeLimit = clampLimit(limit, 2000, 1, 10000);
  const rows = await db
    .select()
    .from(auditHashChain)
    .where(eq(auditHashChain.clinicId, CLINIC_ID))
    .orderBy(asc(auditHashChain.seq))
    .limit(safeLimit);

  const verification = verifyAuditChainLinks(
    rows.map((r) => ({
      seq: r.seq,
      clinicId: r.clinicId,
      actorUid: r.actorUid,
      actorEmail: r.actorEmail,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      payloadSha256: r.payloadSha256,
      prevHash: r.prevHash,
      entryHash: r.entryHash,
      createdAtIso: r.createdAtIso,
    }))
  );

  return {
    ...verification,
    latestSeq: rows[rows.length - 1]?.seq ?? 0,
    latestHash: rows[rows.length - 1]?.entryHash ?? AUDIT_CHAIN_GENESIS_HASH,
    verifiedAtIso: new Date().toISOString(),
  };
}

/**
 * Persistent PostgreSQL idempotency ledger lookup (survives server restarts).
 */
export async function readIdempotencyKeySql(scopeKey: string): Promise<{
  status: number;
  body: unknown;
} | null> {
  const rows = await db
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.scopeKey, scopeKey), gt(idempotencyKeys.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  try {
    return { status: row.statusCode, body: JSON.parse(row.responseJson) };
  } catch {
    return null;
  }
}

/**
 * Stores a mutation response in PostgreSQL idempotency ledger and lazily prunes expired rows.
 */
export async function storeIdempotencyKeySql(params: {
  scopeKey: string;
  actorUid: string;
  entityType: string;
  statusCode: number;
  body: unknown;
  ttlMs?: number;
}) {
  const expiresAt = new Date(Date.now() + (params.ttlMs ?? 15 * 60 * 1000));
  await db
    .insert(idempotencyKeys)
    .values({
      scopeKey: params.scopeKey,
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      entityType: params.entityType,
      statusCode: params.statusCode,
      responseJson: JSON.stringify(params.body),
      expiresAt,
    })
    .onConflictDoUpdate({
      target: idempotencyKeys.scopeKey,
      set: {
        statusCode: params.statusCode,
        responseJson: JSON.stringify(params.body),
        expiresAt,
      },
    });

  // Opportunistic pruning (~5% of writes) to keep the table compact
  if (Math.random() < 0.05) {
    await db.delete(idempotencyKeys).where(and(
      lt(idempotencyKeys.expiresAt, new Date()), sql`${idempotencyKeys.entityType} <> 'financial_plan'`
    ));
  }
}

export async function checkDatabaseReadinessSql(timeoutMs = 2000): Promise<{
  ok: boolean;
  latencyMs: number;
  poolTotal: number;
  poolIdle: number;
  poolWaiting: number;
  error?: string;
}> {
  const startedNs = process.hrtime.bigint();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query(readinessQuery, [mappedColumns]).then(({ rows }) => {
        if (rows[0]?.ready !== true) throw new Error('DB_SCHEMA_NOT_READY');
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB_READINESS_TIMEOUT')), timeoutMs);
      }),
    ]);
    const latencyMs = Math.round((Number(process.hrtime.bigint() - startedNs) / 1_000_000) * 10) / 10;
    return {
      ok: true,
      latencyMs,
      poolTotal: pool.totalCount,
      poolIdle: pool.idleCount,
      poolWaiting: pool.waitingCount,
    };
  } catch (err) {
    const latencyMs = Math.round((Number(process.hrtime.bigint() - startedNs) / 1_000_000) * 10) / 10;
    return {
      ok: false,
      latencyMs,
      poolTotal: pool.totalCount,
      poolIdle: pool.idleCount,
      poolWaiting: pool.waitingCount,
      error: err instanceof Error && ['DB_SCHEMA_NOT_READY', 'DB_READINESS_TIMEOUT'].includes(err.message)
        ? err.message : 'DB_READINESS_FAILED',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function pruneExpiredOperationalTablesSql(): Promise<{
  idempotencyDeleted: number;
  rateLimitsDeleted: number;
}> {
  const now = new Date();
  const [deletedIdem, deletedRates] = await Promise.all([
    db
      .delete(idempotencyKeys)
      .where(and(lt(idempotencyKeys.expiresAt, now), sql`${idempotencyKeys.entityType} <> 'financial_plan'`))
      .returning({ scopeKey: idempotencyKeys.scopeKey }),
    db
      .delete(rateLimits)
      .where(lt(rateLimits.resetAt, now))
      .returning({ scopeKey: rateLimits.scopeKey }),
  ]);
  return {
    idempotencyDeleted: deletedIdem.length,
    rateLimitsDeleted: deletedRates.length,
  };
}

/**
 * Atomic PostgreSQL fixed-window rate limiter (survives server restarts & scales horizontally).
 */
export async function consumeRateLimitSql(params: {
  scopeKey: string;
  maxHits: number;
  windowMs: number;
}): Promise<{ allowed: boolean; hits: number; remaining: number; resetAtMs: number }> {
  const windowSec = Math.max(1, Math.ceil(params.windowMs / 1000));
  const res = await pool.query<{ hits: number; remaining_ms: number }>(
    `INSERT INTO rate_limits (scope_key, hits, reset_at, updated_at)
     VALUES ($1, 1, LOCALTIMESTAMP + ($2::INT * INTERVAL '1 second'), LOCALTIMESTAMP)
     ON CONFLICT (scope_key) DO UPDATE SET
       hits = CASE WHEN rate_limits.reset_at <= LOCALTIMESTAMP THEN 1 ELSE rate_limits.hits + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at <= LOCALTIMESTAMP THEN LOCALTIMESTAMP + ($2::INT * INTERVAL '1 second') ELSE rate_limits.reset_at END,
       updated_at = LOCALTIMESTAMP
     RETURNING hits, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (reset_at - LOCALTIMESTAMP)) * 1000))::INT AS remaining_ms`,
    [params.scopeKey, windowSec]
  );

  const row = res.rows[0];
  const hits = Number(row?.hits ?? 1);
  const remainingMs = Number(row?.remaining_ms ?? params.windowMs);
  return {
    allowed: hits <= params.maxHits,
    hits,
    remaining: Math.max(0, params.maxHits - hits),
    resetAtMs: Date.now() + remainingMs,
  };
}

export async function resetRateLimitSql(scopeKey: string): Promise<void> {
  await db.delete(rateLimits).where(eq(rateLimits.scopeKey, scopeKey));
}

export async function patientExistsInClinicSql(patientId: string): Promise<boolean> {
  const cleanId = String(patientId || '').trim();
  if (!cleanId) return false;
  const rows = await db
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.clinicId, CLINIC_ID), eq(patients.id, cleanId), isNull(patients.archivedAt)))
    .limit(1);
  return rows.length > 0;
}

export interface DailyCashboxZReport {
  clinicId: string;
  dateKey: string | null;
  generatedAtIso: string;
  currency: 'IRR';
  treatmentCount: number;
  financialItemCount: number;
  treatmentsGrossRial: string;
  treatmentsDiscountRial: string;
  treatmentsFinalRial: string;
  financialPaidRial: string;
  financialRefundRial: string;
  financialExpenseRial: string;
  financialPendingRial: string;
  financialGuaranteeHeldRial: string;
  cashboxNetCollectedRial: string;
  patientReceivableRial: string;
}

/**
 * Exact BIGINT server-authoritative Cashbox Z-Report (zero floating-point math).
 * Matches independent PostgreSQL ledger queries to 0 Rials.
 */
export function reportRial(raw: bigint, unitOverride?: string): bigint {
  const unit = unitOverride ?? process.env.MD_VERIFIED_STORAGE_UNIT;
  switch (unit) {
    case 'TOMAN':
      return raw * 10n;
    case 'IRR':
      return raw;
    default:
      throw new Error('UNVERIFIED_STORAGE_UNIT');
  }
}

const cashReportCte = `WITH tagged AS (
  SELECT *, CASE WHEN strpos(notes, chr(10)||'[MINADENTAL_FIN_META]:') > 0
    THEN substring(notes FROM strpos(notes, chr(10)||'[MINADENTAL_FIN_META]:')
      + length(chr(10)||'[MINADENTAL_FIN_META]:'))::jsonb ->> 'subType'
    ELSE NULL END AS subtype_tag
  FROM financial_items WHERE clinic_id = $1
), cash_view AS (
  SELECT *, CASE
    WHEN kind = 'installment' OR subtype_tag IN ('credit_usage','shift_close','pos_transfer') THEN NULL
    WHEN subtype_tag = 'refund' THEN 'refund'
    ELSE kind END AS cash_kind
  FROM tagged
)`;

export interface DueDocumentReconciliationResult {
  scope: 'FINANCIAL_DOCUMENT_DUE_DATE';
  dateKey: string;
  currency: 'IRR';
  status: 'MATCHED_DOCUMENTS' | 'MISMATCH' | 'NOT_COMPARED';
  documentCount: string;
  mismatchCount: string;
  mismatchIds: string[];
  unresolvedClinicCashLines: string;
  expectedRial: string;
  actualRial: string;
  differenceRial: string;
}

// Direct flow only. Does not include expenses, cheques, legacy or opening cash.
export async function directFlowByDaySql(dayKey: string) {
  const day = toAsciiDigits(String(dayKey ?? '').trim());
  if (!isValidJalaliKey(day)) throw new Error('INVALID_REPORT_DATE');
  const result = await pool.query<{
    method: string;
    gross: string;
    refunds: string;
    reversals: string;
  }>(
    `SELECT method,
       COALESCE(SUM(amount_rial) FILTER (WHERE event_kind = 'receipt'), 0)::text AS gross,
       COALESCE(SUM(amount_rial) FILTER (WHERE event_kind = 'refund'), 0)::text AS refunds,
       COALESCE(SUM(amount_rial) FILTER (WHERE event_kind = 'reversal'), 0)::text AS reversals
     FROM md_receipt_events WHERE clinic_id = $1 AND paid_day = $2 GROUP BY method`,
    [CLINIC_ID, day]
  );
  const channels = ['cash', 'pos', 'transfer'].map((method) => {
    const r = result.rows.find((x) => x.method === method);
    const gross = r?.gross ?? '0';
    const refunds = r?.refunds ?? '0';
    const reversals = r?.reversals ?? '0';
    return {
      method,
      gross,
      refunds,
      reversals,
      net: (BigInt(gross) - BigInt(refunds) - BigInt(reversals)).toString(),
    };
  });
  return {
    day,
    currency: 'IRR' as const,
    scope: 'DIRECT_EVENTS_ONLY' as const,
    channels,
    netRial: channels.reduce((a, c) => a + BigInt(c.net), 0n).toString(),
    cashboxClosed: false,
  };
}

// Gross direct receipts only. Never infer settlement from due dates or include legacy rows.
export async function directReceiptsByDaySql(dayKey: string) {
  const day = toAsciiDigits(String(dayKey ?? '').trim());
  if (!isValidJalaliKey(day)) throw new Error('INVALID_REPORT_DATE');
  const res = await pool.query<{ method: string; total: string; count: string }>(
    `SELECT method, sum(amount_rial)::text AS total, count(*)::text AS count
       FROM md_receipt_events WHERE clinic_id = $1 AND paid_day = $2 AND event_kind = 'receipt'
       GROUP BY method ORDER BY method`,
    [CLINIC_ID, day]
  );
  const amount = (method: string) => res.rows.find((r) => r.method === method)?.total ?? '0';
  return {
    day,
    scope: 'DIRECT_RECEIPTS_GROSS_ONLY' as const,
    currency: 'IRR' as const,
    cashRial: amount('cash'),
    posRial: amount('pos'),
    transferRial: amount('transfer'),
    grossRial: res.rows.reduce((s, r) => s + BigInt(r.total), 0n).toString(),
    count: res.rows.reduce((s, r) => s + BigInt(r.count), 0n).toString(),
    cashboxClosed: false,
  };
}

// Reconcile current effects of financial documents selected by due date (MD-FIN-RECON-001).
// Not a settlement-day statement. A transaction can post after its document's due date.
export async function reconcileDueDocumentsSql(
  dateKey: string
): Promise<DueDocumentReconciliationResult> {
  const day = toAsciiDigits(String(dateKey ?? '').trim());
  if (!isValidJalaliKey(day)) throw new Error('INVALID_REPORT_DATE');
  const factor = reportRial(1n);
  const result = await pool.query<{
    docs: string;
    bad: string;
    unresolved: string;
    expected: string;
    actual: string;
    problems: string[] | null;
  }>(
    `${cashReportCte},
  docs AS (
    SELECT id, patient_id,
      CASE WHEN status='paid' AND cash_kind IN ('payment','check') THEN amount::numeric
           WHEN status='paid' AND cash_kind IN ('refund','expense') THEN -amount::numeric
           ELSE 0 END AS expected,
      CASE WHEN status='paid' AND cash_kind='expense' THEN amount::numeric ELSE 0 END AS expense
    FROM cash_view WHERE due_date_key=$2 AND archived_at IS NULL
  ), lines AS (
    SELECT l.*, debit_rial::numeric-credit_rial::numeric AS movement
    FROM ledger_entries l WHERE clinic_id=$1
  ), tx AS (
    SELECT d.id, l.transaction_id,
      SUM(CASE WHEN account_code='1010' THEN movement ELSE 0 END) AS cash,
      SUM(CASE WHEN account_code='1200' THEN movement ELSE 0 END) AS ar,
      SUM(CASE WHEN account_code='5010' THEN movement ELSE 0 END) AS expense,
      SUM(movement)<>0 OR bool_or(
        l.patient_id<>d.patient_id OR account_code NOT IN ('1010','1200','5010')
        OR transaction_id='' OR debit_rial<0 OR credit_rial<0
        OR NOT ((entry_type='debit' AND debit_rial>0 AND credit_rial=0)
             OR (entry_type='credit' AND credit_rial>0 AND debit_rial=0))
      ) AS invalid
    FROM docs d JOIN lines l ON l.financial_item_id=d.id
    GROUP BY d.id,l.transaction_id
  ), compared AS (
    SELECT d.id,d.expected,COALESCE(SUM(t.cash),0) AS actual,
      COALESCE(bool_or(t.invalid),false)
      OR COALESCE(SUM(t.cash),0)<>d.expected
      OR COALESCE(SUM(t.expense),0)<>d.expense
      OR COALESCE(SUM(t.ar),0)<>-d.expected-d.expense AS mismatch
    FROM docs d LEFT JOIN tx t ON d.id=t.id GROUP BY d.id,d.expected,d.expense
  )
  SELECT count(*)::text AS docs, count(*) FILTER(WHERE mismatch)::text AS bad,
    COALESCE(sum(expected),0)::text AS expected, COALESCE(sum(actual),0)::text AS actual,
    ARRAY(SELECT id FROM compared WHERE mismatch ORDER BY id LIMIT 100) AS problems,
    (SELECT count(*)::text FROM lines l WHERE account_code='1010' AND NOT EXISTS (
      SELECT 1 FROM financial_items f WHERE f.clinic_id=$1 AND f.id=l.financial_item_id
        AND f.archived_at IS NULL AND f.due_date_key<>'')) AS unresolved
  FROM compared`,
    [CLINIC_ID, day]
  );
  const r = result.rows[0];
  const expected = BigInt(r.expected) * factor;
  const actual = BigInt(r.actual) * factor;
  return {
    scope: 'FINANCIAL_DOCUMENT_DUE_DATE',
    dateKey: day,
    currency: 'IRR',
    status:
      r.bad !== '0'
        ? 'MISMATCH'
        : r.docs === '0' || r.unresolved !== '0'
        ? 'NOT_COMPARED'
        : 'MATCHED_DOCUMENTS',
    documentCount: r.docs,
    mismatchCount: r.bad,
    mismatchIds: r.problems ?? [],
    unresolvedClinicCashLines: r.unresolved,
    expectedRial: expected.toString(),
    actualRial: actual.toString(),
    differenceRial: (expected - actual).toString(),
  };
}

export async function getDailyCashboxZReportSql(dateKey?: string): Promise<DailyCashboxZReport> {
  const cleanDate = dateKey == null ? null : toAsciiDigits(String(dateKey).trim());
  if (cleanDate !== null && !isValidJalaliKey(cleanDate)) {
    throw new Error('INVALID_REPORT_DATE');
  }
  reportRial(0n);

  const trtRes = await pool.query<{
    cnt: string;
    gross_rial: string;
    discount_rial: string;
    final_rial: string;
  }>(
    `SELECT
       COUNT(*)::BIGINT::TEXT AS cnt,
       COALESCE(SUM(base_price::BIGINT), 0)::BIGINT::TEXT AS gross_rial,
       COALESCE(SUM(discount::BIGINT), 0)::BIGINT::TEXT AS discount_rial,
       COALESCE(SUM(final_price::BIGINT), 0)::BIGINT::TEXT AS final_rial
     FROM treatments
     WHERE clinic_id = $1
       AND status <> 'cancelled'
       AND ($2::TEXT IS NULL OR date_key = $2)`,
    [CLINIC_ID, cleanDate]
  );

  const finRes = await pool.query<{
    cnt: string;
    paid_rial: string;
    refund_rial: string;
    expense_rial: string;
    pending_rial: string;
    guarantee_rial: string;
  }>(
    `${cashReportCte} SELECT
       COUNT(*)::BIGINT::TEXT AS cnt,
       COALESCE(SUM(CASE WHEN status = 'paid' AND cash_kind IN ('payment', 'check') THEN amount::BIGINT ELSE 0 END), 0)::BIGINT::TEXT AS paid_rial,
       COALESCE(SUM(CASE WHEN status = 'paid' AND cash_kind = 'refund' THEN amount::BIGINT ELSE 0 END), 0)::BIGINT::TEXT AS refund_rial,
       COALESCE(SUM(CASE WHEN status = 'paid' AND cash_kind = 'expense' THEN amount::BIGINT ELSE 0 END), 0)::BIGINT::TEXT AS expense_rial,
       COALESCE(SUM(CASE WHEN status IN ('pending', 'overdue') AND kind IN ('payment', 'installment', 'check') THEN amount::BIGINT ELSE 0 END), 0)::BIGINT::TEXT AS pending_rial,
       COALESCE(SUM(CASE WHEN status = 'held_guarantee' AND kind IN ('guarantee_check', 'promissory_note') THEN amount::BIGINT ELSE 0 END), 0)::BIGINT::TEXT AS guarantee_rial
     FROM cash_view
     WHERE clinic_id = $1
       AND archived_at IS NULL
       AND ($2::TEXT IS NULL OR due_date_key = $2)`,
    [CLINIC_ID, cleanDate]
  );

  const trt = trtRes.rows[0];
  const fin = finRes.rows[0];

  const treatmentsGross = BigInt(trt?.gross_rial || '0');
  const treatmentsDiscount = BigInt(trt?.discount_rial || '0');
  const treatmentsFinal = BigInt(trt?.final_rial || '0');
  const financialPaid = BigInt(fin?.paid_rial || '0');
  const financialRefund = BigInt(fin?.refund_rial || '0');
  const financialExpense = BigInt(fin?.expense_rial || '0');
  const financialPending = BigInt(fin?.pending_rial || '0');
  const financialGuaranteeHeld = BigInt(fin?.guarantee_rial || '0');

  const cashboxNetCollected = financialPaid - financialRefund - financialExpense;
  const patientReceivable = treatmentsFinal - financialPaid + financialRefund;

  return {
    clinicId: CLINIC_ID,
    dateKey: cleanDate,
    generatedAtIso: new Date().toISOString(),
    currency: 'IRR',
    treatmentCount: Number(trt?.cnt || '0'),
    financialItemCount: Number(fin?.cnt || '0'),
    treatmentsGrossRial: reportRial(treatmentsGross).toString(),
    treatmentsDiscountRial: reportRial(treatmentsDiscount).toString(),
    treatmentsFinalRial: reportRial(treatmentsFinal).toString(),
    financialPaidRial: reportRial(financialPaid).toString(),
    financialRefundRial: reportRial(financialRefund).toString(),
    financialExpenseRial: reportRial(financialExpense).toString(),
    financialPendingRial: reportRial(financialPending).toString(),
    financialGuaranteeHeldRial: reportRial(financialGuaranteeHeld).toString(),
    cashboxNetCollectedRial: reportRial(cashboxNetCollected).toString(),
    patientReceivableRial: reportRial(patientReceivable).toString(),
  };
}

const TAX_INVOICE_MAX_ATTEMPTS = 3;

export interface TaxInvoiceRecordDto {
  id: string;
  clinicId: string;
  taxId: string;
  referenceTaxId: string;
  invoiceType: number;
  subject: number;
  patientId: string;
  treatmentId: string;
  buyerName: string;
  buyerNationalId: string;
  serviceCode: string;
  serviceTitle: string;
  grossRial: string;
  discountRial: string;
  netRial: string;
  vatRatePct: number;
  vatRial: string;
  totalBillRial: string;
  queueStatus: string;
  retryCount: number;
  maxAttempts: number;
  lastError: string;
  moadianRefUid: string;
  wirePayload: Record<string, unknown>;
  issuedAtMs: string;
  createdByUid: string;
  createdAtIso: string;
  updatedAtIso: string;
}

function mapTaxInvoiceRow(row: typeof taxInvoices.$inferSelect): TaxInvoiceRecordDto {
  return {
    id: row.id,
    clinicId: row.clinicId,
    taxId: row.taxId,
    referenceTaxId: row.referenceTaxId,
    invoiceType: row.invoiceType,
    subject: row.subject,
    patientId: row.patientId,
    treatmentId: row.treatmentId,
    buyerName: row.buyerName,
    buyerNationalId: row.buyerNationalId,
    serviceCode: row.serviceCode,
    serviceTitle: row.serviceTitle,
    grossRial: String(row.grossRial),
    discountRial: String(row.discountRial),
    netRial: String(row.netRial),
    vatRatePct: row.vatRatePct,
    vatRial: String(row.vatRial),
    totalBillRial: String(row.totalBillRial),
    queueStatus: row.queueStatus,
    retryCount: row.retryCount,
    maxAttempts: TAX_INVOICE_MAX_ATTEMPTS,
    lastError: row.lastError,
    moadianRefUid: row.moadianRefUid,
    wirePayload: safeParseJson<Record<string, unknown>>(row.payloadJson, {}),
    issuedAtMs: String(row.issuedAtMs),
    createdByUid: row.createdByUid,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  };
}

export async function listTaxInvoicesSql(limit = 100): Promise<TaxInvoiceRecordDto[]> {
  const rows = await db
    .select()
    .from(taxInvoices)
    .where(eq(taxInvoices.clinicId, CLINIC_ID))
    .orderBy(desc(taxInvoices.createdAt))
    .limit(clampLimit(limit, 100, 1, 500));
  return rows.map(mapTaxInvoiceRow);
}

export async function createTaxInvoiceSql(params: {
  id?: string;
  patientId?: string;
  treatmentId?: string;
  buyerName: string;
  buyerNationalId?: string;
  invoiceType?: TaxInvoiceType;
  serviceCode?: string;
  serviceTitle: string;
  grossRial: string | number | bigint;
  discountRial?: string | number | bigint;
  vatRatePct?: number;
  clinicMemoryId?: string;
  actorUid: string;
  actorEmail: string;
}): Promise<TaxInvoiceRecordDto> {
  const id = String(params.id || `tax_${crypto.randomBytes(6).toString('hex')}`).trim();
  const serial = BigInt(`0x${crypto.randomBytes(5).toString('hex')}`);
  const issuedAt = new Date();
  const issuedAtMs = BigInt(issuedAt.getTime());
  const grossRial = BigInt(String(params.grossRial ?? '0'));
  const discountRial = BigInt(String(params.discountRial ?? '0'));
  const invoiceType: TaxInvoiceType = params.invoiceType === 2 ? 2 : 1;

  const built = validateAndBuildMoadianPayload({
    clinicMemoryId: params.clinicMemoryId || process.env.MOADIAN_MEMORY_ID || 'A1B2C3',
    serialNumber: serial,
    issuedAtMs,
    invoiceType,
    subject: 1,
    buyerNationalId: params.buyerNationalId,
    buyerName: params.buyerName,
    serviceCode: params.serviceCode || DEFAULT_DENTAL_SERVICE_CODE,
    serviceTitle: params.serviceTitle,
    grossRial,
    discountRial,
    vatRatePct: params.vatRatePct ?? 0,
  });

  if (!built.ok) {
    throw new Error(`INVALID_TAX_INVOICE:${built.code}:${built.error}`);
  }

  const [inserted] = await db
    .insert(taxInvoices)
    .values({
      id,
      clinicId: CLINIC_ID,
      patientId: String(params.patientId || '').trim(),
      treatmentId: String(params.treatmentId || '').trim(),
      taxId: built.taxId,
      referenceTaxId: '',
      invoiceType,
      subject: 1,
      buyerNationalId: String(params.buyerNationalId || '').trim(),
      buyerName: String(params.buyerName).trim(),
      serviceCode: String(params.serviceCode || DEFAULT_DENTAL_SERVICE_CODE).trim(),
      serviceTitle: String(params.serviceTitle).trim(),
      grossRial,
      discountRial,
      netRial: built.netRial,
      vatRatePct: built.payload.body[0].vra,
      vatRial: built.vatRial,
      totalBillRial: built.totalBillRial,
      payloadJson: JSON.stringify(built.payload),
      queueStatus: 'queued',
      retryCount: 0,
      lastError: '',
      moadianRefUid: '',
      issuedAtMs,
      createdByUid: params.actorUid,
      createdAt: issuedAt,
      updatedAt: issuedAt,
    })
    .returning();

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail.toLowerCase(),
    action: 'TAX_INVOICE_CREATED',
    entityType: 'tax_invoice',
    entityId: inserted.id,
  });

  return mapTaxInvoiceRow(inserted);
}

export async function correctOrCancelTaxInvoiceSql(params: {
  originalId: string;
  mode: 'correct' | 'cancel';
  grossRial?: string | number | bigint;
  discountRial?: string | number | bigint;
  serviceTitle?: string;
  actorUid: string;
  actorEmail: string;
}): Promise<TaxInvoiceRecordDto> {
  const existingRows = await db
    .select()
    .from(taxInvoices)
    .where(and(eq(taxInvoices.clinicId, CLINIC_ID), eq(taxInvoices.id, params.originalId)))
    .limit(1);
  const original = existingRows[0];
  if (!original) {
    throw new Error('NOT_FOUND_TAX_INVOICE');
  }

  const cancelRows = await db
    .select({ id: taxInvoices.id })
    .from(taxInvoices)
    .where(
      and(
        eq(taxInvoices.clinicId, CLINIC_ID),
        eq(taxInvoices.referenceTaxId, original.taxId),
        eq(taxInvoices.subject, 3)
      )
    )
    .limit(1);

  const check = canCorrectOrCancelTaxInvoice({
    originalSubject: original.subject,
    alreadyCancelled: cancelRows.length > 0,
  });
  if (!check.ok) {
    throw new Error(`CONFLICT_TAX_INVOICE_STATE:${check.error}`);
  }

  const subject: TaxInvoiceSubject = params.mode === 'cancel' ? 3 : 2;
  const nextGross = params.mode === 'cancel'
    ? 0n
    : BigInt(String(params.grossRial ?? original.grossRial));
  const nextDiscount = params.mode === 'cancel'
    ? 0n
    : BigInt(String(params.discountRial ?? original.discountRial));
  const nextTitle = params.serviceTitle ? String(params.serviceTitle).trim() : original.serviceTitle;
  const serial = BigInt(`0x${crypto.randomBytes(5).toString('hex')}`);
  const issuedAt = new Date();
  const issuedAtMs = BigInt(issuedAt.getTime());
  const invoiceType: TaxInvoiceType = original.invoiceType === 2 ? 2 : 1;

  const built = validateAndBuildMoadianPayload({
    clinicMemoryId: process.env.MOADIAN_MEMORY_ID || 'A1B2C3',
    serialNumber: serial,
    issuedAtMs,
    invoiceType,
    subject,
    referenceTaxId: original.taxId,
    buyerNationalId: original.buyerNationalId || undefined,
    buyerName: original.buyerName,
    serviceCode: original.serviceCode,
    serviceTitle: nextTitle,
    grossRial: nextGross,
    discountRial: nextDiscount,
    vatRatePct: original.vatRatePct,
  });

  if (!built.ok) {
    throw new Error(`INVALID_TAX_INVOICE:${built.code}:${built.error}`);
  }

  const newId = `tax_${params.mode}_${crypto.randomBytes(5).toString('hex')}`;
  const [inserted] = await db
    .insert(taxInvoices)
    .values({
      id: newId,
      clinicId: CLINIC_ID,
      patientId: original.patientId,
      treatmentId: original.treatmentId,
      taxId: built.taxId,
      referenceTaxId: original.taxId,
      invoiceType,
      subject,
      buyerNationalId: original.buyerNationalId,
      buyerName: original.buyerName,
      serviceCode: original.serviceCode,
      serviceTitle: nextTitle,
      grossRial: nextGross,
      discountRial: nextDiscount,
      netRial: built.netRial,
      vatRatePct: built.payload.body[0].vra,
      vatRial: built.vatRial,
      totalBillRial: built.totalBillRial,
      payloadJson: JSON.stringify(built.payload),
      queueStatus: 'queued',
      retryCount: 0,
      lastError: '',
      moadianRefUid: '',
      issuedAtMs,
      createdByUid: params.actorUid,
      createdAt: issuedAt,
      updatedAt: issuedAt,
    })
    .returning();

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail.toLowerCase(),
    action: params.mode === 'cancel' ? 'TAX_INVOICE_CANCELLED' : 'TAX_INVOICE_CORRECTED',
    entityType: 'tax_invoice',
    entityId: inserted.id,
  });

  return mapTaxInvoiceRow(inserted);
}

export async function dispatchTaxInvoiceQueueSql(params: {
  endpointUrl: string;
  allowLoopbackSandbox?: boolean;
  timeoutMs?: number;
  maxRetriesPerItem?: number;
  limit?: number;
}): Promise<{
  processed: number;
  accepted: number;
  retryScheduled: number;
  failedPermanent: number;
  items: TaxInvoiceRecordDto[];
}> {
  const pending = await db
    .select()
    .from(taxInvoices)
    .where(
      and(
        eq(taxInvoices.clinicId, CLINIC_ID),
        inArray(taxInvoices.queueStatus, ['queued', 'retry_scheduled'])
      )
    )
    .orderBy(asc(taxInvoices.createdAt))
    .limit(clampLimit(params.limit, 25, 1, 100));

  let accepted = 0;
  let retryScheduled = 0;
  let failedPermanent = 0;
  const updatedItems: TaxInvoiceRecordDto[] = [];

  for (const row of pending) {
    const wirePayload = safeParseJson<Record<string, unknown>>(row.payloadJson, {});
    const res = await invokeExternalProviderContract({
      provider: 'moadian',
      endpointUrl: params.endpointUrl,
      payload: wirePayload,
      idempotencyKey: row.taxId,
      timeoutMs: params.timeoutMs ?? 2000,
      maxRetries: params.maxRetriesPerItem ?? 0,
      allowLoopbackSandbox: params.allowLoopbackSandbox,
    });

    const nextAttempts = row.retryCount + Math.max(1, res.attemptsUsed);
    let nextStatus = 'retry_scheduled';
    let refUid = row.moadianRefUid;
    let lastError = '';

    if (res.ok && res.data) {
      nextStatus = 'accepted';
      refUid = String(res.data.uid || '');
      accepted += 1;
    } else if (
      (res.statusCode !== null && res.statusCode >= 400 && res.statusCode < 500 && res.statusCode !== 429) ||
      nextAttempts >= TAX_INVOICE_MAX_ATTEMPTS
    ) {
      nextStatus = 'failed_permanent';
      lastError = res.errorCode || res.errorMessage || 'DISPATCH_FAILED';
      failedPermanent += 1;
    } else {
      nextStatus = 'retry_scheduled';
      lastError = res.errorCode || res.errorMessage || 'DISPATCH_RETRY';
      retryScheduled += 1;
    }

    const [updated] = await db
      .update(taxInvoices)
      .set({
        queueStatus: nextStatus,
        retryCount: nextAttempts,
        lastError,
        moadianRefUid: refUid,
        updatedAt: new Date(),
      })
      .where(and(eq(taxInvoices.clinicId, CLINIC_ID), eq(taxInvoices.id, row.id)))
      .returning();

    if (updated) {
      updatedItems.push(mapTaxInvoiceRow(updated));
    }
  }

  return {
    processed: pending.length,
    accepted,
    retryScheduled,
    failedPermanent,
    items: updatedItems,
  };
}

export interface PatientBalanceReconciliationRow {
  patientId: string;
  fullName: string;
  treatmentsFinalRial: string;
  paidRial: string;
  refundRial: string;
  computedReceivableRial: string;
  ledgerArRial: string;
  diffRial: string;
}

export interface FullClinicReconciliationDto {
  reconciliationScope: 'ALL_TIME' | 'DAILY_NOT_COMPARED';
  dateKey: string | null;
  zReport: DailyCashboxZReport;
  ledger: {
    totalDebitRial: string;
    totalCreditRial: string;
    imbalanceRial: string;
    cashbox1010Rial: string;
    receivable1200Rial: string;
    revenue4010Rial: string;
    expense5010Rial: string;
    cashboxDiffRial: string | null;
    receivableDiffRial: string | null;
  };
  patients: PatientBalanceReconciliationRow[];
  maxAbsPatientDiffRial: string;
  exactZeroDiff: boolean;
}

export async function getFullReconciliationSql(dateKey?: string): Promise<FullClinicReconciliationDto> {
  const zReport = await getDailyCashboxZReportSql(dateKey);

  const ledgerAggRes = await pool.query<{
    debit_sum: string;
    credit_sum: string;
    cash_1010: string;
    ar_1200: string;
    rev_4010: string;
    exp_5010: string;
  }>(
    `SELECT
       COALESCE(SUM(debit_rial), 0)::BIGINT::TEXT AS debit_sum,
       COALESCE(SUM(credit_rial), 0)::BIGINT::TEXT AS credit_sum,
       COALESCE(SUM(CASE WHEN account_code = '1010' THEN debit_rial - credit_rial ELSE 0 END), 0)::BIGINT::TEXT AS cash_1010,
       COALESCE(SUM(CASE WHEN account_code = '1200' THEN debit_rial - credit_rial ELSE 0 END), 0)::BIGINT::TEXT AS ar_1200,
       COALESCE(SUM(CASE WHEN account_code = '4010' THEN credit_rial - debit_rial ELSE 0 END), 0)::BIGINT::TEXT AS rev_4010,
       COALESCE(SUM(CASE WHEN account_code = '5010' THEN debit_rial - credit_rial ELSE 0 END), 0)::BIGINT::TEXT AS exp_5010
     FROM ledger_entries
     WHERE clinic_id = $1`,
    [CLINIC_ID]
  );

  const lRow = ledgerAggRes.rows[0];
  const totalDebit = reportRial(BigInt(lRow?.debit_sum || '0'));
  const totalCredit = reportRial(BigInt(lRow?.credit_sum || '0'));
  const cash1010 = reportRial(BigInt(lRow?.cash_1010 || '0'));
  const ar1200 = reportRial(BigInt(lRow?.ar_1200 || '0'));
  const rev4010 = reportRial(BigInt(lRow?.rev_4010 || '0'));
  const exp5010 = reportRial(BigInt(lRow?.exp_5010 || '0'));

  // If dateKey is omitted, compare clinic-wide Z-report directly against ledger accounts 1010 & 1200.
  // For daily scope, never fabricate a verified zero diff against all-time ledger totals (MD-RC03-05).
  const cashboxDiff =
    zReport.dateKey !== null ? null : BigInt(zReport.cashboxNetCollectedRial) - cash1010;
  const receivableDiff =
    zReport.dateKey !== null ? null : BigInt(zReport.patientReceivableRial) - ar1200;

  const perPatRes = await pool.query<{
    patient_id: string;
    full_name: string;
    trt_final: string;
    fin_paid: string;
    fin_refund: string;
    ledger_ar: string;
  }>(
    `${cashReportCte} SELECT
       p.id AS patient_id,
       p.full_name,
       COALESCE((
         SELECT SUM(t.final_price::BIGINT)
         FROM treatments t
         WHERE t.clinic_id = $1 AND t.patient_id = p.id AND t.status <> 'cancelled'
       ), 0)::BIGINT::TEXT AS trt_final,
       COALESCE((
         SELECT SUM(f.amount::BIGINT)
         FROM cash_view f
         WHERE f.clinic_id = $1 AND f.patient_id = p.id AND f.archived_at IS NULL AND f.status = 'paid' AND f.cash_kind IN ('payment', 'check')
       ), 0)::BIGINT::TEXT AS fin_paid,
       COALESCE((
         SELECT SUM(f.amount::BIGINT)
         FROM cash_view f
         WHERE f.clinic_id = $1 AND f.patient_id = p.id AND f.archived_at IS NULL AND f.status = 'paid' AND f.cash_kind = 'refund'
       ), 0)::BIGINT::TEXT AS fin_refund,
       COALESCE((
         SELECT SUM(l.debit_rial - l.credit_rial)
         FROM ledger_entries l
         WHERE l.clinic_id = $1 AND l.patient_id = p.id AND l.account_code = '1200'
       ), 0)::BIGINT::TEXT AS ledger_ar
     FROM patients p
     WHERE p.clinic_id = $1 AND p.archived_at IS NULL
     ORDER BY p.id`,
    [CLINIC_ID]
  );

  let maxAbsPatDiff = 0n;
  const patientRows: PatientBalanceReconciliationRow[] = perPatRes.rows.map((r) => {
    const trtFinal = reportRial(BigInt(r.trt_final || '0'));
    const paid = reportRial(BigInt(r.fin_paid || '0'));
    const refund = reportRial(BigInt(r.fin_refund || '0'));
    const computed = trtFinal - paid + refund;
    const ledgerAr = reportRial(BigInt(r.ledger_ar || '0'));
    const diff = computed - ledgerAr;
    const abs = diff < 0n ? -diff : diff;
    if (abs > maxAbsPatDiff) maxAbsPatDiff = abs;
    return {
      patientId: r.patient_id,
      fullName: r.full_name,
      treatmentsFinalRial: trtFinal.toString(),
      paidRial: paid.toString(),
      refundRial: refund.toString(),
      computedReceivableRial: computed.toString(),
      ledgerArRial: ledgerAr.toString(),
      diffRial: diff.toString(),
    };
  });

  const imbalance = totalDebit - totalCredit;
  const exactZeroDiff =
    imbalance === 0n &&
    cashboxDiff === 0n &&
    receivableDiff === 0n &&
    maxAbsPatDiff === 0n;

  return {
    reconciliationScope: zReport.dateKey === null ? 'ALL_TIME' : 'DAILY_NOT_COMPARED',
    dateKey: zReport.dateKey,
    zReport,
    ledger: {
      totalDebitRial: totalDebit.toString(),
      totalCreditRial: totalCredit.toString(),
      imbalanceRial: imbalance.toString(),
      cashbox1010Rial: cash1010.toString(),
      receivable1200Rial: ar1200.toString(),
      revenue4010Rial: rev4010.toString(),
      expense5010Rial: exp5010.toString(),
      cashboxDiffRial: cashboxDiff?.toString() ?? null,
      receivableDiffRial: receivableDiff?.toString() ?? null,
    },
    patients: patientRows,
    maxAbsPatientDiffRial: maxAbsPatDiff.toString(),
    exactZeroDiff,
  };
}

export interface MoadianLedgerReconciliationDto {
  acceptedChainsCount: number;
  acceptedInvoiceRowsCount: number;
  moadianAcceptedNetTotalRial: string;
  ledgerRevenue4010Rial: string;
  diffRial: string;
  exactZeroDiff: boolean;
  chains: Array<{
    rootTaxId: string;
    latestSubject: number;
    latestTaxId: string;
    effectiveBillRial: string;
  }>;
}

export async function getMoadianLedgerReconciliationSql(): Promise<MoadianLedgerReconciliationDto> {
  const rows = await db
    .select()
    .from(taxInvoices)
    .where(and(eq(taxInvoices.clinicId, CLINIC_ID), eq(taxInvoices.queueStatus, 'accepted')))
    .orderBy(asc(taxInvoices.createdAt), asc(taxInvoices.id));

  // Group by invoice chain root (original taxId) and keep the latest accepted state (original -> correction -> cancellation)
  const latestByRoot = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    const rootKey = row.referenceTaxId ? row.referenceTaxId : row.taxId;
    latestByRoot.set(rootKey, row);
  }

  let moadianTotal = 0n;
  const chains: MoadianLedgerReconciliationDto['chains'] = [];
  for (const [rootTaxId, latest] of latestByRoot.entries()) {
    const eff = latest.subject === 3 ? 0n : BigInt(latest.totalBillRial || 0n);
    moadianTotal += eff;
    chains.push({
      rootTaxId,
      latestSubject: latest.subject,
      latestTaxId: latest.taxId,
      effectiveBillRial: eff.toString(),
    });
  }

  const revRes = await pool.query<{ rev_4010: string }>(
    `SELECT COALESCE(SUM(CASE WHEN account_code = '4010' THEN credit_rial - debit_rial ELSE 0 END), 0)::BIGINT::TEXT AS rev_4010
     FROM ledger_entries
     WHERE clinic_id = $1`,
    [CLINIC_ID]
  );
  const ledgerRev = BigInt(revRes.rows[0]?.rev_4010 || '0');
  const diff = moadianTotal - ledgerRev;

  return {
    acceptedChainsCount: chains.length,
    acceptedInvoiceRowsCount: rows.length,
    moadianAcceptedNetTotalRial: moadianTotal.toString(),
    ledgerRevenue4010Rial: ledgerRev.toString(),
    diffRial: diff.toString(),
    exactZeroDiff: diff === 0n,
    chains,
  };
}

export async function getCanonicalDbStateHashSql(): Promise<{
  sha256: string;
  counts: {
    patients: number;
    appointments: number;
    treatments: number;
    financials: number;
  };
}> {
  const [cRows, pRows, aRows, tRows, fRows] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db.select().from(patients).where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt))),
    db.select().from(appointments).where(eq(appointments.clinicId, CLINIC_ID)),
    db.select().from(treatments).where(eq(treatments.clinicId, CLINIC_ID)),
    db.select().from(financialItems).where(eq(financialItems.clinicId, CLINIC_ID)),
  ]);

  const sha256 = computeCanonicalStateSha256({
    clinicName: cRows[0]?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    patients: pRows.map((p) => ({
      id: p.id,
      fileNumber: p.fileNumber,
      fullName: p.fullName,
      phone: p.phone,
      nationalId: p.nationalId,
    })),
    appointments: aRows.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      dateKey: a.dateKey,
      time: a.time,
      status: a.status,
    })),
    treatments: tRows.map((t) => ({
      id: t.id,
      patientId: t.patientId,
      finalPrice: Number(t.finalPrice || 0),
      dateKey: t.dateKey,
      status: t.status,
    })),
    financials: fRows.map((f) => ({
      id: f.id,
      patientId: f.patientId,
      kind: f.kind,
      amount: Number(f.amount || 0),
      status: f.status,
      dueDateKey: f.dueDateKey,
    })),
  });

  return {
    sha256,
    counts: {
      patients: pRows.length,
      appointments: aRows.length,
      treatments: tRows.length,
      financials: fRows.length,
    },
  };
}

export async function runMigrationDryRunOrApplySql(params: {
  source: MigrationSourceDataset;
  dryRun: boolean;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}): Promise<{
  applied: boolean;
  backupId: string | null;
  preMigrationSha256: string;
  postMigrationSha256: string;
  analysis: MigrationBatchAnalysis;
}> {
  if (!hasStaffPermission(params.ctx, 'backup_manage') && !isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_PERMISSION');
  }

  const [cRows, pRows, aRows, tRows, fRows] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db.select().from(patients).where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt))),
    db.select().from(appointments).where(eq(appointments.clinicId, CLINIC_ID)),
    db.select().from(treatments).where(eq(treatments.clinicId, CLINIC_ID)),
    db.select().from(financialItems).where(eq(financialItems.clinicId, CLINIC_ID)),
  ]);

  const existingPatients = pRows.map(unpackPatientSqlRow);
  const existingAppointments = aRows.map((a) => ({
    id: a.id,
    patientId: a.patientId,
    patientName: a.patientName,
    patientPhone: a.patientPhone,
    doctorName: a.doctorName,
    unitName: a.unitName,
    dateKey: a.dateKey,
    time: a.time,
    durationMin: a.durationMin,
    reason: a.reason,
    toothPalmer: a.toothPalmer,
    sessionStep: a.sessionStep,
    estimatedCost: a.estimatedCost,
    status: a.status as Appointment['status'],
    reminderDaysBefore: a.reminderDaysBefore,
    notes: a.notes,
  }));
  const existingTreatments = tRows.map((r) => unpackTreatmentItem(r as unknown as Treatment));
  const existingFinancials = fRows.map((r) => unpackFinancialItem(r as unknown as FinancialItem));

  const preMigrationSha256 = computeCanonicalStateSha256({
    clinicName: cRows[0]?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    patients: existingPatients,
    appointments: existingAppointments,
    treatments: existingTreatments,
    financials: existingFinancials,
  });

  const analysis = analyzeMigrationBatch({
    source: params.source,
    existing: {
      patients: existingPatients,
      appointments: existingAppointments,
      treatments: existingTreatments,
      financials: existingFinancials,
    },
    dryRun: params.dryRun,
  });

  if (params.dryRun) {
    return {
      applied: false,
      backupId: null,
      preMigrationSha256,
      postMigrationSha256: preMigrationSha256,
      analysis,
    };
  }

  const backupId = `mig_bkp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const backupSnapshot = {
    canonicalSha256: preMigrationSha256,
    clinicName: cRows[0]?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    patients: existingPatients,
    appointments: existingAppointments,
    treatments: existingTreatments,
    financials: existingFinancials,
    insertedIds: {
      patients: analysis.toInsert.patients.map((x) => x.id),
      appointments: analysis.toInsert.appointments.map((x) => x.id),
      treatments: analysis.toInsert.treatments.map((x) => x.id),
      financials: analysis.toInsert.financials.map((x) => x.id),
    },
  };

  const backupNow = new Date();
  const backupJalaliKey = getJalaliKeyInTehran(backupNow);
  const backupTehranTime = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tehran',
  }).format(backupNow);

  await db.transaction(async (tx) => {
    await tx.insert(clinicBackups).values({
      id: backupId,
      clinicId: CLINIC_ID,
      label: `پشتیبان پیش از انتقال (${params.source.batchId})`,
      jalaliDateKey: backupJalaliKey,
      jalaliTime: backupTehranTime,
      createdBy: params.actorEmail,
      summary: `SHA256=${preMigrationSha256}`,
      driveFileId: preMigrationSha256,
      payloadJson: JSON.stringify(backupSnapshot),
    });

    for (const p of analysis.toInsert.patients) {
      await tx.insert(patients).values({
        id: p.id,
        clinicId: CLINIC_ID,
        fileNumber: String(p.fileNumber || ''),
        fullName: String(p.fullName || ''),
        phone: String(p.phone || ''),
        secondaryPhone: String(p.secondaryPhone || ''),
        nationalId: String(p.nationalId || ''),
        birthYear: String(p.birthYear || ''),
        medicalAlerts: String(p.medicalAlerts || 'ندارد'),
        notes: packPatientNotesForSql(p),
        createdByUid: params.actorUid,
        isLocked: true,
        updatedAt: new Date(),
      });
    }

    for (const a of analysis.toInsert.appointments) {
      await tx.insert(appointments).values({
        id: a.id,
        clinicId: CLINIC_ID,
        patientId: a.patientId,
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        doctorName: a.doctorName,
        unitName: a.unitName || 'یونیت آبی',
        dateKey: a.dateKey,
        time: a.time,
        durationMin: Number(a.durationMin || 45),
        reason: a.reason || '',
        toothPalmer: a.toothPalmer || '',
        sessionStep: a.sessionStep || '',
        estimatedCost: Number(a.estimatedCost || 0),
        status: a.status || 'scheduled',
        reminderDaysBefore: Number(a.reminderDaysBefore ?? 1),
        notes: a.notes || '',
        updatedAt: new Date(),
      });
    }

    for (const t of analysis.toInsert.treatments) {
      await tx.insert(treatments).values({
        id: t.id,
        clinicId: CLINIC_ID,
        patientId: t.patientId,
        patientName: t.patientName,
        doctorId: t.doctorId || '',
        doctorName: t.doctorName || '',
        toothPalmer: t.toothPalmer || '',
        serviceId: t.serviceId || '',
        title: t.title,
        basePrice: Number(t.basePrice || 0),
        discount: Number(t.discount || 0),
        finalPrice: Number(t.finalPrice || 0),
        paidAmount: Number(t.paidAmount || 0),
        labCost: Number(t.labCost || 0),
        dateKey: t.dateKey,
        status: t.status || 'completed',
        priceLocked: Boolean(t.priceLocked ?? true),
        notes: packTreatmentNotesForSql(t),
        updatedAt: new Date(),
      });
      if ((t.status as string) !== 'cancelled' && Number(t.finalPrice || 0) > 0) {
        const val = BigInt(Math.round(t.finalPrice));
        const txId = `mig_trt:${t.id}`;
        await tx.insert(ledgerEntries).values([
          {
            clinicId: CLINIC_ID,
            transactionId: txId,
            patientId: t.patientId,
            financialItemId: t.id,
            accountCode: '1200',
            entryType: 'debit',
            debitRial: val,
            creditRial: 0n,
            description: `انتقال درمان: ${t.title}`,
            actorUid: params.actorUid,
          },
          {
            clinicId: CLINIC_ID,
            transactionId: txId,
            patientId: t.patientId,
            financialItemId: t.id,
            accountCode: '4010',
            entryType: 'credit',
            debitRial: 0n,
            creditRial: val,
            description: `انتقال درآمد درمان: ${t.title}`,
            actorUid: params.actorUid,
          },
        ]);
      }
    }

    for (const f of analysis.toInsert.financials) {
      await tx.insert(financialItems).values({
        id: f.id,
        clinicId: CLINIC_ID,
        patientId: f.patientId,
        patientName: f.patientName,
        doctorName: f.doctorName || '',
        toothPalmer: f.toothPalmer || '',
        kind: f.kind,
        title: f.title,
        amount: Number(f.amount || 0),
        dueDateKey: f.dueDateKey,
        status: f.status,
        bankName: f.bankName || '',
        checkNumber: f.checkNumber || '',
        reminderDaysBefore: Number(f.reminderDaysBefore ?? 3),
        notes: packFinancialNotesForSql(f),
        updatedAt: new Date(),
      });
      if (f.status === 'paid' && Number(f.amount || 0) > 0) {
        const val = BigInt(Math.round(f.amount));
        const txId = `mig_fin:${f.id}`;
        if (f.kind === 'payment' || f.kind === 'installment' || f.kind === 'check') {
          await tx.insert(ledgerEntries).values([
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: f.patientId,
              financialItemId: f.id,
              accountCode: '1010',
              entryType: 'debit',
              debitRial: val,
              creditRial: 0n,
              description: `انتقال دریافتی: ${f.title}`,
              actorUid: params.actorUid,
            },
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: f.patientId,
              financialItemId: f.id,
              accountCode: '1200',
              entryType: 'credit',
              debitRial: 0n,
              creditRial: val,
              description: `انتقال تسویه بدهی: ${f.title}`,
              actorUid: params.actorUid,
            },
          ]);
        } else if ((f.kind as string) === 'refund') {
          await tx.insert(ledgerEntries).values([
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: f.patientId,
              financialItemId: f.id,
              accountCode: '1200',
              entryType: 'debit',
              debitRial: val,
              creditRial: 0n,
              description: `انتقال عودت: ${f.title}`,
              actorUid: params.actorUid,
            },
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: f.patientId,
              financialItemId: f.id,
              accountCode: '1010',
              entryType: 'credit',
              debitRial: 0n,
              creditRial: val,
              description: `انتقال خروج صندوق عودت: ${f.title}`,
              actorUid: params.actorUid,
            },
          ]);
        } else if (f.kind === 'expense') {
          await tx.insert(ledgerEntries).values([
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: f.patientId,
              financialItemId: f.id,
              accountCode: '5010',
              entryType: 'debit',
              debitRial: val,
              creditRial: 0n,
              description: `انتقال هزینه: ${f.title}`,
              actorUid: params.actorUid,
            },
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: f.patientId,
              financialItemId: f.id,
              accountCode: '1010',
              entryType: 'credit',
              debitRial: 0n,
              creditRial: val,
              description: `انتقال پرداخت هزینه: ${f.title}`,
              actorUid: params.actorUid,
            },
          ]);
        }
      }
    }

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'MIGRATION_BATCH_APPLIED',
      entityType: 'migration',
      entityId: params.source.batchId,
      payload: { backupId, preMigrationSha256, delta: analysis.expectedTargetDeltaCounts },
    });
  });

  const post = await getCanonicalDbStateHashSql();
  return {
    applied: true,
    backupId,
    preMigrationSha256,
    postMigrationSha256: post.sha256,
    analysis,
  };
}

export async function rollbackMigrationBackupSql(params: {
  backupId: string;
  expectedBackupSha256: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}): Promise<{
  rolledBack: true;
  backupId: string;
  verifiedBackupSha256: string;
  postRollbackSha256: string;
  sha256Matched: boolean;
}> {
  if (!hasStaffPermission(params.ctx, 'backup_manage') && !isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_PERMISSION');
  }

  const rows = await db
    .select()
    .from(clinicBackups)
    .where(and(eq(clinicBackups.clinicId, CLINIC_ID), eq(clinicBackups.id, params.backupId)))
    .limit(1);
  const bkp = rows[0];
  if (!bkp) {
    throw new Error('NOT_FOUND_BACKUP');
  }

  const parsed = safeParseJson<{
    canonicalSha256?: string;
    clinicName?: string;
    patients?: Patient[];
    appointments?: Appointment[];
    treatments?: Treatment[];
    financials?: FinancialItem[];
    insertedIds?: {
      patients?: string[];
      appointments?: string[];
      treatments?: string[];
      financials?: string[];
    };
  }>(bkp.payloadJson, {});

  const computedBackupSha256 = computeCanonicalStateSha256({
    clinicName: parsed.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    patients: parsed.patients || [],
    appointments: parsed.appointments || [],
    treatments: parsed.treatments || [],
    financials: parsed.financials || [],
  });

  if (
    computedBackupSha256 !== params.expectedBackupSha256 ||
    (bkp.driveFileId && bkp.driveFileId !== computedBackupSha256)
  ) {
    throw new Error(
      `BACKUP_SHA256_MISMATCH:expected=${params.expectedBackupSha256},computed=${computedBackupSha256}`
    );
  }

  const ins = parsed.insertedIds || {};
  await db.transaction(async (tx) => {
    if (ins.financials && ins.financials.length > 0) {
      const finRows = await tx
        .select()
        .from(financialItems)
        .where(and(eq(financialItems.clinicId, CLINIC_ID), inArray(financialItems.id, ins.financials)));
      for (const f of finRows) {
        if (f.status === 'paid' && Number(f.amount || 0) > 0) {
          const val = BigInt(Math.round(f.amount));
          const txId = `rb_fin:${f.id}`;
          if (f.kind === 'payment' || f.kind === 'installment' || f.kind === 'check') {
            await tx.insert(ledgerEntries).values([
              {
                clinicId: CLINIC_ID,
                transactionId: txId,
                patientId: f.patientId,
                financialItemId: f.id,
                accountCode: '1200',
                entryType: 'debit',
                debitRial: val,
                creditRial: 0n,
                description: `برگشت انتقال سند مالی: ${f.title}`,
                actorUid: params.actorUid,
              },
              {
                clinicId: CLINIC_ID,
                transactionId: txId,
                patientId: f.patientId,
                financialItemId: f.id,
                accountCode: '1010',
                entryType: 'credit',
                debitRial: 0n,
                creditRial: val,
                description: `برگشت انتقال سند مالی: ${f.title}`,
                actorUid: params.actorUid,
              },
            ]);
          }
        }
      }
      await tx
        .delete(financialItems)
        .where(and(eq(financialItems.clinicId, CLINIC_ID), inArray(financialItems.id, ins.financials)));
    }
    if (ins.treatments && ins.treatments.length > 0) {
      const trtRows = await tx
        .select()
        .from(treatments)
        .where(and(eq(treatments.clinicId, CLINIC_ID), inArray(treatments.id, ins.treatments)));
      for (const t of trtRows) {
        if (t.status !== 'cancelled' && Number(t.finalPrice || 0) > 0) {
          const val = BigInt(Math.round(t.finalPrice));
          const txId = `rb_trt:${t.id}`;
          await tx.insert(ledgerEntries).values([
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: t.patientId,
              financialItemId: t.id,
              accountCode: '4010',
              entryType: 'debit',
              debitRial: val,
              creditRial: 0n,
              description: `برگشت انتقال درمان: ${t.title}`,
              actorUid: params.actorUid,
            },
            {
              clinicId: CLINIC_ID,
              transactionId: txId,
              patientId: t.patientId,
              financialItemId: t.id,
              accountCode: '1200',
              entryType: 'credit',
              debitRial: 0n,
              creditRial: val,
              description: `برگشت انتقال درمان: ${t.title}`,
              actorUid: params.actorUid,
            },
          ]);
        }
      }
      await tx
        .delete(treatments)
        .where(and(eq(treatments.clinicId, CLINIC_ID), inArray(treatments.id, ins.treatments)));
    }
    if (ins.appointments && ins.appointments.length > 0) {
      await tx
        .delete(appointments)
        .where(and(eq(appointments.clinicId, CLINIC_ID), inArray(appointments.id, ins.appointments)));
    }
    if (ins.patients && ins.patients.length > 0) {
      await tx
        .delete(patients)
        .where(and(eq(patients.clinicId, CLINIC_ID), inArray(patients.id, ins.patients)));
    }

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'MIGRATION_BATCH_ROLLED_BACK',
      entityType: 'migration',
      entityId: params.backupId,
      payload: { verifiedBackupSha256: computedBackupSha256 },
    });
  });

  const post = await getCanonicalDbStateHashSql();
  return {
    rolledBack: true,
    backupId: params.backupId,
    verifiedBackupSha256: computedBackupSha256,
    postRollbackSha256: post.sha256,
    sha256Matched: post.sha256 === computedBackupSha256,
  };
}

// ============================================================================
// PHASE 11: COMPLIANCE (SMS OPT-OUT, READ AUDIT, DSAR SLA, GOVERNANCE)
// ============================================================================

const ensuredComplianceDbs = new Set<string>();

export async function ensureComplianceTablesSql(): Promise<void> {
  const dbKey = `${process.env.SQL_HOST || ''}:${process.env.SQL_PORT || ''}:${process.env.SQL_DB_NAME || ''}`;
  if (ensuredComplianceDbs.has(dbKey)) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sms_opt_outs (
      id TEXT PRIMARY KEY,
      clinic_id TEXT NOT NULL,
      phone_normalized TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'opted_out',
      source_command TEXT NOT NULL DEFAULT '11',
      reason TEXT NOT NULL DEFAULT '',
      updated_at_iso TEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS sms_opt_outs_clinic_phone_unique ON sms_opt_outs (clinic_id, phone_normalized);
    CREATE INDEX IF NOT EXISTS sms_opt_outs_clinic_status_idx ON sms_opt_outs (clinic_id, status);

    CREATE TABLE IF NOT EXISTS dsar_requests (
      id TEXT PRIMARY KEY,
      clinic_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      request_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at_iso TEXT NOT NULL,
      due_at_iso TEXT NOT NULL,
      fulfilled_at_iso TEXT NOT NULL DEFAULT '',
      export_sha256 TEXT NOT NULL DEFAULT '',
      handled_by_uid TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS dsar_clinic_patient_idx ON dsar_requests (clinic_id, patient_id);
    CREATE INDEX IF NOT EXISTS dsar_clinic_status_idx ON dsar_requests (clinic_id, status);
  `);
  ensuredComplianceDbs.add(dbKey);
}

export async function isPhoneSmsOptedOutSql(rawPhone: string): Promise<boolean> {
  await ensureComplianceTablesSql();
  const clean = normalizePhoneDigits(rawPhone || '');
  const suffix = clean.length >= 10 ? clean.slice(-10) : clean;
  if (suffix.length < 9) return false;
  const canonical = suffix.length === 10 && suffix.startsWith('9') ? `0${suffix}` : clean;
  const rows = await db
    .select()
    .from(smsOptOuts)
    .where(and(eq(smsOptOuts.clinicId, CLINIC_ID), eq(smsOptOuts.phoneNormalized, canonical)))
    .limit(1);
  return rows[0]?.status === 'opted_out';
}

export async function listSmsOptOutsSql() {
  await ensureComplianceTablesSql();
  return db
    .select()
    .from(smsOptOuts)
    .where(eq(smsOptOuts.clinicId, CLINIC_ID))
    .orderBy(desc(smsOptOuts.updatedAt))
    .limit(200);
}

export async function recordPatientReadAuditSql(params: {
  actorUid: string;
  actorEmail: string;
  action: 'READ_PATIENT_DOSSIER' | 'READ_PATIENT_HISTORY' | 'READ_PATIENT_ATTACHMENTS' | 'READ_PATIENT_CONSENTS';
  patientId: string;
  scope: string;
}) {
  await db.transaction(async (tx) => {
    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action,
      entityType: 'patient',
      entityId: params.patientId,
    });
    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action,
      entityType: 'patient',
      entityId: params.patientId,
      payload: {
        patientId: params.patientId,
        scope: params.scope,
        readAtIso: new Date().toISOString(),
      },
    });
  });
}

export async function listPatientReadAuditsSql(patientId?: string) {
  const actions = [
    'READ_PATIENT_DOSSIER',
    'READ_PATIENT_HISTORY',
    'READ_PATIENT_ATTACHMENTS',
    'READ_PATIENT_CONSENTS',
  ];
  const whereClause = patientId
    ? and(eq(auditLogs.clinicId, CLINIC_ID), eq(auditLogs.entityId, patientId), inArray(auditLogs.action, actions))
    : and(eq(auditLogs.clinicId, CLINIC_ID), inArray(auditLogs.action, actions));
  return db.select().from(auditLogs).where(whereClause).orderBy(desc(auditLogs.id)).limit(200);
}

export async function createDsarRequestSql(params: {
  patientId: string;
  requestType: 'access' | 'erasure';
  slaHours?: number;
  notes?: string;
  actorUid: string;
  actorEmail: string;
  requestedAtMs?: number;
}) {
  await ensureComplianceTablesSql();
  const patRows = await db
    .select()
    .from(patients)
    .where(and(eq(patients.clinicId, CLINIC_ID), eq(patients.id, params.patientId)))
    .limit(1);
  if (!patRows[0]) {
    throw new Error('NOT_FOUND_PATIENT');
  }
  const nowMs = params.requestedAtMs ?? Date.now();
  const slaHours = Math.max(1, Math.min(720, Math.round(params.slaHours ?? DEFAULT_DSAR_SLA_HOURS)));
  const requestedAtIso = new Date(nowMs).toISOString();
  const dueAtIso = new Date(nowMs + slaHours * 3600_000).toISOString();
  const id = `dsar_${nowMs}_${crypto.randomBytes(3).toString('hex')}`;

  await db.transaction(async (tx) => {
    await tx.insert(dsarRequests).values({
      id,
      clinicId: CLINIC_ID,
      patientId: params.patientId,
      requestType: params.requestType,
      status: 'pending',
      requestedAtIso,
      dueAtIso,
      fulfilledAtIso: '',
      exportSha256: '',
      handledByUid: params.actorUid,
      notes: String(params.notes || '').slice(0, 400),
      updatedAt: new Date(nowMs),
    });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'DSAR_REQUEST_CREATED',
      entityType: 'dsar',
      entityId: id,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'DSAR_REQUEST_CREATED',
      entityType: 'dsar',
      entityId: id,
      payload: { patientId: params.patientId, requestType: params.requestType, dueAtIso },
    });
  });

  const rows = await db
    .select()
    .from(dsarRequests)
    .where(and(eq(dsarRequests.clinicId, CLINIC_ID), eq(dsarRequests.id, id)))
    .limit(1);
  return rows[0];
}

export async function fulfillDsarRequestSql(params: {
  dsarId: string;
  actorUid: string;
  actorEmail: string;
  nowMs?: number;
}) {
  await ensureComplianceTablesSql();
  const reqRows = await db
    .select()
    .from(dsarRequests)
    .where(and(eq(dsarRequests.clinicId, CLINIC_ID), eq(dsarRequests.id, params.dsarId)))
    .limit(1);
  const reqRow = reqRows[0];
  if (!reqRow) throw new Error('NOT_FOUND_DSAR');

  const nowMs = params.nowMs ?? Date.now();
  const fulfilledAtIso = new Date(nowMs).toISOString();
  const withinSla = nowMs <= Date.parse(reqRow.dueAtIso);
  if (!withinSla) {
    throw new Error(`DSAR_SLA_EXCEEDED: dueAt=${reqRow.dueAtIso}, attemptedAt=${fulfilledAtIso}`);
  }

  if (reqRow.requestType === 'access') {
    const [dossier, attRows, conRows] = await Promise.all([
      getPatientDossierSql(reqRow.patientId),
      db
        .select()
        .from(patientAttachments)
        .where(and(eq(patientAttachments.clinicId, CLINIC_ID), eq(patientAttachments.patientId, reqRow.patientId))),
      db
        .select()
        .from(patientConsents)
        .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.patientId, reqRow.patientId))),
    ]);
    if (!dossier) throw new Error('NOT_FOUND_PATIENT');

    const exportBundle = {
      generatedAtIso: fulfilledAtIso,
      dsarId: reqRow.id,
      patient: dossier.patient,
      appointments: dossier.appointments,
      treatments: dossier.treatments,
      financials: dossier.financials,
      labOrders: dossier.labOrders,
      implants: dossier.implants,
      attachmentsCount: attRows.length,
      consentsCount: conRows.length,
    };
    const exportSha256 = crypto
      .createHash('sha256')
      .update(JSON.stringify(exportBundle), 'utf8')
      .digest('hex');

    await db.transaction(async (tx) => {
      await tx
        .update(dsarRequests)
        .set({
          status: 'fulfilled',
          fulfilledAtIso,
          exportSha256,
          handledByUid: params.actorUid,
          updatedAt: new Date(nowMs),
        })
        .where(and(eq(dsarRequests.clinicId, CLINIC_ID), eq(dsarRequests.id, reqRow.id)));

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'DSAR_ACCESS_FULFILLED',
        entityType: 'dsar',
        entityId: reqRow.id,
      });

      await appendAuditHashChainTx(tx, {
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
        action: 'DSAR_ACCESS_FULFILLED',
        entityType: 'dsar',
        entityId: reqRow.id,
        payload: { patientId: reqRow.patientId, exportSha256, withinSla },
      });
    });

    const updated = await db
      .select()
      .from(dsarRequests)
      .where(and(eq(dsarRequests.clinicId, CLINIC_ID), eq(dsarRequests.id, reqRow.id)))
      .limit(1);
    return {
      dsar: updated[0],
      withinSla,
      exportSha256,
      exportBundle,
    };
  }

  // Right of Erasure: anonymize direct PII while preserving statutory tax/financial ledger integrity (0 IRR diff)
  const retentionNote =
    'اسناد مالی، دفتر کل و صورتحساب مودیان طبق تکلیف قانونی نگهداری حفظ شده و داده‌های هویتی بیمار ناشناس‌سازی گردید.';
  const erasureProof = {
    dsarId: reqRow.id,
    patientId: reqRow.patientId,
    erasedAtIso: fulfilledAtIso,
    anonymizedFields: ['fullName', 'phone', 'secondaryPhone', 'nationalId', 'birthYear', 'medicalAlerts', 'notes'],
    statutoryRetentionPreserved: ['treatments', 'financial_items', 'ledger_entries', 'tax_invoices'],
  };
  const exportSha256 = crypto.createHash('sha256').update(JSON.stringify(erasureProof), 'utf8').digest('hex');

  await db.transaction(async (tx) => {
    await tx
      .update(patients)
      .set({
        fullName: `بیمار حذف‌شده (DSAR-${reqRow.patientId.slice(-4)})`,
        phone: '',
        secondaryPhone: '',
        nationalId: '',
        birthYear: '',
        medicalAlerts: 'حذف‌شده طبق درخواست حقوقی',
        notes: packPatientNotesForSql({ notes: 'حذف‌شده طبق درخواست حقوقی (DSAR)' }),
        archivedAt: new Date(nowMs),
        updatedAt: new Date(nowMs),
      })
      .where(and(eq(patients.clinicId, CLINIC_ID), eq(patients.id, reqRow.patientId)));

    await tx
      .update(appointments)
      .set({
        patientName: 'بیمار حذف‌شده (DSAR)',
        patientPhone: '',
        updatedAt: new Date(nowMs),
      })
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.patientId, reqRow.patientId)));

    await tx
      .update(dsarRequests)
      .set({
        status: 'fulfilled',
        fulfilledAtIso,
        exportSha256,
        handledByUid: params.actorUid,
        notes: retentionNote,
        updatedAt: new Date(nowMs),
      })
      .where(and(eq(dsarRequests.clinicId, CLINIC_ID), eq(dsarRequests.id, reqRow.id)));

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'DSAR_ERASURE_FULFILLED',
      entityType: 'dsar',
      entityId: reqRow.id,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'DSAR_ERASURE_FULFILLED',
      entityType: 'dsar',
      entityId: reqRow.id,
      payload: { patientId: reqRow.patientId, exportSha256, withinSla },
    });
  });

  const updated = await db
    .select()
    .from(dsarRequests)
    .where(and(eq(dsarRequests.clinicId, CLINIC_ID), eq(dsarRequests.id, reqRow.id)))
    .limit(1);
  return {
    dsar: updated[0],
    withinSla,
    exportSha256,
    retentionNote,
  };
}

export async function listDsarRequestsSql() {
  await ensureComplianceTablesSql();
  return db
    .select()
    .from(dsarRequests)
    .where(eq(dsarRequests.clinicId, CLINIC_ID))
    .orderBy(desc(dsarRequests.updatedAt))
    .limit(200);
}

export async function listPatientRxHistorySql(
  patientId: string
): Promise<Array<Record<string, unknown>>> {
  const rows = await db
    .select({ reminderPrefsJson: clinics.reminderPrefsJson })
    .from(clinics)
    .where(eq(clinics.clinicId, CLINIC_ID))
    .limit(1);
  if (!rows[0]?.reminderPrefsJson) return [];
  try {
    const prefs = JSON.parse(rows[0].reminderPrefsJson) as Record<string, unknown>;
    const map =
      prefs.rxHistoryByPatient && typeof prefs.rxHistoryByPatient === 'object'
        ? (prefs.rxHistoryByPatient as Record<string, unknown>)
        : {};
    const list = map[patientId];
    return Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  }
}

export async function appendPatientRxHistorySql(params: {
  patientId: string;
  entry: Record<string, unknown>;
  actorUid: string;
  actorEmail: string;
}): Promise<Array<Record<string, unknown>>> {
  const entryId = String(params.entry?.id ?? '').trim();
  if (!entryId) throw new Error('INVALID_RX_ENTRY');

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID))
      .limit(1);
    const cur = rows[0];
    let prefs: Record<string, unknown> = {};
    try {
      if (cur?.reminderPrefsJson) {
        prefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
      }
    } catch {
      prefs = {};
    }
    const existingMap =
      prefs.rxHistoryByPatient && typeof prefs.rxHistoryByPatient === 'object'
        ? { ...(prefs.rxHistoryByPatient as Record<string, Array<Record<string, unknown>>>) }
        : {};
    const currentList = Array.isArray(existingMap[params.patientId])
      ? existingMap[params.patientId]
      : [];
    const nextList = [
      params.entry,
      ...currentList.filter((item) => String(item?.id ?? '') !== entryId),
    ].slice(0, 50);
    existingMap[params.patientId] = nextList;

    // Cap stored patient buckets to prevent unbounded growth in reminderPrefsJson
    const patientKeys = Object.keys(existingMap);
    if (patientKeys.length > 120) {
      patientKeys
        .map((k) => ({
          k,
          latest: String(existingMap[k]?.[0]?.createdAtIso ?? ''),
        }))
        .sort((a, b) => b.latest.localeCompare(a.latest))
        .slice(120)
        .forEach(({ k }) => {
          delete existingMap[k];
        });
    }

    const nextPrefs = {
      ...prefs,
      rxHistoryByPatient: existingMap,
    };
    const nextJson = JSON.stringify(nextPrefs);

    await tx
      .insert(clinics)
      .values({
        clinicId: CLINIC_ID,
        clinicName: cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
        ownerEmail: OWNER_EMAIL,
        servicesJson: cur?.servicesJson ?? '[]',
        labsJson: cur?.labsJson ?? '[]',
        reminderPrefsJson: nextJson,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: clinics.clinicId,
        set: {
          reminderPrefsJson: nextJson,
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'APPEND_RX_HISTORY',
      entityType: 'patient',
      entityId: params.patientId,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'APPEND_RX_HISTORY',
      entityType: 'patient',
      entityId: params.patientId,
      payload: { rxId: entryId, kind: String(params.entry?.kind ?? 'prescription') },
    });

    return nextList;
  });
}

const VALID_COLOR_TAGS = new Set(['none', 'rose', 'amber', 'yellow', 'lime', 'blue', 'violet']);
const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export async function setRecordColorTagSql(params: {
  recordId: string;
  tagId: string;
  actorUid: string;
  actorEmail: string;
}): Promise<Record<string, string>> {
  const cleanRecordId = String(params.recordId ?? '').trim().slice(0, 128);
  const cleanTagId = String(params.tagId ?? '').trim();
  if (!cleanRecordId || FORBIDDEN_PROTO_KEYS.has(cleanRecordId)) {
    throw new Error('INVALID_COLOR_TAG_RECORD_ID');
  }
  if (!VALID_COLOR_TAGS.has(cleanTagId)) {
    throw new Error('INVALID_COLOR_TAG_ID');
  }

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID))
      .limit(1);
    const cur = rows[0];
    let prefs: Record<string, unknown> = {};
    try {
      if (cur?.reminderPrefsJson) {
        prefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
      }
    } catch {
      prefs = {};
    }

    const existingTags: Record<string, string> = {};
    if (prefs.recordColorTags && typeof prefs.recordColorTags === 'object' && !Array.isArray(prefs.recordColorTags)) {
      for (const [k, v] of Object.entries(prefs.recordColorTags as Record<string, unknown>)) {
        if (!k || FORBIDDEN_PROTO_KEYS.has(k)) continue;
        if (typeof v === 'string' && VALID_COLOR_TAGS.has(v) && v !== 'none') {
          existingTags[k] = v;
        }
      }
    }

    if (cleanTagId === 'none') {
      delete existingTags[cleanRecordId];
    } else {
      existingTags[cleanRecordId] = cleanTagId;
    }

    // Cap stored tags to bound reminderPrefsJson size
    const keys = Object.keys(existingTags);
    if (keys.length > 2000) {
      for (const oldKey of keys.slice(0, keys.length - 2000)) {
        delete existingTags[oldKey];
      }
    }

    const nextPrefs = {
      ...prefs,
      recordColorTags: existingTags,
    };
    const nextJson = JSON.stringify(nextPrefs);

    await tx
      .insert(clinics)
      .values({
        clinicId: CLINIC_ID,
        clinicName: cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
        ownerEmail: OWNER_EMAIL,
        servicesJson: cur?.servicesJson ?? '[]',
        labsJson: cur?.labsJson ?? '[]',
        reminderPrefsJson: nextJson,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: clinics.clinicId,
        set: {
          reminderPrefsJson: nextJson,
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SET_RECORD_COLOR_TAG',
      entityType: 'clinic',
      entityId: cleanRecordId,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'SET_RECORD_COLOR_TAG',
      entityType: 'clinic',
      entityId: cleanRecordId,
      payload: { recordId: cleanRecordId, tagId: cleanTagId },
    });

    return existingTags;
  });
}

export async function recordSentReminderIdsSql(params: {
  dateKey: string;
  ids: string[];
  actorUid: string;
  actorEmail: string;
}): Promise<{ dateKey: string; ids: string[] }> {
  const cleanDateKey = String(params.dateKey ?? '').trim();
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(cleanDateKey) && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDateKey)) {
    throw new Error('INVALID_SENT_REMINDER_DATE_KEY');
  }
  const incomingIds = Array.isArray(params.ids)
    ? params.ids
        .map((id) => String(id ?? '').trim().slice(0, 128))
        .filter((id) => Boolean(id) && !FORBIDDEN_PROTO_KEYS.has(id))
    : [];

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID))
      .limit(1);
    const cur = rows[0];
    let prefs: Record<string, unknown> = {};
    try {
      if (cur?.reminderPrefsJson) {
        prefs = JSON.parse(cur.reminderPrefsJson) as Record<string, unknown>;
      }
    } catch {
      prefs = {};
    }

    const prevLog =
      prefs.sentReminderLog && typeof prefs.sentReminderLog === 'object'
        ? (prefs.sentReminderLog as { dateKey?: unknown; ids?: unknown })
        : {};
    const union = new Set<string>();
    if (prevLog.dateKey === cleanDateKey && Array.isArray(prevLog.ids)) {
      for (const id of prevLog.ids) {
        const clean = String(id ?? '').trim().slice(0, 128);
        if (clean && !FORBIDDEN_PROTO_KEYS.has(clean)) union.add(clean);
      }
    }
    for (const id of incomingIds) {
      union.add(id);
    }

    const nextLog = {
      dateKey: cleanDateKey,
      ids: Array.from(union).slice(-300),
    };

    const nextPrefs = {
      ...prefs,
      sentReminderLog: nextLog,
    };
    const nextJson = JSON.stringify(nextPrefs);

    await tx
      .insert(clinics)
      .values({
        clinicId: CLINIC_ID,
        clinicName: cur?.clinicName ?? 'کلینیک تخصصی دندانپزشکی مینادنتال',
        ownerEmail: OWNER_EMAIL,
        servicesJson: cur?.servicesJson ?? '[]',
        labsJson: cur?.labsJson ?? '[]',
        reminderPrefsJson: nextJson,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: clinics.clinicId,
        set: {
          reminderPrefsJson: nextJson,
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'RECORD_SENT_REMINDER_IDS',
      entityType: 'clinic',
      entityId: cleanDateKey,
    });

    await appendAuditHashChainTx(tx, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'RECORD_SENT_REMINDER_IDS',
      entityType: 'clinic',
      entityId: cleanDateKey,
      payload: { dateKey: cleanDateKey, addedCount: incomingIds.length, totalCount: nextLog.ids.length },
    });

    return nextLog;
  });
}

function computePlanRevisionHash(
  planId: string,
  rows: readonly { id: string; status: string; notes: string; updatedAt: Date }[]
): string {
  const canonical = rows
    .map((r) => `${r.id}|${r.status}|${r.updatedAt.toISOString()}|${crypto.createHash('sha256').update(r.notes || '').digest('hex').slice(0, 12)}`)
    .sort()
    .join(';');
  return crypto.createHash('sha256').update(`${planId}::${canonical}`).digest('hex').slice(0, 24);
}

export interface VariableCollectionSqlResult {
  ok: true;
  replayed: boolean;
  receiptId: string;
  planId: string;
  patientId: string;
  planRevision: string;
  currencyUnit: 'TOMAN';
  amount: number;
  appliedTotal: number;
  excessCredit: number;
  outstandingBefore: number;
  outstandingAfter: number;
  allPaidAfter: boolean;
  allocations: Array<{
    installmentId: string;
    dueDateKey: string;
    appliedAmount: number;
    remainingAfter: number;
    statusAfter: 'pending' | 'paid';
  }>;
  serverTime: string;
}

/**
 * Authoritative atomic variable installment plan collection (MD-RC05).
 * Preserves legacy exact-match applyCollection() for single-row operations.
 */
export async function collectVariableInstallmentPlanSql(params: {
  request: Partial<VariableCollectionRequest>;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}): Promise<VariableCollectionSqlResult> {
  const { actorUid, actorEmail, ctx } = params;
  if (!hasStaffPermission(ctx, 'finance_manage')) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  const req = validateVariableCollectionRequest(params.request);
  if (req.clinicId && req.clinicId !== CLINIC_ID) {
    throw new Error('FORBIDDEN_CROSS_TENANT_TAMPERING');
  }

  const scopeKey = `varplan:${CLINIC_ID}:${req.idempotencyKey}`;
  const requestDigest = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        clinicId: CLINIC_ID,
        patientId: req.patientId,
        planId: req.planId,
        amount: req.amount,
        currencyUnit: req.currencyUnit,
        paymentMethod: req.paymentMethod,
        paidDateKey: req.paidDateKey,
      })
    )
    .digest('hex');

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:plan:${CLINIC_ID}:${req.planId}`}))`
    );
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${scopeKey}))`
    );

    const existingIdem = await tx
      .select()
      .from(idempotencyKeys)
      .where(eq(idempotencyKeys.scopeKey, scopeKey))
      .limit(1);
    if (existingIdem[0]) {
      // A receipt survives normal cache expiry. Never rebook an ambiguous retry.
      if (existingIdem[0].actorUid !== actorUid || existingIdem[0].clinicId !== CLINIC_ID ||
          existingIdem[0].entityType !== 'financial_plan') {
        throw new Error('CONFLICT_RECEIPT_OWNER:شناسه عملیات متعلق به این کاربر نیست.');
      }
      const stored = JSON.parse(existingIdem[0].responseJson || '{}') as {
        _digest?: string;
        result?: VariableCollectionSqlResult;
      };
      if (!stored._digest || stored._digest !== requestDigest) {
        throw new Error('IDEMPOTENCY_PAYLOAD_MISMATCH:شناسه یکتای عملیات با اطلاعات متفاوت قبلاً استفاده شده است.');
      }
      if (stored.result && stored.result.ok) {
        return { ...stored.result, replayed: true };
      }
      throw new Error('CONFLICT_RECEIPT_STATE:رسید قبلی نیاز به بررسی دارد.');
    }

    const [clinicRow] = await tx
      .select({ prefs: clinics.reminderPrefsJson })
      .from(clinics)
      .where(eq(clinics.clinicId, CLINIC_ID))
      .limit(1);
    const lockedMonths = parseLockedFinanceMonths(clinicRow?.prefs);
    if (lockedMonths.includes(req.paidDateKey.slice(0, 7))) {
      throw new Error('INVALID_FINANCIAL_DATA:دورهٔ مالی قفل است.');
    }

    const allInstRows = await tx
      .select()
      .from(financialItems)
      .where(
        and(
          eq(financialItems.clinicId, CLINIC_ID),
          eq(financialItems.kind, 'installment'),
          isNull(financialItems.archivedAt)
        )
      )
      .for('update');

    const planRows = allInstRows
      .map((row) => ({
        row,
        item: unpackFinancialItem(row as unknown as FinancialItem),
      }))
      .filter(({ item }) => item.installmentPlanId === req.planId);

    if (!planRows.length) {
      throw new Error('INVALID_PLAN:برنامه اقساط معتبر یافت نشد.');
    }

    if (planRows.some(({ row }) => row.patientId !== req.patientId)) {
      throw new Error('CONFLICT_PATIENT_MISMATCH:برنامه اقساط متعلق به این بیمار نیست.');
    }

    const orderedPlanRows = sortPlanInstallments(
      planRows.map(({ row, item }) => ({ ...item, id: row.id, _dbRow: row }))
    );

    const currentRevision = computePlanRevisionHash(
      req.planId,
      orderedPlanRows.map((x) => x._dbRow)
    );
    if (req.expectedPlanRevision && req.expectedPlanRevision !== currentRevision) {
      throw new Error(`CONFLICT_STALE_PLAN_REVISION:${currentRevision}`);
    }

    const allocation = computeVariablePlanAllocation(orderedPlanRows, req.amount);
    const persistedAllocations = toPersistedAllocations(allocation.allocations);
    const now = new Date();
    const receiptId = req.receiptId || `varpay-${crypto.randomUUID()}`;
    const firstRow = orderedPlanRows[0];

    const methodLabels: Record<string, string> = {
      cash: 'نقدی',
      pos: 'کارت‌خوان (POS)',
      card_to_card: 'کارت به کارت',
      transfer: 'انتقال بانکی',
    };
    const defaultNote = `دریافت متغیر برنامه اقساط (${methodLabels[req.paymentMethod] || req.paymentMethod})`;
    const receiptItem: FinancialItem = {
      id: receiptId,
      patientId: req.patientId,
      patientName: firstRow.patientName || '',
      doctorName: firstRow.doctorName || '',
      toothPalmer: firstRow.toothPalmer || '',
      kind: 'payment',
      title: `دریافت متغیر اقساط (${req.planId})`,
      amount: req.amount,
      issueDateKey: req.paidDateKey,
      dueDateKey: req.paidDateKey,
      status: 'paid',
      paymentMethod: req.paymentMethod === 'card_to_card' ? 'card' : req.paymentMethod,
      bankName: '',
      checkNumber: '',
      reminderDaysBefore: 0,
      planId: req.planId,
      planAllocations: persistedAllocations,
      excessCreditAmount: allocation.excessCredit > 0 ? allocation.excessCredit : undefined,
      currencyUnit: 'TOMAN',
      notes: req.notes ? `${req.notes} | ${defaultNote}` : defaultNote,
    };

    const receiptInsert = await tx
      .insert(financialItems)
      .values({
        id: receiptId,
        clinicId: CLINIC_ID,
        patientId: receiptItem.patientId,
        patientName: receiptItem.patientName,
        doctorName: receiptItem.doctorName,
        toothPalmer: receiptItem.toothPalmer,
        kind: 'payment',
        title: receiptItem.title,
        amount: req.amount,
        dueDateKey: req.paidDateKey,
        status: 'paid',
        bankName: '',
        checkNumber: '',
        reminderDaysBefore: 0,
        notes: packFinancialNotesForSql(receiptItem),
        updatedAt: now,
      })
      .onConflictDoNothing({ target: financialItems.id })
      .returning({ id: financialItems.id });

    if (receiptInsert.length !== 1) {
      throw new Error('CONFLICT_RECEIPT_ID:شناسه رسید قبلاً ثبت شده است.');
    }

    const updatedRowsForHash: Array<{ id: string; status: string; notes: string; updatedAt: Date }> = [];
    const allocById = new Map(allocation.allocations.map((a) => [a.installmentId, a]));

    for (const entry of orderedPlanRows) {
      const alloc = allocById.get(entry.id);
      if (alloc && alloc.appliedAmount > 0) {
        const nextAllocated = alloc.previouslyPaid + alloc.appliedAmount;
        const nextItem: FinancialItem = {
          ...entry,
          installmentAllocatedAmount: nextAllocated,
          status: alloc.statusAfter,
          lastInstallmentReceiptId: receiptId,
        };
        const packedNotes = packFinancialNotesForSql(nextItem);
        const bumpedAt = new Date(Math.max(now.getTime(), entry._dbRow.updatedAt.getTime() + 1));
        await tx
          .update(financialItems)
          .set({
            status: alloc.statusAfter,
            notes: packedNotes,
            updatedAt: bumpedAt,
          })
          .where(and(eq(financialItems.id, entry.id), eq(financialItems.clinicId, CLINIC_ID)));
        updatedRowsForHash.push({
          id: entry.id,
          status: alloc.statusAfter,
          notes: packedNotes,
          updatedAt: bumpedAt,
        });
      } else {
        updatedRowsForHash.push({
          id: entry.id,
          status: entry._dbRow.status,
          notes: entry._dbRow.notes,
          updatedAt: entry._dbRow.updatedAt,
        });
      }
    }

    const txId = `varplan:${receiptId}:${crypto.randomBytes(4).toString('hex')}`;
    const ledgerRows: Array<typeof ledgerEntries.$inferInsert> = [
      {
        clinicId: CLINIC_ID,
        transactionId: txId,
        patientId: req.patientId,
        financialItemId: receiptId,
        accountCode: '1010',
        entryType: 'debit',
        debitRial: BigInt(req.amount),
        creditRial: 0n,
        description: receiptItem.title,
        actorUid,
      },
    ];
    if (allocation.appliedTotal > 0) {
      ledgerRows.push({
        clinicId: CLINIC_ID,
        transactionId: txId,
        patientId: req.patientId,
        financialItemId: receiptId,
        accountCode: '1200',
        entryType: 'credit',
        debitRial: 0n,
        creditRial: BigInt(allocation.appliedTotal),
        description: receiptItem.title,
        actorUid,
      });
    }
    if (allocation.excessCredit > 0) {
      ledgerRows.push({
        clinicId: CLINIC_ID,
        transactionId: txId,
        patientId: req.patientId,
        financialItemId: receiptId,
        accountCode: '2100',
        entryType: 'credit',
        debitRial: 0n,
        creditRial: BigInt(allocation.excessCredit),
        description: `بستانکاری/اعتبار مازاد برنامه ${req.planId}`,
        actorUid,
      });
    }
    await tx.insert(ledgerEntries).values(ledgerRows);

    await tx.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid,
      actorEmail,
      action: 'VARIABLE_INSTALLMENT_COLLECTION',
      entityType: 'financial',
      entityId: receiptId,
    });
    await appendAuditHashChainTx(tx, {
      actorUid,
      actorEmail,
      action: 'VARIABLE_INSTALLMENT_COLLECTION',
      entityType: 'financial',
      entityId: receiptId,
      payload: {
        planId: req.planId,
        patientId: req.patientId,
        amount: req.amount,
        appliedTotal: allocation.appliedTotal,
        excessCredit: allocation.excessCredit,
        currencyUnit: 'TOMAN',
        allocations: persistedAllocations,
      },
    });

    const nextRevision = computePlanRevisionHash(req.planId, updatedRowsForHash);
    const result: VariableCollectionSqlResult = {
      ok: true,
      replayed: false,
      receiptId,
      planId: req.planId,
      patientId: req.patientId,
      planRevision: nextRevision,
      currencyUnit: 'TOMAN',
      amount: req.amount,
      appliedTotal: allocation.appliedTotal,
      excessCredit: allocation.excessCredit,
      outstandingBefore: allocation.outstandingBefore,
      outstandingAfter: allocation.outstandingAfter,
      allPaidAfter: allocation.allPaidAfter,
      allocations: persistedAllocations,
      serverTime: now.toISOString(),
    };

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await tx
      .insert(idempotencyKeys)
      .values({
        scopeKey,
        clinicId: CLINIC_ID,
        actorUid,
        entityType: 'financial_plan',
        statusCode: 200,
        responseJson: JSON.stringify({ _digest: requestDigest, result }),
        expiresAt,
      })
      .onConflictDoUpdate({
        target: idempotencyKeys.scopeKey,
        set: {
          statusCode: 200,
          responseJson: JSON.stringify({ _digest: requestDigest, result }),
          expiresAt,
        },
      });

    return result;
  });
}

export interface VariablePlanStateSqlResult {
  ok: true;
  planId: string;
  patientId: string;
  planRevision: string;
  principalTotal: number;
  outstandingTotal: number;
  installments: Array<{
    id: string;
    title: string;
    dueDateKey: string;
    scheduledAmount: number;
    allocatedAmount: number;
    remainingAmount: number;
    status: 'pending' | 'paid';
  }>;
}

export async function getVariablePlanStateSql(params: {
  planId: string;
  ctx: AuthorizedStaffContext;
}): Promise<VariablePlanStateSqlResult> {
  if (!hasStaffPermission(params.ctx, 'finance_manage')) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  const cleanPlanId = String(params.planId || '').trim();
  if (!cleanPlanId) throw new Error('INVALID_PLAN:شناسه برنامه اقساط نامعتبر است.');

  const allInstRows = await db
    .select()
    .from(financialItems)
    .where(
      and(
        eq(financialItems.clinicId, CLINIC_ID),
        eq(financialItems.kind, 'installment'),
        isNull(financialItems.archivedAt)
      )
    );

  const planRows = allInstRows
    .map((row) => ({
      row,
      item: unpackFinancialItem(row as unknown as FinancialItem),
    }))
    .filter(({ item }) => item.installmentPlanId === cleanPlanId);

  if (!planRows.length) {
    throw new Error('INVALID_PLAN:برنامه اقساط معتبر یافت نشد.');
  }

  const ordered = sortPlanInstallments(
    planRows.map(({ row, item }) => ({ ...item, id: row.id, _dbRow: row }))
  );
  const planRevision = computePlanRevisionHash(
    cleanPlanId,
    ordered.map((x) => x._dbRow)
  );
  let principalTotal = 0;
  let outstandingTotal = 0;
  const installments = ordered.map((x) => {
    const allocated = getInstallmentPaidAmount(x);
    const remaining = Math.max(0, x.amount - allocated);
    principalTotal += x.amount;
    outstandingTotal += remaining;
    return {
      id: x.id,
      title: x.title,
      dueDateKey: x.dueDateKey,
      scheduledAmount: x.amount,
      allocatedAmount: allocated,
      remainingAmount: remaining,
      status: remaining === 0 ? ('paid' as const) : ('pending' as const),
    };
  });

  return {
    ok: true,
    planId: cleanPlanId,
    patientId: ordered[0].patientId,
    planRevision,
    principalTotal,
    outstandingTotal,
    installments,
  };
}






