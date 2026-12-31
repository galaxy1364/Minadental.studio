#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
export RUNNER_TEMP
RUNNER_TEMP=$(mktemp -d)
export MD_DISPOSABLE_QA=yes MINADENTAL_NO_AUTO_START=1 SQL_HOST=127.0.0.1 SQL_PORT=55448
export SQL_USER=postgres SQL_DB_NAME=md_qa_varpay SQL_PASSWORD=qa_only SQL_SSL=false DATABASE_URL=''
export MD_VERIFIED_STORAGE_UNIT=TOMAN
export MD20_KEY MD20_LOGIN STAFF_SESSION_SECRET DELETE_LOCK_SECRET MD20_SOURCE
MD20_KEY=$(openssl rand -hex 32)
MD20_LOGIN=$(openssl rand -hex 24)
STAFF_SESSION_SECRET=$(openssl rand -hex 32)
DELETE_LOCK_SECRET=$(openssl rand -hex 32)
source_id=''
target_id=''
cleanup() {
  for id in "$source_id" "$target_id"; do
    [[ -z "$id" ]] || docker rm -fv "$id" >/dev/null 2>&1 || true
  done
  rm -rf "$RUNNER_TEMP"
}
trap cleanup EXIT
fresh() {
  docker run -d --tmpfs /var/lib/postgresql/data:rw,size=512m \
    -p 127.0.0.1:55448:5432 -e POSTGRES_PASSWORD=qa_only -e POSTGRES_DB=md_qa_varpay postgres:17-bookworm
}
ready() {
  for i in {1..45}; do
    if docker exec "$1" pg_isready -h 127.0.0.1 -U postgres -d md_qa_varpay >/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
source_id=$(fresh)
MD20_SOURCE=$source_id
ready "$source_id"
docker exec "$source_id" psql -U postgres -d md_qa_varpay -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION pg_trgm'
./node_modules/.bin/drizzle-kit push --dialect=postgresql --schema=./src/db/schema.ts --url=postgresql://postgres:qa_only@127.0.0.1:55448/md_qa_varpay
for f in src/db/migrations/01[4-9]_*.sql; do
  docker exec -i "$source_id" psql -X -U postgres -d md_qa_varpay -v ON_ERROR_STOP=1 < "$f"
done
node --import tsx src/db/preflight.ts
node --import tsx tests/variable-payments-e2e.mjs
rm "$RUNNER_TEMP/md-varpay-snapshot.json"
node --import tsx tests/md20-restore.mjs seal
test -s "$RUNNER_TEMP/backup.enc"
docker rm -fv "$source_id"
if docker inspect "$source_id" >/dev/null 2>&1; then exit 1; fi
echo 'MD20 source container removed with tmpfs; no plaintext snapshot retained'
target_id=$(fresh)
test "$source_id" != "$target_id"
ready "$target_id"
test "$(docker exec "$target_id" psql -XAt -U postgres -d md_qa_varpay -c "select count(*) from pg_tables where schemaname='public'")" = 0
node --import tsx tests/md20-restore.mjs open |
  docker exec -i "$target_id" pg_restore --single-transaction --exit-on-error -U postgres -d md_qa_varpay
node --import tsx src/db/preflight.ts
node --import tsx tests/md20-restore.mjs verify
