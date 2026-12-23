#!/usr/bin/env bash
# Build DiceCloud as a static, backend-free site (e.g. for GitHub Pages).
# Usage: tools/build-static.sh <outDir> [pathPrefix]   e.g. tools/build-static.sh site /DiceCloud
# DEBUG=1 skips minifying: much faster, for local checks
set -euo pipefail
OUT=$(mkdir -p "$1" && cd "$1" && pwd)
PREFIX=${2:-}
REPO=$(cd "$(dirname "$0")/.." && pwd)
# Kept between builds, so that Meteor only compiles what changed
WORK=$REPO/build/static
mkdir -p "$WORK/app"

# Work on a copy so the source tree is untouched
rsync -a --delete --exclude .meteor/local --exclude node_modules "$REPO/app/" "$WORK/app/"
ln -sfn "$REPO/app/node_modules" "$WORK/app/node_modules"
node "$REPO/tools/inline-dynamic-imports.mjs" \
  "$WORK/app/imports/client/ui/router.js" \
  "$WORK/app/imports/client/ui/dialogStack/DialogComponentIndex.js"

rm -rf "$WORK/build"
(cd "$WORK/app" && meteor build ${DEBUG:+--debug} --directory "$WORK/build")

rm -rf "$OUT"/*
node "$REPO/tools/write-static-site.mjs" "$WORK/build/bundle/programs/web.browser" "$OUT" "$PREFIX"
mkdir -p "$OUT/libraries"
cp "$REPO"/libraries/*.json "$OUT/libraries/"
touch "$OUT/.nojekyll"
# The CLI downloads its engine from the site
if [ -z "${DEBUG:-}" ]; then
  "$REPO/tools/build-cli.sh"
  mkdir -p "$OUT/cli/dist"
  cp "$REPO/cli/dnd.mjs" "$OUT/cli/"
  cp "$REPO/cli/dist/engine.js" "$OUT/cli/dist/"
fi
echo "Static site written to $OUT"
