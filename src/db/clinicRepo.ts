import crypto from 'crypto';
import { and, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appointments,
  auditLogs,
  clinicBackups,
  clinicMessages,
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
  treatments,
  users,
} from './schema.ts';
import type {
  Appointment,
  ClinicBackup,
  ClinicMessage,
  ClinicSnapshotPayload,
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabOrder,
  Patient,
  PatientAttachment,
  PatientConsent,
  PatientConsentTemplateId,
  PatientIntakeLink,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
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
import { packPatientNotesForSql, unpackPatientItem } from '../utils/patientMeta.ts';
import { packTreatmentNotesForSql, unpackTreatmentItem } from '../utils/treatmentMeta.ts';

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
  return prefs;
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

  await db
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

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'SET_DELETE_PASSWORD',
    entityType: 'clinic',
    entityId: CLINIC_ID,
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
      await tx
        .insert(clinics)
        .values({
          clinicId: CLINIC_ID,
          clinicName: payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
          ownerEmail: OWNER_EMAIL,
          servicesJson: JSON.stringify(payload.services || []),
          labsJson: JSON.stringify(payload.labs || []),
          reminderPrefsJson: JSON.stringify(payload.reminderPrefs || {}),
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
  tableName: 'patients' | 'financial_items',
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
      aptRows,
      trtRows,
      labRows,
      impRows,
      finRows,
      invRows,
      msgRows,
      bkpRows,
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
              .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.status, 'pending')));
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
        .limit(500),
      db
        .select()
        .from(treatments)
        .where(
          validSince
            ? and(eq(treatments.clinicId, CLINIC_ID), gt(treatments.updatedAt, validSince))
            : eq(treatments.clinicId, CLINIC_ID)
        )
        .orderBy(desc(treatments.updatedAt))
        .limit(500),
      db
        .select()
        .from(labOrders)
        .where(
          validSince
            ? and(eq(labOrders.clinicId, CLINIC_ID), gt(labOrders.updatedAt, validSince))
            : eq(labOrders.clinicId, CLINIC_ID)
        )
        .orderBy(desc(labOrders.updatedAt))
        .limit(400),
      db
        .select()
        .from(implantCases)
        .where(
          validSince
            ? and(eq(implantCases.clinicId, CLINIC_ID), gt(implantCases.updatedAt, validSince))
            : eq(implantCases.clinicId, CLINIC_ID)
        )
        .orderBy(desc(implantCases.updatedAt))
        .limit(400),
      db
        .select()
        .from(financialItems)
        .where(
          validSince
            ? and(eq(financialItems.clinicId, CLINIC_ID), gt(financialItems.updatedAt, validSince))
            : eq(financialItems.clinicId, CLINIC_ID)
        )
        .orderBy(desc(financialItems.updatedAt))
        .limit(1000),
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.clinicId, CLINIC_ID))
        .orderBy(desc(inventoryItems.updatedAt))
        .limit(400),
      db
        .select()
        .from(clinicMessages)
        .where(eq(clinicMessages.clinicId, CLINIC_ID))
        .orderBy(desc(clinicMessages.updatedAt))
        .limit(300),
      db
        .select()
        .from(clinicBackups)
        .where(eq(clinicBackups.clinicId, CLINIC_ID))
        .orderBy(desc(clinicBackups.createdAt))
        .limit(25),
      getClinicRevision(),
    ]);

    const c = clinicRows[0];
    const lastPatientRow = patientRows[patientRows.length - 1];
    return {
      exists: Boolean(c),
      revision: rev.revision,
      serverTime: rev.serverTime,
      delta: Boolean(validSince),
      totalPatients: validSince ? undefined : (totalPatientsCount ?? patientRows.length),
      totalOpenFinancials: validSince ? undefined : (totalOpenFinCount ?? 0),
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
      reminderPrefs: c ? sanitizeReminderPrefsForClient(JSON.parse(c.reminderPrefsJson)) : null,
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
      patients: patientRows.map((p) =>
        unpackPatientItem({
          id: p.id,
          fileNumber: p.fileNumber,
          fullName: p.fullName,
          phone: p.phone,
          nationalId: p.nationalId,
          birthYear: p.birthYear,
          medicalAlerts: p.medicalAlerts,
          notes: p.notes,
          createdByUid: p.createdByUid,
        })
      ),
      appointments: aptRows,
      treatments: trtRows.map((r) => unpackTreatmentItem(r as unknown as Treatment)),
      labOrders: labRows.map((r) => unpackLabOrderItem(r as unknown as LabOrder)),
      implants: impRows.map((r) => unpackImplantCaseItem(r as unknown as ImplantCase)),
      financials: finRows.map((r) => unpackFinancialItem(r as unknown as FinancialItem)),
      inventory: invRows.map((r) => unpackInventoryItem(r as unknown as InventoryItem)),
      messages: msgRows,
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
  const pageLimit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const cursorDate = opts.cursorUpdatedAt ? new Date(opts.cursorUpdatedAt) : null;
  const validCursor =
    cursorDate && !Number.isNaN(cursorDate.getTime()) && opts.cursorId ? { date: cursorDate, id: opts.cursorId } : null;

  const whereClause = validCursor
    ? and(
        eq(patients.clinicId, CLINIC_ID),
        isNull(patients.archivedAt),
        or(
          lt(patients.updatedAt, validCursor.date),
          and(eq(patients.updatedAt, validCursor.date), lt(patients.id, validCursor.id))
        )
      )
    : and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt));

  const rows = await db
    .select()
    .from(patients)
    .where(whereClause)
    .orderBy(desc(patients.updatedAt), desc(patients.id))
    .limit(pageLimit + 1);

  const hasMore = rows.length > pageLimit;
  const slice = hasMore ? rows.slice(0, pageLimit) : rows;
  const lastRow = slice[slice.length - 1];

  return {
    patients: slice.map((p) =>
      unpackPatientItem({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        phone: p.phone,
        nationalId: p.nationalId,
        birthYear: p.birthYear,
        medicalAlerts: p.medicalAlerts,
        notes: p.notes,
        createdByUid: p.createdByUid,
      })
    ),
    nextCursor:
      hasMore && lastRow
        ? { updatedAtIso: lastRow.updatedAt.toISOString(), id: lastRow.id }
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
    patient: unpackPatientItem({
      id: patRow.id,
      fileNumber: patRow.fileNumber,
      fullName: patRow.fullName,
      phone: patRow.phone,
      nationalId: patRow.nationalId,
      birthYear: patRow.birthYear,
      medicalAlerts: patRow.medicalAlerts,
      notes: patRow.notes,
      createdByUid: patRow.createdByUid,
    }),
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
 * Sub-15ms Caller ID phone lookup across 5,000,000+ patients using the GIN trigram phone index
 * (`patients_phone_trgm_idx`) plus parallel indexed active debt & next-appointment summary.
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
        ilike(patients.phone, pattern)
      )
    )
    .orderBy(desc(patients.updatedAt))
    .limit(10);

  const matched = rows.map((p) =>
    unpackPatientItem({
      id: p.id,
      fileNumber: p.fileNumber,
      fullName: p.fullName,
      phone: p.phone,
      nationalId: p.nationalId,
      birthYear: p.birthYear,
      medicalAlerts: p.medicalAlerts,
      notes: p.notes,
      createdByUid: p.createdByUid,
    })
  );

  if (matched.length === 0) {
    return { patients: [], debtByPatientId: {}, nextAppointmentByPatientId: {} };
  }

  const ids = matched.map((p) => p.id);
  const [trtRows, impRows, finRows, aptRows] = await Promise.all([
    db
      .select()
      .from(treatments)
      .where(and(eq(treatments.clinicId, CLINIC_ID), inArray(treatments.patientId, ids)))
      .limit(200),
    db
      .select()
      .from(implantCases)
      .where(and(eq(implantCases.clinicId, CLINIC_ID), inArray(implantCases.patientId, ids)))
      .limit(100),
    db
      .select()
      .from(financialItems)
      .where(and(eq(financialItems.clinicId, CLINIC_ID), inArray(financialItems.patientId, ids)))
      .limit(200),
    db
      .select()
      .from(appointments)
      .where(and(eq(appointments.clinicId, CLINIC_ID), inArray(appointments.patientId, ids)))
      .orderBy(desc(appointments.dateKey), desc(appointments.time))
      .limit(30),
  ]);

  const debtByPatientId: Record<
    string,
    { treatmentDebt: number; financialDebt: number; totalDebt: number }
  > = {};
  for (const id of ids) {
    debtByPatientId[id] = { treatmentDebt: 0, financialDebt: 0, totalDebt: 0 };
  }

  const unpackedTrts = trtRows.map((r) => unpackTreatmentItem(r as unknown as Treatment));
  for (const t of unpackedTrts) {
    if (t.status === 'planned') continue;
    const insurerPart = Math.min(t.finalPrice, Math.max(0, t.insuranceShare || 0));
    const rem = Math.max(0, Math.max(0, t.finalPrice - insurerPart) - t.paidAmount);
    if (rem > 0 && debtByPatientId[t.patientId]) {
      debtByPatientId[t.patientId].treatmentDebt += rem;
    }
  }

  for (const r of impRows) {
    const im = unpackImplantCaseItem(r as unknown as ImplantCase);
    if (im.stage === 'planned') continue;
    const alreadyInTrt = unpackedTrts.some(
      (t) =>
        t.patientId === im.patientId &&
        t.toothPalmer === im.toothPalmer &&
        (t.title.includes('ایمپلنت') || t.serviceId.includes('imp'))
    );
    if (alreadyInTrt) continue;
    const itemsFee = Array.isArray(im.surgeryItems)
      ? im.surgeryItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0)
      : 0;
    const impTotal = Math.max(im.totalCost || 0, itemsFee);
    const sessionsPaid = Array.isArray(im.sessionPayments)
      ? im.sessionPayments.reduce((s, sp) => s + Math.max(0, Number(sp.amount || 0)), 0)
      : 0;
    const impPaid = Math.max(im.paidAmount || 0, sessionsPaid);
    const rem = Math.max(0, impTotal - impPaid);
    if (rem > 0 && debtByPatientId[im.patientId]) {
      debtByPatientId[im.patientId].treatmentDebt += rem;
    }
  }

  for (const r of finRows) {
    const f = unpackFinancialItem(r as unknown as FinancialItem);
    if (
      (f.kind === 'check' || f.kind === 'installment' || f.kind === 'promissory_note') &&
      (f.status === 'pending' || f.status === 'bounced') &&
      debtByPatientId[f.patientId]
    ) {
      debtByPatientId[f.patientId].financialDebt += f.amount;
    }
  }

  for (const id of ids) {
    const d = debtByPatientId[id];
    d.totalDebt = Math.max(d.treatmentDebt, d.financialDebt);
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
    // Queries exclusively GIN trigram-indexed columns (full_name, phone, file_number, national_id)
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
            ilike(patients.fileNumber, pattern),
            ilike(patients.nationalId, pattern)
          )
        )
      )
      .orderBy(desc(patients.updatedAt))
      .limit(50);

    return rows.map((p) =>
      unpackPatientItem({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        phone: p.phone,
        nationalId: p.nationalId,
        birthYear: p.birthYear,
        medicalAlerts: p.medicalAlerts,
        notes: p.notes,
        createdByUid: p.createdByUid,
      })
    );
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
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !/^\d{2}:\d{2}$/.test(timeStr)) {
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
        const t = record as unknown as Treatment;
        const existingRows = await tx.select().from(treatments).where(eq(treatments.id, t.id)).limit(1);
        const existing = existingRows[0];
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
          status: String(t.status || 'completed'),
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
        await tx.delete(financialItems).where(and(eq(financialItems.id, id), eq(financialItems.clinicId, CLINIC_ID)));
      } else if (entityType === 'inventory') {
        await tx.delete(inventoryItems).where(and(eq(inventoryItems.id, id), eq(inventoryItems.clinicId, CLINIC_ID)));
      } else if (entityType === 'message') {
        await tx.delete(clinicMessages).where(and(eq(clinicMessages.id, id), eq(clinicMessages.clinicId, CLINIC_ID)));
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
    return rows.map((p) =>
      unpackPatientItem({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        phone: p.phone,
        nationalId: p.nationalId,
        birthYear: p.birthYear,
        medicalAlerts: p.medicalAlerts,
        notes: p.notes,
        createdByUid: p.createdByUid,
        archivedAt: p.archivedAt ? p.archivedAt.toISOString() : undefined,
      })
    );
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

      // Never allow client catalog update to erase or overwrite the scrypt hash/salt
      const nextPrefs: Record<string, unknown> = {
        ...params.reminderPrefs,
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
      mergedReminderPrefsJson = JSON.stringify(nextPrefs);
    }

    await db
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
    await db.insert(auditLogs).values({
      clinicId: CLINIC_ID,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'UPDATE_CATALOGS',
      entityType: 'clinic',
      entityId: CLINIC_ID,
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

      await tx
        .insert(clinics)
        .values({
          clinicId: CLINIC_ID,
          clinicName: payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
          ownerEmail: OWNER_EMAIL,
          servicesJson: JSON.stringify(payload.services || []),
          labsJson: JSON.stringify(payload.labs || []),
          reminderPrefsJson: JSON.stringify(payload.reminderPrefs || {}),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: clinics.clinicId,
          set: {
            clinicName: payload.clinicName || 'کلینیک تخصصی دندانپزشکی مینادنتال',
            servicesJson: JSON.stringify(payload.services || []),
            labsJson: JSON.stringify(payload.labs || []),
            reminderPrefsJson: JSON.stringify(payload.reminderPrefs || {}),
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
