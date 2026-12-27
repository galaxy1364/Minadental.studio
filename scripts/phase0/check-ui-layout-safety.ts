import fs from 'node:fs';
import path from 'node:path';

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsx(full, out);
    } else if (full.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

const root = process.cwd();
const violations: string[] = [];

// 1. Verify base CSS safeguards exist in src/index.css
const indexCss = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
if (!indexCss.includes('min-width: 0;') || !indexCss.includes('.grid > *')) {
  violations.push('src/index.css is missing base min-width: 0 safeguards for form controls / .grid > *');
}

// 2. Verify no flex-1 form control is missing min-w-0
const tsxFiles = walkTsx(path.join(root, 'src'));
for (const file of tsxFiles) {
  const rel = path.relative(root, file);
  const content = fs.readFileSync(file, 'utf8');
  const tagRe = /<(input|select|textarea)\b[\s\S]*?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(content)) !== null) {
    const tagText = match[0];
    if (/\bflex-1\b/.test(tagText) && !/\bmin-w-0\b/.test(tagText)) {
      const lineNum = content.slice(0, match.index).split('\n').length;
      violations.push(`${rel}:${lineNum} flex-1 form control missing min-w-0`);
    }
  }
}

// 3. Verify VoiceDictationButton renders errorMsg as floating popover (absolute) not inline
const voiceFile = fs.readFileSync(
  path.join(root, 'src/components/VoiceDictationButton.tsx'),
  'utf8'
);
if (!voiceFile.includes('absolute top-full') || !voiceFile.includes('shrink-0')) {
  violations.push('src/components/VoiceDictationButton.tsx must render errorMsg in an absolute popover with shrink-0 wrapper');
}

// 4. Verify ModulePageShell has no redundant "بستن صفحه" button
const shellFile = fs.readFileSync(
  path.join(root, 'src/components/ModulePageShell.tsx'),
  'utf8'
);
if (shellFile.includes('aria-label="بستن صفحه"')) {
  violations.push('src/components/ModulePageShell.tsx still contains redundant "بستن صفحه" button');
}

// 5. Lock UnifiedRecordCard (MinaCard) 9-slot deterministic geometry, anti-crowding, and Persian digits
const cardFile = fs.readFileSync(
  path.join(root, 'src/components/UnifiedRecordCard.tsx'),
  'utf8'
);
for (let slot = 1; slot <= 9; slot += 1) {
  if (!cardFile.includes(`data-mina-slot="${slot}"`)) {
    violations.push(`src/components/UnifiedRecordCard.tsx is missing locked geometric slot data-mina-slot="${slot}"`);
  }
}
for (const requiredToken of [
  'h-[44px]',
  'h-[24px]',
  'h-[36px]',
  'tabular-nums',
  'toPersianDigits(resolvedFileNumber)',
  '<bdi dir="ltr"',
]) {
  if (!cardFile.includes(requiredToken)) {
    violations.push(`src/components/UnifiedRecordCard.tsx is missing locked layout token "${requiredToken}"`);
  }
}

// 6. Lock mandatory MinaCard usage across all core record lists (Patients, Treatments, Appointments, Lab, Implants, Finance, Installments, Checks, Debtors, Reminders)
const requiredMinaCardModules: Array<{ file: string; tokens: string[] }> = [
  { file: 'src/modules/PatientsAndTreatmentsModule.tsx', tokens: ['moduleId="patients"', 'moduleId="treatments"'] },
  { file: 'src/modules/AppointmentsAndCalendarModule.tsx', tokens: ['moduleId="appointments"'] },
  { file: 'src/modules/LabAndImplantModule.tsx', tokens: ['moduleId="lab"', 'moduleId="implant"'] },
  {
    file: 'src/modules/FinanceAndRemindersModule.tsx',
    tokens: [
      'FinanceOverviewPanel',
      'FinanceDebtorsPanel',
      'DoctorSettlementPanel',
      'RemindersListPanel',
      'RemindersArchivePanel',
      'ReminderSettingsPanel',
      'moduleId="installments"',
      'moduleId={f.kind}',
    ],
  },
  {
    file: 'src/modules/finance/FinanceOverviewPanel.tsx',
    tokens: ['moduleId="finance"'],
  },
  {
    file: 'src/modules/finance/FinanceDebtorsPanel.tsx',
    tokens: ['moduleId="debtors"'],
  },
  {
    file: 'src/modules/finance/RemindersListPanel.tsx',
    tokens: ['moduleId="reminders"'],
  },
];
for (const check of requiredMinaCardModules) {
  const src = fs.readFileSync(path.join(root, check.file), 'utf8');
  for (const tok of check.tokens) {
    if (!src.includes(tok)) {
      violations.push(`${check.file} must render unified MinaCard with ${tok}`);
    }
  }
}

