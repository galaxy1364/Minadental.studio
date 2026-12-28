# ماتریس وابستگی ماژول‌ها (`DEPENDENCY_MATRIX.md`)

- `PHASE-0` (DB / Auth / Outbox / Backup) ← پیش‌نیاز تمام ماژول‌های `M01..M18`
- `M11` (Staff & RBAC) و `M12` (Tariffs) ← پایه مجوزها و تعرفه‌ها برای `M01..M10`
- `M02` (Patients) ← مرجع `patientId` برای `M01`, `M03`, `M04`, `M05`, `M06`, `M07`, `M08`, `M13`, `M14`
- `M01` (Appointments) ↔ `M03` (Treatments) ↔ `M04`/`M05` (Finance/Checks/Installments)
- `M03` (Treatments) → `M06` (Implant) و `M07` (Lab Orders) → `M04` (سهم پزشک / هزینه لابراتوار)
- `M01`/`M04`/`M05`/`M06`/`M07` → `M08` (Reminders) → `M09` (Messages/SMS)
- `M17` (PWA/Android/iOS) و `M18` (Backup/Sync) ← پوشش‌دهنده سراسری کل سیستم
- **نکته DB:** فعلاً `FK = 0` در Postgres (`BUG-P1-010`)؛ وابستگی‌ها در لایه اپلیکیشن کنترل می‌شوند.
