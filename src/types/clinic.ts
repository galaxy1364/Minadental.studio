export type ModuleId =
  | 'dashboard'
  | 'appointments'
  | 'patients'
  | 'treatments'
  | 'lab'
  | 'implant'
  | 'finance'
  | 'calendar'
  | 'reminders'
  | 'inventory'
  | 'messages'
  | 'marketing'
  | 'ai'
  | 'settings'
  | 'more';

export type StaffRole = 'admin' | 'doctor' | 'secretary' | 'assistant';
export type ShareModel = 'net_half' | 'fixed' | 'percent' | 'owner_full';

export type StaffPermission =
  | 'patients_write'
  | 'appointments_write'
  | 'treatments_write'
  | 'edit_locked_prices'
  | 'finance_view'
  | 'finance_manage'
  | 'doctor_shares_view'
  | 'lab_manage'
  | 'implant_manage'
  | 'inventory_manage'
  | 'settings_manage'
  | 'backup_manage';

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  shareModel: ShareModel;
  sharePercent: number;
  fixedSurgeryFee: number;
  permissions: StaffPermission[];
  active: boolean;
  monthlySalary?: number;
}

export interface ServiceCatalogItem {
  id: string;
  category: string;
  title: string;
  price: number;
  defaultLabCost: number;
  defaultMaterialCost?: number;
  durationMin: number;
}

export interface LabCatalogItem {
  id: string;
  name: string;
  type: 'fixed' | 'mobile';
  phone: string;
  address: string;
  defaultTurnaroundDays: number;
  active?: boolean;
  defaultCourierName?: string;
  defaultCourierPhone?: string;
}

export interface DoctorShiftSchedule {
  doctorName: string;
  /** Persian weekday indices: 0=شنبه, 1=یکشنبه, 2=دوشنبه, 3=سه‌شنبه, 4=چهارشنبه, 5=پنج‌شنبه, 6=جمعه */
  weekdays: number[];
  startTime: string;
  endTime: string;
  preferredUnit: string;
  /** روزهای مرخصی یا مسدودشده پزشک (فرمت YYYY-MM-DD شمسی) */
  blockedDates?: string[];
}

export interface DoctorIntradayBlock {
  id: string;
  dateKey: string;
  startTime: string;
  endTime: string;
  doctorName: string; // 'همه' یا نام پزشک مشخص
  unitName?: string;
  reason: string;
  createdBy?: string;
}

export interface StaffAttendanceLog {
  id: string;
  staffId: string;
  staffName: string;
  dateKey: string;
  clockIn: string; // HH:MM
  clockOut?: string; // HH:MM
  expectedStart?: string; // HH:MM e.g. 09:00
  expectedEnd?: string; // HH:MM e.g. 18:00
  breakMin?: number;
  lateMinutes?: number;
  overtimeMinutes?: number;
  status: 'present' | 'late' | 'leave' | 'absent';
  note?: string;
}

export interface StocktakeCountLine {
  itemId: string;
  itemName: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  variance: number;
  unitCost: number;
  varianceValue: number;
  note?: string;
}

export interface InventoryStocktakeSession {
  id: string;
  dateKey: string;
  time: string;
  unitScope: string; // 'انبار مرکزی' یا کل
  conductedBy: string;
  totalVarianceValue: number;
  lines: StocktakeCountLine[];
  notes?: string;
}

export type CrmSegmentId =
  | 'inactive_6m'
  | 'overdue_recall'
  | 'debtors'
  | 'incomplete_planned'
  | 'vip_patients';

export interface ClinicCampaignRecord {
  id: string;
  title: string;
  segment: CrmSegmentId;
  dateKey: string;
  time: string;
  targetPatientIds: string[];
  recipientCount: number;
  messageBody: string;
  channel: 'sms' | 'internal';
  estimatedCost: number;
  createdBy: string;
}

export interface ClinicBookingSettings {
  enabled: boolean;
  clinicHeadline?: string;
  slotDurationMin: number;
  advanceDays: number;
  workStartTime: string;
  workEndTime: string;
  allowedServices?: string[];
  requirePhoneOtp?: boolean;
}

export type ReminderRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface CustomReminder {
  id: string;
  title: string;
  notes?: string;
  patientId?: string;
  patientName?: string;
  dueDateKey: string;
  time?: string;
  category: 'appointment' | 'check' | 'installment' | 'lab' | 'implant' | 'inventory';
  priority: 'high' | 'medium' | 'low';
  done: boolean;
  recurrence?: ReminderRecurrence;
  assignedToStaffId?: string;
  assignedToName?: string;
  completedAtKey?: string;
}

export interface AutoclaveLogEntry {
  id: string;
  dateKey: string;
  time: string;
  cycleNumber: string;
  deviceName: string;
  tempC: number;
  pressureBar: number;
  bowieDickPassed: boolean;
  sporeTestDone: boolean;
  sporeTestResult?: 'pending' | 'negative_ok' | 'positive_fail';
  operatorName: string;
  packBarcodes?: string[];
  linkedPatientIds?: string[];
  notes?: string;
}

export interface ClinicSecurityPrefs {
  deletePasswordHash?: string;
  deletePasswordSalt?: string;
  hasDeletePassword?: boolean;
  passwordUpdatedAtIso?: string;
  strictAdminOnlyEdit?: boolean;
  lockPatientFileDelete?: boolean;
  autoBackupBeforeDelete?: boolean;
}

export interface ClinicLetterhead {
  clinicTitle?: string;
  subtitle?: string;
  phone?: string;
  address?: string;
  medicalCouncilCode?: string;
  footerText?: string;
  logoDataUrl?: string;
  stampDataUrl?: string;
  signatureDataUrl?: string;
}

