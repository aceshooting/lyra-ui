---
'@aceshooting/lyra-ui': patch
---

Harden `lr-word-cloud`, `lr-time-strip` and `lr-treemap`.

- `lr-word-cloud`: a `words`, `palette` or `legend` assignment made from inside a caller getter while an outer array is being read now wins over that outer array instead of being overwritten, and re-assigning it later is no longer ignored. A collection whose `length` is not a nonnegative safe integer is treated as unreadable (empty `words`/`legend`, unset `palette`), so counts and the limit disclosure never show a fractional or non-numeric total.
- `lr-word-cloud`: host `aria-describedby` references and `ariaDescribedByElements` (including a target added after render) now describe the focusable SVG through the shared description controller; host IDREFs are no longer copied verbatim into the shadow root.
- `lr-word-cloud`: moving the cloud to another parent or adopting it into another document re-reads its palette and typography tokens, so colors and text measurement follow the new theme scope.
- `lr-word-cloud`: a locale or string change that only rewords an unchanged prepared summary is no longer announced again, and an auto-repeated Enter or Space is consumed so a held key does not scroll the page.
- `lr-time-strip`: negative zero positions format as `0` in the summary, ticks, marks, details and table, and the position formatter receives `0`. Keyboard focus now replaces details left open by a stationary pointer, and a touch contact no longer opens hover details.
- `lr-treemap`: a node with an empty or whitespace-only label is named by its id in tiles, the legend, the table and the activation detail. Charts built on the shared SVG chart interaction (`lr-treemap`, `lr-sankey`, `lr-chord`, `lr-choropleth`) no longer emit `lr-datum-activate` from a chart removed from the document.
