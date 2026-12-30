---
"@aceshooting/lyra-ui": patch
---

`lr-export-button` ignores clicks on a format removed before the menu updates. A format that moved in the menu still works by its ID.

`lr-diff-view` reuses line buffers when pairing edits and skips temporary arrays when indexing lines.
