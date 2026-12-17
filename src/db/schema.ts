import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Authenticated clinic users linked to Firebase Auth UID
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Clinic root settings & catalogs
export const clinics = pgTable('clinics', {
  id: serial('id').primaryKey(),
  clinicId: text('clinic_id').notNull().unique(),
  clinicName: text('clinic_name').notNull(),
  ownerEmail: text('owner_email').notNull(),
  servicesJson: text('services_json').default('[]').notNull(),
  labsJson: text('labs_json').default('[]').notNull(),
  reminderPrefsJson: text('reminder_prefs_json').default('{}').notNull(),
  nextFileNumber: integer('next_file_number').default(1050).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Staff members & role permissions
export const staffMembers = pgTable(
  'staff_members',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default('').notNull(),
    role: text('role').notNull(),
    shareModel: text('share_model').notNull(),
    sharePercent: integer('share_percent').default(50).notNull(),
    fixedSurgeryFee: integer('fixed_surgery_fee').default(0).notNull(),
    permissionsJson: text('permissions_json').default('[]').notNull(),
    active: boolean('active').default(true).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('staff_clinic_email_idx').on(table.clinicId, table.email)]
);

// Independent staff session revocations; never store the bearer token.
export const revokedStaffSessions = pgTable('revoked_staff_sessions', {
  sessionId: text('session_id').primaryKey(),
  staffId: text('staff_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }).defaultNow().notNull(),
}, table => [index('revoked_staff_sessions_expiry_idx').on(table.expiresAt)]);

// Durable receipt for an explicitly keyed financial upsert; no raw request stored.
export const financialOperationReceipts = pgTable('financial_operation_receipts', {
  operationId: text('operation_id').primaryKey(),
  clinicId: text('clinic_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  entityId: text('entity_id').notNull(),
  requestHash: text('request_hash').notNull(),
  operationKind: text('operation_kind').notNull().default('upsert'),
  committedAt: timestamp('committed_at', { withTimezone: true }).defaultNow().notNull(),
});

// Historical patient archive receipt; intentionally separate from financial operations.
export const patientArchiveReceipts = pgTable('patient_archive_receipts', {
  operationId: text('operation_id').primaryKey(),
  clinicId: text('clinic_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  patientId: text('patient_id').notNull(),
  expectedPatientVersion: uuid('expected_patient_version'),
  committedAt: timestamp('committed_at', { withTimezone: true }).defaultNow().notNull(),
});

// Durable cancellation barrier for an explicitly keyed uncommitted operation.
export const financialOperationCancellations = pgTable('financial_operation_cancellations', {
  operationId: text('operation_id').primaryKey(),
  clinicId: text('clinic_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  entityId: text('entity_id').notNull(),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }).defaultNow().notNull(),
});

// Durable one-time settlement link for a simple independent installment.
export const financialInstallmentSettlements = pgTable('financial_installment_settlements', {
  sourceId: text('source_id').primaryKey(),
  paymentId: text('payment_id').notNull().unique(),
  operationId: text('operation_id').unique().references(() => financialOperationReceipts.operationId), // null only for historical settlements
  clinicId: text('clinic_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  amount: integer('amount').notNull(),
  settledDateKey: text('settled_date_key').notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).defaultNow().notNull(),
});

// Patients table indexed for millions of records (cursor & search)
export const patients = pgTable(
  'patients',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    fileNumber: text('file_number').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    secondaryPhone: text('secondary_phone').default('').notNull(),
    nationalId: text('national_id').default('').notNull(),
    birthYear: text('birth_year').default('').notNull(),
    medicalAlerts: text('medical_alerts').default('ندارد').notNull(),
    notes: text('notes').default('').notNull(),
    createdByUid: text('created_by_uid').default('').notNull(),
    isLocked: boolean('is_locked').default(true).notNull(),
    archivedAt: timestamp('archived_at'),
    archiveVersion: uuid('archive_version').defaultRandom().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('patients_clinic_updated_idx').on(table.clinicId, table.updatedAt),
    index('patients_clinic_archived_updated_idx').on(table.clinicId, table.archivedAt, table.updatedAt, table.id),
    index('patients_clinic_file_idx').on(table.clinicId, table.fileNumber),
    index('patients_clinic_phone_idx').on(table.clinicId, table.phone),
    index('patients_clinic_sec_phone_idx').on(table.clinicId, table.secondaryPhone),
    index('patients_clinic_national_idx').on(table.clinicId, table.nationalId),
    index('patients_clinic_name_idx').on(table.clinicId, table.fullName),
    index('patients_name_trgm_idx').using('gin', sql`${table.fullName} gin_trgm_ops`),
    index('patients_phone_trgm_idx').using('gin', sql`${table.phone} gin_trgm_ops`),
    index('patients_sec_phone_trgm_idx').using('gin', sql`${table.secondaryPhone} gin_trgm_ops`),
    index('patients_file_trgm_idx').using('gin', sql`${table.fileNumber} gin_trgm_ops`),
    index('patients_national_trgm_idx').using('gin', sql`${table.nationalId} gin_trgm_ops`),
  ]
);

// Appointments table
export const appointments = pgTable(
  'appointments',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    patientPhone: text('patient_phone').default('').notNull(),
    doctorName: text('doctor_name').notNull(),
    unitName: text('unit_name').default('یونیت ۱ (جراحی و ایمپلنت)').notNull(),
    dateKey: text('date_key').notNull(),
    time: text('time').notNull(),
    durationMin: integer('duration_min').default(45).notNull(),
    reason: text('reason').default('').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    sessionStep: text('session_step').default('').notNull(),
    estimatedCost: integer('estimated_cost').default(0).notNull(),
    status: text('status').default('scheduled').notNull(),
    reminderDaysBefore: integer('reminder_days_before').default(1).notNull(),
    notes: text('notes').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('appointments_clinic_date_idx').on(table.clinicId, table.dateKey),
    index('appointments_clinic_doctor_date_idx').on(table.clinicId, table.doctorName, table.dateKey),
    index('appointments_clinic_updated_idx').on(table.clinicId, table.updatedAt),
    index('appointments_patient_idx').on(table.clinicId, table.patientId),
  ]
);

// Treatments table (with locked pricing support)
export const treatments = pgTable(
  'treatments',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    doctorId: text('doctor_id').default('').notNull(),
    doctorName: text('doctor_name').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    serviceId: text('service_id').default('').notNull(),
    title: text('title').notNull(),
    basePrice: integer('base_price').default(0).notNull(),
    discount: integer('discount').default(0).notNull(),
    finalPrice: integer('final_price').default(0).notNull(),
    paidAmount: integer('paid_amount').default(0).notNull(),
    labCost: integer('lab_cost').default(0).notNull(),
    dateKey: text('date_key').notNull(),
    status: text('status').default('completed').notNull(),
    priceLocked: boolean('price_locked').default(true).notNull(),
    notes: text('notes').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('treatments_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('treatments_clinic_date_idx').on(table.clinicId, table.dateKey),
    index('treatments_clinic_doctor_idx').on(table.clinicId, table.doctorId),
    index('treatments_clinic_updated_idx').on(table.clinicId, table.updatedAt),
  ]
);

// Lab Orders table
export const labOrders = pgTable(
  'lab_orders',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    doctorName: text('doctor_name').notNull(),
    labName: text('lab_name').notNull(),
    labType: text('lab_type').default('fixed').notNull(),
    workType: text('work_type').notNull(),
    shade: text('shade').default('A2').notNull(),
    sendDateKey: text('send_date_key').notNull(),
    dueDateKey: text('due_date_key').notNull(),
    receivedDateKey: text('received_date_key').default('').notNull(),
    cost: integer('cost').default(0).notNull(),
    stage: text('stage').default('sent').notNull(),
    reminderDaysBefore: integer('reminder_days_before').default(1).notNull(),
    notes: text('notes').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('lab_orders_clinic_due_idx').on(table.clinicId, table.dueDateKey),
    index('lab_orders_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('lab_orders_clinic_updated_idx').on(table.clinicId, table.updatedAt),
  ]
);

// Implant Cases table
export const implantCases = pgTable(
  'implant_cases',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    doctorName: text('doctor_name').notNull(),
    brand: text('brand').notNull(),
    surgeryDateKey: text('surgery_date_key').notNull(),
    healingDateKey: text('healing_date_key').notNull(),
    impressionDateKey: text('impression_date_key').notNull(),
    labOrderDateKey: text('lab_order_date_key').notNull(),
    deliveryDateKey: text('delivery_date_key').notNull(),
    stage: text('stage').default('surgery').notNull(),
    reminderDaysBefore: integer('reminder_days_before').default(2).notNull(),
    notes: text('notes').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('implant_cases_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('implant_cases_clinic_updated_idx').on(table.clinicId, table.updatedAt),
  ]
);

// Financials (Installments, Checks, Guarantee Checks, Payments)
export const financialItems = pgTable(
  'financial_items',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    doctorName: text('doctor_name').default('').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    amount: integer('amount').default(0).notNull(),
    dueDateKey: text('due_date_key').notNull(),
    status: text('status').default('pending').notNull(),
    bankName: text('bank_name').default('').notNull(),
    checkNumber: text('check_number').default('').notNull(),
    reminderDaysBefore: integer('reminder_days_before').default(3).notNull(),
    notes: text('notes').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('financials_clinic_status_due_idx').on(table.clinicId, table.status, table.dueDateKey),
    index('financials_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('financials_clinic_kind_status_idx').on(table.clinicId, table.kind, table.status),
    index('financials_clinic_updated_idx').on(table.clinicId, table.updatedAt),
  ]
);

// Inventory Items table
export const inventoryItems = pgTable(
  'inventory_items',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    quantity: integer('quantity').default(0).notNull(),
    minQuantity: integer('min_quantity').default(0).notNull(),
    unit: text('unit').default('عدد').notNull(),
    expiryKey: text('expiry_key').default('').notNull(),
    supplier: text('supplier').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('inventory_clinic_updated_idx').on(table.clinicId, table.updatedAt)]
);

// Dedicated high-scale reminders table indexed for 1,000,000+ rows (keyset pagination + category/staff filtering + GIN trigram search)
export const clinicReminders = pgTable(
  'reminders',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    title: text('title').notNull(),
    notes: text('notes').default('').notNull(),
    patientId: text('patient_id').default('').notNull(),
    patientName: text('patient_name').default('').notNull(),
    dueDateKey: text('due_date_key').notNull(),
    time: text('time').default('').notNull(),
    category: text('category').default('appointment').notNull(),
    priority: text('priority').default('medium').notNull(),
    done: boolean('done').default(false).notNull(),
    recurrence: text('recurrence').default('none').notNull(),
    assignedToStaffId: text('assigned_to_staff_id').default('').notNull(),
    assignedToName: text('assigned_to_name').default('').notNull(),
    completedAtKey: text('completed_at_key').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('reminders_clinic_done_due_idx').on(table.clinicId, table.done, table.dueDateKey, table.id),
    index('reminders_clinic_cat_due_idx').on(table.clinicId, table.category, table.dueDateKey),
    index('reminders_clinic_staff_done_idx').on(
      table.clinicId,
      table.assignedToStaffId,
      table.done,
      table.dueDateKey
    ),
    index('reminders_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('reminders_clinic_updated_idx').on(table.clinicId, table.updatedAt),
    index('reminders_title_trgm_idx').using('gin', sql`${table.title} gin_trgm_ops`),
    index('reminders_pat_name_trgm_idx').using('gin', sql`${table.patientName} gin_trgm_ops`),
  ]
);

// Messages & Campaigns table
export const clinicMessages = pgTable(
  'clinic_messages',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    targetName: text('target_name').notNull(),
    targetPhone: text('target_phone').default('').notNull(),
    category: text('category').default('sms').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    sentDateKey: text('sent_date_key').notNull(),
    status: text('status').default('sent').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_clinic_updated_idx').on(table.clinicId, table.updatedAt),
    index('messages_clinic_phone_idx').on(table.clinicId, table.targetPhone),
  ]
);

// Immutable snapshots & restore checkpoints (with optional Google Drive file link)
export const clinicBackups = pgTable('clinic_backups', {
  id: text('id').primaryKey(),
  clinicId: text('clinic_id').notNull(),
  label: text('label').notNull(),
  jalaliDateKey: text('jalali_date_key').notNull(),
  jalaliTime: text('jalali_time').notNull(),
  createdBy: text('created_by').notNull(),
  summary: text('summary').default('').notNull(),
  driveFileId: text('drive_file_id').default('').notNull(),
  payloadJson: text('payload_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Immutable audit log ensuring patient & financial integrity
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_clinic_created_idx').on(table.clinicId, table.createdAt),
    index('audit_logs_clinic_id_idx').on(table.clinicId, table.id),
  ]
);

// Patient imaging attachments (OPG, PA/RVG, CBCT, Before/After photos)
export const patientAttachments = pgTable(
  'patient_attachments',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    category: text('category').default('opg').notNull(),
    title: text('title').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    dateKey: text('date_key').notNull(),
    dataUrl: text('data_url').notNull(),
    notes: text('notes').default('').notNull(),
    createdByEmail: text('created_by_email').default('').notNull(),
    createdAtIso: text('created_at_iso').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('pat_att_clinic_patient_idx').on(table.clinicId, table.patientId)]
);

// Digital legal informed consents & medical acquittals (Iranian Penal Code 495/496 & E-Commerce Law 7/10/14)
export const patientConsents = pgTable(
  'patient_consents',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    fileNumber: text('file_number').default('').notNull(),
    nationalId: text('national_id').default('').notNull(),
    patientPhone: text('patient_phone').default('').notNull(),
    doctorName: text('doctor_name').default('').notNull(),
    medicalCouncilCode: text('medical_council_code').default('').notNull(),
    templateId: text('template_id').default('general').notNull(),
    title: text('title').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    treatmentTitle: text('treatment_title').default('').notNull(),
    estimatedCost: integer('estimated_cost').default(0).notNull(),
    legalClausesJson: text('legal_clauses_json').default('[]').notNull(),
    requirePhoto: boolean('require_photo').default(true).notNull(),
    requireOtp: boolean('require_otp').default(true).notNull(),
    otpCodeHash: text('otp_code_hash').default('').notNull(),
    otpVerified: boolean('otp_verified').default(false).notNull(),
    trackingCode: text('tracking_code').default('').notNull(),
    documentSha256: text('document_sha256').default('').notNull(),
    status: text('status').default('pending').notNull(),
    token: text('token').notNull().unique(),
    expiresAtIso: text('expires_at_iso').notNull(),
    createdAtIso: text('created_at_iso').notNull(),
    createdDateKey: text('created_date_key').notNull(),
    signedAtIso: text('signed_at_iso').default('').notNull(),
    signedDateKey: text('signed_date_key').default('').notNull(),
    signedTime: text('signed_time').default('').notNull(),
    signingMode: text('signing_mode').default('').notNull(),
    signerFullName: text('signer_full_name').default('').notNull(),
    signerFatherName: text('signer_father_name').default('').notNull(),
    signerNationalId: text('signer_national_id').default('').notNull(),
    signerRole: text('signer_role').default('patient').notNull(),
    guardianRelation: text('guardian_relation').default('').notNull(),
    witnessName: text('witness_name').default('').notNull(),
    signatureDataUrl: text('signature_data_url').default('').notNull(),
    photoDataUrl: text('photo_data_url').default('').notNull(),
    signerUserAgent: text('signer_user_agent').default('').notNull(),
    signerIpHash: text('signer_ip_hash').default('').notNull(),
    checkboxesAccepted: boolean('checkboxes_accepted').default(false).notNull(),
    clinicTitleSnapshot: text('clinic_title_snapshot').default('').notNull(),
    clinicPhoneSnapshot: text('clinic_phone_snapshot').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('pat_con_clinic_patient_idx').on(table.clinicId, table.patientId),
    uniqueIndex('pat_con_token_idx').on(table.token),
    index('pat_con_tracking_idx').on(table.trackingCode),
  ]
);

// Remote pre-visit digital patient intake links (patient fills identity, insurance & medical anamnesis on their own phone)
export const patientIntakes = pgTable(
  'patient_intakes',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    token: text('token').notNull().unique(),
    mode: text('mode').default('new_patient').notNull(),
    patientId: text('patient_id').default('').notNull(),
    patientNameHint: text('patient_name_hint').default('').notNull(),
    patientPhoneHint: text('patient_phone_hint').default('').notNull(),
    clinicTitleSnapshot: text('clinic_title_snapshot').default('').notNull(),
    clinicPhoneSnapshot: text('clinic_phone_snapshot').default('').notNull(),
    status: text('status').default('pending').notNull(),
    expiresAtIso: text('expires_at_iso').notNull(),
    createdAtIso: text('created_at_iso').notNull(),
    createdByEmail: text('created_by_email').default('').notNull(),
    submittedAtIso: text('submitted_at_iso').default('').notNull(),
    submittedPatientId: text('submitted_patient_id').default('').notNull(),
    submittedIpHash: text('submitted_ip_hash').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('pat_intake_token_idx').on(table.token),
    index('pat_intake_clinic_status_idx').on(table.clinicId, table.status),
  ]
);
