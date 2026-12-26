# Docs
(authored by agents unless marked 🧑)

a D&D 5e character app that runs entirely in the browser, forked from DiceCloud
- [builder](builder.md): how choices and their rules reach the Build tab and the CLI
- [character files](character-format.md): the compact format, opening and storing characters
- dice: `app/imports/client/ui/dice/`, thrown when a new log entry holds dice; they land on what the engine rolled
    - off switch in the log's title bar; no motion when the system asks for reduced motion
- play rules: `app/imports/api/engine/`
    - short rest: asks which hit dice to roll while hurt, `applyResetTask.ts`
    - thrown weapons & ammunition: no item chosen = the weapon itself, else the 1st stack with the tag, `linkTypeDependencies.js`
- [cli](cli.md): editing characters without the browser
- [resource usage](../resource_usage.md): cost of builds and tests

build & check
- needs Meteor 2.16 in `~/.meteor`, Node >= 20; `cd app && meteor npm ci`
- `SAMPLE=character.json CHROME=/path/to/chrome tools/check.sh`: build & run CLI and browser tests
    - `SAMPLE`: a full DiceCloud export; without it 2 scenarios are skipped
    - browser tests need `npm i --prefix build/uitest playwright-core@1.52.0`
    - `STORAGE_TESTS=1 CHROME=/path/to/chrome node tools/ui-test.mjs build/site` runs the storage cases separately on a local site build
    - for either suite use `BROWSER=firefox` or `BROWSER=webkit` instead of `CHROME` after installing those browsers with Playwright. WebKit storage cases use 390×844.
- `tools/build-static.sh OUT [PATH_PREFIX]`: the site
- `tools/build-cli.sh`: the CLI's engine
- pushing `fork` deploys the site and the CLI's engine through GitHub Actions; no tests run there, so run `tools/check.sh` first