// 7. Anti-Jump Stacked Sheet & Android Chrome Compositor Safety Regression Lock
const glassSheetFile = fs.readFileSync(
  path.join(root, 'src/components/GlassBottomSheet.tsx'),
  'utf8'
);
const glassSheetCodeOnly = glassSheetFile
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/.*$/gm, '');
if (!glassSheetCodeOnly.includes('activeSheetStack') || !glassSheetCodeOnly.includes('data-glass-sheet-topmost')) {
  violations.push('src/components/GlassBottomSheet.tsx must maintain reference-counted activeSheetStack & topmost guard');
}
if (glassSheetCodeOnly.includes('backdrop-blur-2xl')) {
  violations.push('src/components/GlassBottomSheet.tsx must not use backdrop-blur-2xl inside stacked sheets (causes Android Chrome blank body tearing)');
}
if (glassSheetCodeOnly.includes('scale: 0.97')) {
  violations.push('src/components/GlassBottomSheet.tsx must not apply scale: 0.97 Framer Motion transforms to mobile sheet shells');
}

const implantFormFile = fs.readFileSync(
  path.join(root, 'src/modules/lab/ImplantOrderFormSheet.tsx'),
  'utf8'
);
if (/<GlassBottomSheet[\s\S]{0,400}?stackLevel=\{2\}/.test(implantFormFile)) {
  violations.push('src/modules/lab/ImplantOrderFormSheet.tsx must not open a 3rd-level nested GlassBottomSheet (stackLevel={2})');
}
if (implantFormFile.includes('انتخاب جراحی یا بیومتریال...')) {
  violations.push('src/modules/lab/ImplantOrderFormSheet.tsx must not revert to native <select> dialog for adjunct surgeries');
}

// 8. Lock Unified MinaCard & Simultaneous Multi-Tooth Implant Placement inside PatientDetailSheet
const patientDossierFile = fs.readFileSync(
  path.join(root, 'src/components/PatientDetailSheet.tsx'),
  'utf8'
);
for (const dossierToken of [
  'moduleId="dossier_appointments"',
  'moduleId="dossier_treatments"',
  'moduleId="dossier_payments"',
  'moduleId="dossier_checks"',
  'moduleId="dossier_promissory"',
  'moduleId="dossier_lab"',
  'moduleId="dossier_implant"',
  'PalmerMultiToothPicker',
]) {
  if (!patientDossierFile.includes(dossierToken)) {
    violations.push(`src/components/PatientDetailSheet.tsx is missing required unified dossier token "${dossierToken}"`);
  }
}

// 9. Lock Real-Time Local WASM Live Optical Barcode Scanner (Zero photo-upload fallback, offline WASM binary present)
const scannerFile = fs.readFileSync(
  path.join(root, 'src/components/LiveBarcodeScannerModal.tsx'),
  'utf8'
);
if (!scannerFile.includes('barcode-detector/ponyfill') || !scannerFile.includes('wasm/zxing_reader.wasm')) {
  violations.push('src/components/LiveBarcodeScannerModal.tsx must use local offline ZXing-C++ WASM (wasm/zxing_reader.wasm)');
}
if (scannerFile.includes('capture="environment"') || scannerFile.includes('اسکن از عکس')) {
  violations.push('src/components/LiveBarcodeScannerModal.tsx must NOT fall back to taking/uploading photos');
}
const wasmPath = path.join(root, 'public/wasm/zxing_reader.wasm');
if (!fs.existsSync(wasmPath) || fs.statSync(wasmPath).size < 100_000) {
  violations.push('public/wasm/zxing_reader.wasm is missing or truncated (required for offline real-time optical barcode decoding)');
}