export interface ClinicBankAccount {
  id: string;
  label: string;
  bankName: string;
  kind: 'pos' | 'bank_account' | 'cash_box';
  terminalId?: string;
  merchantId?: string;
  posBridgeProtocol?: 'iran_pcpos_http' | 'serial_local' | 'webhook';
  posBridgeHost?: string; // LAN/localhost agent host e.g. 127.0.0.1:9090 or 192.168.1.50:8080
  cardLast4?: string;
  sheba?: string;
  active?: boolean;
}

export type FinanceAuditAction =
  | 'discount_applied'
  | 'refund_issued'
  | 'payment_edited'
  | 'payment_deleted'
  | 'check_bounced'
  | 'shift_closed';

export interface FinanceAuditEntry {
  id: string;
  dateKey: string;
  time: string;
  staffName: string;
  staffRole: string;
  action: FinanceAuditAction;
  patientName: string;
  title: string;
  amount: number;
  discountPercent?: number;
  reason?: string;
}

export type ReminderCallOutcome =
  | 'no_answer'
  | 'promised_pay'
  | 'booked'
  | 'callback'
  | 'resolved'
  | 'other';

export interface ReminderFollowupLog {
  id: string;
  dateKey: string;
  time: string;
  outcome: ReminderCallOutcome;
  note?: string;
  staffName: string;
}

export type ClinicComplianceCategory =
  | 'license'
  | 'malpractice_insurance'
  | 'equipment_service'
  | 'calibration'
  | 'tax_filing';

export interface ClinicComplianceItem {
  id: string;
  title: string;
  category: ClinicComplianceCategory;
  dueDateKey: string;
  repeatMonths?: number;
  reminderDaysBefore: number;
  provider?: string;
  notes?: string;
}

export type ImplantRadiographyKind = 'cbct' | 'opg';

export interface ImplantRadiographyCheckRecord {
  appointmentId: string;
  appointmentDateKey: string;
  kind: ImplantRadiographyKind;
  status: 'confirmed' | 'postponed';
  confirmedBy?: string;
  confirmedAtKey?: string;
  confirmedAtTime?: string;
  nextFollowupDateKey?: string;
  nextFollowupTime?: string;
  note?: string;
  updatedAtKey?: string;
}

export interface ReminderPrefs {
  checkDaysBefore: number;
  installmentDaysBefore: number;
  appointmentDaysBefore: number;
  labDaysBefore: number;
  implantDaysBefore: number;
  inventoryExpiryDaysBefore?: number;
  insuranceOverdueDays?: number;
  plannedFollowupDays?: number;
  expenseDaysBefore?: number;
  recallDaysBefore?: number;
  quietHoursEnabled?: boolean;
  quietStartHour?: number;
  quietEndHour?: number;
  autoBackupDaily: boolean;
  autoBackupOnChange?: boolean;
  doctorShifts?: DoctorShiftSchedule[];
  autoclaveLogs?: AutoclaveLogEntry[];
  bankAccounts?: ClinicBankAccount[];
  maxSecretaryDiscountPercent?: number;
  financeAuditLogs?: FinanceAuditEntry[];
  lockedFinanceMonths?: string[];
  reminderFollowups?: Record<string, ReminderFollowupLog[]>;
  complianceItems?: ClinicComplianceItem[];
  dismissedReminderIds?: string[];
  snoozedReminders?: Record<string, string>;
  customReminders?: CustomReminder[];
  inventoryMovements?: InventoryMovement[];
  purchaseOrders?: InventoryPurchaseOrder[];
  clinicUnits?: string[];
  intradayBlocks?: DoctorIntradayBlock[];
  staffAttendance?: StaffAttendanceLog[];
  stocktakes?: InventoryStocktakeSession[];
  campaigns?: ClinicCampaignRecord[];
  publicBooking?: ClinicBookingSettings;
  securityLock?: ClinicSecurityPrefs;
  staffPasswordConfiguredIds?: string[];
  letterhead?: ClinicLetterhead;
  /** برندهای ایمپلنت تعریف‌شده توسط کلینیک (مانند F&B) — ذخیره همزمان در ابری و لوکال */
  customImplantBrands?: CustomImplantBrand[];
  /** تعرفه‌های تنظیم‌شده مطب برای قطعات و بیومتریال (پودر استخوان، ممبران، کشیدن همزمان، GBR، روکش...) */
  implantAdjunctPriceOverrides?: Record<
    string,
    { defaultPatientFee: number; defaultLabCost?: number }
  >;
  /** وضعیت پیگیری و تأیید رادیوگرافی‌های اجباری نوبت (CBCT و OPG برای کاشت ایمپلنت و OPG جدید برای هیلینگ) */
  radiographyChecks?: Record<string, ImplantRadiographyCheckRecord>;
  /** برچسب‌های رنگی پرونده‌ها/اسناد — همگام بین همه دستگاه‌های مطب */
  recordColorTags?: Record<string, string>;
  /** لاگ یادآورهای پیامکی ارسال‌شده امروز برای جلوگیری از ارسال تکراری از دو دستگاه */
  sentReminderLog?: { dateKey: string; ids: string[] };
  /** سوابق نسخه‌ها، رادیوگرافی‌ها و گواهی‌های صادرشده هر بیمار — همگام در PostgreSQL */
  rxHistoryByPatient?: Record<string, import('../utils/formSafeguards').PrescriptionHistoryRecord[]>;
}

