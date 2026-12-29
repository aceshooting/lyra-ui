---
"@aceshooting/lyra-ui": patch
---

A drag ends without a change, and its preview goes back, when the layout it started from changes or its handle disappears. New rows or tasks alone do not end it, and neither does an app that writes a reported width back.

- `lr-gantt`: a bar drag ends when the scale, the range, the first day of the week, the table, the direction or the visible rows change. A bar picked up by keyboard is released when a collapsed parent hides it, so the chart takes clicks and keys again. A drag of the table splitter ends when the table goes away, the direction changes or the browser takes the pointer, and removing the chart during it restores the width.
- `lr-data-grid`: hiding a dragged column, or loading, no longer leaves its floating label over the grid. A column resize ends when its column is hidden, the direction changes, or the grid starts loading or shows an error. A cell range drag stops, together with its scrolling, when cell selection is turned off, the grid loads or fails, or its first cell goes away.
- `lr-table`: a column resize ends when the header row, the table or the rows go away, the rows stack, the direction changes, or the column gets another minimum or maximum width. A double-click editor closes when a spinner or an error replaces its row, and no longer opens again by itself.
- `lr-diagram-viewer`: panning works again after the diagram was replaced or its source was shown during a pan, and `resetZoom()` during a pan stays at the origin.
- `lr-app-rail`: a resize ends at the width it started from when `preferredMode`, `autoHide`, a breakpoint, `placement` or the direction changes.
- `lr-pdf-viewer`: a line or rectangle keeps its place on the page when the zoom changes while it is drawn.