// 10. Lock Unified MinaCard across all Implant sub-tabs & Per-Tooth Multi-Implant Customization
const implantSubTabsFile = fs.readFileSync(
  path.join(root, 'src/modules/lab/ImplantSubTabs.tsx'),
  'utf8'
);
for (const subToken of [
  'moduleId="implant_payments"',
  'moduleId="implant_barcodes"',
  'moduleId="implant_shares"',
]) {
  if (!implantSubTabsFile.includes(subToken)) {
    violations.push(`src/modules/lab/ImplantSubTabs.tsx must render unified MinaCard with ${subToken}`);
  }
}
if (
  !implantFormFile.includes('onOpenExtraUnitBarcodeScanner') ||
  !implantFormFile.includes('onUpdateExtraUnit')
) {
  violations.push('src/modules/lab/ImplantOrderFormSheet.tsx must expose per-tooth brand/size/fee/barcode customization for simultaneous multi-tooth implants');
}

// 11. Lock Phase 17 Patient Dossier per-tooth multi-implant + messages/reminders MinaCard, Inventory fixture log MinaCard, and safe WASM CSP
for (const p17DossierToken of [
  'impExtraUnits',
  'moduleId="dossier_messages"',
  'moduleId="dossier_reminders"',
  'extra:${unit.id}',
]) {
  if (!patientDossierFile.includes(p17DossierToken)) {
    violations.push(`src/components/PatientDetailSheet.tsx is missing required Phase 17 token "${p17DossierToken}"`);
  }
}
const inventoryFile = fs.readFileSync(
  path.join(root, 'src/modules/InventoryMessagesMarketingAI.tsx'),
  'utf8'
);
if (!inventoryFile.includes('moduleId="inventory_fixture_log"')) {
  violations.push('src/modules/InventoryMessagesMarketingAI.tsx must render unified MinaCard for inventory_fixture_log');
}
const securityFile = fs.readFileSync(
  path.join(root, 'src/server/securityMiddleware.ts'),
  'utf8'
);
if (!securityFile.includes("'wasm-unsafe-eval'")) {
  violations.push("src/server/securityMiddleware.ts CSP must allow 'wasm-unsafe-eval' for local offline ZXing-C++ WASM barcode scanning");
}

// 12. Lock Phase 18 Universal Admin Full-Edit across Finance, Reminders, Patient Dossier, and Messages
const adminEditSheetPath = path.join(root, 'src/components/AdminRecordEditSheet.tsx');
if (!fs.existsSync(adminEditSheetPath)) {
  violations.push('src/components/AdminRecordEditSheet.tsx is missing (required for universal Admin Full-Edit)');
}
const financeFile = fs.readFileSync(
  path.join(root, 'src/modules/FinanceAndRemindersModule.tsx'),
  'utf8'
);
if (!financeFile.includes('<AdminRecordEditSheet')) {
  violations.push('src/modules/FinanceAndRemindersModule.tsx must wire AdminRecordEditSheet for full Admin editing of payments, checks, installments, promissory notes, expenses, and reminders');
}
if (!patientDossierFile.includes('<AdminRecordEditSheet')) {
  violations.push('src/components/PatientDetailSheet.tsx must wire AdminRecordEditSheet for full Admin editing across Patient Dossier tabs');
}
if (!inventoryFile.includes('<AdminRecordEditSheet')) {
  violations.push('src/modules/InventoryMessagesMarketingAI.tsx must wire AdminRecordEditSheet for full Admin editing of messages');
}

// 13. Lock Phase 19 Zero-Gap Admin Full-Edit across ALL remaining sections (Appointments date/time, Extended Finance, Bank/POS, Implant subtabs & session payments, Lab Accounting, Patient Imaging, Marketing)
const financeExtFile = fs.readFileSync(
  path.join(root, 'src/components/FinanceExtendedTabs.tsx'),
  'utf8'
);
if (!financeExtFile.includes('<AdminRecordEditSheet')) {
  violations.push('src/components/FinanceExtendedTabs.tsx must wire AdminRecordEditSheet for shift close, expenses, payroll receipts, and wallet/refund records');
}
const financeAdvFile = fs.readFileSync(
  path.join(root, 'src/components/FinanceAdvancedTabs.tsx'),
  'utf8'
);
if (!financeAdvFile.includes('editingBankId')) {
  violations.push('src/components/FinanceAdvancedTabs.tsx must support Admin Edit of existing Bank & POS accounts');
}
for (const impSubToken of ['onEditImplant', 'onUpdateSessionPayment', 'onDeleteSessionPayment']) {
  if (!implantSubTabsFile.includes(impSubToken)) {
    violations.push(`src/modules/lab/ImplantSubTabs.tsx is missing required Phase 19 token "${impSubToken}"`);
  }
}
const labAccFile = fs.readFileSync(
  path.join(root, 'src/modules/lab/LabAccountingTab.tsx'),
  'utf8'
);
if (!labAccFile.includes('onEditLabOrder')) {
  violations.push('src/modules/lab/LabAccountingTab.tsx must wire Admin Edit (onEditLabOrder) on expanded lab order rows');
}
const imagingFile = fs.readFileSync(
  path.join(root, 'src/components/PatientImagingTab.tsx'),
  'utf8'
);
if (!imagingFile.includes('editingAttachmentId')) {
  violations.push('src/components/PatientImagingTab.tsx must support Admin Edit of patient radiographs and clinical attachments');
}
const aptFile = fs.readFileSync(
  path.join(root, 'src/modules/AppointmentsAndCalendarModule.tsx'),
  'utf8'
);
if (!aptFile.includes('editDraft.dateKey') || !aptFile.includes('editDraft.time')) {
  violations.push('src/modules/AppointmentsAndCalendarModule.tsx must allow editing dateKey and time inside the Edit Appointment sheet');
}