export interface CustomImplantBrand {
  id: string;
  brand: string;
  country?: string;
  systemModel?: string;
  defaultSize: string;
  availableSizes: string[];
  defaultBarcode?: string;
  /** پیشوندهای بارکد برای شناسایی خودکار حین اسکن زنده (مثلاً 8052741, F&B, FB-) */
  barcodePrefixes: string[];
  defaultRefCode?: string;
  defaultLotNumber?: string;
  defaultFixtureOwnerCost: number;
  defaultSurgeryPatientFee: number;
  defaultCrownPatientFee: number;
  defaultLabCost?: number;
  defaultOsseoMonths?: number;
  createdAt?: string;
}

export interface PatientInsuranceDetail {
  baseInsurer?: string;
  supplementaryInsurer?: string;
  policyNumber?: string;
  referralNumber?: string;
  referralExpiryKey?: string;
  franchisePercent?: number;
  annualCeiling?: number;
}

export interface PatientMedicalChecklist {
  pregnantOrNursing?: boolean;
  hypertension?: boolean;
  diabetes?: boolean;
  heartOrValve?: boolean;
  bloodThinners?: boolean;
  bisphosphonates?: boolean;
  infectiousRisk?: boolean;
  anestheticAllergy?: boolean;
  penicillinAllergy?: boolean;
  asthmaOrEpilepsy?: boolean;
}

export type PatientAttachmentCategory =
  | 'opg'
  | 'pa_rvg'
  | 'cbct'
  | 'before'
  | 'after'
  | 'document'
  | 'other';

export interface PatientAttachment {
  id: string;
  patientId: string;
  patientName: string;
  category: PatientAttachmentCategory;
  title: string;
  toothPalmer?: string;
  dateKey: string;
  dataUrl: string;
  notes?: string;
  createdByEmail?: string;
  createdAtIso: string;
}

export type PatientConsentTemplateId =
  | 'implant'
  | 'surgery'
  | 'endo'
  | 'prostho'
  | 'pediatric'
  | 'general';

export interface PatientConsent {
  id: string;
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
  otpCodeOnce?: string;
  otpVerified?: boolean;
  status: 'pending' | 'signed' | 'expired';
  token?: string;
  trackingCode?: string;
  documentSha256?: string;
  integrityVerified?: boolean;
  publicUrl?: string;
  expiresAtIso?: string;
  createdAtIso: string;
  createdDateKey: string;
  signedAtIso?: string;
  signedDateKey?: string;
  signedTime?: string;
  signingMode?: 'remote_link' | 'in_person';
  signerFullName?: string;
  signerFatherName?: string;
  signerNationalId?: string;
  signerRole?: 'patient' | 'guardian';
  guardianRelation?: string;
  witnessName?: string;
  signatureDataUrl?: string;
  photoDataUrl?: string;
  signerUserAgent?: string;
  signerIpHash?: string;
  checkboxesAccepted?: boolean;
  clinicTitleSnapshot?: string;
  clinicPhoneSnapshot?: string;
}

export interface PrescriptionLine {
  id: string;
  drugName: string;
  dosage: string;
  quantity: string;
  instructions: string;
}

export type PatientTagId =
  | 'vip'
  | 'prepay_required'
  | 'dental_phobia'
  | 'high_risk'
  | 'frequent_cancel'
  | 'ortho_longterm';

export interface PatientIntakeLink {
  id: string;
  token: string;
  publicUrl?: string;
  mode: 'new_patient' | 'update_existing';
  patientId?: string;
  patientName?: string;
  patientPhone?: string;
  status: 'pending' | 'submitted' | 'expired';
  expiresAtIso: string;
  createdAtIso: string;
  submittedAtIso?: string;
  submittedPatientId?: string;
}

export type ToothSurfaceKey = 'M' | 'O' | 'D' | 'B' | 'L';

export type ToothSurfaceCondition =
  | 'healthy'
  | 'caries'
  | 'composite'
  | 'amalgam'
  | 'crown'
  | 'temp'
  | 'sealant';

export type ToothSurfaceMap = Record<string, Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>>>;

export interface EndoCanalRecord {
  id?: string;
  canalName: string; // e.g., MB, MB2, ML, DB, DL, P, Single
  workingLengthMm?: number;
  referencePoint?: string; // e.g., MB cusp, Incisal edge
  mafSize?: string; // e.g., 25 / .06, 30 / .04
  obturationSize?: string; // e.g., 25 / .06 GP
  note?: string;
}

export interface ToothEndoRecord {
  toothPalmer: string;
  diagnosis?: string;
  vitalityTest?: string;
  canals: EndoCanalRecord[];
  irrigant?: string;
  medicament?: string;
  obturationMethod?: string;
  sealer?: string;
  apexLocatorUsed?: boolean;
  xrayConfirmed?: boolean;
  sessionCount?: number;
  obturationDateKey?: string;
  doctorName?: string;
  notes?: string;
  updatedAtKey?: string;
}

export type MedicalHistoryStatus =
  | 'not_collected'
  | 'confirmed_none'
  | 'has_history'
  | 'needs_doctor_review';

