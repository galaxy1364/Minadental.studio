// Versioned account-and-permission namespace. This is isolation, not encryption.
export function makeClinicCacheScope(actorUid, staff) {
  if (typeof actorUid !== 'string' || !actorUid || !staff || staff.active !== true ||
      typeof staff.id !== 'string' || !staff.id || !['admin', 'doctor', 'secretary', 'assistant'].includes(staff.role) ||
      !Array.isArray(staff.permissions) || staff.permissions.some((p) => typeof p !== 'string')) return null;
  return 'minadental_cache_v4:' + encodeURIComponent(JSON.stringify([
    actorUid, staff.id, staff.role, [...new Set(staff.permissions)].sort()
  ]));
}
export function cacheScopeForActor(grant, currentActor) {
  return currentActor && grant?.actorUid === currentActor ? grant.scope : null;
}
export function canMountClinic(grant, currentActor, scope) {
  return Boolean(scope && cacheScopeForActor(grant, currentActor) === scope);
}