// 14. Lock Phase 20 iOS 27 Mobile Picker Upgrade (Zero native <select> popups in Implant, Lab, and Admin Edit sheets + safe stacked z-index)
const radioPickerFile = fs.readFileSync(
  path.join(root, 'src/components/RadioListPickerModal.tsx'),
  'utf8'
);
if (
  !radioPickerFile.includes('export const RadioSelectField') ||
  !radioPickerFile.includes("2: 'z-[120]'") ||
  radioPickerFile.includes('backdrop-blur-[2px]')
) {
  violations.push('src/components/RadioListPickerModal.tsx must export RadioSelectField, use z-[120] safe stacking, and avoid backdrop-blur scrims');
}
for (const sheetRel of [
  'src/modules/lab/ImplantOrderFormSheet.tsx',
  'src/modules/lab/LabOrderFormSheet.tsx',
  'src/components/AdminRecordEditSheet.tsx',
  'src/components/DoctorLockField.tsx',
  'src/modules/lab/ImplantSessionPayModal.tsx',
  'src/modules/lab/ImplantSubTabs.tsx',
  'src/modules/lab/LabTransitionSheets.tsx',
  'src/modules/lab/LabDirectoryTab.tsx',
  'src/modules/LabAndImplantModule.tsx',
  'src/components/FullMouthVisitPlannerSheet.tsx',
  'src/components/PatientImagingTab.tsx',
  'src/components/ToothSurfaceEndoPanel.tsx',
  'src/components/PatientDetailSheet.tsx',
  'src/modules/PatientsAndTreatmentsModule.tsx',
  'src/modules/AppointmentsAndCalendarModule.tsx',
  'src/modules/FinanceAndRemindersModule.tsx',
  'src/modules/DashboardCommandPanels.tsx',
  'src/components/FinanceExtendedTabs.tsx',
  'src/components/FinanceAdvancedTabs.tsx',
  'src/components/PersianTimeSelect.tsx',
  'src/components/PatientIntakePortal.tsx',
  'src/components/PrintSlipModal.tsx',
  'src/components/LiveBarcodeScannerModal.tsx',
  'src/components/RemindersComplianceAndTestPanel.tsx',
  'src/components/AIAgentWorkspace.tsx',
  'src/modules/SettingsBackupStaffModule.tsx',
  'src/modules/InventoryMessagesMarketingAI.tsx',
]) {
  const sheetSrc = fs.readFileSync(path.join(root, sheetRel), 'utf8');
  const codeOnly = sheetSrc.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  if (/<select\b/.test(codeOnly)) {
    violations.push(`${sheetRel} must use iOS 27 RadioSelectField instead of native <select> popups`);
  }
  if (!sheetSrc.includes('<RadioSelectField')) {
    violations.push(`${sheetRel} must wire RadioSelectField for smooth mobile selection`);
  }
}

