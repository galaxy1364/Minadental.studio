alter function public.fn_block_audit_mutation() set search_path=pg_catalog, pg_temp;
alter function public.fn_block_ledger_mutation() set search_path=pg_catalog, pg_temp;
alter function public.fn_block_payment_mutation() set search_path=pg_catalog, pg_temp;
alter function public.md_current_clinic_id() set search_path=pg_catalog, pg_temp;
alter function public.md_current_patient_id() set search_path=pg_catalog, pg_temp;
alter function public.md_current_uid() set search_path=pg_catalog, pg_temp;
revoke execute on function public.fn_capture_audit_log(), public.rls_auto_enable() from public,anon,authenticated;
do $check$
begin
 perform set_config('app.clinic_id','md-proof',true);
 if public.md_current_clinic_id() is distinct from 'md-proof' then raise exception 'clinic scope failed'; end if;
 if exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in ('fn_capture_audit_log','rls_auto_enable') and (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute'))) then raise exception 'unexpected routine grant'; end if;
end $check$;