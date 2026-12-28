import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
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
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    uniqueIndex('patients_clinic_national_id_unique')
      .on(table.clinicId, table.nationalId)
      .where(sql`${table.nationalId} <> '' AND ${table.archivedAt} IS NULL`),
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
    startAt: timestamp('start_at', { withTimezone: true }),
    endAt: timestamp('end_at', { withTimezone: true }),
    reason: text('reason').default('').notNull(),
    toothPalmer: text('tooth_palmer').default('').notNull(),
    sessionStep: text('session_step').default('').notNull(),
    estimatedCost: integer('estimated_cost').default(0).notNull(),
    status: text('status').default('scheduled').notNull(),
    reminderDaysBefore: integer('reminder_days_before').default(1).notNull(),
    notes: text('notes').default('').notNull(),
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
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
    archivedAt: timestamp('archived_at'),
    deletedByUid: text('deleted_by_uid'),
    deleteReason: text('delete_reason'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('pat_intake_token_idx').on(table.token),
    index('pat_intake_clinic_status_idx').on(table.clinicId, table.status),
  ]
);

// Persistent server-authoritative idempotency ledger (survives server restarts & multi-instance deploys)
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    scopeKey: text('scope_key').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    actorUid: text('actor_uid').notNull(),
    entityType: text('entity_type').notNull(),
    statusCode: integer('status_code').default(200).notNull(),
    responseJson: text('response_json').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idempotency_expires_idx').on(table.expiresAt),
    index('idempotency_clinic_created_idx').on(table.clinicId, table.createdAt),
  ]
);

// Cryptographic tamper-evident SHA-256 hash chain for clinic audit trail
export const auditHashChain = pgTable(
  'audit_hash_chain',
  {
    seq: serial('seq').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    payloadSha256: text('payload_sha256').notNull(),
    prevHash: text('prev_hash').notNull(),
    entryHash: text('entry_hash').notNull(),
    createdAtIso: text('created_at_iso').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_chain_clinic_seq_idx').on(table.clinicId, table.seq),
    uniqueIndex('audit_chain_entry_hash_idx').on(table.entryHash),
  ]
);

// Persistent PostgreSQL sliding/fixed-window rate limits (survives server restarts & multi-instance deploys)
export const rateLimits = pgTable(
  'rate_limits',
  {
    scopeKey: text('scope_key').primaryKey(),
    hits: integer('hits').default(1).notNull(),
    resetAt: timestamp('reset_at').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('rate_limits_reset_at_idx').on(table.resetAt)]
);

// Append-only double-entry financial ledger (BIGINT Rials; direct UPDATE/DELETE prohibited by DB trigger)
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: serial('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    transactionId: text('transaction_id').notNull(),
    patientId: text('patient_id').notNull(),
    financialItemId: text('financial_item_id').default('').notNull(),
    accountCode: text('account_code').notNull(),
    entryType: text('entry_type').notNull(),
    debitRial: bigint('debit_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    creditRial: bigint('credit_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    description: text('description').default('').notNull(),
    actorUid: text('actor_uid').notNull(),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ledger_clinic_patient_idx').on(table.clinicId, table.patientId, table.occurredAt),
    index('ledger_clinic_tx_idx').on(table.clinicId, table.transactionId),
  ]
);

// Tenant-isolated clinic storage object registry (OPG, RVG, CBCT, signed consents, receipts)
export const storageObjects = pgTable(
  'storage_objects',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    bucketId: text('bucket_id').default('clinic-media').notNull(),
    objectPath: text('object_path').notNull(),
    patientId: text('patient_id').default('').notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: bigint('byte_size', { mode: 'bigint' }).default(sql`0`).notNull(),
    sha256Hex: text('sha256_hex').notNull(),
    uploadedByUid: text('uploaded_by_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('storage_bucket_path_unique').on(table.bucketId, table.objectPath),
    index('storage_clinic_patient_idx').on(table.clinicId, table.patientId),
  ]
);

