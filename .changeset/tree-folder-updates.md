---
'@aceshooting/lyra-ui': patch
---

`lr-tree` creates nested `lr-tree-item` elements faster and does less work when folders open or close. A folder no longer inspects its child items to keep its own name current, and child items no longer update when only the visibility of their folder's content changed.
