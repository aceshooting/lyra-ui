---
'@aceshooting/lyra-ui': patch
---

Large views do less work on each update:

- Panning `lr-map` with hundreds of markers no longer recalculates the style of every marker element at full cost. In a test with 500 markers this took about a tenth of the earlier CPU time.
- Elements inside a component are sized with `border-box` directly instead of inheriting it from their parent. An element that inherited `content-box` from a parent restyled through `::part()` now keeps `border-box`.
- Assigning a list that already holds the component's own entries, such as `feed.entries = [...feed.entries, next]`, copies only the new entries.
- A message added to a long conversation no longer searches the whole page for an open modal dialog.
