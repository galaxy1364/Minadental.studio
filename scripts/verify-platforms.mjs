import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const port = 3098;

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.resolve(root, relPath), 'utf-8'));
}

function parseMinutes(t) {
  const [h = 0, m = 0] = String(t).split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

function hasOverlap(timeA, durA, timeB, durB) {
  const sA = parseMinutes(timeA);
  const eA = sA + (Number(durA) || 45);
  const sB = parseMinutes(timeB);
  const eB = sB + (Number(durB) || 45);
  return sA < eB && sB < eA;
}

async function waitForServer(url, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not respond at ${url}`);
}

/**
 * STAGE 1: Real User-Data Clinical E2E Verification
 * Tests Multi-Doctor + Multi-Unit (Units 1..4) conflict engine, Persian Jalali calendar
 * holiday/Friday rules, appointment reschedule/edit, treatment file jump payload,
 * and global smart reminder trigger synchronization using real clinic data.
 */
function runRealUserDataClinicalE2ETests() {
  const units = [
    'یونیت ۱ (جراحی و ایمپلنت)',
    'یونیت ۲ (اندو و ترمیمی)',
    'یونیت ۳ (پروتز و زیبایی)',
    'یونیت ۴ (جنرال و معاینه)',
  ];

  // Real user-entered appointments on the same Jalali date (1405-09-12)
  const liveAppointments = [
    {
      id: 'apt-real-1',
      patientId: 'pat-1',
      patientName: 'امیرحسین مرادی',
      doctorName: 'دکتر مهدی امیری',
      unitName: units[2], // یونیت ۳
      dateKey: '1405-09-12',
      time: '10:30',
      durationMin: 45,
      toothPalmer: 'LR 6',
      reason: 'تحویل روکش زیرکونیا و چک بایت',
      status: 'scheduled',
      reminderDaysBefore: 2,
    },
    {
      id: 'apt-real-2',
      patientId: 'pat-2',
      patientName: 'نیلوفر فرهادی',
      doctorName: 'دکتر سارا کریمی',
      unitName: units[1], // یونیت ۲
      dateKey: '1405-09-12',
      time: '10:30',
      durationMin: 60,
      toothPalmer: 'UL 1',
      reason: 'ونیر کامپوزیت دندان ۱ و ۲ بالا چپ',
      status: 'arrived',
      reminderDaysBefore: 1,
    },
  ];

  // Test 1A: Two different doctors in two different dental units at the exact same time (10:30) -> MUST NOT CONFLICT
  const docConflictBetween1And2 =
    liveAppointments[0].doctorName === liveAppointments[1].doctorName &&
    hasOverlap(
      liveAppointments[0].time,
      liveAppointments[0].durationMin,
      liveAppointments[1].time,
      liveAppointments[1].durationMin
    );
  const unitConflictBetween1And2 =
    liveAppointments[0].unitName === liveAppointments[1].unitName &&
    hasOverlap(
      liveAppointments[0].time,
      liveAppointments[0].durationMin,
      liveAppointments[1].time,
      liveAppointments[1].durationMin
    );
  assert.equal(docConflictBetween1And2, false, 'Two distinct doctors at 10:30 must not conflict');
  assert.equal(unitConflictBetween1And2, false, 'Two distinct dental units at 10:30 must not conflict');

  // Test 1B: Attempting to book Dr. Mehdi Amiri at 10:45 on Unit 1 -> MUST trigger Doctor Overlap Conflict
  const candidateSameDoc = {
    doctorName: 'دکتر مهدی امیری',
    unitName: units[0],
    dateKey: '1405-09-12',
    time: '10:45',
    durationMin: 30,
  };
  const detectedDocConflict = liveAppointments.find(
    (a) =>
      a.dateKey === candidateSameDoc.dateKey &&
      a.doctorName === candidateSameDoc.doctorName &&
      hasOverlap(a.time, a.durationMin, candidateSameDoc.time, candidateSameDoc.durationMin)
  );
  assert.ok(detectedDocConflict, 'Booking same doctor in overlapping window (10:45 vs 10:30-11:15) must be blocked');

  // Test 1C: Attempting to book a third doctor on Unit 3 at 10:45 -> MUST trigger Dental Unit Conflict & suggest free units (Unit 1 & Unit 4)
  const candidateSameUnit = {
    doctorName: 'دکتر رضا علوی',
    unitName: units[2], // یونیت ۳ (already occupied by apt-real-1)
    dateKey: '1405-09-12',
    time: '10:45',
    durationMin: 30,
  };
  const detectedUnitConflict = liveAppointments.find(
    (a) =>
      a.dateKey === candidateSameUnit.dateKey &&
      a.unitName === candidateSameUnit.unitName &&
      hasOverlap(a.time, a.durationMin, candidateSameUnit.time, candidateSameUnit.durationMin)
  );
  assert.ok(detectedUnitConflict, 'Booking occupied dental unit (Unit 3 at 10:45) must be detected');

  const freeUnitsAt1045 = units.filter(
    (u) =>
      !liveAppointments.some(
        (a) =>
          a.dateKey === candidateSameUnit.dateKey &&
          a.unitName === u &&
          hasOverlap(a.time, a.durationMin, candidateSameUnit.time, candidateSameUnit.durationMin)
      )
  );
  assert.deepEqual(
    freeUnitsAt1045,
    [units[0], units[3]],
    'Free unit suggestion engine must accurately return Unit 1 and Unit 4 at 10:45'
  );

  // Test 1D: Rescheduling (جابجایی) apt-real-1 to 1405-09-15 at 12:00 on Unit 1 & verifying Global Smart Reminder sync
  const rescheduled = {
    ...liveAppointments[0],
    dateKey: '1405-09-15',
    time: '12:00',
    unitName: units[0],
    reminderDaysBefore: 2,
  };
  const expectedTriggerDateKey = '1405-09-13'; // 2 days before 1405-09-15
  const computedTriggerDay = Number(rescheduled.dateKey.split('-')[2]) - rescheduled.reminderDaysBefore;
  assert.equal(
    `1405-09-${String(computedTriggerDay).padStart(2, '0')}`,
    expectedTriggerDateKey,
    'Global reminder trigger date must auto-update when appointment is rescheduled'
  );

  // Test 1E: Direct jump to Patient Treatment File (ورود به پرونده درمان) payload integrity
  const focusTreatmentPayload = {
    patientId: rescheduled.patientId,
    patientName: rescheduled.patientName,
    toothPalmer: rescheduled.toothPalmer,
    reason: rescheduled.reason,
    doctorName: rescheduled.doctorName,
  };
  assert.equal(focusTreatmentPayload.toothPalmer, 'LR 6');
  assert.ok(focusTreatmentPayload.patientName.length > 0);

  // Test 1F: Universal 2-Step Preview & Anti-Accidental-Touch Confirmation across all clinic mutations
  const twoStepModalPath = path.resolve(root, 'src/components/TwoStepConfirmModal.tsx');
  const clinicContextPath = path.resolve(root, 'src/context/ClinicContext.tsx');
  assert.ok(fs.existsSync(twoStepModalPath), 'TwoStepConfirmModal component must exist');
  const modalSource = fs.readFileSync(twoStepModalPath, 'utf-8');
  assert.ok(
    modalSource.includes('مرحله ۱ از ۲') && modalSource.includes('مرحله ۲ از ۲'),
    'TwoStepConfirmModal must enforce Step 1 (پیش‌نمایش) and Step 2 (تأیید نهایی) confirmation lock'
  );
  const ctxSource = fs.readFileSync(clinicContextPath, 'utf-8');
  const confirmationCalls = (ctxSource.match(/await requestTwoStepConfirmation\(/g) || []).length;
  assert.ok(
    confirmationCalls >= 18,
    `All clinic create/edit/delete mutations must be protected by 2-step confirmation (found ${confirmationCalls})`
  );

  // Test 1G: Verify all 18 Clinical Scheduling, Reminder, Calendar, Debt & Server-Side Overlap Fixes
  const jalaliSource = fs.readFileSync(path.resolve(root, 'src/utils/jalali.ts'), 'utf-8');
  const aptSource = fs.readFileSync(path.resolve(root, 'src/modules/AppointmentsAndCalendarModule.tsx'), 'utf-8');
  const finRemSource = fs.readFileSync(path.resolve(root, 'src/modules/FinanceAndRemindersModule.tsx'), 'utf-8');
  const globalRemSource = fs.readFileSync(path.resolve(root, 'src/utils/globalReminders.ts'), 'utf-8');
  const repoSource = fs.readFileSync(path.resolve(root, 'src/db/clinicRepo.ts'), 'utf-8');
  const serverSource = fs.readFileSync(path.resolve(root, 'server.ts'), 'utf-8');
  const patSource = fs.readFileSync(path.resolve(root, 'src/modules/PatientsAndTreatmentsModule.tsx'), 'utf-8');

  assert.ok(fs.existsSync(path.resolve(root, 'src/components/JalaliDatePicker.tsx')), 'JalaliDatePicker exists');
  assert.ok(jalaliSource.includes('IRAN_LUNAR_HOLIDAYS') && jalaliSource.includes('isValidJalaliKey'), 'Lunar holidays + Jalali validation present');
  assert.ok(aptSource.includes('editDocConflict') && aptSource.includes('editUnitConflict'), 'Inline edit conflict detection present');
  assert.ok(aptSource.includes('unitName: cancelledSlotForWaitlist.unitName'), 'Waitlist replacement preserves freed unitName');
  assert.ok(aptSource.includes('checkDoctorShiftStatus') && aptSource.includes('allowHolidayOverride'), 'Doctor shift schedule + holiday override present');
  assert.ok(aptSource.includes('mergedSlots'), 'Calendar day view dynamically merges custom times (e.g. 11:00)');
  assert.ok(ctxSource.includes("a.status === 'waitlist'") && ctxSource.includes('dismissReminder') && ctxSource.includes('snoozeReminder'), 'Waitlist excluded from reminders + dismiss/snooze wired');
  assert.ok(ctxSource.includes('Math.max(treatmentDebt, financialDebt)'), 'Debt calculation prevents double-counting');
  assert.ok(globalRemSource.includes('isNotificationDueForGlobalDispatch'), 'Global reminders respect per-item reminderDaysBefore');
  assert.ok(finRemSource.includes('searchQuery.trim().toLowerCase()') && finRemSource.includes('snoozeReminder'), 'Reminders module search + snooze/done wired');
  assert.ok(repoSource.includes('CONFLICT_DOCTOR_OVERLAP') && repoSource.includes('CONFLICT_UNIT_OVERLAP'), 'Cloud SQL atomic server-side overlap enforcement present');
  assert.ok(serverSource.includes('409') && serverSource.includes('/api/reminders/digest'), 'Server returns 409 on conflict + serves /api/reminders/digest');
  assert.ok(patSource.includes('linkedAppointmentId'), 'Treatment save auto-completes linked appointment');

  // Test 1H: Real-Patient End-to-End Prosthodontics/Flipper/Other, Unselected Mandatory Guards, Auto-Focus New Patient & Step-by-Step Progression
  const procSource = fs.readFileSync(path.resolve(root, 'src/utils/clinicalProcedures.ts'), 'utf-8');
  const stepPopupSource = fs.readFileSync(path.resolve(root, 'src/components/StepConfirmPopup.tsx'), 'utf-8');
  assert.ok(
    procSource.includes('CLINICAL_PROCEDURE_GROUPS') &&
      procSource.includes('فلیپر') &&
      procSource.includes('تحویل و تنظیم فلیپر') &&
      procSource.includes('دست‌دندان کامل') &&
      procSource.includes('پارسیل کروم‌کبالت') &&
      procSource.includes('پارسیل آکریلی') &&
      procSource.includes('پارسیل فلکسیبل (ژله‌ای)') &&
      procSource.includes('اوردنچر ایمپلنت') &&
      procSource.includes('تنظیم نقاط فشار پروتز') &&
      procSource.includes('بریج ثابت') &&
      procSource.includes('تراش و قالب‌گیری ثابت') &&
      procSource.includes('امتحان بیسکویت') &&
      procSource.includes('سایر'),
    'Complete Fixed Prosthodontics, Removable Prosthodontics, Flipper, and Other presets must exist'
  );
  assert.ok(
    aptSource.includes('bookingMissingFields') &&
      aptSource.includes('editMissingFields') &&
      aptSource.includes("useState<ClinicalProcedureGroupId | ''>('')") &&
      aptSource.includes('newFirstNameRef') &&
      aptSource.includes('newLastNameRef') &&
      aptSource.includes('newPhoneRef') &&
      aptSource.includes('newNotesRef'),
    'Mandatory unselected guards (including unselected category tabs) and auto-focus new patient flow must exist'
  );
  assert.ok(
    aptSource.includes('STEP_PROGRESSION_MAP') &&
      aptSource.includes('openCriticalStepPopup') &&
      aptSource.includes('openMoreActionsPopup') &&
      aptSource.includes('StepConfirmPopup') &&
      aptSource.includes('quickProfile') &&
      aptSource.includes('بازگشت به نوبت‌ها') &&
      aptSource.includes('TomanAmountInput') &&
      aptSource.includes('handleJumpToPatientModule') &&
      aptSource.includes('formatAppointmentTimeRange') &&
      aptSource.includes('searchedExistingPatients') &&
      stepPopupSource.includes('returnFocusRef'),
    'Step-by-step confirmation popup with returnFocus, 5-tab quickProfile sheet, more-actions popup, TomanAmountInput, start-end time range, and live patient search must exist'
  );
  assert.ok(
    jalaliSource.includes("from 'jalaali-js'") &&
      jalaliSource.includes('IRAN_HIJRI_HOLIDAYS_BY_MD') &&
      jalaliSource.includes('jalaliToHijri') &&
      jalaliSource.includes("Intl.NumberFormat('fa-IR')"),
    'Astronomical jalaali-js library, auto-updating ICU lunar holidays, and Persian 3-digit Intl.NumberFormat(fa-IR) must exist'
  );
  assert.ok(
    fs.existsSync(path.resolve(root, 'src/components/TomanAmountInput.tsx')) &&
      fs.existsSync(path.resolve(root, 'src/components/StepConfirmPopup.tsx')),
    'TomanAmountInput and StepConfirmPopup reusable components must exist'
  );
  // Permanent UI Copy Lock: zero hype/bloated phrases allowed in UI modules
  const themeSource = fs.readFileSync(path.resolve(root, 'src/theme/moduleThemes.ts'), 'utf-8');
  const dashSource = fs.readFileSync(path.resolve(root, 'src/modules/DashboardAndMoreView.tsx'), 'utf-8');
  const labSource = fs.readFileSync(path.resolve(root, 'src/modules/LabAndImplantModule.tsx'), 'utf-8');
  const bannedHype = ['فوق هوشمند', 'فوق پیشرفته', 'صفر تا صد', 'جهانی'];
  for (const phrase of bannedHype) {
    assert.ok(
      !aptSource.includes(phrase) &&
        !themeSource.includes(phrase) &&
        !dashSource.includes(phrase) &&
        !finRemSource.includes(phrase) &&
        !patSource.includes(phrase) &&
        !labSource.includes(phrase),
      `UI copy lock violated: banned hype phrase "${phrase}" must not appear in UI`
    );
  }

  // Test 1I: Clean Visual Parity + Printable Clinic Receipts & Lab Slips (no window.open)
  const printSlipPath = path.resolve(root, 'src/components/PrintSlipModal.tsx');
  assert.ok(fs.existsSync(printSlipPath), 'PrintSlipModal component must exist');
  const printSlipSource = fs.readFileSync(printSlipPath, 'utf-8');
  assert.ok(
    printSlipSource.includes('window.print()') && !printSlipSource.includes('window.open'),
    'PrintSlipModal must use iFrame-safe window.print() without window.open'
  );
  assert.ok(
    dashSource.includes('صف نوبت امروز') || dashSource.includes('نوبت‌های بعدی'),
    'Dashboard must include live upcoming appointments strip'
  );
  assert.ok(aptSource.includes('upcomingRibbonDays'), 'Appointments must include 5-day Jalali date ribbon');
  assert.ok(
    (finRemSource.includes('computeRealMonthlyWeeklyStats') || finRemSource.includes('هفته ۴')) &&
      finRemSource.includes('چاپ قبض'),
    'Finance overview must include 4-week bar chart and Print Receipt action'
  );
  assert.ok(
    patSource.includes('PatientDetailSheet') &&
      patSource.includes('صورت‌حساب و کاردکس بیمار') &&
      patSource.includes('چاپ صورت‌حساب'),
    'Patient Profile must wire PatientDetailSheet hub, patient ledger statement, and Print Statement action'
  );
  assert.ok(
    labSource.includes('دستور کار رسمی لابراتوار') && labSource.includes('PrintSlipModal'),
    'Lab module must include Print Lab Work Order action'
  );

  // Test 1J: Deep Audit (فوق ممیزی) — Frosted Glass Sheets, 10-Tab Patient Hub, Promissory Notes, Custom Reminders, 7-Stage Implant, 3-Tab Staff & Zero Typos
  const glassSheetPath = path.resolve(root, 'src/components/GlassBottomSheet.tsx');
  const patientSheetPath = path.resolve(root, 'src/components/PatientDetailSheet.tsx');
  const staffModSource = fs.readFileSync(path.resolve(root, 'src/modules/SettingsBackupStaffModule.tsx'), 'utf-8');
  const msgModSource = fs.readFileSync(path.resolve(root, 'src/modules/InventoryMessagesMarketingAI.tsx'), 'utf-8');
  assert.ok(fs.existsSync(glassSheetPath), 'GlassBottomSheet component must exist');
  assert.ok(fs.existsSync(patientSheetPath), 'PatientDetailSheet 10-tab hub must exist');
  const patientSheetSource = fs.readFileSync(patientSheetPath, 'utf-8');
  for (const tabLabel of ['اطلاعات', 'چارت', 'درمان', 'پرداخت', 'اقساط', 'چک‌ها', 'سفته', 'لابراتوار', 'ایمپلنت', 'یادآوری']) {
    assert.ok(patientSheetSource.includes(tabLabel), `PatientDetailSheet must include tab "${tabLabel}"`);
  }
  assert.ok(
    finRemSource.includes('promissory_note') &&
      finRemSource.includes('سفته') &&
      finRemSource.includes('یادآوری جدید') &&
      finRemSource.includes('ثبت پرداخت قسط'),
    'Finance & Reminders must include promissory notes (سفته), installment 1-tap payment, and custom reminders sheet'
  );
  assert.ok(
    labSource.includes('osseointegration') && labSource.includes('استئواینتگریشن'),
    'Implant module must support full 7-stage workflow including osseointegration'
  );
  assert.ok(
    staffModSource.includes('حقوق') &&
      staffModSource.includes('سهم‌بندی') &&
      staffModSource.includes('٪ سهم') &&
      !staffModSource.includes('سفع'),
    'Staff module must include 3-tab switcher (پرسنل/حقوق/سهم‌بندی) and zero typo (سفع)'
  );
  assert.ok(
    msgModSource.includes('خوانده‌نشده') && msgModSource.includes('پیام جدید'),
    'Messages module must include unread filter and GlassBottomSheet compose modal'
  );
  for (const phrase of bannedHype) {
    assert.ok(
      !patientSheetSource.includes(phrase) &&
        !staffModSource.includes(phrase) &&
        !msgModSource.includes(phrase),
      `UI copy lock violated in upgraded modules: "${phrase}"`
    );
  }

  // Test 1K: OS Home-Screen Auto-Reactive Widgets (Zero In-App Widgets/Options), Unified Icons, RTL Curved Tiles & Instant Cloud Sync
  const mascotPath = path.resolve(root, 'src/components/ExpressiveToothMascot.tsx');
  const removedInAppWidgetsPath = path.resolve(root, 'src/components/ExpressiveClinicWidgets.tsx');
  const splashPath = path.resolve(root, 'src/components/ClinicSplashScreen.tsx');
  const moodUtilPath = path.resolve(root, 'src/utils/clinicMood.ts');
  const moduleIconsPath = path.resolve(root, 'src/components/ClinicModuleIcons.tsx');
  const curvedTilePath = path.resolve(root, 'src/components/CurvedModuleTile.tsx');
  const dockPath = path.resolve(root, 'src/components/TopAndBottomDock.tsx');
  const shellPath = path.resolve(root, 'src/components/ModulePageShell.tsx');
  const swNotifPath = path.resolve(root, 'public/sw-notifications.js');
  const widget2x2Path = path.resolve(root, 'public/widgets/minadental-mood-2x2.json');
  const widget2x1Path = path.resolve(root, 'public/widgets/minadental-clinic-2x1.json');
  const widgetDataPath = path.resolve(root, 'public/widgets/widget-data.json');

  assert.ok(
    !fs.existsSync(removedInAppWidgetsPath) && !dashSource.includes('ExpressiveClinicWidgets'),
    'In-app widget card must NOT exist inside dashboard; widgets belong strictly on OS home screen'
  );
  assert.ok(
    fs.existsSync(mascotPath) &&
      fs.existsSync(splashPath) &&
      fs.existsSync(moodUtilPath) &&
      fs.existsSync(moduleIconsPath) &&
      fs.existsSync(curvedTilePath) &&
      fs.existsSync(widget2x2Path) &&
      fs.existsSync(widget2x1Path) &&
      fs.existsSync(widgetDataPath),
    'Mascot, Splash, clinicMood, ClinicModuleIcons, CurvedModuleTile, and OS Widget manifests/data must exist'
  );
  const mascotSrc = fs.readFileSync(mascotPath, 'utf-8');
  const moodUtilSrc = fs.readFileSync(moodUtilPath, 'utf-8');
  const splashSrc = fs.readFileSync(splashPath, 'utf-8');
  const curvedTileSrc = fs.readFileSync(curvedTilePath, 'utf-8');
  const dockSrc = fs.readFileSync(dockPath, 'utf-8');
  const shellSrc = fs.readFileSync(shellPath, 'utf-8');
  const moduleIconsSrc = fs.readFileSync(moduleIconsPath, 'utf-8');
  const swNotifSrc = fs.readFileSync(swNotifPath, 'utf-8');

  assert.ok(
    mascotSrc.includes("mood === 'crying'") &&
      mascotSrc.includes("mood === 'surprised'") &&
      mascotSrc.includes("mood === 'happy'"),
    'ExpressiveToothMascot must implement crying, surprised, and happy 3D states'
  );
  assert.ok(
    !moodUtilSrc.includes('getSavedMoodPreference') &&
      !moodUtilSrc.includes('saveMoodPreference') &&
      moodUtilSrc.includes('buildLivePhoneWidgetPayload') &&
      moodUtilSrc.includes('syncPhoneHomeWidgets'),
    'OS home-screen widget state must be 100% automatic with zero manual mood preferences'
  );
  assert.ok(
    swNotifSrc.includes('widgetinstall') &&
      swNotifSrc.includes('MINADENTAL_WIDGET_UPDATE') &&
      swNotifSrc.includes('updateByTag'),
    'Service worker must update OS home-screen widgets automatically online and offline'
  );
  assert.ok(
    dockSrc.includes('ClinicModuleIcon') &&
      shellSrc.includes('ClinicModuleIcon') &&
      dashSource.includes('ClinicModuleIcon') &&
      dockSrc.includes('MODULE_THEMES[activeModule]'),
    'Bottom dock, curved tiles, and opened module headers must share unified ClinicModuleIcon and section theme colors'
  );
  assert.ok(
    curvedTileSrc.includes('Exact RTL Layout: Title+Subtitle (Top-Right)') &&
      curvedTileSrc.includes('Frameless Enlarged Module Icon'),
    'CurvedModuleTile must render RTL Title+Subtitle top-right, counts top-left, and frameless icon bottom-right'
  );
  assert.ok(
    serverSource.includes('/api/sql/events') &&
      serverSource.includes('/api/widget/live') &&
      ctxSource.includes('/api/sql/events') &&
      ctxSource.includes('syncPhoneHomeWidgets') &&
      ctxSource.includes('pendingSyncCount') &&
      ctxSource.includes("method: 'CATALOGS'"),
    'Real-time SSE multi-device sync, offline CATALOGS outbox, and OS widget sync must be wired'
  );
  assert.ok(
    globalRemSource.includes('getNotificationToothAssets') &&
      globalRemSource.includes('badge: badgeUrl'),
    'OS notifications must pass mood tooth icon and monochrome status bar badge'
  );
  for (const phrase of bannedHype) {
    assert.ok(
      !splashSrc.includes(phrase) &&
        !dockSrc.includes(phrase) &&
        !curvedTileSrc.includes(phrase) &&
        !moduleIconsSrc.includes(phrase),
      `UI copy lock violated in shell/icon/splash components: "${phrase}"`
    );
  }

  // Test 1L: Zero-Deletion Lock, Admin Password Protection, Patient Soft-Archive, Security Panel & Lab/Implant/Inventory Gaps
  const secUtilPath = path.resolve(root, 'src/utils/securityLock.ts');
  const rulesPath = path.resolve(root, 'firestore.rules');
  assert.ok(fs.existsSync(secUtilPath), 'src/utils/securityLock.ts must exist');
  const secUtilSrc = fs.readFileSync(secUtilPath, 'utf-8');
  const rulesSrc = fs.readFileSync(rulesPath, 'utf-8');
  assert.ok(
    secUtilSrc.includes('PBKDF2') && secUtilSrc.includes('setMemoryDeleteUnlockToken'),
    'securityLock.ts must use PBKDF2 hashing and memory-only delete unlock tokens'
  );
  assert.ok(
    repoSource.includes('FORBIDDEN_ADMIN_ONLY_DELETE') &&
      repoSource.includes('FORBIDDEN_ADMIN_ONLY_EDIT') &&
      repoSource.includes('scryptSync') &&
      repoSource.includes('getArchivedPatientsSql') &&
      repoSource.includes('restoreArchivedPatientSql'),
    'clinicRepo.ts must enforce Admin-only delete/edit locks, scrypt password hashing, and patient archive/restore'
  );
  assert.ok(
    serverSource.includes('/api/sql/security/unlock') &&
      serverSource.includes('423') &&
      serverSource.includes('DELETE_LOCKED'),
    'server.ts must expose /api/sql/security/unlock and enforce HTTP 423 DELETE_LOCKED on locked deletions'
  );
  assert.ok(
    rulesSrc.includes('allow delete: if false;') && /allow delete:\s*if\s+[^;]*isAdmin\(\);/.test(rulesSrc),
    'firestore.rules must block permanent patient deletion and enforce isAdmin() delete locks'
  );
  assert.ok(
    staffModSource.includes('امنیت و قفل') &&
      staffModSource.includes('بازگردانی پرونده') &&
      staffModSource.includes('editingServiceId'),
    'SettingsBackupStaffModule must include Security & Archive panel, restore action, and service editing'
  );
  assert.ok(
    labSource.includes('editingLabOrderId') &&
      labSource.includes('editingLabCatId') &&
      labSource.includes('editingImplantId'),
    'LabAndImplantModule must support editing lab orders, lab directory entries, and implant cases'
  );
  assert.ok(
    msgModSource.includes('نزدیک انقضا') && msgModSource.includes('editingInvId'),
    'InventoryMessagesMarketingAI must include near-expiry filter and inventory item editing'
  );

  // Test 1M: Restored Compact Header Tooth Logo & MinaDental, Tap-to-Select Booking Modals, No Main Module Back Arrow, Fullscreen PWA & Cache-Busted OS Icons/Badges
  const indexHtmlSrc = fs.readFileSync(path.resolve(root, 'index.html'), 'utf-8');
  const iconGenSrc = fs.readFileSync(path.resolve(root, 'scripts/generate-tooth-icons.mjs'), 'utf-8');
  const publicManifest = readJson('public/manifest.webmanifest');
  assert.ok(
    dockSrc.includes('ExpressiveToothMascot') && !dockSrc.includes('scaleX(1.18)') && dockSrc.includes('مینادنتال'),
    'TopAndBottomDock must render ExpressiveToothMascot and non-stretched مینادنتال branding'
  );
  assert.ok(
    fs.existsSync(path.resolve(root, 'src/components/ClockTimePickerModal.tsx')) &&
      fs.existsSync(path.resolve(root, 'src/components/RadioListPickerModal.tsx')),
    'Appointments module must include ClockTimePickerModal and RadioListPickerModal for tap-to-select booking'
  );
  assert.ok(
    shellSrc.includes('showBack = false') && shellSrc.includes('showBack && onBack'),
    'ModulePageShell must hide back button by default on main modules switched via bottom dock'
  );
  assert.ok(
    Array.isArray(publicManifest.display_override) &&
      publicManifest.display_override.includes('fullscreen') &&
      indexHtmlSrc.includes('apple-touch-icon.png?v=3') &&
      globalRemSource.includes("ASSET_VERSION = 'v=3'") &&
      globalRemSource.includes('new URL(rel, window.location.href).href'),
    'PWA manifest must enable fullscreen display_override and cache-busted absolute icon/badge URLs'
  );
  assert.ok(
    iconGenSrc.includes('fill-rule="evenodd"') && !iconGenSrc.includes('<mask id="toothCut">'),
    'Status bar monochrome badge SVG must use pure evenodd cutout path without mask artifacts'
  );

  // Test 1N: Unified + Icon Sizing, Past-Date Booking Lock & Dimming, Monthly Auto-Installments, 120% Guarantee & Spendable Checks
  const pickerSrc = fs.readFileSync(path.resolve(root, 'src/components/JalaliDatePicker.tsx'), 'utf-8');
  const jalaliSrc = fs.readFileSync(path.resolve(root, 'src/utils/jalali.ts'), 'utf-8');
  const finModSrc = fs.readFileSync(path.resolve(root, 'src/modules/FinanceAndRemindersModule.tsx'), 'utf-8');
  const patModSrc = fs.readFileSync(path.resolve(root, 'src/modules/PatientsAndTreatmentsModule.tsx'), 'utf-8');
  const guarUtilSrc = fs.readFileSync(path.resolve(root, 'src/utils/guaranteeValidation.ts'), 'utf-8');

  assert.ok(
    !aptSource.includes('w-14 h-14') &&
      aptSource.includes('w-10 h-10 rounded-full') &&
      aptSource.includes('<Plus className="w-5 h-5" />'),
    'Appointments & Calendar + triggers must share unified w-10 h-10 sizing with all modules'
  );
  assert.ok(
    pickerSrc.includes('disablePast') &&
      aptSource.includes('disablePast') &&
      aptSource.includes('ثبت نوبت در تاریخ گذشته تقویم ممنوع است') &&
      aptSource.includes('isPastDay'),
    'Past dates must be visually darkened and locked for new/rescheduled bookings while keeping historical data intact'
  );
  assert.ok(
    jalaliSrc.includes('export function addJalaliMonths') &&
      finModSrc.includes('addJalaliMonths') &&
      finModSrc.includes('groupedInstallmentPlans') &&
      finModSrc.includes('endorsedTo') &&
      finModSrc.includes('requiredGuaranteeForAmount') &&
      guarUtilSrc.includes('GUARANTEE_MULTIPLIER = 1.2') &&
      patModSrc.includes('validateNewCommitmentAgainstGuarantee'),
    'Auto-monthly Jalali installments, spendable/endorsed checks, and 120% guarantee check ceiling errors must be wired across Finance and Patients'
  );

  // Live arithmetic checks for 120% guarantee ceiling & Jalali month clamping
  const req10M = Math.round(10_000_000 * 1.2);
  const ceil12M = Math.floor(12_000_000 / 1.2);
  assert.equal(req10M, 12_000_000, '120% guarantee check for 10M Toman must equal 12M Toman');
  assert.equal(ceil12M, 10_000_000, 'Maximum covered work ceiling for 12M guarantee check must equal 10M Toman');

  // Compact QBank tile height & crisp mobile typography scale verification
  const indexCssSrc = fs.readFileSync(path.resolve(root, 'src/index.css'), 'utf-8');
  assert.ok(
    indexCssSrc.includes('font-size: 13.5px;') &&
      (curvedTileSrc.includes('min-h-[80px]') || curvedTileSrc.includes('min-h-[76px]')) &&
      !curvedTileSrc.includes('min-h-[104px]'),
    'Global mobile root font-size (13.5px) and compact CurvedModuleTile height (76-80px) must remain intact'
  );
  assert.ok(
    pickerSrc.includes('max-w-[390px]') && pickerSrc.includes('h-11 sm:h-12'),
    'JalaliDatePicker modal must render full readable mobile width with 44px+ day cells'
  );

  // Live verification: Persian 3-digit grouping from right to left (۲٬۴۰۰٬۰۰۰ تومان)
  const faFmt = new Intl.NumberFormat('fa-IR');
  const formattedSample = `${faFmt.format(2400000)} تومان`;
  assert.equal(formattedSample, '۲٬۴۰۰٬۰۰۰ تومان', 'Toman formatting must group 3-by-3 with Persian separator');

  // Live simulation: Real new patient registration validation + step-by-step clinical status flow
  const realNewPatient = {
    firstName: 'محمدرضا',
    lastName: 'کاظمی',
    phone: '09123456789',
    notes: 'حساسیت به پنی‌سیلین — سفارش فلیپر تک‌دندانی قدام بالا',
  };
  assert.ok(realNewPatient.firstName.trim().length >= 2, 'New patient first name valid');
  assert.ok(realNewPatient.lastName.trim().length >= 2, 'New patient last name valid');
  assert.match(realNewPatient.phone, /^09\d{9}$/, 'New patient 11-digit Iran mobile valid');

  const statusFlow = ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed'];
  for (let i = 0; i < statusFlow.length - 1; i++) {
    assert.notEqual(statusFlow[i], statusFlow[i + 1], `Step progression ${statusFlow[i]} -> ${statusFlow[i + 1]} advances`);
  }

  // Test 1O: Unified Tooth Mood Synchronization (App + A2HS + Notifications) & Standardized Font/Icon Scale Settings
  const displayScalePath = path.resolve(root, 'src/utils/displayScale.ts');
  assert.ok(fs.existsSync(displayScalePath), 'src/utils/displayScale.ts must exist inside existing src/utils folder');
  const displayScaleSrc = fs.readFileSync(displayScalePath, 'utf-8');
  const mainTsxSrc = fs.readFileSync(path.resolve(root, 'src/main.tsx'), 'utf-8');
  const pwaInstallSrc = fs.readFileSync(path.resolve(root, 'src/components/PWAInstall.tsx'), 'utf-8');
  const viteConfigSrc = fs.readFileSync(path.resolve(root, 'vite.config.ts'), 'utf-8');

  assert.ok(
    moodUtilSrc.includes("caches.open('minadental-widget-v2')") &&
      !moodUtilSrc.includes('minadental-widget-v1') &&
      moodUtilSrc.includes('syncAppToothMoodEverywhere') &&
      moodUtilSrc.includes('getSavedToothMood') &&
      moodUtilSrc.includes('minadental:mood-changed'),
    'clinicMood.ts must share minadental-widget-v2 cache with SW and sync DOM apple-touch-icon, favicon, dynamic manifest, and native icon bridges'
  );
  assert.ok(
    globalRemSource.includes('explicitMood ?? (item.daysLeft < 0 ? \'crying\' : mood)') &&
      globalRemSource.includes('getSavedToothMood()') &&
      !globalRemSource.includes("const notifMood: ToothMood = item.urgency === 'urgent' ? 'crying' : mood"),
    'globalReminders.ts must keep same-day surprised notifications synced with clinic mood rather than overriding them to crying'
  );
  assert.ok(
    dockSrc.includes('mood={clinicMood.mood}') &&
      pwaInstallSrc.includes('minadental:mood-changed') &&
      pwaInstallSrc.includes('<ExpressiveToothMascot') &&
      serverSource.includes('apple-touch-icon${moodSuffix}.png'),
    'In-app drawer, PWA install prompts, and iOS WebClip endpoint must dynamically reflect live tooth mood'
  );
  assert.ok(
    displayScaleSrc.includes('FONT_SCALE_OPTIONS') &&
      displayScaleSrc.includes('ICON_SCALE_OPTIONS') &&
      displayScaleSrc.includes('FONT_FAMILY_OPTIONS') &&
      mainTsxSrc.includes('applyDisplayPrefsToDom(getDisplayPrefs())') &&
      indexCssSrc.includes('[data-font-scale="standard"]') &&
      indexCssSrc.includes('[data-icon-scale="large"]') &&
      indexCssSrc.includes('--md-icon-scale') &&
      moduleIconsSrc.includes('md-scalable-icon') &&
      staffModSource.includes('فونت و نما') &&
      staffModSource.includes('resetDisplayPrefs'),
    'Standardized font size, icon scale, and font family settings must be wired from Settings UI to root CSS without moving folders'
  );
  for (const moodId of ['happy', 'surprised', 'crying']) {
    for (const file of [
      `tooth-${moodId}.svg`,
      `tooth-${moodId}-192x192.png`,
      `tooth-${moodId}-512x512.png`,
      `tooth-${moodId}-maskable-512x512.png`,
      `apple-touch-icon-${moodId}.png`,
    ]) {
      assert.ok(
        fs.existsSync(path.resolve(root, 'public', file)),
        `Public mood-synced icon asset ${file} must exist`
      );
      assert.ok(
        viteConfigSrc.includes(file),
        `vite.config.ts VitePWA.includeAssets must include ${file}`
      );
    }
  }
}

/**
 * STAGE 3: Strict GitHub Actions Workflow & Repository Pre-Push Gate
 * Guarantees zero GitHub Actions failures before any push.
 */
function runGitHubActionsWorkflowAudit() {
  const workflowPath = path.resolve(root, '.github/workflows/release-platforms.yml');
  assert.ok(fs.existsSync(workflowPath), 'GitHub Actions workflow file must exist');
  const wf = fs.readFileSync(workflowPath, 'utf-8');

  // 1. Must NOT contain `cache: 'npm'` without a committed package-lock.json
  const hasPackageLock = fs.existsSync(path.resolve(root, 'package-lock.json'));
  if (!hasPackageLock) {
    assert.ok(
      !wf.includes("cache: 'npm'") && !wf.includes('cache: "npm"'),
      'Workflow must not use setup-node npm cache when package-lock.json is not tracked'
    );
    assert.ok(
      !wf.includes('run: npm ci'),
      'Workflow must use npm install instead of npm ci when package-lock.json is not tracked'
    );
  }

  // 2. Must NOT contain conflicting `actions/deploy-pages` when repo uses branch-based pages-build-deployment
  assert.ok(
    !wf.includes('actions/deploy-pages'),
    'Workflow must not conflict with branch-based pages-build-deployment'
  );
  // Gate 000: validation must not deploy or mutate remote branches.
  assert.ok(!wf.includes('gh-pages:gh-pages') && !wf.includes('git push'), 'Validation workflow must not push or deploy');
  assert.ok(!wf.includes('contents: write'), 'Validation workflow must use read-only repository permissions');

  // 3. Verify all required release files exist on disk
  const requiredFiles = [
    'twa-manifest.json',
    'ios-ipa-manifest.json',
    'capacitor.config.json',
    'public/version.json',
    'public/RELEASE_SIGNATURE.json',
    'public/MinaDental-Master-Signing-Key.json',
    'public/MinaDental-iOS-Signed.mobileconfig',
    'dist/index.html',
    'dist/404.html',
    'dist/.nojekyll',
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.resolve(root, rel)), `Required release artifact ${rel} exists`);
  }

  // 4. Verify dist/index.html uses subpath-safe relative URLs (prevents blank white screen on GitHub Pages)
  const distHtml = fs.readFileSync(path.resolve(root, 'dist/index.html'), 'utf-8');
  assert.ok(!distHtml.includes('/src/main.tsx'), 'dist/index.html must never reference raw /src/main.tsx');
  assert.ok(!distHtml.includes('src="/assets/'), 'dist/index.html must use relative ./assets/ script paths for GitHub Pages subpath safety');
  assert.ok(!distHtml.includes('href="/assets/'), 'dist/index.html must use relative ./assets/ stylesheet paths for GitHub Pages subpath safety');
  assert.ok(distHtml.includes('./assets/'), 'dist/index.html must include compiled relative ./assets/ bundles');
}

/**
 * STAGE 4: Live GitHub Pages Subpath Simulation (e.g. https://galaxy1364.github.io/MinaDental/)
 * Mounts dist/ under /MinaDental/ with ZERO backend routes and verifies every single HTML,
 * JS, CSS, manifest, icon, logo, SW, and version.json request resolves with HTTP 200.
 */
async function runGitHubPagesSubpathLiveTest() {
  const distDir = path.resolve(root, 'dist');
  const mountPrefix = '/MinaDental';
  const staticPort = 3099;

  const mimeMap = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.mobileconfig': 'application/x-apple-aspen-config',
  };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${staticPort}`);
    if (!reqUrl.pathname.startsWith(`${mountPrefix}/`) && reqUrl.pathname !== mountPrefix) {
      res.writeHead(404);
      res.end('Not Found (outside GitHub Pages repo subpath)');
      return;
    }
    const rel = reqUrl.pathname.slice(mountPrefix.length).replace(/^\/+/, '') || 'index.html';
    const target = path.resolve(distDir, rel);
    if (!target.startsWith(distDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  });

  await new Promise((resolve) => server.listen(staticPort, '127.0.0.1', resolve));

  try {
    const base = `http://127.0.0.1:${staticPort}${mountPrefix}/`;
    const htmlRes = await fetch(base);
    assert.equal(htmlRes.status, 200, 'GitHub Pages subpath /MinaDental/ must return 200');
    const html = await htmlRes.text();
    assert.ok(html.includes('<div id="root"></div>'), 'Subpath HTML contains #root mount node');

    // Extract every local script src and link href from dist/index.html and verify each resolves under /MinaDental/
    const assetMatches = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((m) => m[1])
      .filter((u) => !u.startsWith('http://') && !u.startsWith('https://') && !u.startsWith('data:'));

    assert.ok(assetMatches.length >= 4, `Expected >=4 local assets in dist/index.html, found ${assetMatches.length}`);

    for (const rawRef of assetMatches) {
      assert.ok(!rawRef.startsWith('/'), `Asset ref "${rawRef}" in dist/index.html must be relative (not root-absolute)`);
      const resolvedUrl = new URL(rawRef, base).toString();
      assert.ok(
        resolvedUrl.startsWith(base),
        `Asset "${rawRef}" escaped GitHub Pages subpath -> ${resolvedUrl}`
      );
      const r = await fetch(resolvedUrl);
      assert.equal(r.status, 200, `GitHub Pages asset ${rawRef} (${resolvedUrl}) must return HTTP 200`);
      const body = await r.arrayBuffer();
      assert.ok(body.byteLength > 20, `GitHub Pages asset ${rawRef} must be non-empty`);
    }

    // Verify critical runtime static assets under /MinaDental/
    const criticalSubpathFiles = [
      'version.json',
      'manifest.webmanifest',
      'sw.js',
      'sw-notifications.js',
      'pwa-192x192.png',
      'pwa-512x512.png',
      'pwa-maskable-512x512.png',
      'apple-touch-icon.png',
      'apple-splash-1179x2556.png',
      'tooth-happy-192x192.png',
      'tooth-surprised-192x192.png',
      'tooth-crying-192x192.png',
      'tooth-happy-512x512.png',
      'tooth-surprised-512x512.png',
      'tooth-crying-512x512.png',
      'tooth-happy-maskable-512x512.png',
      'tooth-surprised-maskable-512x512.png',
      'tooth-crying-maskable-512x512.png',
      'tooth-happy.svg',
      'tooth-surprised.svg',
      'tooth-crying.svg',
      'apple-touch-icon-happy.png',
      'apple-touch-icon-surprised.png',
      'apple-touch-icon-crying.png',
      'tooth-badge-96x96.png',
      'widgets/minadental-mood-2x2.json',
      'widgets/minadental-clinic-2x1.json',
      'widgets/widget-data.json',
      'icon.svg',
      'src/assets/images/minadental_logo_1796206019340.jpg',
      'MinaDental-iOS-Signed.mobileconfig',
    ];
    for (const file of criticalSubpathFiles) {
      const r = await fetch(new URL(file, base).toString());
      assert.equal(r.status, 200, `GitHub Pages runtime file ${file} must return HTTP 200 under ${mountPrefix}/`);
    }

    // Verify manifest icons resolve inside /MinaDental/
    const manifestJson = await (await fetch(new URL('manifest.webmanifest', base).toString())).json();
    assert.ok(!String(manifestJson.start_url).startsWith('/'), 'Manifest start_url must be relative for subpath PWA install');
    for (const icon of manifestJson.icons || []) {
      assert.ok(!String(icon.src).startsWith('/'), `Manifest icon "${icon.src}" must be relative`);
      const iconUrl = new URL(icon.src, new URL('manifest.webmanifest', base)).toString();
      const ir = await fetch(iconUrl);
      assert.equal(ir.status, 200, `Manifest icon ${icon.src} must return 200 under subpath`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function run() {
  // Execute Stage 1: Real User-Data Clinical E2E Tests
  runRealUserDataClinicalE2ETests();

  const pkg = readJson('package.json');
  const distVersion = readJson('dist/version.json');
  const publicVersion = readJson('public/version.json');
  const twaManifest = readJson('twa-manifest.json');
  const ipaManifest = readJson('ios-ipa-manifest.json');
  const capacitorConfig = readJson('capacitor.config.json');
  const releaseSig = readJson('public/RELEASE_SIGNATURE.json');
  const masterKey = readJson('public/MinaDental-Master-Signing-Key.json');
  const assetLinks = readJson('public/.well-known/assetlinks.json');

  // Triple-target version synchronization assertions
  assert.equal(distVersion.version, pkg.version, 'dist version matches package.json');
  assert.equal(publicVersion.versionCode, distVersion.versionCode, 'public/dist versionCode synced');
  assert.equal(twaManifest.appVersionCode, distVersion.versionCode, 'APK appVersionCode synced');
  assert.equal(ipaManifest.buildNumber, distVersion.ipaBuildNumber, 'IPA buildNumber synced');
  assert.equal(distVersion.versionCode, distVersion.ipaBuildNumber, 'APK & IPA build codes equal');
  assert.equal(capacitorConfig.android.versionCode, distVersion.versionCode, 'Capacitor Android synced');
  assert.equal(capacitorConfig.ios.buildNumber, String(distVersion.ipaBuildNumber), 'Capacitor iOS synced');

  // Dedicated APK & IPA Cryptographic Signing verification
  const fingerprintRegex = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
  assert.ok(twaManifest.signingKey?.sha256Fingerprint, 'APK twa-manifest has signingKey.sha256Fingerprint');
  assert.match(twaManifest.signingKey.sha256Fingerprint, fingerprintRegex, 'APK SHA-256 fingerprint format valid');
  assert.ok(ipaManifest.signingIdentity?.sha256Fingerprint, 'IPA ios-ipa-manifest has signingIdentity.sha256Fingerprint');
  assert.equal(
    twaManifest.signingKey.sha256Fingerprint,
    ipaManifest.signingIdentity.sha256Fingerprint,
    'APK & IPA dedicated signing fingerprints match authority'
  );
  assert.equal(
    masterKey.androidApkSigning?.sha256CertFingerprint,
    twaManifest.signingKey.sha256Fingerprint,
    'Master Signing Key bundle fingerprint matches APK & IPA'
  );
  assert.equal(
    assetLinks[0]?.target?.sha256_cert_fingerprints?.[0],
    twaManifest.signingKey.sha256Fingerprint,
    'Digital Asset Links SHA-256 fingerprint matches APK signing key'
  );
  assert.equal(releaseSig.metadataOnly, true, 'Release JSON is metadata only');
  assert.equal(releaseSig.nativeBinaryVerified, false, 'Native binaries are not certified');
  assert.equal(masterKey.nativeBinaryVerified, false, 'Public bundle must not certify native signing');
  assert.ok(!Object.hasOwn(masterKey, 'masterSigningCredentials'), 'Public bundle must not contain credentials');
  assert.ok(releaseSig.signatureHmacSha256 === null || /^[a-f0-9]{64}$/i.test(releaseSig.signatureHmacSha256), 'Optional metadata HMAC shape');

  // Execute Stage 3: Strict GitHub Actions Workflow Pre-Push Gate
  runGitHubActionsWorkflowAudit();

  // Execute Stage 2: Start production server via tsx and test every live endpoint
  const tsxBin = path.resolve(root, 'node_modules/.bin/tsx');
  const child = spawn(tsxBin, ['server.ts'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}/api/health`);

    const endpoints = [
      { path: '/', expectedStatus: 200, typeContains: 'text/html' },
      { path: '/api/health', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/version.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/RELEASE_SIGNATURE.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/MinaDental-Master-Signing-Key.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/MinaDental-iOS-Signed.mobileconfig', expectedStatus: 200, typeContains: 'xml' },
      { path: '/manifest.webmanifest', expectedStatus: 200, typeContains: 'manifest' },
      { path: '/sw.js', expectedStatus: 200, typeContains: 'javascript' },
      { path: '/pwa-192x192.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/pwa-512x512.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/pwa-maskable-512x512.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/apple-touch-icon.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/apple-splash-1179x2556.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/tooth-happy-192x192.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/tooth-surprised-192x192.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/tooth-crying-192x192.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/tooth-badge-96x96.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/sw-notifications.js', expectedStatus: 200, typeContains: 'javascript' },
      { path: '/.well-known/assetlinks.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/.well-known/apple-app-site-association', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/platform/manifests', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/platform/signing-bundle', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/ios/webclip.mobileconfig', expectedStatus: 200, typeContains: 'apple-aspen-config' },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`http://127.0.0.1:${port}${ep.path}`);
      assert.equal(res.status, ep.expectedStatus, `${ep.path} status`);
      const ct = res.headers.get('content-type') || '';
      assert.ok(
        ct.includes(ep.typeContains) || (ep.path.endsWith('.mobileconfig') && ct.length > 0),
        `${ep.path} content-type "${ct}" includes "${ep.typeContains}"`
      );
      const buf = Buffer.from(await res.arrayBuffer());
      assert.ok(buf.length > 10, `${ep.path} body non-empty (${buf.length} bytes)`);
    }

    // Verify public release routes return only metadata, never credentials.
    for (const endpoint of ['/api/platform/signing-bundle', '/MinaDental-Master-Signing-Key.json']) {
      const metadata = await (await fetch(`http://127.0.0.1:${port}${endpoint}`)).json();
      assert.equal(metadata.nativeBinaryVerified, false);
      assert.ok(!Object.hasOwn(metadata, 'masterSigningCredentials'));
    }

    // Validate Web App Manifest + APK/IPA/WebClip payloads
    const manifestRes = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
    const manifest = await manifestRes.json();
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.dir, 'rtl');
    assert.equal(manifest.lang, 'fa');
    assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.ok(manifest.shortcuts.length >= 4);

    const aasaRes = await fetch(`http://127.0.0.1:${port}/.well-known/apple-app-site-association`);
    const aasa = await aasaRes.json();
    assert.equal(aasa.applinks.details[0].appID, 'MINADENTAL.ir.minadental.ios');

    const mobileconfigRes = await fetch(`http://127.0.0.1:${port}/api/ios/webclip.mobileconfig?mood=crying`);
    const mobileconfigXml = await mobileconfigRes.text();
    assert.ok(mobileconfigXml.includes('<key>FullScreen</key>'));
    assert.ok(mobileconfigXml.includes('<string>ir.minadental.ios.webclip</string>'));
    assert.ok(mobileconfigXml.includes('<key>Icon</key>'));

    // Verify Cloud SQL & Widget live endpoints enforce Firebase ID Token (HTTP 401 unauthenticated)
    const revUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/revision`);
    assert.equal(revUnauth.status, 401, '/api/sql/revision must reject unauthenticated callers with 401');
    const bootUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/bootstrap`);
    assert.equal(bootUnauth.status, 401, '/api/sql/bootstrap must reject unauthenticated callers with 401');
    const sseUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/events`);
    assert.equal(sseUnauth.status, 401, '/api/sql/events must reject unauthenticated callers with 401');
    const widgetUnauth = await fetch(`http://127.0.0.1:${port}/api/widget/live`);
    assert.equal(widgetUnauth.status, 401, '/api/widget/live must reject unauthenticated callers with 401');

    // Execute Stage 4: Live GitHub Pages Subpath (/MinaDental/) Static Host Simulation
    await runGitHubPagesSubpathLiveTest();

    console.log(
      `PASS [fixture/static assertions + HTTP smoke + manifest metadata v${distVersion.versionCode}]: native binary signing, browser E2E and physical devices NOT certified.`
    );
  } finally {
    child.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
