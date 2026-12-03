---
"@aceshooting/lyra-ui": patch
---

`lr-map` no longer replaces a loaded map with the initialization fallback when the engine reports an error while a new basemap loads. A failed sprite, glyph or tile lets the new style load and restore as usual; a style that cannot load rejects `whenStyleReady()` with `MapReadinessError` but keeps the map, its camera, markers, drawing and anchors, shows a localized `configuration-error` banner, and recovers on the next `mapStyle` assignment. An error before the first style loads still shows the initialization fallback.

`lr-map` marker popups now open clear of their pin and its selection and focus rings on every side, instead of covering the pin with a fixed 12px offset.

`lr-map-anchor` with `arrow` now stands off by the resolved arrow height, so a larger `--lr-map-anchor-arrow-size` or root font size no longer pushes the arrow tip past its coordinate. A failed anchor runtime import now logs a development warning and retries when the map reconnects, and `anchorAvoid` re-measures when an ancestor of an obstacle hides or shows it.
