create table md_daily.repo_health (
 singleton boolean primary key default true check(singleton),
 checked_at timestamptz not null, last_push timestamptz, state text not null, status_code int
);
alter table md_daily.repo_health enable row level security;
revoke all on md_daily.repo_health from public,anon,authenticated,service_role;
create function md_daily.repo_level(age_days integer) returns text language sql immutable security invoker set search_path=pg_catalog as $$
 select case when age_days is null or age_days<0 then 'unknown' when age_days>=55 then 'critical' when age_days>=45 then 'watch' else 'ok' end
$$;
create function md_daily.check_repo() returns text language plpgsql security invoker set search_path=pg_catalog
as $$
declare
  code int; data jsonb; pushed timestamptz; result text := 'unavailable';
begin
  if not pg_try_advisory_xact_lock(hashtext('md_daily.check_repo')) then return 'busy'; end if;
  begin
    select status,case when status=200 then content::jsonb end into code,data from extensions.http(('GET','https://api.github.com/repos/galaxy1364/Minadental.studio',array[extensions.http_header('User-Agent','MinaDental-Repo-Monitor'),extensions.http_header('Accept','application/vnd.github+json')],null,null)::extensions.http_request);
    if code=200 and data->>'id'='1480734151' and lower(data->>'full_name')='galaxy1364/minadental.studio' then
      pushed := (data->>'pushed_at')::timestamptz;
      result := case when (data->>'archived')::boolean or (data->>'disabled')::boolean then 'disabled'
        else md_daily.repo_level(floor(extract(epoch from (clock_timestamp()-pushed))/86400)::integer) end;
    end if;
  exception when others then
    result := 'unavailable';
  end;
  insert into md_daily.repo_health as h values(true,clock_timestamp(),pushed,result,code)
  on conflict(singleton) do update set checked_at=excluded.checked_at,last_push=coalesce(excluded.last_push,h.last_push),
    state=excluded.state,status_code=excluded.status_code;
  if result<>'ok' then raise warning 'MinaDental repository monitor %',result; end if;
  return result;
end $$;
revoke all on function md_daily.repo_level(integer), md_daily.check_repo() from public,anon,authenticated,service_role;
select cron.schedule('minadental-repo-v1','40 20 * * *','select md_daily.check_repo()');