export interface Patient {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  secondaryPhone?: string;
  idType?: 'iranian' | 'foreign' | 'infant';
  gender?: 'male' | 'female';
  nationalId: string;
  birthYear: string;
  birthMonth?: number;
  birthDay?: number;
  bloodGroup?: string;
  insurance?: string;
  insuranceDetail?: PatientInsuranceDetail;
  medicalAlerts: string;
  medicalHistoryStatus?: MedicalHistoryStatus;
  medicalChecklist?: PatientMedicalChecklist;
  medications?: string;
  address?: string;
  referralSource?: string;
  referrerName?: string;
  familyHeadId?: string;
  familyHeadName?: string;
  familyRelation?: string;
  recallDateKey?: string;
  recallMonths?: number;
  toothStatuses?: Record<string, string>;
  toothSurfaceMap?: ToothSurfaceMap;
  endoRecords?: Record<string, ToothEndoRecord>;
  tags?: PatientTagId[];
  lastIntakeAtIso?: string;
  notes: string;
  createdByUid: string;
  archivedAt?: string;
}

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  doctorName: string;
  unitName?: string;
  dateKey: string;
  time: string;
  durationMin: number;
  reason: string;
  toothPalmer?: string;
  sessionStep?: string;
  estimatedCost?: number;
  status:
    | 'scheduled'
    | 'confirmed'
    | 'arrived'
    | 'in_progress'
    | 'completed'
    | 'cancelled'
    | 'no_show'
    | 'waitlist';
  reminderDaysBefore: number;
  notes: string;
  recordedById?: string;
  recordedByName?: string;
  recordedByRole?: string;
}

export interface TreatmentServiceLine {
  id: string;
  title: string;
  toothPalmer: string;
  price: number;
  note?: string;
}

export interface TreatmentConsumableUsage {
  itemId: string;
  itemName: string;
  quantity: number;
  unit: string;
  lotNumber?: string;
  unitCost?: number;
}

export interface Treatment {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  toothPalmer: string;
  serviceId: string;
  title: string;
  diagnosis?: string;
  treatmentPlan?: string;
  planScenario?: 'essential' | 'recommended' | 'cosmetic';
  serviceItems?: TreatmentServiceLine[];
  basePrice: number;
  discount: number;
  finalPrice: number;
  paidAmount: number;
  labCost: number;
  insuranceShare?: number;
  insuranceClaimStatus?: 'none' | 'pending' | 'submitted' | 'settled' | 'rejected';
  insurancePaidAmount?: number;
  insuranceDeduction?: number;
  insuranceBatchCode?: string;
  insuranceSettledDateKey?: string;
  materialCost?: number;
  otherCost?: number;
  consumedInventory?: TreatmentConsumableUsage[];
  surfaceConditions?: Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>>;
  endoSnapshot?: ToothEndoRecord;
  dateKey: string;
  status: 'planned' | 'in_progress' | 'completed';
  paymentMethod?: 'pos' | 'transfer' | 'cash' | 'card';
  priceLocked: boolean;
  notes: string;
  recordedById?: string;
  recordedByName?: string;
  recordedByRole?: string;
  recordedAtIso?: string;
}

export type LabStage = 'impression' | 'sent' | 'try_in' | 'received' | 'delivered';

export interface LabStageHistoryEntry {
  stage: LabStage;
  subStepLabel?: string;
  dateKey: string;
  time?: string;
  verifiedBy?: string;
  handoverCode?: string;
  courierSmsSent?: boolean;
  note?: string;
  isRemake?: boolean;
}

export interface LabOrder {
  id: string;
  patientId: string;
  patientName: string;
  toothPalmer: string;
  doctorName: string;
  labName: string;
  labType: 'fixed' | 'mobile';
  workType: string;
  material?: string;
  shade: string;
  shadeSystem?: string;
  translucency?: string;
  gumShade?: string;
  unitCount?: number;
  pipelineId?: string;
  subStepIndex?: number;
  trackingCode?: string;
  sendDateKey: string;
  dueDateKey: string;
  receivedDateKey: string;
  /** هزینه ساخت لابراتوار (تسویه مطب با لب و کسر در فرمول پزشک) */
  cost: number;
  /** تعرفه پروتز برای بیمار (دریافتی از بیمار — کاملاً مجزا از هزینه لب) */
  patientCharge?: number;
  /** مبلغ دریافتی از بیمار بابت پروتز */
  patientPaidAmount?: number;
  stage: LabStage;
  reminderDaysBefore: number;
  paymentStatus?: 'unpaid' | 'paid';
  paidDateKey?: string;
  linkedFinancialId?: string;
  linkedTreatmentId?: string;
  remakeCount?: number;
  remakeReason?: string;
  courierName?: string;
  courierPhone?: string;
  handoverPin?: string;
  courierSmsSentAt?: string;
  courierSmsCount?: number;
  stageHistory?: LabStageHistoryEntry[];
  notes: string;
}

export type ImplantStage =
  | 'planned'
  | 'surgery'
  | 'osseointegration'
  | 'healing'
  | 'impression'
  | 'lab'
  | 'delivered';

export type ImplantSurgeryCategory =
  | 'fixture_surgery'
  | 'immediate_extraction'
  | 'wisdom_surgery'
  | 'ridge_split'
  | 'sinus_lift'
  | 'bone_graft'
  | 'membrane'
  | 'block_graft'
  | 'gbr_block'
  | 'soft_tissue'
  | 'healing_stage'
  | 'healing_uncover'
  | 'prosthetic_stage'
  | 'prosthetic_crown'
  | 'custom'
  | 'other';

export type ImplantCollaboratorMode = 'formula' | 'fixed' | 'percent';

export type ImplantCollaboratorRole =
  | 'lead_surgeon'
  | 'assistant'
  | 'co_surgeon'
  | 'prosthodontist'
  | 'other';

export interface ImplantDoctorShareAllocation {
  id: string;
  doctorName: string;
  role: ImplantCollaboratorRole;
  /**
   * - 'formula': طبق فرمول استاندارد قرارداد پزشک در سیستم
   * - 'fixed': دستمزد ثابت توافقی (مبلغ تومان برای همین ردیف/جراحی)
   * - 'percent': درصد دلخواه از خالص این مرحله پس از کسر لابراتوار
   */
  mode: ImplantCollaboratorMode;
  /** فقط وقتی mode === 'percent' استفاده می‌شود (۰ تا ۱۰۰) */
  percent?: number;
  /** فقط وقتی mode === 'fixed' استفاده می‌شود (تومان) */
  fixedAmount?: number;
}

