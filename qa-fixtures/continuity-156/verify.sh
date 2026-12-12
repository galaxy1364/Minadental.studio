#!/usr/bin/env bash
set -euo pipefail
base=28c18789e8785eb873eb0a133848a30f30e21fdb
test "$GITHUB_REF" = refs/heads/qa/continuity-156-pagination-fixture-only
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
test "$(git rev-list --parents -n1 HEAD)" = "$GITHUB_SHA $base"
git diff --name-status "$base" HEAD | python3 -c 'import sys; rows=[x.split("\t") for x in sys.stdin.read().splitlines()]; expected={".github/workflows/qa-continuity-156-pagination.yml", *("qa-fixtures/continuity-156/"+p for p in ["pagination-postgres.test.mjs","read-page-fixture.sql","sse026b-ledger-candidate.sql","change-feed-page.mjs","browser.html","atomic-page-store.mjs","run-browser.py","verify.sh"])}; assert len(rows)==len(expected) and all(len(x)==2 and x[0]=="A" for x in rows) and {x[1] for x in rows}==expected, rows'
