#!/usr/bin/env bash
# Build the CLI's engine: the app's code without its interface, as one script.
# Usage: tools/build-cli.sh [outDir]   default cli/dist
# DEBUG=1 skips minifying: much faster, for local checks
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
OUT=$(mkdir -p "${1:-$REPO/cli/dist}" && cd "${1:-$REPO/cli/dist}" && pwd)
# Kept between builds, so that Meteor only compiles what changed
WORK=$REPO/build/cli
mkdir -p "$WORK/app"

# Fonts, images and server code are not needed to run the engine
rsync -a --delete --exclude .meteor/local --exclude node_modules --exclude /public --exclude /private \
  --exclude /server --exclude /client "$REPO/app/" "$WORK/app/"
ln -sfn "$REPO/app/node_modules" "$WORK/app/node_modules"
mkdir -p "$WORK/app/client"
cp "$REPO/cli/client-main.js" "$WORK/app/client/main.js"
rm -rf "$WORK/build"
(cd "$WORK/app" && meteor build ${DEBUG:+--debug} --directory "$WORK/build")

node - "$WORK/build/bundle/programs/web.browser" "$REPO/app/settings-static.json" "$OUT/engine.js" <<'JS'
const fs = require('fs');
const [dir, settingsFile, out] = process.argv.slice(2);
const { manifest } = JSON.parse(fs.readFileSync(`${dir}/program.json`, 'utf8'));
const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
const config = {
  meteorRelease: 'METEOR@2.16', meteorEnv: { NODE_ENV: 'production', TEST_METADATA: '{}' },
  PUBLIC_SETTINGS: settings.public, ROOT_URL: 'http://localhost', ROOT_URL_PATH_PREFIX: '',
  appId: 'dnd-cli', isModern: true, autoupdate: { versions: {} },
  DDP_DEFAULT_CONNECTION_URL: 'http://localhost',
};
const scripts = manifest.filter(item => item.where === 'client' && item.type === 'js')
  .map(item => fs.readFileSync(`${dir}/${item.path}`, 'utf8'));
fs.writeFileSync(out, [`var __meteor_runtime_config__ = ${JSON.stringify(config)};`, ...scripts].join('\n;\n'));
JS
echo "CLI engine written to $OUT/engine.js"
