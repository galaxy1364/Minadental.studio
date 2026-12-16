-- Migration 0004 UP: Application Roles, Session Context Helpers, and 100% Mandatory RLS Policies on ALL public tables
-- Reversible via 0004_rls_roles_and_policies.down.sql

-- 1. Create non-superuser, NOBYPASSRLS application roles (idempotent for both standard Postgres and Supabase)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_admin') THEN
    CREATE ROLE md_role_admin NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_doctor') THEN
    CREATE ROLE md_role_doctor NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_secretary') THEN
    CREATE ROLE md_role_secretary NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'md_role_patient') THEN
    CREATE ROLE md_role_patient NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- 2. Session context accessor functions (fail-closed: empty/missing returns NULL so equality fails)
CREATE OR REPLACE FUNCTION md_current_clinic_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.clinic_id', true), '');
$$;

CREATE OR REPLACE FUNCTION md_current_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.user_uid', true), '');
$$;

CREATE OR REPLACE FUNCTION md_current_patient_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.patient_id', true), '');
$$;

-- 3. Schema & sequence usage for application roles
GRANT USAGE ON SCHEMA public TO md_role_admin, md_role_doctor, md_role_secretary, md_role_patient;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO md_role_admin, md_role_doctor, md_role_secretary;
GRANT EXECUTE ON FUNCTION md_current_clinic_id(), md_current_uid(), md_current_patient_id()
  TO md_role_admin, md_role_doctor, md_role_secretary, md_role_patient;

-- Revoke any default privileges on all public tables from app roles before applying exact RBAC matrix
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, md_role_admin, md_role_doctor, md_role_secretary, md_role_patient', r.tablename);
  END LOOP;
END
$$;

-- Record migration 0004 BEFORE enabling FORCE ROW LEVEL SECURITY on schema_migrations
INSERT INTO schema_migrations (version) VALUES ('0004') ON CONFLICT (version) DO NOTHING;

-- 4. Enable AND Force RLS on EVERY table in public (zero tables without RLS)
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END
$$;

-- 5. Exact Least-Privilege Grants & Tenant-Scoped RLS Policies (23 tables x 4 roles x 4 ops)

-- [1] schema_migrations: admin SELECT only
GRANT SELECT ON schema_migrations TO md_role_admin;
CREATE POLICY p_schema_migrations_admin_sel ON schema_migrations FOR SELECT TO md_role_admin USING (true);

-- [2] users: admin CRUD (own clinic), doctor/secretary SELECT (own clinic), patient SELECT (own uid)
GRANT SELECT, INSERT, UPDATE, DELETE ON users TO md_role_admin;
GRANT SELECT ON users TO md_role_doctor, md_role_secretary, md_role_patient;
CREATE POLICY p_users_admin_all ON users FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_users_staff_sel ON users FOR SELECT TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_users_patient_sel ON users FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND uid = md_current_uid());

-- [3] clinics: admin CRUD (own clinic), doctor/secretary SELECT (own clinic), patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON clinics TO md_role_admin;
GRANT SELECT ON clinics TO md_role_doctor, md_role_secretary;
CREATE POLICY p_clinics_admin_all ON clinics FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_clinics_staff_sel ON clinics FOR SELECT TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());

-- [4] staff_members: admin CRUD (own clinic), doctor/secretary SELECT (own clinic), patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_members TO md_role_admin;
GRANT SELECT ON staff_members TO md_role_doctor, md_role_secretary;
CREATE POLICY p_staff_admin_all ON staff_members FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_staff_sel ON staff_members FOR SELECT TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());

-- [5] patients: admin CRUD, doctor S/U, secretary S/I/U, patient S own record
GRANT SELECT, INSERT, UPDATE, DELETE ON patients TO md_role_admin;
GRANT SELECT, UPDATE ON patients TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON patients TO md_role_secretary;
GRANT SELECT ON patients TO md_role_patient;
CREATE POLICY p_patients_admin_all ON patients FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_doctor_sel ON patients FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_doctor_upd ON patients FOR UPDATE TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_sec_sel ON patients FOR SELECT TO md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_sec_ins ON patients FOR INSERT TO md_role_secretary
  WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_sec_upd ON patients FOR UPDATE TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_patients_patient_sel ON patients FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND id = md_current_patient_id());

