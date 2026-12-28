---
"@aceshooting/lyra-ui": patch
---

At high zoom, `lr-map` now shows ground tracks and reports a partial scene when elevated paths and arcs would exceed 262,144 pieces in total. The layers panel stays open when you press a choice inside a closed shadow root. Invalid legend entries leave room for valid labels, and the map announces when the saved category limit prevents a hide.

Large maps release removed overlay data sooner and reuse marker positions during resizing. `lr-pdf-viewer.getOutline()` returns an empty list when the PDF outline cannot be read and stops looking up destinations after you switch documents.
