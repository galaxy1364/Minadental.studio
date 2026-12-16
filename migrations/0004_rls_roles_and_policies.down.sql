-- Migration 0004 DOWN: Drop all RLS policies, disable RLS, revoke grants, and drop helper functions

DO $$
DECLARE
  pol RECORD;
  tbl RECORD;
BEGIN
  FOR pol IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;

  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY', tbl.tablename);
    EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', tbl.tablename);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM md_role_admin, md_role_doctor, md_role_secretary, md_role_patient', tbl.tablename);
  END LOOP;
END
$$;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM md_role_admin, md_role_doctor, md_role_secretary, md_role_patient;
REVOKE USAGE ON SCHEMA public FROM md_role_admin, md_role_doctor, md_role_secretary, md_role_patient;

DROP FUNCTION IF EXISTS md_current_patient_id();
DROP FUNCTION IF EXISTS md_current_uid();
DROP FUNCTION IF EXISTS md_current_clinic_id();

DELETE FROM schema_migrations WHERE version = '0004';
