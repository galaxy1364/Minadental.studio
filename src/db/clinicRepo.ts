import { assertGuaranteeChangeAllowed } from '../lib/guaranteeReleaseHold.mjs';
import crypto from 'crypto';
import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appointments,
  auditLogs,
  clinicBackups,
  clinicMessages,
  clinicReminders,
  clinics,
  financialItems,
  implantCases,
  inventoryItems,
  labOrders,
  patientAttachments,
  patientConsents,
  patientIntakes,
  patients,
  staffMembers,
  revokedStaffSessions,
  treatments,
  users,
} from './schema.ts';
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
import { isValidForeignId, isValidIranianNationalId, toAsciiDigits } from '../utils/iranValidation.ts';
import { isValidJalaliKey } from '../utils/jalali.ts';
import { packPatientNotesForSql, unpackPatientItem } from '../utils/patientMeta.ts';
import { packTreatmentNotesForSql, unpackTreatmentItem } from '../utils/treatmentMeta.ts';
import { resolveTreatmentPricePolicy } from '../lib/treatmentPricePolicy.mjs';
import { mergeTreatmentEdit } from '../lib/treatmentAccessPolicy.mjs';
import { staffCredentialVersion, activeStaffCredentialMatches } from '../lib/staffCredentialPolicy.mjs';
import { parseStoredClinicPrefs, restoreClinicPrefs } from '../lib/clinicPrefsPolicy.mjs';
import type { StaffSessionClaims } from '../lib/staffSession.ts';
import { sessionNotRevoked } from '../lib/staffRevocationPolicy.mjs';

export const CLINIC_ID = 'minadental_main';
export const OWNER_EMAIL = 'mehdi.amiri19851364@gmail.com';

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

function unpackPatientSqlRow(p: typeof patients.$inferSelect): Patient {
  return unpackPatientItem({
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
  });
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

  return db.transaction(async (tx) => {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
  const rows = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  const cur = rows[0];
  const prefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);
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

  return { ok: true, passwordUpdatedAtIso: nowIso };
  });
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
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
      const existing = await tx.select({id:clinics.id}).from(clinics).where(eq(clinics.clinicId,CLINIC_ID)).limit(1);
      if(existing.length) return { seeded: false };
      const cleanPrefs = restoreClinicPrefs({}, stripTransientFieldsFromReminderPrefs(payload.reminderPrefs));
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
      return { seeded: true };
    });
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
              .where(eq(clinicReminders.clinicId, CLINIC_ID));
            return rows[0]?.count ?? 0;
          }),
      db
        .select()
        .from(appointments)
        .where(
          validSince
            ? and(eq(appointments.clinicId, CLINIC_ID), gt(appointments.updatedAt, validSince))
            : eq(appointments.clinicId, CLINIC_ID)
        )
        .orderBy(desc(appointments.updatedAt))
        .limit(validSince ? 1000 : 3000),
      db
        .select()
        .from(treatments)
        .where(
          validSince
            ? and(eq(treatments.clinicId, CLINIC_ID), gt(treatments.updatedAt, validSince))
            : eq(treatments.clinicId, CLINIC_ID)
        )
        .orderBy(desc(treatments.updatedAt))
        .limit(validSince ? 1000 : 5000),
      db
        .select()
        .from(labOrders)
        .where(
          validSince
            ? and(eq(labOrders.clinicId, CLINIC_ID), gt(labOrders.updatedAt, validSince))
            : eq(labOrders.clinicId, CLINIC_ID)
        )
        .orderBy(desc(labOrders.updatedAt))
        .limit(validSince ? 1000 : 3000),
      db
        .select()
        .from(implantCases)
        .where(
          validSince
            ? and(eq(implantCases.clinicId, CLINIC_ID), gt(implantCases.updatedAt, validSince))
            : eq(implantCases.clinicId, CLINIC_ID)
        )
        .orderBy(desc(implantCases.updatedAt))
        .limit(validSince ? 1000 : 3000),
      db
        .select()
        .from(financialItems)
        .where(
          validSince
            ? and(eq(financialItems.clinicId, CLINIC_ID), gt(financialItems.updatedAt, validSince))
            : eq(financialItems.clinicId, CLINIC_ID)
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
            ? and(eq(inventoryItems.clinicId, CLINIC_ID), gt(inventoryItems.updatedAt, validSince))
            : eq(inventoryItems.clinicId, CLINIC_ID)
        )
        .orderBy(desc(inventoryItems.updatedAt))
        .limit(validSince ? 500 : 1500),
      db
        .select()
        .from(clinicMessages)
        .where(
          validSince
            ? and(eq(clinicMessages.clinicId, CLINIC_ID), gt(clinicMessages.updatedAt, validSince))
            : eq(clinicMessages.clinicId, CLINIC_ID)
        )
        .orderBy(desc(clinicMessages.updatedAt))
        .limit(validSince ? 500 : 1000),
      db
        .select()
        .from(clinicReminders)
        .where(
          validSince
            ? and(eq(clinicReminders.clinicId, CLINIC_ID), gt(clinicReminders.updatedAt, validSince))
            : eq(clinicReminders.clinicId, CLINIC_ID)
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
                inArray(auditLogs.action, ['DELETE', 'ARCHIVE_PATIENT']),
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
          await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
          const [currentClinic] = await tx.select().from(clinics).where(eq(clinics.clinicId,CLINIC_ID)).limit(1);
          if (!currentClinic || currentClinic.reminderPrefsJson !== c?.reminderPrefsJson) return;
          for (const cr of migratedCustomReminders) {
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
          const cleanedPrefs = stripTransientFieldsFromReminderPrefs(parseStoredClinicPrefs(currentClinic.reminderPrefsJson));
          await tx
            .update(clinics)
            .set({ reminderPrefsJson: JSON.stringify(cleanedPrefs) })
            .where(eq(clinics.clinicId, CLINIC_ID));
          });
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
      services: c ? JSON.parse(c.servicesJson) : [],
      labs: c ? JSON.parse(c.labsJson) : [],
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
      appointments: aptRows,
      treatments: trtRows.map((r) => unpackTreatmentItem(r as unknown as Treatment)),
      labOrders: labRows.map((r) => unpackLabOrderItem(r as unknown as LabOrder)),
      implants: impRows.map((r) => unpackImplantCaseItem(r as unknown as ImplantCase)),
      financials: Array.from(finMergedMap.values()).map((r) =>
        unpackFinancialItem(r as unknown as FinancialItem)
      ),
      inventory: invRows.map((r) => unpackInventoryItem(r as unknown as InventoryItem)),
      messages: msgRows,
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
export async function listRecoveryIdentityMatchesSql(batch: Array<{id:string;fileNumber:string;nationalId:string}>) {
  const ids = [...new Set(batch.map(row=>row.id))];
  const files = [...new Set(batch.map(row=>row.fileNumber))];
  const national = [...new Set(batch.map(row=>row.nationalId).filter(Boolean))];
  // Include archived records; bounded exact lookup, not a paginated search result.
  const rows=await db.select({id:patients.id,fileNumber:patients.fileNumber,nationalId:patients.nationalId,archivedAt:patients.archivedAt})
    .from(patients).where(and(eq(patients.clinicId,CLINIC_ID),or(inArray(patients.id,ids),inArray(patients.fileNumber,files),...(national.length?[inArray(patients.nationalId,national)]:[]))))
    .limit(2001);
  if(rows.length>2000)throw new Error('RECOVERY_MATCH_LIMIT');
  return rows;
}