// 15. Lock Phase 25 Global Zero Native <select>, Smart Recent Case/Work Tracker, and Iranian Check Filter Strip
for (const absPath of tsxFiles) {
  const rel = path.relative(root, absPath).replace(/\\/g, '/');
  const src = fs.readFileSync(absPath, 'utf8');
  const codeOnly = src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  if (/<select\b/.test(codeOnly)) {
    violations.push(`${rel} contains a banned native <select> element (use RadioSelectField)`);
  }
}
if (!fs.existsSync(path.join(root, 'src/utils/smartWorkflowTracker.ts'))) {
  violations.push('src/utils/smartWorkflowTracker.ts is missing (required for smart recent-case/work priority & anti-duplicate guard)');
}
if (!financeFile.includes('checkStatusFilter')) {
  violations.push('src/modules/FinanceAndRemindersModule.tsx must keep the Iranian check status filter strip');
}
const ctxFile = fs.readFileSync(path.join(root, 'src/context/ClinicContext.tsx'), 'utf8');
if (!ctxFile.includes('DUPLICATE_SAYADI_ID') || !ctxFile.includes('recordSmartWork')) {
  violations.push('src/context/ClinicContext.tsx must keep duplicate Sayadi/check guard and smart work tracking');
}

// 16. Lock Phase 26–27 Monthly Check Grouping, Color Tags, Smart Prefill Banners & 90s Duplicate Guards
const trackerFile = fs.readFileSync(path.join(root, 'src/utils/smartWorkflowTracker.ts'), 'utf8');
if (!trackerFile.includes('RECORD_COLOR_TAGS') || !trackerFile.includes('isDuplicateSubmission') || !trackerFile.includes('getRecentSmartWorks')) {
  violations.push('src/utils/smartWorkflowTracker.ts must export RECORD_COLOR_TAGS, isDuplicateSubmission, and getRecentSmartWorks');
}
if (!financeFile.includes('groupedChecksByMonth') || !financeFile.includes('RECORD_COLOR_TAGS') || !financeFile.includes('isDuplicateSubmission')) {
  violations.push('src/modules/FinanceAndRemindersModule.tsx must keep groupedChecksByMonth, RECORD_COLOR_TAGS, and isDuplicateSubmission guards');
}
const finExtFile = fs.readFileSync(path.join(root, 'src/components/FinanceExtendedTabs.tsx'), 'utf8');
if (!finExtFile.includes('RECORD_COLOR_TAGS') || !finExtFile.includes('isDuplicateSubmission')) {
  violations.push('src/components/FinanceExtendedTabs.tsx must keep expense RECORD_COLOR_TAGS and isDuplicateSubmission guard');
}
const labSheetFile = fs.readFileSync(path.join(root, 'src/modules/lab/LabOrderFormSheet.tsx'), 'utf8');
if (!labSheetFile.includes('getRecentSmartWorks')) {
  violations.push('src/modules/lab/LabOrderFormSheet.tsx must keep smart prefill banner using getRecentSmartWorks');
}
const impSheetFile = fs.readFileSync(path.join(root, 'src/modules/lab/ImplantOrderFormSheet.tsx'), 'utf8');
if (!impSheetFile.includes('getRecentSmartWorks')) {
  violations.push('src/modules/lab/ImplantOrderFormSheet.tsx must keep smart prefill banner using getRecentSmartWorks');
}

// 17. Lock Phase 28 Universal Zero-Extra-Height Monthly/Card Views & Iranian Banking AI Preview Cards
if (!fs.existsSync(path.join(root, 'src/components/MonthlyViewPrimitives.tsx'))) {
  violations.push('src/components/MonthlyViewPrimitives.tsx is missing (required for unified Monthly/Card views)');
}
for (const modRel of [
  'src/components/FinanceExtendedTabs.tsx',
  'src/modules/FinanceAndRemindersModule.tsx',
  'src/modules/PatientsAndTreatmentsModule.tsx',
  'src/modules/LabAndImplantModule.tsx',
  'src/modules/AppointmentsAndCalendarModule.tsx',
  'src/modules/InventoryMessagesMarketingAI.tsx',
]) {
  const modSrc = fs.readFileSync(path.join(root, modRel), 'utf8');
  if (!modSrc.includes('MonthlyCompactRow') || !modSrc.includes('MonthlyGroupHeader')) {
    violations.push(`${modRel} must keep unified MonthlyGroupHeader and MonthlyCompactRow support`);
  }
}
const aiWsFile = fs.readFileSync(path.join(root, 'src/components/AIAgentWorkspace.tsx'), 'utf8');
if (!aiWsFile.includes('getProposalReceiptRows') || !aiWsFile.includes('autoSendVoice') || !aiWsFile.includes('formatSayadiGrouped')) {
  violations.push('src/components/AIAgentWorkspace.tsx must keep Iranian banking receipt preview (getProposalReceiptRows/formatSayadiGrouped) and autoSendVoice');
}
const stepPopFile = fs.readFileSync(path.join(root, 'src/components/StepConfirmPopup.tsx'), 'utf8');
if (stepPopFile.includes('backdrop-blur-xs') || !stepPopFile.includes('پیش‌نمایش عملیات')) {
  violations.push('src/components/StepConfirmPopup.tsx must keep Iranian banking receipt layout without backdrop-blur-xs');
}

