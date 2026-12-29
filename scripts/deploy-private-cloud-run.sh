#!/usr/bin/env bash
# Run from a reviewed checkout in Google Cloud Shell. Requires a billed project,
# Cloud Run source deploy permissions, and a dedicated runtime service account.
# The runtime account needs secretAccessor on minadental-db-password only.
# Use the rotated password. Never pass the password on the command line.
set -euo pipefail
project=summer-berm-f01dl
region=us-west1
service=minadental-private
account="minadental-runtime@$project.iam.gserviceaccount.com"
secret=minadental-db-password
sha=$(git rev-parse HEAD)
cd "$(git rev-parse --show-toplevel)"
git cat-file -e "$sha:Dockerfile"
git cat-file -e "$sha:src/db/index.ts"
echo "Private deployment: $project / $region / $service @ $sha"
if [[ "${1:-}" == --check ]]; then exit 0; fi
[[ "${1:-}" == --deploy ]] || { echo 'Use --check or --deploy'; exit 2; }
[[ "${SUPABASE_PROJECT_REF:-}" =~ ^[a-z0-9]{20}$ ]] || { echo "Set SUPABASE_PROJECT_REF"; exit 1; }
[[ "$(gcloud config get-value project)" == "$project" ]] || { echo 'Wrong active Google project'; exit 1; }
gcloud iam service-accounts describe "$account" --project="$project" >/dev/null
version=$(gcloud secrets versions describe latest --secret="$secret" --project="$project" --format='value(name)')
version=${version##*/}
[[ "$version" =~ ^[0-9]+$ ]] || exit 1
# Upload only committed files, never the Cloud Shell home or local .env.
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
git archive "$sha" Dockerfile package.json package-lock.json index.html vite.config.ts tsconfig.json firebase-applet-config.json capacitor.config.json ios-ipa-manifest.json twa-manifest.json src public scripts/generate-tooth-icons.mjs server.ts docs/compliance/control-matrix.json | tar -x -C "$stage"
gcloud run deploy "$service" --project="$project" --region="$region" \
  --source="$stage" --service-account="$account" --no-allow-unauthenticated \
  --invoker-iam-check --min-instances=0 --max-instances=1 --memory=1Gi --port=3000 \
  --update-env-vars="SQL_HOST=aws-1-us-west-2.pooler.supabase.com,SQL_PORT=5432,SQL_DB_NAME=postgres,SQL_USER=postgres.$SUPABASE_PROJECT_REF,SQL_SSL=true,SQL_POOL_MAX=5" \
  --update-secrets="SQL_PASSWORD=$secret:$version"
url=$(gcloud run services describe "$service" --project="$project" --region="$region" --format='value(status.url)')
[[ "$url" == https://*.run.app ]] || exit 1
code=$(curl -sS -o /dev/null -w '%{http_code}' "$url/api/ready")
[[ "$code" == 403 || "$code" == 401 ]] || { echo 'Unexpected anonymous access result'; exit 1; }
printf 'header = "Authorization: Bearer %s"\n' "$(gcloud auth print-identity-token)" | curl -fsS --config - "$url/api/ready" | jq -e '.app == "MinaDental" and .dbOk == true and .ok == true'
echo "Private API ready: $url"