export async function listPatientsPageSql(opts: {
  limit?: number;
  cursorUpdatedAt?: string;
  cursorId?: string;
}): Promise<{
  patients: Patient[];
  nextCursor: { updatedAtIso: string; id: string } | null;
  hasMore: boolean;
}> {
  const pageLimit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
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

  const [aptRows, trtRows, finRows, labRows, impRows, msgRows, attCountRows, conCountRows] = await Promise.all([
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.patientId, cleanId)))
      .orderBy(desc(appointments.dateKey), desc(appointments.updatedAt))
      .limit(200),
    db
      .select()
      .from(treatments)
      .where(and(eq(treatments.clinicId, CLINIC_ID), eq(treatments.patientId, cleanId)))
      .orderBy(desc(treatments.dateKey), desc(treatments.updatedAt))
      .limit(300),
    db
      .select()
      .from(financialItems)
      .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.patientId, cleanId)))
      .orderBy(desc(financialItems.dueDateKey), desc(financialItems.updatedAt))
      .limit(300),
    db
      .select()
      .from(labOrders)
      .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.patientId, cleanId)))
      .orderBy(desc(labOrders.dueDateKey), desc(labOrders.updatedAt))
      .limit(150),
    db
      .select()
      .from(implantCases)
      .where(and(eq(implantCases.clinicId, CLINIC_ID), eq(implantCases.patientId, cleanId)))
      .orderBy(desc(implantCases.updatedAt))
      .limit(100),
    patRow.phone
      ? db
          .select()
          .from(clinicMessages)
          .where(and(eq(clinicMessages.clinicId, CLINIC_ID), eq(clinicMessages.targetPhone, patRow.phone)))
          .orderBy(desc(clinicMessages.updatedAt))
          .limit(100)
      : Promise.resolve([]),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(patientAttachments)
      .where(and(eq(patientAttachments.clinicId, CLINIC_ID), eq(patientAttachments.patientId, cleanId))),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(patientConsents)
      .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.patientId, cleanId))),
  ]);

  return {
    patient: unpackPatientSqlRow(patRow),
    appointments: aptRows,
    treatments: trtRows.map((r) => unpackTreatmentItem(r as unknown as Treatment)),
    financials: finRows.map((r) => unpackFinancialItem(r as unknown as FinancialItem)),
    labOrders: labRows.map((r) => unpackLabOrderItem(r as unknown as LabOrder)),
    implants: impRows.map((r) => unpackImplantCaseItem(r as unknown as ImplantCase)),
    messages: msgRows,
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
  const [trtRows, impRows, finRows, aptRows] = await Promise.all([
    db
      .select()
      .from(treatments)
      .where(and(eq(treatments.clinicId, CLINIC_ID), inArray(treatments.patientId, ids)))
      .limit(300),
    db
      .select()
      .from(implantCases)
      .where(and(eq(implantCases.clinicId, CLINIC_ID), inArray(implantCases.patientId, ids)))
      .limit(150),
    db
      .select()
      .from(financialItems)
      .where(and(eq(financialItems.clinicId, CLINIC_ID), inArray(financialItems.patientId, ids)))
      .limit(400),
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), inArray(appointments.patientId, ids)))
      .orderBy(desc(appointments.dateKey), desc(appointments.time))
      .limit(30),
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
    if (a.status === 'cancelled' || a.status === 'completed' || a.status === 'no_show') continue;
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

export async function searchPatientsSql(term: string): Promise<Patient[]> {
  const q = toAsciiDigits(term.trim()).slice(0, 80);
  if (!q) return [];
  const pattern = `%${q}%`;
  try {
    // Queries exclusively GIN trigram-indexed columns (full_name, phone, secondary_phone, file_number, national_id)
    // so search remains sub-10ms even across 5,000,000+ patients.
    const rows = await db
      .select()
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, CLINIC_ID),
          isNull(patients.archivedAt),
          or(
            ilike(patients.fullName, pattern),
            ilike(patients.phone, pattern),
            ilike(patients.secondaryPhone, pattern),
            ilike(patients.fileNumber, pattern),
            ilike(patients.nationalId, pattern)
          )
        )
      )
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
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  const { entityType, record, actorUid, actorEmail, ctx } = params;
  const id = String(record.id || '');
  if (!id) throw new Error('BAD_REQUEST_MISSING_ID');

  const secCfg = await getClinicSecurityConfigSql();

  try {
    await db.transaction(async (tx) => {
      // Admin-only modification guard for existing records
      if (secCfg.strictAdminOnlyEdit && !isClinicAdmin(ctx)) {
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
        const existingCheck = await tx
          .select({ id: tbl.id })
          .from(tbl)
          .where(and(eq(tbl.id, id), eq(tbl.clinicId, CLINIC_ID)))
          .limit(1);
        if (existingCheck.length > 0) {
          throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
        }
      }

      if (entityType === 'patient') {
        if (!hasStaffPermission(ctx, 'patients_write')) throw new Error('FORBIDDEN_PERMISSION');
        const p = record as unknown as Patient;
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
            updatedAt: new Date(),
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
              updatedAt: new Date(),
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
        const durationVal = Math.max(15, Math.min(240, Number(a.durationMin || 45)));
        const unitVal = String(a.unitName || 'یونیت ۱ (جراحی و ایمپلنت)').trim();
        const doctorVal = String(a.doctorName || '').trim();

        // Atomic server-side conflict enforcement with PostgreSQL transaction advisory lock
        // (serializes concurrent multi-secretary / multi-device bookings on the same dateKey)
        if (statusVal !== 'cancelled' && statusVal !== 'waitlist' && statusVal !== 'no_show') {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:apt:${CLINIC_ID}:${dateKey}`}))`
          );
          const sameDayRows = await tx
            .select()
            .from(appointments)
            .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, dateKey)));
          const toMin = (t: string) => {
            const [hh, mm] = t.split(':').map((x) => Number(x) || 0);
            return hh * 60 + mm;
          };
          const newStart = toMin(timeStr);
          const newEnd = newStart + durationVal;
          for (const existing of sameDayRows) {
            if (existing.id === String(a.id)) continue;
            if (
              existing.status === 'cancelled' ||
              existing.status === 'waitlist' ||
              existing.status === 'no_show'
            ) {
              continue;
            }
            const exStart = toMin(existing.time);
            const exEnd = exStart + (existing.durationMin || 45);
            const overlaps = newStart < exEnd && newEnd > exStart;
            if (!overlaps) continue;
            if (doctorVal && existing.doctorName === doctorVal) {
              throw new Error(
                `CONFLICT_DOCTOR_OVERLAP:${existing.doctorName}:${existing.time}:${existing.patientName}`
              );
            }
            if (unitVal && existing.unitName === unitVal) {
              throw new Error(
                `CONFLICT_UNIT_OVERLAP:${existing.unitName}:${existing.time}:${existing.doctorName}`
              );
            }
          }
        }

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
              reason: aptPayload.reason,
              toothPalmer: aptPayload.toothPalmer,
              sessionStep: aptPayload.sessionStep,
              estimatedCost: aptPayload.estimatedCost,
              status: aptPayload.status,
              reminderDaysBefore: aptPayload.reminderDaysBefore,
              notes: aptPayload.notes,
              updatedAt: aptPayload.updatedAt,
            },
          });
      } else if (entityType === 'treatment') {
        if (!hasStaffPermission(ctx, 'treatments_write') && !hasStaffPermission(ctx, 'finance_manage')) {
          throw new Error('FORBIDDEN_PERMISSION');
        }
        // Serialize competing writes for the same treatment, including first creation.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:trt:${CLINIC_ID}:${id}`}))`);
        const existingRows = await tx.select().from(treatments).where(and(eq(treatments.id, id), eq(treatments.clinicId, CLINIC_ID))).limit(1);
        const existing = existingRows[0];
        const existingTreatment = existing ? unpackTreatmentItem(existing as unknown as Treatment) : undefined;
        const t = mergeTreatmentEdit(record, existingTreatment, ctx) as Treatment;
        if (!existing && (!t.patientId || !t.doctorId || !t.title)) throw new Error('INVALID_TREATMENT_RECORD');
        const canEditPrices = hasStaffPermission(ctx, 'edit_locked_prices');
        const pricePolicy = resolveTreatmentPricePolicy(t, existing, canEditPrices);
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
          ...pricePolicy,
          paidAmount: Number(t.paidAmount || 0),
          labCost: Number(t.labCost || 0),
          dateKey: String(t.dateKey || ''),
          status: String(t.status || 'completed'),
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
              updatedAt: trtPayload.updatedAt,
            },
          });
      } else if (entityType === 'labOrder') {
        if (!hasStaffPermission(ctx, 'lab_manage')) throw new Error('FORBIDDEN_PERMISSION');
        const l = record as unknown as LabOrder;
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
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:financial:${id}`}))`);
        const [prior] = await tx.select().from(financialItems).where(eq(financialItems.id,id)).limit(1);
        if(prior && prior.clinicId!==CLINIC_ID)throw Error('FORBIDDEN_PERMISSION');
        assertGuaranteeChangeAllowed(prior?unpackFinancialItem(prior as unknown as FinancialItem):null,f);
        if(f.kind==='guarantee_check'){
          const [linked]=await tx.select({id:patients.id}).from(patients).where(and(eq(patients.id,f.patientId),eq(patients.clinicId,CLINIC_ID),isNull(patients.archivedAt))).limit(1);
          if(!linked)throw Error('INVALID_GUARANTEE_PATIENT');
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
          updatedAt: new Date(),
        };
        await tx
          .insert(financialItems)
          .values(finPayload)
          .onConflictDoUpdate({
            target: financialItems.id,
            set: {
              patientName: finPayload.patientName,
              doctorName: finPayload.doctorName,
              toothPalmer: finPayload.toothPalmer,
              kind: finPayload.kind,
              title: finPayload.title,
              amount: finPayload.amount,
              dueDateKey: finPayload.dueDateKey,
              status: finPayload.status,
              bankName: finPayload.bankName,
              checkNumber: finPayload.checkNumber,
              reminderDaysBefore: finPayload.reminderDaysBefore,
              notes: finPayload.notes,
              updatedAt: finPayload.updatedAt,
            },
          });
      } else if (entityType === 'inventory') {
        if (!hasStaffPermission(ctx, 'inventory_manage') && !ctx.isOwner) {
          throw new Error('FORBIDDEN_PERMISSION');
        }
        const inv = record as unknown as InventoryItem;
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

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action: 'UPSERT',
        entityType,
        entityId: id,
      });
    });

    return await getClinicRevision();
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
    console.error('Database upsertEntity failed:', error);
    throw new Error('خطا در ذخیره اطلاعات در پایگاه داده ابری', { cause: error });
  }
}

