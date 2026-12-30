do $$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p join pg_depend d on d.objid=p.oid and d.classid='pg_proc'::regclass and d.refclassid='pg_extension'::regclass and d.deptype='e' join pg_extension e on e.oid=d.refobjid where e.extname='http'
 loop
   execute format('revoke execute on function %s from public, anon, authenticated, service_role',f);
 end loop;
end $$;