---
'@aceshooting/lyra-ui': patch
---

Fix edge cases in `lr-table`, `lr-tree`, `lr-scheduler` and the data visualization components.

- `lr-table`: Enter commits a localized numeric editor again after an arrow-key step, and an editor that a `lr-cell-edit` listener re-opened on the same cell stays open. That editor paints its hover, pressed and invalid states on its own frame. Focus moves to a row that can take it when an edited cell closes or the focused row leaves. Replacing `rows`, `rowKey` or `canExpand` from a `lr-row-expand-request` listener cancels the expansion. A column drag ends as soon as its column leaves or stops being resizable, no drag starts on a column that just stopped being resizable, and the separator's value stays inside the declared range. `stack="auto"` no longer hides priority columns on its way into cards. `rowsTruncated` is right for arrays with their own iterator, and no template whitespace renders under a preserving `white-space`.
- `lr-table`: when the rows become empty while focus is in the table, focus moves to the empty state's heading instead of falling to the page.
- `lr-tree`: selecting or toggling a row excluded with `inert`, `hidden` or `aria-hidden` no longer takes the tab stop, a data refresh never leaves the tab stop or focus on such a row even when no other row is reachable, and a focused selected row shows only its focus ring in forced colors.
- `lr-scheduler`: the slot grid keeps a usable tab stop when the time zone, day range or slot length changes. The collapsed day headers report `aria-pressed` after a root font size change and without a working `ResizeObserver`.
- `lr-heatmap`: an unreadable or array-like `domain` is ignored for a `matrixSource` too, programmatic changes to a signed `domain` refresh the cells, replacing the source drops its stale tooltip and selection anchor, and a locale registered later refreshes the exact cells' cached text.
- `lr-stat`: `variant`, `frame`, `orientation` and `goodDirection` normalize as soon as they are assigned, and holes in `rows` are skipped.
- `lr-timeline`: a clustered item moved to another timeline is clustered there at once, and `orientation="auto"` measures correctly on its first render under a scaled ancestor. Other components that read their size under such an ancestor benefit too.
- `lr-treemap` and the other SVG charts release their marks while disconnected and keep the data table open across updates.
- `lr-tree`, `lr-table`, `lr-word-cloud`, `lr-sequence-strip` and `lr-stat`: a collection assigned while another assignment is still being read always wins, even when it is the current value.
