---
'@aceshooting/lyra-ui': patch
---

A server-rendered `lr-tree-item` with nested items hydrates in place. Its first render in the browser now repeats the served markup and the disclosure toggle follows in the next update. Before, the item logged a hydration mismatch and was rendered again.
