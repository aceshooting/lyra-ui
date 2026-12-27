---
"@aceshooting/lyra-ui": patch
---

- `lr-docx-viewer`, `lr-email-viewer` and `lr-document-preview`: wide content scrolls inside the viewer in a narrow flex row or grid column, instead of widening it.
- `lr-pdf-viewer`: the list of a drop-down form field uses the surface and text colours of its area, also in a dark area of a light page.
- `prepareLyraSeriesData()`: a series with gaps that is thinned to a small `maxTotalEntries` keeps its lowest and highest value whenever they fit; before, both could be dropped while an ordinary value stayed.
- `npx lyra-ui check-usage --check-imports` reports missing imports in a file that imports `start` from the autoloader and never calls it, also when the word `start` occurs elsewhere, such as in `slot="start"`.
- Development builds name `source-page-number` when an element still has the removed `source-page` attribute.