// Iranian Tax Administration (Moadian / سامانه مودیان) electronic tax invoices & outbound submission queue
export const taxInvoices = pgTable(
  'tax_invoices',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    treatmentId: text('treatment_id').default('').notNull(),
    taxId: text('tax_id').notNull().unique(),
    referenceTaxId: text('reference_tax_id').default('').notNull(),
    invoiceType: integer('invoice_type').default(1).notNull(),
    subject: integer('subject').default(1).notNull(), // 1=اصلی, 2=اصلاحی, 3=ابطالی, 4=برگشت
    buyerNationalId: text('buyer_national_id').default('').notNull(),
    buyerName: text('buyer_name').notNull(),
    serviceCode: text('service_code').notNull(),
    serviceTitle: text('service_title').notNull(),
    grossRial: bigint('gross_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    discountRial: bigint('discount_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    netRial: bigint('net_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    vatRatePct: integer('vat_rate_pct').default(0).notNull(),
    vatRial: bigint('vat_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    totalBillRial: bigint('total_bill_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    payloadJson: text('payload_json').notNull(),
    queueStatus: text('queue_status').default('queued').notNull(), // queued | sending | accepted | retry_scheduled | failed_permanent
    retryCount: integer('retry_count').default(0).notNull(),
    lastError: text('last_error').default('').notNull(),
    moadianRefUid: text('moadian_ref_uid').default('').notNull(),
    issuedAtMs: bigint('issued_at_ms', { mode: 'bigint' }).default(sql`0`).notNull(),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('tax_invoices_clinic_status_idx').on(table.clinicId, table.queueStatus),
    index('tax_invoices_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('tax_invoices_ref_idx').on(table.clinicId, table.referenceTaxId),
  ]
);

// Telecom-compliant SMS opt-out / opt-in registry («لغو ۱۱» and «۱۲»)
export const smsOptOuts = pgTable(
  'sms_opt_outs',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    phoneNormalized: text('phone_normalized').notNull(),
    status: text('status').default('opted_out').notNull(), // opted_out | opted_in
    sourceCommand: text('source_command').default('11').notNull(),
    reason: text('reason').default('').notNull(),
    updatedAtIso: text('updated_at_iso').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sms_opt_outs_clinic_phone_unique').on(table.clinicId, table.phoneNormalized),
    index('sms_opt_outs_clinic_status_idx').on(table.clinicId, table.status),
  ]
);

// Patient Data Subject Access & Erasure Requests (DSAR SLA tracking)
export const dsarRequests = pgTable(
  'dsar_requests',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    patientId: text('patient_id').notNull(),
    requestType: text('request_type').notNull(), // access | erasure
    status: text('status').default('pending').notNull(), // pending | fulfilled | rejected
    requestedAtIso: text('requested_at_iso').notNull(),
    dueAtIso: text('due_at_iso').notNull(),
    fulfilledAtIso: text('fulfilled_at_iso').default('').notNull(),
    exportSha256: text('export_sha256').default('').notNull(),
    handledByUid: text('handled_by_uid').default('').notNull(),
    notes: text('notes').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('dsar_clinic_patient_idx').on(table.clinicId, table.patientId),
    index('dsar_clinic_status_idx').on(table.clinicId, table.status),
  ]
);



export const financialOperationReceipts = pgTable('financial_operation_receipts', {
  operationId: text('operation_id').primaryKey(),
  clinicId: text('clinic_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  entityId: text('entity_id').notNull(),
  requestHash: text('request_hash').notNull(),
  operationKind: text('operation_kind').notNull().default('upsert'),
  committedAt: timestamp('committed_at', { withTimezone: true }).defaultNow().notNull(),
});

export const financialOperationCancellations = pgTable('financial_operation_cancellations', {
  operationId: text('operation_id').primaryKey(),
  clinicId: text('clinic_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  entityId: text('entity_id').notNull(),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }).defaultNow().notNull(),
});