-- [6] appointments: admin CRUD, doctor S/U, secretary CRUD, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON appointments TO md_role_admin, md_role_secretary;
GRANT SELECT, UPDATE ON appointments TO md_role_doctor;
GRANT SELECT ON appointments TO md_role_patient;
CREATE POLICY p_appointments_admin_sec_all ON appointments FOR ALL TO md_role_admin, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_appointments_doctor_sel ON appointments FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_appointments_doctor_upd ON appointments FOR UPDATE TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_appointments_patient_sel ON appointments FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [7] treatments: admin CRUD, doctor S/I/U, secretary S, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON treatments TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON treatments TO md_role_doctor;
GRANT SELECT ON treatments TO md_role_secretary, md_role_patient;
CREATE POLICY p_treatments_admin_all ON treatments FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_treatments_doctor_siu ON treatments FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_treatments_sec_sel ON treatments FOR SELECT TO md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_treatments_patient_sel ON treatments FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [8] lab_orders: admin CRUD, doctor S/I/U, secretary S/I/U, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON lab_orders TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON lab_orders TO md_role_doctor, md_role_secretary;
GRANT SELECT ON lab_orders TO md_role_patient;
CREATE POLICY p_lab_orders_admin_all ON lab_orders FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_lab_orders_staff_siu ON lab_orders FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_lab_orders_patient_sel ON lab_orders FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [9] implant_cases: admin CRUD, doctor S/I/U, secretary S, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON implant_cases TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON implant_cases TO md_role_doctor;
GRANT SELECT ON implant_cases TO md_role_secretary, md_role_patient;
CREATE POLICY p_implant_admin_all ON implant_cases FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_implant_doctor_siu ON implant_cases FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_implant_sec_sel ON implant_cases FOR SELECT TO md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_implant_patient_sel ON implant_cases FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [10] financial_items: admin CRUD (paid/payments still blocked by immutability trigger), doctor S, secretary S/I/U, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON financial_items TO md_role_admin;
GRANT SELECT ON financial_items TO md_role_doctor, md_role_patient;
GRANT SELECT, INSERT, UPDATE ON financial_items TO md_role_secretary;
CREATE POLICY p_fin_admin_all ON financial_items FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_fin_doctor_sel ON financial_items FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_fin_sec_siu ON financial_items FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_fin_patient_sel ON financial_items FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [11] ledger_entries: STRICTLY APPEND-ONLY (U/D revoked & trigger-blocked for ALL roles)
GRANT SELECT, INSERT ON ledger_entries TO md_role_admin, md_role_secretary;
GRANT SELECT ON ledger_entries TO md_role_doctor, md_role_patient;
CREATE POLICY p_ledger_staff_sel ON ledger_entries FOR SELECT TO md_role_admin, md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_ledger_ins ON ledger_entries FOR INSERT TO md_role_admin, md_role_secretary
  WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_ledger_patient_sel ON ledger_entries FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [12] inventory_items: admin CRUD, doctor S, secretary S/I/U, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_items TO md_role_admin;
GRANT SELECT ON inventory_items TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON inventory_items TO md_role_secretary;
CREATE POLICY p_inv_admin_all ON inventory_items FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_inv_doctor_sel ON inventory_items FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_inv_sec_siu ON inventory_items FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [13] reminders: admin CRUD, doctor S/I/U, secretary CRUD, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON reminders TO md_role_admin, md_role_secretary;
GRANT SELECT, INSERT, UPDATE ON reminders TO md_role_doctor;
CREATE POLICY p_rem_admin_sec_all ON reminders FOR ALL TO md_role_admin, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_rem_doctor_siu ON reminders FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [14] clinic_messages: admin CRUD, doctor S, secretary S/I/U, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON clinic_messages TO md_role_admin;
GRANT SELECT ON clinic_messages TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON clinic_messages TO md_role_secretary;
CREATE POLICY p_msg_admin_all ON clinic_messages FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_msg_doctor_sel ON clinic_messages FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_msg_sec_siu ON clinic_messages FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [15] clinic_backups: admin CRUD ONLY
GRANT SELECT, INSERT, UPDATE, DELETE ON clinic_backups TO md_role_admin;
CREATE POLICY p_backups_admin_all ON clinic_backups FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [16] audit_logs: STRICTLY APPEND-ONLY (admin S/I, doctor/secretary I only, patient denied, U/D forbidden for ALL)
GRANT SELECT, INSERT ON audit_logs TO md_role_admin;
GRANT INSERT ON audit_logs TO md_role_doctor, md_role_secretary;
CREATE POLICY p_audit_admin_sel ON audit_logs FOR SELECT TO md_role_admin
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_audit_staff_ins ON audit_logs FOR INSERT TO md_role_admin, md_role_doctor, md_role_secretary
  WITH CHECK (clinic_id = md_current_clinic_id());

