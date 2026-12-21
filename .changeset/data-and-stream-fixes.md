---
'@aceshooting/lyra-ui': patch
---

Fixes for numeric sorting, streamed messages, canvas graph picking and chart gestures.

- `<lr-data-grid>` sorts numbers and bigints by value in a column with no `sortFn`, and with `sortFn: 'alphanumeric'` or `'alphanumericCaseSensitive'`. Decimals, negative numbers and exponents used to be ordered by their digits, so 1.5 came before 1.25 and -5 before -10.
- `<lr-message-parts>` and `<lr-agent-workspace>` leave a finished part or message alone while another one streams. Its renderers no longer run and its events no longer fire for every token, and its state, such as a search in a tool result, stays.
- `<lr-graph renderer="canvas">` reports a hit only when the pointer is inside the item. The edge of a node, link or community could select an unrelated item elsewhere in the graph.
- `<lr-lite-chart>` keeps a zoom, pan or range gesture, a pending range selection and a pending `revealSourcePoint()` when an ancestor's class or style changes, and no longer renders again unless the change alters a font it measures or forced colors. The point list of a prepared series follows new `strings` or a new `locale` at once.
