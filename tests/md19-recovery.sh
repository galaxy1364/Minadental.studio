#!/usr/bin/env bash
# Sourced only by the isolated MD18 fixture. Never accepts an external service URL.
test "$base" = 'http://127.0.0.1:3800'
test "$pg" = "md18-$$-db"
test "$web" = "md18-$$-web"
test "$(psqlqa -Atc 'select count(*) from clinics')" = 0
umask 077
export MD19_PASS
MD19_PASS=$(openssl rand -hex 24)
docker exec -i -e MD19_PASS "$web" node --import tsx --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import {pool} from './src/db/index.ts';
import {CLINIC_ID,setStaffPasswordSql} from './src/db/clinicRepo.ts';
const {rows:[info]}=await pool.query('select current_database() as db, exists(select from patients) as populated');
assert.equal(info.db,'md_qa_api');
assert.equal(info.populated,false);
await pool.query("insert into clinics(clinic_id,clinic_name,owner_email,reminder_prefs_json) values($1,'QA','owner@example.invalid',$2)",
  [CLINIC_ID,JSON.stringify({securityLock:{strictAdminOnlyEdit:false}})]);
await pool.query("insert into staff_members(id,clinic_id,name,email,role,share_model,permissions_json) values('secretary',$1,'QA','secretary@example.invalid','secretary','percent',$2)",
  [CLINIC_ID,JSON.stringify(['patients_write','appointments_write'])]);
await setStaffPasswordSql({staffId:'secretary',newPassword:process.env.MD19_PASS,actorUid:'qa',actorEmail:'owner@example.invalid',ctx:{isOwner:true,staff:{role:'admin'}}});
await pool.end();
NODE
jq -n '{identifier:"secretary@example.invalid",password:env.MD19_PASS}' |
  curl -fsS --max-time 15 -c "$tmp/session" -H 'Content-Type: application/json' --data-binary @- "$base/api/auth/staff-login" > "$tmp/login"
unset MD19_PASS
jq -e '.ok == true' "$tmp/login" >/dev/null
request=$(cat /proc/sys/kernel/random/uuid)
write_patient() {
  curl -fsS --max-time 15 -b "$tmp/session" -D "$tmp/headers" -H "Origin: $base" \
    -H 'Content-Type: application/json' -H "X-Idempotency-Key: $request" \
    --data '{"entityType":"patient","record":{"id":"qa-md19","fileNumber":"1051","phone":"09000000001","fullName":"بیمار آزمایشی"}}' \
    "$base/api/sql/entity" > "$tmp/result"
  jq -e '.ok == true and (.entityUpdatedAtIso | type == "string")' "$tmp/result" >/dev/null
}
wait_ready() {
  for attempt in {1..30}; do
    if curl -fs --max-time 4 "$base/api/ready" | jq -e '.ok and .dbOk' >/dev/null; then return 0; fi
    sleep 1
  done
  echo 'Service failed to recover' >&2
  return 1
}
confirm_replay() {
  write_patient
  grep -Eiq '^x-idempotent-replayed: true' "$tmp/headers"
  test "$(jq -r '.entityUpdatedAtIso' "$tmp/result")" = "$version"
  test "$(psqlqa -Atc 'select count(*) from patients')" = 1
  curl -fsS --max-time 15 -b "$tmp/session" "$base/api/sql/bootstrap" |
    jq -e '[.patients[] | select(.id=="qa-md19" and .fileNumber=="1051")] | length == 1' >/dev/null
}
write_patient
version=$(jq -r '.entityUpdatedAtIso' "$tmp/result")
test -n "$version"
docker stop -t 20 "$pg"
test "$(curl --max-time 8 -sS -o "$tmp/down" -w '%{http_code}' "$base/api/ready")" = 503
jq -e '.ok == false and .dbOk == false' "$tmp/down" >/dev/null
echo 'MD19 database outage detected with HTTP 503'
docker start "$pg"
wait_ready
confirm_replay
echo 'MD19 database restart preserved patient, revision and request identity'
docker restart -t 20 "$web"
wait_ready
confirm_replay
echo 'MD19 app restart preserved staff session and replayed the same patient write'
curl -fsS --max-time 15 -b "$tmp/session" -c "$tmp/session" -H "Origin: $base" \
  -H 'Content-Type: application/json' --data '{}' "$base/api/auth/staff-logout" > /dev/null
test "$(curl -sS --max-time 10 -b "$tmp/session" -o /dev/null -w '%{http_code}' "$base/api/sql/bootstrap")" = 401
echo 'MD19 signed-out bootstrap rejected'
