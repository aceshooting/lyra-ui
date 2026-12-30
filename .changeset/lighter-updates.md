---
'@aceshooting/lyra-ui': patch
---

Updates cost less. `lr-todo-list` no longer writes out every item to find its row again when the items at the start of the list are unchanged, and `lr-input`, `lr-number-input` and other controls without `aria-describedby` look for a description once per step of an update.
