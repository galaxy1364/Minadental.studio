#!/usr/bin/env bash
set -euo pipefail
base=28c18789e8785eb873eb0a133848a30f30e21fdb
[[ "$GITHUB_REF" == refs/heads/qa/continuity-163-application-integration ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" && "$(git rev-parse HEAD^)" == "$base" ]]
[[ "$(git rev-list --count "$base..HEAD")" == 1 ]]
python3 - <<'PY'
import subprocess
expected={'.github/workflows/qa-continuity-163-application.yml',*('qa-integrations/continuity-163/'+x for x in ('apply-protected-kv-cas.py','prepare-integration.py','actual-vault-regression.append.mjs','check-targeted.py','stage.sh'))}
rows=subprocess.check_output(['git','diff','--name-status','HEAD^','HEAD'],text=True).splitlines()
assert len(rows)==len(expected) and all(x.startswith('A\t') for x in rows) and {x.split('\t',1)[1] for x in rows}==expected,'unexpected candidate paths'
PY
mkdir -p "$RUNNER_TEMP/md163-tools" "$RUNNER_TEMP/md163-evidence"
cp qa-integrations/continuity-163/* "$RUNNER_TEMP/md163-tools/"
{ git rev-parse HEAD HEAD^{tree} HEAD^; sha256sum "$RUNNER_TEMP/md163-tools/"*; } | tee "$RUNNER_TEMP/md163-evidence/identity.txt"
git checkout --detach "$base"
[[ -z "$(git status --porcelain)" ]]
