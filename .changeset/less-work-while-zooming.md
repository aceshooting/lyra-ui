---
'@aceshooting/lyra-ui': patch
---

`lr-zoomable-frame` no longer goes through its whole inline document at each zoom step. In time mode, `lr-sequence-playback` calls `valueFormatter` only while the text of the step is shown.
