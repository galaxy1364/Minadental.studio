#!/usr/bin/env bash
set -euo pipefail
base=28c18789e8785eb873eb0a133848a30f30e21fdb
[[ "$(git rev-parse HEAD^)" == "$base" ]]
[[ "$GITHUB_REF" == refs/heads/qa/continuity-160-vault-cas-fixture-only ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
[[ "$(git diff --name-only "$base" HEAD | wc -l)" -eq 10 ]]
while IFS=$'\t' read -r status file; do
  [[ "$status" == A ]]
  case "$file" in
    .github/workflows/qa-continuity-160-vault-cas.yml|qa-fixtures/continuity-160/browser.html|qa-fixtures/continuity-160/change-feed-page.mjs|qa-fixtures/continuity-160/clinicVault.mjs|qa-fixtures/continuity-160/run-browser.py|qa-fixtures/continuity-160/vault-cas.mjs|qa-fixtures/continuity-160/vault-checkpoint.mjs|qa-fixtures/continuity-160/validate.py|qa-fixtures/continuity-160/SHA256SUMS.txt|qa-fixtures/continuity-160/verify.sh) ;;
    *) exit 1;;
  esac
done < <(git diff --name-status "$base" HEAD)
(cd qa-fixtures/continuity-160; sha256sum -c SHA256SUMS.txt)
