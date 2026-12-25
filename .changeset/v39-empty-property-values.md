---
'@aceshooting/lyra-ui': patch
---

`lr-virtual-list` without a `renderItem`, `lr-task-list` without `items` and `lr-agent-workspace` without `messages` render empty instead of throwing when an application binds `null` or `undefined`.
