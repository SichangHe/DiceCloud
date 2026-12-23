#!/usr/bin/env bash
# Build both targets unminified and run every test, in parallel. Prints failures.
# Usage: [SAMPLE=dicecloud-export.json] CHROME=/path/to/chrome tools/check.sh
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/logs
run() { "${@:2}" > "build/logs/$1.log" 2>&1 || { echo "FAILED $1: build/logs/$1.log"; return 1; }; }
export DEBUG=1
(run build-cli ${HEAVY:+heavy-run 5 4 --} tools/build-cli.sh && run cli-test timeout 110 node --test cli/test.mjs) & cli=$!
(run build-static ${HEAVY:+heavy-run 6 4 --} tools/build-static.sh build/site && run ui-test timeout 110 node tools/ui-test.mjs build/site) & ui=$!
status=0; wait $cli || status=1; wait $ui || status=1
exit $status