export interface ImplantSurgeryItem {
  id: string;
  presetId?: string;
  category: ImplantSurgeryCategory;
  title: string;
  brandOrSpec?: string;
  brandOrDetail?: string;
  quantity?: number;
  unit?: string;
  /** تعرفه بیمار بابت این جراحی/آیتم (دستی قابل تغییر — پس از کسر تخفیف) */
  patientFee: number;
  /** تعرفه پایه پیش از تخفیف (برای مواردی مثل کشیدن همزمان با تخفیف یا رایگان) */
  originalFee?: number;
  /** مبلغ تخفیف اعمال‌شده روی این آیتم (۰ تا originalFee) */
  discountAmount?: number;
  /** آیا این مرحله داخل پکیج صفر تا صد ایمپلنت (فیکسچر + هیلینگ + اباتمنت) لحاظ شده است؟ */
  includedInPackage?: boolean;
  /** هزینه خرید فیکسچر که ۱۰۰٪ با مطب/مالک است (فقط روی ردیف فیکسچر؛ روی جراحی‌های جانبی ۰ است) */
  materialOwnerCost: number;
  /** هزینه لابراتوار مرتبط با این مرحله (مثلاً روکش ایمپلنت) */
  labCost?: number;
  /** پزشک انجام‌دهنده این جراحی/مرحله (ممکن است با پزشک مراحل دیگر متفاوت باشد) */
  doctorName: string;
  /** دستمزد ثابت اختیاری پزشک برای این جراحی (اگر مدل پزشک ثابت یا توافقی باشد) */
  fixedDoctorFeeOverride?: number;
  /** مشارکت چند پزشک (تا ۳+ پزشک) روی همین جراحی/مرحله با امکان ترکیب فرمولی و دستمزدی */
  doctorAllocations?: ImplantDoctorShareAllocation[];
  dateKey: string;
  stageTag?: ImplantStage;
  stage?: ImplantStage;
  /** آیا این جراحی/مرحله عملاً انجام شده است؟ (مبنای محاسبه کارکرد پزشک فقط کارهای انجام‌شده است) */
  done?: boolean;
  note?: string;
}

export interface ImplantSessionPayment {
  id: string;
  stageTag?: ImplantStage;
  stage?: ImplantStage;
  sessionTitle?: string;
  amount: number;
  dateKey: string;
  paymentMethod?: 'card' | 'cash' | 'transfer' | 'pos';
  method?: 'card' | 'cash' | 'transfer' | 'pos';
  doctorName: string;
  linkedFinancialId?: string;
  note?: string;
}

export interface ImplantStageHistoryEntry {
  stage: ImplantStage;
  dateKey: string;
  doctorName: string;
  note?: string;
}

export interface ImplantPreOpChecklist {
  cbctVerified?: boolean;
  cbctBoneVerified?: boolean;
  boneWidthHeightMm?: string;
  nerveSinusSafe?: boolean;
  nerveSinusClearance?: boolean;
  anticoagulantChecked?: boolean;
  glycemicControlled?: boolean;
  diabetesHbA1cControlled?: boolean;
  antibioticProphylaxis?: boolean;
  prophylacticAntibiotic?: boolean;
}

export interface ImplantExtraUnit {
  id: string;
  toothPalmer: string;
  brand?: string;
  implantSize: string;
  fixtureBarcode?: string;
  fixtureRefCode?: string;
  fixtureLotNumber?: string;
  fixtureOwnerCost: number;
  surgeryFee?: number;
  doctorName?: string;
  surgeryDateKey?: string;
  healingDateKey?: string;
  deliveryDateKey?: string;
}

