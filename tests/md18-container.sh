#!/usr/bin/env bash
# Disposable CI fixture only. No host database or provider credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
image=md18-qa:local
tmp=$(mktemp -d)
net="md18-$$"
pg="$net-db"
web="$net-web"
cleanup() {
  docker rm -f -v "$web" "$pg" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
docker build -t "$image" .
docker network create "$net"
docker run -d --name "$pg" --network "$net" --network-alias qa-db \
  -e POSTGRES_DB=md_qa_api -e POSTGRES_PASSWORD=qa_only postgres:17-bookworm
for i in {1..40}; do
  docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d md_qa_api && break
  sleep 1
done
psqlqa() {
  docker exec "$pg" psql -X -v ON_ERROR_STOP=1 -U postgres -d md_qa_api "$@"
}
psqlqa -c 'CREATE EXTENSION pg_trgm'
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=qa-db \
  -addext 'subjectAltName=DNS:qa-db' -keyout "$tmp/db.key" -out "$tmp/db.crt" 2>/dev/null
chmod 644 "$tmp/db.crt"
docker cp "$tmp/db.crt" "$pg:/tmp/db.crt"
docker cp "$tmp/db.key" "$pg:/tmp/db.key"
docker exec -u root "$pg" sh -ec 'chown postgres:postgres /tmp/db.key && chmod 600 /tmp/db.key'
psqlqa -c "ALTER SYSTEM SET ssl_cert_file='/tmp/db.crt'" \
  -c "ALTER SYSTEM SET ssl_key_file='/tmp/db.key'" -c "ALTER SYSTEM SET ssl=on" -c 'SELECT pg_reload_conf()'
docker run --rm --network "container:$pg" "$image" ./node_modules/.bin/drizzle-kit push \
  --dialect=postgresql --schema=./src/db/schema.ts --url=postgresql://postgres:qa_only@127.0.0.1:5432/md_qa_api
docker run --rm --network "container:$pg" -e MD_DISPOSABLE_QA=yes -e SQL_USER=postgres \
  -e SQL_HOST=127.0.0.1 -e SQL_PORT=5432 -e SQL_PASSWORD=qa_only -e SQL_DB_NAME=md_qa_api \
  -v "$PWD/tests/md17-migrations.mjs:/app/tests/md17-migrations.mjs:ro" \
  "$image" node --import tsx tests/md17-migrations.mjs
export STAFF_SESSION_SECRET=$(openssl rand -hex 32)
export DELETE_LOCK_SECRET=$(openssl rand -hex 32)
export DATABASE_URL=postgresql://postgres:qa_only@qa-db:5432/md_qa_api
args=(--network "$net" --memory=512m --memory-swap=512m --cpus=1 -e STAFF_SESSION_SECRET -e DELETE_LOCK_SECRET
  -e DATABASE_URL -e SQL_SSL=true -e SQL_POOL_MAX=3 -e MD_VERIFIED_STORAGE_UNIT=TOMAN -e PORT=3800)
config=deploy/railway-qa.json
cmd=$(jq -er .deploy.startCommand "$config")
path=$(jq -er .deploy.healthcheckPath "$config")
test "$path" = /api/ready
# An unknown CA must stop startup even when credentials and schema are valid.
if docker run --rm "${args[@]}" "$image" node --import tsx src/db/qa-start.mjs >"$tmp/negative" 2>&1; then
  echo 'Untrusted certificate unexpectedly accepted' >&2
  exit 1
fi
grep -F 'Clinic preflight failed' "$tmp/negative"
docker run -d --name "$web" "${args[@]}" -e SQL_CA_FILE=/tmp/db.crt \
  -v "$tmp/db.crt:/tmp/db.crt:ro" -p 127.0.0.1:3800:3800 "$image" /bin/sh -c "$cmd"
base=http://127.0.0.1:3800
curl -fsS --retry 15 --retry-all-errors --retry-delay 2 --max-time 5 "$base$path" | jq -e '.ok and .dbOk and .app=="MinaDental"'
curl -fsS "$base/" >"$tmp/index"
grep -q 'id="root"' "$tmp/index"
test "$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/sql/bootstrap")" = 401
test "$(psqlqa -Atc "SELECT count(*) FROM pg_stat_ssl WHERE ssl AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname='md_qa_api' AND client_addr IS NOT NULL)")" -gt 0
docker logs "$web" 2>&1 | grep -F 'Clinic schema readable.'
docker stats --no-stream --format '{{.MemUsage}}' "$web"
echo 'MD18 isolated TLS, readiness, web assets and signed-out access passed'

source tests/md19-recovery.sh
