#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <TEST_ID> <COMMAND...>"
  exit 1
fi

TEST_ID="$1"
shift
CMD="$*"

export TZ="${TZ:-Asia/Tehran}"
export TEST_SEED="${TEST_SEED:-20261214}"

ROOT_DIR="$(pwd)"
EVIDENCE_ROOT="${EVIDENCE_ROOT:-/var/tmp/minadental-evidence}"
EVIDENCE_DIR="${EVIDENCE_ROOT}/${TEST_ID}"
mkdir -p "${EVIDENCE_DIR}"

# Determine next monotonic run index (OB9: never overwrite or delete prior runs)
RUN_NUM=1
while [ -d "${EVIDENCE_DIR}/run-${RUN_NUM}" ]; do
  RUN_NUM=$((RUN_NUM + 1))
done

RUN_DIR="${EVIDENCE_DIR}/run-${RUN_NUM}"
mkdir -p "${RUN_DIR}"

# Clear any stale workspace-root artifacts BEFORE execution (R23/R32)
rm -f "${ROOT_DIR}/red_proof.log" "${ROOT_DIR}/junit.xml" "${ROOT_DIR}/psql_output.txt" "${ROOT_DIR}/explain_report.txt" "${ROOT_DIR}/rls_matrix.txt" "${ROOT_DIR}/restore_log.txt" "${ROOT_DIR}/db_after.txt" "${ROOT_DIR}/db_before_after.txt" "${ROOT_DIR}/fault_injection.log" "${ROOT_DIR}/reconciliation_report.txt" "${ROOT_DIR}/reconciliation.txt" "${ROOT_DIR}/video.webm" "${ROOT_DIR}/device_screen.mp4" "${ROOT_DIR}/trace.zip" "${ROOT_DIR}/ui_report.json" "${ROOT_DIR}/poc_request_response.txt" "${ROOT_DIR}/k6_summary.json" "${ROOT_DIR}"/ui_*.png "${ROOT_DIR}"/http_transcript.* "${ROOT_DIR}"/contract_report.* "${ROOT_DIR}"/report.* "${ROOT_DIR}"/coverage-report.* "${ROOT_DIR}"/mutation-report.* "${ROOT_DIR}"/e2e_report.* "${ROOT_DIR}"/signoff.*

START_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "${START_UTC}" > "${RUN_DIR}/start_utc.txt"
echo "${CMD}" > "${RUN_DIR}/cmd.txt"
echo "${TZ}" > "${RUN_DIR}/tz.txt"
echo "${TEST_SEED}" > "${RUN_DIR}/seed.txt"

COMMIT_HASH="$(git rev-parse HEAD 2>/dev/null || echo "${GITHUB_SHA:-workspace-head}")"
echo "${COMMIT_HASH}" > "${RUN_DIR}/commit.txt"

set +e
eval "${CMD}" > "${RUN_DIR}/stdout.log" 2>&1
EXIT_CODE=$?
set -e

echo "${EXIT_CODE}" > "${RUN_DIR}/exit.txt"
END_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "${END_UTC}" > "${RUN_DIR}/end_utc.txt"

# OB6: Empty stdout or skipped/0-tests detected -> force FAIL
STATUS_REASON=""
if [ "${EXIT_CODE}" -ne 0 ]; then
  STATUS_REASON="FAIL: Execution failed with exit code ${EXIT_CODE}"
elif [ ! -s "${RUN_DIR}/stdout.log" ]; then
  EXIT_CODE=1
  echo "1" > "${RUN_DIR}/exit.txt"
  STATUS_REASON="FAIL: OB6 empty stdout.log"
elif grep -Eq '(skipped=[1-9]|0 tests ran|total=0)' "${RUN_DIR}/stdout.log"; then
  EXIT_CODE=1
  echo "1" > "${RUN_DIR}/exit.txt"
  STATUS_REASON="FAIL: OB6 skipped or zero-test execution detected"
else
  STATUS_REASON="PASS_CANDIDATE: Execution succeeded with exit code 0 (TZ=${TZ}, TEST_SEED=${TEST_SEED})"
fi

echo "${STATUS_REASON}" > "${RUN_DIR}/status.txt"

# Move fresh artifacts produced by THIS run into RUN_DIR so nothing leaks across runs
for exact_art in red_proof.log junit.xml psql_output.txt explain_report.txt rls_matrix.txt restore_log.txt db_after.txt db_before_after.txt fault_injection.log reconciliation_report.txt reconciliation.txt video.webm device_screen.mp4 trace.zip ui_report.json poc_request_response.txt k6_summary.json; do
  if [ -f "${ROOT_DIR}/${exact_art}" ]; then
    mv "${ROOT_DIR}/${exact_art}" "${RUN_DIR}/${exact_art}"
  fi
done
for rpt in "${ROOT_DIR}"/ui_*.png "${ROOT_DIR}"/http_transcript.* "${ROOT_DIR}"/contract_report.* "${ROOT_DIR}"/report.* "${ROOT_DIR}"/coverage-report.* "${ROOT_DIR}"/mutation-report.* "${ROOT_DIR}"/e2e_report.* "${ROOT_DIR}"/signoff.*; do
  if [ -f "${rpt}" ]; then
    mv "${rpt}" "${RUN_DIR}/$(basename "${rpt}")"
  fi
done

(
  cd "${RUN_DIR}"
  rm -f sha256sums.txt
  find . -maxdepth 1 -type f ! -name "sha256sums.txt" | sort | while read -r f; do
    fname="${f#./}"
    sha256sum "${fname}"
  done > sha256sums.txt
)

echo "Recorded ${TEST_ID} run-${RUN_NUM} at ${RUN_DIR} with exit ${EXIT_CODE}"
exit "${EXIT_CODE}"
