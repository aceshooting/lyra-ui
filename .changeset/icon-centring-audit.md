---
'@aceshooting/lyra-ui': patch
---

Center icons in every icon-bearing button. Icon-only controls across the library (clear, remove, close, expand, stepper, navigation, playback and toolbar buttons) now share one centring rule, so their glyph sits exactly on the button's centre whatever the inherited line height. The built-in glyphs that were drawn off-centre in their viewBox (download, moon, play, folder, pin, trash, pencil, retry, thumbs, locks, and the `check`, `calendar`, `trash`, `moon` and `monitor` glyphs of `lr-icon`) are redrawn centred, and `lr-tree-item`'s checkbox shows SVG tick and dash glyphs instead of text characters.
