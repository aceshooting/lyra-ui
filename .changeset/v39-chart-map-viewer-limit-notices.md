---
"@aceshooting/lyra-ui": patch
---

- `lr-box-plot` tells when boxes or labels were left out because of the input limit. Its CSV export holds the same retained boxes.
- `lr-chart`, `lr-scatter-chart`, `lr-lite-chart`, `lr-histogram` and `lr-histogram-core` show their input limit notice for cut annotations too, `lr-chart` also for datum keys, and `lr-lite-chart` also for category bands and missing categories.
- `lr-map` shows a notice in the new part `limit` when it leaves out markers after the first 2,000 or open `lr-map-anchor` children after the first 16.
- `lr-pdf-viewer`, `lr-image-viewer`, `lr-document-preview`, `lr-svg-viewer`, `lr-notebook-viewer`, `lr-docx-viewer`, `lr-ebook-viewer` and `lr-xml-viewer` show how many highlights are drawn when there are more than the limit. `lr-pdf-viewer` also shows when annotations were left out or a new one could not be added.
