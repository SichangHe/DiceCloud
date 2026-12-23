# Character files
(authored by agents unless marked 🧑)

🧑 "Feed it in either via file upload or by pointing to a file on the internet that. The UI will fetch, and then you use local storage to remember. And be able to download it back"

compact format `dnd-character/1`: code in `app/imports/api/builder/compactCharacter.js`
- keeps what the player chose
    - drops what the engine computes, what the bundled libraries say, and the roll log
- JSON, 1 property per line, so git shows what changed
- top: `id`, `name`, ..., `libraries` needed to read it, `experiences`
- `sheet`: tree of properties
    - `lib`: library entry it came from; `name` is only for readers
    - `set`, `unset`: fields that differ from that entry
    - `full`: all fields, when no bundled library has it
    - `children`
- depends on `libraries/`: updating a library updates characters that use it
    - removing an entry breaks them; the error names the property

also opens: older exports of this app, DiceCloud API exports, whole backups

opening
- file: character list, `open file`
- link: character list, `open link`, or share `/open?url=LINK`
    - GitHub file pages work; other sites must allow cross-origin reads
- same `id` already here: asks before replacing
    - replaces properties and experiences, keeps the roll log
- damaged file: refused, nothing changes
- property ids another character uses: get new ones, so a copy never takes from the original

browser storage: `savedDocs` in `app/imports/client/static/staticData.js`
- localStorage, ~5 MB: full properties w/o computed fields, last 100 log entries each
- 2 tabs: each takes over what the other saved; if both changed a document, the last to save wins
- text saved before `savedFormat` 2: kept once in IndexedDB `dicecloud-static-old`, store `texts`
- not compact, so a character opens before its libraries are loaded