export async function deleteEntitySql(params: {
  entityType: ClinicEntityType;
  id: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  const { entityType, id, actorUid, actorEmail, ctx } = params;
  if (!isClinicAdmin(ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_DELETE');
  }
  if (!id || typeof id !== 'string') {
    throw new Error('BAD_REQUEST_MISSING_ID');
  }

  try {
    await db.transaction(async (tx) => {
      if (entityType === 'patient') {
        // Patient records are NEVER permanently purged — archive with timestamp so zero patient data is ever lost
        await tx
          .update(patients)
          .set({ archivedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(patients.id, id), eq(patients.clinicId, CLINIC_ID)));
      } else if (entityType === 'appointment') {
        await tx.delete(appointments).where(and(eq(appointments.id, id), eq(appointments.clinicId, CLINIC_ID)));
      } else if (entityType === 'treatment') {
        await tx.delete(treatments).where(and(eq(treatments.id, id), eq(treatments.clinicId, CLINIC_ID)));
      } else if (entityType === 'labOrder') {
        await tx.delete(labOrders).where(and(eq(labOrders.id, id), eq(labOrders.clinicId, CLINIC_ID)));
      } else if (entityType === 'implant') {
        await tx.delete(implantCases).where(and(eq(implantCases.id, id), eq(implantCases.clinicId, CLINIC_ID)));
      } else if (entityType === 'financial') {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:financial:${id}`}))`);
        const [prior]=await tx.select().from(financialItems).where(and(eq(financialItems.id,id),eq(financialItems.clinicId,CLINIC_ID))).limit(1);
        assertGuaranteeChangeAllowed(prior?unpackFinancialItem(prior as unknown as FinancialItem):null,null);
        await tx.delete(financialItems).where(and(eq(financialItems.id, id), eq(financialItems.clinicId, CLINIC_ID)));
      } else if (entityType === 'inventory') {
        await tx.delete(inventoryItems).where(and(eq(inventoryItems.id, id), eq(inventoryItems.clinicId, CLINIC_ID)));
      } else if (entityType === 'message') {
        await tx.delete(clinicMessages).where(and(eq(clinicMessages.id, id), eq(clinicMessages.clinicId, CLINIC_ID)));
      } else if (entityType === 'reminder') {
        await tx.delete(clinicReminders).where(and(eq(clinicReminders.id, id), eq(clinicReminders.clinicId, CLINIC_ID)));
      } else if (entityType === 'staff') {
        await tx.delete(staffMembers).where(and(eq(staffMembers.id, id), eq(staffMembers.clinicId, CLINIC_ID)));
      }

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action: entityType === 'patient' ? 'ARCHIVE_PATIENT' : 'DELETE',
        entityType,
        entityId: id,
      });
    });
    return await getClinicRevision();
  } catch (error) {
    if(error instanceof Error && error.message==='CONFLICT_GUARANTEE_REVIEW_REQUIRED')throw error;
    console.error('Database deleteEntity failed:', error);
    throw new Error('خطا در بروزرسانی رکورد در پایگاه داده', { cause: error });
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
  const limit = Math.min(Math.max(Number(opts?.limit ?? 200), 10), 400);
  const entityFilter = (opts?.entityType || '').trim();
  const searchTerm = (opts?.search || '').trim().toLowerCase();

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
        x.actorName.toLowerCase().includes(searchTerm) ||
        x.actorEmail.toLowerCase().includes(searchTerm) ||
        x.action.toLowerCase().includes(searchTerm) ||
        x.entityType.toLowerCase().includes(searchTerm) ||
        x.entityId.toLowerCase().includes(searchTerm)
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

  return db.transaction(async (tx) => {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
  const targetStaff = await tx
    .select()
    .from(staffMembers)
    .where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.id, cleanId)))
    .limit(1);
  if (!targetStaff[0]) {
    throw new Error('NOT_FOUND_STAFF');
  }

  const rows = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
  const cur = rows[0];
  const prefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);
  const existingCreds =
    prefs.staffCredentials && typeof prefs.staffCredentials === 'object'
      ? ({ ...(prefs.staffCredentials as Record<string, StoredStaffCredential>) })
      : {};
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashScryptPassword(cleanPass, saltHex);
  const updatedAtIso = new Date().toISOString();
  existingCreds[cleanId] = { saltHex, hashHex, updatedAtIso };

  const nextPrefs = { ...prefs, staffCredentials: existingCreds };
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

  return { ok: true, staffId: cleanId, updatedAtIso };
  });
}

export async function verifyStaffCredentialsSql(params: {
  identifier: string;
  password: string;
}): Promise<(StaffMember & { credentialVersion: string }) | null> {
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
  const credentialVersion = staffCredentialVersion(cred);
  if (!credentialVersion) return null;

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
    credentialVersion,
  };
}

// Validate every password-token request against the current database credential and active staff row.
export async function isStaffSessionCurrentSql(claims: StaffSessionClaims): Promise<boolean> {
  const rows = await db.select({ staff: staffMembers, reminderPrefsJson: clinics.reminderPrefsJson, revokedId: revokedStaffSessions.sessionId })
    .from(staffMembers).innerJoin(clinics, eq(staffMembers.clinicId, clinics.clinicId))
    .leftJoin(revokedStaffSessions, eq(revokedStaffSessions.sessionId, claims.sessionId))
    .where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.id, claims.staffId))).limit(1);
  if (!rows[0]) return false;
  let prefs: Record<string, unknown>;
  try { prefs = JSON.parse(rows[0].reminderPrefsJson || '{}'); } catch { return false; }
  const creds = prefs?.staffCredentials;
  const cred = creds && typeof creds === 'object' && Object.hasOwn(creds, claims.staffId) ? (creds as Record<string, StoredStaffCredential>)[claims.staffId] : null;
  return sessionNotRevoked(claims, rows[0].revokedId, Math.floor(Date.now()/1000)) && activeStaffCredentialMatches(rows[0].staff, cred, claims);
}

