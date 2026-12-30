---
'@aceshooting/lyra-ui': patch
---

When an indexed source changes, `lr-virtual-list` skips an extra pass over the visible row keys unless it has already requested more rows.
