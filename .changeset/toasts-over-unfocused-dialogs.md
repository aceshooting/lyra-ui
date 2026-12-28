---
'@aceshooting/lyra-ui': patch
---

- `toast()` appears inside the open native dialog also when that dialog is part of a list row or a table cell and has lost the focus, so the toast's action stays reachable. A component inside such a dialog announces there too.
