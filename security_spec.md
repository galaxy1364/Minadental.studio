# MinaDental Security Specification (Phase 0)

## 1. Data Invariants
1. Clinic documents and subcollections belong strictly to `clinicId` (`minadental_main`) and may only be read or written by verified staff emails listed in `staffLookup` or the bootstrapped clinic director (`mehdi.amiri19851364@gmail.com`).
2. `email_verified == true` is mandatory on every authenticated operation.
3. A secretary (`secretary`) or assistant (`assistant`) cannot modify `priceLocked` treatments' prices (`basePrice`, `discount`, `finalPrice`, `priceLocked`) or staff RBAC permissions or clinic backups.
4. `createdAt` is immutable and must equal `request.time` on creation; `updatedAt` must equal `request.time` on every creation/update.
5. Every `list` query must validate against `resource.data.staffEmails` (bounded `size() <= 20`) or bootstrapped admin email without using `get()`/`exists()` inside `allow list`.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/clinics/minadental_main/patients/p1`.
2. Signed-in non-staff Gmail (`attacker@gmail.com`) listing `/clinics/minadental_main/patients`.
3. Spoofed email claim (`email: 'mehdi.amiri19851364@gmail.com'`, `email_verified: false`).
4. Shadow field injection (`isAdmin: true` or `extraField: 1`) on `patients` create.
5. Self-escalation: secretary updating `/clinics/minadental_main/staff/s2` role from `secretary` to `admin`.
6. Secretary altering `finalPrice` on a `priceLocked: true` treatment document.
7. Oversized ID poisoning (`>128` chars or special characters) in `{patientId}`.
8. Oversized string payload (`fullName` > 140 chars or `notes` > 1500 chars) on `patients`.
9. Forged client `createdAt` timestamp (`!= request.time`) on `appointments` create.
10. Changing immutable `createdByUid` or `createdAt` on `patients` update.
11. Deleting a clinic backup or treatment record as a `secretary` or `assistant`.
12. Unbounded `staffEmails` array (`size() > 20`) or non-string array element injection.
