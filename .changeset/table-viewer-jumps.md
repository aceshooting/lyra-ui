---
'@aceshooting/lyra-ui': patch
---

`lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer` no longer make a jump in a document that you set after the `scrollToAnchor()` call; that call now resolves `false`. A changed limit, language or header setting keeps a running jump, also with `dataSource`. A jump asked of an empty viewer now waits for the first `dataSource` as well. With a `dataSource` workbook, `lr-spreadsheet-viewer` keeps the open sheet when its language or a limit changes.

In `lr-calendar-viewer`, a search made after new `events` and an `anchor` were assigned in the same task wins again over that `anchor`, as the later request.
