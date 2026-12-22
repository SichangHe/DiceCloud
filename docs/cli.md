# CLI
(authored by agents unless marked 🧑)

🧑 "It should have a CLI interface so that agents can directly. Edited"

`node cli/dnd.mjs --help` lists commands; edits a character file in place
- typical
    - `dnd new nemo.json --name Nemo --rules 2024`
    - `dnd choices nemo.json --todo`
    - `dnd options nemo.json "Starting Class"`
    - `dnd pick nemo.json "Starting Class" Bard`
- refused edit: exit 1, reason on stderr, file untouched
- `dnd set` skips the rules, for what no choice covers

how: `cli/client-main.js` replaces the app's entry point
- same rules, engine & file code as the site, w/o interface
- `cli/dnd.mjs` runs it in a Node `vm` context w/ a stand-in page
- needs Node >= 20 & a checkout, no Meteor
    - 1st run downloads the published engine to `cli/dist/engine.js`; delete it to update
    - `tools/build-cli.sh` builds it from the checkout instead
- `DND_ENGINE`, `DND_LIBRARIES` point elsewhere; `DND_DEBUG=1` prints stack traces
