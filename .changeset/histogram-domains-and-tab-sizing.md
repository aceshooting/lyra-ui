---
"@aceshooting/lyra-ui": minor
---

Set `binEdges` on `lr-histogram` to keep intervals fixed as samples change, or use `categoryColors` to assign colors to named categories. The built-in renderer supports `rounded-bars`.

Tab groups in overflow-menu mode recalculate which tabs fit when tab padding, fonts, or projected content changes, even when the strip's width stays the same.

`lr-segmented` updates its scroll fade when segment padding changes at a fixed track width.

The histogram options add 536 gzip bytes to the charts entry. The date input also uses the shared overflow observer. Its initial route measures 40,069 gzip bytes, so its limit moves to the next 64-byte boundary.
