---
"@aceshooting/lyra-ui": patch
---

Methods called right after new data, or before the first render, work on the new data:

- `lr-log-viewer`: `exportJsonl()` contains only the entries that the current `levels`, `query`, `regex` and `max-entries` admit. Before, an export right after a change could contain entries that the new filter excludes. `entries` keeps to a `max-entries` that was just lowered.
- `lr-terminal`: `getPlainText()`, the search methods, `scrollToAnchor()` and `scrollToBottom()` use the `content` and `max-scrollback` that were just set.
- `lr-diff-view` and `lr-json-viewer`: the search methods search the texts, data and query that were just set. `scrollToAnchor()` of `lr-diff-view` finds a line of the new texts; before, it resolved `false`.
- `lr-search-query-input`: `setRangeText()`, `select()` and `setSelectionRange()` act on a `value` or `tokens` set just before. Before, `setRangeText()` could replace the new value with an edit of the old one.
- `lr-color-picker`: `getFormattedValue()` returns the color of a `value` set just before.
- `lr-video`: `seek()` right after a source change starts the new source at that time.
- `lr-audio-waveform`: `play()` and `toggle()` start a player that was just added to the page. A server-rendered one starts once it has hydrated.
- `lr-accordion`, `lr-tab-group`, `lr-carousel` and `lr-segmented`: `expandAll()`, `collapseAll()`, `show()`, the slide methods and `scrollToValue()` find items added just before. `lr-carousel` reports no `lr-slide-change` for a move before its first render.
