import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getNextImplantStage,
  LOCKED_CLINIC_WORKFLOWS,
  LOCKED_WORKFLOW_ORDER,
  resolveAppointmentStepIndex,
  resolveCheckLifecycleState,
  resolveImplantStepIndex,
  resolveInstallmentStepIndex,
  resolveInsuranceClaimStepIndex,
  resolveLabStepIndex,
  resolveTreatmentStepIndex,
  WORKFLOW_LOCK_VERSION,
} from '../../src/config/clinicWorkflowHierarchy';

const root = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(root, relPath), 'utf-8');
}

// 1. Verify frozen master order of all 19 Iranian dental workflows
assert.equal(WORKFLOW_LOCK_VERSION, '4.0.0', 'Workflow lock version must be 4.0.0');
assert.deepEqual(
  [...LOCKED_WORKFLOW_ORDER],
  [
    'appointments',
    'patients',
    'treatments',
    'payments',
    'checks',
    'installments',
    'lab',
    'implant',
    'prescription',
    'consent',
    'sterilization',
    'cash_closing',
    'insurance',
    'inventory',
    'imaging',
    'recall',
    'doctor_settlement',
    'lab_settlement',
    'pos_transfers',
  ],
  'Master 19-workflow order must remain locked'
);

// 2. Verify exact canonical step sequences
const expectedStepIds: Record<string, string[]> = {
  appointments: ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed'],
  patients: ['identity', 'medical', 'saved', 'handoff'],
  treatments: ['planned', 'in_progress', 'completed', 'cashier'],
  payments: ['select_patient', 'method', 'save', 'receipt'],
  checks: ['received', 'sayadi', 'action', 'settled'],
  installments: ['plan', 'guarantee', 'pay_step', 'done'],
  lab: ['impression', 'sent', 'try_in', 'received', 'delivered'],
  implant: ['planned', 'surgery', 'osseointegration', 'healing', 'impression', 'lab', 'delivered'],
  prescription: ['doctor_ep', 'drugs', 'rad_cert', 'print'],
  consent: ['template', 'channel', 'sign', 'archive'],
  sterilization: ['cycle_meta', 'params', 'indicators', 'packs'],
  cash_closing: ['shift', 'reconcile', 'count', 'handover'],
  insurance: ['register', 'invoice', 'submitted', 'settled'],
  inventory: ['catalog', 'purchase', 'dispatch', 'audit'],
  imaging: ['category', 'capture', 'compare', 'archive'],
  recall: ['identify', 'contact', 'outcome', 'close'],
  doctor_settlement: ['calculate', 'review_deductions', 'payout', 'slip_archive'],
  lab_settlement: ['orders_summary', 'verify_deliveries', 'pay_lab', 'statement'],
  pos_transfers: ['pos_inflow', 'check_balance', 'transfer_out', 'dated_ledger'],
};

for (const wfId of LOCKED_WORKFLOW_ORDER) {
  const wf = LOCKED_CLINIC_WORKFLOWS[wfId];
  assert.ok(wf, `Missing locked workflow: ${wfId}`);
  assert.ok(Object.isFrozen(wf), `Workflow ${wfId} must be frozen`);
  assert.deepEqual(
    wf.steps.map((s) => s.id),
    expectedStepIds[wfId],
    `Step order mismatch in workflow ${wfId}`
  );
  wf.steps.forEach((step, idx) => {
    assert.equal(step.order, idx + 1, `Step numbering must be sequential in ${wfId}`);
    assert.ok(step.shortLabel.trim().length > 0 && step.label.trim().length > 0, `Labels required in ${wfId}`);
  });
}

// 3. Verify deterministic lifecycle resolvers
assert.equal(resolveAppointmentStepIndex('scheduled'), 0);
assert.equal(resolveAppointmentStepIndex('confirmed'), 1);
assert.equal(resolveAppointmentStepIndex('arrived'), 2);
assert.equal(resolveAppointmentStepIndex('in_progress'), 3);
assert.equal(resolveAppointmentStepIndex('completed'), 4);

assert.equal(resolveTreatmentStepIndex('planned', 1000), 0);
assert.equal(resolveTreatmentStepIndex('in_progress', 1000), 1);
assert.equal(resolveTreatmentStepIndex('completed', 500), 2);
assert.equal(resolveTreatmentStepIndex('completed', 0), 3);

// Check lifecycle: Receive -> Sayadi -> Due -> Endorse / Clear / Bounce
const cReceived = resolveCheckLifecycleState(
  { status: 'pending', sayadiStatus: 'unregistered', dueDateKey: '1405-10-15' },
  '1405-09-30'
);
assert.equal(cReceived.stepIndex, 0);
assert.equal(cReceived.isSettled, false);

const cSayadi = resolveCheckLifecycleState(
  { status: 'pending', sayadiStatus: 'confirmed', dueDateKey: '1405-10-15' },
  '1405-09-30'
);
assert.equal(cSayadi.stepIndex, 1);

const cDue = resolveCheckLifecycleState(
  { status: 'pending', sayadiStatus: 'confirmed', dueDateKey: '1405-09-30' },
  '1405-09-30'
);
assert.equal(cDue.stepIndex, 2);

const cBounced = resolveCheckLifecycleState(
  { status: 'bounced', sayadiStatus: 'bounced', dueDateKey: '1405-09-25' },
  '1405-09-30'
);
assert.equal(cBounced.isBounced, true);
assert.equal(cBounced.stepIndex, 2);