// 18. Lock Phase 30 PrintSlipModal Banking Header & Inline Color-Tag Filters on Checks and Expenses
const printSlipFile = fs.readFileSync(path.join(root, 'src/components/PrintSlipModal.tsx'), 'utf8');
if (printSlipFile.includes('backdrop-blur-xs') || !printSlipFile.includes('slipAccentClass')) {
  violations.push('src/components/PrintSlipModal.tsx must keep kind-aware banking top accent bar without backdrop-blur-xs');
}
if (!financeFile.includes('checkColorFilter')) {
  violations.push('src/modules/FinanceAndRemindersModule.tsx must keep zero-extra-height inline checkColorFilter');
}
if (!finExtFile.includes('expColorFilter')) {
  violations.push('src/components/FinanceExtendedTabs.tsx must keep zero-extra-height inline expColorFilter');
}

// 19. Lock Preview Stability & Fast Section Loading (no dev/iframe reload loops, pre-bundled deps)
const pwaInstallFile = fs.readFileSync(path.join(root, 'src/components/PWAInstall.tsx'), 'utf8');
if (!pwaInstallFile.includes('import.meta.env.DEV || isInIframe')) {
  violations.push('src/components/PWAInstall.tsx must guard useLiveBuildSync inside DEV/iframe preview');
}
const viteConfigFile = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
for (const dep of ['firebase/firestore', 'three', '@zxing/browser']) {
  if (!viteConfigFile.includes(`'${dep}'`)) {
    violations.push(`vite.config.ts optimizeDeps.include must pre-bundle '${dep}' to prevent mid-session 504 dep reloads`);
  }
}

// 20. Lock Phase 32 GPU-Safe MinaCard (zero backdrop-blur) & Live Color-Tag Filter Reactivity
const minaCardFile = fs.readFileSync(path.join(root, 'src/components/UnifiedRecordCard.tsx'), 'utf8');
if (minaCardFile.includes('backdrop-blur')) {
  violations.push('src/components/UnifiedRecordCard.tsx (MinaCard) must not use backdrop-blur in scrolling card lists');
}
if (!financeFile.includes('useColorTagsVersion') || !finExtFile.includes('useColorTagsVersion')) {
  violations.push('Finance views must subscribe to useColorTagsVersion for instant color-tag filter updates');
}

// 21. Lock Phase 33 Zero Heavy Blurs (xl/2xl) Across src/ & Untruncated Mobile Dashboard Unit Labels
const heavyBlurRe = /backdrop-blur-(?:xl|2xl)/;
for (const file of tsxFiles) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const raw = fs.readFileSync(file, 'utf8');
  const stripped = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  if (heavyBlurRe.test(stripped)) {
    violations.push(`${rel} must not use heavy backdrop-blur-xl or backdrop-blur-2xl (causes mobile GPU jank & tearing)`);
  }
}
const dashViewFile = fs.readFileSync(path.join(root, 'src/modules/DashboardAndMoreView.tsx'), 'utf8');
if (!dashViewFile.includes('shortUnitLabel')) {
  violations.push('src/modules/DashboardAndMoreView.tsx must use compact shortUnitLabel for mobile unit pills to prevent truncation');
}

// 22. Lock Phase 34 Zero backdrop-blur Anywhere, Deduplicated MinaCard Prefix & Honest Base-Tariff Labels
for (const file of tsxFiles) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const raw = fs.readFileSync(file, 'utf8');
  const stripped = raw
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  if (/\bbackdrop-blur\b/.test(stripped)) {
    violations.push(`${rel} must not use backdrop-blur (zero-blur mobile GPU hygiene locked in Phase 34)`);
  }
}
if (!minaCardFile.includes('!cleanTitle.includes(procedureBadge.shortLabel)')) {
  violations.push('src/components/UnifiedRecordCard.tsx must guard against duplicating procedureBadge.shortLabel inside safeTitle');
}
const patTrtFile = fs.readFileSync(path.join(root, 'src/modules/PatientsAndTreatmentsModule.tsx'), 'utf8');
if (!patTrtFile.includes('تعرفه پایه درمان') || patTrtFile.includes('>دستمزد پزشک<')) {
  violations.push('src/modules/PatientsAndTreatmentsModule.tsx must label t.basePrice accurately as تعرفه پایه درمان, not دستمزد پزشک');
}

