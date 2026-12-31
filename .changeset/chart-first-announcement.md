---
'@aceshooting/lyra-ui': patch
---

A chart that shows only a part of its records no longer reports this to screen readers as a change when it first appears; the note stays visible, and a later change is still announced. The generated description of a scatter or bubble chart names at most 64 points per series, the same ones as the hidden data table.
