// Phase 0 Security Test Specification for MinaDental Firestore Rules
// Verifies the 12 Dirty Dozen payloads against the hardened ruleset.

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated patient read', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Non-staff authenticated list query', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified admin email spoof', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection on patient create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Secretary self-escalation to admin role', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Secretary altering locked treatment price', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Invalid oversized document ID poisoning', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized patient fullName > 140 chars', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Forged createdAt timestamp != request.time', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Mutating immutable createdByUid on update', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Secretary deleting clinic financial or backup doc', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Unbounded staffEmails array > 20 items', expected: 'PERMISSION_DENIED' },
] as const;
