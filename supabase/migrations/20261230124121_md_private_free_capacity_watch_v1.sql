-- Project-level estimates only. No file contents, patient records or keys.
create table md_daily.capacity_status (
 singleton boolean primary key default true check(singleton),
 sampled_at timestamptz not null,
 db_bytes bigint not null, file_bytes numeric not null, unknown_files bigint not null,
 db_level text not null, file_level text not null, verified_day date
);
alter table md_daily.capacity_status enable row level security;
revoke all on md_daily.capacity_status from public, anon, authenticated, service_role;

create function md_daily.capacity_level(used_bytes numeric, budget numeric, incomplete boolean)
returns text language sql immutable security invoker set search_path = pg_catalog as $$
 select case when budget is null or budget <= 0 or used_bytes is null or used_bytes < 0 then 'unknown'
             when used_bytes >= budget * 0.90 then 'critical'
             when used_bytes >= budget * 0.70 then 'watch'
             when incomplete is not false then 'unknown' else 'ok' end
$$;
revoke all on function md_daily.capacity_level(numeric,numeric,boolean) from public, anon, authenticated, service_role;

create function md_daily.sample_capacity() returns void language plpgsql security invoker
 set search_path = pg_catalog as $$
declare
 t timestamp := now() at time zone 'Asia/Tehran';
 s md_daily.capacity_status%rowtype;
begin
 s.sampled_at := now();
 s.db_bytes := pg_database_size(current_database());
 select coalesce(sum(bytes),0), count(*) filter(where bytes is null)
 into s.file_bytes,s.unknown_files
 from (select case when metadata->>'size' ~ '^[0-9]{1,20}$' then (metadata->>'size')::numeric end bytes from storage.objects) f;
 s.db_level := md_daily.capacity_level(s.db_bytes,500000000,false);
 s.file_level := md_daily.capacity_level(s.file_bytes,1000000000,s.unknown_files>0);
 select max(c.day_tehran) into s.verified_day from md_daily.restore_checks c
 join md_daily.runs r using(day_tehran,digest) join md_daily.payloads p using(digest)
 where c.tables_checked=r.tables_count and c.day_tehran<=t::date;
 insert into md_daily.capacity_status values(true,s.sampled_at,s.db_bytes,s.file_bytes,s.unknown_files,s.db_level,s.file_level,s.verified_day)
 on conflict(singleton) do update set sampled_at=s.sampled_at,db_bytes=s.db_bytes,file_bytes=s.file_bytes,
 unknown_files=s.unknown_files,db_level=s.db_level,file_level=s.file_level,verified_day=s.verified_day
 where md_daily.capacity_status.sampled_at<=s.sampled_at;
 if s.db_level <> 'ok' or s.file_level <> 'ok' or s.verified_day is null or s.verified_day<(t-interval '23 hours 58 minutes')::date then
   raise warning 'MinaDental capacity DB % Storage % last verified %',s.db_level,s.file_level,s.verified_day;
 end if;
end $$;
revoke all on function md_daily.sample_capacity() from public, anon, authenticated, service_role;
select md_daily.sample_capacity();
select cron.schedule('minadental-capacity-v1','28 */4 * * *','select md_daily.sample_capacity()');