export async function revokeStaffSessionSql(claims: StaffSessionClaims): Promise<void> {
  await db.insert(revokedStaffSessions).values({sessionId:claims.sessionId,staffId:claims.staffId,expiresAt:new Date(claims.exp*1000)}).onConflictDoNothing();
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
  if (!hasStaffPermission(params.ctx, 'settings_manage') && !hasStaffPermission(params.ctx, 'lab_manage')) {
    throw new Error('FORBIDDEN_PERMISSION');
  }
  try {
    await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
    const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
    const cur = existing[0];
    const curPrefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);
    const storedSec = curPrefs.securityLock as StoredSecurityLock | undefined;
    if ((storedSec?.strictAdminOnlyEdit ?? true) && !isClinicAdmin(params.ctx)) throw new Error('FORBIDDEN_ADMIN_ONLY_EDIT');
    let mergedReminderPrefsJson = cur?.reminderPrefsJson ?? '{}';
    if (params.reminderPrefs) {
      const curSec = (curPrefs.securityLock && typeof curPrefs.securityLock === 'object'
        ? curPrefs.securityLock
        : {}) as StoredSecurityLock;
      const incomingSec = (params.reminderPrefs.securityLock &&
      typeof params.reminderPrefs.securityLock === 'object'
        ? params.reminderPrefs.securityLock
        : {}) as StoredSecurityLock;

      // Never allow client catalog update to erase or overwrite scrypt hashes/salts
      const nextPrefs: Record<string, unknown> = {
        ...curPrefs,
        ...params.reminderPrefs,
        staffCredentials: curPrefs.staffCredentials,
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
    await db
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

    await db.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'BACKUP',
      entityType: 'backup',
      entityId: params.backup.id,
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
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
      const [currentClinic] = await tx.select().from(clinics).where(eq(clinics.clinicId,CLINIC_ID)).limit(1);
      const currentPrefs = parseStoredClinicPrefs(currentClinic?.reminderPrefsJson);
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
      });

      const restoredCleanPrefs = restoreClinicPrefs(currentPrefs, stripTransientFieldsFromReminderPrefs(payload.reminderPrefs));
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

      const restoredReminders = [
        ...(payload.customReminders || []),
        ...(payload.reminderPrefs?.customReminders || []),
      ];
      for (const cr of restoredReminders) {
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

      await tx.insert(auditLogs).values({
        clinicId: CLINIC_ID,
        actorUid,
        actorEmail,
        action: 'RESTORE_SNAPSHOT',
        entityType: 'backup',
        entityId: preRestoreBackup.id,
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
    .where(and(eq(patientAttachments.clinicId, CLINIC_ID), eq(patientAttachments.patientId, patientId)))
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
  await db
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

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'UPSERT',
    entityType: 'patientAttachment',
    entityId: `${a.patientId}:${a.id}`,
  });

  return await getClinicRevision();
}

export async function deletePatientAttachmentSql(params: {
  id: string;
  actorUid: string;
  actorEmail: string;
  ctx: AuthorizedStaffContext;
}) {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_DELETE');
  }
  await ensureExtendedPatientTables();
  await db
    .delete(patientAttachments)
    .where(and(eq(patientAttachments.clinicId, CLINIC_ID), eq(patientAttachments.id, params.id)));
  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'DELETE',
    entityType: 'patientAttachment',
    entityId: params.id,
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
  const year = (dateKey || '1405').slice(0, 4).replace(/\D/g, '') || '1405';
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MD-${year}-${suffix}`;
}

function isValidLegalSignerId(raw: string): boolean {
  const clean = toAsciiDigits(raw || '').trim();
  if (!clean) return false;
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 10 && isValidIranianNationalId(digits)) return true;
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
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.patientId, patientId)))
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
    updatedAt: new Date(),
  };

  if (sub) {
    baseRow.documentSha256 = computeConsentDocumentSha256(baseRow);
  }

  await db.insert(patientConsents).values(baseRow);

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: sub ? 'SIGN_CONSENT_IN_PERSON' : 'CREATE_CONSENT_LINK',
    entityType: 'patientConsent',
    entityId: `${inp.patientId}:${id}`,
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
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.token, cleanToken)))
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
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.token, cleanToken)))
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

  await db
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
    .where(and(eq(patientConsents.id, r.id), eq(patientConsents.status, 'pending')));

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'patient_public_link',
    actorEmail: `patient:${r.fileNumber || r.patientId}`,
    action: 'SIGN_CONSENT_REMOTE',
    entityType: 'patientConsent',
    entityId: `${r.patientId}:${r.id}`,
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
}) {
  if (!isClinicAdmin(params.ctx)) {
    throw new Error('FORBIDDEN_ADMIN_ONLY_DELETE');
  }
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

  await db
    .delete(patientConsents)
    .where(and(eq(patientConsents.clinicId, CLINIC_ID), eq(patientConsents.id, params.id)));
  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'DELETE',
    entityType: 'patientConsent',
    entityId: params.id,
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

  await db.insert(patientIntakes).values({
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

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'CREATE_PATIENT_INTAKE_LINK',
    entityType: 'patientIntake',
    entityId: `${resolvedPatientId || 'new'}:${id}`,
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
  const pageLimit = Math.min(Math.max(Number(opts?.limit ?? 100), 1), 500);
  const doneFlag = opts?.done ?? false;
  const category = (opts?.category || '').trim();
  const staffId = (opts?.staffId || '').trim();
  const cDue = (opts?.cursorDueDateKey || '').trim();
  const cId = (opts?.cursorId || '').trim();

  const filters = [eq(clinicReminders.clinicId, CLINIC_ID), eq(clinicReminders.done, doneFlag)];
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
  const q = toAsciiDigits(term.trim()).slice(0, 80);
  if (!q) return [];
  const pattern = `%${q}%`;
  const safeLimit = Math.min(Math.max(Number(limit || 50), 1), 200);
  const rows = await db
    .select()
    .from(clinicReminders)
    .where(
      and(
        eq(clinicReminders.clinicId, CLINIC_ID),
        or(ilike(clinicReminders.title, pattern), ilike(clinicReminders.patientName, pattern))
      )
    )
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
    .where(eq(clinicReminders.clinicId, CLINIC_ID))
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
        eq(clinicReminders.done, false),
        lte(clinicReminders.dueDateKey, maxDueDateKey)
      )
    )
    .orderBy(asc(clinicReminders.dueDateKey), asc(clinicReminders.id))
    .limit(Math.min(Math.max(limit, 1), 1000));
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
        todayActive: sql<number>`count(*) filter (where ${appointments.dateKey} = ${todayJalaliKey} and ${appointments.status} not in ('cancelled','completed','no_show'))::int`,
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
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
      const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
      const cur = existing[0];
      const curPrefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);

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
 * Lightweight live clinic context + patient/appointment lookup for Gemini 4 Hydro Agent.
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
    .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, dateKey)))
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
        ? and(eq(financialItems.clinicId, CLINIC_ID), or(...checks))
        : eq(financialItems.clinicId, CLINIC_ID)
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
  const pageLimit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const whereClause = validCursor
    ? and(
        eq(treatments.clinicId, CLINIC_ID),
        sql`(${treatments.updatedAt}, ${treatments.id}) < (${validCursor.tsText}::timestamp, ${validCursor.id})`
      )
    : eq(treatments.clinicId, CLINIC_ID);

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
  const q = toAsciiDigits(term.trim()).slice(0, 80);
  if (!q) return [];
  const pattern = `%${q}%`;
  const safeLimit = Math.min(Math.max(Number(limit || 80), 1), 200);
  const rows = await db
    .select()
    .from(treatments)
    .where(
      and(
        eq(treatments.clinicId, CLINIC_ID),
        or(
          ilike(treatments.patientName, pattern),
          ilike(treatments.title, pattern),
          ilike(treatments.doctorName, pattern),
          ilike(treatments.toothPalmer, pattern)
        )
      )
    )
    .orderBy(desc(treatments.updatedAt))
    .limit(safeLimit);
  return rows.map((r) => unpackTreatmentItem(r as unknown as Treatment));
}


/**
 * Diagnostic only. One PostgreSQL statement gives a consistent snapshot of these
 * three tables, independent of browser cache/pagination. No names or IDs returned.
 * A zero anomaly count is NOT authorization for a settlement, return or replacement:
 * embedded metadata references, other writers/stores and concurrent changes are not certified.
 */
export async function getFinancialIntegrityAuditSql(ctx: AuthorizedStaffContext) {
  if (!isClinicAdmin(ctx)) throw Error('FORBIDDEN_PERMISSION');
  type AuditRow = {
    source: string;
    total: number;
    unlinked: number;
    malformed: number;
    orphan: number;
    archived: number;
    wrong_clinic: number;
    invalid_financial_value: number;
  };
  const result = await db.execute<AuditRow>(sql`
    WITH records AS (
      SELECT 'financials'::text AS source, patient_id,
             (kind = 'expense' AND patient_id = '') AS exempt,
             (kind NOT IN ('installment','check','guarantee_check','payment','promissory_note','expense')
              OR status NOT IN ('pending','paid','bounced','returned') OR amount <= 0) AS invalid_value
      FROM financial_items WHERE clinic_id = ${CLINIC_ID}
      UNION ALL
      SELECT 'treatments', patient_id, false, false
      FROM treatments WHERE clinic_id = ${CLINIC_ID}
      UNION ALL
      SELECT 'implants', patient_id, false, false
      FROM implant_cases WHERE clinic_id = ${CLINIC_ID}
    ), classified AS (
      SELECT r.source, r.invalid_value,
        CASE
          WHEN r.exempt THEN 'exempt'
          WHEN r.patient_id IS NULL OR r.patient_id ~ '^[[:space:]]*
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
  const pageLimit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const conds = [eq(financialItems.clinicId, CLINIC_ID)];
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
  const q = toAsciiDigits(term.trim()).slice(0, 80);
  if (!q) return [];
  const pattern = `%${q}%`;
  const safeLimit = Math.min(Math.max(Number(limit || 80), 1), 200);
  const rows = await db
    .select()
    .from(financialItems)
    .where(
      and(
        eq(financialItems.clinicId, CLINIC_ID),
        or(
          ilike(financialItems.patientName, pattern),
          ilike(financialItems.title, pattern),
          ilike(financialItems.checkNumber, pattern),
          ilike(financialItems.doctorName, pattern)
        )
      )
    )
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

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
    const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
    const cur = existing[0];
    const curPrefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);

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

function persianWeekdayFromJalaliKey(dateKey: string): number {
  const norm = toAsciiDigits(dateKey).replace(/\//g, '-');
  const m = norm.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return 0;
  const jy = Number(m[1]);
  const jm = Number(m[2]);
  const jd = Number(m[3]);
  const epbase = jy - (jy >= 0 ? 474 : 473);
  const epyear = 474 + (epbase % 2820);
  const mdays = jm <= 7 ? (jm - 1) * 31 : (jm - 1) * 30 + 6;
  const jdn =
    jd +
    mdays +
    Math.floor((epyear * 682 - 110) / 2816) +
    (epyear - 1) * 365 +
    Math.floor(epbase / 2820) * 1029983 +
    (1948320 - 1);
  return (jdn + 2) % 7;
}

export async function getPublicBookingPortalDataSql() {
  const [clinicRows, staffRows] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db.select().from(staffMembers).where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.active, true))),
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

  return {
    enabled: booking.enabled !== false,
    clinicName: letterhead.clinicTitle || c?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicHeadline: booking.clinicHeadline || 'رزرو آنلاین نوبت کلینیک مینادنتال',
    clinicPhone: letterhead.phone || '',
    clinicAddress: letterhead.address || '',
    slotDurationMin: Math.max(15, Math.min(120, Number(booking.slotDurationMin || 30))),
    advanceDays: Math.max(1, Math.min(45, Number(booking.advanceDays || 14))),
    allowedServices: booking.allowedServices?.length
      ? booking.allowedServices
      : ['معاینه و مشاوره تخصصی', 'جرم‌گیری و بروساژ', 'ترمیم و پرکردن دندان', 'عصب‌کشی (اندو)', 'مشاوره ایمپلنت'],
    doctors: doctors.length > 0 ? doctors : [{ name: 'دکتر مهدی امیری', role: 'admin' }],
  };
}

