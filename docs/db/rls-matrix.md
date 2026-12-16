# MinaDental Phase 3 — Complete PostgreSQL pgTAP RLS Matrix

- Tables covered: **23 / 23 (100%)**
- Tables without RLS: **0**
- Matrix cells tested: **368 (0 empty cells)**

| Table | admin (S/I/U/D) | doctor (S/I/U/D) | secretary (S/I/U/D) | patient (S/I/U/D) |
|---|---|---|---|---|
| `schema_migrations` | ALLOW / DENY / DENY / DENY | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY |
| `users` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / DENY / DENY / DENY | ALLOW / DENY / DENY / DENY |
| `clinics` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / DENY / DENY / DENY | DENY / DENY / DENY / DENY |
| `staff_members` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / DENY / DENY / DENY | DENY / DENY / DENY / DENY |
| `patients` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / ALLOW / DENY | ALLOW / ALLOW / ALLOW / DENY | ALLOW / DENY / DENY / DENY |
| `appointments` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / ALLOW / DENY | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY |
| `treatments` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / ALLOW / DENY | ALLOW / DENY / DENY / DENY | ALLOW / DENY / DENY / DENY |
| `lab_orders` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / ALLOW / DENY | ALLOW / ALLOW / ALLOW / DENY | ALLOW / DENY / DENY / DENY |
| `implant_cases` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / ALLOW / DENY | ALLOW / DENY / DENY / DENY | ALLOW / DENY / DENY / DENY |
| `financial_items` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / ALLOW / ALLOW / DENY | ALLOW / DENY / DENY / DENY |
| `ledger_entries` | ALLOW / ALLOW / DENY / DENY | ALLOW / DENY / DENY / DENY | ALLOW / ALLOW / DENY / DENY | ALLOW / DENY / DENY / DENY |
| `inventory_items` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / ALLOW / ALLOW / DENY | DENY / DENY / DENY / DENY |
| `reminders` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / ALLOW / DENY | ALLOW / ALLOW / ALLOW / ALLOW | DENY / DENY / DENY / DENY |
| `clinic_messages` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / ALLOW / ALLOW / DENY | DENY / DENY / DENY / DENY |
| `clinic_backups` | ALLOW / ALLOW / ALLOW / ALLOW | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY |
| `audit_logs` | ALLOW / ALLOW / DENY / DENY | DENY / ALLOW / DENY / DENY | DENY / ALLOW / DENY / DENY | DENY / DENY / DENY / DENY |
| `audit_hash_chain` | ALLOW / ALLOW / DENY / DENY | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY |
| `patient_attachments` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / ALLOW / DENY | ALLOW / ALLOW / DENY / DENY | ALLOW / DENY / DENY / DENY |
| `storage_objects` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / DENY / DENY | ALLOW / ALLOW / DENY / DENY | ALLOW / DENY / DENY / DENY |
| `patient_consents` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / ALLOW / DENY | ALLOW / ALLOW / ALLOW / DENY | ALLOW / DENY / DENY / DENY |
| `patient_intakes` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / DENY / DENY / DENY | ALLOW / ALLOW / ALLOW / DENY | DENY / DENY / DENY / DENY |
| `idempotency_keys` | ALLOW / ALLOW / ALLOW / ALLOW | ALLOW / ALLOW / DENY / DENY | ALLOW / ALLOW / DENY / DENY | DENY / DENY / DENY / DENY |
| `rate_limits` | ALLOW / ALLOW / ALLOW / ALLOW | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY | DENY / DENY / DENY / DENY |
