---
"@aceshooting/lyra-ui": patch
---

- `lr-pdf-viewer`: a jump to a quote that occurs on several pages waits for the text of a page that is still loading, instead of going to a page further away. If that text never arrives, the jump still reaches a match on another page. Setting `anchor` to `null` stops a jump that is waiting.
- `lr-pptx-viewer`: clearing a search, or replacing it by one without a match, while it is still opening its slide keeps the slide shown before. `lr-page-change` and `lr-slide-change` name the slide that is shown when an `lr-page-viewer-state-change` listener chooses another one.
- `lr-pptx-viewer`: when two thumbnail renders into the same container fail, the container gets its earlier content back without the preview of the first one.
- `lr-pptx-viewer`: a `.ppt` file with more than 1,000,000 characters outside the Latin alphabet opens; the limit of 2,000,000 counted them twice. A closed presentation is no longer kept in memory.
- `lr-spreadsheet-viewer`: a time in a workbook with the 1904 date system shows as a time, without "Jan 1, 1904".
- `lr-spreadsheet-viewer`: a `dataSource` with several sheets keeps its tabs when the chosen sheet has no columns. Another tab starts at its first column, as does a source that gains or loses its tabs.
- `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a table that is scrolled sideways no longer goes blank when its content is replaced or an ignored `src` changes, and an ignored `src` no longer clears the search.
- `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a `dataSource` read that rejects without a reason shows the error instead of loading for ever.