export interface ImplantCase {
  id: string;
  patientId: string;
  patientName: string;
  toothPalmer: string;
  doctorName: string;
  brand: string;
  implantSize?: string;
  /** بارکد فیکسچر ایمپلنت (GS1 / UDI / EAN-13 / Code-128) */
  fixtureBarcode?: string;
  /** کد رفرنس کاتالوگ فیکسچر (REF) */
  fixtureRefCode?: string;
  /** شماره سری ساخت فیکسچر (LOT) */
  fixtureLotNumber?: string;
  /** تاریخ انقضای فیکسچر روی جعبه */
  fixtureExpiryKey?: string;
  /** آیا فیکسچر پس از کاشت با اسکن بارکد ثبت خروجی شده و از انبار کسر شده است؟ */
  barcodeCheckedOut?: boolean;
  barcodeCheckedOutAt?: string;
  barcodeCheckedOutBy?: string;
  linkedInventoryId?: string;
  /** ۱. پارامترهای اتاق جراحی و ثبات اولیه */
  boneDensity?: 'D1' | 'D2' | 'D3' | 'D4';
  insertionTorqueNcm?: number;
  isqValue?: number;
  loadingProtocol?:
    | 'two_stage'
    | 'one_stage'
    | 'one_stage_healing'
    | 'immediate_load'
    | 'immediate_loading';
  sutureRemovalDateKey?: string;
  sutureRemoved?: boolean;
  /** ۲. قطعات پروتزی، سایز هیلینگ، روش قالب‌گیری و اتصال به ماژول لابراتوار */
  healingCuffSpec?: string;
  impressionTechnique?: 'open_tray' | 'closed_tray' | 'digital_scan' | 'digital_scan_body';
  crownRetentionType?: 'screw_retained' | 'cement_retained';
  linkedLabOrderId?: string;
  /** ۳. کاشت چندواحدی همزمان و بریج ایمپلنت */
  bridgeSpanTeeth?: string;
  extraUnits?: ImplantExtraUnit[];
  /** ۴. مدیریت عدم جوش‌خوردن (شکست ایمپلنت) و گارانتی تعویض فیکسچر */
  warrantyStatus?: 'active' | 'failed_warranty_claim' | 'reimplanted_warranty';
  failureReason?: string;
  failureDateKey?: string;
  replacedFixtureBarcode?: string;
  replacedFixtureLot?: string;
  reimplantDateKey?: string;
  /** ۶. چک‌لیست کلینیکی و CBCT قبل از جراحی */
  preOpChecklist?: ImplantPreOpChecklist;
  surgeryDateKey: string;
  healingDateKey: string;
  impressionDateKey: string;
  labOrderDateKey: string;
  deliveryDateKey: string;
  /** جمع کل هزینه بیمار (جراحی کاشت + کشیدن همزمان/GBR/سینوس‌لیفت/پودر/ممبران/گرفت + هیلینگ + روکش) */
  totalCost?: number;
  /** مجموع دریافتی‌های جلسات از بیمار */
  paidAmount?: number;
  /** هزینه خرید فیکسچر که ۱۰۰٪ بر عهده مطب/مالک (مهدی امیری) است و از کارکرد پزشک کسر نمی‌شود */
  fixtureCost?: number;
  /** هزینه لابراتوار روکش ایمپلنت (در مرحله قالب‌گیری/روکش در فرمول پزشک مرحله پروتز لحاظ می‌شود) */
  labCost?: number;
  labName?: string;
  /** پروتکل جوش‌خوردن (مثلاً ۳ ماهه فک پایین یا ۴ ماهه فک بالا یا ۶ ماهه سینوس‌لیفت) */
  osseoMonths?: number;
  protocolId?: string;
  abutmentType?: string;
  crownMaterial?: string;
  crownShade?: string;
  /** پزشک اختصاصی هر مرحله (جراحی، سینوس‌لیفت/جوش‌خوردن، هیلینگ، قالب‌گیری، روکش) */
  stageDoctors?: Partial<Record<ImplantStage, string>>;
  /** ریز جراحی‌ها و بیومواد (فیکسچر، کشیدن همزمان، GBR، سینوس‌لیفت، پودر استخوان، ممبران، گرفت، هیلینگ، روکش) با مبلغ دستی و پزشک مجزا */
  surgeryItems?: ImplantSurgeryItem[];
  /** لیست دریافتی‌های هر جلسه از بیمار */
  sessionPayments?: ImplantSessionPayment[];
  /** تاریخچه تغییر مراحل */
  stageHistory?: ImplantStageHistoryEntry[];
  /** آیا چند ایمپلنت همزمان در یک پرونده مالی جمعی ثبت شده‌اند؟ (پیش‌فرض بله) */
  consolidatedSessionBilling?: boolean;
  /** آیا روکش ایمپلنت جدا از پکیج ۰ تا ۱۰۰ (فیکسچر + هیلینگ + اباتمنت) قیمت‌گذاری می‌شود؟ (پیش‌فرض بله) */
  crownPricedSeparately?: boolean;
  stage: ImplantStage;
  reminderDaysBefore: number;
  notes: string;
}

export type FinancialCheckStage = 'before_work' | 'during_work' | 'on_account' | 'settlement';

export type FinancialSubType =
  | 'standard'
  | 'refund'
  | 'adjustment_debit'
  | 'adjustment_credit'
  | 'credit_deposit'
  | 'credit_usage'
  | 'insurance_settlement'
  | 'shift_close'
  | 'payroll'
  | 'doctor_payout'
  | 'lab_payment'
  | 'pos_transfer';

export type ClinicExpenseCategory =
  | 'rent'
  | 'materials'
  | 'payroll'
  | 'lab'
  | 'utilities'
  | 'equipment'
  | 'tax_insurance'
  | 'other';

export type SayadiCheckStatus =
  | 'unregistered'
  | 'registered'
  | 'confirmed'
  | 'deposited'
  | 'cleared'
  | 'bounced'
  | 'replaced';

export interface InstallmentAllocationEntry {
  installmentId: string;
  dueDateKey: string;
  appliedAmount: number;
  remainingAfter: number;
  statusAfter: 'pending' | 'paid';
}

export interface FinancialItem {
  id: string;
  patientId: string;
  patientName: string;
  doctorName: string;
  toothPalmer: string;
  kind: 'installment' | 'check' | 'guarantee_check' | 'payment' | 'promissory_note' | 'expense';
  subType?: FinancialSubType;
  title: string;
  amount: number;
  issueDateKey?: string;
  dueDateKey: string;
  occurredAtIso?: string;
  occurredTime?: string;
  status: 'pending' | 'paid' | 'bounced' | 'returned';
  paymentMethod?: 'card' | 'cash' | 'transfer' | 'pos';
  bankAccountId?: string;
  bankAccountName?: string;
  transferToAccount?: string;
  transferRef?: string;
  bankName: string;
  checkNumber: string;
  checkStage?: FinancialCheckStage;
  sayadiId?: string;
  sayadiStatus?: SayadiCheckStatus;
  depositedBank?: string;
  bounceReason?: string;
  replacedByCheckId?: string;
  isOnAccount?: boolean;
  endorsedTo?: string;
  spentDateKey?: string;
  backedTotalAmount?: number;
  guaranteeCheckId?: string;
  guarantorName?: string;
  guarantorPhone?: string;
  installmentTotalCount?: number;
  installmentPaidCount?: number;
  lastInstallmentReceiptId?: string;
  receiptForInstallmentId?: string;
  installmentAmountEach?: number;
  installmentPlanId?: string;
  installmentAllocatedAmount?: number;
  planId?: string;
  planAllocations?: InstallmentAllocationEntry[];
  excessCreditAmount?: number;
  currencyUnit?: 'TOMAN';
  expenseCategory?: ClinicExpenseCategory;
  isRecurringExpense?: boolean;
  recurringDay?: number;
  staffMemberId?: string;
  payrollMonthKey?: string;
  refundReason?: string;
  linkedTreatmentId?: string;
  linkedLabOrderId?: string;
  linkedPurchaseOrderId?: string;
  vendorName?: string;
  shiftName?: string;
  shiftHandoverTo?: string;
  shiftPosTotal?: number;
  shiftTransferTotal?: number;
  shiftCashTotal?: number;
  shiftCheckTotal?: number;
  shiftRefundTotal?: number;
  shiftExpenseCashTotal?: number;
  shiftExpectedCash?: number;
  shiftCountedCash?: number;
  shiftVariance?: number;
  receiptPhotoDataUrl?: string;
  reminderDaysBefore: number;
  notes: string;
  recordedById?: string;
  recordedByName?: string;
  recordedByRole?: string;
}

