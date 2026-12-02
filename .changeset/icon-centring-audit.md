---
'@aceshooting/lyra-ui': patch
---

Center icons in every icon-bearing button. Icon-only controls across the library (clear, remove, close, expand, stepper, navigation, playback and toolbar buttons) now share one centring rule, so their glyph sits exactly on the button's centre whatever the inherited line height. The built-in glyphs that were drawn off-centre in their viewBox (download, moon, play, folder, pin, trash, pencil, retry, thumbs, locks, and the `check`, `calendar`, `trash`, `moon` and `monitor` glyphs of `lr-icon`) are redrawn centred, `lr-tree-item`'s checkbox shows SVG tick and dash glyphs instead of text characters, and the `lr-pan-zoom` zoom steps and the `lr-image-viewer` rotate and annotate buttons draw SVG glyphs instead of the `−`, `+`, `↻` and `□` characters. Labelled actions keep their line box, so the `lr-pan-zoom` reset label never overlaps itself when it wraps.

The shared centring styles and SVG glyphs, together with the fullscreen widget sizing styles, change the measured production bundles. The exceeded Lyra UI gzip ceilings advance to 64-byte boundaries. The packed core measures 6,161,908 raw bytes across 12 files, with a ceiling of 6,161,920 bytes.
