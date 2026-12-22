---
'@aceshooting/lyra-ui': patch
---

CSV and Excel exports write a `Date` as ISO 8601 text (`2026-12-22T09:30:00.000Z`) and an invalid one as an empty cell. `lr-export-button`, `lr-data-view` and the CSV helpers used the browser's long local text, which spreadsheets do not read as a date.