export interface InventoryLotBatch {
  id: string;
  lotNumber: string;
  expiryKey: string;
  quantity: number;
  unitCost?: number;
  receivedDateKey?: string;
  unitLocation?: string;
  unitName?: string;
}

export type InventoryMovementType =
  | 'in_purchase'
  | 'out_treatment'
  | 'out_implant'
  | 'transfer'
  | 'adjust'
  | 'waste_expired';

export interface InventoryMovement {
  id: string;
  dateKey: string;
  time: string;
  itemId: string;
  itemName: string;
  type: InventoryMovementType;
  quantityDelta: number;
  balanceBefore?: number;
  balanceAfter?: number;
  unit?: string;
  unitName?: string;
  targetUnitName?: string;
  lotNumber?: string;
  expiryKey?: string;
  fromUnit?: string;
  toUnit?: string;
  patientId?: string;
  patientName?: string;
  treatmentId?: string;
  supplierName?: string;
  invoiceNumber?: string;
  staffName: string;
  unitCost?: number;
  reason?: string;
  note?: string;
}

export interface PurchaseOrderLine {
  id: string;
  itemId?: string;
  inventoryItemId?: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  lotNumber?: string;
  expiryKey?: string;
}

export interface InventoryPurchaseOrder {
  id: string;
  orderNumber: string;
  supplier?: string;
  supplierName?: string;
  createdDateKey: string;
  expectedDateKey?: string;
  receivedDateKey?: string;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  lines: PurchaseOrderLine[];
  totalAmount: number;
  linkedExpenseId?: string;
  notes?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  minQuantity: number;
  unit: string;
  expiryKey: string;
  supplier: string;
  location?: string;
  barcode?: string;
  refCode?: string;
  lotNumber?: string;
  brand?: string;
  sizeSpec?: string;
  packSize?: number;
  baseUnitName?: string;
  unitCost?: number;
  lots?: InventoryLotBatch[];
  unitStock?: Record<string, number>;
}

export interface ClinicMessage {
  id: string;
  targetName: string;
  targetPhone: string;
  category: 'sms' | 'campaign' | 'reminder';
  title: string;
  body: string;
  sentDateKey: string;
  sentTime?: string;
  senderName?: string;
  priority?: 'urgent' | 'important' | 'normal';
  read?: boolean;
  status: 'draft' | 'sent' | 'scheduled';
}

export interface ClinicBackup {
  id: string;
  label: string;
  jalaliDateKey: string;
  jalaliTime: string;
  createdBy: string;
  summary: string;
  driveFileId?: string;
  payloadJson: string;
  captureSource?: 'local_state' | 'server_full';
  serverConfirmed?: boolean;
  localVerified?: boolean;
}

export interface AutoBackupStatus {
  enabled: boolean;
  local: {
    ok: boolean;
    lastAtIso: string | null;
    count: number;
    error?: string;
  };
  cloud: {
    ok: boolean;
    lastAtIso: string | null;
    lastLabel?: string | null;
    lastSummary?: string | null;
    totalBackups: number;
    autoSaveCount: number;
    lastDailyDateKey?: string | null;
    inFlight?: boolean;
    pending?: boolean;
    error?: string;
  };
  drive: {
    connected: boolean;
    syncing: boolean;
    pending: boolean;
    lastAtIso: string | null;
    lastFileName?: string | null;
    error?: string;
  };
}

export interface ClinicSnapshotPayload {
  clinicName: string;
  services: ServiceCatalogItem[];
  labs: LabCatalogItem[];
  reminderPrefs: ReminderPrefs;
  staff: StaffMember[];
  patients: Patient[];
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  messages: ClinicMessage[];
  customReminders?: CustomReminder[];
  archivedPatientsRaw?: Array<Record<string, unknown>>;
  patientAttachmentsRaw?: Array<Record<string, unknown>>;
  patientConsentsRaw?: Array<Record<string, unknown>>;
  ledgerEntriesRaw?: Array<Record<string, unknown>>;
  taxInvoicesRaw?: Array<Record<string, unknown>>;
  patientIntakesRaw?: Array<Record<string, unknown>>;
  smsOptOutsRaw?: Array<Record<string, unknown>>;
  dsarRequestsRaw?: Array<Record<string, unknown>>;
  storageObjectsRaw?: Array<Record<string, unknown>>;
  auditHashChainRaw?: Array<Record<string, unknown>>;
}

