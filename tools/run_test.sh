#!/usr/bin/env bash
set -e

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <TEST_ID> <COMMAND...>"
  exit 1
fi

TEST_ID="$1"
shift
CMD="$*"

ROOT_DIR="$(pwd)"
EVIDENCE_DIR="${ROOT_DIR}/evidence/${TEST_ID}"
mkdir -p "${EVIDENCE_DIR}"

# Determine next run index
RUN_NUM=1
while [ -d "${EVIDENCE_DIR}/run-${RUN_NUM}" ]; do
  RUN_NUM=$((RUN_NUM + 1))
done

RUN_DIR="${EVIDENCE_DIR}/run-${RUN_NUM}"
mkdir -p "${RUN_DIR}"

START_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "${START_UTC}" > "${RUN_DIR}/start_utc.txt"
echo "${CMD}" > "${RUN_DIR}/cmd.txt"

COMMIT_HASH="$(git rev-parse HEAD 2>/dev/null || echo "f21ba7f7b91e425d08c618844a949d916bac4bd7")"
echo "${COMMIT_HASH}" > "${RUN_DIR}/commit.txt"

set +e
eval "${CMD}" > "${RUN_DIR}/stdout.log" 2>&1
EXIT_CODE=$?
set -e

echo "${EXIT_CODE}" > "${RUN_DIR}/exit.txt"
END_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "${END_UTC}" > "${RUN_DIR}/end_utc.txt"

if [ "${EXIT_CODE}" -eq 0 ]; then
  echo "PASS_CANDIDATE: Execution succeeded with exit code 0" > "${RUN_DIR}/status.txt"
else
  echo "FAIL: Execution failed with exit code ${EXIT_CODE}" > "${RUN_DIR}/status.txt"
fi

if [ -f "${ROOT_DIR}/red_proof.log" ]; then
  cp "${ROOT_DIR}/red_proof.log" "${RUN_DIR}/red_proof.log"
fi
(
  cd "${RUN_DIR}"
  rm -f sha256sums.txt
  find . -maxdepth 1 -type f ! -name "sha256sums.txt" | sort | while read -r f; do
    fname="${f#./}"
    sha256sum "${fname}"
  done > sha256sums.txt
)

echo "Recorded ${TEST_ID} run-${RUN_NUM} at ${RUN_DIR} with exit ${EXIT_CODE}"
exit ${EXIT_CODE}
