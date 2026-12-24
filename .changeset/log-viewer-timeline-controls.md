---
'@aceshooting/lyra-ui': minor
---

- `lr-log-viewer` can leave out its export control (`without-export`), the copy buttons (`without-copy`) or the whole toolbar (`without-toolbar`).
- Fixed: `lr-log-viewer` no longer presents an entry without a recognized level as "info". Such an entry has no level in its row, its events, its copied text and the export; it is not counted by a level filter and is hidden while any level is selected.
- `lr-log-viewer` measures its rows, so wrapped messages and opened details no longer shift the scroll position, jumps, search stepping or following. The first visible entry stays in place while entries are appended or evicted, and focus, selection and the active match stay on their entries.
- An entry can carry a short `note`, such as "2 fields withheld", shown in its row and part of the row's accessible name.
- `max-field-length` sets how many characters of a string value the details show (2,000 by default). A cut value now says how much of it is shown.