export interface ClinicNotification {
  id: string;
  category: 'check' | 'installment' | 'appointment' | 'lab' | 'implant' | 'inventory';
  title: string;
  subtitle: string;
  dueDateKey: string;
  triggerDateKey?: string;
  reminderDaysBefore?: number;
  daysLeft: number;
  urgency: 'urgent' | 'soon' | 'normal';
  targetModule: ModuleId;
  patientId?: string;
  patientName?: string;
  patientPhone?: string;
  doctorName?: string;
  unitName?: string;
  toothPalmer?: string;
  procedureTag?: string;
  amount?: number;
  isCustom?: boolean;
  customReminderId?: string;
  time?: string;
  assignedToStaffId?: string;
  assignedToName?: string;
  recurrence?: ReminderRecurrence;
  subBadge?: string;
  radiographyKind?: ImplantRadiographyKind;
  appointmentId?: string;
}

// ==================== MINADENTAL SMART ASSISTANT PREVIEW TYPES ====================

export type AiActionKind =
  | 'appointment'
  | 'financial'
  | 'treatment'
  | 'patient'
  | 'reminder'
  | 'labOrder'
  | 'implant'
  | 'inventory'
  | 'sms';

export interface AiMatchedPatientCandidate {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
}

export interface AiActionProposalBase {
  id: string;
  kind: AiActionKind;
  title: string;
  summary: string;
  warnings: string[];
  permissionsOk: boolean;
  permissionError?: string;
  patientMissing?: boolean;
  matchedPatientCandidates?: AiMatchedPatientCandidate[];
}

export interface AiAppointmentProposal extends AiActionProposalBase {
  kind: 'appointment';
  payload: {
    patientId: string;
    patientName: string;
    patientPhone: string;
    doctorName: string;
    unitName: string;
    dateKey: string;
    time: string;
    durationMin: number;
    reason: string;
    toothPalmer?: string;
    estimatedCost?: number;
    notes: string;
  };
}

export interface AiFinancialProposal extends AiActionProposalBase {
  kind: 'financial';
  payload: {
    patientId: string;
    patientName: string;
    doctorName: string;
    toothPalmer: string;
    financialKind: FinancialItem['kind'];
    title: string;
    amount: number;
    issueDateKey: string;
    dueDateKey: string;
    status: FinancialItem['status'];
    paymentMethod?: FinancialItem['paymentMethod'];
    bankName: string;
    checkNumber: string;
    sayadiId?: string;
    sayadiStatus?: FinancialItem['sayadiStatus'];
    checkStage?: FinancialItem['checkStage'];
    guarantorName?: string;
    guarantorPhone?: string;
    installmentTotalCount?: number;
    reminderDaysBefore: number;
    notes: string;
  };
}

export interface AiTreatmentProposal extends AiActionProposalBase {
  kind: 'treatment';
  payload: {
    patientId: string;
    patientName: string;
    doctorId: string;
    doctorName: string;
    toothPalmer: string;
    serviceId: string;
    title: string;
    diagnosis?: string;
    basePrice: number;
    discount: number;
    labCost: number;
    paidAmount: number;
    dateKey: string;
    status: Treatment['status'];
    notes: string;
  };
}

export interface AiPatientProposal extends AiActionProposalBase {
  kind: 'patient';
  payload: {
    fullName: string;
    phone: string;
    nationalId: string;
    birthYear: string;
    insurance?: string;
    medicalAlerts: string;
    notes: string;
  };
}

export interface AiReminderProposal extends AiActionProposalBase {
  kind: 'reminder';
  payload: {
    title: string;
    patientId?: string;
    patientName?: string;
    dueDateKey: string;
    time?: string;
    category: CustomReminder['category'];
    priority: CustomReminder['priority'];
    notes?: string;
  };
}

export interface AiLabOrderProposal extends AiActionProposalBase {
  kind: 'labOrder';
  payload: {
    patientId: string;
    patientName: string;
    toothPalmer: string;
    doctorName: string;
    labName: string;
    labType: 'fixed' | 'mobile';
    workType: string;
    shade: string;
    sendDateKey: string;
    dueDateKey: string;
    cost: number;
    patientCharge?: number;
    notes: string;
  };
}

export interface AiImplantProposal extends AiActionProposalBase {
  kind: 'implant';
  payload: {
    patientId: string;
    patientName: string;
    toothPalmer: string;
    doctorName: string;
    brand: string;
    implantSize?: string;
    surgeryDateKey: string;
    osseoMonths?: number;
    totalCost?: number;
    notes: string;
  };
}

export interface AiInventoryProposal extends AiActionProposalBase {
  kind: 'inventory';
  payload: {
    itemId?: string;
    itemName: string;
    action: 'in_purchase' | 'out_treatment' | 'adjust';
    quantityDelta: number;
    unit: string;
    lotNumber?: string;
    expiryKey?: string;
    unitCost?: number;
    supplier?: string;
    note?: string;
  };
}

export interface AiSmsProposal extends AiActionProposalBase {
  kind: 'sms';
  payload: {
    patientId?: string;
    targetName: string;
    targetPhone: string;
    title: string;
    body: string;
  };
}

export type AiActionProposal =
  | AiAppointmentProposal
  | AiFinancialProposal
  | AiTreatmentProposal
  | AiPatientProposal
  | AiReminderProposal
  | AiLabOrderProposal
  | AiImplantProposal
  | AiInventoryProposal
  | AiSmsProposal;

export interface AiAgentResponse {
  ok: boolean;
  reply: string;
  proposals: AiActionProposal[];
  modelUsed?: string;
  error?: string;
}

export interface AiVisionResponse {
  ok: boolean;
  analysisType: 'radiography' | 'check_ocr' | 'invoice_ocr';
  reply: string;
  proposals: AiActionProposal[];
  error?: string;
}

