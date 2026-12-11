---
"@aceshooting/lyra-ui": patch
---

`lr-style-panel` with `layout="launcher"` now draws the design dialog's palette glyph inline, like its light/dark glyphs, instead of through a nested `lr-icon`. The trigger no longer depends on `lr-icon` being registered, so it is never an empty button and shows its glyph from the first paint.