export async function getPublicAvailableSlotsSql(params: { dateKey: string; doctorName: string }) {
  const cleanDate = toAsciiDigits(params.dateKey || '').replace(/\//g, '-').slice(0, 12);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { slots: [] as string[], closedReason: 'فرمت تاریخ نامعتبر است.' };
  }

  const [clinicRows, existingApts] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, cleanDate))),
  ]);

  let prefs: Record<string, unknown> = {};
  try {
    if (clinicRows[0]?.reminderPrefsJson) {
      prefs = JSON.parse(clinicRows[0].reminderPrefsJson) as Record<string, unknown>;
    }
  } catch {
    prefs = {};
  }

  const booking = (prefs.publicBooking || {}) as Partial<ClinicBookingSettings>;
  if (booking.enabled === false) {
    return { slots: [] as string[], closedReason: 'نوبت‌دهی آنلاین در حال حاضر غیرفعال است.' };
  }

  const shifts = (Array.isArray(prefs.doctorShifts) ? prefs.doctorShifts : []) as DoctorShiftSchedule[];
  const docShift = shifts.find((s) => s.doctorName === params.doctorName);
  const weekday = persianWeekdayFromJalaliKey(cleanDate);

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
  const stepMin = Math.max(15, Math.min(90, Number(booking.slotDurationMin || 30)));
  if (startMin < 0 || endMin <= startMin) return { slots: [] as string[] };

  const blocks = (Array.isArray(prefs.intradayBlocks) ? prefs.intradayBlocks : []) as DoctorIntradayBlock[];
  const dayBlocks = blocks.filter(
    (b) =>
      b.dateKey === cleanDate &&
      (b.doctorName === 'همه' || b.doctorName === params.doctorName)
  );

  const busyApts = existingApts.filter(
    (a) =>
      a.doctorName === params.doctorName &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show'
  );

  const freeSlots: string[] = [];
  for (let cur = startMin; cur + stepMin <= endMin; cur += stepMin) {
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

  if (cleanName.length < 3) throw new Error('BOOKING_INVALID_NAME');
  if (!/^09\d{9}$/.test(cleanPhone)) throw new Error('BOOKING_INVALID_PHONE');
  const tMatch = /^(\d{2}):(\d{2})$/.exec(cleanTime);
  const tHh = tMatch ? Number(tMatch[1]) : -1;
  const tMm = tMatch ? Number(tMatch[2]) : -1;
  if (!isValidJalaliKey(cleanDate) || !tMatch || tHh < 0 || tHh > 23 || tMm < 0 || tMm > 59) {
    throw new Error('BOOKING_INVALID_DATETIME');
  }

  const slotCheck = await getPublicAvailableSlotsSql({ dateKey: cleanDate, doctorName: cleanDoctor });
  if (!slotCheck.slots.includes(cleanTime)) {
    throw new Error('BOOKING_SLOT_TAKEN');
  }

  const portalInfo = await getPublicBookingPortalDataSql();
  const durationMin = portalInfo.slotDurationMin || 30;
  const suffix = cleanPhone.slice(-10);

  const created = await db.transaction(async (tx) => {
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
      const clinicRow = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
      const nextNum = Number(clinicRow[0]?.nextFileNumber || 1050) + 1;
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
        medicalAlerts: 'ثبت‌شده از رزرواسیون آنلاین (تکمیل شرح حال در مطب)',
        notes: packPatientNotesForSql({
          id: patientId,
          fileNumber: String(nextNum),
          fullName: cleanName,
          phone: cleanPhone,
          nationalId: '',
          birthYear: '',
          medicalAlerts: 'ثبت‌شده از رزرواسیون آنلاین',
          referralSource: 'رزرو آنلاین وب‌سایت',
          notes: input.notes ? String(input.notes).slice(0, 240) : '',
          createdByUid: 'public_booking',
        }),
        createdByUid: 'public_booking',
        isLocked: false,
        updatedAt: new Date(),
      });
    }

    const existingSlotRows = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, CLINIC_ID),
          eq(appointments.dateKey, cleanDate),
          eq(appointments.doctorName, cleanDoctor)
        )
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
  const normalizedPhone = normalizePhoneDigits(params.fromPhone || '');
  const cleanText = toAsciiDigits(String(params.text || '').trim());
  const suffix = normalizedPhone.length >= 10 ? normalizedPhone.slice(-10) : normalizedPhone;
  if (suffix.length < 9) {
    return { matched: false, reason: 'INVALID_PHONE' };
  }

  const isConfirm = /^(1|تایید|تائید|بله|ok|yes|موافقم)$/i.test(cleanText) || /تایید|تائید|حتما|میام/i.test(cleanText);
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

  if (targetApt && newStatus) {
    await db
      .update(appointments)
      .set({
        status: newStatus,
        notes: `${targetApt.notes ? targetApt.notes + ' | ' : ''}پاسخ پیامکی بیمار: «${cleanText.slice(0, 60)}»`,
        updatedAt: new Date(),
      })
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.id, targetApt.id)));
  }

  const msgId = `msg-in-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  await db.insert(clinicMessages).values({
    id: msgId,
    clinicId: CLINIC_ID,
    targetName: targetApt?.patientName || `دریافتی از ${normalizedPhone}`,
    targetPhone: normalizedPhone,
    category: 'sms',
    title:
      newStatus === 'confirmed'
        ? 'پاسخ پیامک: تایید نوبت توسط بیمار ✓'
        : newStatus === 'cancelled'
        ? 'پاسخ پیامک: لغو نوبت توسط بیمار ✕'
        : 'پیامک ورودی از بیمار',
    body: cleanText.slice(0, 400),
    sentDateKey: params.todayJalaliKey,
    status: 'sent',
    updatedAt: new Date(),
  });

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'sms_webhook',
    actorEmail: normalizedPhone,
    action: newStatus ? `SMS_REPLY_${newStatus.toUpperCase()}` : 'SMS_REPLY_LOG',
    entityType: targetApt ? 'appointment' : 'message',
    entityId: targetApt ? targetApt.id : msgId,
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

  await db
    .update(labOrders)
    .set({
      stage: nextStage,
      receivedDateKey: updatedOrder.receivedDateKey || '',
      notes: packLabNotesForSql(updatedOrder),
      updatedAt: new Date(),
    })
    .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.id, found.id)));

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'lab_qr_courier',
    actorEmail: params.courierName?.trim() || 'courier',
    action: `LAB_QR_${nextStage.toUpperCase()}`,
    entityType: 'labOrder',
    entityId: found.id,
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



 THEN 'unlinked'
          WHEN r.patient_id ~ '^[[:space:]]|[[:space:]]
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
  const pageLimit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const conds = [eq(financialItems.clinicId, CLINIC_ID)];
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
  const q = toAsciiDigits(term.trim()).slice(0, 80);
  if (!q) return [];
  const pattern = `%${q}%`;
  const safeLimit = Math.min(Math.max(Number(limit || 80), 1), 200);
  const rows = await db
    .select()
    .from(financialItems)
    .where(
      and(
        eq(financialItems.clinicId, CLINIC_ID),
        or(
          ilike(financialItems.patientName, pattern),
          ilike(financialItems.title, pattern),
          ilike(financialItems.checkNumber, pattern),
          ilike(financialItems.doctorName, pattern)
        )
      )
    )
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

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
    const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
    const cur = existing[0];
    const curPrefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);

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

function persianWeekdayFromJalaliKey(dateKey: string): number {
  const norm = toAsciiDigits(dateKey).replace(/\//g, '-');
  const m = norm.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return 0;
  const jy = Number(m[1]);
  const jm = Number(m[2]);
  const jd = Number(m[3]);
  const epbase = jy - (jy >= 0 ? 474 : 473);
  const epyear = 474 + (epbase % 2820);
  const mdays = jm <= 7 ? (jm - 1) * 31 : (jm - 1) * 30 + 6;
  const jdn =
    jd +
    mdays +
    Math.floor((epyear * 682 - 110) / 2816) +
    (epyear - 1) * 365 +
    Math.floor(epbase / 2820) * 1029983 +
    (1948320 - 1);
  return (jdn + 2) % 7;
}

export async function getPublicBookingPortalDataSql() {
  const [clinicRows, staffRows] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db.select().from(staffMembers).where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.active, true))),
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

  return {
    enabled: booking.enabled !== false,
    clinicName: letterhead.clinicTitle || c?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicHeadline: booking.clinicHeadline || 'رزرو آنلاین نوبت کلینیک مینادنتال',
    clinicPhone: letterhead.phone || '',
    clinicAddress: letterhead.address || '',
    slotDurationMin: Math.max(15, Math.min(120, Number(booking.slotDurationMin || 30))),
    advanceDays: Math.max(1, Math.min(45, Number(booking.advanceDays || 14))),
    allowedServices: booking.allowedServices?.length
      ? booking.allowedServices
      : ['معاینه و مشاوره تخصصی', 'جرم‌گیری و بروساژ', 'ترمیم و پرکردن دندان', 'عصب‌کشی (اندو)', 'مشاوره ایمپلنت'],
    doctors: doctors.length > 0 ? doctors : [{ name: 'دکتر مهدی امیری', role: 'admin' }],
  };
}

export async function getPublicAvailableSlotsSql(params: { dateKey: string; doctorName: string }) {
  const cleanDate = toAsciiDigits(params.dateKey || '').replace(/\//g, '-').slice(0, 12);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { slots: [] as string[], closedReason: 'فرمت تاریخ نامعتبر است.' };
  }

  const [clinicRows, existingApts] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, cleanDate))),
  ]);

  let prefs: Record<string, unknown> = {};
  try {
    if (clinicRows[0]?.reminderPrefsJson) {
      prefs = JSON.parse(clinicRows[0].reminderPrefsJson) as Record<string, unknown>;
    }
  } catch {
    prefs = {};
  }

  const booking = (prefs.publicBooking || {}) as Partial<ClinicBookingSettings>;
  if (booking.enabled === false) {
    return { slots: [] as string[], closedReason: 'نوبت‌دهی آنلاین در حال حاضر غیرفعال است.' };
  }

  const shifts = (Array.isArray(prefs.doctorShifts) ? prefs.doctorShifts : []) as DoctorShiftSchedule[];
  const docShift = shifts.find((s) => s.doctorName === params.doctorName);
  const weekday = persianWeekdayFromJalaliKey(cleanDate);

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
  const stepMin = Math.max(15, Math.min(90, Number(booking.slotDurationMin || 30)));
  if (startMin < 0 || endMin <= startMin) return { slots: [] as string[] };

  const blocks = (Array.isArray(prefs.intradayBlocks) ? prefs.intradayBlocks : []) as DoctorIntradayBlock[];
  const dayBlocks = blocks.filter(
    (b) =>
      b.dateKey === cleanDate &&
      (b.doctorName === 'همه' || b.doctorName === params.doctorName)
  );

  const busyApts = existingApts.filter(
    (a) =>
      a.doctorName === params.doctorName &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show'
  );

  const freeSlots: string[] = [];
  for (let cur = startMin; cur + stepMin <= endMin; cur += stepMin) {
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

  if (cleanName.length < 3) throw new Error('BOOKING_INVALID_NAME');
  if (!/^09\d{9}$/.test(cleanPhone)) throw new Error('BOOKING_INVALID_PHONE');
  const tMatch = /^(\d{2}):(\d{2})$/.exec(cleanTime);
  const tHh = tMatch ? Number(tMatch[1]) : -1;
  const tMm = tMatch ? Number(tMatch[2]) : -1;
  if (!isValidJalaliKey(cleanDate) || !tMatch || tHh < 0 || tHh > 23 || tMm < 0 || tMm > 59) {
    throw new Error('BOOKING_INVALID_DATETIME');
  }

  const slotCheck = await getPublicAvailableSlotsSql({ dateKey: cleanDate, doctorName: cleanDoctor });
  if (!slotCheck.slots.includes(cleanTime)) {
    throw new Error('BOOKING_SLOT_TAKEN');
  }

  const portalInfo = await getPublicBookingPortalDataSql();
  const durationMin = portalInfo.slotDurationMin || 30;
  const suffix = cleanPhone.slice(-10);

  const created = await db.transaction(async (tx) => {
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
      const clinicRow = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
      const nextNum = Number(clinicRow[0]?.nextFileNumber || 1050) + 1;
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
        medicalAlerts: 'ثبت‌شده از رزرواسیون آنلاین (تکمیل شرح حال در مطب)',
        notes: packPatientNotesForSql({
          id: patientId,
          fileNumber: String(nextNum),
          fullName: cleanName,
          phone: cleanPhone,
          nationalId: '',
          birthYear: '',
          medicalAlerts: 'ثبت‌شده از رزرواسیون آنلاین',
          referralSource: 'رزرو آنلاین وب‌سایت',
          notes: input.notes ? String(input.notes).slice(0, 240) : '',
          createdByUid: 'public_booking',
        }),
        createdByUid: 'public_booking',
        isLocked: false,
        updatedAt: new Date(),
      });
    }

    const existingSlotRows = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, CLINIC_ID),
          eq(appointments.dateKey, cleanDate),
          eq(appointments.doctorName, cleanDoctor)
        )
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
  const normalizedPhone = normalizePhoneDigits(params.fromPhone || '');
  const cleanText = toAsciiDigits(String(params.text || '').trim());
  const suffix = normalizedPhone.length >= 10 ? normalizedPhone.slice(-10) : normalizedPhone;
  if (suffix.length < 9) {
    return { matched: false, reason: 'INVALID_PHONE' };
  }

  const isConfirm = /^(1|تایید|تائید|بله|ok|yes|موافقم)$/i.test(cleanText) || /تایید|تائید|حتما|میام/i.test(cleanText);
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

  if (targetApt && newStatus) {
    await db
      .update(appointments)
      .set({
        status: newStatus,
        notes: `${targetApt.notes ? targetApt.notes + ' | ' : ''}پاسخ پیامکی بیمار: «${cleanText.slice(0, 60)}»`,
        updatedAt: new Date(),
      })
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.id, targetApt.id)));
  }

  const msgId = `msg-in-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  await db.insert(clinicMessages).values({
    id: msgId,
    clinicId: CLINIC_ID,
    targetName: targetApt?.patientName || `دریافتی از ${normalizedPhone}`,
    targetPhone: normalizedPhone,
    category: 'sms',
    title:
      newStatus === 'confirmed'
        ? 'پاسخ پیامک: تایید نوبت توسط بیمار ✓'
        : newStatus === 'cancelled'
        ? 'پاسخ پیامک: لغو نوبت توسط بیمار ✕'
        : 'پیامک ورودی از بیمار',
    body: cleanText.slice(0, 400),
    sentDateKey: params.todayJalaliKey,
    status: 'sent',
    updatedAt: new Date(),
  });

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'sms_webhook',
    actorEmail: normalizedPhone,
    action: newStatus ? `SMS_REPLY_${newStatus.toUpperCase()}` : 'SMS_REPLY_LOG',
    entityType: targetApt ? 'appointment' : 'message',
    entityId: targetApt ? targetApt.id : msgId,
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

  await db
    .update(labOrders)
    .set({
      stage: nextStage,
      receivedDateKey: updatedOrder.receivedDateKey || '',
      notes: packLabNotesForSql(updatedOrder),
      updatedAt: new Date(),
    })
    .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.id, found.id)));

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'lab_qr_courier',
    actorEmail: params.courierName?.trim() || 'courier',
    action: `LAB_QR_${nextStage.toUpperCase()}`,
    entityType: 'labOrder',
    entityId: found.id,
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



 THEN 'malformed'
          WHEN p.id IS NULL THEN 'orphan'
          WHEN p.clinic_id <> ${CLINIC_ID} THEN 'wrong_clinic'
          WHEN p.archived_at IS NOT NULL THEN 'archived'
          ELSE 'linked'
        END AS identity_state
      FROM records r LEFT JOIN patients p ON p.id = r.patient_id
    )
    SELECT s.source,
      count(c.source)::int AS total,
      (count(*) FILTER (WHERE c.identity_state = 'unlinked'))::int AS unlinked,
      (count(*) FILTER (WHERE c.identity_state = 'malformed'))::int AS malformed,
      (count(*) FILTER (WHERE c.identity_state = 'orphan'))::int AS orphan,
      (count(*) FILTER (WHERE c.identity_state = 'archived'))::int AS archived,
      (count(*) FILTER (WHERE c.identity_state = 'wrong_clinic'))::int AS wrong_clinic,
      (count(*) FILTER (WHERE c.invalid_value))::int AS invalid_financial_value
    FROM (VALUES ('financials'), ('treatments'), ('implants')) AS s(source)
    LEFT JOIN classified c ON c.source = s.source
    GROUP BY s.source ORDER BY s.source
  `);
  if (result.rows.length !== 3) throw Error('FINANCIAL_AUDIT_INCOMPLETE');
  return {
    scope: 'sql-clinic-identity-diagnostic-v1' as const,
    releaseAuthorized: false as const,
    sources: result.rows,
  };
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
  const pageLimit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const cursorTsText = parseMicrosecondCursorTimestamp(opts.cursorUpdatedAt);
  const validCursor = cursorTsText && opts.cursorId ? { tsText: cursorTsText, id: opts.cursorId } : null;

  const conds = [eq(financialItems.clinicId, CLINIC_ID)];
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
  const q = toAsciiDigits(term.trim()).slice(0, 80);
  if (!q) return [];
  const pattern = `%${q}%`;
  const safeLimit = Math.min(Math.max(Number(limit || 80), 1), 200);
  const rows = await db
    .select()
    .from(financialItems)
    .where(
      and(
        eq(financialItems.clinicId, CLINIC_ID),
        or(
          ilike(financialItems.patientName, pattern),
          ilike(financialItems.title, pattern),
          ilike(financialItems.checkNumber, pattern),
          ilike(financialItems.doctorName, pattern)
        )
      )
    )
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

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`minadental:clinic-prefs:${CLINIC_ID}`}))`);
    const existing = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
    const cur = existing[0];
    const curPrefs: Record<string, unknown> = parseStoredClinicPrefs(cur?.reminderPrefsJson);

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

