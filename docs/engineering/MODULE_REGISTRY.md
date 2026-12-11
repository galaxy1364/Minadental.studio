# Module registry

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

| Existing entry file | Scope | Status |
|---|---|---|
| DashboardAndMoreView.tsx | Dashboard/more | Audit pending |
| PatientsAndTreatmentsModule.tsx | Patients, chart, treatment | Security patches only; workflow audit pending |
| AppointmentsAndCalendarModule.tsx | Calendar/booking | Audit pending |
| FinanceAndRemindersModule.tsx | Finance/reminders | Audit pending |
| LabAndImplantModule.tsx | Lab/implants | Audit pending |
| InventoryMessagesMarketingAI.tsx | Stock, communications, AI | Audit pending |
| SettingsBackupStaffModule.tsx | Staff/settings/backup | Recovery panel implemented; integration pending |

All under src/modules. App shell and public patient flows are separate cross-cutting surfaces. Registry entries are source inventory, not feature-completion claims. Map all routes/permissions/CRUD/empty/error/offline states during GATE 001/004. User preference: 8 primary dashboard modules in two compact four-item sets; remaining under More; upper contextual navigation only once.
