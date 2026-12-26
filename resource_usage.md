# Resource usage
(authored by agents unless marked 🧑)

checked Dec 23 2026, on top of commit 176eb715

- site & CLI: no background work when idle. The first edit starts a write before the next paint. The site batches further writes over 0.5–3 s. It serializes the sheets in memory, writes changed characters to IndexedDB and keeps logs and preferences in localStorage.
    - CLI: ~1-3 s CPU per command, reads up to 35 MB of `libraries/`, writes 1 small file
    - dice animation: draws for ~1 s per roll, nothing in between
- `tools/build-*.sh`: ~1 min, 4 cores, up to 4 GB RAM each; on Oak via `heavy-run` (`HEAVY=1 tools/check.sh`)
    - capped lower it still finishes, slower: CLI 2 GB, site 3 GB (~7 min on a loaded Oak)
    - keep ~1 GB in `build/` (git-ignored), so later builds rewrite only what changed
- `tools/check.sh`: ~2-4 min, both builds + tests side by side; children end with it
- `meteor test`: ~1 min; starts its own MongoDB, stops it at the end

Oak, Dec 26 2026, e01d83f0, cold debug builds in tmpfs

- Separate `heavy-run 5 3` jobs, with the Meteor toolchain unpacked beforehand
    - CLI build and 1 test used 191 CPU seconds and peaked at 4.4 GB
    - site build including cleanup of the CLI work directory used 118 CPU seconds and peaked at 3.5 GB
    - unpacking Meteor and building in the same 5 GB job hit the memory limit
- Browser checks read the local build and libraries and write temporary profiles, screenshots and character files. Run the 2 old-file scenarios separately if Chromium exits during the full suite.
- Dec 26 storage change, cached site rebuild and 12 headless storage tests together used 163 CPU seconds in `heavy-run 6 3`. The cold build hit a 5 GB cap on 1 run. Run the storage tests separately from the main suite. They include synthetic 3 MiB backups in temporary browser profiles.
- Dec 26 cross-browser runs, 3 scenarios at a time in 1 browser. Firefox storage tests used 205 CPU seconds and peaked at 2.1 GB. The first WebKit run of both suites used 347 CPU seconds. Use `heavy-run 6 3` for each browser, with temporary profiles and builds in tmpfs.