function persianWeekdayFromJalaliKey(dateKey: string): number {
  const norm = toAsciiDigits(dateKey).replace(/\//g, '-');
  const m = norm.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return 0;
  const jy = Number(m[1]);
  const jm = Number(m[2]);
  const jd = Number(m[3]);
  const epbase = jy - (jy >= 0 ? 474 : 473);
  const epyear = 474 + (epbase % 2820);
  const mdays = jm <= 7 ? (jm - 1) * 31 : (jm - 1) * 30 + 6;
  const jdn =
    jd +
    mdays +
    Math.floor((epyear * 682 - 110) / 2816) +
    (epyear - 1) * 365 +
    Math.floor(epbase / 2820) * 1029983 +
    (1948320 - 1);
  return (jdn + 2) % 7;
}

export async function getPublicBookingPortalDataSql() {
  const [clinicRows, staffRows] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db.select().from(staffMembers).where(and(eq(staffMembers.clinicId, CLINIC_ID), eq(staffMembers.active, true))),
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

  return {
    enabled: booking.enabled !== false,
    clinicName: letterhead.clinicTitle || c?.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicHeadline: booking.clinicHeadline || 'رزرو آنلاین نوبت کلینیک مینادنتال',
    clinicPhone: letterhead.phone || '',
    clinicAddress: letterhead.address || '',
    slotDurationMin: Math.max(15, Math.min(120, Number(booking.slotDurationMin || 30))),
    advanceDays: Math.max(1, Math.min(45, Number(booking.advanceDays || 14))),
    allowedServices: booking.allowedServices?.length
      ? booking.allowedServices
      : ['معاینه و مشاوره تخصصی', 'جرم‌گیری و بروساژ', 'ترمیم و پرکردن دندان', 'عصب‌کشی (اندو)', 'مشاوره ایمپلنت'],
    doctors: doctors.length > 0 ? doctors : [{ name: 'دکتر مهدی امیری', role: 'admin' }],
  };
}

export async function getPublicAvailableSlotsSql(params: { dateKey: string; doctorName: string }) {
  const cleanDate = toAsciiDigits(params.dateKey || '').replace(/\//g, '-').slice(0, 12);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { slots: [] as string[], closedReason: 'فرمت تاریخ نامعتبر است.' };
  }

  const [clinicRows, existingApts] = await Promise.all([
    db.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1),
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.dateKey, cleanDate))),
  ]);

  let prefs: Record<string, unknown> = {};
  try {
    if (clinicRows[0]?.reminderPrefsJson) {
      prefs = JSON.parse(clinicRows[0].reminderPrefsJson) as Record<string, unknown>;
    }
  } catch {
    prefs = {};
  }

  const booking = (prefs.publicBooking || {}) as Partial<ClinicBookingSettings>;
  if (booking.enabled === false) {
    return { slots: [] as string[], closedReason: 'نوبت‌دهی آنلاین در حال حاضر غیرفعال است.' };
  }

  const shifts = (Array.isArray(prefs.doctorShifts) ? prefs.doctorShifts : []) as DoctorShiftSchedule[];
  const docShift = shifts.find((s) => s.doctorName === params.doctorName);
  const weekday = persianWeekdayFromJalaliKey(cleanDate);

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
  const stepMin = Math.max(15, Math.min(90, Number(booking.slotDurationMin || 30)));
  if (startMin < 0 || endMin <= startMin) return { slots: [] as string[] };

  const blocks = (Array.isArray(prefs.intradayBlocks) ? prefs.intradayBlocks : []) as DoctorIntradayBlock[];
  const dayBlocks = blocks.filter(
    (b) =>
      b.dateKey === cleanDate &&
      (b.doctorName === 'همه' || b.doctorName === params.doctorName)
  );

  const busyApts = existingApts.filter(
    (a) =>
      a.doctorName === params.doctorName &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show'
  );

  const freeSlots: string[] = [];
  for (let cur = startMin; cur + stepMin <= endMin; cur += stepMin) {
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

  if (cleanName.length < 3) throw new Error('BOOKING_INVALID_NAME');
  if (!/^09\d{9}$/.test(cleanPhone)) throw new Error('BOOKING_INVALID_PHONE');
  const tMatch = /^(\d{2}):(\d{2})$/.exec(cleanTime);
  const tHh = tMatch ? Number(tMatch[1]) : -1;
  const tMm = tMatch ? Number(tMatch[2]) : -1;
  if (!isValidJalaliKey(cleanDate) || !tMatch || tHh < 0 || tHh > 23 || tMm < 0 || tMm > 59) {
    throw new Error('BOOKING_INVALID_DATETIME');
  }

  const slotCheck = await getPublicAvailableSlotsSql({ dateKey: cleanDate, doctorName: cleanDoctor });
  if (!slotCheck.slots.includes(cleanTime)) {
    throw new Error('BOOKING_SLOT_TAKEN');
  }

  const portalInfo = await getPublicBookingPortalDataSql();
  const durationMin = portalInfo.slotDurationMin || 30;
  const suffix = cleanPhone.slice(-10);

  const created = await db.transaction(async (tx) => {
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
      const clinicRow = await tx.select().from(clinics).where(eq(clinics.clinicId, CLINIC_ID)).limit(1);
      const nextNum = Number(clinicRow[0]?.nextFileNumber || 1050) + 1;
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
        medicalAlerts: 'ثبت‌شده از رزرواسیون آنلاین (تکمیل شرح حال در مطب)',
        notes: packPatientNotesForSql({
          id: patientId,
          fileNumber: String(nextNum),
          fullName: cleanName,
          phone: cleanPhone,
          nationalId: '',
          birthYear: '',
          medicalAlerts: 'ثبت‌شده از رزرواسیون آنلاین',
          referralSource: 'رزرو آنلاین وب‌سایت',
          notes: input.notes ? String(input.notes).slice(0, 240) : '',
          createdByUid: 'public_booking',
        }),
        createdByUid: 'public_booking',
        isLocked: false,
        updatedAt: new Date(),
      });
    }

    const existingSlotRows = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, CLINIC_ID),
          eq(appointments.dateKey, cleanDate),
          eq(appointments.doctorName, cleanDoctor)
        )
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
  const normalizedPhone = normalizePhoneDigits(params.fromPhone || '');
  const cleanText = toAsciiDigits(String(params.text || '').trim());
  const suffix = normalizedPhone.length >= 10 ? normalizedPhone.slice(-10) : normalizedPhone;
  if (suffix.length < 9) {
    return { matched: false, reason: 'INVALID_PHONE' };
  }

  const isConfirm = /^(1|تایید|تائید|بله|ok|yes|موافقم)$/i.test(cleanText) || /تایید|تائید|حتما|میام/i.test(cleanText);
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

  if (targetApt && newStatus) {
    await db
      .update(appointments)
      .set({
        status: newStatus,
        notes: `${targetApt.notes ? targetApt.notes + ' | ' : ''}پاسخ پیامکی بیمار: «${cleanText.slice(0, 60)}»`,
        updatedAt: new Date(),
      })
      .where(and(eq(appointments.clinicId, CLINIC_ID), eq(appointments.id, targetApt.id)));
  }

  const msgId = `msg-in-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  await db.insert(clinicMessages).values({
    id: msgId,
    clinicId: CLINIC_ID,
    targetName: targetApt?.patientName || `دریافتی از ${normalizedPhone}`,
    targetPhone: normalizedPhone,
    category: 'sms',
    title:
      newStatus === 'confirmed'
        ? 'پاسخ پیامک: تایید نوبت توسط بیمار ✓'
        : newStatus === 'cancelled'
        ? 'پاسخ پیامک: لغو نوبت توسط بیمار ✕'
        : 'پیامک ورودی از بیمار',
    body: cleanText.slice(0, 400),
    sentDateKey: params.todayJalaliKey,
    status: 'sent',
    updatedAt: new Date(),
  });

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'sms_webhook',
    actorEmail: normalizedPhone,
    action: newStatus ? `SMS_REPLY_${newStatus.toUpperCase()}` : 'SMS_REPLY_LOG',
    entityType: targetApt ? 'appointment' : 'message',
    entityId: targetApt ? targetApt.id : msgId,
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

  await db
    .update(labOrders)
    .set({
      stage: nextStage,
      receivedDateKey: updatedOrder.receivedDateKey || '',
      notes: packLabNotesForSql(updatedOrder),
      updatedAt: new Date(),
    })
    .where(and(eq(labOrders.clinicId, CLINIC_ID), eq(labOrders.id, found.id)));

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'lab_qr_courier',
    actorEmail: params.courierName?.trim() || 'courier',
    action: `LAB_QR_${nextStage.toUpperCase()}`,
    entityType: 'labOrder',
    entityId: found.id,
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



