---
"@aceshooting/lyra-ui": patch
---

- `lr-map` applies a pending camera assignment before a later command, even when a listener forces an earlier update to finish.
- In a scoped registry, a page element that an application renders in a cell of `lr-table` no longer causes a missing component notice when the scope lacks its definition.
