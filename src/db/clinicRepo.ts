import crypto from 'crypto';
import { and, desc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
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
  StaffMember,
  StaffPermission,
  Treatment,
} from '../types/clinic.ts';
import { packFinancialNotesForSql, unpackFinancialItem } from '../utils/financialMeta.ts';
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
          .values({ ...l, clinicId: CLINIC_ID, updatedAt: new Date() })
          .onConflictDoNothing();
      }

      for (const im of payload.implants || []) {
        await tx
          .insert(implantCases)
          .values({ ...im, clinicId: CLINIC_ID, updatedAt: new Date() })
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
          .values({ ...inv, clinicId: CLINIC_ID, updatedAt: new Date() })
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
      patientCountRows,
      openFinCountRows,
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
        .orderBy(desc(patients.updatedAt))
        .limit(patientsLimit)
        .offset(patientsOffset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(patients)
        .where(and(eq(patients.clinicId, CLINIC_ID), isNull(patients.archivedAt))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(financialItems)
        .where(and(eq(financialItems.clinicId, CLINIC_ID), eq(financialItems.status, 'pending'))),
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
    return {
      exists: Boolean(c),
      revision: rev.revision,
      serverTime: rev.serverTime,
      delta: Boolean(validSince),
      totalPatients: patientCountRows[0]?.count ?? patientRows.length,
      totalOpenFinancials: openFinCountRows[0]?.count ?? 0,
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
      labOrders: labRows,
      implants: impRows,
      financials: finRows.map((r) => unpackFinancialItem(r as unknown as FinancialItem)),
      inventory: invRows,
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

export async function searchPatientsSql(term: string): Promise<Patient[]> {
  const q = term.trim();
  if (!q) return [];
  const pattern = `%${q}%`;
  try {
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
            ilike(patients.nationalId, pattern),
            ilike(patients.notes, pattern)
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

        // Atomic server-side conflict enforcement (prevents concurrent multi-device double-booking)
        if (statusVal !== 'cancelled' && statusVal !== 'waitlist' && statusVal !== 'no_show') {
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
          notes: String(l.notes || ''),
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
          notes: String(im.notes || ''),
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
          supplier: String(inv.supplier || ''),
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
      (error.message.startsWith('FORBIDDEN_') || error.message.startsWith('BAD_REQUEST_'))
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
          notes: String(l.notes || ''),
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
          notes: String(im.notes || ''),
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
          supplier: String(inv.supplier || ''),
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

function mapConsentRow(
  r: typeof patientConsents.$inferSelect,
  baseUrl?: string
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
    templateId: r.templateId as PatientConsentTemplateId,
    title: r.title,
    toothPalmer: r.toothPalmer || undefined,
    treatmentTitle: r.treatmentTitle || undefined,
    estimatedCost: r.estimatedCost || undefined,
    legalClauses,
    requirePhoto: r.requirePhoto,
    status: (nowExpired ? 'expired' : r.status) as PatientConsent['status'],
    token: r.token,
    publicUrl: baseUrl ? `${baseUrl}/?consent=${encodeURIComponent(r.token)}` : undefined,
    expiresAtIso: r.expiresAtIso,
    createdAtIso: r.createdAtIso,
    createdDateKey: r.createdDateKey,
    signedAtIso: r.signedAtIso || undefined,
    signedDateKey: r.signedDateKey || undefined,
    signedTime: r.signedTime || undefined,
    signingMode: (r.signingMode || undefined) as PatientConsent['signingMode'],
    signerFullName: r.signerFullName || undefined,
    signerNationalId: r.signerNationalId || undefined,
    signerRole: (r.signerRole || undefined) as PatientConsent['signerRole'],
    guardianRelation: r.guardianRelation || undefined,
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
    templateId: PatientConsentTemplateId;
    title: string;
    toothPalmer?: string;
    treatmentTitle?: string;
    estimatedCost?: number;
    legalClauses: string[];
    requirePhoto: boolean;
    createdDateKey: string;
    ttlHours?: number;
    inPersonSubmission?: {
      signedDateKey: string;
      signedTime: string;
      signerFullName: string;
      signerNationalId: string;
      signerRole: 'patient' | 'guardian';
      guardianRelation?: string;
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

  const inp = params.input;
  const id = inp.id || `con_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const token = crypto.randomBytes(24).toString('base64url');
  const nowIso = new Date().toISOString();
  const ttlMs = Math.max(1, Math.min(720, inp.ttlHours ?? 72)) * 3600 * 1000;
  const expiresAtIso = new Date(Date.now() + ttlMs).toISOString();
  const sub = inp.inPersonSubmission;

  const rowValues = {
    id,
    clinicId: CLINIC_ID,
    patientId: inp.patientId,
    patientName: inp.patientName,
    fileNumber: inp.fileNumber || '',
    nationalId: inp.nationalId || '',
    patientPhone: inp.patientPhone || '',
    doctorName: inp.doctorName || '',
    templateId: inp.templateId || 'general',
    title: inp.title,
    toothPalmer: inp.toothPalmer || '',
    treatmentTitle: inp.treatmentTitle || '',
    estimatedCost: Math.max(0, Math.round(inp.estimatedCost || 0)),
    legalClausesJson: JSON.stringify(inp.legalClauses || []),
    requirePhoto: Boolean(inp.requirePhoto),
    status: sub ? 'signed' : 'pending',
    token,
    expiresAtIso,
    createdAtIso: nowIso,
    createdDateKey: inp.createdDateKey,
    signedAtIso: sub ? nowIso : '',
    signedDateKey: sub?.signedDateKey || '',
    signedTime: sub?.signedTime || '',
    signingMode: sub ? 'in_person' : '',
    signerFullName: sub?.signerFullName || '',
    signerNationalId: sub?.signerNationalId || '',
    signerRole: sub?.signerRole || 'patient',
    guardianRelation: sub?.guardianRelation || '',
    signatureDataUrl: sub?.signatureDataUrl || '',
    photoDataUrl: sub?.photoDataUrl || '',
    signerUserAgent: sub?.userAgent || '',
    signerIpHash: sub?.ipHash || '',
    checkboxesAccepted: Boolean(sub),
    clinicTitleSnapshot,
    clinicPhoneSnapshot,
    updatedAt: new Date(),
  };

  await db.insert(patientConsents).values(rowValues);

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: sub ? 'SIGN_CONSENT_IN_PERSON' : 'CREATE_CONSENT_LINK',
    entityType: 'patientConsent',
    entityId: `${inp.patientId}:${id}`,
  });

  const rev = await getClinicRevision();
  const consent = mapConsentRow(rowValues, params.baseUrl);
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

  const natDigits = r.nationalId.replace(/\D/g, '');
  const phoneDigits = r.patientPhone.replace(/\D/g, '');
  const verificationHint =
    natDigits.length >= 4
      ? `۴ رقم پایانی کد ملی (***${natDigits.slice(-4)}) یا ۴ رقم پایانی موبایل`
      : phoneDigits.length >= 4
      ? `۴ رقم پایانی موبایل ثبت‌شده (***${phoneDigits.slice(-4)})`
      : '';

  return {
    id: r.id,
    clinicTitle: r.clinicTitleSnapshot || 'کلینیک تخصصی دندانپزشکی مینادنتال',
    clinicPhone: r.clinicPhoneSnapshot || '',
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
    requiresIdentityCheck: Boolean(verificationHint),
    verificationHint,
    status: isExpired ? ('expired' as const) : (r.status as 'pending' | 'signed' | 'expired'),
    expiresAtIso: r.expiresAtIso,
    createdDateKey: r.createdDateKey,
    signedAtIso: r.signedAtIso || undefined,
    signedDateKey: r.signedDateKey || undefined,
    signedTime: r.signedTime || undefined,
    signerFullName: r.signerFullName || undefined,
    signerRole: r.signerRole || undefined,
    signatureDataUrl: r.status === 'signed' ? r.signatureDataUrl : undefined,
  };
}

export async function submitPublicConsentSql(params: {
  token: string;
  verificationCode: string;
  signerFullName: string;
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

  // Identity verification against patient's national ID or phone (timing-safe length normalization)
  const natDigits = r.nationalId.replace(/\D/g, '');
  const phoneDigits = r.patientPhone.replace(/\D/g, '');
  const userVerifDigits = params.verificationCode.replace(/\D/g, '');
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

  const nowIso = new Date().toISOString();
  await db
    .update(patientConsents)
    .set({
      status: 'signed',
      signedAtIso: nowIso,
      signedDateKey: params.signedDateKey,
      signedTime: params.signedTime,
      signingMode: 'remote_link',
      signerFullName: params.signerFullName.trim(),
      signerNationalId: params.signerNationalId.trim(),
      signerRole: params.signerRole,
      guardianRelation: params.guardianRelation?.trim() || '',
      signatureDataUrl: params.signatureDataUrl,
      photoDataUrl: params.photoDataUrl || '',
      signerUserAgent: params.userAgent.slice(0, 240),
      signerIpHash: params.ipHash,
      checkboxesAccepted: true,
      updatedAt: new Date(),
    })
    .where(eq(patientConsents.id, r.id));

  await db.insert(auditLogs).values({
    clinicId: CLINIC_ID,
    actorUid: 'patient_public_link',
    actorEmail: `patient:${r.fileNumber || r.patientId}`,
    action: 'SIGN_CONSENT_REMOTE',
    entityType: 'patientConsent',
    entityId: `${r.patientId}:${r.id}`,
  });

  const rev = await getClinicRevision();
  return { ok: true, signedAtIso: nowIso, ...rev };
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
