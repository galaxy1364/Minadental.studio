// Fail closed for stored settings; never replace corrupted credentials with defaults.
export function parseStoredClinicPrefs(raw) {
  if (raw === null || raw === undefined) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('INVALID_STORED_CLINIC_PREFS');
  return parsed;
}
export function restoreClinicPrefs(current, incoming) {
  const next = { ...incoming };
  for (const key of ['staffCredentials', 'securityLock', 'staffPasswordConfiguredIds', 'customReminders']) delete next[key];
  for (const key of ['staffCredentials', 'securityLock']) {
    if (Object.hasOwn(current, key)) next[key] = current[key];
  }
  return next;
}
