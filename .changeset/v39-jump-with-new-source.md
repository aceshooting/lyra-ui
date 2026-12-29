---
"@aceshooting/lyra-ui": patch
---

`scrollToAnchor()` called right after a new `src` or `data` jumps in the new document. Before, it resolved `false` in the PDF, PowerPoint, Word, email, notebook, GeoJSON, archive and e-book viewers and in `lr-av-player`. In `lr-xml-viewer`, a jump that was still looking for its target when `src` changed no longer lands in the new document.
