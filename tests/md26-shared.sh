#!/usr/bin/env bash
# Linux CI, disposable loopback upstreams, Caddy local test CA only.
set -euo pipefail
tmp=$(mktemp -d)
container=md26-$$
trap 'docker rm -f "$container" >/dev/null 2>&1 || true; kill ${site:-} ${clinic:-} 2>/dev/null || true; rm -rf "$tmp"' EXIT
mkdir "$tmp/site" "$tmp/clinic"
echo website > "$tmp/site/index.html"
echo clinic > "$tmp/clinic/index.html"
python3 -m http.server 3100 --bind 127.0.0.1 --directory "$tmp/site" & site=$!
python3 -m http.server 3000 --bind 127.0.0.1 --directory "$tmp/clinic" & clinic=$!
docker run -d --name "$container" --network host -e SITE_HOST=www.localhost -e CLINIC_HOST=app.localhost \
  -v "$PWD/deploy/Caddyfile.shared:/etc/caddy/Caddyfile:ro" caddy:2-alpine
for i in {1..30}; do
  if docker cp "$container:/data/caddy/pki/authorities/local/root.crt" "$tmp/root.crt" 2>/dev/null; then break; fi
  sleep 1
done
fetch() {
  curl -sS --noproxy '*' --cacert "$tmp/root.crt" --resolve www.localhost:443:127.0.0.1 --resolve app.localhost:443:127.0.0.1 "$@"
}
test "$(fetch --retry 5 --retry-all-errors https://www.localhost/)" = website
test "$(fetch https://app.localhost/)" = clinic
test "$(fetch -o /dev/null -w '%{http_code} %{redirect_url}' 'https://www.localhost/book?discard=test')" = '302 https://app.localhost/?book=clinic'
test "$(fetch -L https://www.localhost/book)" = clinic
test "$(fetch -o /dev/null -w '%{http_code}' https://www.localhost/api/sql/bootstrap)" = 404
echo 'MD26 distinct HTTPS upstreams and booking redirect passed'
