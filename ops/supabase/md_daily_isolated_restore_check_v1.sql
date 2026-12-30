create table md_daily.restore_checks (
 day_tehran date primary key, verified_at timestamptz not null, tables_checked integer not null, rows_checked bigint not null, digest bytea not null
);
alter table md_daily.restore_checks enable row level security;
revoke all on md_daily.restore_checks from public, anon, authenticated, service_role;
create function md_daily.verify_restore() returns void language plpgsql security invoker set search_path=pg_catalog as $$
declare
 d date := (now() at time zone 'Asia/Tehran')::date;
 doc jsonb; h bytea; n int; t record; cols text; matched boolean; checked int:=0; total bigint:=0;
begin
 select extensions.pgp_sym_decrypt(p.body,v.decrypted_secret)::jsonb,r.digest,r.tables_count into strict doc,h,n
 from md_daily.runs r join md_daily.payloads p using(digest) join vault.decrypted_secrets v on v.name='md_daily_snapshot_v1' where r.day_tehran=d;
 if extensions.digest(doc::text,'sha256') is distinct from h then raise exception 'archive checksum mismatch'; end if;
 for t in select c.oid,c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','p') and not c.relispartition and c.relname<>'clinic_backups' loop
  if jsonb_typeof(doc->t.relname::text) is distinct from 'array' then raise exception 'missing table %',t.relname; end if;
  select string_agg(quote_ident(attname),',' order by attnum) into cols from pg_attribute where attrelid=t.oid and attnum>0 and not attisdropped and attgenerated='';
  execute format('create temp table %I (like public.%I including constraints including indexes including generated) on commit drop',t.relname,t.relname);
  execute format('insert into pg_temp.%I (%s) select %s from jsonb_populate_recordset(null::public.%I,$1)',t.relname,cols,cols,t.relname) using doc->t.relname::text;
  execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),''[]''::jsonb)=$1 from pg_temp.%I x',t.relname) into matched using doc->t.relname::text;
  if matched is not true then raise exception 'restore mismatch %',t.relname; end if;
  total:=total+jsonb_array_length(doc->t.relname::text); checked:=checked+1;
 end loop;
 if checked<>n or checked<>(select count(*) from jsonb_object_keys(doc)) then raise exception 'schema coverage mismatch'; end if;
 alter table pg_temp.financial_installment_settlements add foreign key(operation_id) references pg_temp.financial_operation_receipts(operation_id);
 insert into md_daily.restore_checks values(d,clock_timestamp(),checked,total,h)
 on conflict(day_tehran) do update set verified_at=excluded.verified_at,tables_checked=excluded.tables_checked,rows_checked=excluded.rows_checked,digest=excluded.digest;
exception when others then raise exception 'archive drill failed, SQLSTATE %', SQLSTATE;
end $$;
revoke all on function md_daily.verify_restore() from public, anon, authenticated, service_role;
select md_daily.verify_restore();
select cron.schedule('minadental-restore-check-v1','25 20 * * *','select md_daily.verify_restore()');