// Structural preflight only. Full relational reconciliation is a separate acceptance gate.
export const snapshotCollections = [
  'patients','staff','services','labs','appointments','treatments','labOrders',
  'implants','financials','inventory','messages','customReminders','archivedPatientsRaw',
  'patientAttachmentsRaw','patientConsentsRaw','ledgerEntriesRaw','taxInvoicesRaw',
  'patientIntakesRaw','smsOptOutsRaw','dsarRequestsRaw','storageObjectsRaw','auditHashChainRaw'
] as const;

export function hasRestoreCollections(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  if (typeof data.clinicName !== 'string' || !data.clinicName.trim() ||
      !('reminderPrefs' in data) || (data.reminderPrefs !== null &&
      (typeof data.reminderPrefs !== 'object' || Array.isArray(data.reminderPrefs)))) return false;
  return snapshotCollections.every(key => {
    const rows = data[key];
    return Array.isArray(rows) && rows.every(row => row && typeof row === 'object' && !Array.isArray(row));
  });
}
