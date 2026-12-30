---
"@aceshooting/lyra-ui": patch
---

`lr-virtual-list` keeps its place more reliably when its rows change:

- `keep-position` also keeps a tall row whose start is far above the view, with an indexed `source`, and the last rows of a grid with a `cell-gap`. The same goes for a slotted list in `lr-chat-viewport`.
- A scroll to `activeItemId` reaches its row when an indexed `source` gets rows in front of it meanwhile, also while its rows are still loading.
- A smooth jump goes on to its row when `items` or `source` is replaced and the row has only moved. It stops when the row is gone, and the scrollbar then has the length of the new rows at once.
- A smooth jump also ends at its row when `rowHeight`, `groups`, `keyFunction`, the columns of a grid or the height of the view change on the way.
- A scroll with `behavior: 'instant'` that replaces a smooth one ends exactly at its row in Chromium, not up to a few dozen pixels beside it.
