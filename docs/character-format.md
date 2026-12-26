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

browser storage in `app/imports/client/static/`
- `characterStore.js` saves a character, its properties and experiences together in IndexedDB (`dicecloud-characters`, store `characters`). A backup replacement is 1 transaction.
- On first open, watch for legacy writes for 3 s. If another tab writes during this check, show a preview without migrating. Finish saving in the old tab, close it and reload. The old format has no commit marker.
- Copy localStorage characters in the database creation transaction and read them back before mounting the app. The original keys remain and later edits in old tabs stay there. Download those edits from the old tab and open the file in the new app.
- If the copy fails, open the old data without saving and retry next load. If a save fails, download the unsaved characters before closing the tab.
- When the browser refuses IndexedDB, older characters may be stale. Open files and download edits normally. The app warns that it cannot save changes.
- Tabs refresh from IndexedDB after a commit. A stale tab cannot overwrite a changed or deleted character. Download its unsaved work before reloading.
- `staticData.js` keeps users, folders and the last 100 log entries per character in localStorage. Computed fields are rebuilt on open.
- text saved before `savedFormat` 2: kept once in IndexedDB `dicecloud-static-old`, store `texts`
- not compact, so a character opens before its libraries are loaded

Going back to a version that only reads localStorage

- Download each edited character in the new version. In the old version use **Open file**, confirm the replacement and check the sheet after a reload. Keep the downloaded file.
- After a rollback, the old version shows the earlier copy. Avoid clearing site data. The new saves stay in IndexedDB on that browser and origin. When the new version returns, download them there. Download any edits made during rollback separately before switching versions.
- For recovery while the old version is live, open the browser's storage inspector on the site. In IndexedDB → `dicecloud-characters` → `characters`, copy the raw string value of the character's `text` field into a UTF-8 JSON file. It should begin with `{`, without extra quotes or escapes. Open that file in the old version. Records without text mark deletions.
