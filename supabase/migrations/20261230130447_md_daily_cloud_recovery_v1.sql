-- Run after the two capture slots and normal restore check, before Tehran midnight.
create function md_daily.ensure_verified_today() returns text
language plpgsql security invoker set search_path = pg_catalog as $$
declare
  d date := (now() at time zone 'Asia/Tehran')::date;
  captured_now boolean := false;
begin
  if not pg_try_advisory_xact_lock(hashtext('md_daily.ensure_verified_today')) then
    return 'in_progress';
  end if;
  if exists (
    select from md_daily.runs r join md_daily.payloads p using(digest)
    join md_daily.restore_checks c using(day_tehran,digest)
    where r.day_tehran=d and r.tables_count=c.tables_checked and c.verified_at>=r.captured
  ) then return 'already_verified'; end if;
  if not exists (select from md_daily.runs where day_tehran=d) then
    perform md_daily.capture();
    captured_now := true;
  end if;
  if not exists (select from md_daily.runs where day_tehran=d) then
    raise exception 'Daily archive unavailable';
  end if;
  begin
    perform md_daily.verify_restore();
  exception when others then
    -- Keep a successfully captured archive even if the verification drill fails.
    raise warning 'MinaDental daily verification incomplete, SQLSTATE %', SQLSTATE;
    return 'verification_failed';
  end;
  return case when captured_now then 'captured_and_verified' else 'verified' end;
end $$;
revoke all on function md_daily.ensure_verified_today() from public, anon, authenticated, service_role;
select cron.schedule('minadental-recovery-v1','27 20 * * *','select md_daily.ensure_verified_today()');
