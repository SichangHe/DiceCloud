#!/usr/bin/env bash
# Build DiceCloud as a static, backend-free site (e.g. for GitHub Pages).
# Usage: tools/build-static.sh <outDir> [pathPrefix]   e.g. tools/build-static.sh site /DiceCloud
set -euo pipefail
OUT=$(mkdir -p "$1" && cd "$1" && pwd)
PREFIX=${2:-}
REPO=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Work on a copy so the source tree is untouched
rsync -a --exclude .meteor/local --exclude node_modules "$REPO/app/" "$WORK/app/"
ln -s "$REPO/app/node_modules" "$WORK/app/node_modules"
node "$REPO/tools/inline-dynamic-imports.mjs" \
  "$WORK/app/imports/client/ui/router.js" \
  "$WORK/app/imports/client/ui/dialogStack/DialogComponentIndex.js"

(cd "$WORK/app" && meteor build --directory "$WORK/build")

rm -rf "$OUT"/*
node "$REPO/tools/write-static-site.mjs" "$WORK/build/bundle/programs/web.browser" "$OUT" "$PREFIX"
mkdir -p "$OUT/libraries"
cp "$REPO"/libraries/*.json "$OUT/libraries/"
touch "$OUT/.nojekyll"
echo "Static site written to $OUT"
