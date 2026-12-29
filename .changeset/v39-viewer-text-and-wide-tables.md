---
'@aceshooting/lyra-ui': patch
---

`lr-pdf-viewer`: text can be selected and search results show again with PDF.js 6. The text layer had no size, so everything in it was cut off. The text also lies on the right place of rotated pages and of pages with a larger unit, and stays within a rotated page before its text is there.

`lr-csv-viewer` and `lr-spreadsheet-viewer`: the rows stay visible when a wide table scrolls sideways, and a CSV table without a header row can now scroll sideways. The table scrolls in both directions in one place, so both scrollbars stay at its edges, and a jump to a cell in these viewers and in `lr-dataset-viewer` no longer stops with the row under the header, also after the header row is switched on or changes its height. With `max-height` and several sheets the sheet scrolls below its tabs instead of inside a second scroll area that hid the last rows. The table is a tab stop only while it can be scrolled.

`lr-virtual-list`: jumps in a surrounding scroll element leave its `scroll-padding-block-start` free.
