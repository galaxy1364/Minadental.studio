# Data model and invariants

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

Existing Drizzle schema src/db/schema.ts and repo src/db/clinicRepo.ts: clinic, users/staff, patients, appointments, treatments, financialItems, labOrders, implants, inventory, messages, reminders, backups, audit, attachments, consents/intakes. Existing source does not prove complete foreign keys/constraints. SQL clinic ID filters mandatory; canonical patient IDs, doctor IDs and Palmer tooth identifiers; never use shared phone or name as sole patient/doctor identity.

Treatment requires patient, doctor and title on new SQL write; preserve omitted fields and locked prices; audit other write paths. Use integer Toman and immutable history with date/doctor/service/tooth/paid amounts. Outbox scoped by actor/permissions, exact revision ACK, blocked records retained. Legacy source snapshots read-only; exact identity match is not clinical equality. Restore plan: validate references, preview differences, selected operations, backup, transactional/idempotent commit and rollback tests; not implemented. Avoid restore of old auth credentials.
