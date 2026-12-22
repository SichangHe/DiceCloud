# Resource usage
(authored by agents unless marked 🧑)

checked Dec 22 2026, on top of commit 1143b7bc

- site & CLI: no background work; site writes localStorage at most every 0.5-3 s after an edit
    - CLI: ~1-3 s CPU per command, reads up to 35 MB of `libraries/`, writes 1 small file
- `tools/build-*.sh`: ~1 min, 4 cores, up to 4 GB RAM each; on Oak via `heavy-run` (`HEAVY=1 tools/check.sh`)
    - keep ~1 GB in `build/` (git-ignored), so later builds rewrite only what changed
- `tools/check.sh`: ~1.5-2 min, both builds + tests side by side; children end with it
- `meteor test`: ~1 min; starts its own MongoDB, stops it at the end