const cEndorsed = resolveCheckLifecycleState(
  { status: 'paid', endorsedTo: 'لابراتوار نوین', dueDateKey: '1405-10-15' },
  '1405-09-30'
);
assert.equal(cEndorsed.isEndorsed, true);
assert.equal(cEndorsed.isSettled, true);
assert.equal(cEndorsed.stepIndex, 3);

const cCleared = resolveCheckLifecycleState(
  { status: 'paid', sayadiStatus: 'cleared', dueDateKey: '1405-09-30' },
  '1405-09-30'
);
assert.equal(cCleared.isSettled, true);
assert.equal(cCleared.stepIndex, 3);

// Installments progression
assert.equal(resolveInstallmentStepIndex({ paidSteps: 0, totalSteps: 6, hasGuarantee: false }), 1);
assert.equal(resolveInstallmentStepIndex({ paidSteps: 2, totalSteps: 6, hasGuarantee: true }), 2);
assert.equal(resolveInstallmentStepIndex({ paidSteps: 6, totalSteps: 6, hasGuarantee: true }), 3);

// Lab & Implant step progression
assert.equal(resolveLabStepIndex('impression'), 0);
assert.equal(resolveLabStepIndex('delivered'), 4);
assert.equal(resolveImplantStepIndex('planned'), 0);
assert.equal(resolveImplantStepIndex('delivered'), 6);
assert.equal(getNextImplantStage('planned')?.id, 'surgery');
assert.equal(getNextImplantStage('surgery')?.id, 'osseointegration');
assert.equal(getNextImplantStage('lab')?.id, 'delivered');
assert.equal(getNextImplantStage('delivered'), null);

// Insurance claim step progression
assert.equal(resolveInsuranceClaimStepIndex('none'), 0);
assert.equal(resolveInsuranceClaimStepIndex('pending'), 1);
assert.equal(resolveInsuranceClaimStepIndex('submitted'), 2);
assert.equal(resolveInsuranceClaimStepIndex('settled'), 3);
assert.equal(resolveInsuranceClaimStepIndex('rejected'), 3);

// 4. Verify UI wiring lock across all 11 core clinical, legal, sterilization, inventory, imaging, recall & financial modules
const uiWiringChecks: Array<{ file: string; mustContain: string[] }> = [
  {
    file: 'src/modules/AppointmentsAndCalendarModule.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="appointments"'],
  },
  {
    file: 'src/modules/PatientsAndTreatmentsModule.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="patients"', 'workflowId="treatments"'],
  },
  {
    file: 'src/modules/FinanceAndRemindersModule.tsx',
    mustContain: [
      'WorkflowProgressionRail',
      'workflowId="payments"',
      'workflowId="checks"',
      'workflowId="installments"',
      'workflowId="recall"',
      'workflowId="doctor_settlement"',
      'resolveCheckLifecycleState',
      'PosTransfersTab',
    ],
  },
  {
    file: 'src/components/PosTransfersTab.tsx',
    mustContain: [
      'WorkflowProgressionRail',
      'workflowId="pos_transfers"',
      'computePosLedgerSummary',
      'pos_transfer',
    ],
  },
  {
    file: 'src/modules/LabAndImplantModule.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="lab"', 'workflowId="implant"', 'getNextImplantStage'],
  },
  {
    file: 'src/modules/lab/LabAccountingTab.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="lab_settlement"'],
  },
  {
    file: 'src/components/PatientDetailSheet.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="checks"', 'workflowId="installments"'],
  },
  {
    file: 'src/components/PatientPrescriptionTab.tsx',
    mustContain: [
      'WorkflowProgressionRail',
      'workflowId="prescription"',
      'epTrackingCode',
      'handlePrintAttendanceCertificate',
    ],
  },
  {
    file: 'src/components/PatientConsentsTab.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="consent"', 'ClinicalStepHeader'],
  },
  {
    file: 'src/modules/InventoryMessagesMarketingAI.tsx',
    mustContain: [
      'WorkflowProgressionRail',
      'workflowId="sterilization"',
      'workflowId="inventory"',
      'ClinicalStepHeader',
    ],
  },
  {
    file: 'src/components/FinanceExtendedTabs.tsx',
    mustContain: [
      'WorkflowProgressionRail',
      'workflowId="cash_closing"',
      'workflowId="insurance"',
      'workflowId="lab_settlement"',
      'handlePrintInsuranceCertificate',
      'handlePrintInsuranceBatchList',
      'ClinicalStepHeader',
    ],
  },
  {
    file: 'src/components/PatientImagingTab.tsx',
    mustContain: ['WorkflowProgressionRail', 'workflowId="imaging"', 'ClinicalStepHeader'],
  },
  {
    file: 'src/components/RemindersComplianceAndTestPanel.tsx',
    mustContain: ['ClinicalStepHeader'],
  },
];

for (const check of uiWiringChecks) {
  const src = readSrc(check.file);
  for (const token of check.mustContain) {
    assert.ok(src.includes(token), `Workflow lock violation: ${check.file} is missing "${token}"`);
  }
}

console.log(
  `PASS: Workflow Hierarchy Lock v${WORKFLOW_LOCK_VERSION} verified — all 19 Iranian dental workflows and UI rails are locked and intact.`
);
