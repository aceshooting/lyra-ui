---
"@aceshooting/lyra-ui": patch
---

- `lr-docx-viewer`, `lr-email-viewer` and `lr-document-preview`: wide content scrolls inside the viewer in a narrow flex row or grid column, instead of widening it.
- `lr-pdf-viewer`: the list of a drop-down form field uses the surface and text colours of its area, also in a dark area of a light page.
- `prepareLyraSeriesData()`: a series with gaps that is thinned to a small `maxTotalEntries` keeps its lowest and highest value whenever they fit; before, both could be dropped while an ordinary value stayed.
- `npx lyra-ui check-usage --check-imports` reports missing imports in a file that imports `start` from the autoloader and never calls it, also when the word `start` occurs elsewhere, such as in `slot="start"`.
- Development builds name `source-page-number` when an element still has the removed `source-page` attribute.
- `lr-ebook-viewer`: when location changes, chapter buttons, anchor jumps, searches and links inside the book overlap, the one started last decides the place, however long each takes. A late failure of an older one no longer shows an error, and a search that is still running when another book replaces its own resolves with 0.
- `lr-archive-viewer`, `lr-calendar-viewer`, `lr-contact-viewer`, `lr-csv-viewer`, `lr-dataset-viewer`, `lr-email-viewer`, `lr-geojson-viewer`, `lr-html-viewer`, `lr-include`, `lr-pptx-viewer` and `lr-spreadsheet-viewer`: when anchor jumps, searches and search steps overlap, the one started last decides the place. A search without a match leaves an earlier jump alone, and a search that is replaced or cleared no longer scrolls.
- `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a search or search step in the same task as new content runs again on that content; before, the new content cleared it.
- All viewers with an `anchor` property: `scrollToAnchor()` right after an assignment to `anchor` is no longer undone by that assignment, and an `anchor` set to `null` stops a jump that is about to run.
