---
"@aceshooting/lyra-ui": patch
---

- `lr-highlight-layer`: Enter, Space and a click activate the highlight that was pressed, or none when it has just been removed. One unreadable record no longer discards the whole list.
- `lr-document-preview`, `lr-document-compare`, `lr-page-rail` and `lr-terminal` keep the newer list when reading a computed highlight `id` assigns one.
- `lr-diagram-viewer` follows edits inside its slotted script or text, and no longer draws again when they change while `code` is set.
- `lr-dataset-viewer` shows the full Parquet date for years outside 0 to 9999.
- `lr-csv-viewer` and `lr-archive-viewer` show the new words when you replace the messages of the current locale.
- `lr-source-picker` keeps a tab stop in its tree when another locale filters out the active row.
- `lr-source-list` keeps a role that you give an item just before you remove the list.
- `lr-archive-viewer` and `lr-document-compare` let go of the previous archive list and of your source objects.
