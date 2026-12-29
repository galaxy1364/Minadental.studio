# V10 Release Gate & Mandatory Invariants (`MD-V10-060` / `MD-V10-061`)

**رأی نهایی دروازه انتشار V10:** **`BLOCKED`** (ممنوعیت انتشار تولید و ممنوعیت شروع `V11` تا بسته شدن موانع باز و تأیید مستقل انسانی)

| Invariant | Summary | Status | Evidence |
|---|---|---|---|
| `INV-001` | Unauthorized users cannot retrieve protected patient records | **`AUTOMATED_PASS`** | `27/27 RLS` on Supabase PG17 + `npm run test:audit` |
| `INV-002` | Unauthorized users cannot modify clinical or financial records | **`AUTOMATED_PASS`** | `npm run test:audit` + CSRF guard |
| `INV-003` | Revoked sessions cannot continue protected online operations | **`AUTOMATED_PASS`** | `MD-V10-INV-003-A/B` (`jti`, cutoff, key rotation) |
| `INV-004` | Critical transactions remain internally consistent | **`AUTOMATED_PASS`** | `v6-bug-v5-004-replay-audit.ts` `10/10` PG16 + `10/10` Supabase PG17 |
| `INV-005` | Duplicate retries do not duplicate committed effects | **`AUTOMATED_PASS`** | `v6-bug-v5-004-replay-audit.ts` + `MD_UI_DROP=1` (`3/3`) |
| `INV-006` | Acknowledgement loss does not silently remove pending operations | **`AUTOMATED_PASS`** | `ack.ok === true` outbox gate + real Chrome 158 `MD_UI_DROP=1` |
| `INV-007` | Financial journals remain balanced | **`AUTOMATED_PASS`** | `v9-financial-invariants.test.ts` (100k scenarios) |
| `INV-008` | Clinical records remain associated with the correct patient | **`AUTOMATED_PASS`** | `v8-clinical-integrity.test.ts` (`patientId` strict isolation) |
| `INV-009` | Clinical tooth identifiers remain correct | **`AUTOMATED_PASS`** | `v8-clinical-integrity.test.ts` (FDI/ISO 3950) |
| `INV-010` | Sensitive information is not exposed through logs | **`AUTOMATED_PASS`** | `MD-V10-INV-015-A` + code inspection (manual log review pending in prod) |
| `INV-011` | Restored data preserves verified relationships & monetary totals | **`AUTOMATED_PASS`** *(local)* | PG16 `pg_dump` restore drill (`123,974B`, `RTO=3.13s`, `1|3|71|23`); offsite `NOT_RUN` |
| `INV-012` | Application updates preserve supported pending operations | **`HUMAN_REVIEW_PENDING`** | Needs physical mobile app update test (`V10-MOB-001`) |
| `INV-013` | Failed persistence cannot be represented as confirmed success | **`AUTOMATED_PASS`** | `ClinicContext.tsx` ack-gated outbox + `tests/patient-ui-v5.mjs` |
| `INV-014` | Backup restoration requires appropriate authorization | **`NOT_RUN`** | Cloud offsite restore IAM policy not yet deployed |
| `INV-015` | Secrets are absent from unauthorized client artifacts | **`AUTOMATED_PASS`** | `MD-V10-INV-015-A` (`0` secrets in repo); `V10-SEC-ROTATE` still **OPEN** |
| `INV-016` | Account switching does not expose another account's local records | **`AUTOMATED_PASS`** | `no-store` API headers (`MD-V10-INV-020-A`); physical shared-device test `NOT_RUN` |
| `INV-017` | All mandatory audit events remain traceable | **`AUTOMATED_PASS`** | `audit_hash_chain` (`71` rows preserved in restore drill, `21` triggers on Supabase) |
| `INV-018` | Security controls cannot be bypassed through direct API access | **`AUTOMATED_PASS`** | `MD-V10-INV-018-A/B` (CSRF + prototype pollution + `npm run test:audit`) |
| `INV-019` | Approved migration preserves existing data | **`BLOCKED`** | `BUG-P1-007` (`integer -> bigint`) expand-and-contract migration pending |
| `INV-020` | Every critical failure has a documented recovery outcome | **`AUTOMATED_PASS`** | `V10_RISK_REGISTER.md` + `V10_THREAT_MODEL.md` |

## موانع باز مسدودکننده انتشار (تا رفع کامل، V10 = `BLOCKED`)
1. `V10-SEC-ROTATE`: تعویض رمز دیتابیس Supabase در داشبورد.
2. `BUG-P1-004`: تنظیم `STAFF_SESSION_SECRET` در سرور میزبان.
3. `BUG-P1-007`: مهاجرت کنترل‌شده `integer → bigint` در `src/db/schema.ts`.
4. `V10-DR-OFFSITE`: بکاپ آفلاین رمزنگاری‌شده + `PITR` واقعی روی محیط ابری.
5. `V10-PEN-001` / `V10-MOB-001` / `HUMAN_ACCEPTANCE`: تست نفوذ، تست دستگاه فیزیکی و تأیید مستقل انسانی.