// 23. Lock Phase 35 Auto-Update Pipeline (buildTime fallback, monotonic MIN_BUILD_CODE, non-blocking gh-pages deploy) & Clean Install Screen
const pwaUpdaterFile = fs.readFileSync(path.join(root, 'src/utils/pwaUpdater.ts'), 'utf8');
if (!pwaUpdaterFile.includes('Date.parse(remote.buildTime)')) {
  violations.push('src/utils/pwaUpdater.ts must compare buildTime timestamps so reset versionCodes never freeze updates');
}
const wfFile = fs.readFileSync(path.join(root, '.github/workflows/release-platforms.yml'), 'utf8');
if (!wfFile.includes('MIN_BUILD_CODE') || !wfFile.includes('ci-audit:')) {
  violations.push('.github/workflows/release-platforms.yml must isolate ci-audit and compute monotonic MIN_BUILD_CODE above live gh-pages');
}
const settingsFile = fs.readFileSync(path.join(root, 'src/modules/SettingsBackupStaffModule.tsx'), 'utf8');
if (!settingsFile.includes('showAdvancedDeploy')) {
  violations.push('src/modules/SettingsBackupStaffModule.tsx must keep developer/GitHub sync tools inside collapsed showAdvancedDeploy accordion');
}

// 24. Lock Phase 36 Simultaneous Triple-Platform Sync (PWA + Android APK + iOS IPA)
const pkgFile = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
if (
  !pkgFile.includes('check-triple-platform-sync.mjs') ||
  !wfFile.includes('gate:triple-sync') ||
  !fs.existsSync(path.join(root, 'scripts/check-triple-platform-sync.mjs'))
) {
  violations.push('Triple-platform sync lock (scripts/check-triple-platform-sync.mjs) must be wired in package.json build and CI workflow');
}
if (!settingsFile.includes('PWA · APK · IPA')) {
  violations.push('src/modules/SettingsBackupStaffModule.tsx must confirm locked PWA · APK · IPA sync on the version card');
}

// 25. Lock Phase 37 Subpath-Safe Live WASM Scanner, Custom Implant Brands (Cloud+Local), Dedicated Unit Editor Sheet & Zero User Data Wipe
const scannerFile37 = fs.readFileSync(path.join(root, 'src/components/LiveBarcodeScannerModal.tsx'), 'utf8');
if (scannerFile37.includes("return '/wasm/zxing_reader.wasm'")) {
  violations.push('LiveBarcodeScannerModal.tsx must resolve zxing_reader.wasm relative to BASE_URL (not hardcoded root /wasm/) for GitHub Pages subpath & APK/IPA');
}
if (!scannerFile37.includes('getAllImplantBrandPresets')) {
  violations.push('LiveBarcodeScannerModal.tsx must use getAllImplantBrandPresets() so user-defined custom brands auto-match');
}
const impSheetFile37 = fs.readFileSync(path.join(root, 'src/modules/lab/ImplantOrderFormSheet.tsx'), 'utf8');
if (!impSheetFile37.includes('CustomImplantBrandSheet') || !impSheetFile37.includes('activeUnitEditorId')) {
  violations.push('ImplantOrderFormSheet.tsx must expose CustomImplantBrandSheet and dedicated per-tooth editor sheet');
}
for (const fp of tsxFiles) {
  const srcText = fs.readFileSync(fp, 'utf8');
  if (srcText.includes('localStorage.clear(')) {
    violations.push(`${path.relative(root, fp)} must never call localStorage.clear() (user data protection lock)`);
  }
}

console.log(`UI Layout Safety Gate scanned ${tsxFiles.length} TSX files. Violations: ${violations.length}`);
if (violations.length > 0) {
  for (const v of violations) {
    console.error(`  [FAIL] ${v}`);
  }
  process.exit(1);
}
console.log('PASS: UI layout safety gate passed with 0 violations.');

