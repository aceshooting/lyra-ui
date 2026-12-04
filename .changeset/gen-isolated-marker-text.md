---
'@aceshooting/lyra-gen': patch
---

With `recovery="isolate"`, the `lr-gen-view` isolation marker keeps its localized "cannot be
displayed" text after render; child placement no longer empties it. The text follows later revisions
and locale changes, and also names the marker's `group` role through `aria-label`.