-- [17] audit_hash_chain: STRICTLY APPEND-ONLY (admin S/I only; all other roles denied; U/D forbidden for ALL)
GRANT SELECT, INSERT ON audit_hash_chain TO md_role_admin;
CREATE POLICY p_hash_chain_admin_sel ON audit_hash_chain FOR SELECT TO md_role_admin
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_hash_chain_admin_ins ON audit_hash_chain FOR INSERT TO md_role_admin
  WITH CHECK (clinic_id = md_current_clinic_id());

-- [18] patient_attachments: admin CRUD, doctor S/I/U, secretary S/I, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_attachments TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON patient_attachments TO md_role_doctor;
GRANT SELECT, INSERT ON patient_attachments TO md_role_secretary;
GRANT SELECT ON patient_attachments TO md_role_patient;
CREATE POLICY p_att_admin_all ON patient_attachments FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_att_doctor_siu ON patient_attachments FOR ALL TO md_role_doctor
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_att_sec_si ON patient_attachments FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_att_patient_sel ON patient_attachments FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [19] storage_objects: admin CRUD, doctor S/I, secretary S/I, patient S own (strict clinic + path prefix isolation)
GRANT SELECT, INSERT, UPDATE, DELETE ON storage_objects TO md_role_admin;
GRANT SELECT, INSERT ON storage_objects TO md_role_doctor, md_role_secretary;
GRANT SELECT ON storage_objects TO md_role_patient;
CREATE POLICY p_storage_admin_all ON storage_objects FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%')
  WITH CHECK (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%');
CREATE POLICY p_storage_staff_si ON storage_objects FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%')
  WITH CHECK (clinic_id = md_current_clinic_id() AND object_path LIKE md_current_clinic_id() || '/%');
CREATE POLICY p_storage_patient_sel ON storage_objects FOR SELECT TO md_role_patient
  USING (
    clinic_id = md_current_clinic_id()
    AND patient_id = md_current_patient_id()
    AND object_path LIKE md_current_clinic_id() || '/%'
  );

-- [20] patient_consents: admin CRUD, doctor S/I/U, secretary S/I/U, patient S own
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_consents TO md_role_admin;
GRANT SELECT, INSERT, UPDATE ON patient_consents TO md_role_doctor, md_role_secretary;
GRANT SELECT ON patient_consents TO md_role_patient;
CREATE POLICY p_consents_admin_all ON patient_consents FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_consents_staff_siu ON patient_consents FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_consents_patient_sel ON patient_consents FOR SELECT TO md_role_patient
  USING (clinic_id = md_current_clinic_id() AND patient_id = md_current_patient_id());

-- [21] patient_intakes: admin CRUD, doctor S, secretary S/I/U, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_intakes TO md_role_admin;
GRANT SELECT ON patient_intakes TO md_role_doctor;
GRANT SELECT, INSERT, UPDATE ON patient_intakes TO md_role_secretary;
CREATE POLICY p_intakes_admin_all ON patient_intakes FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_intakes_doctor_sel ON patient_intakes FOR SELECT TO md_role_doctor
  USING (clinic_id = md_current_clinic_id());
CREATE POLICY p_intakes_sec_siu ON patient_intakes FOR ALL TO md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [22] idempotency_keys: admin CRUD, doctor S/I, secretary S/I, patient denied
GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO md_role_admin;
GRANT SELECT, INSERT ON idempotency_keys TO md_role_doctor, md_role_secretary;
CREATE POLICY p_idem_admin_all ON idempotency_keys FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
CREATE POLICY p_idem_staff_si ON idempotency_keys FOR ALL TO md_role_doctor, md_role_secretary
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());

-- [23] rate_limits: admin CRUD only
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limits TO md_role_admin;
CREATE POLICY p_rate_admin_all ON rate_limits FOR ALL TO md_role_admin
  USING (clinic_id = md_current_clinic_id()) WITH CHECK (clinic_id = md_current_clinic_id());
